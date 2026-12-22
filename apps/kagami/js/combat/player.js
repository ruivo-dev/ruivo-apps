// Hina, the player. Two forms, one body:
//   Sakura Blade (living)  5-hit chain, launch finisher, quick draw, charged iai
//   Ink Chain (reflection) 3-swing chain, slam, spin, charged yank
//
// The flip is the stance swap. Flipping after a move's active frames cancels
// its recovery, resets the chain and opens a short damage window (the mirror
// cancel). Flipping through a foe deals mirror damage and marks it; a marked
// foe takes more from the form you flipped into.
//
// The world is duck-typed and optional so this class runs in a fixture:
//   world.solidAt(x, y, layer), world.bounds, world.layer, world.flip(),
//   world.enemies, world.respawn(player), world.hooks.sfx(name)
//
// input is an InputBuffer (combat/input.js): buffered action taps, holds and
// a screen-space move axis. All timing is in 60 Hz frames, converted here.

import { Entity, inCone } from '../entities/entity.js';
import {
  FRAME_DATA, FORMS, formForLayer, MIRROR_CANCEL_FRAMES, MIRROR_MARK_SECONDS,
  MIRROR_MARK_BONUS, MIRROR_WINDOW_BONUS,
} from './forms.js';

const F = 1 / 60;

export { FRAME_DATA };

export const PARRY_FRAMES = 10;
export const PARRY_RECOVERY = 6;
export const DASH_FRAMES = 16;
export const DASH_IFRAME = [3, 12]; // middle only, never the ends
export const FLIP_COST = 20;
export const FLIP_FRAMES = 12;
export const ULTIMATE_FRAMES = 45;
export const EXECUTE_FRAMES = 34;
export const EXECUTE_HIT_FRAME = 10;
export const EXECUTE_RANGE = 30;

// KG-045: dashes come in a chain, not on a long cooldown. Five in a row,
// seamless between them, then a short recharge before the next chain.
export const DASH_CHAIN_MAX = 5;
export const DASH_CHAIN_WINDOW = 1.2; // seconds to keep the chain alive
export const DASH_RECHARGE = 0.2;     // seconds once the chain is spent
export const DASH_GAP = 0;
export const DASH_CHAIN_AT = 10 / 60; // a dash may chain once past this point

const RUN_SPEED = 140;
const DASH_SPEED = 360;
const BLOOM_ATTACK_SPEED = 1.25;

export class Player extends Entity {
  constructor(world = null, opts = {}) {
    super({
      x: opts.x ?? 0,
      y: opts.y ?? 0,
      radius: 7,
      height: 20,
      bw: 7,
      hp: opts.hp ?? 100,
      rng: opts.rng ?? null,
    });
    this.world = world;
    this.feel = opts.feel ?? world?.feel ?? null;
    this.combo = opts.combo ?? world?.combo ?? null;
    this.particles = opts.particles ?? world?.particles ?? null;
    this.talismans = opts.talismans ?? null;
    this.memories = opts.memories ?? null;
    this.memoryFx = {};

    this.maxHp = this.hp;
    this.luster = opts.luster ?? 40;
    this.maxLuster = opts.maxLuster ?? 100;
    this.state = 'idle';
    this.t = 0;
    this.form = opts.form ?? 'sakura';
    this.attackName = null;
    this.attackForm = 'sakura';
    this.chainQueued = null;
    this.chainHits = 0;
    this.hitSet = new Set();
    this.flipHitSet = new Set();
    this.slashFired = false;
    this.inv = 0;
    this.dashCd = 0;
    this.dashChain = 0;
    this.dashChainT = 0;
    this.flipCd = 0;
    this.dashInv = false;
    this.riposteBonus = 1;
    this.castId = null;
    this.castFired = false;
    this.hurtHeavy = false;
    this.deadT = 0;
    this.parrySuccess = false;
    this.ultimateFired = false;
    this.ultimateReadyAnnounced = false;
    this.moveX = 0;
    this.moveY = 0;
    this.lastResult = '';

    this.chargeT = 0;
    this.chargeK = 1;
    this.mirrorWindow = 0;
    this.mirrorCancel = false;
    this.execTarget = null;
    this.execFired = false;
    this.dashBurnFired = false;
    this.killPetalDepth = 0;
    this.thirdSeal = 0;
  }

  get alive() {
    return !this.dead;
  }

  get formDef() {
    return FORMS[this.form] || FORMS.sakura;
  }

  get bloom() {
    return Boolean(this.combo?.bloomActive);
  }

  // --- memory build --------------------------------------------------------
  applyMemoryBuild(build) {
    this.memories = build ?? null;
    this.memoryFx = build && build.effects ? build.effects : {};
    return this.memoryFx;
  }

  fx(key, fallback = 0) {
    const v = this.memoryFx[key];
    return v === undefined ? fallback : v;
  }

  capstone(id) {
    return Boolean(this.memories?.capstones?.includes?.(id));
  }

  flipCost() {
    return Math.max(6, FLIP_COST - this.fx('flipCost'));
  }

