// The Tempest Sovereign: Stormheart's crowned storm (depth 16).
//
// Fight identity (DESIGN-PROGRESSION.md §1.5): a positioning puzzle. The room
// is a storm and the player's job is to make it hit the boss instead of them.
//   - GALE (phase 1): a constant wind shoves you toward the walls. Gust cones
//     and feather volleys keep the room moving; lightning lanes lock onto where
//     you stand, so standing still is the one thing that always loses. The
//     three rods are inert scenery.
//   - THUNDERHEAD (phase 2): it hovers out of reach and the rods wake up. One
//     rod is tethered to it by a visible beam. A rod strike that lands on the
//     tethered rod discharges into the Sovereign (120) and grounds it for a
//     2 s punish window. The strike is drawn to the rod nearest the player, so
//     you bait it by standing close, then dash out before it lands.
//   - THE EYE (phase 3): a calm 90 px eye opens at the centre. Inside it there
//     is no wind and your blows deal +40%; outside it the storm is 120 px/s and
//     debris hits you every 1.5 s. It dive-bombs out of the eye, cracking the
//     floor where it lands. A dive that lands on a rod discharges it too.
//   - 50%: THE CROWN SPLITS - the rod clock quickens, the tether moves faster,
//     the dive joins phase 2 and the Sovereign is knocked down once.
//   - 10%: LAST GALE - the storm doubles down: faster rods, crossed lanes,
//     shorter wind-ups. The eye is still calm, so the finish is survivable.
//
// Determinism: attack choice, lane placement, tether moves and rod selection
// all use world.rng (never Math.random). Clocks, positions and telegraphs are
// pure state. Render-only jitter uses this.vnoise(), which never advances the
// gameplay RNG.

import { pxCircle, pxRing, pxLine, pxRect, pxDiamond, pxEllipse, shadow } from './art.js';
import { clamp, dist, angleTo, angDiff } from './rng.js';
import { Boss, BOSSES, registerBossImpl } from './bosses.js';

const TWO_PI = Math.PI * 2;

// Fight-specific tuning. Data-driven values (HP, phase gates, the registry's
// attack timings) live in BOSSES.tempest_sovereign in bosses.js; the shape of
// the storm and its mechanics live here. See docs/primal-rift/boss-tempest.md.
const TEMPEST = {
  center: [320, 180],
  // Three metal rods at radius 140 from the centre (DESIGN-PROGRESSION §1.5).
  rods: [[180, 180], [460, 180], [320, 40]],
  eye: { x: 320, y: 180, r: 90 },

  wind: { gale: 60, eye: 120 },

  hoverMul: 0.15,       // damage while it is riding the storm (phase 2)
  hoverMulLate: 0.25,   // after the crown splits
  exposedMul: 1.5,      // stunned / post-dive

  rodStrike: {
    warn: 0.9,
    dmg: 30, bossDmg: 120, radius: 36,
    every: 4.0, deepEvery: 3.0, rageEvery: 2.2,
    tetherEvery: 5.0, tetherEveryLate: 3.5,
    stun: 2.0, missStreak: 3,
  },

  dive: {
    radius: 34, speed: 340,
    crackLife: 3.0, crackRadius: 18, crackDmg: 8, crackTick: 0.6,
    rodRadius: 40, rodDmg: 90, rodStun: 1.5,
    exposed: 1.2,
  },

  // Extra attacks that are not in the registry's phase pools.
  attacks: {
    thunder_lane: { wind: 0.85, act: 0.20, recover: 0.55, dmg: 22, width: 24, element: 'lightning' },
    wind_shear: { wind: 0.70, act: 1.10, recover: 0.70, dmg: 12, pull: 120, radius: 64, element: 'wind' },
    storm_dive: { wind: 0.90, act: 0.34, recover: 0.95, dmg: 32, speed: 340, element: 'lightning' },
  },
};

export class TempestSovereign extends Boss {
  constructor(x, y, depth = 16) {
    super(x, y, depth, BOSSES.tempest_sovereign);
    this.cfg = TEMPEST;
    this._bounds = { x: 22, y: 22, w: 596, h: 316 };
    this.rodPoints = TEMPEST.rods;

    // Rods and tether.
    this.tether = 0;
    this.tetherT = TEMPEST.rodStrike.tetherEvery;
    this.rodT = 2.0;
    this.rodWarn = 0;
    this.strikeRod = -1;
    this.rodFlash = 0;
    this.missStreak = 0;

    // Hover / vulnerability windows.
    this.hoverLift = 0;
    this.stunT = 0;
    this.exposedT = 0;

    // Lanes, cracked floor, eye, dive.
    this.lanes = [];
    this.laneFlash = 0;
    this.cracks = [];
    this.debrisT = 1.5;
    this.inEye = false;
    this.dive = null;
    this.windPush = 0;

    // Fight beats.
    this.fifty = false;
    this.enraged = false;
    this.lastAtk = null;
  }

  // ------------------------------------------------------------ helpers

  attackDef(kind) {
    return (this.data.attacks && this.data.attacks[kind]) || this.cfg.attacks[kind] || {};
  }

  keepInBounds() {
    const b = this._bounds;
    this.x = clamp(this.x, b.x + this.r, b.x + b.w - this.r);
    this.y = clamp(this.y, b.y + this.r, b.y + b.h - this.r);
  }

  keepPlayerInBounds(p) {
    const b = this._bounds;
    p.x = clamp(p.x, b.x + p.r, b.x + b.w - p.r);
    p.y = clamp(p.y, b.y + p.r, b.y + b.h - p.r);
  }

  dashing(p) {
    return !!(p && p.dash && p.dash.t > 0);
  }

