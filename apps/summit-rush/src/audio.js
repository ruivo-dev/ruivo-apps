// Tiny WebAudio wind + chimes, synthesized live (no audio assets).

export class Sound {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.windGain = null;
    this.windFilter = null;
  }

  ensure() {
    if (this.ctx) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();

    const len = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 500;
    filter.Q.value = 0.4;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    src.connect(filter).connect(gain).connect(this.ctx.destination);
    src.start();
    this.windGain = gain;
    this.windFilter = filter;
  }

  setSpeed(speed, max = 112) {
    if (!this.ctx || !this.enabled) return;
    const t = Math.min(1, speed / max);
    this.windGain.gain.setTargetAtTime(0.02 + t * 0.16, this.ctx.currentTime, 0.1);
    this.windFilter.frequency.setTargetAtTime(320 + t * 1400, this.ctx.currentTime, 0.1);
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
    o.connect(g).connect(this.ctx.destination);
    o.start(when);
    o.stop(when + dur + 0.05);
  }

  ring() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.#blip(880, t, 0.18);
    this.#blip(1320, t + 0.07, 0.22);
  }

  crash() {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    this.#blip(120, t, 0.5, "sawtooth", 0.3);
    this.#blip(70, t + 0.03, 0.7, "triangle", 0.3);
    if (this.windGain) this.windGain.gain.setTargetAtTime(0, t, 0.05);
  }

  finish() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [523, 659, 784, 1046].forEach((f, i) => this.#blip(f, t + i * 0.12, 0.3));
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.ctx && this.windGain) {
      this.windGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
    return this.enabled;
  }
}
