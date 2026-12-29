// DOMAIN EXPANSION — procedural WebAudio: every drone, gong, blade, boom and
// rift is synthesized from oscillators, noise and filters. The only recorded
// asset is the optional Malevolent Shrine voice clip
// (assets/audio/domain-expansion-full-line.mp3), scheduled on the AudioContext
// clock and routed through the same master gain so mute, ducking and stop-on-
// skip behave like every other sound. If the clip is missing, the original
// synth intro plays unchanged.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const VOICE_DELAY = 1.20; // seconds after Enter so "Domain Expansion" lands on the sign card

export class DomainAudio {
  constructor() {
    this.ctx = null; this.muted = false; this.ready = false;
    this.domain = 0; this.mode = 'menu';
    this.master = null; this.sfx = null; this.reverb = null; this.noiseBuf = null;
    this.amb = null; this.ambTimer = null; this.lastWhoosh = 0; this.lastHit = 0; this.lastPulse = 0;
    this.voiceBytes = null; this.voicePromise = null; this.voiceBuf = null; this.voiceDuration = 0;
    this.voiceNodes = []; this.voiceEnd = 0; this.voicePending = null; this._decodingVoice = false;
  }

  // ------------------------------------------------------------ Sukuna voice clip
  preloadVoice() {
    if (this.voicePromise) return;
    const url = new URL('../assets/audio/domain-expansion-full-line.mp3', import.meta.url).href;
    this.voicePromise = fetch(url, { cache: 'force-cache' })
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); })
      .then((b) => { this.voiceBytes = b; this._decodeVoice(); })
      .catch((e) => { console.warn('Domain line clip unavailable; using synth intro:', e.message || e); this.voicePromise = null; });
  }

  _decodeVoice() {
    if (!this.ctx || !this.voiceBytes || this.voiceBuf || this._decodingVoice) return;
    this._decodingVoice = true;
    const done = (buf) => {
      this._decodingVoice = false;
      if (buf && !this.voiceBuf) { this.voiceBuf = buf; this.voiceDuration = buf.duration; }
      if (this.voiceBuf && this.voicePending !== null) {
        const remaining = Math.max(0, (this.voicePending - performance.now()) / 1000);
        this.voicePending = null;
        this._scheduleVoice(remaining);
      }
    };
    const fail = (e) => { this._decodingVoice = false; console.warn('Domain line clip decode failed; using synth intro:', e && e.message ? e.message : e); };
    try {
      const p = this.ctx.decodeAudioData(this.voiceBytes.slice(0), done, fail);
      if (p && p.then) p.then(done).catch(fail);
    } catch (e) { fail(e); }
  }

  voiceLoaded() { return !!this.voiceBuf; }
  isVoiceActive() { return this.voiceNodes.length > 0 && !!this.ctx && this.ctx.currentTime < this.voiceEnd; }

  _scheduleVoice(delay) {
    if (!this.ready || !this.ctx || !this.voiceBuf) return false;
    try {
      const ctx = this.ctx, t0 = ctx.currentTime + Math.max(0, delay);
      const src = ctx.createBufferSource(); src.buffer = this.voiceBuf;
      const g = ctx.createGain(); g.gain.value = 0.92;
      src.connect(g); g.connect(this.master);
      src.start(t0);
      const rec = { src, g, until: t0 + this.voiceBuf.duration + 0.1 };
      this.voiceNodes.push(rec);
      this.voiceEnd = Math.max(this.voiceEnd, rec.until);
      src.onended = () => { this.voiceNodes = this.voiceNodes.filter((n) => n !== rec); try { g.disconnect(); } catch (e) { /* ignore */ } };
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return true;
    } catch (e) { console.warn('Domain line clip schedule failed:', e); return false; }
  }

  playDomainLine(domain, delay = VOICE_DELAY) {
    if (domain !== 0 || !this.ready || !this.ctx) return false;
    this.stopVoice(0.05);
    if (!this.voiceBuf) { this.voicePending = performance.now() + Math.max(0, delay) * 1000; return false; }
    return this._scheduleVoice(delay);
  }

  stopVoice(fade = 0.08) {
    this.voicePending = null;
    if (!this.ctx || !this.voiceNodes.length) { this.voiceNodes = []; this.voiceEnd = 0; return; }
    const ctx = this.ctx, t = ctx.currentTime, nodes = this.voiceNodes;
    this.voiceNodes = []; this.voiceEnd = 0;
    for (const n of nodes) {
      try {
        const g = n.g.gain; g.cancelScheduledValues(t); g.setValueAtTime(Math.max(0.0001, g.value), t); g.linearRampToValueAtTime(0.0001, t + Math.max(0.01, fade));
        n.src.stop(t + Math.max(0.02, fade) + 0.02);
      } catch (e) { try { n.src.stop(); } catch (e2) { /* ignore */ } }
    }
  }

  unlock() {
    this.preloadVoice();
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      const ctx = this.ctx = new AC();
      this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.62;
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 16; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.18;
      this.master.connect(comp); comp.connect(ctx.destination);
      // SFX bus with a generated plate-ish reverb send
      this.sfx = ctx.createGain(); this.sfx.gain.value = 0.95; this.sfx.connect(this.master);
      const conv = ctx.createConvolver();
      const len = Math.floor(ctx.sampleRate * 2.2); const ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) { const t = i / len; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 2.6) * (i < 200 ? 0.2 : 1); } }
      conv.buffer = ir; const wet = ctx.createGain(); wet.gain.value = 0.3; conv.connect(wet); wet.connect(this.master); this.reverb = conv;
      // shared white noise
      const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const nd = nb.getChannelData(0);
      for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
      this.noiseBuf = nb;
      this.ready = true;
      this._decodeVoice();
      this._startAmbient(this.domain);
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    } catch (e) { this.ready = false; this.ctx = null; }
  }

  setMuted(m) {
    this.muted = !!m;
    if (this.master && this.ctx) { const t = this.ctx.currentTime; this.master.gain.cancelScheduledValues(t); this.master.gain.linearRampToValueAtTime(this.muted ? 0 : 0.62, t + 0.12); }
  }

  setMode(mode, domain) {
    const changed = this.domain !== domain;
    this.mode = mode; this.domain = domain;
    if (mode === 'menu') this.stopVoice(0.15);
    if (!this.ready) return;
    if (changed) this._startAmbient(domain);
    this._levelAmbient();
  }

  // ------------------------------------------------------------ primitives
  _env(gain, t0, attack, hold, decay, peak) {
    const g = gain.gain; g.cancelScheduledValues(t0); g.setValueAtTime(0.0001, t0);
    g.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + attack);
    g.setValueAtTime(Math.max(0.0002, peak), t0 + attack + hold);
    g.exponentialRampToValueAtTime(0.0001, t0 + attack + hold + decay);
  }

  tone({ freq = 220, endFreq = null, dur = 0.3, type = 'sine', gain = 0.2, attack = 0.005, hold = 0.0, when = 0, pan = 0, wet = 0.35, detune = 0, sendTo = null }) {
    if (!this.ready || this.muted) return;
    const ctx = this.ctx, t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator(); osc.type = type; osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (detune) osc.detune.value = detune;
    if (endFreq !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + attack + hold + dur);
    const g = ctx.createGain(); this._env(g, t0, attack, hold, dur, gain);
    osc.connect(g); let out = g;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); out = p; }
    out.connect(sendTo || this.sfx);
    if (wet > 0 && this.reverb) { const w = ctx.createGain(); w.gain.value = wet; out.connect(w); w.connect(this.reverb); }
    osc.start(t0); osc.stop(t0 + attack + hold + dur + 0.05);
  }

  noise({ dur = 0.3, gain = 0.2, f0 = 800, f1 = 200, q = 1.0, type = 'bandpass', attack = 0.01, hold = 0.0, when = 0, pan = 0, wet = 0.35, sendTo = null, curve = 1.0 }) {
    if (!this.ready || this.muted) return;
    const ctx = this.ctx, t0 = ctx.currentTime + when;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true; src.loopStart = Math.random();
    const filt = ctx.createBiquadFilter(); filt.type = type; filt.Q.value = q; filt.frequency.setValueAtTime(Math.max(30, f0), t0);
    filt.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + attack + hold + dur * curve);
    const g = ctx.createGain(); this._env(g, t0, attack, hold, dur, gain);
    src.connect(filt); filt.connect(g); let out = g;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); out = p; }
    out.connect(sendTo || this.sfx);
    if (wet > 0 && this.reverb) { const w = ctx.createGain(); w.gain.value = wet; out.connect(w); w.connect(this.reverb); }
    src.start(t0, Math.random() * 1.4); src.stop(t0 + attack + hold + dur + 0.06);
  }

  // ------------------------------------------------------------ ambience
  _clearAmbient(fade = 0.6) {
    if (this.ambTimer) { clearInterval(this.ambTimer); this.ambTimer = null; }
    if (!this.amb) return;
    const a = this.amb; this.amb = null;
    if (!this.ctx) return;
    const t = this.ctx.currentTime; a.gain.gain.cancelScheduledValues(t); a.gain.gain.setValueAtTime(a.gain.gain.value, t); a.gain.gain.linearRampToValueAtTime(0.0001, t + fade);
    setTimeout(() => { for (const n of a.nodes) { try { n.stop ? n.stop() : n.disconnect(); } catch (e) { /* ignore */ } } try { a.gain.disconnect(); } catch (e) { /* ignore */ } }, fade * 1000 + 150);
  }

  _startAmbient(domain) {
    if (!this.ready) return;
    this._clearAmbient(0.7);
    const ctx = this.ctx, t = ctx.currentTime;
    const gain = ctx.createGain(); gain.gain.value = 0.0001; gain.connect(this.master);
    const nodes = [];
    const addOsc = (freq, type, vol, detune = 0, target = gain) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; o.detune.value = detune;
      const g = ctx.createGain(); g.gain.value = vol; o.connect(g); g.connect(target); o.start(); nodes.push(o);
      return { o, g };
    };
    // breathing filter on the drone
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = domain === 1 ? 1400 : 320; lp.Q.value = 0.8; lp.connect(gain);
    const lfo = ctx.createOscillator(); lfo.frequency.value = domain === 0 ? 0.11 : domain === 1 ? 0.07 : 0.09;
    const lfoG = ctx.createGain(); lfoG.gain.value = domain === 1 ? 500 : 110; lfo.connect(lfoG); lfoG.connect(lp.frequency); lfo.start(); nodes.push(lfo);
    if (domain === 0) {
      addOsc(41.2, 'sine', 0.5, 0, lp); addOsc(55.0, 'triangle', 0.26, -7, lp); addOsc(82.4, 'sawtooth', 0.09, 6, lp); addOsc(110.0, 'sine', 0.12, 3, lp); addOsc(164.8, 'triangle', 0.04, -4, lp);
      // low wind bed
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 110; f.Q.value = 0.5; const g = ctx.createGain(); g.gain.value = 0.1;
      src.connect(f); f.connect(g); g.connect(gain); src.start(); nodes.push(src);
    } else if (domain === 1) {
      addOsc(49.0, 'sine', 0.45, 0, lp); addOsc(65.4, 'sine', 0.2, 4, lp); addOsc(98.0, 'triangle', 0.12, -5, lp);
      addOsc(392.0, 'sine', 0.028, 7, gain); addOsc(587.3, 'sine', 0.02, -6, gain); addOsc(784.0, 'sine', 0.016, 3, gain);
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2400; f.Q.value = 0.35; const g = ctx.createGain(); g.gain.value = 0.045;
      src.connect(f); f.connect(g); g.connect(gain); src.start(); nodes.push(src);
    } else {
      addOsc(36.7, 'sine', 0.5, 0, lp); addOsc(55.0, 'triangle', 0.22, 5, lp); addOsc(73.4, 'sawtooth', 0.08, -6, lp); addOsc(146.8, 'sine', 0.08, 2, lp);
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; f.Q.value = 0.7; const g = ctx.createGain(); g.gain.value = 0.18;
      // slow tide LFO on the low noise
      const tl = ctx.createOscillator(); tl.frequency.value = 0.17; const tg = ctx.createGain(); tg.gain.value = 0.07; tl.connect(tg); tg.connect(g.gain); tl.start(); nodes.push(tl);
      src.connect(f); f.connect(g); g.connect(gain); src.start(); nodes.push(src);
      addOsc(311.1, 'sine', 0.018, 5, gain); addOsc(466.2, 'sine', 0.013, -4, gain);
    }
    this.amb = { gain, nodes };
    gain.gain.linearRampToValueAtTime(0.0001, t); gain.gain.exponentialRampToValueAtTime(0.2, t + 1.6);
    this._levelAmbient();
    this.ambTimer = setInterval(() => this._ambientPulse(), 1150);
  }

  _levelAmbient() {
    if (!this.amb || !this.ctx) return;
    const target = this.mode === 'open' ? 0.22 : this.mode === 'cast' ? 0.2 : this.mode === 'lose' ? 0.08 : 0.13;
    const t = this.ctx.currentTime; this.amb.gain.gain.cancelScheduledValues(t); this.amb.gain.gain.linearRampToValueAtTime(target, t + 0.8);
  }

  _ambientPulse() {
    if (!this.ready || this.muted || !this.ctx || this.ctx.state !== 'running') return;
    if (document.hidden) return;
    const loud = this.mode === 'open' ? 1.0 : this.mode === 'cast' ? 0.85 : 0.5;
    const d = this.domain;
    if (d === 0) {
      // taiko heartbeat
      this.tone({ freq: 62, endFreq: 38, dur: 0.36, type: 'sine', gain: 0.22 * loud, attack: 0.006, wet: 0.35, sendTo: this.master });
      this.noise({ dur: 0.14, gain: 0.07 * loud, f0: 180, f1: 70, q: 0.8, wet: 0.25, sendTo: this.master });
      if (Math.random() < 0.35) this.tone({ freq: 220, endFreq: 218, dur: 1.2, type: 'sine', gain: 0.022 * loud, when: 0.22, wet: 0.9, sendTo: this.master });
    } else if (d === 1) {
      // shimmering data arpeggio
      const notes = [523.3, 784.0, 659.3, 987.8, 880.0, 1174.7];
      for (let i = 0; i < 3; i++) this.tone({ freq: notes[(Math.floor(Math.random() * 6) + i) % 6], dur: 1.1, type: 'sine', gain: 0.03 * loud, when: i * 0.13, pan: (i - 1) * 0.5, wet: 0.8, sendTo: this.master });
      this.tone({ freq: 48, endFreq: 40, dur: 0.7, type: 'sine', gain: 0.16 * loud, wet: 0.3, sendTo: this.master });
    } else {
      // wet low bell, shadow drip
      this.tone({ freq: 146.8, endFreq: 138, dur: 1.4, type: 'triangle', gain: 0.05 * loud, wet: 0.8, sendTo: this.master });
      this.tone({ freq: 220.0, dur: 1.0, type: 'sine', gain: 0.035 * loud, when: 0.18, wet: 0.9, sendTo: this.master });
      this.noise({ dur: 0.3, gain: 0.045 * loud, f0: 900, f1: 240, q: 2.2, wet: 0.5, sendTo: this.master, when: 0.3 });
      this.tone({ freq: 54, endFreq: 36, dur: 0.5, type: 'sine', gain: 0.18 * loud, wet: 0.3, sendTo: this.master });
    }
  }

  // ------------------------------------------------------------ UI + cast
  uiTick() { this.tone({ freq: 880, endFreq: 660, dur: 0.06, type: 'triangle', gain: 0.05, wet: 0.15 }); }
  uiConfirm() { this.tone({ freq: 330, endFreq: 440, dur: 0.12, type: 'triangle', gain: 0.09, wet: 0.25 }); this.noise({ dur: 0.18, gain: 0.06, f0: 1800, f1: 600, q: 0.8, wet: 0.3 }); }
  select(domain) { const base = [110, 220, 146.8][domain]; this.tone({ freq: base, endFreq: base * 1.5, dur: 0.16, type: 'triangle', gain: 0.08, wet: 0.4 }); this.noise({ dur: 0.22, gain: 0.045, f0: 2200, f1: 500, q: 0.7, wet: 0.4 }); }

  sign(domain) {
    if (domain === 0 && this.isVoiceActive()) return;
    const base = [55, 65.4, 49][domain];
    this.noise({ dur: 1.5, gain: 0.12, f0: 300, f1: 3200, q: 1.2, type: 'bandpass', attack: 0.9, curve: 1.2, wet: 0.5 });
    this.tone({ freq: base * 0.5, endFreq: base, dur: 1.6, type: 'sawtooth', gain: 0.06, attack: 0.9, wet: 0.3 });
    this.tone({ freq: [880, 1320, 660][domain], dur: 0.7, type: 'sine', gain: 0.06, wet: 0.8, when: 0.25 });
  }

  flash(domain) {
    if (domain === 0 && this.isVoiceActive()) return;
    this.tone({ freq: [140, 180, 120][domain], endFreq: 32, dur: 1.1, type: 'sine', gain: 0.5, attack: 0.004, wet: 0.4 });
    this.noise({ dur: 1.2, gain: 0.34, f0: 5200, f1: 160, q: 0.6, type: 'lowpass', attack: 0.005, wet: 0.55 });
    this.noise({ dur: 0.28, gain: 0.25, f0: 3500, f1: 900, q: 1.2, wet: 0.5, when: 0.02 });
    this.tone({ freq: [1318, 1760, 987][domain], dur: 0.9, type: 'triangle', gain: 0.06, wet: 0.9, when: 0.03 });
  }

  bloom(domain) {
    if (domain === 0 && this.isVoiceActive()) return;
    const root = [65.4, 98, 55][domain];
    this.tone({ freq: root, dur: 2.6, type: 'sine', gain: 0.24, attack: 0.05, wet: 0.5 });
    this.tone({ freq: root * 1.5, dur: 2.2, type: 'triangle', gain: 0.1, when: 0.08, wet: 0.6 });
    this.tone({ freq: root * 2.0, dur: 1.8, type: 'sine', gain: 0.08, when: 0.16, wet: 0.7 });
    this.noise({ dur: 2.4, gain: 0.2, f0: 120, f1: 2600, q: 0.7, attack: 0.2, wet: 0.6, curve: 0.55 });
    if (domain === 0) { this.noise({ dur: 0.9, gain: 0.36, f0: 220, f1: 55, q: 0.7, type: 'lowpass', attack: 0.01, wet: 0.4 }); this.tone({ freq: 73.4, endFreq: 36, dur: 1.0, type: 'triangle', gain: 0.18, wet: 0.4 }); }
    if (domain === 1) { for (let i = 0; i < 6; i++) this.tone({ freq: [523, 659, 784, 988, 1319, 1568][i], dur: 1.3, type: 'sine', gain: 0.035, when: 0.15 + i * 0.09, pan: (i - 2.5) * 0.3, wet: 0.9 }); }
    if (domain === 2) { this.noise({ dur: 1.5, gain: 0.3, f0: 300, f1: 1400, q: 2.0, attack: 0.15, wet: 0.6, curve: 0.6 }); this.tone({ freq: 49, endFreq: 36.7, dur: 1.6, type: 'sawtooth', gain: 0.1, attack: 0.1, wet: 0.4 }); }
  }

  full(domain) {
    if (domain === 0 && this.isVoiceActive()) return;
    const root = [55, 65.4, 49][domain];
    // gong cluster + sub thump
    this.tone({ freq: root, endFreq: root * 0.5, dur: 2.0, type: 'sine', gain: 0.42, attack: 0.004, wet: 0.5 });
    for (let i = 0; i < 4; i++) this.tone({ freq: root * [4, 5.3, 6.9, 8.2][i] * (domain === 1 ? 2 : 1), dur: 2.2 - i * 0.2, type: i % 2 ? 'triangle' : 'sine', gain: 0.055 - i * 0.008, when: i * 0.025, pan: (i - 1.5) * 0.35, wet: 0.9 });
    this.noise({ dur: 1.6, gain: 0.28, f0: 6000, f1: 200, q: 0.5, type: 'lowpass', attack: 0.004, wet: 0.5 });
    if (domain === 0) this.noise({ dur: 1.1, gain: 0.4, f0: 150, f1: 45, q: 0.8, type: 'lowpass', attack: 0.01, wet: 0.4 });
    if (domain === 1) { this.tone({ freq: 2093, dur: 1.6, type: 'sine', gain: 0.035, wet: 1.0, pan: 0.4 }); this.tone({ freq: 1568, dur: 1.8, type: 'sine', gain: 0.035, when: 0.1, wet: 1.0, pan: -0.4 }); }
    if (domain === 2) this.tone({ freq: 73.4, endFreq: 98, dur: 1.8, type: 'sawtooth', gain: 0.09, attack: 0.08, wet: 0.5 });
  }

  domainReady(domain) {
    if (domain === 0 && this.isVoiceActive()) return;
    const root = [110, 130.8, 98][domain];
    [1, 1.5, 2, 3].forEach((m, i) => this.tone({ freq: root * m, dur: 1.5 - i * 0.12, type: i % 2 ? 'triangle' : 'sine', gain: 0.075 - i * 0.012, when: i * 0.08, pan: (i - 1.5) * 0.25, wet: 0.8 }));
    this.tone({ freq: 58, endFreq: 38, dur: 0.5, type: 'sine', gain: 0.3, wet: 0.3 });
    this.noise({ dur: 0.7, gain: 0.1, f0: 2400, f1: 500, q: 0.7, wet: 0.6 });
  }

  // ------------------------------------------------------------ combat
  strike(domain, hit) {
    const now = performance.now(); if (now - this.lastWhoosh < 55) return; this.lastWhoosh = now;
    if (domain === 0) {
      this.noise({ dur: hit ? 0.2 : 0.26, gain: hit ? 0.24 : 0.16, f0: 5200, f1: 380, q: 1.5, type: 'bandpass', attack: 0.004, wet: 0.35 });
      this.tone({ freq: 1760, endFreq: 520, dur: 0.16, type: 'sine', gain: hit ? 0.075 : 0.045, wet: 0.6 });
      if (hit) this.tone({ freq: 230, endFreq: 55, dur: 0.18, type: 'triangle', gain: 0.14, wet: 0.25 });
    } else if (domain === 1) {
      this.tone({ freq: 1240, endFreq: 310, dur: 0.22, type: 'triangle', gain: 0.12, wet: 0.6 });
      this.noise({ dur: 0.22, gain: 0.16, f0: 6800, f1: 1400, q: 2.4, attack: 0.003, wet: 0.55 });
      this.tone({ freq: 2093, endFreq: 1046, dur: 0.14, type: 'sine', gain: 0.05, wet: 0.8, when: 0.02 });
      if (hit) this.tone({ freq: 164, endFreq: 60, dur: 0.2, type: 'sine', gain: 0.16, wet: 0.35 });
    } else {
      this.noise({ dur: 0.28, gain: 0.22, f0: 1500, f1: 180, q: 2.0, type: 'bandpass', attack: 0.006, wet: 0.5 });
      this.tone({ freq: 196, endFreq: 73, dur: 0.3, type: 'sawtooth', gain: 0.09, wet: 0.35 });
      this.tone({ freq: 880, endFreq: 392, dur: 0.18, type: 'triangle', gain: 0.06, wet: 0.7, when: 0.02 });
      if (hit) this.tone({ freq: 49, endFreq: 32, dur: 0.3, type: 'sine', gain: 0.26, wet: 0.4 });
    }
  }

  cleave(domain) {
    const now = performance.now(); if (now - this.lastWhoosh < 85) return; this.lastWhoosh = now;
    if (domain === 0) this.noise({ dur: 0.15, gain: 0.12, f0: 4600, f1: 520, q: 1.8, attack: 0.003, wet: 0.3 });
    else if (domain === 1) { this.noise({ dur: 0.16, gain: 0.09, f0: 5200, f1: 1800, q: 3.0, attack: 0.004, wet: 0.4 }); this.tone({ freq: 880 + Math.random() * 800, dur: 0.09, type: 'sine', gain: 0.035, wet: 0.6 }); }
    else { this.noise({ dur: 0.2, gain: 0.13, f0: 900, f1: 140, q: 2.2, type: 'bandpass', attack: 0.008, wet: 0.45 }); this.tone({ freq: 98 + Math.random() * 40, endFreq: 55, dur: 0.18, type: 'triangle', gain: 0.08, wet: 0.35 }); }
  }

  hit(domain, style, strong = false) {
    const now = performance.now(); if (now - this.lastHit < 45) return; this.lastHit = now;
    if (domain === 0) { this.tone({ freq: 170, endFreq: 62, dur: 0.15, type: 'triangle', gain: strong ? 0.17 : 0.09, wet: 0.3 }); this.noise({ dur: 0.1, gain: strong ? 0.1 : 0.055, f0: 1800, f1: 400, q: 1.2, wet: 0.3 }); }
    else if (domain === 1) { this.tone({ freq: 1480 + Math.random() * 500, endFreq: 740, dur: 0.1, type: 'sine', gain: strong ? 0.07 : 0.04, wet: 0.6 }); this.noise({ dur: 0.08, gain: 0.055, f0: 4800, f1: 1600, q: 3.0, wet: 0.4 }); }
    else { this.tone({ freq: 130, endFreq: 52, dur: 0.18, type: 'sawtooth', gain: strong ? 0.11 : 0.06, wet: 0.35 }); this.noise({ dur: 0.12, gain: 0.07, f0: 800, f1: 160, q: 2.2, wet: 0.35 }); }
  }

  kill(domain) {
    if (domain === 0) {
      this.tone({ freq: 110, endFreq: 38, dur: 0.55, type: 'sine', gain: 0.36, wet: 0.4 });
      this.noise({ dur: 0.5, gain: 0.24, f0: 5200, f1: 240, q: 0.9, type: 'lowpass', attack: 0.004, wet: 0.5 });
      this.tone({ freq: 1318, endFreq: 660, dur: 0.4, type: 'triangle', gain: 0.06, wet: 0.8, when: 0.02 });
      this.noise({ dur: 0.16, gain: 0.18, f0: 3200, f1: 900, q: 2.0, wet: 0.4, when: 0.0 });
    } else if (domain === 1) {
      this.tone({ freq: 82, endFreq: 42, dur: 0.5, type: 'sine', gain: 0.3, wet: 0.4 });
      [1568, 2093, 2637, 3136, 2349].forEach((f, i) => this.tone({ freq: f, endFreq: f * 0.72, dur: 0.35, type: 'triangle', gain: 0.052, when: i * 0.035, pan: (i - 2) * 0.35, wet: 0.9 }));
      this.noise({ dur: 0.45, gain: 0.17, f0: 7500, f1: 1800, q: 1.8, attack: 0.003, wet: 0.6 });
    } else {
      this.tone({ freq: 98, endFreq: 34, dur: 0.65, type: 'sine', gain: 0.34, wet: 0.45 });
      this.noise({ dur: 0.42, gain: 0.26, f0: 1600, f1: 120, q: 1.6, type: 'bandpass', attack: 0.008, wet: 0.55 });
      this.tone({ freq: 440, endFreq: 293.7, dur: 0.5, type: 'triangle', gain: 0.055, wet: 0.9, when: 0.03 });
      this.noise({ dur: 0.2, gain: 0.14, f0: 300, f1: 90, q: 0.9, wet: 0.4, when: 0.08 });
    }
  }

  respawn(domain) {
    const base = [196, 392, 146.8][domain];
    this.tone({ freq: base, endFreq: base * 1.5, dur: 0.3, type: 'sine', gain: 0.035, wet: 0.8 });
    this.noise({ dur: 0.3, gain: 0.03, f0: 600, f1: 2200 + domain * 400, q: 1.4, wet: 0.7 });
  }

  ambientHit(domain) {
    const now = performance.now(); if (now - this.lastPulse < 140) return; this.lastPulse = now;
    if (domain === 0) this.noise({ dur: 0.12, gain: 0.055, f0: 3200, f1: 500, q: 2.0, wet: 0.35 });
    else if (domain === 1) { this.tone({ freq: 988 + Math.random() * 300, dur: 0.25, type: 'sine', gain: 0.03, wet: 0.8 }); this.noise({ dur: 0.1, gain: 0.03, f0: 4200, f1: 2000, q: 3.0, wet: 0.5 }); }
    else { this.noise({ dur: 0.16, gain: 0.055, f0: 500, f1: 130, q: 2.4, type: 'bandpass', wet: 0.45 }); }
  }
  third(domain) {
    if (domain === 0) {
      // Fuga: furnace arrow — roaring fire whoosh + ignition boom
      this.noise({ dur: 0.9, gain: 0.4, f0: 4200, f1: 140, q: 0.9, type: 'lowpass', attack: 0.015, wet: 0.55 });
      this.noise({ dur: 0.42, gain: 0.22, f0: 1800, f1: 420, q: 1.4, type: 'bandpass', attack: 0.01, wet: 0.4, when: 0.04 });
      this.tone({ freq: 140, endFreq: 34, dur: 0.95, type: 'sine', gain: 0.55, attack: 0.004, wet: 0.45 });
      this.tone({ freq: 220, endFreq: 70, dur: 0.5, type: 'sawtooth', gain: 0.2, attack: 0.01, wet: 0.35 });
      this.tone({ freq: 880, endFreq: 220, dur: 0.45, type: 'triangle', gain: 0.08, wet: 0.7, when: 0.03 });
    } else if (domain === 1) {
      // Infinity Repel: expanding force wave + glass data shatter
      this.tone({ freq: 260, endFreq: 30, dur: 0.8, type: 'sine', gain: 0.5, attack: 0.004, wet: 0.45 });
      this.noise({ dur: 0.8, gain: 0.26, f0: 300, f1: 6200, q: 0.8, attack: 0.02, wet: 0.55 });
      [1046, 1318, 1568, 2093].forEach((f, i) => this.tone({ freq: f, endFreq: f * 0.5, dur: 0.42, type: 'triangle', gain: 0.06, when: i * 0.035, pan: (i - 1.5) * 0.4, wet: 0.8 }));
    } else {
      // Nue: thunderclap + electric crackle
      this.noise({ dur: 0.16, gain: 0.34, f0: 7000, f1: 1200, q: 1.2, type: 'highpass', attack: 0.002, wet: 0.5 });
      this.noise({ dur: 0.9, gain: 0.36, f0: 420, f1: 60, q: 0.8, type: 'lowpass', attack: 0.006, wet: 0.6 });
      this.tone({ freq: 96, endFreq: 30, dur: 0.85, type: 'sine', gain: 0.5, attack: 0.004, wet: 0.4 });
      this.tone({ freq: 1760, endFreq: 620, dur: 0.22, type: 'sawtooth', gain: 0.07, wet: 0.7, when: 0.01 });
      this.tone({ freq: 2400, endFreq: 900, dur: 0.18, type: 'square', gain: 0.035, wet: 0.6, when: 0.06 });
    }
  }

  bossSpawn(domain) {
    const base = [41, 36.7, 49][domain];
    this.tone({ freq: base, endFreq: base * 0.55, dur: 2.4, type: 'sawtooth', gain: 0.2, attack: 0.35, wet: 0.5 });
    this.tone({ freq: base * 3, dur: 2.0, type: 'sine', gain: 0.1, attack: 0.3, wet: 0.8, when: 0.08 });
    this.tone({ freq: base * 4.01, dur: 1.8, type: 'triangle', gain: 0.06, attack: 0.25, wet: 0.8, when: 0.16 });
    this.noise({ dur: 1.4, gain: 0.22, f0: 180, f1: 1900, q: 1.0, attack: 0.55, wet: 0.55, curve: 0.6 });
    this.tone({ freq: 70, endFreq: 34, dur: 0.9, type: 'sine', gain: 0.42, attack: 0.005, wet: 0.4, when: 0.5 });
  }

  bossDown(domain) {
    const base = [110, 130.8, 98][domain];
    this.tone({ freq: 120, endFreq: 32, dur: 1.4, type: 'sine', gain: 0.55, attack: 0.004, wet: 0.5 });
    this.noise({ dur: 1.5, gain: 0.32, f0: 5200, f1: 120, q: 0.8, type: 'lowpass', attack: 0.005, wet: 0.6 });
    [1, 1.5, 2, 3, 4].forEach((m, i) => this.tone({ freq: base * m, dur: 1.6, type: i % 2 ? 'triangle' : 'sine', gain: 0.075 - i * 0.008, when: 0.05 + i * 0.06, pan: (i - 2) * 0.3, wet: 0.9 }));
  }

  breach(domain) {
    const base = [74, 92, 66][domain];
    this.tone({ freq: base, endFreq: base * 0.4, dur: 0.55, type: 'sawtooth', gain: 0.22, wet: 0.4 });
    this.noise({ dur: 0.45, gain: 0.28, f0: 2200, f1: 160, q: 1.1, type: 'bandpass', attack: 0.003, wet: 0.5 });
    this.tone({ freq: 932, endFreq: 233, dur: 0.3, type: 'square', gain: 0.045, wet: 0.5, when: 0.01 });
  }

  lose(domain) {
    const base = [55, 49, 41][domain];
    // collapsing domain: long sub-drop, detuned bell cluster, tearing noise
    this.tone({ freq: base * 1.5, endFreq: 22, dur: 2.8, type: 'sine', gain: 0.6, attack: 0.01, wet: 0.5 });
    this.tone({ freq: base * 2.02, endFreq: 28, dur: 2.4, type: 'sawtooth', gain: 0.16, attack: 0.05, wet: 0.45 });
    this.noise({ dur: 2.6, gain: 0.38, f0: 6000, f1: 90, q: 0.7, type: 'lowpass', attack: 0.02, wet: 0.65, curve: 0.7 });
    this.tone({ freq: 220, endFreq: 82, dur: 2.2, type: 'triangle', gain: 0.12, attack: 0.02, wet: 0.9, when: 0.12 });
    this.tone({ freq: 233, endFreq: 78, dur: 2.2, type: 'triangle', gain: 0.1, attack: 0.02, wet: 0.9, when: 0.16 });
    this.tone({ freq: 110, endFreq: 55, dur: 1.6, type: 'sine', gain: 0.2, attack: 0.01, wet: 0.6, when: 0.5 });
  }
}
