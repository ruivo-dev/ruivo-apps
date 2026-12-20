// Arena hazards: elemental floor traps that turn a chamber into an encounter.
//
// Every hazard is a small deterministic state machine with a telegraph, an
// active window and a draw pass on the 640x360 art grid. Hazards damage both
// sides of a fight:
//   - the player, with element-specific counters (see ELEMENT_INTERACTIONS)
//   - enemies, with the hazard's matching elemental status.
//
// Placement and phase offsets come only from the seeded rng handed in by
// rooms.js, so a run replays identically. Render jitter is a sine of the
// hazard's own seed and never consumes the gameplay RNG.
//
// Ownership: rooms.js owns this module. A Chamber builds one HazardField and
// calls field.update(dt, world) / field.draw(ctx, time) from its own methods.
// main.js never imports it.

import { PLAY } from './config.js';
import { pxRect, pxCircle, pxRing, pxEllipse } from './art.js';
import { clamp, dist, shuffle } from './rng.js';
import { applyStatus } from './elements.js';

const TAU = Math.PI * 2;

// Hazard kinds and their element. The element is what a hazard "counts as"
// when it damages a body or interacts with the player's attunement.
export const HAZARD_INFO = {
  vent:     { name: 'Fire Vent',        element: 'fire' },
  pool:     { name: 'Water Pool',       element: 'water' },
  gust:     { name: 'Wind Current',     element: 'wind' },
  collapse: { name: 'Collapsing Floor', element: 'earth' },
  spikes:   { name: 'Spike Trap',       element: 'earth' },
};

export const HAZARD_KINDS = Object.keys(HAZARD_INFO);

// What a hazard does when the player is attuned to a matching element. This is
// the design contract; hazards.js implements each row in the hazard's update.
export const ELEMENT_INTERACTIONS = {
  fire:      { vent: 'Takes 40% vent damage; flames cannot burn you out of cover.', pool: 'Vents steam: fire pools dry out.' },
  water:     { vent: 'Extinguishes an erupting vent for 1.6 s (steam burst).', pool: 'Swims: no slow, no drag.' },
  earth:     { collapse: 'Takes 50% fall damage.', spikes: 'Takes 50% spike damage.' },
  wind:      { gust: 'Pushed at 30% on yourself, but foes are pushed 35% harder.' },
  lightning: { pool: 'Charges the pool: it zaps foes inside every 0.8 s.' },
  void:      {},
};

// Theme -> hazard rotation. Shuffled per chamber so a depth keeps its biome
// identity without repeating the same layout.
export const THEME_HAZARDS = {
  ember:   ['vent', 'spikes', 'collapse', 'vent'],
  cinder:  ['vent', 'vent', 'collapse', 'spikes'],
  drowned: ['pool', 'pool', 'vent', 'collapse'],
  stone:   ['spikes', 'collapse', 'spikes', 'gust'],
  gale:    ['gust', 'gust', 'spikes', 'pool'],
  storm:   ['gust', 'spikes', 'pool', 'vent'],
  hollow:  ['collapse', 'spikes', 'pool', 'vent'],
};

const LIGHT_HEX = {
  vent: '#ff7a3c',
  pool: '#3aa0ff',
  gust: '#6fe8c0',
  collapse: '#d19a4e',
  spikes: '#d19a4e',
};

// ------------------------------------------------------------------ helpers

function playerElement(world) {
  const p = world && world.player;
  return p ? p.element : null;
}

function hurtPlayer(world, dmg, x, y) {
  const p = world.player;
  if (!p || !p.alive || !(dmg > 0)) return false;
  p.hurt(dmg, x, y, world);
  return true;
}

// Route enemy damage through the world when it exists (reactions, text,
// particles), otherwise fall back to the raw hurt() interface so the module
// also runs in headless fixtures.
function hurtEnemy(world, e, dmg, ang, element, extra = {}) {
  if (!e || e.dead) return;
  if (typeof world.damageEnemy === 'function') {
    world.damageEnemy(e, dmg, ang, { element, ...extra });
  } else if (typeof e.hurt === 'function') {
    e.hurt(dmg, ang, world, { element, ...extra });
  }
}

