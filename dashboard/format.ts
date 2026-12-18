export const STATUS_META: Record<string, [string, string]> = {
  WAITING: ['WAITING', 'pill-wait'],
  SCANNING: ['SCANNING', 'pill-scan'],
  COMPLETED: ['COMPLETED', 'pill-done'],
  CLOSED: ['CLOSED', 'pill-closed'],
};

export const VERDICT_META: Record<string, [string, string]> = {
  CLEAN: ['CLEAN', 'pill-clean'],
  REVIEW: ['REVIEW', 'pill-review'],
  SUSPICIOUS: ['SUSPICIOUS', 'pill-susp'],
};

export const SEV_META: Record<string, string> = { HIGH: 'pill-high', MEDIUM: 'pill-med', LOW: 'pill-low' };

export const FACT_LABELS: [string, string][] = [
  ['machineName', 'Machine name'], ['userName', 'Windows user'], ['osVersion', 'OS'], ['locale', 'Locale'],
  ['cpuName', 'CPU'], ['cpuCores', 'CPU threads'], ['ramGb', 'Memory (GB)'], ['gpuName', 'GPU'],
  ['osArchitecture', 'Architecture'], ['virtualMachine', 'Virtual machine'],
  ['processCount', 'Processes'], ['suspiciousProcesses', 'Suspicious processes'], ['debuggerPresent', 'Debugger present'],
  ['fivemInstalled', 'FiveM installed'], ['fivemPath', 'FiveM path'], ['fivemUntrustedBinaries', 'Untrusted binaries'],
  ['fivemProxyDlls', 'Proxy DLLs'], ['fivemPlugins', 'Plugins'], ['fivemUnexpectedPlugins', 'Unexpected plugins'],
  ['fivemAsiFiles', 'ASI files'], ['fivemUnsignedModules', 'Unsigned modules'], ['fivemSuspiciousModules', 'Injector modules'],
  ['fivemBaselineChecked', 'Baseline checked'], ['fivemCoreModified', 'Modified core files'], ['fivemCacheModified', 'Modified cache files'],
  ['agentVersion', 'Agent version'], ['fingerprint', 'Fingerprint'],
];

export function fmtTime(iso?: string | null): string {
  if (!iso) return '—';
  try { return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }); } catch { return '—'; }
}

export function fmtDateTime(iso?: string | null): string {
  if (!iso) return '—';
  try { return new Date(iso).toLocaleString([], { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch { return String(iso); }
}

export function timeAgo(iso?: string | null): string {
  if (!iso) return '—';
  const d = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(d)) return '—';
  if (d < 60000) return 'just now';
  if (d < 3600000) return Math.floor(d / 60000) + 'm ago';
  if (d < 86400000) return Math.floor(d / 3600000) + 'h ago';
  return Math.floor(d / 86400000) + 'd ago';
}

export function pct(session: any): number {
  return Math.max(0, Math.min(100, Math.round((session?.progress?.percent as number) || 0)));
}

export function catLabel(categories: { id: string; label: string }[], id?: string | null): string {
  const c = categories.find((x) => x.id === id);
  return c ? c.label.toUpperCase() : String(id || '');
}

export function fmtValue(v: unknown): string {
  if (v === null || v === undefined) return '—';
  const s = Array.isArray(v) ? v.join(', ') : String(v);
  return s.length > 64 ? s.slice(0, 61) + '…' : s;
}

export function codeMeta(code: any): { text: string; sub: string; muted: boolean } {
  if (!code) return { text: '—', sub: 'NO CODE', muted: true };
  const remaining = Math.max(0, Math.round((new Date(code.expiresAt).getTime() - Date.now()) / 60000));
  const sub = code.status === 'ACTIVE' ? `EXPIRES ~${remaining}m` : code.status;
  return { text: code.value, sub, muted: code.status !== 'ACTIVE' };
}
