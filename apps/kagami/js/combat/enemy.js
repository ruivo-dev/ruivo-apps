// Data-driven yokai. One class, eight archetypes: every behaviour comes from
// the type's data - attack list, shields, blinks, splits, shockwaves - so a
// new yokai is data only.
//
// FSM: idle -> chase -> wind -> strike -> recover -> chase, plus stagger from
// anywhere and dead. KAGAMI 3.0 (KG-052/053) telegraph law:
//   * every wind-up is at least 0.4 s (an elite's fast move 0.28 s)
//   * the glint lands at 80% of the wind-up, with a tell sound
//   * the attack's floor shape (arc / line / circle) is drawn while winding
//   * two melee attack tokens (staggered) plus one ranged token: mobs queue
//     instead of syncing, but a crowd still feels like a crowd.

import { Entity, inCone, damp } from '../entities/entity.js';

const GLINT_AT = 0.8;
const BUSY_STATES = new Set(['wind', 'strike', 'recover']);

export const ENEMY_TYPES = {
  // 1. Swarm: tiny, fast, dies in one good hit, comes in numbers.
  sumiNezumi: {
    id: 'sumiNezumi',
    name: 'Sumi-nezumi',
    archetype: 'swarm',
    hp: 26,
    poise: 8,
    speed: 118,
    turn: 0.2,
    range: 24,
    spot: 220,
    radius: 6,
    height: 16,
    bw: 7,
    textTop: 20,
    chipCol: '#8fa3c8',
    col: '#33478f',
    fear: 'ward',
    combo: 1,
    attacks: [
      { id: 'dashBite', tw: 0.42, th: 0.15, tr: 0.4, reach: 28, dmg: 6, lunge: 240, w: 2, shape: 'line' },
      { id: 'inkSpit', tw: 0.5, th: 0.1, tr: 0.5, reach: 120, dmg: 5, lunge: 0, ranged: true, w: 1, shape: 'line' },
    ],
  },

  // 2. Lantern exploder: rushes in, bursts when it dies (or when it reaches you).
  chochin: {
    id: 'chochin',
    name: 'Chochin',
    archetype: 'exploder',
    hp: 34,
    poise: 14,
    speed: 82,
    turn: 0.3,
    range: 26,
    spot: 180,
    radius: 8,
    height: 26,
    bw: 9,
    textTop: 30,
    chipCol: '#ffb45a',
    col: '#b8332f',
    spirit: true,
    fear: 'blossom',
    combo: 1,
    exploder: true,
    explodeRadius: 40,
    explodeDmg: 9,
    attacks: [
      { id: 'bite', tw: 0.45, th: 0.12, tr: 0.45, reach: 26, dmg: 5, lunge: 100, w: 1, shape: 'arc' },
    ],
  },

  // 3. Umbrella shield: wide carapace blocks the front; break it or go round.
  kasa: {
    id: 'kasa',
    name: 'Kasa',
    archetype: 'shield',
    hp: 64,
    poise: 30,
    speed: 58,
    turn: 0.45,
    range: 32,
    spot: 180,
    radius: 10,
    height: 30,
    bw: 12,
    textTop: 34,
    chipCol: '#c96f8a',
    col: '#7a1f2b',
    shielded: true,
    shieldArc: 0.1,
    fear: 'chain',
    combo: 2,
    attacks: [
      { id: 'spin', tw: 0.5, th: 0.18, tr: 0.5, reach: 30, dmg: 7, lunge: 80, w: 2, shape: 'circle', radius: 30 },
      { id: 'slam', tw: 0.8, th: 0.2, tr: 0.7, reach: 32, dmg: 11, lunge: 120, heavy: true, w: 1, shape: 'arc' },
    ],
  },

  // 4. Oni brute: slow, enormous poise, armoured wind-up, a slam you respect.
  oniBrute: {
    id: 'oniBrute',
    name: 'Oni Brute',
    archetype: 'brute',
    hp: 110,
    poise: 54,
    speed: 46,
    turn: 0.6,
    range: 38,
    spot: 200,
    radius: 13,
    height: 38,
    bw: 16,
    textTop: 42,
    chipCol: '#e8503a',
    col: '#5a1a24',
    armored: true,
    fear: 'blossom',
    combo: 2,
    attacks: [
      { id: 'clubSlam', tw: 0.72, th: 0.22, tr: 0.75, reach: 40, dmg: 13, lunge: 90, heavy: true, guardBreak: true, w: 2, shape: 'circle', radius: 34 },
      { id: 'shoulder', tw: 0.46, th: 0.16, tr: 0.5, reach: 30, dmg: 8, lunge: 180, w: 1, shape: 'line' },
    ],
  },

  // 5. Teleport Nue: blinks to a flank, then strikes with a lightning line.
  nue: {
    id: 'nue',
    name: 'Nue',
    archetype: 'teleport',
    hp: 62,
    poise: 22,
    speed: 72,
    turn: 0.25,
    range: 34,
    spot: 230,
    radius: 9,
    height: 28,
    bw: 11,
    textTop: 32,
    chipCol: '#7fd6b2',
    col: '#1c6559',
    teleport: true,
    blinkRange: 96,
    fear: 'flip',
    combo: 1,
    attacks: [
      { id: 'thunderClaw', tw: 0.5, th: 0.14, tr: 0.5, reach: 36, dmg: 8, lunge: 200, w: 2, shape: 'line' },
      { id: 'stormPulse', tw: 0.62, th: 0.16, tr: 0.6, reach: 46, dmg: 6, lunge: 0, ranged: true, w: 1, shape: 'circle', radius: 46 },
    ],
  },

  // 6. Koi ranged: floats at the edge and fires ribbons; keeps its distance.
  koiSpirit: {
    id: 'koiSpirit',
    name: 'Sky Koi',
    archetype: 'ranged',
    hp: 44,
    poise: 14,
    speed: 66,
    turn: 0.3,
    range: 120,
    spot: 260,
    radius: 8,
    height: 22,
    bw: 10,
    textTop: 26,
    chipCol: '#8fa3c8',
    col: '#49708f',
    keepAway: 92,
    spirit: true,
    fear: 'chain',
    combo: 1,
    attacks: [
      { id: 'ribbonShot', tw: 0.55, th: 0.1, tr: 0.55, reach: 140, dmg: 5, lunge: 0, ranged: true, projectileSpeed: 150, w: 2, shape: 'line' },
      { id: 'leapSplash', tw: 0.48, th: 0.16, tr: 0.45, reach: 30, dmg: 7, lunge: 160, w: 1, shape: 'circle', radius: 26 },
    ],
  },

  // 7. Bell monk: rings a shockwave you can parry, and a gong that stuns.
  bellMonk: {
    id: 'bellMonk',
    name: 'Bell Monk',
    archetype: 'shockwave',
    hp: 78,
    poise: 34,
    speed: 52,
    turn: 0.5,
    range: 40,
    spot: 200,
    radius: 11,
    height: 30,
    bw: 13,
    textTop: 34,
    chipCol: '#f2c14e',
    col: '#a8752e',
    fear: 'ward',
    combo: 1,
    attacks: [
      { id: 'tollRing', tw: 0.6, th: 0.14, tr: 0.7, reach: 8, dmg: 7, lunge: 0, w: 2, shape: 'circle', radius: 20, shockwave: { speed: 130, maxR: 96, dmg: 7 } },
      { id: 'gongStun', tw: 0.7, th: 0.18, tr: 0.6, reach: 46, dmg: 2, lunge: 0, w: 1, shape: 'circle', radius: 46, stun: 0.4 },
    ],
  },

  // 8. Paper splitter: a folded sheet that tears into two scraps when cut.
  paperApparition: {
    id: 'paperApparition',
    name: 'Paper Apparition',
    archetype: 'splitter',
    hp: 40,
    poise: 10,
    speed: 88,
    turn: 0.3,
    range: 26,
    spot: 210,
    radius: 8,
    height: 24,
    bw: 9,
    textTop: 28,
    chipCol: '#f2f7ff',
    col: '#c9d8ee',
    spirit: true,
    split: { count: 2, hpMul: 0.35, radiusMul: 0.7 },
    fear: 'blossom',
    combo: 1,
    attacks: [
      { id: 'paperCut', tw: 0.44, th: 0.12, tr: 0.42, reach: 28, dmg: 5, lunge: 200, w: 2, shape: 'arc' },
    ],
  },
};

