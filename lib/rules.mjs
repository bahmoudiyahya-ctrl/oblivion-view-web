// Shared rule catalog and rule engine. Imported by the Next.js API (TS) and by
// the Node scripts in database/. Plain ESM so both runtimes can use it.

export const CATEGORIES = [
  { id: 'IDENTITY', label: 'Machine Identity', probes: [
    { key: 'machineName', label: 'Machine name' },
    { key: 'userName', label: 'Windows user' },
    { key: 'osVersion', label: 'Operating system' },
    { key: 'locale', label: 'Locale and time zone' },
  ] },
  { id: 'SYSTEM', label: 'System Hardware', probes: [
    { key: 'cpuName', label: 'Processor model' },
    { key: 'cpuCores', label: 'Logical CPU cores' },
    { key: 'ramGb', label: 'Installed memory (GB)' },
    { key: 'gpuName', label: 'Graphics adapter' },
    { key: 'osArchitecture', label: 'OS architecture' },
    { key: 'virtualMachine', label: 'Virtual machine check' },
  ] },
  { id: 'PROCESSES', label: 'Process Watch', probes: [
    { key: 'processCount', label: 'Running process count' },
    { key: 'suspiciousProcesses', label: 'Known cheat and injector processes' },
    { key: 'debuggerPresent', label: 'Debugger detection' },
  ] },
  { id: 'CITIZENFX', label: 'CitizenFX / FiveM', probes: [
    { key: 'fivemInstalled', label: 'FiveM installation' },
    { key: 'fivemPath', label: 'Install location' },
    { key: 'fivemUntrustedBinaries', label: 'Binary signature validation' },
    { key: 'fivemProxyDlls', label: 'Proxy DLL check' },
    { key: 'fivemPlugins', label: 'Plugins folder inventory' },
    { key: 'fivemUnexpectedPlugins', label: 'Unexpected plugin files' },
    { key: 'fivemAsiFiles', label: 'ASI plugin files' },
    { key: 'fivemUnsignedModules', label: 'Unsigned modules in FiveM process' },
    { key: 'fivemSuspiciousModules', label: 'Injector modules in FiveM process' },
  ] },
  { id: 'FIVEM_FILES', label: 'FiveM File Integrity', probes: [
    { key: 'fivemBaselineChecked', label: 'Integrity baseline manifest' },
    { key: 'fivemCoreModified', label: 'CitizenFX core file hashes' },
    { key: 'fivemCacheModified', label: 'FiveM cache file hashes' },
  ] },
  { id: 'INTEGRITY', label: 'Report Integrity', probes: [
    { key: 'fingerprint', label: 'Hardware fingerprint' },
    { key: 'agentVersion', label: 'Checker agent version' },
  ] },
];

export const PROBE_LIST = CATEGORIES.flatMap((c) => c.probes.map((p) => ({ ...p, category: c.id })));
export const PROBE_KEYS = PROBE_LIST.map((p) => p.key);
export const PROBE_LABELS = Object.fromEntries(PROBE_LIST.map((p) => [p.key, p.label]));
export const TOTAL_PROBES = PROBE_KEYS.length;

// Server-side detection rules. The desktop agent sends raw facts; the server
// decides what counts as a finding and computes the final verdict.
export const SEED_RULES = [
  { id: 'rule_debugger', key: 'debuggerPresent', op: 'truthy', value: null, name: 'Debugger attached', category: 'PROCESSES', severity: 'HIGH', enabled: true, description: 'A debugger was attached to the checker process during the inspection.' },
  { id: 'rule_suspicious_process', key: 'suspiciousProcesses', op: 'truthy', value: null, name: 'Known cheat or injector process running', category: 'PROCESSES', severity: 'HIGH', enabled: true, description: 'A running process matches the known cheat, debugger or injector blocklist.' },
  { id: 'rule_fivem_untrusted_binary', key: 'fivemUntrustedBinaries', op: 'truthy', value: null, name: 'Untrusted FiveM binary signature', category: 'CITIZENFX', severity: 'HIGH', enabled: true, description: 'A FiveM executable or library is unsigned, has an invalid signature, or is signed by a publisher outside the trusted vendor list (CitizenFX / Rockstar Games, Microsoft, Valve, GPU vendors).' },
  { id: 'rule_fivem_proxy_dll', key: 'fivemProxyDlls', op: 'truthy', value: null, name: 'Proxy DLL found in FiveM directory', category: 'CITIZENFX', severity: 'HIGH', enabled: true, description: 'A DLL with a system library name (for example d3d11.dll or dxgi.dll) sits in the FiveM folder. This is a common cheat loading method.' },
  { id: 'rule_fivem_suspicious_module', key: 'fivemSuspiciousModules', op: 'truthy', value: null, name: 'Injector module loaded in FiveM process', category: 'CITIZENFX', severity: 'HIGH', enabled: true, description: 'A module matching the injector blocklist is loaded in a running FiveM process.' },
  { id: 'rule_fivem_core_modified', key: 'fivemCoreModified', op: 'truthy', value: null, name: 'CitizenFX core file modified', category: 'FIVEM_FILES', severity: 'HIGH', enabled: true, description: 'A core FiveM file does not match the SHA-256 hash in the integrity baseline manifest.' },
  { id: 'rule_fivem_unsigned_module', key: 'fivemUnsignedModules', op: 'truthy', value: null, name: 'Unsigned module in FiveM process', category: 'CITIZENFX', severity: 'MEDIUM', enabled: true, description: 'A loaded module in the FiveM process is outside the install folder and has no trusted signature.' },
  { id: 'rule_fivem_plugin_unexpected', key: 'fivemUnexpectedPlugins', op: 'truthy', value: null, name: 'Unexpected plugin in FiveM plugins folder', category: 'CITIZENFX', severity: 'MEDIUM', enabled: true, description: 'A plugin file is not on the allowed plugin list.' },
  { id: 'rule_fivem_cache_modified', key: 'fivemCacheModified', op: 'truthy', value: null, name: 'FiveM cache file modified', category: 'FIVEM_FILES', severity: 'MEDIUM', enabled: true, description: 'A FiveM cache file does not match the SHA-256 hash in the integrity baseline manifest.' },
  { id: 'rule_vm', key: 'virtualMachine', op: 'truthy', value: null, name: 'Virtual machine detected', category: 'SYSTEM', severity: 'MEDIUM', enabled: true, description: 'The system manufacturer or model identifies a virtual machine (VMware, VirtualBox, QEMU, KVM, Xen).' },
  { id: 'rule_low_cores', key: 'cpuCores', op: 'lt', value: 2, name: 'Low CPU core count', category: 'SYSTEM', severity: 'MEDIUM', enabled: true, description: 'Fewer than 2 logical CPU cores were reported.' },
  { id: 'rule_duplicate_fp', key: 'duplicateFingerprint', op: 'truthy', value: null, name: 'Duplicate machine fingerprint', category: 'SYSTEM', severity: 'MEDIUM', enabled: true, description: 'Another completed inspection reported the same hardware fingerprint.' },
  { id: 'rule_fivem_asi', key: 'fivemAsiFiles', op: 'truthy', value: null, name: 'ASI plugin present in FiveM folder', category: 'CITIZENFX', severity: 'LOW', enabled: true, description: 'An ASI plugin file was found in the FiveM plugins folder.' },
  { id: 'rule_low_ram', key: 'ramGb', op: 'lt', value: 4, name: 'Low system memory', category: 'SYSTEM', severity: 'LOW', enabled: true, description: 'Less than 4 GB of system memory was reported.' },
].map((r, i) => ({ ...r, sort: i }));

