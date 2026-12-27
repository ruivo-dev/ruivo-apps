/**
 * minimap.js — Lumen Drift minimap + compass / waypoint guidance HUD (WS-5).
 *
 * Vanilla ES module (no THREE dependency): everything is drawn with Canvas 2D.
 * The module owns the HUD behaviour (M key, toggle button, resize, DPR,
 * visibility, intro hide, DOM guidance text) and is driven by app.js with one
 * `update(shipX, shipY, shipZ, yaw, started)` call per frame.
 *
 * Usage
 * -----
 *   import { createMinimap } from "./minimap.js";
 *
 *   const minimap = createMinimap({
 *     world,                       // createWorld() instance (canyonCenter, forkZone, landmarks)
 *     getOrbs: () => orbs,         // read-only access to [{ x, y, z }]
 *     getVisitors: () => visitors, // read-only access to [{ active, group, kind }]
 *     // optional: getStructures: () => structures, or structures: [...]
 *     // optional fog of war (LD-011): hide landmarks/structures until seen.
 *     isDiscovered: (id) => gameplay.has(id),
 *   });
 *   ...
 *   minimap.update(shipX, shipY, shipZ, yaw, started);
 *   // on resize: minimap.resize();
 *
 * Notes
 * -----
 * - North-up map: the ship flies toward -Z at yaw 0, which is "up" (north) on
 *   the map. The player arrow at the centre shows the current heading.
 * - LD-029: the map fills in as you explore (z-bucket fog), region bands are
 *   painted under the river with their names, region crossover lines mark the
 *   gates, and the HUD chip names the region you are in.
 * - Redraws are throttled (~20 Hz) and skip entirely while the intro is
 *   showing or the HUD is toggled off, so the cost stays negligible.
 * - All per-tick data goes into pre-allocated typed arrays / closure fields;
 *   nothing is allocated per frame except a handful of throttled DOM strings.
 * - Drawing happens in CSS pixels via ctx.setTransform(dpr, 0, 0, dpr, 0, 0).
 */

const TAU = Math.PI * 2;
const HALF_PI = Math.PI / 2;
const MAP_RANGE = 155;          // world units from map centre to rim
const DRAW_INTERVAL_MS = 50;    // ~20 Hz redraw
const TEXT_INTERVAL_MS = 250;   // ~4 Hz DOM distance text
const LANDMARK_QUERY_RADIUS = 200;
const HINT_DURATION_MS = 9000;  // "Follow the river" hint lifetime after start
const GUIDE_DURATION_MS = 8000; // guide rows (lights / landmark) auto-hide after start
const EXPLORE_BUCKET = 8;       // world units per explored map bucket
const EXPLORE_REACH = 9;        // buckets revealed around the ship (~72 units)
const REGION_FLASH_MS = 2600;   // how long a region name stays highlighted
const EMPTY = Object.freeze([]);
const LANDMARK_NAMES = ["Spire", "Massif", "Mesa"];
const COMPASS_POINTS = ["N", "E", "S", "W"];
const FONT_STACK = '"Instrument Sans", "Avenir Next", "Segoe UI", sans-serif';

// Region paint for the map bands. Kept as plain hex so this module stays free
// of a runtime world.js dependency; world.js exports the same values.
const REGION_HEX = ["#7fae7a", "#b79ad0", "#d8a06a", "#6fc0c4"];
const REGION_SHORT = ["Moss", "Crystal", "Autumn", "Wetland"];

function nowMs() {
  return typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
}