// A tiny scrap spawned by a splitter. Same silhouette, half the threat.
ENEMY_TYPES.paperScrap = {
  ...ENEMY_TYPES.paperApparition,
  id: 'paperScrap',
  name: 'Paper Scrap',
  hp: 16,
  poise: 4,
  radius: 5,
  height: 16,
  bw: 6,
  textTop: 20,
  split: null,
  attacks: [{ id: 'paperNip', tw: 0.4, th: 0.1, tr: 0.4, reach: 20, dmg: 3, lunge: 180, w: 1, shape: 'arc' }],
};

export class Enemy extends Entity {
  constructor(def, world = null, opts = {}) {
    super({
      x: opts.x ?? 0,
      y: opts.y ?? 0,
      radius: def.radius,
      height: def.height,
      bw: def.bw,
      hp: Math.max(1, Math.round(def.hp * (opts.hpMul ?? 1))),
      rng: opts.rng ?? null,
    });
    this.def = def;
    this.world = world;
    this.feel = opts.feel ?? world?.feel ?? null;
    this.rng = opts.rng ?? world?.rng ?? null;
    this.state = 'idle';
    this.t = 0;
    this.maxHp = this.hp;
    this.poise = def.poise;
    this.maxPoise = def.poise;
    this.chipCol = def.chipCol;
    this.alert = 0;
    this.cd = 0;
    this.turnT = 0;
    this.atk = null;
    this.windScale = 1;
    this.glint = false;
    this.did = false;
    this.again = false;
    this.chainCount = 0;
    this.stunT = 0;
    this.shielded = !!def.shielded;
    this.rise = opts.rise ?? 0;
    this.deathT = 0;
    this.fallBack = false;
    this.removed = false;
    this.spawnX = this.x;
    this.spawnY = this.y;
    this.textTop = def.textTop ?? def.height;
    this.hitAt = -99;
    // 2.0: marks, status riders and elite affixes.
    this.mirrorMark = 0;
    this.mirrorMarkBy = null;
    this.slowT = 0;
    this.slowK = 1;
    this.burnT = 0;
    this.burnTick = 0;
    this.elite = false;
    this.affix = null;
    this.lastFormHit = null;
    this.explodeT = 0;
    this.exploded = false;
    this.parryNeed = 0;
    this.parries = 0;
    // 3.0: token slot, split lineage, blink clock.
    this.tokenSlot = -1;
    this.splitChild = !!opts.splitChild;
    this.blinkCd = 1.2;
    this.blinkT = 0;
    this.armored = !!def.armored;
    if (opts.scale) {
      this.radius = Math.max(4, Math.round(this.radius * opts.scale));
      this.height = Math.max(10, Math.round(this.height * opts.scale));
      this.bw = Math.max(4, Math.round(this.bw * opts.scale));
      this.textTop = Math.max(14, Math.round(this.textTop * opts.scale));
    }
    if (this.splitChild) {
      this.shielded = false;
      this.elite = false;
      this.affix = null;
    }
  }