  // True only while it is riding the storm and cannot be hit normally. A poise
  // stagger still interrupts its attacks, but it does not open the storm: the
  // authored windows are rod discharges and dive recoveries.
  hoverActive() {
    if (this.phase !== 2) return false;
    if (this.st === 'phase' || this.st === 'stun') return false;
    if (this.stunT > 0 || this.exposedT > 0) return false;
    return true;
  }

  hoverTarget() {
    if (this.phase === 2) {
      const rd = this.rodPoints[this.tether] || this.rodPoints[0];
      return [rd[0], rd[1] - 34];
    }
    return [this.cfg.eye.x, this.cfg.eye.y - 20];
  }

  // ------------------------------------------------------------ simulation

  update(dt, world) {
    if (this.dead) return;
    this._bounds = world.bounds || this._bounds;
    if (this.stunT > 0) this.stunT = Math.max(0, this.stunT - dt);
    if (this.exposedT > 0) this.exposedT = Math.max(0, this.exposedT - dt);
    if (this.rodFlash > 0) this.rodFlash = Math.max(0, this.rodFlash - dt);
    if (this.laneFlash > 0) this.laneFlash = Math.max(0, this.laneFlash - dt);

    // Phase 2+ owns its own movement (hover over the tether rod / the eye).
    this.idleRange = this.phase >= 2 ? 1e9 : 120;

    super.update(dt, world);
    if (this.dead) return;

    if (this.st === 'stun' && this.stunT <= 0) {
      this.st = 'idle';
      this.t = 0;
      this.cd = 0.45;
      this.atk = null;
    }

    this.updateHover(dt, world);
    this.updateWind(dt, world);
    this.updateRods(dt, world);
    if (this.dead) return;
    this.updateCracks(dt, world);
    this.updateEye(dt, world);
    this.updateMilestones(world);
  }

  updateHover(dt, world) {
    const want = this.hoverActive();
    this.hoverLift += ((want ? 1 : 0) - this.hoverLift) * Math.min(1, dt * 6);

    if (this.phase < 2) return;
    if (this.st === 'phase' || this.st === 'stun' || this.st === 'stagger') return;
    if (this.atk) return; // committed to an attack (a dive owns its own motion)

    const target = this.hoverTarget();
    if (dist(this.x, this.y, target[0], target[1]) <= 6) return;
    const a = angleTo(this.x, this.y, target[0], target[1]);
    const sp = this.enraged ? 95 : 70;
    this.x += Math.cos(a) * sp * dt;
    this.y += Math.sin(a) * sp * dt;
    this.keepInBounds();
  }

  updateWind(dt, world) {
    const p = world.player;
    this.windPush = 0;
    if (!p || !p.alive) return;
    if (this.st === 'phase') return;
    // The shear owns the player's motion while it is pulling.
    if (this.atk && this.atk.kind === 'wind_shear' && this.st === 'act') return;
    if (this.dashing(p)) return;

    let push = 0;
    if (this.phase === 1) push = this.cfg.wind.gale;
    else if (this.phase === 2) push = this.fifty ? this.cfg.wind.gale * 1.35 : this.cfg.wind.gale;
    else if (this.phase === 3) push = this.inEye ? 0 : this.cfg.wind.eye;
    if (this.enraged) push *= 1.35;
    if (push <= 0) return;
    this.windPush = push;

    const c = this.cfg.center;
    const a = angleTo(c[0], c[1], p.x, p.y);
    p.x += Math.cos(a) * push * dt;
    p.y += Math.sin(a) * push * dt;
    this.keepPlayerInBounds(p);
  }

  // ------------------------------------------------------------ rods

  nextRod(world) {
    const rng = world.rng || this.rng;
    if (this.rodPoints.length < 2) return 0;
    let n = this.tether;
    for (let k = 0; k < 4 && n === this.tether; k++) n = rng.int(0, this.rodPoints.length - 1);
    if (n === this.tether) n = (this.tether + 1) % this.rodPoints.length;
    return n;
  }

