// One pooled particle system, drawn on the art grid so every effect pixel is
// an art pixel. Kinds are simple drawers; hot kinds feed the glow layer.
//
// Visual randomness comes from an internal mulberry32 stream, never from
// Math.random and never from world.rng: effects stay deterministic without
// perturbing gameplay rolls. The hard pool cap is kept: when the pool is full
// the oldest particle is recycled.

import { WW, WH } from './config.js';
import { mulberry32 } from './rng.js';

const QUANT = [0, 0.2, 0.4, 0.6, 0.8, 1];
const TAU = Math.PI * 2;

export class Particles {
  constructor(max = 1200, seed = 0x9e3779b9) {
    this.max = max;
    this.list = [];
    this.rand = mulberry32(seed >>> 0);
  }

  /** Next deterministic visual random in [0, 1). */
  random() { return this.rand(); }

  /** Deterministic visual random in [a, b). */
  range(a, b) { return a + this.rand() * (b - a); }

  spawn(o) {
    if (this.list.length >= this.max) this.list.shift();
    const life = o.life ?? 0.4;
    this.list.push({
      kind: 'spark', x: 0, y: 0, vx: 0, vy: 0, size: 1, color: '#fff',
      drag: 2.4, grav: 0, life, max: life, spin: 0, rot: 0, hot: false,
      w: 1, flat: 1, j: 0, colors: null, edge: null,
      x2: 0, y2: 0, r0: 0, r1: 0, r: 0, a0: 0, a1: 0,
      ...o,
      max: life,
    });
  }

  burst(x, y, o = {}) {
    const n = o.n ?? 6;
    const spread = o.spread ?? 1.4;
    for (let i = 0; i < n; i++) {
      const a = o.angle != null ? o.angle + (this.rand() - 0.5) * spread : this.rand() * TAU;
      const sp = (o.speed ?? 40) * (0.4 + this.rand() * 0.8);
      this.spawn({
        kind: o.kind ?? 'spark',
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: (o.life ?? 0.4) * (0.6 + this.rand() * 0.7),
        color: o.color ?? '#ffce7a',
        size: o.size ?? 1,
        drag: o.drag ?? 3,
        grav: o.grav ?? 0,
        hot: o.hot ?? false,
        w: o.w ?? 1,
        flat: o.flat ?? 1,
        colors: o.colors ?? null,
        j: this.rand() * 10,
      });
    }
  }

