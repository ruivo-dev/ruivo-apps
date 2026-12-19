// The Hollow Sovereign: the final boss of the descent (depth 20).
//
// Fight identity (DESIGN-PROGRESSION.md §1.6): the finale recombines the roster.
// A void monarch on the Hollow Throne copies an earlier boss, eclipses the room,
// summons echoes of the bosses you already beat, and then collapses the floor
// under you. The four registry phases are the spine; this class layers the
// beats on top:
//   - MIRROR (100-75%): it copies one earlier boss's kit for the whole phase,
//     seeded per run (Warden, Cinder, Tempest or Leviathan), at 80% damage.
//   - ECLIPSE (75-50%): the room goes dark (a light ring tracks the player) and
//     a mark pulse lands every 3 s. Two shade lanterns hold the light hostage
//     until their HP is broken. It blinks around the arena.
//   - ECHOES (50-25%): the 50% beat. Two boss echoes replay earlier attacks.
//     While they live the Sovereign takes half damage; breaking both staggers
//     it for 3 s. It keeps casting marks and void orbs.
//   - HOLLOW (25-0%): the floor collapses in four rings (596x316 -> 400x200),
//     a Rift Collapse forces you onto a safe glyph, and marks detonate.
//   - 10%: THE LAST THRONE enrage. Everything speeds up; the floor is already
//     at its minimum, so the finish is tight but survivable.
//
// Marks are the greed tax. They sit on the player with a fuse, warn for 0.9 s,
// then burst. A dash's i-frames negate the burst, so a mark is a timing check,
// not free damage. Hitting the Sovereign during its WARD adds a mark.
//
// Determinism: every gameplay roll (mirror kit, echo kinds, blink points, rift
// glyph) uses world.rng. Clocks, positions and telegraphs are pure state.
// Render-only jitter uses this.vnoise(), which never advances the gameplay RNG.
//
// Defeating this boss at depth 20 ends the run in main.js's victory flow
// (world.killBoss sets world.victory; winRun() shows the victory screen), so
// this fight is the last thing before that screen.

import { pxCircle, pxRing, pxLine, pxRect, pxDiamond, shadow } from './art.js';
import { clamp, dist, angleTo, angDiff } from './rng.js';
import { Boss, BOSSES, registerBossImpl } from './bosses.js';

const TWO_PI = Math.PI * 2;

// Fight-specific tuning. Data-driven values (HP, phase gates, the registry's
// attack timings) live in BOSSES.hollow_sovereign in bosses.js; the shape of
// the fight lives here. See docs/primal-rift/boss-hollow.md.
const HOLLOW = {
  voidBand: 20,        // width of the outer void ring
  voidSafe: 2.0,       // seconds in the ring before it bites
  voidDmg: 20,

  mirrorMul: 0.8,      // copied attacks deal 80% of their source damage
  mirrorKits: ['warden', 'cinder', 'tempest', 'leviathan'],

  teleport: { every: 7.0, late: 5.0, warn: 0.55 },

  eclipse: {
    light: 110,        // base light ring around the player
    lightPerShade: 55, // each broken shade gives a quarter of it back
    shades: 2,
    shadeHp: 0.055,    // fraction of the boss's max HP per shade
    divert: 0.30,      // share of incoming damage that chips the shades
    markEvery: 3.0,
    pulseWarn: 0.6,
    pulseR: 38,
  },

  echoes: {
    hp: 0.08,          // fraction of boss max HP per echo
    divert: 0.5,       // half of incoming damage goes to the echoes
    castEvery: 3.4,
    warn: 0.75,
    stagger: 3.0,
    dmg: 9,
  },

  marks: { max: 3, dmg: 15, fuse: 6.5, warn: 0.9 },

  ward: { every: 9.0, dur: 2.2, dmgMul: 0.5 },

  collapse: {
    every: 6.0, warn: 1.0, dmg: 20, count: 4,
    minW: 400, minH: 200, knock: 90,
  },

  rift: { every: 9.0, warn: 0.9, dmg: 35, safeR: 28 },

  enrage: { at: 0.10, wind: 0.8, rate: 0.75 },

  // Attacks that are not in the registry (the mirror copies and mark pulse
  // reuse the Sovereign's own language). Registry attacks keep their timings.
  attacks: {
    mirror_slam: { wind: 0.90, act: 0.20, recover: 0.80, dmg: 19, radius: 58, element: 'void' },
    mirror_volley: { wind: 0.80, act: 0.12, recover: 0.65, dmg: 7, count: 8, speed: 110, element: 'void' },
    mirror_charge: { wind: 0.85, act: 0.45, recover: 0.90, dmg: 16, speed: 220, element: 'void' },
    mirror_cone: { wind: 0.70, act: 0.18, recover: 0.55, dmg: 16, arc: 1.8, range: 100, knock: 180, element: 'void' },
    mirror_pull: { wind: 0.80, act: 1.20, recover: 0.50, dmg: 8, pull: 90, element: 'void' },
    mirror_lane: { wind: 0.85, act: 0.16, recover: 0.55, dmg: 18, width: 22, element: 'void' },
  },
};

const ECHO_LOOK = {
  warden: { color: '#7a6a9a', glow: '#e0c8ff' },
  cinder: { color: '#b04a2a', glow: '#ffb070' },
  tempest: { color: '#8a8a4a', glow: '#fffbe0' },
  leviathan: { color: '#2a6a8a', glow: '#8fdcff' },
};

export class HollowSovereign extends Boss {
  constructor(x, y, depth = 20) {
    super(x, y, depth, BOSSES.hollow_sovereign);
    this.cfg = HOLLOW;
    this._bounds = { x: 22, y: 22, w: 596, h: 316 };
    this.baseSafe = null;
    this.safe = { x: 22, y: 22, w: 596, h: 316 };
    this.arenaReady = false;

    // Phase 1: the mirrored kit is rolled from world.rng on the first update.
    this.mirrorKit = null;
    this.lastAtk = null;
    this.aim = null;
    this.lane = null;

    // Movement / mirror steps.
    this.teleportT = 3.0;
    this.blink = null;

    // Marks.
    this.markStacks = 0;
    this.markFuse = 0;
    this.markWarn = 0;
    this.markAnchor = { x: x, y: y };
    this.detonateT = 8.0;
    this.ctxPlayer = null;

    // The void ring.
    this.voidT = 0;

    // Eclipse shades and boss echoes.
    this.shades = [];
    this.echoes = [];
    this.markClock = 0;
    this.eclipsePulse = null;

    // Greed ward.
    this.wardT = 0;
    this.wardCd = 6.0;

    // Floor collapse (phase 4).
    this.collapses = 0;
    this.collapseT = 0;
    this.collapseWarn = 0;
    this.collapseNext = null;
    this.riftT = 0;
    this.rift = null;

    // Beats.
    this.fifty = false;
    this.enraged = false;
    this.echoStun = 0;
  }

  // ------------------------------------------------------------ helpers

  attackDef(kind) {
    return (this.data.attacks && this.data.attacks[kind]) || this.cfg.attacks[kind] || {};
  }

  playerDashing(p) {
    return !!(p && p.dash && p.dash.t > 0);
  }

  ensureArena(world) {
    if (!world.bounds) return;
    this._bounds = { x: world.bounds.x, y: world.bounds.y, w: world.bounds.w, h: world.bounds.h };
    if (!this.arenaReady) {
      this.safe = { ...this._bounds };
      this.arenaReady = true;
    } else if (this.phase < 4) {
      // Until the floor starts collapsing the whole room is safe.
      this.safe = { ...this._bounds };
    }
  }

  safeCenter() {
    return { x: this.safe.x + this.safe.w / 2, y: this.safe.y + this.safe.h / 2 };
  }

  innerRect() {
    const b = this.safe;
    return {
      x: b.x + HOLLOW.voidBand,
      y: b.y + HOLLOW.voidBand,
      w: Math.max(20, b.w - HOLLOW.voidBand * 2),
      h: Math.max(20, b.h - HOLLOW.voidBand * 2),
    };
  }

  clampPlayer(p) {
    if (!p) return;
    const b = this.safe;
    p.x = clamp(p.x, b.x + p.r, b.x + b.w - p.r);
    p.y = clamp(p.y, b.y + p.r, b.y + b.h - p.r);
  }