  stagger(seconds = 1.2) {
    if (this.dead) return;
    if (this.armored && this.state === 'wind' && this.t < (this.atk?.tw ?? 0) * 0.55 * this.windScale) return;
    this.state = 'stagger';
    this.t = 0;
    this.stunT = seconds;
    this.poise = this.maxPoise;
    this.atk = null;
    this.vx *= 0.3;
    this.vy *= 0.3;
  }

  pullToward(x, y, dist) {
    const dx = this.x - x;
    const dy = this.y - y;
    const l = Math.hypot(dx, dy);
    if (l > dist) {
      this.x = x + (dx / l) * dist;
      this.y = y + (dy / l) * dist;
    }
  }

  // Return: 'parry' | 'block' | 'dodge' | 'hurt' | 'dead'
  hurt(dmg, postureDmg, fromX, fromY, o = {}) {
    if (this.dead) return { landed: false };
    const fromFront = this.facingDot(fromX, fromY) > (this.def.shieldArc ?? -0.25);
    const fromBack = this.facingDot(fromX, fromY) < -0.25 && this.state !== 'stagger';
    let crit = false;
    let word = '';
    let final = dmg;
    let posture = postureDmg;

    if (!(this.alert > 0)) {
      final *= 1.5;
      word = 'UNAWARE';
    }
    if (this.state === 'stagger') {
      final *= 1.6;
      crit = true;
      word = 'RIPOSTE';
    } else if (fromBack) {
      final *= 2.2;
      posture = 999;
      crit = true;
      word = 'BACKSTAB';
    }

    // Mirrorbound elites punish one-form spam: alternating forms cuts deeper.
    if (this.affix === 'mirrorbound' && o.form) {
      if (this.lastFormHit === o.form) {
        final *= 0.55;
        word = word || 'MIRRORED';
      } else if (this.lastFormHit) {
        final *= 1.3;
        crit = true;
        word = word || 'SHIFTED';
      }
      this.lastFormHit = o.form;
    }

    // A shield is a front answer: heavy/guard-break breaks it, going round it
    // is the other answer.
    if (this.shielded && fromFront && !o.guardBreak && !o.heavy) {
      this.poise -= posture;
      this.hitAt = o.clock ?? 0;
      this.applyKnockback(fromX, fromY, 40);
      if (this.poise <= 0) {
        this.poise = this.maxPoise;
        this.stagger(0.7);
      }
      return { landed: false, blocked: true, word: 'BLOCKED' };
    }
    if (this.shielded && (o.guardBreak || o.heavy)) {
      this.shielded = false;
      word = 'SHELL BROKEN';
      crit = true;
    }

    this.hp -= final;
    this.poise -= posture;
    this.hitAt = o.clock ?? 0;
    // KG-045: hits send bodies flying. Bosses are rooted, everything else is not.
    this.applyKnockback(fromX, fromY, (o.heavy ? 300 : 170) * (this.boss ? 0.25 : 1));
    if (o.launch) {
      this.vz = 150;
      this.z = Math.max(this.z, 1);
      this.stagger(1.1);
    }
    if (this.hp <= 0) {
      this.kill(fromX, fromY);
      return { landed: true, killed: true, crit, word, dmg: final };
    }
    if (this.poise <= 0 && this.state !== 'stagger') {
      this.stagger(1.2);
      this.feel?.word?.(this, 'STAGGERED', '#ffe6a1');
      this.feel?.hooks?.sfx?.('hit-break');
    }
    return { landed: true, crit, word, dmg: final };
  }

