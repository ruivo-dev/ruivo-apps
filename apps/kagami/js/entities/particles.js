// Pooled pixel particles for the combat layer.
//
// Drawn on the art grid: every position is snapped to whole pixels of the
// internal 480x270 buffer. A renderer view may expose sx()/sy() for
// allocation-free projection; view.toScreen() is the documented fallback.

import { Pool } from './pool.js';

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

// Ordered-dither an alpha into whole-pixel steps (0, .25, .5, .75, 1).
export function ditherAlpha(a, x, y) {
  if (a >= 0.96) return 1;
  if (a <= 0.02) return 0;
  const t = (BAYER4[((y & 3) << 2) | (x & 3)] + 0.5) / 16;
  return a > t ? Math.min(1, Math.ceil(a * 4) / 4) : Math.max(0, Math.floor(a * 4) / 4);
}

function makeParticle() {
  return {
    kind: 'px', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, drag: 0,
    t: 0, life: 0.5, size: 1, col: '#fff', col2: '#fff', dir: 1,
    a0: 0, a1: 0, th: 0.1, r0: 0, r1: 0, flat: 1, w: 1, len: 0.1,
    wob: 0, home: null, floor: undefined, bounced: 0, hot: 1,
  };
}

export class ParticleSystem {
  constructor({ cap = 512, seed = 7 } = {}) {
    this.cap = cap;
    this.pool = new Pool(makeParticle, cap);
    this.seed = seed;
  }

  get items() {
    return this.pool.items;
  }

  get count() {
    return this.pool.size;
  }

  clear() {
    this.pool.clear();
  }

  spawn(kind, o) {
    const p = this.pool.acquire();
    if (!p) return null;
    p.kind = kind;
    p.x = o.x ?? 0;
    p.y = o.y ?? 0;
    p.z = o.z ?? 0;
    p.vx = o.vx ?? 0;
    p.vy = o.vy ?? 0;
    p.vz = o.vz ?? 0;
    p.g = o.g ?? 0;
    p.drag = o.drag ?? 0;
    p.t = 0;
    p.life = o.life ?? 0.5;
    p.size = o.size ?? 1;
    p.col = o.col ?? '#fff';
    p.col2 = o.col2 ?? p.col;
    p.dir = o.dir ?? 1;
    p.a0 = o.a0 ?? 0;
    p.a1 = o.a1 ?? 0;
    p.th = o.th ?? 0.1;
    p.r0 = o.r0 ?? 0;
    p.r1 = o.r1 ?? 0;
    p.flat = o.flat ?? 1;
    p.w = o.w ?? 1;
    p.len = o.len ?? 0.1;
    p.wob = o.wob ?? 0;
    p.home = o.home ?? null;
    p.floor = o.floor;
    p.bounced = 0;
    p.hot = o.hot ?? 1;
    return p;
  }

  update(dt, time = 0) {
    const items = this.pool.items;
    for (let i = items.length - 1; i >= 0; i--) {
      const p = items[i];
      p.t += dt;
      if (p.t >= p.life) {
        this.pool.release(i);
        continue;
      }
      p.vz += p.g * dt;
      if (p.drag) {
        const k = Math.exp(-p.drag * dt);
        p.vx *= k;
        p.vy *= k;
        p.vz *= k;
      }
      if (p.kind === 'mote') p.vx += Math.sin(time * 3 + p.wob) * 60 * dt;
      if (p.kind === 'petal') p.vx += Math.sin(time * 5 + p.wob) * 40 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.floor !== undefined && p.z < p.floor && p.vz < 0) {
        p.z = p.floor;
        if (p.bounced) {
          p.vx = p.vy = p.vz = p.g = 0;
        } else {
          p.bounced = 1;
          p.vz *= -0.42;
          p.vx *= 0.55;
          p.vy *= 0.55;
        }
      }
      if (p.home && !p.home.dead) {
        const k = Math.min(1, p.t / p.life);
        p.x += (p.home.x - p.x) * k * k * 0.08;
        p.y += (p.home.y - p.y) * k * k * 0.08;
        p.z += (12 - p.z) * k * k * 0.1;
      }
    }
  }

  // pass: 'hot' draws everything but dust; 'cool' draws dust on top.
  draw(ctx, view, pass = 'hot') {
    const fast = typeof view.sx === 'function' && typeof view.sy === 'function';
    const items = this.pool.items;
    ctx.save();
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      const isDust = p.kind === 'puff';
      if (pass === 'hot' ? isDust : !isDust) continue;
      let X;
      let Y;
      if (fast) {
        X = Math.round(view.sx(p.x, p.y, p.z));
        Y = Math.round(view.sy(p.x, p.y, p.z));
      } else {
        const s = view.toScreen(p.x, p.y, p.z);
        X = Math.round(s.x);
        Y = Math.round(s.y);
      }
      drawOne(ctx, p, X, Y);
    }
    ctx.restore();
  }
}

