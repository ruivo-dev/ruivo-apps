// ===========================================================================
// BOSS 1 — BELL WIDOW (shrine bell-lantern spider maiden, ~130px)
// ===========================================================================
const WID_PAL = {
  b0: '#4a2e16', b1: '#8a5a24', b2: '#c98a2e', b3: '#f6c453', b4: '#ffe9a8', bHi: '#fff8e0',
  bellDark: '#2a1a12', bellIn: '#140c14',
  leg0: '#1e1a5a', leg1: '#352e9a', leg2: '#4c42c4', legHi: '#8a7cf0',
  tip: '#ff6a66', tip0: '#a32633',
  robe0: '#4e0e1a', robe1: '#7a1524', robe2: '#a82434', robeHi: '#e8505a',
  robeIn: '#2a1230', collar0: '#b8b0c8', collar1: '#f2ecf2', collar2: '#ffffff',
  sash0: '#7a1524', sash1: '#c0303a', gold: '#f6c453', goldHi: '#ffe9a8', gold0: '#8a5a1e',
  hair0: '#12123a', hair1: '#22225e', hair2: '#3e3e94', hairHi: '#7a78d8',
  mask0: '#b8a8c0', mask1: '#ece4f0', mask2: '#fffaff',
  eye: '#ffd45a', eyeCore: '#fff8e0', pupil: '#1a0c14', lip: '#d63a3f', mark: '#f6c453',
  rope0: '#8a6a2e', rope1: '#d8ae5a', ropeHi: '#ffe9a8', shide: '#f8f4ec', shide0: '#c8c4bc',
  ember0: '#ff6a2a', ember1: '#ffb04a', ember2: '#fff0b0',
  slashMid: '#ffe9a8', slashCore: '#ffffff', slashOut: '#ffb04a',
  mote: '#ffd27a', moteCore: '#ffffff', ink: '#1a0c18',
};
const WID_PAL_R = Object.assign({}, WID_PAL, {
  b0: '#3a1418', b1: '#6e1a1c', b2: '#b02a24', b3: '#ff6a3a', b4: '#ffc46a', bHi: '#fff0c8',
  leg0: '#3a0c18', leg1: '#7a1424', leg2: '#b02430', legHi: '#ff6a5a', tip: '#ffcf6a', tip0: '#c0303a',
  robe0: '#2a0a16', robe1: '#4a0e1c', robe2: '#7a1626', robeHi: '#e8484c',
  hair0: '#200c26', hair1: '#3a1238', hair2: '#5e1e54', hairHi: '#b03a80',
  eye: '#ff8a3a', eyeCore: '#fff2c8', mask0: '#c09a90', mask1: '#f4dcd0', mask2: '#fff6ee',
  rope1: '#e89a4a', ropeHi: '#ffd08a', mark: '#ff7a3a', lip: '#ff6a4a',
  ember0: '#ff5a2a', ember1: '#ff9a3a', ember2: '#fff4c8', mote: '#ff9a4a',
  slashOut: '#ff7a3a', slashMid: '#ffd27a',
});

const WID_BASE = {
  x: 0, float: 0, sway: 0, lean: 0, hipX: 0, headX: 0, headY: 0, headTilt: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9,
  legK: 1, legPush: 0, legAsym: 0, bellA: 0, bellTilt: 0, glow: 0.12, cracks: 0, sfx: 0, sfxR: 0, swirl: 0,
  stars: 0, clock: 0, dissolve: 0, jaw: 0, blink: 0, bellSwing: 0,
  // optional pose controls (defaults = neutral idle)
  orbR: 44, orbY: -84, orbA: 0, orbSide: 0, bellFan: 0, hunch: 0,
};

