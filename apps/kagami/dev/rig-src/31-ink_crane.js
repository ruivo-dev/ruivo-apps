// ===========================================================================
// BOSS 2 — INK CRANE (great origami/ink crane, ~150px wingspan, floats)
// ===========================================================================
const CRA_PAL = {
  p0: '#a8c2de', p1: '#eef5fc', p2: '#ffffff', p3: '#ffffff',
  s0: '#2e4e6e', s1: '#4e7a9e', s2: '#78a4c6', s3: '#c2e0f2',
  j0: '#12664e', j1: '#26a07c', j2: '#46cf98', j3: '#8af0c4', j4: '#e6fff4',
  ink0: '#0a1022', ink1: '#1a2648', ink2: '#32487a', ink3: '#7a9cd8',
  crown: '#e03a3f', crownHi: '#ff8a70', beak0: '#9a6420', beak1: '#f0b03a', beak2: '#ffe9a0', leg0: '#8a5a1e', leg1: '#eeb64e',
  eye: '#ff6a3a', eyeCore: '#fff4d8', pupil: '#2a0c12',
  slashCore: '#ffffff', slashMid: '#7fe0b8', slashOut: '#4bbd8c',
  mote: '#7fe0b8', moteCore: '#ffffff', ink: '#141024', gold: '#f6c453', goldHi: '#ffe9a8',
};
const CRA_PAL_R = Object.assign({}, CRA_PAL, {
  // Phase 2 "ember dawn": crimson body/ink, warm paper panels, jade breast,
  // gold beak + talons, red-orange eye, smoldering ember accents.
  p0: '#6a2a2e', p1: '#a83a34', p2: '#ffe0c4', p3: '#fff6e0',
  s0: '#3a0c16', s1: '#6e1a22', s2: '#b02a2a', s3: '#ff9a62',
  j0: '#0e5a4a', j1: '#1f9a78', j2: '#3ad0a0', j3: '#7ff0c0', j4: '#e6fff4',
  ink0: '#1a0812', ink1: '#3a0e1c', ink2: '#6e1c26', ink3: '#ff8a4a',
  crown: '#ff3a2a', crownHi: '#ffc0a6', beak0: '#8a5a1e', beak1: '#f6c453', beak2: '#ffe9a8',
  leg0: '#8a5a1e', leg1: '#f6c453',
  eye: '#ff5a2a', eyeCore: '#fff2cc', pupil: '#2a080c',
  slashCore: '#ffffff', slashMid: '#ffd27a', slashOut: '#ff7a3a',
  mote: '#ffb04a', moteCore: '#fff2cc', gold: '#f6c453', goldHi: '#ffe9a8',
  ember0: '#ff5a2a', ember1: '#ffa53a', ember2: '#ffe9a8',
  rim: '#ffb07a',
});

const CRA_BASE = {
  x: 0, float: 0, bob: 0, tilt: 0, wingS: 0.72, wingF: 0.05, wingS2: 1, neckC: 0.1, neckF: 0, jaw: 0,
  legA: 0.6, glow: 0.1, swirl: 0, sfx: 0, sfxR: 0, spin: 0, stars: 0, clock: 0, dissolve: 0, blink: 0, headX: 0, headY: 0, glintF: 0,
};

