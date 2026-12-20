// The Tidebound Leviathan: the Drowned Vault's circling serpent (depth 8).
//
// Fight identity (DESIGN-PROGRESSION.md §1.3): an arena-shaping serpent.
//   - it swims the arena perimeter: the trailing body is a wall that changes
//     the safe space, and only the head takes full damage (the body takes 20%);
//   - the tail lashes across the arena in a telegraphed line, cutting the room
//     in half;
//   - water spouts dimple the floor, then erupt; in MAELSTROM four rotating
//     spouts can be severed by dashing through them;
//   - DELUGE floods the floor. Standing in water soaks you; three dry islands
//     are safe. A lightning surge runs across the water on a clock: on an
//     island it cannot touch you;
//   - wet scales conduct: lightning (and the surge) hits harder while flooded.
//     50% deepens the flood; 10% is DROWNING FURY.
//
// Determinism: attack choice and gameplay rolls use world.rng. Orbit, segments,
// spout timing, flood and surge clocks are pure functions of state. Render-only
// jitter uses this.vnoise(), which never consumes the gameplay RNG.

import { pxCircle, pxRing, pxLine, pxRect, pxDiamond, pxEllipse, shadow } from './art.js';
import { clamp, dist, angleTo, angDiff } from './rng.js';
import { Boss, BOSSES, registerBossImpl } from './bosses.js';

const TWO_PI = Math.PI * 2;

// Fight-specific tuning. Data-driven values (HP, phase gates, attack timings,
// damage) live in BOSSES.tidebound_leviathan in bosses.js; the shape of the
// arena and its mechanics live here. See docs/primal-rift/boss-leviathan.md.
const LEVIATHAN = {
  arena: { cx: 320, cy: 180, rx: 250, ry: 132 },
  segments: 13,          // body links drawn and used for collision
  segStep: 0.082,        // radians between links along the orbit
  segRadius: 9,          // first link radius; later links taper
  segFalloff: 0.45,
  orbitSpeed: 0.42,      // rad/s at full pace
  windPace: 0.18,        // orbit speed multiplier while winding up / striking
  headArc: 1.15,         // blows within this of the travel direction hit the head
  bodyMul: 0.2,          // body-segment damage
  exposedMul: 1.25,      // after an eruption the head is exposed
  submergedMul: 0.5,    // during an eruption wind-up it is under the surface
  conductMul: 1.5,       // lightning on wet scales
  islands: [[320, 82], [192, 232], [448, 232]],
  island: { w: 70, h: 40 },
  flood: {
    rise: 0.55,           // flood level per second
    surgeEvery: 8.0,     // seconds between surges in DELUGE
    deepEvery: 5.5,      // at the 50% beat
    rageEvery: 3.5,      // in DROWNING FURY
    warn: 1.3,           // telegraph before the water conducts
    dmg: 14,
  },
  spout: {
    count: 4, orbit: 115, spin: 0.4, cycle: 4.2,
    glowAt: 2.0, eruptAt: 2.8, fadeAt: 3.9,
    radius: 15, dmg: 18,
  },
  whirl: 40,             // MAELSTROM centre pull, px/s
};

export class TideboundLeviathan extends Boss {
  constructor(x, y, depth = 8) {
    super(x, y, depth, BOSSES.tidebound_leviathan);
    this.cfg = LEVIATHAN;
    const ar = this.cfg.arena;
    this._bounds = { x: 22, y: 22, w: 596, h: 316 };

    // Orbit state. Start at the angle nearest the spawn point.
    this.orbit = Math.atan2((y - ar.cy) / ar.ry, (x - ar.cx) / ar.rx);
    this.orbitDir = 1;
    this.headAng = 0;
    this.segs = [];
    this.updateOrbit(0, null);
    this.updateSegments();

    this.idleRange = 1e9;       // the base drift is replaced by the orbit
    this.bodyHitCd = 0;
    this.lastAtk = null;

    // Flood / conduction.
    this.flood = 0;
    this.wetT = 0;
    this.playerWet = false;
    this.soakTextT = 0;
    this.surgeT = 4.0;
    this.surgeWarn = 0;
    this.surgeFlash = 0;
    this.pools = [];

    // Head states.
    this.submerged = false;
    this.exposed = 0;
    this.eruptX = ar.cx;
    this.eruptY = ar.cy;
    this.lashTail = { x: x, y: y };
    this.lashAng = 0;
    this.lashLen = 260;

    // Spouts (MAELSTROM).
    this.spouts = [];
    this.spoutClock = 0;
    this.spoutSurge = 0;
    this.spoutHitCd = 0;

    // Milestones.
    this.halfBeat = false;
    this.deep = false;
    this.enraged = false;
  }

  // ------------------------------------------------------------ simulation