  // The strike is drawn to the rod nearest the player: that is the bait.
  // After three misses the storm insists and goes for the tethered rod.
  pickStrikeRod(world) {
    const p = world.player;
    if (this.missStreak >= this.cfg.rodStrike.missStreak) return this.tether;
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < this.rodPoints.length; i++) {
      const d = dist(this.rodPoints[i][0], this.rodPoints[i][1], p.x, p.y);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  updateRods(dt, world) {
    if (this.phase < 2 && !this.enraged) return;
    if (this.st === 'phase') return;
    const cfg = this.cfg.rodStrike;
    const p = world.player;

    // The tether drifts to a new rod on its own clock.
    this.tetherT -= dt;
    if (this.tetherT <= 0) {
      this.tether = this.nextRod(world);
      this.tetherT = this.fifty ? cfg.tetherEveryLate : cfg.tetherEvery;
    }

    if (this.rodWarn > 0) {
      this.rodWarn -= dt;
      if (this.rodWarn <= 0) this.resolveRodStrike(world);
      return;
    }

    this.rodT -= dt;
    if (this.rodT <= 0 && p && p.alive && this.stunT <= 0) {
      this.strikeRod = this.pickStrikeRod(world);
      this.rodWarn = cfg.warn;
      world.audio.play('tele', -0.1);
    }
  }

  resolveRodStrike(world) {
    const cfg = this.cfg.rodStrike;
    const i = this.strikeRod;
    const rd = this.rodPoints[i] || this.rodPoints[0];
    const p = world.player;
    this.rodWarn = 0;
    this.rodFlash = 0.25;

    world.particles.ring(rd[0], rd[1], '#fff7b0', 22, 130, 0.45);
    world.particles.ring(rd[0], rd[1], '#c0b040', 14, 80, 0.35);
    world.particles.burst(rd[0], rd[1], { n: 16, color: '#fff7b0', speed: 90, life: 0.45, hot: true });
    world.shake = Math.max(world.shake, 10);
    world.hitstop = Math.max(world.hitstop, 0.04);
    world.audio.play('boom', 0.1);

    if (p && p.alive && dist(rd[0], rd[1], p.x, p.y) <= cfg.radius + p.r) {
      p.hurt(cfg.dmg, rd[0], rd[1], world);
    }

    if (i === this.tether) {
      this.missStreak = 0;
      world.addText(this.x, this.y - 34, 'CONDUIT', '#fff7b0', 7);
      this.rodZap(i, world, cfg.bossDmg, cfg.stun);
      this.tetherT = this.fifty ? cfg.tetherEveryLate : cfg.tetherEvery;
    } else {
      this.missStreak++;
    }
    this.rodT = this.enraged ? cfg.rageEvery : this.fifty ? cfg.deepEvery : cfg.every;
  }

  // A rod discharges into the Sovereign: authored damage, then a grounded
  // punish window. `rod: true` bypasses the hover reduction.
  rodZap(i, world, dmg, stun) {
    const rd = this.rodPoints[i] || this.rodPoints[0];
    this.strikeRod = i;
    this.rodFlash = 0.3;
    if (this.dead) return;
    this.hurt(dmg, angleTo(rd[0], rd[1], this.x, this.y), world, { element: 'lightning', rod: true });
    if (this.dead) return;
    this.stunBoss(world, stun);
  }

  // ------------------------------------------------------------ cracked floor

  spawnCrack(x, y) {
    if (this.cracks.length >= 10) this.cracks.shift();
    this.cracks.push({ x, y, t: this.cfg.dive.crackLife, max: this.cfg.dive.crackLife, zap: 0.3 });
  }

  updateCracks(dt, world) {
    const p = world.player;
    for (let i = this.cracks.length - 1; i >= 0; i--) {
      const c = this.cracks[i];
      c.t -= dt;
      c.zap -= dt;
      if (c.t <= 0) { this.cracks.splice(i, 1); continue; }
      if (c.zap <= 0 && p && p.alive && dist(c.x, c.y, p.x, p.y) < this.cfg.dive.crackRadius + p.r) {
        c.zap = this.cfg.dive.crackTick;
        p.hurt(this.cfg.dive.crackDmg, c.x, c.y, world);
      }
    }
  }

  // ------------------------------------------------------------ the eye

  updateEye(dt, world) {
    const p = world.player;
    this.inEye = this.phase === 3 && !!p
      && dist(p.x, p.y, this.cfg.eye.x, this.cfg.eye.y) <= this.cfg.eye.r;
    if (this.phase < 3 || !p || !p.alive) return;
    if (this.inEye) {
      this.debrisT = Math.min(this.debrisT, 0.6);
      return;
    }
    this.debrisT -= dt;
    if (this.debrisT > 0) return;
    this.debrisT = this.enraged ? 1.0 : 1.5;
    p.hurt(this.enraged ? 10 : 8, this.cfg.eye.x, this.cfg.eye.y, world);
    world.addText(p.x, p.y - 16, 'DEBRIS', '#c8fff0', 5);
    world.particles.burst(p.x, p.y, { n: 4, color: '#c8fff0', speed: 40, life: 0.3 });
  }

  // ------------------------------------------------------------ beats

  updateMilestones(world) {
    const ph = this.phaseDef;

    if (!this.fifty && this.hpK <= 0.5) {
      this.fifty = true;
      world.addText(this.x, this.y - 42, 'THE CROWN SPLITS', ph.glow, 7);
      world.particles.ring(this.x, this.y, ph.glow, 30, 200, 0.7);
      world.particles.ring(this.x, this.y, ph.color, 18, 120, 0.55);
      world.particles.burst(this.x, this.y, { n: 24, color: ph.color, speed: 120, life: 0.6, hot: true });
      world.shake = Math.max(world.shake, 14);
      world.hitstop = Math.max(world.hitstop, 0.08);
      world.audio.play('bossphase');
      this.rodT = Math.min(this.rodT, 1.0);
      // The split knocks it down once: a guaranteed breath in the hover.
      if (this.phase === 2 && this.st !== 'phase' && !this.dead) this.stunBoss(world, 0.8);
    }

    if (!this.enraged && this.hpK <= 0.1) {
      this.enraged = true;
      world.addText(this.x, this.y - 42, 'LAST GALE', '#ffffff', 8);
      world.particles.ring(this.x, this.y, '#ffffff', 32, 220, 0.7);
      world.particles.burst(this.x, this.y, { n: 28, color: ph.glow, speed: 140, life: 0.7, hot: true });
      world.shake = Math.max(world.shake, 18);
      world.hitstop = Math.max(world.hitstop, 0.12);
      world.audio.play('bossphase');
      this.rodT = Math.min(this.rodT, 0.8);
    }
  }

  stunBoss(world, dur = 2.0) {
    if (this.dead) return;
    this.stunT = Math.max(this.stunT, dur);
    this.exposedT = Math.max(this.exposedT, dur);
    this.st = 'stun';
    this.t = 0;
    this.dive = null; // a stunned dive is cancelled, never left stale
    world.particles.ring(this.x, this.y, '#fff7b0', 20, 120, 0.5);
    world.addText(this.x, this.y - 30, 'EXPOSED', '#ffe28a', 7);
    world.audio.play('crit', -0.1);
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
      this.tether = (world.rng || this.rng).int(0, this.rodPoints.length - 1);
      this.tetherT = this.cfg.rodStrike.tetherEvery;
      this.rodT = 1.6;
      this.rodWarn = 0;
      this.strikeRod = -1;
      this.missStreak = 0;
      world.addText(this.cfg.center[0], this.cfg.center[1] - 64, 'THE RODS AWAKEN', ph.glow, 6);
    } else if (this.phase === 3) {
      this.rodT = Math.min(this.rodT, 2.0);
      this.debrisT = 1.0;
      world.addText(this.cfg.center[0], this.cfg.center[1] - 74, 'THE EYE OPENS', ph.glow, 6);
      world.particles.ring(this.cfg.eye.x, this.cfg.eye.y, '#c8fff0', 30, 120, 0.7);
    }
  }