  gainLuster(n) {
    if (this.luster >= this.maxLuster) return;
    const k = 1 + this.fx('lusterGain') + (this.bloom ? 0.5 : 0);
    this.luster = Math.min(this.maxLuster, this.luster + n * k);
    if (this.luster >= this.maxLuster && !this.ultimateReadyAnnounced) {
      this.ultimateReadyAnnounced = true;
      this.feel?.bannerText?.('MIRROR BLOOM READY', 'PRESS SPACE');
    }
  }

  spendLuster(n) {
    if (this.luster < n) return false;
    this.luster -= n;
    if (this.luster < this.maxLuster) this.ultimateReadyAnnounced = false;
    return true;
  }

  // Screen-space intent -> ground-plane unit vector (2:1 iso).
  readAxis(input) {
    const ax = input.ax;
    const ay = input.ay;
    let gx = ax + ay;
    let gy = -ax + ay;
    const l = Math.hypot(gx, gy);
    if (l > 0.001) {
      gx /= l;
      gy /= l;
    } else {
      gx = 0;
      gy = 0;
    }
    this.moveX = gx;
    this.moveY = gy;
    return l > 0.001;
  }

  startAttack(name) {
    if (!FRAME_DATA[name]) {
      this.state = 'idle';
      return;
    }
    this.state = 'attack';
    this.attackName = name;
    this.attackForm = FRAME_DATA[name].form || this.form;
    this.t = 0;
    this.chainQueued = null;
    this.hitSet.clear();
    this.slashFired = false;
    this.chargeT = 0;
    if (this.moveX || this.moveY) this.faceDir(this.moveX, this.moveY);
  }

  startDash(input) {
    if (this.dashCd > 0) return false;
    this.state = 'dash';
    this.t = 0;
    this.dashBurnFired = false;
    // A chain of dashes, then a short recharge: motion is the default, not a
    // resource you hoard.
    this.dashChain++;
    this.dashChainT = DASH_CHAIN_WINDOW;
    if (this.dashChain >= DASH_CHAIN_MAX) {
      this.dashChain = 0;
      this.dashCd = DASH_RECHARGE;
    } else {
      this.dashCd = DASH_GAP;
    }
    if (input && (input.ax || input.ay)) {
      const ax = input.ax;
      const ay = input.ay;
      this.faceDir(ax + ay, -ax + ay);
    }
    return true;
  }

  startParry() {
    this.state = 'parry';
    this.t = 0;
    this.parrySuccess = false;
  }

  startCast(id) {
    if (this.talismans && !this.talismans.begin(id)) return false;
    this.state = 'cast';
    this.castId = id;
    this.castFired = false;
    this.t = 0;
    return true;
  }

  startFlip() {
    if (this.flipCd > 0) return false;
    if (!this.spendLuster(this.flipCost())) {
      this.feel?.word?.(this, 'NO LUSTER', '#8fa3c8');
      return false;
    }
    this.state = 'flip';
    this.t = 0;
    this.flipHitSet.clear();
    this.flipCd = 0.6;
    this.mirrorFromLayer = this.world?.layer ?? 'living';
    this.world?.flip?.();
    this.form = formForLayer(this.world?.layer ?? (this.form === 'sakura' ? 'reflection' : 'living'));
    if (this.capstone('mirror')) this.gainLuster(this.flipCost() * 0.25);
    this.feel?.hooks?.sfx?.('flip');
    return true;
  }

  startUltimate() {
    if (this.luster < this.maxLuster) return false;
    this.spendLuster(this.maxLuster);
    this.state = 'ultimate';
    this.t = 0;
    this.ultimateFired = false;
    this.inv = Math.max(this.inv, ULTIMATE_FRAMES * F);
    return true;
  }

  // A staggered foe in front, close enough: the heavy button becomes a finish.
  executionTarget() {
    const targets = this.world?.enemies;
    if (!targets) return null;
    let best = null;
    let bestD = EXECUTE_RANGE + 24;
    for (const e of targets) {
      if (e.dead || e.defeated || e.state !== 'stagger') continue;
      const d = Math.hypot(e.x - this.x, e.y - this.y);
      if (d > bestD) continue;
      if ((e.x - this.x) * this.dirX + (e.y - this.y) * this.dirY < 0.1) continue;
      best = e;
      bestD = d;
    }
    return best;
  }

  startExecution(target) {
    this.state = 'execute';
    this.t = 0;
    this.execTarget = target;
    this.execFired = false;
    this.inv = Math.max(this.inv, EXECUTE_FRAMES * F);
    this.vx = this.vy = 0;
    this.faceTo(target.x, target.y);
    this.feel?.request({ hitstop: 0.1, shake: 8, flash: 0.08, slowmo: 0.25 });
    this.feel?.bannerText('EXECUTION', '');
    this.feel?.hooks?.sfx?.('parry');
  }

