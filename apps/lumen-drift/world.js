/**
 * world.js — shared, deterministic world math for Lumen Drift.
 *
 * Pure ES module: no Three.js, no DOM, no Math.random(). Both the GPU terrain
 * shader (via app.js) and CPU placement (ecosystem.js / structures / minimap)
 * must agree with these queries. Keep terrainHeight() and the GLSL
 * terrainHeight() numerically identical.
 *
 * Public API
 * ----------
 *   import { createWorld, DEFAULT_SEED, terrainHeight, ... } from "./world.js";
 *
 *   const world = createWorld();              // or { seed: 1234 }
 *   world.terrainHeight(x, z)                 // CPU height (no time breathe)
 *   world.riverDistance(x, z)                 // distance to nearest river channel line
 *   world.inRiver(x, z, margin)               // inside river + margin
 *   world.canPlaceGround(x, z, { riverMargin, maxSlope, ... })
 *   world.cellOf(x, z, size)                  // -> { cx, cz }
 *   world.rngFor(cx, cz, salt)                // deterministic seeded RNG for a cell
 *   world.hash01(cx, cz, salt)                // deterministic [0,1)
 *   world.landmarks(z)                       // landmark descriptors
 *   world.regionWeights(z)                   // soft weights of the 4 valley regions
 *   world.regionTintAt(z)                    // palette multiplier for that z
 *   world.regionSpeciesWeight(z, table)      // weighted species affinity
 *   world.regionInfoAt(z)                    // { index, id, name, shortName, weights, edge }
 *   world.regionBoundaries(z, radius)        // region crossover z positions in range
 *   world.regionEdgeAt(z)                    // 0 = one region leads, ~0.75 = all blend
 */

export const DEFAULT_SEED = 20261217;

export const RIVER_EDGE = 2.25;
export const RIVER_BANK = 4.4;

// ---------- Math helpers ----------
export function clamp(v, a, b) {
  return v < a ? a : (v > b ? b : v);
}

export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function fract(x) {
  return x - Math.floor(x);
}

// ---------- Deterministic hashing / RNG ----------
function mix32(x) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

export function hashUint(x, y, seed = DEFAULT_SEED, salt = 0) {
  let h = mix32((x | 0) ^ 0x9e3779b9);
  h = mix32(h ^ Math.imul(y | 0, 0x85ebca6b));
  h = mix32(h ^ Math.imul(seed | 0, 0xc2b2ae35));
  h = mix32(h ^ Math.imul(salt | 0, 0x27d4eb2f));
  return h >>> 0;
}

export function hash01(x, y, salt = 0, seed = DEFAULT_SEED) {
  return hashUint(x, y, seed, salt) / 4294967296;
}

export function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rngFor(cx, cz, salt = 0, seed = DEFAULT_SEED) {
  return mulberry32(hashUint(cx, cz, seed, salt));
}

// ---------- Canyon / river geometry ----------
export function canyonCenter(z) {
  return Math.sin(z * 0.015) * 5.0 + Math.sin(z * 0.033 + 1.0) * 2.2;
}

export function corridorHalf(z) {
  const a = 0.5 + 0.5 * Math.sin(z * 0.021 + 0.4);
  const b = 0.5 + 0.5 * Math.sin(z * 0.0093 + 2.0);
  return 7.0 + 3.4 * a * a * (3.0 - 2.0 * a) + 1.4 * b;
}

export function forkZone(z) {
  return smoothstep(0.58, 0.86, 0.5 + 0.5 * Math.sin(z * 0.017 + 1.2));
}

// ---------- Landmarks (mirrored exactly in app.js terrain vertex shader) ----------
export const LANDMARK_SPACING = 180;
export const LANDMARK_OFFSET = 90;
export const LANDMARK_KINDS = ["spire", "massif", "mesa"];

export function landRand(i, salt) {
  const a = i * 1.6180339 + salt * 2.399963 + Math.sin(i * 0.731 + salt * 1.37);
  return 0.5 + 0.5 * Math.sin(a);
}

