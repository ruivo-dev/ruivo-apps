// High-level VFX API. Gameplay modules call these helpers by event (a hit, a
// reaction, a death, a cast) and never touch particle internals. Every effect
// goes through one accent budget so a crowd fight cannot flood the screen.
//
// Integration is call-site only: this module never mutates gameplay state
// except an optional hit-freeze (`opts.freeze`) and the single-slot
// `world.burst` light. See docs/primal-rift/vfx.md for the wiring table.

import { ELEMENTS } from './elements.js';

// Accent budget: a token bucket refilled by the world clock, plus a hard cap
// on how many accents may start inside one short window. Tuned so a normal
// three-enemy scuffle always reads, while a 20-kill chain degrades gracefully.
const BUDGET = {
  max: 14,       // stored tokens
  regen: 34,     // tokens per second
  window: 0.22,  // seconds in the concurrency window
  cap: 7,        // accents allowed inside one window
};

const PITCH = { fire: 0, water: 0.15, earth: -0.2, wind: 0.25, lightning: 0.3, void: -0.1 };

const REACTION_COLOR = {
  conduct: '#fff7b0',
  firestorm: '#ff9a3c',
  mud: '#9a7a4a',
  detonate: '#c07aff',
};

// ---------------------------------------------------------------- internals

function elOf(element) {
  return ELEMENTS[element] || ELEMENTS.fire;
}

function state(world) {
  if (!world.__vfx) {
    world.__vfx = { tokens: BUDGET.max, last: 0, accents: [], seq: 0, throttle: new Map() };
  }
  return world.__vfx;
}

function clockOf(world, s) {
  if (typeof world.clock === 'number') return world.clock;
  if (typeof world.time === 'number') return world.time;
  s.seq += 1 / 60;
  return s.seq;
}

// Reserve budget for one accent. Returns false when the screen is already
// saturated; callers then fall back to a two-pixel whisper or skip entirely.
function take(world, cost = 1, opts = {}) {
  const s = state(world);
  const t = clockOf(world, s);
  const dt = Math.max(0, t - s.last);
  s.tokens = Math.min(BUDGET.max, s.tokens + dt * BUDGET.regen);
  s.last = t;
  s.accents = s.accents.filter((x) => t - x < BUDGET.window);
  if (!opts.force && (s.tokens < cost || s.accents.length >= BUDGET.cap)) return false;
  s.tokens = Math.max(0, s.tokens - cost);
  s.accents.push(t);
  return true;
}

// Per-target cooldown: many hits on one body in one frame still read as one.
function throttle(world, key, dur = 0.06) {
  const s = state(world);
  const t = clockOf(world, s);
  const last = s.throttle.get(key);
  if (last != null && t - last < dur) return false;
  s.throttle.set(key, t);
  if (s.throttle.size > 96) {
    for (const [k, v] of s.throttle) if (t - v > 3) s.throttle.delete(k);
  }
  return true;
}

function light(world, x, y, color, r, t = 0.14) {
  const cur = world.burst;
  if (cur && cur.t > t) return;
  world.burst = { t, x, y, color, r };
}

function sound(world, name, pitch = 0) {
  if (world.audio && typeof world.audio.play === 'function') world.audio.play(name, pitch);
}

function freeze(world, t) {
  if (!t) return;
  world.hitstop = Math.max(world.hitstop || 0, t);
}

// ---------------------------------------------------------------- public API

