// Tiny WebAudio wind + chimes, synthesized live (no audio assets).
//
// Public API (kept): ensure(), setSpeed(v), ring(), crash(), finish(),
// toggle(). Added: stall(), nearMiss(), setEnabled(on), storedMute(),
// levelUp(). The HUD announces level-ups with LEVEL_UP_EVENT on window and
// every Sound instance listens, so the chime plays without main.js wiring it.

const MUTE_KEY = "summit-rush-muted";

// Fired on window when a run pushes the profile to a new level.
export const LEVEL_UP_EVENT = "summitrush:levelup";

// null when the player never chose, otherwise the persisted mute state.
export function storedMute() {
  try {
    const v = localStorage.getItem(MUTE_KEY);
    return v === null ? null : v === "1";
  } catch {
    return null;
  }
}

function storeMute(muted) {
  try { localStorage.setItem(MUTE_KEY, muted ? "1" : "0"); } catch { /* ignore */ }
}

export class Sound {
  constructor() {
    this.ctx = null;
    this.enabled = storedMute() !== true;
    this.volume = 0.8;
    this.master = null;
    // Kept for compatibility: these point at the high wind band.
    this.windGain = null;
    this.windFilter = null;
    this.lowGain = null;
    this.lowFilter = null;
    this.highGain = null;
    this.highFilter = null;
    this.noise = null;
    this.combo = 0;
    this.lastRingAt = -1e9;
    addEventListener(LEVEL_UP_EVENT, () => this.levelUp());
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = this.enabled ? this.volume : 0;
    master.connect(ctx.destination);
    this.master = master;

    // Two seconds of white noise, looped - the raw material for wind and hits.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buffer;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    // Low band: the body/rumble of the air.
    const low = ctx.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.value = 220;
    low.Q.value = 0.5;
    const lowGain = ctx.createGain();
    lowGain.gain.value = 0;
    src.connect(low).connect(lowGain).connect(master);

    // High band: the hiss tearing past the suit.
    const high = ctx.createBiquadFilter();
    high.type = "bandpass";
    high.frequency.value = 800;
    high.Q.value = 0.7;
    const highGain = ctx.createGain();
    highGain.gain.value = 0;
    src.connect(high).connect(highGain).connect(master);

    src.start();

    this.lowFilter = low;
    this.lowGain = lowGain;
    this.highFilter = high;
    this.highGain = highGain;
    this.windFilter = high;
    this.windGain = highGain;

    this.#startMusic();
  }

  // Slow ambient pad under the wind: an evolving minor chord through a
  // breathing lowpass. Routed through master, so mute covers it too.
  #startMusic() {
    const ctx = this.ctx;
    if (!ctx || this.music) return;
    const music = ctx.createGain();
    music.gain.value = 0;
    music.connect(this.master);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 480;
    filter.Q.value = 0.5;
    filter.connect(music);

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.045;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 170;
    lfo.connect(lfoGain).connect(filter.frequency);
    lfo.start();

    const notes = [110, 164.81, 220, 329.63];
    const oscs = [];
    notes.forEach((f, i) => {
      for (const det of [-5, 5]) {
        const o = ctx.createOscillator();
        o.type = i % 2 ? "triangle" : "sine";
        o.frequency.value = f;
        o.detune.value = det;
        const g = ctx.createGain();
        g.gain.value = 0.02 / (1 + i * 0.35);
        o.connect(g).connect(filter);
        o.start();
        oscs.push(o);
      }
    });

