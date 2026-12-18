/**
 * placement2.js — Structures v2 placement grammar (LD-048).
 *
 * Pure logic, no Three.js, no DOM, no Math.random(). Replaces the scatter in
 * structures.js (findSpot allowed drop <= 8.5u, no effective-slope test, no
 * spacing at placement time, no region/vista rules, foundations on skirts).
 *
 * Every candidate plot is scored by evaluatePlot() against the *terrain
 * queries* of an injected world object — either createWorld() from world.js
 * or terrain2 (LD-046). Pass your source as opts.world and asPlacementWorld()
 * adapts it once (WeakMap-cached):
 *   classic  terrainHeight / terrainSlope / riverDistance / canyonCenter /
 *            corridorHalf / regionInfoAt / peakHeight / rngFor
 *   terrain2 heightAt / slopeAt / waterDistanceAt / regionAt(x,z) /
 *            riverCenterX(z) / heroPeaks / isBuildable
 * Adapter mapping for terrain2: valley axis = riverCenterX(z), corridor half
 * = TERRAIN2_CORRIDOR_HALF (9u, river + banks), riverDistance =
 * waterDistanceAt (distance past the water edge, a little stricter than the
 * classic channel-centre line), peakHeight = hero-peak gaussian proxy.
 *
 * Tiers (see experiments/structures/README.md for the full grammar):
 *   mega  flying house / sky-harbour mooring plot (never scattered on ground;
 *         requires opts.explicitMooring === true)
 *   midi  hamlet house (clustered, doors to a path)
 *   mini  shrine / beacon (vista plots only)
 *
 * Public API
 * ----------
 *   asPlacementWorld(source) -> canonical placement world adapter
 *   evaluatePlot(x, z, tier = "midi", opts?) ->
 *     { ok, reasons[], x, z, tier, kind, yaw, contourYaw, padHeight,
 *       padRadius, skirtDepth, cut, fill, flattenAmount, drop, slope,
 *       effectiveSlope, riverDistance, bendExtra, axisDistance,
 *       corridorHalf, height, vistaScore, region, metrics }
 *   findPlot(cx, cz, tier, opts?) -> best accepted plot | null
 *   findHamlet(cx, cz, opts?)     -> { center, plots[], pathDir,
 *       pathOrigin, pathPoints[], pathWidth, hamletId }
 *   spacingBetween(aTier, bTier, sameHamlet?) -> required centre distance
 *   vistaScore(x, z, world?) / contourAt(x, z, world?) / riverBendAt(z, world?)
 *   planGroundSettlement(opts?) -> { hamlets, shrines, placed, megaScheduled:0 }
 *   collisionBounds(plot, opts?) / pointHitsPlot(plot, x, y, z, margin?, opts?)
 *
 * opts: { world, placed: [{x,z,tier,hamletId,id}], hamletId, pathPoint:{x,z},
 *         kind, explicitMooring } — placed drives the spacing rules.
 */
import { createWorld, rngFor as worldRngFor } from "./world.js";

const TAU = Math.PI * 2;
export const SHIP_LENGTH = 2.43; // Kite-class scout hull * 0.86 scale (app.js)

