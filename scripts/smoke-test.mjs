// OBLIVION VIEW WEB — end-to-end API + WebSocket smoke test.
// Usage: node scripts/smoke-test.mjs [baseUrl]
// Requires the server to be running and the bootstrap admin to exist (npm run db:setup).

const BASE = (process.argv[2] || process.env.OV_BASE_URL || 'http://127.0.0.1:4173').replace(/\/$/, '');
const ADMIN_USER = process.env.OV_ADMIN_USER || 'admin';
const ADMIN_PASS = process.env.OV_ADMIN_PASSWORD || '';

let passed = 0;
let failed = 0;
const failures = [];
function check(name, cond, detail) {
  if (cond) { passed++; console.log('  ok   ' + name); }
  else { failed++; failures.push(name + (detail ? ' — ' + JSON.stringify(detail) : '')); console.log('  FAIL ' + name + (detail ? ' — ' + JSON.stringify(detail) : '')); }
}

async function api(method, path, { cookie, body, token, expect } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(BASE + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }
  const statusOk = expect === undefined ? res.ok : Array.isArray(expect) ? expect.includes(res.status) : res.status === expect;
  if (!statusOk) console.log(`    [${method} ${path}] status ${res.status}`, typeof data === 'string' ? data.slice(0, 120) : data);
  return { status: res.status, data, headers: res.headers, ok: statusOk };
}

function cookieOf(res) {
  const raw = res.headers.get('set-cookie') || '';
  const m = raw.match(/ov_session=[^;]+/);
  return m ? m[0] : '';
}

import { createHash, randomBytes } from 'node:crypto';
const randFp = () => createHash('sha256').update(randomBytes(16)).digest('hex');
const FP1 = randFp(); // shared by the clean run and the duplicate-fingerprint run
const FP3 = randFp();
const FP6 = randFp();

const ALL_CATS = ['IDENTITY', 'SYSTEM', 'PROCESSES', 'CITIZENFX', 'FIVEM_FILES', 'INTEGRITY'];
const cleanFacts = (fp) => ({
  machineName: 'SMOKE-PC', userName: 'tester', osVersion: 'Windows 11 Pro 24H2 (build 26100)', locale: 'en-US / Europe/Paris',
  cpuName: 'AMD Ryzen 7 5800X', cpuCores: 16, ramGb: 32, gpuName: 'NVIDIA GeForce RTX 3070', osArchitecture: 'X64', virtualMachine: false,
  processCount: 184, suspiciousProcesses: [], debuggerPresent: false,
  fivemInstalled: true, fivemPath: 'C:\\Users\\tester\\AppData\\Local\\FiveM', fivemUntrustedBinaries: [], fivemProxyDlls: [],
  fivemPlugins: ['d3dcompiler_47.dll'], fivemUnexpectedPlugins: [], fivemAsiFiles: [], fivemUnsignedModules: [], fivemSuspiciousModules: [],
  fivemBaselineChecked: true, fivemCoreModified: [], fivemCacheModified: [],
  fingerprint: fp, agentVersion: '1.0.0',
});

async function runPlayerFlow(code, facts, { stopAtConsent = false } = {}) {
  const v = await api('POST', '/api/player/verify', { body: { code, deviceId: 'smoke-device', deviceName: 'SMOKE-PC', agentVersion: '1.0.0' }, expect: 200 });
  const token = v.data.playerToken;
  if (stopAtConsent) return { v, token };
  await api('POST', '/api/player/consent', { token, body: { consent: true }, expect: 200 });
  await api('POST', '/api/player/progress', { token, body: { done: 13, total: 27, category: 'CITIZENFX', probe: 'fivemPlugins' }, expect: 200 });
  const c = await api('POST', '/api/player/complete', { token, body: { consent: true, facts, categories: ALL_CATS, agentVersion: '1.0.0' }, expect: 200 });
  return { v, token, complete: c };
}