function landmarkParams(i) {
  const idx = Math.round(i);
  const kind = ((idx % 3) + 3) % 3;
  const r1 = landRand(i, 1);
  const r2 = landRand(i, 2);
  const r4 = landRand(i, 4);
  const radius = kind === 0 ? 11 + r1 * 7 : (kind === 1 ? 22 + r1 * 14 : 19 + r1 * 13);
  const height = kind === 0 ? 42 + r2 * 26 : (kind === 1 ? 30 + r2 * 22 : 24 + r2 * 18);
  const parity = ((idx % 2) + 2) % 2;
  const side = parity < 0.5 ? 1 : -1;
  const z = idx * LANDMARK_SPACING + LANDMARK_OFFSET;
  const x = canyonCenter(z) + side * (corridorHalf(z) + radius + 4 + r4 * 10);
  return { id: idx, index: idx, kind, kindName: LANDMARK_KINDS[kind], x, z, radius, height, side };
}

function landmarkStop(x, z, i) {
  const lp = landmarkParams(i);
  const dx = x - lp.x;
  const dz = z - lp.z;
  const t = Math.max(0, 1 - Math.sqrt(dx * dx + dz * dz) / lp.radius);
  if (t <= 0) return 0;
  if (lp.kind === 2) return lp.height * smoothstep(0.0, 0.62, t);
  const env = t * t * (3 - 2 * t);
  return lp.height * Math.pow(env, lp.kind === 0 ? 1.55 : 1.15);
}

// Sum of nearby landmark massif contributions (never inside the river lane).
export function peaksAt(x, z) {
  const ci = Math.floor((z - LANDMARK_OFFSET) / LANDMARK_SPACING + 0.5);
  let h = 0;
  for (let k = -1; k <= 1; k++) h += landmarkStop(x, z, ci + k);
  return h;
}

export function mountainHeight(x, z) {
  return peaksAt(x, z);
}

export function peakHeight(x, z) {
  return peaksAt(x, z);
}

// CPU copy of the terrain height (mirrors app.js terrain vertex shader).
export function terrainHeight(x, z) {
  const dx = Math.abs(x - canyonCenter(z));
  const hw = corridorHalf(z);
  const t = Math.max(0, (dx - hw) / 8);
  const tLump = clamp(t, 0, 1.4);
  const lumps = Math.sin(z * 0.16 + x * 0.24 + 0.6) * 1.1 * tLump
              + Math.sin(z * 0.071 - x * 0.33 + 2.1) * 1.6 * tLump;
  const raw = t * Math.sqrt(t) * (11 + 2.4 * Math.sin(z * 0.07 + x * 0.11) + 1.3 * Math.sin(z * 0.031 - 0.7) + lumps);
  let ridge = 16 * (1 - Math.exp(-raw / 16));
  // High rim mountains: rise over the first ~90 units outside the valley and
  // vary along the ridge so the horizon has real peaks and saddles.
  let macroT = clamp((dx - hw) / 90, 0, 1);
  macroT = macroT * macroT * (3 - 2 * macroT);
  const ridgeVar = 0.74
    + 0.15 * Math.sin(z * 0.021 + x * 0.017 + 1.7)
    + 0.11 * Math.sin(z * 0.047 - x * 0.031 + 0.6)
    + 0.07 * Math.sin(z * 0.09 + x * 0.07);
  ridge += 62 * macroT * ridgeVar;
  const floorMask = 1 - smoothstep(hw - 0.8, hw + 2.4, dx);
  const dune = Math.sin(z * 0.23 + x * 0.42) * 0.16 + Math.sin(z * 0.11 - x * 0.65) * 0.11;
  const fork = forkZone(z);
  const mx = dx / 2.7;
  const m2 = mx * mx;
  const median = 1.5 * fork * Math.exp(-m2 * m2) * floorMask;
  const fx = (dx - 4.4) / 1.35;
  const forkChannels = -0.3 * fork * Math.exp(-fx * fx);
  const riverBed = -0.42 * Math.exp(-dx * dx * 0.3) * (1 - fork * 0.92);
  return ridge + dune * floorMask + riverBed + median + forkChannels + peaksAt(x, z);
}

