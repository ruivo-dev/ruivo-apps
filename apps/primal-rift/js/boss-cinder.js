// The Cinder Colossus: the Ember Gate's furnace-golem and the roster's opener.
//
// Fight identity (DESIGN-PROGRESSION.md §1.2):
//   - armor with a back: frontal plates cut damage 40% in FORGE unless the blow
//     comes from behind, from Earth, or while it is staggered;
//   - four floor vents that erupt on a staggered cycle: they hurt the player,
//     but a Colossus baited across one takes 60, staggers 2 s and its plates
//     stay broken for 4 s;
//   - BELLOWS opens the plates and adds Charge; MELTDOWN exposes the core for
//     +50% damage, faster attacks and 2 s fire patches;
//   - a second furnace beat at 50% HP stokes the vents and shortens recovery;
//   - under 10% HP the Overload check: the body is invulnerable while three
//     core nodes ring it. Break all three in 6 s to execute it; fail and the
//     arena burns for 45 while it heals back to 20%.
//
// Determinism: attack choice and every gameplay roll use world.rng. Vent
// timing, node placement and telegraphs are pure functions of state. Visual
// flicker uses render-time sine waves only, never the gameplay RNG.

import { pxCircle, pxRing, pxLine, pxRect, pxDiamond, shadow } from './art.js';
import { clamp, dist, angleTo, angDiff } from './rng.js';
import { Boss, BOSSES, registerBossImpl } from './bosses.js';

const TWO_PI = Math.PI * 2;
const HAMMER_ARC = 1.7;      // cone half-width is HAMMER_ARC / 2
const NODE_RING = 40;        // core nodes orbit at this radius
const NODE_CONE = 0.7;       // how far off a node a blow still connects

export class CinderColossus extends Boss {
  constructor(x, y, depth = 4) {
    super(x, y, depth, BOSSES.cinder_colossus);
    this.staggerDur = 2.0;                 // the design's vent stagger
    this.facing = 0;                      // slowly turns; attacks lock it
    this.armorBreak = 0;                  // seconds of opened plates
    this.plateT = 0;                      // flash timer for a deflected hit
    this.halfDone = false;                // the 50% furnace beat
    this.stoked = false;
    this.overload = null;                 // { t, dur, nodes[] } while casting
    this.overloadDone = false;
    this.patches = [];                    // 2 s fire patches
    this.trailT = 0;
    this.lastAtk = null;

    const mech = BOSSES.cinder_colossus.mechanics;
    this.ventCfg = mech.vents;
    this.ventPoints = mech.vents.points;
    this.overCfg = mech.overload;

    this.ventClock = 0;
    this.ventFx = this.ventPoints.map(() => 0);
    this.ventPlayerCycle = this.ventPoints.map(() => -1);
    this.ventBossCycle = this.ventPoints.map(() => -1);
    this.ventEruptCycle = this.ventPoints.map(() => -1);
  }

  // ------------------------------------------------------------ simulation

  update(dt, world) {
    if (this.dead) return;
    if (this.armorBreak > 0) this.armorBreak -= dt;
    if (this.plateT > 0) this.plateT -= dt;

    if (this.overload) {
      super.update(dt, world);
      if (this.dead) return;
      this.updateOverload(dt, world);
      if (this.dead) return;
      this.updateVents(dt, world);
      this.updatePatches(dt, world);
      return;
    }

    super.update(dt, world);
    if (this.dead) return;

    this.updateFacing(dt, world);
    this.updateVents(dt, world);
    this.updatePatches(dt, world);
    this.updateMilestones(world);

    if (!this.overload && !this.overloadDone && this.phase >= 3 && this.hpK <= 0.10 + 1e-6) {
      this.startOverload(world);
    }
  }

  // The boss turns toward the player at a readable rate, and locks its facing
  // while an attack is winding up or landing. A dash behind the plates during
  // a wind-up therefore lands real back damage.
  updateFacing(dt, world) {
    const p = world.player;
    if (!p) return;
    let target = angleTo(this.x, this.y, p.x, p.y);
    if ((this.st === 'wind' || this.st === 'act') && this.atk && this.atk.ang != null) {
      target = this.atk.ang;
    }
    const diff = angDiff(this.facing, target);
    const turn = 3.4 * dt;
    this.facing += clamp(diff, -turn, turn);
  }