  // ------------------------------------------------------------ attacks

  attackPool() {
    const base = ['thunder_lane', 'gust_cone', 'feather_volley', 'wind_shear'];
    if (this.phase === 1) return base;
    if (this.phase === 2) {
      const pool = base.concat(['thunder_lane']);
      if (this.fifty) pool.push('storm_dive', 'storm_dive');
      return pool;
    }
    const pool = ['storm_dive', 'storm_dive', 'thunder_lane', 'gust_cone', 'feather_volley'];
    pool.push(this.enraged ? 'storm_dive' : 'wind_shear');
    return pool;
  }

  choose(world, d) {
    const pool = this.attackPool();
    if (!pool.length) return;
    let list = pool;
    if (this.lastAtk && pool.length > 1) list = pool.filter((k) => k !== this.lastAtk);
    const kind = (world.rng || this.rng).pick(list.length ? list : pool);
    this.lastAtk = kind;

    const a = this.attackDef(kind);
    const ph = this.phaseDef;
    const wind = Math.max(0.45, (a.wind ?? 0.7) * (ph.windMul ?? 1) * (this.enraged ? 0.8 : 1));
    let dur = Math.max(0.18, a.act ?? 0.3);
    const recover = Math.max(0.3, (a.recover ?? 0.6) * (this.enraged ? 0.8 : this.fifty ? 0.92 : 1));
    const ang = angleTo(this.x, this.y, world.player.x, world.player.y);

    // Lock targets before the telegraph so every tell is honest.
    if (kind === 'thunder_lane') this.lockLanes(world);
    if (kind === 'storm_dive') {
      const p = world.player;
      this.dive = {
        x: clamp(p.x, this._bounds.x + 10, this._bounds.x + this._bounds.w - 10),
        y: clamp(p.y, this._bounds.y + 10, this._bounds.y + this._bounds.h - 10),
        done: false,
      };
      dur = clamp(dist(this.x, this.y, this.dive.x, this.dive.y) / (a.speed ?? this.cfg.dive.speed), 0.16, 0.5);
    }

    this.beginAttack(world, kind, wind, dur, recover, ang);
  }

  lockLanes(world) {
    const p = world.player;
    const rng = world.rng || this.rng;
    const b = this._bounds;
    const vert = rng.chance(0.5);
    const w = this.cfg.attacks.thunder_lane.width;
    this.lanes = [];

    if (vert) {
      this.lanes.push({ vert: true, at: clamp(p.x, b.x + 10, b.x + b.w - 10), w });
      if (this.fifty) {
        const off = rng.chance(0.5) ? 44 : -44;
        this.lanes.push({ vert: true, at: clamp(p.x + off, b.x + 10, b.x + b.w - 10), w });
      }
      if (this.enraged) {
        this.lanes.push({ vert: false, at: clamp(p.y, b.y + 10, b.y + b.h - 10), w });
      }
    } else {
      this.lanes.push({ vert: false, at: clamp(p.y, b.y + 10, b.y + b.h - 10), w });
      if (this.fifty) {
        const off = rng.chance(0.5) ? 44 : -44;
        this.lanes.push({ vert: false, at: clamp(p.y + off, b.y + 10, b.y + b.h - 10), w });
      }
      if (this.enraged) {
        this.lanes.push({ vert: true, at: clamp(p.x, b.x + 10, b.x + b.w - 10), w });
      }
    }
  }

  strikeLanes(world) {
    const p = world.player;
    const b = this._bounds;
    const a = this.attackDef('thunder_lane');
    this.laneFlash = 0.14;

    for (const L of this.lanes) {
      // Sparks strung along the lane.
      for (let i = 0; i < 12; i++) {
        const u = this.vnoise(i + L.at * 0.13);
        const jitter = (this.vnoise(i * 2 + 7) - 0.5) * 8;
        const x = L.vert ? L.at + jitter : b.x + u * b.w;
        const y = L.vert ? b.y + u * b.h : L.at + jitter;
        world.particles.spawn({
          kind: 'spark', x, y, vx: 0, vy: 0,
          life: 0.16 + this.vnoise(i + 11) * 0.2, color: '#fff7b0', hot: true,
        });
      }
    }

    if (p && p.alive) {
      for (const L of this.lanes) {
        const c = L.vert ? p.x : p.y;
        if (Math.abs(c - L.at) > L.w / 2 + p.r) continue;
        const sx = L.vert ? L.at : p.x;
        const sy = L.vert ? p.y : L.at;
        p.hurt(this.attackDmg(a), sx, sy, world);
        break;
      }
    }

    world.shake = Math.max(world.shake, 10);
    world.hitstop = Math.max(world.hitstop, 0.04);
    world.audio.play('boom', 0.1);
  }