  kill(fromX, fromY) {
    if (this.dead) return;
    this.dead = true;
    this.hp = 0;
    this.state = 'dead';
    this.t = 0;
    this.deathT = 0;
    this.atk = null;
    this.applyKnockback(fromX, fromY, this.boss ? 220 : 430);
    // Face down when struck from behind, on the back otherwise.
    this.fallBack = this.facingDot(fromX, fromY) > 0;
    if (this.affix === 'explosive' || this.def.exploder) this.explodeT = 0.45;
    // A splitter tears into scraps instead of leaving nothing.
    const split = this.def.split;
    if (split && !this.splitChild) {
      const enc = this.world?.encounter;
      if (enc?.spawn) {
        for (let i = 0; i < split.count; i++) {
          const an = (i / split.count) * Math.PI * 2;
          const child = enc.spawn(ENEMY_TYPES.paperScrap, this.x + Math.cos(an) * 8, this.y + Math.sin(an) * 8, {
            hpMul: split.hpMul, splitChild: true, scale: split.radiusMul, rise: 0.12,
          });
          if (child) {
            child.alert = 3;
            child.applyKnockback(fromX, fromY, 120);
          }
        }
      }
    }
    // Death burst: the body lets go into its own colour and ink.
    const ps = this.world?.particles ?? this.feel?.particles;
    if (ps) {
      for (let i = 0; i < 8; i++) {
        const an = (i / 8) * Math.PI * 2;
        ps.spawn('petal', {
          x: this.x, y: this.y, z: this.height * 0.5,
          vx: Math.cos(an) * 55, vy: Math.sin(an) * 55, vz: 34,
          g: -120, life: 0.55, col: this.def.col || '#f4a7b9', col2: '#ffd3dd',
          size: 2, wob: i, drag: 1.1,
        });
      }
      ps.spawn('puff', { x: this.x, y: this.y, z: this.height * 0.4, r0: 3, r1: 16, life: 0.3, col: '#1b1526' });
    }
    this.feel?.kill?.(this, this.x, this.y, this.z + this.height * 0.5);
  }

  // A foe that answers a perfect parry (the Mirror Thief counts them).
  onPlayerParry(player) {
    if (this.parryNeed <= 0) return;
    this.parries++;
    this.feel?.word?.(this, `PARRY ${this.parries}/${this.parryNeed}`, '#c9d8ee');
    if (this.parries >= this.parryNeed) this.onParryDemandMet?.();
  }

  explode() {
    if (this.exploded) return;
    this.exploded = true;
    const radius = this.def.explodeRadius ?? 42;
    const p = this.world?.player;
    if (p && !p.dead && Math.hypot(p.x - this.x, p.y - this.y) < radius) {
      p.hurt(this.def.explodeDmg ?? 10, this.x, this.y, { heavy: true, src: this });
    }
    this.feel?.request({ shake: 8, hitstop: 0.05 });
    const ps = this.world?.particles ?? this.feel?.particles;
    ps?.spawn?.('ring', { x: this.x, y: this.y, z: 1, r0: 4, r1: radius, life: 0.35, col: '#ff8a5c', w: 2, flat: 0.5 });
    ps?.spawn?.('flare', { x: this.x, y: this.y, z: this.height * 0.5, r1: 18, life: 0.18, col: '#fff6dc' });
    this.feel?.hooks?.sfx?.('explode');
  }

