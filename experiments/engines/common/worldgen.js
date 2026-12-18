/**
 * worldgen.js - deterministic chunked-terrain + instanced-flora workload
 * shared by every engine prototype in experiments/engines.
 *
 * This is a benchmark fixture, not the game's world: it reproduces the
 * open-world v2 scale contract (LD-046: WORLD_RADIUS 1150u, summit ~242u,
 * 96u chunks, ~20k instanced flora) with no engine dependency so Three.js,
 * Babylon.js and PlayCanvas all render the exact same vertices, instances
 * and draw-call counts.
 */

export const SEED = 20261218;
export const WORLD_RADIUS = 1150;
export const FLIGHT_CEILING = 280;
export const WATER_LEVEL = 2;
export const TILE_SIZE = 96;
export const TILE_SEGMENTS = 24;
export const STREAM_RADIUS = 2; // 5x5 chunks around the camera
export const CHUNK_VERTS = (TILE_SEGMENTS + 1) * (TILE_SEGMENTS + 1);
export const CHUNK_TRIS = TILE_SEGMENTS * TILE_SEGMENTS * 2;
export const FLORA_BATCHES = 4;
export const FLORA_PER_BATCH = 5000;
export const FLORA_COUNT = FLORA_BATCHES * FLORA_PER_BATCH;
export const FLORA_TRIS = 4; // two crossed quads
export const FLORA_FIELD = 900; // instances scattered inside +/-450u

export function hash01(x, y, salt = 0, seed = SEED) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^
    Math.imul(salt | 0, 1274126177) ^ Math.imul(seed | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function mulberry32(a) {
  let t = a >>> 0;
  return function rng() {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function valueNoise01(x, z, salt) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash01(ix, iz, salt);
  const b = hash01(ix + 1, iz, salt);
  const c = hash01(ix, iz + 1, salt);
  const d = hash01(ix + 1, iz + 1, salt);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm01(x, z, octaves, salt) {
  let amp = 0.5;
  let f = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise01(x * f, z * f, salt + i * 17);
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return sum / norm;
}

function ridged01(x, z, octaves, salt) {
  let amp = 0.55;
  let f = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = valueNoise01(x * f, z * f, salt + i * 29);
    const r = 1 - Math.abs(2 * n - 1);
    sum += amp * r * r;
    norm += amp;
    amp *= 0.5;
    f *= 2.11;
  }
  return sum / norm;
}

// Nine seeded peaks; the first is the contract summit (~242u).
const peaks = (() => {
  const rng = mulberry32(SEED ^ 0x74_32_57_32);
  const list = [];
  for (let i = 0; i < 9; i++) {
    const ang = (i / 9) * Math.PI * 2 + (rng() - 0.5) * 0.55 + 0.7;
    const dist = i === 0 ? 620 : 380 + rng() * 500;
    list.push({
      x: Math.cos(ang) * dist,
      z: Math.sin(ang) * dist,
      height: i === 0 ? 242 : 112 + rng() * 58,
      radius: i === 0 ? 185 : 130 + rng() * 90,
    });
  }
  return list;
})();

const CELL = 300;

function cellPeakAt(x, z, cx, cz) {
  if (hash01(cx, cz, 102) > 0.62) return 0;
  const px = (cx + 0.18 + hash01(cx, cz, 103) * 0.64) * CELL;
  const pz = (cz + 0.18 + hash01(cx, cz, 104) * 0.64) * CELL;
  const dx = x - px;
  const dz = z - pz;
  const radius = 105 + hash01(cx, cz, 105) * 95;
  const d2 = dx * dx + dz * dz;
  if (d2 > radius * radius * 4) return 0;
  const height = 34 + hash01(cx, cz, 106) * 78;
  return height * Math.exp(-(d2 / (radius * radius)) * 2.1);
}

export function heightAt(x, z) {
  const rim = Math.hypot(x, z);
  const rimFade = 1 - 0.6 * smoothstep(950, 1280, rim);
  const maskRaw = fbm01(x * 0.00055 + 7.3, z * 0.00055 - 2.1, 3, 11);
  const mask = smoothstep(0.44, 0.68, maskRaw) * rimFade;

  const rolling = (fbm01(x * 0.0034, z * 0.0034, 3, 23) - 0.5) * 5.2 +
    (fbm01(x * 0.017, z * 0.017, 2, 37) - 0.5) * 1.1;
  const ridged = ridged01(x * 0.0042 + 3.7, z * 0.0042, 3, 41);
  let h = 4.2 + rolling + mask * 9 + ridged * ridged * 52 * mask;

  const ccx = Math.floor(x / CELL);
  const ccz = Math.floor(z / CELL);
  let cellH = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) cellH += cellPeakAt(x, z, ccx + i, ccz + j);
  }
  h += cellH * (0.22 + 0.78 * mask);

  for (const p of peaks) {
    const dx = x - p.x;
    const dz = z - p.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > p.radius * p.radius * 4) continue;
    h += p.height * Math.exp(-(d2 / (p.radius * p.radius)) * 2.1);
  }
  return h;
}