// ---------------------------------------------------------------------------
// Tier table. Numbers are the grammar; the prototype and tests are calibrated
// against exactly these.
//   footprintRadius: ring sampled for drop/slope (the building's ground plan)
//   padRadius:       terrain flattened to padHeight (smooth blend beyond it)
//   effectiveSlope:  max(centre slope, drop / diameter) — ring-point slope on
//                    the uphill cut face does not count, the pad handles it.
//   maxDrop:         height range across the footprint before flattening
//   flying:          mega only — the sky footprint that must stay clear
// ---------------------------------------------------------------------------
export const TIERS = Object.freeze({
  mega: {
    label: "flying house mooring", kind: "flying",
    footprintRadius: 8, padRadius: 11, clearRadius: 30,
    width: 11, length: 48, height: 9,
    flying: { length: 48, envelopeLength: 40, envelopeDiameters: 13, keelLength: 30, keelWidth: 11, keelHeight: 9, altitudeAbovePad: 52 },
    maxSlope: 0.62, maxDrop: 9.0, minRiver: 10,
    axisMinVsCorridor: 18, axisMaxVsCorridor: 120,
    heightBand: [14, 90], maxPeak: Infinity, vistaMin: 0.60,
    skirtSink: 2.5,
    spacing: { mega: 340, midi: 85, mini: 70 },
  },
  midi: {
    label: "hamlet house", kind: "house",
    footprintRadius: 4.5, padRadius: 5.8, clearRadius: 5.8,
    width: 6.5, length: 5, height: 6,
    flying: null,
    maxSlope: 0.42, maxDrop: 3.2, minRiver: 6.0,
    axisMinVsCorridor: -2.5, axisMaxVsCorridor: 55,
    heightBand: [-1, 42], maxPeak: 8, vistaMin: 0,
    skirtSink: 1.4,
    spacing: { mega: 85, midi: 42, mini: 30 },
  },
  mini: {
    label: "vista shrine", kind: "shrine",
    footprintRadius: 3, padRadius: 4, clearRadius: 4,
    width: 4.6, length: 4.6, height: 4.4,
    flying: null,
    maxSlope: 0.60, maxDrop: 3.4, minRiver: 5.0,
    axisMinVsCorridor: 6, axisMaxVsCorridor: 90,
    heightBand: [10, 80], maxPeak: Infinity, vistaMin: 0.62,
    skirtSink: 1.0,
    spacing: { mega: 70, midi: 30, mini: 65 },
  },
});

const TIER_ALIASES = {
  mega: "mega", flying: "mega", "flying-house": "mega", mooring: "mega", sky: "mega",
  midi: "midi", house: "midi", hamlet: "midi", pavilion: "midi",
  mini: "mini", shrine: "mini", beacon: "mini", vista: "mini",
};
export const HAMLET_SPACING = 12.5; // minimum centre distance inside one hamlet
export const HAMLET_PATH_OFFSET = 4.6; // path sits downhill, across pad fronts
const HAMLET_STEP = 13;      // along-path slot spacing (>= HAMLET_SPACING)
const HAMLET_ROW2_GAP = 12;  // uphill gap between row 1 and the second row
const TERRAIN2_CORRIDOR_HALF = 9; // assumed river + bank half-width on terrain2

export function normalizeTier(tier) {
  if (tier && typeof tier === "object") tier = tier.tier || tier.kind || "midi";
  const t = TIER_ALIASES[String(tier || "midi").toLowerCase()];
  return t || "midi";
}

const _adapters = new WeakMap();

function isClassicWorld(w) {
  return w && typeof w.terrainHeight === "function" && typeof w.terrainSlope === "function" &&
    typeof w.canyonCenter === "function" && typeof w.corridorHalf === "function";
}
function isTerrain2Source(w) {
  return w && typeof w.heightAt === "function" && typeof w.waterDistanceAt === "function";
}

function terrain2PeakHeight(raw, x, z) {
  let h = 0;
  const peaks = raw.heroPeaks || [];
  for (let i = 0; i < peaks.length; i++) {
    const p = peaks[i];
    const dx = x - p.x, dz = z - p.z;
    const d2 = dx * dx + dz * dz;
    const r = p.radius || 100;
    if (d2 > r * r * 4) continue;
    h += (p.height || 0) * Math.exp(-(d2 / (r * r)) * 2.1);
  }
  return h;
}

function adaptClassicWorld(raw) {
  return {
    __placementWorld: true,
    kind: "world",
    raw,
    seed: raw.seed,
    terrainHeight: (x, z) => raw.terrainHeight(x, z),
    terrainSlope: (x, z) => raw.terrainSlope(x, z),
    riverDistance: (x, z) => raw.riverDistance(x, z),
    canyonCenter: (z) => raw.canyonCenter(z),
    corridorHalf: (z) => raw.corridorHalf(z),
    // Canonical signature is (x, z); the corridor world only has z regions.
    regionInfoAt: (x, z) => raw.regionInfoAt(z),
    peakHeight: (x, z) => (typeof raw.peakHeight === "function" ? raw.peakHeight(x, z) : 0),
    rngFor: (cx, cz, salt) => raw.rngFor(cx, cz, salt),
    isBuildable: (x, z, opts) => {
      const o = opts || {};
      return raw.canPlaceGround(x, z, {
        riverMargin: o.waterMargin !== undefined ? o.waterMargin : 1.4,
        maxSlope: o.maxSlope,
        minHeight: o.minHeight,
        maxHeight: o.maxHeight,
      });
    },
  };
}