  updateMilestones(world) {
    // The 50% beat: the furnace stokes. It is a real, visible phase change in
    // the middle of BELLOWS: faster vent clock, shorter recovery, brighter roar.
    if (!this.halfDone && this.hpK <= 0.5) {
      this.halfDone = true;
      this.stoked = true;
      const ph = this.phaseDef;
      world.particles.ring(this.x, this.y, ph.glow, 28, 190, 0.7);
      world.particles.burst(this.x, this.y, { n: 24, color: ph.color, speed: 120, life: 0.6, hot: true });
      world.addText(this.x, this.y - 40, 'FURNACE STOKED', ph.glow, 7);
      world.shake = Math.max(world.shake, 12);
      world.hitstop = Math.max(world.hitstop, 0.08);
      world.audio.play('bossphase');
    }
  }

  onPhaseEnter(world) {
    const ph = this.phaseDef;
    world.particles.ring(this.x, this.y, ph.glow, 24, 150, 0.6);
    world.addText(this.x, this.y - 34, `PHASE ${this.phase} · ${ph.name}`, ph.glow, 7);
    world.shake = Math.max(world.shake, 14);
    world.hitstop = Math.max(world.hitstop, 0.12);
    world.audio.play('bossphase');

    if (this.phase === 2) {
      // Plates open: vents come online at a clean clock zero.
      this.ventClock = 0;
      this.ventPlayerCycle.fill(-1);
      this.ventBossCycle.fill(-1);
      this.ventEruptCycle.fill(-1);
      this.speed = (this.data.speed ?? 26) * 1.25;
    } else if (this.phase === 3) {
      this.speed = (this.data.speed ?? 26) * 1.3;
    }
  }

  // ------------------------------------------------------------ attacks

  choose(world, d) {
    const pool = this.phase === 1
      ? ['hammerfall', 'sweep', 'ember_volley', d < 80 ? 'hammerfall' : 'sweep']
      : this.phase === 2
        ? ['hammerfall', 'sweep', 'ember_volley', 'charge', d < 110 ? 'hammerfall' : 'charge']
        : ['hammerfall', 'sweep', 'charge', 'ember_volley', 'hammerfall'];
    // Never the same beat twice: every attack keeps a distinct wind-up.
    let list = pool;
    if (this.lastAtk && pool.length > 1) list = pool.filter((k) => k !== this.lastAtk);
    const kind = (world.rng || this.rng).pick(list.length ? list : pool);
    this.lastAtk = kind;

    const a = this.data.attacks[kind] || {};
    const ph = this.phaseDef;
    const wind = (a.wind ?? 0.7) * (ph.windMul ?? 1) * (this.stoked ? 0.9 : 1);
    const dur = a.act ?? 0.4;
    const recover = (ph.recover ?? a.recover ?? 0.6) * (this.stoked ? 0.85 : 1);
    this.beginAttack(world, kind, wind, dur, recover, angleTo(this.x, this.y, world.player.x, world.player.y));
  }

  runAttack(atk, dt, world, ang) {
    const p = world.player;
    const a = this.data.attacks[atk.kind] || {};
    switch (atk.kind) {
      case 'hammerfall': {
        // A telegraphed cone, not a radial nova: the safe space is behind or
        // to the side, and the plate armor rewards getting there.
        if (!this.did && this.t >= 0.05) {
          this.did = true;
          const reach = a.range ?? 64;
          const d = dist(this.x, this.y, p.x, p.y);
          const da = Math.abs(angDiff(atk.ang, angleTo(this.x, this.y, p.x, p.y)));
          if (p.alive && d <= reach + p.r && da <= HAMMER_ARC / 2) {
            p.hurt(this.attackDmg(a), this.x, this.y, world);
          }
          const ix = this.x + Math.cos(atk.ang) * 30;
          const iy = this.y + Math.sin(atk.ang) * 30;
          world.particles.ring(ix, iy, this.phaseDef.glow, 22, 150, 0.5);
          world.particles.burst(ix, iy, { n: 18, color: '#c9a06a', speed: 100, life: 0.55 });
          world.particles.burst(ix, iy, { n: 8, color: '#ff9a3c', speed: 65, life: 0.45, hot: true });
          world.shake = Math.max(world.shake, 16);
          world.hitstop = Math.max(world.hitstop, 0.07);
          world.audio.play('boom', 0.15);
          if (this.phase >= 3) this.spawnPatch(ix, iy);
        }
        break;
      }
      case 'ember_volley': {
        if (!this.did) {
          this.did = true;
          const n = (a.count ?? 8) + (this.phase >= 3 ? 2 : 0) + (this.stoked ? 1 : 0);
          for (let i = 0; i < n; i++) {
            const aa = (i / n) * TWO_PI + this.t;
            world.spawnProjectile({
              x: this.x, y: this.y,
              vx: Math.cos(aa) * (a.speed ?? 120), vy: Math.sin(aa) * (a.speed ?? 120),
              r: a.projR ?? 4, dmg: this.attackDmg(a), life: a.life ?? 3.4,
              color: this.phaseDef.glow, from: this, element: a.element,
            });
          }
          world.audio.play('cast', -0.2);
        }
        break;
      }
      case 'charge': {
        super.runAttack(atk, dt, world, ang);
        // MELTDOWN drags a fire trail behind the charge.
        if (this.phase >= 3) {
          this.trailT -= dt;
          if (this.trailT <= 0) {
            this.trailT = 0.1;
            this.spawnPatch(this.x, this.y);
          }
        }
        break;
      }
      default:
        super.runAttack(atk, dt, world, ang);
        break;
    }
  }