const WID_CLIPS = {
  intro: {
    dur: 1.0,
    keys: [
      K(0, { float: -44, sway: 0, lean: 0, legK: 0.22, legPush: 0, armLx: -12, armLy: -8, armRx: 12, armRy: -8, bellA: -8, glow: 0.5, cracks: 0, swirl: 1, sfx: 0, sfxR: 0, stars: 0, dissolve: 0, headY: -1, jaw: 0 }),
      K(16, { float: -20, legK: 0.62, swirl: 0.6, glow: 0.3, armLx: -10, armLy: 2, armRx: 10, armRy: 2, bellA: -4 }, 'out'),
      K(30, { float: 5, legK: 1.12, legPush: 0.1, swirl: 0.2, armLx: -9, armLy: 10, armRx: 9, armRy: 10, bellA: 6, headY: 0.8, glow: 0.5 }, 'out'),
      K(42, { float: -4, legK: 0.98, legPush: 0, bellA: -2, headY: -0.3 }, 'io'),
      K(54, { float: 1, legK: 1.02, bellA: 1, glow: 0.2 }, 'io'),
      K(60, { float: 0, legK: 1, armLx: -7, armLy: 9, armRx: 7, armRy: 9, bellA: 0, glow: 0.12, swirl: 0, headY: 0 }),
    ],
  },
  idle: {
    loop: true, cycle: 2.4, fps: 12,
    keys: [
      K(0.0, { float: 0, sway: 0, lean: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, legK: 1, legPush: 0, bellA: 0, glow: 0.12, cracks: 0, headY: 0, stars: 0, clock: 0, dissolve: 0, swirl: 0, sfx: 0, sfxR: 0, blink: 0, jaw: 0 }),
      K(0.25, { float: -3, sway: 2.4, armLx: -8.4, armLy: 8, armRx: 8.4, armRy: 8.4, bellA: -1.8, glow: 0.28, headY: -0.6, legK: 1.02 }),
      K(0.5, { float: -1, sway: 0, armLx: -7, armLy: 9.2, armRx: 7, armRy: 9.6, bellA: 1.2, glow: 0.16, headY: 0.3, legK: 1, blink: 1 },
        ),
      K(0.56, { blink: 0 }),
      K(0.75, { float: -3.4, sway: -2.4, armLx: -8.6, armLy: 8.4, armRx: 8.2, armRy: 8, bellA: 1.8, glow: 0.34, headY: -0.5, legK: 1.02 }),
      K(1.0, { float: 0, sway: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, bellA: 0, glow: 0.12, headY: 0, legK: 1, blink: 0 }),
    ],
  },
  // ---- TELL default (SWING / SWING2): one-sided coil — bells and blade arm
  //      drawn far back to the left, body swayed away from the swing ----
  tell: {
    dur: 0.55,
    keys: [
      K(0, { x: 0, float: 0, sway: 0, lean: 0, hipX: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, legK: 1, legPush: 0, legAsym: 0, bellA: 0, glow: 0.2, cracks: 0.1, sfx: 0, sfxR: 0, sfx2: 0, swirl: 0, headX: 0, headY: 0, stars: 0, dissolve: 0, jaw: 0, orbR: 44, orbY: -84, orbA: 0, orbSide: 0, bellFan: 0, hunch: 0 }),
      K(10, { sway: -4, lean: -5, armRx: 16, armRy: -9, armLx: -5, armLy: 5, legK: 0.92, legPush: -0.25, bellA: -6, glow: 0.45, cracks: 0.2, headY: 0.6, orbR: 34, orbY: -74, orbSide: -18, orbA: -0.2, hunch: 0 }, 'out'),
      K(22, { sway: -7.5, lean: -9, armRx: 28, armRy: -20, armLx: -12, armLy: 3, legK: 0.84, legPush: -0.55, bellA: -12, glow: 0.9, cracks: 0.35, headY: 1.2, headX: 1, orbR: 24, orbY: -68, orbSide: -34, orbA: -0.5 }, 'out'),
      K(33, { sway: -8.2, lean: -9.6, armRx: 30, armRy: -22, armLx: -13, armLy: 2, legK: 0.83, legPush: -0.6, bellA: -13, glow: 1, cracks: 0.4, headY: 1.3, headX: 1.2, orbR: 22, orbY: -66, orbSide: -38, orbA: -0.6 }),
    ],
  },
  strike: {
    dur: 0.15,
    keys: [
      K(0, { x: 0, float: 0, sway: -6.5, lean: -8.5, hipX: 0, armRx: 28, armRy: -20, armLx: -12, armLy: 3, legK: 0.85, legPush: -0.5, bellA: -12, glow: 0.9, cracks: 0.35, sfx: 0, sfxR: 0, sfx2: 0, swirl: 0, headX: 1, stars: 0, headY: 1.1, orbR: 24, orbY: -68, orbSide: -34, orbA: -0.5, bellFan: 0, hunch: 0 }),
      K(2, { x: 8, sway: 4, lean: 6, armRx: 4, armRy: -8, armLx: -10, armLy: 4, legK: 1.05, legPush: 1.0, bellA: 6, glow: 0.4, sfx: 1, sfxR: 0.35, headY: 0, orbR: 36, orbY: -76, orbSide: 12, orbA: 0.3 }, 'lin'),
      K(4, { x: 12, sway: 7, lean: 9, armRx: -8, armRy: 10, armLx: -16, armLy: 8, legK: 1.15, legPush: 1.35, bellA: 10, glow: 0.2, sfx: 1, sfxR: 1, cracks: 0.3, headY: -0.2, orbR: 42, orbY: -78, orbSide: 24, orbA: 0.6 }, 'lin'),
      K(7, { x: 12, sway: 6, lean: 8, armRx: -14, armRy: 14, armLx: -18, armLy: 9, legK: 1.1, legPush: 1.15, bellA: 8, glow: 0.2, sfx: 1, sfxR: 0.6, orbR: 44, orbY: -80, orbSide: 20, orbA: 0.7 }),
      K(9, { x: 8, sway: 4, lean: 4, armRx: -6, armRy: 12, armLx: -10, armLy: 10, legK: 1.05, legPush: 0.6, bellA: 3, glow: 0.15, sfx: 0, sfxR: 0, orbR: 44, orbY: -82, orbSide: 8, orbA: 0.4 }),
    ],
  },
  // ---- TELL_1 (TOLL): rises tall, arms hoisted straight overhead, the three
  //      bells gathered above her crown ----
  tell_1: {
    dur: 0.8,
    keys: [
      K(0, { x: 0, float: 0, sway: 0, lean: 0, hipX: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, legK: 1, legPush: 0, legAsym: 0, bellA: 0, glow: 0.2, cracks: 0.1, sfx: 0, sfxR: 0, sfx2: 0, swirl: 0, headX: 0, headY: 0, stars: 0, dissolve: 0, jaw: 0, orbR: 44, orbY: -84, orbA: 0, orbSide: 0, bellFan: 0, hunch: 0 }),
      K(12, { float: -8, sway: 0, lean: 0, armLx: -4, armLy: -16, armRx: 4, armRy: -16, legK: 1.08, bellA: 0, glow: 0.5, cracks: 0.2, orbR: 18, orbY: -106, orbA: 0.2, hunch: 0 }, 'out'),
      K(26, { float: -20, sway: 0, lean: 0, armLx: -2.5, armLy: -29.5, armRx: 2.5, armRy: -29.5, glow: 1, cracks: 0.4, bellA: 3, legK: 1.2, headY: -1, orbR: 11, orbY: -130, orbA: 0.5 }, 'out'),
      K(44, { float: -22, sway: 0, lean: 0, armLx: -2.5, armLy: -31, armRx: 2.5, armRy: -31, glow: 1.2, cracks: 0.5, bellA: 4, legK: 1.28, headY: -1.2, orbR: 10, orbY: -132, orbA: 0.6 }),
      K(48, { float: -22, sway: 0, armLx: -2.5, armLy: -31, armRx: 2.5, armRy: -31, glow: 1.2, orbR: 10, orbY: -132, orbA: 0.6 }),
    ],
  },
  strike_1: {
    dur: 0.3,
    keys: [
      K(0, { x: 0, float: -21.5, sway: 0, lean: 0, hipX: 0, armLx: -2.5, armLy: -31, armRx: 2.5, armRy: -31, legK: 1.27, legPush: 0, bellA: 4, glow: 1.2, cracks: 0.5, sfx: 0, sfxR: 0, sfx2: 0, swirl: 0, headX: 0, stars: 0, orbR: 10, orbY: -132, orbA: 0.6, orbSide: 0, bellFan: 0, hunch: 0 }),
      K(2, { float: 6, sway: 0, lean: 2, armLx: -16, armLy: 10, armRx: 16, armRy: 10, legK: 1.3, legPush: 0.1, bellA: -9, glow: 1, cracks: 0.5, sfx: 2, sfxR: 0.22, swirl: 0, headY: 0.5, orbR: 62, orbY: -86, orbA: 1.0 }, 'lin'),
      K(4, { float: 3, armLx: -13, armLy: 12, armRx: 13, armRy: 12, legK: 1.22, bellA: -5, glow: 0.6, sfx: 2, sfxR: 0.55, cracks: 0.45, orbR: 72, orbY: -80, orbA: 1.2 }, 'lin'),
      K(8, { float: 0, armLx: -9, armLy: 11, armRx: 9, armRy: 11, legK: 1.12, bellA: 2, glow: 0.35, sfx: 2, sfxR: 1, cracks: 0.4, orbR: 58, orbY: -82, orbA: 1.4 }, 'lin'),
      K(12, { float: 1, legK: 1.06, bellA: 0, glow: 0.25, sfx: 2, sfxR: 1.15, orbR: 48, orbY: -84 }, 'lin'),
      K(18, { float: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, legK: 1, bellA: 0, glow: 0.2, sfx: 0, sfxR: 0, orbR: 44, orbY: -84, orbA: 0 }),
    ],
  },
  // ---- TELL_2 (CHARGE): hunched low and leaning forward, legs coiled under
  //      the skirt, arms tucked — a compressed spring ----
  tell_2: {
    dur: 0.62,
    keys: [
      K(0, { x: 0, float: 0, sway: 0, lean: 0, hipX: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, legK: 1, legPush: 0, legAsym: 0, bellA: 0, glow: 0.2, cracks: 0.1, sfx: 0, sfxR: 0, sfx2: 0, swirl: 0, headX: 0, headY: 0, stars: 0, dissolve: 0, jaw: 0, orbR: 44, orbY: -84, orbA: 0, orbSide: 0, bellFan: 0, hunch: 0 }),
      K(12, { float: 3, sway: 1.5, lean: 5, hunch: 0.55, headX: 1.5, headY: 2.2, armLx: 5, armLy: 8, armRx: -4, armRy: 8, legK: 0.72, legPush: -0.35, bellA: -5, glow: 0.6, cracks: 0.25, orbR: 36, orbY: -76, orbSide: 6, legAsym: 0.05 }, 'out'),
      K(24, { float: 6, sway: 2.5, lean: 8, hunch: 1.0, headX: 2.8, headY: 3.2, armLx: 7, armLy: 10, armRx: -6, armRy: 10, legK: 0.58, legPush: -0.7, bellA: -10, glow: 1, cracks: 0.45, orbR: 28, orbY: -72, orbSide: 10, legAsym: 0.1 }, 'out'),
      K(37, { float: 7, sway: 3, lean: 9, hunch: 1.05, headX: 3.2, headY: 3.5, armLx: 7.5, armLy: 10.5, armRx: -6.5, armRy: 10.5, legK: 0.56, legPush: -0.75, bellA: -11, glow: 1, cracks: 0.45, orbR: 27, orbY: -70, orbSide: 11, legAsym: 0.1 }),
    ],
  },
  strike_2: {
    dur: 0.26,
    keys: [
      K(0, { x: 0, float: 7, sway: 3, lean: 9, hunch: 1.0, hipX: 0, armLx: 7, armLy: 10, armRx: -6, armRy: 10, legK: 0.57, legPush: -0.7, bellA: -10, glow: 1, cracks: 0.45, sfx: 0, sfxR: 0, sfx2: 0, swirl: 0, headX: 3, stars: 0, headY: 3.4, orbR: 27, orbY: -70, orbSide: 11, bellFan: 0 }),
      K(2, { x: 14, float: 2, sway: 4, lean: 12, hunch: 0.55, armLx: -10, armLy: 4, armRx: -6, armRy: 8, legK: 0.95, legPush: 1.3, bellA: 10, glow: 1, cracks: 0.5, sfx: 3, sfxR: 0.4, swirl: 0.3, headX: 1.5, headY: 0.6, orbR: 38, orbY: -76, orbSide: -4 }, 'lin'),
      K(5, { x: 22, float: 0, sway: 6, lean: 14, hunch: 0.25, armLx: -14, armLy: 6, armRx: -10, armRy: 8, legK: 0.9, legPush: 1.55, bellA: 12, glow: 0.8, sfx: 3, sfxR: 1, swirl: 0.6, headX: 1, headY: 0.4, orbR: 34, orbY: -80, orbSide: -8 }, 'lin'),
      K(10, { x: 26, float: 1, sway: 3, lean: 9, hunch: 0.1, armLx: -10, armLy: 8, armRx: -4, armRy: 9, legK: 1.0, legPush: 1.1, bellA: 6, glow: 0.5, sfx: 3, sfxR: 1, swirl: 0.3, headX: 0.6, headY: 0.2, orbR: 36, orbY: -82, orbSide: -4 }, 'lin'),
      K(16, { x: 26, float: 0, sway: 0, lean: 2, hunch: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, legK: 1, legPush: 0.2, bellA: 1, glow: 0.25, sfx: 0, sfxR: 0, swirl: 0, headX: 0, headY: 0, orbR: 44, orbY: -84, orbSide: 0 }),
    ],
  },
  // ---- TELL_3 (BARRAGE): arms flung wide and the three bells spun open in a
  //      fan across her chest, tethered by taut golden strings ----
  tell_3: {
    dur: 0.58,
    keys: [
      K(0, { x: 0, float: 0, sway: 0, lean: 0, hipX: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, legK: 1, legPush: 0, legAsym: 0, bellA: 0, glow: 0.2, cracks: 0.1, sfx: 0, sfxR: 0, sfx2: 0, swirl: 0, headX: 0, headY: 0, stars: 0, dissolve: 0, jaw: 0, orbR: 44, orbY: -84, orbA: 0, orbSide: 0, bellFan: 0, hunch: 0 }),
      K(12, { float: -3, sway: 0, lean: -3, armLx: -10, armLy: -2, armRx: 10, armRy: -2, legK: 0.96, bellA: 0, glow: 0.6, cracks: 0.25, bellFan: 0.6, orbA: 0.2, headY: 0.3, hunch: 0 }, 'out'),
      K(26, { float: -6, sway: 0, lean: -4, armLx: -17, armLy: -5, armRx: 17, armRy: -5, legK: 1.0, bellA: 2, glow: 1, cracks: 0.35, bellFan: 1.05, orbA: 0.5, headY: 0.1 }, 'out'),
      K(35, { float: -6.4, sway: 0, lean: -4, armLx: -18, armLy: -6, armRx: 18, armRy: -6, glow: 1.15, cracks: 0.4, bellFan: 1.15, orbA: 0.6, legK: 1.02 }),
    ],
  },
  strike_3: {
    dur: 0.15,
    keys: [
      K(0, { x: 0, float: -6, sway: 0, lean: -4, hipX: 0, armLx: -18, armLy: -6, armRx: 18, armRy: -6, legK: 1.02, legPush: 0, bellA: 2, glow: 1.15, cracks: 0.4, sfx: 0, sfxR: 0, sfx2: 0, swirl: 0, headX: 0, stars: 0, bellFan: 1.15, orbA: 0.6, orbR: 44, orbY: -84, orbSide: 0, hunch: 0 }),
      K(2, { x: 4, float: 0, lean: 5, armLx: -6, armLy: 2, armRx: 22, armRy: -2, legK: 1.08, legPush: 0.3, bellA: 4, glow: 0.8, cracks: 0.4, sfx: 4, sfxR: 0.5, bellFan: 1.45, orbA: 0.9 }, 'lin'),
      K(4, { x: 5, lean: 6, armLx: 12, armLy: 2, armRx: 24, armRy: 0, legK: 1.08, glow: 0.5, sfx: 4, sfxR: 1, cracks: 0.35, bellFan: 1.75, orbA: 1.1 }, 'lin'),
      K(6, { x: 4, lean: 3, armLx: 6, armLy: 4, armRx: 15, armRy: 4, glow: 0.3, sfx: 4, sfxR: 1, legK: 1.04, bellFan: 1.2 }, 'lin'),
      K(9, { x: 2, float: 0, lean: 1, armLx: 0, armLy: 8, armRx: 9, armRy: 8, legK: 1, legPush: 0, bellA: 0, glow: 0.2, sfx: 0, sfxR: 0, bellFan: 0, orbA: 0 }),
    ],
  },
  // ---- TELL_4 (phase-1 TOLL double): wide V arms hoisted high with a wider,
  //      higher bell ring & heavier cracking — distinct from mv1's tight toll ----
  tell_4: {
    dur: 0.8,
    keys: [
      K(0, { x: 0, float: 0, sway: 0, lean: 0, hipX: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, legK: 1, legPush: 0, legAsym: 0, bellA: 0, glow: 0.2, cracks: 0.1, sfx: 0, sfxR: 0, sfx2: 0, swirl: 0, headX: 0, headY: 0, stars: 0, dissolve: 0, jaw: 0, orbR: 44, orbY: -84, orbA: 0, orbSide: 0, bellFan: 0, hunch: 0 }),
      K(14, { float: -8, sway: 2, lean: -1, armLx: -13, armLy: -11, armRx: 13, armRy: -11, legK: 1.06, bellA: -1, glow: 0.5, cracks: 0.25, orbR: 30, orbY: -94, orbA: 1.4, hunch: 0 }, 'out'),
      K(30, { float: -18, sway: 2.4, lean: -1, armLx: -17, armLy: -20, armRx: 17, armRy: -20, glow: 1, cracks: 0.45, bellA: 5, legK: 1.18, headY: -0.8, orbR: 40, orbY: -112, orbA: 2.2 }, 'out'),
      K(46, { float: -19.5, sway: 2.8, lean: -1, armLx: -18, armLy: -22, armRx: 18, armRy: -22, glow: 1.2, cracks: 0.55, bellA: 7, legK: 1.22, headY: -1, orbR: 44, orbY: -116, orbA: 2.6 }),
      K(50, { float: -19.5, sway: 2.8, armLx: -18, armLy: -22, armRx: 18, armRy: -22, glow: 1.2, orbR: 44, orbY: -116, orbA: 2.6 }),
    ],
  },
  // ---- strike_4: double toll (wide bell slam, two rings) ----
  strike_4: {
    dur: 0.3,
    keys: [
      K(0, { x: 0, float: -19.5, sway: 2.6, lean: -1, hipX: 0, armLx: -18, armLy: -22, armRx: 18, armRy: -22, legK: 1.22, legPush: 0, bellA: 6, glow: 1.2, cracks: 0.5, sfx: 0, sfxR: 0, sfx2: 0, swirl: 0, headX: 0, stars: 0, orbR: 44, orbY: -116, orbA: 2.6, orbSide: 0, bellFan: 0, hunch: 0 }),
      K(2, { float: 6, sway: -2, lean: 3, armLx: -18, armLy: 5, armRx: 18, armRy: 5, legK: 1.32, legPush: 0.1, bellA: -10, glow: 1.1, cracks: 0.5, sfx: 2, sfxR: 0.15, sfx2: 1, swirl: 0.2, orbR: 72, orbY: -84, orbA: 3.0 }, 'lin'),
      K(5, { float: 3, sway: 0, armLx: -15, armLy: 10, armRx: 15, armRy: 10, legK: 1.24, bellA: -5, glow: 0.8, sfx: 2, sfxR: 0.4, sfx2: 1, orbR: 64, orbY: -82, orbA: 3.4 }, 'lin'),
      K(9, { float: 0, armLx: -11, armLy: 11, armRx: 11, armRy: 11, legK: 1.12, bellA: 2, glow: 0.4, sfx: 2, sfxR: 0.75, sfx2: 1, orbR: 52, orbY: -84 }, 'lin'),
      K(13, { float: 1, legK: 1.04, bellA: 0, glow: 0.25, sfx: 2, sfxR: 1, sfx2: 1, orbR: 46, orbY: -84 }, 'lin'),
      K(18, { float: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, legK: 1, bellA: 0, glow: 0.2, sfx: 0, sfxR: 0, sfx2: 0, orbR: 44, orbY: -84, orbA: 0 }),
    ],
  },
  recover: {
    dur: 0.5,
    keys: [
      K(0, { x: 8, float: 3, sway: 2, lean: 5, hipX: 0, armLx: -8, armLy: 14, armRx: 10, armRy: 15, legK: 0.94, legPush: 0.5, bellA: 4, glow: 0.2, cracks: 0.3, sfx: 0, sfxR: 0, swirl: 0, headX: 0, headY: 1, stars: 0 }),
      K(14, { x: 5, float: 0, sway: -2, lean: 3, armLx: -6, armLy: 12, armRx: 8, armRy: 12, legK: 0.96, legPush: 0.2, bellA: -2, glow: 0.15, cracks: 0.2, headY: 0.5 }, 'out'),
      K(22, { x: 2, sway: 0, lean: 1, armLx: -7, armLy: 10, armRx: 4, armRy: 10, bellA: 1 }),
      K(30, { x: 0, float: 0, sway: 0, lean: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, legK: 1, legPush: 0, bellA: 0, glow: 0.12, headY: 0, cracks: 0.1 }),
    ],
  },
  phaseShift: {
    dur: 1.2,
    keys: [
      K(0, { x: 0, float: 0, sway: 0, lean: 0, hipX: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, legK: 1, legPush: 0, legAsym: 0, bellA: 0, glow: 0.3, cracks: 0.3, sfx: 0, sfxR: 0, sfx2: 0, swirl: 0, headX: 0, headY: 0, stars: 0, dissolve: 0, jaw: 0 }),
      K(10, { float: 5, sway: -2, lean: -3, armLx: 4, armLy: 2, armRx: 8, armRy: 0, legK: 0.6, bellA: -5, glow: 0.6, cracks: 0.5, headY: 1 }, 'out'),
      K(22, { float: -16, sway: 0, lean: -4, armLx: -18, armLy: -12, armRx: 18, armRy: -12, legK: 1.35, legPush: 0.2, bellA: 8, glow: 1.5, cracks: 0.8, swirl: 1, sfx: 2, sfxR: 0.4, sfx2: 1, headY: -1.4, jaw: 0.8, legAsym: 0 }, 'out'),
      K(36, { float: -20, sway: 0, lean: 0, armLx: -20, armLy: -16, armRx: 20, armRy: -16, legK: 1.42, legPush: 0.1, bellA: -4, glow: 1.6, cracks: 1, swirl: 1, sfx: 2, sfxR: 1, sfx2: 1, headY: -1.8, jaw: 1 }, 'out'),
      K(52, { float: -6, sway: 0, lean: 2, armLx: -12, armLy: 0, armRx: 12, armRy: 0, legK: 1.12, legPush: 0, bellA: 3, glow: 1.1, cracks: 0.85, swirl: 0.4, sfx: 0, sfxR: 0, sfx2: 0, headY: 0.6, jaw: 0.3 }, 'io'),
      K(64, { float: 0, sway: 0, lean: 0, armLx: -8, armLy: 8, armRx: 8, armRy: 8, legK: 1, bellA: 0, glow: 0.7, cracks: 0.7, swirl: 0, headY: 0, jaw: 0 }),
      K(72, { float: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, legK: 1, bellA: 0, glow: 0.5, cracks: 0.6 }),
    ],
  },
  break: {
    dur: 1.5, fps: 30,
    keys: [
      K(0, { x: 0, float: -6, sway: 6, lean: -8, hipX: 0, armLx: -14, armLy: -14, armRx: 16, armRy: -14, legK: 1.2, legPush: 0, legAsym: 0.1, bellA: 6, glow: 0.5, cracks: 1, stars: 1, clock: 0, swirl: 0, sfx: 0, sfxR: 0, sfx2: 0, headY: -0.6, dissolve: 0 }),
      K(12, { float: 8, sway: 0, lean: 6, armLx: -8, armLy: 16, armRx: 8, armRy: 16, legK: 0.8, bellA: -10, glow: 0.3, clock: 2.2, headY: 1.6, legAsym: 0.2 }, 'in'),
      K(24, { float: 12, lean: 8, sway: -2, legK: 0.72, bellA: -6, clock: 4.4, headY: 2 }, 'out'),
      K(36, { float: 11, sway: 2, legK: 0.74, bellA: -9, clock: 6.6, headY: 1.8 }),
      K(45, { float: 12, sway: 0, legK: 0.72, bellA: -7, clock: 8.2, headY: 2 }),
    ],
  },
  dead: {
    dur: 1.1, fps: 30,
    keys: [
      K(0, { x: 0, float: -6, sway: 6, lean: -8, hipX: 0, armLx: -14, armLy: -14, armRx: 16, armRy: -14, legK: 1.25, legPush: 0, legAsym: 0.1, bellA: 6, glow: 0.8, cracks: 1, stars: 0, clock: 0, swirl: 0, sfx: 0, sfxR: 0, sfx2: 0, dissolve: 0, headY: -0.6 }),
      K(5, { float: 12, sway: 0, lean: 8, armLx: -8, armLy: 14, armRx: 8, armRy: 14, legK: 0.62, bellA: -12, glow: 0.5, dissolve: 0.06, swirl: 0.4, headY: 1.8 }, 'in'),
      K(12, { float: 16, lean: 10, legK: 0.45, dissolve: 0.3, swirl: 0.8, bellA: -8, glow: 0.4, headY: 2.2 }, 'lin'),
      K(22, { float: 18, lean: 10, legK: 0.35, dissolve: 0.65, swirl: 1, bellA: -10, glow: 0.2 }, 'lin'),
      K(33, { float: 18, dissolve: 1, swirl: 1, legK: 0.3, glow: 0 }, 'lin'),
    ],
  },
};

