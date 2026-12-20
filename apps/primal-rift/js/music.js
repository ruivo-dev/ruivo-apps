// Adaptive music: layered synthesized loops that follow the run's mood.
//
// Everything is oscillators/noise plus gain envelopes. Note times are computed
// on the AudioContext clock; a light setTimeout lookahead only refills the
// schedule ahead of the clock (never plays a note itself).
//
// Layers (each has its own gain bus that fades in/out):
//   drone  low sustained root / octave / fifth, retuned by depth
//   pulse  kick + hat + snare bed, denser in combat
//   arp    pentatonic arpeggio, sparse when calm, driving in combat
//   boss   heavy tritone pulse under a boss fight
//
// The game's mute (audio.muted) is followed every scheduler tick, so the
// existing M key silences music and SFX together.

const BPM = 92;
const STEP = 60 / BPM / 4;   // one 16th note, in seconds
const LOOKAHEAD = 0.18;      // schedule this far past the clock
const WAKE = 60;            // scheduler wake interval, ms
const BAR_STEPS = 64;        // 4 bars of 16 steps before the pattern repeats

// Root note per depth band (minor pentatonic offsets from A1).
const DEPTH_SEMITONES = [0, 3, 5, 7, 10, 12, 15];
const PENTA = [0, 3, 5, 7, 10, 12, 15, 19];

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export class Music {
  constructor() {
    this.audio = null;
    this.ctx = null;
    this.out = null;
    this.noiseBuf = null;
    this.layers = null;
    this.oscs = [];
    this.droneGains = [];
    this._targets = {};
    this.mood = { depth: 1, combat: 0, boss: 0, hp: 1 };
    this.root = 55;
    this.step = 0;
    this.nextTime = 0;
    this.running = false;
    this.volume = 0.55;
    this._timer = null;
    this._wait = null;
  }

  // Safe before or after audio.init(): if there is no AudioContext yet we
  // poll lightly until one appears, then build. Calling twice is a no-op.
  start(audio) {
    if (audio) this.audio = audio;
    if (this.running) return;
    this.running = true;
    this._pump();
  }

  _pump() {
    if (!this.running) return;
    const ctx = this.audio && this.audio.ctx;
    if (!ctx) {
      this._wait = setTimeout(() => { this._wait = null; this._pump(); }, 120);
      return;
    }
    this._build();
    this._tick();
  }

  _build() {
    const audio = this.audio;
    const ctx = audio.ctx;
    this.ctx = ctx;
    this._targets = {};

    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(audio.master);

    this.noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.5), ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    const bus = (v) => {
      const g = ctx.createGain();
      g.gain.value = v;
      g.connect(this.out);
      return g;
    };
    this.layers = {
      drone: bus(0.55),
      pulse: bus(0),
      arp: bus(0),
      boss: bus(0),
    };

    // Continuous drone: root, octave and fifth. Three voices for the whole
    // run; depth only retunes them.
    this.oscs = [];
    this.droneGains = [];
    const tones = [
      { f: 1, type: 'sine', g: 0.20 },
      { f: 2, type: 'triangle', g: 0.07 },
      { f: 1.5, type: 'sine', g: 0.10 },
    ];
    for (const t of tones) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = t.type;
      o.frequency.value = this.root * t.f;
      g.gain.value = t.g;
      o.connect(g);
      g.connect(this.layers.drone);
      o.start();
      this.oscs.push(o);
      this.droneGains.push(g);
    }

    this.step = 0;
    this.nextTime = ctx.currentTime + 0.05;
    this._applyMood(true);
    this.out.gain.setTargetAtTime(this.volume, ctx.currentTime, 0.6);
  }

  // Merge any subset of {depth, combat, boss, hp}. combat/boss/hp are 0..1.
  setMood(m = {}) {
    const mood = this.mood;
    let changed = false;
    const put = (k, v) => {
      if (Math.abs(mood[k] - v) > 1e-4) { mood[k] = v; changed = true; }
    };
    if (m.depth != null) put('depth', Math.max(1, m.depth));
    if (m.combat != null) put('combat', clamp01(m.combat));
    if (m.boss != null) put('boss', clamp01(m.boss));
    if (m.hp != null) put('hp', clamp01(m.hp));
    if (changed) this._applyMood(false);
  }

  _applyMood(immediate) {
    const ctx = this.ctx;
    if (!ctx || !this.layers) return;
    const { depth, combat, boss } = this.mood;
    const t = ctx.currentTime;

    const want = {
      drone: 0.55,
      pulse: 0.10 + combat * 0.40,
      arp: combat < 0.04 ? 0 : 0.06 + combat * 0.34,
      boss: boss > 0 ? 0.30 + boss * 0.35 : 0,
    };
    for (const k of Object.keys(want)) {
      const prev = this._targets[k];
      if (prev != null && Math.abs(prev - want[k]) < 0.005) continue;
      this._targets[k] = want[k];
      const g = this.layers[k].gain;
      if (immediate) g.setValueAtTime(want[k], t);
      else g.setTargetAtTime(want[k], t, 0.5);
    }

    const semi = DEPTH_SEMITONES[(Math.max(1, Math.round(depth)) - 1) % DEPTH_SEMITONES.length];
    const root = 55 * Math.pow(2, semi / 12);
    if (Math.abs(root - this.root) > 0.01) {
      this.root = root;
      const mul = [1, 2, 1.5];
      for (let i = 0; i < this.oscs.length; i++) {
        this.oscs[i].frequency.setTargetAtTime(root * mul[i], t, 0.8);
      }
    }
  }

  _tick() {
    if (!this.running || !this.ctx) return;
    const ctx = this.ctx;

    // Follow the shared mute without touching the SFX wiring.
    const target = this.audio.muted ? 0 : this.volume;
    this.out.gain.setTargetAtTime(target, ctx.currentTime, 0.05);

    // Only advance the pattern while the clock is actually moving.
    if (ctx.state === 'running') {
      const until = ctx.currentTime + LOOKAHEAD;
      let guard = 32; // bound catch-up after a stall
      while (this.nextTime < until && guard-- > 0) {
        this._step(this.step, this.nextTime);
        this.step = (this.step + 1) % BAR_STEPS;
        this.nextTime += STEP;
      }
    }

    this._timer = setTimeout(() => { this._timer = null; this._tick(); }, WAKE);
  }

  _step(step, t) {
    const { combat, boss, hp } = this.mood;
    const root = this.root;
    const s16 = step % 16;

    // Percussion bed.
    if (s16 === 0 || s16 === 8) this._kick(t, 1);
    if (combat > 0.45 && (s16 === 6 || s16 === 14)) this._kick(t, 0.6);
    if (s16 % 2 === 0) this._hat(t, 0.04 + combat * 0.05);
    if (combat > 0.6 && s16 === 12) this._snare(t);

    // Low-health heartbeat.
    if (hp < 0.35 && (s16 === 0 || s16 === 3)) this._kick(t, 0.5, true);

    // Arpeggio: sparse when calm, every step in a hot fight.
    const interval = combat > 0.6 ? 1 : combat > 0.25 ? 2 : 4;
    if (s16 % interval === 0) {
      const idx = Math.floor(step / interval);
      const semi = PENTA[idx % PENTA.length];
      const oct = combat > 0.5 ? 2 : 1;
      this._arp(t, root * oct * Math.pow(2, semi / 12), 0.05 + combat * 0.06);
    }

    // Boss layer: heavy tritone pulse on half notes.
    if (boss > 0 && (s16 === 0 || s16 === 8)) {
      this._boss(t, root * 0.5 * Math.pow(2, 6 / 12));
    }
  }

  _env(g, t, peak, attack, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  _osc(dest, t, freq, dur, type, peak, slide = 0, attack = 0.008) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    this._env(g, t, peak, attack, dur);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.02);
    o.onended = () => { o.disconnect(); g.disconnect(); };
  }

  _noise(dest, t, dur, peak) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const g = ctx.createGain();
    this._env(g, t, peak, 0.003, dur);
    src.connect(g);
    g.connect(dest);
    src.start(t);
    src.stop(t + dur + 0.02);
    src.onended = () => { src.disconnect(); g.disconnect(); };
  }

  _kick(t, level = 1, soft = false) {
    this._osc(this.layers.pulse, t, soft ? 48 : 90, soft ? 0.18 : 0.12,
      'sine', 0.5 * level, soft ? -14 : -55, 0.004);
  }

  _hat(t, level) {
    this._noise(this.layers.pulse, t, 0.03, level);
  }

  _snare(t) {
    this._noise(this.layers.pulse, t, 0.09, 0.18);
    this._osc(this.layers.pulse, t, 180, 0.07, 'triangle', 0.08, -60);
  }

  _arp(t, freq, peak) {
    this._osc(this.layers.arp, t, freq, 0.12, 'triangle', peak);
    this._osc(this.layers.arp, t, freq * 2, 0.06, 'sine', peak * 0.4);
  }

  _boss(t, freq) {
    this._osc(this.layers.boss, t, freq, 0.4, 'square', 0.10, -6, 0.02);
    this._osc(this.layers.boss, t, freq * 2.02, 0.25, 'sawtooth', 0.05, 0, 0.02);
  }

  // Fade out and tear down. One-shot voices stop themselves; the drone is
  // stopped and disconnected here so nothing keeps running.
  stop() {
    this.running = false;
    if (this._timer) { clearTimeout(this._timer); this._timer = null; }
    if (this._wait) { clearTimeout(this._wait); this._wait = null; }

    const ctx = this.ctx;
    const out = this.out;
    const oscs = this.oscs;
    const gains = this.droneGains;
    this.ctx = null;
    this.out = null;
    this.oscs = [];
    this.droneGains = [];
    this.layers = null;
    this._targets = {};
    this.noiseBuf = null;
    if (!ctx || !out) return;

    const now = ctx.currentTime;
    try {
      out.gain.cancelScheduledValues(now);
      out.gain.setTargetAtTime(0, now, 0.08);
    } catch (e) { /* context may be closed */ }
    for (const o of oscs) {
      try { o.stop(now + 0.3); } catch (e) { /* already stopped */ }
    }
    setTimeout(() => {
      for (const o of oscs) { try { o.disconnect(); } catch (e) { /* gone */ } }
      for (const g of gains) { try { g.disconnect(); } catch (e) { /* gone */ } }
      try { out.disconnect(); } catch (e) { /* gone */ }
    }, 400);
  }
}
