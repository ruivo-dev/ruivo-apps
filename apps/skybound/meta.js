// meta.js — SKYBOUND: STREET BRAWLER persistent meta (SB-060).
//
// Pure module: no DOM access beyond guarded localStorage, no canvas, no
// imports. Schema v1:
//   { best: 0, settings: { mute:false, reducedMotion:false, highContrast:false } }
// stored under "skybound-brawler-v1". dailySeed() keeps the exact semantics
// net.js has always imported: a local YYYYMMDD number.

export const META_KEY = "skybound-brawler-v1";

export const SETTINGS = Object.freeze({
  mute: Object.freeze({ type: "boolean", def: false, label: "Mute sound" }),
  reducedMotion: Object.freeze({ type: "boolean", def: false, label: "Reduced motion" }),
  highContrast: Object.freeze({ type: "boolean", def: false, label: "High contrast" }),
});
export const SETTING_KEYS = Object.freeze(Object.keys(SETTINGS));

function storage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null; // access itself can throw (blocked cookies / private mode)
  }
}

const BOOL_TRUE = new Set([true, 1, "1", "true", "on", "yes"]);

function normalizeBool(value, def) {
  const v = typeof value === "string" ? value.trim().toLowerCase() : value;
  if (BOOL_TRUE.has(v)) return true;
  // Anything that is not an explicit true-ish value falls back to the
  // descriptor default (false for every current setting).
  return def === true && v !== undefined && v !== null ? def : false;
}

function clampBest(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}

export function defaultSettings() {
  const out = {};
  for (const key of SETTING_KEYS) out[key] = SETTINGS[key].def;
  return out;
}

export function defaultMeta() {
  return { best: 0, settings: defaultSettings() };
}

// Sanitize any stored/partial/corrupt shape into a valid current-schema meta.
export function normalizeMeta(raw) {
  const m = defaultMeta();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return m;
  m.best = clampBest(raw.best);
  const rawSettings =
    raw.settings && typeof raw.settings === "object" && !Array.isArray(raw.settings)
      ? raw.settings
      : {};
  for (const key of SETTING_KEYS) {
    m.settings[key] = normalizeBool(rawSettings[key], SETTINGS[key].def);
  }
  return m;
}

export function normalizeSetting(key, value) {
  const spec = SETTINGS[key];
  if (!spec) return undefined;
  return normalizeBool(value, spec.def);
}

export function loadMeta() {
  const s = storage();
  if (!s) return defaultMeta();
  try {
    const raw = s.getItem(META_KEY);
    if (!raw) return defaultMeta();
    return normalizeMeta(JSON.parse(raw));
  } catch {
    return defaultMeta(); // corrupt JSON or blocked storage -> defaults
  }
}

export function saveMeta(meta) {
  const s = storage();
  if (!s) return false;
  try {
    s.setItem(META_KEY, JSON.stringify(normalizeMeta(meta)));
    return true;
  } catch {
    return false;
  }
}

// Local YYYYMMDD number, e.g. 20261222. Invalid dates fall back to today.
export function dailySeed(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}
