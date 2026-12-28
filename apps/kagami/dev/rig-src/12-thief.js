// ===========================================================================
// MIRROR THIEF — dark mirrored Hina. Violet/black/steel, glowing eyes,
// mirror-shard blade. Used as both elite mirror-shade and sanctum boss.
// ===========================================================================
const THIEF_PAL = {
  hair0: '#3e3a7c', hair1: '#7c74c4', hair2: '#c0b8f4', hairHi: '#ffffff', hairWarm: '#ffc8e8',
  haori0: '#100c26', haori1: '#261d52', haori2: '#443496', haoriHi: '#8a70f4',
  sleeve: '#372c74', sleeveShade: '#1e1742', sleeveBack: '#161030', sleeveHi: '#6c5ad8', sleevePale: '#b8a8ff',
  collar0: '#56568a', collar1: '#dcd8f2', collar2: '#f8f6ff',
  hakama0: '#0b0c22', hakama1: '#1a1942', hakama2: '#2e2e68', hakama3: '#4e4ea0', hakamaDeep: '#060612', hem: '#7d5cff',
  obi: '#5a48c8', obi0: '#221a5c', obiHi: '#b9a6ff',
  gold: '#9a8cf0', goldHi: '#e6dcff',
  ribbon: '#7d5cff', ribbon0: '#33267e', ribbonHi: '#b9a6ff',
  skin0: '#8e84ae', skin1: '#cfc6e2', skin2: '#ece6f8', skin3: '#f8f4ff',
  iris0: '#2a1a6a', iris: '#b0a2ff', irisHi: '#ffffff', pupil: '#1a1044', lash: '#15102c', brow: '#6e66a6', eyeWhite: '#ece8ff',
  eyeGlow: '#c9a8ff', eyeCore: '#ffffff',
  mouth: '#6a5a8a', mouthIn: '#2a1436', tongue: '#a85878',
  tabi: '#221f3c', tabi0: '#100e20', sandal: '#2c2444', sole: '#07070f', strap: '#7d5cff',
  hilt: '#241e4a', hiltShade: '#120e28', hilt2: '#7d5cff', guard: '#8a7ad8', guardHi: '#e6dcff',
  blade0: '#3c2fb0', blade1: '#8f7dff', blade2: '#e6dcff', bladeHi: '#ffffff', shardGlow: '#1e1760', bladeGlow: null,
  slashCore: '#ffffff', slashMid: '#b9a6ff', slashOut: '#7d5cff',
  mote: '#c9b8ff', moteCore: '#ffffff', guardCol: '#c9a8ff', orn: '#9fe8ff', ornHi: '#ffffff',
  rim: '#bfe2ff',
};
const THIEF_PAL_R = Object.assign({}, THIEF_PAL, {
  hair0: '#6a3464', hair1: '#ac6a9e', hair2: '#f4c0e0', hairHi: '#ffffff', hairWarm: '#ffe6c8',
  haori0: '#24081e', haori1: '#481038', haori2: '#7c1c56', haoriHi: '#e04aa0',
  sleeve: '#5c1446', sleeveShade: '#360c2c', sleeveBack: '#260820', sleeveHi: '#a42c7a', sleevePale: '#ff9ad0',
  collar0: '#8a5a8a', collar1: '#f0d0ec', collar2: '#fff4ff',
  hakama0: '#12081a', hakama1: '#241032', hakama2: '#3e1c56', hakama3: '#6e2c8c', hakamaDeep: '#08040e', hem: '#ff5a8a',
  obi: '#c0306a', obi0: '#5e1438', obiHi: '#ffb6d6',
  gold: '#ff7ab0', goldHi: '#ffe0f0',
  ribbon: '#ff5a8a', ribbon0: '#7c1c44', ribbonHi: '#ffb6d6',
  eyeGlow: '#ff5a7a', eyeCore: '#fff0f4',
  strap: '#ff5a8a', hilt2: '#ff5a8a', guard: '#d060a8', guardHi: '#ffe0f0',
  blade0: '#8a1f5a', blade1: '#ff7ab0', blade2: '#ffe0f0', shardGlow: '#5a1038',
  slashCore: '#ffffff', slashMid: '#ff8ac0', slashOut: '#ff4a8a',
  mote: '#ff8ac0', moteCore: '#ffffff', guardCol: '#ff7ab0', orn: '#ffd6f0',
  rim: '#d6f0ff',
});

const THIEF_BASE = Object.assign({}, HINA_BASE, {
  bladeL: 27, hairX: -16, hairY: 12, form: 1, smr2: 0, sb0: 0, sb1: 0,
  F: { ahx: 8, ahy: 11, sw: 76, bhx: -1, bhy: 12.5, flx: 0, blx: 0, sa0: 0, sa1: 0, smrR: 36, smrX: 0, smrY: 2 },
  B: { ahx: 8, ahy: 11, sw: 100, bhx: -1.5, bhy: 12.5, flx: 0, blx: 0, sa0: 0, sa1: 0, smrR: 36, smrX: 0, smrY: 2 },
});
delete THIEF_BASE.smrR; THIEF_BASE.smrR = 36;

