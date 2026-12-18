/**
 * terrain-mini.js — small analytic terrain for the LD-049 exploration preview.
 *
 * Standalone: no Three.js, no DOM, no Math.random(). Deterministic from seed.
 * It implements the same contract as the LD-046/LD-051 `terrain2.js`
 * (heightAt / regionAt / heroPeaks / lakes / thermals / isBuildable /
 * thermalLiftAt, WORLD_RADIUS 1150, FLIGHT_CEILING 280) so the prototype and
 * the exploration module speak the integration contract LD-052 will wire up.
 */

import {
  REGION_IDS, REGION_NAMES, REGION_SHORT_NAMES, REGION_TINTS, REGION_PHASES,
  REGION_FREQ, hash01, mulberry32, clamp, smoothstep,
} from "../../apps/lumen-drift/world.js";

export const TERRAIN2_SEED = 20261218;
export const WORLD_RADIUS = 1150;
export const WATER_LEVEL = 2.0;
export const FLIGHT_CEILING = 280;
export const RIVER_HALF_WIDTH = 3.2;
export const TILE_SIZE = 96;

export const ALTITUDE_BANDS = [
  { id: "valley", label: "Valley floor", min: 0, max: 25 },
  { id: "ridge", label: "Ridge air", min: 25, max: 90 },
  { id: "alpine", label: "Alpine", min: 90, max: 150 },
  { id: "summit", label: "Summit", min: 150, max: 195 },
  { id: "sky", label: "High sky", min: 195, max: FLIGHT_CEILING },
];

export function altitudeBandAt(y) {
  for (const b of ALTITUDE_BANDS) if (y < b.max) return b;
  return ALTITUDE_BANDS[ALTITUDE_BANDS.length - 1];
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
    norm += amp; amp *= 0.5; f *= 2.03;
  }
  return sum / norm;
}

function ridged01(x, z, octaves, seed, salt) {
  let amp = 0.55, f = 1, sum = 0, norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = valueNoise01(x * f, z * f, seed, salt + i * 29);
    const r = 1 - Math.abs(2 * n - 1);
    sum += amp * r * r; norm += amp; amp *= 0.5; f *= 2.11;
  }
  return sum / norm;
}

const lerp = (a, b, t) => a + (b - a) * t;

export function createTerrain2(options = {}) {
  const seed = (options.seed === undefined ? TERRAIN2_SEED : options.seed) >>> 0;
  const rng = mulberry32(seed ^ 0x74_32_57_32);

  const rp = [rng() * 6.28, rng() * 6.28, rng() * 6.28, rng() * 6.28];
  const riverCenterX = (z) =>
    118 * Math.sin(z * 0.0018 + rp[0]) + 54 * Math.sin(z * 0.0047 + rp[1]) + 16 * Math.sin(z * 0.013 + rp[2]);
  const tributaryCenterZ = (x) =>
    86 * Math.sin(x * 0.0023 + rp[3]) + 34 * Math.sin(x * 0.0061 + rp[1] * 1.7);

  const heroPeaks = [];
  for (let i = 0; i < 9; i++) {
    const ang = (i / 9) * Math.PI * 2 + (rng() - 0.5) * 0.55 + 0.7;
    const dist = i === 0 ? 600 : 380 + rng() * 500;
    let x = Math.cos(ang) * dist;
    let z = Math.sin(ang) * dist;
    if (Math.abs(x - riverCenterX(z)) < 90) x += x >= 0 ? 140 : -140;
    if (Math.abs(z - tributaryCenterZ(x)) < 90) z += z >= 0 ? 140 : -140;
    heroPeaks.push({
      id: i, x, z,
      height: i === 0 ? 178 : 118 + rng() * 52,
      radius: i === 0 ? 175 : 130 + rng() * 90,
      summit: i === 0,
    });
  }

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
  ].map((t) => ({ ...t, baseY: 0 }));

  function gaussPeak(x, z, p) {
    const dx = x - p.x, dz = z - p.z;
    const d2 = dx * dx + dz * dz;
    const r2 = p.radius * p.radius * 4;
    if (d2 > r2) return 0;
    return p.height * Math.exp(-(d2 / (p.radius * p.radius)) * 2.1);
  }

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

  function heightAt(x, z) {
    const rim = Math.hypot(x, z);
    const rimFade = 1 - 0.6 * smoothstep(950, 1280, rim);
    const maskRaw = fbm01(x * 0.00055 + 7.3, z * 0.00055 - 2.1, 3, seed, 11);
    const mask = smoothstep(0.44, 0.68, maskRaw) * rimFade;

    const rolling = (fbm01(x * 0.0034, z * 0.0034, 3, seed, 23) - 0.5) * 5.2
      + (fbm01(x * 0.017, z * 0.017, 2, seed, 37) - 0.5) * 1.1;
    const ridged = ridged01(x * 0.0042 + 3.7, z * 0.0042, 3, seed, 41);
    let h = 4.2 + rolling + mask * 9 + ridged * ridged * 52 * mask;

    const ccx = Math.floor(x / CELL), ccz = Math.floor(z / CELL);
    let cellH = 0;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) cellH += cellPeakAt(x, z, ccx + i, ccz + j);
    h += cellH * (0.22 + 0.78 * mask);

    for (const p of heroPeaks) h += gaussPeak(x, z, p);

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
    const s = z + x * 0.38;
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

  function thermalLiftAt(x, z, y) {
    let lift = 0;
    for (const t of thermals) {
      if (y > t.topY) continue;
      const dx = x - t.x, dz = z - t.z;
      const d2 = dx * dx + dz * dz;
      if (d2 >= t.radius * t.radius) continue;
      const core = 1 - Math.sqrt(d2) / t.radius;
      const topFade = clamp((t.topY - y) / 30, 0, 1);
      lift += t.strength * core * Math.min(1, topFade + 0.25);
    }
    return lift;
  }

  for (const t of thermals) t.baseY = heightAt(t.x, t.z);

  const summit = heroPeaks[0];
  return {
    seed, regionPhase,
    heightAt, normalAt, slopeAt, waterDistanceAt,
    regionAt, regionWeightsAt, isBuildable, thermalLiftAt,
    riverCenterX, tributaryCenterZ,
    heroPeaks, lakes, thermals, summit,
    WATER_LEVEL, WORLD_RADIUS, FLIGHT_CEILING, TILE_SIZE,
    altitudeBandAt,
  };
}

const _default = createTerrain2();
export const heightAt = _default.heightAt;
export const normalAt = _default.normalAt;
export const slopeAt = _default.slopeAt;
export const waterDistanceAt = _default.waterDistanceAt;
export const regionAt = _default.regionAt;
export const regionWeightsAt = _default.regionWeightsAt;
export const isBuildable = _default.isBuildable;
export const thermalLiftAt = _default.thermalLiftAt;
export const riverCenterX = _default.riverCenterX;
export const tributaryCenterZ = _default.tributaryCenterZ;
export const heroPeaks = _default.heroPeaks;
export const lakes = _default.lakes;
export const thermals = _default.thermals;
export const summit = _default.summit;
export const defaultTerrain2 = _default;
export default createTerrain2;
