// Ambient particles: sakura petals in the living world, foxfire motes in the
// reflection. A fixed pool, seeded spawns, zero allocations after boot.
//
// They are gameplay-neutral by design (art direction §7) and are the placeholder
// until WS-3's vfx module lands: the pool interface is the part that matters.

import { PAL } from '../core/constants.js';

export const AMBIENT_MAX = 96;

export function createAmbient({ max = AMBIENT_MAX, rng = null } = {}) {
  const pool = [];
  for (let i = 0; i < max; i++) {
    pool.push({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, t: 0, life: 0, phase: 0, kind: 0, size: 1 });
  }
  return { pool, max, rng, spawnT: 0, mode: 'petals', cursor: 0 };
}

export function setAmbientMode(a, mode) {
  if (a.mode === mode) return;
  a.mode = mode;
  for (const p of a.pool) p.active = false;
}

function spawn(a, px, py) {
  let p = null;
  for (let i = 0; i < a.pool.length; i++) {
    const q = a.pool[(a.cursor + i) % a.pool.length];
    if (!q.active) { p = q; a.cursor = (a.cursor + i + 1) % a.pool.length; break; }
  }
  if (!p) return;
  const rng = a.rng;
  const r = () => (rng ? rng.next() : 0.5);
  p.active = true;
  p.x = px + (r() - 0.5) * 18;
  p.y = py + (r() - 0.5) * 14;
  p.t = 0;
  p.phase = r() * Math.PI * 2;
  if (a.mode === 'motes') {
    p.kind = 1;
    p.z = 1 + r() * 2;
    p.vx = (r() - 0.5) * 0.25;
    p.vy = -0.15 - r() * 0.35;
    p.life = 3 + r() * 4;
    p.size = r() < 0.3 ? 2 : 1;
  } else {
    p.kind = 0;
    p.z = 1 + r() * 2;
    p.vx = 0.1 + r() * 0.3;
    p.vy = 0.1 + r() * 0.3;
    p.life = 5 + r() * 5;
    p.size = r() < 0.25 ? 2 : 1;
  }
}

// px/py: the player's tile position, used as the spawn centre. dt is fixed-step.
export function updateAmbient(a, dt, px, py) {
  a.spawnT += dt;
  const interval = a.mode === 'motes' ? 0.12 : 0.1;
  while (a.spawnT >= interval) {
    a.spawnT -= interval;
    spawn(a, px, py);
  }
  for (const p of a.pool) {
    if (!p.active) continue;
    p.t += dt;
    if (p.t >= p.life) { p.active = false; continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.kind === 0) {
      // petals swing as they fall
      p.x += Math.sin(p.phase + p.t * 2.2) * 0.12 * dt;
    }
  }
}

const PETAL_COLS = [PAL.sakura1, PAL.sakura2, PAL.sakura0];
const MOTE_COLS = [PAL.jade2, PAL.jade3, PAL.moon2];

export function drawAmbient(a, r) {
  const c = r.fxCtx;
  for (const p of a.pool) {
    if (!p.active) continue;
    const k = p.t / p.life;
    const fade = k < 0.15 ? k / 0.15 : k > 0.8 ? (1 - k) / 0.2 : 1;
    if (fade <= 0) continue;
    const X = Math.round(r.sx(p.x, p.y));
    const Y = Math.round(r.sy(p.x, p.y, p.z * 0.3));
    const wob = p.kind === 0 ? Math.round(Math.sin(p.phase + p.t * 2.2) * 2) : Math.round(Math.sin(p.phase + p.t * 1.4));
    c.globalAlpha = Math.min(1, fade);
    c.fillStyle = p.kind === 0 ? PETAL_COLS[(p.phase * 3) | 0] : MOTE_COLS[(p.phase * 3) | 0];
    c.fillRect(X + wob, Y, p.size, p.size);
    if (p.size === 2) c.fillRect(X + wob - 1, Y + 1, 1, 1);
    c.globalAlpha = 1;
  }
}
