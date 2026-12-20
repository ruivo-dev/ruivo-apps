// The encounter: owns every hostile body, the group attack token, body
// separation, projectiles and wards. Enemies never overlap; only one melee
// foe winds up, strikes or recovers at a time, so a mob queues instead of
// swinging in unison.

import { separateBodies } from '../entities/entity.js';
import { ProjectilePool } from '../entities/projectile.js';
import { Enemy, ENEMY_TYPES } from './enemy.js';
import { Rng } from '../entities/rng.js';

function byDepth(a, b) {
  return (a.x + a.y) - (b.x + b.y) || a.z - b.z;
}

export class Encounter {
  constructor({ world = null, player = null, feel = null, combo = null, particles = null, rng = null } = {}) {
    this.world = world;
    this.player = player;
    this.feel = feel;
    this.combo = combo;
    this.particles = particles;
    this.rng = rng ?? new Rng(7);
    this.enemies = [];
    this.projectiles = new ProjectilePool(48);
    this.wards = [];
    this.tokenHolder = null;
    this.boss = null;
    this.clock = 0;
    this.drawList = [];
    if (world) {
      world.enemies = this.enemies;
      world.player = player;
    }
  }

  spawn(type, x, y, opts = {}) {
    const def = typeof type === 'string' ? ENEMY_TYPES[type] : type;
    if (!def) return null;
    const e = new Enemy(def, this.world, {
      x, y, feel: this.feel, rng: this.rng, ...opts,
    });
    this.enemies.push(e);
    return e;
  }

  spawnBoss(boss) {
    this.boss = boss;
    this.enemies.push(boss);
    return boss;
  }

  get living() {
    let n = 0;
    for (const e of this.enemies) if (!e.dead) n++;
    return n;
  }

  holdsToken(e) {
    const h = this.tokenHolder;
    if (h && (h.dead || !(h.state === 'wind' || h.state === 'strike' || h.state === 'recover'))) this.tokenHolder = null;
    if (this.tokenHolder && this.tokenHolder !== e) return false;
    this.tokenHolder = e;
    return true;
  }

  fireProjectile(o) {
    return this.projectiles.spawn(o);
  }

  addWard(x, y, r, life) {
    this.wards.push({ x, y, r, life, maxLife: life, t: 0, stunned: new Set() });
  }

  update(dt, clock = 0) {
    this.clock = clock;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      e.update(dt, {
        player: this.player,
        world: this.world,
        token: e.boss ? true : this.holdsToken(e),
        encounter: this,
        clock,
      });
    }
    this.separate();
    this.projectiles.update(dt, { player: this.player, enemies: this.enemies, world: this.world, clock });
    this.updateWards(dt);

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.dead && e.deathT > 2.1 && !e.boss) this.enemies.splice(i, 1);
    }
  }

  separate() {
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.dead || a.defeated) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (b.dead || b.defeated) continue;
        if (Math.abs(a.z - b.z) > 24) continue;
        separateBodies(a, b, 0.5);
      }
      const p = this.player;
      if (p && !p.dead && p.state !== 'dash') separateBodies(p, a, 0.8);
    }
  }

  updateWards(dt) {
    for (let i = this.wards.length - 1; i >= 0; i--) {
      const w = this.wards[i];
      w.t += dt;
      w.life -= dt;
      if (w.life <= 0) {
        this.wards.splice(i, 1);
        continue;
      }
      for (const e of this.enemies) {
        if (e.dead || w.stunned.has(e)) continue;
        if ((e.x - w.x) ** 2 + (e.y - w.y) ** 2 < (w.r + e.radius) ** 2) {
          w.stunned.add(e);
          e.stagger(1.2);
          this.feel?.word?.(e, 'WARDED', '#f2c14e');
          this.feel?.hooks?.sfx?.('bell');
          this.particles?.spawn('ring', { x: e.x, y: e.y, z: 1, r0: 3, r1: 18, life: 0.3, col: '#f2c14e', w: 1, flat: 0.5 });
        }
      }
    }
  }

  // --- queries used by talismans ------------------------------------------
  aoe(x, y, r, hit) {
    let n = 0;
    for (const e of this.enemies) {
      if (e.dead) continue;
      if ((e.x - x) ** 2 + (e.y - y) ** 2 > (r + e.radius) ** 2) continue;
      const mult = hit.element === 'paper' && e.def?.spirit ? 1.5 : 1;
      e.hurt(hit.dmg * mult, hit.posture, x, y, {
        guardBreak: !!hit.guardBreak,
        clock: this.clock,
      });
      n++;
    }
    return n;
  }

  nearestInCone(x, y, dx, dy, reach, cosHalf) {
    let best = null;
    let bestD = Infinity;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const ex = e.x - x;
      const ey = e.y - y;
      const d = Math.hypot(ex, ey);
      if (d > reach + e.radius || d >= bestD) continue;
      if (d > 0.001 && (ex / d) * dx + (ey / d) * dy < cosHalf) continue;
      best = e;
      bestD = d;
    }
    return best;
  }

  reset() {
    this.enemies.length = 0;
    this.projectiles.clear();
    this.wards.length = 0;
    this.tokenHolder = null;
    this.boss = null;
  }

  draw(r, art) {
    const ctx = r.ctx;
    // Wards first: they are floor marks.
    for (const w of this.wards) {
      const s = r.toScreen(w.x, w.y, 0);
      const pulse = 0.5 + 0.5 * Math.sin(w.t * 8);
      const rw = w.r;
      ctx.fillStyle = w.life < 1 && ((w.t * 20) | 0) % 2 ? '#a8752e' : '#f2c14e';
      for (let i = 0; i < 24; i++) {
        if (i % 2) continue;
        const an = (i / 24) * Math.PI * 2;
        ctx.fillRect(Math.round(s.x + Math.cos(an) * rw), Math.round(s.y + Math.sin(an) * rw * 0.5), 2, 1);
      }
      ctx.fillStyle = '#ffe6a1';
      ctx.fillRect(Math.round(s.x) - 1, Math.round(s.y) - 4 - Math.round(pulse * 2), 2, 3);
    }

    // Painter's order: (x + y), then z.
    const list = this.drawList;
    list.length = 0;
    for (const e of this.enemies) list.push(e);
    if (this.player) list.push(this.player);
    list.sort(byDepth);
    for (const e of list) e.draw(r, art);

    this.projectiles.draw(ctx, r, art);
  }
}
