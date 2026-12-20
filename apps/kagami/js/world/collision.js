// Isometric collision: a small AABB in tile space against per-layer solid tiles.
//
// Tile space is continuous (1 unit = one tile). The body is a square of half-size
// `r`, which projects to a diamond-ish footprint on screen. Movement is resolved
// one axis at a time so a body slides along walls instead of sticking to them,
// and it is substepped so a dash can never tunnel through a one-tile wall.

import { clamp } from '../core/math.js';

// 8 neighbouring offsets for overlap resolution, in units of half a tile.
const RING = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];

// Can a body of radius r stand centred at (x, y) in this layer?
export function canStand(room, layer, x, y, r) {
  const x0 = Math.floor(x - r), x1 = Math.floor(x + r);
  const y0 = Math.floor(y - r), y1 = Math.floor(y + r);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (room.solidAt(tx, ty, layer)) return false;
    }
  }
  return true;
}

// Move by (dx, dy), axis-separated and substepped.
// Returns 0 when free, or a bitmask: 1 = hit on x, 2 = hit on y.
export function moveBody(body, dx, dy, room, layer, r = body.r) {
  let hit = 0;
  const dist = Math.max(Math.abs(dx), Math.abs(dy));
  const steps = Math.max(1, Math.ceil(dist / Math.max(0.02, r * 0.5)));
  const sx = dx / steps, sy = dy / steps;
  for (let i = 0; i < steps; i++) {
    if (sx !== 0) {
      if (canStand(room, layer, body.x + sx, body.y, r)) body.x += sx;
      else hit |= 1;
    }
    if (sy !== 0) {
      if (canStand(room, layer, body.x, body.y + sy, r)) body.y += sy;
      else hit |= 2;
    }
    if (hit === 3) break;
  }
  return hit;
}

// If a flip lands the body inside geometry, nudge it to the nearest free spot.
// Returns true and writes into `out` when one is found.
export function resolveOverlap(room, layer, body, r, out = body) {
  if (canStand(room, layer, body.x, body.y, r)) {
    out.x = body.x;
    out.y = body.y;
    return true;
  }
  for (let ring = 1; ring <= 6; ring++) {
    const d = ring * 0.25;
    for (let i = 0; i < RING.length; i++) {
      const x = body.x + RING[i][0] * d;
      const y = body.y + RING[i][1] * d;
      if (canStand(room, layer, x, y, r)) {
        out.x = x;
        out.y = y;
        return true;
      }
    }
  }
  return false;
}

// Keep a body inside the room's walkable bounds (used by the camera-less tests).
export function clampToRoom(body, room, r) {
  body.x = clamp(body.x, r, room.w - r);
  body.y = clamp(body.y, r, room.h - r);
}
