// Boss registry and the shared boss state machine.
//
// Every boss is data in BOSSES; Boss is the one state machine that reads it.
// Concrete bosses either use Boss directly (generic attacks from the attack
// table) or extend it in boss.js and register themselves with
// registerBossImpl(id, Ctor), so makeBoss() can build the right class without
// this module importing boss.js (which would be a cycle).
//
// Interface (kept identical to the original Warden so main.js/hud.js do not
// change): constructor(x, y, depth), update(dt, world), hurt(dmg, ang, world,
// opts), die(world, ang), draw(ctx, time), and the fields type, name, x, y, r,
// hp, maxHp, phase, dead, poise, statuses.
//
// Determinism: gameplay rolls use world.rng (or the seeded rng handed to the
// constructor), never Math.random. Purely visual jitter uses vnoise(), a hash
// of the boss's deterministic seed, so it never consumes the gameplay stream.

import { pxCircle, pxRing, pxLine, pxDiamond, pxRect, shadow } from './art.js';
import { clamp, dist, angleTo, angDiff, makeRng } from './rng.js';

// ---------------------------------------------------------------- registry

export const BOSS_ORDER = [
  'cinder_colossus',
  'tidebound_leviathan',
  'rift_warden',
  'tempest_sovereign',
  'hollow_sovereign',
];