function adaptTerrain2(raw) {
  const heightAt = (x, z) => raw.heightAt(x, z);
  const slopeAt = typeof raw.slopeAt === "function"
    ? (x, z) => raw.slopeAt(x, z)
    : (x, z) => {
      const e = 0.5;
      return Math.hypot(
        (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e),
        (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e),
      );
    };
  const riverCenterX = typeof raw.riverCenterX === "function" ? (z) => raw.riverCenterX(z) : () => 0;
  const regionAt = typeof raw.regionAt === "function"
    ? (x, z) => raw.regionAt(x, z)
    : () => ({ id: "moss" });
  return {
    __placementWorld: true,
    kind: "terrain2",
    raw,
    seed: raw.seed,
    terrainHeight: heightAt,
    terrainSlope: slopeAt,
    riverDistance: (x, z) => raw.waterDistanceAt(x, z),
    canyonCenter: riverCenterX,
    corridorHalf: () => (typeof raw.corridorHalf === "function" ? raw.corridorHalf() : TERRAIN2_CORRIDOR_HALF),
    regionInfoAt: regionAt,
    peakHeight: (x, z) => terrain2PeakHeight(raw, x, z),
    rngFor: (cx, cz, salt) => (typeof raw.rngFor === "function"
      ? raw.rngFor(cx, cz, salt)
      : worldRngFor(cx, cz, salt, raw.seed)),
    normalAt: typeof raw.normalAt === "function" ? (x, z) => raw.normalAt(x, z) : null,
    isBuildable: typeof raw.isBuildable === "function"
      ? (x, z, opts) => raw.isBuildable(x, z, opts)
      : () => true,
  };
}

/**
 * Adapt either a createWorld() instance or a terrain2 instance (or any object
 * exposing those queries) to the canonical placement interface. Idempotent and
 * cached per source object so hot loops do not allocate.
 */
export function asPlacementWorld(source) {
  if (source && typeof source === "object" && source.__placementWorld === true) return source;
  const raw = source === undefined || source === null ? createWorld() : source;
  if (typeof raw !== "object") throw new TypeError("placement2: world must be an object");
  const cached = _adapters.get(raw);
  if (cached) return cached;
  let adapted;
  if (isClassicWorld(raw)) adapted = adaptClassicWorld(raw);
  else if (isTerrain2Source(raw)) adapted = adaptTerrain2(raw);
  else throw new TypeError("placement2: world must expose createWorld() or terrain2 queries");
  _adapters.set(raw, adapted);
  return adapted;
}

let _defaultWorld = null;
function resolveWorld(opts) {
  if (opts && opts.world) return asPlacementWorld(opts.world);
  if (!_defaultWorld) _defaultWorld = asPlacementWorld(createWorld());
  return _defaultWorld;
}

function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

// River-bend curvature at z (2nd derivative of the valley axis) converted to
// extra bank clearance: bends eat into the floodplain, so plots must step back.
export function riverBendAt(z, world) {
  const w = world || resolveWorld();
  const c = w.canyonCenter(z);
  const curv = Math.abs(w.canyonCenter(z + 6) - 2 * c + w.canyonCenter(z - 6)) / 36;
  return clamp(curv * 700, 0, 3);
}

// Gradient helpers: downhill direction and the contour (level line) through a
// point. House long axes follow the contour; doors face downhill / the path.
export function contourAt(x, z, world) {
  const w = world || resolveWorld();
  const e = 0.6;
  const gx = (w.terrainHeight(x + e, z) - w.terrainHeight(x - e, z)) / (2 * e);
  const gz = (w.terrainHeight(x, z + e) - w.terrainHeight(x, z - e)) / (2 * e);
  const slope = Math.hypot(gx, gz);
  // Contour direction (along the level line), downhill direction.
  let cx = -gz, cz = gx;
  const cl = Math.hypot(cx, cz) || 1;
  cx /= cl; cz /= cl;
  let dx = -gx, dz = -gz;
  const dl = Math.hypot(dx, dz) || 1;
  dx /= dl; dz /= dl;
  return {
    gradient: { x: gx, z: gz }, slope,
    contour: { x: cx, z: cz }, downhill: { x: dx, z: dz },
    contourYaw: Math.atan2(cx, cz), downhillYaw: Math.atan2(dx, dz),
  };
}

