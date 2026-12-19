// Enemy roster and their state machines. Every attack is data with a real
// wind-up (the telegraph), a strike, and a recover window you can punish.
//
// Shared state machine:
//   chase -> wind -> strike -> recover -> (combo wind | retreat | chase)
//   poise break -> stagger -> chase
// Foes enrage below 30% hp (faster wind-ups, quicker feet). Elites carry one
// affix that scales their stats and tints their feedback. All gameplay rolls
// come from the seeded rng passed by the world, never Math.random.

import { ELEMENTS, STATUS, applyStatus } from './elements.js';
import { drawEnemy, pxRing, pxLine } from './art.js';
import { clamp, dist, angleTo, makeRng } from './rng.js';

// Each type is a role: swarm, heavy, keeper, harasser, anchor, skirmisher.
// reach/arc/wind/hit/recover are the attack data; combo/comboChance describe a
// follow-up decided once per recovery; retreat is the chance to disengage.
export const ET = {
  imp: {
    role: 'swarm',
    hp: 30, r: 6, speed: 64, dmg: 10, poise: 24, wind: 0.44, hit: 0.12, recover: 0.38,
    reach: 24, arc: 1.9, color: '#c8452f', accent: '#ff9a5e', xp: 1, knock: 90,
    lunge: 14, combo: 1, comboChance: 0.32, comboWind: 0.62, retreat: 0.12, flank: 0.55,
  },
  brute: {
    role: 'heavy',
    hp: 92, r: 11, speed: 32, dmg: 22, poise: 70, wind: 0.9, hit: 0.18, recover: 0.75,
    reach: 34, arc: 2.6, color: '#8a5a3c', accent: '#d29a6a', xp: 3, knock: 160, slam: true,
    lunge: 8, combo: 1, comboChance: 0.18, comboWind: 0.75, retreat: 0.04, flank: 0.3,
  },
  wisp: {
    role: 'keeper',
    hp: 22, r: 5, speed: 40, dmg: 9, poise: 12, wind: 0.6, hit: 0.1, recover: 0.6,
    reach: 135, ranged: true, projSpeed: 150, lead: 0.22,
    color: '#3f7f9e', accent: '#8fe0ff', xp: 2, knock: 40,
    lunge: 0, combo: 0, comboChance: 0, retreat: 0.45, flank: 0.8,
  },
  shade: {
    role: 'harasser',
    hp: 46, r: 7, speed: 70, dmg: 13, poise: 30, wind: 0.55, hit: 0.14, recover: 0.45,
    reach: 28, arc: 2.1, color: '#5a4470', accent: '#b38ad8', xp: 2, knock: 110, blink: true,
    lunge: 12, combo: 1, comboChance: 0.4, comboWind: 0.6, retreat: 0.2, flank: 0.9,
  },
  sentinel: {
    role: 'anchor',
    hp: 130, r: 12, speed: 30, dmg: 18, poise: 95, wind: 0.85, hit: 0.2, recover: 0.8,
    reach: 40, arc: 2.3, color: '#7a6a4a', accent: '#d8b866', xp: 3, knock: 140,
    slam: true, shield: 0.45,
    lunge: 10, combo: 1, comboChance: 0.3, comboWind: 0.7, retreat: 0.06, flank: 0.2,
  },
  charger: {
    role: 'skirmisher',
    hp: 50, r: 7, speed: 88, dmg: 15, poise: 26, wind: 0.42, hit: 0.14, recover: 0.55,
    reach: 28, arc: 1.6, color: '#8a3a5a', accent: '#ff7ad8', xp: 2, knock: 110,
    charge: true, chargeRange: 140, chargeWind: 0.55, chargeHit: 0.42, chargeRecover: 0.8, chargeSpeed: 330,
    lunge: 18, combo: 1, comboChance: 0.25, comboWind: 0.6, retreat: 0.3, flank: 0.7,
  },
};

