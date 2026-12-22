// Reusable boss framework on top of the enemy FSM.
//
// A boss is phase-driven, not posture-driven: phases change the arena, the
// move list and the rules (a phase can demand a mirror flip before it can be
// hurt). It has telegraphs like any foe, explicit vulnerability windows, and
// a multi-beat defeat sequence that ends in a stage-gate event - never a
// reset. Death of the player is a checkpoint respawn; the boss fight restarts,
// story progress does not.

import { Enemy } from './enemy.js';

export class Boss extends Enemy {
  constructor(def, world = null, opts = {}) {
    super(def, world, opts);
    this.boss = true;
    this.phases = def.phases ?? [];
    this.phase = 0;
    this.phaseState = 'active'; // active | transition | await-flip | defeated
    this.transitionT = 0;
    this.vulnerable = 0;
    this.awaitingFlip = false;
    this.invulnT = 0;
    this.defeated = false;
    this.defeatT = 0;
    this.defeatStage = 0;
    this.patternIndex = 0;
    this.arena = opts.arena ?? world?.arena ?? null;
    this.maxPoise = 1e9;
    this.poise = 1e9;
    this.ignoresSolids = true; // it flies over its own painting
    this.textTop = def.textTop ?? def.height + 6;
    // KG-041: a phase can demand a parry chain instead of a flip.
    this.awaitingParry = false;
    this.parryNeed = 0;
    this.parries = 0;
    this.copiedTags = [];
    this.copiedCapstones = [];
    this.dmgMul = 1;
    this.transformT = 0;
    this.phaseCol = '#c9d8ee';
    this.enterPhase(0, true);
  }

  get phaseDef() {
    return this.phases[this.phase] ?? null;
  }

  get vulnerableNow() {
    return this.vulnerable > 0 && this.phaseState === 'active';
  }

  enterPhase(i, initial = false) {
    if (i >= this.phases.length) return;
    this.phase = i;
    const ph = this.phases[i];
    this.transitionT = initial ? 0 : (ph.transition ?? 1.2);
    this.phaseState = this.transitionT > 0 ? 'transition' : 'active';
    this.invulnT = this.transitionT + 0.35;
    this.vulnerable = 0;
    this.awaitingFlip = false;
    this.awaitingParry = false;
    this.parries = 0;
    this.parryNeed = ph.requiresParry ? (ph.parryCount ?? 2) : 0;
    this.patternIndex = 0;
    this.atk = null;
    this.state = 'chase';
    this.t = 0;
    this.arenaChange(ph);
    if (!initial) {
      // The transformation is the tell: a 1.2 s stagger the player can read,
      // a ring in the new phase's colour, and a brighter floor to fight on.
      this.transformT = this.transitionT || 1.2;
      this.phaseCol = ['#c9d8ee', '#f2c14e', '#e8503a'][i] || '#c9d8ee';
      this.feel?.request({ shake: 10, hitstop: 0.12, flash: 0.05 });
      const ps = this.feel?.particles;
      if (ps) {
        ps.spawn?.('ring', { x: this.x, y: this.y, z: 1, r0: 6, r1: 64, life: 0.6, col: this.phaseCol, w: 2, flat: 0.5 });
        for (let k = 0; k < 14; k++) {
          const an = (k / 14) * Math.PI * 2;
          ps.spawn?.('petal', {
            x: this.x, y: this.y, z: this.height * 0.5,
            vx: Math.cos(an) * 70, vy: Math.sin(an) * 70, vz: 40,
            g: -140, life: 0.7, col: this.phaseCol, col2: '#ffd3dd', size: 2, wob: k, drag: 1,
          });
        }
      }
      // The arena itself gets brighter: a ring of fresh strokes in the phase
      // colour, so the floor change is visible, not implied.
      if (this.arena?.paint) {
        for (let k = 0; k < 10; k++) {
          const an = (k / 10) * Math.PI * 2;
          this.arena.paint(
            this.x + Math.cos(an) * 26, this.y + Math.sin(an) * 26,
            this.x + Math.cos(an) * 40, this.y + Math.sin(an) * 40,
            { w: 4, delay: 0.2, life: 30, col: '#1b1526', edge: this.phaseCol, layer: this.arena.layer },
          );
        }
      }
      this.feel?.bannerText(ph.banner ?? ph.name, ph.sub ?? '');
      this.feel?.hooks?.sfx?.('boss-phase');
      if (ph.requiresFlip) {
        this.awaitingFlip = true;
        this.phaseState = 'await-flip';
      } else if (ph.requiresParry) {
        this.awaitingParry = true;
        this.phaseState = this.transitionT > 0 ? 'transition' : 'await-parry';
      }
    }
    ph.onEnter?.(this);
  }