const SEV_RANK = { HIGH: 0, MEDIUM: 1, LOW: 2 };
const SEV_WEIGHT = { HIGH: 35, MEDIUM: 15, LOW: 5 };

export function testRule(rule, raw) {
  const v = rule.value;
  switch (rule.op) {
    case 'truthy': return raw === true || raw === 'true' || (typeof raw === 'number' && raw > 0) || (typeof raw === 'string' && raw.length > 0 && raw !== 'false') || (Array.isArray(raw) && raw.length > 0);
    case 'falsy': return raw === false || raw === 'false' || raw === 0;
    case 'eq': return String(raw).toLowerCase() === String(v).toLowerCase();
    case 'neq': return String(raw).toLowerCase() !== String(v).toLowerCase();
    case 'includes': return typeof raw === 'string' && raw.toLowerCase().includes(String(v).toLowerCase());
    case 'notIncludes': return typeof raw === 'string' && !raw.toLowerCase().includes(String(v).toLowerCase());
    case 'lt': return Number.isFinite(Number(raw)) && Number(raw) < Number(v);
    case 'lte': return Number.isFinite(Number(raw)) && Number(raw) <= Number(v);
    case 'gt': return Number.isFinite(Number(raw)) && Number(raw) > Number(v);
    case 'gte': return Number.isFinite(Number(raw)) && Number(raw) >= Number(v);
    default: return false;
  }
}

export function evaluateRules(facts, rules) {
  const findings = [];
  for (const rule of rules || []) {
    if (!rule.enabled) continue;
    const raw = facts[rule.key];
    if (raw === undefined || raw === null) continue;
    if (!testRule(rule, raw)) continue;
    findings.push({
      id: 'f_' + (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16) : Math.random().toString(16).slice(2)),
      ruleId: rule.id,
      key: rule.key,
      name: rule.name,
      description: rule.description,
      category: rule.category,
      severity: rule.severity,
      value: Array.isArray(raw) ? raw.join(', ') : typeof raw === 'object' ? JSON.stringify(raw) : raw,
      status: 'PENDING',
      reviewedBy: null,
      reviewedAt: null,
    });
  }
  findings.sort((a, b) => (SEV_RANK[a.severity] ?? 9) - (SEV_RANK[b.severity] ?? 9));
  return findings;
}

export function computeVerdict(findings) {
  let score = 100;
  let any = false;
  let high = false;
  for (const f of findings) {
    any = true;
    if (f.severity === 'HIGH') high = true;
    score -= SEV_WEIGHT[f.severity] ?? 5;
  }
  score = Math.max(0, Math.min(100, score));
  return { verdict: high ? 'SUSPICIOUS' : any ? 'REVIEW' : 'CLEAN', score };
}

export function matchExclusions(session, exclusions) {
  const fp = String(session.fingerprint || '').toLowerCase();
  const label = String(session.label || '').toLowerCase();
  for (const ex of exclusions || []) {
    const p = String(ex.pattern || '').toLowerCase().trim();
    if (!p) continue;
    if (fp && fp.startsWith(p)) return ex;
    if (label && label.includes(p)) return ex;
  }
  return null;
}

export function sanitizeFact(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') return value.slice(0, 500);
  if (Array.isArray(value)) return value.slice(0, 40).map((x) => String(x).slice(0, 200));
  return null;
}
