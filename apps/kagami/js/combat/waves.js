// Waves that lock a room, escalate it and pay it out (KG-039).
//
// A WaveDirector owns the shape of one fight: it spawns wave 1, waits for the
// bodies to fall, spawns wave 2 (with an elite carrying an affix), and finally
// reports the clear. It never touches rewards or doors; the caller does that on
// onClear, which keeps the same director usable in the game and in the lab.

import { pacingFor, bodyBudget, rewardFor, REGION_POOL, AFFIX_TEXT } from '../content/pacing.js';

export const ELITE_AFFIXES = ['warded', 'frenzied', 'mirrorbound', 'explosive'];

export const AFFIX_LABEL = AFFIX_TEXT;

function copySpawn(s) {
  return { type: s.type, at: s.at ? [...s.at] : null, elite: !!s.elite, affix: s.affix || null, layer: s.layer || null };
}

function poolFor(regionId) {
  return REGION_POOL[regionId] || REGION_POOL.shrine;
}

// Content may hand a room its own waves; otherwise the room's spawns are split
// into the region's wave count, and an elite is stamped on the last wave on the
// region's cadence. A room with no spawns at all still gets a fight: the region
// pool fills the budget, so no combat room is ever empty.
export function buildWavePlan(enc = {}, { regionId = 'shrine', rng = null, roomIndex = 0 } = {}) {
  const pacing = pacingFor(regionId);
  const waves = [];
  const density = Math.max(1, Math.round(pacing.density ?? 1));
  const src = [];
  for (const s of enc.spawns || []) {
    src.push(copySpawn(s));
    // KG-045: early rooms field each authored body twice. The copies get an
    // open position from the caller, never the same tile as the original.
    for (let i = 1; i < density; i++) src.push({ ...copySpawn(s), at: null });
  }
  const authored = Array.isArray(enc.waves) && enc.waves.length ? enc.waves : null;

  if (authored) {
    for (const w of authored) {
      const list = Array.isArray(w) ? w : w.spawns || [];
      waves.push(list.map(copySpawn));
    }
  } else if (src.length) {
    const count = Math.min(src.length, Math.max(1, enc.wavesCount ?? pacing.waves));
    for (let i = 0; i < count; i++) waves.push([]);
    // Round-robin keeps the mixed types spread across waves.
    for (let i = 0; i < src.length; i++) waves[i % count].push(src[i]);
  } else {
    const budget = Math.max(2, bodyBudget(pacing, rng, roomIndex));
    const pool = poolFor(regionId);
    const count = Math.max(1, enc.wavesCount ?? pacing.waves);
    for (let i = 0; i < count; i++) waves.push([]);
    for (let i = 0; i < budget; i++) {
      waves[i % count].push({ type: pool[Math.floor((rng ? rng.next() : 0.5) * pool.length) % pool.length], at: null, elite: false, affix: null, layer: null });
    }
  }

  // Elite or mini-boss on the last wave: every eliteEvery room, or always in
  // boss-adjacent rooms. An authored elite always wins.
  const wantsElite = enc.elite || (enc.eliteWave !== false && pacing.eliteEvery > 0 && roomIndex % pacing.eliteEvery === pacing.eliteEvery - 1);
  if (wantsElite && waves.length) {
    const last = waves[waves.length - 1];
    const hasElite = last.some((s) => s.elite);
    if (!hasElite) {
      if (last.length) {
        last[last.length - 1].elite = true;
      } else {
        const pool = poolFor(regionId);
        last.push({ type: pool[Math.floor((rng ? rng.next() : 0.5) * pool.length) % pool.length], at: null, elite: true, affix: null, layer: null });
      }
    }
    for (const s of waves[waves.length - 1]) if (s.elite && !s.affix) {
      s.affix = pacing.affixes[Math.floor((rng ? rng.next() : 0.5) * pacing.affixes.length) % pacing.affixes.length];
    }
  }

  const elite = waves.some((w) => w.some((s) => s.elite));
  return {
    waves: waves.map((spawns, i) => ({
      index: i,
      label: i === waves.length - 1 ? (elite ? 'FINAL WAVE · ELITE' : 'FINAL WAVE') : `WAVE ${i + 1}`,
      spawns,
      elite: spawns.some((s) => s.elite),
    })),
    reward: enc.reward && Object.keys(enc.reward).length ? enc.reward : rewardFor(pacing, elite, rng),
    pacing,
    waveGap: pacing.waveGap,
  };
}

// Make one body an elite: bigger, meaner, and wearing one readable affix.
export function applyAffix(e, affix, { hpMul = 1.5 } = {}) {
  if (!e) return e;
  const a = ELITE_AFFIXES.includes(affix) ? affix : 'warded';
  e.elite = true;
  e.affix = a;
  e.hp = Math.round(e.hp * hpMul);
  e.maxHp = e.hp;
  if (a === 'warded') {
    e.shielded = true;
    e.poise = Math.round((e.maxPoise || 20) * 1.6);
    e.maxPoise = e.poise;
  } else if (a === 'frenzied') {
    e.windMul = 0.72;
    e.speedMul = 1.3;
  } else if (a === 'mirrorbound') {
    e.mirrorbound = true;
  } else if (a === 'explosive') {
    e.explosive = true;
  }
  return e;
}

export class WaveDirector {
  constructor({ plan, spawn, feel = null, onWave = null, onClear = null } = {}) {
    this.plan = plan;
    this.spawn = spawn;
    this.feel = feel;
    this.onWave = onWave;
    this.onClear = onClear;
    this.index = -1;
    this.pending = 0;
    this.started = false;
    this.done = false;
    this.bodies = [];
    this.elapsed = 0;
  }

  get wave() {
    return this.index >= 0 ? this.plan.waves[this.index] : null;
  }

  get waveCount() {
    return this.plan.waves.length;
  }

  start() {
    if (this.started) return this;
    this.started = true;
    this.beginWave(0);
    return this;
  }

  beginWave(i) {
    this.index = i;
    const wave = this.plan.waves[i];
    this.bodies.length = 0;
    if (!wave) {
      this.finish();
      return;
    }
    for (const s of wave.spawns) {
      const body = this.spawn(s, wave);
      if (body) this.bodies.push(body);
    }
    this.onWave?.(wave, i, this);
    if (i > 0) {
      this.feel?.bannerText?.(wave.label, wave.elite ? 'AN AFFIX STIRS' : '');
      this.feel?.hooks?.sfx?.(wave.elite ? 'boss-phase' : 'spot');
    }
  }

  update(dt, aliveCount) {
    if (!this.started || this.done) return;
    this.elapsed += dt;
    if (this.pending > 0) {
      this.pending -= dt;
      if (this.pending <= 0) {
        if (this.index + 1 < this.plan.waves.length) this.beginWave(this.index + 1);
        else this.finish();
      }
      return;
    }
    if (aliveCount > 0) return;
    if (this.index + 1 < this.plan.waves.length) {
      // A short breath between waves: the room tells you it is not done.
      this.pending = this.plan.waveGap ?? 0.8;
      this.feel?.bannerText?.('THE ROOM HOLDS', 'ONE MORE WAVE');
    } else {
      this.finish();
    }
  }

  finish() {
    if (this.done) return;
    this.done = true;
    this.onClear?.(this);
  }
}