  arenaChange(ph) {
    const arena = this.arena;
    if (!arena) return;
    if (ph.arena?.clear) arena.clear();
    if (ph.arena?.layer) arena.layer = ph.arena.layer;
    if (ph.arena?.strokes) {
      for (const s of ph.arena.strokes) arena.paint(s[0], s[1], s[2], s[3], s[4] ?? {});
    }
    ph.onArena?.(arena, this);
  }

  pickAttack() {
    const ph = this.phaseDef;
    if (!ph || !ph.attacks.length) return this.def.attacks[0];
    const a = ph.attacks[this.patternIndex % ph.attacks.length];
    this.patternIndex++;
    return a;
  }

  chaseUpdate(dt, player, ad, dx, dy, spot, token) {
    if (!player || player.dead) {
      this.vx *= Math.exp(-8 * dt);
      this.vy *= Math.exp(-8 * dt);
      return;
    }
    this.state = 'chase';
    const l = ad || 1;
    const fx = dx / l;
    const fy = dy / l;
    // Bosses turn fast and keep their preferred spacing.
    this.dirX = fx;
    this.dirY = fy;
    const pref = this.phaseDef?.prefer ?? 48;
    let v = 0;
    if (ad > pref) v = this.def.speed;
    else if (ad < pref * 0.6) v = -this.def.speed * 0.5;
    this.vx += (fx * v - this.vx) * (1 - Math.exp(-6 * dt));
    this.vy += (fy * v - this.vy) * (1 - Math.exp(-6 * dt));

    if (this.cd <= 0 && ad < (this.phaseDef?.range ?? 90)) {
      this.atk = this.pickAttack();
      this.state = 'wind';
      this.t = 0;
      this.glint = false;
      this.chainCount = 0;
      this.windScale = 1;
    }
  }

  stagger() {
    // Bosses have phases instead of posture breaks.
  }

  hurt(dmg, postureDmg, fromX, fromY, o = {}) {
    if (this.defeated) return { landed: false };
    if (this.awaitingParry) {
      this.feel?.word?.(this, 'PARRY THE RING', '#c9d8ee');
      return { landed: false, immune: true };
    }
    if (this.phaseState !== 'active' || this.invulnT > 0) {
      this.feel?.word?.(this, 'IMMUNE', '#8fa3c8');
      return { landed: false, immune: true };
    }
    const exposed = this.vulnerableNow;
    const final = exposed ? dmg * 1.5 : dmg;
    const res = super.hurt(final, 0, fromX, fromY, o);
    if (res && res.landed && exposed) {
      res.crit = true;
      res.word = 'OPENING';
      this.feel?.word?.(this, 'OPENING', '#ffe6a1');
    }
    const next = this.phase + 1;
    if (this.hp > 0 && next < this.phases.length && this.hp <= this.maxHp * (this.phases[next].hpBelow ?? 0)) {
      this.enterPhase(next);
    }
    return res;
  }

  kill() {
    this.startDefeat();
  }