// One entry per boss. `hp` is a number (or a function of depth) and
// `hpPerDepth` is added on top of it. Phases are ordered from full health to
// zero and each `to` is the threshold where the next phase begins; the last
// phase ends at 0. Attacks carry the timing contract:
//   wind    seconds of telegraph before the blow
//   act     seconds the blow is active (the old Warden `dur`)
//   recover seconds of punish window after it
//   dmg     base damage, plus dmgPerDepth * depth
//   range   reach in px for arc/line attacks (radius for aoe)
//   kind    aoe | arc | shot | dash | beam | summon | pull | hazard
export const BOSSES = {
  cinder_colossus: {
    id: 'cinder_colossus',
    type: 'cinder',
    name: 'CINDER COLOSSUS',
    epithet: 'The Molten Warden of the First Gate',
    stratum: 1,
    depth: 4,
    biome: 'cinder',
    element: 'fire',
    secondary: 'earth',
    hp: 620,
    radius: 22,
    poise: 120,
    poiseRegen: 6,
    speed: 26,
    contact: 0,
    phases: [
      {
        id: 'forge', name: 'FORGE', from: 1.0, to: 0.66, color: '#ff7a3c', glow: '#ffd9a0',
        windMul: 1, attacks: ['hammerfall', 'sweep', 'ember_volley'],
      },
      {
        id: 'bellows', name: 'BELLOWS', from: 0.66, to: 0.33, color: '#ffb070', glow: '#fff0c8',
        windMul: 0.9, attacks: ['hammerfall', 'sweep', 'ember_volley', 'charge'],
      },
      {
        id: 'meltdown', name: 'MELTDOWN', from: 0.33, to: 0, color: '#ff5a1f', glow: '#fff7b0',
        windMul: 0.8, attacks: ['hammerfall', 'sweep', 'charge', 'ember_volley'],
      },
    ],
    attacks: {
      hammerfall: { kind: 'aoe', wind: 0.90, act: 0.18, recover: 0.85, dmg: 24, radius: 64, range: 64, element: 'earth', tell: 'ring2', tellColor: '#ffd9a0' },
      sweep: { kind: 'arc', wind: 0.70, act: 0.16, recover: 0.60, dmg: 18, arc: 2.4, range: 46, element: 'fire', tell: 'sweep' },
      ember_volley: { kind: 'shot', wind: 0.80, act: 0.10, recover: 0.70, dmg: 8, count: 8, speed: 120, element: 'fire', tell: 'core' },
      charge: { kind: 'dash', wind: 0.85, act: 0.50, recover: 1.00, dmg: 20, speed: 240, range: 170, element: 'fire', tell: 'line', tellLen: 170, tellWidth: 5 },
    },
    mechanics: {
      vents: {
        count: 4, cycle: 6.0, glow: 0.6, erupt: 1.2, fade: 0.6, offset: 1.5,
        radius: 26, dmg: 12, bossDmg: 60, stagger: 2.0,
        points: [[180, 120], [460, 120], [180, 240], [460, 240]],
      },
      overload: { at: 0.10, duration: 6.0, nodes: 3, nodeHp: 30, ring: 40, failDmg: 45, failHealTo: 0.20 },
    },
    telegraph: { color: '#ffd9a0', glow: '#ff7a3c' },
    reward: { embers: 25, firstClear: 25, evolution: true },
    visual: { color: '#b04a2a', accent: '#ffb070', xp: 12, knock: 0 },
    variants: [
      { id: 'reforged', name: 'CINDER COLOSSUS, REFORGED', loop: 1, mods: ['vents_plus', 'overload_hard', 'fire_trail'] },
    ],
  },

  tidebound_leviathan: {
    id: 'tidebound_leviathan',
    type: 'leviathan',
    name: 'TIDEBOUND LEVIATHAN',
    epithet: 'The Drowned King Who Circles',
    stratum: 2,
    depth: 8,
    biome: 'drowned',
    element: 'water',
    secondary: 'void',
    hp: 900,
    radius: 18,
    poise: 160,
    poiseRegen: 5,
    speed: 70,
    contact: 12,
    phases: [
      {
        id: 'undertow', name: 'UNDERTOW', from: 1.0, to: 0.70, color: '#3a8ab0', glow: '#8fdcff',
        windMul: 1, attacks: ['tail_sweep', 'water_volley', 'undertow'],
      },
      {
        id: 'deluge', name: 'DELUGE', from: 0.70, to: 0.35, color: '#2e7aa0', glow: '#b8f0ff',
        windMul: 0.95, attacks: ['tail_sweep', 'water_volley', 'eruption', 'undertow'],
      },
      {
        id: 'maelstrom', name: 'MAELSTROM', from: 0.35, to: 0, color: '#1e5a80', glow: '#e0ffff',
        windMul: 0.85, attacks: ['tail_sweep', 'eruption', 'spout', 'water_volley'],
      },
    ],
    attacks: {
      tail_sweep: { kind: 'arc', wind: 0.80, act: 0.20, recover: 0.70, dmg: 24, arc: 2.8, range: 60, element: 'water', tell: 'sweep' },
      water_volley: { kind: 'shot', wind: 0.75, act: 0.10, recover: 0.60, dmg: 12, count: 6, speed: 140, element: 'water', tell: 'core' },
      undertow: { kind: 'pull', wind: 0.80, act: 1.50, recover: 0.50, dmg: 0, range: 90, pull: 90, element: 'water', tell: 'ring' },
      eruption: { kind: 'aoe', wind: 0.90, act: 0.20, recover: 0.80, dmg: 28, radius: 45, range: 45, element: 'water', tell: 'ring' },
      spout: { kind: 'hazard', wind: 0, act: 0, recover: 0, dmg: 18, radius: 12, range: 12, element: 'water', tell: 'ring' },
    },
    mechanics: { flood: true, islands: 3, spouts: 4 },
    telegraph: { color: '#8fdcff', glow: '#3a8ab0' },
    reward: { embers: 25, firstClear: 25, evolution: false, rareBoon: true },
    visual: { color: '#2a6a8a', accent: '#8fdcff', xp: 14, knock: 0 },
    variants: [
      { id: 'drowned_king', name: 'LEVIATHAN, DROWNED KING', loop: 1, mods: ['spouts_plus', 'flood_permanent', 'pool_eruption'] },
    ],
  },

  rift_warden: {
    id: 'rift_warden',
    type: 'warden',
    name: 'RIFT WARDEN',
    epithet: 'The Constant of the Descent',
    stratum: 3,
    depth: 12,
    biome: 'stone',
    element: 'earth',
    secondary: 'void',
    hp: 380,
    hpPerDepth: 60,
    radius: 20,
    poise: 140,
    poiseRegen: 4,
    speed: 24,
    contact: 0,
    startCd: 1.4,
    phaseDur: 0.8,
    staggerDur: 0.7,
    phases: [
      {
        id: 'stone', name: 'STONE', from: 1.0, to: 0.66, color: '#b98a4a', glow: '#ffcf6d',
        windMul: 1, attacks: ['slam', 'volley'],
      },
      {
        id: 'storm', name: 'STORM', from: 0.66, to: 0.33, color: '#3aa0ff', glow: '#8fdcff',
        windMul: 1, attacks: ['charge', 'beam', 'volley'],
      },
      {
        id: 'frenzy', name: 'FRENZY', from: 0.33, to: 0, color: '#c07aff', glow: '#ecc8ff',
        windMul: 0.8, recover: 0.5, attacks: ['slam', 'beam', 'volley', 'charge', 'summon'],
      },
    ],
    attacks: {
      slam: { kind: 'aoe', wind: 0.9, act: 0.5, recover: 0.8, dmg: 26, dmgPerDepth: 2, radius: 64, range: 64, element: 'earth', tell: 'ring2', tellColor: '#ffcf6d' },
      volley: { kind: 'shot', wind: 0.7, act: 0.45, recover: 0.8, dmg: 9, dmgPerDepth: 1, count: [8, 12, 12], speed: 95, element: 'void', tell: 'ring', tellColor: 'glow' },
      charge: { kind: 'dash', wind: 0.75, act: 0.42, recover: 0.8, dmg: 20, dmgPerDepth: 2, speed: 260, range: 170, element: 'earth', tell: 'line', tellColor: '#8fdcff', tellLen: 170, tellWidth: 5 },
      beam: { kind: 'beam', wind: 1.05, act: 0.5, recover: 0.8, dmg: 24, dmgPerDepth: 2, range: 300, element: 'void', tell: 'line', tellColor: '#fff7b0', tellLen: 300, tellWidth: 2 },
      summon: { kind: 'summon', wind: 0.8, act: 0.6, recover: 0.8, dmg: 0, count: [1, 1, 2], element: 'void', tell: 'ring', tellColor: 'glow' },
    },
    telegraph: { color: '#e0c8ff', glow: '#8fdcff' },
    reward: { embers: 25, firstClear: 25, evolution: true },
    visual: { color: '#7a6a9a', accent: '#e0c8ff', xp: 12, knock: 0 },
    variants: [
      { id: 'ascendant', name: 'RIFT WARDEN ASCENDANT', loop: 1, mods: ['unbroken', 'twin_gate', 'fracture'] },
    ],
  },

  tempest_sovereign: {
    id: 'tempest_sovereign',
    type: 'tempest',
    name: 'TEMPEST SOVEREIGN',
    epithet: "Crowned in the Storm's Eye",
    stratum: 4,
    depth: 16,
    biome: 'storm',
    element: 'wind',
    secondary: 'lightning',
    hp: 1300,
    radius: 16,
    poise: 100,
    poiseRegen: 7,
    speed: 90,
    contact: 10,
    phases: [
      {
        id: 'gale', name: 'GALE', from: 1.0, to: 0.70, color: '#50d0a0', glow: '#c8fff0',
        windMul: 1, attacks: ['gust_cone', 'feather_volley'],
      },
      {
        id: 'thunderhead', name: 'THUNDERHEAD', from: 0.70, to: 0.35, color: '#c0b040', glow: '#fffbe0',
        windMul: 0.95, attacks: ['rod_strike', 'feather_volley', 'gust_cone'],
      },
      {
        id: 'the_eye', name: 'THE EYE', from: 0.35, to: 0, color: '#fffbe0', glow: '#ffffff',
        windMul: 0.8, attacks: ['dive', 'gust_cone', 'feather_volley'],
      },
    ],
    attacks: {
      gust_cone: { kind: 'arc', wind: 0.70, act: 0.18, recover: 0.55, dmg: 20, arc: 1.8, range: 110, knock: 220, element: 'wind', tell: 'sweep' },
      feather_volley: { kind: 'shot', wind: 0.80, act: 0.10, recover: 0.65, dmg: 10, count: 10, speed: 160, element: 'wind', tell: 'core' },
      dive: { kind: 'dash', wind: 0.90, act: 0.30, recover: 0.90, dmg: 32, speed: 300, range: 200, element: 'lightning', tell: 'line', tellLen: 200, tellWidth: 4 },
      rod_strike: { kind: 'aoe', wind: 0.90, act: 0.10, recover: 0.40, dmg: 30, radius: 36, range: 36, element: 'lightning', tell: 'ring' },
    },
    mechanics: { rods: 3, eyeRadius: 90, windPush: 60 },
    telegraph: { color: '#fffbe0', glow: '#c0b040' },
    reward: { embers: 25, firstClear: 25, evolution: false, epicBoon: true },
    visual: { color: '#8a8a4a', accent: '#fffbe0', xp: 16, knock: 0 },
    variants: [
      { id: 'storms_crown', name: "TEMPEST, STORM'S CROWN", loop: 1, mods: ['rods_plus', 'moving_eye', 'dive_shock'] },
    ],
  },

  hollow_sovereign: {
    id: 'hollow_sovereign',
    type: 'hollow',
    name: 'HOLLOW SOVEREIGN',
    epithet: 'The Throne That Remembers',
    stratum: 5,
    depth: 20,
    biome: 'hollow',
    element: 'void',
    secondary: 'void',
    hp: 2200,
    radius: 20,
    poise: 200,
    poiseRegen: 5,
    speed: 34,
    contact: 0,
    final: true,
    phases: [
      {
        id: 'mirror', name: 'MIRROR', from: 1.0, to: 0.75, color: '#8a5ac0', glow: '#ecc8ff',
        windMul: 1, attacks: ['mark_pulse', 'shadow_lash'],
      },
      {
        id: 'eclipse', name: 'ECLIPSE', from: 0.75, to: 0.50, color: '#5a3a90', glow: '#c8a0ff',
        windMul: 0.95, attacks: ['mark_pulse', 'shadow_lash', 'void_orb'],
      },
      {
        id: 'echoes', name: 'ECHOES', from: 0.50, to: 0.25, color: '#402a70', glow: '#b080ff',
        windMul: 0.9, attacks: ['mark_pulse', 'void_orb'],
      },
      {
        id: 'hollow', name: 'HOLLOW', from: 0.25, to: 0, color: '#241840', glow: '#e0c0ff',
        windMul: 0.8, attacks: ['rift_collapse', 'floor_collapse', 'mark_detonate', 'void_orb'],
      },
    ],
    attacks: {
      mark_pulse: { kind: 'aoe', wind: 0.60, act: 0.10, recover: 0.40, dmg: 0, radius: 60, range: 60, element: 'void', tell: 'ring' },
      shadow_lash: { kind: 'arc', wind: 0.60, act: 0.12, recover: 0.50, dmg: 18, arc: 2.0, range: 48, element: 'void', tell: 'sweep' },
      void_orb: { kind: 'shot', wind: 0.90, act: 0.10, recover: 0.60, dmg: 24, count: 1, speed: 110, element: 'void', tell: 'core' },
      rift_collapse: { kind: 'aoe', wind: 0.90, act: 0.10, recover: 0.50, dmg: 35, radius: 70, range: 70, element: 'void', tell: 'ring' },
      floor_collapse: { kind: 'aoe', wind: 0.50, act: 0.10, recover: 0.40, dmg: 20, radius: 90, range: 90, element: 'earth', tell: 'ring' },
      mark_detonate: { kind: 'aoe', wind: 0.40, act: 0.10, recover: 0.30, dmg: 15, radius: 110, range: 110, element: 'void', tell: 'ring' },
    },
    mechanics: { floorCollapse: true, marks: true, echoes: 2 },
    telegraph: { color: '#ecc8ff', glow: '#8a5ac0' },
    reward: { embers: 25, firstClear: 100, evolution: false, victory: true },
    visual: { color: '#4a3568', accent: '#ecc8ff', xp: 24, knock: 0 },
    variants: [
      { id: 'hollow_echo', name: 'HOLLOW ECHO', loop: 1, mods: ['collapse_minus', 'echo_plus'] },
    ],
  },
};

