// ===========================================================================
// HINA — shrine keeper (sakura / ink forms).  ~50 px tall, long silver ponytail.
// ===========================================================================
const HINA_PAL_S = {
  hair0: '#6a78b4', hair1: '#b4bff0', hair2: '#eef0ff', hairHi: '#ffffff', hairWarm: '#ffe6d0',
  haori0: '#620f1f', haori1: '#b32735', haori2: '#e2464a', haoriHi: '#ff9a80',
  sleeve: '#c8303b', sleeveShade: '#8d1a28', sleeveBack: '#6a1220', sleeveHi: '#ff7466', sleevePale: '#ffb0a0',
  collar0: '#a6b3ca', collar1: '#f5f0e6', collar2: '#ffffff',
  hakama0: '#0d1736', hakama1: '#1b2e64', hakama2: '#2e4c98', hakama3: '#547cc8', hakamaDeep: '#070c1e', hem: '#f6c453',
  obi: '#e2a23a', obi0: '#8a5518', obiHi: '#ffe08a',
  gold: '#f6c453', goldHi: '#ffe9a8',
  ribbon: '#d63a3f', ribbon0: '#7c1826', ribbonHi: '#ff8a78',
  skin0: '#c9806c', skin1: '#f7c6aa', skin2: '#ffe6d2', skin3: '#fff3e8',
  iris0: '#1a1658', iris: '#3b2fa8', irisHi: '#8d7cff', pupil: '#120e30', lash: '#1c1630', brow: '#6c7ba4', eyeWhite: '#f7f7ff',
  mouth: '#a8524e', mouthIn: '#5a1c2a', tongue: '#e8606a',
  tabi: '#ded6c8', tabi0: '#a7b3c6', sandal: '#5a3a26', sole: '#2e211c', strap: '#d63a3f',
  hilt: '#4c1220', hiltShade: '#2c0a14', hilt2: '#f6c453', guard: '#f6c453', guardHi: '#ffe9a8',
  blade0: '#6992b0', blade1: '#b4d3e6', blade2: '#ffffff', bladeGlow: null,
  slashCore: '#ffffff', slashMid: '#f5b0c3', slashOut: '#ff8fa8',
  mote: '#ffd0dc', moteCore: '#ffffff', guardCol: '#f6c453', orn: '#f5b0c3', ornHi: '#ffe3ea',
};
const HINA_PAL_I = {
  hair0: '#5c66ac', hair1: '#acb2f0', hair2: '#f0f0ff', hairHi: '#ffffff', hairWarm: '#e6dcff',
  haori0: '#1e165c', haori1: '#3a2cb0', haori2: '#5c4ae6', haoriHi: '#a493ff',
  sleeve: '#4a3acc', sleeveShade: '#2a2090', sleeveBack: '#211a78', sleeveHi: '#9180ff', sleevePale: '#c8bcff',
  collar0: '#8a9dc4', collar1: '#e2ecf7', collar2: '#f6fcff',
  hakama0: '#0a1234', hakama1: '#14225e', hakama2: '#20388c', hakama3: '#3e68c2', hakamaDeep: '#060a1e', hem: '#7fe0b8',
  obi: '#35a888', obi0: '#165848', obiHi: '#b6ffe2',
  gold: '#4bbd8c', goldHi: '#d6ffe9',
  ribbon: '#7fe0b8', ribbon0: '#1c6e5e', ribbonHi: '#d6ffe9',
  skin0: '#c9806c', skin1: '#f7c6aa', skin2: '#ffe6d2', skin3: '#fff3e8',
  iris0: '#0c3a36', iris: '#1f8a74', irisHi: '#8ff2d4', pupil: '#0a1f24', lash: '#141a38', brow: '#7c88b6', eyeWhite: '#f2fbff',
  mouth: '#a8524e', mouthIn: '#5a1c2a', tongue: '#e8606a',
  tabi: '#d6deea', tabi0: '#93a3c4', sandal: '#3a2c44', sole: '#1c1928', strap: '#4bbd8c',
  hilt: '#1c1750', hiltShade: '#0e0c2c', hilt2: '#7fe0b8', guard: '#4bbd8c', guardHi: '#d6ffe9',
  blade0: '#247a70', blade1: '#9ef0da', blade2: '#ffffff', bladeGlow: '#1e5e5a',
  slashCore: '#ffffff', slashMid: '#7fe0b8', slashOut: '#3fd0b0',
  mote: '#7fe0b8', moteCore: '#ffffff', guardCol: '#7fe0b8', orn: '#7fe0b8', ornHi: '#d6ffe9',
};

const HINA_BASE = {
  x: 0, lift: 0, hipX: 0, crouch: 1, lean: 0, chestUp: 0, headX: 0, headY: 0,
  flx: 1, fly: 0, blx: -1, bly: 0,
  ahx: 4.5, ahy: 11.5, bhx: 0, bhy: 12.5, sw: 150, bladeL: 24, bwide: 1,
  hairX: -15, hairY: 12, lockX: -1.2, lockY: 12.5, capeX: -2.5, capeY: 0, ribX: -4, ribY: 2,
  smear: 0, sa0: 0, sa1: 0, smrX: 3, smrY: 0, smrR: 34, smrW: 8,
  glow: 0, glint: 0, guardFx: 0, castFx: 0, face: 0, blink: 0, bld: 1, offFront: 0, ghost: 0, dissolve: 0,
  F: { ahx: 7.5, ahy: 11.5, sw: 80, bhx: -1, bhy: 12.5, flx: 0, blx: 0, sa0: 0, sa1: 0, smrR: 34, smrX: 0, smrY: 2 },
  B: { ahx: 6.5, ahy: 12, sw: 78, bhx: -1.5, bhy: 12.5, flx: 0, blx: 0, sa0: 0, sa1: 0, smrR: 34, smrX: 0, smrY: 2 },
};

// ---------- reusable side-view F/B override sets ----------------
// Attack facing camera (F): arcs sweep across the front, lower half.
// Attack facing away (B): arcs sweep across/above, upper half.