const CRA_CLIPS = {
  intro: {
    dur: 1.0,
    keys: [
      K(0, { x: 0, float: -46, tilt: -0.2, wingS: 1.1, wingF: 0.9, neckC: 0, neckF: 0.2, jaw: 0.3, swirl: 1, sfx: 0, sfxR: 0, glow: 0.4, stars: 0, clock: 0, dissolve: 0, legA: 0.3 }),
      K(16, { float: -16, tilt: -0.05, wingS: 1.05, wingF: -0.3, swirl: 0.6, neckC: 0.1, jaw: 0.2 }, 'out'),
      K(30, { float: 5, tilt: 0.1, wingS: 0.98, wingF: -0.8, swirl: 0.25, neckC: 0.2, glow: 0.5, legA: 0.5 }, 'out'),
      K(42, { float: -2, tilt: -0.02, wingS: 0.86, wingF: 0.35, swirl: 0.1, neckC: 0.1, jaw: 0.1 }, 'io'),
      K(54, { float: 1, tilt: 0, wingS: 0.76, wingF: 0, swirl: 0, glow: 0.2, neckC: 0.1, legA: 0.6 }, 'io'),
      K(60, { float: 0, tilt: 0, wingS: 0.72, wingF: 0.05, neckC: 0.1, neckF: 0, jaw: 0, glow: 0.1 }),
    ],
  },
  idle: {
    loop: true, cycle: 2.4, fps: 12,
    keys: [
      K(0.0, { float: 0, bob: 1.2, tilt: 0, wingS: 0.72, wingF: 0.12, neckC: 0.1, neckF: 0, jaw: 0, glow: 0.1, swirl: 0, sfx: 0, sfxR: 0, stars: 0, clock: 0, dissolve: 0, spin: 0 }),
      K(0.25, { float: -2.2, bob: 1.8, tilt: -0.03, wingS: 0.82, wingF: -0.18, neckC: 0.22, glow: 0.22 }, 'io'),
      K(0.5, { float: -1, bob: 1.2, tilt: 0.02, wingS: 0.76, wingF: 0.2, neckC: 0.08, glow: 0.12 }, 'io'),
      K(0.75, { float: -2.6, bob: 1.8, tilt: 0.03, wingS: 0.84, wingF: -0.22, neckC: 0.2, glow: 0.26 }, 'io'),
      K(1.0, { float: 0, bob: 1.2, tilt: 0, wingS: 0.72, wingF: 0.12, neckC: 0.1, glow: 0.1 }, 'io'),
    ],
  },
  // ---- TELL default (DIVE): hovers high with wings folded tight, beak pitched down ----
  tell: {
    dur: 0.72,
    keys: [
      K(0, { x: 0, float: 0, tilt: 0, wingS: 0.72, wingF: 0.1, neckC: 0.1, neckF: 0, jaw: 0, legA: 0.6, glow: 0.15, swirl: 0, sfx: 0, sfxR: 0, spin: 0, stars: 0, clock: 0, dissolve: 0, glintF: 0 }),
      K(14, { float: -10, tilt: 0.30, wingS: 0.52, wingF: -0.35, neckC: 0.22, neckF: 0.48, jaw: 0.3, legA: 0.9, glow: 0.5, swirl: 0.25 }, 'out'),
      K(26, { float: -18, tilt: 0.55, wingS: 0.30, wingF: -0.62, neckC: 0.35, neckF: 0.78, jaw: 0.55, legA: 1, glow: 1, swirl: 0.4 }, 'out'),
      K(38, { float: -19.5, tilt: 0.60, wingS: 0.26, wingF: -0.68, neckC: 0.38, neckF: 0.85, jaw: 0.65, legA: 1, glow: 1, swirl: 0.45 }, 'out'),
      K(44, { float: -19, tilt: 0.58, wingS: 0.28, wingF: -0.64, neckC: 0.36, neckF: 0.82, jaw: 0.65, legA: 1, glow: 1, swirl: 0.45 }),
    ],
  },
  strike: {
    dur: 0.16,
    keys: [
      K(0, { x: 0, float: -18, tilt: 0.58, wingS: 0.28, wingF: -0.65, neckC: 0.36, neckF: 0.82, jaw: 0.6, legA: 1, glow: 0.9, sfx: 0, sfxR: 0, swirl: 0.3, spin: 0 }),
      K(2, { x: 14, float: 14, tilt: 0.72, wingS: 0.55, wingF: -0.95, neckC: 0.25, neckF: 1.0, jaw: 0.9, sfx: 2, sfxR: 0.5, glow: 0.8, swirl: 0, legA: 1 }, 'lin'),
      K(4, { x: 26, float: 23, tilt: 0.78, wingS: 0.45, wingF: -0.85, neckC: 0.2, neckF: 1.04, jaw: 1.05, sfx: 2, sfxR: 1, glow: 0.5, legA: 1 }, 'lin'),
      K(7, { x: 28, float: 17, tilt: 0.45, wingS: 0.65, wingF: 0.2, neckC: 0.2, neckF: 0.8, jaw: 0.6, sfx: 2, sfxR: 1.2, glow: 0.3 }),
      K(10, { x: 26, float: 8, tilt: 0.14, wingS: 0.78, wingF: 0.1, neckC: 0.1, neckF: 0.3, jaw: 0.2, sfx: 0, sfxR: 0, glow: 0.15 }),
    ],
  },
  // ---- tell_1 (WING_WAVES): banks back, wings raised wide and high ----
  tell_1: {
    dur: 0.62,
    keys: [
      K(0, { x: 0, float: 0, tilt: 0, wingS: 0.72, wingF: 0.1, neckC: 0.1, neckF: 0, jaw: 0, legA: 0.6, glow: 0.15, swirl: 0, sfx: 0, sfxR: 0, spin: 0, stars: 0, clock: 0, dissolve: 0, glintF: 0 }),
      K(14, { x: -4, float: -6, tilt: -0.12, wingS: 1.3, wingF: 0.9, neckC: 0.05, neckF: 0.15, jaw: 0.25, glow: 0.6, swirl: 0.25, legA: 0.85 }, 'out'),
      K(28, { x: -6, float: -10, tilt: -0.22, wingS: 1.62, wingF: 1.2, neckC: -0.05, neckF: 0.2, jaw: 0.45, glow: 1, swirl: 0.4, legA: 0.95 }, 'out'),
      K(37, { x: -6.4, float: -10.5, tilt: -0.24, wingS: 1.66, wingF: 1.24, neckC: -0.05, neckF: 0.22, jaw: 0.5, glow: 1, swirl: 0.45, legA: 0.95 }),
    ],
  },
  strike_1: {
    dur: 0.24,
    keys: [
      K(0, { x: 0, float: -10, tilt: -0.22, wingS: 1.62, wingF: 1.22, neckC: -0.05, neckF: 0.2, jaw: 0.4, legA: 0.95, glow: 0.9, sfx: 0, sfxR: 0, swirl: 0.3, spin: 0 }),
      K(2, { x: 6, float: -2, tilt: 0.15, wingS: 1.15, wingF: -1.25, neckC: 0.1, neckF: 0.4, jaw: 0.6, sfx: 1, sfxR: 0.45, glow: 1, swirl: 0.1, legA: 0.9 }, 'lin'),
      K(5, { x: 8, float: 0, tilt: -0.06, wingS: 1.35, wingF: -0.2, neckC: 0.1, neckF: 0.4, jaw: 0.5, sfx: 1, sfxR: 1, glow: 0.8, legA: 0.9 }, 'lin'),
      K(9, { x: 8, float: 0, tilt: 0.02, wingS: 1.38, wingF: 0.5, neckC: 0.1, neckF: 0.3, jaw: 0.3, sfx: 1, sfxR: 1.25, glow: 0.6 }, 'lin'),
      K(14, { x: 4, float: 0, tilt: 0, wingS: 0.8, wingF: 0, neckC: 0.1, neckF: 0.1, jaw: 0.15, sfx: 0, sfxR: 0, glow: 0.2 }),
    ],
  },
  strike_4: {
    dur: 0.3,
    keys: [
      K(0, { x: 0, float: -14, tilt: 0, wingS: 1.52, wingF: 0.36, neckC: -0.15, neckF: 0.16, jaw: 0.5, legA: 0.92, glow: 0.9, sfx: 0, sfxR: 0, swirl: 0.5, spin: 6.6 }),
      K(2, { x: 5, float: -2, tilt: -0.15, wingS: 1.2, wingF: -1.1, neckC: 0.1, neckF: 0.4, jaw: 0.6, sfx: 1, sfxR: 0.35, glow: 1, legA: 0.9, spin: 7.0 }, 'lin'),
      K(5, { x: 7, float: 0, tilt: -0.05, wingS: 1.5, wingF: 0.7, neckC: 0.1, neckF: 0.4, jaw: 0.5, sfx: 1, sfxR: 0.75, glow: 0.9, spin: 7.8 }, 'lin'),
      K(8, { x: 8, float: 0, tilt: -0.12, wingS: 1.2, wingF: -1.05, neckC: 0.1, neckF: 0.4, jaw: 0.5, sfx: 1, sfxR: 1.0, glow: 0.8, spin: 8.6 }, 'lin'),
      K(11, { x: 8, float: 0, tilt: -0.02, wingS: 1.48, wingF: 0.6, neckC: 0.1, neckF: 0.35, jaw: 0.4, sfx: 1, sfxR: 1.25, glow: 0.6, spin: 9.4 }, 'lin'),
      K(15, { x: 8, float: 0, tilt: -0.08, wingS: 1.22, wingF: -0.7, neckC: 0.1, neckF: 0.3, jaw: 0.3, sfx: 1, sfxR: 1.45, glow: 0.4, spin: 10.2 }, 'lin'),
      K(18, { x: 5, float: 0, tilt: 0, wingS: 0.82, wingF: 0, neckC: 0.1, neckF: 0.1, jaw: 0.15, sfx: 0, sfxR: 0, glow: 0.2, spin: 0 }),
    ],
  },
  // ---- tell_2 (FEATHER_RAIN): wings straight up, feathers bristling and glinting ----
  tell_2: {
    dur: 0.66,
    keys: [
      K(0, { x: 0, float: 0, tilt: 0, wingS: 0.72, wingF: 0.1, neckC: 0.1, neckF: 0, jaw: 0, legA: 0.6, glow: 0.15, swirl: 0, sfx: 0, sfxR: 0, spin: 0, stars: 0, clock: 0, dissolve: 0, glintF: 0 }),
      K(16, { float: -8, tilt: -0.15, wingS: 1.25, wingF: 1.0, neckC: -0.15, neckF: 0.1, jaw: 0.3, glow: 0.8, swirl: 0.3, legA: 0.7, glintF: 0.5 }, 'out'),
      K(30, { float: -13, tilt: -0.25, wingS: 1.48, wingF: 1.4, neckC: -0.25, neckF: 0.12, jaw: 0.55, glow: 1, swirl: 0.45, legA: 0.75, glintF: 1 }, 'out'),
      K(38, { float: -13.6, tilt: -0.27, wingS: 1.52, wingF: 1.45, neckC: -0.27, neckF: 0.12, jaw: 0.6, glow: 1, swirl: 0.5, legA: 0.75, glintF: 1 }),
      K(42, { float: -13.2, tilt: -0.25, wingS: 1.5, wingF: 1.42, neckC: -0.25, neckF: 0.12, jaw: 0.6, glow: 1, swirl: 0.5, glintF: 0.75 }),
    ],
  },
  strike_2: {
    dur: 0.2,
    keys: [
      K(0, { x: 0, float: -12, tilt: -0.2, wingS: 1.3, wingF: 0.9, neckC: -0.2, neckF: 0.15, jaw: 0.5, legA: 0.7, glow: 1, sfx: 0, sfxR: 0, swirl: 0.4, spin: 0, glintF: 1 }),
      K(2, { x: 3, float: -2, tilt: 0.15, wingS: 1.0, wingF: -1.15, neckC: 0.1, neckF: 0.3, jaw: 0.7, sfx: 3, sfxR: 0.4, glow: 1, swirl: 0.1, legA: 0.9, glintF: 0 }, 'lin'),
      K(5, { x: 3, float: 0, tilt: 0.1, wingS: 1.02, wingF: -0.7, neckC: 0.1, neckF: 0.3, jaw: 0.5, sfx: 3, sfxR: 1, glow: 0.7, legA: 0.9, glintF: 0 }, 'lin'),
      K(9, { x: 2, float: 0, tilt: 0, wingS: 0.9, wingF: -0.2, neckC: 0.1, neckF: 0.2, jaw: 0.3, sfx: 3, sfxR: 1, glow: 0.4, glintF: 0 }, 'lin'),
      K(12, { x: 0, float: 0, tilt: 0, wingS: 0.78, wingF: 0, neckC: 0.1, neckF: 0.05, jaw: 0.15, sfx: 0, sfxR: 0, glow: 0.2, glintF: 0 }),
    ],
  },
  // ---- tell_3 (SWEEP): skims low to the ground, wings folded back like blades ----
  tell_3: {
    dur: 0.6,
    keys: [
      K(0, { x: 0, float: 0, tilt: 0, wingS: 0.72, wingF: 0.1, neckC: 0.1, neckF: 0, jaw: 0, legA: 0.6, glow: 0.15, swirl: 0, sfx: 0, sfxR: 0, spin: 0, stars: 0, clock: 0, dissolve: 0, glintF: 0 }),
      K(14, { x: -9, float: 6, tilt: 0.22, wingS: 0.58, wingF: -1.05, neckC: 0.05, neckF: 0.6, jaw: 0.3, glow: 0.7, swirl: 0.3, legA: 1 }, 'out'),
      K(28, { x: -14, float: 10, tilt: 0.32, wingS: 0.46, wingF: -1.35, neckC: 0.05, neckF: 0.8, jaw: 0.55, glow: 0.95, swirl: 0.45, legA: 1 }, 'out'),
      K(36, { x: -15, float: 10.6, tilt: 0.34, wingS: 0.42, wingF: -1.42, neckC: 0.05, neckF: 0.84, jaw: 0.65, glow: 1, swirl: 0.5, legA: 1 }),
    ],
  },
  strike_3: {
    dur: 0.3,
    keys: [
      K(0, { x: -14, float: 10, tilt: 0.32, wingS: 0.46, wingF: -1.35, neckC: 0.05, neckF: 0.8, jaw: 0.5, legA: 1, glow: 0.95, sfx: 0, sfxR: 0, swirl: 0.4, spin: 0 }),
      K(3, { x: 12, float: 9, tilt: 0.34, wingS: 0.38, wingF: -1.5, neckC: 0.05, neckF: 0.95, jaw: 0.8, sfx: 4, sfxR: 0.4, glow: 1, swirl: 0.2 }, 'lin'),
      K(8, { x: 30, float: 7, tilt: 0.25, wingS: 0.32, wingF: -1.3, neckC: 0.05, neckF: 1.0, jaw: 0.8, sfx: 4, sfxR: 1, glow: 0.8 }, 'lin'),
      K(11, { x: 38, float: 5, tilt: 0.2, wingS: 0.34, wingF: -0.8, neckC: 0.1, neckF: 0.9, jaw: 0.6, sfx: 4, sfxR: 1.15, glow: 0.6 }, 'lin'),
      K(15, { x: 40, float: 3, tilt: 0.08, wingS: 0.6, wingF: 0.1, neckC: 0.1, neckF: 0.5, jaw: 0.3, sfx: 0, sfxR: 0, glow: 0.3 }, 'lin'),
      K(18, { x: 40, float: 1, tilt: 0, wingS: 0.74, wingF: 0.05, neckC: 0.1, neckF: 0.2, jaw: 0.15, glow: 0.2 }),
    ],
  },
  // ---- tell_4 (STORM): rises and spins, wings half-open, vortex feathers whirling ----
  tell_4: {
    dur: 0.55,
    keys: [
      K(0, { x: 0, float: 0, tilt: 0, wingS: 0.72, wingF: 0.1, neckC: 0.1, neckF: 0, jaw: 0, legA: 0.6, glow: 0.15, swirl: 0, sfx: 0, sfxR: 0, spin: 0, stars: 0, clock: 0, dissolve: 0, glintF: 0 }),
      K(10, { float: -8, tilt: -0.05, wingS: 1.2, wingF: 0.5, neckC: -0.1, neckF: 0.1, jaw: 0.3, glow: 0.7, swirl: 0.4, spin: 1.8, legA: 0.8 }, 'out'),
      K(22, { float: -14, tilt: 0.0, wingS: 1.5, wingF: 0.35, neckC: -0.15, neckF: 0.15, jaw: 0.5, glow: 1, swirl: 0.6, spin: 4.4, legA: 0.9 }, 'out'),
      K(33, { float: -15.5, tilt: 0.0, wingS: 1.58, wingF: 0.3, neckC: -0.15, neckF: 0.18, jaw: 0.6, glow: 1, swirl: 0.65, spin: 6.6, legA: 0.95 }),
    ],
  },
  recover: {
    dur: 0.55,
    keys: [
      K(0, { x: 8, float: 3, tilt: 0.16, wingS: 0.55, wingF: -0.55, neckC: 0.5, neckF: 0.1, jaw: 0.3, legA: 0.7, glow: 0.1, sfx: 0, sfxR: 0, swirl: 0, spin: 0, stars: 0, clock: 0, dissolve: 0 }),
      K(14, { x: 6, float: -2, tilt: 0.06, wingS: 0.62, wingF: -0.2, neckC: 0.34, neckF: 0.05, jaw: 0.2, legA: 0.65 }, 'out'),
      K(24, { x: 3, float: 0, tilt: 0.02, wingS: 0.72, wingF: 0.16, neckC: 0.16, jaw: 0.1, glow: 0.15, legA: 0.6 }),
      K(33, { x: 0, float: 0, tilt: 0, wingS: 0.72, wingF: 0.05, neckC: 0.1, neckF: 0, jaw: 0, glow: 0.1, legA: 0.6 }),
    ],
  },
  phaseShift: {
    dur: 1.2,
    keys: [
      K(0, { x: 0, float: 0, tilt: 0, wingS: 0.72, wingF: 0.05, neckC: 0.1, neckF: 0, jaw: 0, legA: 0.6, glow: 0.2, swirl: 0, sfx: 0, sfxR: 0, spin: 0, stars: 0, clock: 0, dissolve: 0 }),
      K(10, { float: 4, tilt: 0.1, wingS: 0.4, wingF: -0.2, neckC: 0.5, neckF: 0, jaw: 0.3, glow: 0.6, swirl: 0.2, legA: 0.8 }, 'out'),
      K(22, { float: -16, tilt: -0.2, wingS: 1.35, wingF: 0.8, neckC: -0.2, neckF: 0.2, jaw: 0.8, glow: 1.5, swirl: 1, sfx: 5, sfxR: 0.4, legA: 0.5 }, 'out'),
      K(36, { float: -22, tilt: -0.05, wingS: 1.45, wingF: 0.2, neckC: -0.3, neckF: 0.3, jaw: 1, glow: 1.5, swirl: 1, sfx: 5, sfxR: 1, legA: 0.5 }, 'out'),
      K(52, { float: -8, tilt: 0.05, wingS: 1.0, wingF: -0.3, neckC: 0.1, neckF: 0.1, jaw: 0.4, glow: 1, swirl: 0.4, sfx: 0, sfxR: 0, legA: 0.6 }, 'io'),
      K(64, { float: 0, tilt: 0, wingS: 0.75, wingF: 0, neckC: 0.1, neckF: 0, jaw: 0.1, glow: 0.5, swirl: 0, legA: 0.6 }),
      K(72, { float: 0, tilt: 0, wingS: 0.72, wingF: 0.05, neckC: 0.1, neckF: 0, jaw: 0, glow: 0.4 }),
    ],
  },
  break: {
    dur: 1.5, fps: 30,
    keys: [
      K(0, { x: 0, float: 6, tilt: 0.2, wingS: 0.7, wingF: -0.8, neckC: 0.2, neckF: 0.1, jaw: 0.6, legA: 0.8, glow: 0.3, swirl: 0.2, sfx: 0, sfxR: 0, spin: 0, stars: 0, clock: 0, dissolve: 0 }),
      K(6, { float: 40, tilt: 0.25, wingS: 0.5, wingF: -0.75, neckC: 0.5, neckF: 0, jaw: 0.6, legA: 0.2, glow: 0.2, swirl: 0.35, stars: 1, clock: 0, x: 2 }, 'in'),
      K(16, { float: 44, tilt: 0.35, wingS: 0.38, wingF: -0.85, neckC: 0.7, jaw: 0.4, clock: 2.2, swirl: 0.1 }, 'out'),
      K(30, { float: 43, tilt: 0.32, wingS: 0.4, wingF: -0.8, neckC: 0.62, jaw: 0.45, clock: 4.4 }),
      K(45, { float: 44, tilt: 0.35, wingS: 0.38, wingF: -0.86, neckC: 0.72, jaw: 0.4, clock: 6.2 }),
    ],
  },
  dead: {
    dur: 1.1, fps: 30,
    keys: [
      K(0, { x: 0, float: 6, tilt: 0.3, wingS: 0.9, wingF: -0.7, neckC: 0.3, neckF: 0.2, jaw: 0.8, legA: 0.6, glow: 0.6, swirl: 0.2, sfx: 0, sfxR: 0, stars: 0, clock: 0, dissolve: 0 }),
      K(5, { float: 40, tilt: 0.4, wingS: 0.5, wingF: -0.85, neckC: 0.6, neckF: 0, jaw: 0.5, legA: 0.2, glow: 0.4, dissolve: 0.06, swirl: 0.5 }, 'in'),
      K(12, { float: 44, tilt: 0.45, wingS: 0.35, wingF: -0.9, neckC: 0.8, jaw: 0.3, dissolve: 0.3, swirl: 0.8, glow: 0.3 }, 'lin'),
      K(22, { float: 45, tilt: 0.45, wingS: 0.3, wingF: -0.9, dissolve: 0.65, swirl: 1, glow: 0.2 }, 'lin'),
      K(33, { float: 45, dissolve: 1, swirl: 1, glow: 0 }, 'lin'),
    ],
  },
};

