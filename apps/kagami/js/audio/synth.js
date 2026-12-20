// KAGAMI · procedural instrument voices.
//
// Every sound in the game is synthesized at runtime from oscillators,
// filtered noise and gain envelopes. No samples, no binary assets.
//
// A Voice owns one output gain plus the sources it started, so a playback can
// be faded out or stolen by the voice cap as a single unit. Instruments never
// touch the destination directly: they write into a Voice.

export const MIN_GAIN = 0.0001;

export function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// xorshift32: deterministic and cheap. Used for motif generation and for the
// ±5% pitch jitter on repeated cues.
export function makeRng(seed) {
  let s = (seed >>> 0) || 0x9e3779b9;
  return function rng() {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

// Two seconds of white / pink noise, shared by every voice in a context.
function noiseBuffer(ctx, seconds, pink) {
  const rng = makeRng(0x6b616761); // "kaga"
  const len = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < len; i++) {
    const white = rng() * 2 - 1;
    if (!pink) {
      data[i] = white;
      continue;
    }
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.2;
  }
  return buffer;
}

// A soft-clip curve for WaveShaperNode: unity gain below the knee, a tanh
// shoulder, and a hard ceiling (inputs beyond ±1 clamp to it). Deterministic
// brickwall against digital clipping.
export function makeSoftClipCurve(ceiling = 0.98, knee = 0.75, size = 2049) {
  const curve = new Float32Array(size);
  const span = ceiling - knee;
  const norm = Math.tanh(2);
  for (let i = 0; i < size; i++) {
    const x = (i / (size - 1)) * 2 - 1;
    const a = Math.abs(x);
    if (a <= knee) {
      curve[i] = x;
    } else {
      const t = Math.min(1, (a - knee) / (1 - knee));
      curve[i] = Math.sign(x) * (knee + (span * Math.tanh(t * 2)) / norm);
    }
  }
  return curve;
}

// A short shrine-hall impulse response, generated rather than loaded.
export function makeImpulse(ctx, seconds = 1.6, decay = 2.6) {
  const rng = makeRng(0x696d7075); // "impu"
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const n = rng() * 2 - 1;
      lp += 0.35 * (n - lp); // soften the top end
      data[i] = lp * Math.pow(1 - i / len, decay);
    }
  }
  return buffer;
}

// Buffers and the impulse are built once per AudioContext / worklet context.
export function createKit(ctx) {
  return {
    ctx,
    white: noiseBuffer(ctx, 2, false),
    pink: noiseBuffer(ctx, 2, true),
    reverb: makeImpulse(ctx),
  };
}

// ---------------------------------------------------------------------------
// Voice: one playback unit.

export class Voice {
  constructor(kit, dest) {
    this.kit = kit;
    this.ctx = kit.ctx;
    this.out = this.ctx.createGain();
    this.out.connect(dest);
    this.sources = [];
    this.extra = [];
    this.pending = 0;
    this.endTime = 0;
    this.killed = false;
  }

  // Keep a non-source node (a panner, a filter) in this playback's lifetime.
  attach(node) {
    if (node) this.extra.push(node);
    return node;
  }

  // Register a source for cleanup and for the stop time it already wants.
  add(source, endTime = 0) {
    if (!source) return source;
    this.sources.push({ src: source, end: endTime });
    this.pending += 1;
    if (endTime > this.endTime) this.endTime = endTime;
    source.onended = () => {
      try { source.disconnect(); } catch (e) { /* already gone */ }
      this.pending -= 1;
      if (this.pending <= 0) this.dispose();
    };
    return source;
  }

  dispose() {
    if (!this.out) return;
    try { this.out.disconnect(); } catch (e) { /* already gone */ }
    for (const node of this.extra) {
      try { node.disconnect(); } catch (e) { /* already gone */ }
    }
    this.extra.length = 0;
    this.out = null;
  }