const HINA_CLIPS = {
  idle: {
    loop: true, cycle: 2.4, fps: 15,
    keys: [
      K(0.0, { chestUp: 0, headY: 0, ahy: 11.5, ahx: 4.5, sw: 150, hairX: -15, hairY: 12, capeX: -2.5, ribX: -4, lean: 0, blink: 0 }),
      K(0.22, { chestUp: -0.8, headY: -0.3, ahy: 10.8, ahx: 4.9, sw: 147, hairX: -16.8, hairY: 11.0, capeX: -3.6, ribX: -5.2, lockX: -1.8 }),
      K(0.42, { blink: 0 }),
      K(0.455, { blink: 1 }),
      K(0.50, { blink: 0 }),
      K(0.72, { chestUp: 0.3, headY: 0.25, ahy: 12.2, ahx: 4.2, sw: 152, hairX: -13.8, hairY: 13.2, capeX: -1.6, ribX: -3.0, lockX: -0.8 }),
      K(1.0, { chestUp: 0, headY: 0, ahy: 11.5, ahx: 4.5, sw: 150, hairX: -15, hairY: 12, capeX: -2.5, ribX: -4, lockX: -1.2 }),
    ],
  },

  run: {
    loop: true, cycle: 0.40, fps: 30,
    keys: [
      K(0.0, {
        flx: 8, fly: 0, blx: -7, bly: -2, lift: 0, lean: 5, crouch: 2, chestUp: 0, headX: 1.2, headY: 0.3,
        ahx: -7.5, ahy: 7, sw: 166, bhx: 9, bhy: 3, offFront: 1, hairX: -23, hairY: 5, capeX: -10, capeY: -2, ribX: -12, ribY: -3,
        lockX: -6, lockY: 10, face: 0,
        F: { flx: 5, fly: 0, blx: -2, bly: -5.5, ahx: -3, ahy: 8, sw: 160, bhx: 5, bhy: 4 },
        B: { flx: 5, fly: 0, blx: -2, bly: -5.5, ahx: -4, ahy: 8, sw: 140, bhx: 5, bhy: 4 },
      }),
      K(0.25, {
        flx: 1, fly: 0, blx: 1, bly: -6.5, lift: -1.4, lean: 5, ahx: -2, ahy: 9.5, sw: 158, bhx: 6, bhy: 6,
        hairX: -21, hairY: 8.5, capeX: -7, capeY: 0.5, ribX: -9, ribY: 0, lockX: -4, lockY: 11, headY: 0,
        F: { flx: 1, fly: -5, blx: -2, bly: 0, ahx: -3, ahy: 9, sw: 152, bhx: 4, bhy: 7 },
        B: { flx: 1, fly: -5, blx: -2, bly: 0, ahx: -3, ahy: 9, sw: 132, bhx: 4, bhy: 7 },
      }),
      K(0.5, {
        flx: -7, fly: -2, blx: 8, bly: 0, lift: 0, lean: 5, ahx: -8, ahy: 7, sw: 170, bhx: 8, bhy: 4,
        hairX: -23.5, hairY: 4.5, capeX: -10.5, capeY: -2, ribX: -12.5, ribY: -3,
        F: { flx: -2, fly: -5.5, blx: 5, bly: 0, ahx: -4, ahy: 8, sw: 162, bhx: 5, bhy: 5 },
        B: { flx: -2, fly: -5.5, blx: 5, bly: 0, ahx: -4, ahy: 8, sw: 144, bhx: 5, bhy: 5 },
      }),
      K(0.75, {
        flx: 1, fly: -6.5, blx: 1, bly: 0, lift: -1.4, lean: 5, ahx: -2, ahy: 9.5, sw: 158, bhx: 6, bhy: 6,
        hairX: -21, hairY: 8.5, capeX: -7, capeY: 0.5, ribX: -9, ribY: 0, lockX: -4, lockY: 11, headY: 0,
        F: { flx: 2, fly: 0, blx: -2, bly: -5, ahx: -3, ahy: 9, sw: 150, bhx: 4, bhy: 7 },
        B: { flx: 2, fly: 0, blx: -2, bly: -5, ahx: -3, ahy: 9, sw: 130, bhx: 4, bhy: 7 },
      }),
      K(1.0, {
        flx: 8, fly: 0, blx: -7, bly: -2, lift: 0, lean: 5, crouch: 2, chestUp: 0, headX: 1.2, headY: 0.3,
        ahx: -7.5, ahy: 7, sw: 166, bhx: 9, bhy: 3, hairX: -23, hairY: 5, capeX: -10, capeY: -2, ribX: -12, ribY: -3,
        lockX: -6, lockY: 10,
        F: { flx: 5, fly: 0, blx: -2, bly: -5.5, ahx: -3, ahy: 8, sw: 160, bhx: 5, bhy: 4 },
        B: { flx: 5, fly: 0, blx: -2, bly: -5.5, ahx: -4, ahy: 8, sw: 140, bhx: 5, bhy: 4 },
      }),
    ],
  },

  // ---- LIGHT 1: iaido draw-cut, horizontal, 10 frames (dur .16) ----
  light1: {
    dur: 0.16,
    keys: [
      K(0, { x: 0, crouch: 1, lean: -1, ahx: 1, ahy: 5, sw: 172, bhx: 2.5, bhy: 6, offFront: 1, flx: 1, blx: -1, hairX: -15, hairY: 12, capeX: -2.5, face: 0, smear: 0, bwide: 1, bld: 1 },
        null,),
      K(2, { x: -2, crouch: 3, lean: -4, hipX: -1, headX: -1, ahx: -6, ahy: 3, sw: -148, bhx: 6, bhy: 4, hairX: -11, hairY: 10, capeX: -1, face: 1, flx: 1, blx: -1,
        F: { ahx: 8, ahy: -1, sw: -34, bhx: -3, bhy: 6, smear: 0 }, B: { ahx: 8, ahy: 0, sw: -28, bhx: -3, bhy: 6, smear: 0 } }, 'out'),
      K(3, { x: 2, crouch: 3, lean: 4, ahx: 6, ahy: 1, sw: -35, bhx: -5, bhy: 7, smear: 1, sa0: -128, sa1: -6, smrR: 34, hairX: -19, hairY: 8, capeX: -5, flx: 3, blx: -3, bwide: 1.3,
        F: { ahx: 2, ahy: 0, sw: 30, smear: 1, sa0: -25, sa1: 138, smrX: 0, smrY: 4, smrR: 35 }, B: { ahx: 2, ahy: -2, sw: 30, smear: 1, sa0: -20, sa1: -150, smrX: 0, smrY: -2, smrR: 34 } }, 'lin'),
      K(4, { x: 6, crouch: 3, lean: 5, hipX: 1, ahx: 12, ahy: 2, sw: 8, bhx: -8, bhy: 8, offFront: 0, hairX: -22, hairY: 7, capeX: -7, flx: 6, blx: -4, headX: 1, bwide: 1,
        F: { ahx: -8, ahy: 4, sw: 168, bhx: 4, bhy: 5, smear: 0 }, B: { ahx: -8, ahy: -3, sw: 190, bhx: 4, bhy: 4, smear: 0 } }, 'lin'),
      K(6, { x: 7, crouch: 4, lean: 6, ahx: 13, ahy: 5, sw: 34, bhx: -8, bhy: 9, hairX: -19, hairY: 9, capeX: -5, flx: 6, blx: -4, headX: 1.5,
        F: { ahx: -9, ahy: 6, sw: 178, bhx: 4, bhy: 5 }, B: { ahx: -9, ahy: -1, sw: 200, bhx: 4, bhy: 4 } }),
      K(8, { x: 4, crouch: 2, lean: 2, ahx: 9, ahy: 8, sw: 70, bhx: -4, bhy: 11, hairX: -15, hairY: 11, capeX: -2, face: 0, flx: 4, blx: -3,
        F: { ahx: -3, ahy: 9, sw: 120, bhx: 0, bhy: 11 }, B: { ahx: -3, ahy: 6, sw: 150, bhx: 0, bhy: 11 } }),
      K(10, { x: 0, crouch: 1, lean: 0, ahx: 3, ahy: 10, sw: 140, bhx: 0, bhy: 12, hairX: -15, hairY: 12, capeX: -2.5, face: 0, flx: 1, blx: -1, offFront: 0, smrX: 3, smrY: 0,
        F: { ahx: 6, ahy: 12, sw: 104, bhx: -1, bhy: 12.5, smrY: 2 }, B: { ahx: 6.5, ahy: 12, sw: 78, bhx: -1.5, bhy: 12.5, smrY: 2 } }),
    ],
  },

  // ---- LIGHT 2: rising backhand cut, 10 frames (dur .17) ----
  light2: {
    dur: 0.17,
    keys: [
      K(0, { x: 5, crouch: 3, lean: 4, ahx: 11, ahy: 7, sw: 48, bhx: -6, bhy: 9, flx: 5, blx: -4, hairX: -17, hairY: 9, capeX: -4, face: 1, bwide: 1, smear: 0, offFront: 0, hipX: 1, headX: 1,
        F: { ahx: -7, ahy: 7, sw: 160, bhx: 3, bhy: 6, smear: 0 }, B: { ahx: -6, ahy: 5, sw: 180, bhx: 3, bhy: 5, smear: 0 } }),
      K(2, { x: 3, crouch: 5, lean: 2, ahx: 6, ahy: 10, sw: 78, bhx: -2, bhy: 8, headX: 0, hairX: -14, hairY: 10, flx: 4, blx: -3, bwide: 1,
        F: { ahx: -6, ahy: 8, sw: 138, bhx: 2, bhy: 7 }, B: { ahx: -5, ahy: 6, sw: 162, bhx: 2, bhy: 6 } }, 'out'),
      K(3, { x: 4, crouch: 4, lean: 5, ahx: 9, ahy: 4, sw: 10, bhx: -4, bhy: 7, smear: 1, sa0: 116, sa1: 6, smrR: 34, hairX: -18, hairY: 8, flx: 6, blx: -4, bwide: 1.3,
        F: { ahx: -2, ahy: 7, sw: 170, smear: 1, sa0: 128, sa1: 8, smrR: 36, smrX: 0, smrY: 4 }, B: { ahx: -1, ahy: -2, sw: 196, smear: 1, sa0: 42, sa1: -74, smrR: 34, smrX: 0, smrY: 2 } }, 'lin'),
      K(4, { x: 6, crouch: 3, lean: 5, hipX: 1, ahx: 16, ahy: 2, sw: 20, bhx: -7, bhy: 9, flx: 7, blx: -4, hairX: -21, hairY: 7, capeX: -7, headX: 1, bwide: 1,
        F: { ahx: 7, ahy: -2, sw: -38, bhx: -4, bhy: 6, smear: 0 }, B: { ahx: 6, ahy: -4, sw: -46, bhx: -4, bhy: 5, smear: 0 } }, 'lin'),
      K(6, { x: 7, crouch: 3, lean: 3, ahx: 17, ahy: -2, sw: 8, bhx: -7, bhy: 9, hairX: -18, hairY: 8, capeX: -5, headX: 1,
        F: { ahx: 8, ahy: -4, sw: -44, bhx: -4, bhy: 6 }, B: { ahx: 7, ahy: -6, sw: -52, bhx: -4, bhy: 5 } }),
      K(8, { x: 4, crouch: 2, lean: 1, ahx: 10, ahy: 5, sw: 60, bhx: -3, bhy: 11, flx: 4, blx: -3, hairX: -16, hairY: 11, capeX: -3, face: 0,
        F: { ahx: 6, ahy: 4, sw: 20, bhx: -1, bhy: 11 }, B: { ahx: 6, ahy: 2, sw: 40, bhx: -1, bhy: 11 } }),
      K(10, { x: 0, crouch: 1, lean: 0, ahx: 3, ahy: 10, sw: 140, bhx: 0, bhy: 12, hairX: -15, hairY: 12, capeX: -2.5, flx: 1, blx: -1,
        F: { ahx: 6, ahy: 12, sw: 104, bhx: -1, bhy: 12.5 }, B: { ahx: 6.5, ahy: 12, sw: 78, bhx: -1.5, bhy: 12.5 } }),
    ],
  },

  // ---- LIGHT 3: overhead two-hand finisher, 16 frames (dur .26) ----
  light3: {
    dur: 0.26,
    keys: [
      K(0, { x: 2, crouch: 2, lean: 1, ahx: 4, ahy: 10, sw: 120, bhx: 1, bhy: 11, flx: 3, blx: -2, offFront: 1, hairX: -15, hairY: 11, capeX: -3, face: 0, bwide: 1, smear: 0, hipX: 0, headX: 0, lift: 0,
        F: { ahx: 7, ahy: 8, sw: 60, bhx: -2, bhy: 10, smear: 0 }, B: { ahx: 5, ahy: 6, sw: 110, bhx: -2, bhy: 10, smear: 0 } }),
      K(3, { x: -2, crouch: 4, lean: -4, hipX: -1, ahx: -3, ahy: -15, sw: -115, bhx: 7, bhy: -11, face: 1, hairX: -10, hairY: 9, capeX: 0, flx: 2, blx: -3, headX: -1, chestUp: -1,
        F: { ahx: 2, ahy: -15, sw: -86, bhx: -2, bhy: -6 }, B: { ahx: 2, ahy: -16, sw: -94, bhx: -2, bhy: -6 } }, 'out'),
      K(5, { x: 3, crouch: 3, lean: 3, ahx: 9, ahy: -12, sw: -28, bhx: 6, bhy: -7, smear: 1, sa0: -118, sa1: 6, smrR: 36, flx: 6, blx: -3, bwide: 1.3, hairX: -18, hairY: 6, capeX: -5, offFront: 1, chestUp: 0,
        F: { ahx: 0, ahy: -16, sw: -80, bhx: 2, bhy: -6, smear: 1, sa0: -150, sa1: -20, smrX: 0, smrY: 3, smrR: 36, offFront: 1 }, B: { ahx: 0, ahy: -15, sw: -95, bhx: 2, bhy: -6, smear: 1, sa0: -28, sa1: -160, smrX: 0, smrY: -2, smrR: 36, offFront: 1 } }, 'lin'),
      K(6, { x: 6, crouch: 5, lean: 7, hipX: 1, ahx: 14, ahy: 5, sw: 52, bhx: -7, bhy: 6, offFront: 0, smear: 1, sa0: -45, sa1: 72, smrR: 34, flx: 9, blx: -5, hairX: -24, hairY: 8, capeX: -9, bwide: 1.3,
        F: { ahx: 2, ahy: 6, sw: 96, bhx: -5, bhy: 7, smear: 1, sa0: -150, sa1: 72, smrR: 36, offFront: 0 }, B: { ahx: 2, ahy: 5, sw: 70, bhx: -5, bhy: 7, smear: 1, sa0: -20, sa1: -166, smrR: 36, offFront: 0 } }, 'lin'),
      K(7, { x: 8, crouch: 6, lean: 7, ahx: 15, ahy: 8, sw: 70, bhx: -8, bhy: 8, flx: 10, blx: -5, hairX: -25, hairY: 9, capeX: -10, headX: 1, bwide: 1.15, smear: 0,
        F: { ahx: 3, ahy: 10, sw: 96, bhx: -6, bhy: 8, smear: 0 }, B: { ahx: 2, ahy: 9, sw: 78, bhx: -6, bhy: 8, smear: 0 } }, 'lin'),
      K(9, { x: 9, crouch: 7, lean: 8, ahx: 15, ahy: 10, sw: 86, bhx: -8, bhy: 9, flx: 10, blx: -5, hairX: -22, hairY: 10, capeX: -8, headX: 1.5,
        F: { ahx: 4, ahy: 11, sw: 104, bhx: -6, bhy: 9 }, B: { ahx: 3, ahy: 10, sw: 86, bhx: -6, bhy: 9 } }),
      K(12, { x: 5, crouch: 3, lean: 2, ahx: 10, ahy: 9, sw: 110, bhx: -4, bhy: 11, flx: 6, blx: -4, hairX: -17, hairY: 11, capeX: -4, face: 0, headX: 0,
        F: { ahx: 6, ahy: 10, sw: 100, bhx: -2, bhy: 11 }, B: { ahx: 5, ahy: 9, sw: 88, bhx: -2, bhy: 11 } }),
      K(16, { x: 0, crouch: 1, lean: 0, ahx: 4.5, ahy: 11.5, sw: 150, bhx: 0, bhy: 12.5, flx: 1, blx: -1, offFront: 0, hairX: -15, hairY: 12, capeX: -2.5, face: 0, hipX: 0,
        F: { ahx: 6, ahy: 12, sw: 104, bhx: -1, bhy: 12.5 }, B: { ahx: 6.5, ahy: 12, sw: 78, bhx: -1.5, bhy: 12.5 } }),
    ],
  },

  // ---- HEAVY: charged drawing overhead diagonal cut, 23 frames (dur .38) ----
  heavy: {
    dur: 0.38,
    keys: [
      K(0, { x: 0, crouch: 1, lean: 0, ahx: 4, ahy: 10, sw: 140, bhx: 2, bhy: 10, offFront: 1, flx: 1, blx: -1, hairX: -15, hairY: 12, capeX: -2.5, face: 0, bwide: 1, smear: 0, headX: 0, headY: 0, hipX: 0,
        F: { ahx: 7, ahy: 9, sw: 70, bhx: -2, bhy: 10, smear: 0 }, B: { ahx: 6, ahy: 8, sw: 100, bhx: -2, bhy: 10, smear: 0 } }),
      K(5, { x: -1, crouch: 4, lean: -3, ahx: 0, ahy: 6, sw: 150, bhx: 3, bhy: 9, headY: 0.5, face: 1, hairX: -13, hairY: 11, capeX: -2,
        F: { ahx: 7, ahy: 4, sw: 28, bhx: 2, bhy: 7 }, B: { ahx: 6, ahy: 3, sw: 50, bhx: 2, bhy: 7 } }, 'out'),
      K(8, { x: -2, crouch: 5, lean: -5, hipX: -1, ahx: -5, ahy: -3, sw: -145, bhx: 3, bhy: -2, headX: -1, hairX: -11, hairY: 9, capeX: -1, flx: 1, blx: -2, chestUp: -0.8,
        F: { ahx: 5, ahy: -10, sw: -60, bhx: 0, bhy: -5 }, B: { ahx: 4, ahy: -11, sw: -75, bhx: 0, bhy: -5 } }, 'out'),
      K(10, { x: -3, crouch: 5, lean: -6, ahx: -4, ahy: -8, sw: -128, bhx: 4, bhy: -6, hairX: -9, hairY: 9, capeX: 0, flx: 1, blx: -2, headX: -1.5, headY: -0.5,
        F: { ahx: 3, ahy: -16, sw: -90, bhx: -1, bhy: -6 }, B: { ahx: 3, ahy: -17, sw: -98, bhx: -1, bhy: -6 } }, 'out'),
      K(11, { x: 2, crouch: 3, lean: 4, ahx: 9, ahy: -9, sw: -42, bhx: 5, bhy: -8, smear: 1, sa0: -150, sa1: -14, smrR: 36, smrW: 9, hairX: -17, hairY: 6, flx: 5, blx: -3, bwide: 1.5, capeX: -5, offFront: 1,
        F: { ahx: 0, ahy: -17, sw: -86, bhx: 0, bhy: -6, smear: 1, sa0: -155, sa1: -18, smrR: 36, offFront: 1 }, B: { ahx: 0, ahy: -16, sw: -96, bhx: 0, bhy: -6, smear: 1, sa0: -26, sa1: -162, smrR: 36, offFront: 1 } }, 'lin'),
      K(12, { x: 8, crouch: 6, lean: 7, hipX: 1, ahx: 15, ahy: 4, sw: 38, bhx: -8, bhy: 7, offFront: 0, smear: 0, flx: 10, blx: -5, hairX: -24, hairY: 8, capeX: -10, bwide: 1.2, headX: 1, headY: 0.3,
        F: { ahx: 4, ahy: 9, sw: 92, bhx: -6, bhy: 8, smear: 0, offFront: 0 }, B: { ahx: 3, ahy: 8, sw: 82, bhx: -6, bhy: 8, smear: 0, offFront: 0 } }, 'lin'),
      K(16, { x: 9, crouch: 7, lean: 8, ahx: 15, ahy: 8, sw: 62, bhx: -8, bhy: 9, flx: 10, blx: -5, hairX: -22, hairY: 10, capeX: -8, headX: 1.2,
        F: { ahx: 5, ahy: 11, sw: 104, bhx: -6, bhy: 9 }, B: { ahx: 4, ahy: 10, sw: 92, bhx: -6, bhy: 9 } }),
      K(19, { x: 6, crouch: 4, lean: 3, ahx: 11, ahy: 9, sw: 96, bhx: -4, bhy: 11, flx: 7, blx: -4, hairX: -17, hairY: 11, capeX: -4, face: 0, headX: 0.5, headY: 0.1, hipX: 0,
        F: { ahx: 6, ahy: 10, sw: 102, bhx: -2, bhy: 11 }, B: { ahx: 5, ahy: 9, sw: 90, bhx: -2, bhy: 11 } }),
      K(23, { x: 0, crouch: 1, lean: 0, ahx: 4.5, ahy: 11.5, sw: 150, bhx: 0, bhy: 12.5, flx: 1, blx: -1, offFront: 0, hairX: -15, hairY: 12, capeX: -2.5, face: 0, headX: 0, headY: 0, hpX: 0,
        F: { ahx: 6, ahy: 12, sw: 104, bhx: -1, bhy: 12.5 }, B: { ahx: 6.5, ahy: 12, sw: 78, bhx: -1.5, bhy: 12.5 } }),
    ],
  },

  // ---- CLEAVE: wide spinning cleave, 24 frames (dur .40) ----
  cleave: {
    dur: 0.40,
    keys: [
      K(0, { x: 0, crouch: 2, lean: 0, ahx: 4, ahy: 10, sw: 130, bhx: 0, bhy: 10, offFront: 1, flx: 2, blx: -2, hairX: -15, hairY: 11, capeX: -3, face: 0, bwide: 1, smear: 0, glow: 0, hipX: 0, headX: 0,
        F: { ahx: 7, ahy: 8, sw: 60, bhx: -2, bhy: 10, smear: 0 }, B: { ahx: 6, ahy: 7, sw: 100, bhx: -2, bhy: 10, smear: 0 } }),
      K(4, { x: -2, crouch: 6, lean: -4, hipX: -1, ahx: -4, ahy: 6, sw: 165, bhx: 4, bhy: 5, headX: -1, face: 1, hairX: -12, hairY: 10, capeX: -1, flx: 2, blx: -2,
        F: { ahx: 8, ahy: 2, sw: 20, bhx: 2, bhy: 7 }, B: { ahx: 7, ahy: 2, sw: 40, bhx: 2, bhy: 7 } }, 'out'),
      K(6, { x: -3, crouch: 7, lean: -5, ahx: -6, ahy: 7, sw: 175, bhx: 5, bhy: 5, headX: -1.5, hairX: -10, hairY: 10, bwide: 1.5, glow: 0.3,
        F: { ahx: 9, ahy: 3, sw: 30 }, B: { ahx: 8, ahy: 3, sw: 50 } }, 'out'),
      K(7, { x: 1, crouch: 4, lean: 3, ahx: 8, ahy: 2, sw: -15, bhx: -5, bhy: 3, smear: 1, sa0: 150, sa1: -20, smrR: 36, smrW: 9, hairX: -20, hairY: 6, capeX: -8, flx: 5, blx: -3, bwide: 1.25, offFront: 0, glow: 0.2,
        F: { ahx: 3, ahy: 4, sw: 60, smear: 1, sa0: 150, sa1: -25, smrR: 36, smrY: 4, offFront: 0 }, B: { ahx: 3, ahy: 3, sw: 80, smear: 1, sa0: -20, sa1: -190, smrR: 36, offFront: 0 } }, 'lin'),
      K(8, { x: 5, crouch: 4, lean: 5, ahx: 14, ahy: 1, sw: 5, bhx: -8, bhy: 5, flx: 8, blx: -4, hairX: -24, hairY: 6, capeX: -10, face: 1, headX: 1, smear: 0, glow: 0, bwide: 1.1,
        F: { ahx: 12, ahy: 3, sw: 20, smear: 0, bhx: -6, bhy: 6 }, B: { ahx: 11, ahy: 2, sw: 40, smear: 0, bhx: -6, bhy: 6 } }, 'lin'),
      K(9, { x: 5, crouch: 4, lean: 4, ahx: 14, ahy: -3, sw: -22, bhx: -9, bhy: 2, flx: 8, blx: -4, hairX: -23, hairY: 5, capeX: -11, smear: 1, sa0: 70, sa1: -150, smrR: 36, smrW: 8.5, bwide: 1.4,
        F: { ahx: 10, ahy: -2, sw: -10, smear: 1, sa0: 95, sa1: 235, smrR: 36, offFront: 0 }, B: { ahx: 9, ahy: -3, sw: 10, smear: 1, sa0: 120, sa1: 250, smrR: 36, offFront: 0 } }, 'lin'),
      K(10, { x: 5, crouch: 4, lean: 4, ahx: 13, ahy: -6, sw: -45, bhx: -9, bhy: 1, flx: 8, blx: -4, hairX: -22, hairY: 5, capeX: -11, smear: 1, sa0: 0, sa1: 250, smrR: 36, smrW: 8.5, bwide: 1.45,
        F: { ahx: 6, ahy: -7, sw: -50, smear: 1, sa0: 110, sa1: 250, smrR: 36 }, B: { ahx: 5, ahy: -8, sw: -30, smear: 1, sa0: 130, sa1: 265, smrR: 36 } }, 'lin'),
      K(12, { x: 4, crouch: 5, lean: 2, ahx: 9, ahy: -10, sw: -80, bhx: -7, bhy: 2, flx: 7, blx: -4, hairX: -19, hairY: 7, capeX: -8, smear: 0, bwide: 1.2,
        F: { ahx: 2, ahy: -10, sw: -80, smear: 0 }, B: { ahx: 1, ahy: -11, sw: -70, smear: 0 } }),
      K(14, { x: 3, crouch: 5, lean: 0, ahx: 4, ahy: -8, sw: -120, bhx: -6, bhy: 5, flx: 6, blx: -4, hairX: -16, hairY: 9, capeX: -5, smear: 0,
        F: { ahx: 1, ahy: -6, sw: -96, smear: 0 }, B: { ahx: 0, ahy: -7, sw: -88, smear: 0 } }),
      K(18, { x: 1, crouch: 3, lean: 1, ahx: 7, ahy: 8, sw: 60, bhx: -2, bhy: 11, flx: 3, blx: -2, hairX: -15, hairY: 11, capeX: -3, face: 0, offFront: 1, headX: 0.3,
        F: { ahx: 7, ahy: 8, sw: 60, bhx: -2, bhy: 10 }, B: { ahx: 6, ahy: 7, sw: 100, bhx: -2, bhy: 10 } }),
      K(24, { x: 0, crouch: 1, lean: 0, ahx: 4.5, ahy: 11.5, sw: 150, bhx: 0, bhy: 12.5, flx: 1, blx: -1, offFront: 0, hairX: -15, hairY: 12, capeX: -2.5, face: 0, headX: 0,
        F: { ahx: 6, ahy: 12, sw: 104, bhx: -1, bhy: 12.5 }, B: { ahx: 6.5, ahy: 12, sw: 78, bhx: -1.5, bhy: 12.5 } }),
    ],
  },

  // ---- DASH ATTACK: lunging thrust-slash, 14 frames (dur .24) ----
  dashatk: {
    dur: 0.24,
    keys: [
      K(0, { x: 0, crouch: 6, lean: 4, hipX: 1, ahx: -3, ahy: 6, sw: 170, bhx: 5, bhy: 6, offFront: 1, flx: 5, blx: -5, bly: -3, hairX: -23, hairY: 4, capeX: -11, capeY: -2, ribX: -13, ribY: -2, face: 1, headX: 1, headY: 1, bwide: 1.4, smear: 0,
        F: { ahx: 6, ahy: 6, sw: 40, bhx: 0, bhy: 8, flx: 2, bly: -3, smear: 0, sa0: 0, sa1: 0 }, B: { ahx: 6, ahy: 5, sw: 70, bhx: 0, bhy: 8, flx: 2, bly: -3, smear: 0, sa0: 0, sa1: 0 } }),
      K(1, { x: 1, crouch: 7, lean: 5, ahx: -5, ahy: 6, sw: 176, hairX: -24, hairY: 3, capeX: -13 }, 'out'),
      K(2, { x: 9, lift: -2, crouch: 6, lean: 8, hipX: 2, ahx: 8, ahy: 4, sw: -25, bhx: -7, bhy: 6, offFront: 0, smear: 1, sa0: -100, sa1: 28, smrR: 36, smrW: 9, hairX: -30, hairY: 2, capeX: -15, capeY: -2, ribX: -16, ribY: -2, flx: 9, blx: -7, bly: -5, bwide: 1.25, headX: 1.5,
        F: { ahx: 3, ahy: 2, sw: 70, bhx: -4, bhy: 7, smear: 1, sa0: -120, sa1: 40, smrR: 36, smrY: 4, flx: 4, bly: -3, lift: -1 }, B: { ahx: 3, ahy: 1, sw: 88, bhx: -4, bhy: 7, smear: 1, sa0: -50, sa1: -190, smrR: 36, flx: 4, bly: -3, lift: -1 } }, 'lin'),
      K(3, { x: 13, lift: -1, crouch: 7, lean: 9, ahx: 17, ahy: 5, sw: 14, bhx: -9, bhy: 8, flx: 11, blx: -8, bly: -6, hairX: -34, hairY: 3, capeX: -17, capeY: -2, ribX: -18, ribY: -2, headX: 2, headY: 0.5, smear: 0, bwide: 1.2,
        F: { ahx: 6, ahy: 8, sw: 84, bhx: -5, bhy: 9, smear: 0, lift: -2 }, B: { ahx: 6, ahy: 7, sw: 76, bhx: -5, bhy: 9, smear: 0, lift: -2 } }, 'lin'),
      K(5, { x: 14, crouch: 8, lean: 10, ahx: 17, ahy: 8, sw: 32, bhx: -9, bhy: 9, flx: 11, blx: -8, bly: -5, hairX: -32, hairY: 5, capeX: -15, ribX: -16,
        F: { ahx: 7, ahy: 10, sw: 94, bhx: -5, bhy: 9, lift: -1 }, B: { ahx: 7, ahy: 9, sw: 86, bhx: -5, bhy: 9, lift: -1 } }),
      K(8, { x: 12, lift: 0, crouch: 6, lean: 6, ahx: 14, ahy: 8, sw: 62, bhx: -6, bhy: 10, flx: 9, blx: -6, bly: -3, hairX: -26, hairY: 8, capeX: -10, ribX: -10, bly: -3,
        F: { ahx: 7, ahy: 10, sw: 100, bhx: -3, bhy: 11 }, B: { ahx: 7, ahy: 9, sw: 92, bhx: -3, bhy: 11 } }),
      K(11, { x: 5, crouch: 3, lean: 2, ahx: 8, ahy: 10, sw: 110, bhx: -2, bhy: 12, flx: 4, blx: -3, bly: 0, hairX: -18, hairY: 11, capeX: -5, face: 0, offFront: 0, headX: 0.5, headY: 0, hipX: 0,
        F: { ahx: 6, ahy: 11, sw: 102, bhx: -1, bhy: 12 }, B: { ahx: 6, ahy: 10, sw: 90, bhx: -1, bhy: 12 } }),
      K(14, { x: 0, lift: 0, crouch: 1, lean: 0, ahx: 4.5, ahy: 11.5, sw: 150, bhx: 0, bhy: 12.5, flx: 1, blx: -1, hairX: -15, hairY: 12, capeX: -2.5, face: 0, headX: 0, hipX: 0, ribX: -4, ribY: 2, capeY: 0,
        F: { ahx: 6, ahy: 12, sw: 104, bhx: -1, bhy: 12.5 }, B: { ahx: 6.5, ahy: 12, sw: 78, bhx: -1.5, bhy: 12.5 } }),
    ],
  },

  // ---- CAST: instant charm/blade fling, 9 frames (dur .15) ----
  cast: {
    dur: 0.15,
    keys: [
      K(0, { ahx: 4, ahy: 10, sw: 140, bhx: 0, bhy: 8, lean: 0, crouch: 1, x: 0, castFx: 0, offFront: 0, face: 0, hairX: -15, hairY: 12, capeX: -2.5, flx: 1, blx: -1, headX: 0,
        F: { ahx: 6, ahy: 10, sw: 96, bhx: -2, bhy: 9 }, B: { ahx: 6, ahy: 9, sw: 82, bhx: -2, bhy: 9 } }),
      K(2, { lean: -3, crouch: 2, x: -1, bhx: -6, bhy: 1, offFront: 1, ahx: 2, ahy: 10, sw: 150, face: 1, hairX: -12, hairY: 10, capeX: -1, castFx: 0,
        F: { ahx: 3, ahy: 8, sw: 120, bhx: 7, bhy: -2, offFront: 1 }, B: { ahx: 3, ahy: 7, sw: 100, bhx: 7, bhy: -2, offFront: 1 } }, 'out'),
      K(3, { lean: 4, crouch: 2, x: 1, bhx: 12, bhy: -2, ahx: -3, ahy: 9, sw: 160, face: 1, hairX: -19, hairY: 8, capeX: -5, flx: 4, blx: -3, castFx: 1,
        F: { bhx: -7, bhy: 1, ahx: 4, ahy: 8, sw: 110 }, B: { bhx: -7, bhy: 1, ahx: 4, ahy: 7, sw: 95 } }, 'lin'),
      K(4, { lean: 5, bhx: 13, bhy: 1, ahx: -4, ahy: 9, sw: 165, hairX: -18, hairY: 9, capeX: -4, flx: 4, blx: -3, castFx: 0.8,
        F: { bhx: -8, bhy: 2 }, B: { bhx: -8, bhy: 2 } }, 'lin'),
      K(6, { lean: 2, bhx: 5, bhy: 6, ahx: 1, ahy: 10, sw: 150, hairX: -16, hairY: 11, capeX: -3, face: 0, castFx: 0, flx: 2, blx: -2,
        F: { bhx: -2, bhy: 8, ahx: 5, ahy: 10, sw: 104 }, B: { bhx: -2, bhy: 8, ahx: 5, ahy: 9, sw: 86 } }),
      K(9, { x: 0, crouch: 1, lean: 0, ahx: 4.5, ahy: 11.5, bhx: 0, bhy: 12.5, sw: 150, offFront: 0, hairX: -15, hairY: 12, capeX: -2.5, flx: 1, blx: -1,
        F: { ahx: 6, ahy: 12, sw: 104, bhx: -1, bhy: 12.5, offFront: 0 }, B: { ahx: 6.5, ahy: 12, sw: 78, bhx: -1.5, bhy: 12.5, offFront: 0 } }),
    ],
  },

  // ---- PARRY: blade raised as a ward, glint at contact, 17 frames (dur .28) ----
  parry: {
    dur: 0.28,
    keys: [
      K(0, { ahx: 5, ahy: 6, sw: -60, bhx: 2, bhy: 6, offFront: 1, crouch: 2, lean: 0, x: 0, face: 1, hairX: -15, hairY: 10, capeX: -3, flx: 2, blx: -2, glint: 0, guardFx: 0, smrX: 3, smrY: 0,
        F: { ahx: 4, ahy: 4, sw: -40, bhx: -2, bhy: 5, offFront: 1 }, B: { ahx: 4, ahy: 3, sw: -50, bhx: -2, bhy: 5, offFront: 1 } }),
      K(2, { ahx: 9, ahy: -1, sw: -88, bhx: 6, bhy: 0, crouch: 3, lean: 1, x: 1, flx: 3, blx: -3, hairX: -14, hairY: 8, capeX: -6, glint: 0.5, guardFx: 0.6,
        F: { ahx: 1, ahy: -4, sw: -90, bhx: -5, bhy: 1, smrX: 0, smrY: 2 }, B: { ahx: 1, ahy: -4, sw: -90, bhx: -5, bhy: 1 } }, 'out'),
      K(4, { ahx: 9.6, ahy: -1.6, sw: -86, bhx: 6.2, bhy: -0.4, glint: 1, guardFx: 1, hairX: -15, hairY: 9 }, 'out'),
      K(8, { ahx: 9, ahy: -1, sw: -88, bhx: 6, bhy: 0, glint: 0.7, guardFx: 0.85, hairX: -14, hairY: 8 }),
      K(11, { ahx: 8, ahy: 4, sw: -20, bhx: 3, bhy: 5, crouch: 2, lean: 0, x: 0, flx: 2, blx: -2, glint: 0, guardFx: 0, face: 0, hairX: -15, hairY: 10, capeX: -4,
        F: { ahx: 6, ahy: 4, sw: 10, bhx: -2, bhy: 6 }, B: { ahx: 6, ahy: 3, sw: 20, bhx: -2, bhy: 6 } }),
      K(14, { ahx: 5, ahy: 10, sw: 120, bhx: 0, bhy: 10, offFront: 0,
        F: { ahx: 6, ahy: 10, sw: 80, bhx: -1, bhy: 11, offFront: 0 }, B: { ahx: 6, ahy: 9, sw: 82, bhx: -1, bhy: 11, offFront: 0 } }),
      K(17, { x: 0, crouch: 1, lean: 0, ahx: 4.5, ahy: 11.5, sw: 150, bhx: 0, bhy: 12.5, flx: 1, blx: -1, hairX: -15, hairY: 12, capeX: -2.5, face: 0,
        F: { ahx: 6, ahy: 12, sw: 104, bhx: -1, bhy: 12.5 }, B: { ahx: 6.5, ahy: 12, sw: 78, bhx: -1.5, bhy: 12.5 } }),
    ],
  },

  // ---- DASH: low glide with after-images, 9 frames (dur .14) ----
  dash: {
    dur: 0.14,
    keys: [
      K(0, { x: 0, lift: -2, crouch: 8, lean: 8, hipX: 2, ahx: -9, ahy: 6, sw: 172, bhx: -3, bhy: 7, offFront: 1, flx: 8, fly: -2, blx: -10, bly: -4, hairX: -34, hairY: 2, capeX: -18, capeY: -3, ribX: -20, ribY: -3, face: 1, headX: 1.5, headY: 1, ghost: 1,
        F: { ahx: -5, ahy: 7, sw: 150, bhx: 4, bhy: 6, lift: -2, flx: 2, fly: -3, blx: -2, bly: -3, ghost: 1 }, B: { ahx: -5, ahy: 6, sw: 140, bhx: 4, bhy: 6, lift: -2, flx: 2, fly: -3, blx: -2, bly: -3, ghost: 1 } }),
      K(2, { lift: -3, crouch: 7, lean: 9, ahx: -10, ahy: 5, sw: 170, flx: 9, fly: -3, blx: -9, bly: -5, hairX: -36, hairY: 1, capeX: -20, capeY: -4, ribX: -22, ribY: -4, headX: 1.8 }),
      K(5, { lift: -2, crouch: 8, lean: 8, ahx: -9, ahy: 6, sw: 173, flx: 7, fly: -1, blx: -10, bly: -3, hairX: -33, hairY: 3, capeX: -17, capeY: -2, ribX: -19, ribY: -2 }),
      K(9, { lift: -2, crouch: 8, lean: 8, hipX: 2, ahx: -9, ahy: 6, sw: 172, bhx: -3, bhy: 7, flx: 8, fly: -2, blx: -10, bly: -4, hairX: -34, hairY: 2, capeX: -18, capeY: -3, ribX: -20, ribY: -3, face: 1, headX: 1.5, headY: 1, ghost: 1 }),
    ],
  },

  // ---- HURT: knocked back, stumble, 15 frames (dur .25) ----
  hurt: {
    dur: 0.25,
    keys: [
      K(0, { x: -4, lift: -1, crouch: 2, lean: -6, hipX: -1, headX: -2, headY: 1.5, ahx: -2, ahy: 2, sw: -140, bhx: -6, bhy: 2, offFront: 1, flx: -1, blx: 1, fly: -3, bly: 0, face: 2, hairX: -6, hairY: 8, capeX: 3, capeY: -1, ribX: 2, ribY: 2, glint: 0, guardFx: 0, ghost: 0, bld: 1, smear: 0, glow: 0,
        F: { ahx: -5, ahy: 4, sw: -160, bhx: 4, bhy: 5, fly: -2, bly: 0 }, B: { ahx: -5, ahy: 3, sw: -150, bhx: 4, bhy: 5, fly: -2, bly: 0 } }),
      K(2, { x: -7, lift: 0, crouch: 4, lean: -8, ahx: -4, ahy: 4, sw: -120, bhx: -7, bhy: 4, flx: -3, blx: 3, fly: -4, bly: 0, face: 2, hairX: 0, hairY: 10, capeX: 5, capeY: 1, ribX: 4, headX: -1 }, 'out'),
      K(5, { x: -6, lift: 0, crouch: 6, lean: -3, hipX: -1, ahx: 1, ahy: 9, sw: 140, bhx: -3, bhy: 9, offFront: 0, flx: -1, blx: 4, fly: 0, bly: 0, face: 2, hairX: -8, hairY: 11, capeX: 1, ribX: 0, headX: 0, headY: 0.5 }),
      K(8, { x: -4, crouch: 4, lean: 1, ahx: 3, ahy: 11, sw: 150, bhx: -1, bhy: 11, offFront: 0, flx: 1, blx: 1, face: 0, hairX: -13, hairY: 11, capeX: -2, ribX: -2, headY: 0 }),
      K(11, { x: -1, crouch: 2, lean: 0, flx: 1, blx: 0, ahx: 4, ahy: 12, sw: 156, face: 0, hairX: -15, hairY: 12, capeX: -2.5, ribX: -4 }),
      K(15, { x: 0, crouch: 1, lean: 0, flx: 1, blx: -1, ahx: 4.5, ahy: 11.5, sw: 150, bhx: 0, bhy: 12.5, face: 0, hairX: -15, hairY: 12, capeX: -2.5, ribX: -4, headX: 0,
        F: { ahx: 6, ahy: 12, sw: 104, bhx: -1, bhy: 12.5, fly: 0, bly: 0 }, B: { ahx: 6.5, ahy: 12, sw: 78, bhx: -1.5, bhy: 12.5, fly: 0, bly: 0 } }),
    ],
  },

  // ---- FLIP: form-swap shimmy, 7 frames (dur .12) ----
  flip: {
    dur: 0.12,
    keys: [
      K(0, { x: 0, lift: 0, crouch: 1, lean: 0, ahx: 4.5, ahy: 11.5, sw: 150, bhx: 0, bhy: 12.5, offFront: 0, hairX: -15, hairY: 12, capeX: -2.5, capeY: 0, ribX: -4, ribY: 2, face: 0, glow: 0, glint: 0, hand: 0, headX: 0, headY: 0, flx: 1, blx: -1, smear: 0, lockX: -1.2, lockY: 12.5,
        F: { ahx: 6, ahy: 12, sw: 104, bhx: -1, bhy: 12.5 }, B: { ahx: 6.5, ahy: 12, sw: 78, bhx: -1.5, bhy: 12.5 } }),
      K(1, { crouch: 5, lift: -1, lean: 0, ahx: 6, ahy: 4, sw: 100, bhx: -6, bhy: 4, offFront: 1, hairX: -10, hairY: 6, capeX: -6, capeY: -3, face: 1, glow: 0.5, lockX: 1, lockY: 6,
        F: { ahx: 9, ahy: 4, sw: 60, bhx: -7, bhy: 4, offFront: 1 }, B: { ahx: 9, ahy: 3, sw: 70, bhx: -7, bhy: 4, offFront: 1 } }, 'out'),
      K(3, { crouch: 6, lift: -3, ahx: 9, ahy: 0, sw: 40, bhx: -8, bhy: 0, hairX: -4, hairY: 2, capeX: 0, capeY: -4, ribX: 0, ribY: -3, face: 1, glow: 1, glint: 1, headY: -1,
        F: { ahx: 11, ahy: -4, sw: 10, bhx: -10, bhy: -4 }, B: { ahx: 11, ahy: -5, sw: 20, bhx: -10, bhy: -4 } }, 'lin'),
      K(5, { crouch: 3, lift: -1, ahx: 6, ahy: 8, sw: 110, bhx: -4, bhy: 8, hairX: -13, hairY: 9, capeX: -4, capeY: 0, face: 0, glow: 0.3, glint: 0, headY: 0, ribX: -3, ribY: 1, lockX: -1, lockY: 10, offFront: 1,
        F: { ahx: 8, ahy: 8, sw: 80, bhx: -5, bhy: 8 }, B: { ahx: 8, ahy: 7, sw: 84, bhx: -5, bhy: 8 } }),
      K(7, { crouch: 1, lift: 0, lean: 0, ahx: 4.5, ahy: 11.5, sw: 150, bhx: 0, bhy: 12.5, offFront: 0, hairX: -15, hairY: 12, capeX: -2.5, capeY: 0, ribX: -4, ribY: 2, face: 0, glow: 0, lip: 0,
        F: { ahx: 6, ahy: 12, sw: 104, bhx: -1, bhy: 12.5 }, B: { ahx: 6.5, ahy: 12, sw: 78, bhx: -1.5, bhy: 12.5 } }),
    ],
  },

  // ---- DEAD: crumple + dissolve into petals / ink, 51 frames (.85s) @30fps ----
  dead: {
    dur: 0.85, fps: 30,
    keys: [
      K(0, { x: -3, lift: 0, crouch: 2, lean: -5, hipX: 0, ahx: 0, ahy: 4, sw: -130, bhx: -5, bhy: 3, offFront: 1, face: 2, hairX: -8, hairY: 9, capeX: 2, flx: 1, blx: -1, fly: 0, bly: 0, headX: -1, headY: 1, dissolve: 0, bld: 1, glow: 0, glint: 0, guardFx: 0, ghost: 0, smear: 0, lift: 0,
        F: { ahx: -4, ahy: 4, sw: -160, bhx: 4, bhy: 5 }, B: { ahx: -4, ahy: 3, sw: -150, bhx: 4, bhy: 5 } }),
      K(4, { x: -2, crouch: 8, lean: 2, ahx: 3, ahy: 10, sw: 120, bhx: 2, bhy: 10, face: 2, hairX: -10, hairY: 12, capeX: -1, flx: 1, blx: -4, fly: -2, bly: -2, headX: 0, headY: 0.6,
        F: { ahx: 5, ahy: 9, sw: 80, bhx: -2, bhy: 10 }, B: { ahx: 5, ahy: 8, sw: 100, bhx: -2, bhy: 10 } }, 'out'),
      K(8, { x: -2, crouch: 12, lean: 5, ahx: 5, ahy: 12, sw: 100, bhx: 4, bhy: 13, offFront: 1, face: 2, hairX: -10, hairY: 14, capeX: -3, capeY: 2, headY: 1.5, flx: 2, blx: -7, fly: -1, bly: -5, dissolve: 0.02,
        F: { ahx: 8, ahy: 8, sw: 120, bhx: -6, bhy: 8, flx: 2, blx: -2, fly: 0, bly: -3 }, B: { ahx: 8, ahy: 7, sw: 110, bhx: -6, bhy: 8, flx: 2, blx: -2 } }, 'out'),
      K(14, { crouch: 13, lean: 8, headX: 1, headY: 2.5, ahx: 6, ahy: 14, sw: 88, bhx: 5, bhy: 15, hairX: -12, hairY: 15, capeX: -4, capeY: 2, dissolve: 0.10 }, 'out'),
      K(22, { crouch: 14, lean: 9, headY: 3.5, bld: 0.4, dissolve: 0.34, hairX: -12, hairY: 15, ahx: 7, ahy: 15, bhx: 6, bhy: 15, sw: 70 }, 'lin'),
      K(34, { crouch: 15, lean: 10, headY: 4, bld: 0, dissolve: 0.66, hairX: -13, hairY: 15 }, 'lin'),
      K(44, { dissolve: 0.93, bld: 0, headY: 5, lean: 10 }, 'lin'),
      K(51, { dissolve: 1.0, bld: 0 }, 'lin'),
    ],
  },

  // ---- CHARGE: held heavy charge stance, 8 frame loop (.4s) ----
  charge: {
    loop: true, cycle: 0.4, fps: 20,
    keys: [
      K(0.0, { x: -3, crouch: 7, lean: -4, hipX: -1, ahx: -5, ahy: 5, sw: 172, bhx: 2, bhy: 2, offFront: 1, flx: 3, blx: -4, bly: -2, bly2: 0, face: 1, hairX: -11, hairY: 9, capeX: -2, glow: 0.35, headX: -1, headY: 0.5, bwide: 1.5, smear: 0, lift: 0, gface: 0,
        F: { ahx: 6, ahy: 3, sw: 30, bhx: 0, bhy: 6, offFront: 1, flx: 2, bly: 0, smear: 0 }, B: { ahx: 6, ahy: 2, sw: 50, bhx: 0, bhy: 6, offFront: 1, flx: 2, bly: 0, smear: 0 } }),
      K(0.25, { crouch: 8, lean: -5, ahx: -6, ahy: 5.5, sw: 175, glow: 0.75, hairX: -13, hairY: 8, capeX: -4, bwide: 1.3, bhx: 2, bhy: 2,
        F: { ahx: 7, ahy: 3, sw: 26 }, B: { ahx: 7, ahy: 2, sw: 46 } }),
      K(0.5, { crouch: 8, lean: -5, ahx: -6.5, ahy: 5, sw: 176, glow: 1, hairX: -10, hairY: 10, capeX: -1, bwide: 1.35, headX: -1.2,
        F: { ahx: 8, ahy: 4, sw: 24 }, B: { ahx: 8, ahy: 3, sw: 44 } }),
      K(0.75, { crouch: 7, lean: -4, ahx: -5, ahy: 5, sw: 172, glow: 0.65, hairX: -12, hairY: 9, capeX: -3, bwide: 1.25, headX: -0.8,
        F: { ahx: 6.5, ahy: 3, sw: 30 }, B: { ahx: 6.5, ahy: 2, sw: 50 } }),
      K(1.0, { crouch: 7, lean: -4, ahx: -5, ahy: 5, sw: 172, glow: 0.35, hairX: -11, hairY: 9, capeX: -2, bwide: 1.5, headX: -1, bhx: 2, bhy: 2,
        F: { ahx: 6, ahy: 3, sw: 30 }, B: { ahx: 6, ahy: 2, sw: 50 } }),
    ],
  },
};
HINA_CLIPS.light2.keys[0].e = null;

