// Hit feel: the one place that owns hitstop, shake, flash, slow motion,
// text lanes and the single banner slot.
//
// Two clocks (pixel-game standard): `clock` always advances and drives hit
// flashes and input buffers; `time` advances with the simulation and freezes
// during hitstop. Hitstop skips the world update entirely; it never scales dt
// to zero.

import { sparks, chips, motes } from '../entities/particles.js';

export const FLASH_MAX = 0.05;

function makeText() {
  return {
    kind: 'dmg', target: null, str: '', value: 0, col: '#fff', t: 0, life: 0.9,
    line: 0, x: 0, y: 0, active: false, drift: 0,
  };
}

export class Feel {
  constructor({ particles = null, rng = null, hooks = null } = {}) {
    this.particles = particles;
    this.rng = rng;
    this.hooks = hooks;
    this.hitstop = 0;
    this.shake = 0;
    this.flash = 0;
    this.slowmo = 0;
    this.clock = 0;
    this.time = 0;
    this.texts = [];
    this.textCap = 32;
    this.banner = { word: '', sub: '', t: 0, life: 0, active: false };
    this.shakeOut = { x: 0, y: 0 };
    this.impactFrame = 0;
  }

  get frozen() {
    return this.hitstop > 0;
  }

  timeScale() {
    return this.slowmo > 0 ? 0.3 : 1;
  }