  update(dt, input, world = this.world) {
    const layer = world?.layer;
    if (layer && this.state !== 'flip') this.form = formForLayer(layer);

    // Bloom and Ringing Step are attack speed: only the attack's own clock.
    const speed = this.state === 'attack'
      ? (this.bloom ? BLOOM_ATTACK_SPEED : 1) * (1 + this.fx('atkSpeed'))
      : 1;
    const pdt = dt * speed;
    this.t += pdt;
    if (this.inv > 0) this.inv -= dt;
    if (this.dashCd > 0) this.dashCd -= dt;
    if (this.dashChainT > 0) {
      this.dashChainT -= dt;
      if (this.dashChainT <= 0) this.dashChain = 0;
    }
    if (this.flipCd > 0) this.flipCd -= dt;
    if (this.mirrorWindow > 0) this.mirrorWindow = Math.max(0, this.mirrorWindow - dt);
    this.updateKnockback(dt);
    const landed = this.updateAir(dt);
    if (landed) this.feel?.hooks?.sfx?.('land');

    // Mirror marks live on the foes; the player is the one who ages them.
    const targets = world?.enemies;
    if (targets) {
      for (let i = 0; i < targets.length; i++) {
        const e = targets[i];
        if (e.mirrorMark > 0) {
          e.mirrorMark -= dt;
          if (e.mirrorMark <= 0) { e.mirrorMark = 0; e.mirrorMarkBy = null; }
        }
      }
    }

    if (this.dead) {
      this.deadT += dt;
      this.vx *= Math.exp(-6 * dt);
      this.vy *= Math.exp(-6 * dt);
      this.move(dt, world);
      if (this.deadT >= 2.2) this.respawn(world);
      return;
    }

    const moving = this.readAxis(input);

    // Rank upkeep drips Luster while the combo holds.
    if (this.combo && this.combo.rankIndex > 0) this.gainLuster(this.combo.upkeep(dt));

    switch (this.state) {
      case 'idle':
      case 'run':
      case 'guard':
        this.freeUpdate(dt, input, world, moving);
        break;
      case 'attack':
        this.attackUpdate(dt, input, world);
        break;
      case 'dash':
        this.dashUpdate(dt, input, world);
        break;
      case 'parry':
        this.parryUpdate(dt, input, world);
        break;
      case 'cast':
        this.castUpdate(dt, input, world);
        break;
      case 'flip':
        this.flipUpdate(dt, input, world);
        break;
      case 'ultimate':
        this.ultimateUpdate(dt, input, world);
        break;
      case 'execute':
        this.executeUpdate(dt, input, world);
        break;
      case 'hurt':
        this.hurtUpdate(dt, input, world);
        break;
      default:
        this.state = 'idle';
        break;
    }
  }

  freeUpdate(dt, input, world, moving) {
    const guarding = this.state === 'guard';
    if (input.tapped('light')) {
      this.startAttack(this.formDef.chain[0]);
      return;
    }
    if (input.tapped('heavy')) {
      const target = this.executionTarget();
      if (target) { this.startExecution(target); return; }
      this.startAttack(this.formDef.charge);
      return;
    }
    if (this.dashCd <= 0 && input.tapped('dash')) {
      this.startDash(input);
      return;
    }
    if (input.tapped('parry')) {
      this.startParry();
      return;
    }
    if (input.tapped('cast1') && this.startCast('blossom')) return;
    if (input.tapped('cast2') && this.startCast('chain')) return;
    if (input.tapped('cast3') && this.startCast('ward')) return;
    if (input.tapped('flip')) {
      this.startFlip();
      return;
    }
    if (input.tapped('ultimate')) {
      this.startUltimate();
      return;
    }

    if (guarding) {
      // Hold to keep the guard; release returns to idle.
      if (input.held('parry')) {
        const speed = RUN_SPEED * 0.5;
        this.vx = this.moveX * speed;
        this.vy = this.moveY * speed;
        if (moving) this.faceDir(this.moveX, this.moveY);
        this.move(dt, world);
        return;
      }
      this.state = 'idle';
    }

    const speed = RUN_SPEED;
    if (moving) {
      this.faceDir(this.moveX, this.moveY);
      this.vx += (this.moveX * speed - this.vx) * (1 - Math.exp(-22 * dt));
      this.vy += (this.moveY * speed - this.vy) * (1 - Math.exp(-22 * dt));
      this.state = 'run';
    } else {
      this.vx *= Math.exp(-20 * dt);
      this.vy *= Math.exp(-20 * dt);
      this.state = 'idle';
    }
    this.move(dt, world);
  }