    music.gain.setTargetAtTime(1, ctx.currentTime, 5);
    this.music = { music, filter, oscs, lfo };
    this.#startBeat();
  }

  // Soft heartbeat under the pad: kick on the floor, hats off the grid.
  #startBeat() {
    const ctx = this.ctx;
    if (!ctx || this.beatTimer) return;
    // Beat bus: the faster you fly, the louder the groove gets.
    this.beatBus = ctx.createGain();
    this.beatBus.gain.value = 0.35;
    this.beatBus.connect(this.master);
    this._beatStep = 0;
    this._beatLen = 60 / 112 / 2; // eighth notes at 112 bpm
    this._nextBeatAt = ctx.currentTime + 1;
    this.beatTimer = setInterval(() => this.#scheduleBeat(), 60);
  }

  #scheduleBeat() {
    const ctx = this.ctx;
    if (!ctx) return;
    while (this._nextBeatAt < ctx.currentTime + 0.2) {
      const t = this._nextBeatAt;
      const step = this._beatStep % 8;
      if (step === 0 || step === 4) this.#kick(t);
      if (step % 2 === 1) this.#hat(t);
      if (step === 6) this.#hat(t, 0.045);
      this._beatStep++;
      this._nextBeatAt += this._beatLen;
    }
  }

  #kick(when) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(130, when);
    o.frequency.exponentialRampToValueAtTime(45, when + 0.12);
    g.gain.setValueAtTime(0.14, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.18);
    o.connect(g).connect(this.beatBus || this.master);
    o.start(when);
    o.stop(when + 0.2);
  }

  #hat(when, vol = 0.03) {
    if (!this.noise) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 7000;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.05);
    src.connect(f).connect(g).connect(this.beatBus || this.master);
    src.start(when);
    src.stop(when + 0.06);
  }

  setSpeed(speed, max = 112) {
    if (!this.ctx) return;
    const t = Math.min(1, Math.max(0, speed / max));
    const now = this.ctx.currentTime;
    this.lowGain.gain.setTargetAtTime(0.05 + t * 0.12, now, 0.12);
    this.lowFilter.frequency.setTargetAtTime(140 + t * 300, now, 0.15);
    this.highGain.gain.setTargetAtTime(0.008 + t * t * 0.1, now, 0.1);
    this.highFilter.frequency.setTargetAtTime(700 + t * 2600, now, 0.1);
    this.beatBus?.gain.setTargetAtTime(0.25 + t * 0.85, now, 0.25);
  }

  #blip(freq, when, dur, type = "sine", vol = 0.14) {
    if (!this.ctx || !this.enabled) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, when);
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(vol, when + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(g).connect(this.master);
    o.start(when);
    o.stop(when + dur + 0.05);
  }

  #noiseBurst(when, dur, freq, vol = 0.2, q = 0.8) {
    if (!this.ctx || !this.enabled || !this.noise) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(when);
    src.stop(when + dur + 0.05);
  }

  // Ring chime: pitch climbs with the combo chain.
  ring() {
    const now = performance.now();
    this.combo = now - this.lastRingAt < 8000 ? this.combo + 1 : 1;
    this.lastRingAt = now;
    if (!this.ctx) return;
    const semis = Math.min(this.combo - 1, 7) * 2;
    const base = 880 * Math.pow(2, semis / 12);
    const t = this.ctx.currentTime;
    this.#blip(base, t, 0.18, "sine", 0.12);
    this.#blip(base * 1.5, t + 0.07, 0.22, "sine", 0.1);
    if (this.combo >= 3) this.#blip(base * 2, t + 0.13, 0.18, "triangle", 0.06);
  }

  crash() {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    // Thud: a fast downward sine drop for the impact body.
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(36, t + 0.45);
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.6);
    // Dirt and snow.
    this.#noiseBurst(t, 0.32, 850, 0.32, 0.6);
    this.#blip(92, t + 0.02, 0.4, "triangle", 0.22);
    if (this.highGain) this.highGain.gain.setTargetAtTime(0, t, 0.05);
  }

  finish() {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.#blip(f, t + i * 0.13, 0.35, "triangle", 0.13);
      this.#blip(f * 2, t + i * 0.13, 0.22, "sine", 0.05);
    });
    this.#blip(1568, t + 0.56, 0.7, "sine", 0.09);
    this.#noiseBurst(t + 0.54, 0.5, 3200, 0.05, 1.2);
  }

  // Short rising flourish when a run levels the profile up.
  levelUp() {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => {
      this.#blip(f, t + i * 0.09, 0.28, "triangle", 0.11);
      this.#blip(f * 2, t + i * 0.09, 0.14, "sine", 0.04);
    });
    this.#blip(1568, t + 0.48, 0.6, "sine", 0.08);
    this.#noiseBurst(t + 0.06, 0.4, 5200, 0.035, 1.6);
  }

  // Buffeting warning while the suit is stalled (SR-01 can call this).
  stall() {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      this.#blip(68 + i * 11, t + i * 0.055, 0.06, "sawtooth", 0.05);
    }
    this.#noiseBurst(t, 0.22, 420, 0.08, 1.4);
  }

  // Quick air-tear when skimming a tree or rock (SR-08 near-miss hook).
  nearMiss() {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    this.#noiseBurst(t, 0.18, 2200, 0.12, 1.5);
    this.#blip(660, t, 0.08, "sine", 0.05);
  }

  // Pause/resume the whole audio graph (wind, pad, beat) with the game clock.
  pause() {
    if (!this.ctx) return;
    if (this.beatTimer) {
      clearInterval(this.beatTimer);
      this.beatTimer = null;
    }
    try {
      this.ctx.suspend?.();
    } catch {}
  }

  resume() {
    if (!this.ctx) return;
    try {
      this.ctx.resume?.();
    } catch {}
    if (!this.beatTimer && this.beatBus) {
      this._nextBeatAt = this.ctx.currentTime + 0.2;
      this.beatTimer = setInterval(() => this.#scheduleBeat(), 60);
    }
  }

  setVolume(v) {
    const n = Number(v);
    this.volume = Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0.8));
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(this.enabled ? this.volume : 0, this.ctx.currentTime, 0.05);
    }
    return this.volume;
  }

  setEnabled(on) {
    this.enabled = !!on;
    storeMute(!this.enabled);
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(this.enabled ? this.volume : 0, this.ctx.currentTime, 0.05);
    }
    return this.enabled;
  }

  toggle() {
    return this.setEnabled(!this.enabled);
  }
}