function inRect(x, y, cx, cy, w, h, pad = 0) {
  return Math.abs(x - cx) <= w / 2 + pad && Math.abs(y - cy) <= h / 2 + pad;
}

function tickFx(world, x, y, color, n = 4) {
  if (world && world.particles) {
    world.particles.burst(x, y, { n, color, speed: 30, life: 0.28, hot: true });
  }
}

// ------------------------------------------------------------------ hazards

class Hazard {
  constructor(kind, x, y, rng, depth) {
    this.kind = kind;
    this.x = x;
    this.y = y;
    this.depth = depth;
    this.seed = rng.range(0, TAU);
    this.clock = rng.range(0, 12);
    this.t = 0;
    this.glow = 0.6;
    this.lightHex = LIGHT_HEX[kind] || '#d19a4e';
  }

  update() {}
  draw() {}
}

// ------------------------------------------------------------------ fire vent

const VENT = { idle: 2.0, warn: 1.0, erupt: 0.9, fade: 0.4 };
const VENT_TOTAL = VENT.idle + VENT.warn + VENT.erupt + VENT.fade;

class FireVent extends Hazard {
  constructor(x, y, rng, depth) {
    super('vent', x, y, rng, depth);
    this.r = 13;
    // Start inside the idle window so the first eruption is always telegraphed.
    this.clock = rng.range(0, VENT.idle);
    this.suppress = 0;
    this.tick = 0;
  }

  phase() {
    if (this.suppress > 0) return 'idle';
    const local = this.clock % VENT_TOTAL;
    if (local < VENT.idle) return 'idle';
    if (local < VENT.idle + VENT.warn) return 'warn';
    if (local < VENT.idle + VENT.warn + VENT.erupt) return 'erupt';
    return 'fade';
  }

  update(dt, world) {
    this.t += dt;
    if (this.suppress > 0) {
      this.suppress -= dt;
      if (this.suppress <= 0) this.clock = 0;
      this.glow = 0.35;
      return;
    }
    this.clock += dt;
    const ph = this.phase();
    this.glow = ph === 'erupt' ? 1.7 : ph === 'warn' ? 1.0 + Math.sin(this.t * 10) * 0.2 : 0.4;

    if (ph !== 'erupt') return;
    this.tick -= dt;
    if (this.tick > 0) return;
    this.tick = 0.22;

    const p = world.player;
    if (p && p.alive && dist(p.x, p.y, this.x, this.y) < this.r + p.r) {
      if (p.element === 'water') {
        // Tide walks through the flame: douse it, buy a window.
        this.suppress = 1.6;
        this.clock = 0;
        this.glow = 0.2;
        if (world.particles) {
          world.particles.burst(this.x, this.y - 4, { n: 10, color: '#c8e4f0', speed: 42, life: 0.5 });
        }
        return;
      }
      const mul = p.element === 'fire' ? 0.4 : 1;
      hurtPlayer(world, (5 + this.depth * 0.5) * mul, this.x, this.y);
    }

    for (const e of world.enemies) {
      if (e.dead) continue;
      if (dist(e.x, e.y, this.x, this.y) > this.r + e.r) continue;
      hurtEnemy(world, e, 4 + this.depth * 0.6, Math.atan2(e.y - this.y, e.x - this.x), 'fire');
      applyStatus(e, 'burn', 1);
    }
  }