export function slopeAt(x, z) {
  const e = 0.6;
  const gx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
  const gz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
  return Math.hypot(gx, gz);
}

// One shared index buffer: identical topology for every chunk and engine.
export const CHUNK_INDICES = (() => {
  const out = new Uint16Array(TILE_SEGMENTS * TILE_SEGMENTS * 6);
  let o = 0;
  for (let iz = 0; iz < TILE_SEGMENTS; iz++) {
    for (let ix = 0; ix < TILE_SEGMENTS; ix++) {
      const a = iz * (TILE_SEGMENTS + 1) + ix;
      const b = a + 1;
      const c = a + TILE_SEGMENTS + 1;
      const d = c + 1;
      out[o++] = a;
      out[o++] = c;
      out[o++] = b;
      out[o++] = b;
      out[o++] = c;
      out[o++] = d;
    }
  }
  return out;
})();

/** Fill a (SEG+1)^2 * 3 position array with one chunk in local tile space. */
export function writeChunkPositions(tx, tz, out) {
  const step = TILE_SIZE / TILE_SEGMENTS;
  const ox = tx * TILE_SIZE;
  const oz = tz * TILE_SIZE;
  let o = 0;
  for (let iz = 0; iz <= TILE_SEGMENTS; iz++) {
    const lz = iz * step;
    for (let ix = 0; ix <= TILE_SEGMENTS; ix++) {
      const lx = ix * step;
      out[o++] = lx;
      out[o++] = heightAt(ox + lx, oz + lz);
      out[o++] = lz;
    }
  }
  return out;
}

export function createChunkBuffer() {
  return new Float32Array(CHUNK_VERTS * 3);
}

// Two crossed quads, base at y=0, 4 triangles.
export const FLORA_GEOMETRY = (() => {
  const w = 1.3;
  const h = 3.4;
  const positions = new Float32Array([
    -w, 0, 0, w, 0, 0, w, h, 0, -w, h, 0,
    0, 0, -w, 0, 0, w, 0, h, w, 0, h, -w,
  ]);
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  return { positions, indices };
})();

/**
 * Column-major mat4 per instance for every batch (translate * rotateY * scale).
 * Three consumes it with Matrix4.fromArray, Babylon's thin instances take the
 * buffer directly, PlayCanvas' instancing vertex buffer takes it directly.
 */
export function buildFloraMatrices() {
  const rng = mulberry32(SEED ^ 0x1234abcd);
  const batches = [];
  for (let b = 0; b < FLORA_BATCHES; b++) batches.push(new Float32Array(FLORA_PER_BATCH * 16));
  const half = FLORA_FIELD / 2;
  let placed = 0;
  let attempts = 0;
  while (placed < FLORA_COUNT && attempts < FLORA_COUNT * 6) {
    attempts++;
    const x = (rng() - 0.5) * FLORA_FIELD;
    const z = (rng() - 0.5) * FLORA_FIELD;
    const y = heightAt(x, z);
    if (y < WATER_LEVEL + 1) continue;
    if (slopeAt(x, z) > 1.1) continue;
    if (Math.abs(x) > half || Math.abs(z) > half) continue;
    const b = placed % FLORA_BATCHES;
    const i = Math.floor(placed / FLORA_BATCHES);
    const m = batches[b];
    const o = i * 16;
    const rot = rng() * Math.PI * 2;
    const s = 0.7 + rng() * 0.9;
    const c = Math.cos(rot) * s;
    const sn = Math.sin(rot) * s;
    m[o] = c; m[o + 1] = 0; m[o + 2] = -sn; m[o + 3] = 0;
    m[o + 4] = 0; m[o + 5] = s; m[o + 6] = 0; m[o + 7] = 0;
    m[o + 8] = sn; m[o + 9] = 0; m[o + 10] = c; m[o + 11] = 0;
    m[o + 12] = x; m[o + 13] = y - 0.15; m[o + 14] = z; m[o + 15] = 1;
    placed++;
  }
  return batches;
}

/** Shared camera path: a slow free-flight pass across the flora field. */
export function cameraAt(t) {
  const z = -450 + t * 55;
  const x = Math.sin(t * 0.28) * 34 - 18;
  const y = Math.max(heightAt(x, z) + 46, 72);
  const aheadZ = z + 140;
  const aheadX = Math.sin((t + 2.5) * 0.28) * 34 - 18;
  return {
    x, y, z,
    tx: aheadX,
    ty: y - 24,
    tz: aheadZ,
  };
}

export const TERRAIN_COLOR = 0x6f8260;
export const SKY_COLOR = 0x9fb6cc;
export const FOG_COLOR = 0xb9c9d8;
export const FOG_NEAR = 150;
export const FOG_FAR = 560;
export const FLORA_COLORS = [0x4f7a45, 0x5f8a4c, 0x7d9a55, 0x8a7f45];
