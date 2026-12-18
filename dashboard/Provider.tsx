'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';

export interface StaffUser {
  id: string;
  username: string;
  displayName: string;
  role: 'ADMIN' | 'CHECKER';
  active: boolean;
  createdAt?: string | null;
  lastLoginAt?: string | null;
}

export interface StaffState {
  me: StaffUser;
  serverTime?: string;
  sessions: any[];
  events: any[];
  stats: Record<string, number>;
  staff: StaffUser[];
  rules: any[] | null;
  exclusions: any[];
  categories: { id: string; label: string }[];
  totalProbes: number;
}

interface Toast {
  id: number;
  msg: string;
  type: string;
}

export interface StaffContextValue {
  state: StaffState;
  connected: boolean;
  selectedId: string | null;
  selectSession: (id: string | null) => void;
  refresh: () => Promise<void>;
  toast: (msg: string, type?: string) => void;
  act: (url: string, method: string, body?: unknown, okMsg?: string) => Promise<{ ok: boolean; status: number; data: any }>;
  modal: ReactNode | null;
  openModal: (node: ReactNode) => void;
  closeModal: () => void;
  rightTab: 'command' | 'live' | 'reports';
  setRightTab: (tab: 'command' | 'live' | 'reports') => void;
  search: string;
  setSearch: (v: string) => void;
  reportFilter: string;
  setReportFilter: (v: string) => void;
  reportSessionId: string | null;
  setReportSessionId: (id: string | null) => void;
}

const StaffContext = createContext<StaffContextValue | null>(null);

export function useStaff(): StaffContextValue {
  const ctx = useContext(StaffContext);
  if (!ctx) throw new Error('useStaff must be used inside the dashboard provider');
  return ctx;
}

export default function Provider({ initialState, children }: { initialState: StaffState; children: ReactNode }) {
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;

  const [state, setState] = useState<StaffState>(initialState);
  const [connected, setConnected] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<'command' | 'live' | 'reports'>('command');
  const [search, setSearch] = useState('');
  const [reportFilter, setReportFilter] = useState('ALL');
  const [reportSessionId, setReportSessionId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [modal, setModal] = useState<ReactNode | null>(null);
  const toastSeq = useRef(1);

  const toast = useCallback((msg: string, type: string = 'info') => {
    const id = toastSeq.current++;
    setToasts((t) => [...t, { id, msg, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3400);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/staff/state', { credentials: 'same-origin', cache: 'no-store' });
      if (res.status === 401) { routerRef.current.replace('/login'); return; }
      const data = await res.json().catch(() => null);
      if (res.ok && data && data.me) setState(data as StaffState);
    } catch {
      /* keep last known state while offline */
    }
  }, []);

  // Live updates over WebSocket.
  useEffect(() => {
    let ws: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;

    const connect = () => {
      if (stopped) return;
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
      try {
        ws = new WebSocket(`${proto}://${window.location.host}/ws`);
      } catch {
        retry = setTimeout(connect, 2500);
        return;
      }
      ws.onopen = () => setConnected(true);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg && msg.type === 'snapshot' && msg.data && msg.data.me) setState(msg.data as StaffState);
        } catch { /* ignore malformed frames */ }
      };
      ws.onclose = () => {
        setConnected(false);
        if (!stopped) retry = setTimeout(connect, 2500);
      };
      ws.onerror = () => { try { ws?.close(); } catch { /* ignore */ } };
    };
    connect();
    return () => {
      stopped = true;
      if (retry) clearTimeout(retry);
      try { ws?.close(); } catch { /* ignore */ }
    };
  }, []);

  const act = useCallback(async (url: string, method: string, body?: unknown, okMsg?: string) => {
    try {
      const res = await fetch(url, {
        method,
        credentials: 'same-origin',
        headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) routerRef.current.replace('/login');
        else toast(data.error || 'Action failed.', 'error');
        return { ok: false, status: res.status, data };
      }
      if (okMsg) toast(okMsg, 'success');
      await refresh();
      return { ok: true, status: res.status, data };
    } catch {
      toast('Cannot reach the server.', 'error');
      return { ok: false, status: 0, data: {} };
    }
  }, [refresh, toast]);

  const openModal = useCallback((node: ReactNode) => setModal(node), []);
  const closeModal = useCallback(() => setModal(null), []);
  const selectSession = useCallback((id: string | null) => setSelectedId(id), []);

  // Drop stale selections when sessions disappear or are reassigned.
  useEffect(() => {
    if (selectedId && !state.sessions.some((s) => s.id === selectedId)) setSelectedId(null);
    if (reportSessionId && !state.sessions.some((s) => s.id === reportSessionId)) setReportSessionId(null);
  }, [state.sessions, selectedId, reportSessionId]);

  const value: StaffContextValue = {
    state, connected, selectedId, selectSession, refresh, toast, act, modal, openModal, closeModal,
    rightTab, setRightTab, search, setSearch, reportFilter, setReportFilter, reportSessionId, setReportSessionId,
  };

  return (
    <StaffContext.Provider value={value}>
      {children}
      {modal && (
        <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) closeModal(); }}>
          <div className="modal glass" role="dialog" aria-modal="true">{modal}</div>
        </div>
      )}
      <div className="toast-root" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast show toast-${t.type}`}>{t.msg}</div>)}
      </div>
    </StaffContext.Provider>
  );
}
