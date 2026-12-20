// KAGAMI · adaptive procedural soundtrack.
//
// One shared scale (hirajoshi) and one instrument palette (koto, shamisen,
// taiko, pad, bell, flute) carry four region motifs. Each region is a tempo,
// a root, a seeded motif and a mix; explore / combat / boss are separate
// layers on the same 16th-note grid, so switching state is a gain crossfade,
// never a restart. Track changes are quantized to the bar and masked with a
// short dip.
//
// The scheduler is a lookahead pump: call update(now) from the game loop (or
// from audio.js's rAF pump) and it schedules everything up to now + LOOKAHEAD
// on the AudioContext clock. It never uses setTimeout, so it is deterministic
// and pausable, and it also runs against an OfflineAudioContext for tests.

import {
  Voice, makeRng, makeSoftClipCurve, midiToFreq, bell, flute, koto, pad, shamisen, shaker, taiko,
} from './synth.js';

// The single scale every region draws from: hirajoshi (0 2 3 7 8).
export const SCALE = [0, 2, 3, 7, 8];

export const MUSIC_STATES = ['explore', 'combat', 'boss'];

export const REGIONS = {
  shrine: {
    label: 'Vermilion Shrine',
    subtitle: 'sakura courtyard · polished mirror hall',
    root: 62, // D4
    bpm: 72,
    seed: 0x51a1,
    padDegrees: [0, 3, 4, 2],
    mix: { koto: 1, shamisen: 0.55, taiko: 0.7, pad: 0.8, bell: 0.7, flute: 0.5 },
  },
  bamboo: {
    label: 'Bamboo Sea of Clouds',
    subtitle: 'wind · floating islands · koi spirits',
    root: 67, // G4
    bpm: 84,
    seed: 0xb2b0,
    padDegrees: [0, 2, 4, 3],
    mix: { koto: 0.9, shamisen: 0.7, taiko: 0.6, pad: 0.7, bell: 0.8, flute: 0.9 },
  },
  inkwell: {
    label: 'Inkwell Depths',
    subtitle: 'black water · paper wards · unfinished drawings',
    root: 58, // Bb3
    bpm: 64,
    seed: 0x1ac0,
    padDegrees: [0, 4, 3, 2],
    mix: { koto: 0.75, shamisen: 0.9, taiko: 0.75, pad: 0.9, bell: 0.5, flute: 0.6 },
  },
  sanctum: {
    label: 'Moonmirror Sanctum',
    subtitle: 'the moon, reflected',
    root: 60, // C4
    bpm: 60,
    seed: 0x5a17,
    padDegrees: [0, 3, 2, 4],
    mix: { koto: 0.9, shamisen: 0.5, taiko: 0.65, pad: 1, bell: 1, flute: 0.7 },
  },
};

// How loud each layer sits in each state. Base is always on.
const STATE_GAINS = {
  explore: { explore: 1, combat: 0, boss: 0 },
  combat: { explore: 0.12, combat: 1, boss: 0 },
  boss: { explore: 0, combat: 0.3, boss: 1 },
};

const RHYTHMS = [
  [0, 3, 6, 10, 12],
  [0, 2, 5, 8, 11, 14],
  [0, 4, 7, 12],
  [0, 2, 6, 9, 12, 14],
  [0, 5, 10, 13],
];

const CONTOURS = [-2, -1, -1, 0, 1, 1, 2];

const LOOKAHEAD = 0.18; // seconds of music scheduled ahead of the clock
const BAR = 16;        // 16th notes per bar
const PHRASE = 64;     // four bars

function clampDegree(d) {
  return d < 0 ? 0 : d > 8 ? 8 : d;
}