  update(dt, ctx = {}) {
    this.t += dt;
    const player = ctx.player;
    const world = ctx.world ?? this.world;

    if (this.rise > 0) {
      this.rise -= dt;
      return;
    }
    if (this.dead) {
      this.deathT += dt;
      this.updateKnockback(dt);
      this.vx *= Math.exp(-7 * dt);
      this.vy *= Math.exp(-7 * dt);
      this.move(dt, world);
      if (this.z > 0 || this.vz > 0) this.updateAir(dt);
      if (this.explodeT > 0) {
        this.explodeT -= dt;
        if (this.explodeT <= 0) this.explode();
      }
      return;
    }
    if (this.stunT > 0 && this.state !== 'stagger') this.stunT -= dt;

    // Status riders from memories: ink slows, foxfire burns.
    if (this.slowT > 0) this.slowT = Math.max(0, this.slowT - dt);
    if (this.burnT > 0) {
      this.burnT = Math.max(0, this.burnT - dt);
      this.burnTick += dt;
      if (this.burnTick >= 0.35) {
        this.burnTick = 0;
        this.hp -= 2;
        if (this.hp <= 0) this.kill(this.x + 8, this.y);
        else this.feel?.word?.(this, 'BURN', '#ffb45a');
      }
    }

    const hasPlayer = player && !player.dead;
    const dx = hasPlayer ? player.x - this.x : 0;
    const dy = hasPlayer ? player.y - this.y : 0;
    const ad = Math.hypot(dx, dy);
    const spot = hasPlayer && ad < this.def.spot;
    if (spot && !(this.alert > 0)) {
      this.alert = 3.5;
      this.feel?.word?.(this, '!', '#ffe6a1');
      this.feel?.hooks?.sfx?.('spot');
    } else if (!spot && this.alert > 0) {
      this.alert -= dt;
      if (this.alert <= 0) this.feel?.word?.(this, '?', '#8fa3c8');
    }
    this.cd -= dt;
    if (this.blinkCd > 0) this.blinkCd -= dt;
    if (this.blinkT > 0) this.blinkT -= dt;

    switch (this.state) {
      case 'idle':
      case 'chase':
        this.chaseUpdate(dt, player, ad, dx, dy, spot, ctx);
        break;
      case 'wind':
        this.windUpdate(dt, player, ctx);
        break;
      case 'strike':
        this.strikeUpdate(dt, player, ctx);
        break;
      case 'recover':
        this.recoverUpdate(dt, player, ad, dx, dy);
        break;
      case 'stagger':
        this.vx *= Math.exp(-6 * dt);
        this.vy *= Math.exp(-6 * dt);
        if (this.t >= this.stunT) {
          this.state = 'chase';
          this.cd = 0.5;
        }
        break;
      default:
        break;
    }

    this.updateKnockback(dt);
    if (this.z > 0 || this.vz > 0) {
      if (this.updateAir(dt)) {
        this.feel?.request({ shake: 3 });
        this.stunT = Math.max(this.stunT, 0.4);
      }
    }
    this.move(dt, world);

    // A token is held only while the attack runs; leaving it frees the slot.
    if (this.tokenSlot >= 0 && !BUSY_STATES.has(this.state)) {
      ctx.release?.(this, this.tokenSlot, this.tokenKind);
      this.tokenSlot = -1;
    }
  }

  chaseUpdate(dt, player, ad, dx, dy, spot, ctx) {
    if (!player || player.dead || (!spot && !(this.alert > 0))) {
      this.state = 'idle';
      this.vx = damp(this.vx, 0, 12, dt);
      this.vy = damp(this.vy, 0, 12, dt);
      return;
    }
    this.state = 'chase';
    // Teleport zoner: when it is far, it is simply elsewhere.
    if (this.def.teleport && this.blinkCd <= 0 && ad > this.def.range * 1.5 && this.blinkT <= 0) {
      this.blinkCd = 2.4;
      this.blinkT = 0.18;
      const an = Math.atan2(dy, dx) + (this.rng ? (this.rng.next() - 0.5) * 1.6 : 0);
      const bx = player.x + Math.cos(an) * (this.def.blinkRange ?? 96);
      const by = player.y + Math.sin(an) * (this.def.blinkRange ?? 96);
      const ps = this.world?.particles ?? this.feel?.particles;
      ps?.spawn?.('puff', { x: this.x, y: this.y, z: this.height * 0.5, r0: 3, r1: 12, life: 0.25, col: '#7fd6b2' });
      this.x = bx;
      this.y = by;
      ps?.spawn?.('puff', { x: this.x, y: this.y, z: this.height * 0.5, r0: 3, r1: 12, life: 0.25, col: '#7fd6b2' });
      this.feel?.hooks?.sfx?.('blink');
      this.feel?.word?.(this, 'BLINK', '#7fd6b2');
    }
    const l = ad || 1;
    const fx = dx / l;
    const fy = dy / l;
    const dot = fx * this.dirX + fy * this.dirY;
    const behind = dot < 0.5;
    if (behind) {
      this.turnT += dt;
      if (this.turnT >= this.def.turn) {
        this.dirX = fx;
        this.dirY = fy;
        this.turnT = 0;
        this.cd = Math.max(this.cd, 0.25);
      }
    } else {
      this.turnT = 0;
    }
    let v = 0;
    if (!behind) {
      if (this.def.keepAway) {
        if (ad < this.def.keepAway * 0.7) v = -this.def.speed * 0.6;
        else if (ad > this.def.keepAway) v = this.def.speed;
      } else if (ad > this.def.range * 0.8) {
        v = this.def.speed;
      }
    }
    if (v && this.slowT > 0) v *= this.slowK;
    if (v && this.speedMul) v *= this.speedMul;
    if (v && this.world && this.world.solidAt) {
      const ahead = 14;
      if (this.world.solidAt(this.x + fx * ahead, this.y + fy * ahead, this.world.layer)) v = 0;
    }
    this.vx = damp(this.vx, fx * v, 10, dt);
    this.vy = damp(this.vy, fy * v, 10, dt);

    if (this.cd <= 0 && !behind && ad < this.def.range) {
      const atk = this.pickAttack();
      // Two melee tokens staggered by slot; ranged takes its own single turn.
      const token = ctx.claim
        ? ctx.claim(this, atk.ranged ? 'ranged' : 'melee')
        : (ctx.token ? 0 : -1);
      if (token < 0) return;
      this.tokenSlot = token;
      this.tokenKind = atk.ranged ? 'ranged' : 'melee';
      this.atk = atk;
      this.state = 'wind';
      this.t = 0;
      this.glint = false;
      this.chainCount = 0;
      this.windScale = (this.windMul ?? 1) * (token === 1 ? 1.18 : 1);
      this.faceDir(fx, fy);
    }
  }