// Vista score in [0,1]: height above the valley floor + distance out of the
// valley axis. Valley-floor plots score ~0; shoulder benches ~1.
export function vistaScore(x, z, world) {
  const w = world || resolveWorld();
  const h = w.terrainHeight(x, z);
  const axis = Math.abs(x - w.canyonCenter(z));
  const hw = w.corridorHalf(z);
  const hScore = clamp((h - 4) / 20, 0, 1);
  const aScore = clamp((axis - hw) / 40, 0, 1);
  return hScore * 0.55 + aScore * 0.45;
}

export function spacingBetween(aTier, bTier, sameHamlet) {
  const a = normalizeTier(aTier), b = normalizeTier(bTier);
  if (sameHamlet && a === "midi" && b === "midi") return HAMLET_SPACING;
  const s = TIERS[a].spacing[b];
  return s === undefined ? 42 : s;
}

function footprint(world, x, z, radius, samples = 12) {
  let min = Infinity, max = -Infinity, sum = 0, n = 0;
  const centre = world.terrainHeight(x, z);
  min = max = centre; sum = centre; n = 1;
  for (let i = 0; i < samples; i++) {
    const a = (i / samples) * TAU;
    const h = world.terrainHeight(x + Math.cos(a) * radius, z + Math.sin(a) * radius);
    if (h < min) min = h;
    if (h > max) max = h;
    sum += h; n++;
  }
  return { min, max, mean: sum / n, centre, drop: max - min };
}

// Yaw convention (same as structures.js): door/nose on local +Z,
// yaw = atan2(dirX, dirZ) faces that direction.
function yawToward(dx, dz) { return Math.atan2(dx, dz); }

// Valley-scale uphill direction (baseline 7u), robust against micro-dunes
// flipping a local 0.6u finite difference on the valley floor.
function wideUphill(w, x, z, radius = 7) {
  const gx = w.terrainHeight(x + radius, z) - w.terrainHeight(x - radius, z);
  const gz = w.terrainHeight(x, z + radius) - w.terrainHeight(x, z - radius);
  const l = Math.hypot(gx, gz);
  if (l < 1e-5) {
    const dc = w.canyonCenter(z);
    if (Math.abs(x - dc) > 0.5) return { x: x >= dc ? 1 : -1, z: 0 };
    return { x: 0, z: 1 };
  }
  return { x: gx / l, z: gz / l };
}

/**
 * Evaluate one candidate plot. Always returns a full descriptor; `ok` is
 * false when any rule fires, with machine-readable reason codes in `reasons`.
 */
