/**
 * Cometfall audio engine.
 *
 * Structure
 *   unlock()  builds the AudioContext, master/music/sfx buses and a shared
 *             noise buffer. Until it runs, every public method is a silent
 *             no-op (state setters still remember their value).
 *   voices    tiny synth helpers (tone / noise / pluck / bell) that schedule an
 *             envelope, stop themselves and disconnect. A global voice cap
 *             keeps CPU bounded no matter how busy the board gets.
 *   sfx       game events mapped onto a warm cosmic palette: plucks for pegs,
 *             bell sines for crystals, filtered noise bursts for bombs, sub
 *             thuds for drains, and casino cues (coin clinks, reel ratchets,
 *             tiered payout stings and jackpot-pot ticks).
 *   music     a casino-lounge loop in swing time: walking bass, off-beat
 *             electric-piano comping, brushed ride/snare and sparse vibraphone
 *             flourishes whose density follows intensity. update(dt) schedules
 *             one bar just ahead of the audio clock, so no timers are used.
 */

const VOICE_CAP = 28;
const MASTER_LEVEL = 0.85;

// Swing lounge tempo: 104 BPM, four beats to the bar.
const MUSIC_BPM = 104;
const BEAT = 60 / MUSIC_BPM;
const BAR_LEN = BEAT * 4;

// Minor pentatonic: the "cosmic" colour used by pegs and the arp.
const PENTATONIC = [0, 3, 5, 7, 10];

// The lounge loop: Cmaj9 | Am7 | Dm9 | G13, one bar each. Rootless voicings
// for the electric-piano comp, with a walking bass line that leads into each
// next chord (G# -> A, E -> D, Ab -> G, D -> C).
const LOUNGE_CHORDS = [
  [52, 55, 59, 62],
  [55, 57, 60, 64],
  [53, 57, 60, 64],
  [53, 59, 62, 67],
];
const LOUNGE_BASS = [
  [36, 40, 43, 44],
  [45, 43, 41, 40],
  [38, 41, 43, 44],
  [43, 41, 40, 38],
];
const LOUNGE_VIBES = [72, 74, 76, 79, 81, 84];

// Payout motifs for winTier(): one rising bell run per tier (BIG, MEGA,
// COLOSSAL) and the warm chord each run lands on.
const WIN_RUNS = [
  [72, 76, 79, 84],
  [72, 76, 79, 84, 88, 91],
  [72, 76, 79, 84, 88, 91, 96],
];
const WIN_CHORDS = [
  [60, 64, 67, 72],
  [60, 64, 67, 72],
  [60, 64, 67, 72, 76],
];

const midiToHz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const lerp = (a, b, t) => a + (b - a) * t;