  update(dt, world) {
    if (this.dead) return;
    this._bounds = world.bounds || this._bounds;
    if (this.exposed > 0) this.exposed -= dt;
    if (this.bodyHitCd > 0) this.bodyHitCd -= dt;

    super.update(dt, world);
    if (this.dead) return;

    // The eruption wind-up is a dive: read it from state so a stagger can never
    // leave the serpent stuck underwater.
    this.submerged = !!(this.atk && this.atk.kind === 'eruption'
      && (this.st === 'wind' || (this.st === 'act' && !this.did)));

    this.updateOrbit(dt, world);
    this.updateSegments();
    this.updateBody(world);
    this.updateFlood(dt, world);
    this.updateSpouts(dt, world);
    this.updatePools(dt, world);
    this.updateMilestones(world);
  }

  updateOrbit(dt, world) {
    let pace = 1;
    if (this.st === 'wind' || this.st === 'act') pace = this.cfg.windPace;
    else if (this.st === 'phase' || this.st === 'stagger') pace = 0.3;
    if (this.enraged) pace *= 1.35;
    const phasePace = this.phase >= 2 ? 1.15 : 1;

    this.orbit += this.orbitDir * this.cfg.orbitSpeed * phasePace * pace * dt;

    const ar = this.cfg.arena;
    this.x = ar.cx + Math.cos(this.orbit) * ar.rx;
    this.y = ar.cy + Math.sin(this.orbit) * ar.ry;

    // Tangent direction: the way the head is pointing as it circles.
    const tx = -Math.sin(this.orbit) * ar.rx;
    const ty = Math.cos(this.orbit) * ar.ry;
    this.headAng = Math.atan2(ty, tx) + (this.orbitDir < 0 ? Math.PI : 0);

    const b = this._bounds;
    this.x = clamp(this.x, b.x + this.r, b.x + b.w - this.r);
    this.y = clamp(this.y, b.y + this.r, b.y + b.h - this.r);
  }

  updateSegments() {
    const ar = this.cfg.arena;
    this.segs.length = 0;
    for (let i = 0; i <= this.cfg.segments; i++) {
      const o = this.orbit - this.orbitDir * i * this.cfg.segStep;
      const r = Math.max(3, this.cfg.segRadius - i * this.cfg.segFalloff);
      this.segs.push({
        x: ar.cx + Math.cos(o) * ar.rx,
        y: ar.cy + Math.sin(o) * ar.ry,
        r,
        i,
      });
    }
  }

  // The body is a soft wall: it pushes the player out and stings on contact.
  // While the serpent is submerged the body is under the water and inert.
  updateBody(world) {
    const p = world.player;
    if (!p || !p.alive || this.submerged) return;
    for (let i = 1; i < this.segs.length; i++) {
      const s = this.segs[i];
      const dx = p.x - s.x;
      const dy = p.y - s.y;
      const d = Math.hypot(dx, dy) || 1e-4;
      const min = s.r + p.r;
      if (d >= min) continue;
      const push = (min - d) / d;
      p.x += dx * push * 0.75;
      p.y += dy * push * 0.75;
      if (this.bodyHitCd <= 0) {
        this.bodyHitCd = 0.5;
        p.hurt(this.data.contact ?? 12, s.x, s.y, world);
      }
    }
  }

  onIsland(x, y) {
    const w = this.cfg.island.w / 2;
    const h = this.cfg.island.h / 2;
    for (const isl of this.cfg.islands) {
      if (Math.abs(x - isl[0]) <= w && Math.abs(y - isl[1]) <= h) return true;
    }
    return false;
  }

  inPool(x, y) {
    for (const q of this.pools) {
      if (dist(x, y, q.x, q.y) < 18) return true;
    }
    return false;
  }

  updateFlood(dt, world) {
    const p = world.player;
    const want = this.phase >= 2 || this.enraged ? 1 : 0;
    this.flood += clamp(want - this.flood, -dt * 0.8, dt * this.cfg.flood.rise);

    const inWater = this.flood > 0.5 && p && p.alive
      && (!this.onIsland(p.x, p.y) || this.inPool(p.x, p.y));
    this.playerWet = !!inWater;
    if (inWater) {
      this.wetT = 1.2;
      this.soakTextT -= dt;
      if (this.soakTextT <= 0) {
        this.soakTextT = 2.4;
        world.addText(p.x, p.y - 16, 'SOAKED', '#8fdcff', 5);
      }
    } else if (this.wetT > 0) {
      this.wetT -= dt;
    }

    // Lightning runs across the flooded floor on a clock. Dry islands (and dry
    // floor before the flood) are safe.
    if ((this.phase >= 2 || this.enraged) && p && p.alive) {
      this.surgeT -= dt;
      if (this.surgeT <= 0 && this.surgeWarn <= 0) {
        this.surgeWarn = this.cfg.flood.warn;
        world.audio.play('tele', -0.2);
      }
      if (this.surgeWarn > 0) {
        this.surgeWarn -= dt;
        if (this.surgeWarn <= 0) {
          const ar = this.cfg.arena;
          this.surgeFlash = 0.25;
          world.particles.ring(ar.cx, ar.cy, '#fff7b0', 20, 190, 0.45);
          world.particles.ring(ar.cx, ar.cy, '#8fdcff', 14, 120, 0.35);
          world.shake = Math.max(world.shake, 8);
          world.audio.play('boom', 0.1);
          if (inWater) {
            const mul = this.wetT > 0 ? 1.5 : 1;
            p.hurt(this.cfg.flood.dmg * mul, ar.cx, ar.cy, world);
            world.addText(p.x, p.y - 20, 'CONDUCT', '#fff7b0', 6);
          }
          this.surgeT = this.enraged ? this.cfg.flood.rageEvery
            : this.deep ? this.cfg.flood.deepEvery : this.cfg.flood.surgeEvery;
        }
      }
    }
    if (this.surgeFlash > 0) this.surgeFlash -= dt;

    // MAELSTROM: the whirlpool at the centre drags everything inward.
    if (this.phase >= 3 && p && p.alive && this.st !== 'phase') {
      const ar = this.cfg.arena;
      const a = angleTo(p.x, p.y, ar.cx, ar.cy);
      p.x += Math.cos(a) * this.cfg.whirl * dt;
      p.y += Math.sin(a) * this.cfg.whirl * dt;
    }
  }

