import type { NextRequest } from 'next/server';
import {
  json, err, staffCookie, clearStaffCookie, cookieValue, readBody, clientIp, rateLimited, cleanString, isHttps, STAFF_COOKIE,
} from './http';
import {
  q, getPool, getAuthSecret, publicUser, getStateForUser, logEvent, refreshExclusions, notifyStaff, serializeSession,
} from './state.mjs';
import { verifyPassword, hashPassword, signToken, verifyToken, sha256, randomToken, generateCode, clamp } from '../lib/tokens.mjs';
import { registerPlayerRoutes } from './player';

export interface Ctx {
  req: NextRequest;
  params: Record<string, string>;
  body: Record<string, any>;
}

type Handler = (ctx: Ctx) => Promise<Response>;
const routes: Array<{ method: string; parts: string[]; handler: Handler }> = [];
function route(method: string, pattern: string, handler: Handler) {
  routes.push({ method, parts: pattern.split('/'), handler });
}

const STAFF_TTL_S = 12 * 60 * 60;
const DEFAULT_CODE_TTL = 30;
const USERNAME_RE = /^[a-z0-9_.-]{3,24}$/;

async function getStaffUser(req: NextRequest): Promise<any | null> {
  const token = cookieValue(req, STAFF_COOKIE);
  if (!token) return null;
  const secret = await getAuthSecret();
  const payload = verifyToken(token, secret);
  if (!payload || payload.t !== 'staff' || typeof payload.uid !== 'string') return null;
  const r = await q('SELECT * FROM users WHERE id = $1', [payload.uid]);
  const user = r.rows[0];
  return user && user.active ? user : null;
}

function sameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get('origin');
  const host = req.headers.get('host');
  if (!origin) return true;
  if (!host) return false;
  try { return new URL(origin).host === host; } catch { return false; }
}

async function staff(ctx: Ctx, opts: { admin?: boolean } = {}): Promise<{ user?: any; res?: Response }> {
  const user = await getStaffUser(ctx.req);
  if (!user) return { res: err(401, 'Staff authentication required.') };
  if (opts.admin && user.role !== 'ADMIN') return { res: err(403, 'Administrator access is required.') };
  if (ctx.req.method !== 'GET' && !sameOrigin(ctx.req)) return { res: err(403, 'Cross-origin request blocked.') };
  return { user };
}

async function findSessionForStaff(ctx: Ctx, user: any): Promise<any | null> {
  const r = await q('SELECT * FROM sessions WHERE id = $1', [ctx.params.id]);
  const s = r.rows[0];
  if (!s) return null;
  if (s.hidden && s.created_by !== user.id) return null;
  if (user.role === 'ADMIN' || s.assigned_to === user.id) return s;
  return null;
}

async function issueCode(sessionId: string, ttlMinutes: unknown, createdBy: string) {
  await q('UPDATE codes SET revoked_at = now() WHERE session_id = $1 AND used_at IS NULL AND revoked_at IS NULL', [sessionId]);
  let code = generateCode();
  for (let i = 0; i < 6; i++) {
    const ex = await q('SELECT 1 FROM codes WHERE code_hash = $1', [sha256(code)]);
    if (ex.rowCount === 0) break;
    code = generateCode();
  }
  const ttl = clamp(Math.floor(Number(ttlMinutes) || DEFAULT_CODE_TTL), 5, 240);
  const expiresAt = new Date(Date.now() + ttl * 60000);
  await q('INSERT INTO codes (session_id, code, code_hash, created_by, expires_at) VALUES ($1, $2, $3, $4, $5)', [sessionId, code, sha256(code), createdBy, expiresAt]);
  return { value: code, expiresAt: expiresAt.toISOString() };
}

async function sessionForStaffView(userId: string, sessionId: string) {
  const state = await getStateForUser(userId);
  return state ? state.sessions.find((s: any) => s.id === sessionId) || null : null;
}

/* ------------------------------------------------------------------ */
/* health check (public, used by hosting platforms)                    */
/* ------------------------------------------------------------------ */

route('GET', 'health', async () => json({ ok: true, service: 'oblivion-view-web', at: new Date().toISOString() }));

