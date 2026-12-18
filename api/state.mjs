import pg from 'pg';
import { CATEGORIES, TOTAL_PROBES, matchExclusions } from '../lib/rules.mjs';

const { Pool } = pg;
let pool = null;

export function getPool() {
  if (!pool) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
    pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
    pool.on('error', (err) => console.error('[pg] idle client error:', err.message));
  }
  return pool;
}

export function q(text, params) {
  return getPool().query(text, params);
}

export function iso(d) {
  return d ? new Date(d).toISOString() : null;
}

export async function getAuthSecret() {
  if (process.env.OV_AUTH_SECRET) return process.env.OV_AUTH_SECRET;
  const r = await q(`SELECT value FROM settings WHERE key = 'auth_secret'`);
  const v = r.rows[0] && r.rows[0].value;
  return v && typeof v.secret === 'string' ? v.secret : '';
}

export function publicUser(u) {
  return {
    id: u.id,
    username: u.username,
    displayName: u.display_name !== undefined ? u.display_name : u.displayName,
    role: u.role,
    active: u.active,
    createdAt: iso(u.created_at || u.createdAt),
    lastLoginAt: iso(u.last_login_at || u.lastLoginAt),
  };
}

export function codeStatus(c) {
  if (!c) return 'NONE';
  if (c.usedAt) return 'USED';
  if (c.revokedAt) return 'REVOKED';
  if (new Date(c.expiresAt).getTime() < Date.now()) return 'EXPIRED';
  return 'ACTIVE';
}

export function serializeSession(row) {
  const code = row.code_value ? {
    value: row.code_value,
    status: codeStatus({ expiresAt: row.code_expires_at, usedAt: row.code_used_at, revokedAt: row.code_revoked_at }),
    expiresAt: iso(row.code_expires_at),
    usedAt: iso(row.code_used_at),
    createdAt: iso(row.code_created_at),
  } : null;
  const findings = Array.isArray(row.findings) ? row.findings : [];
  return {
    id: row.id,
    label: row.label,
    playerName: row.player_name,
    notes: row.notes,
    status: row.status,
    verdict: row.verdict,
    score: row.score,
    assignedTo: row.assigned_to,
    assigneeName: row.assignee_name || null,
    createdBy: row.created_by,
    creatorName: row.creator_name || null,
    createdAt: iso(row.created_at),
    startedAt: iso(row.started_at),
    completedAt: iso(row.completed_at),
    closedAt: iso(row.closed_at),
    deviceName: row.device_name || null,
    deviceId: row.device_id || null,
    agentVersion: row.agent_version || null,
    progress: row.progress || { done: 0, total: 0, percent: 0, category: null, probe: null },
    fingerprint: row.fingerprint || null,
    hidden: !!row.hidden,
    excluded: !!row.excluded,
    exclusionMatch: row.exclusion_match || null,
    findingsCount: findings.length,
    highCount: findings.filter((f) => f.severity === 'HIGH').length,
    findings,
    facts: row.facts || {},
    categories: row.categories || [],
    code,
  };
}

export function computeStats(sessions) {
  const c = sessions.filter((s) => !s.excluded);
  return {
    active: c.filter((s) => s.status === 'WAITING' || s.status === 'SCANNING').length,
    waiting: c.filter((s) => s.status === 'WAITING').length,
    scanning: c.filter((s) => s.status === 'SCANNING').length,
    completed: c.filter((s) => !!s.completedAt).length,
    clean: c.filter((s) => !!s.completedAt && s.verdict === 'CLEAN').length,
    review: c.filter((s) => !!s.completedAt && s.status === 'COMPLETED' && (s.verdict === 'REVIEW' || s.verdict === 'SUSPICIOUS')).length,
    suspicious: c.filter((s) => !!s.completedAt && s.verdict === 'SUSPICIOUS').length,
  };
}