  // ------------------------------------------------------------ hurt / armor

  hurt(dmg, ang, world, opts = {}) {
    if (this.dead) return;

    if (this.overload) {
      this.hitOverload(dmg, ang, world, opts);
      return;
    }

    let mul = 1;
    if (opts.vent) {
      // Vent punishment is authored: 60, no phase multipliers.
      mul = 1;
    } else {
      // FORGE front plates: 40% off unless from behind, Earth, or staggered.
      if (this.phase === 1 && this.armorBreak <= 0 && this.st !== 'stagger'
        && !opts.ignoreArmor && opts.element !== 'earth' && opts.infuse !== 'earth') {
        const from = ang + Math.PI; // boss -> attacker
        if (Math.cos(from - this.facing) > 0.15) {
          mul *= 0.6;
          if (dmg > 0) {
            this.plateT = 0.18;
            world.addText(this.x, this.y - 26, 'PLATE', '#9aa0b0', 5);
            world.particles.burst(this.x, this.y, {
              n: 5, color: '#9aa0b0', speed: 45, life: 0.25, angle: ang + Math.PI, spread: 0.8,
            });
            world.audio.play('hit', -0.35);
          }
        }
      }
      if (this.armorBreak > 0) mul *= 1.2;      // opened plates take more
      if (this.phase === 3) mul *= 1.5;          // exposed core
    }

    let total = dmg * mul;

    // Overload floor: the 10% check must be reachable, so a lethal blow is
    // clamped to the threshold and the cast begins instead of a kill.
    if (!this.overloadDone && !this.overload) {
      const floor = this.maxHp * this.overCfg.at;
      const extra = (this.statuses.mark ? 1.25 : 1)
        * (this.statuses.soak && opts.element === 'lightning' ? 1.3 : 1);
      if (this.phase >= 3 && this.hp > floor && this.hp - total * extra <= floor) {
        total = (this.hp - floor) / extra;
      }
    }

    super.hurt(total, ang, world, opts);

    if (!this.dead && !this.overloadDone && !this.overload
      && this.phase >= 3 && this.hp <= this.maxHp * this.overCfg.at + 0.01) {
      this.startOverload(world);
    }
  }

  // Called by the vent cycle when an eruption catches the Colossus.
  takeVentHit(world, vx, vy) {
    this.armorBreak = Math.max(this.armorBreak, 4);
    this.hurt(this.ventCfg.bossDmg, angleTo(vx, vy, this.x, this.y), world,
      { element: 'fire', ignoreArmor: true, vent: true });
    if (this.dead) return;
    this.st = 'stagger';
    this.t = 0;
    this.staggerCd = Math.max(this.staggerCd, 2);
    world.addText(this.x, this.y - 30, 'VENT STAGGER', '#ffb070', 7);
    world.shake = Math.max(world.shake, 14);
    world.hitstop = Math.max(world.hitstop, 0.1);
    world.audio.play('crit', -0.15);
  }

  // ------------------------------------------------------------ vents

