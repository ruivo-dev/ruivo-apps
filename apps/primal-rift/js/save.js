// Meta progression that persists between runs.

const KEY = 'primal-rift.meta.v1';

const DEFAULTS = { embers: 0, bestDepth: 1, runs: 0, unlocked: [] };

export function loadMeta() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveMeta(meta) {
  try { localStorage.setItem(KEY, JSON.stringify(meta)); } catch { /* private mode */ }
}
