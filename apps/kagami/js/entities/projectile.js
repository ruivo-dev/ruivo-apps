// Pooled projectiles (ink dabs, reflected shots). Teams: 'enemy' | 'player'.
// A projectile resolves once against one target; parrying an enemy shot flips
// it back at the sender for 1.6x damage.

import { Pool } from './pool.js';

function makeProjectile() {
  return {
    x: 0, y: 0, z: 8, vx: 0, vy: 0, vz: 0, life: 2, t: 0, radius: 4,
    team: 'enemy', dmg: 5, kind: 'ink', col: '#2b1f3d', col2: '#8fa3c8',
    parryable: true, homing: 0, spin: 0, dead: false, owner: null,
  };
}

export class ProjectilePool {
  constructor(cap = 48) {
    this.pool = new Pool(makeProjectile, cap);
  }

  get items() {
    return this.pool.items;
  }

  clear() {
    this.pool.clear();
  }

  spawn(o) {
    const p = this.pool.acquire();
    if (!p) return null;
    p.x = o.x ?? 0;
    p.y = o.y ?? 0;
    p.z = o.z ?? 8;
    p.vx = o.vx ?? 0;
    p.vy = o.vy ?? 0;
    p.vz = o.vz ?? 0;
    p.life = o.life ?? 2;
    p.t = 0;
    p.radius = o.radius ?? 4;
    p.team = o.team ?? 'enemy';
    p.dmg = o.dmg ?? 5;
    p.kind = o.kind ?? 'ink';
    p.col = o.col ?? '#2b1f3d';
    p.col2 = o.col2 ?? '#8fa3c8';
    p.parryable = o.parryable ?? true;
    p.homing = o.homing ?? 0;
    p.spin = o.spin ?? 0;
    p.dead = false;
    p.owner = o.owner ?? null;
    return p;
  }

  update(dt, { player = null, enemies = null, world = null, clock = 0 } = {}) {
    const items = this.pool.items;
    for (let i = items.length - 1; i >= 0; i--) {
      const p = items[i];
      p.t += dt;
      if (p.t >= p.life) {
        this.pool.release(i);
        continue;
      }
      if (p.homing && player && p.team === 'enemy') {
        const dx = player.x - p.x;
        const dy = player.y - p.y;
        const l = Math.hypot(dx, dy) || 1;
        p.vx += (dx / l) * p.homing * dt;
        p.vy += (dy / l) * p.homing * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (world && world.solidAt && world.solidAt(p.x, p.y, world.layer)) {
        this.pool.release(i);
        continue;
      }
      if (p.team === 'enemy' && player && !player.dead) {
        const rr = p.radius + player.radius;
        if ((p.x - player.x) ** 2 + (p.y - player.y) ** 2 < rr * rr) {
          const res = player.hurt(p.dmg, p.x, p.y, { src: p, projectile: true, parryable: p.parryable });
          if (res === 'parry' && p.parryable) {
            // Deflected: flip team, reverse, boost.
            p.team = 'player';
            p.vx = -p.vx * 1.6;
            p.vy = -p.vy * 1.6;
            p.dmg *= 1.6;
            p.life = Math.max(p.life, p.t + 1.2);
            p.col = '#ffd98a';
            p.col2 = '#fff6dc';
          } else {
            this.pool.release(i);
          }
          continue;
        }
      } else if (p.team === 'player' && enemies) {
        let hit = false;
        for (let j = 0; j < enemies.length; j++) {
          const e = enemies[j];
          if (e.dead) continue;
          const rr = p.radius + e.radius;
          if ((p.x - e.x) ** 2 + (p.y - e.y) ** 2 < rr * rr && Math.abs(p.z - (e.z + e.height * 0.5)) < e.height) {
            e.hurt(p.dmg, 10, p.x, p.y, { projectile: true, clock });
            hit = true;
            break;
          }
        }
        if (hit) this.pool.release(i);
      }
    }
  }

  draw(ctx, view, art) {
    const items = this.pool.items;
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      const s = view.toScreen(p.x, p.y, p.z);
      const X = Math.round(s.x);
      const Y = Math.round(s.y);
      const r = p.radius;
      ctx.fillStyle = p.col;
      ctx.fillRect(X - r, Y - r + 1, r * 2, r * 2 - 1);
      ctx.fillStyle = p.col2;
      ctx.fillRect(X - r + 1, Y - r + 1, 2, 2);
      ctx.fillStyle = p.col;
      ctx.fillRect(X - 1, Y + r, 2, 2);
    }
  }
}