  lightRadius() {
    const dead = this.shades.filter((s) => s.dead).length;
    return HOLLOW.eclipse.light + dead * HOLLOW.eclipse.lightPerShade;
  }

  // ------------------------------------------------------------ simulation

  update(dt, world) {
    if (this.dead) return;
    this.ensureArena(world);
    const p = world.player;
    if (!p) return;
    this.ctxPlayer = { x: p.x, y: p.y };

    if (this.phase === 1 && !this.mirrorKit) {
      this.mirrorKit = (world.rng || this.rng).pick(HOLLOW.mirrorKits);
      world.addText(this.x, this.y - 40, `MIRROR · ${this.mirrorKit.toUpperCase()}`, this.phaseDef.glow, 6);
      world.audio.play('bossphase', -0.2);
    }

    if (this.echoStun > 0) {
      this.echoStun -= dt;
      if (this.echoStun <= 0) this.staggerDur = 0.7;
    }

    this.tickShades(dt, world);
    this.tickEchoes(dt, world);

    super.update(dt, world);
    if (this.dead) return;

    this.x = clamp(this.x, this.safe.x + this.r, this.safe.x + this.safe.w - this.r);
    this.y = clamp(this.y, this.safe.y + this.r, this.safe.y + this.safe.h - this.r);

    this.tickVoid(dt, world);
    this.tickMarks(dt, world);
    this.tickTeleport(dt, world);
    this.tickWard(dt, world);
    this.tickCollapse(dt, world);
    this.tickRift(dt, world);
    if (this.phase === 4) this.clampPlayer(world.player);
    this.checkBeats(world);
  }

  // ------------------------------------------------------------ phases

  onPhaseEnter(world) {
    const ph = this.phaseDef;
    world.particles.ring(this.x, this.y, ph.glow, 26, 170, 0.6);
    world.particles.ring(this.x, this.y, ph.color, 16, 105, 0.5);
    world.addText(this.x, this.y - 36, `PHASE ${this.phase} · ${ph.name}`, ph.glow, 7);
    world.shake = Math.max(world.shake, 14);
    world.hitstop = Math.max(world.hitstop, 0.12);
    world.audio.play('bossphase');

    if (this.phase === 2) {
      this.spawnShades(world);
      this.markClock = HOLLOW.eclipse.markEvery;
      this.eclipsePulse = null;
      this.teleportT = 2.4;
      this.wardCd = 5.0;
      world.addText(this.x, this.y - 48, 'ECLIPSE', ph.glow, 7);
    } else if (this.phase === 3) {
      this.fifty = true;
      this.shades = [];
      this.spawnEchoes(world);
      this.teleportT = 2.0;
      this.wardCd = 4.0;
      world.addText(this.x, this.y - 48, 'THE THRONE REMEMBERS', ph.glow, 7);
      world.particles.ring(this.x, this.y, '#e0c0ff', 30, 230, 0.8);
      world.hitstop = Math.max(world.hitstop, 0.1);
    } else if (this.phase === 4) {
      this.echoes = [];
      this.shades = [];
      this.baseSafe = { ...(world.bounds || this._bounds) };
      this.safe = { ...this.baseSafe };
      this.collapses = 0;
      this.collapseT = 3.5;
      this.collapseWarn = 0;
      this.collapseNext = null;
      this.riftT = 3.0;
      this.rift = null;
      this.detonateT = 8.0;
      this.teleportT = 2.0;
      this.wardCd = 5.0;
      world.addText(this.x, this.y - 48, 'THE HOLLOW THRONE', ph.glow, 7);
    }
  }

  checkBeats(world) {
    if (this.enraged || this.hpK > HOLLOW.enrage.at) return;
    this.enraged = true;
    const ph = this.phaseDef;
    world.addText(this.x, this.y - 46, 'THE LAST THRONE', '#ffffff', 8);
    world.particles.ring(this.x, this.y, '#ffffff', 32, 230, 0.7);
    world.particles.burst(this.x, this.y, { n: 28, color: ph.glow, speed: 140, life: 0.7, hot: true });
    world.shake = Math.max(world.shake, 18);
    world.hitstop = Math.max(world.hitstop, 0.12);
    world.audio.play('bossphase');
    this.wardCd = Math.min(this.wardCd, 2.0);
    this.teleportT = Math.min(this.teleportT, 1.5);
  }

  // ------------------------------------------------------------ attacks

  attackPool(d) {
    if (this.phase === 1) {
      const pools = {
        warden: ['mirror_slam', 'mirror_volley', 'mirror_charge'],
        cinder: ['mirror_slam', 'mirror_cone', 'mirror_charge'],
        tempest: ['mirror_cone', 'mirror_volley', 'mirror_lane'],
        leviathan: ['mirror_cone', 'mirror_volley', 'mirror_pull'],
      };
      let list = (pools[this.mirrorKit] || pools.warden).slice();
      if (this.hpK < 0.85) list.push('mark_pulse');
      if (d < 70) list.push('mirror_cone');
      return list;
    }
    if (this.phase === 2) return ['shadow_lash', 'void_orb', 'mark_pulse', 'mirror_lane', 'mirror_lane'];
    if (this.phase === 3) return ['mark_pulse', 'void_orb', 'shadow_lash'];
    return ['void_orb', 'shadow_lash', 'mirror_charge', 'void_orb'];
  }

  choose(world, d) {
    const pool = this.attackPool(d);
    if (!pool.length) return;
    let list = pool;
    if (this.lastAtk && pool.length > 1) list = pool.filter((k) => k !== this.lastAtk);
    const kind = (world.rng || this.rng).pick(list.length ? list : pool);
    this.lastAtk = kind;

    const a = this.attackDef(kind);
    const ph = this.phaseDef;
    const wind = Math.max(0.35, (a.wind ?? 0.7) * (ph.windMul ?? 1) * (this.enraged ? HOLLOW.enrage.wind : 1));
    const dur = Math.max(0.12, a.act ?? 0.3);
    const recover = Math.max(0.25, (a.recover ?? 0.6) * (this.enraged ? 0.85 : 1));
    const ang = angleTo(this.x, this.y, world.player.x, world.player.y);

    // Lock every ground-targeted tell when the wind-up starts, so it is honest.
    this.aim = null;
    this.lane = null;
    if (kind === 'mirror_slam') {
      this.aim = {
        x: clamp(world.player.x, this.safe.x + 12, this.safe.x + this.safe.w - 12),
        y: clamp(world.player.y, this.safe.y + 12, this.safe.y + this.safe.h - 12),
      };
    } else if (kind === 'mirror_lane') {
      const rng = world.rng || this.rng;
      const vert = rng.chance(0.5);
      const at = vert
        ? clamp(world.player.x, this.safe.x + 10, this.safe.x + this.safe.w - 10)
        : clamp(world.player.y, this.safe.y + 10, this.safe.y + this.safe.h - 10);
      this.lane = { vert, at, w: a.width ?? 22 };
    }

    this.beginAttack(world, kind, wind, dur, recover, ang);
  }

