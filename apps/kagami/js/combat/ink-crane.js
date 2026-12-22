// The Ink Crane: a calligraphy crane that paints the arena, and the ink
// arena it paints. Brush strokes land wet, then harden into solid walls; in
// phase two the painting is only real in the living layer, so the player
// must flip to reach the crane.

import { Boss } from './boss.js';
import { Pool } from '../entities/pool.js';

function segDist2(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = x1 + dx * t - px;
  const qy = y1 + dy * t - py;
  return qx * qx + qy * qy;
}

function makeStroke() {
  return {
    x1: 0, y1: 0, x2: 0, y2: 0, w: 5, age: 0, delay: 1, solid: false, layer: 'living',
    life: 14, col: '#1b1526', edge: '#33478f', seed: 0, active: false,
  };
}

export class InkArena {
  constructor({ layer = 'living', cap = 96 } = {}) {
    this.layer = layer;
    this.pool = new Pool(makeStroke, cap);
    this.draining = 0;
    this.rngSeed = 1;
  }

  get strokes() {
    return this.pool.items;
  }

  paint(x1, y1, x2, y2, opts = {}) {
    const s = this.pool.acquire();
    if (!s) return null;
    s.x1 = x1;
    s.y1 = y1;
    s.x2 = x2;
    s.y2 = y2;
    s.w = opts.w ?? 5;
    s.age = 0;
    s.delay = opts.delay ?? 1.0;
    s.solid = false;
    s.layer = opts.layer ?? this.layer;
    s.life = opts.life ?? 14;
    s.col = opts.col ?? '#1b1526';
    s.edge = opts.edge ?? '#33478f';
    this.rngSeed = (this.rngSeed * 1664525 + 1013904223) >>> 0;
    s.seed = this.rngSeed;
    s.active = true;
    return s;
  }

  update(dt) {
    if (this.draining > 0) this.draining = Math.min(1, this.draining + dt);
    const items = this.pool.items;
    for (let i = items.length - 1; i >= 0; i--) {
      const s = items[i];
      s.age += dt;
      if (!s.solid && s.age >= s.delay) s.solid = true;
      if (s.age >= s.life) this.pool.release(i);
    }
  }

  // Ground-plane collision for the player and foes.
  blocks(x, y, layer = this.layer, radius = 0) {
    if (layer !== this.layer) return false;
    const items = this.pool.items;
    for (let i = 0; i < items.length; i++) {
      const s = items[i];
      if (!s.solid) continue;
      const rr = s.w * 0.5 + radius;
      if (segDist2(x, y, s.x1, s.y1, s.x2, s.y2) < rr * rr) return true;
    }
    return false;
  }

  clear() {
    this.pool.clear();
    this.draining = 0;
  }

  drain() {
    this.draining = 0.01;
    for (const s of this.pool.items) s.life = Math.min(s.life, s.age + 0.6);
  }

  draw(r) {
    const items = this.pool.items;
    const ctx = r.ctx;
    for (let i = 0; i < items.length; i++) {
      const s = items[i];
      const a = r.toScreen(s.x1, s.y1, 0);
      const b = r.toScreen(s.x2, s.y2, 0);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const n = Math.max(2, Math.ceil(len / 2));
      const w = Math.max(1, Math.round(s.w * 0.5));
      for (let j = 0; j <= n; j++) {
        const u = j / n;
        const x = Math.round(a.x + dx * u);
        const y = Math.round(a.y + dy * u);
        if (!s.solid) {
          // Wet ink: broken dashes that shimmer as they set.
          if ((j + ((s.seed >>> 3) & 3)) % 4 === 0) continue;
          ctx.fillStyle = ((s.age * 20) | 0) % 2 ? s.edge : s.col;
          ctx.fillRect(x - (w >> 1), y, w, 1);
        } else {
          ctx.fillStyle = s.col;
          ctx.fillRect(x - (w >> 1), y - 1, w, 2);
          if (j % 3 === 0) {
            ctx.fillStyle = s.edge;
            ctx.fillRect(x - (w >> 1), y - 2, 1, 1);
          }
        }
      }
      if (!s.solid) {
        // Setting shimmer at the ends.
        ctx.fillStyle = '#8fa3c8';
        ctx.fillRect(Math.round(a.x), Math.round(a.y) - 1, 1, 1);
        ctx.fillRect(Math.round(b.x), Math.round(b.y) - 1, 1, 1);
      }
    }
  }
}

// --- the crane ------------------------------------------------------------

function paintArc(boss, radius, count, opts) {
  if (!boss.arena) return;
  const base = Math.atan2(boss.dirY, boss.dirX);
  for (let i = 0; i < count; i++) {
    const u = count === 1 ? 0.5 : i / (count - 1);
    const an = base + (u - 0.5) * 1.5;
    const x = boss.x + Math.cos(an) * radius;
    const y = boss.y + Math.sin(an) * radius;
    boss.arena.paint(x, y, x + Math.cos(an) * 12, y + Math.sin(an) * 12, { ...opts, layer: boss.arena.layer });
  }
}

function fireInkFan(boss, ctx, n, spread, speed, dmg) {
  const enc = ctx?.encounter;
  if (!enc) return;
  const base = Math.atan2(boss.dirY, boss.dirX);
  for (let i = 0; i < n; i++) {
    const u = n === 1 ? 0.5 : i / (n - 1);
    const an = base + (u - 0.5) * spread;
    enc.fireProjectile({
      x: boss.x, y: boss.y, z: boss.height * 0.55,
      vx: Math.cos(an) * speed, vy: Math.sin(an) * speed,
      dmg, team: 'enemy', col: '#1b1526', col2: '#8fa3c8',
      life: 2.6, radius: 5, owner: boss,
    });
  }
  boss.feel?.hooks?.sfx?.('ink-shot');
}