export class MusicEngine {
  constructor(kit, destination, opts = {}) {
    this.kit = kit;
    this.ctx = kit.ctx;
    this.offline = !!opts.offline;
    this.out = this.ctx.createGain();
    this.out.gain.value = this.offline ? 1 : 0.0001;
    this.out.connect(destination);

    // Music-bus dynamics: keep stacked boss hits under the ceiling without
    // squashing the quiet explore layers (they sit below the threshold).
    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -8;
    this.compressor.knee.value = 4;
    this.compressor.ratio.value = 5;
    this.compressor.attack.value = 0.003;
    this.compressor.release.value = 0.2;

    // A deterministic ceiling after the compressor, so a stacked boss hit can
    // never push the music bus past 0.92 even before the master limiter.
    this.shaper = this.ctx.createWaveShaper();
    this.shaper.curve = makeSoftClipCurve(0.92, 0.65);
    this.shaper.oversample = 'none';
    this.compressor.connect(this.shaper);
    this.shaper.connect(this.out);

    this.layerGains = {};
    this.targets = { explore: 1, combat: 0, boss: 0 };
    for (const name of ['base', 'explore', 'combat', 'boss']) {
      const g = this.ctx.createGain();
      g.gain.value = name === 'base' ? 1 : this.targets[name] || 0;
      g.connect(this.compressor);
      this.layerGains[name] = g;
    }

    this.playing = false;
    this.track = null;
    this.region = null;
    this.state = 'explore';
    this.step = 0;
    this.barCount = 0;
    this.nextTime = 0;
    this.stepDur = 0.2;
    this.pendingTrack = null;
    this.pendingFade = 1.2;
    this.motifs = null;
  }

  // -- public ---------------------------------------------------------------

  start(trackId, opts = {}) {
    const region = REGIONS[trackId];
    if (!region) return false;
    this.track = trackId;
    this._applyRegion(trackId);
    this.state = MUSIC_STATES.includes(opts.state) ? opts.state : 'explore';
    this.playing = true;
    this.step = 0;
    this.barCount = 0;
    this.nextTime = this.offline ? 0 : this.ctx.currentTime + 0.06;
    this.pendingTrack = null;
    const now = this.offline ? 0 : this.ctx.currentTime;
    this._applyState(this.state, now, 0.01);
    const fade = opts.fade == null ? 1.2 : Math.max(0.01, opts.fade);
    const g = this.out.gain;
    try {
      g.cancelScheduledValues(now);
      if (this.offline) {
        g.setValueAtTime(1, 0);
      } else {
        g.setValueAtTime(0.0001, now);
        g.exponentialRampToValueAtTime(1, now + fade);
      }
    } catch (e) { /* context closed */ }
    return true;
  }

  setTrack(trackId, opts = {}) {
    if (!this.playing) return this.start(trackId, opts);
    if (!REGIONS[trackId] || trackId === this.track) return false;
    this.pendingTrack = trackId;
    this.pendingFade = opts.fade == null ? 1.2 : opts.fade;
    return true;
  }

  setState(state, opts = {}) {
    if (!MUSIC_STATES.includes(state)) return false;
    this.state = state;
    const at = this.offline
      ? this.nextTime
      : (opts.at == null ? this.ctx.currentTime : opts.at);
    this._applyState(state, at, opts.tau == null ? 0.4 : opts.tau);
    return true;
  }

  stop(fade = 1.2) {
    if (!this.playing) return;
    this.playing = false;
    this.pendingTrack = null;
    if (this.offline) {
      try { this.out.gain.setValueAtTime(0, this.nextTime); } catch (e) { /* closed */ }
      return;
    }
    const now = this.ctx.currentTime;
    const g = this.out.gain;
    try {
      g.cancelScheduledValues(now);
      g.setValueAtTime(Math.max(0.0001, g.value), now);
      g.exponentialRampToValueAtTime(0.0001, now + Math.max(0.05, fade));
    } catch (e) { /* closed */ }
  }

  // After the tab was suspended, don't try to catch up on minutes of music.
  resync() {
    if (this.offline || !this.ctx) return;
    this.nextTime = Math.max(this.nextTime, this.ctx.currentTime + 0.06);
  }

