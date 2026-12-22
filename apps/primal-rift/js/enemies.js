// Enemy roster and their state machines. Every attack is data with a real
// wind-up (the telegraph), a strike, and a recover window you can punish.
//
// Shared state machine:
//   chase -> wind -> strike -> recover -> (combo wind | retreat | chase)
//   poise break -> stagger -> chase
//   swift elite: wind -> feint -> wind (shorter) -> strike
// Foes enrage below 30% hp (faster wind-ups, quicker feet). Elites carry one
// affix that scales their stats and changes their behaviour where it is cheap
// (volatile detonates, armored turns slowly, swift feints). All gameplay rolls
// come from the seeded rng passed by the world, never Math.random.
//
// Each type owns a move list. A move is one attack with its own range band,
// shape, wind-up and recovery, so a foe reads as a kit instead of one swing:
//   kind: 'arc' | 'slam' | 'shot' | 'nova' | 'blast' | 'lob' | 'tether'
//         | 'heal' | 'buff' | 'echo' | 'charge'
// Legacy top-level fields (reach/arc/wind/hit/recover, ranged, charge...) are
// kept as the primary move so older call sites keep working unchanged.

import { ELEMENTS, STATUS, applyStatus } from './elements.js';
import { drawEnemy, pxRing, pxLine } from './art.js';
import { clamp, dist, angleTo, makeRng } from './rng.js';

// Roles: swarm, anchor, artillery, harasser, duelist, skirmisher, plus the
// specialist roles the new types fill (saboteur, controller, support, mimic).
export const ET = {
  // ---------------------------------------------------------------- swarm
  imp: {
    name: 'Imp', role: 'swarm',
    hp: 30, r: 6, speed: 64, dmg: 10, poise: 24, xp: 1, knock: 90,
    color: '#c8452f', accent: '#ff9a5e',
    flank: 0.55, retreat: 0.12, combo: 1, comboChance: 0.32, comboWind: 0.62,
    // legacy primary move
    reach: 24, arc: 1.9, wind: 0.44, hit: 0.12, recover: 0.38, lunge: 14,
    chargeRange: 92, chargeSpeed: 300,
    moves: [
      { id: 'rake', kind: 'arc', reach: 24, arc: 1.9, wind: 0.40, hit: 0.10, recover: 0.32, lunge: 12, dmg: 1, weight: 3 },
      { id: 'pounce', kind: 'charge', reach: 30, minRange: 34, chargeRange: 92, chargeSpeed: 300, wind: 0.50, hit: 0.24, recover: 0.60, dmg: 1.1, weight: 2, cd: 1.6 },
      { id: 'flurry', kind: 'arc', reach: 22, arc: 2.3, wind: 0.26, hit: 0.16, recover: 0.46, lunge: 6, dmg: 0.7, weight: 1, cd: 1.2 },
    ],
  },

  // ---------------------------------------------------------------- anchor
  brute: {
    name: 'Brute', role: 'anchor',
    hp: 92, r: 11, speed: 32, dmg: 22, poise: 70, xp: 3, knock: 160,
    color: '#8a5a3c', accent: '#d29a6a',
    flank: 0.3, retreat: 0.04, combo: 0, comboChance: 0.18, comboWind: 0.75,
    reach: 34, arc: 2.6, wind: 0.90, hit: 0.18, recover: 0.75, lunge: 8, slam: true,
    chargeRange: 130, chargeSpeed: 230,
    moves: [
      { id: 'cleave', kind: 'arc', reach: 34, arc: 2.6, wind: 0.85, hit: 0.18, recover: 0.70, lunge: 8, dmg: 1, weight: 3 },
      { id: 'slam', kind: 'slam', reach: 46, wind: 1.05, hit: 0.20, recover: 0.95, dmg: 1.25, weight: 2, cd: 2.4 },
      { id: 'rush', kind: 'charge', reach: 40, minRange: 60, chargeRange: 130, chargeSpeed: 230, wind: 0.80, hit: 0.34, recover: 0.90, dmg: 1.1, weight: 1, cd: 4 },
    ],
  },

  // ------------------------------------------------------------- artillery
  wisp: {
    name: 'Wisp', role: 'artillery',
    hp: 22, r: 5, speed: 40, dmg: 9, poise: 12, xp: 2, knock: 40,
    color: '#3f7f9e', accent: '#8fe0ff',
    ranged: true, projSpeed: 150, lead: 0.22,
    flank: 0.8, retreat: 0.45,
    reach: 135, wind: 0.60, hit: 0.10, recover: 0.55,
    moves: [
      { id: 'bolt', kind: 'shot', reach: 135, minRange: 55, wind: 0.60, hit: 0.10, recover: 0.55, dmg: 1, projSpeed: 150, lead: 0.22, weight: 3 },
      { id: 'fan', kind: 'shot', count: 3, spread: 0.20, reach: 118, minRange: 45, wind: 0.78, hit: 0.10, recover: 0.70, dmg: 0.62, projSpeed: 135, weight: 2, cd: 2.2 },
      { id: 'pulse', kind: 'nova', reach: 38, blast: 38, wind: 0.45, hit: 0.12, recover: 0.60, dmg: 0.9, weight: 2, cd: 2.5 },
    ],
  },

  // -------------------------------------------------------------- harasser
  shade: {
    name: 'Shade', role: 'harasser',
    hp: 46, r: 7, speed: 70, dmg: 13, poise: 30, xp: 2, knock: 110,
    color: '#5a4470', accent: '#b38ad8',
    blink: true, flank: 0.9, retreat: 0.2, combo: 1, comboChance: 0.4, comboWind: 0.6,
    reach: 28, arc: 2.1, wind: 0.55, hit: 0.14, recover: 0.45, lunge: 12,
    moves: [
      { id: 'lunge', kind: 'arc', reach: 28, arc: 2.1, wind: 0.50, hit: 0.14, recover: 0.42, lunge: 12, dmg: 1, weight: 3 },
      { id: 'shards', kind: 'shot', count: 3, spread: 0.24, reach: 110, minRange: 50, wind: 0.55, hit: 0.10, recover: 0.50, dmg: 0.55, projSpeed: 170, weight: 2, cd: 2 },
      { id: 'reap', kind: 'arc', reach: 34, arc: 2.8, wind: 0.70, hit: 0.16, recover: 0.60, lunge: 6, dmg: 1.3, weight: 1, cd: 2.6 },
    ],
  },

  // ---------------------------------------------------------------- duelist
  sentinel: {
    name: 'Sentinel', role: 'duelist',
    hp: 130, r: 12, speed: 30, dmg: 18, poise: 95, xp: 3, knock: 140,
    color: '#7a6a4a', accent: '#d8b866',
    shield: 0.45, flank: 0.2, retreat: 0.06, combo: 1, comboChance: 0.3, comboWind: 0.7,
    reach: 40, arc: 2.3, wind: 0.85, hit: 0.20, recover: 0.80, lunge: 10,
    moves: [
      { id: 'bash', kind: 'arc', reach: 30, arc: 2.0, wind: 0.55, hit: 0.14, recover: 0.50, lunge: 6, dmg: 0.8, knock: 1.4, weight: 3 },
      { id: 'slam', kind: 'slam', reach: 46, wind: 0.95, hit: 0.20, recover: 0.85, dmg: 1.2, weight: 2, cd: 2.2 },
      { id: 'thrust', kind: 'arc', reach: 58, arc: 0.7, wind: 0.70, hit: 0.16, recover: 0.70, lunge: 16, dmg: 1.4, weight: 2, cd: 1.6 },
    ],
  },

  // ------------------------------------------------------------- skirmisher
  charger: {
    name: 'Charger', role: 'skirmisher',
    hp: 50, r: 7, speed: 88, dmg: 15, poise: 26, xp: 2, knock: 110,
    color: '#8a3a5a', accent: '#ff7ad8',
    charge: true, chargeRange: 140, chargeWind: 0.55, chargeHit: 0.42, chargeRecover: 0.8, chargeSpeed: 330,
    flank: 0.7, retreat: 0.3, combo: 1, comboChance: 0.25, comboWind: 0.6,
    reach: 28, arc: 1.6, wind: 0.42, hit: 0.14, recover: 0.55, lunge: 18,
    moves: [
      { id: 'gore', kind: 'arc', reach: 28, arc: 1.6, wind: 0.40, hit: 0.12, recover: 0.42, lunge: 14, dmg: 0.9, weight: 3 },
      { id: 'charge', kind: 'charge', reach: 34, minRange: 50, chargeRange: 140, chargeSpeed: 330, wind: 0.55, hit: 0.42, recover: 0.80, dmg: 1.1, weight: 3, cd: 2.4 },
      { id: 'feint', kind: 'arc', reach: 34, arc: 1.9, wind: 0.28, hit: 0.10, recover: 0.30, lunge: 10, dmg: 0.6, weight: 1, cd: 1.2 },
    ],
  },

  // --------------------------------------------------------- new: saboteur
  bomber: {
    name: 'Bomber', role: 'saboteur',
    hp: 38, r: 8, speed: 52, dmg: 14, poise: 20, xp: 3, knock: 100,
    color: '#4a3a2a', accent: '#ffb040',
    flank: 0.4, retreat: 0.25,
    reach: 44, arc: 2.0, wind: 1.0, hit: 0.12, recover: 0.85, lunge: 0,
    moves: [
      { id: 'fuse', kind: 'blast', reach: 44, blast: 42, wind: 1.0, hit: 0.12, recover: 0.85, dmg: 1.35, weight: 3, cd: 2.4 },
      { id: 'lob', kind: 'lob', reach: 175, minRange: 70, blast: 30, wind: 0.70, hit: 0.10, recover: 0.55, dmg: 0.85, weight: 2, cd: 3 },
    ],
  },

  // --------------------------------------------------------- new: controller
  weaver: {
    name: 'Weaver', role: 'controller',
    hp: 34, r: 6, speed: 58, dmg: 8, poise: 18, xp: 3, knock: 60,
    color: '#3a4a6a', accent: '#8fd0ff',
    keepAway: 84, flank: 0.6, retreat: 0.3,
    reach: 26, arc: 1.8, wind: 0.35, hit: 0.12, recover: 0.35, lunge: 6,
    moves: [
      { id: 'snare', kind: 'tether', reach: 160, minRange: 40, wind: 0.55, hit: 0.15, recover: 0.50, dmg: 0.35, weight: 3, cd: 4, tokenless: true },
      { id: 'lash', kind: 'arc', reach: 26, arc: 1.8, wind: 0.32, hit: 0.12, recover: 0.32, lunge: 6, dmg: 0.8, weight: 2 },
    ],
  },

  // ------------------------------------------------------------ new: support
  hexer: {
    name: 'Hexer', role: 'support',
    hp: 42, r: 6, speed: 46, dmg: 9, poise: 24, xp: 4, knock: 60,
    color: '#3f4a2a', accent: '#c8ff7a',
    aura: true, keepAway: 120,
    flank: 0.7, retreat: 0.4,
    reach: 150, arc: 0, wind: 0.60, hit: 0.10, recover: 0.50,
    moves: [
      { id: 'mend', kind: 'heal', reach: 130, amount: 0.2, wind: 0.75, hit: 0.15, recover: 0.60, weight: 4, cd: 5, tokenless: true },
      { id: 'ward', kind: 'buff', reach: 130, wind: 0.60, hit: 0.12, recover: 0.50, weight: 3, cd: 6, tokenless: true },
      { id: 'hexBolt', kind: 'shot', reach: 150, minRange: 40, wind: 0.55, hit: 0.10, recover: 0.50, dmg: 0.9, projSpeed: 140, weight: 2 },
    ],
  },

  // ------------------------------------------------------------- new: mimic
  mirror: {
    name: 'Mirror', role: 'mimic',
    hp: 46, r: 7, speed: 64, dmg: 11, poise: 26, xp: 4, knock: 80,
    color: '#5a5a70', accent: '#d8e8ff',
    mimic: true, flank: 0.5, retreat: 0.15, chargeRange: 120, chargeSpeed: 300,
    reach: 34, arc: 2.0, wind: 0.50, hit: 0.16, recover: 0.45, lunge: 10,
    moves: [
      { id: 'echo', kind: 'echo', reach: 70, wind: 0.50, hit: 0.18, recover: 0.50, dmg: 0.9, weight: 3, cd: 1.2 },
      { id: 'shift', kind: 'charge', reach: 40, minRange: 40, chargeRange: 120, chargeSpeed: 300, wind: 0.45, hit: 0.20, recover: 0.50, dmg: 0.8, weight: 2, cd: 1.8 },
      { id: 'shard', kind: 'shot', count: 2, spread: 0.16, reach: 120, minRange: 45, wind: 0.50, hit: 0.10, recover: 0.45, dmg: 0.5, projSpeed: 160, weight: 1 },
    ],
  },
};