  runAttack(atk, dt, world, ang) {
    const p = world.player;
    const a = this.attackDef(atk.kind);

    switch (atk.kind) {
      case 'thunder_lane': {
        if (!this.did && this.t >= 0.06) {
          this.did = true;
          this.strikeLanes(world);
        }
        break;
      }

      case 'wind_shear': {
        if (!this.did) {
          this.did = true;
          this.shearBlast = false;
          world.audio.play('cast', -0.3);
        }
        // Pull the player in; dashing escapes the drag.
        if (p && p.alive && !this.dashing(p)) {
          const aa = angleTo(p.x, p.y, this.x, this.y);
          p.x += Math.cos(aa) * (a.pull ?? 120) * dt;
          p.y += Math.sin(aa) * (a.pull ?? 120) * dt;
          this.keepPlayerInBounds(p);
        }
        // The release: a ring blast at the end of the drag.
        if (!this.shearBlast && this.t >= atk.dur - 0.02) {
          this.shearBlast = true;
          if (p && p.alive && dist(this.x, this.y, p.x, p.y) <= (a.radius ?? 64) + p.r) {
            p.hurt(a.dmg ?? 12, this.x, this.y, world);
          }
          if (p && p.alive) {
            const aa = angleTo(this.x, this.y, p.x, p.y);
            p.vx += Math.cos(aa) * 190;
            p.vy += Math.sin(aa) * 190;
          }
          world.particles.ring(this.x, this.y, this.phaseDef.glow, 26, 180, 0.5);
          world.particles.burst(this.x, this.y, { n: 14, color: '#c8fff0', speed: 110, life: 0.4, hot: true });
          world.shake = Math.max(world.shake, 8);
          world.audio.play('boom', 0.2);
        }
        break;
      }

      case 'storm_dive': {
        this.runDive(dt, world, atk, a);
        break;
      }

      case 'gust_cone': {
        if (!this.did) {
          this.did = true;
          const reach = a.range ?? 110;
          const arc = a.arc ?? 1.8;
          const d = dist(this.x, this.y, p.x, p.y);
          const da = Math.abs(angDiff(atk.ang, angleTo(this.x, this.y, p.x, p.y)));
          if (p && p.alive && d <= reach + p.r && da <= arc / 2) {
            p.hurt(this.attackDmg(a), this.x, this.y, world);
            p.vx += Math.cos(atk.ang) * 200;
            p.vy += Math.sin(atk.ang) * 200;
          }
          for (let i = 0; i <= 10; i++) {
            const aa = atk.ang - arc / 2 + (i / 10) * arc;
            world.particles.spawn({
              kind: 'spark',
              x: this.x + Math.cos(aa) * (this.r + 4),
              y: this.y + Math.sin(aa) * (this.r + 4),
              vx: Math.cos(aa) * 120, vy: Math.sin(aa) * 120,
              life: 0.3, color: this.phaseDef.glow, hot: true,
            });
          }
          world.audio.play('swing', -0.2);
          world.shake = Math.max(world.shake, 5);
        }
        break;
      }

      default:
        super.runAttack(atk, dt, world, ang);
        break;
    }
  }

  runDive(dt, world, atk, a) {
    const d = this.dive;
    if (!d) return;
    if (!this.did) {
      this.did = true;
      world.audio.play('dash', -0.3);
    }
    if (d.done) return;

    if (dist(this.x, this.y, d.x, d.y) > 8) {
      const aa = angleTo(this.x, this.y, d.x, d.y);
      const sp = a.speed ?? this.cfg.dive.speed;
      this.x += Math.cos(aa) * sp * dt;
      this.y += Math.sin(aa) * sp * dt;
      this.keepInBounds();
    }
    world.particles.spawn({
      kind: 'streak', x: this.x, y: this.y, vx: 0, vy: 0,
      life: 0.2, color: this.phaseDef.glow, size: 4, hot: true,
    });

    if (dist(this.x, this.y, d.x, d.y) <= 8 || this.t >= atk.dur) {
      d.done = true;
      this.impactDive(world, a);
    }
  }

  impactDive(world, a) {
    const d = this.dive;
    if (!d) return;
    this.x = d.x;
    this.y = d.y;
    this.keepInBounds();

    world.aoe(d.x, d.y, this.cfg.dive.radius, this.attackDmg(a), 'lightning', { playerOnly: true });
    this.spawnCrack(d.x, d.y);
    world.particles.ring(d.x, d.y, '#fff7b0', 20, 140, 0.45);
    world.particles.burst(d.x, d.y, { n: 18, color: '#c0b040', speed: 90, life: 0.5, hot: true });
    world.shake = Math.max(world.shake, 12);
    world.hitstop = Math.max(world.hitstop, 0.06);
    world.audio.play('boom', 0.1);

    // Bait payoff: a dive that lands on a rod discharges it.
    for (let i = 0; i < this.rodPoints.length; i++) {
      const rd = this.rodPoints[i];
      if (dist(d.x, d.y, rd[0], rd[1]) <= this.cfg.dive.rodRadius) {
        world.addText(d.x, d.y - 26, 'ROD DISCHARGE', '#fff7b0', 6);
        this.rodZap(i, world, this.cfg.dive.rodDmg, this.cfg.dive.rodStun);
        break;
      }
    }
    this.exposedT = Math.max(this.exposedT, this.cfg.dive.exposed);
  }

  // ------------------------------------------------------------ damage

  hurt(dmg, ang, world, opts = {}) {
    if (this.dead) return;
    let mul = 1;
    if (!opts.rod) {
      if (this.hoverActive()) mul *= this.fifty ? this.cfg.hoverMulLate : this.cfg.hoverMul;
      if (this.stunT > 0 || this.exposedT > 0) mul *= this.cfg.exposedMul;
      if (this.inEye) mul *= 1.4; // the calm focuses the Riftwalker's blows
    }
    super.hurt(dmg * mul, ang, world, opts);
  }

  // ------------------------------------------------------------ draw

