// The shell player controller: 8-direction isometric movement, dash with
// i-frames, tile collision, facing and a walk cycle. Combat verbs (WS-2) extend
// this state machine; nothing here knows about attacks.
//
// Input is screen-space (x right, y down). It is converted to tile space so the
// on-screen speed is constant in all eight directions - in a 2:1 projection a
// tile-space diagonal is not visually diagonal, so normalising in tile space
// would make vertical movement feel twice as fast as horizontal.
//
// Positions are in tile units. Rendering interpolates prev -> current by the
// loop's alpha and snaps to whole pixels.

import { TILE_W, TILE_H } from '../core/constants.js';
import { damp } from '../core/math.js';
import { moveBody } from './collision.js';

export const PLAYER_TUNING = Object.freeze({
  radius: 0.2,
  walkSpeed: 88,       // view px per second, constant on screen
  accel: 16,
  decel: 22,
  turn: 26,
  dashSpeed: 300,
  dashTime: 0.16,
  dashCooldown: 0.32,
  dashIFrames: 0.14,
  stridePx: 12,        // screen px per walk frame
});

export const PLAYER_EVENT = Object.freeze({ STEP: 1, DASH: 2, DASH_END: 4 });

// Screen direction (one of 8) -> tile-space unit vector with |screen| = 1.
const DIR = new Float32Array(9 * 2);
for (let ix = -1; ix <= 1; ix++) {
  for (let iy = -1; iy <= 1; iy++) {
    if (!ix && !iy) continue;
    const i = (ix + 1) * 3 + (iy + 1);
    const l = Math.hypot(ix, iy);
    const nx = ix / l, ny = iy / l;
    const tx = (nx / (TILE_W / 2) + ny / (TILE_H / 2)) / 2;
    const ty = (ny / (TILE_H / 2) - nx / (TILE_W / 2)) / 2;
    const sx = (tx - ty) * (TILE_W / 2), sy = (tx + ty) * (TILE_H / 2);
    const m = Math.hypot(sx, sy) || 1;
    DIR[i * 2] = tx / m;
    DIR[i * 2 + 1] = ty / m;
  }
}

export const FACE_NAMES = ['w', 'nw', 'n', 'ne', 'e', 'se', 's', 'sw'];
// Clockwise from west, matching sx = -1..1 * sy.
function faceName(ix, iy) {
  if (ix < 0 && iy < 0) return 'nw';
  if (ix < 0 && iy > 0) return 'sw';
  if (ix > 0 && iy < 0) return 'ne';
  if (ix > 0 && iy > 0) return 'se';
  if (ix < 0) return 'w';
  if (ix > 0) return 'e';
  if (iy < 0) return 'n';
  return 's';
}

export function createPlayer({ x = 0, y = 0, hp = 100, maxHp = 100 } = {}) {
  return {
    x, y, px: x, py: y,
    vx: 0, vy: 0,
    r: PLAYER_TUNING.radius,
    face: 's', faceX: 0, faceY: 1, flip: false,
    state: 'idle', stateT: 0,
    dashT: 0, dashCd: 0, dashVX: 0, dashVY: 0,
    invuln: 0,
    walkPhase: 0, stepDist: 0,
    hp, maxHp,
    flips: 0,
  };
}

const AXIS = { x: 0, y: 0 };