  draw(ctx, time) {
    // Grate and rim.
    pxCircle(ctx, this.x, this.y, this.r, '#160f0d');
    pxRing(ctx, this.x, this.y, this.r, '#4a2c20');
    for (let i = -2; i <= 2; i++) pxRect(ctx, this.x - 8, this.y + i * 4, 16, 1, '#2a1a14');

    const ph = this.phase();
    if (ph === 'warn') {
      const local = this.clock % VENT_TOTAL;
      const k = (local - VENT.idle) / VENT.warn;
      ctx.globalAlpha = 0.25 + k * 0.4;
      pxRing(ctx, this.x, this.y, this.r + 3 + k * 6, '#ff9a3c');
      ctx.globalAlpha = 1;
      for (let i = 0; i < 4; i++) {
        const up = (time * 22 + i * 7 + this.seed * 3) % 20;
        pxRect(ctx, this.x + Math.sin(time * 4 + i * 2 + this.seed) * 6, this.y - 3 - up, 1, 1, '#ffb070');
      }
    } else if (ph === 'erupt') {
      const f = 0.75 + Math.sin(time * 18 + this.seed) * 0.25;
      pxCircle(ctx, this.x, this.y - 2, 10 * f + 2, '#ff5a1f');
      pxCircle(ctx, this.x, this.y - 4, 7 * f + 1, '#ff9a3c');
      pxCircle(ctx, this.x, this.y - 6, 4 * f, '#ffd9a0');
      pxRect(ctx, this.x - 1, this.y - 12 - Math.round(f * 5), 2, 6, '#ffe6a8');
      for (let i = 0; i < 5; i++) {
        const up = (time * 40 + i * 9 + this.seed * 5) % 26;
        pxRect(ctx, this.x + Math.sin(time * 6 + i) * (3 + i), this.y - 8 - up, 1, 2, i % 2 ? '#ffb070' : '#ff7a3c');
      }
    } else if (ph === 'fade') {
      ctx.globalAlpha = 0.5;
      pxCircle(ctx, this.x, this.y - 3, 4, '#8e2f18');
      ctx.globalAlpha = 1;
      for (let i = 0; i < 3; i++) {
        const up = (time * 14 + i * 8) % 16;
        pxRect(ctx, this.x + Math.sin(time * 3 + i) * 5, this.y - 4 - up, 1, 1, '#ff7a3c');
      }
    }
  }
}

// ------------------------------------------------------------------ water pool

const POOL_SOAK = 0.5;

class WaterPool extends Hazard {
  constructor(x, y, rng, depth) {
    super('pool', x, y, rng, depth);
    this.rx = rng.range(28, 46);
    this.ry = this.rx * rng.range(0.48, 0.66);
    this.soakT = 0;
    this.conductT = 0;
    this.bubbles = [0, 1, 2, 3].map(() => ({ x: rng.range(-0.7, 0.7), y: rng.range(-0.5, 0.5), ph: rng.range(0, TAU) }));
  }

  contains(x, y, pad = 0) {
    const dx = (x - this.x) / (this.rx + pad);
    const dy = (y - this.y) / (this.ry + pad);
    return dx * dx + dy * dy <= 1;
  }

  update(dt, world) {
    this.t += dt;
    const p = world.player;
    let charged = false;

    if (p && p.alive && this.contains(p.x, p.y, p.r * 0.4)) {
      if (p.element !== 'water') {
        // Wet floor drags on everyone who is not at home in it.
        const k = Math.exp(-2.6 * dt);
        p.vx *= k;
        p.vy *= k;
      }
      if (p.element === 'lightning') charged = true;
    }

    this.soakT -= dt;
    if (this.soakT <= 0) {
      this.soakT = POOL_SOAK;
      for (const e of world.enemies) {
        if (e.dead || !this.contains(e.x, e.y, e.r * 0.3)) continue;
        applyStatus(e, 'soak', 1);
      }
    }

    for (const e of world.enemies) {
      if (e.dead || !e.statuses) continue;
      if (e.statuses.shock && this.contains(e.x, e.y, e.r * 0.3)) { charged = true; break; }
    }

    this.conductT -= dt;
    if (charged && this.conductT <= 0) {
      this.conductT = 0.8;
      const targets = world.enemies
        .filter((e) => !e.dead && this.contains(e.x, e.y, e.r * 0.3))
        .slice(0, 3);
      for (const e of targets) {
        hurtEnemy(world, e, 4 + this.depth * 0.4, this.seed, 'lightning');
        applyStatus(e, 'shock', 1);
      }
      if (targets.length && world.particles) {
        world.particles.ring(this.x, this.y, '#fff7b0', 8, this.rx * 1.2, 0.22);
      }
    }

    this.glow = 0.5 + Math.sin(this.t * 2 + this.seed) * 0.08 + (charged ? 0.35 : 0);
  }