  startDefeat() {
    if (this.defeated) return;
    this.defeated = true;
    this.phaseState = 'defeated';
    this.defeatT = 0;
    this.defeatStage = 0;
    this.invulnT = 999;
    this.hp = 0;
    this.vx = this.vy = 0;
    this.atk = null;
    this.feel?.request({ hitstop: 0.2, shake: 15, flash: 0.12, slowmo: 0.8 });
    this.feel?.bannerText(this.def.name.toUpperCase(), 'THE PAINT DRAINS');
    this.feel?.hooks?.sfx?.('boss-down');
    this.arena?.drain?.();
  }

  defeatUpdate(dt, ctx) {
    this.defeatT += dt;
    this.updateKnockback(dt);
    this.vx *= Math.exp(-4 * dt);
    this.vy *= Math.exp(-4 * dt);
    this.move(dt, ctx.world ?? this.world);
    if (this.defeatStage === 0 && this.defeatT > 0.9) {
      this.defeatStage = 1;
      this.feel?.bannerText('STAGE CLEAR', 'PROGRESS SAVED');
      this.feel?.hooks?.stageClear?.(this.def.id);
      this.feel?.hooks?.checkpoint?.({ boss: this.def.id, defeated: true });
      this.arena?.clear?.();
      this.feel?.request({ shake: 8, flash: 0.08 });
    } else if (this.defeatStage === 1 && this.defeatT > 2.2) {
      this.defeatStage = 2;
      this.z = 0;
      this.feel?.particles?.spawn?.('puff', { x: this.x, y: this.y, z: 6, r0: 4, r1: 22, life: 0.5, col: '#8fa3c8' });
      this.gone = true;
    }
  }

  update(dt, ctx = {}) {
    if (this.invulnT > 0) this.invulnT -= dt;
    if (this.transformT > 0) this.transformT = Math.max(0, this.transformT - dt);
    if (this.arena) this.arena.update(dt);

    if (this.defeated) {
      this.t += dt;
      this.defeatUpdate(dt, ctx);
      return;
    }

    if (this.phaseState === 'transition') {
      this.t += dt;
      this.transitionT -= dt;
      this.vx *= Math.exp(-8 * dt);
      this.vy *= Math.exp(-8 * dt);
      this.updateKnockback(dt);
      this.move(dt, ctx.world ?? this.world);
      if (this.transitionT <= 0) {
        this.phaseState = this.awaitingFlip ? 'await-flip' : this.awaitingParry ? 'await-parry' : 'active';
      }
      return;
    }

    if (this.phaseState === 'await-parry') {
      // It fights at full strength, but the ring must be answered first.
      if (this.vulnerable > 0) this.vulnerable -= dt;
      super.update(dt, ctx);
      return;
    }

    if (this.phaseState === 'await-flip') {
      // Hovering inside the painting: invulnerable until the mirror turns.
      this.t += dt;
      this.vx *= Math.exp(-8 * dt);
      this.vy *= Math.exp(-8 * dt);
      this.updateKnockback(dt);
      this.move(dt, ctx.world ?? this.world);
      const want = this.phaseDef?.flipTo ?? 'reflection';
      if ((ctx.world ?? this.world)?.layer === want) {
        this.awaitingFlip = false;
        this.phaseState = 'active';
        this.vulnerable = this.phaseDef?.flipWindow ?? 6;
        this.feel?.bannerText('THE PAINTING TURNS', 'STRIKE NOW');
        this.feel?.hooks?.sfx?.('boss-expose');
        this.phaseDef?.onFlip?.(this, ctx);
      }
      return;
    }

    if (this.vulnerable > 0) this.vulnerable -= dt;
    super.update(dt, ctx);
  }

