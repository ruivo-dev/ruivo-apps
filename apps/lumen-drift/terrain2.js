/**
 * terrain2.js — LD-046/LD-051 open-world v2 terrain + flight queries.
 *
 * Pure ES module: no Three.js, no DOM, no Math.random(). Deterministic from
 * seed. This is a PROTOTYPE beside the shipping corridor game (world.js);
 * the shipping game does not import it yet (LD-052 integration decides).
 *
 * Public API (flora/structures agents import this same contract):
 *   const t = createTerrain2({ seed });        // or use top-level defaults
 *   t.heightAt(x, z)                           // analytic height (units)
 *   t.normalAt(x, z)                           // {x,y,z} unit, central diff
 *   t.slopeAt(x, z)                            // rise-per-run, 1 = 45deg
 *   t.waterDistanceAt(x, z)                    // 0 in water, else dist to edge
 *   t.regionAt(x, z)                           // {index,id,name,...,weights,tint}
 *   t.isBuildable(x, z, opts)                  // slope/water/height placement gate
 *   t.thermalLiftAt(x, z, y)                   // LD-051 updraft accel (units/s^2)
 *   t.heroPeaks / t.lakes / t.thermals / t.riverCenterX(z) / t.tributaryCenterZ(x)
 *
 * Scale: nominal world ~2300u across (WORLD_RADIUS), summits >150u (today's
 * corridor relief peaks near ~80u and cruise ceiling is 22.5u). FLIGHT_CEILING
 * is 280u (~12x today's cruise ceiling, above the tallest sampled summit ~242u).
 * Region ids/names/tints are reused
 * from world.js so HUD/minimap palettes agree; the region field is extended
 * to 2D along a diagonal band so transitions read in open space, not only z.
 */

import {
  REGION_IDS, REGION_NAMES, REGION_SHORT_NAMES, REGION_TINTS, REGION_PHASES,
  REGION_FREQ, hash01, mulberry32, clamp, smoothstep,
} from "./world.js";

export const TERRAIN2_SEED = 20261218;
export const WORLD_RADIUS = 1150;
export const WATER_LEVEL = 2.0;
export const FLIGHT_CEILING = 280;
export const TODAY_CRUISE_CEILING = 22.5;
export const RIVER_HALF_WIDTH = 3.2;
export const TILE_SIZE = 96;

export const ALTITUDE_BANDS = [
  { id: "valley", label: "Valley floor", ld044: "ground", min: 0, max: 25 },
  { id: "ridge", label: "Ridge air", ld044: "rooftops", min: 25, max: 90 },
  { id: "alpine", label: "Alpine", ld044: "high-valley", min: 90, max: 150 },
  { id: "summit", label: "Summit", ld044: "sky-harbour", min: 150, max: 195 },
  { id: "sky", label: "High sky", ld044: "cloud-layer", min: 195, max: FLIGHT_CEILING },
];

export function altitudeBandAt(y) {
  for (const b of ALTITUDE_BANDS) if (y < b.max) return b;
  return ALTITUDE_BANDS[ALTITUDE_BANDS.length - 1];
}

// ---------- Seeded value noise (deterministic, seed passed to every hash) ----------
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
    norm += amp; amp *= 0.5; f *= 2.03;
  }
  return sum / norm; // 0..1
}

function ridged01(x, z, octaves, seed, salt) {
  let amp = 0.55, f = 1, sum = 0, norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = valueNoise01(x * f, z * f, seed, salt + i * 29);
    const r = 1 - Math.abs(2 * n - 1);
    sum += amp * r * r; norm += amp; amp *= 0.5; f *= 2.11;
  }
  return sum / norm; // 0..1, sharp crests near 1
}

const lerp = (a, b, t) => a + (b - a) * t;

