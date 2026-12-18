'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Pill from '@/components/Pill';
import { useStaff } from './Provider';
import { CloseSessionDialog, NewCodeDialog, RevealDialog, StartDialog } from './dialogs';
import { STATUS_META, codeMeta, fmtDateTime, pct, timeAgo } from './format';

export default function ActiveInspections() {
  const { state, act, openModal, selectSession, connected } = useStaff();
  const router = useRouter();
  const [q, setQ] = useState('');

  const needle = q.trim().toLowerCase();
  const active = state.sessions.filter((s: any) => {
    if (s.status !== 'WAITING' && s.status !== 'SCANNING') return false;
    if (!needle) return true;
    return [s.label, s.playerName, s.id, s.assigneeName, s.code && s.code.value].filter(Boolean).join(' ').toLowerCase().includes(needle);
  });
  const waiting = active.filter((s: any) => s.status === 'WAITING').length;
  const scanning = active.filter((s: any) => s.status === 'SCANNING').length;

  const open = (id: string) => { selectSession(id); router.push('/dashboard'); };

  async function newCode(session: any) {
    const r = await act(`/api/staff/sessions/${encodeURIComponent(session.id)}/code`, 'POST', {});
    if (r.ok) openModal(<RevealDialog session={session} code={r.data.code} />);
  }

  async function copyCode(session: any) {
    if (!session.code) return;
    try { await navigator.clipboard.writeText(session.code.value); } catch { /* ignore */ }
    openModal(<RevealDialog session={session} code={session.code} />);
  }

  async function toggleHidden(session: any) {
    await act(`/api/staff/sessions/${encodeURIComponent(session.id)}/visibility`, 'PATCH', { hidden: !session.hidden }, session.hidden ? 'Session is now visible to all staff.' : 'Session is now private (only you).');
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Active Inspections</h1>
          <p>Live player inspection sessions. The table updates automatically over WebSocket.</p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn-primary" onClick={() => openModal(<StartDialog />)}><span className="btn-plus">+</span> START INSPECTION</button>
        </div>
      </div>

      <div className="panel glass">
        <div className="panel-head">
          <h2>LIVE QUEUE</h2>
          <span className="panel-sub">
            <span className={`live-dot small ${connected ? '' : 'off'}`} /> {active.length} SESSION{active.length === 1 ? '' : 'S'} · {waiting} WAITING · {scanning} SCANNING
          </span>
        </div>
        <div className="search-box" style={{ margin: '0 0 12px' }}>
          <input type="search" placeholder="Filter by label, player, code or ID…" value={q} onChange={(e) => setQ(e.target.value)} maxLength={60} aria-label="Filter sessions" />
        </div>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>SESSION</th><th>STATUS</th><th>CODE</th><th>ASSIGNED</th><th>PROGRESS</th><th>LAST ACTIVITY</th><th>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {active.map((s: any) => {
                const st = STATUS_META[s.status] || ['—', ''];
                const cm = codeMeta(s.code);
                const p = pct(s);
                return (
                  <tr key={s.id}>
                    <td>
                      <button type="button" className="cell-link" onClick={() => open(s.id)}>{s.label}</button>
                      {s.hidden && <Pill text="PRIVATE" cls="pill-private" />}
                      <div className="cell-sub">{s.id}{s.playerName ? ' · ' + s.playerName : ''}</div>
                    </td>
                    <td><Pill text={st[0]} cls={st[1]} /></td>
                    <td><span className="cell-code">{cm.text}</span><div className="cell-sub">{cm.sub}</div></td>
                    <td>{s.assigneeName || <span className="muted">Unassigned</span>}</td>
                    <td>
                      {s.status === 'SCANNING' ? (
                        <div className="cell-progress">
                          <div className="mini-progress"><span style={{ width: `${p}%` }} /></div>
                          <span className="cell-sub">{p}%</span>
                        </div>
                      ) : <span className="muted small">—</span>}
                    </td>
                    <td><span className="cell-sub">{timeAgo(s.lastActivityAt || s.createdAt)}</span></td>
                    <td>
                      <div className="cell-actions">
                        <button type="button" className="btn btn-tiny btn-ghost" onClick={() => open(s.id)}>OPEN</button>
                        {s.status === 'WAITING' && <button type="button" className="btn btn-tiny btn-ghost" onClick={() => copyCode(s)}>SHOW CODE</button>}
                        {s.status === 'WAITING' && <button type="button" className="btn btn-tiny btn-ghost" onClick={() => newCode(s)}>NEW CODE</button>}
                        {state.me.role === 'ADMIN' && s.createdBy === state.me.id && (
                          <button type="button" className="btn btn-tiny btn-ghost" onClick={() => toggleHidden(s)} title={s.hidden ? 'Make visible to all staff' : 'Hide from other admins and checkers'}>{s.hidden ? 'SHOW' : 'HIDE'}</button>
                        )}
                        <button type="button" className="btn btn-tiny btn-danger-ghost" onClick={() => openModal(<CloseSessionDialog session={s} />)}>CLOSE</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {active.length === 0 && (
            <div className="empty-block">
              <h3>{needle ? 'NO MATCHING SESSIONS' : 'NO ACTIVE INSPECTIONS'}</h3>
              <p>{needle ? 'Clear the filter to see all active sessions.' : `Start an inspection to issue a one-time code. ${state.sessions.length > 0 ? 'Completed sessions are on the Reports page.' : ''}`}</p>
            </div>
          )}
        </div>
      </div>

      <div className="panel glass" style={{ marginTop: 16 }}>
        <div className="panel-head"><h2>HOW THE PLAYER FLOW WORKS</h2><span className="panel-sub">DESKTOP CHECKER</span></div>
        <div className="steps-grid">
          <div className="step-card"><span className="step-n">01</span><b>START SESSION</b><p>Staff starts an inspection and receives a one-time code. Give the code to the player.</p></div>
          <div className="step-card"><span className="step-n">02</span><b>VERIFY CODE</b><p>The player opens OBLIVION-VIEW.exe, enters the code and connects to this server.</p></div>
          <div className="step-card"><span className="step-n">03</span><b>CONSENT</b><p>The desktop app describes the inspection. Nothing runs until the player consents.</p></div>
          <div className="step-card"><span className="step-n">04</span><b>LIVE SCAN</b><p>This dashboard shows real progress and findings as the checker reports them.</p></div>
          <div className="step-card"><span className="step-n">05</span><b>REPORT</b><p>The server evaluates the facts and stores the verdict for staff review.</p></div>
        </div>
        <p className="muted small" style={{ marginTop: 10 }}>Session created {fmtDateTime(new Date().toISOString())} · server time standard · {state.totalProbes} probes per inspection.</p>
      </div>
    </>
  );
}