  runAttack(atk, dt, world, ang) {
    const p = world.player;
    const a = this.attackDef(atk.kind);
    const mirrored = atk.kind.startsWith('mirror_');
    const dmg = (a.dmg ?? 0) * (mirrored ? HOLLOW.mirrorMul : 1);

    switch (atk.kind) {
      case 'mirror_slam': {
        if (!this.did && this.t >= 0.14) {
          this.did = true;
          const t = this.aim || { x: this.x, y: this.y };
          world.aoe(t.x, t.y, a.radius ?? 58, dmg, 'void', { playerOnly: true });
          world.particles.ring(t.x, t.y, this.phaseDef.glow, 20, 130, 0.45);
          world.particles.burst(t.x, t.y, { n: 14, color: '#8a5ac0', speed: 80, life: 0.45, hot: true });
          world.shake = Math.max(world.shake, 10);
          world.hitstop = Math.max(world.hitstop, 0.05);
          world.audio.play('boom', 0.1);
        }
        break;
      }

      case 'mirror_volley': {
        if (!this.did) {
          this.did = true;
          const n = a.count ?? 8;
          for (let i = 0; i < n; i++) {
            const aa = (i / n) * TWO_PI + this.t;
            world.spawnProjectile({
              x: this.x, y: this.y,
              vx: Math.cos(aa) * (a.speed ?? 110), vy: Math.sin(aa) * (a.speed ?? 110),
              r: 4, dmg, life: 3.4, color: this.phaseDef.glow, from: this, element: 'void',
            });
          }
          world.audio.play('cast', -0.2);
        }
        break;
      }

      case 'mirror_charge': {
        if (!this.did) {
          this.did = true;
          this.chargeDir = ang;
          this.contact = false;
          world.audio.play('dash', -0.3);
        }
        const sp = a.speed ?? 220;
        this.x += Math.cos(this.chargeDir) * sp * dt;
        this.y += Math.sin(this.chargeDir) * sp * dt;
        world.particles.spawn({
          kind: 'streak', x: this.x, y: this.y, vx: 0, vy: 0, life: 0.22,
          color: this.phaseDef.glow, size: 4, hot: true,
        });
        if (!this.contact && p.alive && dist(this.x, this.y, p.x, p.y) < this.r + p.r + 2) {
          this.contact = true;
          p.hurt(dmg, this.x, this.y, world);
          world.shake = Math.max(world.shake, 10);
        }
        break;
      }

      case 'mirror_cone': {
        if (!this.did) {
          this.did = true;
          const reach = a.range ?? 100;
          const arc = a.arc ?? 1.8;
          const d = dist(this.x, this.y, p.x, p.y);
          const da = Math.abs(angDiff(ang, angleTo(this.x, this.y, p.x, p.y)));
          if (p.alive && d <= reach + p.r && da <= arc / 2) {
            p.hurt(dmg, this.x, this.y, world);
            p.vx += Math.cos(ang) * (a.knock ?? 150);
            p.vy += Math.sin(ang) * (a.knock ?? 150);
          }
          for (let i = 0; i <= 8; i++) {
            const aa = ang - arc / 2 + (i / 8) * arc;
            world.particles.spawn({
              kind: 'spark', x: this.x + Math.cos(aa) * (this.r + 3),
              y: this.y + Math.sin(aa) * (this.r + 3),
              vx: Math.cos(aa) * 90, vy: Math.sin(aa) * 90,
              life: 0.28, color: this.phaseDef.glow, hot: true,
            });
          }
          world.audio.play('swing', -0.2);
        }
        break;
      }

      case 'mirror_pull': {
        if (!this.did) {
          this.did = true;
          this.pullBlast = false;
          world.audio.play('cast', -0.3);
        }
        if (p.alive && !this.playerDashing(p)) {
          const aa = angleTo(p.x, p.y, this.x, this.y);
          p.x += Math.cos(aa) * (a.pull ?? 90) * dt;
          p.y += Math.sin(aa) * (a.pull ?? 90) * dt;
          this.clampPlayer(p);
        }
        if (!this.pullBlast && this.t >= atk.dur - 0.02) {
          this.pullBlast = true;
          if (p.alive && dist(this.x, this.y, p.x, p.y) <= this.r + 34 + p.r) {
            p.hurt(dmg, this.x, this.y, world);
          }
          world.particles.ring(this.x, this.y, this.phaseDef.glow, 22, 120, 0.4);
          world.shake = Math.max(world.shake, 7);
          world.audio.play('boom', 0.2);
        }
        break;
      }

      case 'mirror_lane': {
        if (!this.did && this.t >= 0.05) {
          this.did = true;
          const L = this.lane;
          if (L && p.alive) {
            const c = L.vert ? p.x : p.y;
            if (Math.abs(c - L.at) <= L.w / 2 + p.r) {
              p.hurt(dmg, L.vert ? L.at : p.x, L.vert ? p.y : L.at, world);
            }
          }
          if (L) {
            for (let i = 0; i < 14; i++) {
              const u = this.vnoise(i + L.at * 0.13);
              const jitter = (this.vnoise(i * 2 + 7) - 0.5) * 8;
              const sx = L.vert ? L.at + jitter : this.safe.x + u * this.safe.w;
              const sy = L.vert ? this.safe.y + u * this.safe.h : L.at + jitter;
              world.particles.spawn({ kind: 'spark', x: sx, y: sy, vx: 0, vy: 0, life: 0.2, color: '#e0c0ff', hot: true });
            }
          }
          world.shake = Math.max(world.shake, 9);
          world.audio.play('boom', 0.05);
        }
        break;
      }

      case 'mark_pulse': {
        if (!this.did && this.t >= 0.1) {
          this.did = true;
          const r = a.radius ?? 60;
          if (p.alive && dist(this.x, this.y, p.x, p.y) <= r + p.r) this.applyMark(world, 1, 'MARK PULSE');
          world.particles.ring(this.x, this.y, '#c07aff', 16, r, 0.4);
          world.particles.ring(this.x, this.y, '#6a3a9a', 10, r * 0.7, 0.3);
          world.audio.play('cast', 0.1);
        }
        break;
      }

      case 'void_orb': {
        if (!this.did) {
          this.did = true;
          const fan = this.hpK <= 0.5 ? 3 : 1;
          const base = angleTo(this.x, this.y, p.x, p.y);
          for (let i = 0; i < fan; i++) {
            const aa = base + (i - (fan - 1) / 2) * 0.22;
            world.spawnProjectile({
              x: this.x, y: this.y,
              vx: Math.cos(aa) * 110, vy: Math.sin(aa) * 110,
              r: 5, dmg: a.dmg ?? 24, life: 4.0, color: '#c07aff', from: this, element: 'void',
            });
          }
          world.audio.play('cast', -0.1);
        }
        break;
      }

      case 'shadow_lash':
      default:
        super.runAttack(atk, dt, world, ang);
        break;
    }
  }

  // ------------------------------------------------------------ damage

  hurt(dmg, ang, world, opts = {}) {
    if (this.dead) return;
    let incoming = dmg;

    // Greed ward: striking the Sovereign while it is warded halves the blow and
    // leaves a mark on you.
    if (this.wardT > 0 && this.phase >= 2 && !opts.ignoreWard) {
      incoming *= HOLLOW.ward.dmgMul;
      this.applyMark(world, 1, 'GREED');
    }

    // Echoes interpose: half of the blow is split between them while they live.
    const liveEchoes = this.echoes.filter((e) => !e.dead);
    if (this.phase === 3 && liveEchoes.length) {
      const share = incoming * HOLLOW.echoes.divert;
      const per = share / liveEchoes.length;
      for (const ec of liveEchoes) this.hurtEcho(ec, per, world);
      incoming -= share;
    }

    // Shade lanterns drink a share of the blow; breaking them restores light.
    const liveShades = this.shades.filter((s) => !s.dead);
    if (this.phase === 2 && liveShades.length) {
      const share = incoming * HOLLOW.eclipse.divert;
      const per = share / liveShades.length;
      for (const s of liveShades) this.hurtShade(s, per, world);
      incoming -= share;
    }

    super.hurt(incoming, ang, world, opts);
  }

  // ------------------------------------------------------------ marks

  applyMark(world, n = 1, why = 'MARK') {
    const p = world.player;
    if (!p || !p.alive) return;
    this.markStacks = Math.min(HOLLOW.marks.max, this.markStacks + n);
    if (this.markFuse <= 0) this.markFuse = HOLLOW.marks.fuse;
    this.markWarn = 0;
    this.markAnchor = { x: Math.round(p.x), y: Math.round(p.y) };
    world.addText(p.x, p.y - 24, why, '#c07aff', 6);
    world.particles.ring(p.x, p.y, '#c07aff', 10, 34, 0.3);
    world.audio.play('cast', 0.35);
  }

  tickMarks(dt, world) {
    const p = world.player;
    if (!p) return;
    this.ctxPlayer = { x: p.x, y: p.y };
    if (this.markStacks > 0) {
      this.markAnchor = { x: p.x, y: p.y };
      this.markFuse -= dt;
      if (this.markFuse <= HOLLOW.marks.warn && !this.markWarn) {
        this.markWarn = 1;
        world.audio.play('tele', 0.25);
      }
      if (this.markFuse <= 0) this.detonateMarks(world);
    }
    if (this.phase === 4) {
      this.detonateT -= dt;
      if (this.detonateT <= 0) {
        this.detonateT = 8.0;
        if (this.markStacks > 0) {
          this.markFuse = Math.min(this.markFuse, HOLLOW.marks.warn);
          world.addText(this.x, this.y - 34, 'MARK DETONATE', '#e0a0ff', 6);
          world.audio.play('tele', -0.1);
        }
      }
    }
  }