export function createTerrain2(options = {}) {
  const seed = (options.seed === undefined ? TERRAIN2_SEED : options.seed) >>> 0;
  const rng = mulberry32(seed ^ 0x74_32_57_32);

  // River phases from seed (different seeds meander differently).
  const rp = [rng() * 6.28, rng() * 6.28, rng() * 6.28, rng() * 6.28];
  const riverCenterX = (z) =>
    118 * Math.sin(z * 0.0018 + rp[0]) + 54 * Math.sin(z * 0.0047 + rp[1]) + 16 * Math.sin(z * 0.013 + rp[2]);
  const tributaryCenterZ = (x) =>
    86 * Math.sin(x * 0.0023 + rp[3]) + 34 * Math.sin(x * 0.0061 + rp[1] * 1.7);

  // Hero peaks: sector-spread seeded positions. First is the guaranteed summit.
  const heroPeaks = [];
  for (let i = 0; i < 9; i++) {
    const ang = (i / 9) * Math.PI * 2 + (rng() - 0.5) * 0.55 + 0.7;
    const dist = i === 0 ? 600 : 380 + rng() * 500;
    let x = Math.cos(ang) * dist;
    let z = Math.sin(ang) * dist;
    // Keep summits out of the carved channels so the summit test is honest.
    if (Math.abs(x - riverCenterX(z)) < 90) x += x >= 0 ? 140 : -140;
    if (Math.abs(z - tributaryCenterZ(x)) < 90) z += z >= 0 ? 140 : -140;
    heroPeaks.push({
      id: i,
      x, z,
      height: i === 0 ? 198 : 118 + rng() * 52,
      radius: i === 0 ? 175 : 130 + rng() * 90,
      summit: i === 0,
    });
  }

  // Lakes: seeded ellipses kept clear of hero summits.
  const lakes = [];
  for (let i = 0; i < 3; i++) {
    let x = 0, z = 0, ok = false;
    for (let attempt = 0; attempt < 24 && !ok; attempt++) {
      x = (rng() - 0.5) * 1500; z = (rng() - 0.5) * 1500;
      const rx = 58 + rng() * 36, rz = 44 + rng() * 34;
      ok = Math.hypot(x, z) < 950 &&
        heroPeaks.every((p) => Math.hypot(p.x - x, p.z - z) > p.radius + Math.max(rx, rz) + 50);
      if (ok) lakes.push({ id: i, x, z, rx, rz, bedY: WATER_LEVEL - 1.3 });
    }
    if (!ok) lakes.push({ id: i, x: -480 + i * 320, z: 520 - i * 260, rx: 66, rz: 52, bedY: WATER_LEVEL - 1.3 });
  }

  // LD-051 thermals: one on the summit shoulder, one over the first lake valley.
  const hero0 = heroPeaks[0];
  const thermals = [
    {
      id: "summit-thermal", name: "Summit Thermal",
      x: hero0.x + hero0.radius * 0.62, z: hero0.z + 46,
      radius: 34, topY: 272, strength: 30,
    },
    {
      id: "lake-thermal", name: "Lake Valley Thermal",
      x: lakes[0].x + lakes[0].rx + 42, z: lakes[0].z - 30,
      radius: 30, topY: 185, strength: 26,
    },
  ].map((t) => ({ ...t, baseY: 0 })); // baseY patched below via heightAt

  function gaussPeak(x, z, p) {
    const dx = x - p.x, dz = z - p.z;
    const d2 = dx * dx + dz * dz;
    const r2 = p.radius * p.radius * 4;
    if (d2 > r2) return 0;
    return p.height * Math.exp(-(d2 / (p.radius * p.radius)) * 2.1);
  }

  // Cell peaks: one candidate per 300u cell (hash lattice), so mountains exist
  // everywhere the mask allows them, not only at hero spots.
  const CELL = 300;
  function cellPeakAt(x, z, cx, cz) {
    if (hash01(cx, cz, 102, seed) > 0.62) return 0;
    const px = (cx + 0.18 + hash01(cx, cz, 103, seed) * 0.64) * CELL;
    const pz = (cz + 0.18 + hash01(cx, cz, 104, seed) * 0.64) * CELL;
    const dx = x - px, dz = z - pz;
    const radius = 105 + hash01(cx, cz, 105, seed) * 95;
    const d2 = dx * dx + dz * dz;
    if (d2 > radius * radius * 4) return 0;
    const height = 34 + hash01(cx, cz, 106, seed) * 78;
    return height * Math.exp(-(d2 / (radius * radius)) * 2.1);
  }

  // LD-054: valley carving. The river/tributary axes carry a 300-600u wide
  // valley (half-width 150-300u, gently varying along the axis) where cell
  // peaks are suppressed so the corridor reads as open valley floor between
  // ranges — the density/sightline laws in docs/open-world-design.md bind to
  // valleyFactorAt (0 on the axis, 1 at the valley rim).
  const valleyHalfWidthAt = (z) => 225 + 75 * Math.sin(z * 0.0011 + rp[1]);
  const valleyHalfWidthTribAt = (x) => 190 + 55 * Math.sin(x * 0.0013 + rp[3]);
  function valleyDistanceAt(x, z) {
    return Math.min(Math.abs(x - riverCenterX(z)), Math.abs(z - tributaryCenterZ(x)));
  }
  function valleyFactorAt(x, z) {
    const dMain = Math.abs(x - riverCenterX(z));
    const hwMain = valleyHalfWidthAt(z);
    const fMain = smoothstep(hwMain * 0.35, hwMain, dMain);
    const dTrib = Math.abs(z - tributaryCenterZ(x));
    const hwTrib = valleyHalfWidthTribAt(x);
    const fTrib = smoothstep(hwTrib * 0.35, hwTrib, dTrib);
    return Math.min(fMain, fTrib);
  }
  function inValley(x, z) {
    return valleyFactorAt(x, z) < 0.5;
  }

  function heightAt(x, z) {
    // Mountain province mask (low frequency) with a soft rim fade.
    const rim = Math.hypot(x, z);
    const rimFade = 1 - 0.6 * smoothstep(950, 1280, rim);
    const maskRaw = fbm01(x * 0.00055 + 7.3, z * 0.00055 - 2.1, 3, seed, 11);
    const mask = smoothstep(0.44, 0.68, maskRaw) * rimFade;

    const rolling = (fbm01(x * 0.0034, z * 0.0034, 3, seed, 23) - 0.5) * 5.2
      + (fbm01(x * 0.017, z * 0.017, 2, seed, 37) - 0.5) * 1.1;
    const ridged = ridged01(x * 0.0042 + 3.7, z * 0.0042, 3, seed, 41);
    let h = 4.2 + rolling + mask * 9 + ridged * ridged * 52 * mask;

    // Cell peaks scaled by mask (isolated hills in valleys, ranges in provinces).
    const ccx = Math.floor(x / CELL), ccz = Math.floor(z / CELL);
    let cellH = 0;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) cellH += cellPeakAt(x, z, ccx + i, ccz + j);
    // Valley carving (LD-054): suppress cell peaks on the valley floor.
    h += cellH * (0.22 + 0.78 * mask) * (0.3 + 0.7 * valleyFactorAt(x, z));

    for (const p of heroPeaks) h += gaussPeak(x, z, p);

    // Carve the main river toward a gentle bed line (gorge where it crosses
    // high ground, valley river where it does not).
    const dMain = Math.abs(x - riverCenterX(z));
    if (dMain < 30) {
      const bed = WATER_LEVEL - 0.9 + 0.3 * Math.sin(z * 0.004 + rp[2]);
      h = lerp(h, bed, smoothstep(30, 5, dMain));
    }
    const dTrib = Math.abs(z - tributaryCenterZ(x));
    if (dTrib < 26) {
      const bed = WATER_LEVEL - 0.8 + 0.3 * Math.sin(x * 0.004 + rp[0]);
      h = lerp(h, bed, smoothstep(26, 5, dTrib));
    }
    // Lake basins.
    for (const L of lakes) {
      const ex = (x - L.x) / L.rx, ez = (z - L.z) / L.rz;
      const e = ex * ex + ez * ez;
      if (e < 2.4) h = lerp(h, L.bedY, smoothstep(1.45, 0.55, Math.sqrt(e)));
    }
    return h;
  }

  const EPS = 0.55;
  function gradientAt(x, z) {
    const gx = (heightAt(x + EPS, z) - heightAt(x - EPS, z)) / (2 * EPS);
    const gz = (heightAt(x, z + EPS) - heightAt(x, z - EPS)) / (2 * EPS);
    return { gx, gz };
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
    let d = Math.min(
      Math.abs(x - riverCenterX(z)),
      Math.abs(z - tributaryCenterZ(x)),
    );
    let best = Math.max(0, d - RIVER_HALF_WIDTH);
    for (const L of lakes) {
      const ex = (x - L.x) / L.rx, ez = (z - L.z) / L.rz;
      const e = Math.sqrt(ex * ex + ez * ez);
      if (e < 1) return 0;
      const approx = (e - 1) * Math.min(L.rx, L.rz);
      if (approx < best) best = Math.max(0, approx);
    }
    return best;
  }

  const regionPhase = hash01(11, 23, 78, seed) * Math.PI * 2;
  function regionWeightsAt(x, z, out) {
    const w = out || [0, 0, 0, 0];
    const s = z + x * 0.38; // diagonal bands: readable transitions in 2D
    let sum = 0;
    for (let i = 0; i < 4; i++) {
      const v = 0.5 + 0.5 * Math.sin(s * REGION_FREQ * 1.35 + regionPhase + REGION_PHASES[i]);
      w[i] = v * v * v; sum += w[i];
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
      index: best, id,
      name: REGION_NAMES[id], shortName: REGION_SHORT_NAMES[id],
      weights: w, tint,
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

  // LD-054: sky anchors. isBuildable() is ground-only; sky placement (flying
  // houses, harbour moorings, thermal markers) needs an altitude-aware gate:
  // inside the sky bands, above dry land, and outside the no-fly clearance
  // radius around moored harbours.
  const SKY_ANCHOR_MIN_Y = 90;
  const HARBOUR_CLEARANCE = 60;
  function isSkyAnchor(x, z, y, opts = {}) {
    if (y < SKY_ANCHOR_MIN_Y || y > FLIGHT_CEILING - 10) return false;
    if (heightAt(x, z) < WATER_LEVEL + 0.5) return false; // not over open water
    const clearance = opts.clearance === undefined ? HARBOUR_CLEARANCE : opts.clearance;
    const harbours = opts.harbours || [];
    for (const h of harbours) {
      const r = (h.clearance === undefined ? clearance : h.clearance);
      if (Math.hypot(x - h.x, z - h.z) < r) return false;
    }
    return true;
  }

  function thermalLiftAt(x, z, y) {
    let lift = 0;
    for (const t of thermals) {
      if (y > t.topY) continue;
      const dx = x - t.x, dz = z - t.z;
      const d2 = dx * dx + dz * dz;
      if (d2 >= t.radius * t.radius) continue;
      const core = 1 - Math.sqrt(d2) / t.radius;
      const topFade = clamp((t.topY - y) / 30, 0, 1);
      lift += t.strength * core * topFade;
    }
    return lift;
  }

  for (const t of thermals) t.baseY = heightAt(t.x, t.z);

  const summit = heroPeaks[0];
  return {
    seed, regionPhase,
    heightAt, normalAt, slopeAt, waterDistanceAt,
    regionAt, regionWeightsAt, isBuildable, thermalLiftAt,
    valleyDistanceAt, valleyHalfWidthAt, valleyHalfWidthTribAt, valleyFactorAt, inValley,
    isSkyAnchor, SKY_ANCHOR_MIN_Y, HARBOUR_CLEARANCE,
    riverCenterX, tributaryCenterZ,
    heroPeaks, lakes, thermals, summit,
    WATER_LEVEL, WORLD_RADIUS, FLIGHT_CEILING, TILE_SIZE,
    altitudeBandAt,
  };
}

// Top-level default-seed contract (what flora/structures import directly).
const _default = createTerrain2();
export const heightAt = _default.heightAt;
export const normalAt = _default.normalAt;
export const slopeAt = _default.slopeAt;
export const waterDistanceAt = _default.waterDistanceAt;
export const regionAt = _default.regionAt;
export const regionWeightsAt = _default.regionWeightsAt;
export const isBuildable = _default.isBuildable;
export const thermalLiftAt = _default.thermalLiftAt;
export const valleyDistanceAt = _default.valleyDistanceAt;
export const valleyHalfWidthAt = _default.valleyHalfWidthAt;
export const valleyHalfWidthTribAt = _default.valleyHalfWidthTribAt;
export const valleyFactorAt = _default.valleyFactorAt;
export const inValley = _default.inValley;
export const isSkyAnchor = _default.isSkyAnchor;
export const SKY_ANCHOR_MIN_Y = _default.SKY_ANCHOR_MIN_Y;
export const HARBOUR_CLEARANCE = _default.HARBOUR_CLEARANCE;
export const riverCenterX = _default.riverCenterX;
export const tributaryCenterZ = _default.tributaryCenterZ;
export const heroPeaks = _default.heroPeaks;
export const lakes = _default.lakes;
export const thermals = _default.thermals;
export const summit = _default.summit;
export const defaultTerrain2 = _default;
export default createTerrain2;