// Elite affixes. One per elite; stats scale multiplicatively on top of the
// depth scaling and the tint colors the feedback (hit sparks, death burst).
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

    this.maxHp = Math.round(d.hp * (1 + (depth - 1) * 0.22));
    this.hp = this.maxHp;
    this.maxPoise = d.poise;
    this.poise = d.poise;
    this.dmg = d.dmg * (1 + (depth - 1) * 0.12);
    this.speed = d.speed;
    this.st = 'chase';
    this.t = 0;
    this.cd = 0.3 + r.next() * 0.6;
    this.hitT = 0;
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
    this.def = { ...this.def, accent: A.tint, xp: (this.def.xp || 1) * 2 };
  }

  update(dt, world) {
    if (this.dead) return;
    this.t += dt;
    if (this.hitT > 0) this.hitT -= dt;
    if (this.staggerCd > 0) this.staggerCd -= dt;
    if (this.mudT > 0) this.mudT -= dt;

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

    // Facing is committed during an attack: dashing behind a wind-up is a
    // real advantage (and the sentinel's shield has a back).
    if (this.st === 'chase' || this.st === 'retreat') {
      if (Math.abs(Math.cos(ang)) > 0.2) this.face = Math.cos(ang) > 0 ? 1 : -1;
    }

    switch (this.st) {
      case 'chase': {
        this.cd -= dt;
        if (this.blinkCd > 0) this.blinkCd -= dt;

        // A harasser blinks to a flanking spot instead of walking the whole way.
        if (this.def.blink && this.blinkCd <= 0 && p.alive && d > this.def.reach * 1.5) {
          this.blink(world, p, ang);
        }

        const want = this.def.ranged ? this.def.reach * 0.7 : this.def.reach * 0.8;
        const slowK = Math.max(0.2, 1 - (this.statuses.soak ? STATUS.soak.slow : 0) - (this.mudT > 0 ? 0.35 : 0));
        const sp = this.speed * slowK * (this.enraged ? 1.12 : 1);

        if (d > want) {
          // Flank offset curves the approach so a pack surrounds instead of stacking.
          const orbit = this.flank * clamp(1 - d / (want * 3), 0, 1);
          const ma = ang + orbit;
          this.x += Math.cos(ma) * sp * dt;
          this.y += Math.sin(ma) * sp * dt;
        } else if (this.def.ranged && d < want * 0.55) {
          this.x -= Math.cos(ang) * sp * 0.7 * dt;
          this.y -= Math.sin(ang) * sp * 0.7 * dt;
        } else {
          // In the pocket: strafe to a flank and hold the range band.
          this.x += Math.cos(ang + Math.PI / 2) * this.strafe * sp * 0.55 * dt;
          this.y += Math.sin(ang + Math.PI / 2) * this.strafe * sp * 0.55 * dt;
        }

        const chargeReady = this.def.charge && d > this.def.reach * 1.3 && d < this.def.chargeRange;
        const inRange = d < this.def.reach || chargeReady;
        if (inRange && this.cd <= 0 && p.alive && world.takeToken(this)) {
          this.beginAttack(world, d, ang, chargeReady ? 'charge' : 'melee');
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
          this.cd = 0.25 + this.rng.next() * 0.4;
        }
        break;
      }
      case 'wind': {
        if (!this.atk.lock && this.atk.ang != null) this.atk.ang = ang;
        if (!this.glintDone && this.t >= this.atk.wind * 0.6) {
          this.glintDone = true;
          world.particles.ring(this.x, this.y, this.def.accent, 8, 28, 0.2);
        }
        if (this.t >= this.atk.wind) {
          this.st = 'strike';
          this.t = 0;
          this.did = false;
          this.chargeHit = false;
        }
        break;
      }
      case 'strike': {
        if (this.atk.kind === 'charge') {
          this.chargeStep(dt, world, p);
        } else if (!this.did) {
          this.did = true;
          this.strike(world, ang, d);
        }
        if (this.t >= this.atk.hit) {
          this.st = 'recover';
          this.t = 0;
          this.decideFollowup(d);
          // Ranged foes hand the token back early so the pack keeps pressing.
          if (this.def.ranged) world.releaseToken(this);
        }
        break;
      }
      case 'recover': {
        // The follow-up was decided once on entering recover; never per frame.
        if (this.again && world.player.alive && this.t >= this.atk.recover * 0.35) {
          this.again = false;
          this.comboN++;
          this.beginAttack(world, d, ang,
            this.def.charge && d > this.def.reach * 1.3 ? 'charge' : 'melee');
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
            this.cd = (0.3 + this.rng.next() * 0.7) * (this.enraged ? 0.7 : 1);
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

  beginAttack(world, d, ang, kind) {
    const D = this.def;
    const charge = kind === 'charge' && D.charge;
    const comboK = this.comboN > 0 ? (D.comboWind || 0.7) : 1;
    this.atk = {
      kind: charge ? 'charge' : 'melee',
      wind: (charge ? D.chargeWind : D.wind) * this.windMul * comboK,
      hit: charge ? D.chargeHit : D.hit,
      recover: (charge ? D.chargeRecover : D.recover) * this.recoverMul,
      ang,
      lock: charge,
    };
    this.st = 'wind';
    this.t = 0;
    this.did = false;
    this.chargeHit = false;
    this.glintDone = false;
    world.audio.play('tele');
  }

  decideFollowup(d) {
    const D = this.def;
    const canCombo = this.atk.kind !== 'charge'
      && this.comboN < (D.combo || 0)
      && d < D.reach * 2.4;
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

  chargeStep(dt, world, p) {
    const a = this.atk.ang;
    this.did = true;
    const slowK = Math.max(0.3, 1 - (this.statuses.soak ? STATUS.soak.slow : 0) - (this.mudT > 0 ? 0.35 : 0));
    const sp = (this.def.chargeSpeed || 280) * slowK * (this.enraged ? 1.15 : 1) * (this.chargeHit ? 0.2 : 1);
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
      p.hurt(this.dmg, this.x, this.y, world);
      world.shake = Math.max(world.shake, 7);
      world.hitstop = Math.max(world.hitstop, 0.04);
      world.particles.burst(this.x, this.y, {
        n: 8, color: this.def.accent, speed: 70, life: 0.3, angle: a, spread: 1.2, hot: true,
      });
    }
  }

  strike(world, ang, d) {
    const p = world.player;
    if (this.def.ranged) {
      // Lead the target: a straight-line shot is trivially outrun by a bow.
      const lead = this.def.lead || 0;
      const tx = p.x + (p.vx || 0) * lead;
      const ty = p.y + (p.vy || 0) * lead;
      const a = angleTo(this.x, this.y, tx, ty);
      const speed = (this.def.projSpeed || 120) * (this.affix === 'swift' ? 1.15 : 1);
      world.spawnProjectile({
        x: this.x, y: this.y,
        vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
        r: 4, dmg: this.dmg, life: 3, color: this.def.accent,
        from: this,
      });
      world.audio.play('cast', 0.3);
      return;
    }
    world.audio.play('swing', -0.15);
    world.particles.burst(this.x + Math.cos(ang) * this.r, this.y + Math.sin(ang) * this.r, {
      n: 5, color: this.def.accent, speed: 40, life: 0.25, angle: ang, spread: 1.2,
    });
    if (!p.alive) return;
    // step into the blow so a foe that wound up in range actually connects
    const step = Math.min(this.def.lunge || 12, Math.max(0, d - this.def.reach * 0.5));
    this.x += Math.cos(ang) * step;
    this.y += Math.sin(ang) * step;
    const dd = dist(this.x, this.y, p.x, p.y);
    if (dd > this.def.reach + p.r) return;
    let da = Math.atan2(p.y - this.y, p.x - this.x) - ang;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    if (Math.abs(da) > (this.def.arc || 2) / 2) return;
    if (this.def.slam) {
      world.aoe(this.x, this.y, this.def.reach + 8, this.dmg, 'earth', { from: this, playerOnly: true });
    } else {
      p.hurt(this.dmg, this.x, this.y, world);
    }
    world.shake = Math.max(world.shake, this.def.slam ? 10 : 6);
    world.hitstop = Math.max(world.hitstop, 0.05);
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
          world.addText(this.x + (this.vnoise(1) - 0.5) * 8, this.y - 10, `${Math.round(dmg)}`, STATUS.burn.color, 5);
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

    // poise
    const poiseDmg = total * (opts.element === 'earth' ? 1.2 : 0.7) * (opts.poiseMul || 1);
    this.poise -= poiseDmg;
    if (this.poise <= 0) {
      this.poise = this.maxPoise;
      if (this.staggerCd <= 0) {
        this.st = 'stagger';
        this.t = 0;
        this.stagDur = 0.9 + this.depth * 0.04;
        this.staggerCd = 2.2;
        this.atk = null;
        this.comboN = 0;
        this.again = false;
        this.retreatNext = false;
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
    world.addText(this.x + (this.vnoise(5) - 0.5) * 6, this.y - 12, `${Math.round(total)}${opts.crit ? '!' : ''}`, color, opts.crit ? 7 : 5);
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
    world.releaseToken(this);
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
    if (this.st === 'wind' && this.atk) {
      if (this.atk.kind === 'charge') {
        const a = this.atk.ang;
        const k = Math.min(1, this.t / this.atk.wind);
        ctx.globalAlpha = 0.2 + k * 0.4;
        pxLine(ctx, x, y, x + Math.cos(a) * this.def.chargeRange, y + Math.sin(a) * this.def.chargeRange, 1, '#ffb070');
        ctx.globalAlpha = 1;
      } else if (this.def.shield) {
        const a = this.face > 0 ? 0 : Math.PI;
        ctx.globalAlpha = 0.5;
        pxLine(ctx, x + Math.cos(a) * this.r, y - 4, x + Math.cos(a) * this.r, y + 4, 2, '#8fd8ff');
        ctx.globalAlpha = 1;
      }
    }
  }
}