export function updatePlayer(p, dt, input, room, mirror) {
  let events = 0;
  p.px = p.x;
  p.py = p.y;
  p.dashCd = Math.max(0, p.dashCd - dt);
  p.invuln = Math.max(0, p.invuln - dt);

  const ax = input.axis(AXIS);
  const ix = ax.x === 0 ? 0 : ax.x > 0 ? 1 : -1;
  const iy = ax.y === 0 ? 0 : ax.y > 0 ? 1 : -1;
  const hasDir = ix !== 0 || iy !== 0;
  const di = (ix + 1) * 3 + (iy + 1);
  const dirX = hasDir ? DIR[di * 2] : 0;
  const dirY = hasDir ? DIR[di * 2 + 1] : 0;

  if (hasDir) {
    p.face = faceName(ix, iy);
    p.faceX = ix / Math.hypot(ix, iy);
    p.faceY = iy / Math.hypot(ix, iy);
    if (ix !== 0) p.flip = ix < 0;
  }

  // Dash: buffered press, then locked momentum for its duration. The Mirror Flip
  // never touches vx/vy, so a flip mid-dash carries the dash through.
  if (p.dashT <= 0 && p.dashCd <= 0 && input.tap('dash')) {
    const sx = hasDir ? dirX : p.faceX;
    const sy = hasDir ? dirY : p.faceY;
    // re-normalise the facing fallback the same way the table is
    const fx = hasDir ? sx : (p.faceX / (TILE_W / 2) + p.faceY / (TILE_H / 2)) / 2;
    const fy = hasDir ? sy : (p.faceY / (TILE_H / 2) - p.faceX / (TILE_W / 2)) / 2;
    const m = Math.hypot((fx - fy) * (TILE_W / 2), (fx + fy) * (TILE_H / 2)) || 1;
    p.dashVX = (fx / m) * PLAYER_TUNING.dashSpeed;
    p.dashVY = (fy / m) * PLAYER_TUNING.dashSpeed;
    p.dashT = PLAYER_TUNING.dashTime;
    p.dashCd = PLAYER_TUNING.dashCooldown;
    p.invuln = Math.max(p.invuln, PLAYER_TUNING.dashIFrames);
    events |= PLAYER_EVENT.DASH;
  }

  let targetVX, targetVY;
  if (p.dashT > 0) {
    p.dashT -= dt;
    const taper = p.dashT < 0.04 ? 0.72 : 1;
    targetVX = p.dashVX * taper;
    targetVY = p.dashVY * taper;
    p.vx = targetVX;
    p.vy = targetVY;
    if (p.dashT <= 0) events |= PLAYER_EVENT.DASH_END;
  } else {
    targetVX = dirX * PLAYER_TUNING.walkSpeed;
    targetVY = dirY * PLAYER_TUNING.walkSpeed;
    const rate = hasDir
      ? (p.vx * dirX + p.vy * dirY < 0 ? PLAYER_TUNING.turn : PLAYER_TUNING.accel)
      : PLAYER_TUNING.decel;
    const k = damp(rate, dt);
    p.vx += (targetVX - p.vx) * k;
    p.vy += (targetVY - p.vy) * k;
    if (!hasDir && Math.abs(p.vx) < 0.5 && Math.abs(p.vy) < 0.5) { p.vx = 0; p.vy = 0; }
  }

  const hit = moveBody(p, p.vx * dt, p.vy * dt, room, mirror.layer, p.r);
  if (hit & 1) p.vx = 0;
  if (hit & 2) p.vy = 0;

  const speedPx = Math.hypot((p.vx - p.vy) * (TILE_W / 2), (p.vx + p.vy) * (TILE_H / 2));
  if (speedPx > 4) {
    p.walkPhase += (speedPx * dt) / PLAYER_TUNING.stridePx;
    p.stepDist += speedPx * dt;
    if (p.stepDist >= PLAYER_TUNING.stridePx) {
      p.stepDist -= PLAYER_TUNING.stridePx;
      events |= PLAYER_EVENT.STEP;
    }
  }

  const next = p.dashT > 0 ? 'dash' : speedPx > 6 ? 'walk' : 'idle';
  if (next !== p.state) { p.state = next; p.stateT = 0; } else p.stateT += dt;
  return events;
}

const DRAW_OPTS = { flip: false, tint: null, alpha: 1, frame: 0 };

export function drawPlayer(r, p, alpha, sprites) {
  const x = p.px + (p.x - p.px) * alpha;
  const y = p.py + (p.y - p.py) * alpha;
  const set = p.state === 'dash' ? sprites.dash : p.state === 'walk' ? sprites.walk : sprites.idle;
  let frame = 0;
  if (p.state === 'walk') frame = (p.walkPhase | 0) % set.frames.length;
  else if (p.state === 'idle') frame = ((p.stateT * 2) | 0) % set.frames.length;
  else frame = ((p.stateT * 14) | 0) % set.frames.length;
  DRAW_OPTS.flip = p.flip;
  DRAW_OPTS.frame = frame;
  r.drawSprite(set, x, y, 0, DRAW_OPTS);
}

// Screen-space helpers for camera and HUD, allocation-free.
export function screenX(p, alpha = 1) { return ((p.px + (p.x - p.px) * alpha) - (p.py + (p.y - p.py) * alpha)) * (TILE_W / 2); }
export function screenY(p, alpha = 1) { return ((p.px + (p.x - p.px) * alpha) + (p.py + (p.y - p.py) * alpha)) * (TILE_H / 2); }
export function screenVX(p) { return (p.vx - p.vy) * (TILE_W / 2); }
export function screenVY(p) { return (p.vx + p.vy) * (TILE_H / 2); }