const THIEF_EXTRA = {
  // ---- COUNTER: mirror stance, shard upright in front, ward glyph (loop .6s) ----
  counter: {
    loop: true, cycle: 0.6, fps: 15,
    keys: [
      K(0.0, { x: 0, crouch: 3, lean: 1, hipX: 0, ahx: 8, ahy: -2, sw: -90, bhx: 7, bhy: -2, offFront: 1, guardFx: 0.9, glint: 0.6, hairX: -14, hairY: 12, capeX: -5, face: 1, flx: 3, blx: -3, headX: 0, headY: 0, lift: 0, bwide: 1.1, smear: 0, glow: 0.2, dissolve: 0, ghost: 0, blink: 0, castFx: 0,
        F: { ahx: 1, ahy: -3, sw: -90, bhx: -6, bhy: 0, offFront: 1, flx: 1, blx: -1, smear: 0 }, B: { ahx: 1, ahy: -3, sw: -90, bhx: -6, bhy: 0, offFront: 1, flx: 1, blx: -1, smear: 0 } }),
      K(0.5, { crouch: 4, ahx: 8.5, ahy: -1, sw: -86, guardFx: 1, glint: 0.95, glow: 0.45, hairX: -15.5, hairY: 13, capeX: -6.5,
        F: { ahx: 1.4, ahy: -2, sw: -86 }, B: { ahx: 1.4, ahy: -2, sw: -86 } }, 'out'),
      K(1.0, { crouch: 3, ahx: 8, ahy: -2, sw: -90, guardFx: 0.9, glint: 0.6, glow: 0.2, hairX: -14, hairY: 12, capeX: -5,
        F: { ahx: 1, ahy: -3, sw: -90 }, B: { ahx: 1, ahy: -3, sw: -90 } }),
    ],
  },

  // ---- INTRO: rises out of a mirror puddle, sweeps shard wide (0.8s) ----
  intro: {
    dur: 0.8,
    keys: [
      K(0, { x: 0, lift: -2, crouch: 13, lean: 6, headY: 3, headX: 0, ahx: 6, ahy: 6, sw: 120, bhx: 4, bhy: 8, offFront: 1, face: 2, hairX: -8, hairY: 16, capeX: -6, capeY: 3, flx: 3, blx: -7, bly: -4, dissolve: 0.24, bld: 1, bwide: 1, smear: 0, sa0: 0, sa1: 0, glint: 0, glow: 0, guardFx: 0, ghost: 0,
        F: { ahx: 5, ahy: 8, sw: 100, bhx: -4, bhy: 9, blx: -2, bly: -3, smear: 0, sa0: 0, sa1: 0 }, B: { ahx: 5, ahy: 8, sw: 80, bhx: -4, bhy: 9, blx: -2, bly: -3, smear: 0, sa0: 0, sa1: 0 } }),
      K(8, { lift: -1, crouch: 8, lean: 4, headY: 1.5, ahx: 5, ahy: 6, sw: 140, dissolve: 0.05, face: 2, flx: 2, blx: -7, bly: -3, hairX: -10, hairY: 15, capeY: 2,
        F: { ahx: 6, ahy: 8, sw: 96 }, B: { ahx: 6, ahy: 8, sw: 84 } }, 'out'),
      K(14, { lift: 0, crouch: 1, lean: 0, headY: 0, ahx: 3, ahy: 8, sw: 150, bhx: 0, bhy: 11, face: 0, hairX: -15, hairY: 12, capeX: -3, capeY: 0, dissolve: 0, flx: 1, blx: -2, bly: 0, offFront: 1, glint: 0,
        F: { ahx: 6, ahy: 9, sw: 90, bhx: -1, bhy: 11 }, B: { ahx: 6, ahy: 9, sw: 92, bhx: -1, bhy: 11 } }, 'out'),
      K(19, { x: 2, lean: 3, crouch: 2, ahx: 9, ahy: 2, sw: 6, bhx: -4, bhy: 6, offFront: 0, glint: 1, hairX: -19, hairY: 8, capeX: -6, flx: 3, blx: -3, face: 1,
        F: { ahx: 11, ahy: 2, sw: 34, bhx: -6, bhy: 6 }, B: { ahx: 11, ahy: 2, sw: 50, bhx: -6, bhy: 6 } }, 'lin'),
      K(28, { x: 2, lean: 2, crouch: 2, ahx: 11, ahy: 4, sw: 28, glint: 0.6, hairX: -16, hairY: 10, capeX: -4,
        F: { ahx: 10, ahy: 5, sw: 58 }, B: { ahx: 10, ahy: 5, sw: 66 } }, 'out'),
      K(40, { x: 0, lean: 0, crouch: 1, ahx: 4, ahy: 11, sw: 150, bhx: 0, bhy: 12.5, glint: 0, hairX: -15, hairY: 12, capeX: -2.5, face: 0, flx: 1, blx: -1, offFront: 0,
        F: { ahx: 8, ahy: 11, sw: 76, bhx: -1, bhy: 12.5, offFront: 0 }, B: { ahx: 8, ahy: 11, sw: 100, bhx: -1.5, bhy: 12.5, offFront: 0 } }),
      K(48, { x: 0, lean: 0, crouch: 1, ahx: 4, ahy: 11, sw: 150, bhx: 0, bhy: 12.5, glint: 0, hairX: -15, hairY: 12, capeX: -2.5, face: 0, flx: 1, blx: -1, offFront: 0 }),
    ],
  },

  // ---- TELL (default: shade-dash coil / blink coil) ----
  tell: {
    dur: 0.5,
    keys: [
      K(0, { x: 0, lift: 0, crouch: 1, lean: 0, hipX: 0, ahx: 4, ahy: 11, sw: 150, bhx: 0, bhy: 12.5, offFront: 0, face: 0, hairX: -15, hairY: 12, capeX: -2.5, capeY: 0, glow: 0, glint: 0, guardFx: 0, smear: 0, smr2: 0, bwide: 1, flx: 1, blx: -1, bly: 0, fly: 0, headX: 0, headY: 0,
        F: { ahx: 8, ahy: 11, sw: 76, bhx: -1, bhy: 12.5, offFront: 0, smear: 0, sa0: 0, sa1: 0 }, B: { ahx: 8, ahy: 11, sw: 100, bhx: -1.5, bhy: 12.5, offFront: 0, smear: 0, sa0: 0, sa1: 0 } }),
      K(14, { x: -3, crouch: 6, lean: -4, hipX: -1, headX: -1, ahx: -5, ahy: 4, sw: 172, bhx: 3, bhy: 3, offFront: 1, face: 1, hairX: -11, hairY: 9, capeX: -1, glow: 0.35, flx: 2, blx: -3, bly: -1, bwide: 1.2,
        F: { ahx: 7, ahy: 3, sw: 34, bhx: 0, bhy: 6, offFront: 1, flx: 2, bly: -1 }, B: { ahx: 7, ahy: 3, sw: 46, bhx: 0, bhy: 6, offFront: 1, flx: 2, bly: -1 } }, 'out'),
      K(24, { crouch: 7, lean: -5, x: -4, ahx: -6, ahy: 4, sw: 176, glow: 0.85, hairX: -13, hairY: 8, capeX: -4, headX: -1.5, bwide: 1.35,
        F: { ahx: 8, ahy: 3, sw: 28 }, B: { ahx: 8, ahy: 3, sw: 40 } }, 'out'),
      K(30, { crouch: 7, lean: -5, x: -4, ahx: -6, ahy: 4, sw: 176, glow: 1, hairX: -13, hairY: 8, capeX: -4, headX: -1.5, bwide: 1.35,
        F: { ahx: 8, ahy: 3, sw: 28 }, B: { ahx: 8, ahy: 3, sw: 40 } }),
    ],
  },
  // twin-cut tell: shard cocked high across shoulder, off hand forward
  tell_1: {
    dur: 0.42,
    keys: [
      K(0, { x: 0, crouch: 3, lean: 1, hipX: 0, ahx: 2, ahy: 4, sw: 140, bhx: 2, bhy: 6, offFront: 1, face: 1, hairX: -15, hairY: 12, capeX: -3, capeY: 0, glow: 0.2, glint: 0, guardFx: 0, smear: 0, smr2: 0, bwide: 1.1, flx: 2, blx: -2, bly: 0, fly: 0,
        F: { ahx: 8, ahy: 6, sw: 50, bhx: -3, bhy: 8 }, B: { ahx: 8, ahy: 6, sw: 64, bhx: -3, bhy: 8 } }),
      K(12, { x: -1, crouch: 5, lean: -2, ahx: -4, ahy: -1, sw: -140, bhx: 5, bhy: 1, offFront: 1, glow: 0.6, glint: 0.4, hairX: -12, hairY: 10, capeX: -4, flx: 2, blx: -3,
        F: { ahx: 7, ahy: -5, sw: -62, bhx: -5, bhy: 2 }, B: { ahx: 7, ahy: -5, sw: -54, bhx: -5, bhy: 2 } }, 'out'),
      K(20, { crouch: 6, lean: -3, x: -2, ahx: -5, ahy: -2, sw: -146, glow: 0.95, glint: 1, hairX: -11, hairY: 9, capeX: -5, bwide: 1.3,
        F: { ahx: 8, ahy: -6, sw: -68 }, B: { ahx: 8, ahy: -6, sw: -60 } }, 'out'),
      K(25, { crouch: 6, lean: -3, x: -2, ahx: -5, ahy: -2, sw: -146, glow: 1, glint: 0.9, hairX: -11, hairY: 9, capeX: -5, bwide: 1.3,
        F: { ahx: 8, ahy: -6, sw: -68 }, B: { ahx: 8, ahy: -6, sw: -60 } }),
    ],
  },
  // mirror-ring tell: arms spread, glyph blooming
  tell_2: {
    dur: 0.5,
    keys: [
      K(0, { x: 0, crouch: 2, lean: 0, hipX: 0, ahx: 6, ahy: 4, sw: 60, bhx: -4, bhy: 5, offFront: 1, face: 1, hairX: -15, hairY: 11, capeX: -3, capeY: 0, glow: 0.2, glint: 0, guardFx: 0.3, smear: 0, smr2: 0, bwide: 1.1, flx: 2, blx: -2, bly: 0, fly: 0, headY: 0, lockX: -1.2, lockY: 12.5,
        F: { ahx: 7, ahy: 2, sw: 60, bhx: -6, bhy: 2 }, B: { ahx: 7, ahy: 2, sw: 70, bhx: -6, bhy: 2 } }),
      K(16, { x: 0, lift: -1, crouch: 2, lean: 0, ahx: 9, ahy: -6, sw: -70, bhx: -7, bhy: -4, offFront: 1, glow: 0.7, guardFx: 1, hairX: -10, hairY: 6, capeX: -4, capeY: -4, lockX: 3, lockY: 7, face: 1,
        F: { ahx: 6, ahy: -8, sw: -56, bhx: -6, bhy: -8 }, B: { ahx: 6, ahy: -8, sw: -46, bhx: -6, bhy: -8 } }, 'out'),
      K(26, { lift: -2, ahx: 10, ahy: -7, sw: -72, bhx: -8, bhy: -5, glow: 1, guardFx: 1.1, glint: 1, hairX: -7, hairY: 4, capeX: -5, capeY: -6, face: 1 }, 'out'),
      K(30, { lift: -2, ahx: 10, ahy: -7, sw: -72, bhx: -8, bhy: -5, glow: 1, guardFx: 1.1, glint: 0.9, hairX: -7, hairY: 4, capeX: -5, capeY: -6 }),
    ],
  },
  // counter tell: same stance as counter
  tell_3: {
    dur: 0.5,
    keys: [
      K(0, { x: 0, lift: 0, crouch: 3, lean: 1, hipX: 0, ahx: 8, ahy: -2, sw: -90, bhx: 7, bhy: -2, offFront: 1, guardFx: 0.9, glint: 0.6, hairX: -14, hairY: 12, capeX: -5, face: 1, flx: 3, blx: -3, headX: 0, headY: 0, glow: 0.2, smear: 0, smr2: 0, bwide: 1.1, bly: 0, fly: 0,
        F: { ahx: 1, ahy: -3, sw: -90, bhx: -6, bhy: 0, offFront: 1, flx: 1, blx: -1 }, B: { ahx: 1, ahy: -3, sw: -90, bhx: -6, bhy: 0, offFront: 1, flx: 1, blx: -1 } }),
      K(20, { crouch: 4, ahx: 8.5, ahy: -1, sw: -86, guardFx: 1, glint: 1, glow: 0.6, hairX: -15.5, hairY: 13, capeX: -6.5,
        F: { ahx: 1.4, ahy: -2, sw: -86 }, B: { ahx: 1.4, ahy: -2, sw: -86 } }, 'out'),
      K(30, { crouch: 4, ahx: 8.5, ahy: -1, sw: -86, guardFx: 1, glint: 0.9, glow: 0.7, hairX: -15.5, hairY: 13, capeX: -6.5 }),
    ],
  },

  // ---- STRIKE (default / mv0 / mv4: dash slash) ----
  strike: {
    dur: 0.15,
    keys: [
      K(0, { x: -2, lift: 0, crouch: 6, lean: 2, hipX: -1, ahx: 2, ahy: 3, sw: 150, bhx: 3, bhy: 5, offFront: 1, face: 1, hairX: -12, hairY: 8, capeX: -2, smear: 0, smr2: 0, bwide: 1.3, glow: 0.6, flx: 2, blx: -3, bly: -1, slide: 0,
        F: { ahx: 6, ahy: 3, sw: 60, bhx: 0, bhy: 6, smear: 0, sa0: 0, sa1: 0, sa0b: 0, sa1b: 0 }, B: { ahx: 6, ahy: 3, sw: 70, bhx: 0, bhy: 6, smear: 0, sa0: 0, sa1: 0 } }),
      K(2, { x: 6, lift: 0, crouch: 5, lean: 8, ahx: 9, ahy: 3, sw: -30, bhx: -6, bhy: 5, offFront: 0, smear: 1, sa0: -112, sa1: 22, smrR: 35, hairX: -26, hairY: 4, capeX: -12, capeY: -1, flx: 7, blx: -5, bly: -3, bwide: 1.4, glow: 0.3,
        F: { ahx: 3, ahy: 1, sw: 50, bhx: -5, bhy: 6, smear: 1, sa0: -110, sa1: 46, smrX: 0, smrY: 4, offFront: 0, flx: 4, bly: -3 }, B: { ahx: 3, ahy: 1, sw: 62, bhx: -5, bhy: 6, smear: 1, sa0: -46, sa1: -190, smrX: 0, smrY: -2, offFront: 0, flx: 4, bly: -3 } }, 'lin'),
      K(4, { x: 12, lift: -1, crouch: 6, lean: 9, hipX: 1, ahx: 17, ahy: 4, sw: 12, bhx: -8, bhy: 7, smear: 0, flx: 9, blx: -6, bly: -4, hairX: -30, hairY: 3, capeX: -15, capeY: -2, bwide: 1.1, glow: 0, headX: 1.5, headY: 0.4,
        F: { ahx: 6, ahy: 8, sw: 88, bhx: -5, bhy: 9, smear: 0 }, B: { ahx: 6, ahy: 7, sw: 76, bhx: -5, bhy: 9, smear: 0 } }, 'lin'),
      K(6, { x: 12, lift: -1, crouch: 7, lean: 10, ahx: 17, ahy: 7, sw: 28, bhx: -8, bhy: 8, hairX: -28, hairY: 5, capeX: -13, bwide: 1,
        F: { ahx: 7, ahy: 10, sw: 98, bhx: -5, bhy: 9 }, B: { ahx: 7, ahy: 9, sw: 86, bhx: -5, bhy: 9 } }),
      K(9, { x: 4, lift: 0, crouch: 3, lean: 2, hipX: 0, ahx: 8, ahy: 9, sw: 110, bhx: -2, bhy: 11, flx: 4, blx: -3, bly: 0, hairX: -17, hairY: 11, capeX: -5, capeY: 0, face: 0, headX: 0.4, headY: 0, offFront: 0,
        F: { ahx: 8, ahy: 10, sw: 84, bhx: -1, bhy: 12 }, B: { ahx: 8, ahy: 10, sw: 96, bhx: -1, bhy: 12 } }),
    ],
  },
  // twin cut: crossing X slashes
  strike_1: {
    dur: 0.12,
    keys: [
      K(0, { x: -1, lift: 0, crouch: 5, lean: -2, hipX: 0, ahx: -4, ahy: -1, sw: -140, bhx: 5, bhy: 1, offFront: 1, face: 1, hairX: -12, hairY: 10, capeX: -4, smear: 0, smr2: 0, bwide: 1.3, glow: 0.6, flx: 2, blx: -3, bly: 0,
        F: { ahx: 7, ahy: -5, sw: -62, bhx: -5, bhy: 2, smear: 0, sa0: 0, sa1: 0, smr2: 0, sb0: 0, sb1: 0 }, B: { ahx: 7, ahy: -5, sw: -54, bhx: -5, bhy: 2, smear: 0, sa0: 0, sa1: 0, smr2: 0, sb0: 0, sb1: 0 } }),
      K(1, { x: 3, crouch: 5, lean: 4, ahx: 6, ahy: 0, sw: -28, bhx: -5, bhy: 4, offFront: 0, smear: 1, sa0: -120, sa1: 36, smrR: 36, smr2: 1, sb0: 118, sb1: -36, hairX: -20, hairY: 6, capeX: -8, flx: 5, blx: -4, bly: -2, bwide: 1.4, glow: 0.3,
        F: { ahx: 4, ahy: -2, sw: 40, bhx: -4, bhy: 4, smear: 1, sa0: -130, sa1: 44, smrX: 0, smrY: 4, smr2: 1, sb0: 130, sb1: -44, offFront: 0, flx: 3, bly: -2 }, B: { ahx: 4, ahy: -2, sw: 56, bhx: -4, bhy: 4, smear: 1, sa0: -50, sa1: -196, smrX: 0, smrY: -2, smr2: 1, sb0: 50, sb1: 196, offFront: 0, flx: 3, bly: -2 } }, 'lin'),
      K(2, { x: 6, crouch: 6, lean: 5, ahx: 13, ahy: -4, sw: -36, bhx: -10, bhy: 5, smear: 0, flx: 7, blx: -5, bly: -3, hairX: -24, hairY: 5, capeX: -10, bwide: 1.2, glow: 0, headX: 1,
        F: { ahx: 12, ahy: -3, sw: -30, bhx: -11, bhy: 4, smear: 0 }, B: { ahx: 12, ahy: -3, sw: -22, bhx: -11, bhy: 4, smear: 0 } }, 'lin'),
      K(4, { x: 6, crouch: 6, lean: 5, ahx: 13, ahy: 5, sw: 34, bhx: 6, bhy: 6, offFront: 1, hairX: -21, hairY: 7, capeX: -8, bwide: 1.1,
        F: { ahx: 12, ahy: 6, sw: 40, bhx: 9, bhy: 4 }, B: { ahx: 12, ahy: 6, sw: 46, bhx: 9, bhy: 4 } }),
      K(7, { x: 3, crouch: 3, lean: 2, ahx: 9, ahy: 8, sw: 96, bhx: -3, bhy: 10, offFront: 0, flx: 4, blx: -3, bly: 0, hairX: -17, hairY: 10, capeX: -5, face: 0, headX: 0.4,
        F: { ahx: 8, ahy: 10, sw: 84, bhx: -1, bhy: 12 }, B: { ahx: 8, ahy: 10, sw: 96, bhx: -1, bhy: 12 } }),
    ],
  },
  // mirror ring release: arms thrown wide, orb bloom
  strike_2: {
    dur: 0.16,
    keys: [
      K(0, { x: 0, lift: -2, crouch: 2, lean: 0, hipX: 0, ahx: 6, ahy: -4, sw: -60, bhx: -5, bhy: -2, offFront: 1, face: 1, hairX: -7, hairY: 4, capeX: -5, capeY: -6, glow: 1, glint: 0.8, guardFx: 1, smear: 0, smr2: 0, bwide: 1.2, flx: 2, blx: -2, bly: 0, lockX: 3, lockY: 7,
        F: { ahx: 5, ahy: -6, sw: -56, bhx: -5, bhy: -6, smear: 0, sa0: 0, sa1: 0 }, B: { ahx: 5, ahy: -6, sw: -46, bhx: -5, bhy: -6, smear: 0, sa0: 0, sa1: 0 } }),
      K(2, { lift: -3, x: 2, ahx: 12, ahy: -8, sw: -30, bhx: -11, bhy: -6, glow: 1, glint: 1, guardFx: 1.25, hairX: -24, hairY: 4, capeX: -12, capeY: -7, smear: 1, sa0: 70, sa1: 300, smrR: 37, smrW: 6.5, bwide: 1.3, lockX: 5, lockY: 4,
        F: { ahx: 11, ahy: -7, sw: -30, bhx: -11, bhy: -7, smear: 1, sa0: 100, sa1: 330, smrX: 0, smrY: 3, smrW: 6.5, offFront: 1 }, B: { ahx: 11, ahy: -7, sw: -20, bhx: -11, bhy: -7, smear: 1, sa0: 100, sa1: 330, smrX: 0, smrY: 3, smrW: 6.5, offFront: 1 } }, 'lin'),
      K(4, { lift: -2, x: 2, ahx: 13, ahy: -5, sw: -10, bhx: -11, bhy: -4, smear: 0, glow: 0.7, glint: 0.7, guardFx: 1.2, sa0: 0, sa1: 0,
        F: { ahx: 12, ahy: -3, sw: -4, bhx: -11, bhy: -3, smear: 0 }, B: { ahx: 12, ahy: -3, sw: 8, bhx: -11, bhy: -3, smear: 0 } }),
      K(9, { lift: 0, x: 1, crouch: 3, lean: 1, ahx: 9, ahy: 6, sw: 70, bhx: -5, bhy: 8, glow: 0.2, glint: 0, guardFx: 0.3, hairX: -16, hairY: 10, capeX: -5, capeY: -1, lockX: -1, lockY: 11, face: 0,
        F: { ahx: 8, ahy: 8, sw: 76, bhx: -2, bhy: 10 }, B: { ahx: 8, ahy: 8, sw: 92, bhx: -2, bhy: 10 } }),
    ],
  },
  // mirror rain: arms high then sweep down
  strike_5: {
    dur: 0.16,
    keys: [
      K(0, { x: 0, lift: -2, crouch: 2, lean: -1, hipX: 0, ahx: 4, ahy: -16, sw: -76, bhx: 2, bhy: -14, offFront: 1, face: 1, hairX: -8, hairY: 4, capeX: -4, capeY: -6, glow: 1, glint: 1, guardFx: 1, smear: 0, smr2: 0, bwide: 1.2, flx: 2, blx: -2, bly: 0,
        F: { ahx: 3, ahy: -17, sw: -90, bhx: -3, bhy: -16, smear: 0, sa0: 0, sa1: 0 }, B: { ahx: 3, ahy: -17, sw: -90, bhx: -3, bhy: -16, smear: 0, sa0: 0, sa1: 0 } }),
      K(2, { x: 2, crouch: 4, lean: 5, ahx: 11, ahy: 2, sw: 44, bhx: -8, bhy: 3, glow: 0.7, glint: 0, guardFx: 0.8, smear: 1, sa0: -70, sa1: 78, smrR: 36, hairX: -22, hairY: 6, capeX: -10, flx: 5, blx: -3, bwide: 1.3,
        F: { ahx: 9, ahy: 6, sw: 76, bhx: -9, bhy: 6, smear: 1, sa0: -140, sa1: 44, smrX: 0, smrY: 4, offFront: 1 }, B: { ahx: 9, ahy: 4, sw: 66, bhx: -9, bhy: 6, smear: 1, sa0: -40, sa1: -206, smrX: 0, smrY: 2, offFront: 1 } }, 'lin'),
      K(4, { x: 2, crouch: 5, lean: 6, ahx: 11, ahy: 7, sw: 70, bhx: -8, bhy: 7, smear: 0, glow: 0.3, guardFx: 0.3, sa0: 0, sa1: 0,
        F: { ahx: 8, ahy: 10, sw: 90, bhx: -7, bhy: 9, smear: 0 }, B: { ahx: 8, ahy: 8, sw: 80, bhx: -7, bhy: 9, smear: 0 } }),
      K(9, { x: 1, crouch: 3, lean: 2, ahx: 8, ahy: 9, sw: 100, bhx: -3, bhy: 10, glow: 0, hairX: -17, hairY: 10, capeX: -5, face: 0,
        F: { ahx: 8, ahy: 10, sw: 82, bhx: -1, bhy: 12 }, B: { ahx: 8, ahy: 10, sw: 96, bhx: -1, bhy: 12 } }),
    ],
  },

  // ---- RECOVER (default; used after any strike) ----
  recover: {
    dur: 0.45,
    keys: [
      K(0, { x: 5, lift: 0, crouch: 6, lean: 5, hipX: 1, ahx: 13, ahy: 9, sw: 80, bhx: -6, bhy: 10, offFront: 0, face: 1, headX: 1, headY: 1, hairX: -22, hairY: 9, capeX: -8, capeY: -1, glow: 0, glint: 0, guardFx: 0, smear: 0, smr2: 0, bwide: 1, flx: 7, blx: -4, bly: -2, lockX: -3, lockY: 11,
        F: { ahx: 8, ahy: 10, sw: 92, bhx: -4, bhy: 10, offFront: 0, smear: 0, sa0: 0, sa1: 0 }, B: { ahx: 8, ahy: 9, sw: 84, bhx: -4, bhy: 10, offFront: 0, smear: 0, sa0: 0, sa1: 0 } }),
      K(10, { crouch: 7, lean: 6, headY: 1.5, ahx: 13, ahy: 11, sw: 96, hairX: -18, hairY: 11, capeX: -5, capeY: 0, lockX: -1.5, lockY: 12,
        F: { ahx: 8, ahy: 11, sw: 96 }, B: { ahx: 8, ahy: 10, sw: 92 } }, 'out'),
      K(18, { x: 3, crouch: 5, lean: 3, headX: 0, headY: 0.6, ahx: 10, ahy: 10, sw: 120, bhx: -3, bhy: 11, flx: 4, blx: -3, bly: 0, hairX: -16, hairY: 11, capeX: -3,
        F: { ahx: 8, ahy: 11, sw: 88, bhx: -2, bhy: 12 }, B: { ahx: 8, ahy: 10, sw: 98, bhx: -2, bhy: 12 } }),
      K(27, { x: 0, crouch: 1, lean: 0, headX: 0, headY: 0, ahx: 4, ahy: 11, sw: 150, bhx: 0, bhy: 12.5, flx: 1, blx: -1, hairX: -15, hairY: 12, capeX: -2.5, face: 0, lockX: -1.2, lockY: 12.5,
        F: { ahx: 8, ahy: 11, sw: 76, bhx: -1, bhy: 12.5 }, B: { ahx: 8, ahy: 11, sw: 100, bhx: -1.5, bhy: 12.5 } }),
    ],
  },

  // ---- PHASE SHIFT: mirror shatter, levitates, slams shard down (1.2s) ----
  phaseShift: {
    dur: 1.2,
    keys: [
      K(0, { x: 0, lift: 0, crouch: 1, lean: 0, hipX: 0, ahx: 4, ahy: 11, sw: 150, bhx: 0, bhy: 12.5, offFront: 0, face: 0, hairX: -15, hairY: 12, capeX: -2.5, capeY: 0, glow: 0, glint: 0, guardFx: 0, smear: 0, bwide: 1, flx: 1, blx: -1, bly: 0, fly: 0, headX: 0, headY: 0, lockX: -1.2, lockY: 12.5,
        F: { ahx: 8, ahy: 11, sw: 76, bhx: -1, bhy: 12.5, offFront: 0, smear: 0, sa0: 0, sa1: 0, flx: 0, blx: 0 }, B: { ahx: 8, ahy: 11, sw: 100, bhx: -1.5, bhy: 12.5, offFront: 0, smear: 0, sa0: 0, sa1: 0, flx: 0, blx: 0 } }),
      K(6, { crouch: 7, lean: 2, x: 0, ahx: 4, ahy: 4, sw: -80, bhx: -4, bhy: 4, offFront: 1, glow: 0.3, face: 1, hairX: -12, hairY: 10, capeX: -3,
        F: { ahx: 2, ahy: 4, sw: -80, bhx: -4, bhy: 4, offFront: 1 }, B: { ahx: 2, ahy: 4, sw: -80, bhx: -4, bhy: 4, offFront: 1 } }, 'out'),
      K(13, { lift: -6, crouch: 2, lean: -4, x: 0, ahx: 10, ahy: -10, sw: -40, bhx: -9, bhy: -8, offFront: 1, glow: 1, guardFx: 1, glint: 1, headY: -1, hairX: -8, hairY: 2, capeX: 0, capeY: -6, face: 3, lockX: 2, lockY: 7, flx: 2, fly: -2, blx: -2, bly: -2,
        F: { ahx: 10, ahy: -9, sw: -36, bhx: -9, bhy: -8 }, B: { ahx: 10, ahy: -9, sw: -24, bhx: -9, bhy: -8 } }, 'out'),
      K(23, { lift: -11, crouch: 1, lean: -5, ahx: 11, ahy: -14, sw: -65, bhx: -10, bhy: -12, glow: 1, guardFx: 1.2, glint: 1, hairX: -4, hairY: -4, capeX: 1, capeY: -8, lockX: 4, lockY: 3, face: 3, flx: 3, fly: -4, blx: -3, bly: -4,
        F: { ahx: 8, ahy: -16, sw: -70, bhx: -8, bhy: -15 }, B: { ahx: 8, ahy: -16, sw: -60, bhx: -8, bhy: -15 } }, 'out'),
      K(36, { lift: 0, crouch: 8, lean: 4, x: 1, ahx: 12, ahy: 6, sw: 70, bhx: -8, bhy: 8, offFront: 1, glow: 0.4, guardFx: 0.5, glint: 0.3, hairX: -22, hairY: 9, capeX: -10, capeY: -1, lockX: -2, lockY: 12, face: 1, flx: 4, fly: 0, blx: -5, bly: 0,
        F: { ahx: 9, ahy: 8, sw: 90, bhx: -8, bhy: 8 }, B: { ahx: 9, ahy: 7, sw: 80, bhx: -8, bhy: 8 } }, 'in'),
      K(48, { lift: 0, crouch: 5, lean: 2, x: 0, ahx: 9, ahy: 8, sw: 96, bhx: -4, bhy: 10, glow: 0.3, guardFx: 0.2, glint: 0.1, hairX: -17, hairY: 11, capeX: -5, lockX: -1.5, lockY: 12, face: 1, flx: 3, blx: -3,
        F: { ahx: 8, ahy: 10, sw: 86, bhx: -3, bhy: 11 }, B: { ahx: 8, ahy: 10, sw: 96, bhx: -3, bhy: 11 } }, 'out'),
      K(62, { crouch: 2, lean: 0, x: 0, ahx: 5, ahy: 11, sw: 140, bhx: 0, bhy: 12.5, offFront: 0, glow: 0.1, guardFx: 0, glint: 0, hairX: -15, hairY: 12, capeX: -2.5, capeY: 0, lockX: -1.2, lockY: 12.5, face: 0, flx: 1, blx: -1,
        F: { ahx: 8, ahy: 11, sw: 78, bhx: -1, bhy: 12.5 }, B: { ahx: 8, ahy: 11, sw: 98, bhx: -1.5, bhy: 12.5 } }),
      K(72, { crouch: 1, ahx: 4, ahy: 11, sw: 150, glow: 0, face: 0,
        F: { ahx: 8, ahy: 11, sw: 76 }, B: { ahx: 8, ahy: 11, sw: 100 } }),
    ],
  },

  // ---- BREAK: staggers to a knee, shard planted, head hung (1.5s) ----
  break: {
    dur: 1.5, fps: 30,
    keys: [
      K(0, { x: -3, lift: 0, crouch: 3, lean: -6, hipX: -1, ahx: -2, ahy: 4, sw: -120, bhx: -5, bhy: 4, offFront: 1, face: 2, hairX: -6, hairY: 9, capeX: 3, flx: 1, fly: -1, blx: -1, bly: 0, glow: 0, glint: 0, guardFx: 0, smear: 0, bwide: 1, headX: -1, headY: 1,
        F: { ahx: -3, ahy: 4, sw: -130, bhx: 4, bhy: 5, fly: -1, bly: 0 }, B: { ahx: -3, ahy: 3, sw: -120, bhx: 4, bhy: 5, fly: -1, bly: 0 } }),
      K(7, { x: -1, crouch: 12, lean: 6, hipX: 0, headX: 0, headY: 2.5, ahx: 8, ahy: 12, sw: 95, bhx: 4, bhy: 13, offFront: 1, face: 2, hairX: -10, hairY: 14, capeX: -2, capeY: 2, flx: 2, blx: -7, bly: -4, fly: 0, glow: 0.15,
        F: { ahx: 9, ahy: 8, sw: 88, bhx: 4, bhy: 11, flx: 2, blx: -3, bly: -3 }, B: { ahx: 9, ahy: 7, sw: 72, bhx: 4, bhy: 11, flx: 2, blx: -3, bly: -3 } }, 'out'),
      K(18, { crouch: 14, lean: 8, x: -1, headX: 1, headY: 3.5, ahx: 9, ahy: 13, sw: 88, bhx: 5, bhy: 14, hairX: -12, hairY: 15, capeX: -3, capeY: 3, glow: 0.1, ba: 0 }, 'out'),
      K(34, { crouch: 13.4, lean: 7.4, headY: 3.1, ahx: 9, ahy: 12.6, sw: 90, hairX: -11, hairY: 14.4, capeX: -3.6, glow: 0.25 }, 'out'),
      K(48, { crouch: 14, lean: 8, headY: 3.5, ahx: 9, ahy: 13, sw: 88, hairX: -12, hairY: 15, capeX: -3, glow: 0.1 }, 'out'),
      K(60, { crouch: 13.5, lean: 7.5, headY: 3.2, ahx: 9, ahy: 12.6, sw: 90, hairX: -11, hairY: 14.5, capeX: -3.4, glow: 0.2 }),
      K(75, { crouch: 14, lean: 8, headY: 3.5, ahx: 9, ahy: 13, sw: 88, hairX: -12, hairY: 15, capeX: -3, glow: 0.1 }),
      K(90, { crouch: 14, lean: 8, x: -1, headX: 1, headY: 3.5, ahx: 9, ahy: 13, sw: 88, bhx: 5, bhy: 14, hairX: -12, hairY: 15, capeX: -3, capeY: 3 }),
    ],
  },
};