  // Fade this whole playback out and stop anything still ringing.
  kill(when = this.ctx.currentTime, fade = 0.02) {
    if (this.killed || !this.out) return;
    this.killed = true;
    const gain = this.out.gain;
    try {
      gain.cancelScheduledValues(when);
      gain.setValueAtTime(Math.max(MIN_GAIN, gain.value), when);
      gain.exponentialRampToValueAtTime(MIN_GAIN, when + fade);
    } catch (e) { /* context closed */ }
    const cut = when + fade + 0.005;
    for (const entry of this.sources) {
      if (entry.end <= cut) continue;
      try { entry.src.stop(cut); } catch (e) { /* already stopped */ }
    }
  }
}

// ---------------------------------------------------------------------------
// Primitives shared by the instruments.

function envelope(ctx, t, peak, attack, end) {
  const g = ctx.createGain();
  const a = Math.max(0.001, attack);
  g.gain.setValueAtTime(MIN_GAIN, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
  g.gain.exponentialRampToValueAtTime(MIN_GAIN, Math.max(t + a + 0.01, end));
  return g;
}

export function tone(voice, dest, t, type, freq, gain, attack = 0.004, dur = 0.2, slide = 0) {
  const { ctx } = voice;
  const o = ctx.createOscillator();
  const g = envelope(ctx, t, gain, attack, t + attack + dur);
  o.type = type;
  o.frequency.setValueAtTime(Math.max(20, freq), t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + attack + dur);
  o.connect(g);
  g.connect(dest);
  o.start(t);
  o.stop(t + attack + dur + 0.02);
  voice.add(o, t + attack + dur + 0.02);
  return o;
}

export function noise(voice, dest, t, dur, gain, opts = {}) {
  const { ctx, kit } = voice;
  const type = opts.type || 'bandpass';
  const freq = opts.freq || 1200;
  const q = opts.q == null ? 1 : opts.q;
  const attack = opts.attack == null ? 0.002 : opts.attack;
  const src = ctx.createBufferSource();
  src.buffer = opts.pink ? kit.pink : kit.white;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(Math.max(40, freq), t);
  if (opts.slide) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * opts.slide), t + attack + dur);
  f.Q.value = q;
  const g = envelope(ctx, t, gain, attack, t + attack + dur);
  src.connect(f);
  f.connect(g);
  g.connect(dest);
  src.start(t, (t * 3.17) % 1.5, dur + attack + 0.02);
  src.stop(t + attack + dur + 0.02);
  voice.add(src, t + attack + dur + 0.02);
  return src;
}

// ---------------------------------------------------------------------------
// Instruments. Each writes one or more layers into a Voice.

// Plucked koto: a bright triangle body that darkens as it decays, two partials
// for the string's shimmer, a plectrum tick, and an optional oshide bend.
export function koto(voice, t, freq, opts = {}) {
  const { ctx } = voice;
  const dest = opts.dest || voice.out;
  const gain = opts.gain == null ? 0.16 : opts.gain;
  const dur = opts.dur == null ? 1.1 : opts.dur;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(Math.min(9000, freq * 7), t);
  lp.frequency.exponentialRampToValueAtTime(Math.max(300, freq * 2.2), t + dur * 0.9);
  lp.Q.value = 0.6;
  lp.connect(dest);
  const fundamental = tone(voice, lp, t, 'triangle', freq, gain, 0.003, dur);
  tone(voice, lp, t, 'sine', freq * 2.004, gain * 0.32, 0.002, dur * 0.5);
  tone(voice, lp, t, 'sine', freq * 3.006, gain * 0.12, 0.002, dur * 0.28);
  noise(voice, dest, t, 0.014, gain * 0.5, { type: 'highpass', freq: 3200, q: 0.7 });
  if (opts.bend) {
    const at = t + 0.06;
    fundamental.frequency.setValueAtTime(freq, at);
    fundamental.frequency.exponentialRampToValueAtTime(freq * (1 + opts.bend), at + 0.12);
    fundamental.frequency.exponentialRampToValueAtTime(freq, at + 0.4);
  }
}

