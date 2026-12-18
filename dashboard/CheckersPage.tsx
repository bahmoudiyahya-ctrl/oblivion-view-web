'use client';

import { useState } from 'react';
import Pill from '@/components/Pill';
import { useStaff } from './Provider';
import { ResetPasswordDialog } from './dialogs';
import { fmtDateTime, timeAgo } from './format';

function AddCheckerDialog() {
  const { act, closeModal, toast } = useStaff();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState('');

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setBusy(true);
    const fd = new FormData(e.currentTarget);
    const r = await act('/api/staff/users', 'POST', { username: fd.get('username'), displayName: fd.get('displayName'), password: fd.get('password') });
    setBusy(false);
    if (!r.ok) { setError(r.data.error || 'Could not create the account.'); return; }
    toast(`PC Checker account "${r.data.user.username}" created.`, 'success');
    closeModal();
  }

  return (
    <>
      <div className="modal-head"><h3>ADD PC CHECKER</h3><button type="button" className="icon-btn" onClick={closeModal} aria-label="Close">✕</button></div>
      <p className="modal-sub">New accounts get the PC Checker role. They only see the sessions assigned to them and can never access detection rules or account management.</p>
      <form onSubmit={onSubmit} autoComplete="off">
        <div className="field-row">
          <label className="field"><span>DISPLAY NAME *</span><input name="displayName" type="text" maxLength={60} required placeholder="e.g. Sam Carter" /></label>
          <label className="field"><span>USERNAME *</span><input name="username" type="text" maxLength={24} required placeholder="sam.carter" pattern="[a-zA-Z0-9_.\-]{3,24}" /></label>
        </div>
        <label className="field"><span>PASSWORD (MIN 8 CHARACTERS) *</span>
          <div className="input-row">
            <input name="password" type="text" minLength={8} maxLength={100} required value={pw} onChange={(e) => setPw(e.target.value)} />
            <button type="button" className="btn btn-tiny btn-ghost" onClick={() => {
              const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
              const buf = new Uint8Array(14);
              window.crypto.getRandomValues(buf);
              let out = '';
              for (let i = 0; i < buf.length; i++) out += abc[buf[i] % abc.length];
              setPw(out);
            }}>GENERATE</button>
          </div>
        </label>
        <p className="form-error" role="alert">{error}</p>
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={closeModal}>CANCEL</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'WORKING…' : 'CREATE ACCOUNT'}</button>
        </div>
      </form>
    </>
  );
}

