'use client';

import { useState } from 'react';
import Pill from '@/components/Pill';
import { useStaff } from './Provider';
import { SEV_META } from './format';

export default function SettingsPage() {
  const { state, act } = useStaff();
  const me = state.me;
  const admin = me.role === 'ADMIN';
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pwError, setPwError] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pattern, setPattern] = useState('');
  const [reason, setReason] = useState('');

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwError('');
    if (next.length < 8) { setPwError('The new password must have at least 8 characters.'); return; }
    if (next !== confirm) { setPwError('The new password and confirmation do not match.'); return; }
    setPwBusy(true);
    const r = await act('/api/auth/password', 'POST', { current, next }, 'Password updated.');
    setPwBusy(false);
    if (r.ok) { setCurrent(''); setNext(''); setConfirm(''); }
    else setPwError(r.data.error || 'Could not update the password.');
  }

  async function addExclusion(e: React.FormEvent) {
    e.preventDefault();
    if (pattern.trim().length < 2) return;
    const r = await act('/api/staff/exclusions', 'POST', { pattern: pattern.trim(), reason: reason.trim() }, 'Exclusion added.');
    if (r.ok) { setPattern(''); setReason(''); }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p>Account security, session exclusions{admin ? ', detection rules' : ''} and system information.</p>
        </div>
      </div>

      <div className="two-col">
        <div className="panel glass">
          <div className="panel-head"><h2>MY ACCOUNT</h2><Pill text={admin ? 'ADMINISTRATOR' : 'PC CHECKER'} cls={admin ? 'pill-high' : 'pill-scan'} /></div>
          <div className="about-grid" style={{ marginBottom: 14 }}>
            <div><span>DISPLAY NAME</span><b>{me.displayName}</b></div>
            <div><span>USERNAME</span><b>{me.username}</b></div>
            <div><span>ROLE</span><b>{admin ? 'Administrator' : 'PC Checker'}</b></div>
            <div><span>STATUS</span><b>Active</b></div>
          </div>
          <form onSubmit={changePassword} autoComplete="off">
            <div className="side-section">CHANGE PASSWORD</div>
            <label className="field"><span>CURRENT PASSWORD</span><input type="password" maxLength={100} required value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" /></label>
            <div className="field-row">
              <label className="field"><span>NEW PASSWORD</span><input type="password" minLength={8} maxLength={100} required value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" /></label>
              <label className="field"><span>CONFIRM NEW PASSWORD</span><input type="password" minLength={8} maxLength={100} required value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" /></label>
            </div>
            <p className="form-error" role="alert">{pwError}</p>
            <button type="submit" className="btn btn-primary btn-small" disabled={pwBusy}>{pwBusy ? 'UPDATING…' : 'UPDATE PASSWORD'}</button>
          </form>
        </div>

        <div className="panel glass">
          <div className="panel-head"><h2>SESSION EXCLUSIONS</h2><span className="panel-sub">{state.exclusions.length} ACTIVE</span></div>
          <p className="muted small" style={{ marginTop: 0 }}>Excluded sessions are flagged and removed from the network statistics. A pattern matches a session fingerprint prefix or a session label (case-insensitive substring).</p>
          <div className="exclusion-list" style={{ marginBottom: 10 }}>
            {state.exclusions.length === 0 && <p className="muted small">No exclusions defined.</p>}
            {state.exclusions.map((ex: any) => (
              <div key={ex.id} className="excl-item">
                <div><code>{ex.pattern}</code><span>{ex.reason || 'No reason'}</span></div>
                <button type="button" className="icon-btn" title="Remove exclusion" onClick={() => act(`/api/staff/exclusions/${encodeURIComponent(ex.id)}`, 'DELETE', undefined, 'Exclusion removed.')}>✕</button>
              </div>
            ))}
          </div>
          <form className="exclusion-form" onSubmit={addExclusion} autoComplete="off">
            <input type="text" placeholder="Fingerprint prefix or label" maxLength={120} value={pattern} onChange={(e) => setPattern(e.target.value)} aria-label="Exclusion pattern" />
            <input type="text" placeholder="Reason (optional)" maxLength={120} value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Exclusion reason" />
            <button className="btn btn-small btn-ghost" type="submit">ADD EXCLUSION</button>
          </form>
        </div>
      </div>

      <div className="panel glass" style={{ marginTop: 16 }}>
        <div className="panel-head"><h2>DETECTION RULES</h2><span className="panel-sub">{admin ? `${(state.rules || []).length} RULES · ${state.totalProbes} PROBES` : 'ADMIN ONLY'}</span></div>
        {!admin || !state.rules ? (
          <div className="notice">Detection rules are configured from the server rule engine. Only administrators can change rule severity or enable/disable rules. The desktop checker reports raw observations; verdicts are always computed on the server.</div>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>RULE</th><th>CATEGORY</th><th>SEVERITY</th><th>STATUS</th></tr></thead>
              <tbody>
                {state.rules.map((r: any) => (
                  <tr key={r.id} className={r.enabled ? '' : 'row-dim'}>
                    <td>
                      <b>{r.name}</b>
                      <div className="cell-sub">{r.description}</div>
                      <div className="cell-sub mono">{r.id}</div>
                    </td>
                    <td><Pill text={String(r.category || '').toUpperCase()} cls="pill-scan" /></td>
                    <td>
                      <select className="mini-select" value={r.severity} onChange={(e) => act(`/api/staff/rules/${encodeURIComponent(r.id)}`, 'PATCH', { severity: e.target.value }, 'Rule severity updated.')} aria-label={`Severity for ${r.name}`}>
                        {['LOW', 'MEDIUM', 'HIGH'].map((sev) => <option key={sev} value={sev}>{sev}</option>)}
                      </select>
                      <div style={{ marginTop: 4 }}><Pill text={r.severity} cls={SEV_META[r.severity] || ''} /></div>
                    </td>
                    <td>
                      <button type="button" className={`btn btn-tiny ${r.enabled ? 'btn-ok' : 'btn-ghost'}`} onClick={() => act(`/api/staff/rules/${encodeURIComponent(r.id)}`, 'PATCH', { enabled: !r.enabled }, r.enabled ? 'Rule disabled.' : 'Rule enabled.')}>{r.enabled ? 'ENABLED' : 'DISABLED'}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="panel glass" style={{ marginTop: 16 }}>
        <div className="panel-head"><h2>SECURITY &amp; ARCHITECTURE</h2><span className="panel-sub">SERVER-SIDE</span></div>
        <div className="steps-grid">
          <div className="step-card"><span className="step-n">01</span><b>SERVER-SIDE SECRETS</b><p>Database credentials, the session signing secret and the rule engine stay on the server. The desktop checker only receives a short-lived player token after code verification.</p></div>
          <div className="step-card"><span className="step-n">02</span><b>ONE-TIME CODES</b><p>Inspection codes are stored hashed, expire automatically and work once. Issuing a new code revokes the previous one.</p></div>
          <div className="step-card"><span className="step-n">03</span><b>CONSENT REQUIRED</b><p>A player session moves from WAITING to SCANNING only after the desktop app records explicit player consent.</p></div>
          <div className="step-card"><span className="step-n">04</span><b>ZERO-TRUST VERDICT</b><p>The desktop reports raw observations as facts. The server evaluates {state.totalProbes} probes across {state.categories.length} categories against the enabled rules.</p></div>
        </div>
      </div>
    </>
  );
}
