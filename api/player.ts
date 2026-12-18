import { CATEGORIES, PROBE_KEYS, PROBE_LABELS, TOTAL_PROBES, evaluateRules, computeVerdict, sanitizeFact } from '../lib/rules.mjs';
import { normalizeCode, sha256, randomToken, clamp } from '../lib/tokens.mjs';
import { q, getPool, iso, logEvent, notifyStaff, refreshExclusions } from './state.mjs';
import { json, err, readBody, clientIp, rateLimited, cleanString } from './http';

type Ctx = { req: any; params: Record<string, string>; body: Record<string, any> };

async function playerSession(req: any): Promise<any | null> {
  const h = String(req.headers.get('authorization') || '');
  const m = h.match(/^Bearer\s+([a-f0-9]{32,160})$/i);
  if (!m) return null;
  const r = await q('SELECT * FROM sessions WHERE player_token_hash = $1', [sha256(m[1])]);
  return r.rows[0] || null;
}

function resultMessage(verdict: string): string {
  if (verdict === 'CLEAN') return 'No detection rules were triggered on this machine.';
  if (verdict === 'REVIEW') return 'The inspection finished with findings that need a staff review.';
  return 'The inspection finished with high-severity findings. Staff will review this machine.';
}

function buildResult(session: any, findings: any[]) {
  return {
    sessionId: session.id,
    label: session.label,
    verdict: session.verdict,
    score: session.score,
    message: resultMessage(session.verdict),
    findingsCount: findings.length,
    findings: findings.map((f: any) => ({ id: f.id, name: f.name, description: f.description, severity: f.severity, category: f.category, status: f.status })),
    completedAt: iso(session.completed_at),
  };
}