  // Schedule every step that starts before `now` (+ lookahead when live).
  update(now = this.ctx.currentTime) {
    if (!this.playing) return 0;
    const horizon = this.offline ? now : now + LOOKAHEAD;
    let scheduled = 0;
    let guard = 96; // bound catch-up after a stall
    while (this.nextTime < horizon && guard-- > 0) {
      if (this.step % BAR === 0 && this.pendingTrack) this._applyTrack(this.nextTime);
      this._schedule(this.step, this.nextTime);
      this.step = (this.step + 1) % PHRASE;
      this.nextTime += this.stepDur;
      scheduled += 1;
    }
    return scheduled;
  }

  info() {
    return {
      track: this.track,
      label: this.region ? this.region.label : null,
      state: this.state,
      playing: this.playing,
      bpm: this.region ? this.region.bpm : 0,
      step: this.step,
      pendingTrack: this.pendingTrack,
      scale: SCALE.slice(),
      targets: { ...this.targets },
      layers: Object.keys(this.layerGains),
    };
  }

  // -- internals ------------------------------------------------------------

  _applyRegion(trackId) {
    const region = REGIONS[trackId];
    this.region = region;
    this.stepDur = 60 / region.bpm / 4;
    this.motifs = this._buildMotifs(region);
  }

  _applyTrack(t) {
    const trackId = this.pendingTrack;
    this.pendingTrack = null;
    if (!trackId) return;
    this.track = trackId;
    this._applyRegion(trackId);
    // Mask the swap with a short dip so the new motif enters cleanly.
    const g = this.out.gain;
    try {
      g.cancelScheduledValues(t);
      g.setValueAtTime(1, t);
      g.exponentialRampToValueAtTime(0.2, t + 0.12);
      g.exponentialRampToValueAtTime(1, t + 0.12 + Math.min(0.6, this.pendingFade));
    } catch (e) { /* closed */ }
  }

  _applyState(state, at, tau) {
    const want = STATE_GAINS[state] || STATE_GAINS.explore;
    for (const name of ['explore', 'combat', 'boss']) {
      this.targets[name] = want[name];
      const g = this.layerGains[name].gain;
      try {
        g.setTargetAtTime(want[name], at, Math.max(0.01, tau));
      } catch (e) { /* closed */ }
    }
  }

  _degreeFreq(degree) {
    const d = Math.round(degree);
    const sc = SCALE[((d % 5) + 5) % 5];
    const oct = Math.floor(d / 5);
    return midiToFreq(this.region.root + sc + 12 * oct);
  }

  _buildMotifs(region) {
    const rng = makeRng(region.seed);
    const rhythmA = RHYTHMS[Math.floor(rng() * RHYTHMS.length)];
    const rhythmB = RHYTHMS[Math.floor(rng() * RHYTHMS.length)];
    const phrase = (rhythm, start, end, density) => {
      const notes = [];
      let degree = start;
      for (let i = 0; i < rhythm.length; i++) {
        if (rng() > density) continue;
        degree = clampDegree(degree + CONTOURS[Math.floor(rng() * CONTOURS.length)]);
        notes.push({
          step: rhythm[i],
          degree,
          dur: 0.5 + rng() * 0.9,
          vel: 0.55 + rng() * 0.45,
        });
      }
      if (notes.length) notes[notes.length - 1].degree = end;
      return notes;
    };
    return {
      melody: [
        phrase(rhythmA, 5, 4, 0.9),
        phrase(rhythmB, 6, 0, 0.7),
        phrase(rhythmA, 6, 2, 0.85),
        phrase(rhythmB, 4, 0, 0.65),
      ],
      combat: [0, 4, 2, 4, 3, 4, 2, 1],
      boss: [0, 0, -1, 0, 2, 0, 1, -1],
    };
  }