/** Impact accent for any damaging hit. */
function hit(world, x, y, element, opts = {}) {
  const P = world.particles;
  if (!P) return;
  if (opts.target && !throttle(world, opts.target, opts.throttle ?? 0.06)) return;
  const el = elOf(element);
  const big = !!(opts.heavy || opts.crit);
  const dir = opts.dir ?? 0;

  if (!take(world, big ? 2 : 1, { force: opts.force })) {
    P.burst(x, y, { n: 2, color: el.light, speed: 26, life: 0.16, hot: true });
    return;
  }

  P.burst(x, y, {
    n: big ? 8 : 4, color: el.light, speed: big ? 80 : 50,
    life: big ? 0.34 : 0.22, angle: dir, spread: opts.spread ?? 1.2, hot: true,
  });
  P.burst(x, y, {
    n: big ? 5 : 3, color: el.color, speed: big ? 55 : 36,
    life: big ? 0.42 : 0.28, angle: dir, spread: opts.spread ?? 1.4, drag: 3,
  });
  P.ring(x, y, el.light, big ? 10 : 6, big ? 70 : 42, big ? 0.3 : 0.2);

  switch (el.key) {
    case 'fire':
      P.embers(x, y, big ? 7 : 4, { color: el.light, speed: 38 });
      P.flames(x, y, big ? 2 : 1, { spread: 5 });
      break;
    case 'water':
      P.splash(x, y, big ? 8 : 5, { color: el.light, speed: 50 });
      break;
    case 'earth':
      P.debris(x, y, big ? 7 : 4, { color: el.color });
      P.shards(x, y, big ? 4 : 2, { color: el.light });
      break;
    case 'wind':
      P.wisps(x, y, big ? 6 : 3, { color: el.light });
      break;
    case 'lightning':
      P.chain(x, y, x + Math.cos(dir) * 12, y + Math.sin(dir) * 12,
        { color: '#fff7b0', forks: big ? 3 : 1 });
      break;
    case 'void':
      P.voidMotes(x, y, big ? 7 : 4, { color: el.light });
      break;
    default: break;
  }

  light(world, x, y, el.color, big ? 34 : 20, big ? 0.2 : 0.14);
  if (opts.sound !== false) sound(world, opts.crit ? 'crit' : 'hit', PITCH[el.key] ?? 0);
  freeze(world, opts.freeze);
}

/** Weapon wake plus its leading sparks, in the weapon's element. */
function slash(world, x, y, dir, element, opts = {}) {
  const P = world.particles;
  if (!P) return;
  const el = elOf(element);
  if (!take(world, 1, { force: opts.force })) {
    P.burst(x, y, { n: 2, color: el.light, speed: 30, life: 0.14, angle: dir, spread: 0.8, hot: true });
    return;
  }
  const arc = opts.arc ?? 1.7;
  P.slash(x, y, dir, opts.r ?? 20, -arc / 2, arc / 2, {
    color: el.light, edge: el.color, w: opts.w ?? 2, life: opts.life ?? 0.16,
  });
  P.burst(x + Math.cos(dir) * 8, y + Math.sin(dir) * 8, {
    n: opts.n ?? 4, color: el.color, speed: 55, life: 0.2, angle: dir, spread: 1.1, hot: true,
  });
  if (opts.sound !== false) sound(world, 'swing', PITCH[el.key] ?? 0);
}