function craFeather(fb, x0, y0, ang, len, w, base, shade, tip, ink, edge) {
  const ux = Math.cos(ang), uy = Math.sin(ang), nx = -uy, ny = ux;
  const mx = x0 + ux * len * 0.55, my = y0 + uy * len * 0.55 + 1.0;
  const tx = x0 + ux * len, ty = y0 + uy * len;
  const f = [x0 + nx * w * 0.3, y0 + ny * w * 0.3, mx + nx * w, my + ny * w, tx, ty, mx - nx * w * 0.9, my - ny * w * 0.9, x0 - nx * w * 0.3, y0 - ny * w * 0.3];
  fb.polyO(f, base, ink);
  // shade half
  fb.poly([x0, y0, mx - nx * w * 0.85, my - ny * w * 0.85, tx, ty, mx + nx * w * 0.1, my + ny * w * 0.1], shade, 220);
  // jade tip
  const t0x = x0 + ux * len * 0.68, t0y = y0 + uy * len * 0.68;
  fb.poly([t0x + nx * w * 0.62, t0y + ny * w * 0.62, tx, ty, t0x - nx * w * 0.5, t0y - ny * w * 0.5], tip, 235);
  if (edge) fb.thick(mx + nx * w * 0.7, my + ny * w * 0.7, tx - ux * 2, ty - uy * 2, 1.1, 0.6, edge, 220);
}

