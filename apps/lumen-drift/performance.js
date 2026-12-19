/**
 * performance.js — quality tiers, device detection and the ?stats=1 overlay.
 *
 * Pure helpers plus one small, opt-in DOM overlay. app.js owns the renderer
 * and the adaptive scaler; this module only provides:
 *
 *   QUALITY_PRESETS        per-tier knobs (pixel ratio, stream radii, caps…)
 *   qualityFromSearch()    ?quality=low|mid|high override
 *   detectEnvironment()    coarse pointer / screen size / memory / cores
 *   detectQualityTier()    environment -> "low" | "mid" | "high"
 *   createStatsOverlay()   fps / frame ms / draw calls / triangles / particles
 *
 * The overlay is created only when the URL asks for it (?stats=1), so normal
 * play pays nothing: when disabled it returns null and app.js never calls it.
 */

export const QUALITY_TIERS = ["low", "mid", "high"];

/**
 * Per-tier knobs. "high" is the desktop baseline and must keep today's
 * rendering identical: cap 2, pixel budget 8.5M, fog 1.0, terrain 150 segs.
 *
 *   pixelRatioCap    hard cap on devicePixelRatio before the pixel budget
 *   minQualityScale  floor for the adaptive resolution scaler
 *   effectScale      particle/trail emission multiplier
 *   ecoRadiusScale   ecosystem stream radius + far LOD
 *   ecoCapScale      ecosystem instanced/point caps
 *   faunaRadiusScale fauna stream radius
 *   faunaCapScale    fauna instanced/point caps
 *   fogScale         draw distance (fog near/far) multiplier
 *   terrainSegments  terrain grid resolution (150 = desktop today)
 *   minimapHz        minimap/compass redraw rate
 *   visitorCount     sky creatures kept in the pool (7-8 draw calls each)
 */
export const QUALITY_PRESETS = {
  low: {
    name: "low",
    pixelRatioCap: 1,
    minQualityScale: 0.5,
    effectScale: 0.55,
    ecoRadiusScale: 0.7,
    ecoCapScale: 0.55,
    faunaRadiusScale: 0.72,
    faunaCapScale: 0.55,
    fogScale: 0.78,
    terrainSegments: 90,
    minimapHz: 12,
    visitorCount: 4,
  },
  mid: {
    name: "mid",
    // LD-042: live 390x844 pass showed mid at dpr 1.5 (741k px) saturating
    // fill rate; 1.25 cuts rendered pixels ~31% while staying sharper than low.
    pixelRatioCap: 1.25,
    minQualityScale: 0.55,
    effectScale: 0.8,
    ecoRadiusScale: 0.85,
    ecoCapScale: 0.75,
    faunaRadiusScale: 0.85,
    faunaCapScale: 0.75,
    fogScale: 0.92,
    terrainSegments: 120,
    minimapHz: 15,
    visitorCount: 6,
  },
  high: {
    name: "high",
    pixelRatioCap: 2,
    minQualityScale: 0.6,
    // PC-first: desktop can afford a denser, livelier valley than the
    // phone baseline; the adaptive scaler still steps these down if frames drop.
    effectScale: 1.15,
    ecoRadiusScale: 1.08,
    ecoCapScale: 1.2,
    faunaRadiusScale: 1.08,
    faunaCapScale: 1.2,
    fogScale: 1.04,
    // PC-first: a 2.25u near grid instead of 3u sharpens ridge silhouettes;
    // the adaptive scaler still protects frame time on weaker machines.
    terrainSegments: 200,
    minimapHz: 20,
    visitorCount: 6,
  },
};

/** Read ?quality=low|mid|high. Returns null when absent or invalid. */
export function qualityFromSearch(search) {
  const params = new URLSearchParams(search || "");
  const value = (params.get("quality") || "").toLowerCase();
  return QUALITY_PRESETS[value] ? value : null;
}

/** Snapshot the browser signals used for tier detection. */
export function detectEnvironment(win) {
  const w = win || (typeof window !== "undefined" ? window : null);
  if (!w) return {};
  const nav = w.navigator || {};
  return {
    coarsePointer: !!(w.matchMedia && w.matchMedia("(pointer: coarse)").matches),
    width: w.innerWidth || 0,
    height: w.innerHeight || 0,
    deviceMemory: nav.deviceMemory,
    hardwareConcurrency: nav.hardwareConcurrency,
  };
}