// Shamisen: a dry, buzzy pluck. Saw through a narrow band-pass, a triangle
// body and a low ghost for the stretched skin.
export function shamisen(voice, t, freq, opts = {}) {
  const { ctx } = voice;
  const dest = opts.dest || voice.out;
  const gain = opts.gain == null ? 0.12 : opts.gain;
  const dur = opts.dur == null ? 0.4 : opts.dur;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = Math.min(8000, freq * 3);
  bp.Q.value = 1.1;
  bp.connect(dest);
  tone(voice, bp, t, 'sawtooth', freq, gain, 0.002, dur);
  tone(voice, dest, t, 'triangle', freq, gain * 0.7, 0.002, dur * 0.8);
  tone(voice, dest, t, 'sine', freq * 0.5, gain * 0.3, 0.003, dur * 0.6);
  noise(voice, dest, t, 0.01, gain * 0.6, { type: 'highpass', freq: 4500 });
}

// Taiko: two pitched membrane modes sliding down, a low body and a stick tick.
export function taiko(voice, t, opts = {}) {
  const dest = opts.dest || voice.out;
  const gain = opts.gain == null ? 0.4 : opts.gain;
  const pitch = opts.pitch == null ? 1 : opts.pitch;
  const big = !!opts.big;
  const dur = big ? 0.9 : 0.35;
  tone(voice, dest, t, 'sine', 110 * pitch, gain, 0.004, dur * 0.5, 0.35);
  tone(voice, dest, t, 'sine', 58 * pitch, gain * 0.8, 0.005, dur, 0.62);
  noise(voice, dest, t, big ? 0.18 : 0.06, gain * 0.4, { type: 'lowpass', freq: 420, q: 0.8 });
  noise(voice, dest, t, 0.012, gain * 0.5, { type: 'bandpass', freq: 2600, q: 1.2 });
}

// Slow bowed air: detuned oscillators under a breathing low-pass.
export function pad(voice, t, freq, opts = {}) {
  const { ctx } = voice;
  const dest = opts.dest || voice.out;
  const gain = opts.gain == null ? 0.05 : opts.gain;
  const dur = opts.dur == null ? 8 : opts.dur;
  const attack = opts.attack == null ? 1.2 : opts.attack;
  const release = opts.release == null ? 2.4 : opts.release;
  const hold = Math.max(0.1, dur - release);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(900, t);
  lp.frequency.linearRampToValueAtTime(1600, t + dur * 0.5);
  lp.Q.value = 0.4;
  lp.connect(dest);
  const layers = [[1, 'triangle', 1, -5], [1, 'sine', 0.7, 5], [2, 'sine', 0.25, 0]];
  for (const [mult, type, level, detune] of layers) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq * mult;
    o.detune.value = detune;
    const g = ctx.createGain();
    g.gain.setValueAtTime(MIN_GAIN, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * level), t + attack);
    g.gain.setValueAtTime(Math.max(0.0002, gain * level), t + attack + hold);
    g.gain.exponentialRampToValueAtTime(MIN_GAIN, t + attack + hold + release);
    o.connect(g);
    g.connect(lp);
    o.start(t);
    o.stop(t + attack + hold + release + 0.05);
    voice.add(o, t + attack + hold + release + 0.05);
  }
  noise(voice, dest, t, hold + release, gain * 0.08, {
    type: 'bandpass', freq: freq * 2, q: 0.6, attack,
  });
}

const BELL_PARTIALS = [
  [1, 1, 1],
  [2.76, 0.42, 0.55],
  [5.4, 0.22, 0.3],
  [8.93, 0.1, 0.18],
];