export function registerPlayerRoutes(route: (method: string, pattern: string, handler: (ctx: Ctx) => Promise<Response>) => void) {
  // Desktop agent: exchange a one-time code for a session-scoped player token.
  route('POST', 'player/verify', async (ctx) => {
    if (rateLimited('verify:' + clientIp(ctx.req), 15, 60000)) return err(429, 'Too many attempts. Wait a minute and try again.');
    const normalized = normalizeCode(ctx.body.code);
    if (!normalized) return err(400, 'Enter a valid code in the format OV-XXXX-XXXX.');
    const deviceId = cleanString(ctx.body.deviceId, 120) || null;
    const deviceName = cleanString(ctx.body.deviceName, 120) || null;
    const agentVersion = cleanString(ctx.body.agentVersion, 40) || null;

    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      const rec = await client.query(
        `SELECT c.id AS code_id, c.session_id, c.expires_at, c.used_at, c.revoked_at, s.status AS session_status, s.label AS session_label
         FROM codes c JOIN sessions s ON s.id = c.session_id
         WHERE c.code_hash = $1 FOR UPDATE OF c`,
        [sha256(normalized)],
      );
      const row = rec.rows[0];
      const fail = async (msg: string) => { await client.query('ROLLBACK'); return err(400, msg); };
      if (!row) return fail('This code is not valid.');
      if (row.used_at) return fail('This code has already been used.');
      if (row.revoked_at) return fail('This code has been revoked. Ask staff for a new code.');
      if (new Date(row.expires_at).getTime() < Date.now()) return fail('This code has expired. Ask staff for a new code.');
      if (row.session_status !== 'WAITING') return fail('This session is not open for a new inspection.');

      const playerToken = randomToken(32);
      await client.query('UPDATE codes SET used_at = now() WHERE id = $1', [row.code_id]);
      await client.query(
        `UPDATE sessions SET
           status = 'SCANNING', started_at = now(), completed_at = NULL, closed_at = NULL, closed_by = NULL,
           facts = '{}'::jsonb, findings = '[]'::jsonb, verdict = NULL, score = NULL, fingerprint = NULL, categories = '[]'::jsonb,
           progress = $2::jsonb, player_token_hash = $3, device_id = $4, device_name = $5, agent_version = $6
         WHERE id = $1`,
        [
          row.session_id,
          JSON.stringify({ done: 0, total: TOTAL_PROBES, percent: 0, category: 'INITIALIZING', probe: null }),
          sha256(playerToken), deviceId, deviceName, agentVersion,
        ],
      );
      await logEvent(client, row.session_id, 'Inspection code verified — desktop checker authorized', 'success');
      await client.query('COMMIT');

      notifyStaff();
      return json({
        playerToken,
        session: { id: row.session_id, label: row.session_label || '' },
        categories: CATEGORIES,
        totalProbes: TOTAL_PROBES,
        agentVersion,
      });
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  });

  route('GET', 'player/session', async (ctx) => {
    const s = await playerSession(ctx.req);
    if (!s) return err(401, 'No active inspection session.');
    const findings = Array.isArray(s.findings) ? s.findings : [];
    return json({
      session: { id: s.id, label: s.label, status: s.status, progress: s.progress, startedAt: iso(s.started_at), completedAt: iso(s.completed_at) },
      result: s.completed_at ? buildResult(s, findings) : null,
      categories: CATEGORIES,
      totalProbes: TOTAL_PROBES,
    });
  });

  // Explicit consent gate. Declining cancels the session so staff can re-issue a code.
  route('POST', 'player/consent', async (ctx) => {
    const s = await playerSession(ctx.req);
    if (!s) return err(401, 'No active inspection session.');
    if (ctx.body.consent === false) {
      const client = await getPool().connect();
      try {
        await client.query('BEGIN');
        await client.query(`UPDATE codes SET revoked_at = now() WHERE session_id = $1 AND used_at IS NULL AND revoked_at IS NULL`, [s.id]);
        await client.query(`UPDATE sessions SET status = 'CLOSED', closed_at = now(), player_token_hash = NULL WHERE id = $1 AND status = 'SCANNING'`, [s.id]);
        await logEvent(client, s.id, 'Inspection cancelled — player declined consent', 'warning');
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        client.release();
      }
      notifyStaff();
      return json({ ok: true, cancelled: true });
    }
    if (s.status !== 'SCANNING') return err(409, s.status === 'CLOSED' ? 'This inspection session was closed by staff.' : 'This inspection is not active.');
    await logEvent(null, s.id, 'Player consent recorded — inspection started', 'info');
    notifyStaff();
    return json({ ok: true, cancelled: false });
  });

  route('POST', 'player/progress', async (ctx) => {
    const s = await playerSession(ctx.req);
    if (!s) return err(401, 'No active inspection session.');
    if (s.status !== 'SCANNING') {
      return err(409, s.status === 'CLOSED' ? 'This inspection session was closed by staff.' : 'This inspection is not active.');
    }
    const done = clamp(Math.floor(Number(ctx.body.done) || 0), 0, TOTAL_PROBES);
    const pct = clamp(Math.round((done / TOTAL_PROBES) * 100), 0, 100);
    const validCats = ['INITIALIZING', ...CATEGORIES.map((c) => c.id)];
    const cat = String(ctx.body.category || '');
    const probeKey = String(ctx.body.probe || '');
    const progress = {
      done, total: TOTAL_PROBES, percent: pct,
      category: validCats.includes(cat) ? cat : 'SCANNING',
      probe: PROBE_LABELS[probeKey] || null,
    };
    await q('UPDATE sessions SET progress = $2::jsonb WHERE id = $1', [s.id, JSON.stringify(progress)]);
    notifyStaff();
    return json({ ok: true });
  });

  route('POST', 'player/complete', async (ctx) => {
    const s = await playerSession(ctx.req);
    if (!s) return err(401, 'No active inspection session.');

    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      const locked = await client.query('SELECT * FROM sessions WHERE id = $1 FOR UPDATE', [s.id]);
      const row = locked.rows[0];
      if (!row) { await client.query('ROLLBACK'); return err(401, 'No active inspection session.'); }
      if (row.completed_at) {
        await client.query('COMMIT');
        return json({ result: buildResult(row, Array.isArray(row.findings) ? row.findings : []) });
      }
      if (row.status !== 'SCANNING') { await client.query('ROLLBACK'); return err(409, 'This inspection is not active.'); }

      const fail = async (msg: string, status = 400) => { await client.query('ROLLBACK'); return err(status, msg); };
      if (ctx.body.consent !== true) return fail('Consent confirmation is required before the report can be submitted.');
      const factsIn = ctx.body.facts;
      const cats = ctx.body.categories;
      if (!factsIn || typeof factsIn !== 'object' || Array.isArray(factsIn)) return fail('Incomplete inspection data.');
      if (!Array.isArray(cats) || cats.length !== CATEGORIES.length || !CATEGORIES.every((c) => cats.includes(c.id))) {
        return fail('All inspection categories must be completed.');
      }

      const facts: Record<string, any> = {};
      for (const key of PROBE_KEYS) facts[key] = sanitizeFact(factsIn[key]);
      if (!/^[a-f0-9]{64}$/.test(String(facts.fingerprint || ''))) return fail('Machine fingerprint is missing.');

      // Real duplicate detection: same hardware fingerprint on another completed inspection.
      const dup = await client.query(
        'SELECT id FROM sessions WHERE id <> $1 AND completed_at IS NOT NULL AND excluded = false AND fingerprint = $2 AND (hidden = false OR created_by = $3) LIMIT 1',
        [row.id, facts.fingerprint, row.created_by],
      );
      facts.duplicateFingerprint = dup.rows[0] ? dup.rows[0].id : null;

      const rulesRes = await client.query('SELECT * FROM rules WHERE enabled = true ORDER BY sort, id');
      const findings = evaluateRules(facts, rulesRes.rows);
      const { verdict, score } = computeVerdict(findings);

      const updated = await client.query(
        `UPDATE sessions SET
           status = 'COMPLETED', facts = $2::jsonb, fingerprint = $3, findings = $4::jsonb, verdict = $5, score = $6,
           completed_at = now(), progress = $7::jsonb, categories = $8::jsonb, agent_version = COALESCE($9, agent_version)
         WHERE id = $1 RETURNING *`,
        [
          row.id, JSON.stringify(facts), facts.fingerprint, JSON.stringify(findings), verdict, score,
          JSON.stringify({ done: TOTAL_PROBES, total: TOTAL_PROBES, percent: 100, category: 'COMPLETE', probe: null }),
          JSON.stringify(cats), cleanString(ctx.body.agentVersion, 40) || null,
        ],
      );
      await refreshExclusions(client);
      const type = verdict === 'CLEAN' ? 'success' : verdict === 'REVIEW' ? 'warning' : 'danger';
      await logEvent(client, row.id, `Inspection complete — verdict ${verdict} · integrity ${score}% · ${findings.length} finding(s)`, type);
      await client.query('COMMIT');
      notifyStaff();
      return json({ result: buildResult(updated.rows[0], findings) });
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  });
}