export function bossById(id) { return BOSSES[id] || null; }

export function bossForDepth(depth) {
  return BOSS_ORDER.find((id) => BOSSES[id].depth === depth) || null;
}

export function bossVariant(id, loop = 1) {
  const list = ((BOSSES[id] && BOSSES[id].variants) || []).filter((v) => v.loop <= loop);
  return list.length ? list[list.length - 1] : null;
}

// Resolve authored HP for a depth. Cinder's 620 is fixed; the Warden keeps its
// original 380 + depth * 60 curve through hpPerDepth.
export function bossHp(def, depth = 1) {
  if (!def) return 0;
  if (typeof def.hp === 'function') return def.hp(depth);
  return (def.hp ?? 100) + (def.hpPerDepth ?? 0) * depth;
}

// ---------------------------------------------------------------- factory

// boss.js registers its concrete classes here after defining them, so this
// module never imports boss.js (no cycle) and makeBoss stays the one entry.
const BOSS_IMPL = {};

export function registerBossImpl(id, Ctor) { BOSS_IMPL[id] = Ctor; }

export function makeBoss(id, x, y, depth = 1, rng = null, variant = null) {
  const def = BOSSES[id];
  if (!def) return null;
  const Ctor = BOSS_IMPL[id];
  if (Ctor) return new Ctor(x, y, depth);
  return new Boss(x, y, depth, def, rng, variant);
}

