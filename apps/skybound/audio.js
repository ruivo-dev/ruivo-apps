// audio.js — SKYBOUND: STREET BRAWLER sound (SB-060).
//
// WebAudio synth only: no audio assets, no network. Fail-safe everywhere —
// if AudioContext is missing/blocked every method is a no-op and nothing
// throws. Music is a driving arcade loop (~118 BPM: kick/snare/hat groove,
// octave bass, sparse pluck lead) scheduled with a lookahead timer and kept
// quiet under the SFX bus; a compressor on the master bus prevents clipping.

const BPM = 118;
const STEP_S = 60 / BPM / 4; // 16th note
const BAR_STEPS = 16;
const BARS = 4; // Am – F – C – G over 4 bars
const BASS_ROOTS = [33, 29, 36, 31]; // MIDI A1, F1, C2, G1
// Pluck lead melody offsets (semitones above bar root + 24), per 16-step bar.
const LEAD = [
  [0, 3, 7, 10, 12, 10],
  [0, 4, 7, 12, 11, 7],
  [0, 4, 7, 11, 12, 16],
  [0, 2, 7, 10, 12, 10],
];

function midiToFreq(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this._master = null;
    this._musicBus = null;
    this._sfxBus = null;
    this._noiseBuf = null;
    this._timer = null;
    this._musicWanted = false;
    this._step = 0;
    this._nextTime = 0;
  }

  // Create/resume the context. Returns the ctx or null when unavailable.
  _ensure() {
    try {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return null;
      if (!this.ctx) {
        const ctx = new AC();
        this.ctx = ctx;
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -18;
        comp.ratio.value = 12;
        comp.connect(ctx.destination);
        this._master = ctx.createGain();
        this._master.gain.value = this.muted ? 0 : 0.85;
        this._master.connect(comp);
        this._musicBus = ctx.createGain();
        this._musicBus.gain.value = 0.32;
        this._musicBus.connect(this._master);
        this._sfxBus = ctx.createGain();
        this._sfxBus.gain.value = 0.9;
        this._sfxBus.connect(this._master);
        // 1s of white noise, reused by every noise-based sound.
        const len = ctx.sampleRate;
        this._noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = this._noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === "suspended") {
        const p = this.ctx.resume();
        if (p && typeof p.catch === "function") p.catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  resume() {
    try {
      this._ensure();
    } catch {
      /* fail-safe */
    }
  }

  setMuted(b) {
    try {
      this.muted = !!b;
      if (this._master && this.ctx) {
        this._master.gain.setTargetAtTime(this.muted ? 0 : 0.85, this.ctx.currentTime, 0.02);
      }
    } catch {
      /* fail-safe */
    }
  }

  // ---- primitives -------------------------------------------------------

  _tone({ type = "sine", f0 = 440, f1 = null, t = 0, dur = 0.15, gain = 0.2, dest = null, curve = 0.0001 }) {
    const ctx = this.ctx;
    if (!ctx) return;
    const start = ctx.currentTime + t;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), start);
    if (f1 !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), start + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, start);
    g.gain.exponentialRampToValueAtTime(curve, start + dur);
    osc.connect(g);
    g.connect(dest || this._sfxBus);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  _noise({ t = 0, dur = 0.15, gain = 0.2, type = "lowpass", f0 = 1000, f1 = null, q = 0.8, dest = null }) {
    const ctx = this.ctx;
    if (!ctx || !this._noiseBuf) return;
    const start = ctx.currentTime + t;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuf;
    src.loop = true;
    src.playbackRate.value = 0.7 + Math.random() * 0.6;
    const flt = ctx.createBiquadFilter();
    flt.type = type;
    flt.Q.value = q;
    flt.frequency.setValueAtTime(Math.max(30, f0), start);
    if (f1 !== null) flt.frequency.exponentialRampToValueAtTime(Math.max(30, f1), start + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(dest || this._sfxBus);
    src.start(start, Math.random() * 0.5);
    src.stop(start + dur + 0.02);
  }

  _arp(notes, { t = 0, step = 0.09, type = "triangle", dur = 0.16, gain = 0.18 } = {}) {
    notes.forEach((m, i) => {
      this._tone({ type, f0: midiToFreq(m), t: t + i * step, dur, gain });
    });
  }

  // ---- SFX --------------------------------------------------------------

  play(name) {
    try {
      if (this.muted) return;
      if (!this._ensure()) return;
      switch (name) {
        case "jab":
          this._noise({ dur: 0.08, gain: 0.18, type: "bandpass", f0: 1800, f1: 500, q: 1.2 });
          this._tone({ type: "square", f0: 620, f1: 240, dur: 0.07, gain: 0.1 });
          break;
        case "cross":
          this._noise({ dur: 0.11, gain: 0.26, type: "bandpass", f0: 1300, f1: 350, q: 1.1 });
          this._tone({ type: "square", f0: 420, f1: 130, dur: 0.11, gain: 0.16 });
          break;
        case "upper":
          this._tone({ type: "sawtooth", f0: 280, f1: 980, dur: 0.16, gain: 0.16 });
          this._noise({ dur: 0.14, gain: 0.2, type: "bandpass", f0: 800, f1: 2600, q: 1.4 });
          break;
        case "whiff":
          this._noise({ dur: 0.16, gain: 0.1, type: "bandpass", f0: 2400, f1: 500, q: 2 });
          break;
        case "hit":
          this._noise({ dur: 0.1, gain: 0.3, type: "lowpass", f0: 2600 });
          this._tone({ f0: 190, f1: 55, dur: 0.12, gain: 0.32 });
          break;
        case "heavyHit":
          this._noise({ dur: 0.2, gain: 0.38, type: "lowpass", f0: 1600, f1: 300 });
          this._tone({ f0: 130, f1: 36, dur: 0.24, gain: 0.45 });
          this._tone({ type: "square", f0: 330, f1: 90, dur: 0.1, gain: 0.12 });
          break;
        case "ko":
          this._tone({ f0: 150, f1: 32, dur: 0.3, gain: 0.5 });
          this._noise({ dur: 0.25, gain: 0.35, type: "lowpass", f0: 3000, f1: 250 });
          this._arp([76, 71, 67, 60], { step: 0.08, type: "square", dur: 0.14, gain: 0.14 });
          break;
        case "dash":
          this._noise({ dur: 0.18, gain: 0.14, type: "bandpass", f0: 500, f1: 3400, q: 1.6 });
          this._tone({ f0: 380, f1: 1150, dur: 0.15, gain: 0.05 });
          break;
        case "hurt":
          this._tone({ type: "square", f0: 230, f1: 85, dur: 0.18, gain: 0.22 });
          this._noise({ dur: 0.12, gain: 0.2, type: "lowpass", f0: 1200 });
          break;
        case "playerDown":
          this._arp([64, 60, 55, 48], { step: 0.16, type: "triangle", dur: 0.26, gain: 0.2 });
          this._tone({ f0: 120, f1: 40, t: 0.1, dur: 0.4, gain: 0.25 });
          break;
        case "bottleThrow":
          this._tone({ f0: 1300, f1: 650, dur: 0.16, gain: 0.06 });
          this._noise({ dur: 0.14, gain: 0.06, type: "bandpass", f0: 2000, f1: 900, q: 3 });
          break;
        case "bottleBreak":
          this._noise({ dur: 0.12, gain: 0.3, type: "highpass", f0: 2800 });
          for (let i = 0; i < 5; i++) {
            this._tone({
              type: "triangle",
              f0: 2200 + Math.random() * 2600,
              f1: 1400 + Math.random() * 1200,
              t: i * 0.03,
              dur: 0.09,
              gain: 0.1,
            });
          }
          break;
        case "spawn":
          this._tone({ f0: 320, f1: 640, dur: 0.1, gain: 0.12 });
          this._noise({ dur: 0.08, gain: 0.1, type: "bandpass", f0: 900, f1: 1800, q: 2 });
          break;
        case "go":
          this._tone({ type: "square", f0: 659, dur: 0.1, gain: 0.14 });
          this._tone({ type: "square", f0: 880, t: 0.1, dur: 0.2, gain: 0.14 });
          break;
        case "waveClear":
          this._arp([72, 76, 79, 84], { step: 0.08, dur: 0.18, gain: 0.16 });
          break;
        case "arenaClear":
          this._arp([72, 76, 79, 84, 88], { step: 0.09, dur: 0.22, gain: 0.17 });
          this._noise({ t: 0.36, dur: 0.2, gain: 0.08, type: "highpass", f0: 5000 });
          break;
        case "bossIntro":
          for (let i = 0; i < 3; i++) {
            this._tone({ type: "sawtooth", f0: 110, f1: 98, t: i * 0.22, dur: 0.18, gain: 0.22 });
          }
          this._noise({ dur: 0.7, gain: 0.12, type: "lowpass", f0: 500, f1: 120 });
          break;
        case "bossWindup":
          this._tone({ type: "square", f0: 380, f1: 940, dur: 0.32, gain: 0.12 });
          break;
        case "bossSlam":
          this._tone({ f0: 95, f1: 28, dur: 0.4, gain: 0.55 });
          this._noise({ dur: 0.35, gain: 0.4, type: "lowpass", f0: 1400, f1: 140 });
          this._tone({ type: "square", f0: 210, f1: 60, dur: 0.18, gain: 0.16 });
          break;
        case "bossCharge":
          this._tone({ type: "sawtooth", f0: 160, f1: 520, dur: 0.35, gain: 0.16 });
          this._noise({ dur: 0.35, gain: 0.14, type: "bandpass", f0: 600, f1: 2400, q: 1.5 });
          break;
        case "bossWall":
          this._tone({ type: "square", f0: 760, f1: 180, dur: 0.22, gain: 0.24 });
          this._noise({ dur: 0.25, gain: 0.32, type: "lowpass", f0: 2400, f1: 300 });
          this._tone({ f0: 120, f1: 40, dur: 0.25, gain: 0.4 });
          break;
        case "bossPhase":
          this._tone({ type: "sawtooth", f0: 140, f1: 320, dur: 0.45, gain: 0.24 });
          this._noise({ dur: 0.45, gain: 0.2, type: "lowpass", f0: 900, f1: 2500 });
          this._tone({ type: "square", f0: 440, f1: 880, t: 0.4, dur: 0.2, gain: 0.12 });
          break;
        case "bossDown":
          this._tone({ f0: 130, f1: 30, dur: 0.6, gain: 0.5 });
          this._noise({ dur: 0.5, gain: 0.35, type: "lowpass", f0: 2600, f1: 200 });
          this._arp([79, 76, 72, 67], { t: 0.15, step: 0.11, type: "square", dur: 0.18, gain: 0.13 });
          break;
        case "win":
          this._arp([72, 76, 79, 84, 79, 84, 88], { step: 0.11, dur: 0.24, gain: 0.17 });
          break;
        case "lose":
          this._arp([69, 65, 62, 57], { step: 0.2, type: "triangle", dur: 0.3, gain: 0.18 });
          break;
        case "ui":
          this._tone({ type: "square", f0: 820, f1: 620, dur: 0.05, gain: 0.08 });
          break;
        case "pause":
          this._tone({ type: "square", f0: 660, dur: 0.07, gain: 0.1 });
          this._tone({ type: "square", f0: 440, t: 0.08, dur: 0.1, gain: 0.1 });
          break;
        default:
          break; // unknown names are ignored, never thrown
      }
    } catch {
      /* fail-safe */
    }
  }

  // ---- music ------------------------------------------------------------
  // 118 BPM loop: kick on quarters, snare on 2 & 4, hats on 8ths (offbeat
  // accents), driving octave bass on 8ths, sparse pluck lead. Scheduled
  // 0.15s ahead on a 25ms timer; all voices are short envelopes into the
  // quiet music bus.

  _scheduleStep(step, time) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = time - ctx.currentTime;
    const inBar = step % BAR_STEPS;
    const bar = Math.floor(step / BAR_STEPS) % BARS;
    const root = BASS_ROOTS[bar];
    const music = this._musicBus;

    // Kick: pitch-dropping sine thump on every quarter.
    if (inBar % 4 === 0) {
      this._tone({ f0: 150, f1: 44, t, dur: 0.13, gain: 0.85, dest: music });
    }
    // Snare on beats 2 and 4.
    if (inBar === 4 || inBar === 12) {
      this._noise({ t, dur: 0.11, gain: 0.4, type: "bandpass", f0: 1900, q: 0.8, dest: music });
      this._tone({ type: "triangle", f0: 195, f1: 150, t, dur: 0.07, gain: 0.22, dest: music });
    }
    // Hats: closed on 8ths, brighter/longer off the beat, open at bar end.
    if (inBar % 2 === 0) {
      const offbeat = inBar % 4 === 2;
      this._noise({
        t,
        dur: inBar === 14 ? 0.16 : 0.04,
        gain: offbeat ? 0.16 : 0.09,
        type: "highpass",
        f0: 7200,
        dest: music,
      });
    }
    // Bass: driving 8ths, octave bounce on off-8ths, fifth walk at bar end.
    if (inBar % 2 === 0) {
      const eighth = inBar / 2;
      let offset = 0;
      if (eighth % 2 === 1) offset = 12;
      if (inBar === 14) offset = 7;
      this._tone({
        type: "sawtooth",
        f0: midiToFreq(root + offset),
        t,
        dur: STEP_S * 1.8,
        gain: eighth % 2 === 0 ? 0.34 : 0.26,
        dest: music,
      });
    }
    // Pluck lead: sparse pentatonic figure, quiet under everything.
    const leadNotes = LEAD[bar];
    const leadSteps = [0, 3, 6, 10, 12, 14];
    const li = leadSteps.indexOf(inBar);
    if (li >= 0) {
      this._tone({
        type: "triangle",
        f0: midiToFreq(root + 36 + leadNotes[li]),
        t,
        dur: 0.14,
        gain: 0.11,
        dest: music,
      });
    }
  }

  _pump() {
    try {
      if (!this.ctx || !this._musicWanted) return;
      while (this._nextTime < this.ctx.currentTime + 0.15) {
        this._scheduleStep(this._step, this._nextTime);
        this._nextTime += STEP_S;
        this._step++;
      }
    } catch {
      /* fail-safe */
    }
  }

  _startTimer() {
    if (this._timer !== null || !this.ctx) return;
    this._nextTime = this.ctx.currentTime + 0.06;
    this._pump();
    this._timer = setInterval(() => this._pump(), 25);
  }

  _stopTimer() {
    if (this._timer !== null) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }

  startMusic() {
    try {
      this._musicWanted = true;
      if (!this._ensure()) return;
      this._startTimer();
    } catch {
      /* fail-safe */
    }
  }

  stopMusic() {
    try {
      this._musicWanted = false;
      this._stopTimer();
    } catch {
      /* fail-safe */
    }
  }

  // pauseMusic(true) suspends the loop (state kept for resume);
  // pauseMusic(false) restarts it if startMusic() was the last intent.
  pauseMusic(b) {
    try {
      if (b) {
        this._stopTimer();
      } else if (this._musicWanted) {
        if (this._ensure()) this._startTimer();
      }
    } catch {
      /* fail-safe */
    }
  }
}