  spawnSpouts() {
    const n = this.cfg.spout.count;
    for (let i = 0; i < n; i++) {
      this.spouts.push({
        ang: (i / n) * TWO_PI + this.orbit,
        off: i * 0.9,
        state: 'dormant',
        wasErupt: false,
        x: this.cfg.arena.cx,
        y: this.cfg.arena.cy,
      });
    }
  }

  updateSpouts(dt, world) {
    if (this.phase < 3 && !this.enraged) { this.spouts.length = 0; return; }
    this.spoutClock += dt;
    if (this.spoutSurge > 0) this.spoutSurge -= dt;
    if (this.spoutHitCd > 0) this.spoutHitCd -= dt;

    const cfg = this.cfg.spout;
    const ar = this.cfg.arena;
    const p = world.player;

    for (let i = this.spouts.length - 1; i >= 0; i--) {
      const s = this.spouts[i];
      s.ang += dt * cfg.spin * this.orbitDir;
      s.x = ar.cx + Math.cos(s.ang) * cfg.orbit;
      s.y = ar.cy + Math.sin(s.ang) * cfg.orbit * 0.72;

      const u = (this.spoutClock + s.off) % cfg.cycle;
      s.state = u < cfg.glowAt ? 'dormant' : u < cfg.eruptAt ? 'glow' : u < cfg.fadeAt ? 'erupt' : 'fade';
      if (this.spoutSurge > 0) s.state = 'erupt';

      if (s.state === 'erupt') {
        if (!s.wasErupt) { s.wasErupt = true; world.audio.play('boom', -0.3); }
        if (p && p.alive && dist(s.x, s.y, p.x, p.y) < cfg.radius + p.r) {
          if (p.dash && p.dash.t > 0) {
            this.breakSpout(i, world);
            continue;
          }
          if (this.spoutHitCd <= 0) {
            this.spoutHitCd = 0.5;
            p.hurt(cfg.dmg, s.x, s.y, world);
          }
        }
      } else {
        s.wasErupt = false;
      }
    }
  }

  breakSpout(i, world) {
    const s = this.spouts[i];
    if (!s) return;
    this.spouts.splice(i, 1);
    world.addText(s.x, s.y - 18, 'SPOUT SEVERED', '#e0ffff', 6);
    world.particles.ring(s.x, s.y, '#e0ffff', 14, 90, 0.4);
    world.particles.burst(s.x, s.y, { n: 10, color: '#8fdcff', speed: 70, life: 0.4, hot: true });
    world.audio.play('crit', -0.1);
    world.shake = Math.max(world.shake, 6);
  }

  addPool(x, y) {
    if (this.pools.length >= 8) this.pools.shift();
    this.pools.push({ x, y, t: 5, max: 5 });
  }

  updatePools(dt, world) {
    const p = world.player;
    for (let i = this.pools.length - 1; i >= 0; i--) {
      const q = this.pools[i];
      q.t -= dt;
      if (q.t <= 0) { this.pools.splice(i, 1); continue; }
      if (p && p.alive && dist(q.x, q.y, p.x, p.y) < 18 + p.r) {
        // Pools conduct like the flood: they soak but only sting on a surge.
        this.wetT = 1.2;
      }
    }
  }