// Deterministic visual seed from spawn data. Never consumes gameplay RNG.
function seedFrom(x, y, depth) {
  let h = 2166136261;
  h = Math.imul(h ^ (Math.round(x * 16) | 0), 16777619);
  h = Math.imul(h ^ (Math.round(y * 16) | 0), 16777619);
  h = Math.imul(h ^ (depth | 0), 16777619);
  return h >>> 0;
}

const FALLBACK_PHASE = { name: 'BOSS', color: '#8a7aa0', glow: '#e0c8ff', windMul: 1, attacks: [] };

// ---------------------------------------------------------------- base class

export class Boss {
  constructor(x, y, depth = 1, data = {}, rng = null, variant = null) {
    const def = data || {};
    this.data = def;
    this.variant = variant;
    this.id = def.id || 'boss';
    this.type = def.type || this.id;
    this.name = def.name || 'RIFT BOSS';
    this.x = x;
    this.y = y;
    this.depth = depth;
    this.r = def.radius ?? 18;
    this.maxHp = Math.round(bossHp(def, depth));
    this.hp = this.maxHp;
    this.maxPoise = def.poise ?? 100;
    this.poise = this.maxPoise;
    this.poiseShown = this.maxPoise;
    this.poiseRegen = def.poiseRegen ?? 4;
    this.dead = false;
    this.statuses = {};
    this.hitT = 0;
    this.staggerCd = 0;
    this.st = 'idle';
    this.t = 0;
    this.cd = def.startCd ?? 1.4;
    this.atk = null;
    this.did = false;
    this.seed = (seedFrom(x, y, depth) % 10000) / 1000; // 0..10, deterministic
    this.face = 1;
    this.kx = 0;
    this.ky = 0;
    this.phase = 1;
    this.summoned = 0;
    this.contact = false;
    this.def = def.visual || { color: '#7a6a9a', accent: '#e0c8ff', xp: 12, knock: 0 };
    this.speed = def.speed ?? 24;
    this.idleRange = def.idleRange ?? 90;
    this.phaseDur = def.phaseDur ?? 0.8;
    this.staggerDur = def.staggerDur ?? 0.7;
    this.rng = rng || makeRng(seedFrom(x, y, depth));
  }