export function createAudio() {
  let ctx = null;
  let master = null;
  let sfxBus = null;
  let musicBus = null;
  let noiseBuffer = null;

  let muted = false;
  let musicVolume = 0.7;
  let sfxVolume = 0.8;
  let voices = 0;

  let musicOn = false;
  let intensity = 0;
  let nextBarAt = 0;
  let musicBar = 0;

  // ---------------------------------------------------------------- lifecycle

  function unlock() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }

    const Ctor =
      typeof window !== 'undefined'
        ? window.AudioContext || window.webkitAudioContext
        : typeof AudioContext !== 'undefined'
          ? AudioContext
          : null;
    if (!Ctor) return;

    ctx = new Ctor();

    master = ctx.createGain();
    master.gain.value = muted ? 0 : MASTER_LEVEL;
    master.connect(ctx.destination);

    sfxBus = ctx.createGain();
    sfxBus.gain.value = 0.9 * sfxVolume;
    sfxBus.connect(master);

    musicBus = ctx.createGain();
    musicBus.gain.value = 0;
    musicBus.connect(master);

    noiseBuffer = createNoiseBuffer();

    if (musicOn) armMusic();
    if (ctx.state === 'suspended') ctx.resume();
  }

  function setMuted(value) {
    muted = Boolean(value);
    if (!ctx) return;
    const t = ctx.currentTime;
    const gain = master.gain;
    gain.cancelScheduledValues(t);
    gain.setValueAtTime(gain.value, t);
    gain.linearRampToValueAtTime(muted ? 0 : MASTER_LEVEL, t + 0.1);
  }

  function isMuted() {
    return muted;
  }

  /** Set 0..1 SFX and music volumes (persisted by main settings). */
  function setVolumes({ sfx, music } = {}) {
    if (Number.isFinite(sfx)) sfxVolume = clamp01(sfx);
    if (Number.isFinite(music)) musicVolume = clamp01(music);
    if (!ctx) return;
    const t = ctx.currentTime;
    sfxBus.gain.setTargetAtTime(0.9 * sfxVolume, t, 0.02);
    if (musicOn) musicBus.gain.setTargetAtTime(musicVolume, t, 0.05);
  }

  // ------------------------------------------------------------- synth voices

  function reserveVoice() {
    if (!ctx || voices >= VOICE_CAP) return false;
    voices++;
    return true;
  }

  function releaseVoice() {
    voices = Math.max(0, voices - 1);
  }

  function createNoiseBuffer() {
    const length = Math.floor(ctx.sampleRate * 1.5);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function tone({
    type = 'sine',
    hz = 440,
    at = 0,
    attack = 0.005,
    decay = 0.25,
    gain = 0.1,
    glide = 0,
    detune = 0,
    bus = sfxBus,
  }) {
    if (!reserveVoice()) return;

    const t0 = at || ctx.currentTime;
    const end = t0 + attack + decay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(hz, t0);
    if (glide > 0) osc.frequency.exponentialRampToValueAtTime(glide, end);
    osc.detune.value = detune;

    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, end);

    osc.connect(env).connect(bus);
    osc.start(t0);
    osc.stop(end + 0.02);
    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
      releaseVoice();
    };
  }

  function noise({
    at = 0,
    duration = 0.2,
    gain = 0.08,
    type = 'lowpass',
    freq = 1200,
    glide = 0,
    q = 0.8,
    bus = sfxBus,
  }) {
    if (!reserveVoice()) return;

    const t0 = at || ctx.currentTime;
    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    src.buffer = noiseBuffer;
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t0);
    if (glide > 0) filter.frequency.exponentialRampToValueAtTime(glide, t0 + duration);
    filter.Q.value = q;

    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(Math.max(0.0002, gain), t0 + Math.min(0.012, duration * 0.25));
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    src.connect(filter).connect(env).connect(bus);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      env.disconnect();
      releaseVoice();
    };
  }

  function pluck(midi, strength, at = 0) {
    const hz = midiToHz(midi);
    tone({
      type: 'triangle',
      hz,
      at,
      attack: 0.003,
      decay: 0.14 + strength * 0.1,
      gain: 0.035 + strength * 0.06,
    });
    tone({
      type: 'sine',
      hz: hz * 2.005,
      at,
      attack: 0.002,
      decay: 0.07,
      gain: 0.012 + strength * 0.02,
    });
  }

  function bell(midi, gain, at = 0, decay = 0.6, bus = sfxBus) {
    const hz = midiToHz(midi);
    tone({ type: 'sine', hz, at, attack: 0.002, decay, gain, bus });
    tone({
      type: 'sine',
      hz: hz * 2.01,
      at,
      attack: 0.002,
      decay: decay * 0.55,
      gain: gain * 0.4,
      bus,
    });
  }

  // -------------------------------------------------------------------- sfx

  function peg(pitch01, strength) {
    if (!ctx) return;
    const p = clamp01(Number(pitch01) || 0);
    const s = clamp01(Number(strength) || 0);
    const idx = Math.round(p * (PENTATONIC.length * 2 - 1));
    const octave = Math.floor(idx / PENTATONIC.length);
    const midi = 57 + PENTATONIC[idx % PENTATONIC.length] + octave * 12;
    pluck(midi, s);
  }

  function pop(kind) {
    if (!ctx) return;
    switch (kind) {
      case 'ward':
        tone({ type: 'triangle', hz: midiToHz(57), attack: 0.004, decay: 0.35, gain: 0.08 });
        bell(69, 0.05, 0, 0.45);
        break;
      case 'crystal':
        bell(88, 0.06, 0, 0.5);
        bell(95, 0.03, 0.03, 0.32);
        break;
      case 'bomb':
        noise({ duration: 0.35, gain: 0.12, type: 'lowpass', freq: 1600, glide: 120 });
        tone({ type: 'sine', hz: 120, glide: 42, attack: 0.005, decay: 0.45, gain: 0.18 });
        break;
      case 'prism':
        [79, 84, 88, 91].forEach((m, i) => bell(m, 0.04, i * 0.045, 0.4));
        break;
      case 'heart':
        [60, 64, 67].forEach((m, i) =>
          tone({
            type: 'triangle',
            hz: midiToHz(m),
            at: i * 0.03,
            attack: 0.02,
            decay: 0.6,
            gain: 0.05,
          }),
        );
        break;
      case 'peg':
      default:
        pluck(69, 0.35);
        break;
    }
  }

  function wardBreak() {
    if (!ctx) return;
    [84, 81, 77, 72].forEach((m, i) => bell(m, 0.05 - i * 0.008, i * 0.06, 0.5));
    noise({ duration: 0.4, gain: 0.05, type: 'highpass', freq: 3200, glide: 900, q: 0.6 });
    tone({ type: 'sine', hz: 110, glide: 55, attack: 0.005, decay: 0.5, gain: 0.08 });
  }

  function drop() {
    if (!ctx) return;
    noise({ duration: 0.4, gain: 0.045, type: 'bandpass', freq: 700, glide: 180, q: 1.4 });
    tone({ type: 'sine', hz: 220, glide: 82, attack: 0.01, decay: 0.35, gain: 0.06 });
  }

  function nudge() {
    if (!ctx) return;
    noise({ duration: 0.22, gain: 0.05, type: 'bandpass', freq: 380, glide: 2400, q: 1.6 });
    tone({ type: 'triangle', hz: 150, glide: 340, attack: 0.002, decay: 0.22, gain: 0.05 });
    bell(84, 0.03, 0.05, 0.3);
  }

  function drain() {
    if (!ctx) return;
    tone({ type: 'sine', hz: 92, glide: 34, attack: 0.01, decay: 0.8, gain: 0.2 });
    tone({ type: 'triangle', hz: 184, glide: 68, attack: 0.01, decay: 0.45, gain: 0.05 });
    noise({ duration: 0.3, gain: 0.03, type: 'lowpass', freq: 320, glide: 70 });
  }

  function jackpot() {
    if (!ctx) return;
    const run = [60, 64, 67, 72, 76, 79, 84, 88];
    run.forEach((m, i) => bell(m, 0.055, i * 0.07, 0.55));
    [72, 76, 79, 84].forEach((m, i) =>
      tone({
        type: 'triangle',
        hz: midiToHz(m),
        at: 0.62 + i * 0.02,
        attack: 0.02,
        decay: 1.1,
        gain: 0.04,
      }),
    );
  }

  // -------------------------------------------------------------- casino sfx

  // Bright, short clink for coins landing on the counter.
  function coin() {
    if (!ctx) return;
    bell(96, 0.045, 0, 0.16);
    bell(103, 0.03, 0.045, 0.22);
    noise({ at: 0, duration: 0.025, gain: 0.012, type: 'highpass', freq: 5200, q: 0.6 });
  }

  // Slot reel spinning up: a quick ratchet of ticks that climb in pitch.
  function reel() {
    if (!ctx) return;
    for (let i = 0; i < 5; i++) {
      const at = i * 0.032;
      tone({
        type: 'triangle',
        hz: 620 * 1.18 ** i,
        at,
        attack: 0.001,
        decay: 0.045,
        gain: 0.028,
      });
      noise({
        at,
        duration: 0.02,
        gain: 0.012,
        type: 'highpass',
        freq: 2400 + i * 500,
        q: 0.7,
      });
    }
  }

  // Payout sting shared by every tier: the same rising run, plus an octave of
  // sparkle and a fuller closing chord as the tier grows. Level 1 = BIG,
  // 2 = MEGA, 3 = COLOSSAL; out-of-range values clamp.
  function winTier(level) {
    if (!ctx) return;
    const tier = Math.max(0, Math.min(2, Math.round(Number(level) || 1) - 1));
    const run = WIN_RUNS[tier];
    const chord = WIN_CHORDS[tier];
    const step = 0.07;
    const gain = 0.04 + tier * 0.005;

    run.forEach((midi, i) => bell(midi, Math.max(0.02, gain - i * 0.002), i * step, 0.4));

    if (tier > 0) {
      run.forEach((midi, i) => {
        if (i % 2 === 0) bell(midi + 12, 0.016 + tier * 0.004, i * step + 0.02, 0.22);
      });
    }

    const chordAt = run.length * step + 0.06;
    chord.forEach((midi, i) =>
      tone({
        type: i % 2 ? 'sine' : 'triangle',
        hz: midiToHz(midi),
        at: chordAt + i * 0.015,
        attack: 0.03,
        decay: 0.55 + tier * 0.12,
        gain: 0.028 + tier * 0.004,
      }),
    );
  }

  // Slot payout jingle: a pair gets a crisp three-note ding, a triple a
  // longer rising run with doubled bells.
  function slotWin(count) {
    if (!ctx) return;
    const triple = count >= 3;
    const run = triple ? [72, 76, 79, 84, 88, 91] : [76, 80, 83];
    run.forEach((m, i) => bell(m, 0.05, i * (triple ? 0.06 : 0.075), triple ? 0.5 : 0.36));
    if (triple) run.forEach((m, i) => bell(m + 12, 0.024, i * 0.06 + 0.02, 0.28));
    noise({ duration: 0.12, gain: 0.03, type: 'highpass', freq: 4200, q: 0.6 });
  }

  // Jackpot pot growing: an almost subliminal tick that creeps upward in
  // pitch as the counter climbs, capped so it never turns shrill.
  function pot(n) {
    if (!ctx) return;
    const steps = Math.min(Math.max(Number(n) || 0, 0), 48);
    const hz = 1568 * 2 ** (steps / 48);
    tone({ type: 'sine', hz, attack: 0.003, decay: 0.07, gain: 0.012 });
    tone({ type: 'sine', hz: hz * 2.004, attack: 0.002, decay: 0.035, gain: 0.004 });
  }

  function stageClear() {
    if (!ctx) return;
    [48, 55, 60, 64, 67].forEach((m, i) =>
      tone({
        type: i % 2 ? 'sine' : 'triangle',
        hz: midiToHz(m),
        at: i * 0.05,
        attack: 0.06,
        decay: 1.4,
        gain: 0.045,
      }),
    );
    [72, 76, 79].forEach((m, i) => bell(m, 0.04, 0.35 + i * 0.12, 0.7));
  }

  function upgrade() {
    if (!ctx) return;
    [72, 79, 84].forEach((m, i) => bell(m, 0.05, i * 0.09, 0.5));
    tone({ type: 'triangle', hz: midiToHz(60), attack: 0.02, decay: 0.8, gain: 0.04 });
  }

  function gameOver() {
    if (!ctx) return;
    [57, 53, 48, 45].forEach((m, i) =>
      tone({
        type: 'sine',
        hz: midiToHz(m),
        at: i * 0.22,
        attack: 0.03,
        decay: 1.4,
        gain: 0.08,
      }),
    );
    noise({ duration: 1.2, gain: 0.025, type: 'lowpass', freq: 600, glide: 90 });
  }

  // ------------------------------------------------------------------ music

  function armMusic() {
    const t = ctx.currentTime;
    nextBarAt = t + 0.08;
    musicBar = 0;
    const gain = musicBus.gain;
    gain.cancelScheduledValues(t);
    gain.setValueAtTime(gain.value, t);
    gain.linearRampToValueAtTime(Math.max(0.001, musicVolume), t + 0.6);
  }

  function startMusic() {
    musicOn = true;
    if (!ctx) return;
    armMusic();
  }

  function stopMusic() {
    musicOn = false;
    if (!ctx) return;
    const t = ctx.currentTime;
    const gain = musicBus.gain;
    gain.cancelScheduledValues(t);
    gain.setValueAtTime(gain.value, t);
    gain.linearRampToValueAtTime(0, t + 0.6);
  }

  function setIntensity(value) {
    intensity = clamp01(Number(value) || 0);
  }

  function barPos(barAt, beat) {
    return barAt + beat * BEAT;
  }

  // One swing bar of casino lounge: bass on every beat, piano comp on the
  // Charleston hits (beat 1 and the swung "and" of 2), soft brushes and ride.
  function scheduleBar(barAt, index) {
    const chord = LOUNGE_CHORDS[index % LOUNGE_CHORDS.length];
    const bass = LOUNGE_BASS[index % LOUNGE_BASS.length];
    const level = lerp(0.82, 1.12, intensity);

    // Walking bass: triangle pluck with a sine sub underneath.
    bass.forEach((midi, beat) => {
      const at = barPos(barAt, beat);
      const hz = midiToHz(midi);
      tone({ type: 'triangle', hz, at, attack: 0.008, decay: 0.42, gain: 0.05 * level, bus: musicBus });
      tone({ type: 'sine', hz, at, attack: 0.012, decay: 0.3, gain: 0.022 * level, bus: musicBus });
    });

    // Electric-piano stabs: beat 1 (longer) and the swung "and" of 2.
    for (const beat of [0, 1 + 2 / 3]) {
      const at = barPos(barAt, beat);
      chord.forEach((midi, i) => {
        tone({
          type: i % 2 ? 'sine' : 'triangle',
          hz: midiToHz(midi),
          at: at + i * 0.006,
          attack: 0.01,
          decay: beat === 0 ? 0.58 : 0.36,
          gain: (beat === 0 ? 0.019 : 0.015) * level,
          detune: (i - 1.5) * 2,
          bus: musicBus,
        });
      });
    }

    // Ride cymbal: the swung "ding, ding-a-ding" ride pattern.
    const ride = [0, 2 / 3, 1, 1 + 2 / 3, 2, 2 + 2 / 3, 3, 3 + 2 / 3];
    ride.forEach((beat, i) => {
      noise({
        at: barPos(barAt, beat),
        duration: i % 2 === 0 ? 0.055 : 0.032,
        gain: (i % 2 === 0 ? 0.016 : 0.009) * level,
        type: 'highpass',
        freq: 7000,
        q: 0.6,
        bus: musicBus,
      });
    });
    // Brushed snare on 2 and 4, soft kick on 1 and 3.
    for (const beat of [1, 3]) {
      noise({ at: barPos(barAt, beat), duration: 0.09, gain: 0.02 * level, type: 'bandpass', freq: 1900, q: 0.8, bus: musicBus });
    }
    for (const beat of [0, 2]) {
      tone({ type: 'sine', hz: 110, glide: 48, at: barPos(barAt, beat), attack: 0.004, decay: 0.15, gain: 0.05 * level, bus: musicBus });
    }

    // Vibraphone flourishes: sparse at rest, busier as the combo climbs.
    const notes = intensity > 0.55 ? 3 : intensity > 0.2 ? 2 : 1;
    for (let i = 0; i < notes; i += 1) {
      if (Math.random() > lerp(0.5, 0.92, intensity)) continue;
      if (index % 4 === 0 && i === 0) continue;
      const beat = [0.5, 1 + 2 / 3, 2 + 2 / 3, 3 + 2 / 3][(i + index) % 4];
      const midi = LOUNGE_VIBES[(Math.random() * LOUNGE_VIBES.length) | 0];
      bell(midi, 0.016 + intensity * 0.014, barPos(barAt, beat), 0.55, musicBus);
    }
  }

  // Called every frame. Bars are scheduled just ahead of the audio clock, so
  // the loop stays in time regardless of frame rate.
  function update() {
    if (!ctx || !musicOn) return;
    const now = ctx.currentTime;
    if (nextBarAt < now) nextBarAt = now + 0.05;
    if (nextBarAt < now + 0.4) {
      scheduleBar(nextBarAt, musicBar);
      nextBarAt += BAR_LEN;
      musicBar += 1;
    }
  }

  return {
    unlock,
    setMuted,
    isMuted,
    setVolumes,
    update,
    peg,
    pop,
    wardBreak,
    drop,
    nudge,
    drain,
    jackpot,
    coin,
    reel,
    winTier,
    slotWin,
    pot,
    stageClear,
    upgrade,
    gameOver,
    startMusic,
    setIntensity,
    stopMusic,
  };
}
