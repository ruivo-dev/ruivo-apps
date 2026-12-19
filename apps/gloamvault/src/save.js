// localStorage-backed meta progression.

const KEY = "gloamvault.save.v1";

const DEFAULTS = {
  gloam: 0,
  spent: 0,
  bestFloor: 0,
  runs: 0,
  kills: 0,
  bossKills: 0,
  totalRooms: 0,
  classPlays: {},
  meta: {},
  muted: false,
};

let cache = null;

export function loadSave() {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    cache = raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS };
  } catch {
    cache = { ...DEFAULTS };
  }
  return cache;
}

export function writeSave(patch = {}) {
  const next = { ...loadSave(), ...patch };
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Private mode / storage full: run continues, meta just won't persist.
  }
  return next;
}

export function resetSave() {
  cache = { ...DEFAULTS };
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