// Elite affixes. One per elite; stats scale multiplicatively on top of the
// depth scaling and the tint colors the feedback (hit sparks, death burst).
// Behaviour, not only numbers: volatile detonates (and leaves fire), armored
// turns to face you slowly, swift fakes a wind-up into a shorter second one.
export const AFFIXES = {
  volatile: { name: 'VOLATILE', tint: '#ff8a3c', hp: 1.15, dmg: 1.12, poise: 1, speed: 1, wind: 1, recover: 1, dr: 0 },
  swift:    { name: 'SWIFT',    tint: '#6fe8c0', hp: 0.95, dmg: 1,    poise: 0.9, speed: 1.32, wind: 0.8, recover: 0.85, dr: 0 },
  armored:  { name: 'ARMORED',  tint: '#8fd8ff', hp: 1.5,  dmg: 1.05, poise: 1.6, speed: 0.9, wind: 1.05, recover: 1, dr: 0.22 },
};

const AFFIX_KEYS = ['volatile', 'swift', 'armored'];

function typeHash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function wrapAngle(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

export class Enemy {
  // (type, x, y, depth, rng) is the original 5-arg call. An optional 6th arg
  // forces an affix (or null for a normal foe); without it elites are rolled
  // from depth + rng, so old spawn sites keep working unchanged.
  constructor(type, x, y, depth = 1, rng, affix) {
    const d = ET[type] || ET.imp;
    this.type = type;
    this.x = x; this.y = y;
    this.r = d.r;
    this.depth = depth;
    this.def = d;
    this.rng = rng || makeRng((typeHash(type)
      ^ Math.imul(Math.round(x * 16) | 0, 73856093)
      ^ Math.imul(Math.round(y * 16) | 0, 19349663)
      ^ Math.imul(depth | 0, 83492791)) >>> 0);
    const r = this.rng;

    this.maxHp = Math.round(d.hp * (1 + (depth - 1) * 0.3));
    this.hp = this.maxHp;
    this.maxPoise = d.poise;
    this.poise = d.poise;
    this.dmg = d.dmg * (1 + (depth - 1) * 0.18);
    this.speed = d.speed;
    this.st = 'chase';
    this.t = 0;
    this.cd = 0.2 + r.next() * 0.5;
    this.hitT = 0;
    this.poiseT = 0;
    this.kx = 0; this.ky = 0;
    this.dead = false;
    this.seed = r.next() * 10;
    this.statuses = {};
    this.atk = null;
    this.did = false;
    this.stagDur = 1.1;
    this.staggerCd = 0;
    this.mudT = 0;
    this.face = 1;

    // roster/AI state
    this.moves = d.moves || [];
    this.moveCd = {};
    for (const m of this.moves) this.moveCd[m.id] = r.range(0, 0.5);
    this.enraged = false;
    this.elite = false;
    this.affix = null;
    this.dr = 0;
    this.windMul = 1;
    this.recoverMul = 1;
    this.comboN = 0;
    this.again = false;
    this.retreatNext = false;
    this.retreatDur = 0;
    this.chargeHit = false;
    this.flank = r.range(-(d.flank || 0.4), d.flank || 0.4);
    this.strafe = r.chance(0.5) ? 1 : -1;
    this.blinkCd = d.blink ? r.range(0.8, 1.8) : 0;

    // new mechanic state
    this.feinted = false;
    this.feintDur = 0;
    this.turnT = 0;
    this.buffT = 0;
    this.healFx = 0;
    this.pendingBlast = null;
    this.tether = null;
    this.tetherTo = null;
    this.seen = null;
    this.seenAge = 99;
    this.seenKey = null;

    // Snapshot the un-affixed stats so a forced affix can replace a rolled one
    // instead of stacking on top of it (rooms.js forces affixes after spawn).
    this.base = {
      maxHp: this.maxHp, dmg: this.dmg, maxPoise: this.maxPoise,
      speed: this.speed, windMul: this.windMul, recoverMul: this.recoverMul,
      def: this.def,
    };

    this.applyAffix(affix === undefined ? this.rollAffix() : affix);
  }

  rollAffix() {
    if (this.depth < 3) return null;
    const chance = Math.min(0.35, 0.08 + this.depth * 0.025);
    if (!this.rng.chance(chance)) return null;
    return AFFIX_KEYS[this.rng.int(0, AFFIX_KEYS.length - 1)];
  }

  applyAffix(key) {
    const A = AFFIXES[key];
    if (!A) return;
    if (this.elite && this.affix === key) return;
    const B = this.base;
    // Reset to the base snapshot first: a forced affix replaces a rolled one.
    this.maxHp = B.maxHp;
    this.dmg = B.dmg;
    this.maxPoise = B.maxPoise;
    this.poise = B.maxPoise;
    this.speed = B.speed;
    this.windMul = B.windMul;
    this.recoverMul = B.recoverMul;
    this.dr = 0;
    this.def = B.def;

    this.elite = true;
    this.affix = key;
    this.maxHp = Math.round(this.maxHp * A.hp);
    this.hp = this.maxHp;
    this.dmg *= A.dmg;
    this.maxPoise = Math.round(this.maxPoise * A.poise);
    this.poise = this.maxPoise;
    this.speed *= A.speed;
    this.windMul *= A.wind;
    this.recoverMul *= A.recover;
    this.dr = A.dr;
    // A tinted copy so world.killEnemy (which reads e.def) bursts in the
    // affix color without mutating the shared ET table.
    this.def = { ...B.def, accent: A.tint, xp: (B.def.xp || 1) * 2 };
  }

  buffMul() { return this.buffT > 0 ? 1.15 : 1; }

  attackDamage() {
    return this.dmg * (this.atk ? (this.atk.dmg || 1) : 1) * this.buffMul();
  }

  update(dt, world) {
    if (this.dead) return;
    this.t += dt;
    if (this.hitT > 0) this.hitT -= dt;
    if (this.st !== 'stagger' && this.poise < this.maxPoise) {
      // Poise recovers when you stop pressing: chip damage alone can't keep a
      // foe broken forever, only real finishers and heavy blows do.
      this.poiseT += dt;
      if (this.poiseT > 1.4) this.poise = Math.min(this.maxPoise, this.poise + this.maxPoise * 0.45 * dt);
    }
    if (this.staggerCd > 0) this.staggerCd -= dt;
    if (this.mudT > 0) this.mudT -= dt;
    if (this.buffT > 0) this.buffT -= dt;
    if (this.healFx > 0) this.healFx -= dt;
    if (this.seenAge < 99) this.seenAge += dt;
    for (const id in this.moveCd) if (this.moveCd[id] > 0) this.moveCd[id] -= dt;

    // knockback impulse
    this.x += this.kx * dt;
    this.y += this.ky * dt;
    this.kx *= Math.exp(-9 * dt);
    this.ky *= Math.exp(-9 * dt);

    // status effects (burn can kill here)
    this.tickStatuses(dt, world);
    if (this.dead) return;

    const p = world.player;
    if (!p) return;
    const d = dist(this.x, this.y, p.x, p.y);
    const ang = angleTo(this.x, this.y, p.x, p.y);

    if (!this.enraged && this.hp > 0 && this.hp / this.maxHp < 0.3) this.enrage(world);

    // Mirror watches the player's last committed action.
    if (this.def.mimic) this.observePlayer(p);

    // Delayed ground blasts (bomber lob, volatile enrage) tick in any state.
    this.tickPendingBlast(dt, world);
    // A weaver's tether is a persistent leash, not a state.
    this.updateTether(dt, world, p, d);
    if (this.dead) return;

    // Facing is committed during an attack: dashing behind a wind-up is a
    // real advantage (and the sentinel's shield has a back).
    if (this.st === 'chase' || this.st === 'retreat') {
      if (Math.abs(Math.cos(ang)) > 0.2) {
        const wantFace = Math.cos(ang) > 0 ? 1 : -1;
        if (this.affix === 'armored') {
          // Armored elites pivot slowly: circling them is the counter.
          this.turnT -= dt;
          if (this.turnT <= 0) { this.face = wantFace; this.turnT = 0.4; }
        } else {
          this.face = wantFace;
        }
      }
    }

    switch (this.st) {
      case 'chase': {
        this.cd -= dt;
        if (this.blinkCd > 0) this.blinkCd -= dt;

        // A harasser blinks to a flanking spot instead of walking the whole way.
        if (this.def.blink && this.blinkCd <= 0 && p.alive && d > this.def.reach * 1.5) {
          this.blink(world, p, ang);
        }

        const want = this.def.keepAway
          ? this.def.keepAway
          : this.def.ranged ? this.def.reach * 0.7 : this.def.reach * 0.8;
        const slowK = Math.max(0.2, 1 - (this.statuses.soak ? STATUS.soak.slow : 0) - (this.mudT > 0 ? 0.35 : 0));
        const sp = this.speed * slowK * this.buffMul() * (this.enraged ? 1.12 : 1);

        if (d > want) {
          // Flank offset curves the approach so a pack surrounds instead of stacking.
          let orbit = this.flank * clamp(1 - d / (want * 3), 0, 1);
          // Elites lead the pack: lesser melee give them the lane and fan wider.
          if (!this.elite && this.def.role !== 'support' && this.nearElite(world)) {
            orbit += this.strafe * 0.35;
          }
          const ma = ang + orbit;
          this.x += Math.cos(ma) * sp * dt;
          this.y += Math.sin(ma) * sp * dt;
        } else if ((this.def.ranged || this.def.keepAway) && d < want * 0.55) {
          this.x -= Math.cos(ang) * sp * 0.7 * dt;
          this.y -= Math.sin(ang) * sp * 0.7 * dt;
        } else {
          // In the pocket: strafe to a flank and hold the range band.
          this.x += Math.cos(ang + Math.PI / 2) * this.strafe * sp * 0.55 * dt;
          this.y += Math.sin(ang + Math.PI / 2) * this.strafe * sp * 0.55 * dt;
        }

        if (this.cd <= 0 && p.alive) {
          const m = this.pickMove(d, world);
          if (m && (m.tokenless || world.takeToken(this))) {
            this.beginAttack(world, d, ang, m);
          }
        }
        break;
      }
      case 'retreat': {
        const sp = this.speed * 1.05;
        this.x -= Math.cos(ang) * sp * dt;
        this.y -= Math.sin(ang) * sp * dt;
        this.x += Math.cos(ang + Math.PI / 2) * this.strafe * sp * 0.35 * dt;
        this.y += Math.sin(ang + Math.PI / 2) * this.strafe * sp * 0.35 * dt;
        if (this.t >= this.retreatDur) {
          this.st = 'chase';
          this.t = 0;
          this.cd = 0.2 + this.rng.next() * 0.35;
        }
        break;
      }
      case 'wind': {
        const mk = this.atk.moveKind;
        const committed = this.atk.lock
          || (mk === 'arc' && this.t >= this.atk.wind * 0.6)
          || (mk === 'slam' && this.t >= this.atk.wind * 0.7);
        if (!committed) this.atk.ang = ang;
        if (!this.glintDone && this.t >= this.atk.wind * 0.6) {
          this.glintDone = true;
          world.particles.ring(this.x, this.y, this.def.accent, 8, 28, 0.2);
        }
        if (this.t >= this.atk.wind) {
          // Swift elites fake once: a flash, a sidestep, then a shorter wind.
          if (this.affix === 'swift' && !this.feinted && mk === 'arc' && this.rng.chance(0.4)) {
            this.feinted = true;
            this.st = 'feint';
            this.t = 0;
            this.feintDur = 0.22;
            world.addText(this.x, this.y - 18, 'FEINT', AFFIXES.swift.tint, 5);
          } else {
            this.st = 'strike';
            this.t = 0;
            this.did = false;
            this.chargeHit = false;
          }
        }
        break;
      }
      case 'feint': {
        const sp = this.speed * 1.3;
        this.x -= Math.cos(ang) * sp * dt;
        this.y += Math.sin(ang + Math.PI / 2) * this.strafe * sp * 0.8 * dt;
        if (this.t >= this.feintDur) {
          this.atk.wind = Math.max(0.16, this.atk.wind * 0.55);
          this.atk.ang = ang;
          this.st = 'wind';
          this.t = 0;
        }
        break;
      }
      case 'strike': {
        if (this.atk.kind === 'charge') {
          this.chargeStep(dt, world, p);
        } else if (!this.did) {
          this.did = true;
          this.performStrike(world, ang, d);
        }
        if (this.t >= this.atk.hit) {
          this.st = 'recover';
          this.t = 0;
          this.decideFollowup(d);
          // Ranged/support foes hand the token back early so the pack keeps pressing.
          if (this.def.ranged || this.atk.tokenless || this.atk.moveKind === 'shot') {
            world.releaseToken(this);
          }
        }
        break;
      }
      case 'recover': {
        // The follow-up was decided once on entering recover; never per frame.
        if (this.again && world.player.alive && this.t >= this.atk.recover * 0.35) {
          this.again = false;
          this.comboN++;
          this.beginAttack(world, d, ang, this.comboMove());
          break;
        }
        if (this.t >= this.atk.recover) {
          world.releaseToken(this);
          this.atk = null;
          this.comboN = 0;
          if (this.retreatNext) {
            this.retreatNext = false;
            this.st = 'retreat';
            this.t = 0;
            this.retreatDur = 0.3 + this.rng.next() * 0.35;
          } else {
            this.st = 'chase';
            this.t = 0;
            this.cd = (0.25 + this.rng.next() * 0.5) * (this.enraged ? 0.65 : 1);
          }
        }
        break;
      }
      case 'stagger': {
        if (this.t >= this.stagDur) {
          this.st = 'chase';
          this.t = 0;
          this.poise = this.maxPoise;
          world.releaseToken(this);
        }
        break;
      }
      default: break;
    }

    const b = world.bounds;
    this.x = clamp(this.x, b.x + this.r, b.x + b.w - this.r);
    this.y = clamp(this.y, b.y + this.r, b.y + b.h - this.r);
  }

  // ------------------------------------------------------------------ picks
  nearElite(world) {
    for (const o of world.enemies) {
      if (o !== this && !o.dead && o.elite && dist(this.x, this.y, o.x, o.y) < 90) return true;
    }
    return false;
  }

  findAlly(world, m) {
    // A hurt supporter can mend itself when nobody else needs it.
    if (m.kind === 'heal' && this.hp < this.maxHp * 0.6) return this;
    let best = null;
    let bd = Infinity;
    for (const o of world.enemies) {
      if (o === this || o.dead) continue;
      const dd = dist(this.x, this.y, o.x, o.y);
      if (dd > m.reach || dd >= bd) continue;
      if (m.kind === 'heal' && o.hp >= o.maxHp * 0.95) continue;
      if (m.kind === 'buff' && o.buffT > 0) continue;
      bd = dd;
      best = o;
    }
    return best;
  }

  pickMove(d, world) {
    const cands = [];
    for (const m of this.moves) {
      if ((this.moveCd[m.id] || 0) > 0) continue;
      if (m.kind === 'tether' && this.tether) continue;
      if (m.kind === 'echo' && (!this.seen || this.seenAge > 2.5)) continue;
      if (m.kind === 'heal' || m.kind === 'buff') {
        if (!this.findAlly(world, m)) continue;
      }
      if (m.kind === 'charge') {
        const lo = m.minRange ?? this.def.reach * 1.2;
        const hi = m.chargeRange || m.reach;
        if (d < lo || d > hi) continue;
      } else {
        if (d > m.reach) continue;
        if (m.minRange && d < m.minRange) continue;
      }
      let w = m.weight || 1;
      if (m.kind === 'echo' && this.seenAge < 1.2) w *= 3;
      if (m.id === 'shift' && this.seen && this.seen.kind === 'dash' && this.seenAge < 1.2) w *= 3;
      if (m.kind === 'nova' && d < m.reach) w *= 2;
      if (m.kind === 'heal' && this.hp < this.maxHp * 0.5) w *= 1.5;
      cands.push({ m, w });
    }
    if (!cands.length) return null;
    let total = 0;
    for (const c of cands) total += c.w;
    let roll = this.rng.next() * total;
    for (const c of cands) {
      roll -= c.w;
      if (roll <= 0) return c.m;
    }
    return cands[cands.length - 1].m;
  }

  comboMove() {
    for (const m of this.moves) if (m.kind === 'arc') return m;
    return this.moves[0];
  }

  // ----------------------------------------------------------------- attack
  beginAttack(world, d, ang, move) {
    const D = this.def;
    const m = move || this.moves[0];
    if (!m) return;
    const charge = m.kind === 'charge';
    const comboK = this.comboN > 0 ? (D.comboWind || 0.7) : 1;
    let aim = ang;
    // A mirror's dash copy locks onto the direction the player dashed.
    const copyDash = m.id === 'shift' && this.seen && this.seen.kind === 'dash' && this.seenAge < 1.5;
    if (copyDash) aim = this.seen.angle;
    this.atk = {
      m, id: m.id, moveKind: m.kind,
      kind: charge ? 'charge' : 'melee',
      wind: (m.wind ?? D.wind) * this.windMul * comboK,
      hit: m.hit ?? D.hit,
      recover: (m.recover ?? D.recover) * this.recoverMul,
      ang: aim,
      lock: charge || !!m.lock || copyDash,
      tokenless: !!m.tokenless,
      dmg: m.dmg ?? 1,
      reach: m.reach ?? D.reach,
      arc: m.arc ?? D.arc ?? 2,
      lunge: m.lunge ?? D.lunge ?? 10,
      knock: m.knock ?? 1,
      chargeSpeed: m.chargeSpeed ?? D.chargeSpeed ?? 280,
      blast: m.blast ?? D.blast ?? 30,
      count: m.count ?? 1,
      spread: m.spread ?? 0,
      projSpeed: m.projSpeed ?? D.projSpeed ?? 150,
      lead: m.lead ?? D.lead ?? 0,
    };
    this.st = 'wind';
    this.t = 0;
    this.did = false;
    this.chargeHit = false;
    this.glintDone = false;
    this.moveCd[m.id] = (m.cd ?? ((m.recover ?? D.recover) + 0.7)) * (0.9 + this.rng.next() * 0.2);
    world.audio.play('tele');
  }

  decideFollowup(d) {
    const D = this.def;
    const canCombo = this.atk.kind !== 'charge'
      && this.atk.moveKind === 'arc'
      && this.comboN < (D.combo || 0)
      && d < (this.atk.reach || D.reach) * 2.4;
    this.again = canCombo && this.rng.chance((D.comboChance || 0) * (this.enraged ? 1.3 : 1));
    this.retreatNext = !this.again && this.rng.chance(D.retreat || 0);
  }

  enrage(world) {
    this.enraged = true;
    this.speed *= 1.15;
    this.windMul *= 0.82;
    this.recoverMul *= 0.9;
    world.addText(this.x, this.y - 22, 'ENRAGED', '#ff5d6c', 6);
    world.particles.ring(this.x, this.y, '#ff5d6c', 12, 44, 0.3);
    world.audio.play('crit', -0.2);
    world.shake = Math.max(world.shake, 4);
    // Volatile elites detonate on enrage too, with a short tell.
    if (this.affix === 'volatile' && !this.pendingBlast) {
      this.pendingBlast = { x: this.x, y: this.y, t: 0.5, radius: 30, dmg: this.dmg * 0.5 };
    }
  }

  blink(world, p, ang) {
    const b = world.bounds;
    const a = ang + Math.PI + this.strafe * 0.6;
    const nx = clamp(p.x + Math.cos(a) * this.def.reach * 0.9, b.x + this.r, b.x + b.w - this.r);
    const ny = clamp(p.y + Math.sin(a) * this.def.reach * 0.9, b.y + this.r, b.y + b.h - this.r);
    world.particles.ring(this.x, this.y, this.def.accent, 8, 24, 0.25);
    this.x = nx; this.y = ny;
    world.particles.ring(this.x, this.y, this.def.accent, 10, 30, 0.3);
    world.audio.play('dash', -0.35);
    this.blinkCd = 2.2 + this.rng.next() * 1.2;
    this.cd = Math.max(this.cd, 0.3);
  }

  observePlayer(p) {
    if (p.dash && p.dash.t > 0) {
      if (this.seenKey !== 'dash' || this.seenAge > 0.6) {
        this.seen = { kind: 'dash', angle: Math.atan2(p.dash.dy, p.dash.dx), age: 0 };
        this.seenKey = 'dash';
        this.seenAge = 0;
      }
    } else if (p.atk && p.atk.t >= 0) {
      const key = `atk${p.atk.chain}`;
      if (this.seenKey !== key || this.seenAge > 0.5) {
        this.seen = { kind: 'attack', chain: p.atk.chain, angle: p.atk.angle, age: 0 };
        this.seenKey = key;
        this.seenAge = 0;
      }
    }
  }

  // ---------------------------------------------------------------- strikes
  performStrike(world, ang, d) {
    switch (this.atk.moveKind) {
      case 'slam': this.strikeSlam(world, ang); break;
      case 'shot': this.strikeShot(world); break;
      case 'nova': this.strikeNova(world); break;
      case 'blast': this.strikeBlast(world); break;
      case 'lob': this.strikeLob(world); break;
      case 'tether': this.strikeTether(world); break;
      case 'heal': this.strikeHeal(world); break;
      case 'buff': this.strikeBuff(world); break;
      case 'echo': this.strikeEcho(world, ang); break;
      default: this.strikeArc(world, ang); break;
    }
  }

  meleeHit(world, ang, reach, arc, dmg, opts = {}) {
    const p = world.player;
    if (!p || !p.alive) return false;
    const d0 = dist(this.x, this.y, p.x, p.y);
    const step = Math.min(opts.step ?? 12, Math.max(0, d0 - reach * 0.5));
    if (step > 0) {
      this.x += Math.cos(ang) * step;
      this.y += Math.sin(ang) * step;
    }
    const dd = dist(this.x, this.y, p.x, p.y);
    if (dd > reach + p.r) return false;
    const da = wrapAngle(Math.atan2(p.y - this.y, p.x - this.x) - ang);
    if (Math.abs(da) > arc / 2) return false;
    p.hurt(dmg, this.x, this.y, world);
    world.shake = Math.max(world.shake, opts.shake ?? 6);
    world.hitstop = Math.max(world.hitstop, opts.hitstop ?? 0.05);
    return true;
  }

  strikeArc(world, ang) {
    world.audio.play('swing', -0.15);
    world.particles.burst(this.x + Math.cos(ang) * this.r, this.y + Math.sin(ang) * this.r, {
      n: 5, color: this.def.accent, speed: 40, life: 0.25, angle: ang, spread: 1.2,
    });
    this.meleeHit(world, ang, this.atk.reach, this.atk.arc, this.attackDamage(), { step: this.atk.lunge });
  }

  strikeSlam(world, ang) {
    const cx = this.x + Math.cos(ang) * 10;
    const cy = this.y + Math.sin(ang) * 10;
    world.aoe(cx, cy, this.atk.reach + 8, this.attackDamage(), 'earth', { playerOnly: true });
    world.shake = Math.max(world.shake, 10);
    world.hitstop = Math.max(world.hitstop, 0.06);
    world.particles.ring(cx, cy, '#d8b866', 14, (this.atk.reach + 8) * 1.6, 0.35);
  }

  strikeShot(world) {
    const p = world.player;
    const n = this.atk.count || 1;
    const baseA = angleTo(this.x, this.y,
      p.x + (p.vx || 0) * this.atk.lead,
      p.y + (p.vy || 0) * this.atk.lead);
    const speed = this.atk.projSpeed * (this.affix === 'swift' ? 1.15 : 1);
    for (let i = 0; i < n; i++) {
      const a = baseA + (i - (n - 1) / 2) * this.atk.spread;
      world.spawnProjectile({
        x: this.x + Math.cos(a) * this.r,
        y: this.y + Math.sin(a) * this.r,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        r: 4, dmg: this.attackDamage(), life: 3, color: this.def.accent,
        from: this,
      });
    }
    world.audio.play('cast', 0.3);
  }

  strikeNova(world) {
    const b = this.atk.blast || 34;
    world.aoe(this.x, this.y, b, this.attackDamage(), 'water', { playerOnly: true });
    world.particles.ring(this.x, this.y, this.def.accent, 12, b * 1.8, 0.3);
    world.shake = Math.max(world.shake, 5);
    world.audio.play('cast', 0.1);
  }

  strikeBlast(world) {
    const b = this.atk.blast || 40;
    world.aoe(this.x, this.y, b, this.attackDamage(), 'fire', { playerOnly: true });
    world.particles.ring(this.x, this.y, '#ffb040', 16, b * 2, 0.4);
    world.addText(this.x, this.y - 20, 'BOOM', '#ffb040', 7);
    world.shake = Math.max(world.shake, 9);
    world.hitstop = Math.max(world.hitstop, 0.06);
  }

  strikeLob(world) {
    const p = world.player;
    const b = world.bounds;
    const tx = clamp(p.x + (p.vx || 0) * 0.25, b.x + 12, b.x + b.w - 12);
    const ty = clamp(p.y + (p.vy || 0) * 0.25, b.y + 12, b.y + b.h - 12);
    this.pendingBlast = {
      x: tx, y: ty, t: 0.7, radius: this.atk.blast || 30, dmg: this.attackDamage(),
    };
    world.addText(this.x, this.y - 16, 'BOMB', this.def.accent, 5);
    world.audio.play('cast', -0.2);
  }

  tickPendingBlast(dt, world) {
    if (!this.pendingBlast) return;
    const B = this.pendingBlast;
    B.t -= dt;
    if (B.t > 0) return;
    this.pendingBlast = null;
    world.aoe(B.x, B.y, B.radius, B.dmg, 'fire', { playerOnly: true });
    world.particles.ring(B.x, B.y, '#ffb040', 12, B.radius * 1.8, 0.3);
    world.shake = Math.max(world.shake, 6);
  }

  strikeTether(world) {
    const p = world.player;
    if (p.alive && !(p.dash && p.dash.t > 0)
      && dist(this.x, this.y, p.x, p.y) <= this.atk.reach) {
      this.tether = { t: 2.6, len: 96, tick: 0 };
      this.tetherTo = { x: p.x, y: p.y };
      world.addText(p.x, p.y - 18, 'BOUND', this.def.accent, 6);
      world.particles.ring(p.x, p.y, this.def.accent, 10, 40, 0.3);
      world.audio.play('cast', -0.1);
    } else {
      world.addText(this.x, this.y - 14, 'MISS', '#8a8a9a', 5);
    }
  }

  updateTether(dt, world, p, d) {
    if (!this.tether) return;
    const T = this.tether;
    if (!p || !p.alive) { this.breakTether(world, null); return; }
    this.tetherTo = { x: p.x, y: p.y };
    T.t -= dt;
    const dd = dist(this.x, this.y, p.x, p.y);
    if ((p.dash && p.dash.t > 0) || dd > T.len + 80 || T.t <= 0) {
      this.breakTether(world, (p.dash && p.dash.t > 0) ? 'SNAP' : 'FADE');
      return;
    }
    // Slow the player and pull them back when they stretch the line.
    p.vx *= 0.86;
    p.vy *= 0.86;
    if (dd > T.len) {
      const k = Math.min(1, (dd - T.len) / 40);
      const a = angleTo(p.x, p.y, this.x, this.y);
      p.x += Math.cos(a) * 90 * k * dt;
      p.y += Math.sin(a) * 90 * k * dt;
    }
    // Visible energy crawling along the line.
    T.tick -= dt;
    if (T.tick <= 0) {
      T.tick = 0.12;
      const k = Math.sin(this.t * 17.3) * 0.5 + 0.5;
      world.particles.spawn({
        kind: 'spark',
        x: this.x + (p.x - this.x) * k,
        y: this.y + (p.y - this.y) * k,
        vx: 0, vy: 0, life: 0.2, color: this.def.accent, hot: true, size: 1,
      });
    }
  }

  breakTether(world, text) {
    if (!this.tether) return;
    const mid = this.tetherTo
      ? { x: (this.x + this.tetherTo.x) / 2, y: (this.y + this.tetherTo.y) / 2 }
      : { x: this.x, y: this.y };
    this.tether = null;
    this.tetherTo = null;
    if (text) {
      world.addText(mid.x, mid.y - 10, text, this.def.accent, 5);
      world.particles.ring(mid.x, mid.y, this.def.accent, 8, 30, 0.25);
    }
  }

  strikeHeal(world) {
    let n = 0;
    for (const o of world.enemies) {
      if (o.dead) continue;
      if (dist(this.x, this.y, o.x, o.y) > this.atk.reach) continue;
      if (o.hp >= o.maxHp) continue;
      const amt = Math.round(o.maxHp * (this.atk.m.amount || 0.2));
      o.hp = Math.min(o.maxHp, o.hp + amt);
      o.healFx = 0.45;
      world.addText(o.x, o.y - 16, `+${amt}`, '#8aff9a', 6);
      world.particles.ring(o.x, o.y, '#8aff9a', 8, 30, 0.3);
      n++;
    }
    if (n) world.audio.play('cast', 0.15);
  }

  strikeBuff(world) {
    let n = 0;
    for (const o of world.enemies) {
      if (o.dead || o === this) continue;
      if (dist(this.x, this.y, o.x, o.y) > this.atk.reach) continue;
      o.buffT = Math.max(o.buffT, 4);
      world.addText(o.x, o.y - 18, 'WARD', '#c8ff7a', 5);
      world.particles.ring(o.x, o.y, '#c8ff7a', 6, 26, 0.3);
      n++;
    }
    if (n) world.audio.play('cast', 0.05);
  }

  strikeEcho(world, ang) {
    const p = world.player;
    const seen = this.seen;
    world.audio.play('swing', -0.2);
    world.addText(this.x, this.y - 18, 'ECHO', this.def.accent, 5);
    if (!seen || seen.kind !== 'attack' || !p.chain) {
      this.meleeHit(world, ang, this.atk.reach, this.atk.arc, this.attackDamage(), { step: this.atk.lunge });
      return;
    }
    const c = p.chain[Math.min(seen.chain, p.chain.length - 1)];
    if (c && c.shot) {
      const a = seen.angle;
      world.spawnProjectile({
        x: this.x, y: this.y, vx: Math.cos(a) * 220, vy: Math.sin(a) * 220,
        r: 4, dmg: this.attackDamage(), life: 0.8, color: this.def.accent, from: this,
      });
    } else {
      const reach = (c && c.reach ? c.reach : this.atk.reach) * 0.95;
      const arc = (c && c.arc) || this.atk.arc;
      this.meleeHit(world, seen.angle, reach, arc, this.attackDamage(), { step: 8 });
    }
  }

  chargeStep(dt, world, p) {
    const a = this.atk.ang;
    this.did = true;
    const slowK = Math.max(0.3, 1 - (this.statuses.soak ? STATUS.soak.slow : 0) - (this.mudT > 0 ? 0.35 : 0));
    const sp = (this.atk.chargeSpeed || this.def.chargeSpeed || 280)
      * slowK * (this.enraged ? 1.15 : 1) * (this.chargeHit ? 0.2 : 1);
    this.x += Math.cos(a) * sp * dt;
    this.y += Math.sin(a) * sp * dt;
    if (Math.floor(this.t * 60) % 2 === 0) {
      world.particles.spawn({
        kind: 'streak', x: this.x, y: this.y, vx: 0, vy: 0, life: 0.2,
        color: this.def.accent, size: 3, hot: true,
      });
    }
    if (!this.chargeHit && p.alive && dist(this.x, this.y, p.x, p.y) < this.r + p.r + 3) {
      this.chargeHit = true;
      p.hurt(this.attackDamage(), this.x, this.y, world);
      world.shake = Math.max(world.shake, 7);
      world.hitstop = Math.max(world.hitstop, 0.04);
      world.particles.burst(this.x, this.y, {
        n: 8, color: this.def.accent, speed: 70, life: 0.3, angle: a, spread: 1.2, hot: true,
      });
    }
  }

  // Render-only jitter: deterministic, and it never consumes the gameplay RNG.
  vnoise(k) {
    const v = Math.sin(this.seed * 127.1 + this.t * 311.7 + k * 74.7) * 43758.5453;
    return v - Math.floor(v);
  }

  tickStatuses(dt, world) {
    const st = this.statuses;
    for (const k in st) {
      const s = st[k];
      s.t -= dt;
      if (k === 'burn') {
        s.tick = (s.tick || 0) - dt;
        if (s.tick <= 0) {
          s.tick = STATUS.burn.tick;
          const dmg = STATUS.burn.dmg * s.power;
          this.hp -= dmg;
          world.particles.spawn({ kind: 'spark', x: this.x, y: this.y - 2, vx: (this.vnoise(2) - 0.5) * 10, vy: -16, life: 0.4, color: STATUS.burn.color, hot: true, drag: 1.5 });
          if (this.hp <= 0 && !this.dead) { this.die(world, this.rng.next() * 6.28); return; }
        }
      } else if (k === 'shock' && this.vnoise(3) < dt * 4) {
        world.particles.spawn({ kind: 'spark', x: this.x + (this.vnoise(4) - 0.5) * 10, y: this.y - 4, vx: 0, vy: 0, life: 0.12, color: STATUS.shock.color, hot: true });
      }
      if (s.t <= 0) delete st[k];
    }
  }

  hurt(dmg, ang, world, opts = {}) {
    if (this.dead) return;
    let mul = 1;
    if (this.statuses.mark) mul *= 1 + STATUS.mark.vuln;
    const statusKind = opts.element && ELEMENTS[opts.element] && ELEMENTS[opts.element].status;
    if (statusKind) applyStatus(this, statusKind, 1);
    if (opts.element === 'earth' && this.statuses.quake) mul *= 1 + STATUS.quake.poise;
    let total = dmg * mul;

    // Elite armor affix: flat damage reduction on every hit.
    if (this.dr) total *= 1 - this.dr;

    // Sentinel shield: the front arc eats most of the blow unless staggered,
    // hit from behind, or shattered by Earth.
    let blocked = false;
    if (this.def.shield && this.st !== 'stagger' && opts.element !== 'earth') {
      if (Math.cos(ang) * this.face < 0) {
        total *= 1 - this.def.shield;
        blocked = true;
      }
    }

    this.hp -= total;
    this.hitT = 0.12;

    // poise: light hits barely dent it, finishers and heavy blows break it.
    // This is what stops a light-attack chain from stun-locking a whole wave.
    this.poiseT = 0;
    const poiseDmg = total * (opts.element === 'earth' ? 0.9 : 0.45) * (opts.poiseMul || 1)
      * (opts.heavy ? 1.7 : 1);
    this.poise -= poiseDmg;
    if (this.poise <= 0) {
      this.poise = this.maxPoise;
      if (this.staggerCd <= 0) {
        this.st = 'stagger';
        this.t = 0;
        this.stagDur = 0.75 + this.depth * 0.03;
        this.staggerCd = 2.6;
        this.atk = null;
        this.comboN = 0;
        this.again = false;
        this.retreatNext = false;
        // A clean poise break also snaps a tether.
        if (this.tether) this.breakTether(world, 'SNAP');
        world.releaseToken(this);
        world.addText(this.x, this.y - 18, 'BROKEN', '#ffe28a', 6);
        world.audio.play('crit', -0.1);
      }
    }

    // knockback
    const k = (this.def.knock || 80) * (opts.knock ? opts.knock / 80 : 1)
      * ((world.player && world.player.stats && world.player.stats.knockMul) || 1)
      * (this.affix === 'armored' ? 0.6 : 1);
    this.kx += Math.cos(ang) * k;
    this.ky += Math.sin(ang) * k;

    const tint = this.elite ? AFFIXES[this.affix].tint : this.def.accent;
    const color = opts.crit ? '#ffe66d' : '#ffd9c4';
    world.addText(this.x + (this.vnoise(5) - 0.5) * 6, this.y - this.r - 15, `${Math.round(total)}${opts.crit ? '!' : ''}`, color, opts.crit ? 7 : 5, this);
    if (blocked) world.addText(this.x, this.y - 18, 'BLOCK', '#8fd8ff', 5);

    world.particles.burst(this.x, this.y, {
      n: opts.crit ? 10 : 5, color: opts.crit ? '#ffe66d' : tint,
      speed: opts.crit ? 70 : 45, life: 0.3, angle: ang, spread: 1.6, hot: true,
    });
    if (blocked) {
      world.particles.ring(this.x - Math.cos(ang) * this.r, this.y - Math.sin(ang) * this.r, '#8fd8ff', 6, 30, 0.2);
    }

    world.audio.play(opts.crit ? 'crit' : 'hit');
    world.hitstop = Math.max(world.hitstop, opts.heavy ? 0.1 : opts.crit ? 0.09 : 0.05);
    world.shake = Math.max(world.shake, opts.heavy ? 10 : opts.crit ? 9 : 5);
    world.flash = Math.max(world.flash, opts.crit ? 0.06 : 0.03);

    if (this.hp <= 0) this.die(world, ang);
  }

  die(world, ang) {
    if (this.dead) return;
    this.dead = true;
    this.hp = 0;
    if (this.tether) this.breakTether(world, null);
    this.pendingBlast = null;
    world.releaseToken(this);
    // Bombers always detonate on death, in a smaller radius than their fuse.
    if (this.type === 'bomber') {
      world.particles.ring(this.x, this.y, '#ffb040', 12, 40, 0.3);
      world.addText(this.x, this.y - 18, 'DETONATE', '#ffb040', 5);
      world.aoe(this.x, this.y, 24, Math.max(5, this.dmg * 0.6), 'fire', { playerOnly: true });
    }
    if (this.affix === 'volatile') {
      world.particles.ring(this.x, this.y, AFFIXES.volatile.tint, 14, 52, 0.35);
      world.addText(this.x, this.y - 18, 'VOLATILE', AFFIXES.volatile.tint, 5);
      world.aoe(this.x, this.y, 34, Math.max(6, this.dmg * 0.7), 'fire', { playerOnly: true });
    }
    world.killEnemy(this, ang);
  }

  draw(ctx, time) {
    drawEnemy(ctx, this, time);
    const x = Math.round(this.x);
    const y = Math.round(this.y);

    if (this.elite) {
      const A = AFFIXES[this.affix];
      ctx.globalAlpha = 0.35 + Math.sin(time * 6 + this.seed) * 0.15;
      pxRing(ctx, x, y, this.r + 3, A.tint);
      ctx.globalAlpha = 1;
    }
    if (this.enraged) {
      ctx.globalAlpha = 0.4 + Math.sin(time * 10) * 0.2;
      pxRing(ctx, x, y, this.r + 2, '#ff5d6c');
      ctx.globalAlpha = 1;
    }
    // Hexer: a constant, unmistakable support aura (priority target).
    if (this.def.aura) {
      const k = 0.5 + Math.sin(time * 4 + this.seed) * 0.25;
      ctx.globalAlpha = k;
      pxRing(ctx, x, y, this.r + 6, '#c8ff7a');
      pxRing(ctx, x, y, this.r + 9, '#6f8a3a');
      ctx.globalAlpha = 1;
    }
    // Warded foes glow green for the duration of the buff.
    if (this.buffT > 0) {
      ctx.globalAlpha = 0.3 + Math.sin(time * 8) * 0.12;
      pxRing(ctx, x, y, this.r + 5, '#c8ff7a');
      ctx.globalAlpha = 1;
    }
    if (this.healFx > 0) {
      ctx.globalAlpha = this.healFx * 2;
      pxRing(ctx, x, y, this.r + 4 + (0.45 - this.healFx) * 20, '#8aff9a');
      ctx.globalAlpha = 1;
    }

    // Tether line: the leash you have to break.
    if (this.tether && this.tetherTo) {
      const tx = Math.round(this.tetherTo.x);
      const ty = Math.round(this.tetherTo.y);
      const fade = 0.5 + Math.sin(time * 12 + this.seed) * 0.25;
      ctx.globalAlpha = fade;
      pxLine(ctx, x, y, tx, ty, 1, this.def.accent);
      const mx = Math.round((x + tx) / 2);
      const my = Math.round((y + ty) / 2);
      pxRing(ctx, mx, my, 2 + (Math.floor(time * 8) % 2), this.def.accent);
      ctx.globalAlpha = 1;
    }

    // Delayed ground blast marker (bomber lob, volatile enrage).
    if (this.pendingBlast) {
      const B = this.pendingBlast;
      const k = clamp(1 - B.t / 0.7, 0, 1);
      const bx = Math.round(B.x);
      const by = Math.round(B.y);
      ctx.globalAlpha = 0.35 + k * 0.5;
      pxRing(ctx, bx, by, Math.max(2, Math.round(B.radius * k)), '#ffb040');
      pxRing(ctx, bx, by, Math.max(1, Math.round(B.radius * k * 0.6)), '#ffe0a0');
      pxLine(ctx, bx - 3, by, bx + 3, by, 1, '#ffb040');
      pxLine(ctx, bx, by - 3, bx, by + 3, 1, '#ffb040');
      ctx.globalAlpha = 1;
    }

    if (this.st === 'feint') {
      ctx.globalAlpha = 0.6;
      pxRing(ctx, x, y, this.r + 5, '#ffffff');
      ctx.globalAlpha = 1;
    }

    if (this.st === 'wind' && this.atk) {
      const mk = this.atk.moveKind;
      if (this.atk.kind === 'charge') {
        const a = this.atk.ang;
        const k = Math.min(1, this.t / this.atk.wind);
        const len = this.atk.m.chargeRange || this.def.chargeRange || 110;
        ctx.globalAlpha = 0.2 + k * 0.4;
        pxLine(ctx, x, y, x + Math.cos(a) * len, y + Math.sin(a) * len, 1, '#ffb070');
        ctx.globalAlpha = 1;
      } else if (this.def.shield) {
        const a = this.face > 0 ? 0 : Math.PI;
        ctx.globalAlpha = 0.5;
        pxLine(ctx, x + Math.cos(a) * this.r, y - 4, x + Math.cos(a) * this.r, y + 4, 2, '#8fd8ff');
        ctx.globalAlpha = 1;
      }
      const k = Math.min(1, this.t / this.atk.wind);
      if (mk === 'blast' || mk === 'slam' || mk === 'nova') {
        const rr = Math.max(2, Math.round((this.atk.blast || this.atk.reach + 8) * k));
        ctx.globalAlpha = 0.25 + k * 0.5;
        pxRing(ctx, x, y, rr, mk === 'slam' ? '#d8b866' : '#ffb040');
        ctx.globalAlpha = 1;
      } else if (mk === 'heal' || mk === 'buff') {
        const rr = Math.round(this.r + 6 + k * 8);
        ctx.globalAlpha = 0.3 + k * 0.4;
        pxRing(ctx, x, y, rr, mk === 'heal' ? '#8aff9a' : '#c8ff7a');
        ctx.globalAlpha = 1;
      } else if (mk === 'tether') {
        const a = this.atk.ang;
        ctx.globalAlpha = 0.25 + k * 0.35;
        pxLine(ctx, x, y, x + Math.cos(a) * this.atk.reach, y + Math.sin(a) * this.atk.reach, 1, this.def.accent);
        ctx.globalAlpha = 1;
      } else if (mk === 'shot') {
        const a = this.atk.ang;
        ctx.globalAlpha = 0.2 + k * 0.3;
        pxLine(ctx, x, y, x + Math.cos(a) * Math.min(this.atk.reach, 90), y + Math.sin(a) * Math.min(this.atk.reach, 90), 1, this.def.accent);
        ctx.globalAlpha = 1;
      }
    }
  }
}