export function evaluatePlot(x, z, tier, opts) {
  // Allow evaluatePlot(x, z, {tier, placed, ...}) as a convenience.
  if (tier && typeof tier === "object") { opts = tier; tier = tier.tier; }
  const o = opts || {};
  const w = resolveWorld(o);
  const t = normalizeTier(tier);
  const T = TIERS[t];
  const kind = o.kind || T.kind;
  const reasons = [];

  if (!Number.isFinite(x) || !Number.isFinite(z)) {
    return { ok: false, reasons: ["non-finite"], x, z, tier: t, kind, yaw: 0, contourYaw: 0, padHeight: 0 };
  }

  const fp = footprint(w, x, z, T.footprintRadius);
  const padHeight = fp.mean;
  const centreSlope = w.terrainSlope(x, z);
  const effectiveSlope = Math.max(centreSlope, fp.drop / (2 * T.footprintRadius));
  const height = fp.centre;
  const riverDist = w.riverDistance(x, z);
  const bendExtra = riverBendAt(z, w);
  const axisDistance = Math.abs(x - w.canyonCenter(z));
  const hw = w.corridorHalf(z);
  const peak = typeof w.peakHeight === "function" ? w.peakHeight(x, z) : 0;
  const vista = vistaScore(x, z, w);
  const region = w.regionInfoAt(x, z).id;
  const cont = contourAt(x, z, w);

  // --- mega mooring plots are explicit landmarks, never ground scatter ---
  if (t === "mega" && o.explicitMooring !== true) reasons.push("mega-requires-explicit-mooring");

  // --- slope / drop (flattening budget) ---
  if (effectiveSlope > T.maxSlope) reasons.push("slope-too-steep");
  if (fp.drop > T.maxDrop) reasons.push("drop-too-large");

  // --- water: river + bend clearance ---
  if (riverDist < T.minRiver) reasons.push("water-too-close");
  if (riverDist < T.minRiver + bendExtra) reasons.push("river-bend-too-close");

  // --- sightline: keep the valley axis (river + main flight sightline) clear.
  // Houses may terrace the floor edge (axisMin is slightly inside corridor),
  // shrines/moorings must stand off the axis on the shoulder.
  if (axisDistance < hw + T.axisMinVsCorridor) reasons.push("sightline-blocked");
  if (axisDistance > hw + T.axisMaxVsCorridor) reasons.push("off-shoulder");

  // --- height band + landmark peaks (houses never squat on a peak) ---
  if (height < T.heightBand[0] || height > T.heightBand[1]) reasons.push("height-out-of-band");
  if (peak > T.maxPeak) reasons.push("on-peak");

  // --- vista / prominence ---
  if (vista < T.vistaMin) reasons.push(t === "mega" ? "prominence-too-low" : "vista-too-low");

  // --- region rules ---
  if (region === "wetland" && t === "midi" && height < 0.8) reasons.push("region-wetland-flood");

  // --- spacing against already-placed structures ---
  const placed = Array.isArray(o.placed) ? o.placed : [];
  let nearestPlaced = null;
  for (const p of placed) {
    const pt = normalizeTier(p.tier || p.kind || "midi");
    const sameHamlet = o.hamletId !== undefined && p.hamletId !== undefined && p.hamletId === o.hamletId;
    const need = spacingBetween(t, pt, sameHamlet);
    const d = Math.hypot(x - p.x, z - p.z);
    if (!nearestPlaced || d < nearestPlaced.distance) {
      nearestPlaced = { id: p.id || null, tier: pt, x: p.x, z: p.z, distance: d, required: need };
    }
    if (d < need) reasons.push("too-close:" + pt + (p.id ? ":" + p.id : ""));
  }

  // --- orientation ---
  let yaw;
  if (t === "mega") {
    // Flying house parks parallel to the valley axis so it never blocks the
    // down-valley sightline; nose along the axis tangent.
    const dc = (w.canyonCenter(z + 1) - w.canyonCenter(z - 1)) * 0.5;
    yaw = yawToward(dc, 1);
  } else if (o.pathPoint && Number.isFinite(o.pathPoint.x) && Number.isFinite(o.pathPoint.z)) {
    yaw = yawToward(o.pathPoint.x - x, o.pathPoint.z - z);
  } else if (centreSlope > 0.08) {
    // Door faces downhill, toward the valley floor / path below the terrace.
    yaw = yawToward(cont.downhill.x, cont.downhill.z);
  } else {
    yaw = yawToward(w.canyonCenter(z) - x, 0);
  }

  const cut = Math.max(0, fp.max - padHeight);
  const fill = Math.max(0, padHeight - fp.min);
  const skirtDepth = fill + T.skirtSink;

  return {
    ok: reasons.length === 0,
    reasons,
    x, z, tier: t, kind,
    yaw, contourYaw: cont.contourYaw, downhillYaw: cont.downhillYaw,
    padHeight, padRadius: T.padRadius, footprintRadius: T.footprintRadius,
    clearRadius: T.clearRadius, skirtDepth, cut, fill,
    flattenAmount: Math.max(cut, fill),
    drop: fp.drop, slope: centreSlope, effectiveSlope,
    riverDistance: riverDist, bendExtra,
    axisDistance, corridorHalf: hw,
    height, peakHeight: peak, vistaScore: vista, region,
    nearestPlaced,
    hamletId: o.hamletId,
    metrics: { min: fp.min, max: fp.max, mean: fp.mean },
  };
}

function scorePlot(p, cx, cz) {
  // Gentle first, then close to the search centre; vistas break ties upward
  // for shrines/moorings.
  let s = p.effectiveSlope * 10 + p.drop * 1.2 + Math.hypot(p.x - cx, p.z - cz) * 0.04;
  if (p.tier !== "midi") s -= p.vistaScore * 2.5;
  return s;
}