  detonateMarks(world) {
    const n = this.markStacks;
    this.markStacks = 0;
    this.markFuse = 0;
    this.markWarn = 0;
    if (n <= 0) return;
    const p = world.player;
    if (!p || !p.alive) return;
    world.aoe(p.x, p.y, 26, HOLLOW.marks.dmg * n, 'void', { playerOnly: true });
    world.addText(p.x, p.y - 28, `MARK ×${n}`, '#e0a0ff', 7);
    world.particles.burst(p.x, p.y, { n: 8 + n * 4, color: '#c07aff', speed: 70, life: 0.4, hot: true });
    world.shake = Math.max(world.shake, 7);
    world.hitstop = Math.max(world.hitstop, 0.04);
    world.audio.play('boom', 0.25);
  }

  // ------------------------------------------------------------ void ring

  tickVoid(dt, world) {
    const p = world.player;
    if (!p || !p.alive) { this.voidT = 0; return; }
    const r = this.innerRect();
    const outside = p.x < r.x || p.x > r.x + r.w || p.y < r.y || p.y > r.y + r.h;
    if (!outside) {
      this.voidT = Math.max(0, this.voidT - dt * 1.5);
      return;
    }
    this.voidT += dt;
    if (this.voidT >= HOLLOW.voidSafe) {
      this.voidT = 0.6;
      const c = this.safeCenter();
      p.hurt(HOLLOW.voidDmg, c.x, c.y, world);
      this.applyMark(world, 1, 'THE VOID');
    }
  }

  // ------------------------------------------------------------ blink

  tickTeleport(dt, world) {
    if (this.phase < 2) return;
    if (this.st === 'phase' || this.st === 'stagger') return;

    if (this.blink) {
      this.blink.t -= dt;
      if (this.blink.t <= 0) {
        this.x = this.blink.x;
        this.y = this.blink.y;
        this.blink = null;
        world.particles.ring(this.x, this.y, this.phaseDef.glow, 16, 80, 0.4);
        world.particles.burst(this.x, this.y, { n: 10, color: this.phaseDef.color, speed: 70, life: 0.35, hot: true });
        world.audio.play('dash', 0.2);
      }
      return;
    }

    this.teleportT -= dt;
    if (this.teleportT > 0) return;

    const p = world.player;
    const rng = world.rng || this.rng;
    let x = this.x;
    let y = this.y;
    for (let i = 0; i < 4; i++) {
      const aa = rng.range(0, TWO_PI);
      const rr = rng.range(110, 165);
      x = clamp(p.x + Math.cos(aa) * rr, this.safe.x + this.r + 6, this.safe.x + this.safe.w - this.r - 6);
      y = clamp(p.y + Math.sin(aa) * rr, this.safe.y + this.r + 6, this.safe.y + this.safe.h - this.r - 6);
      if (dist(x, y, p.x, p.y) > 80) break;
    }
    this.blink = { x, y, t: HOLLOW.teleport.warn };
    this.teleportT = (this.fifty ? HOLLOW.teleport.late : HOLLOW.teleport.every) * (this.enraged ? 0.7 : 1);
    world.audio.play('tele', 0.2);
  }

  // ------------------------------------------------------------ ward

  tickWard(dt, world) {
    if (this.phase < 2 || this.st === 'phase' || this.st === 'stagger') return;
    if (this.wardT > 0) {
      this.wardT -= dt;
      if (this.wardT <= 0) this.wardCd = HOLLOW.ward.every * (this.enraged ? 0.7 : 1);
      return;
    }
    this.wardCd -= dt;
    if (this.wardCd > 0) return;
    this.wardT = HOLLOW.ward.dur;
    world.addText(this.x, this.y - 34, 'WARD', '#c07aff', 6);
    world.particles.ring(this.x, this.y, '#c07aff', 18, 90, 0.45);
    world.audio.play('cast', 0.3);
  }

  // ------------------------------------------------------------ eclipse

  spawnShades(world) {
    this.shades = [];
    const rng = world.rng || this.rng;
    const hp = this.maxHp * HOLLOW.eclipse.shadeHp;
    for (let i = 0; i < HOLLOW.eclipse.shades; i++) {
      this.shades.push({
        a: (i / HOLLOW.eclipse.shades) * TWO_PI + rng.range(0, 0.8),
        x: this.x,
        y: this.y,
        hp,
        maxHp: hp,
        dead: false,
        flash: 0,
        bob: rng.range(0, 6),
      });
    }
  }

  tickShades(dt, world) {
    if (this.phase !== 2) return;
    const p = world.player;
    for (const s of this.shades) {
      if (s.flash > 0) s.flash -= dt;
      if (s.dead) continue;
      s.a += dt * 0.8;
      s.x = this.x + Math.cos(s.a) * 40;
      s.y = this.y + Math.sin(s.a) * 26;
    }

    // The mark clock: a telegraphed pulse at where you stand, not a free hit.
    if (this.eclipsePulse) {
      this.eclipsePulse.t -= dt;
      if (this.eclipsePulse.t <= 0) {
        const q = this.eclipsePulse;
        this.eclipsePulse = null;
        if (p.alive && dist(p.x, p.y, q.x, q.y) <= HOLLOW.eclipse.pulseR + p.r) {
          this.applyMark(world, 1, 'ECLIPSE');
        }
        world.particles.ring(q.x, q.y, '#c07aff', 12, HOLLOW.eclipse.pulseR, 0.3);
      }
      return;
    }

    this.markClock -= dt;
    if (this.markClock > 0) return;
    this.markClock = HOLLOW.eclipse.markEvery * (this.enraged ? 0.7 : 1);
    this.eclipsePulse = { x: p.x, y: p.y, t: HOLLOW.eclipse.pulseWarn };
    world.audio.play('tele', 0.3);
  }

  hurtShade(s, dmg, world) {
    if (s.dead) return;
    s.hp -= dmg;
    s.flash = 0.12;
    if (s.hp > 0) return;
    s.dead = true;
    s.hp = 0;
    world.addText(s.x, s.y - 18, 'LIGHT RESTORED', '#e0c8ff', 6);
    world.particles.ring(s.x, s.y, '#e0c8ff', 14, 80, 0.4);
    world.particles.burst(s.x, s.y, { n: 12, color: '#c8a0ff', speed: 70, life: 0.45, hot: true });
    world.audio.play('crit', -0.1);
  }

  // ------------------------------------------------------------ echoes

  spawnEchoes(world) {
    this.echoes = [];
    const rng = world.rng || this.rng;
    const hp = this.maxHp * HOLLOW.echoes.hp;
    const kinds = HOLLOW.mirrorKits.slice();
    for (let i = 0; i < 2; i++) {
      const kind = kinds.length ? kinds.splice(rng.int(0, kinds.length - 1), 1)[0] : rng.pick(HOLLOW.mirrorKits);
      this.echoes.push({
        kind,
        a: (i / 2) * TWO_PI + rng.range(0, 1),
        dir: rng.chance(0.5) ? 1 : -1,
        x: this.x,
        y: this.y,
        hp,
        maxHp: hp,
        dead: false,
        flash: 0,
        castT: 1.4 + rng.range(0, 0.8),
        cast: null,
      });
    }
  }

  tickEchoes(dt, world) {
    if (this.phase !== 3) return;
    for (const ec of this.echoes) {
      if (ec.flash > 0) ec.flash -= dt;
      if (ec.dead) continue;
      ec.a += dt * 0.55 * ec.dir;
      ec.x = this.x + Math.cos(ec.a) * 46;
      ec.y = this.y + Math.sin(ec.a) * 30;

      if (ec.cast) {
        ec.cast.t -= dt;
        if (ec.cast.t <= 0) this.echoResolve(ec, world);
        continue;
      }
      ec.castT -= dt;
      if (ec.castT <= 0) this.echoBeginCast(ec, world);
    }
  }

  echoBeginCast(ec, world) {
    const p = world.player;
    const rng = world.rng || this.rng;
    ec.castT = HOLLOW.echoes.castEvery + rng.range(0, 0.9);
    ec.cast = {
      type: ec.kind,
      t: HOLLOW.echoes.warn,
      max: HOLLOW.echoes.warn,
      x: p.x,
      y: p.y,
      ang: angleTo(ec.x, ec.y, p.x, p.y),
    };
    if (ec.kind === 'tempest') {
      ec.cast.vert = rng.chance(0.5);
      ec.cast.at = ec.cast.vert ? p.x : p.y;
    }
    world.audio.play('tele', 0.2);
  }

