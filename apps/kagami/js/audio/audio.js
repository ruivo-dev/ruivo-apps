// KAGAMI · audio system facade.
//
// Owns the AudioContext, the mix graph, the settings and the voice cap, and
// hands the public contract (init / sfx / music / setVolume / duck) to the game.
//
//   sfx ──┬─────────────────────────────┐
//         └─ send ─┐                     │
//   music ─ duck ──┼── master ─ mute ─ limiter ─ analyser ─ destination
//                │  └─ send ─ convolver ─ reverb return ─┘
//
// Everything is generated at runtime; no audio files exist in the project.

import { createKit, makeRng, makeSoftClipCurve, Voice } from './synth.js';
import { SFX } from './sfx.js';
import { MusicEngine, MUSIC_STATES, REGIONS } from './music.js';

const STORAGE_KEY = 'kagami.audio.settings';

const DEFAULTS = Object.freeze({
  master: 0.8,
  music: 0.7,
  sfx: 0.85,
  muted: false,
  reducedCues: false,
});

function clamp01(value) {
  const v = Number(value);
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function loadSettings() {
  const out = { ...DEFAULTS };
  try {
    const raw = globalThis.localStorage && globalThis.localStorage.getItem(STORAGE_KEY);
    if (!raw) return out;
    const saved = JSON.parse(raw);
    for (const key of Object.keys(DEFAULTS)) {
      if (typeof saved[key] === typeof DEFAULTS[key]) out[key] = saved[key];
    }
    out.master = clamp01(out.master);
    out.music = clamp01(out.music);
    out.sfx = clamp01(out.sfx);
    out.muted = !!out.muted;
    out.reducedCues = !!out.reducedCues;
  } catch (e) {
    return { ...DEFAULTS };
  }
  return out;
}

function isMobile() {
  return typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
}

export class AudioSystem {
  constructor() {
    this.ctx = null;
    this.kit = null;
    this.ready = false;
    this.settings = loadSettings();
    this.voices = [];
    this.voiceCap = 16;
    this.rng = makeRng(0x2f6e2b1);
    this.lastCue = new Map();
    this.autoPump = true;
    this._pumpId = 0;
    this._pendingMusic = null;
    this._hiddenSuspend = false;
    this._onVisibility = null;
    this.analyser = null;
    this.musicEngine = null;
  }

  // -- lifecycle ------------------------------------------------------------

  // Create the context and mix graph. Call from a user gesture; calling again
  // resumes a suspended context and is otherwise a no-op.
  init() {
    if (this.ctx) {
      this._unlock();
      return this.ctx;
    }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return null;
    const ctx = new AC();
    this.ctx = ctx;
    this.kit = createKit(ctx);
    this.voiceCap = isMobile() ? 8 : 16;

    const master = ctx.createGain();
    const mute = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 0;
    limiter.ratio.value = 16;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.18;
    master.connect(mute);
    mute.connect(limiter);

    const clip = ctx.createWaveShaper();
    clip.curve = makeSoftClipCurve(0.98, 0.75);
    clip.oversample = 'none';
    limiter.connect(clip);

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.6;
    clip.connect(analyser);
    analyser.connect(ctx.destination);

    this.master = master;
    this.muteGain = mute;
    this.limiter = limiter;
    this.analyser = analyser;

    this.musicBus = ctx.createGain();
    this.sfxBus = ctx.createGain();
    this.duckGain = ctx.createGain();
    this.musicBus.connect(this.duckGain);
    this.duckGain.connect(master);
    this.sfxBus.connect(master);

    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.kit.reverb;
    this.reverbReturn = ctx.createGain();
    this.reverbReturn.gain.value = 0.5;
    this.reverb.connect(this.reverbReturn);
    this.reverbReturn.connect(master);
    this.musicSend = ctx.createGain();
    this.musicSend.gain.value = 0.16;
    this.musicSend.connect(this.reverb);
    this.sfxSend = ctx.createGain();
    this.sfxSend.gain.value = 0.2;
    this.sfxSend.connect(this.reverb);
    this.duckGain.connect(this.musicSend);
    this.sfxBus.connect(this.sfxSend);

    this.musicEngine = new MusicEngine(this.kit, this.musicBus);

    this._applySettings(true);
    this._installVisibility();
    this.ready = true;

    const pending = this._pendingMusic;
    this._pendingMusic = null;
    if (pending) this.music(pending.track, pending.opts);

    this._unlock();
    return ctx;
  }

  _unlock() {
    if (!this.ctx || this.ctx.state === 'running') return;
    try {
      const p = this.ctx.resume();
      if (p && p.catch) p.catch(() => { /* needs a gesture; caller retries */ });
    } catch (e) { /* no gesture yet */ }
  }

  _installVisibility() {
    if (typeof document === 'undefined' || this._onVisibility) return;
    this._onVisibility = () => {
      if (!this.ctx) return;
      if (document.hidden) {
        if (this.ctx.state === 'running') {
          this._hiddenSuspend = true;
          this.ctx.suspend().catch(() => { /* ignore */ });
        }
      } else if (this._hiddenSuspend) {
        this._hiddenSuspend = false;
        this.ctx.resume()
          .then(() => { if (this.musicEngine) this.musicEngine.resync(); })
          .catch(() => { /* needs a gesture */ });
      }
    };
    document.addEventListener('visibilitychange', this._onVisibility);
  }

  isReady() {
    return this.ready && !!this.ctx;
  }

  // -- sound effects ---------------------------------------------------------

  sfx(name, opts = {}) {
    const def = SFX[name];
    if (!def || !this.ready || this.settings.muted) return false;
    if (this.settings.reducedCues && def.priority < 3) return false;
    const now = this.ctx.currentTime;
    const throttle = this.settings.reducedCues ? 0.07 : 0.03;
    const last = this.lastCue.get(name);
    if (last != null && now - last < throttle) return false;
    this.lastCue.set(name, now);

    this._prune(now);
    if (this.voices.length >= this.voiceCap) this._steal();

    const jitter = this.settings.reducedCues ? 0.02 : 0.05;
    const pitch = 1 + (this.rng() * 2 - 1) * jitter;
    const voice = new Voice(this.kit, this.sfxBus);
    voice.out.gain.value = clamp01(opts.volume == null ? 1 : opts.volume);
    const pan = Number(opts.pan);
    if (Number.isFinite(pan) && pan !== 0) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = pan < -1 ? -1 : pan > 1 ? 1 : pan;
      voice.out.disconnect();
      voice.out.connect(panner);
      panner.connect(this.sfxBus);
      voice.attach(panner);
    }
    def.play(voice, now + 0.004, { pitch, ...opts });
    this.voices.push({ voice, priority: def.priority, start: now });
    if (def.duck && !this.settings.reducedCues) this.duck(def.duck, 0.45);
    return true;
  }

  _prune(now) {
    let w = 0;
    for (let i = 0; i < this.voices.length; i++) {
      const entry = this.voices[i];
      if (entry.voice.out && entry.voice.endTime > now) this.voices[w++] = entry;
    }
    this.voices.length = w;
  }

  _steal() {
    let idx = 0;
    for (let i = 1; i < this.voices.length; i++) {
      if (this.voices[i].priority < this.voices[idx].priority) idx = i;
    }
    const entry = this.voices[idx];
    this.voices.splice(idx, 1);
    entry.voice.kill();
  }

  getVoiceCount() {
    if (this.ctx) this._prune(this.ctx.currentTime);
    return this.voices.length;
  }

  // -- music ----------------------------------------------------------------

  music(track, opts = {}) {
    if (!this.ready) {
      this._pendingMusic = { track, opts };
      return false;
    }
    const engine = this.musicEngine;
    const fade = (opts.fade == null ? 800 : opts.fade) / 1000;
    if (track == null) {
      engine.stop(fade);
      return true;
    }
    if (!REGIONS[track]) return false;
    if (engine.playing) {
      if (engine.track === track) {
        if (opts.state) engine.setState(opts.state);
        return true;
      }
      engine.setTrack(track, { fade });
      if (opts.state) engine.setState(opts.state);
    } else {
      engine.start(track, { state: opts.state || 'explore', fade });
    }
    this._pump();
    return true;
  }

  setMusicState(state) {
    if (!MUSIC_STATES.includes(state)) return false;
    if (this.ready && this.musicEngine.playing) return this.musicEngine.setState(state);
    if (this._pendingMusic) this._pendingMusic.opts.state = state;
    return false;
  }

  getMusicInfo() {
    return this.musicEngine ? this.musicEngine.info() : null;
  }

  // -- mix ------------------------------------------------------------------

  setVolume(bus, value) {
    const v = clamp01(value);
    if (!(bus in { master: 1, music: 1, sfx: 1 })) return false;
    this.settings[bus] = v;
    if (this.ready) this._applyVolume(bus);
    this._save();
    return true;
  }

  setMuted(muted) {
    this.settings.muted = !!muted;
    if (this.ready) this.muteGain.gain.setTargetAtTime(this.settings.muted ? 0 : 1, this.ctx.currentTime, 0.02);
    this._save();
    return this.settings.muted;
  }

  setReducedCues(reduced) {
    this.settings.reducedCues = !!reduced;
    this._save();
    return this.settings.reducedCues;
  }

  // Duck the music under dialogue or hitstop. ms is the hold, depth the floor.
  duck(ms = 1200, depth = 0.3) {
    if (!this.ready) return false;
    const t = this.ctx.currentTime;
    const hold = Math.max(0.05, ms / 1000);
    const g = this.duckGain.gain;
    try {
      g.cancelScheduledValues(t);
      g.setTargetAtTime(clamp01(depth), t, 0.04);
      g.setTargetAtTime(1, t + hold, 0.3);
    } catch (e) { /* closed */ }
    return true;
  }

  getSettings() {
    return { ...this.settings };
  }

  applySettings(partial = {}) {
    for (const key of Object.keys(DEFAULTS)) {
      if (partial[key] == null) continue;
      if (typeof DEFAULTS[key] === 'boolean') this.settings[key] = !!partial[key];
      else this.settings[key] = clamp01(partial[key]);
    }
    if (this.ready) this._applySettings(false);
    this._save();
    return this.getSettings();
  }

  _applySettings(immediate) {
    const tau = immediate ? 0.01 : 0.04;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.settings.master, t, tau);
    this.musicBus.gain.setTargetAtTime(this.settings.music, t, tau);
    this.sfxBus.gain.setTargetAtTime(this.settings.sfx, t, tau);
    this.muteGain.gain.setTargetAtTime(this.settings.muted ? 0 : 1, t, 0.02);
  }

  _applyVolume(bus) {
    const t = this.ctx.currentTime;
    if (bus === 'master') this.master.gain.setTargetAtTime(this.settings.master, t, 0.03);
    if (bus === 'music') this.musicBus.gain.setTargetAtTime(this.settings.music, t, 0.03);
    if (bus === 'sfx') this.sfxBus.gain.setTargetAtTime(this.settings.sfx, t, 0.03);
  }

  _save() {
    try {
      if (globalThis.localStorage) {
        globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
      }
    } catch (e) { /* storage disabled */ }
  }

  // -- clock ----------------------------------------------------------------

  // Advance the music scheduler. Called by the internal rAF pump, or by the
  // game loop when it wants to own the clock.
  update() {
    if (!this.ready || !this.musicEngine) return 0;
    return this.musicEngine.update(this.ctx.currentTime);
  }

  _pump() {
    if (!this.autoPump || this._pumpId || typeof requestAnimationFrame === 'undefined') return;
    const tick = () => {
      this._pumpId = 0;
      this.update();
      if (this.musicEngine && this.musicEngine.playing) this._pumpId = requestAnimationFrame(tick);
    };
    this._pumpId = requestAnimationFrame(tick);
  }
}

// One shared system for the game. Tests and the lab can construct their own.
export const audio = new AudioSystem();