/**
 * Deterministic search for one acceptable plot near (cx, cz).
 * opts: { world, placed, hamletId, pathPoint, attempts=180,
 *         searchRadius, rng, seedIndex, salt }
 * Returns the best accepted plot descriptor, or null.
 */
export function findPlot(cx, cz, tier, opts) {
  const o = opts || {};
  const w = resolveWorld(o);
  const t = normalizeTier(tier);
  const T = TIERS[t];
  if (t === "mega" && o.explicitMooring !== true) return null;
  const attempts = o.attempts || 180;
  const radius = o.searchRadius || (t === "mega" ? 95 : t === "mini" ? 75 : 55);
  const rng = o.rng || w.rngFor(
    Math.round(cx / 37), Math.round(cz / 37),
    o.salt !== undefined ? o.salt : (o.seedIndex || 0) * 131 + 7,
  );
  let best = null, bestScore = Infinity;
  for (let i = 0; i < attempts; i++) {
    let x = cx, z = cz;
    if (i > 0) {
      const a = rng() * TAU;
      const d = Math.sqrt(rng()) * radius;
      x = cx + Math.cos(a) * d;
      z = cz + Math.sin(a) * d;
    }
    const p = evaluatePlot(x, z, t, o);
    if (!p.ok) continue;
    const s = scorePlot(p, cx, cz);
    if (s < bestScore) { bestScore = s; best = p; }
  }
  return best;
}

/**
 * Grow a hamlet: a midi centre plot, then houses terraced along the contour
 * uphill of a path that runs in front of every door. Row 1 sits on the centre
 * contour; a second row fills in one terrace higher on benches that allow it.
 * Intra-hamlet spacing is HAMLET_SPACING; hamlets stay >= midi spacing from
 * other tiers (via opts.placed). Doors face the path point uphill perpendicular
 * to the path line; long axes follow the contour.
 * opts: { count=6, world, placed=[], seedIndex, salt, attempts, hamletId }
 * Returns { center, plots[], pathDir, pathOrigin, pathPoints[], pathWidth,
 * hamletId } (plots may be shorter than count if the terrain refuses).
 */
