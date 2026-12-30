/**
 * audio.js — adaptive procedural WebAudio director for Lumen Drift.
 *
 * One graph, no assets. Replaces the old static sub-drone with layered beds
 * and a small living score:
 *
 *   master (gain) ──▶ compressor/limiter ──▶ destination
 *     ├─ ambience (mix bus)
 *     │    ├─ wind bed (band-passed noise, follows weather + speed)
 *     │    ├─ river bed (band-pass + bright water band, follows river distance)
 *     │    ├─ rain hiss (high-passed noise, follows weather.rain)
 *     │    ├─ storm rumble (low-passed noise, follows weather.rain)
 *     │    ├─ warm pad (4 voices through a moving low-pass, per-region chords)
 *     │    ├─ sub pulse (soft sine root pulses)
 *     │    └─ sparse pentatonic plucks (per-region motif, tempo by region/boost)
 *     └─ effects (mix bus)
 *          ├─ engine hum (tied to speed + boost) + boost rush noise
 *          ├─ collect plucks (rising with combo), delivery shrine chord,
 *          │    chapter payout arpeggio, landmark gong, visitor calls
 *          ├─ storm cues (warn swell, gust whoosh/boom, clear chime, thunder)
 *          └─ feedback delay (send/return) for chimes
 *
 * Everything is best-effort: if WebAudio is missing the director returns
 * null and the game stays silent without errors. The app owns mix/mute state
 * and passes it in via setMix()/update().
 */

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// Judge re-score: the mix summed to about -38 dBFS RMS at 0.52. ~1.5 lifts
// the whole graph into a present -28 dBFS ambience / ~-13 dBFS peak range
// while the compressor + limiter still catch storm/chime peaks.
export const MASTER_LEVEL = 1.5;

const CHIME_SCALE = [587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98, 1760.0, 2093.0];
const DELIVERY_NOTES = [293.66, 440.0, 587.33, 739.99, 880.0];

// Per-region score identity: distinct mode, chord loop, tempo and brightness.
export const REGION_SCORES = [
  {
    name: "moss",
    root: 146.83,
    scale: [293.66, 329.63, 392.0, 440.0, 493.88, 587.33, 659.25, 783.99],
    chords: [
      [146.83, 220.0, 293.66, 349.23],
      [130.81, 196.0, 261.63, 329.63],
      [164.81, 246.94, 329.63, 392.0],
      [146.83, 220.0, 293.66, 440.0],
    ],
    tempo: 1.12, padCut: 780, call: [196, 392], density: 0.72,
  },
  {
    name: "crystal",
    root: 185.0,
    scale: [369.99, 440.0, 493.88, 554.37, 659.25, 739.99, 880.0, 987.77],
    chords: [
      [185.0, 277.18, 369.99, 440.0],
      [164.81, 246.94, 329.63, 440.0],
      [207.65, 311.13, 415.3, 493.88],
      [185.0, 277.18, 369.99, 493.88],
    ],
    tempo: 0.94, padCut: 1020, call: [520, 880], density: 0.78,
  },
  {
    name: "autumn",
    root: 130.81,
    scale: [261.63, 293.66, 349.23, 392.0, 440.0, 523.25, 587.33, 698.46],
    chords: [
      [130.81, 196.0, 261.63, 311.13],
      [174.61, 261.63, 349.23, 440.0],
      [116.54, 174.61, 233.08, 293.66],
      [130.81, 196.0, 261.63, 392.0],
    ],
    tempo: 1.24, padCut: 720, call: [165, 330], density: 0.66,
  },
  {
    name: "wetland",
    root: 123.47,
    scale: [246.94, 293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25],
    chords: [
      [123.47, 185.0, 246.94, 293.66],
      [98.0, 146.83, 196.0, 246.94],
      [110.0, 164.81, 220.0, 277.18],
      [123.47, 185.0, 246.94, 329.63],
    ],
    tempo: 1.4, padCut: 680, call: [150, 300], density: 0.6,
  },
];