/** Signature reaction effects. `name` is a key or a reaction object. */
function reaction(world, name, x, y, opts = {}) {
  const P = world.particles;
  if (!P) return;
  const key = typeof name === 'string' ? name : name && name.key;
  const color = opts.color || (name && name.color) || REACTION_COLOR[key] || '#ffffff';

  if (!take(world, opts.big ? 4 : 3, { force: opts.force })) {
    P.burst(x, y, { n: 3, color, speed: 34, life: 0.2, hot: true });
    return;
  }

  switch (key) {
    case 'conduct': {
      // Branching arcs: real forks, a white core and a violet-blue halo.
      const targets = opts.targets || [];
      if (targets.length) {
        let fx = x, fy = y;
        for (const t of targets.slice(0, 3)) {
          P.chain(fx, fy, t.x, t.y, { color: '#fff7b0', forks: 3, life: 0.22, jitter: 3 });
          P.chain(fx, fy, t.x, t.y, { color: '#8f9cff', forks: 1, life: 0.26, jitter: 5, hot: true });
          fx = t.x; fy = t.y;
        }
      } else {
        for (let i = 0; i < 4; i++) {
          const a = P.rand() * Math.PI * 2;
          const L = 10 + P.rand() * 18;
          P.chain(x, y, x + Math.cos(a) * L, y + Math.sin(a) * L,
            { color: '#fff7b0', forks: 2, life: 0.2 });
        }
      }
      P.ring(x, y, '#fff7b0', 14, 90, 0.35);
      P.burst(x, y, { n: 8, color: '#fffbe0', speed: 90, life: 0.3, hot: true });
      light(world, x, y, '#fff7b0', 38, 0.2);
      break;
    }
    case 'firestorm': {
      // Rising flames and a low heat wave.
      P.flames(x, y, 10, { spread: 14, rise: 42, life: 0.65 });
      P.embers(x, y, 10, { color: '#ffb070', speed: 55, spread: 10 });
      P.shockwave(x, y, '#ff9a3c', { r0: 2, r1: 26, life: 0.35, flat: 0.55 });
      P.smoke(x, y - 6, 3, '#5a2a1a');
      light(world, x, y, '#ff9a3c', 44, 0.22);
      break;
    }
    case 'mud': {
      // Heavy, wet splash that falls instead of rising.
      P.mud(x, y, 10, { color: '#6a4a2a', speed: 48 });
      P.splash(x, y, 6, { color: '#9a7a4a', speed: 36 });
      P.shockwave(x, y, '#9a7a4a', { r0: 2, r1: 18, life: 0.4, flat: 0.5, hot: false });
      P.debris(x, y, 4, { color: '#4a3320', speed: 32 });
      break;
    }
    case 'detonate': {
      // Void implosion: motes fall inward, then a purple snap.
      const n = 10;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + P.rand() * 0.3;
        const r = 14 + P.rand() * 10;
        P.spawn({
          kind: 'voidmote', x: x + Math.cos(a) * r, y: y + Math.sin(a) * r,
          vx: -Math.cos(a) * r * 3.2, vy: -Math.sin(a) * r * 3.2,
          life: 0.22, color: i % 3 ? '#c07aff' : '#ecc8ff', hot: true, drag: 0.6,
        });
      }
      P.shockwave(x, y, '#c07aff', { r0: 24, r1: 3, life: 0.25 });
      P.burst(x, y, { n: 6, color: '#ecc8ff', speed: 30, life: 0.25, hot: true });
      light(world, x, y, '#c07aff', 32, 0.2);
      break;
    }
    default: {
      P.ring(x, y, color, 10, 60, 0.3);
      P.burst(x, y, { n: 6, color, speed: 60, life: 0.3, hot: true });
      light(world, x, y, color, 28, 0.16);
    }
  }

  if (opts.sound !== false) sound(world, 'reaction', 0.1);
  freeze(world, opts.freeze);
}

/**
 * Death burst matched to the monster's silhouette and size:
 * imp/wisp pop, brute/sentinel shatter, shade dissolve, boss detonation.
 */