  updateMilestones(world) {
    const ar = this.cfg.arena;
    if (!this.halfBeat && this.hpK <= 0.5) {
      this.halfBeat = true;
      this.deep = true;
      world.addText(this.x, this.y - 42, 'THE TIDE TURNS', this.phaseDef.glow, 7);
      world.particles.ring(ar.cx, ar.cy, '#b8f0ff', 26, 170, 0.6);
      world.particles.ring(ar.cx, ar.cy, '#2e7aa0', 18, 110, 0.5);
      world.shake = Math.max(world.shake, 12);
      world.hitstop = Math.max(world.hitstop, 0.08);
      world.audio.play('bossphase');
      this.surgeT = Math.min(this.surgeT, 2.0);
    }
    if (!this.enraged && this.hpK <= 0.1) {
      this.enraged = true;
      this.deep = true;
      this.orbitDir *= -1;
      world.addText(this.x, this.y - 42, 'DROWNING FURY', '#e0ffff', 8);
      world.particles.ring(this.x, this.y, '#e0ffff', 30, 210, 0.7);
      world.particles.burst(this.x, this.y, { n: 28, color: '#8fdcff', speed: 130, life: 0.7, hot: true });
      world.shake = Math.max(world.shake, 16);
      world.hitstop = Math.max(world.hitstop, 0.12);
      world.audio.play('bossphase');
      // The drowned king calls its currents back: spouts refill.
      while (this.spouts.length < this.cfg.spout.count) {
        const n = this.spouts.length;
        this.spouts.push({ ang: (n / this.cfg.spout.count) * TWO_PI, off: n * 0.9, state: 'dormant', wasErupt: false, x: ar.cx, y: ar.cy });
      }
      this.surgeT = Math.min(this.surgeT, 1.5);
    }
  }

  onPhaseEnter(world) {
    const ph = this.phaseDef;
    world.particles.ring(this.x, this.y, ph.glow, 26, 170, 0.6);
    world.particles.ring(this.x, this.y, ph.color, 16, 100, 0.5);
    world.addText(this.x, this.y - 34, `PHASE ${this.phase} · ${ph.name}`, ph.glow, 7);
    world.shake = Math.max(world.shake, 14);
    world.hitstop = Math.max(world.hitstop, 0.12);
    world.audio.play('bossphase');

    if (this.phase === 2) {
      this.surgeT = 2.5;
      this.orbitDir = 1;
    } else if (this.phase === 3) {
      this.spawnSpouts();
      world.addText(this.cfg.arena.cx, this.cfg.arena.cy - 40, 'THE WHIRLPOOL OPENS', '#e0ffff', 6);
      world.particles.ring(this.cfg.arena.cx, this.cfg.arena.cy, '#2e7aa0', 24, 140, 0.6);
    }
  }

  // ------------------------------------------------------------ attacks

  choose(world, d) {
    const ph = this.phaseDef;
    const pool = (ph.attacks || []).slice();
    if (!pool.length) return;
    // Never the same beat twice in a row.
    let list = pool;
    if (this.lastAtk && pool.length > 1) list = pool.filter((k) => k !== this.lastAtk);
    const kind = (world.rng || this.rng).pick(list.length ? list : pool);
    this.lastAtk = kind;

    const a = this.data.attacks[kind] || {};
    // Every attack keeps a readable wind-up, even hazard-style entries whose
    // registry wind is 0 (spout).
    const rawWind = (a.wind ?? 0) * (ph.windMul ?? 1) * (this.enraged ? 0.82 : 1);
    const wind = Math.max(kind === 'spout' ? 0.6 : 0.4, rawWind);
    const dur = Math.max(0.2, a.act ?? 0.4);
    const recover = (ph.recover ?? (this.deep ? (a.recover ?? 0.6) * 0.85 : a.recover ?? 0.6));
    const ang = angleTo(this.x, this.y, world.player.x, world.player.y);
    this.beginAttack(world, kind, wind, dur, recover, ang);

    if (kind === 'eruption') {
      // Lock the eruption under the player at the start of the dive.
      this.eruptX = world.player.x;
      this.eruptY = world.player.y;
    }
    if (kind === 'tail_sweep') {
      // Lock the lash line so the telegraph is honest.
      const tail = this.segs[this.segs.length - 1];
      const ar = this.cfg.arena;
      this.lashTail = { x: tail.x, y: tail.y };
      this.lashAng = angleTo(tail.x, tail.y, ar.cx, ar.cy);
      this.lashLen = 300;
    }
    if (kind === 'spout') {
      this.spoutSurge = Math.max(this.spoutSurge, 1.6);
    }
  }