function widLeg(fb, cx, cy, side, idx, len, p, pal, ink, phase, front) {
  const baseA = side < 0 ? [-2.66, -2.2, -1.74][idx] : [-1.4, -0.94, -0.48][idx];
  const center = -Math.PI / 2;
  let a = center + (baseA - center) * p.legK;
  a += Math.sin(phase * 0.5 + idx * 1.7 + side) * 0.06 + p.sway * 0.012;
  if (side > 0) a += p.legPush * (0.22 + idx * 0.17);
  else a -= Math.max(0, p.legPush) * 0.05 * idx;
  const L = len * (1 + Math.max(0, p.legPush) * (side > 0 ? 0.22 : 0) - Math.abs(p.legAsym) * 0.08) * (0.92 + 0.1 * p.legK);
  const rx = cx + side * (7 + idx * 2), ry = cy - 2 + idx * 2.2;
  const tx = rx + Math.cos(a) * L, ty = ry + Math.sin(a) * L;
  const arch = 8.5 * (0.5 + 0.5 * p.legK);
  const mx = rx + Math.cos(a) * L * 0.44 + side * 1.6, my = ry + Math.sin(a) * L * 0.36 - arch;
  const pts = new Float32Array(18), ws = [4.6, 5.2, 4.8, 4.0, 3.0, 1.6];
  huPts(rx, ry, mx, my, tx, ty, ws, pts, 0);
  huRibbon(fb, pts, ws, pal.leg1, ink, pal.leg0, -1, pal.legHi, 1, 0.1, 0.5);
  // banded stripe at mid
  fb.thick(mx - 3.6, my + 0.5, mx + 3.4, my - 0.5, 1.5, 1.5, pal.gold, 235);
  // blade tip
  const ta = Math.atan2(ty - my, tx - mx);
  const nx = -Math.sin(ta), ny = Math.cos(ta);
  fb.polyO([tx + nx * 2.4, ty + ny * 2.4, tx + Math.cos(ta) * 8.5, ty + Math.sin(ta) * 8.5, tx - nx * 2.4, ty - ny * 2.4], pal.tip, ink);
  fb.line(tx + nx * 0.8, ty + ny * 0.8, tx + Math.cos(ta) * 6.4, ty + Math.sin(ta) * 6.4, pal.slashCore);
  // gold joint bell near the knee
  fb.diskO(mx, my, 4.4, pal.gold, ink);
  fb.disk(mx - 1.2, my - 1.4, 1.5, pal.goldHi);
  fb.thick(mx - 2.2, my + 1.8, mx + 2.2, my + 1.8, 1.2, 1.2, pal.ink);
  fb.disk(mx, my + 3.0, 1.2, pal.gold);
}