  ventState(i) {
    const cfg = this.ventCfg;
    const local = (this.ventClock + i * cfg.offset) % cfg.cycle;
    const cycle = Math.floor((this.ventClock + i * cfg.offset) / cfg.cycle);
    const glowStart = cfg.cycle - cfg.glow - cfg.erupt - cfg.fade;
    const eruptStart = glowStart + cfg.glow;
    const fadeStart = eruptStart + cfg.erupt;
    let state = 'dormant';
    if (local >= fadeStart) state = 'fade';
    else if (local >= eruptStart) state = 'erupt';
    else if (local >= glowStart) state = 'glow';
    return { local, cycle, state, x: this.ventPoints[i][0], y: this.ventPoints[i][1] };
  }

  updateVents(dt, world) {
    if (this.phase < 2 && !this.overload) return;
    // Stoked and Overload both speed up the same authored loop, so the
    // rotation stays readable instead of becoming a new pattern.
    const rate = this.overload ? 2 : this.stoked ? 1.18 : 1;
    this.ventClock += dt * rate;

    const cfg = this.ventCfg;
    const p = world.player;
    for (let i = 0; i < this.ventPoints.length; i++) {
      const v = this.ventState(i);

      if (v.state === 'erupt') {
        if (this.ventEruptCycle[i] !== v.cycle) {
          this.ventEruptCycle[i] = v.cycle;
          world.audio.play('boom', -0.3);
        }
        this.ventFx[i] -= dt;
        if (this.ventFx[i] <= 0) {
          this.ventFx[i] = 0.12;
          world.particles.burst(v.x, v.y, {
            n: 4, color: i % 2 ? '#ff9a3c' : '#ffd9a0', speed: 55, life: 0.4, hot: true,
          });
          world.particles.spawn({
            kind: 'spark', x: v.x, y: v.y - 4, vx: 0, vy: -40,
            life: 0.35, color: '#ffd9a0', hot: true,
          });
        }

        if (p && p.alive && this.ventPlayerCycle[i] !== v.cycle
          && dist(v.x, v.y, p.x, p.y) < cfg.radius + p.r * 0.5) {
          this.ventPlayerCycle[i] = v.cycle;
          p.hurt(cfg.dmg, v.x, v.y, world);
          world.addText(p.x, p.y - 18, 'BURN', '#ff9a3c', 5);
          world.particles.burst(p.x, p.y, { n: 8, color: '#ff7a3c', speed: 55, life: 0.35, hot: true });
        }

        if (!this.overload && this.ventBossCycle[i] !== v.cycle
          && dist(v.x, v.y, this.x, this.y) < cfg.radius + this.r * 0.5) {
          this.ventBossCycle[i] = v.cycle;
          this.takeVentHit(world, v.x, v.y);
        }
      }
    }
  }

  // ------------------------------------------------------------ fire patches

  spawnPatch(x, y) {
    if (this.patches.length >= 14) this.patches.shift();
    this.patches.push({ x, y, t: 2.0, max: 2.0 });
  }

  updatePatches(dt, world) {
    const p = world.player;
    for (let i = this.patches.length - 1; i >= 0; i--) {
      const q = this.patches[i];
      q.t -= dt;
      if (q.t <= 0) { this.patches.splice(i, 1); continue; }
      if (p && p.alive && dist(q.x, q.y, p.x, p.y) < 14 + p.r) {
        p.hurt(8, q.x, q.y, world);
      }
    }
  }

  // ------------------------------------------------------------ Overload

  startOverload(world) {
    if (this.overload || this.overloadDone || this.dead) return;
    this.hp = Math.max(this.hp, this.maxHp * this.overCfg.at);
    const nodes = [];
    for (let i = 0; i < this.overCfg.nodes; i++) {
      nodes.push({ ang: this.facing + (i / this.overCfg.nodes) * TWO_PI, hp: this.overCfg.nodeHp, maxHp: this.overCfg.nodeHp, dead: false, flash: 0 });
    }
    this.overload = { t: 0, dur: this.overCfg.duration, nodes };
    this.st = 'overload';
    this.t = 0;
    this.atk = null;
    world.addText(this.x, this.y - 40, 'OVERLOAD', '#fff7b0', 8);
    world.particles.ring(this.x, this.y, '#fff7b0', 28, 170, 0.6);
    world.particles.ring(this.x, this.y, '#ff7a3c', 20, 110, 0.5);
    world.shake = Math.max(world.shake, 14);
    world.hitstop = Math.max(world.hitstop, 0.1);
    world.audio.play('bossphase');
  }

