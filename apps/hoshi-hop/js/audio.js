// Synthesized WebAudio effects for Gloomfall. No sample files are loaded.

let ctx = null;
let master = null;
const buffers = new Map();

const RATE = 32000;

function envelope(t, attack, decay) {
  return Math.min(1, t / attack) * Math.exp(-t / decay);
}

function make(seconds, fn) {
  if (!ctx) return null;
  const n = Math.ceil(RATE * seconds);
  const buf = ctx.createBuffer(1, n, RATE);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = fn(i / RATE, seconds);
  return buf;
}

function chirp(t, f0, f1, dur) {
  const u = Math.min(1, t / dur);
  return Math.sin(Math.PI * 2 * (f0 * t + 0.5 * (f1 - f0) * t * u));
}

function bell(t, freq, decay) {
  return (
    Math.sin(Math.PI * 2 * freq * t) +
    0.34 * Math.sin(Math.PI * 2 * freq * 2.01 * t) +
    0.12 * Math.sin(Math.PI * 2 * freq * 3.02 * t)
  ) * Math.exp(-t / decay);
}

function buildBuffers() {
  if (buffers.size || !ctx) return;
  buffers.set("jump", make(0.2, (t) => chirp(t, 420, 760, 0.2) * envelope(t, 0.006, 0.075) * 0.8));
  buffers.set("jump2", make(0.26, (t) => (chirp(t, 620, 1180, 0.26) * envelope(t, 0.005, 0.085) * 0.55 + Math.sin(Math.PI * 2 * 1568 * t) * envelope(t, 0.004, 0.09) * 0.32)));
  buffers.set("land", make(0.16, (t) => chirp(t, 150, 68, 0.16) * envelope(t, 0.004, 0.06) * 0.9));
  buffers.set("spring", make(0.44, (t) => {
    const u = Math.min(1, t / 0.44);
    const f = 210 + 380 * Math.sin(u * Math.PI) + 26 * Math.sin(t * 2 * Math.PI * 24) * (1 - u);
    return Math.sin(Math.PI * 2 * f * t) * envelope(t, 0.006, 0.17) * 0.8;
  }));
  buffers.set("stomp", make(0.22, (t) => {
    const thump = chirp(t, 190, 78, 0.22) * envelope(t, 0.004, 0.06) * 0.8;
    const pop = bell(t, 880, 0.05) * envelope(t, 0.003, 0.045) * 0.42;
    return thump + pop;
  }));
  buffers.set("burst", make(1.15, (t) => {
    const boom = chirp(t, 110, 42, 0.8) * envelope(t, 0.008, 0.28) * 0.85;
    let chime = 0;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568.0];
    for (let i = 0; i < notes.length; i++) {
      const delay = i * 0.055;
      if (t >= delay) chime += bell(t - delay, notes[i], 0.4) * (0.32 - i * 0.025);
    }
    const swirl = Math.sin(Math.PI * 2 * (900 + 500 * Math.sin(t * 7)) * t) * envelope(t, 0.05, 0.32) * 0.08;
    return boom + chime + swirl;
  }));
  buffers.set("lantern", make(0.46, (t) => {
    const crack = chirp(t, 300, 92, 0.25) * envelope(t, 0.003, 0.07) * 0.8;
    const toll = bell(t, 233.08, 0.16) * 0.42 + bell(t, 311.13, 0.12) * 0.25;
    return crack + toll;
  }));
  buffers.set("wave", make(0.72, (t) => {
    const notes = [392.0, 523.25, 659.25, 783.99];
    let sum = 0;
    for (let i = 0; i < notes.length; i++) {
      const d = i * 0.085;
      if (t >= d) sum += bell(t - d, notes[i], 0.22) * 0.36;
    }
    return sum;
  }));
  buffers.set("cleared", make(0.9, (t) => {
    const notes = [659.25, 783.99, 1046.5, 1318.5];
    let sum = 0;
    for (let i = 0; i < notes.length; i++) {
      const d = i * 0.07;
      if (t >= d) sum += bell(t - d, notes[i], 0.26) * 0.38;
    }
    return sum;
  }));
  buffers.set("win", make(1.7, (t) => {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568.0, 2093.0, 2637.0];
    let sum = 0;
    for (let i = 0; i < notes.length; i++) {
      const d = i * 0.105;
      if (t >= d) sum += bell(t - d, notes[i], 0.5) * (0.44 - i * 0.035);
    }
    const sparkle = Math.sin(Math.PI * 2 * 2637 * t) * Math.exp(-t / 0.6) * 0.06 * Math.max(0, Math.sin(t * 30));
    return sum + sparkle;
  }));
  buffers.set("lose", make(1.35, (t) => {
    const notes = [392.0, 349.23, 311.13, 261.63, 207.65];
    let sum = 0;
    for (let i = 0; i < notes.length; i++) {
      const d = i * 0.14;
      if (t >= d) sum += bell(t - d, notes[i], 0.42) * 0.34;
    }
    const low = Math.sin(Math.PI * 2 * 65.4 * t) * envelope(t, 0.05, 0.5) * 0.28;
    return sum + low;
  }));
  buffers.set("respawn", make(0.32, (t) => chirp(t, 680, 320, 0.32) * envelope(t, 0.008, 0.12) * 0.6));
  buffers.set("split", make(0.3, (t) => (chirp(t, 420, 980, 0.18) * envelope(t, 0.004, 0.06) * 0.42 + bell(t, 1320, 0.07) * 0.25)));
}

export function unlockAudio() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.55;
      master.connect(ctx.destination);
      buildBuffers();
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
  } catch (err) {
    ctx = null;
  }
}

export function playSfx(name, volume = 1, rate = 1) {
  try {
    if (!ctx) return;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    const buf = buffers.get(name);
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = Math.max(0.5, Math.min(2.2, rate));
    const gain = ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain);
    gain.connect(master);
    src.start();
  } catch (err) {
    // Audio is best-effort; never let it break gameplay.
  }
}