  draw(ctx, time) {
    pxEllipse(ctx, this.x, this.y, this.rx, this.ry, '#0a1c2a');
    pxEllipse(ctx, this.x, this.y - 1, this.rx - 4, this.ry - 3, '#123a52');
    pxEllipse(ctx, this.x, this.y - 2, this.rx - 11, this.ry - 6, '#1e5a7a');

    for (let i = 0; i < 3; i++) {
      const ph = (time * 0.35 + i / 3 + this.seed * 0.1) % 1;
      ctx.globalAlpha = 0.22 * (1 - ph);
      pxEllipse(ctx, this.x, this.y, (this.rx - 4) * (0.35 + ph * 0.6), 1, '#8fdcff');
      ctx.globalAlpha = 1;
    }

    for (const b of this.bubbles) {
      const up = (time * 8 + b.ph * 6) % 10;
      ctx.globalAlpha = 0.35;
      pxRect(ctx, this.x + b.x * this.rx, this.y + b.y * this.ry - up, 1, 1, '#a8dcff');
      ctx.globalAlpha = 1;
    }

    if (this.glow > 0.7) {
      ctx.globalAlpha = 0.16;
      pxEllipse(ctx, this.x, this.y - 2, this.rx - 8, this.ry - 4, '#fff7b0');
      ctx.globalAlpha = 1;
    }
  }
}

// ------------------------------------------------------------------ wind current

class WindCurrent extends Hazard {
  constructor(x, y, rng, depth) {
    super('gust', x, y, rng, depth);
    this.w = rng.range(76, 124);
    this.h = rng.range(34, 56);
    this.dir = rng.pick([[1, 0], [-1, 0], [0, 1], [0, -1]]);
    this.strength = 108;
  }

  contains(x, y, r = 0) {
    return inRect(x, y, this.x, this.y, this.w, this.h, r);
  }

  update(dt, world) {
    this.t += dt;
    const p = world.player;
    const windEl = p && p.element === 'wind';

    if (p && p.alive && this.contains(p.x, p.y, p.r)) {
      const k = windEl ? 0.3 : 1;
      p.x += this.dir[0] * this.strength * dt * k;
      p.y += this.dir[1] * this.strength * dt * k;
    }

    const ek = windEl ? 1.35 : 1;
    for (const e of world.enemies) {
      if (e.dead || !this.contains(e.x, e.y, e.r)) continue;
      e.x += this.dir[0] * this.strength * 0.8 * dt * ek;
      e.y += this.dir[1] * this.strength * 0.8 * dt * ek;
    }
    this.glow = 0.55 + Math.sin(this.t * 3 + this.seed) * 0.12;
  }

  draw(ctx, time) {
    pxRect(ctx, this.x - this.w / 2, this.y - this.h / 2, this.w, this.h, 'rgba(111,232,192,0.05)');

    const along = this.dir[0] !== 0;
    const span = along ? this.w : this.h;
    const cross = along ? this.h : this.w;
    for (let i = 0; i < 5; i++) {
      const off = ((time * 46 + i * 29 + this.seed * 10) % span) - span / 2;
      const lane = -cross / 2 + 8 + (i * (cross - 16)) / 4;
      ctx.globalAlpha = 0.28 + (i % 2) * 0.12;
      if (along) pxRect(ctx, this.x + off * this.dir[0], this.y + lane, 9, 1, '#6fe8c0');
      else pxRect(ctx, this.x + lane, this.y + off * this.dir[1], 1, 9, '#6fe8c0');
      ctx.globalAlpha = 1;
    }

    // Direction chevron at the downwind edge.
    const ex = this.x + this.dir[0] * (this.w / 2 - 6);
    const ey = this.y + this.dir[1] * (this.h / 2 - 6);
    ctx.globalAlpha = 0.5 + Math.sin(time * 5 + this.seed) * 0.2;
    if (along) {
      pxRect(ctx, ex, ey - 3, 2, 7, '#c8fff0');
      pxRect(ctx, ex + this.dir[0] * 2, ey - 2, 1, 5, '#c8fff0');
    } else {
      pxRect(ctx, ex - 3, ey, 7, 2, '#c8fff0');
      pxRect(ctx, ex - 2, ey + this.dir[1] * 2, 5, 1, '#c8fff0');
    }
    ctx.globalAlpha = 1;
  }
}