function craWing(fb, sx, sy, S, F, pal, ink, back, flipY) {
  const sgn = flipY ? -1 : 1;
  const enr = !!pal.ember0;
  const wa = -1.2 - F * 1.25; // wing arm angle
  const armL = 15 + S * 11;
  const wx = sx + Math.cos(wa) * armL, wy = sy + Math.sin(wa) * armL * sgn;
  const base = back ? pal.s1 : pal.p2, shade = back ? pal.s0 : pal.p1, tip = back ? pal.j1 : pal.j2, edge = back ? pal.s2 : pal.p3;
  // secondaries (from arm, fanning back)
  const nS = 4;
  for (let i = nS - 1; i >= 0; i--) {
    const k = i / (nS - 1);
    const ang = wa - 0.95 - k * 0.35 - S * 0.18 + (F < 0 ? 0.12 : 0);
    const len = (15 + S * 11) * (0.72 + 0.3 * k);
    const ax = sx + Math.cos(wa) * armL * (0.3 + 0.5 * k), ay = sy + Math.sin(wa) * armL * (0.3 + 0.5 * k) * sgn;
    craFeather(fb, ax, ay, ang, len, 3.4 + S * 1.1, shade, base, enr ? pal.ember1 : tip, ink, enr ? pal.ember0 : null);
  }
  // primaries (from wrist, the big fan)
  const nP = 6;
  const spread = 0.42 + S * 0.78;
  for (let i = nP - 1; i >= 0; i--) {
    const k = i / (nP - 1);
    const ang = wa - spread * 0.5 + spread * k + (k - 0.5) * 0.12;
    const len = (16 + S * 21) * (0.78 + 0.3 * Math.sin((0.25 + k * 0.75) * Math.PI));
    craFeather(fb, wx - Math.cos(wa) * 1.5, wy - Math.sin(wa) * 1.5 * sgn, ang, len, 3.6 + S * 1.3, base, shade, tip, ink, enr ? pal.ember2 : edge);
  }
  // coverts along arm
  for (let i = 0; i < 4; i++) {
    const t = 0.15 + i * 0.25;
    const px = sx + Math.cos(wa) * armL * t, py = sy + Math.sin(wa) * armL * t * sgn;
    fb.ellO(px, py, 4.4 + S * 1.2, 3.4 + S * 0.8, i < 2 ? base : shade, ink);
    if (!back) fb.ell(px - 1, py - 1, 2.0, 1.2, edge, 220);
    if (enr) fb.ell(px + 1.2, py + 0.8, 2.4, 1.2, pal.crown, 210);
  }
  // shoulder + wrist knuckles
  fb.diskO(sx, sy, 4.6, back ? pal.s1 : pal.p1, ink);
  fb.diskO(wx, wy, 3.4, back ? pal.s0 : pal.p1, ink);
  fb.disk(wx + 3.6 * Math.cos(wa + 1.3), wy + 3.6 * Math.sin(wa + 1.3) * sgn, 1.6, pal.j2, 235);
  return [wx, wy];
}