  attackUpdate(dt, input, world) {
    const A = FRAME_DATA[this.attackName];
    if (!A) {
      this.state = 'idle';
      return;
    }
    const s0 = A.startup * F;
    const a1 = (A.startup + A.active) * F;
    const d1 = (A.startup + A.active + A.recovery) * F;

    // Charged heavies: the swing waits in startup while the button is held.
    if (A.charge) {
      this.chargeT += dt;
      // A dash always gets you out: charging is a commitment, not a cage.
      if (input.tapped('dash') && this.dashCd <= 0 && this.startDash(input)) return;
      const maxT = (A.maxCharge ?? 24) * F;
      if (input.held('heavy') && this.chargeT < maxT) {
        this.vx *= Math.exp(-8 * dt);
        this.vy *= Math.exp(-8 * dt);
        if (this.particles && ((this.chargeT * 60) | 0) % 4 === 0) {
          this.particles.spawn('mote', {
            x: this.x + this.dirX * 10, y: this.y + this.dirY * 10, z: 12,
            life: 0.2, col: this.formDef.col, size: 1, drag: 2,
          });
        }
        this.move(dt, world);
        return;
      }
      this.chargeK = Math.max(0.25, Math.min(1, this.chargeT / maxT));
      this.startAttack(A.release);
      return;
    }

    // Lunge through the active window, then bleed speed.
    if (this.t < a1) {
      const k = this.t < s0 * 0.6 ? 0.25 : 1;
      this.vx = this.dirX * A.lunge * k;
      this.vy = this.dirY * A.lunge * k;
    } else {
      this.vx *= Math.exp(-10 * dt);
      this.vy *= Math.exp(-10 * dt);
    }

    if (!this.slashFired && this.t >= s0) {
      this.slashFired = true;
      this.spawnSlash(A);
    }
    if (this.t >= s0 && this.t <= a1) this.attackHits(A);

    // Chain buffer: a light press during the swing queues the next link.
    if (this.t > s0 * 0.5 && A.chain && input.tapped('light')) this.chainQueued = A.chain;

    // Mirror cancel: a flip after the active frames cancels recovery, resets
    // the chain and opens the bonus window.
    if (this.t >= a1 && input.tapped('flip')) {
      if (this.startFlip()) {
        this.mirrorCancel = true;
        this.mirrorWindow = MIRROR_CANCEL_FRAMES * F + (this.fx('mirrorWindow', 0)) * F;
        this.chainQueued = null;
        this.feel?.word?.(this, 'MIRROR CANCEL', '#c9d8ee');
        this.feel?.request({ hitstop: 0.04, shake: 4 });
        return;
      }
    }

    // Cancel windows: dash outranks the chain in any recovery (it is the
    // universal get-out), then the chain at active end.
    if (this.t >= a1 && this.dashCd <= 0 && input.tapped('dash')) {
      if (this.startDash(input)) return;
    }
    if (this.t >= a1 && this.chainQueued) {
      this.startAttack(this.chainQueued);
      return;
    }
    if (this.t >= d1) {
      this.state = 'idle';
      this.attackName = null;
    }
    this.move(dt, world);
  }

  attackHits(A) {
    const targets = this.world?.enemies;
    if (!targets) return;
    const cos = A.arcDeg >= 360 ? -1 : Math.cos((A.arcDeg * Math.PI) / 180);
    const reach = A.reach + 4;
    const isInk = A.form === 'ink';
    for (let i = 0; i < targets.length; i++) {
      const e = targets[i];
      if (e.dead || this.hitSet.has(e)) continue;
      if (Math.abs(e.z + e.height * 0.5 - (this.z + 14)) > 26) continue;
      if (!inCone(this.x, this.y, this.dirX, this.dirY, e.x, e.y, reach + e.radius, cos)) continue;

      // The yank drags the first thing it catches instead of just hitting it.
      if (A.pull) {
        e.pullToward?.(this.x, this.y, 26);
        e.mirrorMark = MIRROR_MARK_SECONDS;
        e.mirrorMarkBy = 'ink';
      }

      this.hitSet.add(e);
      let dmg = A.dmg;
      if (A.charged) dmg *= 0.7 + 0.9 * this.chargeK;
      dmg *= this.riposteBonus;
      if (this.mirrorWindow > 0) dmg *= MIRROR_WINDOW_BONUS;
      if (e.mirrorMark > 0 && e.mirrorMarkBy !== A.form) dmg *= MIRROR_MARK_BONUS + this.fx('markBonus');
      if (isInk) dmg *= 1 + this.fx('inkDmg');
      else dmg *= 1 + this.fx('sakuraDmg');
      dmg *= 1 + this.fx('dmg');
      if (this.bloom) dmg *= 1.15;

      const res = e.hurt(dmg, A.posture, this.x, this.y, {
        heavy: !!A.heavy || !!A.slam,
        guardBreak: !!A.guardBreak || (A.charged && this.chargeK > 0.7),
        launch: !!A.launch,
        clock: this.feel?.clock ?? 0,
        attacker: this,
        form: A.form,
      });
      if (res && res.landed) {
        this.riposteBonus = 1;
        this.feel?.hit({
          target: e, heavy: !!A.heavy || !!A.slam, crit: !!res.crit, dmg: res.dmg ?? dmg,
          dirX: this.dirX, dirY: this.dirY, col: this.formDef.col, word: res.word ?? '',
        });
        this.combo?.add(1);
        this.combo?.register(A.form + ':' + this.attackName);
        this.gainLuster(1.5 * (this.combo ? this.combo.lusterPerHit() : 1) + (res.crit ? 2 : 0));
        this.onHitExtras(e, A, isInk);
        this.chainHits++;
        if (this.chainHits >= 3 && this.fx('thirdSeal') > 0) {
          this.chainHits = 0;
          this.thirdSealBurst(e);
        }
        if (res.killed) this.onKill(e);
      } else if (res && res.blocked) {
        this.feel?.word?.(e, 'BLOCKED', '#c9d8ee');
        this.feel?.request({ hitstop: 0.05, shake: 5 });
        this.feel?.hooks?.sfx?.('block');
      }
    }
  }