function widFloatingBell(fb, x, y, r, rot, pal, ink) {
  // small brass bell with rim
  fb.polyO([x - r * 0.55, y - r * 0.9, x + r * 0.55, y - r * 0.9, x + r * 0.86, y + r * 0.5, x + r, y + r * 0.82, x - r, y + r * 0.82, x - r * 0.86, y + r * 0.5], pal.b2, ink);
  fb.poly([x - r * 0.4, y - r * 0.7, x - r * 0.05, y - r * 0.8, x - r * 0.2, y + r * 0.5, x - r * 0.66, y + r * 0.68], pal.b4);
  fb.thick(x - r, y + r * 0.7, x + r, y + r * 0.7, r * 0.28, r * 0.28, pal.b1);
  fb.thick(x - r * 0.5, y - r * 0.1, x + r * 0.5, y - r * 0.1, 1.3, 1.3, pal.b0, 220);
  fb.diskO(x, y - r * 1.05, r * 0.3, pal.gold, ink);
  fb.disk(x, y + r * 1.1, r * 0.34, pal.gold);
  // tiny ribbon streamer
  fb.thick(x - r * 0.2, y + r * 1.2, x - r * 0.8 - Math.sin(rot) * 1.5, y + r * 2.2, 1.5, 1.0, pal.robe2);
}