function drawCrane(fb, p, view, pose) {
  const pal = (pose && (pose.enraged || pose.phase)) ? CRA_PAL_R : CRA_PAL, ink = INK;
  const enr = pose && (pose.enraged || pose.phase);
  const fi = p._fi || 0;
  const ns = view === 1 ? 1 : view === 2 ? -1 : 0;
  const cx = p.x, cy = -66 + p.float + p.bob + Math.sin(fi * 0.22) * 1.2;
  const spinA = p.spin || 0;
  const tilt = p.tilt + (spinA > 0.02 ? Math.sin(spinA) * 0.16 : 0);
  const bobX = Math.sin(fi * 0.1) * 1.5;
  // ---- floor shadow + ink pool + swirl ----
  fb.ell(cx * 0.8, 5, 32, 7.6, C('#04060d'), 120);
  fb.ell(cx * 0.8, 5, 20, 4.4, C('#04060d'), 105);
  fb.ell(cx * 0.8, 5, 38 + p.glow * 6, 8.6, C(enr ? pal.ember1 : pal.j2), 20 + p.glow * 15);
  if (p.swirl > 0.05) {
    const s = p.swirl;
    fb.arc(cx * 0.8, 7, 40 * s, 0.2, 2.8, 3.6, enr ? pal.ink1 : pal.ink1, 210);
    fb.arc(cx * 0.8, 7, 28 * s, 3.3, 5.7, 2.8, enr ? pal.ember1 : pal.j2, 190);
    fb.arc(cx * 0.8, 7, 52 * s, 0.9, 2.2, 2.2, enr ? pal.ember2 : pal.j3, 160);
  }
  // impact ring when breaking/dead on ground
  if ((p.float > 30) && (p.dissolve < 0.5)) {
    fb.arc(cx * 0.8, 6, 30, 0.3, 1.4, 2.6, pal.j2, 200);
    fb.arc(cx * 0.8, 6, 24, 3.3, 4.6, 2.0, pal.j3, 170);
  }

  // trailing ink brush strokes (behind) — smolder with embers in phase 2
  const inkN = enr ? 4 : 3;
  for (let k = 0; k < inkN; k++) {
    const rb = new Float32Array(24), rw = enr ? [4.2, 5.0, 4.4, 3.4, 2.4, 1.3, 0.5] : [3.4, 4.4, 3.8, 2.8, 1.9, 1.0, 0.4];
    const ox0 = cx - 26 - k * 3, oy0 = cy - 4 + k * 6 + tilt * 18;
    const sw = Math.sin(fi * 0.3 + k * 1.6) * 3.0;
    const drift = (1 - Math.min(1, p.wingS)) * 10 + Math.abs(p.wingF) * 5;
    huPts(ox0, oy0, ox0 - 16 - drift, oy0 + 5 + k * 3 - p.wingF * 5 + sw, ox0 - 36 - drift * 1.6 - k * 2, oy0 + 10 + k * 5 + p.wingF * 8 - sw, rw, rb, 0);
    huRibbon(fb, rb, rw, k === 0 ? pal.ink1 : pal.ink0, ink, enr ? '#24060f' : '#06080f', -1, enr ? pal.ember1 : pal.j2, 1, 0.1, 0.55);
    // ink droplets
    fb.ell(ox0 - 34 - drift * 1.4 - k * 3, oy0 + 15 + k * 5, 1.8, 1.2, pal.ink0, 230);
    if (k === 0) fb.ell(ox0 - 24 - drift, oy0 - 3 + sw * 0.5, 1.3, 1.0, enr ? pal.ember1 : pal.j3, 220);
    if (enr && k < 2) {
      for (let m = 0; m < 4; m++) {
        const ex = ox0 - 10 - drift * 0.35 - m * 8 + ((fi + m) % 3) * 1.4;
        const ey = oy0 + 2 + k * 3 + m * 2 + Math.sin(fi * 0.6 + m * 1.7 + k) * 1.8;
        fb.disk(ex, ey, 1.5, m % 2 ? pal.ember1 : pal.ember0, 235);
        fb.disk(ex, ey, 3.0, pal.ember0, 55);
        if (m % 2 === 0) fb.thick(ex, ey - 2, ex + 2 + ((fi + m) % 2), ey - 6, 1.5, 0.5, pal.ink2, 170);
      }
    }
  }
  // STORM vortex: spinning arcs + orbiting feathers
  if (spinA > 0.05) {
    fb.arc(cx, cy - 4, 40, spinA, spinA + 3.6, 3.0, enr ? pal.ember1 : pal.j2, 155);
    fb.arc(cx, cy - 4, 52, spinA + 2.0, spinA + 5.0, 2.0, pal.p3, 175);
    fb.arc(cx, cy - 4, 29, spinA + 3.8, spinA + 6.0, 2.2, enr ? pal.ember2 : pal.j3, 185);
    for (let i = 0; i < 5; i++) {
      const a = spinA + i * 1.257, ex = cx + Math.cos(a) * 46, ey = cy - 4 + Math.sin(a) * 30;
      craFeather(fb, ex - Math.cos(a + 1.3) * 12, ey - Math.sin(a + 1.3) * 8, a + 1.3, 14, 3.0, i % 2 ? pal.p2 : pal.crown, pal.p1, enr ? pal.ember1 : pal.j2, ink, enr ? pal.ember2 : null);
    }
  }

  if (ns === 0) {
    // ================= SIDE PROFILE =================
    // far wing (behind)
    const fw = craWing(fb, cx - 3, cy - 5, p.wingS * 0.92 * p.wingS2, p.wingF + 0.12, pal, ink, true, false);
    // far leg
    craneLeg(fb, cx - 10, cy + 8, tilt, p.legA, true, pal, ink, fi, enr);
    // tail fan
    for (let i = 0; i < 4; i++) {
      const a = 2.72 + tilt * 0.6 + (i - 1.5) * 0.17 - p.wingF * 0.06;
      craFeather(fb, cx - 22, cy + 0.5, a, 20 + (i === 1 || i === 2 ? 7 : 2), 4.6, i % 2 ? pal.p2 : pal.p1, pal.p0, enr ? pal.ember1 : pal.j1, ink, pal.p3);
    }
    // body
    const bodyR = [];
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2;
      let bx2 = Math.cos(a) * 22, by2 = Math.sin(a) * 10.5;
      if (bx2 < -12) by2 *= 0.72;
      // pitch by tilt around centre
      const rx2 = bx2 * Math.cos(tilt * 0.5) - by2 * Math.sin(tilt * 0.5), ry2 = bx2 * Math.sin(tilt * 0.5) + by2 * Math.cos(tilt * 0.5);
      bodyR.push(cx + rx2, cy + ry2);
    }
    fb.polyO(bodyR, pal.p2, ink);
    // shading on body: belly steel, back dark band
    fb.ell(cx - 2, cy + 5 + tilt * 4, 18, 4.6, pal.p1, 235);
    fb.ell(cx - 8, cy + 7.4 + tilt * 4, 11, 2.4, pal.s2, 200);
    fb.ell(cx + 6, cy - 4.4 + tilt * 2, 11, 3.2, pal.p3, 235);
    fb.thick(cx - 16, cy - 3 + tilt * 2, cx + 10, cy - 5.6 + tilt * 3, 1.8, 1.6, pal.s3, 210);
    // jade breast patch
    fb.poly([cx + 9, cy - 5, cx + 19, cy - 2 + tilt * 3, cx + 17, cy + 5 + tilt * 3, cx + 8, cy + 5, cx + 11, cy], pal.j2, 235);
    fb.poly([cx + 12, cy - 3, cx + 18, cy - 1 + tilt * 2, cx + 16, cy + 2 + tilt * 2, cx + 11, cy + 1], pal.j3, 235);
    // feather scallops on flank
    for (let i = 0; i < 4; i++) fb.arc(cx - 12 + i * 6, cy + 2 + i * 0.4, 3.4, 0.3, 2.3, 1.0, pal.s2, 170);
    // neck + head + beak
    const neck = craneNeck(fb, cx + 15, cy - 5 + tilt * 8, tilt, p, pal, ink, fi, enr, 1);
    // near leg
    craneLeg(fb, cx - 6, cy + 8, tilt, p.legA, false, pal, ink, fi, enr);
    // near wing (in front)
    const nw = craWing(fb, cx - 1 + bobX, cy - 4, p.wingS, p.wingF, pal, ink, false, false);
    // flight feathers over body front edge
    fb.diskO(cx - 1 + bobX, cy - 4, 5.0, pal.p1, ink);
    fb.disk(cx - 2 + bobX, cy - 5, 2.2, pal.p3);
    // sfx
    craneSfx(fb, p, pal, ink, cx, cy, tilt, neck, fi);
  } else if (ns === 1) {
    // ================= FRONT VIEW (flying at camera) =================
    // wings spread both sides behind
    craWing(fb, cx - 8, cy - 4, p.wingS, p.wingF + 0.1, pal, ink, true, true);
    craWing(fb, cx + 8, cy - 4, p.wingS, p.wingF + 0.1, pal, ink, true, false);
    // tail fan behind/below
    for (let i = -2; i <= 2; i++) craFeather(fb, cx, cy + 8, 1.57 + i * 0.24, 18, 3.8, pal.p1, pal.p0, enr ? pal.ember1 : pal.j1, ink, null);
    // body oval
    fb.ellO(cx, cy, 13, 14, pal.p2, ink);
    fb.ell(cx - 3, cy - 4, 8, 7, pal.p3);
    fb.ell(cx, cy + 7, 9.6, 5.6, pal.p1);
    fb.ell(cx + 4, cy + 4, 6.4, 6.0, pal.j2, 220);
    fb.ell(cx + 5, cy + 2, 3.4, 3.0, pal.j3, 230);
    // legs
    craneLegFront(fb, cx - 5, cy + 11, p, pal, ink, -1, enr);
    craneLegFront(fb, cx + 5, cy + 11, p, pal, ink, 1, enr);
    // neck + head toward camera (foreshortened)
    const hx = cx + p.neckF * 2, hy = cy - 22 - p.neckF * 4 + tilt * 10;
    craneNeckFront(fb, cx, cy - 10, hx, hy, p, pal, ink, fi, enr, 0);
    // wings in front (near)
    craWing(fb, cx - 10, cy - 3, p.wingS, p.wingF, pal, ink, false, true);
    craWing(fb, cx + 10, cy - 3, p.wingS, p.wingF, pal, ink, false, false);
    craneSfx(fb, p, pal, ink, cx, cy, tilt, [hx, hy], fi);
  } else {
    // ================= BACK VIEW (flying away) =================
    craWing(fb, cx - 8, cy - 4, p.wingS, p.wingF + 0.1, pal, ink, true, true);
    craWing(fb, cx + 8, cy - 4, p.wingS, p.wingF + 0.1, pal, ink, true, false);
    // tail fan toward camera (big, prominent)
    for (let i = -2; i <= 2; i++) craFeather(fb, cx, cy + 8, 1.57 + i * 0.22, 26 + (i === 0 ? 5 : 0), 4.6, i % 2 ? pal.p2 : pal.p1, pal.p0, enr ? pal.ember1 : pal.j1, ink, pal.p3);
    // body
    fb.ellO(cx, cy, 13, 14, pal.p1, ink);
    fb.ell(cx - 3, cy - 3, 8, 7, pal.p2);
    fb.ell(cx, cy + 2, 9, 8, pal.p0, 200);
    // neck up & away
    const hx = cx + p.neckF * 3, hy = cy - 34 - p.neckF * 6;
    fb.limbO(cx, cy - 9, hx, hy + 3, 6.4, 4.6, pal.p2, ink);
    fb.thick(cx + 1.6, cy - 10, hx + 1.4, hy + 4, 1.6, 1.2, pal.p3, 220);
    fb.ellO(hx, hy, 5.8, 4.8, pal.p2, ink);
    fb.ell(hx - 1.6, hy - 1.2, 3.0, 1.8, pal.p3);
    fb.diskO(hx, hy - 3.8, 2.0, pal.crown, ink); fb.disk(hx - 0.6, hy - 4.4, 0.8, pal.crownHi);
    craneLegFront(fb, cx - 5, cy + 11, p, pal, ink, -1, enr);
    craneLegFront(fb, cx + 5, cy + 11, p, pal, ink, 1, enr);
    craWing(fb, cx - 10, cy - 3, p.wingS * 1.02, p.wingF, pal, ink, false, true);
    craWing(fb, cx + 10, cy - 3, p.wingS * 1.02, p.wingF, pal, ink, false, false);
    craneSfx(fb, p, pal, ink, cx, cy, tilt, [hx, hy], fi);
  }
  // feather glints (FEATHER_RAIN tell)
  if (p.glintF > 0.05) {
    const g = p.glintF;
    const gp = [[-32, -32], [-14, -48], [6, -54], [24, -38], [-44, -14]];
    for (let i = 0; i < gp.length; i++) {
      const sc = (2.2 + (i % 2) * 0.9) * (0.55 + 0.45 * g);
      fb.glint(cx + gp[i][0] + Math.sin(fi * 0.8 + i) * 1.5, cy + gp[i][1] + Math.cos(fi * 0.7 + i * 1.4) * 1.2, sc, P.white, enr ? pal.ember2 : pal.j3);
    }
  }
  // phase 2: smoldering ink edges — ember beads + flickering wisps around the silhouette
  if (enr) {
    for (let i = 0; i < 9; i++) {
      const a = i * 0.698 + fi * 0.13;
      const px = cx + Math.cos(a) * (21 + (i % 2) * 3), py = cy + Math.sin(a) * (11 + (i % 3)) - 2;
      const fl = (fi + i) % 3;
      fb.disk(px, py, 1.2 + fl * 0.35, i % 2 ? pal.ember1 : pal.ember2, 225);
      fb.disk(px + 0.6, py - 2.2 - fl, 1.0, pal.ember0, 150);
      if (fl === 0) fb.thick(px + 1, py - 4, px + 2.5, py - 8, 1.6, 0.6, pal.ink2, 185);
    }
  }
  // glow motes
  if (p.glow > 0.3) {
    const g = Math.min(1.2, p.glow);
    for (let i = 0; i < 6; i++) {
      const a = fi * 0.15 + i * 1.047, rr = 30 + (i % 3) * 8;
      const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr * 0.6 - g * 3;
      fb.disk(px, py, 1.4 + (i % 2) * 0.7, i % 2 ? (enr ? pal.ember2 : pal.j3) : (enr ? pal.ember1 : pal.j4), 210);
      fb.disk(px, py, 3.0, enr ? pal.ember0 : pal.j2, 40);
    }
  }
  if (p.stars > 0.5) ykStars(fb, cx, cy - 30, 4, p.clock, pal.gold, P.white);
  // v2 look: bright jade/white rim + deep ink keyline so the crane pops on the teal arena
  fb.polish({ cool: enr ? '#ffe2c0' : '#d2f4ff', warm: enr ? '#ffd27a' : '#ffe0a0', ink: enr ? '#2a0e16' : '#0e1828', coolK: 0.58, warmK: 0.34 });
  if (p.dissolve > 0) {
    fb.erode(p.dissolve, 71);
    for (let i = 0; i < 16; i++) {
      const a = i * 0.5 + 0.2, rad = 14 + p.dissolve * 32 + (i % 3) * 6;
      const px = cx + Math.cos(a) * rad, py = cy + Math.sin(a) * rad * 0.8 - p.dissolve * 12;
      if (i % 4 === 0) { fb.thick(px, py, px + 6, py - 5, 2.6, 1.2, pal.ink0, 230); fb.disk(px + 7, py - 6, 1.2, pal.j3, 230); }
      else if (i % 4 === 1) { fb.disk(px, py, 2.2, pal.j3, 230); fb.disk(px, py, 3.8, pal.j2, 55); }
      else { fb.poly([px - 4, py, px + 4, py - 2.2, px + 2, py + 2.2, px - 2.6, py + 1.6], i % 2 ? pal.p2 : pal.p1, 235); }
    }
  }
}