  runAttack(atk, dt, world, ang) {
    const p = world.player;
    const a = this.data.attacks[atk.kind] || {};
    switch (atk.kind) {
      case 'tail_sweep': {
        if (!this.did && this.t >= 0.05) {
          this.did = true;
          const px = p.x - this.lashTail.x;
          const py = p.y - this.lashTail.y;
          const proj = px * Math.cos(this.lashAng) + py * Math.sin(this.lashAng);
          const perp = Math.abs(-px * Math.sin(this.lashAng) + py * Math.cos(this.lashAng));
          if (p.alive && proj > 10 && proj < this.lashLen && perp < 11 + p.r) {
            p.hurt(this.attackDmg(a), this.lashTail.x, this.lashTail.y, world);
            p.vx += Math.cos(this.lashAng) * 140;
            p.vy += Math.sin(this.lashAng) * 140;
          }
          const ex = this.lashTail.x + Math.cos(this.lashAng) * this.lashLen;
          const ey = this.lashTail.y + Math.sin(this.lashAng) * this.lashLen;
          for (let i = 0; i < 18; i++) {
            const k = i / 18;
            world.particles.spawn({
              kind: 'spark', x: this.lashTail.x + (ex - this.lashTail.x) * k,
              y: this.lashTail.y + (ey - this.lashTail.y) * k,
              vx: (this.vnoise(i) - 0.5) * 40, vy: (this.vnoise(i + 40) - 0.5) * 40,
              life: 0.25 + this.vnoise(i + 80) * 0.25, color: this.phaseDef.glow, hot: true,
            });
          }
          world.shake = Math.max(world.shake, 10);
          world.hitstop = Math.max(world.hitstop, 0.05);
          world.audio.play('swing', -0.1);
        }
        break;
      }
      case 'water_volley': {
        if (!this.did) {
          this.did = true;
          const n = this.attackCount(a) + (this.phase >= 2 ? 2 : 0) + (this.enraged ? 2 : 0);
          for (let i = 0; i < n; i++) {
            const aa = (i / n) * TWO_PI + this.t + this.orbit;
            world.spawnProjectile({
              x: this.x, y: this.y,
              vx: Math.cos(aa) * (a.speed ?? 140), vy: Math.sin(aa) * (a.speed ?? 140),
              r: a.projR ?? 4, dmg: this.attackDmg(a), life: a.life ?? 3.4,
              color: this.phaseDef.glow, from: this, element: a.element,
            });
          }
          world.audio.play('cast', -0.2);
        }
        break;
      }
      case 'undertow': {
        if (p.alive) {
          // Islands anchor you: the pull is halved while standing on one.
          const anchor = this.onIsland(p.x, p.y) ? 0.5 : 1;
          const aa = angleTo(p.x, p.y, this.x, this.y);
          const k = (a.pull ?? 90) * anchor * dt;
          p.x += Math.cos(aa) * k;
          p.y += Math.sin(aa) * k;
        }
        if (!this.did) {
          this.did = true;
          world.audio.play('cast', -0.3);
        }
        break;
      }
      case 'eruption': {
        if (!this.did && this.t >= 0.15) {
          this.did = true;
          const ar = this.cfg.arena;
          world.aoe(this.eruptX, this.eruptY, a.radius ?? 45, this.attackDmg(a), 'water', { playerOnly: true });
          world.particles.ring(this.eruptX, this.eruptY, '#e0ffff', 20, 160, 0.5);
          world.particles.burst(this.eruptX, this.eruptY, { n: 18, color: '#8fdcff', speed: 100, life: 0.5, hot: true });
          world.shake = Math.max(world.shake, 12);
          world.hitstop = Math.max(world.hitstop, 0.06);
          world.audio.play('boom', 0.05);
          this.exposed = 4.0;
          if (this.flood > 0.4) this.addPool(this.eruptX, this.eruptY);
        }
        break;
      }
      case 'spout': {
        if (!this.did && this.t >= 0.1) {
          this.did = true;
          const n = this.spouts.length;
          if (n === 0) {
            // No spouts left to raise: a radial wave from the head instead.
            for (let i = 0; i < 8; i++) {
              const aa = (i / 8) * TWO_PI + this.orbit;
              world.spawnProjectile({
                x: this.x, y: this.y, vx: Math.cos(aa) * 150, vy: Math.sin(aa) * 150,
                r: 4, dmg: this.attackDmg(a), life: 2.6, color: this.phaseDef.glow,
                from: this, element: a.element,
              });
            }
          } else {
            world.addText(this.cfg.arena.cx, this.cfg.arena.cy - 30, 'SPOUT SURGE', '#e0ffff', 6);
          }
          world.audio.play('cast', 0.1);
        }
        break;
      }
      default:
        super.runAttack(atk, dt, world, ang);
        break;
    }
  }

  // ------------------------------------------------------------ damage

  hurt(dmg, ang, world, opts = {}) {
    if (this.dead) return;

    let mul = 1;
    const from = ang + Math.PI; // boss -> attacker
    const head = this.exposed > 0
      || Math.abs(angDiff(from, this.headAng)) <= this.cfg.headArc;
    if (!head) {
      mul *= this.cfg.bodyMul;
      if (dmg > 0) world.addText(this.x, this.y - 26, 'BODY', '#7a98a0', 5);
    }
    if (this.submerged) mul *= this.cfg.submergedMul;
    if (this.exposed > 0) mul *= this.cfg.exposedMul;

    const wet = this.flood > 0.5 || this.wetT > 0;
    if (wet && (opts.element === 'lightning' || opts.infuse === 'lightning')) {
      mul *= this.cfg.conductMul;
      world.addText(this.x, this.y - 32, 'CONDUCT', '#fff7b0', 6);
      world.particles.ring(this.x, this.y, '#fff7b0', 12, 80, 0.3);
    }

    super.hurt(dmg * mul, ang, world, opts);
  }

  // ------------------------------------------------------------ draw

  draw(ctx, time) {
    this.drawWater(ctx, time);
    this.drawPools(ctx, time);
    this.drawSpouts(ctx, time);
    this.drawBody(ctx, time);
    this.drawHead(ctx, time);
    this.drawTelegraph(ctx, Math.round(this.x), Math.round(this.y));
    this.drawSurge(ctx, time);
  }