  pickAttack() {
    const list = this.def.attacks;
    if (list.length === 1) return list[0];
    let total = 0;
    for (const a of list) total += a.w ?? 1;
    let roll = (this.rng ? this.rng.next() : 0.5) * total;
    for (const a of list) {
      roll -= a.w ?? 1;
      if (roll <= 0) return a;
    }
    return list[0];
  }

  windUpdate(dt, player, ctx) {
    this.vx *= Math.exp(-10 * dt);
    this.vy *= Math.exp(-10 * dt);
    if (!this.atk) {
      this.state = 'chase';
      return;
    }
    const floor = (this.windMul ?? 1) < 1 || this.elite ? 0.28 : 0.4;
    const tw = Math.max(floor, this.atk.tw * this.windScale);
    if (this.t > tw * GLINT_AT && !this.glint) {
      this.glint = true;
      const tipX = this.x + this.dirX * this.atk.reach * 0.7;
      const tipY = this.y + this.dirY * this.atk.reach * 0.7;
      this.feel?.particles?.spawn?.('flare', { x: tipX, y: tipY, z: this.height * 0.7, r1: 8, life: 0.16, col: '#ffe2a8' });
      this.feel?.hooks?.sfx?.('tell');
      this.atk.onGlint?.(this, ctx);
    }
    if (this.t >= tw) {
      this.state = 'strike';
      this.t = 0;
      this.did = false;
      this.strikeFired = false;
      if (this.atk.ranged) {
        this.vx = 0;
        this.vy = 0;
      } else {
        this.vx = this.dirX * this.atk.lunge;
        this.vy = this.dirY * this.atk.lunge;
      }
    }
  }

  strikeUpdate(dt, player, ctx) {
    this.vx *= Math.exp(-6 * dt);
    this.vy *= Math.exp(-6 * dt);
    const a = this.atk;
    if (!a) {
      this.state = 'recover';
      this.t = 0;
      return;
    }
    if (!this.strikeFired) {
      this.strikeFired = true;
      a.onStrike?.(this, ctx);
    }
    if (a.ranged && !this.did) {
      this.did = true;
      const px = player && !player.dead ? player.x : this.x + this.dirX * 40;
      const py = player && !player.dead ? player.y : this.y + this.dirY * 40;
      const dx = px - this.x;
      const dy = py - this.y;
      const l = Math.hypot(dx, dy) || 1;
      const sp = a.projectileSpeed ?? 140;
      ctx.encounter?.fireProjectile?.({
        x: this.x + this.dirX * 10,
        y: this.y + this.dirY * 10,
        z: this.height * 0.6,
        vx: (dx / l) * sp,
        vy: (dy / l) * sp,
        dmg: a.dmg,
        team: 'enemy',
        col: '#1b1526',
        col2: '#8fa3c8',
        life: 2,
        radius: 5,
        owner: this,
      });
      this.feel?.particles?.spawn?.('ring', { x: this.x, y: this.y, z: this.height * 0.6, r0: 2, r1: 10, life: 0.25, col: '#8fa3c8', w: 1, flat: 0.6 });
    } else if (!a.ranged && !this.did && player && !player.dead) {
      if (inCone(this.x, this.y, this.dirX, this.dirY, player.x, player.y, a.reach + player.radius, 0.15)
        && Math.abs(player.z - this.z) < 26) {
        this.did = true;
        player.hurt(a.dmg * (this.dmgMul ?? 1), this.x, this.y, { src: this, melee: true, heavy: !!a.heavy });
      }
    }
    if (a.shockwave && !this.did) {
      this.did = true;
      ctx.encounter?.addShockwave?.({
        x: this.x, y: this.y, speed: a.shockwave.speed, maxR: a.shockwave.maxR,
        dmg: a.shockwave.dmg, owner: this, col: '#f2c14e',
      });
      this.feel?.hooks?.sfx?.('bell');
      this.feel?.request({ shake: 5 });
    }
    if (a.stun && !this.did && player && !player.dead) {
      if ((player.x - this.x) ** 2 + (player.y - this.y) ** 2 < (a.radius ?? a.reach) ** 2) {
        this.did = true;
        const res = player.hurt(a.dmg, this.x, this.y, { src: this, melee: true });
        if (res !== 'parry' && res !== 'dodge') {
          player.state = 'hurt';
          player.t = 0;
          player.hurtHeavy = true;
        }
      }
    }
    if (this.t >= a.th) {
      this.state = 'recover';
      this.t = 0;
      this.again = this.chainCount < this.def.combo - 1 && (this.rng ? this.rng.chance(0.35) : false);
    }
  }

