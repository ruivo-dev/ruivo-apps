// The Riftwalker: one controller, six weapon families. Movement, dash and the
// attack timeline are shared; the hero's chain data and weapon type decide
// what a swing actually does.
//
// The kit now has four offensive verbs:
//   light   J / Z      the hero chain (unchanged)
//   heavy   L          hold to charge, release to commit (HEAVY_KITS)
//   special E / C      35 Rift Charge, hero verb (SPECIALS)
//   ult     Q          100 Rift Charge, arena payoff (ULTS)
// Rift Charge (0..100) is built by landing hits and kills and is exposed as
// `charge` / `maxCharge`. skills.js owns the verb data; this file owns timing,
// resources and hit resolution.

import { ELEMENTS, applyStatus } from './elements.js';
import { HEROES } from './heroes.js';
import { drawPlayer, swingPhase } from './art.js';
import { clamp, dist, angleTo } from './rng.js';
import { heavyFor, specialFor, ultimateFor } from './skills.js';

const TAU = Math.PI * 2;
const HEAVY_MAX_CHARGE = 0.5; // seconds of hold for a full heavy
const CHARGE_PER_HIT = 3;
const CHARGE_PER_KILL = 10;
const CHARGE_PER_SHOT_HIT = 2;

export class Player {
  constructor(x, y, hero = HEROES.ember) {
    this.hero = hero;
    this.heroId = hero.id;
    this.wtype = hero.wtype;
    this.element = hero.element;
    this.infuse = null;
    this.chain = hero.chain;
    this.tier = 1;
    this.range = hero.range;

    this.x = x; this.y = y;
    this.vx = 0; this.vy = 0;
    this.r = 6;
    this.maxHp = hero.hp; this.hp = hero.hp;
    this.speed = hero.speed;
    this.dirAngle = 0;
    this.moving = 0;
    this.iframes = 0;
    this.hurtT = 0;
    this.kills = 0;
    this.trail = [];
    this.bob = 0;

    // Two dashes, like a Hades starter kit: dashing is a read, not a reset.
    this.dash = { charges: 2, max: 2, cd: 0, t: 0, dx: 0, dy: 0, hit: null };
    this.atk = { t: -1, dur: 0, chain: 0, angle: 0, hit: null, lungeX: 0, lungeY: 0 };
    this.chainT = 0;
    this.atkQueued = false;
    this.castCd = 0;

    // Rift Charge and the verb shelf.
    this.charge = 0;
    this.maxCharge = 100;
    this.specialCd = 0;
    this.ultCd = 0;
    this.heavyCd = 0;
    this.charging = false;
    this.chargeT = 0;
    this.heavyCharge = 0; // 0..1, for a future HUD
    this.heavyQueued = false;
    this.dashAtkBuff = 0;
    // Stamina: every weapon verb spends it, so mashing runs you dry.
    this.maxStamina = 100;
    this.stamina = 100;
    this.staDelay = 0;
    this.winded = 0;
    // Death Defiance: one Hades-style revive per run.
    this.defiances = 1;
    this.maxDefiances = 1;
    this.fields = [];
    this.special = specialFor(hero.id);
    this.ultimate = ultimateFor(hero.id);
    this.specialName = this.special.name;
    this.ultName = this.ultimate.name;
    this._lastKills = 0;
    this._shotSeen = new WeakMap();

    this.stats = {
      dmgMul: 1,
      speedMul: 1,
      crit: 0.08,
      maxDash: 2,
      dashRegen: 1.6,
      lifesteal: 0,
      castCdMul: 1,
      knockMul: 1,
      armor: 0,
      chargeMul: 1,
      skillCdMul: 1,
    };
  }

  get alive() { return this.hp > 0; }
  get weaponName() { return this.hero.tierNames[Math.min(2, this.tier - 1)]; }
  tierMul() { return 1 + (this.tier - 1) * 0.25; }

  faceNearest(world) {
    let best = null;
    let bd = this.wtype === 'bow' ? 260 : 90;
    for (const e of world.enemies) {
      if (e.dead) continue;
      const d = dist(this.x, this.y, e.x, e.y);
      if (d < bd) { bd = d; best = e; }
    }
    if (best) this.dirAngle = angleTo(this.x, this.y, best.x, best.y);
  }

