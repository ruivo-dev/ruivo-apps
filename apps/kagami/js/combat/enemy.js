// Data-driven yokai. One class, three archetypes: every behaviour comes from
// the type's attack list; a new yokai is data only.
//
// FSM: idle -> chase -> wind -> strike -> recover -> chase, plus stagger from
// anywhere and dead. Wind-up is the telegraph: a glint at 60% and a tell sound
// hook. Groups share one attack token so mobs queue instead of syncing.

import { Entity, inCone, damp } from '../entities/entity.js';

export const ENEMY_TYPES = {
  chochin: {
    id: 'chochin',
    name: 'Chochin',
    hp: 38,
    poise: 18,
    speed: 70,
    turn: 0.35,
    range: 26,
    spot: 160,
    radius: 8,
    height: 28,
    bw: 9,
    textTop: 32,
    chipCol: '#ffb45a',
    col: '#b8332f',
    spirit: true,
    fear: 'blossom',
    combo: 1,
    attacks: [
      { id: 'bite', tw: 0.45, th: 0.12, tr: 0.5, reach: 26, dmg: 6, lunge: 90, w: 1 },
    ],
  },
  kasa: {
    id: 'kasa',
    name: 'Kasa',
    hp: 72,
    poise: 34,
    speed: 55,
    turn: 0.5,
    range: 32,
    spot: 180,
    radius: 10,
    height: 30,
    bw: 12,
    textTop: 34,
    chipCol: '#c96f8a',
    col: '#7a1f2b',
    shielded: true,
    fear: 'chain',
    combo: 2,
    attacks: [
      { id: 'spin', tw: 0.55, th: 0.18, tr: 0.55, reach: 30, dmg: 8, lunge: 70, w: 2 },
      { id: 'slam', tw: 0.85, th: 0.2, tr: 0.8, reach: 32, dmg: 12, lunge: 110, heavy: true, w: 1 },
    ],
  },
  sumiNezumi: {
    id: 'sumiNezumi',
    name: 'Sumi-nezumi',
    hp: 46,
    poise: 14,
    speed: 100,
    turn: 0.25,
    range: 24,
    spot: 200,
    radius: 7,
    height: 16,
    bw: 8,
    textTop: 20,
    chipCol: '#8fa3c8',
    col: '#33478f',
    fear: 'ward',
    combo: 1,
    attacks: [
      { id: 'dashBite', tw: 0.35, th: 0.15, tr: 0.45, reach: 28, dmg: 7, lunge: 220, w: 2 },
      { id: 'inkSpit', tw: 0.5, th: 0.1, tr: 0.6, reach: 120, dmg: 5, lunge: 0, ranged: true, w: 1 },
    ],
  },
};

export class Enemy extends Entity {
  constructor(def, world = null, opts = {}) {
    super({
      x: opts.x ?? 0,
      y: opts.y ?? 0,
      radius: def.radius,
      height: def.height,
      bw: def.bw,
      hp: def.hp,
      rng: opts.rng ?? null,
    });
    this.def = def;
    this.world = world;
    this.feel = opts.feel ?? world?.feel ?? null;
    this.rng = opts.rng ?? world?.rng ?? null;
    this.state = 'idle';
    this.t = 0;
    this.maxHp = def.hp;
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
  }

  stagger(seconds = 1.2) {
    if (this.dead) return;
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

    if (this.shielded && !o.guardBreak && !o.heavy) {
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
      word = 'SHIELD BROKEN';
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
    if (this.affix === 'explosive') this.explodeT = 0.45;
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
    const p = this.world?.player;
    if (p && !p.dead && Math.hypot(p.x - this.x, p.y - this.y) < 42) {
      p.hurt(10, this.x, this.y, { heavy: true, src: this });
    }
    this.feel?.request({ shake: 8, hitstop: 0.05 });
    this.feel?.particles?.spawn?.('ring', { x: this.x, y: this.y, z: 1, r0: 4, r1: 30, life: 0.35, col: '#ff8a5c', w: 2, flat: 0.5 });
    this.feel?.hooks?.sfx?.('heavy-hit');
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

    switch (this.state) {
      case 'idle':
      case 'chase':
        this.chaseUpdate(dt, player, ad, dx, dy, spot, ctx.token);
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
  }

  chaseUpdate(dt, player, ad, dx, dy, spot, token) {
    if (!player || player.dead || (!spot && !(this.alert > 0))) {
      this.state = 'idle';
      this.vx = damp(this.vx, 0, 12, dt);
      this.vy = damp(this.vy, 0, 12, dt);
      return;
    }
    this.state = 'chase';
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
    let v = !behind && ad > this.def.range * 0.8 ? this.def.speed : 0;
    if (v && this.slowT > 0) v *= this.slowK;
    if (v && this.speedMul) v *= this.speedMul;
    if (v && this.world && this.world.solidAt) {
      const ahead = 14;
      if (this.world.solidAt(this.x + fx * ahead, this.y + fy * ahead, this.world.layer)) v = 0;
    }
    this.vx = damp(this.vx, fx * v, 10, dt);
    this.vy = damp(this.vy, fy * v, 10, dt);

    if (this.cd <= 0 && !behind && ad < this.def.range && token) {
      this.atk = this.pickAttack();
      this.state = 'wind';
      this.t = 0;
      this.glint = false;
      this.chainCount = 0;
      this.windScale = this.windMul ?? 1;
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
    const tw = this.atk.tw * this.windScale;
    if (this.t > tw * 0.6 && !this.glint) {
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
      ctx.encounter?.fireProjectile?.({
        x: this.x + this.dirX * 10,
        y: this.y + this.dirY * 10,
        z: this.height * 0.6,
        vx: (px - this.x) * 1.2,
        vy: (py - this.y) * 1.2,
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
        player.hurt(a.dmg, this.x, this.y, { src: this, melee: true, heavy: !!a.heavy });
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
      this.cd = this.rng ? this.rng.range(0.5, 1.3) : 0.9;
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
      wind: this.state === 'wind' && this.atk ? Math.min(1, this.t / (this.atk.tw * this.windScale)) : 0,
      glint: this.glint,
      dead: this.dead,
      deathT: this.deathT,
      fallBack: this.fallBack,
      attack: this.atk ? this.atk.id : null,
      stun: this.state === 'stagger',
    };
    art.draw(this.def.id, r.ctx, sx, sy, this, opts);

    // Ground telegraph: the reach line while winding up.
    if (this.state === 'wind' && this.atk) {
      const a = r.toScreen(this.x, this.y, 0);
      const b = r.toScreen(this.x + this.dirX * this.atk.reach, this.y + this.dirY * this.atk.reach, 0);
      const pulse = ((this.t * 20) | 0) % 2;
      r.ctx.fillStyle = pulse ? '#e8503a' : '#7a1f2b';
      for (let i = 1; i <= 7; i++) {
        const u = i / 7;
        r.ctx.fillRect(Math.round(a.x + (b.x - a.x) * u), Math.round(a.y + (b.y - a.y) * u), 2, 1);
      }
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
}
