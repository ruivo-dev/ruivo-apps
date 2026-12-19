/**
 * experiments/flora/terrain-adapter.js
 *
 * Small analytic terrain adapter that declares the LD-046/LD-051 terrain
 * query contract so the flora prototype can be swapped onto the real
 * `apps/lumen-drift/terrain2.js` by changing one import.
 *
 * Contract required by placement (same names/semantics as terrain2.js):
 *   heightAt(x, z)                  -> analytic height in world units
 *   slopeAt(x, z)                   -> rise-per-run, 1 = 45deg
 *   waterDistanceAt(x, z)           -> 0 in water, else distance to water edge
 *   isBuildable(x, z, opts)         -> slope/water/height placement gate
 *   regionAt(x, z)                  -> {index, id, weights, tint, edge}
 *   regionWeightsAt(x, z, out)      -> [moss, crystal, autumn, wetland]
 *   normalAt(x, z)                  -> {x,y,z} unit normal
 *
 * This adapter is deterministic (seeded hash noise, no Math.random) and
 * intentionally approximates terrain2 (rolling hills, river channel, lake,
 * diagonal region bands). To integrate, replace `createTerrainAdapter` with
 * `createTerrain2` from ws32-world's terrain2.js — placement needs no changes.
 */

export const TERRAIN_QUERY_CONTRACT = [
  "heightAt",
  "slopeAt",
  "waterDistanceAt",
  "isBuildable",
  "regionAt",
  "regionWeightsAt",
];

export const REGION_IDS = ["moss", "crystal", "autumn", "wetland"];
export const REGION_NAMES = {
  moss: "Mossy Valley",
  crystal: "Crystal Highlands",
  autumn: "Autumn Grove",
  wetland: "Luminous Wetlands",
};
export const REGION_PHASES = [0.0, 1.9, 3.7, 5.3];
// Prototype survey frequency: tuned so the 256m prototype survey spans all
// four diagonal bands (terrain2's 0.0058 covers a 2300u world; the contract
// and returned shape are identical, so swapping in terrain2 needs no edits).
export const REGION_FREQ = 0.018;
export const REGION_TINTS = [
  [0.84, 1.1, 0.88],
  [1.04, 0.9, 1.16],
  [1.18, 0.95, 0.78],
  [0.78, 1.08, 1.04],
];

export const WATER_LEVEL = 2.0;
export const WORLD_RADIUS = 1150;
export const RIVER_HALF_WIDTH = 3.2;
export const TERRAIN_SEED = 20261218;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