  update(dt, input, world) {
    if (this.hp <= 0) return;

    if (this.iframes > 0) this.iframes -= dt;
    if (this.hurtT > 0) this.hurtT -= dt;
    if (this.castCd > 0) this.castCd -= dt;
    if (this.chainT > 0) this.chainT -= dt; else if (this.atk.kind !== 'heavy') this.atk.chain = 0;
    if (this.specialCd > 0) this.specialCd -= dt;
    if (this.ultCd > 0) this.ultCd -= dt;
    if (this.heavyCd > 0) this.heavyCd -= dt;
    if (this.dashAtkBuff > 0) this.dashAtkBuff -= dt;

    if (this.winded > 0) this.winded -= dt;
    if (this.staDelay > 0) this.staDelay -= dt;
    else this.stamina = Math.min(this.maxStamina, this.stamina + 40 * dt);

    if (this.dash.charges < this.dash.max) {
      this.dash.cd -= dt;
      if (this.dash.cd <= 0) {
        this.dash.charges++;
        this.dash.cd = this.stats.dashRegen;
      }
    }

    for (let i = this.trail.length - 1; i >= 0; i--) {
      this.trail[i].life -= dt;
      if (this.trail[i].life <= 0) this.trail.splice(i, 1);
    }

    this.trackCharge(world);
    this.tickFields(dt, world);

    // Heavy is a held charge: press starts the wind-up, release commits.
    if (this.charging) {
      if (input.held('heavy')) {
        this.chargeT = Math.min(this.chargeT + dt, HEAVY_MAX_CHARGE);
        this.heavyCharge = this.chargeT / HEAVY_MAX_CHARGE;
        this.chargeFx(world);
        if (this.chargeT >= HEAVY_MAX_CHARGE) this.releaseHeavy(world);
      } else {
        this.releaseHeavy(world);
      }
    } else if (input.tap('heavy')) {
      this.startHeavy(world);
    }

    const ax = input.axis();

    if (this.dash.t > 0) {
      if (this.dash.t > 0) {
        this.dash.t -= dt;
        if (this.dash.t <= 0) {
          const f = this.evoFlags || {};
          if (f.dashRefund && this.dash.hit && this.dash.hit.size) {
            this.dash.charges = Math.min(this.dash.max, this.dash.charges + 1);
          }
          if (this.atkQueued) { this.atkQueued = false; this.tryAttack(world); }
        }
      }
      this.x += this.dash.dx * dt * (0.6 + 0.4 * (this.dash.t / 0.16));
      this.y += this.dash.dy * dt * (0.6 + 0.4 * (this.dash.t / 0.16));
      if (Math.floor(this.dash.t * 60) % 2 === 0) {
        this.trail.push({ x: this.x, y: this.y, life: 0.22, max: 0.22 });
      }
      if (this.dash.hit) {
        for (const e of world.enemies) {
          if (e.dead || this.dash.hit.has(e)) continue;
          if (dist(this.x, this.y, e.x, e.y) < e.r + 10) {
            this.dash.hit.add(e);
            const dmg = ELEMENTS[this.element].dash.dmg * this.stats.dmgMul;
            world.damageEnemy(e, dmg, this.dirAngle, { element: this.element, knock: 60 });
          }
        }
      }
    } else {
      let moveK = 1;
      if (this.charging) moveK = 0.2;
      else if (this.atk.t >= 0) {
        if (this.atk.kind === 'heavy') {
          moveK = this.atk.t < this.atk.a0 ? 0.1 : this.atk.t < this.atk.a1 ? 0.06 : 0.35;
        } else {
          moveK = this.wtype === 'bow' ? 0.45 : 0.28;
        }
      }
      const sp = this.speed * this.stats.speedMul * moveK * (this.winded > 0 ? 0.65 : 1);
      const tvx = ax.x * sp;
      const tvy = ax.y * sp;
      const rate = ax.m > 0 ? 12 : 16;
      this.vx += (tvx - this.vx) * (1 - Math.exp(-rate * dt));
      this.vy += (tvy - this.vy) * (1 - Math.exp(-rate * dt));
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      if (ax.m > 0) {
        this.dirAngle = Math.atan2(ax.y, ax.x);
        this.moving = 1;
      } else {
        this.moving = 0;
      }
    }

    if (this.atk.t >= 0 && this.atk.lungeX
      && (this.atk.kind !== 'heavy' || this.atk.t >= this.atk.a0)) {
      this.x += this.atk.lungeX * dt;
      this.y += this.atk.lungeY * dt;
      this.atk.lungeX *= 0.8;
      this.atk.lungeY *= 0.8;
    }

    if (this.atk.t >= 0) {
      this.atk.t += dt;
      const heavy = this.atk.kind === 'heavy';
      const c = heavy ? this.atk.data : this.chain[Math.min(this.atk.chain, this.chain.length - 1)];
      const a0 = heavy ? this.atk.a0 : c.a0;
      const a1 = heavy ? this.atk.a1 : c.a1;
      if (this.atk.hit === null && this.atk.t >= a0) {
        this.atk.hit = new Set();
        if (heavy) {
          this.heavyImpact(world, c);
        } else {
          world.audio.play('swing', this.atk.chain * 0.12);
          if (c.shot) this.shoot(world, c);
          // tier-3 finishers detonate
          if (this.tier >= 3 && this.atk.chain === this.chain.length - 1) {
            world.aoe(this.x + Math.cos(this.atk.angle) * 18, this.y + Math.sin(this.atk.angle) * 18,
              30, 9 * this.stats.dmgMul, this.element, { knock: 100 });
          }
        }
      }
      if (!heavy && !c.shot && this.atk.hit && this.atk.t <= a1) this.sweep(world, c);
      if (this.atk.t >= this.atk.dur) {
        this.atk.t = -1;
        this.atk.hit = null;
        if (this.heavyQueued) { this.heavyQueued = false; this.startHeavy(world); }
      } else if (!heavy && this.atkQueued && this.atk.t >= a1) {
        this.atkQueued = false;
        this.tryAttack(world);
      }
    }

    if (input.tap('light', 0.22)) this.tryAttack(world);
    // hold to keep the chain going
    if (input.held('light')) {
      if (this.atk.t >= 0) this.atkQueued = true;
      else this.tryAttack(world);
    }
    if (input.tap('dash')) this.tryDash(input, world);
    if (input.tap('cast')) this.tryCast(world);
    if (input.tap('special')) this.trySpecial(world);
    if (input.tap('ult')) this.tryUltimate(world);

    if (!this.moving && this.atk.t < 0) this.faceNearest(world);

    const b = world.bounds;
    this.x = clamp(this.x, b.x + this.r, b.x + b.w - this.r);
    this.y = clamp(this.y, b.y + this.r, b.y + b.h - this.r);
  }