function drawWidow(fb, p, view, pose) {
  const pal = (pose && (pose.enraged || pose.phase)) ? WID_PAL_R : WID_PAL, ink = INK;
  const enr = pose && (pose.enraged || pose.phase);
  const fi = p._fi || 0;
  const cx = p.x + p.sway, bob = p.float - 4 + Math.sin(fi * 0.2) * 1.2, cy = bob;
  const cr = Math.max(p.cracks, enr ? 0.55 : 0);
  // ---- floor: shadow + glow + threads + swirl ----
  fb.ell(cx * 0.75, 5, 38, 8.6, C('#04060d'), 130);
  fb.ell(cx * 0.75, 5, 24, 5.2, C('#04060d'), 115);
  fb.ell(cx * 0.75, 5, 44 + p.glow * 8, 10, C(enr ? '#ff7a2a' : '#7d5cff'), 22 + p.glow * 16);
  // silk threads from bell to ground
  for (let i = -1; i <= 1; i++) {
    const tx = cx + i * 9 + p.bellA * 0.6, bx2 = cx * 0.8 + i * 26;
    fb.line(tx, 26 + cy, bx2, 5, enr ? '#a84a5a' : '#5a5ab0', 120);
    fb.disk(bx2, 5, 1.5, enr ? '#ff8a4a' : '#8a8af0', 200);
  }
  if (p.swirl > 0.05) {
    const s = p.swirl;
    fb.arc(cx, 8, 44 * s, 0.2, 2.8, 4.2, enr ? pal.ember0 : pal.leg2, 200);
    fb.arc(cx, 8, 30 * s, 3.3, 5.7, 3.2, pal.gold, 190);
    fb.arc(cx, 8, 56 * s, 0.9, 2.3, 2.6, pal.ember1, 160);
  }
  // ground ring fx (toll shockwave) drawn on the floor
  if (p.sfx === 2 || p.sfx === 3) {
    const rr = 26 + p.sfxR * 88;
    fb.arc(cx * 0.8, 7, rr, 0, Math.PI * 2, 4.4 - p.sfxR * 2.2, pal.ember1, Math.max(0, 200 * (1 - p.sfxR * 0.6)));
    fb.arc(cx * 0.8, 7, rr * 0.72, 0, Math.PI * 2, 2.4, pal.slashMid, Math.max(0, 150 * (1 - p.sfxR)));
    if (p.sfxR > 0.35) fb.arc(cx * 0.8, 7, rr * 0.5, 0, Math.PI * 2, 1.8, pal.ember2, Math.max(0, 140 * (1 - p.sfxR * 0.8)));
  }
  // radial toll: a second shock ring blooms around the great bell itself
  if (p.sfx === 2) {
    const rrB = 20 + p.sfxR * 46;
    fb.arc(cx, -52 + cy, rrB, 0, Math.PI * 2, 3.8 - p.sfxR * 1.8, pal.slashMid, Math.max(0, 190 * (1 - p.sfxR * 0.55)));
    fb.arc(cx, -52 + cy, rrB * 0.72, 0, Math.PI * 2, 2.0, pal.slashCore, Math.max(0, 140 * (1 - p.sfxR * 0.8)));
  }
  // double toll (mv4): delayed second golden shock ring (floor + bell)
  if (p.sfx2 > 0.5) {
    const r2 = 34 + p.sfxR * 100;
    fb.arc(cx * 0.8, 7, r2, 0, Math.PI * 2, 4.0 - p.sfxR * 1.8, enr ? pal.tip : pal.gold, Math.max(0, 190 * (1 - p.sfxR * 0.55)));
    fb.arc(cx * 0.8, 7, r2 * 0.84, 0, Math.PI * 2, 2.0, pal.slashMid, Math.max(0, 130 * (1 - p.sfxR)));
    const rb2 = 14 + p.sfxR * 40;
    fb.arc(cx, -52 + cy, rb2, 0, Math.PI * 2, 3.0, pal.goldHi, Math.max(0, 170 * (1 - p.sfxR * 0.6)));
  }
  // ---- floating bells (back) ----
  const orbitA = fi * 0.045 + p.sway * 0.03;
  const fanOn = p.bellFan > 0.02;
  const bellPos = bi => {
    if (fanOn) {
      const f = p.bellFan, k = bi - 1;
      const ang = k * 0.52 * Math.min(1.6, f);
      const rad = 33 + Math.min(1.5, f) * 15;
      return [cx + 6 + Math.cos(ang) * rad, -84 + cy * 0.7 + Math.sin(ang) * rad * 0.72];
    }
    const a = orbitA + (p.orbA || 0) + bi * 2.094;
    return [cx + (p.orbSide || 0) + Math.cos(a) * p.orbR, p.orbY + cy * 0.7 + Math.sin(a) * 9];
  };
  if (!fanOn) {
    for (const bi of [0, 2]) {
      const a = orbitA + (p.orbA || 0) + bi * 2.094;
      if (Math.sin(a) < 0.2) { const bp = bellPos(bi); widFloatingBell(fb, bp[0], bp[1], 5.6 + (bi === 0 ? 1.2 : 0), a, pal, ink); }
    }
  }
  // ---- ribbon legs (behind bell) ----
  const legCY = -72 + cy * 0.85;
  const lensL = [60, 68, 62], lensR = [60, 68, 62];
  for (let i = 0; i < 3; i++) widLeg(fb, cx, legCY + cy * 0.15, -1, i, lensL[i], p, pal, ink, fi, false);
  for (let i = 0; i < 3; i++) widLeg(fb, cx + 6, legCY + cy * 0.15, 1, i, lensR[i], p, pal, ink, fi + 1.4, true);
  // ---- the great bell ----
  const bx = cx, topY = -76 + cy * 0.9, botY = -25 + cy * 0.7;
  const tilt = p.bellA * 0.5 + p.sway * 0.3;
  const wTop = 28, wMid = 35, wBot = 46;
  const bell = [
    bx - wTop / 2 + tilt * 0.2, topY, bx - wMid / 2 + tilt * 0.5, topY + 15, bx - wBot / 2 + tilt, botY - 10, bx - wBot / 2 - 2 + tilt, botY - 2,
    bx - wBot / 2 + 3 + tilt, botY + 3, bx + wBot / 2 - 3 + tilt, botY + 3, bx + wBot / 2 + 2 + tilt, botY - 2, bx + wBot / 2 + tilt, botY - 10, bx + wMid / 2 + tilt * 0.5, topY + 15, bx + wTop / 2 + tilt * 0.2, topY,
  ];
  fb.polyO(bell, pal.b2, ink);
  // bell shading: left highlight, right shade
  fb.poly([bx - wTop / 2 + 3 + tilt * 0.2, topY + 2, bx - wMid / 2 + 5 + tilt * 0.5, topY + 15, bx - wBot / 2 + 7 + tilt, botY - 10, bx - wBot / 2 + 5 + tilt, botY, bx - wBot / 2 + 13 + tilt, botY, bx - wMid / 2 + 13 + tilt * 0.5, topY + 15, bx - wTop / 2 + 9 + tilt * 0.2, topY + 2], pal.b3);
  fb.poly([bx - wTop / 2 + 5 + tilt * 0.2, topY + 3, bx - wMid / 2 + 7 + tilt * 0.5, topY + 15, bx - wBot / 2 + 10 + tilt, botY - 11, bx - wBot / 2 + 8 + tilt, botY - 4, bx - wBot / 2 + 11 + tilt, botY - 4, bx - wMid / 2 + 9 + tilt * 0.5, topY + 15, bx - wTop / 2 + 7 + tilt * 0.2, topY + 3], pal.b4);
  fb.poly([bx + wTop / 2 - 8 + tilt * 0.2, topY + 2, bx + wMid / 2 - 9 + tilt * 0.5, topY + 15, bx + wBot / 2 - 10 + tilt, botY - 10, bx + wBot / 2 - 3 + tilt, botY - 2, bx + wBot / 2 - 2 + tilt, botY - 12, bx + wMid / 2 - 3 + tilt * 0.5, topY + 16, bx + wTop / 2 - 3 + tilt * 0.2, topY + 2], pal.b1);
  fb.poly([bx + wTop / 2 - 4 + tilt * 0.2, topY + 2, bx + wMid / 2 - 4 + tilt * 0.5, topY + 15, bx + wBot / 2 - 4 + tilt, botY - 10, bx + wBot / 2 - 2 + tilt, botY - 4, bx + wBot / 2 + 1 + tilt, botY - 5, bx + wMid / 2 + tilt * 0.5, topY + 15, bx + wTop / 2 + tilt * 0.2, topY + 2], pal.b0);
  // horizontal raised bands
  for (const [fy, th] of [[0.16, 2.6], [0.36, 1.8], [0.8, 2.8]]) {
    const yy = topY + (botY - topY) * fy;
    const hw = (wTop + (wMid - wTop) * Math.min(1, fy * 2.4)) * 0.5 + (fy > 0.4 ? (wBot - wMid) * 0.5 * ((fy - 0.4) / 0.6) : 0);
    const ox = tilt * fy;
    fb.thick(bx - hw + 2 + ox, yy, bx + hw - 2 + ox, yy, th, th, pal.b1);
    fb.thick(bx - hw + 4 + ox, yy - th * 0.4, bx + hw - 8 + ox, yy - th * 0.4, 1.1, 1.1, pal.b4, 220);
  }
  // vertical ribs
  for (const o of [-11, 0, 11]) {
    fb.thick(bx + o * 0.7 + tilt * 0.35, topY + 5, bx + o * 1.05 + tilt * 0.85, botY - 4, 2.0, 2.6, o === 0 ? pal.b3 : pal.b2, 235);
    fb.thick(bx + o * 0.7 - 0.8 + tilt * 0.35, topY + 6, bx + o * 1.05 - 1.0 + tilt * 0.85, botY - 5, 0.9, 0.9, o === 0 ? pal.b4 : pal.b3, 200);
  }
  // studs (bosses) rows on the lower panel
  for (const row of [0, 1]) {
    const fy = 0.52 + row * 0.14, yy = topY + (botY - topY) * fy, ox = tilt * fy;
    const hw = 13 + row * 2.2;
    for (let i = -2; i <= 2; i++) {
      const sx2 = bx + ox + i * (hw / 2.2), sy2 = yy + Math.abs(i) * (i % 2 ? 0.6 : 0.8);
      fb.diskO(sx2, sy2, 2.3, pal.b4, ink);
      fb.disk(sx2 - 0.7, sy2 - 0.8, 0.9, pal.bHi);
      fb.disk(sx2 + 0.7, sy2 + 0.9, 0.8, pal.b0, 220);
    }
  }
  // central crest: lotus / moon roundel
  const ey = topY + (botY - topY) * 0.44;
  fb.diskO(bx + tilt * 0.45, ey, 6.4, pal.b1, ink);
  fb.disk(bx + tilt * 0.45, ey, 4.8, pal.b3);
  fb.disk(bx + tilt * 0.45 + 1.4, ey - 1.0, 3.2, pal.b1);
  fb.disk(bx + tilt * 0.45 + 2.2, ey - 1.8, 2.4, pal.b3);
  fb.disk(bx + tilt * 0.45 - 1.6, ey - 2.0, 1.2, pal.bHi);
  // bottom lip + dark opening + clapper
  fb.ell(cx + tilt, botY + 1.4, wBot / 2 - 2, 5.2, pal.b1);
  fb.ell(cx + tilt, botY + 2.2, wBot / 2 - 4.6, 4.0, pal.b0);
  fb.ell(cx + tilt, botY + 2.8, wBot / 2 - 6.8, 3.0, pal.bellIn);
  // clapper hanging
  const swx = Math.sin(fi * 0.25 + p.bellA * 0.2) * 3 + p.sway * 0.8;
  fb.thick(cx + tilt + swx * 0.3, botY + 1, cx + tilt + swx, botY + 10, 2.2, 2.2, pal.rope1);
  fb.diskO(cx + tilt + swx, botY + 13, 4.2, pal.gold, ink);
  fb.disk(cx + tilt + swx - 1.2, botY + 11.8, 1.3, pal.goldHi);
  fb.thick(cx + tilt + swx, botY + 17, cx + tilt + swx + 1, botY + 24, 2.2, 3.0, pal.robe2);
  // cracks (glowing in phase 1 / break)
  if (cr > 0.02) {
    const ccol = cr > 0.5 || enr ? pal.ember1 : pal.b0;
    const glowC = enr ? pal.ember2 : P.white;
    const crackPts = [[bx - 6 + tilt * 0.7, topY + 26, bx - 1 + tilt * 0.75, topY + 32, bx - 5 + tilt * 0.8, topY + 37, bx + 2 + tilt * 0.86, topY + 43, bx - 2 + tilt * 0.9, botY - 8],
      [bx + 9 + tilt * 0.65, topY + 24, bx + 6 + tilt * 0.72, topY + 30, bx + 11 + tilt * 0.8, topY + 34, bx + 7 + tilt * 0.86, topY + 40]];
    for (let k = 0; k < crackPts.length; k++) {
      if (k === 1 && cr < 0.5) continue;
      const cp = crackPts[k];
      for (let i = 0; i < cp.length - 2; i += 2) {
        fb.thick(cp[i], cp[i + 1], cp[i + 2], cp[i + 3], 1.6, 1.4, ink);
        if (cr > 0.25) fb.thick(cp[i], cp[i + 1], cp[i + 2], cp[i + 3], 0.8, 0.7, ccol, 230);
      }
    }
    if (cr > 0.6 && enr) for (let i = 0; i < 4; i++) fb.disk(bx - 2 + tilt * 0.8 + i * 1.6, topY + 30 + i * 4 + ((fi + i) % 3), 1.0, glowC, 220);
  }
  // ember glow inside bell mouth
  if (enr || p.glow > 0.6) {
    const g = Math.min(1, (p.glow - 0.3) * 1.4);
    fb.ell(cx + tilt, botY + 3, wBot / 2 - 8, 2.4, pal.ember0, 140 * Math.max(0.3, cr));
    fb.ell(cx + tilt, botY + 3, wBot / 2 - 12, 1.5, pal.ember1, 170 * Math.max(0.3, cr));
  }
  // ---- shimenawa rope + shide + torso ----
  const hxShift = (p.hunch || 0) * 10;
  const hipY = -74 + cy * 0.9, chY = -94 + cy * 0.9 + p.lean * 0.3, shX = cx + hxShift, shY = -92 + cy * 0.9 + p.lean * 0.3;
  // rope across bell shoulders
  fb.limbO(bx - 19 + tilt * 0.2, topY + 1, bx + 19 + tilt * 0.2, topY + 1, 5.2, 5.2, pal.rope1, ink);
  for (let i = 0; i < 8; i++) { const rx2 = bx - 16 + i * 4.6 + tilt * 0.2; fb.thick(rx2, topY - 1.2, rx2 + 2.4, topY + 3.2, 1.1, 1.1, pal.rope0, 230); }
  for (let i = 0; i < 3; i++) {
    const sxp = bx - 11 + i * 11 + tilt * 0.25, syp = topY + 3;
    fb.polyO([sxp - 2, syp, sxp + 2, syp, sxp + 2.4, syp + 4, sxp + 5.2, syp + 5, sxp + 0.6, syp + 8.4, sxp + 3.4, syp + 10, sxp - 2.2, syp + 13.4, sxp - 2.2, syp + 8.6, sxp - 4.4, syp + 7.4, sxp - 0.6, syp + 5.4, sxp - 2.6, syp + 3.6], pal.shide, ink);
    fb.thick(sxp + 0.2, syp + 6, sxp + 1.6, syp + 9.4, 1.0, 1.0, pal.shide0, 230);
  }
  // torso: kimono bodice (leans forward with hunch)
  const body = [bx - 10, hipY + 2, bx - 12, hipY - 8, bx - 14 + hxShift * 0.35, shY + 2, bx - 8 + hxShift * 0.7, shY - 5, cx + p.lean * 0.4 + hxShift * 0.9, shY - 7, shX + 9, shY - 5, shX + 13, shY + 2, cx + 11, hipY - 8, cx + 10, hipY + 2, cx, hipY + 6];
  fb.polyO(body, pal.robe1, ink);
  // shade + highlights
  fb.poly([bx - 10, hipY + 2, bx - 12, hipY - 8, bx - 14 + hxShift * 0.35, shY + 2, bx - 8 + hxShift * 0.7, shY - 5, bx - 6 + hxShift * 0.4, shY + 2, bx - 6, hipY + 2], pal.robe0);
  fb.poly([shX + 5, shY - 4, shX + 11, shY + 2, cx + 9, hipY - 8, cx + 6, hipY - 4, shX + 6, shY + 2, shX + 2, shY - 2], pal.robe2);
  // white inner collar V
  fb.polyO([shX - 4, shY - 6, shX + 4, shY - 6, shX + 1, shY + 8, shX - 1, shY + 8], pal.collar1, ink);
  fb.thick(shX - 3.4, shY - 5, shX, shY + 5, 1.2, 1.1, pal.gold);
  fb.thick(shX + 3.4, shY - 5, shX, shY + 5, 1.2, 1.1, pal.gold);
  // obi sash: big gold + oxblood bow
  fb.polyO([cx - 11, hipY - 8, cx + 11, hipY - 8, cx + 10, hipY + 1, cx - 10, hipY + 1], pal.gold, ink);
  fb.rect(cx - 9, hipY - 7, cx + 9, hipY - 5.2, pal.goldHi);
  fb.rect(cx - 9.4, hipY - 2.6, cx + 9.4, hipY - 1.2, pal.gold0);
  fb.diskO(cx, hipY - 3.4, 3.2, pal.robe2, ink); fb.disk(cx - 0.9, hipY - 4.2, 1.2, pal.robeHi);
  // bow loops at the waist sides
  fb.polyO([cx - 3, hipY - 3, cx - 14, hipY - 9, cx - 16, hipY - 2, cx - 9, hipY + 2], pal.robe2, ink);
  fb.poly([cx - 4.4, hipY - 3.4, cx - 13, hipY - 8, cx - 14.4, hipY - 3.4, cx - 9, hipY - 0.8], pal.robeHi);
  fb.polyO([cx + 3, hipY - 3, cx + 14, hipY - 9, cx + 16, hipY - 2, cx + 9, hipY + 2], pal.robe1, ink);
  fb.poly([cx + 4.4, hipY - 3.4, cx + 13, hipY - 8, cx + 14.4, hipY - 3.4, cx + 9, hipY - 0.8], pal.robe2);
  // sash tails hanging
  for (const s of [-1, 1]) {
    const rp = new Float32Array(12), rw = [2.4, 2.8, 2.4, 1.8, 1.2, 0.7];
    huPts(cx + s * 7, hipY, cx + s * (11 + Math.sin(fi * 0.2 + s) * 1.5), hipY + 12, cx + s * (10 + Math.sin(fi * 0.2 + 1 + s) * 2.5) + p.sway * 0.6, hipY + 25, rw, rp, 0);
    huRibbon(fb, rp, rw, s < 0 ? pal.robe2 : pal.robe1, ink, pal.robe0, -1, pal.robeHi, 1, 0.1, 0.5);
  }
  // ---- arms with kimono sleeves ----
  for (const s of [-1, 1]) {
    const sx2 = shX + s * 12, sy2 = shY + 1;
    const hx2 = sx2 + (s < 0 ? p.armLx : p.armRx), hy2 = sy2 + (s < 0 ? p.armLy : p.armRy);
    drawWidArm(fb, sx2, sy2, hx2, hy2, s, pal, ink, fi);
  }
  // ---- head + hair ----
  const hx = shX + p.lean * 0.5 + p.headX, hy = shY - 15 + p.headY;
  widHead(fb, p, hx, hy, pal, ink, fi, enr);
  // ---- floating bells (front) ----
  if (fanOn) {
    for (let bi = 0; bi < 3; bi++) {
      const bp = bellPos(bi);
      fb.line(cx + 4, -86 + cy * 0.7, bp[0], bp[1], pal.rope1, 165);
    }
    for (let bi = 0; bi < 3; bi++) {
      const bp = bellPos(bi);
      widFloatingBell(fb, bp[0], bp[1], 6.2 + (bi === 1 ? 1.4 : 0), orbitA + bi, pal, ink);
    }
  } else {
    for (const bi of [1, 0, 2]) {
      const a = orbitA + (p.orbA || 0) + bi * 2.094;
      if (Math.sin(a) >= 0.2) { const bp = bellPos(bi); widFloatingBell(fb, bp[0], bp[1], 5.6 + (bi === 1 ? 1.2 : 0), a, pal, ink); }
    }
  }
  // ---- attack fx: slash ribbon arcs (front) ----
  if (p.sfx === 1) {
    const ox = cx + 22, oy = -52 + cy, R = 38 + p.sfxR * 12, a0 = -1.7, a1 = -1.7 + 2.5 * Math.min(1, p.sfxR + 0.2);
    fb.crescent(ox, oy, R + 6, R - 8, a0, a1, pal.slashCore, pal.slashMid, pal.slashOut);
    fb.crescent(ox - 8, oy + 4, R - 4, R - 13, a0 + 0.3, a1 - 0.2, pal.slashCore, pal.tip, pal.slashOut);
  }
  if (p.sfx === 3) {
    const ox = cx + p.x * 0.2, oy = -52 + cy;
    for (let i = 0; i < 3; i++) fb.crescent(ox + 12, oy, 34 + i * 7, 26 + i * 7, -0.9 + i * 0.12, 0.9 - i * 0.12, P.white, pal.slashMid, pal.slashOut);
  }
  if (p.sfx === 4) {
    // barrage flare at hands
    const hxr = shX + 12 + p.armRx, hyr = shY + 1 + p.armRy;
    fb.glint(hxr + 3, hyr - 1, 5 + p.sfxR * 4, pal.goldHi, pal.ember1);
    fb.glint(cx - 4, shY + 2 + p.armLy, 4 + p.sfxR * 3, pal.goldHi, pal.ember1);
    fb.disk(hxr + 2, hyr, 4 + p.sfxR * 2, pal.ember1, 170);
  }
  // drifting embers
  if (p.glow > 0.3) {
    const n = enr ? 8 : 5, g = Math.min(1, p.glow);
    for (let i = 0; i < n; i++) {
      const a = fi * 0.12 + i * (6.283 / n), rr = 36 + (i % 3) * 9;
      const px = cx + Math.cos(a) * rr, py = -60 + cy + Math.sin(a) * rr * 0.62 - g * 4;
      fb.disk(px, py, 1.3 + (i % 2) * 0.7, i % 2 ? pal.ember1 : pal.mote, 200);
      fb.disk(px, py, 2.8 + g * 1.2, i % 2 ? pal.ember0 : pal.mote, 45);
    }
  }
  if (p.stars > 0.5) ykStars(fb, hx, hy - 27, 4, p.clock, pal.gold, P.white);
  fb.polish({ cool: '#c8d4ff', warm: '#ffd27a', ink: '#1a0f1e', coolK: 0.46, warmK: 0.32 });
  if (p.dissolve > 0) {
    fb.erode(p.dissolve, 61);
    for (let i = 0; i < 16; i++) {
      const a = i * 0.48 + 0.2, rad = 16 + p.dissolve * 34 + (i % 3) * 6;
      const px = cx + Math.cos(a) * rad, py = -56 + cy + Math.sin(a) * rad * 0.85 - p.dissolve * 14;
      if (i % 3 === 0) { fb.disk(px, py, 2.2, pal.ember1, 235); fb.disk(px, py, 3.8, pal.ember0, 60); }
      else if (i % 3 === 1) fb.poly([px - 3, py - 2, px + 3, py - 3, px + 4, py + 2, px - 2, py + 3], pal.shide, 235);
      else fb.poly([px, py - 3, px + 3, py, px, py + 3, px - 3, py], pal.b3, 235);
    }
  }
}