  echoResolve(ec, world) {
    const c = ec.cast;
    ec.cast = null;
    if (!c) return;
    const p = world.player;
    const dmg = HOLLOW.echoes.dmg;

    if (c.type === 'warden') {
      for (let i = 0; i < 8; i++) {
        const aa = (i / 8) * TWO_PI + this.t;
        world.spawnProjectile({
          x: ec.x, y: ec.y, vx: Math.cos(aa) * 80, vy: Math.sin(aa) * 80,
          r: 3, dmg: 6, life: 3.0, color: '#e0c8ff', from: ec, element: 'void',
        });
      }
      world.particles.ring(ec.x, ec.y, '#e0c8ff', 12, 60, 0.35);
    } else if (c.type === 'cinder') {
      if (p.alive && dist(ec.x, ec.y, p.x, p.y) < 80
        && Math.abs(angDiff(c.ang, angleTo(ec.x, ec.y, p.x, p.y))) < 0.9) {
        p.hurt(dmg, ec.x, ec.y, world);
      }
      world.particles.burst(ec.x, ec.y, { n: 12, color: '#ffb070', speed: 75, life: 0.4, hot: true });
    } else if (c.type === 'tempest') {
      const cur = c.vert ? p.x : p.y;
      if (p.alive && Math.abs(cur - c.at) < 12 + p.r) p.hurt(dmg, p.x, p.y, world);
      world.particles.burst(ec.x, ec.y, { n: 10, color: '#fffbe0', speed: 70, life: 0.35, hot: true });
    } else {
      // leviathan: drag, then a small crush
      if (p.alive) {
        const aa = angleTo(p.x, p.y, ec.x, ec.y);
        p.x += Math.cos(aa) * 18;
        p.y += Math.sin(aa) * 18;
        this.clampPlayer(p);
      }
      if (p.alive && dist(ec.x, ec.y, p.x, p.y) < 40 + p.r) p.hurt(dmg, ec.x, ec.y, world);
      world.particles.ring(ec.x, ec.y, '#8fdcff', 12, 46, 0.35);
    }

    world.audio.play('boom', -0.2);
    world.shake = Math.max(world.shake, 5);
  }

  hurtEcho(ec, dmg, world) {
    if (ec.dead) return;
    ec.hp -= dmg;
    ec.flash = 0.12;
    if (ec.hp > 0) return;
    ec.dead = true;
    ec.hp = 0;
    world.addText(ec.x, ec.y - 18, 'ECHO SEVERED', '#ecc8ff', 6);
    world.particles.ring(ec.x, ec.y, '#ecc8ff', 14, 80, 0.4);
    world.particles.burst(ec.x, ec.y, { n: 14, color: ECHO_LOOK[ec.kind].glow, speed: 80, life: 0.5, hot: true });
    world.audio.play('crit', -0.1);
    if (this.echoes.length && this.echoes.every((e) => e.dead)) this.severEchoes(world);
  }

  severEchoes(world) {
    if (this.echoStun > 0) return;
    this.echoStun = HOLLOW.echoes.stagger;
    this.staggerDur = HOLLOW.echoes.stagger;
    this.st = 'stagger';
    this.t = 0;
    this.atk = null;
    world.addText(this.x, this.y - 38, 'THRONE EXPOSED', '#ffffff', 7);
    world.particles.ring(this.x, this.y, '#ffffff', 24, 150, 0.55);
    world.shake = Math.max(world.shake, 12);
    world.audio.play('bossphase', 0.2);
  }

  // ------------------------------------------------------------ floor collapse

  nextSafe() {
    const base = this.baseSafe || this._bounds;
    const k = Math.min(1, (this.collapses + 1) / HOLLOW.collapse.count);
    const w = base.w + (Math.min(HOLLOW.collapse.minW, base.w) - base.w) * k;
    const h = base.h + (Math.min(HOLLOW.collapse.minH, base.h) - base.h) * k;
    return { x: base.x + (base.w - w) / 2, y: base.y + (base.h - h) / 2, w, h };
  }

  tickCollapse(dt, world) {
    if (this.phase !== 4) return;
    if (this.st === 'phase' || this.st === 'stagger') return;

    if (this.collapseWarn > 0) {
      this.collapseWarn -= dt;
      if (this.collapseWarn <= 0) this.applyCollapse(world);
      return;
    }
    if (this.collapses >= HOLLOW.collapse.count) return;

    this.collapseT -= dt;
    if (this.collapseT > 0) return;
    // Never stack a floor collapse on an active Rift Collapse: both demand a
    // specific position, so overlapping them would be unfair.
    if (this.rift) { this.collapseT = 1.0; return; }
    this.collapseT = HOLLOW.collapse.every * (this.enraged ? 0.8 : 1);
    this.collapseWarn = HOLLOW.collapse.warn;
    this.collapseNext = this.nextSafe();
    world.addText(this.x, this.y - 34, 'THE FLOOR GIVES WAY', '#e0c0ff', 6);
    world.audio.play('tele', -0.2);
  }

  applyCollapse(world) {
    if (!this.collapseNext) return;
    this.collapseWarn = 0;
    this.collapses++;
    this.safe = this.collapseNext;
    this.collapseNext = null;

    const p = world.player;
    const c = this.safeCenter();
    if (p && p.alive) {
      const inside = p.x > this.safe.x && p.x < this.safe.x + this.safe.w
        && p.y > this.safe.y && p.y < this.safe.y + this.safe.h;
      if (!inside) {
        p.hurt(HOLLOW.collapse.dmg, c.x, c.y, world);
        world.addText(p.x, p.y - 18, 'FALLING', '#e0c0ff', 5);
      }
      const aa = angleTo(p.x, p.y, c.x, c.y);
      p.vx += Math.cos(aa) * HOLLOW.collapse.knock;
      p.vy += Math.sin(aa) * HOLLOW.collapse.knock;
      this.clampPlayer(p);
    }

    world.particles.ring(c.x, c.y, '#e0c0ff', 26, 190, 0.55);
    world.particles.ring(c.x, c.y, '#5a3a90', 18, 120, 0.45);
    world.particles.burst(c.x, c.y, { n: 18, color: '#8a5ac0', speed: 95, life: 0.6 });
    world.shake = Math.max(world.shake, 14);
    world.hitstop = Math.max(world.hitstop, 0.05);
    world.audio.play('boom', -0.1);
  }

  // ------------------------------------------------------------ rift collapse

  tickRift(dt, world) {
    if (this.phase !== 4) return;
    if (this.st === 'phase' || this.st === 'stagger') return;

    if (this.rift) {
      this.rift.t -= dt;
      if (this.rift.t <= 0) this.resolveRift(world);
      return;
    }

    this.riftT -= dt;
    if (this.riftT > 0) return;
    // Mirror the collapse gate: one position-demanding mechanic at a time.
    if (this.collapseWarn > 0) { this.riftT = 1.0; return; }
    this.riftT = HOLLOW.rift.every * (this.enraged ? 0.8 : 1);

    const p = world.player;
    const rng = world.rng || this.rng;
    let gx = this.safe.x + this.safe.w / 2;
    let gy = this.safe.y + this.safe.h / 2;
    for (let i = 0; i < 4; i++) {
      gx = rng.range(this.safe.x + 40, this.safe.x + this.safe.w - 40);
      gy = rng.range(this.safe.y + 30, this.safe.y + this.safe.h - 30);
      if (dist(gx, gy, p.x, p.y) > 60) break;
    }
    this.rift = { x: gx, y: gy, t: HOLLOW.rift.warn, max: HOLLOW.rift.warn };
    world.addText(this.x, this.y - 34, 'RIFT COLLAPSE', '#e0c0ff', 6);
    world.audio.play('tele', -0.2);
  }