  updateOverload(dt, world) {
    const o = this.overload;
    if (!o) return;
    o.t += dt;
    for (const n of o.nodes) if (n.flash > 0) n.flash -= dt;
    if (o.t >= o.dur) this.failOverload(world);
  }

  hitOverload(dmg, ang, world, opts) {
    const o = this.overload;
    if (!o) return;
    const dir = ang + Math.PI; // boss -> attacker
    let best = null;
    let bestD = Infinity;
    for (const n of o.nodes) {
      if (n.dead) continue;
      const d = Math.abs(angDiff(n.ang, dir));
      if (d < bestD) { bestD = d; best = n; }
    }

    // The body is warded. Only a blow aimed at a node's own face connects,
    // so the player has to circle the ring instead of standing still.
    if (!best || bestD > NODE_CONE) {
      world.addText(this.x, this.y - 30, 'WARDED', '#9aa0b0', 5);
      world.audio.play('hit', -0.4);
      world.particles.burst(this.x, this.y, { n: 4, color: '#9aa0b0', speed: 30, life: 0.25, angle: ang, spread: 1.2 });
      return;
    }

    best.hp -= dmg;
    best.flash = 0.12;
    const nx = this.x + Math.cos(best.ang) * NODE_RING;
    const ny = this.y + Math.sin(best.ang) * NODE_RING;
    world.addText(nx, ny - 10, `${Math.round(dmg)}`, '#ffe66d', 5);
    world.particles.burst(nx, ny, { n: 8, color: '#ffd9a0', speed: 60, life: 0.35, hot: true });
    world.audio.play('hit', -0.1);
    world.hitstop = Math.max(world.hitstop, 0.03);

    if (best.hp <= 0) {
      best.dead = true;
      best.hp = 0;
      world.particles.ring(nx, ny, '#fff7b0', 12, 60, 0.4);
      world.particles.burst(nx, ny, { n: 12, color: '#ffb070', speed: 70, life: 0.45, hot: true });
      world.addText(nx, ny - 12, 'NODE SEVERED', '#fff7b0', 6);
      world.audio.play('crit', -0.1);
      world.shake = Math.max(world.shake, 8);
    }

    if (o.nodes.every((n) => n.dead)) this.executeOverload(world, ang);
  }

  executeOverload(world, ang) {
    this.overload = null;
    this.overloadDone = true;
    world.addText(this.x, this.y - 38, 'CORE PURGED', '#fff7b0', 8);
    world.particles.burst(this.x, this.y, { n: 40, color: '#ffd9a0', speed: 140, life: 0.9, hot: true });
    world.particles.ring(this.x, this.y, '#ffffff', 26, 220, 0.7);
    world.shake = 22;
    world.hitstop = 0.16;
    this.hp = 0;
    this.die(world, ang);
  }

  failOverload(world) {
    this.overload = null;
    this.overloadDone = true;
    this.hp = Math.max(this.hp, this.maxHp * this.overCfg.failHealTo);
    this.st = 'idle';
    this.t = 0;
    this.cd = 1.0;
    world.addText(this.x, this.y - 38, 'OVERLOAD RELEASED', '#ff7a3c', 8);
    world.aoe(this.x, this.y, 340, this.overCfg.failDmg, 'fire', { playerOnly: true });
    world.shake = Math.max(world.shake, 18);
    world.hitstop = Math.max(world.hitstop, 0.1);
    world.audio.play('boom', -0.2);
  }

  // ------------------------------------------------------------ draw