function drawOne(c, p, X, Y) {
  const k = p.t / p.life;
  const a = 1 - k;
  switch (p.kind) {
    case 'px':
    case 'mote':
    case 'petal': {
      const al = ditherAlpha(a, X, Y);
      if (!al) return;
      c.globalAlpha = al;
      c.fillStyle = p.col;
      const s = p.size;
      c.fillRect(X - (s >> 1), Y - (s >> 1), s, s);
      if (p.kind === 'petal' && s > 1) {
        c.fillStyle = p.col2;
        c.fillRect(X - (s >> 1) + 1, Y - (s >> 1), 1, 1);
      }
      break;
    }
    case 'spark': {
      c.fillStyle = p.col;
      for (let i = 0; i < 3; i++) {
        const al = ditherAlpha(a * (1 - i * 0.22), X, Y + i);
        if (!al) continue;
        c.globalAlpha = al;
        c.fillRect(Math.round(X - p.vx * i * 0.008), Math.round(Y - p.vy * i * 0.008), 1, 1);
      }
      break;
    }
    case 'puff': {
      const r = p.size * (0.4 + k * 0.9);
      const al = Math.min(1, 1.5 * a) * 0.55;
      c.fillStyle = p.col;
      for (let j = -r; j < r; j++) {
        const hw = Math.max(1, Math.round(Math.sqrt(Math.max(0, r * r - (j + 0.5) ** 2))));
        const yy = Math.round(Y + j);
        for (let x = -hw; x < hw; x += 2) {
          const xx = Math.round(X + x);
          const d = ditherAlpha(al, xx, yy);
          if (!d) continue;
          c.globalAlpha = d;
          c.fillRect(xx, yy, 2, 1);
        }
      }
      break;
    }
    case 'ring': {
      const r = p.r0 + (p.r1 - p.r0) * (1 - (1 - k) ** 2);
      const n = Math.max(10, Math.round(r * 1.2));
      const phase = (k * 6) | 0;
      const q = a > 0.5 ? p.w : 1;
      c.fillStyle = p.col;
      for (let i = 0; i < n; i++) {
        if ((i + phase) % 3 === 2) continue;
        const al = ditherAlpha(a, X + i, Y);
        if (!al) continue;
        c.globalAlpha = al;
        const an = (i / n) * Math.PI * 2;
        c.fillRect(Math.round(X + Math.cos(an) * r), Math.round(Y + Math.sin(an) * r * p.flat), q, q);
      }
      break;
    }
    case 'arc': {
      const kq = Math.floor(k * 4) / 4;
      const th = p.th * (1 - kq * 0.8);
      const r = p.r1 * (0.9 + kq * 0.12);
      const a1 = p.a0 + (p.a1 - p.a0) * Math.min(1, kq * 2 + 0.5);
      const a0 = p.a0 + (p.a1 - p.a0) * kq * 0.75;
      c.save();
      c.translate(X, Y);
      c.scale(p.dir, 1);
      c.globalAlpha = 0.42;
      c.fillStyle = p.col2;
      crescent(c, r, a0, a1, th * 1.8);
      c.globalAlpha = 1;
      c.fillStyle = p.col2;
      crescent(c, r, a0 + (a1 - a0) * 0.04, a1, th * 1.35);
      c.fillStyle = p.col;
      crescent(c, r, a0 + (a1 - a0) * 0.16, a1, th);
      if (kq < 0.5) {
        c.fillStyle = '#fff';
        crescent(c, r, a0 + (a1 - a0) * 0.45, a1, th * 0.3);
      }
      c.restore();
      break;
    }
    case 'streak': {
      const ex = X - p.vx * p.len;
      const ey = Y - p.vy * p.len;
      const nx = -p.vy;
      const ny = p.vx;
      const l = Math.hypot(nx, ny) || 1;
      const w = (p.w * a * 0.5) | 0;
      c.globalAlpha = a;
      c.fillStyle = p.col;
      c.beginPath();
      c.moveTo(X, Y);
      c.lineTo(ex + (nx / l) * w, ey + (ny / l) * w);
      c.lineTo(ex - (nx / l) * w, ey - (ny / l) * w);
      c.closePath();
      c.fill();
      break;
    }
    case 'flare': {
      const r = p.r1 * (0.5 + a * 0.5);
      c.fillStyle = p.col;
      const arms = [0.8, 0.5, 0.26];
      for (let i = 0; i < 3; i++) {
        const L = Math.round(r * arms[i]);
        const al = ditherAlpha(a * (1 - i * 0.2), X, Y);
        if (!al) continue;
        c.globalAlpha = al;
        c.fillRect(X - L, Y, L * 2 + 1, 1);
        c.fillRect(X, Y - L, 1, L * 2 + 1);
        if (i < 2) {
          c.fillRect(X - L + 2, Y - L + 2, 1, 1);
          c.fillRect(X + L - 2, Y - L + 2, 1, 1);
          c.fillRect(X - L + 2, Y + L - 2, 1, 1);
          c.fillRect(X + L - 2, Y + L - 2, 1, 1);
        }
      }
      c.globalAlpha = 1;
      c.fillStyle = '#fff';
      c.fillRect(X - 1, Y - 1, 3, 3);
      break;
    }
    default:
      break;
  }
  c.globalAlpha = 1;
}