  tryAttack(world) {
    if (this.charging) return;
    if (this.dash.t > 0) { this.atkQueued = true; return; }
    if (!this.spendStamina(5, world)) return;
    if (this.atk.t >= 0 && this.atk.kind === 'heavy') return;
    const len = this.chain.length;
    let chain = 0;
    if (this.atk.t >= 0) {
      const cur = this.chain[Math.min(this.atk.chain, len - 1)];
      if (this.atk.t <= cur.a1) { this.atkQueued = true; return; }
      chain = (this.atk.chain + 1) % len;
    } else if (this.chainT > 0) {
      chain = (this.atk.chain + 1) % len;
    }
    const c = this.chain[chain];
    const dashAtk = this.dashAtkBuff > 0;
    if (dashAtk) this.dashAtkBuff = 0;
    this.atk = {
      t: 0, dur: c.dur, chain, angle: this.dirAngle, hit: null, kind: 'light', dashAtk,
      lungeX: Math.cos(this.dirAngle) * c.lunge,
      lungeY: Math.sin(this.dirAngle) * c.lunge,
    };
    this.chainT = c.dur + 0.35;
    this.faceNearest(world);
    this.atk.angle = this.dirAngle;
  }

  sweep(world, c) {
    const dashAtk = !!this.atk.dashAtk;
    const reach = (c.reach + (dashAtk ? 8 : 0)) * this.tierMul();
    const f = this.evoFlags || {};
    const isFinisher = c === this.chain[this.chain.length - 1];
    const arc = (isFinisher && f.finisher360 ? Math.PI * 2 : c.arc) + (dashAtk ? 0.5 : 0);
    // Hits resolve along the swept blade path, not the whole cone at once.
    const sweeping = this.wtype === 'blade' || this.wtype === 'scythe';
    let start = 0, sweptTo = 0, canHit = true;
    if (sweeping) {
      const ph = swingPhase(this);
      const span = isFinisher ? 1.5 : 1.25;
      start = this.atk.angle - span;
      sweptTo = Math.max(0, ph.k * span * 2);
      canHit = ph.phase !== 'wind';
    }
    for (const e of world.enemies) {
      if (e.dead || this.atk.hit.has(e)) continue;
      const d = dist(this.x, this.y, e.x, e.y);
      if (d > reach + e.r) continue;
      const ea = Math.atan2(e.y - this.y, e.x - this.x);
      let da = ea - this.atk.angle;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) > arc / 2) continue;
      if (sweeping) {
        if (!canHit) continue;
        const sd = Math.atan2(Math.sin(ea - start), Math.cos(ea - start));
        if (sd < -0.2 || sd > sweptTo + 0.2) continue;
      }
      this.atk.hit.add(e);
      const crit = this._nextCrit || this.rollCrit(world);
      this._nextCrit = false;
      const critMul = f.critMul || 1.8;
      let dmg = c.dmg * this.stats.dmgMul * this.tierMul() * (crit ? critMul : 1) * (dashAtk ? 1.3 : 1);
      if (crit && f.executeBelow && e.hp / e.maxHp <= f.executeBelow) dmg *= 3;
      const ang = Math.atan2(e.y - this.y, e.x - this.x);
      world.damageEnemy(e, dmg, ang, {
        element: this.element,
        infuse: this.infuse,
        crit,
        chain: c.chain,
        poiseMul: (isFinisher ? (f.finisherPoiseMul || 1) : 1) * (this.wtype === 'fist' ? 1.4 : 1),
        heavy: isFinisher,
      });
      if (f.burnSpread && (this.element === 'fire' || this.infuse === 'fire')) {
        for (const o of world.enemies) {
          if (!o.dead && o !== e && dist(e.x, e.y, o.x, o.y) < 46) applyStatus(o, 'burn', f.burnPower || 1);
        }
      }
      if (isFinisher && f.detonateBurn && e.statuses && e.statuses.burn) {
        delete e.statuses.burn;
        world.aoe(e.x, e.y, f.detonateBurn, 8 * this.stats.dmgMul, 'fire', { knock: 70 });
      }
      if (isFinisher && f.finisherPull) {
        e.kx -= Math.cos(ang) * f.finisherPull;
        e.ky -= Math.sin(ang) * f.finisherPull;
        if (f.mudOnPull && e.statuses && e.statuses.soak) e.mudT = 2.5;
      }
      if (isFinisher && f.finisherWave) {
        world.spawnProjectile({
          x: this.x, y: this.y, vx: Math.cos(ang) * 300, vy: Math.sin(ang) * 300,
          r: 8, dmg: c.dmg * this.stats.dmgMul, life: 0.55, color: '#3aa0ff',
          from: 'player', element: 'water', pierce: true,
        });
      }
      if (this.stats.lifesteal && this.hp < this.maxHp) {
        this.hp = Math.min(this.maxHp, this.hp + dmg * this.stats.lifesteal);
      }
      this.gainCharge(world, dashAtk ? 5 : CHARGE_PER_HIT);
    }
  }

  shoot(world, c) {
    const f = this.evoFlags || {};
    const n = (c.shots || 1) + (c.extraShots || 0);
    const a = this.atk.angle;
    const el = ELEMENTS[this.element] || ELEMENTS.fire;
    for (let i = 0; i < n; i++) {
      const spread = n > 1 ? (i - (n - 1) / 2) * 0.1 : 0;
      const aa = a + spread;
      world.spawnProjectile({
        x: this.x + Math.cos(aa) * 8,
        y: this.y + Math.sin(aa) * 8,
        vx: Math.cos(aa) * 280,
        vy: Math.sin(aa) * 280,
        r: 5,
        dmg: c.dmg * this.stats.dmgMul * this.tierMul(),
        life: (c.reach || 180) / 280,
        color: el.glow,
        from: 'player',
        element: this.element,
        infuse: this.infuse,
        pierce: true,
        pierceLeft: c.pierce || 0,
        chainShot: f.chainShot || 0,
        shock: !!f.shockOnHit || this.wtype === 'wand',
        mark: !!f.markOnHit,
        split: f.splitOnHit || 0,
        riftCharge: true,
      });
    }
  }

  tryDash(input, world) {
    if (this.dash.charges <= 0 || this.dash.t > 0) return;
    // Attack -> dash cancel: allowed from the active window on. Heavy commits
    // through its whole active window, light only needs a0.
    if (this.atk.t >= 0) {
      const heavy = this.atk.kind === 'heavy';
      const c = heavy ? this.atk.data : this.chain[Math.min(this.atk.chain, this.chain.length - 1)];
      const a0 = heavy ? this.atk.a0 : c.a0;
      const a1 = heavy ? this.atk.a1 : c.a1;
      if (this.atk.t < a0 || (heavy && this.atk.t < a1)) return;
      this.atk.t = -1;
      this.atk.hit = null;
    }
    if (this.charging) { this.charging = false; this.chargeT = 0; this.heavyCharge = 0; }
    this.heavyQueued = false;
    // Dash -> attack window: the next light swing gets extra reach and damage.
    this.dashAtkBuff = 0.45;
    const ax = input.axis();
    const a = ax.m > 0 ? Math.atan2(ax.y, ax.x) : this.dirAngle;
    this.dash.charges--;
    if (this.dash.charges === this.dash.max - 1) this.dash.cd = this.stats.dashRegen;
    this.dash.t = 0.16;
    this.dash.dx = Math.cos(a) * 260;
    this.dash.dy = Math.sin(a) * 260;
    this.dash.hit = new Set();
    this.iframes = Math.max(this.iframes, 0.12);
    this.dirAngle = a;
    this.trail.push({ x: this.x, y: this.y, life: 0.22, max: 0.22 });
    const f = this.evoFlags || {};
    if (f.dashResetFinisher) this.chainT = 0;
    if (f.dashGust) world.aoe(this.x, this.y, 30, 5 * this.stats.dmgMul, 'wind', { knock: 120 });
    if (f.dashCrit) this._nextCrit = true;
  }

  spendStamina(cost, world) {
    if (this.winded > 0) return false;
    if (this.stamina <= 0) {
      this.winded = 0.6;
      this.stamina = 0;
      if (world) {
        world.audio.play('hurt', -0.3);
        world.addText(this.x, this.y - 20, 'SPENT', '#ff9a5c', 5);
      }
      return false;
    }
    this.stamina = Math.max(0, this.stamina - cost);
    this.staDelay = 0.45;
    return true;
  }

  tryCast(world) {
    if (this.castCd > 0 || this.dash.t > 0 || this.charging) return;
    if (this.atk.t >= 0 && this.atk.kind === 'heavy' && this.atk.t < this.atk.a1) return;
    if (!this.spendStamina(8, world)) return;
    const el = ELEMENTS[this.element];
    const c = el.cast;
    this.castCd = c.cd * this.stats.castCdMul;
    world.castElement(this, el, c);
    const f = this.evoFlags || {};
    if (f.castPool) world.pendingCastPool = { x: this.x, y: this.y, t: 1.6, element: this.element };
  }

  // ------------------------------------------------------------ kit helpers

  powerMul() { return this.stats.dmgMul * this.tierMul(); }

  rollCrit(world) {
    const rng = world && world.rng;
    const roll = rng && rng.next ? rng.next() : Math.random();
    return roll < this.stats.crit;
  }

  gainCharge(world, n) {
    if (!n || n <= 0) return;
    const before = this.charge;
    this.charge = Math.min(this.maxCharge, this.charge + n * (this.stats.chargeMul || 1));
    if (before < this.maxCharge && this.charge >= this.maxCharge && world && world.addText) {
      const el = ELEMENTS[this.element] || ELEMENTS.fire;
      world.addText(this.x, this.y - 22, 'RIFT CHARGED', el.light, 6);
      world.particles.ring(this.x, this.y, el.light, 10, 55, 0.35);
    }
  }

  trackCharge(world) {
    // Kills are counted by main.js on world.player.kills.
    if (world.player && world.player.kills > this._lastKills) {
      const n = world.player.kills - this._lastKills;
      this._lastKills = world.player.kills;
      this.gainCharge(world, CHARGE_PER_KILL * n);
    }
    // Our projectiles carry riftCharge; main.js fills hitSet on contact.
    const projs = world.projectiles;
    if (!projs) return;
    for (const pr of projs) {
      if (!pr.riftCharge || !pr.hitSet) continue;
      let seen = this._shotSeen.get(pr);
      if (!seen) { seen = new Set(); this._shotSeen.set(pr, seen); }
      for (const e of pr.hitSet) {
        if (seen.has(e)) continue;
        seen.add(e);
        this.gainCharge(world, CHARGE_PER_SHOT_HIT);
      }
    }
  }

  startHeavy(world) {
    if (this.charging || this.dash.t > 0) return;
    if (this.atk.t >= 0) { this.heavyQueued = true; return; }
    if (this.heavyCd > 0) return;
    if (this.hp <= 0) return;
    if (!this.spendStamina(16, world)) return;
    this.charging = true;
    this.chargeT = 0;
    this.heavyCharge = 0;
    this.faceNearest(world);
    world.audio.play('tele');
  }

  chargeFx(world) {
    if (world.frame % 3 !== 0) return;
    const el = ELEMENTS[this.element] || ELEMENTS.fire;
    const rng = world.rng;
    const a = rng ? rng.range(0, TAU) : Math.random() * TAU;
    const r = 22 + (this.heavyCharge || 0) * 14;
    world.particles.spawn({
      kind: 'mote',
      x: this.x + Math.cos(a) * r,
      y: this.y + Math.sin(a) * r,
      vx: -Math.cos(a) * 40,
      vy: -Math.sin(a) * 40,
      life: 0.22,
      color: el.light,
    });
  }

  releaseHeavy(world) {
    if (!this.charging) return;
    const ratio = clamp(this.chargeT / HEAVY_MAX_CHARGE, 0, 1);
    this.charging = false;
    this.chargeT = 0;
    this.heavyCharge = 0;
    const kit = heavyFor(this.wtype);
    const scale = 0.8 + 0.5 * ratio;
    const a = this.dirAngle;
    this.heavyCd = kit.recover + 0.4;
    this.atk = {
      t: 0, dur: kit.wind + kit.active + kit.recover,
      a0: kit.wind, a1: kit.wind + kit.active,
      chain: 2, angle: a, hit: null, kind: 'heavy', data: kit, scale,
      dashAtk: this.dashAtkBuff > 0,
      lungeX: Math.cos(a) * (kit.lunge || 0) * scale,
      lungeY: Math.sin(a) * (kit.lunge || 0) * scale,
    };
    if (this.dashAtkBuff > 0) this.dashAtkBuff = 0;
    world.audio.play('swing');
  }

  heavyImpact(world, kit) {
    const scale = (this.atk.scale || 1) * (this.atk.dashAtk ? 1.2 : 1);
    const el = ELEMENTS[this.element] || ELEMENTS.fire;
    const a = this.atk.angle;
    world.addText(this.x, this.y - 26, kit.name.toUpperCase(), el.light, 6);
    if (kit.shot) {
      this.shootHeavy(world, kit, scale);
      return;
    }
    const hits = this.strike(world, {
      radius: (kit.reach || 30) * this.tierMul() * (0.92 + 0.12 * scale),
      arc: (kit.arc || 1.8) + (scale - 1) * 0.8,
      dmg: (kit.dmg || 20) * this.powerMul() * scale,
      poiseMul: kit.poiseMul || 1,
      knock: kit.knock || 80,
      armorBreak: kit.armorBreak || 0,
      pull: kit.pull || 0,
      heavy: true,
      chargeGain: kit.chargeGain || 8,
    });
    if (kit.slam) {
      world.particles.ring(this.x, this.y, el.color, 16, (kit.reach || 40) * 2.2, 0.4);
    } else {
      world.particles.ring(this.x + Math.cos(a) * 12, this.y + Math.sin(a) * 12, el.light, 10, (kit.reach || 30) * 1.8, 0.3);
    }
    world.hitstop = Math.max(world.hitstop, hits > 0 ? (kit.slam ? 0.14 : 0.11) : 0.04);
    world.shake = Math.max(world.shake, hits > 0 ? (kit.slam ? 15 : 10) : 5);
    world.flash = Math.max(world.flash, hits > 0 ? 0.05 : 0.02);
  }

  shootHeavy(world, kit, scale) {
    const sh = kit.shot || {};
    const el = ELEMENTS[this.element] || ELEMENTS.fire;
    const a = this.atk.angle;
    const n = sh.shots || 1;
    for (let i = 0; i < n; i++) {
      const spread = n > 1 ? (i - (n - 1) / 2) * 0.08 : 0;
      const aa = a + spread;
      world.spawnProjectile({
        x: this.x + Math.cos(aa) * 10,
        y: this.y + Math.sin(aa) * 10,
        vx: Math.cos(aa) * (sh.speed || 380),
        vy: Math.sin(aa) * (sh.speed || 380),
        r: sh.r || 6,
        dmg: (kit.dmg || 30) * this.powerMul() * scale,
        life: (kit.reach || 260) / (sh.speed || 380),
        color: el.glow,
        from: 'player',
        element: this.element,
        infuse: this.infuse,
        pierce: true,
        pierceLeft: sh.pierceLeft || 0,
        blast: sh.blast || 0,
        chainShot: sh.chain || 0,
        shock: this.wtype === 'wand',
        riftCharge: true,
        heavyShot: true,
      });
    }
    world.shake = Math.max(world.shake, 6);
    world.hitstop = Math.max(world.hitstop, 0.06);
    world.audio.play('cast');
  }

  // One shared hit resolver for heavy attacks, specials, ultimates and fields.
  strike(world, o = {}) {
    const cx = o.x ?? this.x;
    const cy = o.y ?? this.y;
    const radius = o.radius ?? 30;
    const arc = o.arc ?? TAU;
    const angle = o.angle ?? this.dirAngle;
    const hit = o.hit || null;
    const base = o.dmg ?? 10;
    let hits = 0;
    for (const e of [...world.enemies]) {
      if (e.dead) continue;
      if (hit && hit.has(e)) continue;
      const d = dist(cx, cy, e.x, e.y);
      if (d > radius + e.r) continue;
      if (arc < TAU) {
        let da = Math.atan2(e.y - cy, e.x - cx) - angle;
        da = Math.atan2(Math.sin(da), Math.cos(da));
        if (Math.abs(da) > arc / 2) continue;
      }
      if (hit) hit.add(e);
      const ang = Math.atan2(e.y - cy, e.x - cx);
      const crit = this.rollCrit(world);
      const critMul = (this.evoFlags && this.evoFlags.critMul) || 1.8;
      world.damageEnemy(e, base * (crit ? critMul : 1), ang, {
        element: o.element ?? this.element,
        infuse: this.infuse,
        crit,
        poiseMul: o.poiseMul || 1,
        heavy: !!o.heavy,
        knock: o.knock || 60,
      });
      if (!e.dead) {
        if (o.pull) { e.kx -= Math.cos(ang) * o.pull; e.ky -= Math.sin(ang) * o.pull; }
        if (o.armorBreak && e.dr) {
          e.dr = Math.max(0, e.dr - o.armorBreak);
          world.addText(e.x, e.y - 20, 'ARMOR BREAK', '#ffd9a0', 5);
        }
        if (o.status) applyStatus(e, o.status, o.statusPower || 1);
      }
      if (this.stats.lifesteal && this.hp < this.maxHp) {
        this.hp = Math.min(this.maxHp, this.hp + base * this.stats.lifesteal);
      }
      if (o.chargeGain) this.gainCharge(world, o.chargeGain);
      hits++;
    }
    return hits;
  }

  addField(world, o = {}) {
    const dur = o.dur ?? 0.6;
    const f = {
      x: o.x ?? this.x, y: o.y ?? this.y,
      r: o.r ?? 40, t: dur, max: dur,
      tick: 0, interval: o.interval ?? 0.3,
      dmg: o.dmg ?? 0, element: o.element ?? this.element,
      pull: o.pull ?? 0, status: o.status ?? null, statusPower: o.statusPower ?? 1,
      poiseMul: o.poiseMul ?? 1, knock: o.knock ?? 30,
      finalDmg: o.finalDmg ?? 0, finalKnock: o.finalKnock ?? 80,
      color: o.color || (ELEMENTS[o.element || this.element] || ELEMENTS.fire).color,
    };
    this.fields.push(f);
    if (this.fields.length > 8) this.fields.shift();
    return f;
  }

  tickFields(dt, world) {
    for (let i = this.fields.length - 1; i >= 0; i--) {
      const f = this.fields[i];
      f.t -= dt;
      if (f.pull) {
        for (const e of world.enemies) {
          if (e.dead || dist(f.x, f.y, e.x, e.y) > f.r + e.r) continue;
          const a = angleTo(e.x, e.y, f.x, f.y);
          e.kx += Math.cos(a) * f.pull * dt;
          e.ky += Math.sin(a) * f.pull * dt;
        }
      }
      f.tick -= dt;
      if (f.tick <= 0) {
        f.tick += f.interval;
        if (f.status) {
          for (const e of world.enemies) {
            if (!e.dead && dist(f.x, f.y, e.x, e.y) <= f.r + e.r) applyStatus(e, f.status, f.statusPower);
          }
        }
        if (f.dmg > 0) {
          this.strike(world, {
            x: f.x, y: f.y, radius: f.r, arc: TAU, dmg: f.dmg,
            element: f.element, knock: f.knock, poiseMul: f.poiseMul, chargeGain: 0,
          });
        }
      }
      if (world.particles && world.frame % 4 === 0) {
        const rng = world.rng;
        const a = rng ? rng.range(0, TAU) : Math.random() * TAU;
        const rr = f.r * Math.sqrt(rng ? rng.range(0.15, 1) : 0.6);
        world.particles.spawn({
          kind: 'mote', x: f.x + Math.cos(a) * rr, y: f.y + Math.sin(a) * rr,
          vx: 0, vy: -10, life: 0.28, color: f.color,
        });
      }
      if (f.t <= 0) {
        if (f.finalDmg > 0) {
          this.strike(world, {
            x: f.x, y: f.y, radius: f.r, arc: TAU, dmg: f.finalDmg,
            element: f.element, knock: f.finalKnock, poiseMul: f.poiseMul || 1, chargeGain: 0,
          });
        }
        world.particles.ring(f.x, f.y, f.color, 10, f.r * 1.6, 0.3);
        this.fields.splice(i, 1);
      }
    }
  }

  arcFx(world, ax, ay, bx, by, color, n = 8) {
    const rng = world.rng;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const jx = rng ? rng.range(-2.5, 2.5) : 0;
      const jy = rng ? rng.range(-2.5, 2.5) : 0;
      world.particles.spawn({
        kind: 'spark', x: ax + (bx - ax) * t + jx, y: ay + (by - ay) * t + jy,
        vx: 0, vy: 0, life: 0.16, color, hot: true,
      });
    }
  }

  trySpecial(world) {
    const s = this.special;
    if (!s || this.specialCd > 0 || this.charge < s.cost) return;
    if (this.dash.t > 0 || this.charging) return;
    if (this.atk.t >= 0) {
      const a1 = this.atk.kind === 'heavy'
        ? this.atk.a1
        : this.chain[Math.min(this.atk.chain, this.chain.length - 1)].a1;
      if (this.atk.t < a1) return;
    }
    this.charge -= s.cost;
    this.specialCd = s.cd * (this.stats.skillCdMul || 1);
    this.iframes = Math.max(this.iframes, s.iframes || 0.12);
    this.atk.t = -1;
    this.atk.hit = null;
    s.exec(this, world);
    const el = ELEMENTS[this.element] || ELEMENTS.fire;
    world.addText(this.x, this.y - 28, s.name.toUpperCase(), el.light, 6);
  }

  tryUltimate(world) {
    const u = this.ultimate;
    if (!u || this.ultCd > 0 || this.charge < u.cost) return;
    if (this.dash.t > 0 || this.charging) return;
    this.charge -= u.cost;
    this.ultCd = u.cd * (this.stats.skillCdMul || 1);
    this.iframes = Math.max(this.iframes, u.iframes || 0.5);
    this.atk.t = -1;
    this.atk.hit = null;
    u.exec(this, world);
    const el = ELEMENTS[this.element] || ELEMENTS.fire;
    world.addText(this.x, this.y - 34, u.name.toUpperCase(), el.light, 8);
  }

  hurt(dmg, fromX, fromY, world) {
    if (this.iframes > 0 || this.hp <= 0) return false;
    if (this.charging) { this.charging = false; this.chargeT = 0; this.heavyCharge = 0; }
    this.heavyQueued = false;
    dmg *= 1 - (this.stats.armor || 0);
    const ang = Math.atan2(this.y - fromY, this.x - fromX);
    this.hp = Math.max(0, this.hp - dmg);
    this.iframes = 0.55;
    this.hurtT = 0.14;
    this.vx += Math.cos(ang) * 130;
    this.vy += Math.sin(ang) * 130;
    world.audio.play('hurt');
    world.addText(this.x, this.y - 16, `-${Math.round(dmg)}`, '#ff7d8a', 6);
    world.particles.burst(this.x, this.y, { n: 8, color: '#ff6d7a', speed: 55, life: 0.35, hot: true, angle: ang, spread: 1.2 });
    if (this.hp <= 0 && this.defiances > 0 && world.aoe) {
      // Death Defiance: the Hades signature second wind. One per run.
      this.defiances--;
      this.hp = Math.round(this.maxHp * 0.4);
      this.iframes = 1.6;
      this.hurtT = 0;
      this.stamina = this.maxStamina;
      this.winded = 0;
      this.charging = false;
      this.vx = 0; this.vy = 0;
      world.addText(this.x, this.y - 30, 'DEATH DEFIANCE', '#c8a8ff', 8);
      world.shake = Math.max(world.shake, 14);
      world.flash = Math.max(world.flash, 0.05);
      world.slowmo = Math.max(world.slowmo, 0.35);
      world.particles.ring(this.x, this.y, '#c8a8ff', 26, 150, 0.6);
      world.particles.burst(this.x, this.y, { n: 24, color: '#c8a8ff', speed: 130, life: 0.7, hot: true });
      world.aoe(this.x, this.y, 70, 26 * this.powerMul(), this.element, { knock: 220 });
      world.audio.play('bossdie', 0.25);
      return true;
    }
    if (this.hp <= 0) world.playerDied();
    return true;
  }

  draw(ctx, time) { drawPlayer(ctx, this, time); }
}