  get hpK() { return Math.max(0, this.hp / this.maxHp); }

  get reward() { return this.data.reward || {}; }

  get phaseDef() { return (this.data.phases && this.data.phases[this.phase - 1]) || FALLBACK_PHASE; }

  get attackData() { return (this.data.attacks && this.atk && this.data.attacks[this.atk.kind]) || {}; }

  // 1-based phase for an hp ratio. Thresholds are exclusive: at exactly 66%
  // the Warden is already in phase 2, matching the original fight.
  phaseFor(ratio) {
    const phases = this.data.phases;
    if (!phases || !phases.length) return 1;
    for (let i = 0; i < phases.length - 1; i++) {
      if (ratio > phases[i].to) return i + 1;
    }
    return phases.length;
  }

  update(dt, world) {
    if (this.dead) return;
    this.t += dt;
    if (this.hitT > 0) this.hitT -= dt;
    if (this.staggerCd > 0) this.staggerCd -= dt;
    this.poise = Math.min(this.maxPoise, this.poise + this.poiseRegen * dt);
    this.poiseShown += (this.poise - this.poiseShown) * Math.min(1, dt * 8);

    const ratio = this.hp / this.maxHp;
    const ph = this.phaseFor(ratio);
    if (ph !== this.phase) {
      this.phase = ph;
      this.st = 'phase';
      this.t = 0;
      this.atk = null;
      this.onPhaseEnter(world);
    }

    const p = world.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const ang = angleTo(this.x, this.y, p.x, p.y);
    this.face = Math.cos(ang) >= 0 ? 1 : -1;

    switch (this.st) {
      case 'idle': {
        this.cd -= dt;
        if (d > this.idleRange) {
          this.x += Math.cos(ang) * this.speed * dt;
          this.y += Math.sin(ang) * this.speed * dt;
        }
        if (this.cd <= 0 && p.alive) this.choose(world, d);
        break;
      }
      case 'wind': {
        if (this.t >= this.atk.wind) { this.st = 'act'; this.t = 0; this.did = false; }
        break;
      }
      case 'act': {
        this.act(dt, world, ang);
        if (this.t >= this.atk.dur) { this.st = 'recover'; this.t = 0; }
        break;
      }
      case 'recover': {
        if (this.t >= this.atk.recover) {
          this.st = 'idle';
          this.t = 0;
          this.cd = 0.55 + (world.rng || this.rng).next() * 0.7;
          this.atk = null;
        }
        break;
      }
      case 'phase': {
        if (this.t >= this.phaseDur) { this.st = 'idle'; this.t = 0; this.cd = 0.5; }
        break;
      }
      case 'stagger': {
        if (this.t >= this.staggerDur) { this.st = 'idle'; this.poise = this.maxPoise; this.t = 0; }
        break;
      }
      default: break;
    }

    const b = world.bounds;
    this.x = clamp(this.x, b.x + this.r, b.x + b.w - this.r);
    this.y = clamp(this.y, b.y + this.r, b.y + b.h - this.r);
  }

