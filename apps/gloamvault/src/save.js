// localStorage-backed meta progression.

import { normalizeSettings } from "./config.js";

const KEY = "gloamvault.save.v1";

let cache = null;

const isRecord = (v) => !!v && typeof v === "object" && !Array.isArray(v);

// Anything that is not a non-negative finite number becomes the fallback.
const count = (value, fallback = 0) => {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
};

const counterMap = (value) => {
  const out = {};
  if (!isRecord(value)) return out;
  for (const [key, raw] of Object.entries(value)) {
    const n = count(raw, 0);
    if (n > 0) out[key] = n;
  }
  return out;
};

// Daily Vault results, one small record per UTC day, keyed by YYYY-MM-DD.
const dailyMap = (value) => {
  const out = {};
  if (!isRecord(value)) return out;
  for (const [key, raw] of Object.entries(value)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !isRecord(raw)) continue;
    const entry = {
      runs: count(raw.runs),
      bestFloor: count(raw.bestFloor),
      bestKills: count(raw.bestKills),
      bestGloam: count(raw.bestGloam),
      bestTime: count(raw.bestTime),
      bestClass: typeof raw.bestClass === "string" ? raw.bestClass : null,
      at: count(raw.at),
    };
    if (entry.runs > 0) out[key] = entry;
  }
  return out;
};

// Old, hand-edited or corrupt saves must never break boot: every field is
// checked against its expected shape and unknown values fall back to defaults.
export function sanitizeSave(raw) {
  const src = isRecord(raw) ? raw : {};
  const meta = {};
  for (const [id, rank] of Object.entries(counterMap(src.meta))) {
    meta[id] = rank;
  }
  return {
    gloam: count(src.gloam),
    spent: count(src.spent),
    bestFloor: count(src.bestFloor),
    runs: count(src.runs),
    kills: count(src.kills),
    bossKills: count(src.bossKills),
    totalRooms: count(src.totalRooms),
    classPlays: counterMap(src.classPlays),
    classBest: counterMap(src.classBest),
    achievements: counterMap(src.achievements),
    playTime: count(src.playTime),
    meta,
    daily: dailyMap(src.daily),
    muted: src.muted === true,
    settings: normalizeSettings(src.settings),
  };
}

export function loadSave() {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    cache = sanitizeSave(raw ? JSON.parse(raw) : null);
  } catch {
    // No localStorage (private mode), unreadable storage or corrupt JSON.
    cache = sanitizeSave(null);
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
  // Accessibility choices are not progress: a vault reset keeps them.
  const keep = loadSave().settings;
  cache = sanitizeSave({ settings: keep });
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* ignore */
  }
}
