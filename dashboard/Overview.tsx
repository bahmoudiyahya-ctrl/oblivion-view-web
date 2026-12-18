'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Logo from '@/components/Logo';
import Pill from '@/components/Pill';
import { useStaff } from './Provider';
import { CloseSessionDialog, NewCodeDialog, RevealDialog, StartDialog } from './dialogs';
import ReportView from './ReportView';
import { STATUS_META, VERDICT_META, catLabel, codeMeta, fmtDateTime, fmtTime, pct, timeAgo } from './format';

function AnimatedNumber({ value }: { value: number }) {
  const [display, setDisplay] = useState(0);
  const prevRef = useRef(0);
  useEffect(() => {
    const from = prevRef.current;
    const to = Number(value) || 0;
    prevRef.current = to;
    if (from === to) { setDisplay(to); return; }
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / 650);
      const e = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(from + (to - from) * e));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{display}</>;
}

function useCopy() {
  const { toast } = useStaff();
  return async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast('Copied to clipboard.', 'success'); }
    catch { toast('Copy failed. Select the code manually.', 'error'); }
  };
}

export default function Overview() {
  const { state, selectedId, selectSession, search, setSearch, rightTab, setRightTab, act, openModal, setReportSessionId } = useStaff();
  const router = useRouter();
  const copy = useCopy();
  const [pattern, setPattern] = useState('');
  const [reason, setReason] = useState('');

  const cats = state.categories;
  const st = state.stats || {};
  const q = search.trim().toLowerCase();
  const match = (s: any) => !q || [s.label, s.playerName, s.id, s.verdict, s.status, s.assigneeName].filter(Boolean).join(' ').toLowerCase().includes(q);
  const visible = state.sessions.filter(match);
  const active = visible.filter((s: any) => s.status === 'WAITING' || s.status === 'SCANNING');
  const history = visible.filter((s: any) => s.status === 'COMPLETED' || s.status === 'CLOSED');
  const selected = state.sessions.find((s: any) => s.id === selectedId) || null;

  const openReport = (id: string) => { setReportSessionId(id); router.push('/dashboard/reports'); };

  async function addExclusion(e: React.FormEvent) {
    e.preventDefault();
    if (pattern.trim().length < 2) return;
    const r = await act('/api/staff/exclusions', 'POST', { pattern: pattern.trim(), reason: reason.trim() }, 'Exclusion added.');
    if (r.ok) { setPattern(''); setReason(''); }
  }

  const renderCard = (s: any) => {
    const sst = STATUS_META[s.status] || ['—', ''];
    const svd = VERDICT_META[s.verdict];
    return (
      <button key={s.id} type="button" className={`session-card ${s.id === selectedId ? 'selected' : ''} ${s.excluded ? 'is-excluded' : ''}`} onClick={() => selectSession(s.id)}>
        <div className="sc-top"><span className="sc-label">{s.label}</span><Pill text={sst[0]} cls={sst[1]} /></div>
        <div className="sc-meta"><span>{s.id}</span><span>{timeAgo(s.startedAt || s.createdAt)}</span></div>
        {s.status === 'SCANNING' && (
          <>
            <div className="mini-progress"><span style={{ width: `${pct(s)}%` }} /></div>
            <div className="sc-progress-text">{pct(s)}% · {catLabel(cats, s.progress?.category)}</div>
          </>
        )}
        <div className="sc-tags">
          {svd && <Pill text={svd[0]} cls={svd[1]} />}
          {s.excluded && <Pill text="EXCLUDED" cls="pill-excluded" />}
          {s.highCount > 0 && <Pill text={`${s.highCount} HIGH`} cls="pill-high" />}
          {s.assigneeName && <span className="sc-assignee">{s.assigneeName}</span>}
        </div>
      </button>
    );
  };

  const statCards = [
    { key: 'active', label: 'ACTIVE SESSIONS', cls: 'stat-violet', value: st.active || 0, sub: `${st.waiting || 0} waiting · ${st.scanning || 0} scanning` },
    { key: 'completed', label: 'COMPLETED INSPECTIONS', cls: 'stat-blue', value: st.completed || 0, sub: 'finished scans on record' },
    { key: 'clean', label: 'CLEAN RESULTS', cls: 'stat-green', value: st.clean || 0, sub: 'no rules triggered' },
    { key: 'review', label: 'REVIEW REQUIRED', cls: 'stat-amber', value: st.review || 0, sub: 'open reports with findings' },
  ];

  return (
    <div className="overview-grid">
      {/* ---------------- LEFT PANEL ---------------- */}
      <aside className="panel left-panel glass">
        <div className="panel-head"><h2>INSPECTION SESSIONS</h2><span className="panel-sub">LIVE QUEUE</span></div>
        <div className="search-box">
          <input type="search" placeholder="Search sessions, players, IDs…" maxLength={60} value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search sessions" />
        </div>
        <div className="panel-scroll">
          <div className="list-section">
            <div className="list-title"><span>ACTIVE PLAYER SESSIONS</span><span className="count-badge">{active.length}</span></div>
            <div className="session-list">{active.length ? active.map(renderCard) : <div className="empty-state">{q ? 'No matches' : 'No active player sessions'}</div>}</div>
          </div>
          <div className="list-section">
            <div className="list-title"><span>INSPECTION HISTORY</span><span className="count-badge dim">{history.length}</span></div>
            <div className="session-list">{history.length ? history.map(renderCard) : <div className="empty-state">{q ? 'No matches' : 'No completed inspections yet'}</div>}</div>
          </div>
          <div className="list-section">
            <div className="list-title"><span>SESSION EXCLUSIONS</span><span className="count-badge dim">{state.exclusions.length}</span></div>
            <div className="exclusion-list">
              {state.exclusions.length === 0 && <p className="muted small" style={{ margin: '0 0 4px' }}>No exclusions. Excluded sessions are left out of the statistics.</p>}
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
              <button className="btn btn-tiny btn-ghost" type="submit">ADD EXCLUSION</button>
            </form>
          </div>
        </div>
      </aside>

      {/* ---------------- CENTER ---------------- */}
      <section className="center-col">
        <div className="stats-row">
          {statCards.map((c) => (
            <div key={c.key} className={`stat-card glass ${c.cls}`}>
              <div className="stat-top"><span className="stat-label">{c.label}</span><span className="stat-dot" /></div>
              <div className="stat-value"><AnimatedNumber value={c.value} /></div>
              <div className="stat-bar"><span /></div>
              <div className="stat-sub">{c.sub}</div>
            </div>
          ))}
        </div>

        <div className="panel hero glass">
          <div className="hero-bg" aria-hidden="true" />
          <Logo variant="hero" className="hero-logo" />
          <div className="hero-copy">
            <div className="hero-title brand-title">OBLIVION VIEW</div>
            <p className="hero-sub">
              {st.scanning ? `${st.scanning} NODE${st.scanning > 1 ? 'S' : ''} SCANNING NOW` : st.active ? `${st.active} SESSION${st.active > 1 ? 'S' : ''} STANDING BY` : 'INSPECTION COMMAND'}
            </p>
            <div className="hero-tags">
              <span className="tag">LIVE TELEMETRY</span>
              <span className="tag">RULE ENGINE v1</span>
              <span className="tag">WEBSOCKET SYNC</span>
            </div>
            <button className="btn btn-primary btn-hero" type="button" onClick={() => openModal(<StartDialog />)}><span className="btn-plus">+</span> START INSPECTION</button>
          </div>
        </div>

        <div className="panel selected-panel glass">
          {!selected ? (
            <div className="empty-hero">
              <div className="empty-title">NO SESSION SELECTED</div>
              <p>Select a session from the left panel to see its live detail, or start a new inspection.</p>
            </div>
          ) : (() => {
            const sst = STATUS_META[selected.status] || ['—', ''];
            const svd = VERDICT_META[selected.verdict];
            const cm = codeMeta(selected.code);
            return (
              <>
                <div className="sel-head">
                  <div className="sel-title">
                    <h3>{selected.label}</h3>
                    <span className="mono">{selected.id}{selected.playerName ? ` · ${selected.playerName}` : ''}{selected.deviceName ? ` · ${selected.deviceName}` : ''}</span>
                  </div>
                  <div className="sel-pills">
                    <Pill text={sst[0]} cls={sst[1]} />
                    {svd && <Pill text={svd[0]} cls={svd[1]} />}
                    {selected.excluded && <Pill text="EXCLUDED" cls="pill-excluded" />}
                  </div>
                </div>
                <div className="sel-grid">
                  <div className="sel-cell"><span>INSPECTION CODE</span><b className="code">{cm.text}</b></div>
                  <div className="sel-cell"><span>CODE STATUS</span><b>{cm.sub}</b></div>
                  <div className="sel-cell"><span>ASSIGNED TO</span><b>{selected.assigneeName || 'Unassigned'}</b></div>
                  <div className="sel-cell"><span>INTEGRITY</span><b>{selected.score === null || selected.score === undefined ? '—' : `${selected.score}%`}</b></div>
                  <div className="sel-cell"><span>CREATED</span><b>{fmtDateTime(selected.createdAt)}</b></div>
                  <div className="sel-cell"><span>STARTED</span><b>{fmtDateTime(selected.startedAt)}</b></div>
                  <div className="sel-cell"><span>COMPLETED</span><b>{fmtDateTime(selected.completedAt)}</b></div>
                  <div className="sel-cell"><span>FINDINGS</span><b>{selected.findingsCount || 0}</b></div>
                </div>
                {selected.status === 'SCANNING' && (
                  <div className="sel-progress">
                    <div className="mini-progress"><span style={{ width: `${pct(selected)}%` }} /></div>
                    <span className="sel-progress-text">{pct(selected)}% · {catLabel(cats, selected.progress?.category)}</span>
                  </div>
                )}
                {selected.excluded && <div className="notice">Excluded from statistics{selected.exclusionMatch ? ` — matches “${selected.exclusionMatch.pattern}”` : ''}.</div>}
                {selected.notes && <p className="cmd-hint">NOTE: {selected.notes}</p>}
                <div className="sel-actions">
                  {selected.status === 'WAITING' && selected.code && <button type="button" className="btn btn-small btn-ghost" onClick={() => copy(selected.code.value)}>COPY CODE</button>}
                  {selected.status === 'WAITING' && <button type="button" className="btn btn-small btn-ghost" onClick={() => openModal(<NewCodeDialog session={selected} />)}>NEW CODE</button>}
                  {selected.completedAt && <button type="button" className="btn btn-small btn-ghost" onClick={() => openReport(selected.id)}>OPEN REPORT</button>}
                  {selected.status !== 'CLOSED' && <button type="button" className="btn btn-small btn-danger-ghost" onClick={() => openModal(<CloseSessionDialog session={selected} />)}>CLOSE SESSION</button>}
                  {selected.status === 'CLOSED' && <span className="muted small">Closed {fmtDateTime(selected.closedAt)}</span>}
                </div>
              </>
            );
          })()}
        </div>
      </section>

      {/* ---------------- RIGHT PANEL ---------------- */}
      <aside className="panel right-panel glass">
        <div className="tabs" role="tablist">
          {([['command', 'COMMAND'], ['live', 'LIVE STATUS'], ['reports', 'REPORTS']] as const).map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={rightTab === key} className={`tab ${rightTab === key ? 'active' : ''}`} onClick={() => setRightTab(key)}>{label}</button>
          ))}
        </div>
        <div className="right-body">
          {rightTab === 'command' && (!selected ? (
            <>
              <p className="cmd-hint">Select a session to unlock commands, or start a new authorized inspection.</p>
              <div className="cmd-actions" style={{ marginBottom: 14 }}>
                <button type="button" className="btn btn-primary btn-block" onClick={() => openModal(<StartDialog />)}><span className="btn-plus">+</span> START INSPECTION</button>
              </div>
              <div className="cmd-block">
                <div className="cmd-block-title">ACTIVE PLAYER SESSIONS</div>
                <div className="quick-list">
                  {state.sessions.filter((s: any) => s.status === 'WAITING' || s.status === 'SCANNING').length === 0 && <div className="empty-state">No active sessions</div>}
                  {state.sessions.filter((s: any) => s.status === 'WAITING' || s.status === 'SCANNING').map((s: any) => (
                    <button key={s.id} type="button" className="quick-item" onClick={() => selectSession(s.id)}>
                      <span>{s.label}</span><Pill text={(STATUS_META[s.status] || ['—', ''])[0]} cls={(STATUS_META[s.status] || ['', ''])[1]} />
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="cmd-session">
                <span className="sc-label">{selected.label}</span>
                <div className="sc-meta"><span>{selected.id}</span><Pill text={(STATUS_META[selected.status] || ['—', ''])[0]} cls={(STATUS_META[selected.status] || ['', ''])[1]} /></div>
              </div>
              <div className="cmd-block">
                <div className="cmd-block-title">ONE-TIME CODE</div>
                <div className="cmd-session">
                  <div className="sc-meta"><span className="cell-code">{codeMeta(selected.code).text}</span><span>{codeMeta(selected.code).sub}</span></div>
                </div>
                <div className="cmd-actions">
                  {selected.code && <button type="button" className="btn btn-ghost" onClick={() => copy(selected.code.value)}>COPY CODE</button>}
                  {selected.status === 'WAITING' && <button type="button" className="btn btn-ghost" onClick={() => openModal(<NewCodeDialog session={selected} />)}>GENERATE NEW CODE</button>}
                </div>
              </div>
              {state.me.role === 'ADMIN' && (
                <div className="cmd-block">
                  <div className="cmd-block-title">ASSIGN SESSION</div>
                  <select className="mini-select" value={selected.assignedTo || ''} onChange={(e) => act(`/api/staff/sessions/${encodeURIComponent(selected.id)}/assign`, 'POST', { assignedTo: e.target.value || null }, 'Session assignment updated.')}>
                    <option value="">Unassigned</option>
                    {state.staff.filter((u) => u.active && (u.role === 'CHECKER' || u.id === state.me.id)).map((u) => (
                      <option key={u.id} value={u.id}>{u.displayName} · {u.role === 'ADMIN' ? 'Admin' : 'PC Checker'}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="cmd-block">
                <div className="cmd-block-title">SESSION CONTROL</div>
                <div className="cmd-actions">
                  {selected.completedAt && <button type="button" className="btn btn-ghost" onClick={() => openReport(selected.id)}>VIEW REPORT</button>}
                  {selected.status !== 'CLOSED'
                    ? <button type="button" className="btn btn-danger-ghost" onClick={() => openModal(<CloseSessionDialog session={selected} />)}>CLOSE SESSION</button>
                    : <span className="muted small">Closed {fmtDateTime(selected.closedAt)}</span>}
                </div>
              </div>
            </>
          ))}

          {rightTab === 'live' && (
            <>
              <div className="cmd-block">
                <div className="cmd-block-title">LIVE PROGRESS</div>
                <div className="live-progress-list">
                  {state.sessions.filter((s: any) => s.status === 'WAITING' || s.status === 'SCANNING').length === 0 && <div className="empty-state">No active scans</div>}
                  {state.sessions.filter((s: any) => s.status === 'WAITING' || s.status === 'SCANNING').map((s: any) => (
                    <div key={s.id} className="live-prog" onClick={() => selectSession(s.id)}>
                      <div className="live-prog-top"><b>{s.label}</b><span>{s.status === 'SCANNING' ? `${pct(s)}%` : 'WAITING'}</span></div>
                      <div className="mini-progress"><span style={{ width: `${s.status === 'SCANNING' ? pct(s) : 0}%` }} /></div>
                      <div className="live-prog-sub">
                        {s.id} · {s.status === 'SCANNING'
                          ? `${catLabel(cats, s.progress?.category)}${s.progress?.probe ? ' — ' + s.progress.probe : ''}`
                          : `CODE ${s.code ? s.code.value : '—'}`}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="cmd-block">
                <div className="cmd-block-title">EVENT STREAM</div>
                <div className="event-feed">
                  {state.events.length === 0 && <div className="empty-state">No events yet</div>}
                  {state.events.slice(0, 80).map((e: any) => {
                    const s = state.sessions.find((x: any) => x.id === e.sessionId);
                    return (
                      <div key={e.id} className={`event ${e.type || 'info'}`} onClick={() => selectSession(e.sessionId)}>
                        <span className="event-dot" />
                        <div className="event-msg">{e.message}<span className="event-session">{s ? `${s.label} · ` : ''}{e.sessionId}</span></div>
                        <span className="event-time">{fmtTime(e.at)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {rightTab === 'reports' && (selected && selected.completedAt ? (
            <ReportView session={selected} />
          ) : (
            <>
              <p className="cmd-hint">{selected ? 'This session has not completed an inspection yet.' : 'Select a completed session, or open one of the latest reports below.'}</p>
              <div className="cmd-block">
                <div className="cmd-block-title">LATEST REPORTS</div>
                <div className="quick-list">
                  {state.sessions.filter((s: any) => !!s.completedAt).slice(0, 8).length === 0 && <div className="empty-state">No reports yet</div>}
                  {state.sessions.filter((s: any) => !!s.completedAt).slice(0, 8).map((s: any) => {
                    const vm = VERDICT_META[s.verdict] || ['—', ''];
                    return <button key={s.id} type="button" className="quick-item" onClick={() => selectSession(s.id)}><span>{s.label}</span><Pill text={vm[0]} cls={vm[1]} /></button>;
                  })}
                </div>
              </div>
            </>
          ))}
        </div>
      </aside>
    </div>
  );
}