  drawTelegraph(ctx, x, y) {
    if (this.st !== 'wind' || !this.atk) return;
    const k = clamp(this.t / Math.max(0.001, this.atk.wind), 0, 1);
    const a = this.attackData;
    const color = !a.tellColor || a.tellColor === 'glow' ? this.phaseDef.glow : a.tellColor;

    if (this.atk.kind === 'hammerfall') {
      const reach = (a.range ?? 64) * (0.35 + k * 0.65);
      ctx.globalAlpha = 0.22 + k * 0.55;
      const hot = k > 0.75 ? '#ffffff' : color;
      for (let i = 0; i <= 8; i++) {
        const aa = this.atk.ang - HAMMER_ARC / 2 + (i / 8) * HAMMER_ARC;
        pxLine(ctx, x, y, x + Math.cos(aa) * reach, y + Math.sin(aa) * reach, i === 4 ? 2 : 1, hot);
      }
      const steps = 10;
      for (let i = 0; i <= steps; i++) {
        const aa = this.atk.ang - HAMMER_ARC / 2 + (i / steps) * HAMMER_ARC;
        pxRect(ctx, x + Math.cos(aa) * reach - 1, y + Math.sin(aa) * reach - 1, 2, 2, hot);
      }
      ctx.globalAlpha = 1;
      return;
    }

    super.drawTelegraph(ctx, x, y);
  }

  drawVents(ctx, time) {
    const cfg = this.ventCfg;
    for (let i = 0; i < this.ventPoints.length; i++) {
      const vx = this.ventPoints[i][0];
      const vy = this.ventPoints[i][1];

      // The grate is always part of the floor.
      pxRect(ctx, vx - 11, vy - 5, 22, 10, '#1a0f0c');
      pxRect(ctx, vx - 9, vy - 4, 18, 8, '#2a1712');
      pxRect(ctx, vx - 9, vy - 1, 18, 2, '#3a2018');
      for (let k = -8; k <= 8; k += 4) pxRect(ctx, vx + k, vy - 4, 1, 8, '#120a08');

      if (this.phase < 2 && !this.overload) continue;
      const v = this.ventState(i);
      const pulse = 0.5 + 0.5 * Math.sin(time * 9 + i * 1.7);

      if (v.state === 'glow') {
        ctx.globalAlpha = 0.35 + pulse * 0.45;
        pxRing(ctx, vx, vy, cfg.radius * (0.5 + pulse * 0.3), '#ff9a3c');
        pxRect(ctx, vx - 5, vy - 1, 10, 2, '#ff7a3c');
        ctx.globalAlpha = 1;
      } else if (v.state === 'erupt') {
        ctx.globalAlpha = 0.75;
        pxRing(ctx, vx, vy, cfg.radius, '#ffd9a0');
        pxRing(ctx, vx, vy, cfg.radius - 3, '#ff7a3c');
        ctx.globalAlpha = 1;
        // A pixel flame column, tallest at the core.
        for (let h = 0; h < 18; h += 3) {
          const w = Math.max(2, 8 - h / 3 + (Math.sin(time * 18 + h + i) > 0 ? 1 : 0));
          const col = h < 6 ? '#fff7b0' : h < 12 ? '#ffb070' : '#ff5a1f';
          pxRect(ctx, vx - (w >> 1), vy - 3 - h, w, 3, col);
        }
        pxRect(ctx, vx - 1, vy - 5, 2, 3, '#ffffff');
      } else if (v.state === 'fade') {
        ctx.globalAlpha = 0.3;
        pxRing(ctx, vx, vy, cfg.radius - 4, '#ff7a3c');
        ctx.globalAlpha = 1;
      }
    }
  }

  drawPatches(ctx, time) {
    for (const q of this.patches) {
      const k = clamp(q.t / q.max, 0, 1);
      ctx.globalAlpha = 0.25 + 0.55 * k;
      pxRect(ctx, q.x - 8, q.y + 2, 16, 3, '#2a0d08');
      const fl = Math.sin(time * 16 + q.x * 0.3) > 0 ? 1 : 0;
      pxRect(ctx, q.x - 5, q.y - 2 - fl, 4, 6, '#ff5a1f');
      pxRect(ctx, q.x + 1, q.y - 1 + fl, 3, 5, '#ff9a3c');
      pxRect(ctx, q.x - 2, q.y - 5, 2, 4, '#ffd9a0');
      ctx.globalAlpha = 1;
    }
  }

  drawArmor(ctx, x, y) {
    const open = this.phase >= 2 || this.st === 'stagger';
    const broken = this.armorBreak > 0;
    for (let i = -2; i <= 2; i++) {
      if (open && i % 2 === 0) continue;
      const aa = this.facing + i * 0.22;
      const px = x + Math.cos(aa) * 14;
      const py = y + Math.sin(aa) * 14;
      pxRect(ctx, px - 2, py - 3, 4, 6, broken ? '#5a4a44' : '#4a3a3a');
      pxRect(ctx, px - 1, py - 2, 2, 4, broken ? '#8a5a3a' : '#7a5a4a');
      if (broken && i === 0) pxRect(ctx, px, py - 3, 1, 1, '#ffd9a0');
    }
  }