  onPhaseEnter(world) {
    const ph = this.phaseDef;
    world.aoe(this.x, this.y, 54, 0, 'void', {});
    world.particles.ring(this.x, this.y, ph.glow, 24, 150, 0.6);
    world.addText(this.x, this.y - 34, `PHASE ${this.phase}`, ph.glow, 8);
    world.shake = Math.max(world.shake, 14);
    world.hitstop = Math.max(world.hitstop, 0.12);
    world.audio.play('bossphase');
  }

  choose(world, d) {
    const ph = this.phaseDef;
    const list = ph.attacks || [];
    if (!list.length) return;
    const kind = (world.rng || this.rng).pick(list);
    const a = this.data.attacks[kind] || {};
    const wind = (a.wind ?? 0.7) * (ph.windMul ?? 1);
    const dur = a.act ?? 0.4;
    const recover = ph.recover ?? a.recover ?? 0.6;
    this.beginAttack(world, kind, wind, dur, recover, angleTo(this.x, this.y, world.player.x, world.player.y));
  }

  // `kind` stays the attack's registry key (the Warden's original atk.kind),
  // while `behavior` is the execution family (aoe/arc/shot/dash/beam/...).
  beginAttack(world, kind, wind, dur, recover, ang) {
    const data = this.data.attacks[kind] || {};
    this.atk = { kind, behavior: data.kind || kind, wind, dur, recover, ang };
    this.st = 'wind';
    this.t = 0;
    world.audio.play('tele', -0.2);
  }

  act(dt, world, ang) {
    this.runAttack(this.atk, dt, world, ang);
  }

  attackDmg(a) {
    return (a.dmg ?? 0) + (a.dmgPerDepth ?? 0) * this.depth;
  }

  attackCount(a) {
    if (Array.isArray(a.count)) return a.count[Math.min(a.count.length - 1, this.phase - 1)] ?? a.count[0] ?? 1;
    return a.count ?? 1;
  }