  // Memory riders that fire on a landed hit.
  onHitExtras(e, A, isInk) {
    if (isInk && (this.fx('inkPool') > 0 || this.capstone('ink'))) {
      e.slowT = Math.max(e.slowT ?? 0, 1.1);
      e.slowK = 0.55;
      this.particles?.spawn('ring', { x: e.x, y: e.y, z: 1, r0: 3, r1: 16, life: 0.35, col: '#33478f', w: 1, flat: 0.5 });
    }
    if (this.fx('lifesteal') > 0 && this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + this.fx('lifesteal'));
    }
  }

  thirdSealBurst(e) {
    this.thirdSeal = 0;
    if (this.particles) {
      this.particles.spawn('ring', { x: e.x, y: e.y, z: 1, r0: 2, r1: 20, life: 0.3, col: '#f4a7b9', w: 1, flat: 0.5 });
      for (let i = 0; i < 6; i++) {
        const an = (i / 6) * Math.PI * 2;
        this.particles.spawn('streak', {
          x: e.x, y: e.y, z: 8, vx: Math.cos(an) * 80, vy: Math.sin(an) * 80,
          life: 0.24, col: '#f4a7b9', len: 0.1, w: 3,
        });
      }
    }
    const list = this.world?.enemies;
    if (!list) return;
    for (const o of list) {
      if (o === e || o.dead) continue;
      if ((o.x - e.x) ** 2 + (o.y - e.y) ** 2 > 46 * 46) continue;
      o.hurt(6, 4, e.x, e.y, { clock: this.feel?.clock ?? 0 });
    }
  }

  onKill(e) {
    if (this.fx('killPetals') <= 0 && !this.capstone('petal')) return;
    if (this.killPetalDepth > 0) return;
    this.killPetalDepth++;
    const n = this.capstone('petal') ? 5 : 2;
    for (let i = 0; i < n; i++) {
      const an = (i / n) * Math.PI * 2;
      this.particles?.spawn('petal', {
        x: e.x, y: e.y, z: 8, vx: Math.cos(an) * 60, vy: Math.sin(an) * 60, vz: 30,
        g: -120, life: 0.5, col: '#f4a7b9', col2: '#ffd3dd', size: 2, wob: i, drag: 1.2,
      });
    }
    const list = this.world?.enemies;
    if (list) {
      for (const o of list) {
        if (o === e || o.dead) continue;
        if ((o.x - e.x) ** 2 + (o.y - e.y) ** 2 > 42 * 42) continue;
        o.hurt(4 + this.fx('killPetals'), 2, e.x, e.y, { clock: this.feel?.clock ?? 0 });
      }
    }
    this.killPetalDepth--;
  }

  spawnSlash(A) {
    if (!this.particles) return;
    const heavy = !!A.heavy || !!A.slam;
    const def = FORMS[A.form] || this.formDef;
    this.particles.spawn('arc', {
      x: this.x + this.dirX * 6,
      y: this.y + this.dirY * 6,
      z: 12,
      r1: A.reach * 0.85,
      a0: A.arcDeg >= 360 ? -Math.PI : heavy ? -2.3 : -1.6,
      a1: A.arcDeg >= 360 ? Math.PI : heavy ? 0.9 : 0.8,
      th: heavy ? 0.11 : 0.07,
      life: heavy ? 0.24 : 0.17,
      col: def.col,
      col2: def.col2,
      dir: this.faceSign,
      hot: 1,
    });
  }

  dashUpdate(dt, input, world) {
    const t0 = DASH_IFRAME[0] * F;
    const t1 = (DASH_IFRAME[1] + this.fx('dashIframe')) * F;
    this.dashInv = this.t >= t0 && this.t < t1;

    // Dash-attack: light during a dash turns it into a lunging cut.
    if (input.tapped('light') && this.t >= t0) {
      this.startAttack(this.formDef.dashAttack);
      return;
    }
    if (input.tapped('flip') && this.t >= 4 * F) {
      this.startFlip();
      return;
    }
    // Chain another dash out of this one: the i-frames are the rhythm.
    if (this.t >= DASH_CHAIN_AT && this.dashCd <= 0 && input.tapped('dash')) {
      if (this.startDash(input)) return;
    }

    const k = Math.max(0.25, 1 - (this.t / (DASH_FRAMES * F)) * 0.7);
    this.vx = this.dirX * DASH_SPEED * k;
    this.vy = this.dirY * DASH_SPEED * k;
    if (this.particles && ((this.t * 60) | 0) % 3 === 0) {
      this.particles.spawn('mote', {
        x: this.x, y: this.y, z: 10, life: 0.22, col: this.formDef.col, size: 1, drag: 2,
      });
    }
    // Foxfire Edge: the dash's wake burns what it passes.
    if (this.fx('dashBurn') > 0 && !this.dashBurnFired && this.t >= (DASH_IFRAME[0] + 2) * F) {
      this.dashBurnFired = true;
      const list = world?.enemies;
      if (list) {
        for (const e of list) {
          if (e.dead) continue;
          if ((e.x - this.x) ** 2 + (e.y - this.y) ** 2 > 34 * 34) continue;
          e.hurt(5 + this.fx('dashBurn'), 4, this.x, this.y, { clock: this.feel?.clock ?? 0 });
          e.burnT = 1.5;
          this.feel?.word?.(e, 'FOXFIRE', '#ffb45a');
        }
      }
    }
    if (this.t >= DASH_FRAMES * F) {
      this.dashInv = false;
      this.state = 'idle';
    }
    this.move(dt, world);
  }

  parryUpdate(dt, input, world) {
    const win = (PARRY_FRAMES + this.fx('parryWindow')) * F;
    const rec = win + PARRY_RECOVERY * F;
    this.vx *= Math.exp(-12 * dt);
    this.vy *= Math.exp(-12 * dt);
    if (this.parrySuccess) {
      // Let a light press after the beat start the riposte.
      if (this.t >= 7 * F && input.tapped('light')) {
        this.riposteBonus = 1.6;
        this.startAttack(this.formDef.chain[0]);
        return;
      }
      if (this.t >= 16 * F) {
        if (input.held('parry')) this.state = 'guard';
        else this.state = 'idle';
      }
    } else if (this.t >= win) {
      if (input.held('parry')) this.state = 'guard';
      else if (this.t >= rec) this.state = 'idle';
    }
    this.move(dt, world);
  }

  castUpdate(dt, input, world) {
    const frames = this.talismans?.durationOf ? this.talismans.durationOf(this.castId) : 14;
    const effectAt = this.talismans?.effectFrameOf ? this.talismans.effectFrameOf(this.castId) : 6;
    if (!this.castFired && this.t >= effectAt * F) {
      this.castFired = true;
      this.talismans?.resolve(this.castId);
    }
    this.vx *= Math.exp(-10 * dt);
    this.vy *= Math.exp(-10 * dt);
    if (this.t >= frames * F) this.state = 'idle';
    this.move(dt, world);
  }

  flipUpdate(dt, input, world) {
    // One i-frame beat while the mirror turns.
    if (this.t >= 2 * F && this.t < 4 * F) this.inv = Math.max(this.inv, 2 * F);

    // Flip-through: anything the mirror passes takes a cut and is marked.
    if (this.t >= 2 * F && this.t <= 9 * F) {
      const targets = world?.enemies;
      if (targets) {
        for (const e of targets) {
          if (e.dead || this.flipHitSet.has(e)) continue;
          const rr = this.radius + e.radius + 12;
          if ((e.x - this.x) ** 2 + (e.y - this.y) ** 2 > rr * rr) continue;
          this.flipHitSet.add(e);
          const rank = this.combo?.rankIndex ?? 0;
          const res = e.hurt(4 + rank * 2, 6, this.x, this.y, {
            clock: this.feel?.clock ?? 0, mirror: true, form: this.form,
          });
          e.mirrorMark = MIRROR_MARK_SECONDS;
          e.mirrorMarkBy = formForLayer(this.mirrorFromLayer ?? world?.layer ?? 'living');
          if (res && res.landed) {
            this.feel?.hit({
              target: e, heavy: false, crit: true, dmg: res.dmg ?? 0,
              dirX: this.dirX, dirY: this.dirY, col: '#c9d8ee', word: 'MIRROR MARK',
            });
            this.gainLuster(3);
          }
        }
      }
    }

    this.vx *= Math.exp(-8 * dt);
    this.vy *= Math.exp(-8 * dt);
    // Late-flip cancels keep the stance swap from eating a good input.
    if (this.t >= 6 * F) {
      if (input.tapped('ultimate') && this.startUltimate()) return;
      if (input.tapped('light')) {
        this.startAttack(this.formDef.chain[0]);
        return;
      }
    }
    if (this.t >= FLIP_FRAMES * F) this.state = 'idle';
    this.move(dt, world);
  }

  executeUpdate(dt, input, world) {
    const e = this.execTarget;
    if (!this.execFired && this.t >= EXECUTE_HIT_FRAME * F) {
      this.execFired = true;
      if (e && !e.dead) {
        const dmg = 40 + this.maxHp * 0.35;
        const res = e.hurt(dmg, 999, this.x, this.y, {
          heavy: true, guardBreak: true, execute: true, clock: this.feel?.clock ?? 0,
        });
        this.feel?.hit({
          target: e, heavy: true, crit: true, dmg: res?.dmg ?? dmg,
          dirX: this.dirX, dirY: this.dirY, col: '#ffe6a1', word: 'EXECUTED',
        });
        this.feel?.request({ hitstop: 0.16, shake: 12, flash: 0.08 });
        this.hp = Math.min(this.maxHp, this.hp + 6 + this.fx('executeHeal'));
        this.gainLuster(12);
        this.combo?.add(2);
        if (this.particles) {
          this.particles.spawn('ring', { x: e.x, y: e.y, z: 1, r0: 4, r1: 34, life: 0.4, col: '#f4a7b9', w: 2, flat: 0.5 });
          for (let i = 0; i < 10; i++) {
            const an = (i / 10) * Math.PI * 2;
            this.particles.spawn('petal', {
              x: e.x, y: e.y, z: 10, vx: Math.cos(an) * 70, vy: Math.sin(an) * 70, vz: 40,
              g: -140, life: 0.7, col: '#f4a7b9', col2: '#ffd3dd', size: 2, wob: i, drag: 1,
            });
          }
        }
      }
    }
    this.vx *= Math.exp(-10 * dt);
    this.vy *= Math.exp(-10 * dt);
    if (this.t >= EXECUTE_FRAMES * F) {
      this.state = 'idle';
      this.execTarget = null;
    }
    this.move(dt, world);
  }

  ultimateUpdate(dt, input, world) {
    if (!this.ultimateFired && this.t >= 12 * F) {
      this.feel?.bannerText?.('MIRROR BLOOM', 'THE MOON ANSWERS');
      this.feel?.hooks?.sfx?.('ultimate');
    }
    if (!this.ultimateFired && this.t >= 20 * F) {
      this.ultimateFired = true;
      this.mirrorBloom();
    }
    this.vx *= Math.exp(-8 * dt);
    this.vy *= Math.exp(-8 * dt);
    if (this.t >= ULTIMATE_FRAMES * F) this.state = 'idle';
    this.move(dt, world);
  }

  mirrorBloom() {
    this.feel?.request({ hitstop: 0.25, shake: 16, flash: 0.12, slowmo: 0.5 });
    this.feel?.bannerText('MIRROR BLOOM', '');
    const targets = this.world?.enemies;
    if (targets) {
      for (const e of targets) {
        if (e.dead) continue;
        const dx = e.x - this.x;
        const dy = e.y - this.y;
        if (dx * dx + dy * dy > 180 * 180) continue;
        const res = e.hurt(60, 60, this.x, this.y, { heavy: true, guardBreak: true, launch: true, clock: this.feel?.clock ?? 0 });
        if (res && res.landed) {
          this.feel?.hit({ target: e, heavy: true, crit: true, dmg: 60, dirX: dx, dirY: dy, col: '#c9d8ee', word: 'BLOOM' });
          this.combo?.add(3);
        }
      }
    }
    if (this.particles) {
      this.particles.spawn('ring', { x: this.x, y: this.y, z: 1, r0: 10, r1: 90, life: 0.6, col: '#f2f7ff', w: 2, flat: 0.5 });
      this.particles.spawn('ring', { x: this.x, y: this.y, z: 1, r0: 6, r1: 60, life: 0.45, col: '#f4a7b9', w: 1, flat: 0.5 });
    }
  }

  hurtUpdate(dt, input, world) {
    this.vx *= Math.exp(-8 * dt);
    this.vy *= Math.exp(-8 * dt);
    const dur = this.hurtHeavy ? 0.5 : 0.33;
    if (this.t >= dur) this.state = 'idle';
    this.move(dt, world);
  }

  // Return: 'parry' | 'block' | 'dodge' | 'hurt' | 'dead'
  hurt(dmg, fromX, fromY, o = {}) {
    if (this.dead) return 'dead';
    const facing = this.facingDot(fromX, fromY) > 0.1;
    if (this.inv > 0 || (this.state === 'dash' && this.dashInv)) {
      if (this.state === 'dash' && this.dashInv) {
        this.feel?.perfectDodge(this, this.x, this.y, 10);
        this.gainLuster(8);
        this.combo?.add(1);
        this.inv = Math.max(this.inv, 0.2);
      }
      return 'dodge';
    }
    if (this.state === 'parry' && this.t <= (PARRY_FRAMES + this.fx('parryWindow')) * F && facing) {
      this.parrySuccess = true;
      this.t = 0;
      this.feel?.parry(o.src ?? null, this.x + this.dirX * 12, this.y + this.dirY * 12, 12);
      this.gainLuster(15);
      this.combo?.parry();
      this.combo?.register('parry');
      if (o.src && o.src.stagger) o.src.stagger(1.2);
      o.src?.onPlayerParry?.(this);
      // Bell Toll / Bell Echo: the parry rings out.
      const ring = this.memoryFx.parryRing;
      if (ring && this.world?.enemies) {
        for (const e of this.world.enemies) {
          if (e.dead) continue;
          if ((e.x - this.x) ** 2 + (e.y - this.y) ** 2 > ring.radius * ring.radius) continue;
          e.stagger(ring.stun);
          this.feel?.word?.(e, 'BELLED', '#f2c14e');
        }
        this.particles?.spawn('ring', { x: this.x, y: this.y, z: 1, r0: 4, r1: ring.radius, life: 0.35, col: '#f2c14e', w: 1, flat: 0.5 });
      }
      if (this.fx('parryHeal') > 0) this.hp = Math.min(this.maxHp, this.hp + this.fx('parryHeal'));
      this.inv = Math.max(this.inv, 0.25);
      this.lastResult = 'parry';
      return 'parry';
    }
    if ((this.state === 'guard' || (this.state === 'parry' && this.t > PARRY_FRAMES * F)) && facing) {
      // Block: most damage stops, Luster pays, and a guard break hurts.
      const chip = dmg * 0.15;
      this.hp -= chip;
      this.applyKnockback(fromX, fromY, 120);
      this.feel?.request({ hitstop: 0.05, shake: 6 });
      this.feel?.word?.(this, 'BLOCKED', '#c9d8ee');
      this.feel?.damageNumber(this, chip, { col: '#c9d8ee' });
      if (!this.spendLuster(4) || this.hp <= 0) {
        this.hp = Math.max(1, this.hp);
        this.state = 'hurt';
        this.t = 0;
        this.hurtHeavy = true;
        this.feel?.word?.(this, 'GUARD BROKEN', '#ff8c7a');
      }
      this.lastResult = 'block';
      return 'block';
    }

    this.hp -= dmg;
    this.applyKnockback(fromX, fromY, o.heavy ? 260 : 160);
    this.inv = 0.55;
    this.hitAt = this.feel?.clock ?? 0;
    this.feel?.request({ hitstop: 0.09, shake: 14, flash: 0.12 });
    this.feel?.damageNumber(this, dmg, { col: '#ff8c7a' });
    this.feel?.hooks?.sfx?.('hurt');
    this.combo?.drop(1);
    if (this.hp <= 0) {
      this.die();
      return 'dead';
    }
    this.state = 'hurt';
    this.hurtHeavy = !!o.heavy;
    this.t = 0;
    this.lastResult = 'hurt';
    return 'hurt';
  }

  die() {
    this.hp = 0;
    this.dead = true;
    this.deadT = 0;
    this.state = 'dead';
    this.vx = this.vy = 0;
    this.feel?.bannerText('HINA FALLS', 'CHECKPOINT');
    this.feel?.hooks?.sfx?.('death');
  }

  // Death is a checkpoint, not a reset: nothing the player earned is taken.
  respawn(world = this.world) {
    this.dead = false;
    this.deadT = 0;
    this.hp = this.maxHp;
    this.state = 'idle';
    this.t = 0;
    this.inv = 1.2;
    this.kbx = this.kby = 0;
    this.vx = this.vy = 0;
    if (world?.respawn) {
      world.respawn(this);
    } else {
      this.x = 0;
      this.y = 0;
    }
    this.feel?.bannerText('RISE AGAIN', 'ALL PROGRESS KEPT');
  }

  draw(r, art) {
    const s = r.toScreen(this.x, this.y, this.z);
    const sx = Math.round(s.x);
    const sy = Math.round(s.y);
    const clock = r.clock ?? this.feel?.clock ?? 0;

    // Ground shadow, 2:1 ellipse, hard edge.
    const sh = this.shadowScale();
    r.ctx.fillStyle = 'rgba(11,10,18,0.45)';
    for (let i = -2; i <= 2; i++) {
      const w = Math.round(4 * sh) - Math.abs(i);
      if (w > 0) r.ctx.fillRect(sx - w, sy - 1 + Math.round(i * 0.5), w * 2, 1);
    }

    const flicker = this.inv > 0 && this.state !== 'dash' && ((clock * 30) | 0) % 2 === 0;
    const opts = {
      flip: this.faceSign,
      flash: this.flashK(clock),
      alpha: flicker ? 0.55 : 1,
      state: this.state,
      t: this.t,
      attack: this.attackName,
      form: this.form,
      bloom: this.bloom,
      ultimate: this.state === 'ultimate' ? this.t / (ULTIMATE_FRAMES * F) : 0,
    };
    art.draw('hina', r.ctx, sx, sy, this, opts);

    if (this.state === 'parry' && this.t <= (PARRY_FRAMES + this.fx('parryWindow')) * F) {
      r.ctx.fillStyle = 'rgba(255,217,138,0.8)';
      const rr = 10;
      for (let i = 0; i < 8; i++) {
        const an = (i / 8) * Math.PI * 2;
        r.ctx.fillRect(Math.round(sx + Math.cos(an) * rr), Math.round(sy - 10 + Math.sin(an) * rr * 0.5), 2, 2);
      }
    }
    // Charged heavy: a closing diamond, the same language as the flip gauge.
    if (this.state === 'attack' && FRAME_DATA[this.attackName]?.charge) {
      const k = Math.min(1, this.chargeT / ((FRAME_DATA[this.attackName].maxCharge ?? 24) * F));
      r.ctx.fillStyle = k >= 1 ? '#f2f7ff' : this.formDef.col;
      const rad = Math.round(16 - k * 8);
      for (let i = 0; i < 12; i++) {
        const an = (i / 12) * Math.PI * 2;
        r.ctx.fillRect(Math.round(sx + Math.cos(an) * rad), Math.round(sy - 8 + Math.sin(an) * rad * 0.5), 1, 1);
      }
    }
  }
}
