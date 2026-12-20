// Hina, the player. Frame-data-driven verb set:
//   light 4-hit chain (finisher launches), heavy (guard break), dash
//   (i-frames in the middle only), 10-frame parry with a perfect window,
//   three talismans, flip, and Mirror Bloom at full Luster.
//
// The world is duck-typed and optional so this class runs in a fixture:
//   world.solidAt(x, y, layer), world.bounds, world.layer, world.flip(),
//   world.enemies, world.respawn(player), world.hooks.sfx(name)
//
// input is an InputBuffer (combat/input.js): buffered action taps, holds and
// a screen-space move axis. All timing is in 60 Hz frames, converted here.

import { Entity, inCone } from '../entities/entity.js';

const F = 1 / 60;

// Reach +12% and lunge +10% from the WS-8 playtest: the blade read short of
// what the arc draws. The slash VFX is derived from `reach`, so art and hitbox
// still agree.
export const FRAME_DATA = {
  light1: { startup: 4, active: 3, recovery: 7, dmg: 6, posture: 8, reach: 34, arcDeg: 80, lunge: 253, chain: 'light2' },
  light2: { startup: 4, active: 3, recovery: 7, dmg: 7, posture: 9, reach: 36, arcDeg: 80, lunge: 264, chain: 'light3' },
  light3: { startup: 5, active: 4, recovery: 9, dmg: 9, posture: 12, reach: 38, arcDeg: 85, lunge: 275, chain: 'light4' },
  light4: {
    startup: 7, active: 5, recovery: 12, dmg: 14, posture: 22, reach: 43, arcDeg: 70,
    lunge: 286, launch: true, finisher: true,
  },
  heavy: {
    startup: 12, active: 4, recovery: 16, dmg: 20, posture: 38, reach: 49, arcDeg: 55,
    lunge: 198, guardBreak: true, heavy: true,
  },
};

export const PARRY_FRAMES = 10;
export const PARRY_RECOVERY = 6;
export const DASH_FRAMES = 20;
export const DASH_IFRAME = [4, 14]; // middle only, never the ends
export const FLIP_COST = 20;
export const FLIP_FRAMES = 12;
export const ULTIMATE_FRAMES = 45;