export function findHamlet(cx, cz, opts) {
  const o = opts || {};
  const w = resolveWorld(o);
  const hamletId = o.hamletId !== undefined ? o.hamletId : "hamlet:" + Math.round(cx) + "," + Math.round(cz);
  const count = o.count || 6;
  const placed = (o.placed || []).slice();
  const center = findPlot(cx, cz, "midi", Object.assign({}, o, { placed, hamletId }));
  if (!center) {
    return {
      center: null, plots: [], pathDir: { x: 1, z: 0 }, pathOrigin: { x: cx, z: cz },
      pathPoints: [], pathWidth: 2.0, hamletId,
    };
  }

  const cont = contourAt(center.x, center.z, w);
  // Path tangent is perpendicular to the valley-scale uphill direction; pick
  // the sign that agrees with the local contour so rows don't flip on dunes.
  const uphill = wideUphill(w, center.x, center.z);
  let pathDir = { x: -uphill.z, z: uphill.x };
  if (pathDir.x * cont.contour.x + pathDir.z * cont.contour.z < 0) {
    pathDir = { x: -pathDir.x, z: -pathDir.z };
  }
  const pathOrigin = {
    x: center.x - uphill.x * HAMLET_PATH_OFFSET,
    z: center.z - uphill.z * HAMLET_PATH_OFFSET,
  };
  const pathAt = (t) => ({
    x: pathOrigin.x + pathDir.x * t,
    z: pathOrigin.z + pathDir.z * t,
  });
  const rng = o.rng || w.rngFor(Math.round(center.x / 13), Math.round(center.z / 13), o.salt !== undefined ? o.salt : 913);

  const centerPlot = Object.assign({}, center, {
    hamletId,
    doorTo: pathAt(0),
    yaw: yawToward(pathOrigin.x - center.x, pathOrigin.z - center.z),
  });
  const plots = [centerPlot];

  // Slots alternate along the path at >= HAMLET_SPACING centres. Row 1 shares
  // the centre contour; row 2 sits HAMLET_ROW2_GAP uphill, half a step along.
  const slots = [];
  for (let i = 1; i <= 10; i++) {
    slots.push({ t: i * HAMLET_STEP, row: 1 });
    slots.push({ t: -i * HAMLET_STEP, row: 1 });
    slots.push({ t: (i - 0.5) * HAMLET_STEP, row: 2 });
    slots.push({ t: -(i - 0.5) * HAMLET_STEP, row: 2 });
  }
  for (const s of slots) {
    if (plots.length >= count) break;
    const rowOffset = s.row === 1 ? 0 : HAMLET_ROW2_GAP;
    for (let tryN = 0; tryN < 4; tryN++) {
      // Try 0 is the exact grid slot so a workable bench is never skipped;
      // later tries add deterministic jitter against barracks rows.
      const jt = tryN === 0 ? 0 : (rng() - 0.5) * 2.0;
      const js = tryN === 0 ? 0 : (rng() - 0.5) * 1.0;
      const t = s.t + jt;
      const cand = {
        x: center.x + pathDir.x * t + uphill.x * (rowOffset + js),
        z: center.z + pathDir.z * t + uphill.z * (rowOffset + js),
      };
      const pathPoint = pathAt(t);
      const p = evaluatePlot(cand.x, cand.z, "midi", {
        world: w, placed: placed.concat(plots), hamletId, pathPoint,
      });
      if (p.ok) {
        plots.push(Object.assign({}, p, { hamletId, doorTo: pathPoint }));
        break;
      }
    }
  }

  // Path spine points ordered along the contour through every door front,
  // extended a little past the end houses so it reads as a path, not a pad.
  const ts = plots.map((p) => (p.x - pathOrigin.x) * pathDir.x + (p.z - pathOrigin.z) * pathDir.z);
  const lo = Math.min(...ts) - 8;
  const hi = Math.max(...ts) + 8;
  const pathPoints = [];
  for (let t = lo; t < hi; t += 4) pathPoints.push(pathAt(t));
  pathPoints.push(pathAt(hi));
  return {
    center: plots[0], plots, pathDir, pathOrigin, pathPoints,
    pathWidth: 2.0, hamletId,
  };
}

// ---------------------------------------------------------------------------
// Collision bounds (LD-048)
// ---------------------------------------------------------------------------
// yaw convention: local +Z = (sin yaw, cos yaw). OBBs are expanded by the
// querying sphere radius; cylinders are exact for the ship's centre + margin.
//   midi house    OBB  width 6.5 x height 6 x depth 5       (tier table)
//   mini shrine   cylinder radius 2.3 x height 4.4
//   mega sky-house OBB 13 wide x 19 tall x 48 long, centred at
//                   padHeight + flying.altitudeAbovePad (+ bobOffset)
//   mega spire    cylinder radius 2.4 x height 24 from the pad, plus a
//                   radius-4.2 footing 3.2 high below pad level.
export function collisionBounds(plot, opts) {
  const o = opts || {};
  if (!plot || !Number.isFinite(plot.x) || !Number.isFinite(plot.z)) return [];
  const t = normalizeTier(plot.tier);
  const T = TIERS[t];
  const yaw = plot.yaw || 0;
  const padH = Number.isFinite(plot.padHeight) ? plot.padHeight : 0;
  const shapes = [];
  if (t === "mega") {
    const f = T.flying;
    const halfX = Math.max(T.width, f.envelopeDiameters) / 2;
    const halfZ = f.length / 2;
    const halfY = f.envelopeDiameters / 2 + f.keelHeight / 2 + 0.5;
    shapes.push({
      kind: "obb", label: "flying-house",
      center: {
        x: plot.x + (o.driftX || 0),
        y: padH + f.altitudeAbovePad + (o.bobOffset || 0),
        z: plot.z + (o.driftZ || 0),
      },
      halfExtents: { x: halfX, y: halfY, z: halfZ }, yaw: yaw + (o.driftYaw || 0),
    });
    shapes.push({
      kind: "cylinder", label: "mooring-spire",
      x: plot.x, z: plot.z, baseY: padH, height: 24, radius: 2.4,
    });
    shapes.push({
      kind: "cylinder", label: "mooring-footing",
      x: plot.x, z: plot.z, baseY: padH - 2.5, height: 3.2, radius: 4.2,
    });
  } else if (t === "midi") {
    shapes.push({
      kind: "obb", label: "hamlet-house",
      center: { x: plot.x, y: padH + T.height / 2, z: plot.z },
      halfExtents: { x: T.width / 2, y: T.height / 2, z: T.length / 2 }, yaw,
    });
  } else {
    shapes.push({
      kind: "cylinder", label: "vista-shrine",
      x: plot.x, z: plot.z, baseY: padH, height: T.height, radius: T.width / 2,
    });
  }
  return shapes;
}