function crescent(c, r, a0, a1, thick) {
  const N = 18;
  const T = r * thick * 1.5;
  c.beginPath();
  for (let i = 0; i <= N; i++) {
    const an = a0 + (a1 - a0) * (i / N);
    c.lineTo(Math.cos(an) * r, Math.sin(an) * r);
  }
  for (let i = N; i >= 0; i--) {
    const u = i / N;
    const an = a0 + (a1 - a0) * u;
    const w = T * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.7)), 0.8);
    const q = r - w;
    c.lineTo(Math.cos(an) * q - w * 0.25, Math.sin(an) * q);
  }
  c.closePath();
  c.fill();
}

// --- emitters -------------------------------------------------------------
// Each takes the ParticleSystem first so callers never construct a system.

export function sparks(ps, x, y, z, n, col = '#ffe9b0', speed = 260, dir = null, rng) {
  for (let i = 0; i < n; i++) {
    const an = dir === null ? (rng ? rng.range(0, Math.PI * 2) : Math.random() * Math.PI * 2) : dir + (rng ? rng.range(-0.7, 0.7) : (Math.random() - 0.5) * 1.4);
    const v = (rng ? rng.range(speed * 0.3, speed) : speed * (0.3 + Math.random() * 0.7));
    ps.spawn('spark', {
      x, y, z,
      vx: Math.cos(an) * v,
      vy: Math.sin(an) * v,
      vz: (rng ? rng.range(20, 90) : 50),
      g: -420,
      life: rng ? rng.range(0.15, 0.45) : 0.3,
      col,
      drag: 3,
      hot: 1,
    });
  }
}

export function chips(ps, x, y, z, n, col, dir, rng) {
  for (let i = 0; i < n; i++) {
    ps.spawn('px', {
      x, y, z,
      vx: dir * (rng ? rng.range(40, 170) : 100) + (rng ? rng.range(-30, 30) : 0),
      vy: (rng ? rng.range(-30, 30) : 0),
      vz: rng ? rng.range(80, 220) : 140,
      g: -680,
      life: rng ? rng.range(0.5, 0.9) : 0.7,
      col,
      size: rng && rng.chance(0.3) ? 2 : 1,
      floor: 0,
    });
  }
}

export function dust(ps, x, y, n, vx = 0, rng) {
  for (let i = 0; i < n; i++) {
    ps.spawn('puff', {
      x: x + (rng ? rng.range(-5, 5) : 0),
      y: y + (rng ? rng.range(-3, 2) : 0),
      vx: vx + (rng ? rng.range(-30, 30) : 0),
      vy: rng ? rng.range(-10, 10) : 0,
      vz: rng ? rng.range(4, 24) : 12,
      life: rng ? rng.range(0.35, 0.8) : 0.5,
      col: '#5c6a7a',
      size: rng ? rng.range(3, 7) : 5,
      drag: 2.5,
      hot: 0,
    });
  }
}

export function motes(ps, x, y, z, n, col, spread = 12, up = 40, home = null, rng) {
  for (let i = 0; i < n; i++) {
    ps.spawn('mote', {
      x: x + (rng ? rng.range(-spread, spread) : 0),
      y: y + (rng ? rng.range(-spread, spread) : 0),
      z: z + (rng ? rng.range(-6, 6) : 0),
      vx: rng ? rng.range(-14, 14) : 0,
      vy: rng ? rng.range(-14, 14) : 0,
      vz: rng ? rng.range(up * 0.3, up) : up * 0.5,
      life: rng ? rng.range(0.5, 1.4) : 0.9,
      col,
      size: rng && rng.chance(0.3) ? 2 : 1,
      wob: rng ? rng.range(0, 6.28) : 1,
      home,
      drag: 0.6,
    });
  }
}

export function petalBurst(ps, x, y, z, n, rng, col = '#f4a7b9', col2 = '#ffd3dd') {
  for (let i = 0; i < n; i++) {
    const an = rng ? rng.range(0, Math.PI * 2) : Math.random() * Math.PI * 2;
    const v = rng ? rng.range(30, 110) : 70;
    ps.spawn('petal', {
      x, y, z,
      vx: Math.cos(an) * v,
      vy: Math.sin(an) * v,
      vz: rng ? rng.range(20, 90) : 50,
      g: -120,
      life: rng ? rng.range(0.6, 1.4) : 1,
      col,
      col2,
      size: 2,
      wob: rng ? rng.range(0, 6.28) : 0,
      drag: 1.2,
    });
  }
}