function death(world, enemy, opts = {}) {
  const P = world.particles;
  if (!P || !enemy) return;
  const def = enemy.def || {};
  const body = def.color || '#c8452f';
  const accent = def.accent || '#ff9a5e';
  const r = enemy.r || 6;
  const type = enemy.type || 'imp';
  const elite = !!enemy.elite;
  const boss = !!(enemy.isBoss || enemy.phaseDef || enemy.data || (enemy.maxHp || 0) > 280);
  const x = enemy.x, y = enemy.y;

  if (!take(world, boss ? 5 : elite ? 3 : type === 'shade' ? 2 : 1, { force: boss || opts.force })) {
    P.burst(x, y, { n: 3, color: accent, speed: 40, life: 0.25, hot: true });
    return;
  }

  if (boss) {
    P.burst(x, y, { n: 32, color: accent, speed: 150, life: 1.0, hot: true });
    P.burst(x, y, { n: 20, color: body, speed: 95, life: 1.2 });
    P.shockwave(x, y, '#ffffff', { r0: 3, r1: 58, life: 0.7, flat: 0.9 });
    P.shockwave(x, y, accent, { r0: 2, r1: 40, life: 0.55, flat: 0.8 });
    P.ring(x, y, '#ffffff', 30, 240, 0.8);
    P.voidMotes(x, y, 18, { color: '#e0c8ff', speed: 60, life: 1.2 });
    P.dissolve(x, y, '#e0c8ff', 20, { spread: 26, rise: 30, life: 1.4 });
    light(world, x, y, '#e0c8ff', 80, 0.22);
  } else if (type === 'shade') {
    // Shades come apart: pixels lift off and the silhouette dissolves.
    P.dissolve(x, y, accent, 16, { spread: 16, rise: 22, life: 0.9 });
    P.voidMotes(x, y, 8, { color: '#c8a0ff', speed: 26 });
    P.shockwave(x, y, '#b38ad8', { r0: 2, r1: 14, life: 0.35, flat: 0.7 });
    P.burst(x, y, { n: 5, color: body, speed: 35, life: 0.5 });
    light(world, x, y, '#b38ad8', 22, 0.12);
  } else if (r >= 10 || type === 'brute' || type === 'sentinel' || type === 'charger') {
    // Big bodies shatter into stone and plate.
    P.debris(x, y, 12, { color: body, speed: 70 });
    P.shards(x, y, 8, { color: accent, speed: 85 });
    P.ring(x, y, accent, 16, 90, 0.45);
    P.burst(x, y, { n: 10, color: accent, speed: 70, life: 0.55, hot: true });
    P.smoke(x, y, 4, '#3a2a24');
    P.shockwave(x, y, accent, { r0: 2, r1: 22, life: 0.4, flat: 0.6 });
    light(world, x, y, accent, 34, 0.16);
  } else {
    // Small pop: imp, wisp, spore.
    P.burst(x, y, { n: 8, color: accent, speed: 60, life: 0.4, hot: true });
    P.embers(x, y, 3, { color: accent, speed: 24 });
    P.dissolve(x, y, body, 5, { spread: 8, rise: 12, life: 0.5 });
    P.ring(x, y, accent, 8, 46, 0.28);
    light(world, x, y, accent, 18, 0.1);
  }

  if (elite) {
    P.ring(x, y, accent, 14, 70, 0.45);
    P.burst(x, y, { n: 8, color: accent, speed: 80, life: 0.5, hot: true });
    P.shards(x, y, 5, { color: '#ffffff', speed: 60 });
  }

  if (opts.sound) sound(world, 'die', boss ? -0.3 : 0);
}

/** Cast wind-up and release, in the caster's element. */
function cast(world, element, x, y, dir = 0, opts = {}) {
  const P = world.particles;
  if (!P) return;
  const el = elOf(element);
  if (!take(world, 2, { force: opts.force })) {
    P.burst(x, y, { n: 2, color: el.light, speed: 30, life: 0.16, angle: dir, spread: 0.8, hot: true });
    return;
  }

  const hx = x + Math.cos(dir) * 8;
  const hy = y + Math.sin(dir) * 8;
  P.ring(x, y, el.light, 8, 50, 0.22);
  P.slash(hx, hy, dir, 16, -0.5, 0.5, { color: el.light, edge: el.color, w: 2, life: 0.2 });
  P.burst(hx, hy, { n: 6, color: el.light, speed: 50, life: 0.3, angle: dir, spread: 0.9, hot: true });

  switch (el.key) {
    case 'fire': P.flames(hx, hy, 3, { spread: 5 }); break;
    case 'water': P.splash(hx, hy, 5, { color: el.light, angle: dir, spread: 1.2 }); break;
    case 'earth': P.debris(hx, hy, 4, { color: el.color, angle: dir, spread: 1.2 }); break;
    case 'wind': P.wisps(hx, hy, 4, { color: el.light, angle: dir, spread: 1.2 }); break;
    case 'lightning':
      P.chain(x, y, hx, hy, { color: '#fff7b0', forks: 2 });
      break;
    case 'void': P.voidMotes(hx, hy, 5, { color: el.light }); break;
    default: break;
  }

  light(world, hx, hy, el.color, 30, 0.18);
  if (opts.sound !== false) sound(world, 'cast', PITCH[el.key] ?? 0);
}

/** Dash afterimages and the element-tinted kick-off ring. */
function dash(world, player, opts = {}) {
  if (!player) return;
  const P = world.particles;
  if (!P) return;
  const el = elOf(player.element);
  if (!take(world, 1, { force: opts.force })) return;

  const dx = (player.dash && player.dash.dx) || Math.cos(player.dirAngle || 0);
  const dy = (player.dash && player.dash.dy) || Math.sin(player.dirAngle || 0);
  const len = Math.hypot(dx, dy) || 1;
  const ax = dx / len, ay = dy / len;

  for (let i = 1; i <= 3; i++) {
    P.spawn({
      kind: 'streak', x: player.x - ax * i * 5, y: player.y - ay * i * 5,
      vx: -ax * 30, vy: -ay * 30, life: 0.16 + i * 0.03,
      color: i % 2 ? el.color : el.light, size: 3, hot: true,
    });
  }
  P.ring(player.x, player.y, el.light, 8, 55, 0.22, { flat: 0.7 });
  P.wisps(player.x, player.y, 3, { color: el.light, angle: Math.atan2(-ay, -ax), spread: 1.4 });
  light(world, player.x, player.y, el.color, 26, 0.14);
  if (opts.sound !== false) sound(world, 'dash');
}

