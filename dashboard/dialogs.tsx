'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useStaff } from './Provider';
import { fmtDateTime } from './format';

function randomPassword(len = 14): string {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const buf = new Uint8Array(len);
  window.crypto.getRandomValues(buf);
  let out = '';
  for (let i = 0; i < len; i++) out += abc[buf[i] % abc.length];
  return out;
}

function CloseButton() {
  const { closeModal } = useStaff();
  return <button type="button" className="icon-btn" onClick={closeModal} aria-label="Close">✕</button>;
}

export function RevealDialog({ session, code }: { session: any; code: { value: string; expiresAt: string } }) {
  const { closeModal, toast, selectSession } = useStaff();
  const router = useRouter();
  async function copy() {
    try { await navigator.clipboard.writeText(code.value); toast('Code copied to clipboard.', 'success'); }
    catch { toast('Copy failed. Select the code manually.', 'error'); }
  }
  return (
    <>
      <div className="modal-head"><h3>ONE-TIME CODE</h3><CloseButton /></div>
      <p className="modal-sub">Give this code to the player for session <b>{session.label}</b>. It works once and expires automatically.</p>
      <div className="code-reveal">
        <span className="code-value">{code.value}</span>
        <button type="button" className="btn btn-small btn-ghost" onClick={copy}>COPY</button>
      </div>
      <div className="reveal-meta">
        <div><span>SESSION</span><b>{session.id}</b></div>
        <div><span>ASSIGNED</span><b>{session.assigneeName || 'Unassigned'}</b></div>
        <div><span>VISIBILITY</span><b>{session.hidden ? 'PRIVATE (only you)' : 'All staff'}</b></div>
        <div><span>EXPIRES</span><b>{fmtDateTime(code.expiresAt)}</b></div>
      </div>
      <div className="modal-actions">
        <button type="button" className="btn btn-primary" onClick={() => { selectSession(session.id); closeModal(); router.push('/dashboard'); }}>OPEN SESSION</button>
      </div>
    </>
  );
}

export function StartDialog() {
  const { state, act, openModal, toast, closeModal, selectSession } = useStaff();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(false);
  const admin = state.me.role === 'ADMIN';
  const checkers = state.staff.filter((u) => u.active && u.role === 'CHECKER');

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setBusy(true);
    const fd = new FormData(e.currentTarget);
    const r = await act('/api/staff/sessions', 'POST', {
      label: fd.get('label'),
      playerName: fd.get('playerName'),
      notes: fd.get('notes'),
      expiresMinutes: Number(fd.get('expiresMinutes')),
      assignedTo: hidden ? null : (fd.get('assignedTo') || null),
      hidden,
    });
    setBusy(false);
    if (!r.ok) { setError(r.data.error || 'Could not create the session.'); return; }
    selectSession(r.data.session.id);
    openModal(<RevealDialog session={r.data.session} code={r.data.code} />);
    toast('Session created and one-time code issued.', 'success');
  }

  return (
    <>
      <div className="modal-head"><h3>START INSPECTION</h3><CloseButton /></div>
      <p className="modal-sub">Create an authorized session and issue a one-time player code. The desktop checker starts the real inspection after verification and consent.</p>
      <form onSubmit={onSubmit} autoComplete="off">
        <label className="field"><span>SESSION LABEL *</span>
          <input name="label" type="text" maxLength={80} required placeholder="e.g. Tournament finalist — PC check" />
        </label>
        <div className="field-row">
          <label className="field"><span>PLAYER NAME</span>
            <input name="playerName" type="text" maxLength={80} placeholder="Optional" />
          </label>
          {admin ? (
            hidden ? (
              <label className="field"><span>ASSIGN TO</span>
                <input type="text" value="Only me (private)" disabled readOnly />
              </label>
            ) : (
              <label className="field"><span>ASSIGN TO</span>
                <select name="assignedTo" defaultValue="">
                  <option value="">Unassigned (admins see all)</option>
                  {checkers.map((u) => <option key={u.id} value={u.id}>{u.displayName} · PC Checker</option>)}
                </select>
              </label>
            )
          ) : (
            <label className="field"><span>ASSIGNED TO</span>
              <input type="text" value={state.me.displayName} disabled readOnly />
            </label>
          )}
        </div>
        <div className="field-row">
          <label className="field"><span>CODE VALIDITY</span>
            <select name="expiresMinutes" defaultValue="30">
              <option value="10">10 minutes</option>
              <option value="30">30 minutes</option>
              <option value="60">60 minutes</option>
              <option value="120">120 minutes</option>
            </select>
          </label>
          <label className="field"><span>NOTES</span>
            <input name="notes" type="text" maxLength={300} placeholder="Optional" />
          </label>
        </div>
        {admin && (
          <label className="field field-check" style={{ marginTop: 12 }}>
            <input type="checkbox" name="hidden" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />
            <span className="field-check-text">PRIVATE — only I can see this session. Other admins and checkers do not see it, and it does not trigger duplicate-fingerprint findings for them.</span>
          </label>
        )}
        <p className="form-error" role="alert">{error}</p>
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={closeModal}>CANCEL</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'WORKING…' : 'GENERATE CODE'}</button>
        </div>
      </form>
    </>
  );
}