  drawHammer(ctx, x, y) {
    const f = this.face || 1;
    const sx = x + f * 9;
    const sy = y - 5;
    const rest = f > 0 ? 0.7 : Math.PI - 0.7;
    let hAng = rest;
    if (this.atk && this.st === 'wind') {
      const k = clamp(this.t / Math.max(0.001, this.atk.wind), 0, 1);
      const up = -Math.PI / 2 - f * 0.35;
      hAng = rest + angDiff(rest, up) * k;
    } else if (this.atk && this.st === 'act') {
      hAng = this.atk.ang;
    }
    const hx = sx + Math.cos(hAng) * 15;
    const hy = sy + Math.sin(hAng) * 15;
    pxLine(ctx, sx, sy, hx, hy, 2, '#5a3a24');
    pxLine(ctx, sx, sy, hx, hy, 1, '#8a5a34');
    pxRect(ctx, hx - 3, hy - 3, 7, 7, '#3a2a22');
    pxRect(ctx, hx - 2, hy - 2, 5, 5, '#6a5440');
    pxRect(ctx, hx - 1, hy - 1, 3, 3, this.armorBreak > 0 ? '#ffd9a0' : '#8a7050');
  }

  drawOverload(ctx, x, y, time) {
    const o = this.overload;
    if (!o) return;
    const pulse = 0.5 + 0.5 * Math.sin(time * 10);

    ctx.globalAlpha = 0.4 + pulse * 0.4;
    pxRing(ctx, x, y, NODE_RING, '#fff7b0');
    pxRing(ctx, x, y, NODE_RING + 3, '#ff7a3c');
    ctx.globalAlpha = 1;

    // Cast clock: a ring of pips draining over the 6 s.
    const k = clamp(o.t / o.dur, 0, 1);
    for (let i = 0; i < 16; i++) {
      if (i / 16 < k) continue;
      const aa = -Math.PI / 2 + (i / 16) * TWO_PI;
      pxRect(ctx, x + Math.cos(aa) * (NODE_RING + 8) - 1, y + Math.sin(aa) * (NODE_RING + 8) - 1, 2, 2, '#ffd9a0');
    }

    for (const n of o.nodes) {
      const nx = x + Math.cos(n.ang) * NODE_RING;
      const ny = y + Math.sin(n.ang) * NODE_RING;
      ctx.globalAlpha = n.dead ? 0.2 : 0.5;
      pxLine(ctx, x, y, nx, ny, 1, n.dead ? '#5a4a44' : '#ff9a3c');
      ctx.globalAlpha = 1;
      if (n.dead) {
        pxDiamond(ctx, nx, ny, 4, 4, '#3a2a22');
        pxRect(ctx, nx - 1, ny - 1, 2, 2, '#6a5040');
        continue;
      }
      pxDiamond(ctx, nx, ny, 5, 6, '#2a1712');
      pxDiamond(ctx, nx, ny, 4, 5, n.flash > 0 ? '#ffffff' : '#ffb070');
      pxDiamond(ctx, nx, ny, 2, 3, n.flash > 0 ? '#ffffff' : '#ff7a3c');
      pxRect(ctx, nx - 1, ny - 1, 2, 2, '#fff7b0');
      // Three pips for the node's health.
      const pips = Math.ceil((n.hp / n.maxHp) * 3);
      for (let j = 0; j < 3; j++) {
        pxRect(ctx, nx - 3 + j * 2, ny + 8, 1, 1, j < pips ? '#ffe66d' : '#3a2a22');
      }
    }

    if (Math.floor(time * 6) % 2 === 0) {
      pxRect(ctx, x - 2, y - 2, 4, 4, '#ffffff');
    }
  }