  ring(x, y, color, n = 10, speed = 55, life = 0.35, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      this.spawn({
        kind: 'ring', x, y,
        vx: Math.cos(a) * speed, vy: Math.sin(a) * speed * (o.flat ?? 1),
        life, color, size: 1, drag: 4, hot: o.hot ?? true,
      });
    }
  }

  smoke(x, y, n = 3, color = '#2b2f3e') {
    for (let i = 0; i < n; i++) {
      this.spawn({
        kind: 'puff', x: x + (this.rand() - 0.5) * 6, y: y + (this.rand() - 0.5) * 6,
        vx: (this.rand() - 0.5) * 8, vy: -6 - this.rand() * 8,
        life: 0.5 + this.rand() * 0.4, color, size: 2 + (this.rand() * 2 | 0), drag: 1.2,
      });
    }
  }

  // ---------------------------------------------------------------- emitters

  /** Rising glowing embers: fire hits, braziers, forge vents. */
  embers(x, y, n = 4, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = this.rand() * TAU;
      const sp = (o.speed ?? 26) * (0.3 + this.rand() * 0.9);
      this.spawn({
        kind: 'ember', x: x + (this.rand() - 0.5) * (o.spread ?? 6),
        y: y + (this.rand() - 0.5) * (o.spread ?? 6),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (o.rise ?? 18),
        life: (o.life ?? 0.5) * (0.6 + this.rand() * 0.8),
        color: o.color ?? '#ffb070', size: this.rand() < 0.3 ? 2 : 1,
        drag: o.drag ?? 1.2, grav: o.grav ?? -8, hot: o.hot ?? true,
        j: this.rand() * 10,
      });
    }
  }

  /** Droplets with gravity: water hits, floods, leviathan breaks. */
  splash(x, y, n = 6, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = o.angle != null ? o.angle + (this.rand() - 0.5) * (o.spread ?? 2) : this.rand() * TAU;
      const sp = (o.speed ?? 45) * (0.3 + this.rand());
      this.spawn({
        kind: 'splash', x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (o.lift ?? 20),
        life: (o.life ?? 0.4) * (0.6 + this.rand() * 0.7),
        color: o.color ?? '#8fdcff', size: 1,
        drag: o.drag ?? 1.6, grav: o.grav ?? 120, hot: o.hot ?? false,
      });
    }
  }

  /** Chunky stone bits that fall and settle: earth hits, brute deaths. */
  debris(x, y, n = 5, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = o.angle != null ? o.angle + (this.rand() - 0.5) * (o.spread ?? 2) : this.rand() * TAU;
      const sp = (o.speed ?? 55) * (0.3 + this.rand());
      this.spawn({
        kind: 'debris', x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (o.lift ?? 25),
        life: (o.life ?? 0.6) * (0.6 + this.rand() * 0.7),
        color: o.color ?? '#b98a4a', size: this.rand() < 0.25 ? 2 : 1,
        drag: o.drag ?? 1.5, grav: o.grav ?? 140, hot: o.hot ?? false,
      });
    }
  }

  /** Long thin splinters: armored breaks, shield shatters. */
  shards(x, y, n = 5, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = o.angle != null ? o.angle + (this.rand() - 0.5) * (o.spread ?? 2) : this.rand() * TAU;
      const sp = (o.speed ?? 70) * (0.3 + this.rand());
      this.spawn({
        kind: 'shard', x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (o.lift ?? 20),
        life: (o.life ?? 0.5) * (0.6 + this.rand() * 0.7),
        color: o.color ?? '#dfe9f6', size: 1,
        drag: o.drag ?? 1.8, grav: o.grav ?? 110, hot: o.hot ?? false,
      });
    }
  }

  /** Curling wind lines: gusts, dashes, vortex casts. */
  wisps(x, y, n = 4, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = o.angle != null ? o.angle + (this.rand() - 0.5) * (o.spread ?? 1.6) : this.rand() * TAU;
      const sp = (o.speed ?? 34) * (0.3 + this.rand());
      this.spawn({
        kind: 'wisp', x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: (o.life ?? 0.45) * (0.6 + this.rand() * 0.7),
        color: o.color ?? '#c8fff0', size: 1,
        drag: o.drag ?? 0.8, grav: o.grav ?? 0, hot: o.hot ?? true,
        j: this.rand() * 10,
      });
    }
  }

  /** Slow void motes that spiral and pulse: marks, detonations, shade deaths. */
  voidMotes(x, y, n = 5, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = this.rand() * TAU;
      const sp = (o.speed ?? 24) * (0.3 + this.rand());
      this.spawn({
        kind: 'voidmote', x: x + (this.rand() - 0.5) * (o.spread ?? 8),
        y: y + (this.rand() - 0.5) * (o.spread ?? 8),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (o.rise ?? 6),
        life: (o.life ?? 0.7) * (0.6 + this.rand() * 0.8),
        color: o.color ?? '#ecc8ff', size: 1,
        drag: o.drag ?? 1.6, grav: o.grav ?? 0, hot: o.hot ?? true,
      });
    }
  }

  /** Pixels shedding off a body as it dissolves: shade and boss deaths. */
  dissolve(x, y, color = '#c8a0ff', n = 8, o = {}) {
    for (let i = 0; i < n; i++) {
      this.spawn({
        kind: 'dissolve', x: x + (this.rand() - 0.5) * (o.spread ?? 14),
        y: y + (this.rand() - 0.5) * (o.spread ?? 14),
        vx: (this.rand() - 0.5) * (o.drift ?? 12),
        vy: -(o.rise ?? 14) * (0.4 + this.rand()),
        life: (o.life ?? 0.8) * (0.6 + this.rand() * 0.8),
        color, size: 1, drag: o.drag ?? 0.8, grav: o.grav ?? -4, hot: o.hot ?? true,
      });
    }
  }

  /** Rising flame blobs that step through a fire palette as they age. */
  flames(x, y, n = 4, o = {}) {
    const colors = o.colors || ['#fff6d8', '#ffd35a', '#ff9a2a', '#e0521a', '#7a2a1a'];
    for (let i = 0; i < n; i++) {
      this.spawn({
        kind: 'flame', x: x + (this.rand() - 0.5) * (o.spread ?? 8),
        y: y + (this.rand() - 0.5) * (o.spread ?? 4),
        vx: (this.rand() - 0.5) * 14, vy: -(o.rise ?? 30) * (0.4 + this.rand()),
        life: (o.life ?? 0.5) * (0.6 + this.rand() * 0.8),
        color: o.color ?? colors[2], colors,
        drag: o.drag ?? 1.1, grav: o.grav ?? -16, hot: o.hot ?? true,
        j: this.rand() * 10,
      });
    }
  }

  /** Heavy wet clods: mud reaction, soaked earth. */
  mud(x, y, n = 5, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = o.angle != null ? o.angle + (this.rand() - 0.5) * (o.spread ?? 2) : this.rand() * TAU;
      const sp = (o.speed ?? 38) * (0.3 + this.rand());
      this.spawn({
        kind: 'mud', x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (o.lift ?? 18),
        life: (o.life ?? 0.5) * (0.6 + this.rand() * 0.7),
        color: o.color ?? '#6a4a2a', size: 2,
        drag: o.drag ?? 1.4, grav: o.grav ?? 160, hot: o.hot ?? false,
      });
    }
  }

  /** One crescent weapon wake. Angles are offsets from `dir`. */
  slash(x, y, dir, r = 20, a0 = -0.8, a1 = 0.8, o = {}) {
    this.spawn({
      kind: 'slash', x, y, r,
      a0: dir + a0, a1: dir + a1,
      w: o.w ?? 2,
      life: o.life ?? 0.16,
      color: o.color ?? '#ffffff',
      edge: o.edge ?? null,
      drag: 0, hot: o.hot ?? true,
    });
  }

  /** One expanding (or, with r0 > r1, imploding) ring. */
  shockwave(x, y, color, o = {}) {
    this.spawn({
      kind: 'shockwave', x, y, color,
      r0: o.r0 ?? 2, r1: o.r1 ?? 24,
      flat: o.flat ?? 0.8,
      life: o.life ?? 0.3,
      hot: o.hot ?? true,
      drag: 0,
    });
  }

  /** Jagged lightning segment from (x1,y1) to (x2,y2). */
  arc(x1, y1, x2, y2, o = {}) {
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const segs = Math.max(2, Math.round(len / 6));
    const jitter = o.jitter ?? 3;
    let px = x1, py = y1;
    for (let i = 1; i <= segs; i++) {
      const t = i / segs;
      const end = i === segs;
      const nx = x1 + dx * t + (end ? 0 : (this.rand() - 0.5) * jitter);
      const ny = y1 + dy * t + (end ? 0 : (this.rand() - 0.5) * jitter);
      this.spawn({
        kind: 'arc', x: px, y: py, x2: nx, y2: ny,
        life: (o.life ?? 0.16) * (0.7 + this.rand() * 0.5),
        color: o.color ?? '#fff7b0', hot: o.hot ?? true,
        j: this.rand() * 10,
      });
      px = nx; py = ny;
    }
  }

  /** Lightning with short forks branching off the main channel. */
  chain(x1, y1, x2, y2, o = {}) {
    this.arc(x1, y1, x2, y2, o);
    const forks = o.forks ?? 2;
    const base = Math.atan2(y2 - y1, x2 - x1);
    for (let i = 0; i < forks; i++) {
      const t = 0.3 + this.rand() * 0.5;
      const bx = x1 + (x2 - x1) * t;
      const by = y1 + (y2 - y1) * t;
      const a = base + (this.rand() - 0.5) * 2.2;
      const L = 6 + this.rand() * 10;
      this.arc(bx, by, bx + Math.cos(a) * L, by + Math.sin(a) * L, {
        ...o, forks: 0, jitter: 2, life: (o.life ?? 0.16) * 0.8,
      });
    }
  }

  // ---------------------------------------------------------------- update

  update(dt) {
    const l = this.list;
    for (let i = l.length - 1; i >= 0; i--) {
      const p = l[i];
      p.life -= dt;
      if (p.life <= 0) { l[i] = l[l.length - 1]; l.pop(); continue; }

      if (p.kind === 'wisp') {
        p.vx += Math.sin((p.max - p.life) * 9 + p.j) * 26 * dt;
        p.vy += Math.cos((p.max - p.life) * 7 + p.j) * 18 * dt;
      } else if (p.kind === 'flame') {
        p.vx += Math.sin((p.max - p.life) * 12 + p.j) * 20 * dt;
      } else if (p.kind === 'voidmote') {
        const c = Math.cos(dt * 2), s = Math.sin(dt * 2);
        const vx = p.vx * c - p.vy * s;
        p.vy = p.vx * s + p.vy * c;
        p.vx = vx;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-p.drag * dt);
      p.vy *= Math.exp(-p.drag * dt);
      p.vy += p.grav * dt;
      p.rot += p.spin * dt;
    }
  }

  // ---------------------------------------------------------------- draw

  draw(ctx) {
    // Hot effects first so dust never glows through them.
    for (const hot of [true, false]) {
      for (const p of this.list) {
        if (!!p.hot !== hot) continue;
        const k = Math.max(0, p.life / p.max);
        const a = QUANT[Math.min(QUANT.length - 1, Math.ceil(k * (QUANT.length - 1)))];
        if (a <= 0) continue;
        const x = Math.round(p.x);
        const y = Math.round(p.y);
        if (x < -32 || x > WW + 32 || y < -32 || y > WH + 32) continue;
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        switch (p.kind) {
          case 'spark': ctx.fillRect(x, y, p.size, p.size); break;
          case 'ring': ctx.fillRect(x, y, 1, 1); break;
          case 'puff':
            ctx.fillRect(x - p.size, y, p.size * 2, p.size);
            ctx.fillRect(x, y - p.size, p.size, p.size * 2);
            break;
          case 'chip': ctx.fillRect(x, y, p.size, p.size); break;
          case 'streak': ctx.fillRect(x, y, Math.max(1, p.size), 1); break;
          case 'ember':
            ctx.fillRect(x, y, p.size, p.size);
            if (k > 0.6) ctx.fillRect(x + (p.j > 5 ? 1 : 0), y + 1, 1, 1);
            break;
          case 'splash':
            ctx.fillRect(x, y, 1, 1);
            if (k > 0.5) ctx.fillRect(x + 1, y, 1, 1);
            break;
          case 'debris': ctx.fillRect(x, y, p.size, p.size); break;
          case 'shard':
            if (Math.abs(p.vx) >= Math.abs(p.vy)) ctx.fillRect(x, y, 2, 1);
            else ctx.fillRect(x, y, 1, 2);
            break;
          case 'wisp':
            ctx.fillRect(x, y, 1, 1);
            ctx.fillRect(x - Math.round(p.vx * 0.02), y - Math.round(p.vy * 0.02), 1, 1);
            break;
          case 'voidmote':
            ctx.fillRect(x, y, 1, 1);
            if (k > 0.45) {
              ctx.fillRect(x - 1, y, 1, 1); ctx.fillRect(x + 1, y, 1, 1);
              ctx.fillRect(x, y - 1, 1, 1); ctx.fillRect(x, y + 1, 1, 1);
            }
            break;
          case 'dissolve': ctx.fillRect(x, y, 1, 1); break;
          case 'mud':
            ctx.fillRect(x, y, 2, 2);
            ctx.fillRect(x + 1, y - 1, 1, 1);
            break;
          case 'flame': {
            const age = 1 - k;
            const cols = p.colors || ['#fff6d8', '#ffd35a', '#ff9a2a', '#e0521a', '#7a2a1a'];
            ctx.fillStyle = cols[Math.min(cols.length - 1, Math.floor(age * cols.length))];
            const s = age < 0.35 ? 2 : 1;
            ctx.fillRect(x, y, s, s + 1);
            if (age > 0.5) ctx.fillRect(x + (p.j > 5 ? 1 : -1), y - 1, 1, 1);
            break;
          }
          case 'arc': this.drawArc(ctx, p); break;
          case 'slash': this.drawSlash(ctx, p); break;
          case 'shockwave': this.drawWave(ctx, p); break;
          default: ctx.fillRect(x, y, p.size, p.size);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  drawArc(ctx, p) {
    const dx = p.x2 - p.x, dy = p.y2 - p.y;
    const n = Math.max(2, Math.round(Math.hypot(dx, dy) / 2));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const j = i === 0 || i === n ? 0 : Math.sin(i * 12.9898 + p.j) * 1.8;
      ctx.fillRect(Math.round(p.x + dx * t + j), Math.round(p.y + dy * t - j * 0.6), 1, 1);
    }
  }

  drawSlash(ctx, p) {
    const k = 1 - Math.max(0, p.life / p.max);
    const step = Math.floor(k * 4) / 4;
    const span = p.a1 - p.a0;
    const a1 = p.a0 + span * Math.min(1, step * 2 + 0.5);
    const a0 = p.a0 + span * step * 0.75;
    const thick = Math.max(1, Math.round(p.w * (1 - step * 0.8)));
    for (let g = 0; g < thick; g++) {
      const r = Math.max(2, p.r - g);
      const n = Math.max(4, Math.round(r * 0.9));
      ctx.fillStyle = g === 0 && p.edge ? p.edge : p.color;
      for (let i = 0; i <= n; i++) {
        const an = a0 + (a1 - a0) * (i / n);
        ctx.fillRect(Math.round(p.x + Math.cos(an) * r), Math.round(p.y + Math.sin(an) * r * 0.9), 1, 1);
      }
    }
  }

  drawWave(ctx, p) {
    const k = 1 - Math.max(0, p.life / p.max);
    const r = p.r0 + (p.r1 - p.r0) * (1 - (1 - k) * (1 - k));
    const n = Math.max(10, Math.round(Math.abs(r) * 1.1));
    const phase = Math.floor(k * 6);
    for (let i = 0; i < n; i++) {
      if ((i + phase) % 3 === 2) continue;
      const an = (i / n) * TAU;
      ctx.fillRect(Math.round(p.x + Math.cos(an) * r), Math.round(p.y + Math.sin(an) * r * p.flat), 1, 1);
    }
    if (Math.abs(r) > 8) {
      const r2 = r * 0.82;
      for (let i = 0; i < n; i += 2) {
        const an = (i / n) * TAU;
        ctx.fillRect(Math.round(p.x + Math.cos(an) * r2), Math.round(p.y + Math.sin(an) * r2 * p.flat), 1, 1);
      }
    }
  }

  glow(gctx, ox = 0, oy = 0) {
    let drew = false;
    for (const p of this.list) {
      if (!p.hot) continue;
      drew = true;
      const k = p.life / p.max;
      gctx.globalAlpha = k * 0.22;
      gctx.fillStyle = p.color;
      const x = Math.round(p.x + ox);
      const y = Math.round(p.y + oy);
      if (p.kind === 'slash') {
        for (let i = 0; i < 3; i++) {
          const an = p.a0 + (p.a1 - p.a0) * (i / 3);
          gctx.fillRect(Math.round(x + Math.cos(an) * p.r), Math.round(y + Math.sin(an) * p.r * 0.9), 2, 2);
        }
      } else if (p.kind === 'arc') {
        gctx.fillRect(Math.round((p.x + p.x2) / 2 + ox), Math.round((p.y + p.y2) / 2 + oy), 2, 2);
      } else {
        gctx.fillRect(x, y, 2, 2);
      }
    }
    gctx.globalAlpha = 1;
    return drew;
  }

  clear() { this.list.length = 0; }
}