  resolveRift(world) {
    const g = this.rift;
    this.rift = null;
    if (!g) return;
    const p = world.player;

    world.particles.ring(g.x, g.y, '#ffffff', 24, 170, 0.5);
    world.particles.ring(g.x, g.y, '#8a5ac0', 18, 110, 0.45);
    world.particles.burst(g.x, g.y, { n: 18, color: '#e0c0ff', speed: 90, life: 0.55, hot: true });
    world.shake = Math.max(world.shake, 14);
    world.hitstop = Math.max(world.hitstop, 0.06);
    world.audio.play('boom', -0.1);

    if (p && p.alive && dist(p.x, p.y, g.x, g.y) > HOLLOW.rift.safeR + p.r) {
      p.hurt(HOLLOW.rift.dmg, g.x, g.y, world);
      world.addText(p.x, p.y - 18, 'COLLAPSE', '#e0c0ff', 5);
    } else if (p && p.alive) {
      world.addText(p.x, p.y - 18, 'SAFE', '#ffffff', 5);
    }
  }

  // ------------------------------------------------------------ draw

  draw(ctx, time) {
    const ph = this.phaseDef;
    const x = Math.round(this.x);
    const y = Math.round(this.y);

    this.drawArena(ctx, time);
    this.drawTelegraph(ctx, x, y);
    this.drawShades(ctx, time);
    this.drawEchoes(ctx, time);
    this.drawBody(ctx, x, y, time, ph);
    this.drawMarks(ctx, time);
  }

  // ------------------------------------------------------------ draw: arena

  drawArena(ctx, time) {
    const b = this.safe;

    // The outer void ring: a starry, cold band inside the arena walls.
    const inner = this.innerRect();
    ctx.globalAlpha = 0.16;
    pxRect(ctx, b.x, b.y, b.w, HOLLOW.voidBand, '#2a1c48');
    pxRect(ctx, b.x, b.y + b.h - HOLLOW.voidBand, b.w, HOLLOW.voidBand, '#2a1c48');
    pxRect(ctx, b.x, b.y, HOLLOW.voidBand, b.h, '#2a1c48');
    pxRect(ctx, b.x + b.w - HOLLOW.voidBand, b.y, HOLLOW.voidBand, b.h, '#2a1c48');
    ctx.globalAlpha = 0.45;
    for (let i = 0; i < 26; i++) {
      const u = this.vnoise(i * 2 + 1);
      const v = this.vnoise(i * 2 + 2);
      let sx; let sy;
      const side = i % 4;
      if (side === 0) { sx = b.x + u * b.w; sy = b.y + v * HOLLOW.voidBand; }
      else if (side === 1) { sx = b.x + u * b.w; sy = b.y + b.h - v * HOLLOW.voidBand; }
      else if (side === 2) { sx = b.x + v * HOLLOW.voidBand; sy = b.y + u * b.h; }
      else { sx = b.x + b.w - v * HOLLOW.voidBand; sy = b.y + u * b.h; }
      const tw = Math.sin(time * 3 + i) > 0 ? 1 : 0;
      pxRect(ctx, sx, sy, 1, 1 + tw, i % 3 ? '#5a3a90' : '#c8a0ff');
    }
    ctx.globalAlpha = 0.5;
    pxRect(ctx, inner.x - 1, inner.y - 1, inner.w + 2, 1, '#3a2858');
    pxRect(ctx, inner.x - 1, inner.y + inner.h, inner.w + 2, 1, '#3a2858');
    pxRect(ctx, inner.x - 1, inner.y, 1, inner.h, '#3a2858');
    pxRect(ctx, inner.x + inner.w, inner.y, 1, inner.h, '#3a2858');
    ctx.globalAlpha = 1;

    // Void exposure meter, only while it is filling.
    if (this.voidT > 0.15) {
      const k = Math.min(1, this.voidT / HOLLOW.voidSafe);
      ctx.globalAlpha = 0.5 + k * 0.4;
      pxRing(ctx, Math.round(this.x), Math.round(this.y), 30, k > 0.75 ? '#ffffff' : '#8a5ac0');
      ctx.globalAlpha = 1;
    }

    // Blink sigil: where the mirror step lands.
    if (this.blink) {
      const k = 1 - this.blink.t / HOLLOW.teleport.warn;
      ctx.globalAlpha = 0.3 + k * 0.5;
      pxRing(ctx, this.blink.x, this.blink.y, 8 + k * 12, this.phaseDef.glow);
      pxDiamond(ctx, this.blink.x, this.blink.y, 3, 5, this.phaseDef.color);
      pxRect(ctx, this.blink.x - 1, this.blink.y - 1, 2, 2, '#ffffff');
      ctx.globalAlpha = 1;
    }

    // Eclipse: the light ring around the player and the shade lanterns.
    if (this.phase === 2) {
      const p = this.ctxPlayer;
      if (p) {
        const lr = this.lightRadius();
        ctx.globalAlpha = 0.22;
        pxRing(ctx, Math.round(p.x), Math.round(p.y), lr, '#c8a0ff');
        ctx.globalAlpha = 0.12;
        pxRing(ctx, Math.round(p.x), Math.round(p.y), lr - 5, '#8a5ac0');
        ctx.globalAlpha = 1;
      }
      if (this.eclipsePulse) {
        const q = this.eclipsePulse;
        const k = 1 - q.t / HOLLOW.eclipse.pulseWarn;
        ctx.globalAlpha = 0.35 + k * 0.45;
        pxRing(ctx, q.x, q.y, HOLLOW.eclipse.pulseR, k > 0.75 ? '#ffffff' : '#c07aff');
        pxRing(ctx, q.x, q.y, HOLLOW.eclipse.pulseR * (0.4 + k * 0.6), '#8a5ac0');
        ctx.globalAlpha = 1;
      }
    }

    // Collapsing floor band.
    if (this.collapseWarn > 0 && this.collapseNext) {
      const k = 1 - this.collapseWarn / HOLLOW.collapse.warn;
      const nb = this.collapseNext;
      ctx.globalAlpha = 0.12 + k * 0.28;
      pxRect(ctx, b.x, b.y, b.w, nb.y - b.y, '#5a3a90');
      pxRect(ctx, b.x, nb.y + nb.h, b.w, (b.y + b.h) - (nb.y + nb.h), '#5a3a90');
      pxRect(ctx, b.x, nb.y, nb.x - b.x, nb.h, '#5a3a90');
      pxRect(ctx, nb.x + nb.w, nb.y, (b.x + b.w) - (nb.x + nb.w), nb.h, '#5a3a90');
      ctx.globalAlpha = 0.35 + k * 0.5;
      for (let i = 0; i < 22; i++) {
        const u = this.vnoise(i + 40);
        const side = i % 4;
        let sx; let sy;
        if (side === 0) { sx = b.x + u * b.w; sy = b.y + (nb.y - b.y) * (0.3 + 0.6 * k); }
        else if (side === 1) { sx = b.x + u * b.w; sy = nb.y + nb.h + ((b.y + b.h) - (nb.y + nb.h)) * (0.3 + 0.6 * k); }
        else if (side === 2) { sx = b.x + (nb.x - b.x) * (0.3 + 0.6 * k); sy = b.y + u * b.h; }
        else { sx = nb.x + nb.w + ((b.x + b.w) - (nb.x + nb.w)) * (0.3 + 0.6 * k); sy = b.y + u * b.h; }
        pxRect(ctx, sx, sy, 1, 3, i % 2 ? '#e0c0ff' : '#8a5ac0');
      }
      ctx.globalAlpha = 1;
      pxRect(ctx, nb.x, nb.y, nb.w, 1, '#e0c0ff');
      pxRect(ctx, nb.x, nb.y + nb.h - 1, nb.w, 1, '#e0c0ff');
      pxRect(ctx, nb.x, nb.y, 1, nb.h, '#e0c0ff');
      pxRect(ctx, nb.x + nb.w - 1, nb.y, 1, nb.h, '#e0c0ff');
    }

    // Rift Collapse: the safe glyph, closing over 0.9 s.
    if (this.rift) {
      const g = this.rift;
      const k = 1 - g.t / g.max;
      ctx.globalAlpha = 0.3 + k * 0.5;
      pxRing(ctx, g.x, g.y, HOLLOW.rift.safeR, k > 0.8 ? '#ffffff' : '#e0c0ff');
      pxRing(ctx, g.x, g.y, HOLLOW.rift.safeR - 4, '#8a5ac0');
      ctx.globalAlpha = 0.2 + k * 0.3;
      pxRing(ctx, g.x, g.y, 90 - k * 55, '#5a3a90');
      ctx.globalAlpha = 0.5;
      for (let i = 0; i < 8; i++) {
        const aa = (i / 8) * TWO_PI + time * 0.4;
        pxRect(ctx, g.x + Math.cos(aa) * (HOLLOW.rift.safeR - 2) - 1,
          g.y + Math.sin(aa) * (HOLLOW.rift.safeR - 2) - 1, 2, 2, '#ffffff');
      }
      ctx.globalAlpha = 1;
    }
  }