  recoverUpdate(dt, player, ad, dx, dy) {
    this.vx *= Math.exp(-8 * dt);
    this.vy *= Math.exp(-8 * dt);
    if (!this.atk) {
      this.state = 'chase';
      return;
    }
    if (this.again && player && !player.dead && ad < this.def.range * 1.5 && this.t >= this.atk.tr * 0.3) {
      this.again = false;
      this.chainCount++;
      const l = ad || 1;
      this.faceDir(dx / l, dy / l);
      this.atk = this.def.attacks[0];
      this.windScale = 0.7;
      this.state = 'wind';
      this.t = 0;
      this.glint = false;
    } else if (this.t >= this.atk.tr) {
      this.state = 'chase';
      this.cd = this.rng ? this.rng.range(0.4, 1.1) : 0.8;
    }
  }

  draw(r, art) {
    const s = r.toScreen(this.x, this.y, this.z);
    const sx = Math.round(s.x);
    const sy = Math.round(s.y);
    const clock = r.clock ?? 0;

    // Shadow.
    const sh = this.shadowScale();
    r.ctx.fillStyle = 'rgba(11,10,18,0.4)';
    for (let i = -2; i <= 2; i++) {
      const w = Math.round(5 * sh) - Math.abs(i);
      if (w > 0) r.ctx.fillRect(sx - w, sy - 1 + Math.round(i * 0.5), w * 2, 1);
    }

    let alpha = 1;
    if (this.dead && this.deathT > 1.2) {
      alpha = 1 - Math.min(1, (this.deathT - 1.2) / 0.7);
      if (alpha <= 0) return;
    }
    const opts = {
      flip: this.faceSign,
      flash: this.flashK(clock),
      alpha,
      state: this.state,
      t: this.t,
      wind: this.state === 'wind' && this.atk ? Math.min(1, this.t / Math.max(0.28, this.atk.tw * this.windScale)) : 0,
      glint: this.glint,
      dead: this.dead,
      deathT: this.deathT,
      fallBack: this.fallBack,
      attack: this.atk ? this.atk.id : null,
      stun: this.state === 'stagger',
      elite: this.elite,
      archetype: this.def.archetype || null,
      phase: this.phase ?? 0,
    };
    art.draw(this.def.id, r.ctx, sx, sy, this, opts);

    // Ground telegraph: the attack's own shape while winding up.
    if (this.state === 'wind' && this.atk) {
      this.drawTelegraph(r);
    }

    // Glint at the weapon tip.
    if (this.glint && this.state === 'wind') {
      r.ctx.fillStyle = '#fff6dc';
      r.ctx.fillRect(sx - 1, sy - this.height - 2, 3, 3);
    }

    // Tiny posture/hp read-out over the head while engaged (bosses use the HUD bar).
    if (!this.dead && !this.boss && (this.alert > 0 || this.hp < this.maxHp)) {
      const w = 16;
      const yy = sy - this.textTop - 8;
      r.ctx.fillStyle = '#0b0a12';
      r.ctx.fillRect(sx - w / 2 - 1, yy - 1, w + 2, 4);
      r.ctx.fillStyle = '#7a1f2b';
      r.ctx.fillRect(sx - w / 2, yy, w, 2);
      r.ctx.fillStyle = '#e8503a';
      r.ctx.fillRect(sx - w / 2, yy, Math.max(0, Math.round((w * this.hp) / this.maxHp)), 2);
      r.ctx.fillStyle = '#f2c14e';
      r.ctx.fillRect(sx - w / 2, yy + 2, Math.max(0, Math.round((w * this.poise) / this.maxPoise)), 1);
      // Fear marker: what this yokai fears (paper / ink / bell).
      const fear = this.def.fear;
      if (fear) {
        const fc = fear === 'blossom' ? '#f4a7b9' : fear === 'chain' ? '#8fa3c8' : '#f2c14e';
        r.ctx.fillStyle = fc;
        if (fear === 'blossom') r.ctx.fillRect(sx + w / 2 + 2, yy, 3, 2);
        else if (fear === 'chain') r.ctx.fillRect(sx + w / 2 + 3, yy - 1, 2, 2);
        else {
          r.ctx.fillRect(sx + w / 2 + 3, yy - 1, 2, 1);
          r.ctx.fillRect(sx + w / 2 + 3, yy + 1, 2, 1);
        }
      }
    }

    // Mirror mark: a small silver diamond that counts down.
    if (!this.dead && this.mirrorMark > 0) {
      const my = sy - this.textTop - 14;
      r.ctx.fillStyle = '#c9d8ee';
      r.ctx.fillRect(sx - 2, my, 5, 1);
      r.ctx.fillRect(sx - 1, my - 1, 3, 3);
      r.ctx.fillRect(sx - 2, my + 2, 5, 1);
      r.ctx.fillStyle = '#f2f7ff';
      r.ctx.fillRect(sx, my, 1, 1);
      r.ctx.fillStyle = '#33478f';
      r.ctx.fillRect(sx - 1, my + 3, 3, 1);
    }

    // Elite seal: a vermilion stamp under the name.
    if (this.elite && !this.dead) {
      r.ctx.fillStyle = '#7a1f2b';
      r.ctx.fillRect(sx - 6, sy - this.textTop - 18, 13, 7);
      r.ctx.fillStyle = '#e8503a';
      r.ctx.fillRect(sx - 5, sy - this.textTop - 17, 11, 1);
      r.ctx.fillRect(sx - 5, sy - this.textTop - 13, 11, 1);
      r.ctx.fillStyle = '#ffe6a1';
      r.ctx.fillRect(sx - 1, sy - this.textTop - 16, 3, 3);
    }

    if (this.state === 'stagger') {
      const jitter = Math.round(Math.sin(this.t * 40) * 2);
      r.ctx.fillStyle = '#ffe6a1';
      r.ctx.fillRect(sx + jitter - 1, sy - this.textTop - 16, 3, 3);
    }
  }