const brushSweep = {
  id: 'brushSweep', tw: 0.75, th: 0.24, tr: 0.9, reach: 64, dmg: 10, lunge: 60, w: 1,
  onGlint(boss) {
    paintArc(boss, 34, 5, { w: 5, delay: 1.1 });
    boss.feel?.hooks?.sfx?.('brush');
  },
  onStrike(boss) {
    paintArc(boss, 46, 4, { w: 6, delay: 0.8 });
    boss.feel?.request({ shake: 6 });
    boss.feel?.hooks?.sfx?.('brush');
  },
};

const inkDab = {
  id: 'inkDab', tw: 0.55, th: 0.1, tr: 0.7, reach: 150, dmg: 6, lunge: 0, ranged: true, w: 1,
  onGlint(boss) {
    boss.feel?.hooks?.sfx?.('brush');
  },
  onStrike(boss, ctx) {
    fireInkFan(boss, ctx, 3, 0.5, 130, 6);
  },
};

const cranePeck = {
  id: 'cranePeck', tw: 0.4, th: 0.14, tr: 0.5, reach: 44, dmg: 8, lunge: 200, w: 1,
};

const brushSweepFast = {
  id: 'brushSweepFast', tw: 0.55, th: 0.22, tr: 0.75, reach: 68, dmg: 12, lunge: 80, w: 1,
  onGlint(boss) {
    paintArc(boss, 30, 4, { w: 6, delay: 0.7 });
  },
  onStrike(boss) {
    paintArc(boss, 50, 5, { w: 7, delay: 0.6 });
    boss.feel?.request({ shake: 8 });
  },
};

const craneRush = {
  id: 'craneRush', tw: 0.5, th: 0.2, tr: 0.7, reach: 74, dmg: 14, lunge: 320, heavy: true, w: 1,
  onStrike(boss) {
    if (!boss.arena) return;
    const x = boss.x;
    const y = boss.y;
    boss.arena.paint(x, y, x - boss.dirX * 30, y - boss.dirY * 30, { w: 6, delay: 0.9 });
    boss.feel?.request({ shake: 7 });
  },
};

const inkRain = {
  id: 'inkRain', tw: 0.6, th: 0.1, tr: 0.85, reach: 140, dmg: 5, lunge: 0, ranged: true, w: 1,
  onStrike(boss, ctx) {
    const enc = ctx?.encounter;
    const p = ctx?.player;
    if (!enc) return;
    for (let i = 0; i < 4; i++) {
      const ox = ((i % 2 ? 1 : -1) * (12 + i * 7));
      const oy = ((i % 3 ? 1 : -1) * (8 + i * 5));
      enc.fireProjectile({
        x: (p ? p.x : boss.x) + ox, y: (p ? p.y : boss.y) + oy, z: 44,
        vx: 0, vy: 0, vz: -160,
        dmg: 5, team: 'enemy', col: '#1b1526', col2: '#8fa3c8',
        life: 0.8, radius: 5, owner: boss,
      });
    }
    boss.feel?.hooks?.sfx?.('ink-rain');
  },
};

const PHASE1_ATTACKS = [brushSweep, inkDab, cranePeck, brushSweep, inkDab];
const PHASE2_ATTACKS = [brushSweepFast, craneRush, inkRain, brushSweepFast, cranePeck];
const PHASE3_ATTACKS = [inkRain, brushSweepFast, craneRush, inkDab, brushSweepFast];

export const INK_CRANE = {
  id: 'inkCrane',
  name: 'Ink Crane',
  hp: 260,
  poise: 1e9,
  speed: 44,
  turn: 0.2,
  range: 90,
  spot: 400,
  radius: 16,
  height: 40,
  bw: 18,
  textTop: 48,
  chipCol: '#c9d8ee',
  col: '#f2f7ff',
  combo: 1,
  fear: 'flip',
  attacks: PHASE1_ATTACKS,
  phases: [
    {
      id: 'blank-scroll',
      name: 'Blank Scroll',
      hpBelow: 1,
      attacks: PHASE1_ATTACKS,
      prefer: 54,
      range: 92,
      transition: 0,
      arena: { clear: true, layer: 'living' },
    },
    {
      id: 'painted-world',
      name: 'Painted World',
      hpBelow: 0.5,
      banner: 'Painted World',
      sub: 'FLIP THE PAINTING',
      attacks: PHASE2_ATTACKS,
      prefer: 44,
      range: 100,
      transition: 1.4,
      requiresFlip: true,
      flipTo: 'reflection',
      flipWindow: 6,
      arena: {
        clear: true,
        layer: 'living',
        strokes: [
          [-70, -70, 70, -70],
          [70, -70, 70, 70],
          [70, 70, -70, 70],
          [-70, 70, -70, -70],
        ],
      },
    },
    {
      id: 'signed-work',
      name: 'Signed Work',
      hpBelow: 0.2,
      banner: 'Signed Work',
      sub: 'THE BRUSH REMEMBERS',
      attacks: PHASE3_ATTACKS,
      prefer: 40,
      range: 108,
      transition: 1.2,
      arena: {
        layer: 'living',
        strokes: [
          [-60, -20, 40, -50],
          [50, 30, -30, 60],
        ],
      },
    },
  ],
};

export class InkCrane extends Boss {
  constructor(world = null, opts = {}) {
    super(INK_CRANE, world, opts);
    this.paintArc = (radius, count, o) => paintArc(this, radius, count, o);
  }
}
