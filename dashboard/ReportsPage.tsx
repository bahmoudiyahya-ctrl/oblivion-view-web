'use client';

import { useState } from 'react';
import Pill from '@/components/Pill';
import { useStaff } from './Provider';
import ReportView from './ReportView';
import { VERDICT_META, fmtDateTime, timeAgo } from './format';

const FILTERS: [string, string][] = [['ALL', 'ALL'], ['CLEAN', 'CLEAN'], ['REVIEW', 'REVIEW'], ['SUSPICIOUS', 'SUSPICIOUS']];

export default function ReportsPage() {
  const { state, reportFilter, setReportFilter, reportSessionId, setReportSessionId } = useStaff();
  const [q, setQ] = useState('');

  const needle = q.trim().toLowerCase();
  const reports = state.sessions.filter((s: any) => {
    if (!s.completedAt) return false;
    if (reportFilter !== 'ALL' && s.verdict !== reportFilter) return false;
    if (!needle) return true;
    return [s.label, s.playerName, s.id, s.assigneeName, s.verdict, s.deviceName].filter(Boolean).join(' ').toLowerCase().includes(needle);
  });
  const selected = state.sessions.find((s: any) => s.id === reportSessionId && !!s.completedAt) || reports[0] || null;
  const counts = {
    ALL: state.sessions.filter((s: any) => !!s.completedAt).length,
    CLEAN: state.sessions.filter((s: any) => s.verdict === 'CLEAN').length,
    REVIEW: state.sessions.filter((s: any) => s.verdict === 'REVIEW').length,
    SUSPICIOUS: state.sessions.filter((s: any) => s.verdict === 'SUSPICIOUS').length,
  } as Record<string, number>;

  const totalReports = counts.ALL;
  const excludedCount = state.sessions.filter((s: any) => !!s.completedAt && s.excluded).length;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Inspection Reports</h1>
          <p>Every completed inspection with its verdict, score, findings and collected observations. Reports update live as staff review findings.</p>
        </div>
      </div>

      <div className="reports-stats">
        <div className="mini-stat glass"><span>TOTAL REPORTS</span><b>{totalReports}</b></div>
        <div className="mini-stat glass stat-green"><span>CLEAN</span><b>{counts.CLEAN}</b></div>
        <div className="mini-stat glass stat-amber"><span>REVIEW</span><b>{counts.REVIEW}</b></div>
        <div className="mini-stat glass stat-red"><span>SUSPICIOUS</span><b>{counts.SUSPICIOUS}</b></div>
        <div className="mini-stat glass"><span>EXCLUDED FROM STATS</span><b>{excludedCount}</b></div>
      </div>

      <div className="reports-grid">
        <aside className="panel glass reports-list-panel">
          <div className="search-box" style={{ margin: '0 0 10px' }}>
            <input type="search" placeholder="Search reports…" value={q} onChange={(e) => setQ(e.target.value)} maxLength={60} aria-label="Search reports" />
          </div>
          <div className="filter-pills">
            {FILTERS.map(([key, label]) => (
              <button key={key} type="button" className={`filter-pill ${reportFilter === key ? 'active' : ''}`} onClick={() => setReportFilter(key)}>
                {label} <span>{counts[key]}</span>
              </button>
            ))}
          </div>
          <div className="panel-scroll">
            <div className="session-list">
              {reports.map((s: any) => {
                const vm = VERDICT_META[s.verdict] || ['—', ''];
                const ringCls = s.verdict === 'CLEAN' ? 'clean' : s.verdict === 'SUSPICIOUS' ? 'susp' : 'review';
                return (
                  <button key={s.id} type="button" className={`report-item ${selected && selected.id === s.id ? 'selected' : ''} ${s.excluded ? 'is-excluded' : ''}`} onClick={() => setReportSessionId(s.id)}>
                    <div className={`score-chip ${ringCls}`}>{s.score === null || s.score === undefined ? '—' : s.score}</div>
                    <div className="report-item-body">
                      <div className="sc-top"><span className="sc-label">{s.label}</span><Pill text={vm[0]} cls={vm[1]} /></div>
                      <div className="sc-meta"><span>{s.id}</span><span>{timeAgo(s.completedAt)}</span></div>
                      <div className="sc-tags">
                        {s.excluded && <Pill text="EXCLUDED" cls="pill-excluded" />}
                        {s.hidden && <Pill text="PRIVATE" cls="pill-private" />}
                        {s.highCount > 0 && <Pill text={`${s.highCount} HIGH`} cls="pill-high" />}
                        <span className="sc-assignee">{s.assigneeName || 'Unassigned'}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            {reports.length === 0 && (
              <div className="empty-block">
                <h3>NO REPORTS</h3>
                <p>{totalReports === 0 ? 'Reports appear here after the desktop checker completes an inspection.' : 'No report matches the current filter.'}</p>
              </div>
            )}
          </div>
        </aside>

        <section className="panel glass report-detail">
          {selected ? <ReportView session={selected} /> : (
            <div className="empty-block"><h3>NO REPORT SELECTED</h3><p>Completed inspections will appear here. Reported {fmtDateTime(new Date().toISOString())}.</p></div>
          )}
        </section>
      </div>
    </>
  );
}
