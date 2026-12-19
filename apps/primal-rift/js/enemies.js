// Enemy roster and their state machines. Every attack is data with a real
// wind-up (the telegraph), a strike, and a recover window you can punish.

import { ELEMENTS, STATUS, applyStatus } from './elements.js';
import { drawEnemy } from './art.js';
import { clamp, dist, angleTo } from './rng.js';

export const ET = {
  imp: {
    hp: 30, r: 6, speed: 64, dmg: 10, poise: 24, wind: 0.44, hit: 0.12, recover: 0.38,
    reach: 24, arc: 1.9, color: '#c8452f', accent: '#ff9a5e', xp: 1, knock: 90,
  },
  brute: {
    hp: 92, r: 11, speed: 32, dmg: 22, poise: 70, wind: 0.9, hit: 0.18, recover: 0.75,
    reach: 34, arc: 2.6, color: '#8a5a3c', accent: '#d29a6a', xp: 3, knock: 160, slam: true,
  },
  wisp: {
    hp: 22, r: 5, speed: 38, dmg: 8, poise: 12, wind: 0.65, hit: 0.1, recover: 0.65,
    reach: 130, ranged: true, color: '#3f7f9e', accent: '#8fe0ff', xp: 2, knock: 40,
  },
  shade: {
    hp: 46, r: 7, speed: 68, dmg: 13, poise: 30, wind: 0.55, hit: 0.14, recover: 0.45,
    reach: 28, arc: 2.1, color: '#5a4470', accent: '#b38ad8', xp: 2, knock: 110, blink: true,
  },
};

export class Enemy {
  constructor(type, x, y, depth = 1, rng) {
    const d = ET[type] || ET.imp;
    this.type = type;
    this.x = x; this.y = y;
    this.r = d.r;
    this.depth = depth;
    this.maxHp = Math.round(d.hp * (1 + (depth - 1) * 0.22));
    this.hp = this.maxHp;
    this.maxPoise = d.poise;
    this.poise = d.poise;
    this.dmg = d.dmg * (1 + (depth - 1) * 0.12);
    this.speed = d.speed;
    this.st = 'chase';
    this.t = 0;
    this.cd = 0.3 + Math.random() * 0.6;
    this.hitT = 0;
    this.kx = 0; this.ky = 0;
    this.dead = false;
    this.seed = Math.random() * 10;
    this.statuses = {};
    this.atk = null;
    this.did = false;
    this.stagDur = 1.1;
    this.staggerCd = 0;
    this.mudT = 0;
    this.face = 1;
    this.rng = rng;
  }

  get def() { return ET[this.type]; }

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

    // status effects
    this.tickStatuses(dt, world);

    const p = world.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const ang = angleTo(this.x, this.y, p.x, p.y);
    if (Math.abs(Math.cos(ang)) > 0.2) this.face = Math.cos(ang) > 0 ? 1 : -1;