function hash01(ix, iz, salt, seed) {
  let h = (ix * 374761393 + iz * 668265263 + salt * 1442695041 + seed * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  h = h ^ (h >>> 15);
  return (h >>> 0) / 4294967295;
}

function valueNoise01(x, z, seed, salt) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash01(ix, iz, salt, seed);
  const b = hash01(ix + 1, iz, salt, seed);
  const c = hash01(ix, iz + 1, salt, seed);
  const d = hash01(ix + 1, iz + 1, salt, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm01(x, z, octaves, seed, salt) {
  let amp = 0.5, f = 1, sum = 0, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise01(x * f, z * f, seed, salt + i * 17);
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return sum / norm;
}

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createTerrainAdapter(options = {}) {
  const seed = (options.seed === undefined ? TERRAIN_SEED : options.seed) >>> 0;

  // River centre line (gentle meander) and one lake basin.
  const riverCenterX = (z) =>
    46 * Math.sin(z * 0.012 + 0.4) + 20 * Math.sin(z * 0.029 + 1.7);
  const lake = { x: -48, z: 26, rx: 26, rz: 18, bedY: WATER_LEVEL - 1.2 };
  const hill = { x: 54, z: -44, radius: 42, height: 9 };

  function heightAt(x, z) {
    let h =
      4.4 +
      4.6 * fbm01(x * 0.006 + 2.1, z * 0.006 - 1.3, 3, seed, 11) +
      2.8 * fbm01(x * 0.021 - 4.2, z * 0.021 + 3.4, 2, seed, 23) +
      0.7 * Math.sin(x * 0.052 + z * 0.031);

    // One soft landmark hill so slope gating has something to reject.
    const hd = Math.hypot(x - hill.x, z - hill.z);
    if (hd < hill.radius * 2.2) {
      h += hill.height * Math.exp(-(hd * hd) / (hill.radius * hill.radius) * 1.4);
    }

    // River channel.
    const dRiver = Math.abs(x - riverCenterX(z));
    if (dRiver < 26) {
      const bed = WATER_LEVEL - 0.9 + 0.25 * Math.sin(z * 0.02);
      h = lerp(h, bed, smoothstep(26, 4, dRiver));
    }
    // Lake basin.
    const ex = (x - lake.x) / lake.rx;
    const ez = (z - lake.z) / lake.rz;
    const e = Math.sqrt(ex * ex + ez * ez);
    if (e < 1.45) h = lerp(h, lake.bedY, smoothstep(1.45, 0.6, e));
    return h;
  }

  const EPS = 0.55;
  function gradientAt(x, z) {
    return {
      gx: (heightAt(x + EPS, z) - heightAt(x - EPS, z)) / (2 * EPS),
      gz: (heightAt(x, z + EPS) - heightAt(x, z - EPS)) / (2 * EPS),
    };
  }
  function normalAt(x, z) {
    const { gx, gz } = gradientAt(x, z);
    const len = Math.sqrt(gx * gx + 1 + gz * gz) || 1;
    return { x: -gx / len, y: 1 / len, z: -gz / len };
  }
  function slopeAt(x, z) {
    const { gx, gz } = gradientAt(x, z);
    return Math.hypot(gx, gz);
  }

  function waterDistanceAt(x, z) {
    const dRiver = Math.abs(x - riverCenterX(z));
    let best = Math.max(0, dRiver - RIVER_HALF_WIDTH);
    const ex = (x - lake.x) / lake.rx;
    const ez = (z - lake.z) / lake.rz;
    const e = Math.sqrt(ex * ex + ez * ez);
    if (e < 1) return 0;
    const approx = (e - 1) * Math.min(lake.rx, lake.rz);
    if (approx < best) best = Math.max(0, approx);
    return best;
  }

  const regionPhase = hash01(11, 23, 78, seed) * Math.PI * 2;
  function regionWeightsAt(x, z, out) {
    const w = out || [0, 0, 0, 0];
    const s = z + x * 0.38;
    let sum = 0;
    for (let i = 0; i < 4; i++) {
      const v = 0.5 + 0.5 * Math.sin(s * REGION_FREQ * 1.35 + regionPhase + REGION_PHASES[i]);
      w[i] = v * v * v;
      sum += w[i];
    }
    const inv = 1 / sum;
    for (let i = 0; i < 4; i++) w[i] *= inv;
    return w;
  }
  function regionAt(x, z) {
    const w = regionWeightsAt(x, z, [0, 0, 0, 0]);
    let best = 0;
    for (let i = 1; i < 4; i++) if (w[i] > w[best]) best = i;
    const tint = [0, 0, 0];
    for (let i = 0; i < 4; i++) {
      tint[0] += REGION_TINTS[i][0] * w[i];
      tint[1] += REGION_TINTS[i][1] * w[i];
      tint[2] += REGION_TINTS[i][2] * w[i];
    }
    const id = REGION_IDS[best];
    return {
      index: best,
      id,
      name: REGION_NAMES[id],
      weights: w,
      tint,
      edge: 1 - (w[0] * w[0] + w[1] * w[1] + w[2] * w[2] + w[3] * w[3]),
    };
  }

  function isBuildable(x, z, opts = {}) {
    const maxSlope = opts.maxSlope === undefined ? 0.5 : opts.maxSlope;
    const waterMargin = opts.waterMargin === undefined ? 3 : opts.waterMargin;
    const minAboveWater = opts.minAboveWater === undefined ? 0.8 : opts.minAboveWater;
    const allowWater = opts.allowWater === true;
    const h = heightAt(x, z);
    if (h < (opts.minHeight === undefined ? -Infinity : opts.minHeight)) return false;
    if (h > (opts.maxHeight === undefined ? Infinity : opts.maxHeight)) return false;
    if (!allowWater) {
      if (h < WATER_LEVEL + minAboveWater) return false;
      if (waterDistanceAt(x, z) < waterMargin) return false;
    }
    if (slopeAt(x, z) > maxSlope) return false;
    return true;
  }

  return {
    contract: TERRAIN_QUERY_CONTRACT,
    seed,
    rng: (salt) => mulberry32((seed ^ (salt * 2654435761)) >>> 0),
    hash01: (x, z, salt) => hash01(x, z, salt, seed),
    heightAt,
    normalAt,
    slopeAt,
    waterDistanceAt,
    regionAt,
    regionWeightsAt,
    isBuildable,
    WATER_LEVEL,
    WORLD_RADIUS,
    RIVER_HALF_WIDTH,
  };
}

export default createTerrainAdapter;