  // Call once per fixed step. Returns false when the world must not update.
  tick(dt) {
    this.clock += dt;
    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - dt);
      this.shake *= Math.exp(-9 * dt);
      this.flash *= Math.exp(-7 * dt);
      if (this.impactFrame > 0) this.impactFrame = Math.max(0, this.impactFrame - dt);
      return false;
    }
    if (this.slowmo > 0) this.slowmo = Math.max(0, this.slowmo - dt);
    this.time += dt;
    this.shake *= Math.exp(-9 * dt);
    this.flash *= Math.exp(-7 * dt);
    if (this.impactFrame > 0) this.impactFrame = Math.max(0, this.impactFrame - dt);
    this.updateTexts(dt);
    if (this.banner.active) {
      this.banner.t += dt;
      if (this.banner.t >= this.banner.life) this.banner.active = false;
    }
    return true;
  }

  request({ hitstop = 0, shake = 0, flash = 0, slowmo = 0 } = {}) {
    if (hitstop > this.hitstop) this.hitstop = hitstop;
    if (shake > this.shake) this.shake = shake;
    const f = Math.min(FLASH_MAX, flash);
    if (f > this.flash) this.flash = f;
    if (slowmo > this.slowmo) this.slowmo = slowmo;
  }

  shakeOffset() {
    const o = this.shakeOut;
    if (this.shake < 0.2) {
      o.x = o.y = 0;
      return o;
    }
    if (this.rng) {
      o.x = Math.round((this.rng.next() * 2 - 1) * this.shake);
      o.y = Math.round((this.rng.next() * 2 - 1) * this.shake * 0.6);
    } else {
      o.x = Math.round((Math.random() * 2 - 1) * this.shake);
      o.y = Math.round((Math.random() * 2 - 1) * this.shake * 0.6);
    }
    return o;
  }

  // KAGAMI 3.0: no full-screen white flash. The impact frame is an edge
  // pulse - warm bars hugging the frame - so the centre of the screen (the
  // fight) keeps its value and the pixel grid never washes out.
  drawFlash(ctx, w, h) {
    if (this.flash < 0.004) return;
    const k = Math.min(FLASH_MAX, this.flash) / FLASH_MAX;
    const band = 2 + Math.round(k * 3);
    ctx.fillStyle = `rgba(255, 214, 160, ${0.5 * k})`;
    ctx.fillRect(0, 0, w, band);
    ctx.fillRect(0, h - band, w, band);
    ctx.fillRect(0, band, band, h - band * 2);
    ctx.fillRect(w - band, band, band, h - band * 2);
    ctx.fillStyle = `rgba(232, 74, 60, ${0.35 * k})`;
    ctx.fillRect(0, band, w, 1);
    ctx.fillRect(0, h - band - 1, w, 1);
  }

  // --- text lanes ---------------------------------------------------------
  // Lanes are measured from the target's top ink and scaled for the 480x270
  // art grid (the skill's 1080p numbers at PX=3 divide by ~3).
  laneY(target, kind, line = 0) {
    const top = target.textTop ?? target.height ?? 20;
    if (kind === 'dmg') return top + 12 + line * 9;
    if (kind === 'word') return top + 26 + line * 8;
    return top + 42;
  }

  freeText() {
    for (let i = 0; i < this.texts.length; i++) if (!this.texts[i].active) return this.texts[i];
    if (this.texts.length < this.textCap) {
      const t = makeText();
      this.texts.push(t);
      return t;
    }
    // Replace the oldest.
    let oldest = this.texts[0];
    for (const t of this.texts) if (t.t / t.life > oldest.t / oldest.life) oldest = t;
    return oldest;
  }

  damageNumber(target, amount, { col = '#ffffff', crit = false } = {}) {
    if (!target) return;
    let stack = 0;
    for (const t of this.texts) {
      if (!t.active || t.kind !== 'dmg' || t.target !== target) continue;
      t.line = Math.min(3, t.line + 1);
      stack = Math.max(stack, t.line);
      if (t.line > 3) t.active = false;
    }
    const e = this.freeText();
    e.kind = 'dmg';
    e.target = target;
    e.value = Math.round(amount);
    e.str = crit ? `${Math.round(amount)}✦` : `${Math.round(amount)}`;
    e.col = crit ? '#ffe6a1' : col;
    e.t = 0;
    e.life = crit ? 1.1 : 0.9;
    e.line = 0;
    e.drift = 0;
    e.active = true;
  }

  word(target, str, col = '#f2f7ff') {
    if (!target) return;
    // One word lane per target: a new word replaces the old.
    for (const t of this.texts) if (t.active && t.kind === 'word' && t.target === target) t.active = false;
    const e = this.freeText();
    e.kind = 'word';
    e.target = target;
    e.str = str;
    e.col = col;
    e.t = 0;
    e.life = 0.8;
    e.line = 0;
    e.drift = 0;
    e.active = true;
  }

  bannerText(word, sub = '') {
    // ONE slot: replaced at once, never crossfaded.
    this.banner.word = word;
    this.banner.sub = sub;
    this.banner.t = 0;
    this.banner.life = 1.3;
    this.banner.active = true;
  }

  updateTexts(dt) {
    for (const t of this.texts) {
      if (!t.active) continue;
      t.t += dt;
      if (t.kind === 'dmg') t.drift = Math.min(12, t.drift + 16 * dt);
      if (t.t >= t.life) t.active = false;
    }
  }

  // --- composed events ----------------------------------------------------
  hit({ target, heavy = false, crit = false, dmg = 0, dirX = 1, dirY = 0, col = '#ffe2a8', word = '' } = {}) {
    const t = target;
    const x = t ? t.x : 0;
    const y = t ? t.y : 0;
    const z = t ? t.z + t.height * 0.55 : 10;
    this.request({
      hitstop: heavy || crit ? 0.1 : 0.055,
      shake: heavy || crit ? 11 : 6,
      flash: crit ? 0.05 : 0,
    });
    const ps = this.particles;
    const rng = this.rng;
    if (ps) {
      ps.spawn('flare', { x, y, z, r1: heavy ? 14 : 10, life: 0.12, col: '#fff6dc' });
      sparks(ps, x, y, z, heavy ? 8 : 4, col, heavy ? 220 : 150, Math.atan2(dirY, dirX), rng);
      chips(ps, x, y, z, heavy ? 10 : 6, t?.chipCol ?? '#c96f8a', Math.sign(dirX - dirY) || 1, rng);
      if (heavy) {
        ps.spawn('ring', { x, y, z: 1, r0: 4, r1: 30, life: 0.3, col, w: 2, flat: 0.5 });
      }
    }
    if (t) this.damageNumber(t, dmg, { crit, col: '#ffe2a8' });
    if (word) this.word(t, word, '#ffe6a1');
    this.hooks?.sfx?.(heavy ? 'heavy-hit' : 'hit');
    return this;
  }

  parry(target, x, y, z = 10) {
    this.request({ hitstop: 0.12, shake: 9, flash: 0.05, slowmo: 0.25 });
    const ps = this.particles;
    const rng = this.rng;
    if (ps) {
      ps.spawn('arc', {
        x, y, z, r1: 30, a0: -1.35, a1: 1.35, th: 0.035, life: 0.45,
        col: '#ffd98a', col2: '#ff9a3c', dir: target ? (target.x >= x ? 1 : -1) : 1,
      });
      for (let i = 0; i < 12; i++) {
        const an = (i / 12) * Math.PI * 2;
        ps.spawn('streak', {
          x: x + Math.cos(an) * 16, y: y + Math.sin(an) * 10, z,
          vx: Math.cos(an) * 140, vy: Math.sin(an) * 140,
          life: 0.22, col: i % 2 ? '#fff6dc' : '#ffd98a', drag: 6, len: 0.12, w: 4,
        });
      }
      sparks(ps, x, y, z, 26, '#fff0b8', 240, null, rng);
      ps.spawn('ring', { x, y, z: 1, r0: 5, r1: 34, life: 0.35, col: '#ffd98a', w: 2, flat: 0.45 });
    }
    this.bannerText('PERFECT PARRY', 'LUSTER REFUNDED');
    this.hooks?.sfx?.('parry');
  }

  perfectDodge(target, x, y, z = 8) {
    this.request({ hitstop: 0.06, slowmo: 0.15, shake: 3 });
    if (this.particles) {
      const rng = this.rng;
      motes(this.particles, x, y, z, 10, '#c9d8ee', 10, 40, null, rng);
      this.particles.spawn('ring', { x, y, z: 1, r0: 4, r1: 22, life: 0.3, col: '#c9d8ee', w: 1, flat: 0.4 });
    }
    this.word(target, 'DODGE', '#c9d8ee');
  }

  kill(target, x, y, z = 10) {
    // A kill is a short beat, not a cutscene: 0.12 s of slow-mo, a burst, a
    // launch. The body flies away from the blow and dissolves.
    this.request({ hitstop: 0.1, shake: 10, flash: 0.05, slowmo: 0.12 });
    if (this.particles) {
      const rng = this.rng;
      motes(this.particles, x, y, z, 26, '#bfe6ff', 16, 60, null, rng);
      motes(this.particles, x, y, z, 12, target?.chipCol ?? '#f4a7b9', 12, 50, null, rng);
      this.particles.spawn('ring', { x, y, z: 1, r0: 6, r1: 40, life: 0.4, col: '#c9d8ee', w: 2, flat: 0.5 });
      this.particles.spawn('puff', { x, y, z, r0: 3, r1: 18, life: 0.35, col: target?.chipCol ?? '#f4a7b9' });
    }
    this.hooks?.sfx?.('kill');
  }

  reset() {
    this.hitstop = 0;
    this.shake = 0;
    this.flash = 0;
    this.slowmo = 0;
    for (const t of this.texts) t.active = false;
    this.banner.active = false;
  }
}
