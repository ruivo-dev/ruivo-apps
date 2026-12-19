// Procedural WebAudio soundtrack + SFX. No audio files, no dependencies.
// The context is created lazily on the first user gesture (browser policy).

import { loadSave, writeSave } from "./save.js";

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sfx = null;
    this.music = null;
    this.delay = null;
    this.feedback = null;
    this.muted = false;
    this.musicTimer = null;
    this.step = 0;
    this.mood = "calm";
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.muted = !!loadSave().muted;
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;
    this.master.connect(this.ctx.destination);

    this.sfx = this.ctx.createGain();
    this.sfx.gain.value = 0.55;
    this.sfx.connect(this.master);

    this.music = this.ctx.createGain();
    this.music.gain.value = 0.16;
    this.music.connect(this.master);

    // A dotted delay for the music box arpeggio.
    this.delay = this.ctx.createDelay(1.5);
    this.delay.delayTime.value = 0.46;
    this.feedback = this.ctx.createGain();
    this.feedback.gain.value = 0.34;
    this.delay.connect(this.feedback);
    this.feedback.connect(this.delay);
    this.delay.connect(this.music);
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.85;
    writeSave({ muted });
  }

  toggleMuted() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  tone({
    freq = 440,
    type = "sine",
    dur = 0.18,
    gain = 0.2,
    slideTo = 0,
    attack = 0.008,
    dest = null,
    when = 0,
  } = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(dest ?? this.sfx);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise({ dur = 0.12, gain = 0.15, freq = 1200, q = 1.2, dest = null } = {}) {
    if (!this.ctx) return;
    const n = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = freq;
    filter.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(dest ?? this.sfx);
    src.start();
  }

  chord(freqs, { type = "triangle", dur = 0.5, gain = 0.08, when = 0 } = {}) {
    freqs.forEach((f, i) =>
      this.tone({ freq: f, type, dur, gain, when: when + i * 0.03 }),
    );
  }

  play(name) {
    if (!this.ctx || this.muted) return;
    switch (name) {
      case "click":
        this.tone({ freq: 760, type: "square", dur: 0.05, gain: 0.05 });
        break;
      case "slash":
        this.noise({ dur: 0.1, gain: 0.16, freq: 2400, q: 0.8 });
        this.tone({ freq: 320, type: "sawtooth", dur: 0.09, gain: 0.05, slideTo: 120 });
        break;
      case "shoot":
        this.tone({ freq: 900, type: "square", dur: 0.07, gain: 0.05, slideTo: 340 });
        break;
      case "ember":
        this.tone({ freq: 520, type: "sine", dur: 0.16, gain: 0.08, slideTo: 760 });
        this.noise({ dur: 0.08, gain: 0.05, freq: 1800 });
        break;
      case "hit":
        this.noise({ dur: 0.05, gain: 0.14, freq: 900, q: 0.7 });
        this.tone({ freq: 150, type: "sine", dur: 0.08, gain: 0.12, slideTo: 60 });
        break;
      case "crit":
        this.noise({ dur: 0.06, gain: 0.18, freq: 1600, q: 0.8 });
        this.tone({ freq: 880, type: "square", dur: 0.1, gain: 0.07, slideTo: 440 });
        break;
      case "kill":
        this.noise({ dur: 0.16, gain: 0.14, freq: 700, q: 0.6 });
        this.tone({ freq: 220, type: "triangle", dur: 0.2, gain: 0.09, slideTo: 60 });
        break;
      case "hurt":
        this.tone({ freq: 200, type: "sawtooth", dur: 0.22, gain: 0.16, slideTo: 70 });
        this.noise({ dur: 0.14, gain: 0.12, freq: 500 });
        break;
      case "dash":
        this.noise({ dur: 0.16, gain: 0.12, freq: 900, q: 2.2 });
        break;
      case "ability":
        this.chord([220, 330, 440, 660], { dur: 0.6, gain: 0.07 });
        this.noise({ dur: 0.3, gain: 0.1, freq: 1400, q: 0.9 });
        break;
      case "pickup":
        this.tone({ freq: 660, type: "triangle", dur: 0.08, gain: 0.07 });
        this.tone({ freq: 990, type: "triangle", dur: 0.12, gain: 0.07, when: 0.06 });
        break;
      case "heart":
        this.chord([440, 554, 660], { dur: 0.3, gain: 0.07 });
        break;
      case "upgrade":
        [440, 554, 660, 880].forEach((f, i) =>
          this.tone({ freq: f, type: "triangle", dur: 0.35, gain: 0.07, when: i * 0.07 }),
        );
        break;
      case "door":
        this.tone({ freq: 120, type: "sine", dur: 0.5, gain: 0.12, slideTo: 60 });
        this.noise({ dur: 0.4, gain: 0.08, freq: 300, q: 0.5 });
        break;
      case "boss":
        this.tone({ freq: 70, type: "sawtooth", dur: 1.2, gain: 0.16, slideTo: 45 });
        this.noise({ dur: 1.0, gain: 0.12, freq: 200, q: 0.4 });
        break;
      case "descend":
        this.chord([330, 262, 196], { dur: 1.0, gain: 0.08, type: "sine" });
        this.noise({ dur: 0.8, gain: 0.08, freq: 250, q: 0.4 });
        break;
      case "death":
        this.chord([220, 185, 147, 110], { dur: 1.4, gain: 0.09, type: "sawtooth" });
        break;
      case "bossdown":
        [110, 165, 220, 330, 440].forEach((f, i) =>
          this.tone({ freq: f, type: "triangle", dur: 0.8, gain: 0.08, when: i * 0.1 }),
        );
        break;
      default:
        break;
    }
  }

  startMusic(mood = "calm") {
    this.mood = mood;
    if (!this.ctx || this.musicTimer) return;
    this.step = 0;
    const tick = () => this.playMusicStep();
    this.musicTimer = setInterval(tick, mood === "boss" ? 360 : 520);
    tick();
  }

  stopMusic() {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
  }

  setMood(mood) {
    if (this.mood === mood) return;
    this.mood = mood;
    this.stopMusic();
    this.startMusic(mood);
  }

  playMusicStep() {
    if (!this.ctx || this.muted) return;
    const boss = this.mood === "boss";
    const s = this.step++;
    // A minor-ish wander: sparse, low, and behind the action.
    const scale = boss
      ? [55, 65.4, 82.4, 98, 110, 130.8]
      : [110, 130.8, 164.8, 196, 220, 261.6, 329.6];
    const note = scale[(s * 3) % scale.length];
    if (s % 2 === 0) {
      this.tone({
        freq: note,
        type: boss ? "sawtooth" : "triangle",
        dur: boss ? 0.5 : 0.9,
        gain: boss ? 0.05 : 0.035,
        dest: this.music,
      });
      this.tone({
        freq: note,
        type: "sine",
        dur: boss ? 0.5 : 0.9,
        gain: 0.02,
        dest: this.delay,
      });
    }
    if (s % 8 === 0) {
      this.tone({
        freq: boss ? 41.2 : 55,
        type: "sine",
        dur: 2.4,
        gain: 0.05,
        dest: this.music,
      });
    }
    if (!boss && s % 4 === 2) {
      this.tone({
        freq: note * 2,
        type: "sine",
        dur: 0.6,
        gain: 0.015,
        dest: this.delay,
      });
    }
  }
}

export const audio = new AudioEngine();
