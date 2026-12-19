// The Rift Warden: a three-phase arena boss. Same interface as Enemy
// (update/hurt/die/draw) so main can keep one enemies list.

import { pxCircle, pxRing, pxLine, pxRect, pxDiamond, shadow } from './art.js';
import { clamp, dist, angleTo, angDiff } from './rng.js';

const PHASE = [
  { at: 1.0, color: '#b98a4a', glow: '#ffcf6d', name: 'STONE' },
  { at: 0.66, color: '#3aa0ff', glow: '#8fdcff', name: 'STORM' },
  { at: 0.33, color: '#c07aff', glow: '#ecc8ff', name: 'FRENZY' },
];

export class Warden {
  constructor(x, y, depth = 3) {
    this.type = 'warden';
    this.name = 'RIFT WARDEN';
    this.x = x; this.y = y;
    this.r = 20;
    this.depth = depth;
    this.maxHp = 380 + depth * 60;
    this.hp = this.maxHp;
    this.maxPoise = 140;
    this.poise = this.maxPoise;
    this.poiseShown = this.maxPoise;
    this.dead = false;
    this.statuses = {};
    this.hitT = 0;
    this.staggerCd = 0;
    this.st = 'idle';
    this.t = 0;
    this.cd = 1.4;
    this.atk = null;
    this.did = false;
    this.seed = Math.random() * 10;
    this.face = 1;
    this.kx = 0; this.ky = 0;
    this.phase = 1;
    this.summoned = 0;
    this.contact = false;
    this.def = { color: '#7a6a9a', accent: '#e0c8ff', xp: 12, knock: 0 };
  }

  get hpK() { return Math.max(0, this.hp / this.maxHp); }

  update(dt, world) {
    if (this.dead) return;
    this.t += dt;
    if (this.hitT > 0) this.hitT -= dt;
    if (this.staggerCd > 0) this.staggerCd -= dt;
    this.poise = Math.min(this.maxPoise, this.poise + 4 * dt);
    this.poiseShown += (this.poise - this.poiseShown) * Math.min(1, dt * 8);

    const ratio = this.hp / this.maxHp;
    const ph = ratio > 0.66 ? 1 : ratio > 0.33 ? 2 : 3;
    if (ph !== this.phase) {
      this.phase = ph;
      this.st = 'phase';
      this.t = 0;
      this.atk = null;
      world.aoe(this.x, this.y, 54, 0, 'void', {});
      world.particles.ring(this.x, this.y, PHASE[ph - 1].glow, 24, 150, 0.6);
      world.addText(this.x, this.y - 34, `PHASE ${ph}`, PHASE[ph - 1].glow, 8);
      world.shake = Math.max(world.shake, 14);
      world.hitstop = Math.max(world.hitstop, 0.12);
      world.audio.play('bossphase');
    }

    const p = world.player;
    const d = dist(this.x, this.y, p.x, p.y);
    const ang = angleTo(this.x, this.y, p.x, p.y);
    this.face = Math.cos(ang) >= 0 ? 1 : -1;

    switch (this.st) {
      case 'idle': {
        this.cd -= dt;
        if (d > 90) { this.x += Math.cos(ang) * 24 * dt; this.y += Math.sin(ang) * 24 * dt; }
        if (this.cd <= 0 && p.alive) this.choose(world, d);
        break;
      }
      case 'wind': {
        if (this.t >= this.atk.wind) { this.st = 'act'; this.t = 0; this.did = false; }
        break;
      }
      case 'act': {
        this.act(dt, world, ang);
        if (this.t >= this.atk.dur) { this.st = 'recover'; this.t = 0; }
        break;
      }
      case 'recover': {
        if (this.t >= this.atk.recover) { this.st = 'idle'; this.t = 0; this.cd = 0.55 + world.rng.next() * 0.7; this.atk = null; }
        break;
      }
      case 'phase': {
        if (this.t >= 0.8) { this.st = 'idle'; this.t = 0; this.cd = 0.5; }
        break;
      }
      case 'stagger': {
        if (this.t >= 0.7) { this.st = 'idle'; this.poise = this.maxPoise; this.t = 0; }
        break;
      }
      default: break;
    }

    const b = world.bounds;
    this.x = clamp(this.x, b.x + this.r, b.x + b.w - this.r);
    this.y = clamp(this.y, b.y + this.r, b.y + b.h - this.r);
  }