  // The floor shape is the promise: where the blow will land, drawn in the
  // enemy's own colour while the wind-up runs. Gold early, red at the end.
  drawTelegraph(r) {
    const a = this.atk;
    const tw = Math.max(0.28, a.tw * this.windScale);
    const k = Math.min(1, this.t / tw);
    const hot = k > 0.8;
    const col = hot ? '#ff8f66' : k > 0.45 ? '#ffd98a' : '#f2c14e';
    const ctx = r.ctx;
    const o = r.toScreen(this.x, this.y, 0);
    const shape = a.shape || (a.ranged ? 'line' : 'arc');
    if (shape === 'circle') {
      const rad = a.radius ?? a.reach;
      ctx.fillStyle = col;
      for (let i = 0; i < 28; i++) {
        if (i % 2) continue;
        const an = (i / 28) * Math.PI * 2;
        ctx.fillRect(Math.round(o.x + Math.cos(an) * rad), Math.round(o.y + Math.sin(an) * rad * 0.5), 2, 1);
      }
      if (hot) {
        ctx.fillStyle = 'rgba(255,143,102,0.25)';
        for (let i = -rad; i <= rad; i += 4) {
          const hw = Math.sqrt(Math.max(0, rad * rad - i * i));
          ctx.fillRect(Math.round(o.x + i), Math.round(o.y + hw * 0.5), 2, 1);
          ctx.fillRect(Math.round(o.x + i), Math.round(o.y - hw * 0.5), 2, 1);
        }
      }
      return;
    }
    const base = Math.atan2(this.dirY, this.dirX);
    if (shape === 'line') {
      const b = r.toScreen(this.x + this.dirX * a.reach, this.y + this.dirY * a.reach, 0);
      ctx.fillStyle = col;
      const n = 8;
      for (let i = 1; i <= n; i++) {
        const u = i / n;
        ctx.fillRect(Math.round(o.x + (b.x - o.x) * u), Math.round(o.y + (b.y - o.y) * u), 2, 1);
      }
      return;
    }
    // arc: a fan of ticks at the reach, so the cone is legible from above
    const half = Math.min(Math.PI, ((a.arcDeg ?? 80) * Math.PI) / 180 / 2);
    ctx.fillStyle = col;
    for (let i = 0; i <= 10; i++) {
      const an = base - half + (i / 10) * half * 2;
      for (let rr = 0.45; rr <= 1; rr += 0.28) {
        const x = this.x + Math.cos(an) * a.reach * rr;
        const y = this.y + Math.sin(an) * a.reach * rr;
        const p = r.toScreen(x, y, 0);
        ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
      }
    }
  }
}
