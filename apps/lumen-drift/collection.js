/**
 * collection.js — deterministic river light chains for Lumen Drift.
 *
 * Pure math (no Three.js, no DOM) shared by app.js and the Node checks in
 * scripts/test-gameplay-fixes.mjs. Every drifting light is placed inside the
 * flyable canyon corridor and inside a comfortable altitude band above the
 * terrain, in a linked chain that follows the river ahead of the ship.
 *
 *   chainPoint(world, originZ, index, laneX, ceiling) -> { x, y, z }
 *   openingTrailPoint(world, ship, index, ceiling)    -> { x, y, z }
 *   withinCorridor(world, x, y, z, ceiling)           -> boolean
 *   magnetRadius(runTime, score)                      -> pickup magnet
 */

export const ORB_COUNT = 16;
export const ORB_STEP = 11;          // world units between chained lights
export const ORB_WEAVE_K = 0.72;     // lateral sweep speed along the chain
export const ORB_WEAVE_PHASE = 0.45; // keeps the first knot near the river spine
export const ORB_MARGIN = 1.6;       // keep this far inside the corridor edge
export const ORB_MIN_ALT = 2.5;      // terrain clearance of the light band
export const ORB_MAX_ALT = 8;        // top of the light band above terrain
export const ORB_CEIL_PAD = 2.5;     // keep lights this far below the ceiling
export const ORB_PICKUP = 2.9;       // base pickup radius
export const ORB_OPENING_PICKUP = 5.0; // generous magnet for the first 10 s
export const ORB_OPENING_TIME = 10;
export const ORB_AHEAD_80 = 80;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function altBand(world, x, z, ceiling) {
  const ground = world.terrainHeight(x, z);
  const ceil = Number.isFinite(ceiling) ? ceiling : 34;
  const lo = ground + ORB_MIN_ALT;
  const hi = Math.max(lo, Math.min(ground + ORB_MAX_ALT, ceil - ORB_CEIL_PAD));
  return { ground, lo, hi };
}

// A linked light chain weaves bank-to-bank across the river corridor like a
// lantern strand: each knot is clamped inside `corridorHalf - ORB_MARGIN`, so
// the whole strand is flyable, and a straight cruise still crosses it often
// enough to pick up lights without steering. `laneX` is accepted for API
// symmetry but the strand follows the RIVER, not the pilot's lane.
export function chainPoint(world, originZ, index, laneX, ceiling = 34, out = {}) {
  const z = originZ - index * ORB_STEP;
  const center = world.canyonCenter(z);
  const half = world.corridorHalf(z);
  const limit = Math.max(0.35, half - ORB_MARGIN);
  const amp = Math.max(0.35, half - ORB_MARGIN - 0.1);
  const weave = Math.sin(index * ORB_WEAVE_K + ORB_WEAVE_PHASE) * amp;
  const x = clamp(center + weave, center - limit, center + limit);
  const band = altBand(world, x, z, ceiling);
  const wave = 0.5 + 0.5 * Math.sin(index * 0.61 + 1.3);
  const y = clamp(band.ground + 3.3 + 2.1 * wave, band.lo, band.hi);
  out.x = x;
  out.y = y;
  out.z = z;
  return out;
}

// First-flight welcome trail: three lights ahead of the ship at its current
// (predicted) cruise altitude, so a delayed start never misses them.
export function openingTrailPoint(world, ship, index, ceiling = 34, out = {}) {
  const sx = Number.isFinite(ship && ship.x) ? ship.x : world.canyonCenter(0);
  const sy = Number.isFinite(ship && ship.y) ? ship.y : 5;
  const sz = Number.isFinite(ship && ship.z) ? ship.z : 0;
  const z = sz - 9 - index * ORB_STEP;
  const center = world.canyonCenter(z);
  const half = world.corridorHalf(z);
  const limit = Math.max(0.35, half - ORB_MARGIN);
  const side = index === 1 ? 0.9 : -0.7;
  const x = clamp(sx + side, center - limit, center + limit);
  const band = altBand(world, x, z, ceiling);
  const y = clamp(sy + (index === 1 ? 0.25 : -0.15), band.lo, band.hi);
  out.x = x;
  out.y = y;
  out.z = z;
  return out;
}

export function withinCorridor(world, x, y, z, ceiling = 34) {
  const off = Math.abs(x - world.canyonCenter(z));
  const half = world.corridorHalf(z);
  if (off > half - 1.5 + 1e-6) return false;
  const band = altBand(world, x, z, ceiling);
  if (y < band.lo - 1e-6 || y > band.ground + ORB_MAX_ALT + 1e-6) return false;
  if (y > (Number.isFinite(ceiling) ? ceiling : 34) - 0.5 + 1e-6) return false;
  return true;
}

export function magnetRadius(runTime, score) {
  const t = Number(runTime) || 0;
  const s = Number(score) || 0;
  return t < ORB_OPENING_TIME && s < 3 ? ORB_OPENING_PICKUP : ORB_PICKUP;
}

// Count of chain lights ahead of the ship within ORB_AHEAD_80 units.
export function countAhead(orbs, shipZ, range = ORB_AHEAD_80) {
  let n = 0;
  if (!orbs) return 0;
  for (let i = 0; i < orbs.length; i++) {
    const o = orbs[i];
    if (!o || o.y <= -500) continue;
    const ahead = shipZ - o.z;
    if (ahead > 0 && ahead <= range) n += 1;
  }
  return n;
}

// Signed-free helper for tests: ground distance between two points.
export function dist3(ax, ay, az, bx, by, bz) {
  return Math.hypot(ax - bx, ay - by, az - bz);
}