  _schedule(step, t) {
    const s = step % BAR;
    const bar = Math.floor(step / BAR);
    const mix = this.region.mix;

    if (s === 0) {
      if (bar % 2 === 0) {
        const chord = this.region.padDegrees[Math.floor(this.barCount / 2) % this.region.padDegrees.length];
        this._pad(t, chord, this.stepDur * BAR * 2.1);
      }
      if (bar % 2 === 1) this._bell(t, bar === 3 ? 8 : 5, 0.55 * mix.bell);
      this.barCount += 1;
    }

    if (this.targets.explore > 0.02) this._exploreStep(s, bar, t, mix);
    if (this.targets.combat > 0.02) this._combatStep(s, bar, t, mix, step);
    if (this.targets.boss > 0.02) this._bossStep(s, bar, t, mix, step);
  }

  _exploreStep(s, bar, t, mix) {
    const notes = this.motifs.melody[bar];
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      if (n.step !== s) continue;
      const gain = 0.36 * mix.koto * n.vel;
      this._pluck(t, 'explore', n.degree, gain, n.dur, n.dur > 0.8 ? 0.02 : 0);
      if (bar === 3) this._flute(t, n.degree, 0.3 * mix.flute * n.vel);
    }
    if (s === 0 || s === 8) this._taiko(t, 'explore', 0.12 * mix.taiko, false);
  }

  _combatStep(s, bar, t, mix, step) {
    if (s === 0 || s === 6 || s === 8 || s === 14) {
      this._taiko(t, 'combat', (s === 0 ? 0.26 : 0.15) * mix.taiko, false);
    }
    if (s % 2 === 0) {
      this._shaker(t, 0.09 * mix.taiko);
      const degree = this.motifs.combat[(step >> 1) % 8];
      this._shamisen(t, 'combat', degree, 0.16 * mix.shamisen);
    }
    if (s === 12 && bar % 2 === 1) this._pluck(t, 'combat', 6, 0.2 * mix.koto, 0.4, 0);
  }

  _bossStep(s, bar, t, mix, step) {
    if (s === 0) this._taiko(t, 'boss', 0.36 * mix.taiko, true);
    if (s === 4 || s === 6 || s === 12 || s === 14) {
      this._taiko(t, 'boss', 0.17 * mix.taiko, false);
    }
    if (s % 4 === 0) {
      const degree = this.motifs.boss[(step >> 2) % 8] - 2;
      this._shamisen(t, 'boss', degree, 0.16 * mix.shamisen);
    }
    if (s === 0 && bar === 0) this._bell(t, 0, 0.55 * mix.bell);
    if (s === 8 && bar === 2) this._pluck(t, 'boss', 7, 0.2 * mix.koto, 0.5, 0);
  }

  _voice(layer) {
    return new Voice(this.kit, this.layerGains[layer]);
  }

  _pluck(t, layer, degree, gain, dur, bend) {
    koto(this._voice(layer), t, this._degreeFreq(degree), { gain, dur, bend });
  }

  _shamisen(t, layer, degree, gain) {
    shamisen(this._voice(layer), t, this._degreeFreq(degree), { gain, dur: 0.38 });
  }

  _taiko(t, layer, gain, big) {
    taiko(this._voice(layer), t, { gain, big });
  }

  _bell(t, degree, gain) {
    bell(this._voice('base'), t, this._degreeFreq(degree), { gain: 0.06 * gain, dur: 3.2 });
  }

  _flute(t, degree, gain) {
    flute(this._voice('explore'), t, this._degreeFreq(degree), { gain: 0.06 * gain, dur: 0.9 });
  }

  _shaker(t, gain) {
    shaker(this._voice('combat'), t, gain);
  }

  _pad(t, degree, dur) {
    const mix = this.region.mix;
    const freq = this._degreeFreq(degree) / 2;
    const v = this._voice('base');
    pad(v, t, freq, { gain: 0.065 * mix.pad, dur, attack: 1.4, release: 2.2 });
    pad(v, t, freq * 1.4983, { gain: 0.03 * mix.pad, dur, attack: 1.8, release: 2.4 });
  }
}
