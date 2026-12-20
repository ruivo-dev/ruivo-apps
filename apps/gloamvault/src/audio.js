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

    // Gentle glue so stacked effects never clip.
    this.comp = this.ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.knee.value = 18;
    this.comp.ratio.value = 5;
    this.comp.attack.value = 0.004;
    this.comp.release.value = 0.18;
    this.comp.connect(this.master);

    this.sfx = this.ctx.createGain();
    this.sfx.gain.value = 0.55;
    this.sfx.connect(this.comp);

    this.music = this.ctx.createGain();
    this.music.gain.value = 0.16;
    this.music.connect(this.comp);

    // Generated room reverb: a decaying noise impulse through a convolver.
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * 1.5);
    const impulse = this.ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.4;
      }
    }
    this.reverb = this.ctx.createConvolver();
    this.reverb.buffer = impulse;
    this.reverbGain = this.ctx.createGain();
    this.reverbGain.gain.value = 0.22;
    this.reverb.connect(this.reverbGain);
    this.reverbGain.connect(this.comp);
    this.reverbSend = this.ctx.createGain();
    this.reverbSend.gain.value = 0.3;
    this.reverbSend.connect(this.reverb);

    // Dotted delay for the music box arpeggio.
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
    if (this.reverbSend) g.connect(this.reverbSend);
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
    if (this.reverbSend) g.connect(this.reverbSend);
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
      case "ability-warden":
        this.tone({ freq: 90, type: "sawtooth", dur: 0.5, gain: 0.16, slideTo: 40 });
        this.noise({ dur: 0.4, gain: 0.16, freq: 400, q: 0.7 });
        this.chord([147, 220, 294], { dur: 0.7, gain: 0.06, type: "triangle" });
        break;
      case "ability-strider":
        for (let i = 0; i < 5; i++) {
          this.tone({ freq: 1200 + i * 180, type: "square", dur: 0.06, gain: 0.04, when: i * 0.035, slideTo: 600 });
        }
        this.noise({ dur: 0.22, gain: 0.1, freq: 2600, q: 1.4 });
        break;
      case "ability-emberwright":
        this.tone({ freq: 320, type: "sine", dur: 0.5, gain: 0.12, slideTo: 640 });
        this.chord([440, 554, 660, 880], { dur: 0.8, gain: 0.05, type: "sine" });
        this.noise({ dur: 0.5, gain: 0.1, freq: 1800, q: 0.8 });
        break;
      case "coin":
        this.tone({ freq: 1320, type: "square", dur: 0.05, gain: 0.04 });
        this.tone({ freq: 1760, type: "square", dur: 0.09, gain: 0.035, when: 0.035 });
        break;
      case "heartbeat":
        this.tone({ freq: 62, type: "sine", dur: 0.1, gain: 0.16, slideTo: 40 });
        this.tone({ freq: 54, type: "sine", dur: 0.12, gain: 0.12, when: 0.16, slideTo: 36 });
        break;
      case "tell":
        this.tone({ freq: 1480, type: "sine", dur: 0.12, gain: 0.05, slideTo: 1180 });
        this.tone({ freq: 2960, type: "sine", dur: 0.06, gain: 0.02 });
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
    this.musicTimer = setInterval(() => this.playMusicStep(), 500);
    this.playMusicStep();
  }

  stopMusic() {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
  }

  // Layers adapt on the next step instead of restarting the loop.
  setMood(mood) {
    this.mood = mood;
  }

  setLowHp(active) {
    if (active === this.lowHp) return;
    this.lowHp = active;
    if (active && this.ctx) {
      this.lowHpTimer = setInterval(() => this.play("heartbeat"), 760);
    } else if (this.lowHpTimer) {
      clearInterval(this.lowHpTimer);
      this.lowHpTimer = null;
    }
  }

  setVolumes({ music, sfx } = {}) {
    if (typeof music === "number" && this.music) this.music.gain.value = music;
    if (typeof sfx === "number" && this.sfx) this.sfx.gain.value = sfx;
  }

  playMusicStep() {
    if (!this.ctx || this.muted) return;
    const boss = this.mood === "boss";
    const s = this.step++;
    const scale = boss
      ? [55, 65.4, 82.4, 98, 110, 130.8]
      : [110, 130.8, 164.8, 196, 220, 261.6, 329.6, 392];

    if (s % 8 === 0) {
      this.tone({
        freq: boss ? 41.2 : 55,
        type: "sine",
        dur: 3.6,
        gain: boss ? 0.07 : 0.05,
        dest: this.music,
      });
      this.tone({
        freq: boss ? 82.4 : 110,
        type: "triangle",
        dur: 3.0,
        gain: 0.02,
        dest: this.music,
      });
    }

    if (boss || s % 2 === 0) {
      const note = scale[(s * 3) % scale.length];
      this.tone({
        freq: note,
        type: boss ? "sawtooth" : "triangle",
        dur: boss ? 0.4 : 0.9,
        gain: boss ? 0.05 : 0.035,
        dest: this.music,
      });
      this.tone({
        freq: note,
        type: "sine",
        dur: boss ? 0.4 : 0.9,
        gain: 0.02,
        dest: this.delay,
      });
    }

    if (boss && s % 2 === 1) {
      this.tone({
        freq: 70,
        type: "sine",
        dur: 0.12,
        gain: 0.08,
        slideTo: 40,
        dest: this.music,
      });
    }

    if (!boss && s % 4 === 2) {
      this.tone({
        freq: scale[(s + 3) % scale.length] * 2,
        type: "sine",
        dur: 0.7,
        gain: 0.015,
        dest: this.delay,
      });
    }
  }
}

export const audio = new AudioEngine();