  draw(ctx, time) {
    const x = Math.round(this.x);
    const y = Math.round(this.y);
    this.drawEye(ctx, time);
    this.drawRods(ctx, time);
    this.drawCracks(ctx, time);
    this.drawWind(ctx, time);
    this.drawTelegraph(ctx, x, y);
    this.drawBody(ctx, x, y, time);
  }

  drawBody(ctx, x, y, time) {
    const ph = this.phaseDef;
    const lift = Math.round(this.hoverLift * 12);
    const bx = x;
    const by = y - lift;

    shadow(ctx, x, Math.round(this.y) + this.r + 3, Math.max(10, 14 - lift * 0.2), 4, 0.4 - lift * 0.012);

    // ---- wings: two swept pixel fans, flapping on the render clock
    const flap = Math.round(Math.sin(time * 5 + this.seed) * 2);
    for (const side of [-1, 1]) {
      const wx = bx + side * 6;
      const wy = by - 2;
      const tipX = bx + side * (20 + flap);
      const tipY = by - 15 - flap;
      pxLine(ctx, wx, wy, tipX, tipY, 1, ph.color);
      pxLine(ctx, wx, wy + 2, tipX - side * 2, tipY + 8, 1, ph.color);
      pxLine(ctx, wx, wy + 4, tipX - side * 5, tipY + 14, 1, ph.glow);
      pxRect(ctx, tipX, tipY, 1, 2, ph.glow);
      pxRect(ctx, tipX - side * 2, tipY + 8, 1, 1, ph.glow);
    }

    // ---- cloak
    pxDiamond(ctx, bx, by + 6, 7, 10, '#101820');
    pxDiamond(ctx, bx, by + 5, 6, 9, ph.color);
    pxDiamond(ctx, bx, by + 4, 4, 6, ph.glow);

    // ---- shoulders
    pxRect(ctx, bx - 8, by - 2, 5, 4, ph.color);
    pxRect(ctx, bx + 4, by - 2, 5, 4, ph.color);
    pxRect(ctx, bx - 8, by - 1, 2, 2, ph.glow);
    pxRect(ctx, bx + 6, by - 1, 2, 2, ph.glow);

    // ---- mask and eyes
    pxRect(ctx, bx - 4, by - 8, 8, 6, '#101820');
    pxRect(ctx, bx - 3, by - 7, 6, 4, '#2a3440');
    pxRect(ctx, bx - 2, by - 6, 1, 1, '#ffffff');
    pxRect(ctx, bx + 1, by - 6, 1, 1, '#ffffff');
    if (this.enraged) {
      pxRect(ctx, bx - 2, by - 6, 1, 1, '#ff9a9a');
      pxRect(ctx, bx + 1, by - 6, 1, 1, '#ff9a9a');
    }

    // ---- crown
    pxRect(ctx, bx - 4, by - 11, 9, 1, ph.glow);
    pxRect(ctx, bx - 3, by - 13, 1, 2, ph.glow);
    pxRect(ctx, bx, by - 14, 1, 3, '#ffffff');
    pxRect(ctx, bx + 3, by - 13, 1, 2, ph.glow);

    // ---- halo
    ctx.globalAlpha = 0.4 + 0.2 * Math.sin(time * 3);
    pxRing(ctx, bx, by - 4, 12 + (this.enraged ? 2 : 0), ph.glow);
    ctx.globalAlpha = 1;

    // ---- orbiting storm motes
    for (let i = 0; i < 4; i++) {
      const a = time * 1.6 + i * Math.PI / 2 + this.seed;
      pxRect(ctx, bx + Math.cos(a) * (13 + (i % 2) * 4), by + Math.sin(a) * (9 + (i % 2) * 3), 1, 1, ph.glow);
    }

    // ---- scepter, aimed with the locked attack
    const sa = this.atk && (this.st === 'wind' || this.st === 'act')
      ? this.atk.ang
      : Math.sin(time * 2 + this.seed) * 0.5 - Math.PI / 2;
    const hx = bx + Math.cos(sa) * 5;
    const hy = by + Math.sin(sa) * 5;
    pxLine(ctx, hx, hy, hx + Math.cos(sa) * 14, hy + Math.sin(sa) * 14, 1, '#8a96a8');
    pxRect(ctx, hx + Math.cos(sa) * 14 - 1, hy + Math.sin(sa) * 14 - 1, 3, 3, ph.glow);

    // ---- exposed / stunned window
    if (this.stunT > 0 || this.exposedT > 0) {
      ctx.globalAlpha = 0.5 + 0.3 * Math.sin(time * 12);
      pxRing(ctx, bx, by, 20, '#fff7b0');
      ctx.globalAlpha = 1;
    }

    this.drawHitFlash(ctx, bx, by);
    this.drawStaggerMarks(ctx, bx, by);
  }

  // ------------------------------------------------------------ draw: arena