export default function CheckersPage() {
  const { state, act, openModal } = useStaff();
  const me = state.me;

  if (me.role !== 'ADMIN') {
    return (
      <>
        <div className="page-head">
          <div><h1>PC Checkers</h1><p>Your profile and permissions.</p></div>
        </div>
        <div className="panel glass">
          <div className="panel-head"><h2>YOUR ACCOUNT</h2><span className="panel-sub">ROLE: PC CHECKER</span></div>
          <div className="about-grid">
            <div><span>DISPLAY NAME</span><b>{me.displayName}</b></div>
            <div><span>USERNAME</span><b>{me.username}</b></div>
            <div><span>ROLE</span><b>PC Checker</b></div>
            <div><span>STATUS</span><b>Active</b></div>
          </div>
          <div className="notice">PC Checker permissions: view and manage sessions assigned to you, issue and revoke one-time codes for your sessions, review findings on your sessions, close your sessions and view your reports. Account management, rule configuration and session assignment require an administrator.</div>
        </div>
      </>
    );
  }

  const admins = state.staff.filter((u) => u.role === 'ADMIN');
  const checkers = state.staff.filter((u) => u.role === 'CHECKER');
  const sessionCount = (userId: string) => state.sessions.filter((s: any) => s.assignedTo === userId && s.status !== 'CLOSED').length;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>PC Checkers</h1>
          <p>Staff accounts, roles and permissions. Every account here can open this dashboard. Players never get accounts here.</p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn-primary" onClick={() => openModal(<AddCheckerDialog />)}><span className="btn-plus">+</span> ADD PC CHECKER</button>
        </div>
      </div>

      <div className="panel glass">
        <div className="panel-head"><h2>PC CHECKER ACCOUNTS</h2><span className="panel-sub">{checkers.length} ACCOUNT{checkers.length === 1 ? '' : 'S'}</span></div>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr><th>CHECKER</th><th>ROLE</th><th>STATUS</th><th>OPEN SESSIONS</th><th>LAST LOGIN</th><th>CREATED</th><th>ACTIONS</th></tr>
            </thead>
            <tbody>
              {checkers.map((u) => (
                <tr key={u.id} className={u.active ? '' : 'row-dim'}>
                  <td>
                    <div className="user-cell">
                      <div className="side-avatar small">{u.displayName.trim().charAt(0).toUpperCase()}</div>
                      <div><b>{u.displayName}</b><div className="cell-sub">@{u.username}</div></div>
                    </div>
                  </td>
                  <td><Pill text="PC CHECKER" cls="pill-scan" /></td>
                  <td><Pill text={u.active ? 'ACTIVE' : 'DISABLED'} cls={u.active ? 'pill-clean' : 'pill-closed'} /></td>
                  <td>{sessionCount(u.id)}</td>
                  <td>{u.lastLoginAt ? timeAgo(u.lastLoginAt) : <span className="muted">Never</span>}</td>
                  <td>{fmtDateTime(u.createdAt)}</td>
                  <td>
                    <div className="cell-actions">
                      <button type="button" className="btn btn-tiny btn-ghost" onClick={() => openModal(<ResetPasswordDialog user={u} />)}>RESET PASSWORD</button>
                      <button type="button" className={`btn btn-tiny ${u.active ? 'btn-danger-ghost' : 'btn-ok'}`} onClick={() => act(`/api/staff/users/${encodeURIComponent(u.id)}`, 'PATCH', { active: !u.active }, u.active ? 'Account disabled.' : 'Account enabled.')}>{u.active ? 'DISABLE' : 'ENABLE'}</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {checkers.length === 0 && <div className="empty-block"><h3>NO PC CHECKER ACCOUNTS</h3><p>Add a PC Checker account to let another staff member manage inspections.</p></div>}
        </div>
      </div>

      <div className="two-col" style={{ marginTop: 16 }}>
        <div className="panel glass">
          <div className="panel-head"><h2>ADMINISTRATORS</h2><span className="panel-sub">FULL ACCESS</span></div>
          {admins.map((u) => (
            <div key={u.id} className="excl-item">
              <div><b>{u.displayName}</b><span>@{u.username} · {u.id === me.id ? 'You' : 'Administrator'}</span></div>
              <Pill text="ADMIN" cls="pill-high" />
            </div>
          ))}
          <p className="muted small" style={{ marginTop: 10 }}>Administrator accounts are created only by the bootstrap script on the server. They manage rules, exclusions, session assignment and staff accounts.</p>
        </div>
        <div className="panel glass">
          <div className="panel-head"><h2>ROLE &amp; PERMISSION MATRIX</h2><span className="panel-sub">RBAC</span></div>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>CAPABILITY</th><th>ADMIN</th><th>PC CHECKER</th></tr></thead>
              <tbody>
                {[
                  ['View all sessions and reports', true, false],
                  ['Manage assigned sessions', true, 'assigned'],
                  ['Issue / revoke one-time codes', true, 'assigned'],
                  ['Review findings', true, 'assigned'],
                  ['Create session exclusions', true, true],
                  ['Assign sessions to staff', true, false],
                  ['Manage PC Checker accounts', true, false],
                  ['Configure detection rules', true, false],
                ].map(([cap, a, c]) => (
                  <tr key={String(cap)}>
                    <td>{String(cap)}</td>
                    <td><span className="perm yes">YES</span></td>
                    <td>{c === true ? <span className="perm yes">YES</span> : c === 'assigned' ? <span className="perm part">ASSIGNED ONLY</span> : <span className="perm no">NO</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