// Tuned for a 480x270 view (WS-8 feedback): the old 96 px/s read as a walk.
// 140 px/s over a room that is ~15 tiles wide crosses a screen in ~1.7 s.
const RUN_SPEED = 140;
const ACCEL_RATE = 22;
const STOP_RATE = 26;
const DASH_SPEED = 400;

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
    this.cornerAssist = true;
    this.feel = opts.feel ?? world?.feel ?? null;
    this.combo = opts.combo ?? world?.combo ?? null;
    this.particles = opts.particles ?? world?.particles ?? null;
    this.talismans = opts.talismans ?? null;

    this.maxHp = this.hp;
    this.luster = opts.luster ?? 40;
    this.maxLuster = opts.maxLuster ?? 100;
    this.state = 'idle';
    this.t = 0;
    this.attackName = null;
    this.chainQueued = null;
    this.hitSet = new Set();
    this.slashFired = false;
    this.inv = 0;
    this.dashCd = 0;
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
  }

  get alive() {
    return !this.dead;
  }

  gainLuster(n) {
    if (this.luster >= this.maxLuster) return;
    this.luster = Math.min(this.maxLuster, this.luster + n);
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
    this.state = 'attack';
    this.attackName = name;
    this.t = 0;
    this.chainQueued = null;
    this.hitSet.clear();
    this.slashFired = false;
    if (this.moveX || this.moveY) this.faceDir(this.moveX, this.moveY);
  }

  startDash(input) {
    this.state = 'dash';
    this.t = 0;
    this.dashCd = 10 * F;
    if (input && (input.ax || input.ay)) {
      const ax = input.ax;
      const ay = input.ay;
      this.faceDir(ax + ay, -ax + ay);
    }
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
    if (!this.spendLuster(FLIP_COST)) {
      this.feel?.word?.(this, 'NO LUSTER', '#8fa3c8');
      return false;
    }
    this.state = 'flip';
    this.t = 0;
    this.flipCd = 0.6;
    this.world?.flip?.();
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

  update(dt, input, world = this.world) {
    this.t += dt;
    if (this.inv > 0) this.inv -= dt;
    if (this.dashCd > 0) this.dashCd -= dt;
    if (this.flipCd > 0) this.flipCd -= dt;
    this.updateKnockback(dt);
    const landed = this.updateAir(dt);
    if (landed) this.feel?.hooks?.sfx?.('land');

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
      this.startAttack('light1');
      return;
    }
    if (input.tapped('heavy')) {
      this.startAttack('heavy');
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
      this.vx += (this.moveX * speed - this.vx) * (1 - Math.exp(-ACCEL_RATE * dt));
      this.vy += (this.moveY * speed - this.vy) * (1 - Math.exp(-ACCEL_RATE * dt));
      this.state = 'run';
    } else {
      this.vx *= Math.exp(-STOP_RATE * dt);
      this.vy *= Math.exp(-STOP_RATE * dt);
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

    // Cancel windows: chain at active end, dash two frames after it.
    if (this.t >= a1 && this.chainQueued) {
      this.startAttack(this.chainQueued);
      return;
    }
    if (this.t >= a1 + 2 * F && this.dashCd <= 0 && input.tapped('dash')) {
      this.startDash(input);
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
    const cos = Math.cos((A.arcDeg * Math.PI) / 180);
    const reach = A.reach + 4;
    for (let i = 0; i < targets.length; i++) {
      const e = targets[i];
      if (e.dead || this.hitSet.has(e)) continue;
      if (Math.abs(e.z + e.height * 0.5 - (this.z + 14)) > 26) continue;
      if (!inCone(this.x, this.y, this.dirX, this.dirY, e.x, e.y, reach + e.radius, cos)) continue;
      this.hitSet.add(e);
      const dmg = A.dmg * this.riposteBonus;
      const res = e.hurt(dmg, A.posture, this.x, this.y, {
        heavy: !!A.heavy,
        guardBreak: !!A.guardBreak,
        launch: !!A.launch,
        clock: this.feel?.clock ?? 0,
        attacker: this,
      });
      if (res && res.landed) {
        this.riposteBonus = 1;
        this.feel?.hit({
          target: e, heavy: !!A.heavy, crit: !!res.crit, dmg: res.dmg ?? dmg,
          dirX: this.dirX, dirY: this.dirY, col: '#ffe2a8', word: res.word ?? '',
        });
        this.combo?.add(1);
        this.gainLuster(1.5 * (this.combo ? this.combo.lusterPerHit() : 1) + (res.crit ? 2 : 0));
      } else if (res && res.blocked) {
        this.feel?.word?.(e, 'BLOCKED', '#c9d8ee');
        this.feel?.request({ hitstop: 0.05, shake: 5 });
        this.feel?.hooks?.sfx?.('block');
      }
    }
  }

  spawnSlash(A) {
    if (!this.particles) return;
    const heavy = !!A.heavy;
    this.particles.spawn('arc', {
      x: this.x + this.dirX * 6,
      y: this.y + this.dirY * 6,
      z: 12,
      r1: A.reach * 0.85,
      a0: heavy ? -2.3 : -1.6,
      a1: heavy ? 0.9 : 0.8,
      th: heavy ? 0.11 : 0.07,
      life: heavy ? 0.24 : 0.17,
      col: '#8fd0ff',
      col2: '#2a6bff',
      dir: this.faceSign,
      hot: 1,
    });
  }

  dashUpdate(dt, input, world) {
    const t0 = DASH_IFRAME[0] * F;
    const t1 = DASH_IFRAME[1] * F;
    this.dashInv = this.t >= t0 && this.t < t1;
    // Long, flat burst: ~120 px over 20 frames (was ~56 px over 16).
    const k = Math.max(0.7, 1 - (this.t / (DASH_FRAMES * F)) * 0.2);
    this.vx = this.dirX * DASH_SPEED * k;
    this.vy = this.dirY * DASH_SPEED * k;
    if (this.particles && ((this.t * 60) | 0) % 3 === 0) {
      this.particles.spawn('mote', {
        x: this.x, y: this.y, z: 10, life: 0.22, col: '#c9d8ee', size: 1, drag: 2,
      });
    }
    if (this.t >= DASH_FRAMES * F) {
      this.dashInv = false;
      this.state = 'idle';
    }
    this.move(dt, world);
  }

  parryUpdate(dt, input, world) {
    const win = PARRY_FRAMES * F;
    const rec = (PARRY_FRAMES + PARRY_RECOVERY) * F;
    this.vx *= Math.exp(-12 * dt);
    this.vy *= Math.exp(-12 * dt);
    if (this.parrySuccess) {
      // Let a light press after the beat start the riposte.
      if (this.t >= 7 * F && input.tapped('light')) {
        this.riposteBonus = 1.6;
        this.startAttack('light1');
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
    this.vx *= Math.exp(-8 * dt);
    this.vy *= Math.exp(-8 * dt);
    if (this.t >= FLIP_FRAMES * F) this.state = 'idle';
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
    if (this.state === 'parry' && this.t <= PARRY_FRAMES * F && facing) {
      this.parrySuccess = true;
      this.t = 0;
      this.feel?.parry(o.src ?? null, this.x + this.dirX * 12, this.y + this.dirY * 12, 12);
      this.gainLuster(15);
      this.combo?.parry();
      if (o.src && o.src.stagger) o.src.stagger(1.2);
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
      ultimate: this.state === 'ultimate' ? this.t / (ULTIMATE_FRAMES * F) : 0,
    };
    art.draw('hina', r.ctx, sx, sy, this, opts);

    if (this.state === 'parry' && this.t <= PARRY_FRAMES * F) {
      r.ctx.fillStyle = 'rgba(255,217,138,0.8)';
      const rr = 10;
      for (let i = 0; i < 8; i++) {
        const an = (i / 8) * Math.PI * 2;
        r.ctx.fillRect(Math.round(sx + Math.cos(an) * rr), Math.round(sy - 10 + Math.sin(an) * rr * 0.5), 2, 2);
      }
    }
  }
}