// ------------------------------------------------------------------ collapsing floor

const COLLAPSE = { stable: 2.6, warn: 0.9, fall: 0.4, gone: 2.2 };
const COLLAPSE_TOTAL = COLLAPSE.stable + COLLAPSE.warn + COLLAPSE.fall + COLLAPSE.gone;

class CollapseTile extends Hazard {
  constructor(x, y, rng, depth) {
    super('collapse', x, y, rng, depth);
    this.w = 22;
    this.h = 22;
    // Start stable: the first collapse gets its full warning.
    this.clock = rng.range(0, COLLAPSE.stable);
    this.hitCycle = -1;
  }

  local() {
    const local = this.clock % COLLAPSE_TOTAL;
    if (local < COLLAPSE.stable) return { ph: 'stable', k: local / COLLAPSE.stable };
    if (local < COLLAPSE.stable + COLLAPSE.warn) {
      return { ph: 'warn', k: (local - COLLAPSE.stable) / COLLAPSE.warn };
    }
    if (local < COLLAPSE.stable + COLLAPSE.warn + COLLAPSE.fall) {
      return { ph: 'fall', k: (local - COLLAPSE.stable - COLLAPSE.warn) / COLLAPSE.fall };
    }
    return { ph: 'gone', k: (local - COLLAPSE.stable - COLLAPSE.warn - COLLAPSE.fall) / COLLAPSE.gone };
  }

  update(dt, world) {
    this.clock += dt;
    this.t += dt;
    const { ph } = this.local();
    const cyc = Math.floor(this.clock / COLLAPSE_TOTAL);
    this.glow = ph === 'warn' ? 1.1 : ph === 'fall' ? 1.5 : 0.35;

    if (ph !== 'fall' || this.hitCycle === cyc) return;
    this.hitCycle = cyc;

    const p = world.player;
    if (p && p.alive && inRect(p.x, p.y, this.x, this.y, this.w, this.h, p.r)) {
      const mul = p.element === 'earth' ? 0.5 : 1;
      hurtPlayer(world, (9 + this.depth * 0.5) * mul, this.x, this.y);
    }
    for (const e of world.enemies) {
      if (e.dead || !inRect(e.x, e.y, this.x, this.y, this.w, this.h, e.r)) continue;
      hurtEnemy(world, e, 12 + this.depth * 0.7, Math.atan2(this.y - e.y, this.x - e.x), 'earth', { knock: 60 });
    }
    tickFx(world, this.x, this.y, '#d19a4e', 8);
  }

