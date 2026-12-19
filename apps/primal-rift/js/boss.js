// The Rift Warden: the roster's constant and the reference implementation of
// the Boss framework in bosses.js. Same interface as Enemy (update/hurt/die/
// draw) so main keeps one enemies list, and the same public fields hud/main
// read: type, name, x, y, r, hp, maxHp, phase, dead, poise, statuses.
//
// Its exact kit (pool weights, timings, damage formulas and pixel art) stays
// here; the shared state machine, phase gates and draw helpers come from Boss.

import { pxCircle, pxLine, pxRect, shadow } from './art.js';
import { dist, angleTo } from './rng.js';
import { Boss, BOSSES, registerBossImpl } from './bosses.js';

export class Warden extends Boss {
  constructor(x, y, depth = 3) {
    super(x, y, depth, BOSSES.rift_warden);
  }

  // The Warden's pool is intentionally stateful: phase 1 leans on whichever
  // attack the distance punishes, phase 2 alternates charge/beam, phase 3 has
  // the full kit. Kept verbatim from the original fight.
  choose(world, d) {
    const p = world.player;
    const pool = [];
    if (this.phase === 1) pool.push('slam', 'volley', d < 120 ? 'slam' : 'volley');
    if (this.phase === 2) pool.push('charge', 'beam', 'volley', d < 100 ? 'charge' : 'beam');
    if (this.phase === 3) pool.push('slam', 'beam', 'volley', 'charge', 'summon');
    const kind = world.rng.pick(pool);
    const data = this.data.attacks[kind];
    const ph = this.phaseDef;
    const wind = data.wind * (ph.windMul ?? 1);
    const dur = data.act;
    const recover = ph.recover ?? data.recover;
    this.beginAttack(world, kind, wind, dur, recover, angleTo(this.x, this.y, p.x, p.y));
  }

  runAttack(atk, dt, world, ang) {
    const p = world.player;
    const a = this.data.attacks[atk.kind] || {};
    switch (atk.kind) {
      case 'slam': {
        if (!this.did && this.t >= 0.18) {
          this.did = true;
          world.aoe(this.x, this.y, a.radius ?? 64, this.attackDmg(a), 'earth', { playerOnly: true });
          world.particles.ring(this.x, this.y, '#ffcf6d', 26, 190, 0.5);
          world.particles.burst(this.x, this.y, { n: 20, color: '#c9a06a', speed: 110, life: 0.6 });
          world.shake = Math.max(world.shake, 16);
          world.hitstop = Math.max(world.hitstop, 0.08);
        }
        break;
      }
      case 'volley': {
        if (!this.did) {
          this.did = true;
          const n = this.attackCount(a);
          for (let i = 0; i < n; i++) {
            const aa = (i / n) * Math.PI * 2 + this.t;
            world.spawnProjectile({
              x: this.x, y: this.y, vx: Math.cos(aa) * (a.speed ?? 95), vy: Math.sin(aa) * (a.speed ?? 95),
              r: 4, dmg: this.attackDmg(a), life: 3.4, color: this.phaseDef.glow,
            });
          }
          world.audio.play('cast', -0.2);
        }
        break;
      }
      case 'charge': {
        if (!this.did) {
          this.did = true;
          this.chargeDir = atk.ang;
          this.contact = false;
          world.audio.play('dash', -0.3);
        }
        const sp = a.speed ?? 260;
        this.x += Math.cos(this.chargeDir) * sp * dt;
        this.y += Math.sin(this.chargeDir) * sp * dt;
        world.particles.spawn({
          kind: 'streak', x: this.x, y: this.y, vx: 0, vy: 0, life: 0.25,
          color: this.phaseDef.glow, size: 4, hot: true,
        });
        if (!this.contact && dist(this.x, this.y, p.x, p.y) < this.r + p.r + 2) {
          this.contact = true;
          p.hurt(this.attackDmg(a), this.x, this.y, world);
          world.shake = Math.max(world.shake, 12);
        }
        break;
      }
      case 'beam': {
        if (!this.did && this.t >= 0.1) {
          this.did = true;
          const ang2 = angleTo(this.x, this.y, p.x, p.y);
          atk.beamAng = ang2;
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
          const n = this.attackCount(a);
          for (let i = 0; i < n; i++) {
            const aa = world.rng.range(0, 6.28);
            world.spawnEnemy(world.rng.chance(0.5) ? 'imp' : 'shade',
              this.x + Math.cos(aa) * 44, this.y + Math.sin(aa) * 44);
          }
          world.particles.ring(this.x, this.y, '#c07aff', 18, 120, 0.45);
          world.audio.play('cast', 0.2);
        }
        break;
      }
      default: break;
    }
  }

  draw(ctx, time) {
    const ph = this.phaseDef;
    const bob = Math.sin(time * 2.2 + this.seed) * 2;
    const x = Math.round(this.x);
    const y = Math.round(this.y + bob);

    shadow(ctx, x, Math.round(this.y) + this.r + 2, 18, 4, 0.5);

    // telegraphs under the body
    this.drawTelegraph(ctx, x, y);

    // orbiting crystals
    this.drawCrystals(ctx, x, y, time, ph, 4);

    // body: stacked stone plates around a small molten core
    pxCircle(ctx, x, y, this.r, '#150f1e');
    pxCircle(ctx, x, y, this.r - 3, '#332544');
    pxCircle(ctx, x - 13, y - 4, 7, '#2a1e3a');
    pxCircle(ctx, x + 13, y - 4, 7, '#2a1e3a');
    pxCircle(ctx, x, y - 1, 11, ph.color);
    pxCircle(ctx, x, y - 1, 5, ph.glow);
    pxCircle(ctx, x, y - 1, 2, '#fff');

    // horns / crown
    pxLine(ctx, x - 13, y - 12, x - 19, y - 24, 3, '#150f1e');
    pxLine(ctx, x + 13, y - 12, x + 19, y - 24, 3, '#150f1e');
    pxRect(ctx, x - 20, y - 26, 3, 3, ph.glow);
    pxRect(ctx, x + 18, y - 26, 3, 3, ph.glow);

    // eyes
    pxRect(ctx, x - 5, y - 7, 3, 2, '#fff');
    pxRect(ctx, x + 3, y - 7, 3, 2, '#fff');

    // cracks glow brighter as health drops
    const crack = 1 - this.hpK;
    ctx.globalAlpha = 0.3 + crack * 0.6;
    pxLine(ctx, x - 4, y + 4, x - 10, y + 12, 1, ph.glow);
    pxLine(ctx, x + 5, y + 2, x + 11, y + 10, 1, ph.glow);
    pxLine(ctx, x - 12, y - 4, x - 16, y - 9, 1, ph.glow);
    ctx.globalAlpha = 1;

    this.drawHitFlash(ctx, x, y);
    this.drawStaggerMarks(ctx, x, y);
  }
}

// makeBoss('rift_warden', ...) resolves to this class without bosses.js
// importing boss.js (which would be a cycle).
registerBossImpl('rift_warden', Warden);