function drawWidArm(fb, sx, sy, hx, hy, side, pal, ink, fi) {
  const dx = hx - sx, dy = hy - sy, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
  // hanging furisode sleeve pouch
  const drop = 13.5;
  const pouch = [
    sx - nx * 3.2, sy - ny * 3.2, (sx + hx) / 2 - nx * 5.2 - 1, (sy + hy) / 2 - ny * 5.2 + 4,
    hx - nx * 6.2 - ux * 1, hy - ny * 6.2 - uy * 1 + drop, hx - nx * 1 - ux * 5, hy - ny * 1 - uy * 5 + drop * 0.7,
    hx + nx * 3.4 - ux * 3, hy + ny * 3.4 - uy * 3 + 2, (sx + hx) / 2 + nx * 3.6, (sy + hy) / 2 + ny * 3.6 + 1, sx + nx * 3, sy + ny * 3,
  ];
  fb.polyO(pouch, pal.robe1, ink);
  fb.poly([sx - nx * 3, sy - ny * 3, (sx + hx) / 2 - nx * 5, (sy + hy) / 2 - ny * 5 + 4, hx - nx * 5.6 - ux * 1, hy - ny * 5.6 - uy + drop - 1, hx - nx * 3.2 - ux * 2, hy - ny * 3.2 - uy * 2 + drop * 0.7, (sx + hx) / 2 - nx * 1.6, (sy + hy) / 2 - ny * 1.6 + 2], pal.robe0);
  fb.thick(hx - nx * 5.6 - ux * 1.4, hy - ny * 5.6 - uy * 1.4 + drop - 2.2, hx - nx * 2.2 - ux * 4.4, hy - ny * 2.2 - uy * 4.4 + drop * 0.72, 1.8, 1.8, pal.gold);
  fb.thick((sx + hx) / 2 - nx * 4.2, (sy + hy) / 2 - ny * 4.2 + 5, hx - nx * 5.0 - ux * 1.2, hy - ny * 5.0 - uy * 1.2 + drop - 4.4, 1.4, 1.4, pal.robe2);
  // sleeve tube
  fb.limbO(sx, sy, hx, hy, 6.4, 8.8, pal.robe2, ink);
  fb.thick(sx + nx * 1.8, sy + ny * 1.8, hx + nx * 2.4, hy + ny * 2.4, 1.5, 1.5, pal.robeHi, 220);
  // gold cuff
  fb.thick(hx - nx * 3.4 - ux * 1.6, hy - ny * 3.4 - uy * 1.6, hx + nx * 3.4 - ux * 1.6, hy + ny * 3.4 - uy * 1.6, 2.0, 2.0, pal.gold);
  // white inner cuff + pale hand
  fb.thick(hx - nx * 2.6 - ux * 0.2, hy - ny * 2.6 - uy * 0.2, hx + nx * 2.6 - ux * 0.2, hy + ny * 2.6 - uy * 0.2, 1.8, 1.8, pal.collar1);
  fb.diskO(hx, hy, 2.9, pal.mask0, ink);
  fb.disk(hx - 0.7, hy - 0.8, 1.3, pal.mask1);
}