  drawBeam(ctx, x1, y1, x2, y2, color, time) {
    const n = 10;
    const snap = Math.floor(time * 20);
    let px = x1;
    let py = y1;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const bow = Math.sin(t * Math.PI);
      const jx = (this.vnoise(i * 3 + snap) - 0.5) * 6 * bow;
      const jy = (this.vnoise(i * 3 + 1 + snap) - 0.5) * 6 * bow;
      const nx = x1 + (x2 - x1) * t + jx;
      const ny = y1 + (y2 - y1) * t + jy;
      pxLine(ctx, px, py, nx, ny, i > n - 2 ? 2 : 1, color);
      px = nx;
      py = ny;
    }
  }

  drawRods(ctx, time) {
    const active = this.phase >= 2 || this.enraged;
    for (let i = 0; i < this.rodPoints.length; i++) {
      const rx = Math.round(this.rodPoints[i][0]);
      const ry = Math.round(this.rodPoints[i][1]);

      // base
      pxRect(ctx, rx - 5, ry + 7, 10, 4, '#1a1f28');
      pxRect(ctx, rx - 4, ry + 6, 8, 3, '#3a4150');
      pxRect(ctx, rx - 3, ry + 5, 6, 2, '#5a6374');
      // shaft (8 x 22 overall)
      pxRect(ctx, rx - 4, ry - 11, 8, 18, '#141a24');
      pxRect(ctx, rx - 3, ry - 11, 6, 18, '#38414f');
      pxRect(ctx, rx - 1, ry - 11, 2, 18, '#5a6474');
      // bands
      pxRect(ctx, rx - 4, ry - 5, 8, 1, '#6a7484');
      pxRect(ctx, rx - 4, ry + 1, 8, 1, '#6a7484');
      // crown tip
      pxRect(ctx, rx - 2, ry - 14, 4, 3, '#8a96a8');
      pxRect(ctx, rx - 1, ry - 16, 2, 2, '#c8d4e8');
      pxRect(ctx, rx - 3, ry - 13, 1, 1, '#c8d4e8');
      pxRect(ctx, rx + 2, ry - 13, 1, 1, '#c8d4e8');

      if (!active) continue;

      // The tether: a visible beam from the Sovereign to its rod.
      if (i === this.tether) {
        ctx.globalAlpha = 0.35 + 0.2 * Math.sin(time * 8);
        this.drawBeam(ctx, this.x, this.y, rx, ry - 12, '#c8fff0', time);
        ctx.globalAlpha = 1;
        pxRect(ctx, rx - 1, ry - 18, 2, 3, '#c8fff0');
      }

      // Charged rod: the honest r 36 danger ring plus crawling arcs.
      if (this.rodWarn > 0 && i === this.strikeRod) {
        const k = 1 - this.rodWarn / this.cfg.rodStrike.warn;
        ctx.globalAlpha = 0.3 + k * 0.55;
        pxRing(ctx, rx, ry, this.cfg.rodStrike.radius, k > 0.7 ? '#ffffff' : '#fff7b0');
        pxRing(ctx, rx, ry, this.cfg.rodStrike.radius - 5, '#c0b040');
        ctx.globalAlpha = 0.5 + 0.5 * Math.sin(time * 20);
        for (let j = 0; j < 4; j++) {
          const jx = (this.vnoise(j + Math.floor(time * 24)) - 0.5) * 8;
          pxLine(ctx, rx + jx, ry - 14 + j * 4, rx + jx + (j % 2 ? 3 : -3), ry - 4 + j * 4, 1, '#fff7b0');
        }
        ctx.globalAlpha = 1;
      }
      if (this.rodFlash > 0 && i === this.strikeRod) {
        ctx.globalAlpha = Math.min(0.8, this.rodFlash * 3);
        pxRing(ctx, rx, ry, 20 + (0.3 - this.rodFlash) * 160, '#fff7b0');
        ctx.globalAlpha = 1;
      }
    }
  }

  drawEye(ctx, time) {
    if (this.phase < 3) return;
    const { x, y, r } = this.cfg.eye;
    ctx.globalAlpha = 0.10 + 0.04 * Math.sin(time * 1.5);
    pxCircle(ctx, x, y, r, '#8fffe0');
    ctx.globalAlpha = 0.5;
    pxRing(ctx, x, y, r, '#c8fff0');
    pxRing(ctx, x, y, r - 3, '#50d0a0');
    ctx.globalAlpha = 0.3;
    pxRing(ctx, x, y, r - 14 + Math.sin(time * 2) * 2, '#8fffe0');
    ctx.globalAlpha = 0.5;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TWO_PI + time * 0.2;
      pxRect(ctx, x + Math.cos(a) * (r - 7), y + Math.sin(a) * (r - 7), 1, 1, '#c8fff0');
    }
    ctx.globalAlpha = 1;
  }

  drawCracks(ctx, time) {
    for (const c of this.cracks) {
      const k = clamp(c.t / c.max, 0, 1);
      ctx.globalAlpha = 0.35 + 0.45 * k;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TWO_PI + this.vnoise(i + c.x) * 1.2;
        const len = 6 + this.vnoise(i + 9) * 10;
        pxLine(ctx, c.x, c.y, c.x + Math.cos(a) * len, c.y + Math.sin(a) * len * 0.6, 1, i % 2 ? '#fff7b0' : '#c0b040');
      }
      if (c.zap > 0.35) {
        ctx.globalAlpha = 0.8;
        pxRing(ctx, c.x, c.y, 12, '#fff7b0');
      }
      ctx.globalAlpha = 1;
    }
  }

  drawWind(ctx, time) {
    const push = this.windPush || 0;
    if (push <= 1) return;
    const c = this.cfg.center;
    ctx.globalAlpha = 0.10 + Math.min(0.18, push / 900);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TWO_PI + this.vnoise(i * 2) * 0.6;
      const rr = 30 + ((time * 55 + this.vnoise(i + 30) * 280) % 280);
      const x = Math.round(c[0] + Math.cos(a) * rr);
      const y = Math.round(c[1] + Math.sin(a) * rr * 0.62);
      pxLine(ctx, x, y, x + Math.cos(a) * 7, y + Math.sin(a) * 7, 1, '#c8fff0');
    }
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------ draw: telegraphs

  drawLanes(ctx, k, color, live) {
    const b = this._bounds;
    for (const L of this.lanes) {
      const half = L.w / 2;
      if (live) {
        ctx.globalAlpha = 0.85;
        if (L.vert) {
          pxRect(ctx, L.at - half, b.y, L.w, b.h, color);
          pxRect(ctx, L.at - 1, b.y, 2, b.h, '#ffffff');
        } else {
          pxRect(ctx, b.x, L.at - half, b.w, L.w, color);
          pxRect(ctx, b.x, L.at - 1, b.w, 2, '#ffffff');
        }
        ctx.globalAlpha = 1;
        continue;
      }

      ctx.globalAlpha = 0.12 + k * 0.3;
      if (L.vert) pxRect(ctx, L.at - half, b.y, L.w, b.h, color);
      else pxRect(ctx, b.x, L.at - half, b.w, L.w, color);

      ctx.globalAlpha = 0.35 + k * 0.5;
      if (L.vert) {
        pxRect(ctx, L.at - half, b.y, 1, b.h, color);
        pxRect(ctx, L.at + half - 1, b.y, 1, b.h, color);
      } else {
        pxRect(ctx, b.x, L.at - half, b.w, 1, color);
        pxRect(ctx, b.x, L.at + half - 1, b.w, 1, color);
      }

      const hot = k > 0.75 ? '#ffffff' : color;
      ctx.globalAlpha = 0.4 + k * 0.5;
      if (L.vert) {
        for (let yy = b.y + 6; yy < b.y + b.h; yy += 18) {
          pxRect(ctx, L.at - 3, yy, 6, 1, hot);
          pxRect(ctx, L.at - 1, yy + 1, 2, 1, hot);
        }
      } else {
        for (let xx = b.x + 6; xx < b.x + b.w; xx += 18) {
          pxRect(ctx, xx, L.at - 3, 1, 6, hot);
          pxRect(ctx, xx + 1, L.at - 1, 1, 2, hot);
        }
      }
      ctx.globalAlpha = 1;
    }
  }

  drawShear(ctx, x, y, k, color) {
    ctx.globalAlpha = 0.25 + k * 0.5;
    const r = 110 - k * 60;
    pxRing(ctx, x, y, r, color);
    pxRing(ctx, x, y, r + 8, color);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TWO_PI + this.t * 1.4;
      const ex = x + Math.cos(a) * (r + 4);
      const ey = y + Math.sin(a) * (r + 4);
      pxLine(ctx, ex, ey, ex - Math.cos(a) * 12, ey - Math.sin(a) * 12, 1, color);
      pxRect(ctx, ex - Math.cos(a) * 14, ey - Math.sin(a) * 14, 2, 2, color);
    }
    ctx.globalAlpha = 1;
  }

  drawDiveTell(ctx, x, y, k, color) {
    if (!this.dive) return;
    const d = this.dive;
    const r = 8 + k * (this.cfg.dive.radius - 8);
    ctx.globalAlpha = 0.25 + k * 0.55;
    pxEllipse(ctx, Math.round(d.x), Math.round(d.y) + 10, r, Math.max(2, Math.round(r * 0.35)), '#0a0a12');
    pxRing(ctx, d.x, d.y, r, k > 0.8 ? '#ffffff' : color);
    pxRing(ctx, d.x, d.y, r * 0.6, color);
    pxLine(ctx, d.x - r - 4, d.y, d.x - r + 2, d.y, 1, color);
    pxLine(ctx, d.x + r - 2, d.y, d.x + r + 4, d.y, 1, color);
    pxLine(ctx, d.x, d.y - r - 4, d.x, d.y - r + 2, 1, color);
    pxLine(ctx, d.x, d.y + r - 2, d.x, d.y + r + 4, 1, color);
    ctx.globalAlpha = 0.3 + k * 0.4;
    pxLine(ctx, x, y, d.x, d.y, 1, color);
    ctx.globalAlpha = 1;
  }

  drawGustCone(ctx, x, y, k, color, a) {
    const reach = (a.range ?? 110) * (0.35 + k * 0.65);
    const arc = a.arc ?? 1.8;
    ctx.globalAlpha = 0.2 + k * 0.5;
    for (let i = 0; i <= 8; i++) {
      const aa = this.atk.ang - arc / 2 + (i / 8) * arc;
      pxLine(ctx, x, y, x + Math.cos(aa) * reach, y + Math.sin(aa) * reach, i === 4 ? 2 : 1, color);
    }
    for (let i = 0; i <= 8; i++) {
      const aa = this.atk.ang - arc / 2 + (i / 8) * arc;
      pxRect(ctx, x + Math.cos(aa) * reach - 1, y + Math.sin(aa) * reach - 1, 2, 2, k > 0.75 ? '#ffffff' : color);
    }
    ctx.globalAlpha = 1;
  }

  drawTelegraph(ctx, x, y) {
    if (this.st !== 'wind' || !this.atk) {
      // The lane flash is part of the strike, not the wind-up.
      if (this.st === 'act' && this.atk && this.atk.kind === 'thunder_lane' && this.t < 0.14) {
        this.drawLanes(ctx, 1, this.phaseDef.glow, true);
      }
      return;
    }
    const k = clamp(this.t / Math.max(0.001, this.atk.wind), 0, 1);
    const a = this.attackDef(this.atk.kind);
    const color = !a.tellColor || a.tellColor === 'glow' ? this.phaseDef.glow : a.tellColor;

    switch (this.atk.kind) {
      case 'thunder_lane': this.drawLanes(ctx, k, color, false); break;
      case 'wind_shear': this.drawShear(ctx, x, y, k, color); break;
      case 'storm_dive': this.drawDiveTell(ctx, x, y, k, color); break;
      case 'gust_cone': this.drawGustCone(ctx, x, y, k, color, a); break;
      default: super.drawTelegraph(ctx, x, y); break;
    }
  }
}

// makeBoss('tempest_sovereign', ...) resolves here without bosses.js importing
// this module (the orchestrator imports it once to run this registration).
registerBossImpl('tempest_sovereign', TempestSovereign);