/** First collision shape hit by (x,y,z) with sphere margin, or null. */
export function pointHitsPlot(plot, x, y, z, margin, opts) {
  const m = margin || 0;
  const shapes = collisionBounds(plot, opts);
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    if (s.kind === "cylinder") {
      if (y + m < s.baseY || y - m > s.baseY + s.height) continue;
      if (Math.hypot(x - s.x, z - s.z) <= s.radius + m) return s;
    } else {
      if (Math.abs(y - s.center.y) > s.halfExtents.y + m) continue;
      const dx = x - s.center.x, dz = z - s.center.z;
      const cs = Math.cos(s.yaw), sn = Math.sin(s.yaw);
      const lx = dx * cs - dz * sn;
      const lz = dx * sn + dz * cs;
      if (Math.abs(lx) <= s.halfExtents.x + m && Math.abs(lz) <= s.halfExtents.z + m) return s;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Ground settlement planner (never schedules mega / flying moorings)
// ---------------------------------------------------------------------------
/**
 * Deterministic ground-only plan across a stretch of valley: alternating
 * hamlet clusters then vista shrines. Spacing is enforced through the shared
 * `placed` list. Flying-house mooring plots are NEVER produced here; call
 * findPlot(x, z, "mega", { explicitMooring: true }) explicitly instead.
 * opts: { world, zStart=0, zEnd=600, hamletEvery=180, shrineEvery=120,
 *         count=5, minHamlet=2, salt, shrineAttempts=140, shrineSearchRadius=60 }
 */
export function planGroundSettlement(opts) {
  const o = opts || {};
  const w = resolveWorld(o);
  const zStart = o.zStart !== undefined ? o.zStart : 0;
  const zEnd = o.zEnd !== undefined ? o.zEnd : 600;
  const hamletEvery = o.hamletEvery || 180;
  const shrineEvery = o.shrineEvery !== undefined ? o.shrineEvery : 120;
  const count = o.count || 5;
  const minHamlet = o.minHamlet !== undefined ? o.minHamlet : 2;
  const salt = o.salt !== undefined ? o.salt : 913;
  const placed = [];
  const hamlets = [];
  const shrines = [];
  let hi = 0;
  for (let z = zStart; z <= zEnd; z += hamletEvery, hi++) {
    const side = hi % 2 === 0 ? 1 : -1;
    const cx = w.canyonCenter(z) + side * (w.corridorHalf(z) + 1.5);
    const hid = "hamlet:" + hi;
    const h = findHamlet(cx, z, {
      world: w, placed, count, hamletId: hid, salt,
    });
    if (h.center && h.plots.length >= minHamlet) {
      hamlets.push(h);
      h.plots.forEach((p, i) => {
        placed.push({ id: hid + ":" + i, tier: "midi", x: p.x, z: p.z, hamletId: hid });
      });
    }
  }
  if (shrineEvery > 0) {
    let si = 0;
    for (let z = zStart + shrineEvery * 0.5; z <= zEnd; z += shrineEvery, si++) {
      const side = si % 2 === 0 ? -1 : 1;
      const cx = w.canyonCenter(z) + side * (w.corridorHalf(z) + 26);
      const p = findPlot(cx, z, "mini", {
        world: w, placed,
        attempts: o.shrineAttempts || 140,
        searchRadius: o.shrineSearchRadius || 60,
        seedIndex: si, salt: salt + 17,
      });
      if (p) {
        const id = "shrine:" + si;
        placed.push({ id, tier: "mini", x: p.x, z: p.z });
        shrines.push(Object.assign({}, p, { id }));
      }
    }
  }
  return { hamlets, shrines, placed, megaScheduled: 0, world: w };
}