function widHead(fb, p, hx, hy, pal, ink, fi, enr) {
  const sway = Math.sin(fi * 0.16) * 1.6 + p.sway * 0.5;
  // long back hair (two great streams down either side)
  for (const s of [-1, 1]) {
    const hp = new Float32Array(24), hw = [5.4, 5.8, 5.2, 4.4, 3.4, 2.2, 1.2];
    huPts(hx + s * 5, hy - 2, hx + s * (15 + sway * 0.5), hy + 14, hx + s * (17 + sway + Math.sin(fi * 0.14 + s)) , hy + 44, hw, hp, 0);
    huRibbon(fb, hp, hw, s < 0 ? pal.hair1 : pal.hair0, ink, s < 0 ? pal.hair0 : '#0a0a24', -1, s < 0 ? pal.hair2 : pal.hair1, 1, 0.05, 0.45);
    // gold hair binding rings
    const bx2 = hx + s * 15.5, by2 = hy + 15;
    fb.thick(bx2 - 4.6, by2 - 1, bx2 + 4.6, by2 + 1, 2.0, 2.0, pal.gold);
    fb.thick(bx2 - 4.0, by2 - 1.8, bx2 + 2.0, by2 - 0.6, 0.9, 0.9, pal.goldHi);
  }
  // back hair mass
  fb.ellO(hx, hy - 2, 10.4, 9.8, pal.hair1, ink);
  fb.ell(hx - 2.6, hy + 2.6, 6.8, 6.0, pal.hair0);
  // neck
  fb.polyO([hx - 2.4, hy + 5, hx + 2.4, hy + 5, hx + 2.8, hy + 11, hx - 2.8, hy + 11], pal.mask0, ink);
  // face mask (pale)
  fb.ellO(hx, hy + 1.0, 7.2, 7.6, pal.mask1, ink);
  fb.ell(hx - 2.0, hy + 5.0, 4.6, 3.2, pal.mask0);
  fb.ell(hx, hy + 4.4, 4.6, 2.4, pal.mask1);
  fb.ell(hx + 0.6, hy - 1.6, 4.6, 2.8, pal.mask2);
  // forehead mark (gold crescent + red dot)
  fb.diskO(hx, hy - 3.8, 1.7, enr ? pal.ember1 : pal.mark, ink);
  fb.disk(hx - 0.8, hy - 4.2, 0.9, P.white);
  // lips (small red)
  fb.polyO([hx - 1.8, hy + 5.0, hx, hy + 4.4, hx + 1.8, hy + 5.0, hx, hy + 6.4], pal.lip, ink);
  // eyes
  if (p.blink > 0.5) {
    for (const s of [-1, 1]) fb.thick(hx + s * 3.4 - 2.2, hy - 0.2, hx + s * 3.4 + 2.2, hy - 0.2, 1.4, 1.4, ink);
  } else {
    for (const s of [-1, 1]) {
      const ex = hx + s * 3.6, ey = hy - 0.4, op = p.jaw > 0.5 ? 1.35 : p.jaw > 0.2 ? 1.15 : 1;
      fb.disk(ex, ey, 3.8 + p.glow * 1.2, pal.eye, 45);
      fb.polyO([ex - 2.6, ey + 0.2, ex, ey - 2.4 * op, ex + 2.6, ey + 0.2, ex + 1.4, ey + 1.8 * op, ex - 1.4, ey + 1.8 * op], pal.eye, ink);
      fb.thick(ex, ey - 1.5 * op, ex, ey + 1.4 * op, 1.3, 1.3, pal.pupil);
      fb.disk(ex - 0.8, ey - 0.6, 0.8, P.white);
      // lash
      fb.thick(ex - 2.8, ey - 2.0 * op, ex + 2.8, ey - 2.2 * op, 1.4, 1.3, ink);
    }
  }
  // spider eyes: two small extra brow dots
  for (const s of [-1, 1]) { fb.diskO(hx + s * 5.2, hy - 3.6, 1.1, enr ? pal.ember1 : pal.eye, ink); fb.disk(hx + s * 5.2, hy - 3.6, 0.5, ink); }
  // brows thin
  fb.thick(hx - 6.2, hy - 3.4, hx - 1.4, hy - 4.0, 1.0, 1.0, pal.hair0);
  fb.thick(hx + 1.4, hy - 4.0, hx + 6.2, hy - 3.4, 1.0, 1.0, pal.hair0);
  if (p.jaw > 0.15) { fb.ell(hx, hy + 5.6, 1.8, 1.0 + p.jaw * 1.2, '#3a0c1c'); }
  // hime-cut bangs
  const bangs = [hx - 7.6, hy - 0.4, hx - 7.8, hy - 5.0, hx - 4.4, hy - 8.6, hx + 4.4, hy - 8.6, hx + 7.8, hy - 5.0, hx + 7.6, hy - 0.4, hx + 5.6, hy - 1.6, hx + 4.4, hy - 3.6, hx + 2.6, hy - 1.8, hx + 0.6, hy - 4.4, hx - 1.2, hy - 1.8, hx - 3.2, hy - 3.6, hx - 5.0, hy - 1.4];
  fb.polyO(bangs, pal.hair2, ink);
  fb.poly([hx - 1.2, hy - 4.8, hx + 0.6, hy - 1.8, hx + 1.2, hy - 5.0, hx + 0.2, hy - 7.6], pal.hair1);
  fb.poly([hx + 2.6, hy - 1.8, hx + 4.4, hy - 3.6, hx + 4.8, hy - 5.4, hx + 3.4, hy - 2.8], pal.hair0);
  fb.thick(hx - 4.6, hy - 6.4, hx - 1.8, hy - 7.4, 1.4, 1.6, pal.hairHi);
  fb.thick(hx + 2.0, hy - 7.4, hx + 4.6, hy - 6.2, 1.4, 1.6, pal.hairHi);
  // side locks (straight hime locks with gold rings)
  for (const s of [-1, 1]) {
    const lk = new Float32Array(15), lw = [1.8, 2.2, 2.1, 1.8, 1.3, 0.9];
    huPts(hx + s * 7.2, hy - 1.6, hx + s * 8.6, hy + 8, hx + s * 7.8 + sway * 0.4, hy + 19, lw, lk, 0);
    huRibbon(fb, lk, lw, pal.hair2, ink, pal.hair0, s, pal.hairHi, s, 0, 0.4);
    fb.thick(hx + s * 7.6, hy + 12.6, hx + s * 9.0, hy + 12.8, 1.8, 1.8, pal.gold);
  }
  // crown: kanzashi hairpin with bells + torii crest
  fb.limbO(hx - 9.4, hy - 8.2, hx + 9.4, hy - 9.6, 2.4, 2.4, pal.gold, ink);
  fb.thick(hx - 7.4, hy - 9.0, hx + 6.4, hy - 10.0, 0.9, 0.9, pal.goldHi);
  for (const s of [-1, 0, 1]) {
    const bx2 = hx + s * 7.4, by2 = hy - 8.4 + (s > 0 ? 0.5 : 0) - (s === 0 ? 1.8 : 0);
    fb.diskO(bx2, by2, s === 0 ? 3.0 : 2.4, enr ? pal.ember1 : pal.robe2, ink);
    fb.disk(bx2 - 0.8, by2 - 0.9, s === 0 ? 1.1 : 0.8, pal.goldHi);
    fb.thick(bx2 - 0.6, by2 + (s === 0 ? 3.0 : 2.4), bx2 - 0.8 + s * 0.6, by2 + (s === 0 ? 8.0 : 6.2), 1.3, 1.7, pal.gold);
  }
  // dangling bell tassels
  fb.diskO(hx - 10.6, hy - 4.0, 2.0, pal.gold, ink); fb.disk(hx - 11.2, hy - 4.6, 0.7, pal.goldHi);
  fb.diskO(hx + 10.6, hy - 4.6, 2.0, pal.gold, ink); fb.disk(hx + 10.0, hy - 5.2, 0.7, pal.goldHi);
  // hannya horns (small) to mark her as a maiden-demon
  for (const s of [-1, 1]) {
    fb.polyO([hx + s * 5.2, hy - 7.4, hx + s * 8.2, hy - 14.6, hx + s * 9.4, hy - 7.8], pal.mask1, ink);
    fb.poly([hx + s * 6.2, hy - 7.8, hx + s * 8.2, hy - 12.6, hx + s * 8.6, hy - 8.0], pal.mask2);
  }
}

ACTORS.bell_widow = {
  cw: 260, ch: 236, ox: 130, oy: 190, bossStates: true,
  base: WID_BASE,
  clips: compileActor({ base: WID_BASE, clips: WID_CLIPS }),
  draw(fb, p, pose, view, face) { drawWidow(fb, p, view, pose); },
  variantKey(pose) { return ((pose.enraged || pose.phase) ? 1 : 0) + '' + (pose.moveId | 0); },
  pickClip(clipName, pose) {
    const m = pose.moveId | 0;
    if (clipName === 'tell') { if (m === 1) return ACTORS.bell_widow.clips.tell_1; if (m === 4) return ACTORS.bell_widow.clips.tell_4; if (m === 2) return ACTORS.bell_widow.clips.tell_2; if (m === 3) return ACTORS.bell_widow.clips.tell_3; return null; }
    if (clipName === 'strike') { if (m === 1) return ACTORS.bell_widow.clips.strike_1; if (m === 2) return ACTORS.bell_widow.clips.strike_2; if (m === 3) return ACTORS.bell_widow.clips.strike_3; if (m === 4) return ACTORS.bell_widow.clips.strike_4; return null; }
    return null;
  },
};