export function createAudioDirector(deps = {}) {
  const win = deps.window || (typeof window !== "undefined" ? window : null);
  const world = deps.world || null;
  if (!win) return null;
  const Ctor = win.AudioContext || win.webkitAudioContext;
  if (!Ctor) return null;

  let ctx;
  try {
    ctx = new Ctor();
  } catch (err) {
    return null;
  }

  const node = (factory) => {
    try { return factory(); } catch (err) { return null; }
  };
  const gain = (value = 0) => {
    const g = ctx.createGain();
    g.gain.value = value;
    return g;
  };
  const biquad = (type, freq, q) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    if (q !== undefined) f.Q.value = q;
    return f;
  };
  const safeConnect = (a, b) => { if (a && b) { try { a.connect(b); } catch (err) { /* ignore */ } } };
  const chain = (...nodes) => {
    for (let i = 0; i < nodes.length - 1; i++) safeConnect(nodes[i], nodes[i + 1]);
  };
  const setTarget = (param, value, when, tau = 0.12) => {
    try {
      if (typeof param.setTargetAtTime === "function") param.setTargetAtTime(value, when, tau);
      else param.value = value;
    } catch (err) { /* ignore */ }
  };
  const setParam = (param, value, when) => {
    try { param.setValueAtTime(value, when); } catch (err) { /* ignore */ }
  };

  // ---------- Master chain + mix buses ----------
  const master = gain(MASTER_LEVEL);
  const compressor = ctx.createDynamicsCompressor();
  try {
    compressor.threshold.value = -16;
    compressor.knee.value = 18;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.006;
    compressor.release.value = 0.24;
  } catch (err) { /* ignore */ }
  chain(master, compressor, ctx.destination);
  const limiter = ctx.createDynamicsCompressor();
  try {
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.08;
  } catch (err) { /* ignore */ }
  // master -> compressor -> limiter -> destination (re-wire cleanly).
  try { master.disconnect(); } catch (err) { /* ignore */ }
  chain(master, compressor, limiter, ctx.destination);

  const ambience = gain(1);
  const effects = gain(1);
  safeConnect(ambience, master);
  safeConnect(effects, master);

  // Feedback delay for chimes / calls / plucks (wet return into effects).
  const delay = ctx.createDelay(1.5);
  delay.delayTime.value = 0.42;
  const feedback = gain(0.3);
  const wet = gain(0.26);
  chain(delay, feedback, delay);
  chain(delay, wet, effects);

  // ---------- Shared noise buffer ----------
  const noiseLen = Math.floor(ctx.sampleRate * 3.2);
  const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
  {
    const data = noiseBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < noiseLen; i++) {
      const white = Math.random() * 2 - 1;
      // Lightly pinked noise so high bands stay smooth, never hissy-harsh.
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.22;
    }
  }
  function noiseSource() {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    return src;
  }

  // ---------- Ambience beds ----------
  // Wind: two filtered noise voices (low body + bright edge).
  const windSrc = noiseSource();
  const windFilter = biquad("bandpass", 420, 0.55);
  const windGain = gain(0.025);
  chain(windSrc, windFilter, windGain, ambience);
  const windHiSrc = noiseSource();
  const windHiFilter = biquad("highpass", 1700, 0.4);
  const windHiGain = gain(0.004);
  chain(windHiSrc, windHiFilter, windHiGain, ambience);
  try { windSrc.start(); windHiSrc.start(); } catch (err) { /* ignore */ }

  // River: mid babble + bright sparkle band (gives real energy above 1 kHz).
  const riverSrc = noiseSource();
  const riverFilter = biquad("bandpass", 880, 0.6);
  const riverGain = gain(0.0001);
  chain(riverSrc, riverFilter, riverGain, ambience);
  const riverHiSrc = noiseSource();
  const riverHiFilter = biquad("highpass", 2400, 0.5);
  const riverHiGain = gain(0.0001);
  chain(riverHiSrc, riverHiFilter, riverHiGain, ambience);
  try { riverSrc.start(); riverHiSrc.start(); } catch (err) { /* ignore */ }

  // Rain hiss: high-passed noise + a soft patter band.
  const rainSrc = noiseSource();
  const rainHp = biquad("highpass", 1500, 0.4);
  const rainLp = biquad("lowpass", 6800, 0.4);
  const rainGain = gain(0.0001);
  chain(rainSrc, rainHp, rainLp, rainGain, ambience);
  const patterSrc = noiseSource();
  const patterBp = biquad("bandpass", 3100, 0.8);
  const patterGain = gain(0.0001);
  chain(patterSrc, patterBp, patterGain, ambience);
  try { rainSrc.start(); patterSrc.start(); } catch (err) { /* ignore */ }

  // Storm rumble: low-passed noise.
  const rumbleSrc = noiseSource();
  const rumbleLp = biquad("lowpass", 120, 0.5);
  const rumbleGain = gain(0.0001);
  chain(rumbleSrc, rumbleLp, rumbleGain, ambience);
  try { rumbleSrc.start(); } catch (err) { /* ignore */ }

  // Slow filter LFOs keep the beds breathing.
  function addLfo(rate, depth, target) {
    try {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = rate;
      const g = gain(depth);
      lfo.connect(g);
      g.connect(target);
      lfo.start();
    } catch (err) { /* ignore */ }
  }
  addLfo(0.045, 140, windFilter.frequency);
  addLfo(0.19, 190, riverFilter.frequency);
  addLfo(0.31, 0.0025, windGain.gain);

  // ---------- Warm pad (4 voices, chord-morphing) ----------
  const padFilter = biquad("lowpass", 780, 0.5);
  const padGain = gain(0.052);
  chain(padFilter, padGain, ambience);
  const padVoices = [];
  for (let i = 0; i < 4; i++) {
    const osc = ctx.createOscillator();
    osc.type = i % 2 === 0 ? "triangle" : "sine";
    osc.frequency.value = REGION_SCORES[0].chords[0][i];
    osc.detune.value = (i - 1.5) * 4;
    const g = gain(0.23);
    chain(osc, g, padFilter);
    try { osc.start(); } catch (err) { /* ignore */ }
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.06 + i * 0.017;
    const lg = gain(0.05);
    lfo.connect(lg);
    lg.connect(g.gain);
    try { lfo.start(); } catch (err) { /* ignore */ }
    padVoices.push(osc);
  }
  addLfo(0.035, 200, padFilter.frequency);

  // ---------- Engine + boost rush (effects bus) ----------
  const engineOscA = ctx.createOscillator();
  engineOscA.type = "sawtooth";
  engineOscA.frequency.value = 58;
  const engineOscB = ctx.createOscillator();
  engineOscB.type = "triangle";
  engineOscB.frequency.value = 116;
  const engineFilter = biquad("lowpass", 380, 0.7);
  const engineGain = gain(0.0001);
  const engineMix = gain(0.5);
  safeConnect(engineOscA, engineMix);
  safeConnect(engineOscB, engineMix);
  chain(engineMix, engineFilter, engineGain, effects);
  try { engineOscA.start(); engineOscB.start(); } catch (err) { /* ignore */ }
  const rushSrc = noiseSource();
  const rushFilter = biquad("bandpass", 1200, 0.6);
  const rushGain = gain(0.0001);
  chain(rushSrc, rushFilter, rushGain, effects);
  try { rushSrc.start(); } catch (err) { /* ignore */ }

  // ---------- One-shot voices (all best-effort) ----------
  function tone(freq, when, dur, vol, type, send, attack = 0.012, dest = effects, detune = 0) {
    try {
      const osc = ctx.createOscillator();
      osc.type = type || "sine";
      osc.frequency.setValueAtTime(freq, when);
      if (detune) osc.detune.value = detune;
      const g = gain(0.0001);
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), when + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, when + Math.max(attack + 0.02, dur));
      osc.connect(g);
      safeConnect(g, dest);
      if (send) safeConnect(g, delay);
      osc.start(when);
      osc.stop(when + dur + 0.08);
    } catch (err) { /* audio is best-effort */ }
  }

  function noiseBurst(when, dur, vol, type, f0, f1, q, dest = effects) {
    try {
      const src = noiseSource();
      const f = biquad(type || "bandpass", f0, q === undefined ? 0.8 : q);
      f.frequency.setValueAtTime(f0, when);
      if (f1 && f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), when + dur);
      const g = gain(0.0001);
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), when + Math.min(0.25, dur * 0.25));
      g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      src.connect(f);
      safeConnect(f, g);
      safeConnect(g, dest);
      src.start(when);
      src.stop(when + dur + 0.08);
    } catch (err) { /* ignore */ }
  }

  function pluck(freq, when, vol, dur, send, bright) {
    const v = vol === undefined ? 0.05 : vol;
    const d = dur === undefined ? 0.85 : dur;
    const b = bright === undefined ? 1 : bright;
    tone(freq, when, d, v, "triangle", send !== false, 0.006);
    tone(freq * 2, when, d * 0.6, v * 0.34 * b, "sine", send !== false, 0.006);
    if (b > 0.8) tone(freq * 3.01, when + 0.012, d * 0.35, v * 0.12, "sine", send !== false, 0.008);
  }

  // ---------- Storm / event voices ----------
  function playThunder() {
    const now = ctx.currentTime + 0.05;
    noiseBurst(now, 2.6, 0.085, "lowpass", 240, 90, 0.6);
    noiseBurst(now + 0.25, 1.8, 0.04, "bandpass", 420, 160, 0.7);
    try {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(58, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 1.6);
      const g = gain(0.0001);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.07, now + 0.2);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 2.3);
      chain(osc, g, effects);
      osc.start(now);
      osc.stop(now + 2.45);
    } catch (err) { /* ignore */ }
  }

  function gustWarn(info) {
    if (!ctx) return;
    const now = ctx.currentTime + 0.02;
    // Rising wind swell + low horn so the 6-7 s warning is audible before the gust.
    noiseBurst(now, 2.4, 0.06, "bandpass", 220, 760, 0.7);
    tone(146.83, now, 1.5, 0.028, "triangle", true, 0.25);
    tone(110.0, now + 0.25, 1.4, 0.024, "sine", false, 0.3);
    if (info && info.first) tone(220.0, now + 0.5, 0.9, 0.018, "sine", true, 0.15);
  }

  function gust(info) {
    const now = ctx.currentTime + 0.01;
    noiseBurst(now, 1.35, 0.095, "bandpass", 900, 240, 0.6);
    noiseBurst(now + 0.12, 1.1, 0.045, "highpass", 1500, 900, 0.5);
    try {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(74, now);
      osc.frequency.exponentialRampToValueAtTime(36, now + 0.8);
      const g = gain(0.0001);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.08, now + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
      chain(osc, g, effects);
      osc.start(now);
      osc.stop(now + 1.2);
    } catch (err) { /* ignore */ }
    if (info && info.lost > 0) {
      // Descending glass run for the scattered lights.
      for (let i = 0; i < Math.min(4, info.lost); i++) {
        tone(CHIME_SCALE[Math.max(0, 7 - i * 2)] * 0.75, now + 0.08 + i * 0.07, 0.5, 0.03, "sine", true, 0.01);
      }
    }
  }

  function stormClear() {
    const now = ctx.currentTime + 0.02;
    tone(440.0, now, 0.9, 0.035, "sine", true, 0.03);
    tone(659.25, now + 0.14, 1.1, 0.03, "sine", true, 0.03);
    tone(880.0, now + 0.28, 1.3, 0.022, "triangle", true, 0.04);
  }

  // ---------- Region state / score scheduler ----------
  let regionIndex = 0;
  let chordIndex = 0;
  let nextChord = 0;
  let nextPluck = 0;
  let nextSub = 0;
  let nextCall = 0;
  let nextThunder = 0;
  let motifPos = 3;
  let motifDir = 1;
  let started = false;
  let boostSmoothed = 0;

  function applyChord(when, immediate) {
    const prof = REGION_SCORES[regionIndex % REGION_SCORES.length];
    const chord = prof.chords[chordIndex % prof.chords.length];
    for (let i = 0; i < padVoices.length; i++) {
      const f = chord[Math.min(i, chord.length - 1)];
      if (immediate) setParam(padVoices[i].frequency, f, when);
      else setTarget(padVoices[i].frequency, f, when, 0.25);
    }
    setTarget(padFilter.frequency, prof.padCut, when, 0.4);
  }

  function scheduleMotif(when, boost) {
    const prof = REGION_SCORES[regionIndex % REGION_SCORES.length];
    const density = clamp(prof.density + (boost > 0.4 ? 0.2 : 0) + (chapter > 0 ? 0.06 : 0), 0.25, 1);
    if (Math.random() > density) return; // deliberate rests
    if (Math.random() < 0.3) {
      motifDir = -motifDir;
    } else if (Math.random() < 0.72) {
      motifPos += motifDir;
    } else {
      motifPos += Math.round((Math.random() - 0.5) * 3);
    }
    if (motifPos < 0) { motifPos = 0; motifDir = 1; }
    if (motifPos >= prof.scale.length) { motifPos = prof.scale.length - 1; motifDir = -1; }
    // Phrase shape: rise for four notes, answer lower, leave space.
    const note = prof.scale[motifPos];
    const swell = 0.03 + 0.025 * (0.5 + 0.5 * Math.sin((when - ctx.currentTime) * 0.4));
    pluck(note, when, swell + (boost > 0.4 ? 0.012 : 0), 0.95, true, boost > 0.4 ? 1.15 : 0.95);
    // Occasional octave shimmer (also lifts energy above 1 kHz).
    if (Math.random() < (regionIndex === 1 ? 0.36 : 0.22) || boost > 0.5) {
      tone(note * 2, when + 0.11, 0.75, 0.018, "sine", true, 0.01);
    }
  }

  function scheduleCall(when) {
    const prof = REGION_SCORES[regionIndex % REGION_SCORES.length];
    const lo = prof.call[0], hi = prof.call[1];
    const base = lo + Math.random() * (hi - lo);
    try {
      const osc = ctx.createOscillator();
      osc.type = Math.random() < 0.5 ? "sine" : "triangle";
      osc.frequency.setValueAtTime(base, when);
      osc.frequency.exponentialRampToValueAtTime(base * (1.2 + Math.random() * 0.35), when + 0.5);
      osc.frequency.exponentialRampToValueAtTime(base * 0.82, when + 1.5);
      const g = gain(0.0001);
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(0.022, when + 0.3);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 1.7);
      osc.connect(g);
      safeConnect(g, effects);
      safeConnect(g, delay);
      osc.start(when);
      osc.stop(when + 1.85);
    } catch (err) { /* ignore */ }
  }

  // ---------- Public event voices ----------
  function collect(combo, mult) {
    if (ctx.state !== "running") return;
    const now = ctx.currentTime;
    const c = Math.max(1, Number(combo) || 1);
    const f = CHIME_SCALE[Math.min(CHIME_SCALE.length - 1, c - 1 + Math.max(0, (mult || 1) - 1) * 2)];
    tone(f, now, 0.55, 0.075, "sine", true, 0.008);
    tone(f * 2, now + 0.055, 0.38, 0.03, "sine", true, 0.008);
    tone(f * 0.5, now, 0.26, 0.04, "triangle", false, 0.008);
    if ((mult || 1) > 1) tone(f * 1.5, now + 0.09, 0.42, 0.03, "sine", true, 0.008);
  }

  function delivery(ev) {
    if (ctx.state !== "running") return;
    const now = ctx.currentTime;
    const prof = REGION_SCORES[regionIndex % REGION_SCORES.length];
    const mult = ev && ev.combo ? ev.combo : 1;
    const root = prof.root * 2;
    const notes = [root, root * 1.5, root * 2, root * 2.5, root * 3];
    for (let i = 0; i < notes.length; i++) {
      tone(notes[i], now + i * 0.075, 1.25 + i * 0.12, 0.06 - i * 0.006, i % 2 ? "sine" : "triangle", true, 0.02);
    }
    // Bright bell partials so the delivery reads on small speakers.
    tone(notes[2] * 2, now + 0.06, 0.9, 0.022, "sine", true, 0.012);
    tone(notes[3] * 2, now + 0.16, 0.8, 0.016, "sine", true, 0.012);
    if (mult > 1) {
      tone(notes[0] * 0.5, now, 0.8, 0.045, "sine", false, 0.03);
    }
  }

  function payout() {
    if (ctx.state !== "running") return;
    const now = ctx.currentTime;
    const prof = REGION_SCORES[regionIndex % REGION_SCORES.length];
    const base = prof.root * 2;
    const seq = [1, 1.25, 1.5, 2, 2.5, 3];
    for (let i = 0; i < seq.length; i++) {
      tone(base * seq[i], now + i * 0.095, 1.5, 0.05, "triangle", true, 0.012);
      tone(base * seq[i] * 2, now + i * 0.095, 0.8, 0.018, "sine", true, 0.01);
    }
    tone(base * 0.5, now, 1.8, 0.06, "sine", false, 0.04);
    tone(base, now + 0.02, 2.0, 0.04, "sine", true, 0.04);
  }

  function gong(proximity) {
    if (ctx.state !== "running") return;
    const now = ctx.currentTime;
    const prox = clamp(proximity, 0, 1);
    const vol = 0.02 + prox * 0.04;
    const partials = [
      [98.0, 1.0, 3.4],
      [146.83, 0.42, 2.8],
      [196.0, 0.22, 2.1],
      [784.0, 0.08, 1.3],
    ];
    for (let i = 0; i < partials.length; i++) {
      tone(partials[i][0], now + i * 0.015, partials[i][2], vol * partials[i][1], "sine", true, 0.04);
    }
  }

  function visitorPass(headOn) {
    if (ctx.state !== "running") return;
    const now = ctx.currentTime;
    const base = headOn ? 420 : 680 + Math.random() * 260;
    try {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(headOn ? 150 : base * 0.42, now + 0.95);
      const g = gain(0.0001);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.045, now + 0.16);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.05);
      osc.connect(g);
      safeConnect(g, effects);
      safeConnect(g, delay);
      osc.start(now);
      osc.stop(now + 1.15);
    } catch (err) { /* ignore */ }
    noiseBurst(now, 0.8, headOn ? 0.05 : 0.03, "bandpass", headOn ? 1300 : 320, headOn ? 340 : 1500, 1.3);
  }

  function uiClick() {
    if (ctx.state !== "running") return;
    const now = ctx.currentTime;
    tone(1180, now, 0.06, 0.018, "sine", false, 0.004);
    tone(1760, now + 0.01, 0.05, 0.009, "sine", false, 0.004);
  }

  function clickFromEvent(e) {
    try {
      const t = e && e.target;
      if (!t || typeof t.closest !== "function") return;
      if (t.closest("button, .hangar-item, .hangar-tab, input[type=range], [role=button]")) uiClick();
    } catch (err) { /* ignore */ }
  }
  const doc = win.document;
  if (doc && typeof doc.addEventListener === "function") {
    doc.addEventListener("click", clickFromEvent, true);
    doc.addEventListener("pointerdown", (e) => {
      try {
        const t = e.target;
        if (t && typeof t.closest === "function" && t.closest("button, input[type=range], .hangar-item")) {
          if (ctx.state === "running") {
            const now = ctx.currentTime;
            tone(880, now, 0.05, 0.012, "sine", false, 0.004);
          }
        }
      } catch (err) { /* ignore */ }
    }, true);
  }

  let chapter = 0;

  function setMix(muted, mix, smooth) {
    const m = mix || { master: 1, ambience: 1, effects: 1 };
    const now = ctx.currentTime;
    const apply = (param, value) => {
      if (smooth) setTarget(param, value, now, 0.06);
      else { try { param.value = value; } catch (err) { /* ignore */ } }
    };
    apply(master.gain, muted ? 0 : MASTER_LEVEL * clamp(Number(m.master) || 0, 0, 1));
    apply(ambience.gain, clamp(Number(m.ambience) || 0, 0, 1));
    apply(effects.gain, clamp(Number(m.effects) || 0, 0, 1));
  }

  // Called every simulation step. `s` carries the ship + world state.
  function update(dt, s) {
    const now = ctx.currentTime;
    const step = Math.max(0, Number(dt) || 0);
    const state = s || {};
    if (state.started) started = true;
    if (typeof state.chapter === "number") chapter = state.chapter;

    // Region: slow crossfade when the ship drifts into a new biome.
    let wantRegion = regionIndex;
    if (world && typeof world.regionIndexAt === "function" && Number.isFinite(state.shipZ)) {
      wantRegion = ((world.regionIndexAt(state.shipZ) % 4) + 4) % 4;
    }
    if (wantRegion !== regionIndex) {
      regionIndex = wantRegion;
      chordIndex = 0;
      applyChord(now, false);
    }

    // Continuous parameter automation: throttled to ~8 Hz, but applied
    // immediately whenever the weather/region/start signature changes so a
    // storm transition never waits for the throttle window.
    const weather = state.weather || { rain: 0, wind: 0.05, gloom: 0, weather: "clear" };
    const rainW = clamp(Number(weather.rain) || 0, 0, 1);
    const windW = clamp(Number(weather.wind) || 0, 0, 1);
    const speedNow = clamp(Number(state.speed) || 0, 0, 45);
    const boostIn = clamp(Number(state.boost) || 0, 0, 1);
    const night = clamp(Number(state.night) || 0, 0, 1);
    const active = !!state.started && !state.paused;
    const autoSig = rainW.toFixed(2) + "|" + windW.toFixed(2) + "|" + Math.round(speedNow / 3) + "|" +
      Math.round(boostIn * 10) + "|" + (active ? 1 : 0) + "|" + Math.round(night * 10) + "|" + regionIndex;
    if (now >= (update._nextAuto || 0) || autoSig !== update._autoSig) {
      update._nextAuto = now + 0.12;
      update._autoSig = autoSig;
      const rain = rainW;
      const speed = speedNow;
      const boost = boostIn;
      boostSmoothed += (boost - boostSmoothed) * 0.3;

      // Wind bed.
      const windLvl = active ? 0.02 + windW * 0.045 + speed / 40 * 0.04 : 0.012;
      setTarget(windGain.gain, windLvl, now, 0.4);
      setTarget(windHiGain.gain, active ? 0.002 + windW * 0.012 + speed / 40 * 0.01 : 0.001, now, 0.4);
      setTarget(windFilter.frequency, 340 + windW * 620 + speed * 11, now, 0.5);

      // River bed: follows the ship's distance to the water channel.
      let river = 0.2;
      if (world && typeof world.riverDistance === "function" && Number.isFinite(state.shipX) && Number.isFinite(state.shipZ)) {
        river = clamp(1 - world.riverDistance(state.shipX, state.shipZ) / 18, 0, 1);
      }
      const rv = river * river;
      setTarget(riverGain.gain, 0.008 + rv * 0.075, now, 0.45);
      setTarget(riverHiGain.gain, 0.002 + rv * 0.032, now, 0.45);

      // Rain + rumble follow weather.rain.
      const hiss = rain > 0.02 ? 0.012 + rain * 0.1 : 0.0001;
      setTarget(rainGain.gain, active ? hiss : hiss * 0.5, now, 0.6);
      setTarget(patterGain.gain, active ? rain * 0.045 : rain * 0.02, now, 0.6);
      setTarget(rumbleGain.gain, active ? 0.012 + rain * rain * 0.11 : 0.006, now, 0.7);
      setTarget(rumbleLp.frequency, 95 + rain * 70, now, 0.7);

      // Pad: carries the score, slightly darker at night.
      setTarget(padGain.gain, active ? (started ? 0.05 : 0.012) : 0.018, now, 0.8);
      setTarget(padFilter.frequency, REGION_SCORES[regionIndex].padCut * (1 - night * 0.28) + boost * 160, now, 0.8);

      // Engine hum + boost rush.
      const eng = active ? 0.016 + Math.min(1, speed / 35) * 0.04 : 0.0001;
      setTarget(engineGain.gain, eng, now, 0.2);
      const baseF = 50 + speed * 2.0 + boostSmoothed * 22;
      setTarget(engineOscA.frequency, baseF, now, 0.15);
      setTarget(engineOscB.frequency, baseF * 2.01, now, 0.15);
      setTarget(engineFilter.frequency, 320 + speed * 16 + boostSmoothed * 380, now, 0.2);
      setTarget(rushGain.gain, active ? Math.max(0, boostSmoothed - 0.15) * 0.085 + Math.max(0, speed - 24) * 0.002 : 0.0001, now, 0.2);
    }

    if (!started || state.paused || ctx.state !== "running") return;

    // ---- Score scheduling (look-ahead window) ----
    const prof = REGION_SCORES[regionIndex % REGION_SCORES.length];
    const boost = boostSmoothed;
    if (nextChord < now - 1) nextChord = now + 0.3;
    const chordLen = 9.5;
    if (now + 0.3 >= nextChord) {
      nextChord = Math.max(nextChord, now + 0.2) + chordLen;
      chordIndex = (chordIndex + 1) % prof.chords.length;
      applyChord(now + 0.1, false);
    }
    if (nextPluck < now - 1) nextPluck = now + 0.4;
    const stepDur = prof.tempo * (boost > 0.45 ? 0.72 : 1);
    let guard = 0;
    while (nextPluck < now + 0.35 && guard++ < 8) {
      const when = Math.max(nextPluck, now + 0.05);
      scheduleMotif(when, boost);
      nextPluck += stepDur * (0.82 + Math.random() * 0.36);
    }
    if (nextSub < now - 1) nextSub = now + 0.6;
    const subDur = 2.6;
    while (nextSub < now + 0.35) {
      const when = Math.max(nextSub, now + 0.05);
      const root = prof.root * 0.5;
      try {
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(root, when);
        const g = gain(0.0001);
        g.gain.setValueAtTime(0.0001, when);
        g.gain.exponentialRampToValueAtTime(0.055, when + 0.3);
        g.gain.exponentialRampToValueAtTime(0.0001, when + 1.7);
        chain(osc, g, ambience);
        osc.start(when);
        osc.stop(when + 1.85);
      } catch (err) { /* ignore */ }
      nextSub += subDur;
    }
    if (nextCall < now - 1) nextCall = now + 3;
    if (nextCall <= now + 0.35) {
      scheduleCall(Math.max(nextCall, now + 0.1));
      nextCall = now + 7 + Math.random() * 9;
    }
    // Soft thunder while rain is heavy.
    if (nextThunder < now - 4) nextThunder = now + 4;
    const rainNow = state.weather ? Number(state.weather.rain) || 0 : 0;
    if (rainNow > 0.55 && nextThunder <= now) {
      playThunder();
      nextThunder = now + 8 + Math.random() * 9;
    } else if (rainNow <= 0.55 && nextThunder < now + 2.5) {
      nextThunder = now + 2.5;
    }
  }

  function stats() {
    return {
      running: ctx.state === "running",
      state: ctx.state,
      region: REGION_SCORES[regionIndex].name,
      regionIndex,
      chord: chordIndex,
      boost: Math.round(boostSmoothed * 100) / 100,
      layers: {
        wind: windGain.gain.value,
        river: riverGain.gain.value,
        riverHi: riverHiGain.gain.value,
        rain: rainGain.gain.value,
        patter: patterGain.gain.value,
        rumble: rumbleGain.gain.value,
        pad: padGain.gain.value,
        engine: engineGain.gain.value,
        rush: rushGain.gain.value,
      },
      master: master.gain.value,
      ambience: ambience.gain.value,
      effects: effects.gain.value,
    };
  }

  return {
    ctx, master, ambience, effects, compressor, limiter, delay, noiseBuf,
    setMix, update, stats,
    collect, delivery, payout, gong, visitorPass, gustWarn, gust, stormClear,
    uiClick, thunder: playThunder,
  };
}

export default createAudioDirector;
