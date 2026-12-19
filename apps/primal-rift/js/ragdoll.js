// Verlet ragdolls: a handful of points, distance constraints, wall collision
// and floor friction. Used for enemy deaths (and anything else that should
// flop). Fixed-step, so the motion is deterministic.

import { pxLine, pxCircle } from './art.js';

function len(a, b) { return Math.hypot(b.x - a.x, b.y - a.y); }

export class Ragdoll {
  constructor(points, bones, opts = {}) {
    this.p = points.map((q) => ({
      x: q.x, y: q.y, px: q.x, py: q.y, r: q.r ?? 1.4, pin: !!q.pin,
    }));
    this.b = bones.map((s) => ({
      a: s.a, b: s.b, len: s.len ?? len(this.p[s.a], this.p[s.b]), stiff: s.stiff ?? 1,
    }));
    this.color = opts.color || '#cfd8ff';
    this.accent = opts.accent || '#7c88b8';
    this.head = opts.head ?? 0;
    this.age = 0;
    this.alpha = 1;
  }

  kick(ix, iy) {
    for (const q of this.p) {
      if (q.pin) continue;
      q.px -= ix;
      q.py -= iy;
    }
  }

  update(dt, bounds) {
    this.age += dt;
    const drag = 0.986;
    for (const q of this.p) {
      if (q.pin) continue;
      const vx = (q.x - q.px) * drag;
      const vy = (q.y - q.py) * drag;
      q.px = q.x;
      q.py = q.y;
      q.x += vx;
      q.y += vy;
    }

    for (let it = 0; it < 6; it++) {
      for (const s of this.b) {
        const a = this.p[s.a];
        const b = this.p[s.b];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 1e-4;
        const diff = ((d - s.len) / d) * 0.5 * s.stiff;
        if (!a.pin) { a.x += dx * diff; a.y += dy * diff; }
        if (!b.pin) { b.x -= dx * diff; b.y -= dy * diff; }
      }
      for (const q of this.p) {
        if (q.pin) continue;
        const minX = bounds.x + q.r;
        const maxX = bounds.x + bounds.w - q.r;
        const minY = bounds.y + q.r;
        const maxY = bounds.y + bounds.h - q.r;
        if (q.x < minX) { const v = q.x - q.px; q.x = minX; q.px = q.x + v * 0.35; }
        if (q.x > maxX) { const v = q.x - q.px; q.x = maxX; q.px = q.x + v * 0.35; }
        if (q.y < minY) { const v = q.y - q.py; q.y = minY; q.py = q.y + v * 0.35; }
        if (q.y > maxY) { const v = q.y - q.py; q.y = maxY; q.py = q.y + v * 0.35; }
        // floor friction near the bottom wall
        if (q.y > maxY - 1.5) {
          q.px = q.x - (q.x - q.px) * 0.82;
          q.py = q.y - (q.y - q.py) * 0.9;
        }
      }
    }
  }

  draw(ctx) {
    ctx.globalAlpha = this.alpha;
    for (let i = 0; i < this.b.length; i++) {
      const s = this.b[i];
      const a = this.p[s.a];
      const b = this.p[s.b];
      const torso = i < 2;
      pxLine(ctx, a.x, a.y, b.x, b.y, torso ? 4 : 2, torso ? this.color : this.accent);
    }
    const h = this.p[this.head];
    pxCircle(ctx, h.x, h.y, 3.2, this.accent);
    pxCircle(ctx, h.x, h.y, 2, this.color);
    pxRectDead(ctx, h.x - 1, h.y - 0.5);
    ctx.globalAlpha = 1;
  }
}

function pxRectDead(ctx, x, y) {
  ctx.fillStyle = '#1a1420';
  ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
  ctx.fillRect(Math.round(x) + 2, Math.round(y), 1, 1);
}

/** A top-down humanoid corpse rig, flung along `angle`. */
export function spawnHumanoid(x, y, opts = {}) {
  const s = opts.scale ?? 1;
  const dir = opts.angle ?? Math.random() * Math.PI * 2;
  const power = opts.power ?? 1;
  const cos = Math.cos(dir);
  const sin = Math.sin(dir);
  // local offsets, rotated so the body lies along the blow
  const P = (ox, oy) => ({ x: x + (ox * cos - oy * sin) * s, y: y + (ox * sin + oy * cos) * s, r: 1.2 });
  const points = [
    P(0, -7),   // 0 head
    P(0, -2),   // 1 chest
    P(0, 3),    // 2 hip
    P(-6, 0),   // 3 hand L
    P(6, 0),    // 4 hand R
    P(-4, 8),   // 5 foot L
    P(4, 8),    // 6 foot R
  ];
  const bones = [
    { a: 0, b: 1, stiff: 1 },
    { a: 1, b: 2, stiff: 1 },
    { a: 1, b: 3, stiff: 0.9 },
    { a: 1, b: 4, stiff: 0.9 },
    { a: 2, b: 5, stiff: 0.9 },
    { a: 2, b: 6, stiff: 0.9 },
  ];
  const r = new Ragdoll(points, bones, { color: opts.color, accent: opts.accent, head: 0 });
  for (const q of r.p) {
    const spread = 0.6 + Math.random() * 0.8;
    q.px -= (cos * power * 3.2 + (Math.random() - 0.5) * 2) * spread;
    q.py -= (sin * power * 3.2 + (Math.random() - 0.5) * 2) * spread;
  }
  return r;
}