  choose(world, d) {
    const p = world.player;
    const pool = [];
    if (this.phase === 1) pool.push('slam', 'volley', d < 120 ? 'slam' : 'volley');
    if (this.phase === 2) pool.push('charge', 'beam', 'volley', d < 100 ? 'charge' : 'beam');
    if (this.phase === 3) pool.push('slam', 'beam', 'volley', 'charge', 'summon');
    const kind = world.rng.pick(pool);
    const wind = { slam: 0.9, volley: 0.7, charge: 0.75, beam: 1.05, summon: 0.8 }[kind] * (this.phase === 3 ? 0.8 : 1);
    const dur = { slam: 0.5, volley: 0.45, charge: 0.42, beam: 0.5, summon: 0.6 }[kind];
    this.atk = { kind, wind, dur, recover: this.phase === 3 ? 0.5 : 0.8, ang: angleTo(this.x, this.y, p.x, p.y) };
    this.st = 'wind';
    this.t = 0;
    world.audio.play('tele', -0.2);
  }

  act(dt, world, ang) {
    const p = world.player;
    const a = this.atk;
    switch (a.kind) {
      case 'slam': {
        if (!this.did && this.t >= 0.18) {
          this.did = true;
          world.aoe(this.x, this.y, 64, 26 + this.depth * 2, 'earth', { playerOnly: true });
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
          const n = this.phase === 1 ? 8 : 12;
          for (let i = 0; i < n; i++) {
            const aa = (i / n) * Math.PI * 2 + this.t;
            world.spawnProjectile({
              x: this.x, y: this.y, vx: Math.cos(aa) * 95, vy: Math.sin(aa) * 95,
              r: 4, dmg: 9 + this.depth, life: 3.4, color: PHASE[this.phase - 1].glow,
            });
          }
          world.audio.play('cast', -0.2);
        }
        break;
      }
      case 'charge': {
        if (!this.did) {
          this.did = true;
          this.chargeDir = a.ang;
          this.contact = false;
          world.audio.play('dash', -0.3);
        }
        const sp = 260;
        this.x += Math.cos(this.chargeDir) * sp * dt;
        this.y += Math.sin(this.chargeDir) * sp * dt;
        world.particles.spawn({
          kind: 'streak', x: this.x, y: this.y, vx: 0, vy: 0, life: 0.25,
          color: PHASE[this.phase - 1].glow, size: 4, hot: true,
        });
        if (!this.contact && dist(this.x, this.y, p.x, p.y) < this.r + p.r + 2) {
          this.contact = true;
          p.hurt(20 + this.depth * 2, this.x, this.y, world);
          world.shake = Math.max(world.shake, 12);
        }
        break;
      }
      case 'beam': {
        if (!this.did && this.t >= 0.1) {
          this.did = true;
          const ang2 = angleTo(this.x, this.y, p.x, p.y);
          a.beamAng = ang2;
          const len = 300;
          for (let i = 0; i < 34; i++) {
            const t = i / 34;
            world.particles.spawn({
              kind: 'spark',
              x: this.x + Math.cos(ang2) * len * t, y: this.y + Math.sin(ang2) * len * t,
              vx: (Math.random() - 0.5) * 24, vy: (Math.random() - 0.5) * 24,
              life: 0.3 + Math.random() * 0.2, color: '#fff7b0', hot: true,
            });
          }
          const px = p.x - this.x, py = p.y - this.y;
          const proj = px * Math.cos(ang2) + py * Math.sin(ang2);
          const perp = Math.abs(px * Math.sin(ang2) - py * Math.cos(ang2));
          if (proj > 0 && proj < len && perp < 12 + p.r) p.hurt(24 + this.depth * 2, this.x, this.y, world);
          world.shake = Math.max(world.shake, 12);
          world.hitstop = Math.max(world.hitstop, 0.06);
          world.audio.play('boom', 0.3);
        }
        break;
      }
      case 'summon': {
        if (!this.did) {
          this.did = true;
          const n = this.phase === 3 ? 2 : 1;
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

  hurt(dmg, ang, world, opts = {}) {
    if (this.dead) return;
    let mul = 1;
    if (this.statuses.mark) mul *= 1.25;
    if (this.statuses.soak && opts.element === 'lightning') mul *= 1.3;
    const total = dmg * mul;
    this.hp -= total;
    this.hitT = 0.1;
    this.poise -= total * 0.6;
    if (this.poise <= 0 && this.staggerCd <= 0) {
      this.poise = this.maxPoise;
      this.staggerCd = 4;
      this.st = 'stagger';
      this.t = 0;
      world.addText(this.x, this.y - 30, 'STAGGERED', '#ffe28a', 7);
      world.audio.play('crit', -0.1);
    }
    world.addText(this.x + (Math.random() - 0.5) * 10, this.y - 20, `${Math.round(total)}`, opts.crit ? '#ffe66d' : '#ffd9c4', opts.crit ? 7 : 5);
    world.particles.burst(this.x, this.y, {
      n: opts.crit ? 12 : 6, color: '#e0c8ff', speed: 55, life: 0.3, angle: ang, spread: 1.6, hot: true,
    });
    world.audio.play(opts.crit ? 'crit' : 'hit', -0.1);
    world.hitstop = Math.max(world.hitstop, 0.04);
    world.shake = Math.max(world.shake, 4);
    if (this.hp <= 0) this.die(world, ang);
  }

  die(world, ang) {
    if (this.dead) return;
    this.dead = true;
    this.hp = 0;
    world.killBoss(this, ang);
  }

  draw(ctx, time) {
    const ph = PHASE[this.phase - 1];
    const bob = Math.sin(time * 2.2 + this.seed) * 2;
    const x = Math.round(this.x);
    const y = Math.round(this.y + bob);

    shadow(ctx, x, Math.round(this.y) + this.r + 2, 18, 4, 0.5);

    // telegraphs under the body
    if (this.st === 'wind' && this.atk) {
      const k = this.t / this.atk.wind;
      ctx.globalAlpha = 0.25 + k * 0.55;
      if (this.atk.kind === 'slam') {
        pxRing(ctx, x, y, 20 + k * 44, '#ffcf6d');
        pxRing(ctx, x, y, 26 + k * 38, '#ffcf6d');
      } else if (this.atk.kind === 'beam') {
        const ang = this.atk.ang;
        pxLine(ctx, x, y, x + Math.cos(ang) * 300, y + Math.sin(ang) * 300, 2, '#fff7b0');
      } else if (this.atk.kind === 'charge') {
        const ang = this.atk.ang;
        pxLine(ctx, x, y, x + Math.cos(ang) * 170, y + Math.sin(ang) * 170, 5, '#8fdcff');
      } else {
        pxRing(ctx, x, y, 16 + k * 10, ph.glow);
      }
      ctx.globalAlpha = 1;
    }

    // orbiting crystals
    for (let i = 0; i < 4; i++) {
      const a = time * 0.9 + i * Math.PI / 2;
      const cx = x + Math.cos(a) * (this.r + 8);
      const cy = y + Math.sin(a) * (this.r + 4);
      pxDiamond(ctx, cx, cy, 2, 3, ph.glow);
      pxRect(ctx, cx, cy, 1, 1, '#fff');
    }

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

    if (this.hitT > 0) {
      ctx.globalAlpha = Math.min(0.7, this.hitT * 7);
      pxCircle(ctx, x, y, this.r, '#ffe0c0');
      ctx.globalAlpha = 1;
    }
    if (this.st === 'stagger') {
      pxRect(ctx, x - 2, y - this.r - 12, 1, 2, '#ffe28a');
      pxRect(ctx, x + 3, y - this.r - 14, 1, 2, '#ffe28a');
      pxRect(ctx, x, y - this.r - 17, 1, 1, '#ffe28a');
    }
  }
}
