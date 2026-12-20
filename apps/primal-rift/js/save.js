// Meta progression that persists between runs. Versioned schema v2 with a
// lossless migration from the v1 shape (embers, bestDepth, runs, unlocked).

const KEY = 'primal-rift.meta.v2';
const LEGACY_KEY = 'primal-rift.meta.v1';

export const SAVE_VERSION = 2;

export function defaultMeta() {
  return {
    version: SAVE_VERSION,
    embers: 0,
    bestDepth: 1,
    runs: 0,
    clears: 0,
    unlocked: [],
    stats: {
      totalKills: 0,
      bossKills: {},
      victories: 0,
      lifetimeEmbers: 0,
      bestTime: null,
    },
  };
}

/** Fill in every field so callers never have to guard for undefined. */
export function normalizeMeta(raw) {
  const base = defaultMeta();
  const src = raw && typeof raw === 'object' ? raw : {};
  const m = { ...base, ...src };
  m.version = SAVE_VERSION;
  m.embers = Number.isFinite(m.embers) ? m.embers : 0;
  m.bestDepth = Number.isFinite(m.bestDepth) ? m.bestDepth : 1;
  m.runs = Number.isFinite(m.runs) ? m.runs : 0;
  m.clears = Number.isFinite(m.clears) ? m.clears : 0;
  m.unlocked = Array.isArray(m.unlocked) ? m.unlocked.slice() : [];
  const st = src.stats && typeof src.stats === 'object' ? src.stats : {};
  m.stats = { ...base.stats, ...st };
  m.stats.bossKills = st.bossKills && typeof st.bossKills === 'object' ? { ...st.bossKills } : {};
  return m;
}

/** v1 -> v2. v1 is a subset, so this is a normalize plus a version stamp. */
export function migrateMeta(raw) {
  return normalizeMeta(raw);
}

export function loadMeta() {
  try {
    const raw = localStorage.getItem(KEY) ?? localStorage.getItem(LEGACY_KEY);
    if (!raw) return defaultMeta();
    return migrateMeta(JSON.parse(raw));
  } catch {
    return defaultMeta();
  }
}

export function saveMeta(meta) {
  try {
    localStorage.setItem(KEY, JSON.stringify(normalizeMeta(meta)));
  } catch {
    /* private mode / quota */
  }
}

// ---------------------------------------------------------------- helpers
export function hasUnlock(meta, key) {
  return !!meta && Array.isArray(meta.unlocked) && meta.unlocked.includes(key);
}

/** Returns true only the first time the key is granted. */
export function grantUnlock(meta, key) {
  if (!meta) return false;
  if (!Array.isArray(meta.unlocked)) meta.unlocked = [];
  if (meta.unlocked.includes(key)) return false;
  meta.unlocked.push(key);
  return true;
}

export function spendEmbers(meta, amount) {
  if (!meta || amount <= 0) return amount <= 0;
  if ((meta.embers || 0) < amount) return false;
  meta.embers -= amount;
  return true;
}