/* ------------------------------------------------------------------ */
/* authentication                                                      */
/* ------------------------------------------------------------------ */

route('POST', 'auth/login', async (ctx) => {
  const { username, password } = ctx.body;
  if (typeof username !== 'string' || typeof password !== 'string') return err(400, 'Username and password are required.');
  if (rateLimited('login:' + clientIp(ctx.req), 10, 60000)) return err(429, 'Too many attempts. Wait a minute and try again.');
  const r = await q('SELECT * FROM users WHERE lower(username) = lower($1)', [username.trim()]);
  const user = r.rows[0];
  if (!user || !user.active || !verifyPassword(password, user.password_salt, user.password_hash)) {
    return err(401, 'Invalid username or password.');
  }
  await q('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
  const secret = await getAuthSecret();
  const token = signToken({ t: 'staff', uid: user.id, exp: Date.now() + STAFF_TTL_S * 1000 }, secret);
  return json({ user: publicUser(user) }, 200, { 'Set-Cookie': staffCookie(token, STAFF_TTL_S, isHttps(ctx.req)) });
});

route('POST', 'auth/logout', async (ctx) => json({ ok: true }, 200, { 'Set-Cookie': clearStaffCookie(isHttps(ctx.req)) }));

route('GET', 'auth/me', async (ctx) => {
  const s = await staff(ctx);
  if (s.res) return s.res;
  return json({ user: publicUser(s.user) });
});

route('POST', 'auth/password', async (ctx) => {
  const s = await staff(ctx);
  if (s.res) return s.res;
  const { current, next } = ctx.body;
  if (typeof current !== 'string' || typeof next !== 'string') return err(400, 'Current and new password are required.');
  if (!verifyPassword(current, s.user.password_salt, s.user.password_hash)) return err(400, 'Current password is not correct.');
  if (next.length < 8) return err(400, 'The new password must have at least 8 characters.');
  const salt = randomToken(16);
  await q('UPDATE users SET password_hash = $2, password_salt = $3 WHERE id = $1', [s.user.id, hashPassword(next, salt), salt]);
  return json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* staff: state, sessions, codes, assignment, closing, findings review */
/* ------------------------------------------------------------------ */

route('GET', 'staff/state', async (ctx) => {
  const s = await staff(ctx);
  if (s.res) return s.res;
  const state = await getStateForUser(s.user.id);
  if (!state) return err(401, 'Staff authentication required.');
  return json(state);
});

route('POST', 'staff/sessions', async (ctx) => {
  const s = await staff(ctx);
  if (s.res) return s.res;
  const user = s.user;
  const label = cleanString(ctx.body.label, 80);
  if (label.length < 2) return err(400, 'Enter a session label (at least 2 characters).');
  const playerName = cleanString(ctx.body.playerName, 80);
  const notes = cleanString(ctx.body.notes, 300);
  // Private session: only the ADMIN who creates it can see it. Never assigned to someone else.
  const hidden = user.role === 'ADMIN' && ctx.body.hidden === true;
  let assignedTo: string | null = !hidden && ctx.body.assignedTo ? String(ctx.body.assignedTo) : null;
  if (user.role !== 'ADMIN') assignedTo = user.id;
  if (user.role === 'ADMIN' && assignedTo) {
    const t = await q('SELECT id FROM users WHERE id = $1 AND active = true', [assignedTo]);
    if (t.rowCount === 0) return err(400, 'Assigned staff member not found.');
  }

  let id = '';
  for (let i = 0; i < 8; i++) {
    id = 'OVS-' + randomToken(3).toUpperCase();
    const ex = await q('SELECT 1 FROM sessions WHERE id = $1', [id]);
    if (ex.rowCount === 0) break;
  }
  await q(
    `INSERT INTO sessions (id, label, player_name, notes, status, assigned_to, created_by, hidden, progress)
     VALUES ($1, $2, $3, $4, 'WAITING', $5, $6, $7, $8::jsonb)`,
    [id, label, playerName, notes, assignedTo, user.id, hidden, JSON.stringify({ done: 0, total: 0, percent: 0, category: null, probe: null })],
  );
  const code = await issueCode(id, ctx.body.expiresMinutes, user.id);
  await logEvent(null, id, `Session created by ${user.display_name} — one-time code issued${hidden ? ' (private: visible only to creator)' : ''}`, 'info');
  if (assignedTo) {
    const t = await q('SELECT display_name FROM users WHERE id = $1', [assignedTo]);
    if (t.rows[0]) await logEvent(null, id, `Assigned to ${t.rows[0].display_name}`, 'info');
  }
  await refreshExclusions();
  notifyStaff();
  return json({ session: await sessionForStaffView(user.id, id), code }, 201);
});

route('POST', 'staff/sessions/:id/code', async (ctx) => {
  const s = await staff(ctx);
  if (s.res) return s.res;
  const session = await findSessionForStaff(ctx, s.user);
  if (!session) return err(404, 'Session not found.');
  if (session.status !== 'WAITING') return err(409, 'A new code can only be issued while the session is waiting for a player.');
  const code = await issueCode(session.id, ctx.body.expiresMinutes, s.user.id);
  await logEvent(null, session.id, `New one-time code issued by ${s.user.display_name}`, 'info');
  notifyStaff();
  return json({ code });
});

route('POST', 'staff/sessions/:id/assign', async (ctx) => {
  const s = await staff(ctx, { admin: true });
  if (s.res) return s.res;
  const session = await findSessionForStaff(ctx, s.user);
  if (!session) return err(404, 'Session not found.');
  const targetId = ctx.body.assignedTo ? String(ctx.body.assignedTo) : null;
  let targetName = 'Unassigned';
  if (targetId) {
    const t = await q('SELECT display_name FROM users WHERE id = $1 AND active = true', [targetId]);
    if (t.rowCount === 0) return err(400, 'Staff member not found.');
    targetName = t.rows[0].display_name;
  }
  await q('UPDATE sessions SET assigned_to = $2 WHERE id = $1', [session.id, targetId]);
  await logEvent(null, session.id, `Session assigned to ${targetName}`, 'info');
  notifyStaff();
  return json({ ok: true });
});

route('PATCH', 'staff/sessions/:id/visibility', async (ctx) => {
  const s = await staff(ctx, { admin: true });
  if (s.res) return s.res;
  const r = await q('SELECT * FROM sessions WHERE id = $1', [ctx.params.id]);
  const session = r.rows[0];
  if (!session) return err(404, 'Session not found.');
  if (session.created_by !== s.user.id) return err(403, 'Only the administrator who created this session can change its visibility.');
  if (typeof ctx.body.hidden !== 'boolean') return err(400, 'hidden must be true or false.');
  await q('UPDATE sessions SET hidden = $2 WHERE id = $1', [session.id, ctx.body.hidden]);
  await logEvent(null, session.id, ctx.body.hidden
    ? `Session made private by ${s.user.display_name} — visible only to creator`
    : `Session made visible to all staff by ${s.user.display_name}`, 'info');
  notifyStaff();
  return json({ ok: true, hidden: ctx.body.hidden });
});

route('POST', 'staff/sessions/:id/close', async (ctx) => {
  const s = await staff(ctx);
  if (s.res) return s.res;
  const session = await findSessionForStaff(ctx, s.user);
  if (!session) return err(404, 'Session not found.');
  if (session.status === 'CLOSED') return err(409, 'This session is already closed.');
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await client.query('UPDATE codes SET revoked_at = now() WHERE session_id = $1 AND used_at IS NULL AND revoked_at IS NULL', [session.id]);
    await client.query(`UPDATE sessions SET status = 'CLOSED', closed_at = now(), closed_by = $2 WHERE id = $1`, [session.id, s.user.id]);
    await logEvent(client, session.id, `Session closed by ${s.user.display_name}`, 'info');
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  notifyStaff();
  return json({ ok: true });
});

route('POST', 'staff/sessions/:id/findings/:fid/review', async (ctx) => {
  const s = await staff(ctx);
  if (s.res) return s.res;
  const session = await findSessionForStaff(ctx, s.user);
  if (!session) return err(404, 'Session not found.');
  const findings: any[] = Array.isArray(session.findings) ? session.findings : [];
  const finding = findings.find((f) => f.id === ctx.params.fid);
  if (!finding) return err(404, 'Finding not found.');
  const status = String(ctx.body.status || '');
  if (!['CONFIRMED', 'DISMISSED', 'PENDING'].includes(status)) return err(400, 'Invalid review status.');
  finding.status = status;
  finding.reviewedBy = status === 'PENDING' ? null : s.user.id;
  finding.reviewedAt = status === 'PENDING' ? null : new Date().toISOString();
  await q('UPDATE sessions SET findings = $2::jsonb WHERE id = $1', [session.id, JSON.stringify(findings)]);
  await logEvent(null, session.id, `Finding "${finding.name}" marked ${status} by ${s.user.display_name}`, status === 'CONFIRMED' ? 'danger' : 'info');
  notifyStaff();
  return json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* staff: exclusions                                                   */
/* ------------------------------------------------------------------ */

route('POST', 'staff/exclusions', async (ctx) => {
  const s = await staff(ctx);
  if (s.res) return s.res;
  const pattern = cleanString(ctx.body.pattern, 120);
  const reason = cleanString(ctx.body.reason, 120);
  if (pattern.length < 2) return err(400, 'Enter a pattern with at least 2 characters.');
  const dup = await q('SELECT 1 FROM exclusions WHERE lower(pattern) = lower($1)', [pattern]);
  if (dup.rowCount && dup.rowCount > 0) return err(409, 'This exclusion already exists.');
  await q('INSERT INTO exclusions (pattern, reason, created_by) VALUES ($1, $2, $3)', [pattern, reason, s.user.id]);
  await refreshExclusions();
  notifyStaff();
  return json({ ok: true });
});

route('DELETE', 'staff/exclusions/:id', async (ctx) => {
  const s = await staff(ctx);
  if (s.res) return s.res;
  const r = await q('DELETE FROM exclusions WHERE id = $1 RETURNING id', [ctx.params.id]);
  if (r.rowCount === 0) return err(404, 'Exclusion not found.');
  await refreshExclusions();
  notifyStaff();
  return json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* staff: PC Checker account management (admin)                        */
/* ------------------------------------------------------------------ */

route('GET', 'staff/users', async (ctx) => {
  const s = await staff(ctx, { admin: true });
  if (s.res) return s.res;
  const r = await q('SELECT id, username, display_name, role, active, created_at, last_login_at FROM users ORDER BY created_at');
  return json({ users: r.rows.map(publicUser) });
});

route('POST', 'staff/users', async (ctx) => {
  const s = await staff(ctx, { admin: true });
  if (s.res) return s.res;
  const username = cleanString(ctx.body.username, 24).toLowerCase();
  const displayName = cleanString(ctx.body.displayName, 60) || username;
  const password = typeof ctx.body.password === 'string' ? ctx.body.password : '';
  if (!USERNAME_RE.test(username)) return err(400, 'Username must be 3-24 characters: letters, numbers, dot, dash or underscore.');
  const dup = await q('SELECT 1 FROM users WHERE lower(username) = $1', [username]);
  if (dup.rowCount && dup.rowCount > 0) return err(409, 'This username is already in use.');
  if (password.length < 8) return err(400, 'The password must have at least 8 characters.');
  const salt = randomToken(16);
  const r = await q(
    `INSERT INTO users (username, display_name, role, password_hash, password_salt, active)
     VALUES ($1, $2, 'CHECKER', $3, $4, true)
     RETURNING id, username, display_name, role, active, created_at, last_login_at`,
    [username, displayName, hashPassword(password, salt), salt],
  );
  notifyStaff();
  return json({ user: publicUser(r.rows[0]) }, 201);
});

route('PATCH', 'staff/users/:id', async (ctx) => {
  const s = await staff(ctx, { admin: true });
  if (s.res) return s.res;
  const r = await q('SELECT * FROM users WHERE id = $1', [ctx.params.id]);
  const target = r.rows[0];
  if (!target) return err(404, 'Account not found.');
  if (target.role !== 'CHECKER') return err(400, 'Only PC Checker accounts can be modified here.');
  const updates: string[] = [];
  const values: any[] = [];
  let n = 1;
  if (typeof ctx.body.displayName === 'string') {
    const name = ctx.body.displayName.trim().slice(0, 60);
    if (!name) return err(400, 'Display name cannot be empty.');
    updates.push(`display_name = $${n++}`); values.push(name);
  }
  if (typeof ctx.body.active === 'boolean') {
    updates.push(`active = $${n++}`); values.push(ctx.body.active);
  }
  if (typeof ctx.body.password === 'string') {
    if (ctx.body.password.length < 8) return err(400, 'The password must have at least 8 characters.');
    const salt = randomToken(16);
    updates.push(`password_hash = $${n++}`); values.push(hashPassword(ctx.body.password, salt));
    updates.push(`password_salt = $${n++}`); values.push(salt);
  }
  if (!updates.length) return err(400, 'No changes requested.');
  values.push(target.id);
  const out = await q(
    `UPDATE users SET ${updates.join(', ')} WHERE id = $${n} RETURNING id, username, display_name, role, active, created_at, last_login_at`,
    values,
  );
  notifyStaff();
  return json({ user: publicUser(out.rows[0]) });
});

/* ------------------------------------------------------------------ */
/* staff: detection rules (admin)                                      */
/* ------------------------------------------------------------------ */

route('GET', 'staff/rules', async (ctx) => {
  const s = await staff(ctx, { admin: true });
  if (s.res) return s.res;
  const r = await q('SELECT * FROM rules ORDER BY sort, id');
  return json({ rules: r.rows });
});

route('PATCH', 'staff/rules/:id', async (ctx) => {
  const s = await staff(ctx, { admin: true });
  if (s.res) return s.res;
  const r = await q('SELECT * FROM rules WHERE id = $1', [ctx.params.id]);
  const rule = r.rows[0];
  if (!rule) return err(404, 'Rule not found.');
  const updates: string[] = [];
  const values: any[] = [];
  let n = 1;
  if (typeof ctx.body.enabled === 'boolean') { updates.push(`enabled = $${n++}`); values.push(ctx.body.enabled); }
  if (typeof ctx.body.severity === 'string' && ['LOW', 'MEDIUM', 'HIGH'].includes(ctx.body.severity)) {
    updates.push(`severity = $${n++}`); values.push(ctx.body.severity);
  }
  if (!updates.length) return err(400, 'No changes requested.');
  values.push(rule.id);
  const out = await q(`UPDATE rules SET ${updates.join(', ')} WHERE id = $${n} RETURNING *`, values);
  notifyStaff();
  return json({ rule: out.rows[0] });
});

/* ------------------------------------------------------------------ */
/* player routes (desktop checker agent)                               */
/* ------------------------------------------------------------------ */

registerPlayerRoutes(route);

/* ------------------------------------------------------------------ */
/* dispatcher                                                          */
/* ------------------------------------------------------------------ */

export async function handleApi(req: NextRequest, path: string[]): Promise<Response> {
  try {
    const method = req.method.toUpperCase();
    let match: { parts: string[]; handler: Handler } | null = null;
    let params: Record<string, string> = {};
    for (const r of routes) {
      if (r.method !== method || r.parts.length !== path.length) continue;
      const p: Record<string, string> = {};
      let ok = true;
      for (let i = 0; i < r.parts.length; i++) {
        const part = r.parts[i];
        if (part.startsWith(':')) p[part.slice(1)] = decodeURIComponent(path[i]);
        else if (part !== path[i]) { ok = false; break; }
      }
      if (ok) { match = r; params = p; break; }
    }
    if (!match) return err(404, 'Not found.');
    const body = ['POST', 'PATCH', 'PUT', 'DELETE'].includes(method) ? await readBody(req) : {};
    return await match.handler({ req, params, body });
  } catch (e: any) {
    console.error('[api] unhandled error:', e && e.message ? e.message : e);
    return err(500, 'Internal server error.');
  }
}

export { serializeSession };