  // Generic attack execution from the registry. Concrete bosses can override
  // this (the Warden does) or override individual kinds through runAttack.
  runAttack(atk, dt, world, ang) {
    const p = world.player;
    const a = this.data.attacks[atk.kind] || {};
    switch (atk.behavior || atk.kind) {
      case 'aoe':
      case 'hazard': {
        if (!this.did && this.t >= (a.trigger ?? 0.18)) {
          this.did = true;
          world.aoe(this.x, this.y, a.radius ?? 60, this.attackDmg(a), a.element || 'earth', { playerOnly: true });
          world.particles.ring(this.x, this.y, this.phaseDef.glow, 20, 150, 0.5);
          world.shake = Math.max(world.shake, a.shake ?? 12);
          world.hitstop = Math.max(world.hitstop, 0.06);
          world.audio.play('boom', 0.2);
        }
        break;
      }
      case 'arc': {
        if (!this.did) {
          this.did = true;
          const dd = dist(this.x, this.y, p.x, p.y);
          const da = Math.abs(angDiff(ang, angleTo(this.x, this.y, p.x, p.y)));
          if (p.alive && dd <= (a.range ?? 40) + p.r && da <= (a.arc ?? 2) / 2) {
            p.hurt(this.attackDmg(a), this.x, this.y, world);
          }
          world.particles.burst(this.x + Math.cos(ang) * this.r, this.y + Math.sin(ang) * this.r, {
            n: 8, color: this.phaseDef.glow, speed: 60, life: 0.3, angle: ang, spread: 1.2, hot: true,
          });
          world.audio.play('swing', -0.15);
          world.shake = Math.max(world.shake, 6);
        }
        break;
      }
      case 'shot': {
        if (!this.did) {
          this.did = true;
          const n = this.attackCount(a);
          for (let i = 0; i < n; i++) {
            const aa = (i / n) * Math.PI * 2 + this.t + (a.aim ? ang : 0);
            world.spawnProjectile({
              x: this.x, y: this.y,
              vx: Math.cos(aa) * (a.speed ?? 120), vy: Math.sin(aa) * (a.speed ?? 120),
              r: a.projR ?? 4, dmg: this.attackDmg(a), life: a.life ?? 3.4,
              color: this.phaseDef.glow, from: this, element: a.element,
            });
          }
          world.audio.play('cast', -0.2);
        }
        break;
      }
      case 'dash': {
        if (!this.did) {
          this.did = true;
          this.chargeDir = atk.ang ?? ang;
          this.contact = false;
          world.audio.play('dash', -0.3);
        }
        const sp = a.speed ?? 240;
        this.x += Math.cos(this.chargeDir) * sp * dt;
        this.y += Math.sin(this.chargeDir) * sp * dt;
        world.particles.spawn({
          kind: 'streak', x: this.x, y: this.y, vx: 0, vy: 0, life: 0.25,
          color: this.phaseDef.glow, size: 4, hot: true,
        });
        if (!this.contact && p.alive && dist(this.x, this.y, p.x, p.y) < this.r + p.r + 2) {
          this.contact = true;
          p.hurt(this.attackDmg(a), this.x, this.y, world);
          world.shake = Math.max(world.shake, 12);
        }
        break;
      }
      case 'beam': {
        if (!this.did && this.t >= (a.trigger ?? 0.1)) {
          this.did = true;
          const ang2 = angleTo(this.x, this.y, p.x, p.y);
          this.beamAng = ang2;
          const len = a.range ?? 300;
          for (let i = 0; i < 34; i++) {
            const t = i / 34;
            world.particles.spawn({
              kind: 'spark',
              x: this.x + Math.cos(ang2) * len * t, y: this.y + Math.sin(ang2) * len * t,
              vx: (this.vnoise(i * 3 + 1) - 0.5) * 24, vy: (this.vnoise(i * 3 + 2) - 0.5) * 24,
              life: 0.3 + this.vnoise(i * 3 + 3) * 0.2, color: '#fff7b0', hot: true,
            });
          }
          const px = p.x - this.x, py = p.y - this.y;
          const proj = px * Math.cos(ang2) + py * Math.sin(ang2);
          const perp = Math.abs(px * Math.sin(ang2) - py * Math.cos(ang2));
          if (proj > 0 && proj < len && perp < 12 + p.r) p.hurt(this.attackDmg(a), this.x, this.y, world);
          world.shake = Math.max(world.shake, 12);
          world.hitstop = Math.max(world.hitstop, 0.06);
          world.audio.play('boom', 0.3);
        }
        break;
      }
      case 'summon': {
        if (!this.did) {
          this.did = true;
          const rng = world.rng || this.rng;
          const n = this.attackCount(a);
          for (let i = 0; i < n; i++) {
            const aa = rng.range(0, 6.28);
            world.spawnEnemy(rng.chance(0.5) ? 'imp' : 'shade',
              this.x + Math.cos(aa) * 44, this.y + Math.sin(aa) * 44);
          }
          world.particles.ring(this.x, this.y, this.phaseDef.glow, 18, 120, 0.45);
          world.audio.play('cast', 0.2);
        }
        break;
      }
      case 'pull': {
        if (p.alive) {
          const aa = angleTo(p.x, p.y, this.x, this.y);
          const k = (a.pull ?? 90) * dt;
          p.x += Math.cos(aa) * k;
          p.y += Math.sin(aa) * k;
        }
        break;
      }
      default: break;
    }
  }

  hurt(dmg, ang, world, opts = {}) {
    if (this.dead) return;
    let mul = 1;
    if (this.statuses.mark) mul *= 1.25;
    if (this.statuses.soak && opts.element === 'lightning') mul *= 1.3;
    const total = dmg * mul;
    this.hp -= total;
    this.hitT = 0.1;
    this.poise -= total * 0.6;
    if (this.poise <= 0 && this.staggerCd <= 0) {
      this.poise = this.maxPoise;
      this.staggerCd = 4;
      this.st = 'stagger';
      this.t = 0;
      world.addText(this.x, this.y - 30, 'STAGGERED', '#ffe28a', 7);
      world.audio.play('crit', -0.1);
    }
    world.addText(this.x + (this.vnoise(5) - 0.5) * 10, this.y - 20, `${Math.round(total)}`, opts.crit ? '#ffe66d' : '#ffd9c4', opts.crit ? 7 : 5);
    world.particles.burst(this.x, this.y, {
      n: opts.crit ? 12 : 6, color: '#e0c8ff', speed: 55, life: 0.3, angle: ang, spread: 1.6, hot: true,
    });
    world.audio.play(opts.crit ? 'crit' : 'hit', -0.1);
    world.hitstop = Math.max(world.hitstop, 0.04);
    world.shake = Math.max(world.shake, 4);
    if (this.hp <= 0) this.die(world, ang);
  }