  // ------------------------------------------------------------ draw: telegraphs

  drawTelegraph(ctx, x, y) {
    if (this.st !== 'wind' || !this.atk) return;
    const k = clamp(this.t / Math.max(0.001, this.atk.wind), 0, 1);
    const a = this.attackDef(this.atk.kind);
    const color = !a.tellColor || a.tellColor === 'glow' ? this.phaseDef.glow : a.tellColor;

    switch (this.atk.kind) {
      case 'mirror_slam': this.drawAimRing(ctx, k, color, a.radius ?? 58); break;
      case 'mirror_lane': this.drawLaneTell(ctx, k, color); break;
      case 'mirror_cone': this.drawFanTell(ctx, x, y, k, color, a.arc ?? 1.8, a.range ?? 100); break;
      case 'mirror_charge': this.drawLineTell(ctx, x, y, k, color, 170, 5); break;
      case 'mirror_pull': this.drawPullTell(ctx, x, y, k, color); break;
      case 'mirror_volley': this.drawCoreTell(ctx, x, y, k, color); break;
      case 'mark_pulse': this.drawMarkTell(ctx, x, y, k, color, a.radius ?? 60); break;
      case 'void_orb': this.drawCoreTell(ctx, x, y, k, '#e0a0ff'); break;
      default: super.drawTelegraph(ctx, x, y); break;
    }
  }

  drawAimRing(ctx, k, color, radius) {
    const t = this.aim;
    if (!t) return;
    const hot = k > 0.75 ? '#ffffff' : color;
    ctx.globalAlpha = 0.2 + k * 0.5;
    pxRing(ctx, t.x, t.y, radius, hot);
    pxRing(ctx, t.x, t.y, radius * (0.35 + k * 0.6), color);
    pxLine(ctx, t.x - radius - 4, t.y, t.x - radius + 3, t.y, 1, color);
    pxLine(ctx, t.x + radius - 3, t.y, t.x + radius + 4, t.y, 1, color);
    pxLine(ctx, t.x, t.y - radius - 4, t.x, t.y - radius + 3, 1, color);
    pxLine(ctx, t.x, t.y + radius - 3, t.x, t.y + radius + 4, 1, color);
    ctx.globalAlpha = 0.5 + k * 0.5;
    pxRect(ctx, t.x - 1, t.y - 1, 2, 2, hot);
    ctx.globalAlpha = 1;
  }

