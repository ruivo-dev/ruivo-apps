// VESPER audio — every sound is synthesised live with Web Audio. No samples, no downloads.
// A slow pad carries the dusk; embers ring a pentatonic chime that climbs with the combo chain.

const CHORDS = {
  title: [73.42, 110.0, 164.81, 220.0, 329.63],
  leg1: [73.42, 110.0, 146.83, 174.61, 261.63],
  leg2: [58.27, 87.31, 146.83, 174.61, 220.0],
  leg3: [49.0, 98.0, 146.83, 174.61, 233.08],
  victory: [73.42, 110.0, 146.83, 185.0, 220.0, 293.66],
  defeat: [55.0, 82.41, 110.0, 130.81, 164.81],
};

// D major pentatonic, two octaves from D4.
const PENTA = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99, 880.0, 987.77, 1174.66];

export function createAudio() {
  let ctx = null;
  let master = null;
  let music = null;
  let wind = null;
  let windFilter = null;
  let rain = null;
  let wing = null;
  let wingFilter = null;
  let weather = null;
  let weatherFilter = null;
  let intensity = { flock: 0, fold: 0, wind: 0, rain: 0 };
  let noiseBuffer = null;
  let padFilter = null;
  let padVoices = [];
  let space = null;
  let spaceSend = null;
  let muted = false;
  let paused = false;
  let started = false;
  let lastChimeAt = 0;
  let padChord = 'none';

  function makeNoise(seconds = 3) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      // a little pink-ish filtering so the wind is soft rather than hissy
      b0 = 0.99765 * b0 + white * 0.099;
      b1 = 0.963 * b1 + white * 0.2965;
      b2 = 0.57 * b2 + white * 1.0526;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.22;
    }
    return buf;
  }

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC({ latencyHint: 'interactive' });
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 20;
    comp.ratio.value = 5;
    comp.attack.value = 0.006;
    comp.release.value = 0.24;
    comp.connect(ctx.destination);

    master = ctx.createGain();
    master.gain.value = muted || paused ? 0 : 0.82;
    master.connect(comp);

    music = ctx.createGain();
    music.gain.value = 0.85;
    music.connect(master);

    // a long, soft stereo-ish echo for chimes and flares
    const delay = ctx.createDelay(1.2);
    delay.delayTime.value = 0.36;
    const fb = ctx.createGain();
    fb.gain.value = 0.34;
    const wet = ctx.createGain();
    wet.gain.value = 0.42;
    space = ctx.createGain();
    space.gain.value = 1;
    space.connect(delay);
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(wet);
    wet.connect(master);
    spaceSend = space;

    noiseBuffer = makeNoise(4);

    // pad filter and its slow breathing
    padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 560;
    padFilter.Q.value = 0.7;
    padFilter.connect(music);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.055;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 190;
    lfo.connect(lfoGain);
    lfoGain.connect(padFilter.frequency);
    lfo.start();

    // wind bed
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuffer;
    windSrc.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 480;
    windFilter.Q.value = 0.55;
    wind = ctx.createGain();
    wind.gain.value = 0.0;
    windSrc.connect(windFilter);
    windFilter.connect(wind);
    wind.connect(master);
    windSrc.start();

    const windLfo = ctx.createOscillator();
    windLfo.frequency.value = 0.07;
    const windLfoGain = ctx.createGain();
    windLfoGain.gain.value = 0.026;
    windLfo.connect(windLfoGain);
    windLfoGain.connect(wind.gain);
    windLfo.start();

    // high, thin air
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = noiseBuffer;
    rainSrc.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2600;
    rain = ctx.createGain();
    rain.gain.value = 0.0;
    rainSrc.connect(hp);
    hp.connect(rain);
    rain.connect(master);
    rainSrc.start();

    // wing-whirr layer: the sound of a thousand wings, tied to flock size and fold
    const wingSrc = ctx.createBufferSource();
    wingSrc.buffer = noiseBuffer;
    wingSrc.loop = true;
    wingFilter = ctx.createBiquadFilter();
    wingFilter.type = 'bandpass';
    wingFilter.frequency.value = 760;
    wingFilter.Q.value = 0.85;
    wing = ctx.createGain();
    wing.gain.value = 0.0;
    wingSrc.connect(wingFilter);
    wingFilter.connect(wing);
    wing.connect(master);
    wingSrc.start();

    // wet-weather layer (rain proper), separate from the high air hiss above
    const weatherSrc = ctx.createBufferSource();
    weatherSrc.buffer = noiseBuffer;
    weatherSrc.loop = true;
    weatherFilter = ctx.createBiquadFilter();
    weatherFilter.type = 'bandpass';
    weatherFilter.frequency.value = 2200;
    weatherFilter.Q.value = 0.45;
    weather = ctx.createGain();
    weather.gain.value = 0.0;
    weatherSrc.connect(weatherFilter);
    weatherFilter.connect(weather);
    weather.connect(master);
    weatherSrc.start();

    // five pad voices
    for (let i = 0; i < 6; i++) {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'sine' : i === 1 ? 'triangle' : 'sawtooth';
      osc.frequency.value = 110;
      osc.detune.value = i % 2 === 0 ? -4 : 5;
      const gain = ctx.createGain();
      gain.gain.value = i === 5 ? 0 : i === 0 ? 0.085 : 0.034 - i * 0.002;
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (pan) {
        pan.pan.value = (i / 5 - 0.5) * 1.1;
        osc.connect(gain);
        gain.connect(pan);
        pan.connect(padFilter);
      } else {
        osc.connect(gain);
        gain.connect(padFilter);
      }
      osc.start();
      padVoices.push({ osc, gain });
    }
    started = true;
    return true;
  }

  function setChord(name, immediate = false) {
    if (!ctx) return;
    if (padChord === name) return;
    padChord = name;
    const notes = CHORDS[name] || CHORDS.title;
    const now = ctx.currentTime;
    const glide = immediate ? 0.05 : 1.1;
    padVoices.forEach((v, i) => {
      const hz = notes[i] ?? notes[notes.length - 1] * (i % 2 === 0 ? 1 : 2);
      v.osc.frequency.cancelScheduledValues(now);
      v.osc.frequency.setTargetAtTime(hz, now, glide * 0.45);
      const on = i < notes.length;
      const level = i === 5 ? (name === 'victory' ? 0.05 : 0.0) : i === 0 ? 0.09 : 0.034 - i * 0.002;
      v.gain.gain.setTargetAtTime(on ? level : 0, now, 0.55);
    });
    if (padFilter) {
      const cutoff = name === 'victory' ? 1450 : name === 'defeat' ? 330 : name === 'leg3' ? 880 : name === 'leg2' ? 720 : 600;
      padFilter.frequency.setTargetAtTime(cutoff, now, 0.9);
    }
    if (rain) {
      rain.gain.setTargetAtTime(name === 'victory' ? 0.012 : 0.004, now, 1.4);
    }
  }

  function tone(freq, start, dur, peak, type = 'sine', pan = 0, send = 0.55) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(peak, start + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    let tail = g;
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      tail = p;
    }
    tail.connect(music);
    if (spaceSend && send > 0) {
      const s = ctx.createGain();
      s.gain.value = send;
      tail.connect(s);
      s.connect(spaceSend);
    }
    osc.connect(g);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  function noiseBurst(dur, peak, filterType, f0, f1, q, startOffset = 0) {
    if (!ctx) return;
    const now = ctx.currentTime + startOffset;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    src.loopStart = Math.random() * 2;
    src.loopEnd = src.loopStart + 1.7;
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, now);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(peak, now + Math.min(0.06, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(f);
    f.connect(g);
    g.connect(master);
    if (spaceSend) {
      const s = ctx.createGain();
      s.gain.value = 0.35;
      g.connect(s);
      s.connect(spaceSend);
    }
    src.start(now);
    src.stop(now + dur + 0.05);
  }

  return {
    ensure,
    get ready() { return started; },
    get state() { return ctx ? ctx.state : 'none'; },

    setMuted(next) {
      muted = next;
      if (master && ctx) master.gain.setTargetAtTime(muted || paused ? 0 : 0.82, ctx.currentTime, 0.06);
    },
    setPaused(next) {
      paused = next;
      if (master && ctx) master.gain.setTargetAtTime(muted || paused ? 0 : 0.82, ctx.currentTime, 0.08);
    },
    setChord(name, immediate = false) {
      if (!ctx) return;
      setChord(name, immediate);
    },

    start() {
      if (!ensure()) return;
      setChord('leg1');
      const t = ctx.currentTime;
      this.uiTick(0);
      noiseBurst(0.9, 0.09, 'bandpass', 300, 2400, 0.7);
      tone(293.66, t + 0.08, 1.5, 0.085, 'sine', -0.25, 0.7);
      tone(440.0, t + 0.22, 1.6, 0.06, 'sine', 0.25, 0.7);
    },

    uiTick(delay = 0) {
      if (!ctx) return;
      const t = ctx.currentTime + delay;
      tone(880, t, 0.14, 0.035, 'sine', 0, 0.25);
    },

    chime(combo, leg = 1) {
      if (!ctx) return;
      const now = ctx.currentTime;
      if (now - lastChimeAt < 0.055) return;
      lastChimeAt = now;
      const idx = Math.min(PENTA.length - 1, Math.max(0, combo - 1) + (leg - 1) * 1);
      const base = PENTA[idx];
      const pan = (Math.random() - 0.5) * 0.7;
      tone(base, now, 1.05, 0.095, 'sine', pan, 0.65);
      tone(base * 2, now + 0.012, 0.7, 0.032, 'triangle', -pan, 0.55);
      if (combo >= 5) tone(base * 1.5, now + 0.04, 0.8, 0.026, 'sine', pan * 0.5, 0.5);
    },

    bloom() {
      if (!ctx) return;
      const t = ctx.currentTime;
      noiseBurst(0.55, 0.16, 'bandpass', 260, 2400, 0.7);
      tone(523.25, t + 0.02, 0.7, 0.055, 'sine', -0.2, 0.6);
      tone(783.99, t + 0.08, 0.8, 0.04, 'sine', 0.2, 0.6);
    },

    rise() {
      if (!ctx) return;
      const t = ctx.currentTime;
      tone(392.0, t, 0.55, 0.065, 'triangle', -0.15, 0.5);
      tone(587.33, t + 0.08, 0.85, 0.055, 'sine', 0.15, 0.6);
      tone(783.99, t + 0.16, 0.75, 0.03, 'sine', 0, 0.5);
    },

    flare() {
      if (!ctx) return;
      const now = ctx.currentTime;
      noiseBurst(0.55, 0.22, 'bandpass', 340, 3600, 0.9);
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(46, now + 0.42);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.2, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
      osc.connect(g);
      g.connect(master);
      osc.start(now);
      osc.stop(now + 0.55);
      tone(1174.66, now + 0.02, 0.9, 0.045, 'sine', 0.2, 0.8);
    },

    eaten() {
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(150, now);
      osc.frequency.exponentialRampToValueAtTime(58, now + 0.22);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.16, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      osc.connect(g);
      g.connect(master);
      osc.start(now);
      osc.stop(now + 0.32);
      noiseBurst(0.16, 0.09, 'lowpass', 900, 200, 0.7);
    },

    dive() {
      if (!ctx) return;
      const now = ctx.currentTime;
      tone(1080, now, 0.5, 0.05, 'triangle', 0.3, 0.5);
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1440, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.38);
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1500;
      f.Q.value = 2.2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.035, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);
      osc.connect(f);
      f.connect(g);
      g.connect(master);
      osc.start(now);
      osc.stop(now + 0.5);
    },

    legClear() {
      if (!ctx) return;
      const now = ctx.currentTime;
      const notes = [293.66, 369.99, 440.0, 587.33, 739.99];
      notes.forEach((f, i) => {
        tone(f, now + i * 0.09, 1.5, 0.075, 'sine', (i - 2) * 0.22, 0.7);
        tone(f * 2, now + i * 0.09 + 0.015, 0.8, 0.022, 'triangle', -(i - 2) * 0.2, 0.5);
      });
    },

    victory() {
      if (!ctx) return;
      setChord('victory');
      const now = ctx.currentTime;
      const run = [293.66, 369.99, 440.0, 587.33, 739.99, 880.0, 1174.66, 1479.98];
      run.forEach((f, i) => {
        const t = now + 0.15 + i * 0.11;
        tone(f, t, 2.2, 0.085, 'sine', Math.sin(i * 1.7) * 0.45, 0.8);
        tone(f * 0.5, t, 2.6, 0.04, 'triangle', -Math.sin(i * 1.7) * 0.4, 0.6);
      });
    },

    defeat() {
      if (!ctx) return;
      setChord('defeat');
      const now = ctx.currentTime;
      noiseBurst(2.0, 0.07, 'bandpass', 900, 160, 0.6);
      tone(220.0, now + 0.05, 2.4, 0.075, 'sine', -0.2, 0.6);
      tone(146.83, now + 0.35, 2.8, 0.07, 'sine', 0.2, 0.6);
      tone(110.0, now + 0.75, 3.2, 0.06, 'triangle', 0, 0.4);
    },

    title() {
      if (!ctx) return;
      setChord('title');
    },

    /** Mix the continuous layers from the live flight: flock size, fold ribbon, wind and rain. */
    setIntensity(next) {
      intensity = { ...intensity, ...next };
      if (!ctx) return;
      const now = ctx.currentTime;
      const { flock, fold, wind: windAmt, rain: rainAmt } = intensity;
      const wingTarget = Math.min(0.085, 0.012 + 0.05 * flock) * (1 + 0.9 * fold);
      if (wing) wing.gain.setTargetAtTime(wingTarget, now, 0.25);
      if (wingFilter) wingFilter.frequency.setTargetAtTime(680 + fold * 1100 + flock * 160, now, 0.3);
      if (wind) wind.gain.setTargetAtTime(0.02 + windAmt * 0.055, now, 0.4);
      if (weather) weather.gain.setTargetAtTime(rainAmt * 0.085, now, 0.4);
      if (weatherFilter) weatherFilter.frequency.setTargetAtTime(1600 + windAmt * 1300, now, 0.6);
    },

    comet() {
      if (!ctx) return;
      const now = ctx.currentTime;
      tone(880.0, now, 0.5, 0.07, 'sine', -0.2, 0.8);
      tone(1174.66, now + 0.055, 0.7, 0.065, 'sine', 0.15, 0.8);
      tone(1760.0, now + 0.12, 0.9, 0.05, 'sine', 0.3, 0.8);
      noiseBurst(0.45, 0.07, 'bandpass', 1800, 5200, 1.2);
    },

    perfect() {
      if (!ctx) return;
      const now = ctx.currentTime;
      noiseBurst(0.32, 0.09, 'highpass', 2400, 5200, 0.6);
      tone(587.33, now, 1.3, 0.085, 'sine', 0, 0.8);
      tone(880.0, now + 0.035, 1.4, 0.075, 'sine', -0.25, 0.8);
      tone(1174.66, now + 0.07, 1.5, 0.07, 'sine', 0.25, 0.8);
      tone(2349.32, now + 0.09, 0.8, 0.025, 'triangle', 0, 0.7);
    },

    shape(kind = 1) {
      if (!ctx) return;
      const now = ctx.currentTime;
      const scale = kind === 2 ? [293.66, 440.0, 523.25, 739.99, 880.0, 1174.66] : [293.66, 369.99, 440.0, 587.33, 739.99, 880.0, 1174.66];
      scale.forEach((f, i) => {
        tone(f, now + 0.06 + i * 0.075, 1.9, 0.07, 'sine', Math.sin(i * 1.9) * 0.5, 0.85);
        tone(f * 2, now + 0.09 + i * 0.075, 0.9, 0.02, 'triangle', -Math.sin(i * 1.9) * 0.4, 0.6);
      });
      noiseBurst(1.1, 0.075, 'bandpass', 500, 3400, 0.6);
    },

    boss() {
      if (!ctx) return;
      const now = ctx.currentTime;
      const growl = ctx.createOscillator();
      growl.type = 'sawtooth';
      growl.frequency.setValueAtTime(62, now);
      growl.frequency.exponentialRampToValueAtTime(40, now + 1.5);
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(340, now);
      f.frequency.exponentialRampToValueAtTime(110, now + 1.4);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.16, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.7);
      growl.connect(f);
      f.connect(g);
      g.connect(master);
      growl.start(now);
      growl.stop(now + 1.8);
      tone(82.41, now + 0.05, 1.5, 0.11, 'sine', 0, 0.5);
      tone(61.74, now + 0.42, 1.3, 0.10, 'sine', 0, 0.5);
      noiseBurst(1.1, 0.07, 'bandpass', 150, 60, 0.7);
    },

    bossDown() {
      if (!ctx) return;
      const now = ctx.currentTime;
      noiseBurst(0.7, 0.14, 'bandpass', 1800, 180, 0.8);
      [293.66, 440.0, 587.33, 739.99, 880.0].forEach((f, i) => {
        tone(f, now + 0.08 + i * 0.07, 1.6, 0.075, 'sine', (i - 2) * 0.24, 0.8);
      });
    },

    roostOpen() {
      if (!ctx) return;
      const now = ctx.currentTime;
      noiseBurst(1.2, 0.06, 'bandpass', 700, 3200, 0.7);
      [293.66, 369.99, 440.0, 587.33].forEach((f, i) => {
        tone(f, now + 0.05 + i * 0.13, 2.1, 0.075, 'sine', (i - 1.5) * 0.3, 0.8);
      });
    },

    bank() {
      if (!ctx) return;
      const now = ctx.currentTime;
      if (now - lastChimeAt < 0.11) return;
      lastChimeAt = now;
      tone(1174.66 + Math.random() * 180, now, 0.8, 0.035, 'sine', (Math.random() - 0.5) * 0.6, 0.75);
    },

    thunder(delay = 0) {
      if (!ctx) return;
      const now = ctx.currentTime + delay;
      noiseBurst(1.8, 0.16, 'lowpass', 280, 70, 0.8, delay);
      noiseBurst(0.55, 0.08, 'lowpass', 620, 160, 0.7, delay + 0.08);
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(58, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 1.2);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.11, now + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);
      osc.connect(g);
      g.connect(master);
      osc.start(now);
      osc.stop(now + 1.5);
    },

    horn() {
      if (!ctx) return;
      const now = ctx.currentTime;
      [82.41, 123.47].forEach((f, i) => {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = f;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(180, now);
        lp.frequency.linearRampToValueAtTime(520, now + 0.7);
        lp.frequency.linearRampToValueAtTime(220, now + 1.9);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(i === 0 ? 0.055 : 0.04, now + 0.55);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 2.0);
        osc.connect(lp);
        lp.connect(g);
        g.connect(master);
        osc.start(now);
        osc.stop(now + 2.1);
      });
    },
  };
}