const THIEF_CLIPS = {
  idle: HINA_CLIPS.idle, run: HINA_CLIPS.run, light1: HINA_CLIPS.light1, light2: HINA_CLIPS.light2, light3: HINA_CLIPS.light3,
  heavy: HINA_CLIPS.heavy, cleave: HINA_CLIPS.cleave, dashatk: HINA_CLIPS.dashatk, cast: HINA_CLIPS.cast, parry: HINA_CLIPS.parry,
  dash: HINA_CLIPS.dash, hurt: HINA_CLIPS.hurt, flip: HINA_CLIPS.flip, dead: HINA_CLIPS.dead, charge: HINA_CLIPS.charge,
  counter: THIEF_EXTRA.counter, intro: THIEF_EXTRA.intro, tell: THIEF_EXTRA.tell, strike: THIEF_EXTRA.strike, recover: THIEF_EXTRA.recover,
  phaseShift: THIEF_EXTRA.phaseShift, break: THIEF_EXTRA.break,
  tell_1: THIEF_EXTRA.tell_1, tell_2: THIEF_EXTRA.tell_2, tell_3: THIEF_EXTRA.tell_3,
  strike_1: THIEF_EXTRA.strike_1, strike_2: THIEF_EXTRA.strike_2, strike_5: THIEF_EXTRA.strike_5,
};