  // KG-041: the parry-demanding phase. Every perfect parry answers one ring;
  // when the last one lands the phase opens a real vulnerability window.
  onPlayerParry(player) {
    if (!this.awaitingParry) {
      super.onPlayerParry(player);
      return;
    }
    this.parries++;
    this.feel?.word?.(this, `RING ${this.parries}/${this.parryNeed}`, '#f2c14e');
    this.feel?.hooks?.sfx?.('bell');
    this.feel?.request({ hitstop: 0.05, shake: 4 });
    if (this.parries >= this.parryNeed) {
      this.awaitingParry = false;
      this.phaseState = 'active';
      this.invulnT = 0;
      this.vulnerable = this.phaseDef?.parryWindow ?? 6;
      this.feel?.bannerText('THE RING IS ANSWERED', 'STRIKE NOW');
      this.feel?.hooks?.sfx?.('boss-expose');
      this.phaseDef?.onParryDone?.(this);
    }
  }

  draw(r, art) {
    if (this.gone) return;
    // The body sinks into the painting after the defeat beat instead of
    // standing at the door as a corpse.
    const fade = this.defeated ? Math.max(0, Math.min(1, 1 - (this.defeatT - 1.2) / 0.8)) : 1;
    if (fade <= 0) return;
    const ctx = r.ctx;
    const prevAlpha = ctx.globalAlpha;
    if (fade < 1) ctx.globalAlpha = prevAlpha * fade;
    // Vulnerability ring under the body.
    if (this.vulnerableNow) {
      const s = r.toScreen(this.x, this.y, 0);
      r.ctx.fillStyle = '#ffe6a1';
      for (let i = 0; i < 20; i++) {
        if (i % 2) continue;
        const an = (i / 20) * Math.PI * 2 + this.t;
        r.ctx.fillRect(Math.round(s.x + Math.cos(an) * 18), Math.round(s.y + Math.sin(an) * 9), 2, 1);
      }
    }
    if (this.awaitingFlip) {
      const s = r.toScreen(this.x, this.y, this.z + this.height);
      r.ctx.fillStyle = ((this.t * 10) | 0) % 2 ? '#8fa3c8' : '#c9d8ee';
      r.ctx.fillRect(Math.round(s.x) - 1, Math.round(s.y) - 6, 3, 3);
    }
    if (this.awaitingParry) {
      const s = r.toScreen(this.x, this.y, this.z + this.height);
      const pulse = ((this.t * 8) | 0) % 2;
      r.ctx.fillStyle = pulse ? '#f2c14e' : '#a8752e';
      r.ctx.fillRect(Math.round(s.x) - 4, Math.round(s.y) - 6, 9, 2);
      r.ctx.fillRect(Math.round(s.x) - 3, Math.round(s.y) - 8, 7, 1);
      r.ctx.fillStyle = '#ffe6a1';
      r.ctx.fillRect(Math.round(s.x), Math.round(s.y) - 5, 1, 1);
    }
    // Phase aura: a coloured ring under the body that deepens each act.
    {
      const s = r.toScreen(this.x, this.y, 0);
      const rad = 16 + this.phase * 4;
      r.ctx.fillStyle = this.phaseCol;
      for (let i = 0; i < 20; i++) {
        if ((i + ((this.t * 10) | 0)) % 3) continue;
        const an = (i / 20) * Math.PI * 2;
        r.ctx.fillRect(Math.round(s.x + Math.cos(an) * rad), Math.round(s.y + Math.sin(an) * rad * 0.5), 2, 1);
      }
    }
    // Transformation burst: shards rising out of the old body.
    if (this.transformT > 0) {
      const k = 1 - this.transformT / 1.2;
      const s = r.toScreen(this.x, this.y, this.z);
      r.ctx.fillStyle = this.phaseCol;
      for (let i = 0; i < 10; i++) {
        const an = (i / 10) * Math.PI * 2;
        const rr = 10 + k * 34;
        r.ctx.fillRect(Math.round(s.x + Math.cos(an) * rr), Math.round(s.y - 8 - k * 26 + Math.sin(an) * rr * 0.5), 2, 3);
      }
      if (k < 0.5) {
        r.ctx.fillStyle = '#fff6dc';
        r.ctx.fillRect(Math.round(s.x) - 1, Math.round(s.y) - this.height, 3, 2);
      }
    }
    super.draw(r, art);
    ctx.globalAlpha = prevAlpha;
  }
}