// Same finite-difference normal as the terrain vertex shader (e = 0.35).
export function terrainNormal(x, z, eps = 0.35) {
  const h = terrainHeight(x, z);
  const hx = terrainHeight(x + eps, z);
  const hz = terrainHeight(x, z + eps);
  const nx = -(hx - h) / eps;
  const nz = -(hz - h) / eps;
  const len = Math.sqrt(nx * nx + 1 + nz * nz) || 1;
  return { x: nx / len, y: 1 / len, z: nz / len };
}

// Rise-per-run gradient magnitude: 0 flat, 1 = 45 degrees.
export function terrainSlope(x, z, eps = 0.35) {
  const h = terrainHeight(x, z);
  const hx = terrainHeight(x + eps, z);
  const hz = terrainHeight(x, z + eps);
  return Math.hypot((hx - h) / eps, (hz - h) / eps);
}

// Distance to the nearest river channel centre line, matching the fragment
// shader's forked-channel test.
export function riverDistance(x, z) {
  const c = canyonCenter(z);
  const cdx = Math.abs(x - c);
  const fork = forkZone(z);
  const sep = 4.4 * fork;
  const cdxF = Math.min(Math.abs(x - (c - sep)), Math.abs(x - (c + sep)));
  return cdx + (cdxF - cdx) * smoothstep(0.02, 0.25, fork);
}

export function inRiver(x, z, margin = 0) {
  return riverDistance(x, z) < RIVER_EDGE + margin;
}

export function isValleyFloor(x, z, tolerance = 1.5) {
  return Math.abs(x - canyonCenter(z)) <= corridorHalf(z) + tolerance;
}

export function isSteepSlope(x, z, maxSlope = 0.55) {
  return terrainSlope(x, z) > maxSlope;
}

// Coarse biome classification for placement weights / minimap colouring.
// Returns one of: "river", "glade", "ridge", "peak".
export function biomeAt(x, z) {
  if (inRiver(x, z, 0)) return "river";
  const dx = Math.abs(x - canyonCenter(z));
  const hw = corridorHalf(z);
  if (dx <= hw + 1.5 && terrainSlope(x, z) < 0.55) return "glade";
  if (peakHeight(x, z) > 0.5 || terrainHeight(x, z) > 8.5) return "peak";
  return "ridge";
}

export function canPlaceGround(x, z, opts = {}) {
  const riverMargin = opts.riverMargin === undefined ? 1.4 : opts.riverMargin;
  const maxSlope = opts.maxSlope === undefined ? 0.55 : opts.maxSlope;
  const minHeight = opts.minHeight === undefined ? -Infinity : opts.minHeight;
  const maxHeight = opts.maxHeight === undefined ? Infinity : opts.maxHeight;
  const valleyOnly = opts.valleyOnly === true;
  const allowRiver = opts.allowRiver === true;
  if (!allowRiver && inRiver(x, z, riverMargin)) return false;
  if (isSteepSlope(x, z, maxSlope)) return false;
  const h = terrainHeight(x, z);
  if (h < minHeight || h > maxHeight) return false;
  if (valleyOnly && !isValleyFloor(x, z)) return false;
  return true;
}

export function canPlaceTall(x, z, opts = {}) {
  return canPlaceGround(x, z, Object.assign({ riverMargin: 2.0, maxSlope: 0.45, valleyOnly: true }, opts));
}

// Deterministic landmark anchors near z, ordered by z.
// Each descriptor: { id, index, kind, kindName, x, z, radius, height, side }.
export function landmarks(z, radius = 240) {
  const first = Math.ceil((z - radius - LANDMARK_OFFSET) / LANDMARK_SPACING);
  const last = Math.floor((z + radius - LANDMARK_OFFSET) / LANDMARK_SPACING);
  const out = [];
  for (let i = first; i <= last; i++) out.push(landmarkParams(i));
  return out;
}