function hexToRgb(value, fallback) {
  if (!value) return fallback;
  let hex = String(value).trim();
  if (hex.charAt(0) === "#") hex = hex.slice(1);
  if (hex.length === 3) {
    hex = hex.charAt(0) + hex.charAt(0) + hex.charAt(1) + hex.charAt(1) + hex.charAt(2) + hex.charAt(2);
  }
  if (hex.length !== 6) return fallback;
  const n = parseInt(hex, 16);
  if (!isFinite(n) || n < 0) return fallback;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixRgb(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

function rgba(rgb, a) {
  return "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + "," + a + ")";
}

function readThemeColors() {
  const fallback = {
    accent: [166, 236, 212],
    orb: [255, 232, 187],
    violet: [240, 183, 162],
    text: [251, 244, 228],
  };
  if (typeof document === "undefined" || !document.documentElement) return fallback;
  let cs = null;
  try {
    cs = getComputedStyle(document.documentElement);
  } catch (err) {
    return fallback;
  }
  if (!cs) return fallback;
  return {
    accent: hexToRgb(cs.getPropertyValue("--accent"), fallback.accent),
    orb: hexToRgb(cs.getPropertyValue("--orb"), fallback.orb),
    violet: hexToRgb(cs.getPropertyValue("--violet"), fallback.violet),
    text: hexToRgb(cs.getPropertyValue("--text"), fallback.text),
  };
}

function buildColors(theme) {
  const white = [255, 255, 255];
  const accent = theme.accent;
  const orb = theme.orb;
  const violet = theme.violet;
  const text = theme.text;
  const riverC = mixRgb(accent, white, 0.5);
  const arrow = mixRgb(text, white, 0.35);
  const landmarkBright = mixRgb(violet, white, 0.3);
  const visitor = mixRgb(violet, white, 0.4);
  return {
    mapBgInner: "rgba(48, 86, 72, 0.96)",
    mapBgMid: "rgba(21, 46, 39, 0.97)",
    mapBgOuter: "rgba(7, 20, 17, 0.98)",
    ring: "rgba(231, 204, 147, 0.14)",
    scaleText: "rgba(245, 236, 214, 0.42)",
    rim: "rgba(231, 204, 147, 0.42)",
    north: rgba(accent, 0.95),
    river: rgba(accent, 0.46),
    riverCore: rgba(riverC, 0.62),
    riverFork: rgba(accent, 0.4),
    landmark: rgba(violet, 0.72),
    landmarkNext: rgba(landmarkBright, 0.96),
    landmarkEdge: "rgba(14, 28, 26, 0.55)",
    structure: rgba(orb, 0.92),
    structureEdge: "rgba(14, 28, 26, 0.6)",
    visitor: rgba(visitor, 0.8),
    orb: rgba(orb, 1),
    orbRing: rgba(orb, 0.6),
    orbStem: rgba(orb, 0.42),
    accent: rgba(accent, 0.95),
    accentLine: rgba(accent, 0.36),
    arrow: rgba(arrow, 0.98),
    arrowEdge: "rgba(12, 26, 24, 0.82)",
    arrowBack: "rgba(10, 24, 23, 0.6)",
    wedge: rgba(accent, 0.08),
    tick: "rgba(251, 244, 228, 0.3)",
    muted: "rgba(216, 211, 189, 0.62)",
    regionPaint: REGION_HEX.map((h) => rgba(hexToRgb(h, [120, 150, 130]), 0.3)),
    regionEdge: "rgba(255, 238, 208, 0.5)",
    regionLabel: "rgba(251, 244, 228, 0.74)",
    regionLabelShadow: "rgba(8, 20, 18, 0.8)",
  };
}

function makeGlowSprite(rgb) {
  const size = 64;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  if (!g) return c;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(255,255,255,0.98)");
  grad.addColorStop(0.2, rgba(rgb, 0.95));
  grad.addColorStop(0.44, rgba(rgb, 0.32));
  grad.addColorStop(1, rgba(rgb, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

function noop() {}

export function createMinimap(options = {}) {
  const world = options.world || null;
  const canyonCenter = world && typeof world.canyonCenter === "function" ? world.canyonCenter : null;
  const forkZone = world && typeof world.forkZone === "function" ? world.forkZone : null;
  const corridorHalf = world && typeof world.corridorHalf === "function" ? world.corridorHalf : null;
  const worldLandmarks = world && typeof world.landmarks === "function" ? world.landmarks : null;
  const regionIndexAt = world && typeof world.regionIndexAt === "function" ? world.regionIndexAt : null;
  const regionInfoAt = world && typeof world.regionInfoAt === "function" ? world.regionInfoAt : null;
  const regionBoundaries = world && typeof world.regionBoundaries === "function" ? world.regionBoundaries : null;

  const getOrbs = typeof options.getOrbs === "function"
    ? options.getOrbs
    : (Array.isArray(options.orbs) ? () => options.orbs : () => EMPTY);
  const getVisitors = typeof options.getVisitors === "function"
    ? options.getVisitors
    : (Array.isArray(options.visitors) ? () => options.visitors : () => EMPTY);
  const getStructures = typeof options.getStructures === "function"
    ? options.getStructures
    : (typeof options.structures === "function"
      ? options.structures
      : (Array.isArray(options.structures) ? () => options.structures : () => EMPTY));
  // Optional discovery gate: when provided, landmarks/structures stay hidden
  // until their id is discovered (LD-011). Without it the map behaves as before.
  const isDiscovered = typeof options.isDiscovered === "function" ? options.isDiscovered : null;

  const range = Math.max(60, Math.min(260, Number(options.range) || MAP_RANGE));
  const drawInterval = Math.max(16, Number(options.throttleMs) || DRAW_INTERVAL_MS);

  // ---------- DOM lookup (with a small fallback builder) ----------
  let root = document.getElementById("minimap");
  let mapCanvas = document.getElementById("minimap-canvas");
  let compassEl = document.getElementById("compass");
  let compassCanvas = document.getElementById("compass-canvas");
  let mapBtn = document.getElementById("map-btn");

  if (!root) {
    root = document.createElement("aside");
    root.id = "minimap";
    root.className = "minimap";
    root.setAttribute("aria-label", "Minimap and guidance");
    root.innerHTML =
      '<div class="minimap-frame">' +
      '<canvas id="minimap-canvas" class="minimap-canvas" role="img" ' +
      'aria-label="Valley minimap: river channels, region bands, landmark peaks, drifting lights and sky creatures around your ship. North is up."></canvas>' +
      "</div>" +
      '<div class="region-row" id="region-row" aria-live="polite">' +
      '<span class="region-name" id="region-name">Valley</span></div>' +
      '<div class="minimap-guide">' +
      '<div class="guide-row"><span class="guide-icon guide-icon-orb" aria-hidden="true">\u2726</span>' +
      '<span class="guide-name">Lights</span><span class="guide-dist" id="guide-orb-dist">\u2014</span></div>' +
      '<div class="guide-row"><span class="guide-icon guide-icon-landmark" aria-hidden="true">\u25b2</span>' +
      '<span class="guide-name" id="guide-landmark-name">Landmark</span><span class="guide-dist" id="guide-landmark-dist">\u2014</span></div>' +
      '<div class="minimap-hint" id="minimap-hint">Follow the river</div>' +
      "</div>";
    document.body.appendChild(root);
  }
  if (!mapCanvas) mapCanvas = document.getElementById("minimap-canvas");

  if (!compassEl) {
    compassEl = document.createElement("div");
    compassEl.id = "compass";
    compassEl.className = "compass";
    compassEl.setAttribute("aria-hidden", "true");
    compassEl.innerHTML = '<canvas id="compass-canvas"></canvas>';
    document.body.appendChild(compassEl);
  }
  if (!compassCanvas) compassCanvas = document.getElementById("compass-canvas");

  const orbDistEl = document.getElementById("guide-orb-dist");
  const lmNameEl = document.getElementById("guide-landmark-name");
  const lmDistEl = document.getElementById("guide-landmark-dist");
  const hintEl = document.getElementById("minimap-hint");
  const guideEl = document.querySelector(".minimap-guide");
  const regionRowEl = document.getElementById("region-row");
  const regionNameEl = document.getElementById("region-name");

  if (!mapBtn) {
    mapBtn = document.createElement("button");
    mapBtn.id = "map-btn";
    mapBtn.className = "icon-btn map-toggle";
    mapBtn.type = "button";
    mapBtn.setAttribute("aria-label", "Hide minimap (M)");
    mapBtn.setAttribute("aria-controls", "minimap");
    mapBtn.setAttribute("aria-pressed", "true");
    mapBtn.innerHTML =
      '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">' +
      '<path d="M4.6 6.9 9.3 4.6l5.4 2.3 4.7-2.3v12.2l-4.7 2.3-5.4-2.3-4.7 2.3V6.9Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>' +
      '<path d="M9.3 4.6v12.2M14.7 6.9v12.2" fill="none" stroke="currentColor" stroke-width="1.1" opacity=".5"/>' +
      '<circle cx="12" cy="11.6" r="1.4" fill="currentColor"/>' +
      "</svg>";
    const host = document.querySelector(".top-actions") || document.body;
    host.appendChild(mapBtn);
  }

  const mapCtx = mapCanvas && mapCanvas.getContext ? mapCanvas.getContext("2d") : null;
  const compassCtx = compassCanvas && compassCanvas.getContext ? compassCanvas.getContext("2d") : null;
  if (!mapCanvas || !mapCtx) {
    return {
      update: noop, resize: noop, setVisible: noop, toggle: noop, dispose: noop,
      visible: false, root, mapButton: mapBtn,
    };
  }

  // ---------- Theme / colours / sprites (allocated once) ----------
  const theme = readThemeColors();
  const COL = buildColors(theme);
  const orbSprite = makeGlowSprite(theme.orb);
  const revealSprite = makeGlowSprite(mixRgb(theme.violet, [255, 255, 255], 0.2));

  // ---------- River sampling buffers ----------
  const zSpan = range + 14;
  const zStep = 5;
  const sampleCount = Math.ceil((zSpan * 2) / zStep) + 1;
  const zOff = new Float32Array(sampleCount);
  for (let k = 0; k < sampleCount; k++) zOff[k] = -zSpan + k * zStep;
  const smpC = new Float32Array(sampleCount);
  const smpF = new Float32Array(sampleCount);

  // ---------- Explored map (LD-029: the map fills in as you fly) ----------
  // The valley is a ribbon along z, so z buckets are enough. Everything within
  // EXPLORE_REACH buckets of the ship is painted for the rest of the session;
  // river, region bands and gate lines only draw where explored.
  const explored = new Set();
  let exploredCount = 0;
  function markExplored(z) {
    const b = Math.round(z / EXPLORE_BUCKET);
    for (let i = b - EXPLORE_REACH; i <= b + EXPLORE_REACH; i++) {
      if (!explored.has(i)) { explored.add(i); exploredCount++; }
    }
  }
  function isExplored(z) {
    return explored.has(Math.round(z / EXPLORE_BUCKET));
  }

  // ---------- Cached landmark window ----------
  let lmCache = EMPTY;
  let lmCacheKey = NaN;
  function getLandmarks(z) {
    if (typeof options.getLandmarks === "function") return options.getLandmarks(z) || EMPTY;
    if (Array.isArray(options.landmarks)) return options.landmarks;
    if (!worldLandmarks) return EMPTY;
    // Landmark spacing is 180u; bucket the query by ~24u so the landmark list is
    // only rebuilt when the ship actually travels, not on every drawn tick.
    const key = Math.round(z / 24);
    if (key !== lmCacheKey) {
      lmCacheKey = key;
      const list = worldLandmarks(z, LANDMARK_QUERY_RADIUS);
      lmCache = Array.isArray(list) ? list : EMPTY;
    }
    return lmCache;
  }

  function lmSeen(lm) {
    return !isDiscovered || !lm || !!isDiscovered(lm.id);
  }

  // ---------- Canvas sizing ----------
  let mapCssW = 0, mapCssH = 0, mapDpr = 1;
  let mapCx = 0, mapCy = 0, mapR = 0, mapScale = 1;
  let compassCssW = 0, compassCssH = 0, compassDpr = 1;
  let mapFontLabel = "", mapFontScale = "", compassFont = "";
  let bgGrad = null;

  function resize() {
    if (typeof window === "undefined") return;
    const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2));

    const cw = Math.round(mapCanvas.clientWidth || mapCanvas.width || 0);
    const ch = Math.round(mapCanvas.clientHeight || mapCanvas.height || 0);
    if (cw > 0 && ch > 0) {
      const bw = Math.round(cw * dpr);
      const bh = Math.round(ch * dpr);
      if (mapCanvas.width !== bw || mapCanvas.height !== bh) {
        mapCanvas.width = bw;
        mapCanvas.height = bh;
      }
      mapCssW = cw;
      mapCssH = ch;
      mapDpr = dpr;
      mapCx = cw / 2;
      mapCy = ch / 2;
      mapR = Math.max(12, Math.min(cw, ch) / 2 - 1.5);
      mapScale = mapR / range;
      const fs = Math.max(8, Math.round(Math.min(cw, ch) * 0.058));
      const fs2 = Math.max(7, Math.round(fs * 0.76));
      mapFontLabel = "650 " + fs + "px " + FONT_STACK;
      mapFontScale = "600 " + fs2 + "px " + FONT_STACK;
      bgGrad = mapCtx.createRadialGradient(mapCx, mapCy, mapR * 0.08, mapCx, mapCy, mapR);
      bgGrad.addColorStop(0, COL.mapBgInner);
      bgGrad.addColorStop(0.7, COL.mapBgMid);
      bgGrad.addColorStop(1, COL.mapBgOuter);
    }

    if (compassCanvas && compassCtx) {
      const kw = Math.round(compassCanvas.clientWidth || compassCanvas.width || 0);
      const kh = Math.round(compassCanvas.clientHeight || compassCanvas.height || 0);
      if (kw > 0 && kh > 0) {
        const bw = Math.round(kw * dpr);
        const bh = Math.round(kh * dpr);
        if (compassCanvas.width !== bw || compassCanvas.height !== bh) {
          compassCanvas.width = bw;
          compassCanvas.height = bh;
        }
        compassCssW = kw;
        compassCssH = kh;
        compassDpr = dpr;
        compassFont = "650 " + Math.max(8, Math.round(kh * 0.28)) + "px " + FONT_STACK;
      }
    }
    lastDrawMs = 0;
  }

  function clearCanvases() {
    mapCtx.setTransform(1, 0, 0, 1, 0, 0);
    mapCtx.clearRect(0, 0, mapCanvas.width, mapCanvas.height);
    if (compassCtx && compassCanvas) {
      compassCtx.setTransform(1, 0, 0, 1, 0, 0);
      compassCtx.clearRect(0, 0, compassCanvas.width, compassCanvas.height);
    }
  }

  // ---------- Per-frame state (closure fields, no objects allocated) ----------
  let shipX = 0, shipY = 0, shipZ = 0, yaw = 0;
  let visible = true;
  let prevStarted = false;
  let startedAtMs = 0;
  let lastDrawMs = 0;
  let lastTextMs = 0;
  let hintHidden = false;
  let guideHidden = false;

  // Guidance candidates for the current tick.
  let near1 = -1, near2 = -1, near1D2 = Infinity, near2D2 = Infinity;
  let nextLm = null, nextLmDist = 0;
  let clampFlag = false;

  let lastOrbText = "";
  let lastLmName = "";
  let lastLmDistText = "";
  let lastRegionIndex = -1;
  let regionFlashAt = -1;

  function computeGuidance() {
    const oarr = getOrbs() || EMPTY;
    near1 = -1;
    near2 = -1;
    near1D2 = Infinity;
    near2D2 = Infinity;
    for (let i = 0; i < oarr.length; i++) {
      const o = oarr[i];
      if (!o) continue;
      const dx = o.x - shipX;
      const dz = o.z - shipZ;
      const d2 = dx * dx + dz * dz;
      if (d2 < near1D2) {
        near2 = near1;
        near2D2 = near1D2;
        near1 = i;
        near1D2 = d2;
      } else if (d2 < near2D2) {
        near2 = i;
        near2D2 = d2;
      }
    }

    const lms = getLandmarks(shipZ);
    nextLm = null;
    let bestZ = -Infinity;
    let fallback = null;
    let fallbackAbs = Infinity;
    // With fog of war the waypoint prefers the next *undiscovered* landmark so
    // the trail always points at something new; discovered ones are only a
    // fallback once everything in range is on the map.
    let seenBestZ = -Infinity;
    let seenAhead = null;
    let seenFallback = null;
    let seenFallbackAbs = Infinity;
    for (let i = 0; i < lms.length; i++) {
      const lm = lms[i];
      if (!lm) continue;
      const seen = lmSeen(lm);
      const ad = Math.abs(lm.z - shipZ);
      const ahead = lm.z <= shipZ + 12;
      if (!seen) {
        if (ahead && lm.z > bestZ) {
          bestZ = lm.z;
          nextLm = lm;
        }
        if (ad < fallbackAbs) {
          fallbackAbs = ad;
          fallback = lm;
        }
      } else {
        if (ahead && lm.z > seenBestZ) {
          seenBestZ = lm.z;
          seenAhead = lm;
        }
        if (ad < seenFallbackAbs) {
          seenFallbackAbs = ad;
          seenFallback = lm;
        }
      }
    }
    if (!nextLm) nextLm = fallback || seenAhead || seenFallback;
    if (nextLm) {
      const dx = nextLm.x - shipX;
      const dz = nextLm.z - shipZ;
      nextLmDist = Math.sqrt(dx * dx + dz * dz);
    } else {
      nextLmDist = 0;
    }
  }

  function lmNameFor(lm) {
    if (!lm) return "Landmark";
    if (lm.kind === 0 || lm.kind === 1 || lm.kind === 2) return LANDMARK_NAMES[lm.kind];
    const kn = lm.kindName;
    if (kn === "spire") return "Spire";
    if (kn === "massif") return "Massif";
    if (kn === "mesa") return "Mesa";
    return "Landmark";
  }

  // Returns the canvas x for a bearing, clamping to the compass tape edges and
  // setting clampFlag when the target lies outside the visible field.
  function bearingX(bearing, heading, midX, lane, halfFov) {
    let d = bearing - heading;
    d = ((d + Math.PI) % TAU + TAU) % TAU - Math.PI;
    if (d > halfFov) { d = halfFov; clampFlag = true; }
    else if (d < -halfFov) { d = -halfFov; clampFlag = true; }
    else clampFlag = false;
    return midX + (d / halfFov) * lane;
  }

  function drawLandmark(ctx, px, py, lm, off, isNext) {
    const size = Math.min(10, Math.max(4.5, (Number(lm.radius) || 14) * mapScale * 0.72));
    const kind = lm.kind | 0;
    ctx.globalAlpha = off ? 0.56 : (isNext ? 1 : 0.86);
    ctx.fillStyle = isNext ? COL.landmarkNext : COL.landmark;
    ctx.beginPath();
    if (kind === 0) {
      // spire: tall and narrow
      ctx.moveTo(px, py - size * 1.5);
      ctx.lineTo(px + size * 0.7, py + size * 0.5);
      ctx.lineTo(px - size * 0.7, py + size * 0.5);
      ctx.closePath();
    } else if (kind === 1) {
      // massif: broad peak
      ctx.moveTo(px, py - size);
      ctx.lineTo(px + size * 1.25, py + size * 0.55);
      ctx.lineTo(px - size * 1.25, py + size * 0.55);
      ctx.closePath();
    } else {
      // mesa: flat-topped
      ctx.moveTo(px - size * 0.55, py - size * 0.85);
      ctx.lineTo(px + size * 0.55, py - size * 0.85);
      ctx.lineTo(px + size * 1.2, py + size * 0.5);
      ctx.lineTo(px - size * 1.2, py + size * 0.5);
      ctx.closePath();
    }
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = COL.landmarkEdge;
    ctx.stroke();
    if (isNext && !off) {
      ctx.globalAlpha = 0.6;
      ctx.strokeStyle = COL.accent;
      ctx.beginPath();
      ctx.arc(px, py, size + 3.5, 0, TAU);
      ctx.stroke();
      // LD-029: name the next waypoint so landmarks are navigable, not just dots.
      ctx.globalAlpha = 0.92;
      ctx.font = mapFontScale;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = COL.landmarkNext;
      ctx.fillText(lmNameFor(lm), px, py + size + 4);
    }
    ctx.globalAlpha = 1;
  }

  function drawWaypoint(ctx, px, py, off) {
    const t = nowMs() * 0.004;
    const r = 5.2 + Math.sin(t) * 1.1;
    ctx.globalAlpha = off ? 0.62 : 0.95;
    ctx.strokeStyle = COL.accent;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(px, py - r);
    ctx.lineTo(px + r, py);
    ctx.lineTo(px, py + r);
    ctx.lineTo(px - r, py);
    ctx.closePath();
    ctx.stroke();
    ctx.globalAlpha *= 0.38;
    ctx.beginPath();
    ctx.arc(px, py, r + 3.2, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = off ? 0.62 : 0.95;
    ctx.fillStyle = COL.accent;
    ctx.beginPath();
    ctx.arc(px, py, 1.5, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawMap() {
    if (!bgGrad || mapR <= 0) return;
    const ctx = mapCtx;
    ctx.setTransform(mapDpr, 0, 0, mapDpr, 0, 0);
    ctx.clearRect(0, 0, mapCssW, mapCssH);

    const cx = mapCx, cy = mapCy, R = mapR, scale = mapScale;
    const sx = shipX, sz = shipZ;

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.closePath();
    ctx.fillStyle = bgGrad;
    ctx.fill();
    ctx.clip();

    // --- range rings + scale label (50u / 100u) ---
    ctx.lineWidth = 1;
    ctx.strokeStyle = COL.ring;
    ctx.beginPath();
    ctx.arc(cx, cy, R * (50 / range), 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, R * (100 / range), 0, TAU);
    ctx.stroke();

    // --- region bands: a soft painted ribbon under the river, explored only ---
    if (canyonCenter && regionIndexAt) {
      for (let k = 0; k < sampleCount; k++) {
        const z = sz + zOff[k];
        if (!isExplored(z)) continue;
        const idx = regionIndexAt(z) & 3;
        const px = cx + (canyonCenter(z) - sx) * scale;
        const py = cy + zOff[k] * scale;
        const hw = corridorHalf ? corridorHalf(z) : 9;
        const halfW = Math.max(3, (hw + 2.5) * scale);
        ctx.fillStyle = COL.regionPaint[idx];
        ctx.fillRect(px - halfW, py - zStep * scale * 0.6, halfW * 2, zStep * scale * 1.2 + 0.6);
      }
    }

    // --- river centreline + forked channels ---
    if (canyonCenter && forkZone) {
      for (let k = 0; k < sampleCount; k++) {
        const z = sz + zOff[k];
        smpC[k] = canyonCenter(z);
        smpF[k] = forkZone(z);
      }
      const riverW = Math.max(2.4, 4.8 * scale);
      ctx.lineJoin = "round";
      ctx.lineCap = "round";

      // main channel: fades out where the river forks
      ctx.beginPath();
      let pen = false;
      for (let k = 0; k < sampleCount; k++) {
        if (smpF[k] < 0.3 && isExplored(sz + zOff[k])) {
          const px = cx + (smpC[k] - sx) * scale;
          const py = cy + zOff[k] * scale;
          if (pen) ctx.lineTo(px, py);
          else { ctx.moveTo(px, py); pen = true; }
        } else {
          pen = false;
        }
      }
      ctx.strokeStyle = COL.river;
      ctx.lineWidth = riverW;
      ctx.stroke();
      ctx.strokeStyle = COL.riverCore;
      ctx.lineWidth = Math.max(1, riverW * 0.34);
      ctx.stroke();

      // forked channels (where forkZone > 0.12, offset +-4.4 * forkZone)
      ctx.strokeStyle = COL.riverFork;
      ctx.lineWidth = Math.max(1.6, riverW * 0.66);
      for (let side = -1; side <= 1; side += 2) {
        ctx.beginPath();
        pen = false;
        for (let k = 0; k < sampleCount; k++) {
          if (smpF[k] > 0.12 && isExplored(sz + zOff[k])) {
            const px = cx + (smpC[k] + side * 4.4 * smpF[k] - sx) * scale;
            const py = cy + zOff[k] * scale;
            if (pen) ctx.lineTo(px, py);
            else { ctx.moveTo(px, py); pen = true; }
          } else {
            pen = false;
          }
        }
        ctx.stroke();
      }
    }

    // scale label on the 100u ring (drawn over the river)
    if (R > 36) {
      ctx.font = mapFontScale;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COL.scaleText;
      ctx.fillText("100u", cx, cy + R * (100 / range) - 6);
    }

    // --- region edges + names (LD-029, explored only) ---
    if (regionIndexAt && canyonCenter) {
      if (regionBoundaries) {
        const gates = regionBoundaries(sz, range + 12);
        ctx.setLineDash([2, 4]);
        ctx.lineWidth = 1;
        ctx.strokeStyle = COL.regionEdge;
        for (let i = 0; i < gates.length; i++) {
          const g = gates[i];
          if (!isExplored(g.z)) continue;
          const py = cy + (g.z - sz) * scale;
          if (py < 0 || py > mapCssH) continue;
          const px = cx + (canyonCenter(g.z) - sx) * scale;
          const hw = corridorHalf ? corridorHalf(g.z) : 9;
          const halfW = Math.max(4, (hw + 3) * scale);
          ctx.beginPath();
          ctx.moveTo(px - halfW, py);
          ctx.lineTo(px + halfW, py);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }

      // Region names sit at the middle of each contiguous explored run, so a
      // name only appears once enough of that region has been flown.
      let runIdx = -1;
      let runStart = 0;
      for (let k = 0; k <= sampleCount; k++) {
        const z = sz + (k < sampleCount ? zOff[k] : zOff[sampleCount - 1] + zStep);
        const idx = k < sampleCount && isExplored(z) ? regionIndexAt(z) : -1;
        if (idx !== runIdx) {
          if (runIdx >= 0 && k - runStart >= 7) {
            const midK = Math.floor((runStart + k - 1) / 2);
            const py = cy + zOff[midK] * scale;
            if (py > 10 && py < mapCssH - 10) {
              const px = cx + (canyonCenter(sz + zOff[midK]) - sx) * scale;
              ctx.font = mapFontScale;
              // Left of the arrow: the label rides beside the river, never under
              // the player marker at the centre.
              ctx.textAlign = "left";
              ctx.textBaseline = "middle";
              ctx.lineWidth = 2.4;
              ctx.strokeStyle = COL.regionLabelShadow;
              ctx.strokeText(REGION_SHORT[runIdx & 3], px + 7, py);
              ctx.fillStyle = COL.regionLabel;
              ctx.fillText(REGION_SHORT[runIdx & 3], px + 7, py);
            }
          }
          runIdx = idx;
          runStart = k;
        }
      }
    }

    // --- landmark massifs (clamped to the rim when outside map range) ---
    const lms = getLandmarks(sz);
    const rimPx = R - 8;
    for (let i = 0; i < lms.length; i++) {
      const lm = lms[i];
      if (!lm) continue;
      const dx = lm.x - sx;
      const dz = lm.z - sz;
      const dist = Math.sqrt(dx * dx + dz * dz);
      if (dist < 0.001) continue;
      let px, py, off = false;
      if (dist * scale > rimPx) {
        const f = rimPx / dist;
        px = cx + dx * f;
        py = cy + dz * f;
        off = true;
      } else {
        px = cx + dx * scale;
        py = cy + dz * scale;
      }
      const isNext = lm === nextLm;
      if (!lmSeen(lm)) {
        // Fog of war: only the active waypoint is hinted, everything else stays hidden.
        if (isNext) drawWaypoint(ctx, px, py, off);
        continue;
      }
      // Revealed map area: a soft painted halo under the landmark glyph.
      const halo = Math.max(20, Math.min(58, (Number(lm.radius) || 14) * scale * 2.6));
      ctx.globalAlpha = off ? 0.12 : 0.24;
      ctx.drawImage(revealSprite, px - halo / 2, py - halo / 2, halo, halo);
      ctx.globalAlpha = 1;
      drawLandmark(ctx, px, py, lm, off, isNext);
    }

    // --- structures (optional WS-4 supply; empty array is fine) ---
    const structs = getStructures() || EMPTY;
    for (let i = 0; i < structs.length; i++) {
      const s = structs[i];
      if (!s || s.active === false) continue;
      if (isDiscovered && !isDiscovered(s.id)) continue;
      const dx = s.x - sx;
      const dz = s.z - sz;
      const dist = Math.sqrt(dx * dx + dz * dz);
      if (dist < 0.001) continue;
      let px, py, off = false;
      if (dist * scale > rimPx) {
        const f = rimPx / dist;
        px = cx + dx * f;
        py = cy + dz * f;
        off = true;
      } else {
        px = cx + dx * scale;
        py = cy + dz * scale;
      }
      ctx.globalAlpha = off ? 0.5 : 0.92;
      ctx.fillStyle = COL.structure;
      ctx.beginPath();
      ctx.moveTo(px, py - 4.2);
      ctx.lineTo(px + 4.2, py);
      ctx.lineTo(px, py + 4.2);
      ctx.lineTo(px - 4.2, py);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = COL.structureEdge;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // --- nearby sky visitors ---
    const vis = getVisitors() || EMPTY;
    for (let i = 0; i < vis.length; i++) {
      const v = vis[i];
      if (!v || !v.active) continue;
      const g = v.group;
      const vx = g && g.position ? g.position.x : v.wx;
      const vz = g && g.position ? g.position.z : v.wz;
      if (typeof vx !== "number" || typeof vz !== "number") continue;
      const dx = vx - sx;
      const dz = vz - sz;
      if (dx * dx + dz * dz > (range - 2) * (range - 2)) continue;
      ctx.beginPath();
      ctx.arc(cx + dx * scale, cy + dz * scale, 1.8, 0, TAU);
      ctx.fillStyle = COL.visitor;
      ctx.fill();
    }

    // --- glowing orbs (nearest two are always shown, clamped to the rim) ---
    const oarr = getOrbs() || EMPTY;
    for (let i = 0; i < oarr.length; i++) {
      const o = oarr[i];
      if (!o) continue;
      const dx = o.x - sx;
      const dz = o.z - sz;
      const dist = Math.sqrt(dx * dx + dz * dz);
      if (dist < 0.001) continue;
      const isNear = (i === near1 || i === near2);
      const off = dist * scale > rimPx;
      if (off && !isNear) continue;
      let px, py;
      if (off) {
        const f = (R - 9) / dist;
        px = cx + dx * f;
        py = cy + dz * f;
      } else {
        px = cx + dx * scale;
        py = cy + dz * scale;
      }
      let sz2 = i === near1 ? 18 : (i === near2 ? 14 : 11);
      if (off) sz2 *= 0.72;
      ctx.globalAlpha = off ? 0.78 : 1;
      ctx.drawImage(orbSprite, px - sz2 / 2, py - sz2 / 2, sz2, sz2);
      if (i === near1) {
        ctx.globalAlpha = off ? 0.5 : 0.6;
        ctx.strokeStyle = COL.orbRing;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(px, py, sz2 / 2 + 2.4, 0, TAU);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    // --- player arrow + heading wedge ---
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.atan2(fx, -fz));
    // heading wedge (forward is "up" in the rotated space)
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, R * 0.92, -HALF_PI - 0.5, -HALF_PI + 0.5);
    ctx.closePath();
    ctx.fillStyle = COL.wedge;
    ctx.fill();
    // soft backing disc + arrow
    ctx.beginPath();
    ctx.arc(0, 0, 7.6, 0, TAU);
    ctx.fillStyle = COL.arrowBack;
    ctx.fill();
    const a = Math.max(6.4, Math.min(9, R * 0.11));
    ctx.beginPath();
    ctx.moveTo(0, -a * 1.15);
    ctx.lineTo(a * 0.72, a * 0.62);
    ctx.lineTo(0, a * 0.26);
    ctx.lineTo(-a * 0.72, a * 0.62);
    ctx.closePath();
    ctx.fillStyle = COL.arrow;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = COL.arrowEdge;
    ctx.stroke();
    ctx.restore();

    ctx.restore(); // remove clip

    // --- rim + north marker ---
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.strokeStyle = COL.rim;
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.font = mapFontLabel;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COL.north;
    ctx.fillText("N", cx, cy - R + Math.max(8, R * 0.15));
  }

  function drawCompass() {
    if (!compassCtx || compassCssW <= 0 || compassCssH <= 0) return;
    const ctx = compassCtx;
    ctx.setTransform(compassDpr, 0, 0, compassDpr, 0, 0);
    ctx.clearRect(0, 0, compassCssW, compassCssH);

    const W = compassCssW, H = compassCssH;
    const midX = W / 2;
    const halfFov = 1.0; // ~57 degrees each side
    const lane = Math.max(20, W / 2 - 14);
    const heading = -yaw;
    const tickTop = H * 0.4;
    const tickBot = H * 0.62;
    const step = Math.PI / 12; // 15 degrees
    const first = Math.floor((heading - halfFov) / step);
    const lastI = Math.ceil((heading + halfFov) / step);

    ctx.lineCap = "round";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = compassFont;

    // heading tape ticks + cardinal letters
    ctx.strokeStyle = COL.tick;
    ctx.lineWidth = 1;
    for (let i = first; i <= lastI; i++) {
      const d = i * step - heading;
      if (d < -halfFov || d > halfFov) continue;
      const x = midX + (d / halfFov) * lane;
      if (x < 6 || x > W - 6) continue;
      const cardinal = ((i % 6) + 6) % 6 === 0;
      ctx.beginPath();
      ctx.moveTo(x, cardinal ? tickTop - 2 : tickTop + 1);
      ctx.lineTo(x, cardinal ? tickBot + 2 : tickBot);
      ctx.stroke();
      if (cardinal) {
        const label = COMPASS_POINTS[(((i / 6) % 4) + 4) % 4];
        ctx.fillStyle = label === "N" ? COL.north : COL.muted;
        ctx.fillText(label, x, H * 0.83);
      }
    }

    // centre heading indicator (caret + line)
    ctx.strokeStyle = COL.accentLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(midX, H * 0.2);
    ctx.lineTo(midX, H * 0.74);
    ctx.stroke();
    ctx.fillStyle = COL.accent;
    ctx.beginPath();
    ctx.moveTo(midX, H * 0.2);
    ctx.lineTo(midX - 3, H * 0.06);
    ctx.lineTo(midX + 3, H * 0.06);
    ctx.closePath();
    ctx.fill();

    const my = H * 0.24;

    // nearest two orbs: warm dots on the tape
    const oarr = getOrbs() || EMPTY;
    for (let n = 0; n < 2; n++) {
      const idx = n === 0 ? near1 : near2;
      if (idx < 0) continue;
      const o = oarr[idx];
      if (!o) continue;
      const dx = o.x - shipX;
      const dz = o.z - shipZ;
      if (dx === 0 && dz === 0) continue;
      const bearing = Math.atan2(dx, -dz);
      const x = bearingX(bearing, heading, midX, lane, halfFov);
      ctx.globalAlpha = clampFlag ? 0.58 : 1;
      ctx.strokeStyle = COL.orbStem;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, my + 2.4);
      ctx.lineTo(x, tickTop);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, my, n === 0 ? 2.6 : 2.0, 0, TAU);
      ctx.fillStyle = COL.orb;
      ctx.fill();
      if (clampFlag) {
        const s = x > midX ? 1 : -1;
        ctx.fillStyle = COL.orb;
        ctx.beginPath();
        ctx.moveTo(x + s * 7, my);
        ctx.lineTo(x + s * 3.4, my - 2.8);
        ctx.lineTo(x + s * 3.4, my + 2.8);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // next landmark ahead: violet peak glyph
    if (nextLm) {
      const dx = nextLm.x - shipX;
      const dz = nextLm.z - shipZ;
      if (dx !== 0 || dz !== 0) {
        const bearing = Math.atan2(dx, -dz);
        const x = bearingX(bearing, heading, midX, lane, halfFov);
        ctx.globalAlpha = clampFlag ? 0.58 : 1;
        ctx.strokeStyle = COL.orbStem;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, my + 3);
        ctx.lineTo(x, tickTop);
        ctx.stroke();
        ctx.fillStyle = COL.landmarkNext;
        ctx.beginPath();
        ctx.moveTo(x, my - 4.6);
        ctx.lineTo(x + 3.6, my + 2.4);
        ctx.lineTo(x - 3.6, my + 2.4);
        ctx.closePath();
        ctx.fill();
        if (clampFlag) {
          const s = x > midX ? 1 : -1;
          ctx.beginPath();
          ctx.moveTo(x + s * 7.4, my - 1);
          ctx.lineTo(x + s * 4.0, my - 3.8);
          ctx.lineTo(x + s * 4.0, my + 1.8);
          ctx.closePath();
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }
  }

  function updateGuidanceDom(now) {
    if (now - lastTextMs < TEXT_INTERVAL_MS) return;
    lastTextMs = now;

    if (orbDistEl) {
      let txt;
      if (near1 < 0) {
        txt = "\u2014";
      } else {
        const d1 = Math.round(Math.sqrt(near1D2));
        // Phones keep a single nearest-light distance so the row stays on one line.
        const narrow = typeof window !== "undefined" && window.innerWidth <= 700;
        txt = near2 >= 0 && !narrow ? d1 + "u \u00b7 " + Math.round(Math.sqrt(near2D2)) + "u" : d1 + "u";
      }
      if (txt !== lastOrbText) {
        lastOrbText = txt;
        orbDistEl.textContent = txt;
      }
    }

    if (lmNameEl || lmDistEl) {
      const nm = nextLm && !lmSeen(nextLm) ? "Waypoint" : lmNameFor(nextLm);
      const dtxt = nextLm ? Math.round(nextLmDist) + "u" : "\u2014";
      if (lmNameEl && nm !== lastLmName) {
        lastLmName = nm;
        lmNameEl.textContent = nm;
      }
      if (lmDistEl && dtxt !== lastLmDistText) {
        lastLmDistText = dtxt;
        lmDistEl.textContent = dtxt;
      }
    }

    // LD-029: name the current region and flash the chip on every crossover.
    if (regionInfoAt || regionIndexAt) {
      const info = regionInfoAt ? regionInfoAt(shipZ) : null;
      const idx = (info ? info.index : regionIndexAt(shipZ)) & 3;
      if (idx !== lastRegionIndex) {
        lastRegionIndex = idx;
        regionFlashAt = now;
        if (regionNameEl) regionNameEl.textContent = info ? info.name : REGION_SHORT[idx];
        if (regionRowEl) {
          regionRowEl.classList.add("is-new");
          regionRowEl.style.setProperty("--region-color", REGION_HEX[idx]);
        }
      } else if (regionFlashAt >= 0 && now - regionFlashAt > REGION_FLASH_MS) {
        regionFlashAt = -1;
        if (regionRowEl) regionRowEl.classList.remove("is-new");
      }
    }
  }

  function update(px, py, pz, headingYaw, isStarted) {
    shipX = px;
    shipY = py;
    shipZ = pz;
    yaw = headingYaw;
    const now = nowMs();

    if (!isStarted) {
      if (prevStarted) {
        prevStarted = false;
        startedAtMs = 0;
        if (hintHidden) {
          hintHidden = false;
          if (hintEl) hintEl.classList.remove("is-hidden");
        }
        if (guideHidden) {
          guideHidden = false;
          if (guideEl) guideEl.classList.remove("is-quiet");
        }
        clearCanvases();
      }
      return;
    }

    if (!prevStarted) {
      prevStarted = true;
      startedAtMs = now;
      hintHidden = false;
      guideHidden = false;
      if (hintEl) hintEl.classList.remove("is-hidden");
      if (guideEl) guideEl.classList.remove("is-quiet");
      lastDrawMs = now - drawInterval;
      lastTextMs = now - TEXT_INTERVAL_MS;
    }

    // LD-029: every tick adds to the explored ribbon, even while the map is off.
    markExplored(shipZ);

    if (!visible) return;

    if (now - lastDrawMs >= drawInterval) {
      lastDrawMs = now;
      computeGuidance();
      drawMap();
      drawCompass();
      updateGuidanceDom(now);
    }

    if (hintEl && !hintHidden && now - startedAtMs > HINT_DURATION_MS) {
      hintHidden = true;
      hintEl.classList.add("is-hidden");
    }

    // Keep the map itself; fade the text rows out once the player has the idea.
    if (guideEl && !guideHidden && now - startedAtMs > GUIDE_DURATION_MS) {
      guideHidden = true;
      guideEl.classList.add("is-quiet");
    }
  }

  function setVisible(v) {
    visible = !!v;
    if (root) root.classList.toggle("is-off", !visible);
    if (compassEl) compassEl.classList.toggle("is-off", !visible);
    if (mapBtn) {
      mapBtn.setAttribute("aria-pressed", visible ? "true" : "false");
      mapBtn.setAttribute("aria-label", visible ? "Hide minimap (M)" : "Show minimap (M)");
      mapBtn.classList.toggle("is-on", visible);
    }
    lastDrawMs = 0;
    lastTextMs = 0;
  }

  function toggle() {
    setVisible(!visible);
  }

  function onKeyDown(e) {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (k !== "m" && k !== "M") return;
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
    if (!prevStarted) return; // HUD is hidden during the intro
    e.preventDefault();
    toggle();
  }

  function onButtonClick() {
    toggle();
  }

  if (typeof window !== "undefined") {
    window.addEventListener("keydown", onKeyDown);
  }
  if (mapBtn) mapBtn.addEventListener("click", onButtonClick);

  function dispose() {
    if (typeof window !== "undefined") window.removeEventListener("keydown", onKeyDown);
    if (mapBtn) mapBtn.removeEventListener("click", onButtonClick);
  }

  // Initial sizing + visibility sync (applySize() also calls resize()).
  resize();
  setVisible(true);

  return {
    update,
    resize,
    setVisible,
    toggle,
    get visible() { return visible; },
    get explored() { return exploredCount; },
    root,
    mapButton: mapBtn,
    dispose,
  };
}

export default createMinimap;