const THIEF_CFG = { pal: THIEF_PAL, thief: true, orn: 'shard', shadowW: 1.0, rimCool: '#bfe2ff', rimWarm: '#ffa6dc', keyInk: '#140c24', rimCoolK: 0.6, rimWarmK: 0.36 };
const THIEF_CFG_R = { pal: THIEF_PAL_R, thief: true, orn: 'shard', shadowW: 1.05, rimCool: '#d6f0ff', rimWarm: '#ffc27a', keyInk: '#1e0a20', rimCoolK: 0.6, rimWarmK: 0.36 };

function thiefDraw(fb, p, pose, view, face) {
  const cfg = (pose && (pose.enraged || pose.phase)) ? THIEF_CFG_R : THIEF_CFG;
  huDraw(fb, p, view, cfg);
}

ACTORS.thief = {
  cw: 288, ch: 204, ox: 144, oy: 156, baseScale: 1.25, bossStates: true,
  base: THIEF_BASE,
  clips: compileActor({ base: THIEF_BASE, clips: THIEF_CLIPS }),
  draw: thiefDraw,
  variantKey(pose) { return ((pose.enraged || pose.phase) ? 1 : 0) + '' + (pose.moveId | 0); },
  pickClip(clipName, pose) {
    if (clipName === 'tell' || clipName === 'strike') {
      const m = pose.moveId | 0;
      let v = null;
      if (clipName === 'tell') v = m === 1 || m === 4 ? 'tell_1' : m === 2 || m === 5 ? 'tell_2' : m === 3 ? 'tell_3' : null;
      else v = m === 1 || m === 4 ? 'strike_1' : m === 2 ? 'strike_2' : m === 5 ? 'strike_5' : null;
      if (v && ACTORS.thief.clips[v]) return ACTORS.thief.clips[v];
    }
    return null;
  },
};