export function ResetPasswordDialog({ user }: { user: { id: string; displayName: string; username: string } }) {
  const { act, closeModal } = useStaff();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (password.length < 8) { setError('The password must have at least 8 characters.'); return; }
    setBusy(true);
    const r = await act(`/api/staff/users/${encodeURIComponent(user.id)}`, 'PATCH', { password }, 'Password updated.');
    setBusy(false);
    if (r.ok) closeModal();
    else setError(r.data.error || 'Could not update the password.');
  }

  return (
    <>
      <div className="modal-head"><h3>RESET PASSWORD</h3><CloseButton /></div>
      <p className="modal-sub">Set a new password for <b>{user.displayName}</b> ({user.username}).</p>
      <form onSubmit={onSubmit} autoComplete="off">
        <label className="field"><span>NEW PASSWORD (MIN 8 CHARACTERS)</span>
          <div className="input-row">
            <input name="password" type="text" minLength={8} maxLength={100} required value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" className="btn btn-tiny btn-ghost" onClick={() => setPassword(randomPassword(14))}>GENERATE</button>
          </div>
        </label>
        <p className="form-error" role="alert">{error}</p>
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={closeModal}>CANCEL</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>UPDATE PASSWORD</button>
        </div>
      </form>
    </>
  );
}

export function CloseSessionDialog({ session }: { session: any }) {
  const { act, closeModal } = useStaff();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function confirm() {
    setBusy(true);
    const r = await act(`/api/staff/sessions/${encodeURIComponent(session.id)}/close`, 'POST', {}, 'Session closed.');
    setBusy(false);
    if (r.ok) closeModal();
    else setError(r.data.error || 'Could not close the session.');
  }
  return (
    <>
      <div className="modal-head"><h3>CLOSE SESSION</h3><CloseButton /></div>
      <p className="modal-sub">Close session <b>{session.label}</b> ({session.id})? Unused codes are revoked. A scanning player is stopped immediately. This cannot be undone.</p>
      <p className="form-error" role="alert">{error}</p>
      <div className="modal-actions">
        <button type="button" className="btn btn-ghost" onClick={closeModal}>CANCEL</button>
        <button type="button" className="btn btn-danger-ghost" onClick={confirm} disabled={busy}>CLOSE SESSION</button>
      </div>
    </>
  );
}

export function NewCodeDialog({ session }: { session: any }) {
  const { act, openModal, toast, closeModal } = useStaff();
  const [busy, setBusy] = useState(false);
  async function issue() {
    setBusy(true);
    const r = await act(`/api/staff/sessions/${encodeURIComponent(session.id)}/code`, 'POST', {});
    setBusy(false);
    if (r.ok) {
      openModal(<RevealDialog session={session} code={r.data.code} />);
      toast('New one-time code issued.', 'success');
    }
  }
  return (
    <>
      <div className="modal-head"><h3>NEW CODE</h3><CloseButton /></div>
      <p className="modal-sub">Issue a new one-time code for <b>{session.label}</b> ({session.id}). The previous unused code stops working.</p>
      <div className="modal-actions">
        <button type="button" className="btn btn-ghost" onClick={closeModal}>CANCEL</button>
        <button type="button" className="btn btn-primary" onClick={issue} disabled={busy}>{busy ? 'WORKING…' : 'ISSUE CODE'}</button>
      </div>
    </>
  );
}