/**
 * Pick a tier from the environment. Desktops (fine pointer, wide screen) stay
 * high. Phones/tablets (coarse pointer) get mid, and weak hardware (<=2GB
 * memory or <=2 cores) drops to low. `deviceMemory` is missing on Safari, so
 * absent signals simply count as "not weak".
 */
export function detectQualityTier(env) {
  const e = env || {};
  const coarse = !!e.coarsePointer;
  const width = Number(e.width) || 0;
  const height = Number(e.height) || 0;
  const shortSide = Math.min(width || 1e9, height || 1e9);
  const small = shortSide <= 500;
  const mem = Number(e.deviceMemory);
  const cores = Number(e.hardwareConcurrency);
  if (coarse && ((Number.isFinite(mem) && mem <= 2) || (Number.isFinite(cores) && cores <= 2))) {
    return "low";
  }
  if (coarse || small) return "mid";
  return "high";
}

const STATS_REFRESH_MS = 250;

/**
 * Opt-in stats overlay (?stats=1). Returns null when disabled so callers can
 * skip every per-frame branch by checking the value once.
 *
 *   const stats = createStatsOverlay({ enabled, tier });
 *   // in the loop, after renderer.render():
 *   if (stats) stats.update(now, () => ({
 *     calls: renderer.info.render.calls,
 *     triangles: renderer.info.render.triangles,
 *     particles: activeParticleCount(),
 *     pixelRatio,
 *   }));
 */
export function createStatsOverlay(options) {
  const opts = options || {};
  if (!opts.enabled || typeof document === "undefined") return null;

  const el = document.createElement("div");
  el.className = "perf-stats";
  el.setAttribute("aria-hidden", "true");

  const rows = [
    ["fps", "fps"],
    ["frame", "frame ms"],
    ["calls", "draw calls"],
    ["tris", "triangles"],
    ["particles", "particles"],
    ["pr", "pixel ratio"],
    ["tier", "tier"],
  ];
  const values = {};
  if (opts.tier) {
    el.dataset.tier = opts.tier;
  }
  for (const [key, label] of rows) {
    const row = document.createElement("div");
    row.className = "perf-row";
    const name = document.createElement("span");
    name.className = "perf-key";
    name.textContent = label;
    const value = document.createElement("span");
    value.className = "perf-value";
    value.textContent = "—";
    row.appendChild(name);
    row.appendChild(value);
    el.appendChild(row);
    values[key] = value;
  }
  document.body.appendChild(el);
  if (opts.tier) values.tier.textContent = opts.tier;

  let lastMs = 0;
  let haveLast = false;
  let windowStart = 0;
  let frames = 0;
  let shownMs = 0;

  function set(key, text) {
    const node = values[key];
    if (node && node.textContent !== text) node.textContent = text;
  }

  return {
    element: el,
    update(nowMs, sample) {
      const now = typeof nowMs === "number" ? nowMs : 0;
      if (!haveLast) {
        haveLast = true;
        lastMs = now;
        windowStart = now;
        return;
      }
      frames += 1;
      lastMs = now;
      if (now - shownMs < STATS_REFRESH_MS) return;
      shownMs = now;

      const elapsed = now - windowStart;
      const fps = elapsed > 0 ? Math.round((frames * 1000) / elapsed) : 0;
      const frameMs = frames > 0 ? elapsed / frames : 0;
      set("fps", String(fps));
      set("frame", frameMs.toFixed(1));
      frames = 0;
      windowStart = now;

      const data = typeof sample === "function" ? sample() : null;
      if (!data) return;
      if (data.calls !== undefined) set("calls", String(data.calls));
      if (data.triangles !== undefined) set("tris", String(Math.round(data.triangles / 1000)) + "k");
      if (data.particles !== undefined) set("particles", String(data.particles));
      if (data.pixelRatio !== undefined) set("pr", Number(data.pixelRatio).toFixed(2));
    },
  };
}