function craneLeg(fb, x, y, tilt, legA, back, pal, ink, fi, enr) {
  // trailing legs from body bottom
  const kx = x - 9 - legA * 6, ky = y + 12 - legA * 4;
  const fx = x - 20 - legA * 14 + Math.sin(fi * 0.2) * 1.2, fy = y + 24 + legA * 14;
  fb.limbO(x, y, kx, ky, 3.6, 2.8, back ? pal.leg0 : pal.ink1, ink);
  fb.limbO(kx, ky, fx, fy, 2.6, 2.0, back ? pal.leg0 : (enr ? pal.gold : pal.leg1), ink);
  fb.diskO(kx, ky, 2.2, back ? pal.leg0 : (enr ? pal.gold : pal.j1), ink);
  // foot: three toes (gold talons in phase 2)
  const clawCol = enr ? pal.gold : (back ? pal.leg0 : pal.leg1);
  for (let t = -1; t <= 1; t++) {
    const a = 2.2 + t * 0.42;
    fb.thick(fx, fy, fx + Math.cos(a) * 8, fy + Math.sin(a) * 6, 1.9, 0.9, clawCol);
    if (enr) fb.thick(fx + Math.cos(a) * 3, fy + Math.sin(a) * 2, fx + Math.cos(a) * 6.4, fy + Math.sin(a) * 4.8, 0.9, 0.5, pal.goldHi);
    fb.line(fx + Math.cos(a) * 5, fy + Math.sin(a) * 4, fx + Math.cos(a) * 8.4, fy + Math.sin(a) * 6.4, ink);
  }
}