  draw(ctx, time) {
    const { ph, k } = this.local();
    const x = this.x - this.w / 2;
    const y = this.y - this.h / 2;

    if (ph === 'stable') {
      if (k < 0.2) {
        // restore: the hole shrinks away
        const s = 1 - k / 0.2;
        pxRect(ctx, x + this.w * (1 - s) / 2, y + this.h * (1 - s) / 2, this.w * s, this.h * s, '#080608');
      }
      return;
    }

    if (ph === 'warn') {
      pxRect(ctx, x, y, this.w, this.h, '#33271c');
      ctx.globalAlpha = 0.35 + k * 0.45;
      pxRect(ctx, x + 1, y + 1, this.w - 2, this.h - 2, '#4a3a2a');
      const n = 3 + Math.floor(k * 3);
      for (let i = 0; i < n; i++) {
        const cx = x + 3 + ((i * 7 + this.seed * 5) % (this.w - 6));
        const cy = y + 3 + ((i * 11 + this.seed * 3) % (this.h - 6));
        pxRect(ctx, cx, cy, 1, 3, '#d19a4e');
        pxRect(ctx, cx + 1, cy + 1, 2, 1, '#d19a4e');
      }
      ctx.globalAlpha = 1;
      return;
    }

    if (ph === 'fall') {
      pxRect(ctx, x, y, this.w, this.h, '#080608');
      pxRect(ctx, x, y, this.w, 2, '#4a3a2a');
      pxRect(ctx, x, y, 2, this.h, '#3a2c20');
      for (let i = 0; i < 4; i++) {
        const dy = k * (10 + i * 4);
        pxRect(ctx, x + 3 + i * 5, y + 6 + dy, 4, 3, '#2a2018');
      }
      return;
    }

    // gone: a dark pit with a lit rim
    pxRect(ctx, x, y, this.w, this.h, '#080608');
    pxRect(ctx, x, y, this.w, 1, '#3a2c20');
    pxRect(ctx, x, y, 1, this.h, '#3a2c20');
    pxRect(ctx, x + 3, y + this.h - 4, this.w - 6, 1, '#141018');
  }
}

// ------------------------------------------------------------------ spike trap

const SPIKE = { idle: 2.0, warn: 0.55, active: 0.7, retract: 0.25 };
const SPIKE_TOTAL = SPIKE.idle + SPIKE.warn + SPIKE.active + SPIKE.retract;

class SpikeTrap extends Hazard {
  constructor(x, y, rng, depth) {
    super('spikes', x, y, rng, depth);
    this.w = 26;
    this.h = 18;
    // Start idle: the first spike raise gets its full warning.
    this.clock = rng.range(0, SPIKE.idle);
    this.hitCycle = -1;
  }

  local() {
    const local = this.clock % SPIKE_TOTAL;
    if (local < SPIKE.idle) return { ph: 'idle', k: local / SPIKE.idle };
    if (local < SPIKE.idle + SPIKE.warn) return { ph: 'warn', k: (local - SPIKE.idle) / SPIKE.warn };
    if (local < SPIKE.idle + SPIKE.warn + SPIKE.active) {
      return { ph: 'active', k: (local - SPIKE.idle - SPIKE.warn) / SPIKE.active };
    }
    return { ph: 'retract', k: (local - SPIKE.idle - SPIKE.warn - SPIKE.active) / SPIKE.retract };
  }

  update(dt, world) {
    this.clock += dt;
    this.t += dt;
    const { ph } = this.local();
    const cyc = Math.floor(this.clock / SPIKE_TOTAL);
    this.glow = ph === 'active' ? 1.4 : ph === 'warn' ? 1.0 : 0.35;
    if (ph !== 'active' || this.hitCycle === cyc) return;
    this.hitCycle = cyc;

    const p = world.player;
    if (p && p.alive && inRect(p.x, p.y, this.x, this.y, this.w, this.h, p.r)) {
      const mul = p.element === 'earth' ? 0.5 : 1;
      hurtPlayer(world, (8 + this.depth * 0.45) * mul, this.x, this.y);
    }
    for (const e of world.enemies) {
      if (e.dead || !inRect(e.x, e.y, this.x, this.y, this.w, this.h, e.r)) continue;
      hurtEnemy(world, e, 10 + this.depth * 0.6, Math.atan2(e.y - this.y, e.x - this.x), 'earth', { knock: 90 });
    }
    tickFx(world, this.x, this.y, '#c8c0b0', 6);
  }