  drawWater(ctx, time) {
    const f = this.flood;
    const b = this._bounds;
    if (f > 0.01) {
      ctx.globalAlpha = 0.16 * f;
      pxRect(ctx, b.x, b.y, b.w, b.h, '#2a6a8a');

      // Slow wave dashes, deterministic from time.
      ctx.globalAlpha = 0.22 * f;
      const rows = 9;
      for (let j = 0; j < rows; j++) {
        const y = b.y + 12 + j * (b.h / rows);
        for (let i = 0; i < 12; i++) {
          const x = b.x + ((i * 53 + j * 29 + Math.sin(time * 0.8 + j) * 6) % b.w);
          pxRect(ctx, x, y + Math.round(Math.sin(time * 1.6 + i + j) * 1.5), 9, 1, '#8fdcff');
        }
      }
      ctx.globalAlpha = 1;
    }

    // Dry islands: drawn above the water so their tops read as safe ground.
    for (const isl of this.cfg.islands) {
      const w = this.cfg.island.w;
      const h = this.cfg.island.h;
      const x = isl[0] - w / 2;
      const y = isl[1] - h / 2;
      pxRect(ctx, x, y + 2, w, h, 'rgba(8,18,24,0.7)');
      pxRect(ctx, x + 1, y, w - 2, h, '#2e3a40');
      pxRect(ctx, x + 3, y + 2, w - 6, h - 4, '#46565e');
      pxRect(ctx, x + 5, y + 4, w - 10, h - 8, '#5f7078');
      pxRect(ctx, x + 7, y + 5, w - 14, 2, '#8aa0a8');
      // littoral glow: the safe edge
      ctx.globalAlpha = 0.35 + 0.15 * Math.sin(time * 2);
      pxRect(ctx, x + 1, y, w - 2, 1, '#8fdcff');
      pxRect(ctx, x + 1, y + h - 1, w - 2, 1, '#8fdcff');
      ctx.globalAlpha = 1;
      // a few stones
      pxRect(ctx, x + 10, y + 8, 3, 2, '#3a4a50');
      pxRect(ctx, x + w - 18, y + h - 12, 4, 2, '#3a4a50');
      pxRect(ctx, x + w / 2 - 2, y + h / 2 + 3, 2, 1, '#7a9098');
    }

    // Whirlpool rings in MAELSTROM.
    if (this.phase >= 3 && f > 0.3) {
      const ar = this.cfg.arena;
      ctx.globalAlpha = 0.35;
      for (let i = 0; i < 3; i++) {
        const rr = 30 + i * 26 + ((time * 18) % 26);
        pxRing(ctx, ar.cx, ar.cy, rr, i % 2 ? '#2e7aa0' : '#8fdcff');
      }
      ctx.globalAlpha = 1;
    }
  }

  drawPools(ctx, time) {
    for (const q of this.pools) {
      const k = clamp(q.t / q.max, 0, 1);
      ctx.globalAlpha = 0.22 + 0.2 * k;
      pxEllipse(ctx, q.x, q.y, 18, 7, '#2a6a8a');
      ctx.globalAlpha = 0.5 * k;
      pxEllipse(ctx, q.x, q.y - 1, 12, 4, '#8fdcff');
      ctx.globalAlpha = 1;
    }
  }

  drawSpouts(ctx, time) {
    const cfg = this.cfg.spout;
    for (const s of this.spouts) {
      const x = Math.round(s.x);
      const y = Math.round(s.y);
      // base swirl is always there
      ctx.globalAlpha = 0.5;
      pxEllipse(ctx, x, y + 2, 9, 3, '#1e4a5a');
      pxRing(ctx, x, y + 1, 6, '#2e7aa0');
      ctx.globalAlpha = 1;

      if (s.state === 'glow') {
        const pulse = 0.5 + 0.5 * Math.sin(time * 10 + s.off);
        ctx.globalAlpha = 0.3 + pulse * 0.5;
        pxRing(ctx, x, y, 5 + pulse * 6, '#e0ffff');
        pxRect(ctx, x - 2, y - 1, 4, 2, '#8fdcff');
        ctx.globalAlpha = 1;
      } else if (s.state === 'erupt') {
        ctx.globalAlpha = 0.8;
        pxRing(ctx, x, y, cfg.radius, '#8fdcff');
        pxRing(ctx, x, y, cfg.radius - 4, '#2e7aa0');
        ctx.globalAlpha = 1;
        for (let h = 0; h < 26; h += 3) {
          const w = Math.max(2, 9 - (h / 3 | 0) + (Math.sin(time * 16 + h + s.off) > 0 ? 1 : 0));
          const col = h < 8 ? '#ffffff' : h < 17 ? '#b8f0ff' : '#5aa8c0';
          pxRect(ctx, x - (w >> 1), y - 2 - h, w, 3, col);
        }
        pxRect(ctx, x - 1, y - 4, 2, 4, '#ffffff');
      } else if (s.state === 'fade') {
        ctx.globalAlpha = 0.25;
        pxRing(ctx, x, y, cfg.radius - 5, '#2e7aa0');
        ctx.globalAlpha = 1;
      }
    }
  }