const HINA_SAKURA_CFG = { pal: HINA_PAL_S, thief: false, orn: 'petal', shadowW: 1.0, rimCool: '#bfe0ff', rimWarm: '#ffc27a', keyInk: '#1e1024' };
const HINA_INK_CFG = { pal: HINA_PAL_I, thief: false, orn: 'fox', shadowW: 1.0, rimCool: '#d2ecff', rimWarm: '#8ff2d2', keyInk: '#140f2a' };
const HINA_SAKURA_ELITE = Object.assign({}, HINA_SAKURA_CFG, { elite: true, shadowW: 1.06 });
const HINA_INK_ELITE = Object.assign({}, HINA_INK_CFG, { elite: true, shadowW: 1.06 });

// optional weapon selector: 0 katana (default), 1 tessen fan, 2 odachi
function huWeaponOf(pose) {
  const w = (pose && pose.weapon) | 0;
  return (w === 1 || w === 2) ? w : 0;
}
function hinaDraw(fb, p, pose, view, face) {
  const cfg = pose.form ? (pose.elite ? HINA_INK_ELITE : HINA_INK_CFG) : (pose.elite ? HINA_SAKURA_ELITE : HINA_SAKURA_CFG);
  huDraw(fb, p, view, cfg, huWeaponOf(pose));
}

ACTORS.hina = {
  cw: 288, ch: 204, ox: 144, oy: 156, baseScale: 1.25,
  base: HINA_BASE,
  clips: compileActor({ base: HINA_BASE, clips: HINA_CLIPS }),
  draw: hinaDraw,
  variantKey(pose) { return (pose.form ? 1 : 0) + '' + huWeaponOf(pose); },
};
