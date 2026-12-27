/**
 * settings.js — device-local player settings for Lumen Drift.
 *
 * One versioned blob in localStorage (`lumen-drift:settings:v1`), a tiny
 * observable store, and a DOM applier that mirrors settings onto <body>
 * as classes + data attributes so CSS and gameplay code can read them:
 *
 *   body.reduce-motion            true when motion should be reduced
 *   body.reduce-flashes           true when storm/bloom flashes should be softened
 *   body[data-reduce-motion]      "1" | "0"
 *   body[data-reduce-flashes]     "1" | "0"
 *   body[data-invert-y]           "1" | "0"
 *   body[data-sensitivity]        numeric multiplier (0.5 – 2)
 *   body[data-shake]              0 – 100
 *   body[data-quality-setting]    auto | low | mid | high
 *   :root --shake-scale           shake / 100
 *
 * Every change persists immediately and dispatches `lumen:settings` on window:
 *
 *   window.addEventListener("lumen:settings", (e) => {
 *     const { settings, reducedMotion, reduceFlashes } = e.detail;
 *   });
 *
 * The app can read the singleton via `window.__lumenSettings`:
 *   get(), patch({...}), reset(), subscribe(fn), isReducedMotion(),
 *   isReduceFlashes().
 *
 * Wiring notes for the flight loop live in docs/judging/lumen-drift/integration-ux.md.
 */

export const SETTINGS_KEY = "lumen-drift:settings:v1";

export const DEFAULT_SETTINGS = Object.freeze({
  sensitivity: 1,
  invertY: false,
  reducedMotion: "auto", // "auto" | "on" | "off"
  reduceFlashes: "auto", // "auto" | "on" | "off"
  shake: 100,            // 0 – 100 (%)
  quality: "auto",       // "auto" | "low" | "mid" | "high"
});

const THREE_WAY = new Set(["auto", "on", "off"]);
const QUALITY = new Set(["auto", "low", "mid", "high"]);

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function sanitizeSettings(raw) {
  const out = { ...DEFAULT_SETTINGS };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const sens = Number(raw.sensitivity);
  if (Number.isFinite(sens)) out.sensitivity = Math.round(clamp(sens, 0.5, 2) * 100) / 100;
  out.invertY = !!raw.invertY;
  if (THREE_WAY.has(raw.reducedMotion)) out.reducedMotion = raw.reducedMotion;
  if (THREE_WAY.has(raw.reduceFlashes)) out.reduceFlashes = raw.reduceFlashes;
  const shake = Number(raw.shake);
  if (Number.isFinite(shake)) out.shake = Math.round(clamp(shake, 0, 100));
  if (QUALITY.has(raw.quality)) out.quality = raw.quality;
  return out;
}

export function loadSettings(storage) {
  if (!storage) return { ...DEFAULT_SETTINGS };
  try {
    const text = storage.getItem(SETTINGS_KEY);
    if (!text) return { ...DEFAULT_SETTINGS };
    return sanitizeSettings(JSON.parse(text));
  } catch (err) {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings, storage) {
  if (!storage) return;
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(sanitizeSettings(settings)));
  } catch (err) {
    // Private mode / blocked storage: session-only settings.
  }
}

/**
 * Settings store + DOM applier.
 * `win` and `doc` are injectable for tests; both default to the globals.
 */
export function createSettingsStore(options = {}) {
  const win = options.win || (typeof window !== "undefined" ? window : null);
  const doc = options.doc || (win && win.document) || (typeof document !== "undefined" ? document : null);
  let storage = options.storage;
  if (storage === undefined && win) {
    try {
      storage = win.localStorage;
    } catch (err) {
      storage = null;
    }
  }
  const listeners = new Set();
  let settings = sanitizeSettings(options.initial != null ? options.initial : loadSettings(storage));

  const motionQuery = win && typeof win.matchMedia === "function"
    ? win.matchMedia("(prefers-reduced-motion: reduce)")
    : null;
  const flashQuery = win && typeof win.matchMedia === "function"
    ? win.matchMedia("(prefers-reduced-motion: reduce)")
    : null;

  function prefersReducedMotion() {
    return !!(motionQuery && motionQuery.matches);
  }

  function reducedMotionActive() {
    if (settings.reducedMotion === "on") return true;
    if (settings.reducedMotion === "off") return false;
    return prefersReducedMotion();
  }

  function reduceFlashesActive() {
    if (settings.reduceFlashes === "on") return true;
    if (settings.reduceFlashes === "off") return false;
    return !!(flashQuery && flashQuery.matches);
  }

  function applyDom(reason) {
    if (!doc || !doc.body) return;
    const body = doc.body;
    const root = doc.documentElement;
    const reduced = reducedMotionActive();
    const flashes = reduceFlashesActive();
    body.classList.toggle("reduce-motion", reduced);
    body.classList.toggle("reduce-flashes", flashes);
    body.dataset.reduceMotion = reduced ? "1" : "0";
    body.dataset.reduceFlashes = flashes ? "1" : "0";
    body.dataset.invertY = settings.invertY ? "1" : "0";
    body.dataset.sensitivity = String(settings.sensitivity);
    body.dataset.shake = String(settings.shake);
    body.dataset.qualitySetting = settings.quality;
    if (root && root.style && typeof root.style.setProperty === "function") {
      root.style.setProperty("--shake-scale", String(settings.shake / 100));
    }
    if (win && typeof win.dispatchEvent === "function" && typeof win.CustomEvent === "function") {
      win.dispatchEvent(new win.CustomEvent("lumen:settings", {
        detail: { settings: { ...settings }, reducedMotion: reduced, reduceFlashes: flashes, reason: reason || "apply" },
      }));
    }
    for (const fn of listeners) {
      try { fn({ ...settings }, { reducedMotion: reduced, reduceFlashes: flashes }); } catch (err) { /* ignore */ }
    }
  }

  function patch(partial, reason) {
    if (!partial || typeof partial !== "object") return { ...settings };
    settings = sanitizeSettings({ ...settings, ...partial });
    saveSettings(settings, storage);
    applyDom(reason || "patch");
    return { ...settings };
  }

  function reset(reason) {
    settings = { ...DEFAULT_SETTINGS };
    saveSettings(settings, storage);
    applyDom(reason || "reset");
    return { ...settings };
  }

  function onSystemChange() {
    // Auto modes follow the OS live.
    if (settings.reducedMotion === "auto" || settings.reduceFlashes === "auto") applyDom("system");
  }
  if (motionQuery) {
    if (typeof motionQuery.addEventListener === "function") motionQuery.addEventListener("change", onSystemChange);
    else if (typeof motionQuery.addListener === "function") motionQuery.addListener(onSystemChange);
  }

  applyDom("init");

  return {
    key: SETTINGS_KEY,
    defaults: DEFAULT_SETTINGS,
    get: () => ({ ...settings }),
    patch,
    reset,
    apply: () => applyDom("apply"),
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    isReducedMotion: reducedMotionActive,
    isReduceFlashes: reduceFlashesActive,
    prefersReducedMotion,
    destroy() {
      listeners.clear();
      if (motionQuery) {
        if (typeof motionQuery.removeEventListener === "function") motionQuery.removeEventListener("change", onSystemChange);
        else if (typeof motionQuery.removeListener === "function") motionQuery.removeListener(onSystemChange);
      }
    },
  };
}

export default createSettingsStore;