  drawBody(ctx, time) {
    const ph = this.phaseDef;
    for (let i = this.segs.length - 1; i >= 1; i--) {
      const s = this.segs[i];
      const x = Math.round(s.x);
      const y = Math.round(s.y);
      const r = Math.max(2, Math.round(s.r));
      pxCircle(ctx, x, y + 1, r + 1, '#0e1a22');
      pxCircle(ctx, x, y, r, i % 2 ? '#1e3a4a' : '#24465a');
      pxCircle(ctx, x, y - 1, Math.max(1, r - 2), i % 2 ? '#2e6a80' : '#357a92');
      pxCircle(ctx, x, y - 2, Math.max(1, r - 4), '#5aa8c0');
      if (i % 3 === 0) {
        // dorsal fin
        pxDiamond(ctx, x, y - r - 3, 2, 3, ph.color);
        pxDiamond(ctx, x, y - r - 4, 1, 2, ph.glow);
      }
      if (i % 2 === 0) pxRect(ctx, x, y - 1, 1, 1, '#b8f0ff');
    }
  }

  drawHead(ctx, time) {
    const x = Math.round(this.x);
    const y = Math.round(this.y);
    const ph = this.phaseDef;

    if (this.submerged) {
      // A dimple on the surface instead of the head.
      ctx.globalAlpha = 0.45 + 0.25 * Math.sin(time * 8);
      pxEllipse(ctx, x, y, 20, 7, '#2e7aa0');
      pxRing(ctx, x, y, 12 + Math.sin(time * 5) * 2, '#8fdcff');
      ctx.globalAlpha = 1;
      return;
    }

    shadow(ctx, x, y + 16, 16, 4, 0.4);

    const fx = Math.cos(this.headAng);
    const fy = Math.sin(this.headAng);

    // neck and skull
    pxCircle(ctx, x, y, 18, '#0e1a22');
    pxCircle(ctx, x, y, 16, '#24465a');
    pxCircle(ctx, x, y - 1, 13, ph.color);
    pxCircle(ctx, x, y - 2, 8, ph.glow);

    // snout pushed along the travel direction
    pxRect(ctx, x + fx * 10 - 4, y + fy * 10 - 3, 8, 6, '#24465a');
    pxRect(ctx, x + fx * 12 - 3, y + fy * 12 - 2, 6, 4, ph.color);

    // crest fin swept back
    const bx = -fx;
    const by = -fy;
    pxRect(ctx, x + bx * 2 - 1, y + by * 2 - 13, 3, 5, ph.color);
    pxRect(ctx, x + bx * 5 - 1, y + by * 5 - 12, 2, 7, ph.color);
    pxRect(ctx, x + bx * 8, y + by * 8 - 10, 2, 7, ph.glow);
    pxRect(ctx, x + bx * 11, y + by * 11 - 8, 1, 5, ph.glow);

    // side fins
    for (const side of [-1, 1]) {
      const aa = this.headAng + side * 1.5;
      const ax = x + Math.cos(aa) * 11;
      const ay = y + Math.sin(aa) * 11;
      pxLine(ctx, x, y, ax, ay + 4, 2, ph.color);
      pxLine(ctx, ax, ay + 4, ax + Math.cos(aa) * 6, ay + 8, 1, ph.glow);
    }

    // eyes: hot white points ahead of the skull
    const eyeCol = this.enraged ? '#ffb0b0' : '#ffffff';
    pxRect(ctx, x + fx * 6 - 3, y + fy * 6 - 4, 2, 2, eyeCol);
    pxRect(ctx, x + fx * 6 + 1, y + fy * 6 - 4, 2, 2, eyeCol);
    pxRect(ctx, x + fx * 7 - 3, y + fy * 7 - 4, 1, 1, '#e0ffff');
    pxRect(ctx, x + fx * 7 + 1, y + fy * 7 - 4, 1, 1, '#e0ffff');

    // exposed head window
    if (this.exposed > 0) {
      ctx.globalAlpha = 0.4 + 0.3 * Math.sin(time * 12);
      pxRing(ctx, x, y, 22, '#fff7b0');
      pxRing(ctx, x, y, 26, '#ffe66d');
      ctx.globalAlpha = 1;
    }

    this.drawHitFlash(ctx, x, y);
    this.drawStaggerMarks(ctx, x, y);
  }