// ---------- Regions along the valley (biome variety, LD-017) ----------
// Four soft, overlapping bands drift along z. Weights are plain sines, so the
// regions blend seamlessly by construction and stay deterministic. The phase
// is derived from the seed, which lets the GPU shader (via a uniform) and the
// CPU (via createWorld) agree on the same region layout.
export const REGION_IDS = ["moss", "crystal", "autumn", "wetland"];
export const REGION_NAMES = {
  moss: "Mossy Valley",
  crystal: "Crystal Highlands",
  autumn: "Autumn Grove",
  wetland: "Luminous Wetlands",
};
// Short labels for the minimap bands (full names live in the HUD chip).
export const REGION_SHORT_NAMES = {
  moss: "Moss",
  crystal: "Crystal",
  autumn: "Autumn",
  wetland: "Wetland",
};
// Map / HUD paint for each region, matched to REGION_TINTS but as real colours.
export const REGION_HEX = ["#7fae7a", "#b79ad0", "#d8a06a", "#6fc0c4"];
export const REGION_FREQ = 0.0058;             // ~1080-unit drift, ~130-220 per region
export const REGION_PHASES = [0.0, 1.9, 3.7, 5.3];
// Palette multipliers (around 1.0): green, violet, amber, cyan-teal.
export const REGION_TINTS = [
  [0.84, 1.1, 0.88],
  [1.04, 0.9, 1.16],
  [1.18, 0.95, 0.78],
  [0.78, 1.0, 1.16],
];

export function regionPhaseForSeed(seed = DEFAULT_SEED) {
  return hash01(11, 23, 77, seed) * Math.PI * 2;
}

// Soft weights for the 4 regions at z, normalised to sum 1.
export function regionWeights(z, phase = 0, out) {
  const w = out || [0, 0, 0, 0];
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const v = 0.5 + 0.5 * Math.sin(z * REGION_FREQ + phase + REGION_PHASES[i]);
    const s = v * v * v;                       // sharpen: one region usually leads
    w[i] = s;
    sum += s;
  }
  const inv = 1 / sum;
  for (let i = 0; i < 4; i++) w[i] *= inv;
  return w;
}

export function regionIndexAt(z, phase = 0) {
  const w = regionWeights(z, phase, _regionScratch);
  let best = 0;
  for (let i = 1; i < 4; i++) if (w[i] > w[best]) best = i;
  return best;
}

export function regionNameAt(z, phase = 0) {
  return REGION_NAMES[REGION_IDS[regionIndexAt(z, phase)]];
}

// How mixed the regions are at z: 0 when one region clearly leads, growing to
// ~0.75 where all four blend. Same measure the terrain shader can derive from
// regionWeights() (1 - dot(w, w)), so HUD and paint agree.
export function regionEdgeAt(z, phase = 0) {
  const w = regionWeights(z, phase, _regionScratch);
  return 1 - (w[0] * w[0] + w[1] * w[1] + w[2] * w[2] + w[3] * w[3]);
}

// Full descriptor for the HUD chip and map labels.
export function regionInfoAt(z, phase = 0) {
  const w = regionWeights(z, phase, _regionScratch);
  let best = 0;
  for (let i = 1; i < 4; i++) if (w[i] > w[best]) best = i;
  const id = REGION_IDS[best];
  return {
    index: best,
    id,
    name: REGION_NAMES[id],
    shortName: REGION_SHORT_NAMES[id],
    weights: [w[0], w[1], w[2], w[3]],
    edge: 1 - (w[0] * w[0] + w[1] * w[1] + w[2] * w[2] + w[3] * w[3]),
  };
}

// z positions where the leading region changes inside [z - radius, z + radius],
// refined by bisection so the map gate line sits on the actual crossover.
// Deterministic and allocation-light: returns at most 16 descriptors.
export function regionBoundaries(z, radius = 600, phase = 0) {
  const out = [];
  const span = Math.max(24, radius);
  const step = 8;
  let prev = regionIndexAt(z - span, phase);
  for (let zz = z - span + step; zz <= z + span + 0.001; zz += step) {
    const cur = regionIndexAt(zz, phase);
    if (cur !== prev) {
      // Bisect the 8u bracket down to ~0.5u.
      let lo = zz - step;
      let hi = zz;
      for (let it = 0; it < 4; it++) {
        const mid = (lo + hi) * 0.5;
        if (regionIndexAt(mid, phase) === prev) lo = mid;
        else hi = mid;
      }
      const at = (lo + hi) * 0.5;
      out.push({
        z: at,
        from: REGION_IDS[prev],
        to: REGION_IDS[cur],
        fromName: REGION_NAMES[REGION_IDS[prev]],
        toName: REGION_NAMES[REGION_IDS[cur]],
      });
      if (out.length >= 16) return out;
      prev = cur;
    }
  }
  return out;
}