function craneLegFront(fb, x, y, p, pal, ink, side, enr) {
  // dangling legs (front/back views)
  const l = 18 + (1 - Math.min(1, p.legA)) * 6;
  const kx = x + side * 3, ky = y + l * 0.5, fx = x + side * 1.5 - p.tilt * 6, fy = y + l;
  fb.limbO(x, y, kx, ky, 3.6, 2.8, pal.ink1, ink);
  fb.limbO(kx, ky, fx, fy, 2.6, 2.0, enr ? pal.gold : pal.leg1, ink);
  fb.diskO(kx, ky, 2.2, enr ? pal.gold : pal.j1, ink);
  const clawCol = enr ? pal.gold : pal.leg1;
  for (let t = -1; t <= 1; t++) { fb.thick(fx, fy, fx + t * 4.2, fy + 5.4, 2.0, 0.9, clawCol); if (enr) fb.thick(fx + t * 1.8, fy + 2.0, fx + t * 4.0, fy + 5.0, 1.0, 0.5, pal.goldHi); fb.line(fx + t * 2.4, fy + 3.4, fx + t * 4.4, fy + 5.6, ink); }
}

function craneNeck(fb, x0, y0, tilt, p, pal, ink, fi, enr, dir) {
  // S-curved neck from body to head; returns head position
  const nc = p.neckC, nf = p.neckF;
  const hx = x0 + 9 + nf * 15 + nc * 7 + tilt * 8, hy = y0 - 30 + nf * 3 + nc * 15 + tilt * 9 + p.headY;
  const mx = x0 + 10 - nc * 6 + nf * 3, my = y0 - 19 + nc * 10 + nf * 2;
  const pts = new Float32Array(18), ws = [5.4, 4.8, 4.2, 3.8, 3.6, 3.8];
  huPts(x0, y0, mx, my, hx - 1, hy + 4, ws, pts, 0);
  huRibbon(fb, pts, ws, pal.p2, ink, pal.p1, -1, pal.p3, 1, 0.1, 0.55);
  // black neck stripe
  fb.thick(x0 + 1, y0 - 2, mx + 2, my, 1.8, 1.6, enr ? pal.crown : pal.ink1, 230);
  fb.thick(mx + 1, my + 1, hx, hy + 5, 1.6, 1.4, enr ? pal.crown : pal.ink1, 235);
  return craneHead(fb, hx, hy, p, pal, ink, enr, fi, 1);
}

function craneNeckFront(fb, x0, y0, hx, hy, p, pal, ink, fi, enr, mode) {
  const mx = x0 + 4 + p.neckC * 4, my = (y0 + hy) / 2;
  fb.limbO(x0, y0, mx, my, 6.0, 5.0, pal.p2, ink);
  fb.limbO(mx, my, hx, hy + 3, 5.0, 4.2, pal.p2, ink);
  fb.thick(x0 + 1.4, y0 - 1, mx + 1.2, my, 1.8, 1.6, enr ? pal.crown : pal.ink1, 230);
  fb.thick(mx + 1.2, my + 1, hx + 1, hy + 4, 1.6, 1.4, enr ? pal.crown : pal.ink1, 235);
  return craneHead(fb, hx, hy, p, pal, ink, enr, fi, 0);
}

