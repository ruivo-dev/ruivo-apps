// Tiny WebAudio synth. No assets: every cue is an oscillator/noise envelope.
// Started lazily on the first input, as browsers require.

export class Audio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.noiseBuf = null;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -6;
    comp.ratio.value = 12;
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.3;
    this.master.connect(comp);
    comp.connect(this.ctx.destination);

    const len = this.ctx.sampleRate * 0.5;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  tone(freq, dur, type = 'sine', vol = 0.2, slide = 0, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.master);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }

  noise(dur, vol = 0.2, freq = 1200, q = 0.7, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t0); src.stop(t0 + dur);
  }

  play(name, pitch = 0) {
    const p = 1 + pitch;
    switch (name) {
      case 'swing': this.noise(0.09, 0.10, 1800 * p, 1.2); break;
      case 'hit':
        this.noise(0.08, 0.22, 900 * p, 0.8);
        this.tone(140 * p, 0.1, 'square', 0.12, -60);
        break;
      case 'crit':
        this.noise(0.1, 0.24, 1200, 0.9);
        this.tone(320 * p, 0.12, 'square', 0.12, 180);
        this.tone(640 * p, 0.18, 'triangle', 0.08, 260, 0.02);
        break;
      case 'dash': this.noise(0.14, 0.12, 600, 0.6); this.tone(220, 0.12, 'sine', 0.06, -120); break;
      case 'cast':
        this.tone(300 * p, 0.22, 'sawtooth', 0.06, 260);
        this.tone(450 * p, 0.18, 'sine', 0.05, 320);
        break;
      case 'boom':
        this.noise(0.3, 0.3, 320, 0.5);
        this.tone(90 * p, 0.3, 'sine', 0.2, -50);
        break;
      case 'hurt':
        this.tone(180 * p, 0.18, 'square', 0.14, -90);
        this.noise(0.12, 0.16, 700, 0.7);
        break;
      case 'die':
        this.tone(240, 0.5, 'sawtooth', 0.1, -190);
        this.noise(0.4, 0.16, 400, 0.5);
        break;
      case 'pick': this.tone(520, 0.1, 'triangle', 0.1, 120); this.tone(780, 0.16, 'sine', 0.08, 160, 0.05); break;
      case 'ui': this.tone(440, 0.05, 'square', 0.05); break;
      case 'wave': this.tone(160, 0.3, 'sawtooth', 0.07, 60); this.noise(0.25, 0.08, 500, 0.5); break;
      case 'tele': this.tone(880, 0.08, 'sine', 0.05, 60); break;
      case 'select':
        this.tone(523 * p, 0.06, 'square', 0.05);
        this.tone(784 * p, 0.12, 'triangle', 0.06, 80, 0.04);
        break;
      case 'evolve':
        this.tone(392 * p, 0.10, 'triangle', 0.07, 60);
        this.tone(523 * p, 0.12, 'triangle', 0.06, 80, 0.08);
        this.tone(784 * p, 0.22, 'sine', 0.06, 120, 0.16);
        this.noise(0.18, 0.04, 3200, 1.4, 0.10);
        break;
      case 'bossphase':
        this.tone(70, 0.45, 'sawtooth', 0.16, -20);
        this.tone(140 * p, 0.30, 'square', 0.05, 30, 0.04);
        this.noise(0.40, 0.16, 240, 0.4);
        break;
      case 'bossdie':
        this.tone(120, 0.80, 'sawtooth', 0.15, -80);
        this.tone(240, 0.60, 'square', 0.06, -140, 0.08);
        this.noise(0.70, 0.20, 420, 0.4);
        this.noise(0.40, 0.10, 1600, 0.7, 0.20);
        break;
      case 'reaction':
        this.tone(560 * p, 0.09, 'square', 0.07, 240);
        this.tone(840 * p, 0.16, 'sine', 0.06, 320, 0.03);
        this.noise(0.10, 0.08, 1800, 0.9);
        break;
      case 'boon':
        this.tone(523 * p, 0.09, 'triangle', 0.07);
        this.tone(659 * p, 0.09, 'triangle', 0.06, 0, 0.06);
        this.tone(784 * p, 0.20, 'sine', 0.06, 40, 0.12);
        break;
      default: break;
    }
  }
}