// Temple bell: inharmonic partials with a long tail and a metal strike.
export function bell(voice, t, freq, opts = {}) {
  const dest = opts.dest || voice.out;
  const gain = opts.gain == null ? 0.1 : opts.gain;
  const dur = opts.dur == null ? 2.4 : opts.dur;
  for (const [mult, amp, decay] of BELL_PARTIALS) {
    tone(voice, dest, t, 'sine', freq * mult, gain * amp, 0.002, dur * decay);
  }
  noise(voice, dest, t, 0.02, gain * 0.3, { type: 'highpass', freq: 5000 });
}

// Shakuhachi-ish flute: sine with vibrato and a breath bed.
export function flute(voice, t, freq, opts = {}) {
  const { ctx } = voice;
  const dest = opts.dest || voice.out;
  const gain = opts.gain == null ? 0.07 : opts.gain;
  const dur = opts.dur == null ? 0.9 : opts.dur;
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.value = freq;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 4.8;
  const depth = ctx.createGain();
  depth.gain.value = freq * 0.006;
  lfo.connect(depth);
  depth.connect(o.frequency);
  const g = ctx.createGain();
  g.gain.setValueAtTime(MIN_GAIN, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.09);
  g.gain.setValueAtTime(Math.max(0.0002, gain), t + dur * 0.7);
  g.gain.exponentialRampToValueAtTime(MIN_GAIN, t + dur);
  o.connect(g);
  g.connect(dest);
  o.start(t);
  lfo.start(t);
  o.stop(t + dur + 0.03);
  lfo.stop(t + dur + 0.03);
  voice.add(o, t + dur + 0.03);
  voice.add(lfo, t + dur + 0.03);
  noise(voice, dest, t, dur, gain * 0.25, {
    type: 'bandpass', freq: freq * 2, q: 0.8, attack: 0.06,
  });
}

export function shaker(voice, t, gain = 0.05) {
  noise(voice, voice.out, t, 0.045, gain, {
    type: 'highpass', freq: 5200, q: 0.6, attack: 0.004,
  });
}

export function woodblock(voice, t, freq = 880, gain = 0.1) {
  tone(voice, voice.out, t, 'square', freq, gain, 0.001, 0.03);
  noise(voice, voice.out, t, 0.02, gain * 0.8, { type: 'bandpass', freq: freq * 2.4, q: 3 });
}

// Air swept by a blade or a dash.
export function whoosh(voice, t, opts = {}) {
  const { ctx } = voice;
  const dest = opts.dest || voice.out;
  const dur = opts.dur == null ? 0.16 : opts.dur;
  const from = opts.from == null ? 600 : opts.from;
  const to = opts.to == null ? 2400 : opts.to;
  const gain = opts.gain == null ? 0.3 : opts.gain;
  const q = opts.q == null ? 1.1 : opts.q;
  const src = ctx.createBufferSource();
  src.buffer = voice.kit.white;
  src.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = q;
  bp.frequency.setValueAtTime(from, t);
  bp.frequency.exponentialRampToValueAtTime(to, t + dur * 0.6);
  bp.frequency.exponentialRampToValueAtTime(from * 0.8, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(MIN_GAIN, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + dur * 0.35);
  g.gain.exponentialRampToValueAtTime(MIN_GAIN, t + dur);
  src.connect(bp);
  bp.connect(g);
  g.connect(dest);
  src.start(t, 0.1, dur + 0.02);
  src.stop(t + dur + 0.02);
  voice.add(src, t + dur + 0.02);
}

// Low body hit: used by footsteps, impacts and landing.
export function thump(voice, t, opts = {}) {
  const dest = opts.dest || voice.out;
  const gain = opts.gain == null ? 0.3 : opts.gain;
  const freq = opts.freq == null ? 90 : opts.freq;
  const dur = opts.dur == null ? 0.2 : opts.dur;
  tone(voice, dest, t, 'sine', freq, gain, 0.003, dur, 0.5);
  noise(voice, dest, t, dur * 0.5, gain * 0.4, { type: 'lowpass', freq: 300 });
}
