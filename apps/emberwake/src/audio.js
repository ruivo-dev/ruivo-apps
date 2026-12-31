// Emberwake audio: every sound is synthesized at runtime with WebAudio.
// No samples, no network. The context starts on the first real user gesture.

const NOTE = { c: 130.81, d: 146.83, eb: 155.56, e: 164.81, f: 174.61, g: 196.0, a: 220.0, b: 246.94 };

export class EmberAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.droneGain = null;
    this.noiseBuffer = null;
    this.muted = false;
    this.volume = 0.58;
    this._last = new Map();
    this.music = null;
    this._intensityLevel = 0;
    this._intensityLow = false;
  }

  init() {
    if (this.ctx) { this.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      const c = this.ctx;
      this.master = c.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -16; comp.knee.value = 18; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.22;
      this.master.connect(comp).connect(c.destination);
      // shared noise bed
      const len = Math.floor(c.sampleRate * 1.4);
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.22;
      }
      this.noiseBuffer = buf;
      this._startAmbient();
      this._startMusic();
      this._intensitySet = false; // let the next host update apply the current intensity to the fresh graph
      this.resume();
    } catch (e) { this.ctx = null; }
  }

  resume() { try { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); } catch (e) { /* ignore */ } }
  setMuted(m) {
    this.muted = !!m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
  }
  setDucked(ducked) {
    if (!this.master || !this.ctx) return;
    this.master.gain.setTargetAtTime(this.muted ? 0 : (ducked ? this.volume * 0.45 : this.volume), this.ctx.currentTime, 0.12);
  }

  _startAmbient() {
    const c = this.ctx;
    const bus = c.createGain();
    bus.gain.value = 0.0;
    bus.gain.setTargetAtTime(1, c.currentTime, 1.4);
    bus.connect(this.master);
    this.droneGain = bus;
    // Low, slowly breathing drone: a fifth plus a dark detuned upper voice.
    const droneFilter = c.createBiquadFilter();
    droneFilter.type = 'lowpass'; droneFilter.frequency.value = 190; droneFilter.Q.value = 0.9;
    droneFilter.connect(bus);
    for (const [freq, gain, type, detune] of [[55, 0.055, 'sine', 0], [82.4, 0.032, 'triangle', 4], [110.4, 0.02, 'sawtooth', -7], [164.8, 0.008, 'sawtooth', 6]]) {
      const o = c.createOscillator(); const g = c.createGain();
      o.type = type; o.frequency.value = freq; o.detune.value = detune; g.gain.value = gain;
      const lfo = c.createOscillator(); const lg = c.createGain();
      lfo.frequency.value = 0.06 + Math.random() * 0.05; lg.gain.value = gain * 0.35;
      lfo.connect(lg).connect(g.gain); lfo.start();
      o.connect(g).connect(droneFilter); o.start();
    }
    // Distant arena air: band-passed noise with a slow swell.
    const air = c.createBufferSource(); air.buffer = this.noiseBuffer; air.loop = true;
    const af = c.createBiquadFilter(); af.type = 'bandpass'; af.frequency.value = 280; af.Q.value = 0.55;
    const ag = c.createGain(); ag.gain.value = 0.18;
    const lfo = c.createOscillator(); const lg = c.createGain(); lfo.frequency.value = 0.085; lg.gain.value = 0.09;
    lfo.connect(lg).connect(ag.gain); lfo.start();
    air.connect(af).connect(ag).connect(bus); air.start();
  }

  // ---- adaptive score: a calm bell bed, a combat pulse layer and a boss brass/choir layer,
  // all scheduled with a lookahead clock and crossfaded by gain. A low-health tremolo sits underneath.
  _startMusic() {
    if (this.music || !this.ctx) return;
    const c = this.ctx;
    const layer = (v) => { const g = c.createGain(); g.gain.value = v; g.connect(this.master); return g; };
    const m = this.music = {
      calm: layer(0.55), pulse: layer(0), boss: layer(0), tension: layer(this._intensityLow ? 0.85 : 0),
      level: this._intensityLevel | 0, step: 0, next: c.currentTime + 0.16, timer: 0,
    };
    // low-health tremolo: a detuned fifth pulsing at ~6 Hz under the mix
    try {
      const o1 = c.createOscillator(); o1.type = 'triangle'; o1.frequency.value = 164.81;
      const o2 = c.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 166.2;
      const o2g = c.createGain(); o2g.gain.value = 0.45;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 480; f.Q.value = 1.4;
      const amp = c.createGain(); amp.gain.value = 0.05;
      const lfo = c.createOscillator(); lfo.frequency.value = 6.2;
      const lfoG = c.createGain(); lfoG.gain.value = 0.04;
      lfo.connect(lfoG).connect(amp.gain); lfo.start();
      o1.connect(f); o2.connect(o2g).connect(f); f.connect(amp).connect(m.tension);
      o1.start(); o2.start();
    } catch (e) { /* ignore */ }
    const calmNotes = [NOTE.c * 2, NOTE.g * 2, NOTE.eb * 2, NOTE.a * 2, NOTE.g * 2, NOTE.e * 2, NOTE.c * 2, NOTE.b];
    const schedule = (t, step) => {
      const lvl = m.level;
      // calm bed: soft high bells on every quarter
      if (step % 2 === 0) {
        const f = calmNotes[(step >> 1) % calmNotes.length] * 2;
        this._note('sine', f, 0.6, 0.026, t, 0.03, m.calm);
        if (step % 8 === 0) this._note('triangle', f * 0.5, 0.95, 0.032, t, 0.05, m.calm);
      }
      if (lvl >= 1) {
        // combat pulse: kick on the beat, hats off the beat, a muted string chug
        const beat = step % 8;
        if (beat === 0 || beat === 4) this._kick(t, 0.2, m.pulse);
        if (beat === 2 || beat === 6) this._kick(t, 0.12, m.pulse);
        if (beat % 2 === 1) this._hat(t, 0.06, m.pulse);
        if (beat === 3 || beat === 7) this._tick(t, 0.045, m.pulse);
        if (step % 4 === 0) this._note('sawtooth', NOTE.c * 2, 0.22, 0.03, t, 0.01, m.pulse, 760);
        if (step % 32 === 30) this._note('triangle', NOTE.c * 0.5, 0.2, 0.08, t, 0.006, m.pulse);
      }
      if (lvl >= 2) {
        // boss: low brass stab + choir swell on every bar, 16th drive on the offbeats
        if (step % 8 === 0) {
          for (const [f, g] of [[NOTE.c, 0.065], [NOTE.eb, 0.046], [NOTE.g, 0.042]]) this._note('sawtooth', f, 0.95, g, t, 0.06, m.boss, 520);
          this._note('sine', NOTE.c * 4, 1.3, 0.032, t, 0.15, m.boss);
          this._note('sine', NOTE.g * 4, 1.1, 0.026, t + 0.02, 0.18, m.boss);
        }
        if (step % 4 === 2) this._note('triangle', NOTE.b * 2, 0.42, 0.028, t, 0.02, m.boss);
        if (step % 2 === 1) this._hat(t, 0.042, m.boss);
      }
    };
    m.timer = setInterval(() => {
      if (!this.ctx) return;
      try {
        const now = this.ctx.currentTime;
        if (m.next < now - 0.5) m.next = now + 0.08; // recover after the tab was throttled
        while (m.next < now + 0.12) {
          const bpm = m.level >= 2 ? 126 : 106;
          schedule(m.next, m.step);
          m.next += 30 / bpm; // eighth note
          m.step = (m.step + 1) % 64;
        }
      } catch (e) { /* ignore */ }
    }, 25);
  }

  /** Musical intensity: 0 calm, 1 combat, 2 boss; `low` adds the low-health tremolo. */
  setIntensity(level, opts = {}) {
    const lv = Math.max(0, Math.min(2, level | 0));
    const low = !!opts.low;
    // called every frame from the host loop: only touch the audio graph when the state actually changes
    if (lv === this._intensityLevel && low === this._intensityLow && this._intensitySet) return;
    this._intensitySet = true;
    this._intensityLevel = lv; this._intensityLow = low;
    if (!this.ctx) return;
    if (!this.music) this._startMusic();
    const m = this.music; if (!m) return;
    m.level = lv;
    const t = this.ctx.currentTime;
    // cancel any pending ramp before scheduling the next one so targets do not pile up in the timeline
    for (const [g, v, tau] of [[m.pulse.gain, lv >= 1 ? (lv >= 2 ? 0.72 : 0.85) : 0, 0.22], [m.boss.gain, lv >= 2 ? 0.85 : 0, 0.22], [m.calm.gain, lv >= 1 ? 0.32 : 0.55, 0.4], [m.tension.gain, low ? 0.85 : 0, 0.35]]) {
      try { g.cancelScheduledValues(t); g.setTargetAtTime(v, t, tau); } catch (e) { /* ignore */ }
    }
  }

  _note(type, freq, dur, gain, when, attack = 0.02, dest = null, cutoff = 0) {
    try {
      const c = this.ctx; if (!c) return;
      const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, when);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), when + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      let node = o;
      if (cutoff > 0) {
        const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(cutoff, when); f.Q.value = 0.7;
        o.connect(f); node = f;
      }
      node.connect(g).connect(dest || this.master);
      o.start(when); o.stop(when + dur + 0.05);
    } catch (e) { /* ignore */ }
  }
  _kick(when, gain, dest) {
    try {
      const c = this.ctx; if (!c) return;
      const o = c.createOscillator(); const g = c.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(96, when); o.frequency.exponentialRampToValueAtTime(42, when + 0.16);
      g.gain.setValueAtTime(Math.max(0.0002, gain), when); g.gain.exponentialRampToValueAtTime(0.0001, when + 0.24);
      o.connect(g).connect(dest || this.master); o.start(when); o.stop(when + 0.3);
    } catch (e) { /* ignore */ }
  }
  _hat(when, gain, dest) {
    this._drum(when, gain, 6800, 'highpass', 0.05, 0.06, dest);
  }
  _tick(when, gain, dest) {
    this._drum(when, gain, 2400, 'bandpass', 5.5, 0.07, dest);
  }
  _drum(when, gain, freq, type, q, dur, dest) {
    try {
      const c = this.ctx; if (!c || !this.noiseBuffer) return;
      const src = c.createBufferSource(); src.buffer = this.noiseBuffer;
      const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = c.createGain();
      g.gain.setValueAtTime(Math.max(0.0002, gain), when); g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      src.connect(f).connect(g).connect(dest || this.master);
      src.start(when, Math.random() * 0.6); src.stop(when + dur + 0.03);
    } catch (e) { /* ignore */ }
  }

  _tone(type, f0, f1, dur, gain, when = 0, attack = 0.006) {
    if (!this.ctx) return;
    try {
      const c = this.ctx; const t = c.currentTime + when;
      const o = c.createOscillator(); const g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(Math.max(20, f0), t);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(this.master);
      o.start(t); o.stop(t + dur + 0.03);
    } catch (e) { /* ignore */ }
  }

  _noise(dur, gain, type, f0, f1, q = 0.9, when = 0, attack = 0.005) {
    if (!this.ctx) return;
    try {
      const c = this.ctx; const t = c.currentTime + when;
      const src = c.createBufferSource(); src.buffer = this.noiseBuffer;
      src.loop = true; src.loopStart = 0; src.loopEnd = this.noiseBuffer.duration;
      const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
      f.frequency.setValueAtTime(Math.max(30, f0), t);
      f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f).connect(g).connect(this.master);
      const offset = Math.random() * 0.9;
      src.start(t, offset); src.stop(t + dur + 0.05);
    } catch (e) { /* ignore */ }
  }

  // Throttle identical spammy sounds (burn ticks, multi-hit events) slightly.
  _gate(name, ms) {
    const now = performance.now();
    if (now - (this._last.get(name) || 0) < ms) return false;
    this._last.set(name, now); return true;
  }

  play(name, opt = {}) {
    if (!this.ctx || this.muted) return;
    this.resume();
    const r = Math.random();
    switch (name) {
      case 'ui': this._tone('triangle', 660, 880, 0.07, 0.08); break;
      case 'slash1':
        // whoosh swells into the contact at 0.16 s, not at button-down
        this._noise(0.18, 0.24, 'bandpass', 2400 + r * 400, 700, 1.3, 0.085, 0.06);
        this._tone('sine', 165, 72, 0.13, 0.12, 0.1, 0.02); break;
      case 'slash2':
        this._noise(0.19, 0.25, 'bandpass', 1400 + r * 400, 2600, 1.2, 0.095, 0.06);
        this._tone('triangle', 220, 110, 0.13, 0.1, 0.11, 0.02); break;
      case 'cleave':
        // heavy lift, then a deep sweeping whoosh that lands on the slam at 0.34 s
        this._noise(0.26, 0.09, 'lowpass', 140, 280, 1.0, 0, 0.16);
        this._noise(0.36, 0.4, 'lowpass', 780, 1800, 1.2, 0.13, 0.15);
        this._noise(0.22, 0.2, 'bandpass', 3000, 900, 1.6, 0.19, 0.1);
        this._tone('sawtooth', 108, 44, 0.32, 0.18, 0.2, 0.08); break;
      case 'cleaveSlam':
        this._noise(0.34, 0.32, 'lowpass', 720, 110, 0.9, 0, 0.008);
        this._tone('sine', 86, 32, 0.4, 0.36, 0, 0.006);
        this._noise(0.14, 0.16, 'bandpass', 2300, 700, 1.3, 0.008, 0.004); break;
      case 'hit':
        if (!this._gate('hit', 28)) break;
        this._noise(0.1, 0.3, 'bandpass', 1500 + r * 600, 420, 0.8);
        this._tone('sine', 150 + r * 24, 48, 0.15, 0.28);
        this._tone('triangle', 520, 190, 0.06, 0.08); break;
      case 'heavyhit':
        this._noise(0.24, 0.42, 'lowpass', 1700, 160, 0.7);
        this._tone('sine', 104, 30, 0.3, 0.42);
        this._tone('triangle', 360, 130, 0.16, 0.1, 0.015);
        this._noise(0.09, 0.2, 'bandpass', 2800, 1200, 1.2, 0, 0.004); break;
      case 'burn':
        if (!this._gate('burn', 70)) break;
        this._noise(0.09, 0.06, 'highpass', 2400, 4200, 0.6); break;
      case 'dash':
        this._noise(0.20, 0.19, 'bandpass', 520, 2500, 1.1);
        this._noise(0.16, 0.1, 'highpass', 1800, 900, 0.8, 0.2); break;
      case 'fireCast':
        this._noise(0.26, 0.2, 'bandpass', 520, 1500, 0.9);
        this._tone('sawtooth', 160, 300, 0.22, 0.07); break;
      case 'fireHit':
        this._noise(0.46, 0.42, 'lowpass', 1100, 140, 0.7);
        this._tone('sine', 105, 34, 0.46, 0.4);
        this._tone('sawtooth', 210, 70, 0.24, 0.1);
        for (let i = 0; i < 4; i++) this._noise(0.05, 0.1, 'highpass', 1800 + r * 800, 3000, 0.5, 0.06 + i * 0.07 + r * 0.03);
        break;
      case 'frostCast':
        this._tone('sine', 1900, 2350, 0.16, 0.055); this._tone('sine', 2850, 2500, 0.18, 0.04, 0.01);
        this._noise(0.2, 0.09, 'highpass', 3200, 5200, 0.8); break;
      case 'frostHit':
        this._noise(0.16, 0.24, 'highpass', 3600, 1800, 0.8);
        this._noise(0.3, 0.14, 'bandpass', 6800, 2700, 2.2, 0.02);
        this._tone('sine', 2100, 1500, 0.24, 0.075); this._tone('sine', 3150, 2420, 0.3, 0.055, 0.015);
        this._tone('triangle', 420, 170, 0.2, 0.1); break;
      case 'boltCast':
        this._noise(0.14, 0.26, 'highpass', 2400, 900, 0.9);
        this._tone('sawtooth', 1500, 220, 0.12, 0.15);
        this._tone('square', 92, 52, 0.2, 0.1); break;
      case 'boltHop': {
        const hop = Math.max(0, Math.min(4, opt.hop || 0));
        const d = hop * 0.032;
        this._noise(0.10, 0.2 - hop * 0.015, 'highpass', 2600 + hop * 350, 1200, 0.8, d);
        this._tone('sawtooth', 1700 + r * 300, 260 + hop * 30, 0.11, 0.11 - hop * 0.01, d);
        this._tone('sine', 130 - hop * 8, 70, 0.14, 0.12, d);
        break;
      }
      case 'boltRestrike':
        this._noise(0.16, 0.22, 'highpass', 3200, 1100, 0.8);
        this._tone('square', 1100, 180, 0.16, 0.11);
        this._tone('sawtooth', 84, 48, 0.26, 0.14); break;
      case 'spawn':
        if (!this._gate('spawn', 80)) break;
        this._tone('sine', 160, 240, 0.22, 0.05, 0, 0.03);
        this._noise(0.22, 0.07, 'bandpass', 420, 900, 1.4, 0, 0.05); break;
      case 'orbCast':
        this._tone('sine', 310, 220, 0.38, 0.075); this._tone('triangle', 470, 330, 0.42, 0.04);
        this._noise(0.35, 0.06, 'bandpass', 600, 900, 2.0); break;
      case 'orbBreak':
        this._noise(0.08, 0.1, 'bandpass', 900, 400, 1.8); this._tone('sine', 260, 140, 0.1, 0.07); break;
      case 'windup':
        this._tone('sawtooth', 54, 96, 0.4, 0.09, 0, 0.12);
        this._noise(0.38, 0.07, 'bandpass', 200, 540, 1.6, 0, 0.1); break;
      case 'windupBig':
        this._tone('sawtooth', 42, 74, 0.8, 0.13, 0, 0.2);
        this._noise(0.78, 0.11, 'bandpass', 140, 420, 1.5, 0, 0.2); break;
      case 'strike':
        if (!this._gate('strike', 35)) break;
        this._noise(0.13, 0.18, 'bandpass', 900, 240, 1.0);
        this._tone('sawtooth', 130, 60, 0.14, 0.1); break;
      case 'slam':
        this._noise(0.42, 0.42, 'lowpass', 420, 70, 0.8);
        this._tone('sine', 74, 28, 0.5, 0.42);
        this._noise(0.2, 0.18, 'bandpass', 1400, 300, 0.7, 0.01); break;
      case 'hurt':
        this._tone('sawtooth', 180, 70, 0.2, 0.19);
        this._noise(0.14, 0.26, 'lowpass', 1200, 240, 0.7);
        this._tone('sine', 70, 40, 0.2, 0.24); break;
      case 'die':
        if (!this._gate('die', 35)) break;
        this._noise(0.26, 0.16, 'bandpass', 850, 200, 0.8);
        this._tone('sine', 200 + r * 40, 58, 0.24, 0.13); break;
      case 'door':
        this._tone('sine', 98, 65, 0.55, 0.22); this._tone('triangle', 196, 147, 0.42, 0.07, 0.03);
        this._noise(0.5, 0.1, 'lowpass', 520, 140, 0.9, 0, 0.08); break;
      case 'ascend':
        [392, 523.25, 659.25, 987.77].forEach((f, i) => { this._tone('triangle', f, f, 0.5, 0.075, i * 0.055, 0.02); this._tone('sine', f * 2, f * 2, 0.4, 0.03, i * 0.055 + 0.02); });
        this._noise(0.5, 0.08, 'highpass', 2500, 6500, 0.8, 0.08, 0.12); break;
      case 'pickup':
        this._tone('sine', 880, 880, 0.14, 0.09); this._tone('sine', 1318, 1318, 0.26, 0.085, 0.07);
        this._tone('triangle', 1760, 1760, 0.2, 0.04, 0.1); break;
      case 'pickupAsh':
        this._tone('sine', 392, 523, 0.16, 0.1); this._tone('triangle', 784, 784, 0.24, 0.06, 0.05);
        this._noise(0.14, 0.08, 'bandpass', 1400, 2600, 1.2, 0.02); break;
      case 'pickupShard':
        this._tone('sine', 1318, 1760, 0.16, 0.09); this._tone('triangle', 2637, 2637, 0.22, 0.045, 0.04);
        this._tone('sine', 987, 987, 0.1, 0.05, 0.0); break;
      case 'dashReady':
        this._tone('sine', 620, 930, 0.1, 0.03); break;
      case 'wave':
        this._tone('sine', 55, 54, 2.2, 0.22, 0, 0.05);
        this._tone('sine', 110.4, 109, 2.0, 0.1, 0.02, 0.05);
        this._tone('triangle', 164.8, 163, 1.8, 0.06, 0.03, 0.04);
        this._noise(1.5, 0.12, 'lowpass', 180, 560, 0.8, 0.05, 0.3);
        this._tone('sine', 440, 440, 1.2, 0.035, 0.25, 0.02); break;
      case 'clear':
        [NOTE.c * 2, NOTE.g * 2, NOTE.c * 4].forEach((f, i) => this._tone('sine', f, f, 0.7, 0.075, i * 0.085, 0.015));
        this._noise(0.6, 0.06, 'bandpass', 1600, 3800, 1.0, 0, 0.1); break;
      case 'victory':
        [NOTE.c, NOTE.g, NOTE.c * 2, NOTE.e * 2, NOTE.g * 2, NOTE.c * 4].forEach((f, i) => {
          this._tone('triangle', f, f, 1.8, 0.1, i * 0.12, 0.03);
          this._tone('sine', f * 2, f * 2, 1.2, 0.035, i * 0.12 + 0.02, 0.03);
        });
        this._noise(1.6, 0.12, 'lowpass', 300, 1400, 0.6, 0.05, 0.4); break;
      case 'defeat':
        [NOTE.a, NOTE.f, NOTE.d, NOTE.c * 0.5].forEach((f, i) => this._tone('triangle', f, f * 0.96, 1.5, 0.11, i * 0.22, 0.04));
        this._tone('sine', 62, 34, 1.8, 0.26, 0, 0.05);
        this._noise(1.4, 0.12, 'lowpass', 600, 90, 0.7, 0, 0.3); break;
      case 'reactMelt':
        this._noise(0.5, 0.34, 'bandpass', 1800, 5200, 0.8, 0, 0.03);
        this._noise(0.36, 0.2, 'lowpass', 900, 180, 0.7, 0.02);
        this._tone('sine', 520, 180, 0.34, 0.09, 0, 0.02);
        this._tone('triangle', 180, 70, 0.3, 0.14); break;
      case 'reactOverload':
        this._noise(0.44, 0.4, 'lowpass', 2200, 120, 0.7, 0, 0.005);
        this._tone('sine', 120, 32, 0.5, 0.36);
        this._tone('sawtooth', 880, 90, 0.26, 0.14);
        this._tone('square', 1400, 200, 0.18, 0.07, 0.02);
        for (let i = 0; i < 3; i++) this._noise(0.07, 0.12, 'highpass', 2600, 1500, 0.8, 0.08 + i * 0.08); break;
      case 'reactSuperconduct':
        this._noise(0.34, 0.26, 'highpass', 3000, 6200, 0.9, 0, 0.01);
        this._tone('sine', 2600, 1300, 0.3, 0.08);
        this._tone('triangle', 320, 120, 0.26, 0.12);
        this._noise(0.4, 0.16, 'bandpass', 4800, 1800, 1.8, 0.03); break;
      case 'block':
        if (!this._gate('block', 40)) break;
        this._noise(0.1, 0.22, 'bandpass', 2600, 900, 2.2);
        this._tone('triangle', 720, 280, 0.12, 0.1);
        this._tone('square', 180, 120, 0.08, 0.06); break;
      case 'vowbreak':
        this._noise(0.9, 0.44, 'lowpass', 2600, 90, 0.7, 0, 0.01);
        this._tone('sine', 84, 26, 0.9, 0.42);
        this._tone('sawtooth', 420, 70, 0.5, 0.16);
        [NOTE.c * 2, NOTE.g * 2, NOTE.c * 4, NOTE.e * 4].forEach((f, i) => this._tone('triangle', f, f, 0.9, 0.07, 0.04 + i * 0.06, 0.02));
        this._noise(0.8, 0.16, 'highpass', 2200, 4200, 0.8, 0.05, 0.1); break;
      case 'bossPhase':
        this._tone('sawtooth', 46, 82, 1.1, 0.2, 0, 0.2);
        this._tone('sine', 36, 28, 1.3, 0.32, 0, 0.1);
        this._noise(0.9, 0.18, 'bandpass', 160, 620, 1.2, 0, 0.25);
        this._noise(0.5, 0.16, 'lowpass', 900, 120, 0.8, 0.12); break;
      case 'bossWindup':
        this._tone('sawtooth', 40, 68, 0.9, 0.16, 0, 0.22);
        this._tone('square', 62, 44, 0.7, 0.07, 0, 0.18);
        this._noise(0.85, 0.13, 'bandpass', 120, 380, 1.5, 0, 0.25); break;
      case 'blink':
        this._noise(0.22, 0.16, 'bandpass', 2600, 500, 1.4);
        this._tone('sine', 1300, 340, 0.22, 0.09); break;
      case 'boon':
        [NOTE.c * 2, NOTE.e * 2, NOTE.g * 2, NOTE.c * 4].forEach((f, i) => this._tone('sine', f, f, 0.6, 0.075, i * 0.06, 0.015));
        this._tone('triangle', NOTE.c * 2, NOTE.c * 2, 0.7, 0.05, 0, 0.03); break;
      case 'draft':
        [NOTE.e, NOTE.g, NOTE.b * 2].forEach((f, i) => this._tone('triangle', f, f, 0.9, 0.06, i * 0.1, 0.05));
        this._noise(0.8, 0.06, 'highpass', 3200, 5200, 0.8, 0.05, 0.15); break;
      case 'story':
        [NOTE.c, NOTE.g, NOTE.e * 2, NOTE.b * 2].forEach((f, i) => this._tone('sine', f, f, 2.2, 0.07, i * 0.14, 0.08));
        this._tone('sine', 55, 55, 2.6, 0.18, 0, 0.12);
        this._noise(1.8, 0.08, 'bandpass', 420, 1400, 0.9, 0.05, 0.3); break;
      case 'bossDie':
        this._noise(1.5, 0.45, 'lowpass', 1800, 60, 0.7, 0, 0.02);
        this._tone('sine', 74, 22, 1.4, 0.46);
        this._tone('sawtooth', 320, 48, 0.7, 0.16);
        [NOTE.c, NOTE.g, NOTE.e * 2].forEach((f, i) => this._tone('triangle', f, f, 1.5, 0.08, 0.25 + i * 0.1, 0.04));
        this._noise(1.1, 0.14, 'highpass', 2200, 4800, 0.8, 0.25, 0.2); break;
      default: break;
    }
  }
}