export async function getStateForUser(userId) {
  const userRes = await q('SELECT * FROM users WHERE id = $1', [userId]);
  const user = userRes.rows[0];
  if (!user || !user.active) return null;
  const admin = user.role === 'ADMIN';

  const [sessionsRes, eventsRes, usersRes, rulesRes, exclusionsRes] = await Promise.all([
    q(
      `SELECT s.*, ua.display_name AS assignee_name, uc.display_name AS creator_name,
              c.code AS code_value, c.expires_at AS code_expires_at, c.used_at AS code_used_at,
              c.revoked_at AS code_revoked_at, c.created_at AS code_created_at
       FROM sessions s
       LEFT JOIN users ua ON ua.id = s.assigned_to
       LEFT JOIN users uc ON uc.id = s.created_by
       LEFT JOIN LATERAL (
         SELECT * FROM codes c2 WHERE c2.session_id = s.id ORDER BY c2.created_at DESC LIMIT 1
       ) c ON true
       WHERE (NOT s.hidden AND ($1::boolean OR s.assigned_to = $2)) OR (s.hidden AND s.created_by = $2)
       ORDER BY s.created_at DESC`,
      [admin, user.id],
    ),
    q(
      `SELECT e.id, e.session_id, e.message, e.type, e.at
       FROM events e JOIN sessions s ON s.id = e.session_id
       WHERE (NOT s.hidden AND ($1::boolean OR s.assigned_to = $2)) OR (s.hidden AND s.created_by = $2)
       ORDER BY e.id DESC LIMIT 200`,
      [admin, user.id],
    ),
    q('SELECT id, username, display_name, role, active, created_at, last_login_at FROM users ORDER BY CASE role WHEN \'ADMIN\' THEN 0 ELSE 1 END, username'),
    admin ? q('SELECT * FROM rules ORDER BY sort, id') : Promise.resolve({ rows: [] }),
    q('SELECT id, pattern, reason, created_at FROM exclusions ORDER BY created_at DESC'),
  ]);

  const sessions = sessionsRes.rows.map(serializeSession);
  const events = eventsRes.rows.map((e) => ({ id: String(e.id), sessionId: e.session_id, message: e.message, type: e.type, at: iso(e.at) }));
  const staff = usersRes.rows.map(publicUser);
  const rules = admin ? rulesRes.rows.map((r) => ({ id: r.id, key: r.key, op: r.op, value: r.value, name: r.name, category: r.category, severity: r.severity, enabled: r.enabled, description: r.description, sort: r.sort })) : null;
  const exclusions = exclusionsRes.rows.map((e) => ({ id: e.id, pattern: e.pattern, reason: e.reason, createdAt: iso(e.created_at) }));

  return {
    me: publicUser(user),
    serverTime: new Date().toISOString(),
    sessions,
    events,
    stats: computeStats(sessions),
    staff,
    rules,
    exclusions,
    categories: CATEGORIES.map((c) => ({ id: c.id, label: c.label })),
    totalProbes: TOTAL_PROBES,
  };
}

export async function logEvent(runner, sessionId, message, type = 'info') {
  const r = runner || { query: q };
  await r.query('INSERT INTO events (session_id, message, type) VALUES ($1, $2, $3)', [sessionId, message, type]);
}

export async function refreshExclusions(client = null) {
  const runner = client || { query: q };
  const [sRes, eRes] = await Promise.all([
    runner.query('SELECT id, label, fingerprint FROM sessions'),
    runner.query('SELECT id, pattern, reason FROM exclusions'),
  ]);
  for (const s of sRes.rows) {
    const ex = matchExclusions({ label: s.label, fingerprint: s.fingerprint }, eRes.rows);
    await runner.query('UPDATE sessions SET excluded = $2, exclusion_match = $3::jsonb WHERE id = $1', [
      s.id, !!ex, ex ? JSON.stringify({ id: ex.id, pattern: ex.pattern, reason: ex.reason || '' }) : null,
    ]);
  }
}

// Tells the WebSocket hub (server.mjs) to push fresh snapshots to staff clients.
export function notifyStaff() {
  if (typeof globalThis.__ovPush === 'function') {
    try { globalThis.__ovPush(); } catch { /* ignore */ }
  }
}