  drawLaneTell(ctx, k, color) {
    const L = this.lane;
    if (!L) return;
    const b = this.safe;
    const half = L.w / 2;
    ctx.globalAlpha = 0.12 + k * 0.28;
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

  drawFanTell(ctx, x, y, k, color, arc, reach, angle = this.atk ? this.atk.ang : 0) {
    const r = reach * (0.35 + k * 0.65);
    const hot = k > 0.75 ? '#ffffff' : color;
    ctx.globalAlpha = 0.2 + k * 0.5;
    for (let i = 0; i <= 8; i++) {
      const aa = angle - arc / 2 + (i / 8) * arc;
      pxLine(ctx, x, y, x + Math.cos(aa) * r, y + Math.sin(aa) * r, i === 4 ? 2 : 1, hot);
    }
    for (let i = 0; i <= 8; i++) {
      const aa = angle - arc / 2 + (i / 8) * arc;
      pxRect(ctx, x + Math.cos(aa) * r - 1, y + Math.sin(aa) * r - 1, 2, 2, hot);
    }
    ctx.globalAlpha = 1;
  }

  drawLineTell(ctx, x, y, k, color, len, width) {
    const hot = k > 0.75 ? '#ffffff' : color;
    ctx.globalAlpha = 0.2 + k * 0.5;
    const ex = x + Math.cos(this.atk.ang) * len;
    const ey = y + Math.sin(this.atk.ang) * len;
    pxLine(ctx, x, y, ex, ey, width, color);
    pxLine(ctx, x, y, ex, ey, 1, hot);
    pxRect(ctx, ex - 2, ey - 2, 4, 4, hot);
    ctx.globalAlpha = 1;
  }

  drawPullTell(ctx, x, y, k, color) {
    ctx.globalAlpha = 0.25 + k * 0.5;
    for (let i = 0; i < 3; i++) {
      const r = 90 - i * 22 - k * 18;
      pxRing(ctx, x, y, Math.max(8, r), color);
      for (let j = 0; j < 6; j++) {
        const aa = (j / 6) * TWO_PI + this.t * 1.3 + i;
        pxRect(ctx, x + Math.cos(aa) * r - 1, y + Math.sin(aa) * r - 1, 2, 1, '#ffffff');
      }
    }
    ctx.globalAlpha = 1;
  }

  drawCoreTell(ctx, x, y, k, color) {
    ctx.globalAlpha = 0.3 + k * 0.6;
    pxCircle(ctx, x, y, 3 + k * 4, color);
    pxCircle(ctx, x, y, 1 + k * 2, '#ffffff');
    pxRing(ctx, x, y, 14 + k * 16, color);
    ctx.globalAlpha = 1;
  }

  drawMarkTell(ctx, x, y, k, color, radius) {
    ctx.globalAlpha = 0.2 + k * 0.5;
    pxRing(ctx, x, y, radius, color);
    pxRing(ctx, x, y, radius * (0.4 + k * 0.6), '#8a5ac0');
    for (let i = 0; i < 6; i++) {
      const aa = (i / 6) * TWO_PI + this.t * 0.8;
      pxRect(ctx, x + Math.cos(aa) * radius - 1, y + Math.sin(aa) * radius - 1, 2, 2, k > 0.7 ? '#ffffff' : color);
    }
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------ draw: shades

  drawShades(ctx, time) {
    if (this.phase !== 2) return;
    for (const s of this.shades) {
      const x = Math.round(s.x);
      const y = Math.round(s.y + Math.sin(time * 3 + s.bob) * 2);
      if (s.dead) {
        ctx.globalAlpha = 0.15;
        pxRing(ctx, x, y, 5, '#8a5ac0');
        ctx.globalAlpha = 1;
        continue;
      }
      // Lantern wraith: a hood, a bright held light, tattered tail.
      pxRect(ctx, x - 4, y - 6, 8, 6, '#1a1230');
      pxRect(ctx, x - 3, y - 5, 6, 4, '#402a70');
      pxRect(ctx, x - 2, y - 4, 4, 2, s.flash > 0 ? '#ffffff' : '#c8a0ff');
      pxCircle(ctx, x, y + 2, 3, '#2a1c38');
      pxCircle(ctx, x, y + 1, 2, s.flash > 0 ? '#ffffff' : '#e0c8ff');
      pxRect(ctx, x - 1, y, 2, 1, '#ffffff');
      for (let i = -1; i <= 1; i++) {
        pxRect(ctx, x + i * 2, y + 5, 1, 3 - Math.abs(i), '#402a70');
      }
      const k = s.hp / s.maxHp;
      for (let i = 0; i < 3; i++) {
        pxRect(ctx, x - 3 + i * 2, y + 9, 1, 1, i < Math.ceil(k * 3) ? '#c8a0ff' : '#2a1c38');
      }
    }
  }

  // ------------------------------------------------------------ draw: echoes

  drawEchoes(ctx, time) {
    if (this.phase !== 3) return;
    for (const ec of this.echoes) {
      const look = ECHO_LOOK[ec.kind] || ECHO_LOOK.warden;
      const x = Math.round(ec.x);
      const y = Math.round(ec.y + Math.sin(time * 3 + ec.a) * 2);
      if (ec.dead) {
        ctx.globalAlpha = 0.15;
        pxRing(ctx, x, y, 6, look.glow);
        ctx.globalAlpha = 1;
        continue;
      }

      // A ghost of an earlier boss: mask, shoulders, a torn hem.
      ctx.globalAlpha = 0.55;
      pxDiamond(ctx, x, y + 5, 5, 7, '#0c0714');
      pxDiamond(ctx, x, y + 4, 4, 6, look.color);
      pxRect(ctx, x - 3, y - 4, 6, 4, '#1a1230');
      pxRect(ctx, x - 2, y - 3, 4, 2, ec.flash > 0 ? '#ffffff' : look.glow);
      pxRect(ctx, x - 1, y - 3, 1, 1, '#ffffff');
      pxRect(ctx, x + 1, y - 3, 1, 1, '#ffffff');
      pxRect(ctx, x - 5, y - 2, 2, 2, look.color);
      pxRect(ctx, x + 3, y - 2, 2, 2, look.color);
      ctx.globalAlpha = 1;

      const k = ec.hp / ec.maxHp;
      for (let i = 0; i < 4; i++) {
        pxRect(ctx, x - 4 + i * 2, y + 10, 1, 1, i < Math.ceil(k * 4) ? look.glow : '#2a1c38');
      }

      if (ec.cast) this.drawEchoTell(ctx, ec, time, look);
    }
  }

  drawEchoTell(ctx, ec, time, look) {
    const c = ec.cast;
    const k = 1 - c.t / c.max;
    const x = Math.round(ec.x);
    const y = Math.round(ec.y);
    const hot = k > 0.75 ? '#ffffff' : look.glow;

    if (c.type === 'warden') {
      ctx.globalAlpha = 0.3 + k * 0.5;
      pxRing(ctx, x, y, 10 + k * 20, hot);
      for (let i = 0; i < 8; i++) {
        const aa = (i / 8) * TWO_PI + time * 1.5;
        pxRect(ctx, x + Math.cos(aa) * (14 + k * 10), y + Math.sin(aa) * (14 + k * 10), 1, 1, hot);
      }
      ctx.globalAlpha = 1;
    } else if (c.type === 'cinder') {
      this.drawFanTell(ctx, x, y, k, hot, 1.8, 80, c.ang);
    } else if (c.type === 'tempest') {
      const b = this.safe;
      ctx.globalAlpha = 0.15 + k * 0.35;
      if (c.vert) pxRect(ctx, c.at - 6, b.y, 12, b.h, hot);
      else pxRect(ctx, b.x, c.at - 6, b.w, 12, hot);
      ctx.globalAlpha = 1;
      if (c.vert) pxRect(ctx, c.at - 3, b.y, 6, b.h, 'rgba(255,251,224,0.25)');
      else pxRect(ctx, b.x, c.at - 3, b.w, 6, 'rgba(255,251,224,0.25)');
    } else {
      ctx.globalAlpha = 0.3 + k * 0.5;
      pxRing(ctx, x, y, 40 - k * 12, hot);
      for (let i = 0; i < 6; i++) {
        const aa = (i / 6) * TWO_PI - time * 1.2;
        pxRect(ctx, x + Math.cos(aa) * (34 - k * 8), y + Math.sin(aa) * (34 - k * 8), 1, 2, hot);
      }
      ctx.globalAlpha = 1;
    }
  }

  // ------------------------------------------------------------ draw: body

  drawBody(ctx, x, y, time, ph) {
    const bob = Math.sin(time * 2 + this.seed) * 2;
    const yy = y + Math.round(bob);

    shadow(ctx, x, y + this.r + 3, 20, 5, 0.5);

    // Throne spires rising behind the shoulders.
    for (const s of [-1, 1]) {
      pxLine(ctx, x + s * 9, yy - 2, x + s * 13, yy - 22, 2, '#1a1230');
      pxLine(ctx, x + s * 9, yy - 2, x + s * 13, yy - 22, 1, ph.color);
      pxRect(ctx, x + s * 13 - 1, yy - 24, 2, 2, ph.glow);
      const sh = Math.round(Math.sin(time * 4 + s) * 2);
      pxRect(ctx, x + s * 14, yy - 28 + sh, 1, 3, ph.glow);
    }

    // Cloak: stacked diamonds with a tattered hem.
    pxDiamond(ctx, x, yy + 9, 9, 12, '#0c0714');
    pxDiamond(ctx, x, yy + 7, 8, 10, ph.color);
    pxDiamond(ctx, x, yy + 4, 6, 8, ph.glow);
    for (let i = -2; i <= 2; i++) {
      const sway = Math.round(Math.sin(time * 3 + i) * 1);
      pxRect(ctx, x + i * 3 + sway, yy + 16 - Math.abs(i), 1, 4 - Math.abs(i),
        i % 2 ? ph.color : '#0c0714');
    }

    // Shoulders, arms, floating hands.
    pxRect(ctx, x - 12, yy - 3, 6, 4, '#1a1230');
    pxRect(ctx, x + 6, yy - 3, 6, 4, '#1a1230');
    pxRect(ctx, x - 12, yy - 2, 3, 2, ph.color);
    pxRect(ctx, x + 9, yy - 2, 3, 2, ph.color);
    const ha = time * 2 + this.seed;
    pxRect(ctx, x - 14 + Math.round(Math.sin(ha) * 2), yy + 3, 2, 2, ph.glow);
    pxRect(ctx, x + 12 + Math.round(Math.cos(ha) * 2), yy + 3, 2, 2, ph.glow);

    // Mask, three eyes, crown.
    pxRect(ctx, x - 5, yy - 10, 10, 7, '#0a0610');
    pxRect(ctx, x - 4, yy - 9, 8, 5, '#241840');
    pxRect(ctx, x - 3, yy - 8, 2, 2, this.enraged ? '#ff9a9a' : '#ffffff');
    pxRect(ctx, x + 1, yy - 8, 2, 2, this.enraged ? '#ff9a9a' : '#ffffff');
    pxRect(ctx, x - 1, yy - 5, 2, 1, ph.glow);
    pxRect(ctx, x - 5, yy - 12, 11, 1, ph.glow);
    pxRect(ctx, x - 4, yy - 15, 1, 3, ph.glow);
    pxRect(ctx, x, yy - 17, 1, 5, '#ffffff');
    pxRect(ctx, x + 4, yy - 15, 1, 3, ph.glow);

    // Void core.
    const pulse = 0.6 + 0.4 * Math.sin(time * 5);
    ctx.globalAlpha = 0.45 + pulse * 0.4;
    pxCircle(ctx, x, yy + 2, 5, ph.color);
    pxCircle(ctx, x, yy + 2, 3, ph.glow);
    pxCircle(ctx, x, yy + 2, 1, '#ffffff');
    ctx.globalAlpha = 1;

    // Orbiting shards.
    for (let i = 0; i < 4; i++) {
      const a = time * 1.2 + i * Math.PI / 2 + this.seed;
      pxDiamond(ctx, x + Math.cos(a) * 16, yy + Math.sin(a) * 10, 2, 3, i % 2 ? ph.color : ph.glow);
    }

    // Ward shell.
    if (this.wardT > 0) {
      ctx.globalAlpha = 0.45 + 0.3 * Math.sin(time * 12);
      pxRing(ctx, x, yy, 26, '#c07aff');
      pxRing(ctx, x, yy, 28, '#6a3a9a');
      ctx.globalAlpha = 1;
    }

    // Enrage halo.
    if (this.enraged) {
      ctx.globalAlpha = 0.4 + 0.25 * Math.sin(time * 9);
      pxRing(ctx, x, yy - 4, 20, '#ffffff');
      ctx.globalAlpha = 1;
    }

    this.drawHitFlash(ctx, x, yy);
    this.drawStaggerMarks(ctx, x, yy);
  }

  // ------------------------------------------------------------ draw: marks

  drawMarks(ctx, time) {
    if (this.markStacks <= 0) return;
    const x = Math.round(this.markAnchor.x);
    const y = Math.round(this.markAnchor.y);
    const warn = this.markFuse <= HOLLOW.marks.warn;
    for (let i = 0; i < this.markStacks; i++) {
      const aa = (i / this.markStacks) * TWO_PI + time * 1.4;
      pxDiamond(ctx, x + Math.cos(aa) * 13, y - 12 + Math.sin(aa) * 9, 1, 2, '#c07aff');
    }
    if (warn) {
      const k = 1 - this.markFuse / HOLLOW.marks.warn;
      ctx.globalAlpha = 0.4 + k * 0.5;
      pxRing(ctx, x, y, 26 - k * 12, k > 0.7 ? '#ffffff' : '#e0a0ff');
      ctx.globalAlpha = 1;
    }
  }
}

// makeBoss('hollow_sovereign', ...) resolves here without bosses.js importing
// this module (the orchestrator imports it once to run this registration).
registerBossImpl('hollow_sovereign', HollowSovereign);
