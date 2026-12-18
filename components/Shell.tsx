'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import Logo from './Logo';
import { useStaff } from '@/dashboard/Provider';
import { StartDialog } from '@/dashboard/dialogs';

const NAV = [
  { href: '/dashboard', label: 'OVERVIEW' },
  { href: '/dashboard/inspections', label: 'ACTIVE INSPECTIONS' },
  { href: '/dashboard/checkers', label: 'PC CHECKERS' },
  { href: '/dashboard/reports', label: 'REPORTS' },
  { href: '/dashboard/settings', label: 'SETTINGS' },
];

export default function Shell({ children }: { children: React.ReactNode }) {
  const { state, connected, openModal } = useStaff();
  const pathname = usePathname();
  const router = useRouter();
  const [clock, setClock] = useState('--:--:--');

  useEffect(() => {
    const tick = () => setClock(new Date().toLocaleTimeString([], { hour12: false }));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);

  async function logout() {
    try { await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' }); } catch { /* ignore */ }
    router.replace('/login');
    router.refresh();
  }

  const me = state.me;
  const st = state.stats || {};
  const initial = String(me.displayName || '?').trim().charAt(0).toUpperCase();

  return (
    <>
      <div className="bg-navy" aria-hidden="true" />
      <div className="bg-glow bg-glow-a" aria-hidden="true" />
      <div className="bg-glow bg-glow-b" aria-hidden="true" />
      <div className="bg-grid" aria-hidden="true" />
      <div className="app">
        <aside className="sidebar">
          <div className="side-brand">
            <Logo variant="sidebar" className="logo-sm" />
            <div>
              <div className="side-name">OBLIVION<span>VIEW</span></div>
              <div className="side-tag">CONTROL DECK</div>
            </div>
          </div>

          <div className="side-status glass-soft">
            <span className={`live-dot ${connected ? '' : 'off'}`} />
            <div>
              <div className="side-status-label">{connected ? 'LIVE FEED' : 'RECONNECTING'}</div>
              <div className="side-status-sub">{connected ? 'WebSocket sync active' : 'Waiting for server…'}</div>
            </div>
          </div>

          <div className="side-block">
            <div className="side-section">QUICK ACTIONS</div>
            <button className="btn btn-primary btn-block" type="button" onClick={() => openModal(<StartDialog />)}>
              <span className="btn-plus">+</span> START INSPECTION
            </button>
            <Link href="/dashboard/inspections" className="btn btn-ghost btn-block">LIVE MONITOR</Link>
          </div>

          <div className="side-mini">
            <div className="side-section">NETWORK SNAPSHOT</div>
            <div className="mini-row"><span>Active sessions</span><b>{st.active || 0}</b></div>
            <div className="mini-row"><span>Scanning now</span><b>{st.scanning || 0}</b></div>
            <div className="mini-row"><span>Awaiting review</span><b>{st.review || 0}</b></div>
            <div className="mini-row"><span>Completed</span><b>{st.completed || 0}</b></div>
          </div>

          <div className="side-spacer" />

          <div className="side-user glass-soft">
            <div className="side-avatar">{initial}</div>
            <div className="side-user-info">
              <div className="side-user-name">{me.displayName}</div>
              <div className="side-user-role">{me.role === 'ADMIN' ? 'ADMINISTRATOR' : 'PC CHECKER'}</div>
            </div>
          </div>
          <button className="btn btn-ghost btn-block" type="button" onClick={logout}>SIGN OUT</button>
        </aside>

        <div className="main">
          <header className="topbar">
            <nav className="topnav" aria-label="Primary">
              {NAV.map((item) => (
                <Link key={item.href} href={item.href} className={`nav-item ${pathname === item.href ? 'active' : ''}`}>
                  {item.label}
                </Link>
              ))}
            </nav>
            <div className="topbar-right">
              <span className="topbar-live">
                <span className={`live-dot small ${connected ? '' : 'off'}`} /> <span>{connected ? 'LIVE' : 'SYNCING'}</span>
              </span>
              <span className="clock">{clock}</span>
              <span className="role-chip">{me.role === 'ADMIN' ? 'ADMIN' : 'PC CHECKER'}</span>
            </div>
          </header>
          <div className="page-wrap">{children}</div>
        </div>
      </div>
    </>
  );
}