async function main() {
  console.log('OBLIVION VIEW WEB smoke test → ' + BASE);

  // --- unauthenticated guards & pages
  let r = await api('GET', '/api/staff/state', { expect: 401 });
  check('staff/state requires auth (401)', r.status === 401);
  r = await api('GET', '/api/auth/me', { expect: 401 });
  check('auth/me requires auth (401)', r.status === 401);
  r = await api('POST', '/api/auth/login', { body: { username: ADMIN_USER, password: 'wrong-password' }, expect: 401 });
  check('login rejects wrong password', r.status === 401);
  const home = await fetch(BASE + '/', { redirect: 'manual' });
  check('/ redirects to /login when signed out', home.status >= 300 && home.status < 400 && /\/login/.test(home.headers.get('location') || ''), home.status);
  const loginPage = await fetch(BASE + '/login');
  check('/login renders (200)', loginPage.status === 200 && (await loginPage.text()).includes('OBLIVION VIEW'));
  const dash = await fetch(BASE + '/dashboard', { redirect: 'manual' });
  check('/dashboard redirects to /login when signed out', dash.status >= 300 && dash.status < 400 && /\/login/.test(dash.headers.get('location') || ''), dash.status);

  // --- admin login
  r = await api('POST', '/api/auth/login', { body: { username: ADMIN_USER, password: ADMIN_PASS }, expect: 200 });
  const adminCookie = cookieOf(r);
  check('admin login sets ov_session cookie', r.status === 200 && adminCookie.length > 10 && r.data.user.role === 'ADMIN');
  if (!adminCookie) { finish(); return; }

  r = await api('GET', '/api/auth/me', { cookie: adminCookie, expect: 200 });
  check('auth/me returns admin user', r.data.user && r.data.user.username === ADMIN_USER);

  r = await api('GET', '/api/staff/state', { cookie: adminCookie, expect: 200 });
  const st0 = r.data;
  check('staff/state has 14 rules, categories, totalProbes=27', Array.isArray(st0.rules) && st0.rules.length === 14 && st0.categories.length === 6 && st0.totalProbes === 27, { rules: st0.rules && st0.rules.length });
  const adminDash = await fetch(BASE + '/dashboard', { headers: { Cookie: adminCookie }, redirect: 'manual' });
  const adminDashHtml = adminDash.status === 200 ? await adminDash.text() : '';
  check('dashboard renders for signed-in admin', adminDash.status === 200 && adminDashHtml.includes('INSPECTION SESSIONS'));

  // --- WebSocket live updates
  let wsOk = false, wsSnapshot = null, wsLive = false;
  try {
    const { default: WebSocket } = await import('ws');
    const badWs = new WebSocket(BASE.replace(/^http/, 'ws') + '/ws');
    const badResult = await new Promise((resolve) => { badWs.on('open', () => resolve('open')); badWs.on('error', () => resolve('rejected')); setTimeout(() => resolve('timeout'), 2500); });
    check('WebSocket rejects unauthenticated clients', badResult === 'rejected');
    const ws = new WebSocket(BASE.replace(/^http/, 'ws') + '/ws', { headers: { Cookie: adminCookie } });
    wsSnapshot = await new Promise((resolve) => {
      ws.on('message', (buf) => { try { const m = JSON.parse(String(buf)); if (m.type === 'snapshot') resolve(m.data); } catch { /* ignore */ } });
      ws.on('error', () => resolve(null));
      setTimeout(() => resolve(null), 3500);
    });
    wsOk = !!wsSnapshot && !!wsSnapshot.me;
    const livePromise = new Promise((resolve) => {
      const handler = (buf) => { try { const m = JSON.parse(String(buf)); if (m.type === 'snapshot' && m.data.sessions.some((s) => s.label === 'WS live update')) resolve(true); } catch { /* ignore */ } };
      ws.on('message', handler);
      setTimeout(() => resolve(false), 3500);
    });
    const wsSession = await api('POST', '/api/staff/sessions', { cookie: adminCookie, body: { label: 'WS live update', playerName: 'socket test', expiresMinutes: 15 }, expect: 201 });
    wsLive = await livePromise;
    check('WebSocket authenticates staff cookie and sends snapshot', wsOk);
    check('WebSocket pushes live snapshot after a change', wsLive);
    ws.close();
    if (wsSession.ok) await api('POST', `/api/staff/sessions/${wsSession.data.session.id}/close`, { cookie: adminCookie, body: {}, expect: 200 });
  } catch (e) {
    check('WebSocket tests ran', false, String(e));
  }

  // --- session 1: clean flow
  r = await api('POST', '/api/staff/sessions', { cookie: adminCookie, body: { label: 'Smoke clean inspection', playerName: 'Player One', expiresMinutes: 30, notes: 'smoke' }, expect: 201 });
  const s1 = r.data.session;
  const code1 = r.data.code;
  check('create session returns session + OV-XXXX-XXXX code', r.status === 201 && /^OV-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(code1.value) && s1.status === 'WAITING' && !!s1.code && s1.code.value === code1.value, { rstatus: r.status, code1, codeValueOk: /^OV-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(code1.value), s1code: s1.code, s1status: s1.status });

  r = await api('POST', '/api/staff/sessions', { cookie: adminCookie, body: { label: 'Two', expiresMinutes: 10 }, expect: 201 });
  r = await api('POST', '/api/staff/sessions', { cookie: adminCookie, body: { playerName: 'x' }, expect: 400 });
  check('session label is required', r.status === 400);

  r = await api('POST', '/api/player/verify', { body: { code: 'OV-0000-0000' }, expect: 400 });
  check('verify rejects unknown code (400)', r.status === 400);
  r = await api('POST', '/api/player/verify', { body: { code: 'nonsense' }, expect: 400 });
  check('verify rejects malformed code (400)', r.status === 400);
  r = await api('GET', '/api/player/session', { expect: 401 });
  check('player/session requires bearer token', r.status === 401);

  // reissue code for s1 → old code revokes
  const oldCode1 = code1.value;
  r = await api('POST', `/api/staff/sessions/${s1.id}/code`, { cookie: adminCookie, body: {}, expect: 200 });
  const code1b = r.data.code.value;
  r = await api('POST', '/api/player/verify', { body: { code: oldCode1 }, expect: 400 });
  check('reissued code revokes the previous code', r.status === 400 && code1b !== oldCode1);

  const flow1 = await runPlayerFlow(code1b, cleanFacts(FP1));
  check('verify returns playerToken + session info', flow1.v.status === 200 && flow1.v.data.playerToken && flow1.v.data.session.id === s1.id && flow1.v.data.totalProbes === 27);
  r = await api('POST', '/api/player/verify', { body: { code: code1b }, expect: 400 });
  check('one-time code cannot be reused', r.status === 400);
  check('clean facts → verdict CLEAN, score 100, 0 findings', flow1.complete.data.result.verdict === 'CLEAN' && flow1.complete.data.result.score === 100 && flow1.complete.data.result.findingsCount === 0, flow1.complete.data);

  r = await api('GET', '/api/staff/state', { cookie: adminCookie, expect: 200 });
  const done1 = r.data.sessions.find((s) => s.id === s1.id);
  check('staff state shows session COMPLETED/CLEAN with facts', done1 && done1.status === 'COMPLETED' && done1.verdict === 'CLEAN' && done1.facts && done1.facts.machineName === 'SMOKE-PC' && done1.progress.percent === 100);
  check('event log recorded session lifecycle', r.data.events.some((e) => e.sessionId === s1.id && /Inspection complete/.test(e.message)));

  // --- session 2: duplicate fingerprint → REVIEW
  r = await api('POST', '/api/staff/sessions', { cookie: adminCookie, body: { label: 'Smoke duplicate fingerprint', expiresMinutes: 20 }, expect: 201 });
  const s2 = r.data.session, code2 = r.data.code.value;
  const flow2 = await runPlayerFlow(code2, cleanFacts(FP1));
  const dupFinding = flow2.complete.data.result.findings.find((f) => f.key === undefined && /Duplicate machine fingerprint/.test(f.name));
  check('duplicate fingerprint → REVIEW with duplicate finding', flow2.complete.data.result.verdict === 'REVIEW' && dupFinding && dupFinding.severity === 'MEDIUM' && flow2.complete.data.result.score === 85, flow2.complete.data.result);

  // --- session 3: suspicious facts → SUSPICIOUS
  r = await api('POST', '/api/staff/sessions', { cookie: adminCookie, body: { label: 'Smoke suspicious machine', playerName: 'Player Three', expiresMinutes: 20 }, expect: 201 });
  const s3 = r.data.session, code3 = r.data.code.value;
  const susFacts = cleanFacts(FP3);
  Object.assign(susFacts, { debuggerPresent: true, fivemProxyDlls: ['dxgi.dll', 'version.dll'], fivemUnexpectedPlugins: ['unknown_helper.dll'], fivemCoreModified: ['FiveM.app/FiveM.exe'], cpuCores: 1, ramGb: 2 });
  const flow3 = await runPlayerFlow(code3, susFacts);
  const res3 = flow3.complete.data.result;
  check('suspicious facts → SUSPICIOUS verdict with HIGH findings', res3.verdict === 'SUSPICIOUS' && res3.findings.filter((f) => f.severity === 'HIGH').length === 3 && res3.score === 0, res3);
  r = await api('GET', '/api/staff/state', { cookie: adminCookie, expect: 200 });
  const done3 = r.data.sessions.find((s) => s.id === s3.id);
  check('findings stored with PENDING status on session', done3 && done3.findings.length === 6 && done3.findings.every((f) => f.status === 'PENDING'), done3 && done3.findings && done3.findings.length);

  // --- findings review
  const fid = done3.findings[0].id;
  r = await api('POST', `/api/staff/sessions/${s3.id}/findings/${fid}/review`, { cookie: adminCookie, body: { status: 'CONFIRMED' }, expect: 200 });
  check('admin can confirm a finding', r.status === 200);
  r = await api('POST', `/api/staff/sessions/${s3.id}/findings/${fid}/review`, { cookie: adminCookie, body: { status: 'BOGUS' }, expect: 400 });
  check('invalid review status rejected (400)', r.status === 400);
  r = await api('GET', '/api/staff/state', { cookie: adminCookie, expect: 200 });
  const rev3 = r.data.sessions.find((s) => s.id === s3.id).findings[0];
  check('finding review persisted (CONFIRMED)', rev3.status === 'CONFIRMED' && rev3.reviewedAt);

  // --- consent declined → session CLOSED, code revoked
  r = await api('POST', '/api/staff/sessions', { cookie: adminCookie, body: { label: 'Smoke declined consent', expiresMinutes: 15 }, expect: 201 });
  const s4 = r.data.session, code4 = r.data.code.value;
  const v4 = await api('POST', '/api/player/verify', { body: { code: code4 }, expect: 200 });
  r = await api('POST', '/api/player/consent', { token: v4.data.playerToken, body: { consent: false }, expect: 200 });
  check('declining consent cancels the session', r.data.cancelled === true);
  r = await api('GET', '/api/staff/state', { cookie: adminCookie, expect: 200 });
  check('declined session is CLOSED and reports cancelled event', r.data.sessions.find((s) => s.id === s4.id).status === 'CLOSED' && r.data.events.some((e) => e.sessionId === s4.id && /declined consent/.test(e.message)));

  // --- close session revokes codes & stops scanning player
  r = await api('POST', '/api/staff/sessions', { cookie: adminCookie, body: { label: 'Smoke closed mid scan', expiresMinutes: 15 }, expect: 201 });
  const s5 = r.data.session, code5 = r.data.code.value;
  const v5 = await api('POST', '/api/player/verify', { body: { code: code5 }, expect: 200 });
  r = await api('POST', `/api/staff/sessions/${s5.id}/close`, { cookie: adminCookie, body: {}, expect: 200 });
  check('staff can close a scanning session', r.status === 200);
  r = await api('POST', '/api/player/progress', { token: v5.data.playerToken, body: { done: 3, total: 27, category: 'IDENTITY', probe: 'machineName' }, expect: 409 });
  check('closed session rejects further player progress (409)', r.status === 409);
  r = await api('POST', `/api/staff/sessions/${s5.id}/close`, { cookie: adminCookie, body: {}, expect: 409 });
  check('closing an already closed session returns 409', r.status === 409);

  // --- exclusions
  const exclPattern = 'smoke clean insp';
  r = await api('POST', '/api/staff/exclusions', { cookie: adminCookie, body: { pattern: exclPattern, reason: 'Smoke test exclusion' }, expect: 200 });
  check('admin can add an exclusion', r.status === 200);
  r = await api('POST', '/api/staff/exclusions', { cookie: adminCookie, body: { pattern: exclPattern, reason: 'dup' }, expect: 409 });
  check('duplicate exclusion rejected (409)', r.status === 409);
  r = await api('GET', '/api/staff/state', { cookie: adminCookie, expect: 200 });
  const excl1 = r.data.exclusions.find((e) => e.pattern.toLowerCase() === exclPattern);
  const s1view = r.data.sessions.find((s) => s.id === s1.id);
  const cleanCount = r.data.stats.clean;
  check('exclusion flags matching session and removes it from stats', !!excl1 && s1view.excluded === true && r.data.stats.clean === cleanCount, { excluded: s1view && s1view.excluded, cleanCount });
  if (excl1) {
    r = await api('DELETE', `/api/staff/exclusions/${excl1.id}`, { cookie: adminCookie, expect: 200 });
    check('admin can remove an exclusion', r.status === 200);
  }

  // --- rules
  r = await api('GET', '/api/staff/rules', { cookie: adminCookie, expect: 200 });
  const ruleDebugger = r.data.rules.find((x) => x.id === 'rule_debugger');
  r = await api('PATCH', '/api/staff/rules/rule_debugger', { cookie: adminCookie, body: { severity: 'MEDIUM', enabled: false }, expect: 200 });
  check('admin can update rule severity and toggle', r.data.rule.severity === 'MEDIUM' && r.data.rule.enabled === false);
  await api('PATCH', '/api/staff/rules/rule_debugger', { cookie: adminCookie, body: { severity: ruleDebugger.severity, enabled: ruleDebugger.enabled }, expect: 200 });

  // --- PC Checker account & RBAC
  const uname = 'smoke' + Math.random().toString(36).slice(2, 7);
  r = await api('POST', '/api/staff/users', { cookie: adminCookie, body: { username: uname, displayName: 'Smoke Checker', password: 'CheckerPass!123' }, expect: 201 });
  const checker = r.data.user;
  check('admin creates a PC Checker account', r.status === 201 && checker.role === 'CHECKER');
  r = await api('POST', '/api/staff/users', { cookie: adminCookie, body: { username: uname, displayName: 'Dup', password: 'CheckerPass!123' }, expect: 409 });
  check('duplicate username rejected (409)', r.status === 409);
  r = await api('POST', '/api/staff/users', { cookie: adminCookie, body: { username: 'shortpw', password: '123' }, expect: 400 });
  check('weak password rejected (400)', r.status === 400);

  r = await api('POST', '/api/auth/login', { body: { username: uname, password: 'CheckerPass!123' }, expect: 200 });
  const checkerCookie = cookieOf(r);
  check('PC Checker can sign in', r.data.user && r.data.user.role === 'CHECKER' && checkerCookie.length > 10);

  r = await api('GET', '/api/staff/state', { cookie: checkerCookie, expect: 200 });
  check('checker state hides rules and other sessions', r.data.rules === null && r.data.sessions.every((s) => s.assignedTo === checker.id) && r.data.sessions.length === 0);
  r = await api('GET', '/api/staff/users', { cookie: checkerCookie, expect: 403 });
  check('checker cannot list staff accounts (403)', r.status === 403);
  r = await api('PATCH', `/api/staff/users/${checker.id}`, { cookie: checkerCookie, body: { active: true }, expect: 403 });
  check('checker cannot manage accounts (403)', r.status === 403);
  r = await api('PATCH', '/api/staff/rules/rule_debugger', { cookie: checkerCookie, body: { severity: 'LOW' }, expect: 403 });
  check('checker cannot edit rules (403)', r.status === 403);
  r = await api('POST', '/api/staff/exclusions', { cookie: checkerCookie, body: { pattern: 'r', reason: 'x' }, expect: 400 });
  check('checker exclusion input validated', r.status === 400);
  r = await api('POST', `/api/staff/sessions/${s1.id}/close`, { cookie: checkerCookie, body: {}, expect: 404 });
  check('checker cannot touch unassigned session (404)', r.status === 404);

  r = await api('POST', '/api/staff/sessions', { cookie: checkerCookie, body: { label: 'Checker own session', expiresMinutes: 15, assignedTo: 'someone-else' }, expect: 201 });
  const s6 = r.data.session, code6 = r.data.code.value;
  check('checker session is force-assigned to the checker', s6.assignedTo === checker.id && s6.assigneeName === 'Smoke Checker');
  r = await api('POST', `/api/staff/sessions/${s6.id}/assign`, { cookie: adminCookie, body: { assignedTo: checker.id }, expect: 200 });
  check('admin can assign a session', r.status === 200);

  r = await api('GET', '/api/staff/state', { cookie: checkerCookie, expect: 200 });
  check('checker sees only own session', r.data.sessions.length === 1 && r.data.sessions[0].id === s6.id);
  const flow6 = await runPlayerFlow(code6, cleanFacts(FP6));
  check('checker-owned session completes', flow6.complete.data.result.verdict === 'CLEAN');
  r = await api('POST', `/api/staff/sessions/${s6.id}/findings/none/review`, { cookie: checkerCookie, body: { status: 'CONFIRMED' }, expect: 404 });
  check('unknown finding id returns 404', r.status === 404);

  // --- account update & disable
  r = await api('PATCH', `/api/staff/users/${checker.id}`, { cookie: adminCookie, body: { displayName: 'Smoke Checker 2' }, expect: 200 });
  check('admin can update checker display name', r.data.user.displayName === 'Smoke Checker 2');
  r = await api('PATCH', `/api/staff/users/${checker.id}`, { cookie: adminCookie, body: { active: false }, expect: 200 });
  r = await api('GET', '/api/staff/state', { cookie: checkerCookie, expect: 401 });
  check('disabled checker session is rejected (401)', r.status === 401);
  r = await api('POST', '/api/auth/login', { body: { username: uname, password: 'CheckerPass!123' }, expect: 401 });
  check('disabled checker cannot sign in', r.status === 401);

  // --- password change & logout
  r = await api('POST', '/api/auth/password', { cookie: adminCookie, body: { current: 'not-the-password', next: 'WhateverPass123' }, expect: 400 });
  check('password change checks current password', r.status === 400);
  r = await api('POST', '/api/auth/logout', { cookie: adminCookie, body: {}, expect: 200 });
  check('logout clears the cookie', /ov_session=;|ov_session=($|;)/.test(r.headers.get('set-cookie') || '') || /Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(r.headers.get('set-cookie') || ''), r.headers.get('set-cookie'));

  // --- csrf style header check: unknown route
  r = await api('GET', '/api/does-not-exist', { expect: 404 });
  check('unknown API route returns 404 JSON', r.status === 404 && typeof r.data === 'object' && typeof r.data.error === 'string');

  finish();
}

function finish() {
  console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
  if (failed) { for (const f of failures) console.log('  - ' + f); process.exitCode = 1; }
}

main().catch((e) => { console.error('SMOKE TEST CRASHED:', e); process.exitCode = 1; });