  die(world, ang) {
    if (this.dead) return;
    this.dead = true;
    this.hp = 0;
    world.killBoss(this, ang);
  }

  // Deterministic render-only noise (same trick as enemies.js). It never
  // touches world.rng, so visuals cannot desync a replay.
  vnoise(k) {
    const v = Math.sin(this.seed * 127.1 + this.t * 311.7 + k * 74.7) * 43758.5453;
    return v - Math.floor(v);
  }

  // ------------------------------------------------------------ draw helpers

  telegraphRing(ctx, x, y, r, color) { pxRing(ctx, x, y, r, color); }

  telegraphLine(ctx, x, y, ang, len, width, color) {
    pxLine(ctx, x, y, x + Math.cos(ang) * len, y + Math.sin(ang) * len, width, color);
  }

  drawTelegraph(ctx, x, y) {
    if (this.st !== 'wind' || !this.atk) return;
    const k = this.t / this.atk.wind;
    const a = this.attackData;
    const tell = a.tell || 'ring';
    const color = !a.tellColor || a.tellColor === 'glow' ? this.phaseDef.glow : a.tellColor;
    ctx.globalAlpha = 0.25 + k * 0.55;
    if (tell === 'line') {
      this.telegraphLine(ctx, x, y, this.atk.ang, a.tellLen ?? 300, a.tellWidth ?? 2, color);
    } else if (tell === 'ring2') {
      this.telegraphRing(ctx, x, y, 20 + k * 44, color);
      this.telegraphRing(ctx, x, y, 26 + k * 38, color);
    } else if (tell === 'sweep') {
      this.telegraphLine(ctx, x, y, this.atk.ang - (a.arc ?? 2) / 2, a.range ?? 46, 1, color);
      this.telegraphLine(ctx, x, y, this.atk.ang + (a.arc ?? 2) / 2, a.range ?? 46, 1, color);
    } else {
      this.telegraphRing(ctx, x, y, 16 + k * 10, color);
    }
    ctx.globalAlpha = 1;
  }

  drawCrystals(ctx, x, y, time, ph = this.phaseDef, count = 4) {
    for (let i = 0; i < count; i++) {
      const a = time * 0.9 + i * Math.PI / 2;
      const cx = x + Math.cos(a) * (this.r + 8);
      const cy = y + Math.sin(a) * (this.r + 4);
      pxDiamond(ctx, cx, cy, 2, 3, ph.glow);
      pxRect(ctx, cx, cy, 1, 1, '#fff');
    }
  }

  drawHitFlash(ctx, x, y) {
    if (this.hitT > 0) {
      ctx.globalAlpha = Math.min(0.7, this.hitT * 7);
      pxCircle(ctx, x, y, this.r, '#ffe0c0');
      ctx.globalAlpha = 1;
    }
  }

  drawStaggerMarks(ctx, x, y) {
    if (this.st !== 'stagger') return;
    pxRect(ctx, x - 2, y - this.r - 12, 1, 2, '#ffe28a');
    pxRect(ctx, x + 3, y - this.r - 14, 1, 2, '#ffe28a');
    pxRect(ctx, x, y - this.r - 17, 1, 1, '#ffe28a');
  }

  // Generic silhouette for bosses without a bespoke draw yet.
  draw(ctx, time) {
    const ph = this.phaseDef;
    const bob = Math.sin(time * 2.2 + this.seed) * 2;
    const x = Math.round(this.x);
    const y = Math.round(this.y + bob);

    shadow(ctx, x, Math.round(this.y) + this.r + 2, 18, 4, 0.5);
    this.drawTelegraph(ctx, x, y);
    this.drawCrystals(ctx, x, y, time, ph, 4);

    pxCircle(ctx, x, y, this.r, '#150f1e');
    pxCircle(ctx, x, y, this.r - 3, '#332544');
    pxCircle(ctx, x, y - 1, Math.max(4, this.r - 9), ph.color);
    pxCircle(ctx, x, y - 1, Math.max(2, this.r - 15), ph.glow);
    pxCircle(ctx, x, y - 1, Math.max(1, this.r - 18), '#fff');

    this.drawHitFlash(ctx, x, y);
    this.drawStaggerMarks(ctx, x, y);
  }
}