/** Big center-screen announcement without touching hud.js. */
function levelBanner(world, text, opts = {}) {
  const p = world.player || { x: 320, y: 180 };
  const color = opts.color || '#ffe28a';
  if (typeof world.addText === 'function') {
    world.addText(p.x, p.y - 46, text, color, opts.size || 8);
    if (opts.sub) world.addText(p.x, p.y - 34, opts.sub, opts.subColor || '#ffd9a0', 5);
  }
  const P = world.particles;
  if (P && take(world, 2, { force: true })) {
    P.shockwave(p.x, p.y, color, { r0: 3, r1: 34, life: 0.5, flat: 0.4 });
    P.embers(p.x, p.y, 10, { color, speed: 40 });
    light(world, p.x, p.y, color, 36, 0.22);
  }
  if (opts.sound !== false) sound(world, 'evolve');
}

/** Cheap per-tick status accent (burn, shock, soak), throttled per body. */
function statusTick(world, target, kind, opts = {}) {
  if (!target) return;
  const P = world.particles;
  if (!P) return;
  if (!throttle(world, target, opts.throttle ?? 0.12)) return;
  if (!take(world, 1)) return;
  const colors = { burn: '#ff7a3c', shock: '#ffe66d', soak: '#3aa0ff', mark: '#c07aff', gust: '#6fe8c0', quake: '#b98a4a' };
  const color = colors[kind] || '#ffffff';
  if (kind === 'burn') P.embers(target.x, target.y - 2, 2, { color, speed: 16, spread: 5 });
  else if (kind === 'shock') P.chain(target.x - 4, target.y - 3, target.x + 4, target.y + 2, { color, forks: 1, life: 0.1 });
  else if (kind === 'soak') P.splash(target.x, target.y, 2, { color, speed: 18 });
  else if (kind === 'mark') P.voidMotes(target.x, target.y, 2, { color, speed: 12 });
  else P.burst(target.x, target.y, { n: 2, color, speed: 18, life: 0.2, hot: true });
}

/** Standalone ground ring for slams, boss phases and door pings. */
function shockwave(world, x, y, element, r = 24, opts = {}) {
  const P = world.particles;
  if (!P) return;
  const el = elOf(element);
  if (!take(world, 1, { force: opts.force })) return;
  P.shockwave(x, y, opts.color || el.light, { r0: opts.r0 ?? 2, r1: r, life: opts.life ?? 0.35, flat: opts.flat ?? 0.7 });
  P.ring(x, y, el.color, Math.min(18, Math.max(6, Math.round(r / 2))), r * 2, 0.3);
  light(world, x, y, el.color, r * 1.6, 0.16);
}

/** Warm pickup/accent for heals and rest rewards. */
function heal(world, x, y, opts = {}) {
  const P = world.particles;
  if (!P) return;
  if (!take(world, 1, { force: opts.force })) return;
  const color = opts.color || '#ffd9a0';
  P.embers(x, y, 8, { color, speed: 22, rise: 26 });
  P.shockwave(x, y, color, { r0: 2, r1: 16, life: 0.4, flat: 0.6 });
  light(world, x, y, color, 24, 0.14);
  if (opts.sound !== false) sound(world, 'pick');
}

/** Clear the budget bookkeeping between runs (call from newRun). */
function reset(world) {
  if (world) delete world.__vfx;
}

export const vfx = {
  hit, slash, reaction, death, cast, dash, levelBanner, statusTick, shockwave, heal, reset,
  budget: BUDGET,
};

export { hit, slash, reaction, death, cast, dash, levelBanner, statusTick, shockwave, heal, reset };
