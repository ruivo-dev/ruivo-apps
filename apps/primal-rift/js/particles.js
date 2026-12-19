// One pooled particle system, drawn on the art grid so every effect pixel is
// an art pixel. Kinds are simple drawers; hot kinds feed the glow layer.

import { WW, WH } from './config.js';

const QUANT = [0, 0.2, 0.4, 0.6, 0.8, 1];

export class Particles {
  constructor(max = 1200) {
    this.max = max;
    this.list = [];
  }

  spawn(o) {
    if (this.list.length >= this.max) this.list.shift();
    const life = o.life ?? 0.4;
    this.list.push({
      kind: 'spark', x: 0, y: 0, vx: 0, vy: 0, size: 1, color: '#fff',
      drag: 2.4, grav: 0, life, max: life, spin: 0, rot: 0, hot: false,
      ...o,
      max: life,
    });
  }

  burst(x, y, o = {}) {
    const n = o.n ?? 6;
    for (let i = 0; i < n; i++) {
      const a = o.angle != null ? o.angle + (Math.random() - 0.5) * (o.spread ?? 1.4) : Math.random() * Math.PI * 2;
      const sp = (o.speed ?? 40) * (0.4 + Math.random() * 0.8);
      this.spawn({
        kind: o.kind ?? 'spark',
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: (o.life ?? 0.4) * (0.6 + Math.random() * 0.7),
        color: o.color ?? '#ffce7a',
        size: o.size ?? 1,
        drag: o.drag ?? 3,
        grav: o.grav ?? 0,
        hot: o.hot ?? false,
      });
    }
  }

  ring(x, y, color, n = 10, speed = 55, life = 0.35) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      this.spawn({
        kind: 'ring', x, y,
        vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
        life, color, size: 1, drag: 4, hot: true,
      });
    }
  }

  smoke(x, y, n = 3, color = '#2b2f3e') {
    for (let i = 0; i < n; i++) {
      this.spawn({
        kind: 'puff', x: x + (Math.random() - 0.5) * 6, y: y + (Math.random() - 0.5) * 6,
        vx: (Math.random() - 0.5) * 8, vy: -6 - Math.random() * 8,
        life: 0.5 + Math.random() * 0.4, color, size: 2 + (Math.random() * 2 | 0), drag: 1.2,
      });
    }
  }

  update(dt) {
    const l = this.list;
    for (let i = l.length - 1; i >= 0; i--) {
      const p = l[i];
      p.life -= dt;
      if (p.life <= 0) { l[i] = l[l.length - 1]; l.pop(); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-p.drag * dt);
      p.vy *= Math.exp(-p.drag * dt);
      p.vy += p.grav * dt;
      p.rot += p.spin * dt;
    }
  }

  draw(ctx) {
    // Hot effects first so dust never glows through them.
    for (const hot of [true, false]) {
      for (const p of this.list) {
        if (p.hot !== hot) continue;
        const k = Math.max(0, p.life / p.max);
        const a = QUANT[Math.min(QUANT.length - 1, Math.ceil(k * (QUANT.length - 1)))];
        if (a <= 0) continue;
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        const x = Math.round(p.x);
        const y = Math.round(p.y);
        if (p.kind === 'spark') {
          ctx.fillRect(x, y, p.size, p.size);
        } else if (p.kind === 'ring') {
          ctx.fillRect(x, y, 1, 1);
        } else if (p.kind === 'puff') {
          ctx.fillRect(x - p.size, y, p.size * 2, p.size);
          ctx.fillRect(x, y - p.size, p.size, p.size * 2);
        } else if (p.kind === 'chip') {
          ctx.fillRect(x, y, p.size, p.size);
        } else if (p.kind === 'streak') {
          ctx.fillRect(x, y, Math.max(1, p.size), 1);
        } else {
          ctx.fillRect(x, y, p.size, p.size);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  glow(gctx, ox = 0, oy = 0) {
    let drew = false;
    for (const p of this.list) {
      if (!p.hot) continue;
      drew = true;
      const k = p.life / p.max;
      gctx.globalAlpha = k * 0.22;
      gctx.fillStyle = p.color;
      gctx.fillRect(Math.round(p.x + ox), Math.round(p.y + oy), 2, 2);
    }
    gctx.globalAlpha = 1;
    return drew;
  }

  clear() { this.list.length = 0; }
}