  draw(ctx, time) {
    const ph = this.phaseDef;
    const bob = Math.sin(time * 2.4 + this.seed) * 1;
    const x = Math.round(this.x);
    const y = Math.round(this.y + bob);
    const f = this.face || 1;

    shadow(ctx, x, Math.round(this.y) + this.r + 2, 20, 5, 0.5);

    this.drawVents(ctx, time);
    this.drawPatches(ctx, time);
    this.drawTelegraph(ctx, x, y);

    // ---- legs and feet
    pxRect(ctx, x - 9, y + 8, 7, 9, '#160d0a');
    pxRect(ctx, x + 2, y + 8, 7, 9, '#160d0a');
    pxRect(ctx, x - 10, y + 15, 9, 3, '#2a1712');
    pxRect(ctx, x + 1, y + 15, 9, 3, '#2a1712');

    // ---- furnace body
    pxRect(ctx, x - 12, y - 8, 24, 18, '#1a0f0c');
    pxRect(ctx, x - 10, y - 7, 20, 16, '#3a2018');
    pxRect(ctx, x - 8, y - 4, 16, 10, '#140a08');
    const corePulse = 0.6 + 0.4 * Math.sin(time * 7);
    ctx.globalAlpha = 0.55 + corePulse * 0.4;
    pxRect(ctx, x - 6, y - 2, 12, 6, ph.color);
    ctx.globalAlpha = 1;
    for (let i = -5; i <= 5; i += 3) pxRect(ctx, x + i, y - 2, 1, 6, '#1a0f0c');
    pxRect(ctx, x - 4, y, 8, 2, ph.glow);

    // ---- shoulders and head
    pxRect(ctx, x - 14, y - 12, 6, 7, '#2a1712');
    pxRect(ctx, x + 8, y - 12, 6, 7, '#2a1712');
    pxRect(ctx, x - 13, y - 11, 4, 4, '#4a2a1c');
    pxRect(ctx, x + 9, y - 11, 4, 4, '#4a2a1c');
    pxRect(ctx, x - 6, y - 17, 12, 8, '#241410');
    pxRect(ctx, x - 5, y - 16, 10, 6, '#3a2018');
    pxRect(ctx, x - 4, y - 15, 3, 2, ph.glow);
    pxRect(ctx, x + 1, y - 15, 3, 2, ph.glow);
    pxRect(ctx, x - 3, y - 14, 1, 1, '#ffffff');
    pxRect(ctx, x + 2, y - 14, 1, 1, '#ffffff');

    // ---- chimney stacks
    pxRect(ctx, x - 9, y - 23, 4, 7, '#2a1712');
    pxRect(ctx, x + 5, y - 23, 4, 7, '#2a1712');
    const puff = Math.sin(time * 5 + this.seed) > 0 ? 1 : 0;
    pxRect(ctx, x - 8, y - 25 - puff, 2, 2, '#5a3a2a');
    pxRect(ctx, x + 6, y - 24 + puff, 2, 2, '#5a3a2a');

    // ---- plate band and the back weak point
    this.drawArmor(ctx, x, y);
    const bx = x - Math.cos(this.facing) * 12;
    const by = y - Math.sin(this.facing) * 12;
    ctx.globalAlpha = 0.5 + 0.5 * Math.sin(time * 8);
    pxRect(ctx, bx - 2, by - 2, 4, 4, '#ffd9a0');
    pxRect(ctx, bx - 1, by - 1, 2, 2, '#fff7b0');
    ctx.globalAlpha = 1;

    // ---- hammer
    this.drawHammer(ctx, x, y);

    // ---- core exposure and cracks
    const crack = 1 - this.hpK;
    if (this.phase >= 3) {
      pxCircle(ctx, x, y, 6, ph.color);
      pxCircle(ctx, x, y, 3, ph.glow);
      pxCircle(ctx, x, y, 1, '#ffffff');
    }
    ctx.globalAlpha = 0.3 + crack * 0.6;
    pxLine(ctx, x - 4, y + 3, x - 9, y + 8, 1, ph.glow);
    pxLine(ctx, x + 5, y + 1, x + 10, y + 6, 1, ph.glow);
    pxLine(ctx, x - 8, y - 6, x - 12, y - 10, 1, ph.glow);
    ctx.globalAlpha = 1;

    this.drawOverload(ctx, x, y, time);
    this.drawHitFlash(ctx, x, y);
    this.drawStaggerMarks(ctx, x, y);
  }
}

// makeBoss('cinder_colossus', ...) resolves here without bosses.js importing
// this module (the orchestrator imports it once to run this registration).
registerBossImpl('cinder_colossus', CinderColossus);
