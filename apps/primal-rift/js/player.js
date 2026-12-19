// The Riftwalker: one controller, three weapon families (blade / spear / bow).
// Movement, dash and the attack timeline are shared; the hero's chain data and
// weapon type decide what a swing actually does.

import { ELEMENTS } from './elements.js';
import { HEROES } from './heroes.js';
import { drawPlayer } from './art.js';
import { clamp, dist, angleTo } from './rng.js';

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

    this.dash = { charges: 3, max: 3, cd: 0, t: 0, dx: 0, dy: 0, hit: null };
    this.atk = { t: -1, dur: 0, chain: 0, angle: 0, hit: null, lungeX: 0, lungeY: 0 };
    this.chainT = 0;
    this.castCd = 0;

    this.stats = {
      dmgMul: 1,
      speedMul: 1,
      crit: 0.08,
      maxDash: 3,
      dashRegen: 1.1,
      lifesteal: 0,
      castCdMul: 1,
      knockMul: 1,
      armor: 0,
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
    if (this.chainT > 0) this.chainT -= dt; else this.atk.chain = 0;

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

    const ax = input.axis();

    if (this.dash.t > 0) {
      this.dash.t -= dt;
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
      const sp = this.speed * this.stats.speedMul;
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

    if (this.atk.t >= 0 && this.atk.lungeX) {
      this.x += this.atk.lungeX * dt;
      this.y += this.atk.lungeY * dt;
      this.atk.lungeX *= 0.8;
      this.atk.lungeY *= 0.8;
    }

    if (this.atk.t >= 0) {
      this.atk.t += dt;
      const c = this.chain[Math.min(this.atk.chain, this.chain.length - 1)];
      if (this.atk.hit === null && this.atk.t >= c.a0) {
        this.atk.hit = new Set();
        world.audio.play('swing');
        if (c.shot) this.shoot(world, c);
        // tier-3 finishers detonate
        if (this.tier >= 3 && this.atk.chain === this.chain.length - 1) {
          world.aoe(this.x + Math.cos(this.atk.angle) * 18, this.y + Math.sin(this.atk.angle) * 18,
            30, 9 * this.stats.dmgMul, this.element, { knock: 100 });
        }
      }
      if (!c.shot && this.atk.hit && this.atk.t <= c.a1) this.sweep(world, c);
      if (this.atk.t >= this.atk.dur) {
        this.atk.t = -1;
        this.atk.hit = null;
      }
    }

    if (input.tap('light')) this.tryAttack(world);
    if (input.tap('dash')) this.tryDash(input);
    if (input.tap('cast')) this.tryCast(world);

    if (!this.moving && this.atk.t < 0) this.faceNearest(world);

    const b = world.bounds;
    this.x = clamp(this.x, b.x + this.r, b.x + b.w - this.r);
    this.y = clamp(this.y, b.y + this.r, b.y + b.h - this.r);
  }

  tryAttack(world) {
    if (this.dash.t > 0) return;
    const cur = this.atk.t >= 0 ? this.chain[Math.min(this.atk.chain, this.chain.length - 1)] : null;
    const canChain = this.atk.t >= 0 && this.atk.t > cur.a1;
    if (this.atk.t >= 0 && !canChain) return;
    const chain = canChain ? Math.min(this.chain.length - 1, this.atk.chain + 1) : 0;
    const c = this.chain[chain];
    this.atk = {
      t: 0, dur: c.dur, chain, angle: this.dirAngle, hit: null,
      lungeX: Math.cos(this.dirAngle) * c.lunge,
      lungeY: Math.sin(this.dirAngle) * c.lunge,
    };
    this.chainT = c.dur + 0.35;
    this.faceNearest(world);
    this.atk.angle = this.dirAngle;
  }

  sweep(world, c) {
    const reach = c.reach * this.tierMul();
    for (const e of world.enemies) {
      if (e.dead || this.atk.hit.has(e)) continue;
      const d = dist(this.x, this.y, e.x, e.y);
      if (d > reach + e.r) continue;
      let da = Math.atan2(e.y - this.y, e.x - this.x) - this.atk.angle;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) > c.arc / 2) continue;
      this.atk.hit.add(e);
      const crit = Math.random() < this.stats.crit;
      const dmg = c.dmg * this.stats.dmgMul * this.tierMul() * (crit ? 1.8 : 1);
      const ang = Math.atan2(e.y - this.y, e.x - this.x);
      world.damageEnemy(e, dmg, ang, { element: this.element, infuse: this.infuse, crit, chain: c.chain });
      if (this.stats.lifesteal && this.hp < this.maxHp) {
        this.hp = Math.min(this.maxHp, this.hp + dmg * this.stats.lifesteal);
      }
    }
  }

  shoot(world, c) {
    const n = c.shots || 1;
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
      });
    }
  }

  tryDash(input) {
    if (this.dash.charges <= 0 || this.dash.t > 0) return;
    const ax = input.axis();
    const a = ax.m > 0 ? Math.atan2(ax.y, ax.x) : this.dirAngle;
    this.dash.charges--;
    if (this.dash.charges === this.dash.max - 1) this.dash.cd = this.stats.dashRegen;
    this.dash.t = 0.16;
    this.dash.dx = Math.cos(a) * 260;
    this.dash.dy = Math.sin(a) * 260;
    this.dash.hit = new Set();
    this.iframes = Math.max(this.iframes, 0.2);
    this.dirAngle = a;
    this.trail.push({ x: this.x, y: this.y, life: 0.22, max: 0.22 });
  }

  tryCast(world) {
    if (this.castCd > 0 || this.dash.t > 0) return;
    const el = ELEMENTS[this.element];
    const c = el.cast;
    this.castCd = c.cd * this.stats.castCdMul;
    world.castElement(this, el, c);
  }

  hurt(dmg, fromX, fromY, world) {
    if (this.iframes > 0 || this.hp <= 0) return false;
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
    if (this.hp <= 0) world.playerDied();
    return true;
  }

  draw(ctx, time) { drawPlayer(ctx, this, time); }
}