  drawTelegraph(ctx, x, y) {
    if (this.st !== 'wind' || !this.atk) return;
    const k = clamp(this.t / Math.max(0.001, this.atk.wind), 0, 1);
    const a = this.attackData;
    const color = !a.tellColor || a.tellColor === 'glow' ? this.phaseDef.glow : a.tellColor;

    if (this.atk.kind === 'tail_sweep') {
      // Banded lash line with chevrons running toward the strike.
      ctx.globalAlpha = 0.2 + k * 0.55;
      const tx = this.lashTail.x;
      const ty = this.lashTail.y;
      const len = this.lashLen * (0.4 + k * 0.6);
      pxLine(ctx, tx, ty, tx + Math.cos(this.lashAng) * len, ty + Math.sin(this.lashAng) * len, 2, color);
      for (const off of [-6, 6]) {
        const aa = this.lashAng + Math.PI / 2;
        pxLine(ctx, tx + Math.cos(aa) * off, ty + Math.sin(aa) * off,
          tx + Math.cos(aa) * off + Math.cos(this.lashAng) * len, ty + Math.sin(aa) * off + Math.sin(this.lashAng) * len, 1, color);
      }
      for (let i = 1; i <= 6; i++) {
        const t = (i / 6) * len;
        const wob = Math.sin(i * 2 + this.t * 10) > 0 ? 2 : -2;
        pxRect(ctx, tx + Math.cos(this.lashAng) * t + Math.cos(this.lashAng + Math.PI / 2) * wob,
          ty + Math.sin(this.lashAng) * t + Math.sin(this.lashAng + Math.PI / 2) * wob, 2, 2, k > 0.75 ? '#ffffff' : color);
      }
      ctx.globalAlpha = 1;
      return;
    }

    if (this.atk.kind === 'eruption') {
      const r = 10 + k * ((a.radius ?? 45) - 10);
      ctx.globalAlpha = 0.25 + k * 0.55;
      pxRing(ctx, this.eruptX, this.eruptY, r, k > 0.8 ? '#ffffff' : color);
      pxRing(ctx, this.eruptX, this.eruptY, r * 0.55, color);
      const bubble = Math.sin(this.t * 14) > 0 ? 1 : 0;
      pxRect(ctx, this.eruptX - 3, this.eruptY - 1 - bubble, 2, 2, '#8fdcff');
      pxRect(ctx, this.eruptX + 2, this.eruptY + 1 + bubble, 2, 1, '#8fdcff');
      ctx.globalAlpha = 1;
      return;
    }

    if (this.atk.kind === 'undertow') {
      const r = 100 - k * 76;
      ctx.globalAlpha = 0.25 + k * 0.5;
      pxRing(ctx, x, y, r, color);
      pxRing(ctx, x, y, r + 8, color);
      for (let i = 0; i < 8; i++) {
        const aa = (i / 8) * TWO_PI + this.t * 1.5;
        const ex = x + Math.cos(aa) * r;
        const ey = y + Math.sin(aa) * r;
        pxLine(ctx, ex, ey, ex - Math.cos(aa) * 9, ey - Math.sin(aa) * 9, 1, color);
      }
      ctx.globalAlpha = 1;
      return;
    }

    if (this.atk.kind === 'water_volley') {
      ctx.globalAlpha = 0.3 + k * 0.6;
      pxRing(ctx, x, y, 18 + k * 8, color);
      for (let i = 0; i < 6; i++) {
        const aa = (i / 6) * TWO_PI + this.t;
        pxRect(ctx, x + Math.cos(aa) * (16 + k * 6), y + Math.sin(aa) * (16 + k * 6), 2, 2, color);
      }
      ctx.globalAlpha = 1;
      return;
    }

    if (this.atk.kind === 'spout') {
      ctx.globalAlpha = 0.3 + k * 0.5;
      for (const s of this.spouts) pxRing(ctx, s.x, s.y, 10 + k * 8, color);
      ctx.globalAlpha = 1;
      return;
    }

    super.drawTelegraph(ctx, x, y);
  }

  drawSurge(ctx, time) {
    const ar = this.cfg.arena;
    if (this.surgeWarn > 0) {
      const k = 1 - this.surgeWarn / this.cfg.flood.warn;
      ctx.globalAlpha = 0.25 + k * 0.55;
      // Jagged arcs crawling over the water.
      for (let j = 0; j < 6; j++) {
        const a0 = (j / 6) * TWO_PI + time * 0.6;
        let px = ar.cx + Math.cos(a0) * 40;
        let py = ar.cy + Math.sin(a0) * 24;
        for (let i = 1; i <= 5; i++) {
          const aa = a0 + i * 0.22 + (this.vnoise(j * 9 + i) - 0.5) * 0.4;
          const rr = 40 + i * 38;
          const nx = ar.cx + Math.cos(aa) * rr;
          const ny = ar.cy + Math.sin(aa) * rr * 0.62;
          pxLine(ctx, px, py, nx, ny, 1, i > 3 ? '#fff7b0' : '#8fdcff');
          px = nx; py = ny;
        }
      }
      ctx.globalAlpha = 1;
    }
    if (this.surgeFlash > 0) {
      ctx.globalAlpha = Math.min(0.8, this.surgeFlash * 3);
      pxRing(ctx, ar.cx, ar.cy, 60 + (0.25 - this.surgeFlash) * 700, '#fff7b0');
      pxRing(ctx, ar.cx, ar.cy, 70 + (0.25 - this.surgeFlash) * 700, '#8fdcff');
      ctx.globalAlpha = 1;
    }
  }
}

// makeBoss('tidebound_leviathan', ...) resolves here without bosses.js
// importing this module (the orchestrator imports it once for registration).
registerBossImpl('tidebound_leviathan', TideboundLeviathan);
