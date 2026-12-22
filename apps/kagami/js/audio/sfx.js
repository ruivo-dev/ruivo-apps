// KAGAMI · the sound effect set.
//
// Every cue is a tiny procedural score: oscillators, filtered noise and gain
// envelopes from synth.js. No files. Each definition carries the metadata the
// mixer needs (category, priority, optional auto-duck) and a play() that writes
// into a Voice.
//
// Priority drives the voice cap and the reduced-cue accessibility mode:
//   0 ambience · 1 footsteps · 2 UI · 3 combat · 4 impact · 5 boss/critical

import {
  bell, koto, noise, pad, shamisen, taiko, tone, thump, whoosh, woodblock,
} from './synth.js';

const SFX = {
  // ------------------------------------------------------------------ blade
  blade_light_1: {
    label: 'Blade · Light I', category: 'blade', priority: 3,
    play(v, t, o) {
      const p = o.pitch;
      whoosh(v, t, { dur: 0.1, from: 700 * p, to: 2600 * p, gain: 0.34, q: 1.2 });
      tone(v, v.out, t, 'sine', 1500 * p, 0.025, 0.002, 0.06);
    },
  },
  blade_light_2: {
    label: 'Blade · Light II', category: 'blade', priority: 3,
    play(v, t, o) {
      const p = o.pitch;
      whoosh(v, t, { dur: 0.12, from: 820 * p, to: 3100 * p, gain: 0.32, q: 1.4 });
      tone(v, v.out, t, 'sine', 1750 * p, 0.022, 0.002, 0.07);
    },
  },
  blade_light_3: {
    label: 'Blade · Finisher', category: 'blade', priority: 4,
    play(v, t, o) {
      const p = o.pitch;
      whoosh(v, t, { dur: 0.17, from: 520 * p, to: 3800 * p, gain: 0.38, q: 1.1 });
      thump(v, t + 0.02, { gain: 0.08, freq: 130 * p, dur: 0.12 });
    },
  },
  blade_heavy: {
    label: 'Blade · Heavy', category: 'blade', priority: 4,
    play(v, t, o) {
      const p = o.pitch;
      whoosh(v, t, { dur: 0.24, from: 320 * p, to: 1900 * p, gain: 0.42, q: 0.9 });
      tone(v, v.out, t, 'triangle', 140 * p, 0.08, 0.01, 0.22, 0.6);
      noise(v, v.out, t + 0.05, 0.16, 0.06, { type: 'lowpass', freq: 900, q: 0.5 });
    },
  },

  // ----------------------------------------------------------------- impact
  hit_flesh: {
    label: 'Hit · Flesh', category: 'impact', priority: 4,
    play(v, t, o) {
      const p = o.pitch;
      thump(v, t, { gain: 0.32, freq: 120 * p, dur: 0.16 });
      noise(v, v.out, t, 0.05, 0.28, { type: 'bandpass', freq: 900 * p, q: 0.8 });
      tone(v, v.out, t, 'square', 210 * p, 0.045, 0.002, 0.05, 0.5);
    },
  },
  hit_armor: {
    label: 'Hit · Armor', category: 'impact', priority: 4,
    play(v, t, o) {
      const p = o.pitch;
      noise(v, v.out, t, 0.05, 0.22, { type: 'highpass', freq: 2200 });
      bell(v, t, 1720 * p, { gain: 0.04, dur: 0.3 });
      thump(v, t, { gain: 0.14, freq: 140 * p, dur: 0.09 });
    },
  },
  hit_heavy: {
    label: 'Hit · Heavy', category: 'impact', priority: 4, duck: 140,
    play(v, t, o) {
      const p = o.pitch;
      thump(v, t, { gain: 0.4, freq: 78 * p, dur: 0.3 });
      noise(v, v.out, t, 0.14, 0.28, { type: 'lowpass', freq: 700, q: 0.6 });
      bell(v, t, 420 * p, { gain: 0.045, dur: 0.5 });
    },
  },
  hit_break: {
    label: 'Hit · Posture Break', category: 'impact', priority: 4,
    play(v, t, o) {
      const p = o.pitch;
      thump(v, t, { gain: 0.28, freq: 90 * p, dur: 0.22 });
      for (let i = 0; i < 4; i++) {
        bell(v, t + i * 0.018, (1400 + i * 420) * p, { gain: 0.03, dur: 0.28 });
      }
      noise(v, v.out, t, 0.12, 0.14, { type: 'highpass', freq: 3000 });
    },
  },
  parry: {
    label: 'Parry', category: 'impact', priority: 4,
    play(v, t, o) {
      const p = o.pitch;
      bell(v, t, 1568 * p, { gain: 0.07, dur: 0.35 });
      noise(v, v.out, t, 0.03, 0.2, { type: 'bandpass', freq: 3200, q: 2 });
      tone(v, v.out, t, 'triangle', 880 * p, 0.045, 0.002, 0.09);
    },
  },
  parry_perfect: {
    label: 'Parry · Perfect', category: 'impact', priority: 5, duck: 220,
    play(v, t, o) {
      const p = o.pitch;
      bell(v, t, 1318 * p, { gain: 0.07, dur: 0.8 });
      bell(v, t + 0.05, 1976 * p, { gain: 0.06, dur: 1.0 });
      bell(v, t + 0.1, 2637 * p, { gain: 0.04, dur: 1.2 });
      taiko(v, t, { gain: 0.16, pitch: 1.1 });
      noise(v, v.out, t, 0.2, 0.07, { type: 'highpass', freq: 4200, attack: 0.01 });
    },
  },

  // --------------------------------------------------------------- movement
  dash: {
    label: 'Dash', category: 'movement', priority: 3,
    play(v, t, o) {
      const p = o.pitch;
      whoosh(v, t, { dur: 0.14, from: 480 * p, to: 1700 * p, gain: 0.28, q: 0.9 });
      tone(v, v.out, t, 'sine', 220 * p, 0.035, 0.004, 0.1, 0.6);
    },
  },
  flip: {
    label: 'Mirror Flip', category: 'movement', priority: 4,
    play(v, t, o) {
      const p = o.pitch;
      whoosh(v, t, { dur: 0.22, from: 900 * p, to: 5200 * p, gain: 0.15, q: 1.6 });
      bell(v, t + 0.02, 1046 * p, { gain: 0.045, dur: 0.9 });
      bell(v, t + 0.06, 1568 * p, { gain: 0.04, dur: 0.8 });
      pad(v, t, 130 * p, { gain: 0.035, dur: 0.5, attack: 0.05, release: 0.3 });
    },
  },
  footstep_1: {
    label: 'Footstep I', category: 'movement', priority: 1,
    play(v, t, o) {
      noise(v, v.out, t, 0.045, 0.06, { type: 'lowpass', freq: 800, q: 0.7 });
      tone(v, v.out, t, 'sine', 95 * o.pitch, 0.035, 0.003, 0.05, 0.7);
    },
  },
  footstep_2: {
    label: 'Footstep II', category: 'movement', priority: 1,
    play(v, t, o) {
      noise(v, v.out, t, 0.05, 0.055, { type: 'lowpass', freq: 620, q: 0.8 });
      tone(v, v.out, t, 'sine', 82 * o.pitch, 0.03, 0.003, 0.05, 0.7);
    },
  },
  land: {
    label: 'Land', category: 'movement', priority: 2,
    play(v, t, o) {
      thump(v, t, { gain: 0.16, freq: 70 * o.pitch, dur: 0.14 });
      noise(v, v.out, t, 0.06, 0.08, { type: 'lowpass', freq: 500 });
    },
  },

  // --------------------------------------------------------------- talisman
  talisman_blossom: {
    label: 'Talisman · Blossom', category: 'talisman', priority: 4,
    play(v, t, o) {
      const p = o.pitch;
      noise(v, v.out, t, 0.12, 0.09, { type: 'highpass', freq: 3600, attack: 0.01 });
      koto(v, t + 0.02, 880 * p, { gain: 0.09, dur: 0.5 });
      koto(v, t + 0.09, 1174 * p, { gain: 0.08, dur: 0.6 });
      koto(v, t + 0.16, 1568 * p, { gain: 0.07, dur: 0.8 });
    },
  },
  talisman_chain: {
    label: 'Talisman · Chain', category: 'talisman', priority: 4,
    play(v, t, o) {
      const p = o.pitch;
      for (let i = 0; i < 5; i++) {
        noise(v, v.out, t + i * 0.035, 0.03, 0.09, {
          type: 'bandpass', freq: (2400 + (i % 2) * 900) * p, q: 4,
        });
      }
      whoosh(v, t + 0.05, { dur: 0.16, from: 300 * p, to: 1400 * p, gain: 0.15 });
      bell(v, t + 0.16, 660 * p, { gain: 0.035, dur: 0.4 });
    },
  },
  talisman_ward: {
    label: 'Talisman · Ward', category: 'talisman', priority: 4,
    play(v, t, o) {
      const p = o.pitch;
      pad(v, t, 196 * p, { gain: 0.055, dur: 1.2, attack: 0.06, release: 0.6 });
      bell(v, t, 392 * p, { gain: 0.055, dur: 1.6 });
      tone(v, v.out, t, 'sine', 98 * p, 0.07, 0.02, 0.5, 1);
    },
  },
  ultimate: {
    label: 'Ultimate · Mirror Bloom', category: 'talisman', priority: 5, duck: 500,
    play(v, t, o) {
      const p = o.pitch;
      pad(v, t, 130 * p, { gain: 0.08, dur: 2.4, attack: 0.35, release: 1.2 });
      for (let i = 0; i < 6; i++) {
        koto(v, t + i * 0.06, 523 * Math.pow(2, i / 6) * p, { gain: 0.06, dur: 1.2 });
      }
      taiko(v, t + 0.06, { gain: 0.36, big: true });
      bell(v, t + 0.2, 1046 * p, { gain: 0.055, dur: 2.2 });
      noise(v, v.out, t, 0.9, 0.09, { type: 'highpass', freq: 3000, attack: 0.4 });
    },
  },

  // ------------------------------------------------------------------ enemy
  enemy_tell: {
    label: 'Enemy Tell', category: 'enemy', priority: 3,
    play(v, t, o) {
      const p = o.pitch;
      tone(v, v.out, t, 'triangle', 320 * p, 0.055, 0.01, 0.16, 1.6);
      noise(v, v.out, t, 0.08, 0.045, { type: 'bandpass', freq: 1400, q: 2 });
    },
  },
  enemy_death: {
    label: 'Enemy Death', category: 'enemy', priority: 3,
    play(v, t, o) {
      const p = o.pitch;
      tone(v, v.out, t, 'sawtooth', 300 * p, 0.07, 0.01, 0.5, 0.25);
      noise(v, v.out, t, 0.4, 0.11, { type: 'lowpass', freq: 1200, slide: 0.3 });
      thump(v, t + 0.05, { gain: 0.18, freq: 80 * p, dur: 0.3 });
      bell(v, t + 0.12, 392 * p, { gain: 0.028, dur: 0.8 });
    },
  },
  boss_roar: {
    label: 'Boss Roar', category: 'enemy', priority: 5, duck: 600,
    play(v, t, o) {
      const p = o.pitch;
      const { ctx } = v;
      const growl = ctx.createOscillator();
      growl.type = 'sawtooth';
      growl.frequency.setValueAtTime(58 * p, t);
      growl.frequency.exponentialRampToValueAtTime(42 * p, t + 0.9);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(240, t);
      lp.frequency.linearRampToValueAtTime(720, t + 0.3);
      lp.frequency.exponentialRampToValueAtTime(180, t + 0.9);
      lp.Q.value = 6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.3, t + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
      growl.connect(lp);
      lp.connect(g);
      g.connect(v.out);
      growl.start(t);
      growl.stop(t + 1);
      v.add(growl, t + 1);
      taiko(v, t, { gain: 0.46, big: true, pitch: 0.8 });
      taiko(v, t + 0.25, { gain: 0.28, big: true, pitch: 0.7 });
      noise(v, v.out, t, 0.7, 0.07, { type: 'lowpass', freq: 400, q: 0.5 });
    },
  },
  boss_phase: {
    label: 'Boss Phase', category: 'enemy', priority: 5, duck: 400,
    play(v, t, o) {
      const p = o.pitch;
      bell(v, t, 196 * p, { gain: 0.11, dur: 3 });
      taiko(v, t, { gain: 0.46, big: true });
      noise(v, v.out, t, 0.5, 0.09, { type: 'highpass', freq: 2000, slide: 3 });
      bell(v, t + 0.4, 392 * p, { gain: 0.07, dur: 2.2 });
    },
  },

  // --------------------------------------------------------------------- ui
  ui_move: {
    label: 'UI · Move', category: 'ui', priority: 2,
    play(v, t, o) { woodblock(v, t, 740 * o.pitch, 0.09); },
  },
  ui_confirm: {
    label: 'UI · Confirm', category: 'ui', priority: 2,
    play(v, t, o) {
      const p = o.pitch;
      koto(v, t, 880 * p, { gain: 0.09, dur: 0.4 });
      koto(v, t + 0.07, 1318 * p, { gain: 0.08, dur: 0.6 });
    },
  },
  ui_cancel: {
    label: 'UI · Cancel', category: 'ui', priority: 2,
    play(v, t, o) {
      const p = o.pitch;
      woodblock(v, t, 520 * p, 0.08);
      tone(v, v.out, t + 0.03, 'triangle', 392 * p, 0.045, 0.003, 0.12, 0.8);
    },
  },
  ui_open: {
    label: 'UI · Open', category: 'ui', priority: 2,
    play(v, t, o) {
      const p = o.pitch;
      noise(v, v.out, t, 0.1, 0.05, { type: 'highpass', freq: 2600 });
      bell(v, t + 0.02, 784 * p, { gain: 0.035, dur: 0.7 });
    },
  },
  ui_close: {
    label: 'UI · Close', category: 'ui', priority: 2,
    play(v, t, o) {
      const p = o.pitch;
      noise(v, v.out, t, 0.08, 0.045, { type: 'highpass', freq: 1800 });
      woodblock(v, t + 0.02, 560 * p, 0.06);
    },
  },

  // ------------------------------------------------------------------ player
  hurt: {
    label: 'Player Hurt', category: 'player', priority: 4,
    play(v, t, o) {
      const p = o.pitch;
      tone(v, v.out, t, 'sawtooth', 240 * p, 0.09, 0.004, 0.22, 0.35);
      noise(v, v.out, t, 0.12, 0.14, { type: 'bandpass', freq: 900, q: 0.8 });
    },
  },
  death: {
    label: 'Player Death', category: 'player', priority: 5, duck: 900,
    play(v, t, o) {
      const p = o.pitch;
      bell(v, t, 196 * p, { gain: 0.09, dur: 3.2 });
      tone(v, v.out, t, 'sawtooth', 180 * p, 0.08, 0.02, 1.2, 0.25);
      noise(v, v.out, t, 0.8, 0.07, { type: 'lowpass', freq: 600, slide: 0.4 });
    },
  },
  heal: {
    label: 'Heal', category: 'player', priority: 3,
    play(v, t, o) {
      const p = o.pitch;
      pad(v, t, 330 * p, { gain: 0.045, dur: 1.1, attack: 0.12, release: 0.7 });
      bell(v, t + 0.05, 660 * p, { gain: 0.045, dur: 1.4 });
      bell(v, t + 0.18, 990 * p, { gain: 0.035, dur: 1.2 });
    },
  },

  // ------------------------------------------------------------------- world
  pickup_petal: {
    label: 'Pickup · Petal', category: 'world', priority: 2,
    play(v, t, o) {
      const p = o.pitch;
      koto(v, t, 1046 * p, { gain: 0.07, dur: 0.5 });
      koto(v, t + 0.05, 1568 * p, { gain: 0.045, dur: 0.42 });
    },
  },
  pickup_item: {
    label: 'Pickup · Item', category: 'world', priority: 3,
    play(v, t, o) {
      const p = o.pitch;
      const notes = [523, 659, 784, 1046];
      for (let i = 0; i < notes.length; i++) {
        koto(v, t + i * 0.055, notes[i] * p, { gain: 0.07, dur: 0.8 });
      }
    },
  },
  checkpoint: {
    label: 'Checkpoint · Shrine', category: 'world', priority: 4, duck: 400,
    play(v, t, o) {
      const p = o.pitch;
      bell(v, t, 392 * p, { gain: 0.06, dur: 2.6 });
      pad(v, t, 196 * p, { gain: 0.045, dur: 2, attack: 0.3, release: 1.2 });
      taiko(v, t, { gain: 0.1 });
    },
  },
  mirror_shard: {
    label: 'Mirror Shard', category: 'world', priority: 3,
    play(v, t, o) {
      const p = o.pitch;
      for (let i = 0; i < 4; i++) {
        bell(v, t + i * 0.03, (1318 + i * 348) * p, { gain: 0.03, dur: 0.9 });
      }
      noise(v, v.out, t, 0.15, 0.05, { type: 'highpass', freq: 5000 });
    },
  },
  luster_gain: {
    label: 'Luster Gain', category: 'world', priority: 2,
    play(v, t, o) {
      const p = o.pitch;
      bell(v, t, 1174 * p, { gain: 0.04, dur: 1.1 });
      bell(v, t + 0.07, 1568 * p, { gain: 0.03, dur: 0.9 });
      noise(v, v.out, t, 0.2, 0.035, { type: 'highpass', freq: 4800, attack: 0.05 });
    },
  },
  combo_rank_up: {
    label: 'Combo Rank Up', category: 'world', priority: 3,
    play(v, t, o) {
      const p = o.pitch;
      const notes = [587, 698, 880, 1174];
      for (let i = 0; i < notes.length; i++) {
        koto(v, t + i * 0.05, notes[i] * p, { gain: 0.07, dur: 0.5 });
      }
    },
  },
  combo_break: {
    label: 'Combo Break', category: 'world', priority: 2,
    play(v, t, o) {
      const p = o.pitch;
      shamisen(v, t, 220 * p, { gain: 0.11, dur: 0.5 });
      tone(v, v.out, t + 0.03, 'triangle', 196 * p, 0.065, 0.004, 0.3, 0.6);
      noise(v, v.out, t, 0.08, 0.045, { type: 'lowpass', freq: 500 });
    },
  },
  door_open: {
    label: 'Door Open', category: 'world', priority: 3,
    play(v, t, o) {
      const p = o.pitch;
      tone(v, v.out, t, 'sawtooth', 72 * p, 0.055, 0.15, 0.6, 1.4);
      noise(v, v.out, t, 0.5, 0.045, { type: 'bandpass', freq: 300, q: 2, attack: 0.2 });
      thump(v, t + 0.5, { gain: 0.14, freq: 70, dur: 0.2 });
    },
  },

  // ------------------------------------------------- KAGAMI 3.0 skill verbs
  'skill-charge': {
    label: 'Skill · Charge', category: 'talisman', priority: 3,
    play(v, t, o) {
      const p = o.pitch;
      tone(v, v.out, t, 'triangle', 440 * p, 0.05, 0.004, 0.14, 1.6);
      noise(v, v.out, t, 0.12, 0.03, { type: 'highpass', freq: 3200, attack: 0.03 });
    },
  },
  'skill-nova': {
    label: 'Skill · Petal Nova', category: 'talisman', priority: 4, duck: 120,
    play(v, t, o) {
      const p = o.pitch;
      noise(v, v.out, t, 0.2, 0.12, { type: 'highpass', freq: 2600, attack: 0.01 });
      koto(v, t, 784 * p, { gain: 0.08, dur: 0.6 });
      koto(v, t + 0.06, 1174 * p, { gain: 0.07, dur: 0.7 });
      thump(v, t, { gain: 0.12, freq: 120 * p, dur: 0.14 });
    },
  },
  'skill-hook': {
    label: 'Skill · Chain Draw', category: 'talisman', priority: 4,
    play(v, t, o) {
      const p = o.pitch;
      for (let i = 0; i < 4; i++) {
        noise(v, v.out, t + i * 0.03, 0.025, 0.1, { type: 'bandpass', freq: (2600 + i * 500) * p, q: 5 });
      }
      whoosh(v, t + 0.04, { dur: 0.12, from: 400 * p, to: 1600 * p, gain: 0.16 });
    },
  },
  'skill-afterimage': {
    label: 'Skill · Mirror Image', category: 'talisman', priority: 4,
    play(v, t, o) {
      const p = o.pitch;
      bell(v, t, 1318 * p, { gain: 0.045, dur: 0.5 });
      bell(v, t + 0.04, 1976 * p, { gain: 0.04, dur: 0.6 });
      whoosh(v, t, { dur: 0.16, from: 1200 * p, to: 4800 * p, gain: 0.12 });
    },
  },
  'skill-ring': {
    label: 'Skill · Glass Bell', category: 'talisman', priority: 4, duck: 160,
    play(v, t, o) {
      const p = o.pitch;
      bell(v, t, 523 * p, { gain: 0.08, dur: 1.4 });
      bell(v, t + 0.03, 1046 * p, { gain: 0.05, dur: 1.2 });
      noise(v, v.out, t, 0.3, 0.05, { type: 'bandpass', freq: 2400, q: 3, attack: 0.01 });
    },
  },
  'skill-dash': {
    label: 'Skill · Foxfire Step', category: 'talisman', priority: 3,
    play(v, t, o) {
      const p = o.pitch;
      whoosh(v, t, { dur: 0.12, from: 600 * p, to: 2800 * p, gain: 0.2 });
      noise(v, v.out, t + 0.02, 0.14, 0.06, { type: 'bandpass', freq: 1600, q: 1.4 });
      bell(v, t + 0.05, 880 * p, { gain: 0.03, dur: 0.3 });
    },
  },
  'skill-wave': {
    label: 'Skill · Ink Tide', category: 'talisman', priority: 4,
    play(v, t, o) {
      const p = o.pitch;
      noise(v, v.out, t, 0.26, 0.1, { type: 'lowpass', freq: 900, slide: 0.5, attack: 0.01 });
      tone(v, v.out, t, 'sawtooth', 160 * p, 0.05, 0.01, 0.22, 0.7);
      shamisen(v, t + 0.03, 196 * p, { gain: 0.08, dur: 0.3 });
    },
  },
  'skill-rain': {
    label: 'Skill · Plum Rain', category: 'talisman', priority: 3,
    play(v, t, o) {
      const p = o.pitch;
      for (let i = 0; i < 5; i++) {
        koto(v, t + i * 0.04, (880 + i * 180) * p, { gain: 0.05, dur: 0.3 });
        noise(v, v.out, t + i * 0.04, 0.03, 0.04, { type: 'highpass', freq: 4200 });
      }
    },
  },
  'skill-guard': {
    label: 'Skill · Sakura Guard', category: 'talisman', priority: 4,
    play(v, t, o) {
      const p = o.pitch;
      pad(v, t, 262 * p, { gain: 0.05, dur: 0.9, attack: 0.04, release: 0.5 });
      bell(v, t, 659 * p, { gain: 0.05, dur: 1.2 });
      noise(v, v.out, t, 0.16, 0.045, { type: 'bandpass', freq: 1800, q: 1.2 });
    },
  },
  execute: {
    label: 'Execution', category: 'impact', priority: 5, duck: 260,
    play(v, t, o) {
      const p = o.pitch;
      whoosh(v, t, { dur: 0.1, from: 900 * p, to: 4200 * p, gain: 0.3 });
      thump(v, t + 0.03, { gain: 0.34, freq: 82 * p, dur: 0.28 });
      bell(v, t + 0.02, 392 * p, { gain: 0.05, dur: 1.1 });
      noise(v, v.out, t + 0.02, 0.16, 0.14, { type: 'highpass', freq: 2800 });
    },
  },
  explode: {
    label: 'Lantern Burst', category: 'impact', priority: 4, duck: 120,
    play(v, t, o) {
      const p = o.pitch;
      thump(v, t, { gain: 0.3, freq: 100 * p, dur: 0.24 });
      noise(v, v.out, t, 0.2, 0.16, { type: 'lowpass', freq: 1200, slide: 0.4 });
      for (let i = 0; i < 3; i++) bell(v, t + i * 0.02, (680 + i * 260) * p, { gain: 0.02, dur: 0.3 });
    },
  },
  blink: {
    label: 'Blink', category: 'enemy', priority: 3,
    play(v, t, o) {
      const p = o.pitch;
      tone(v, v.out, t, 'triangle', 1800 * p, 0.035, 0.002, 0.08, 0.4);
      noise(v, v.out, t, 0.06, 0.05, { type: 'bandpass', freq: 3600, q: 2 });
      bell(v, t + 0.04, 660 * p, { gain: 0.02, dur: 0.25 });
    },
  },
  'hit-break': {
    label: 'Hit · Poise Break', category: 'impact', priority: 4,
    play(v, t, o) {
      const p = o.pitch;
      thump(v, t, { gain: 0.26, freq: 88 * p, dur: 0.24 });
      for (let i = 0; i < 3; i++) bell(v, t + i * 0.02, (1200 + i * 480) * p, { gain: 0.03, dur: 0.3 });
      noise(v, v.out, t, 0.1, 0.1, { type: 'highpass', freq: 3400 });
    },
  },
};

export { SFX };

export const SFX_NAMES = Object.keys(SFX);

export const SFX_CATEGORIES = ['blade', 'impact', 'movement', 'talisman', 'enemy', 'ui', 'player', 'world'];