// Weighted RGB multiplier for palettes at z (seamless across region changes).
export function regionTintAt(z, phase = 0, out) {
  const w = regionWeights(z, phase, _regionScratch);
  const tint = out || [1, 1, 1];
  tint[0] = tint[1] = tint[2] = 0;
  for (let i = 0; i < 4; i++) {
    const t = REGION_TINTS[i];
    tint[0] += t[0] * w[i];
    tint[1] += t[1] * w[i];
    tint[2] += t[2] * w[i];
  }
  return tint;
}

// Weighted affinity from a { moss: 1.2, wetland: 0.6, ... } table. Missing
// regions count as 0.
export function regionSpeciesWeight(z, table, phase = 0) {
  const w = regionWeights(z, phase, _regionScratch);
  let s = 0;
  for (let i = 0; i < 4; i++) {
    const v = table[REGION_IDS[i]];
    if (v !== undefined) s += w[i] * v;
  }
  return s;
}

const _regionScratch = [0, 0, 0, 0];

// Shared GLSL mirror of regionWeights() for the terrain shader. JS and GLSL
// must stay numerically equivalent (like terrainHeight); the phase arrives as
// a uniform so the shader follows the seed.
export const REGION_GLSL = `
  float regionBand(float z, float phase, float p) {
    float v = 0.5 + 0.5 * sin(z * ${REGION_FREQ.toFixed(6)} + phase + p);
    return v * v * v;
  }
  vec4 regionWeights(float z, float phase) {
    vec4 w = vec4(
      regionBand(z, phase, ${REGION_PHASES[0].toFixed(6)}),
      regionBand(z, phase, ${REGION_PHASES[1].toFixed(6)}),
      regionBand(z, phase, ${REGION_PHASES[2].toFixed(6)}),
      regionBand(z, phase, ${REGION_PHASES[3].toFixed(6)})
    );
    return w / (w.x + w.y + w.z + w.w);
  }
`;

export function cellOf(x, z, size) {
  return { cx: Math.floor(x / size), cz: Math.floor(z / size) };
}

export function createWorld(options = {}) {
  const seed = (options.seed === undefined ? DEFAULT_SEED : options.seed) >>> 0;
  const regionPhase = regionPhaseForSeed(seed);
  return {
    seed,
    regionPhase,
    canyonCenter,
    corridorHalf,
    forkZone,
    terrainHeight,
    terrainNormal,
    terrainSlope,
    peaksAt,
    mountainHeight,
    peakHeight,
    landRand,
    landmarks,
    riverDistance,
    inRiver,
    isValleyFloor,
    isSteepSlope,
    biomeAt,
    canPlaceGround,
    canPlaceTall,
    landmarks,
    regionWeights: (z, out) => regionWeights(z, regionPhase, out),
    regionIndexAt: (z) => regionIndexAt(z, regionPhase),
    regionNameAt: (z) => regionNameAt(z, regionPhase),
    regionEdgeAt: (z) => regionEdgeAt(z, regionPhase),
    regionInfoAt: (z) => regionInfoAt(z, regionPhase),
    regionBoundaries: (z, radius) => regionBoundaries(z, radius, regionPhase),
    regionTintAt: (z, out) => regionTintAt(z, regionPhase, out),
    regionSpeciesWeight: (z, table) => regionSpeciesWeight(z, table, regionPhase),
    cellOf,
    hash01: (x, y, salt = 0) => hash01(x, y, salt, seed),
    hashUint: (x, y, salt = 0) => hashUint(x, y, seed, salt),
    rngFor: (cx, cz, salt = 0) => rngFor(cx, cz, salt, seed),
    mulberry32,
    clamp,
    smoothstep,
    fract,
  };
}