  draw(ctx, time) {
    const { ph, k } = this.local();
    const x = this.x - this.w / 2;
    const y = this.y - this.h / 2;

    pxRect(ctx, x, y, this.w, this.h, '#2a2620');
    pxRect(ctx, x + 1, y + 1, this.w - 2, this.h - 2, '#3a342a');
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 2; j++) {
        pxRect(ctx, x + 4 + i * 6, y + 5 + j * 8, 2, 2, '#181410');
      }
    }

    if (ph === 'warn') {
      ctx.globalAlpha = 0.3 + k * 0.5;
      pxRect(ctx, x, y, this.w, this.h, '#d19a4e');
      ctx.globalAlpha = 1;
      const blink = Math.sin(time * 24 + this.seed) > 0 ? 1 : 0;
      if (blink) pxRect(ctx, this.x - 1, this.y - 1, 3, 1, '#ffe6a8');
      return;
    }

    let up = 0;
    if (ph === 'active') up = Math.min(1, k * 6);
    else if (ph === 'retract') up = Math.max(0, 1 - k);

    if (up > 0) {
      const hgt = Math.round(6 * up);
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 2; j++) {
          const cx = x + 5 + i * 6;
          const cy = y + 6 + j * 8;
          pxRect(ctx, cx - 1, cy - hgt, 2, hgt, '#c8c0b0');
          pxRect(ctx, cx, cy - hgt, 1, hgt, '#f0e8d8');
        }
      }
    }
  }
}

// ------------------------------------------------------------------ field

function makeHazard(kind, x, y, rng, depth) {
  switch (kind) {
    case 'pool': return new WaterPool(x, y, rng, depth);
    case 'gust': return new WindCurrent(x, y, rng, depth);
    case 'collapse': return new CollapseTile(x, y, rng, depth);
    case 'spikes': return new SpikeTrap(x, y, rng, depth);
    case 'vent':
    default: return new FireVent(x, y, rng, depth);
  }
}

function findSpot(rng, existing) {
  const cx = PLAY.x + PLAY.w / 2;
  const cy = PLAY.y + PLAY.h / 2;
  for (let tries = 0; tries < 40; tries++) {
    const x = rng.range(PLAY.x + 34, PLAY.x + PLAY.w - 34);
    const y = rng.range(PLAY.y + 34, PLAY.y + PLAY.h - 34);
    if (Math.hypot(x - cx, y - cy) < 72) continue; // keep the spawn point clear
    if (existing.every((h) => Math.hypot(x - h.x, y - h.y) > 58)) return { x, y };
  }
  const i = existing.length;
  return { x: PLAY.x + 60 + (i % 4) * 130, y: PLAY.y + 70 + Math.floor(i / 4) * 110 };
}

/**
 * Build the hazard field for a chamber.
 * @param {number} depth
 * @param {object} rng seeded makeRng() instance
 * @param {object} theme a THEMES entry (only `name` is read)
 * @param {{elite?: boolean, count?: number}} [opts]
 */
export function makeHazardField(depth, rng, theme, opts = {}) {
  const pool = THEME_HAZARDS[theme && theme.name] || THEME_HAZARDS.stone;
  const order = shuffle(rng, pool);
  const count = clamp(opts.count ?? (2 + Math.floor(depth / 4) + (opts.elite ? 1 : 0)), 2, 6);
  const hazards = [];
  for (let i = 0; i < count; i++) {
    const kind = order[i % order.length];
    const spot = findSpot(rng, hazards);
    hazards.push(makeHazard(kind, spot.x, spot.y, rng, depth));
  }
  return new HazardField(hazards);
}

/** The list of hazards active in one chamber. */
export class HazardField {
  constructor(hazards = []) {
    this.hazards = hazards;
  }

  get length() { return this.hazards.length; }

  update(dt, world) {
    for (const h of this.hazards) h.update(dt, world);
  }

  draw(ctx, time) {
    for (const h of this.hazards) h.draw(ctx, time);
  }

  byKind(kind) {
    return this.hazards.filter((h) => h.kind === kind);
  }

  /** Light-map anchors; rooms.js adds these to chamber.lights. */
  lightAnchors() {
    return this.hazards.map((h) => ({
      x: h.x, y: h.y, r: 54, hex: h.lightHex, fl: h.seed, hazard: h,
    }));
  }
}