function craneHead(fb, hx, hy, p, pal, ink, enr, fi, mode) {
  // head
  fb.ellO(hx, hy, 6.4, 5.2, pal.p2, ink);
  fb.ell(hx - 1.6, hy - 1.2, 3.4, 2.2, pal.p3);
  fb.ell(hx - 1.4, hy + 2.6, 3.6, 1.8, pal.p1);
  // crown patch
  fb.ellO(hx - 0.6, hy - 3.6, 3.2, 2.2, pal.crown, ink);
  fb.ell(hx - 1.4, hy - 4.0, 1.4, 0.9, pal.crownHi);
  // eye
  const ex = hx + 2.2, ey = hy - 0.8;
  if (p.blink > 0.5) fb.thick(ex - 2, ey, ex + 2, ey, 1.3, 1.3, ink);
  else {
    if (enr || p.glow > 0.5) fb.disk(ex, ey, 3.4 + p.glow * 1.2, pal.eye, 60);
    fb.diskO(ex, ey, 2.3, pal.eye, ink);
    fb.disk(ex + 0.4, ey, 1.2, pal.pupil);
    fb.disk(ex - 0.5, ey - 0.6, 0.6, P.white);
    fb.thick(ex - 2.8, ey - 2.2, ex + 2.6, ey - 2.8, 1.3, 1.2, ink);
  }
  // beak: upper + lower mandibles with jaw opening
  const j = p.jaw;
  const b0x = hx + 4.6, b0y = hy + 0.6;
  const tipX = b0x + 19, tipY = b0y + 2.6 - j * 2.0 + (mode ? 0 : 2.4);
  fb.polyO([b0x, b0y - 2.6, tipX, tipY - 0.6, b0x + 15, b0y + 1.4, b0x, b0y + 1.4], pal.beak1, ink);
  fb.poly([b0x + 1, b0y - 1.8, tipX - 3, tipY - 0.9, b0x + 12, b0y - 0.2], pal.beak2);
  fb.thick(b0x + 2, b0y + 0.8, b0x + 14, b0y + 1.4, 1.0, 1.0, pal.beak0, 230);
  // lower mandible
  const ly = b0y + 1.4 + j * 3.6;
  fb.polyO([b0x, b0y + 1.2, b0x + 14, b0y + 2.0 + j * 1.2, tipX - 2.6, tipY + 1.6 + j * 2.6, b0x + 1, ly + 1.6], pal.beak1, ink);
  fb.poly([b0x + 2, b0y + 2.0, b0x + 12, b0y + 2.6 + j, b0x + 3, ly + 0.6], pal.beak0, 220);
  if (j > 0.15) {
    // dark mouth + tongue
    fb.poly([b0x + 0.4, b0y + 1.0, b0x + 13, b0y + 2.2 + j * 0.8, b0x + 1.4, ly + 0.6], '#3a1024');
    if (j > 0.45) fb.ell(b0x + 5, b0y + 2.4 + j * 1.2, 2.6, 1.0, pal.crown);
  }
  // gold beak base band
  fb.thick(b0x + 2.4, b0y - 2.2, b0x + 2.4, b0y + 2.8, 1.5, 1.5, pal.gold, 235);
  return [tipX, tipY];
}

function craneSfx(fb, p, pal, ink, cx, cy, tilt, neck, fi) {
  const s = p.sfx, r = p.sfxR;
  if (s === 1) {
    // wing wave crescents flying forward
    const ox = cx + 14 + r * 36, oy = cy - 2;
    const al = Math.max(0, 1.15 - r * 0.55);
    fb.crescent(ox, oy, 34, 20, -1.25, 1.25, pal.slashCore, pal.slashMid, pal.slashOut);
    fb.crescent(ox - 9, oy, 30, 20, -1.05, 1.05, pal.slashCore, pal.slashMid, pal.slashOut);
    if (r > 0.5) fb.crescent(ox - 24, oy, 26, 18, -0.95, 0.95, pal.slashCore, pal.slashMid, pal.slashOut);
  } else if (s === 2) {
    // dive: speed streak + beak glint
    for (let i = 0; i < 3; i++) fb.thick(cx - 16 - i * 7, cy - 14 + i * 9, cx - 46 - r * 14 - i * 8, cy - 32 + i * 11, 2.6, 0.6, i === 0 ? pal.j3 : pal.slashMid, 170);
    const bx = neck[0], by = neck[1];
    fb.glint(bx + 3, by, 4 + r * 3, P.white, pal.j3);
  } else if (s === 3) {
    // feather rain: feathers scatter ahead & below
    for (let i = 0; i < 9; i++) {
      const fx = cx + 4 + ((i * 37) % 58) - 12, fy = cy + 8 + ((i * 53) % 46) + r * 26;
      const ang2 = 1.2 + ((i * 29) % 10) * 0.08 + Math.sin(fi + i) * 0.2;
      craFeather(fb, fx, fy, ang2, 10 + (i % 3) * 2, 2.6, i % 2 ? pal.p2 : pal.j3, pal.s1, pal.j2, ink, null);
    }
  } else if (s === 4) {
    // sweep: long speed lines + forward crescent
    for (let i = 0; i < 3; i++) fb.thick(cx - 30, cy - 6 + i * 6, cx - 62 - r * 10, cy - 8 + i * 7, 2.6, 0.6, i === 1 ? pal.j3 : pal.slashMid, 160);
    fb.crescent(cx + 26 + r * 16, cy - 2, 30, 18, -1.15, 1.15, pal.slashCore, pal.slashMid, pal.slashOut);
  } else if (s === 5) {
    // feather burst (phase shift)
    const rr = 18 + r * 44;
    for (let i = 0; i < 12; i++) {
      const a = i * 0.524 + fi * 0.05, dx = Math.cos(a) * rr, dy = Math.sin(a) * rr * 0.8;
      craFeather(fb, cx + dx * 0.6, cy + dy * 0.6, a, 14, 3.4, i % 3 === 0 ? pal.j3 : i % 3 === 1 ? pal.p2 : pal.j2, pal.s2, pal.j3, ink, null);
    }
    fb.arc(cx, cy, rr * 0.8, 0, Math.PI * 2, 3.4, pal.j2, Math.max(0, 190 * (1 - r * 0.6)));
    fb.arc(cx, cy, rr * 0.6, 0, Math.PI * 2, 2.0, pal.j4, Math.max(0, 150 * (1 - r)));
  }
}

ACTORS.ink_crane = {
  cw: 300, ch: 264, ox: 150, oy: 190, bossStates: true,
  base: CRA_BASE,
  clips: compileActor({ base: CRA_BASE, clips: CRA_CLIPS }),
  draw(fb, p, pose, view, face) { drawCrane(fb, p, view, pose); },
  variantKey(pose) { return ((pose.enraged || pose.phase) ? 1 : 0) + '' + (pose.moveId | 0); },
  pickClip(clipName, pose) {
    const m = pose.moveId | 0;
    if (clipName === 'tell') { if (m === 1) return ACTORS.ink_crane.clips.tell_1; if (m === 2) return ACTORS.ink_crane.clips.tell_2; if (m === 3) return ACTORS.ink_crane.clips.tell_3; if (m === 4) return ACTORS.ink_crane.clips.tell_4; return null; }
    if (clipName === 'strike') { if (m === 1) return ACTORS.ink_crane.clips.strike_1; if (m === 2) return ACTORS.ink_crane.clips.strike_2; if (m === 3) return ACTORS.ink_crane.clips.strike_3; if (m === 4) return ACTORS.ink_crane.clips.strike_4; return null; }
    return null;
  },
};