    switch (this.st) {
      case 'chase': {
        this.cd -= dt;
        const want = this.def.ranged ? this.def.reach * 0.7 : this.def.reach * 0.8;
        const slowK = Math.max(0.2, 1 - (this.statuses.soak ? STATUS.soak.slow : 0) - (this.mudT > 0 ? 0.35 : 0));
        const sp = this.speed * slowK;
        if (d > want) {
          this.x += Math.cos(ang) * sp * dt;
          this.y += Math.sin(ang) * sp * dt;
        } else if (this.def.ranged && d < this.def.reach * 0.45) {
          this.x -= Math.cos(ang) * sp * 0.7 * dt;
          this.y -= Math.sin(ang) * sp * 0.7 * dt;
        }
        if (d < this.def.reach && this.cd <= 0 && p.alive && world.takeToken(this)) {
          this.st = 'wind';
          this.t = 0;
          this.atk = { wind: this.def.wind, hit: this.def.hit, recover: this.def.recover, ang };
          world.audio.play('tele');
        }
        break;
      }
      case 'wind': {
        if (this.atk.ang != null) this.atk.ang = ang;
        if (this.t >= this.atk.wind) {
          this.st = 'strike';
          this.t = 0;
          this.did = false;
        }
        break;
      }
      case 'strike': {
        if (!this.did) {
          this.did = true;
          this.strike(world, ang, d);
        }
        if (this.t >= this.atk.hit) {
          this.st = 'recover';
          this.t = 0;
        }
        break;
      }
      case 'recover': {
        if (this.t >= this.atk.recover) {
          this.st = 'chase';
          this.cd = 0.45 + Math.random() * 0.8;
          world.releaseToken(this);
          this.atk = null;
        }
        break;
      }
      case 'stagger': {
        if (this.t >= this.stagDur) {
          this.st = 'chase';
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

  strike(world, ang, d) {
    const p = world.player;
    if (this.def.ranged) {
      world.spawnProjectile({
        x: this.x, y: this.y,
        vx: Math.cos(ang) * 120, vy: Math.sin(ang) * 120,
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
    const step = Math.min(12, Math.max(0, d - this.def.reach * 0.5));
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
          world.addText(this.x + (Math.random() - 0.5) * 8, this.y - 10, `${Math.round(dmg)}`, STATUS.burn.color, 5);
          world.particles.spawn({ kind: 'spark', x: this.x, y: this.y - 2, vx: (Math.random() - 0.5) * 10, vy: -16, life: 0.4, color: STATUS.burn.color, hot: true, drag: 1.5 });
          if (this.hp <= 0 && !this.dead) { this.die(world, Math.random() * 6.28); return; }
        }
      } else if (k === 'shock' && Math.random() < dt * 4) {
        world.particles.spawn({ kind: 'spark', x: this.x + (Math.random() - 0.5) * 10, y: this.y - 4, vx: 0, vy: 0, life: 0.12, color: STATUS.shock.color, hot: true });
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
    const total = dmg * mul;
    this.hp -= total;
    this.hitT = 0.12;

    // poise
    const poiseDmg = total * (opts.element === 'earth' ? 1.2 : 0.7);
    this.poise -= poiseDmg;
    if (this.poise <= 0) {
      this.poise = this.maxPoise;
      if (this.staggerCd <= 0) {
        this.st = 'stagger';
        this.t = 0;
        this.stagDur = 0.9 + this.depth * 0.04;
        this.staggerCd = 2.2;
        world.releaseToken(this);
        world.addText(this.x, this.y - 18, 'BROKEN', '#ffe28a', 6);
      }
    }

    // knockback
    const k = (this.def.knock || 80) * (opts.knock ? opts.knock / 80 : 1) * (world.player.stats.knockMul || 1);
    this.kx += Math.cos(ang) * k;
    this.ky += Math.sin(ang) * k;

    const color = opts.crit ? '#ffe66d' : '#ffd9c4';
    world.addText(this.x + (Math.random() - 0.5) * 6, this.y - 12, `${Math.round(total)}${opts.crit ? '!' : ''}`, color, opts.crit ? 7 : 5);

    world.particles.burst(this.x, this.y, {
      n: opts.crit ? 10 : 5, color: opts.crit ? '#ffe66d' : this.def.accent,
      speed: opts.crit ? 70 : 45, life: 0.3, angle: ang, spread: 1.6, hot: true,
    });

    world.audio.play(opts.crit ? 'crit' : 'hit');
    world.hitstop = Math.max(world.hitstop, opts.crit ? 0.09 : 0.05);
    world.shake = Math.max(world.shake, opts.crit ? 9 : 5);
    world.flash = Math.max(world.flash, opts.crit ? 0.06 : 0.03);

    if (this.hp <= 0) this.die(world, ang);
  }

  die(world, ang) {
    if (this.dead) return;
    this.dead = true;
    this.hp = 0;
    world.releaseToken(this);
    world.killEnemy(this, ang);
  }

  draw(ctx, time) { drawEnemy(ctx, this, time); }
}
