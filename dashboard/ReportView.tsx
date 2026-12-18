'use client';

import { useStaff } from './Provider';
import Pill from '@/components/Pill';
import { CloseSessionDialog } from './dialogs';
import { FACT_LABELS, SEV_META, VERDICT_META, fmtDateTime, fmtValue } from './format';

export default function ReportView({ session }: { session: any }) {
  const { state, act, openModal } = useStaff();
  const canToggleHidden = !!session && state.me.role === 'ADMIN' && session.createdBy === state.me.id;
  async function toggleHidden() {
    await act(`/api/staff/sessions/${encodeURIComponent(session.id)}/visibility`, 'PATCH', { hidden: !session.hidden }, session.hidden ? 'Session is now visible to all staff.' : 'Session is now private (only you).');
  }
  if (!session) {
    return <div className="empty-block"><h3>NO REPORT SELECTED</h3><p>Select a completed inspection to open its report.</p></div>;
  }
  if (!session.completedAt) {
    return <div className="empty-block"><h3>REPORT PENDING</h3><p>Session {session.id} has not completed an inspection yet.</p></div>;
  }
  const vm = VERDICT_META[session.verdict] || ['—', ''];
  const ringCls = session.verdict === 'CLEAN' ? 'clean' : session.verdict === 'SUSPICIOUS' ? 'susp' : 'review';
  const facts = session.facts || {};
  const findings: any[] = Array.isArray(session.findings) ? session.findings : [];
  const visibleFacts = FACT_LABELS.filter(([key]) => facts[key] !== undefined && facts[key] !== null);

  async function review(finding: any, status: string) {
    await act(`/api/staff/sessions/${encodeURIComponent(session.id)}/findings/${encodeURIComponent(finding.id)}/review`, 'POST', { status }, `Finding marked ${status.toLowerCase()}.`);
  }

  return (
    <>
      <div className="report-head">
        <div className="report-title">
          <h3>{session.label}</h3>
          <span className="mono muted">{session.id} · {session.playerName || 'No player name'}{session.deviceName ? ' · ' + session.deviceName : ''}</span>
        </div>
        <div className="report-head-pills" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {session.hidden && <Pill text="PRIVATE" cls="pill-private" />}
          <Pill text={vm[0]} cls={vm[1]} />
        </div>
      </div>

      <div className="report-summary">
        <div className={`score-ring ${ringCls}`} style={{ ['--p' as any]: Number(session.score) || 0 }}>
          <span>{session.score === null || session.score === undefined ? '—' : session.score}</span>
        </div>
        <div className="report-facts">
          <div><span>VERDICT</span><b>{session.verdict || '—'}</b></div>
          <div><span>FINDINGS</span><b>{findings.length}</b></div>
          <div><span>COMPLETED</span><b>{fmtDateTime(session.completedAt)}</b></div>
          <div><span>ASSIGNED</span><b>{session.assigneeName || '—'}</b></div>
          <div><span>STATUS</span><b>{session.status}</b></div>
          <div><span>MACHINE</span><b title={session.fingerprint || ''}>{session.fingerprint ? session.fingerprint.slice(0, 12) + '…' : '—'}</b></div>
        </div>
      </div>

      {session.excluded && (
        <div className="notice">Excluded from statistics{session.exclusionMatch ? ` — matches “${session.exclusionMatch.pattern}”` : ''}.</div>
      )}

      <div className="report-section">
        <h4>FINDINGS REVIEW</h4>
        {findings.length === 0 && <p className="muted small">No detection rules were triggered by this inspection.</p>}
        {findings.map((f) => {
          const statusCls = f.status === 'CONFIRMED' ? 'fs-confirmed' : f.status === 'DISMISSED' ? 'fs-dismissed' : 'fs-pending';
          return (
            <div key={f.id} className={`finding ${statusCls}`}>
              <div className="finding-top">
                <div className="finding-name"><Pill text={f.severity} cls={SEV_META[f.severity] || ''} /><b>{f.name}</b></div>
                <span className="finding-status">{f.status}</span>
              </div>
              <p className="finding-desc">{f.description}</p>
              <div className="finding-meta"><span>{f.key} = {fmtValue(f.value)}</span><span>{f.category}</span></div>
              <div className="finding-actions">
                <button type="button" className={`btn btn-tiny ${f.status === 'CONFIRMED' ? 'btn-danger' : ''}`} onClick={() => review(f, 'CONFIRMED')}>CONFIRM</button>
                <button type="button" className={`btn btn-tiny ${f.status === 'DISMISSED' ? 'btn-ok' : ''}`} onClick={() => review(f, 'DISMISSED')}>DISMISS</button>
                {f.status !== 'PENDING' && <button type="button" className="btn btn-tiny" onClick={() => review(f, 'PENDING')}>RESET</button>}
              </div>
            </div>
          );
        })}
      </div>

      {visibleFacts.length > 0 && (
        <div className="report-section">
          <h4>COLLECTED OBSERVATIONS</h4>
          <div className="fact-grid">
            {visibleFacts.map(([key, label]) => (
              <div key={key} className="fact-row"><span>{label}</span><b title={String(facts[key])}>{fmtValue(facts[key])}</b></div>
            ))}
          </div>
        </div>
      )}

      <div className="report-actions">
        {canToggleHidden && (
          <button type="button" className="btn btn-small btn-ghost" onClick={toggleHidden}>
            {session.hidden ? 'SHOW TO ALL STAFF' : 'HIDE (ONLY ME)'}
          </button>
        )}
        {session.status !== 'CLOSED'
          ? <button type="button" className="btn btn-small btn-danger-ghost" onClick={() => openModal(<CloseSessionDialog session={session} />)}>CLOSE SESSION</button>
          : <span className="muted small">Closed {fmtDateTime(session.closedAt)}</span>}
      </div>
    </>
  );
}
