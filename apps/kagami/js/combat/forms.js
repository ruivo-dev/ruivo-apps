// The two forms, one body.
//
// Living world: the Sakura Blade. Five-hit chain ending in a launch, a quick
// draw, and a charged iai that rewards holding the heavy button.
// Reflection: the Ink Chain. Three swings ending in a ground slam, a wide
// spin, and a charged yank that drags a foe to you.
//
// A flip swaps the form and keeps momentum. Flipping after a chain's active
// frames is the MIRROR CANCEL: it resets the chain and opens a short damage
// window. Flipping *through* a foe marks it, and a marked foe takes more from
// the form you flipped into.
//
// All timings are 60 Hz frames, like the rest of the combat layer.

export const MIRROR_CANCEL_FRAMES = 20;
export const MIRROR_MARK_SECONDS = 3.5;
export const MIRROR_MARK_BONUS = 1.3;
export const MIRROR_WINDOW_BONUS = 1.35;

export const FORMS = {
  sakura: {
    id: 'sakura',
    name: 'Sakura Blade',
    layer: 'living',
    chain: ['light1', 'light2', 'light3', 'light4', 'light5'],
    finisher: 'light5',
    heavy: 'heavy',
    charge: 'iaiCharge',
    special: 'iai',
    dashAttack: 'sakuraDash',
    col: '#f4a7b9',
    col2: '#ffd3dd',
    ink: false,
  },
  ink: {
    id: 'ink',
    name: 'Ink Chain',
    layer: 'reflection',
    chain: ['ink1', 'ink2', 'ink3'],
    finisher: 'ink3',
    heavy: 'inkSpin',
    charge: 'yankCharge',
    special: 'inkYank',
    dashAttack: 'inkDash',
    col: '#8fa3c8',
    col2: '#33478f',
    ink: true,
  },
};

export const FORM_IDS = ['sakura', 'ink'];

export function formForLayer(layer) {
  return layer === 'reflection' ? 'ink' : 'sakura';
}

export function formOf(id) {
  return FORMS[id] || FORMS.sakura;
}

export function chainOf(formId) {
  return formOf(formId).chain;
}

// Every move in both movesets. Names never collide with the old chain, so a
// saved replay or a lab URL naming light1..light4 still means the same swing.
export const FRAME_DATA = {
  // --- Sakura Blade -------------------------------------------------------
  light1: {
    startup: 4, active: 3, recovery: 6, dmg: 6, posture: 8, reach: 30, arcDeg: 80,
    lunge: 230, chain: 'light2', form: 'sakura', kind: 'slash',
  },
  light2: {
    startup: 4, active: 3, recovery: 6, dmg: 7, posture: 9, reach: 32, arcDeg: 80,
    lunge: 240, chain: 'light3', form: 'sakura', kind: 'slash',
  },
  light3: {
    startup: 5, active: 4, recovery: 8, dmg: 9, posture: 12, reach: 34, arcDeg: 85,
    lunge: 250, chain: 'light4', form: 'sakura', kind: 'slash',
  },
  light4: {
    startup: 5, active: 4, recovery: 9, dmg: 11, posture: 15, reach: 36, arcDeg: 80,
    lunge: 260, chain: 'light5', form: 'sakura', kind: 'slash',
  },
  light5: {
    startup: 7, active: 5, recovery: 12, dmg: 16, posture: 24, reach: 40, arcDeg: 70,
    lunge: 270, launch: true, finisher: true, form: 'sakura', kind: 'slash',
  },
  heavy: {
    startup: 10, active: 4, recovery: 14, dmg: 16, posture: 28, reach: 46, arcDeg: 50,
    lunge: 210, guardBreak: true, form: 'sakura', kind: 'draw',
  },
  iaiCharge: {
    // Stays in startup while the button is held, up to maxCharge frames.
    startup: 4, active: 4, recovery: 14, dmg: 22, posture: 40, reach: 54, arcDeg: 36,
    lunge: 260, form: 'sakura', kind: 'charge', charge: true, maxCharge: 30, release: 'iai',
  },
  iai: {
    startup: 2, active: 4, recovery: 20, dmg: 22, posture: 40, reach: 56, arcDeg: 34,
    lunge: 280, guardBreak: true, heavy: true, form: 'sakura', kind: 'iai', charged: true,
  },
  sakuraDash: {
    startup: 3, active: 3, recovery: 8, dmg: 8, posture: 10, reach: 34, arcDeg: 100,
    lunge: 320, form: 'sakura', kind: 'dashAttack',
  },

  // --- Ink Chain ----------------------------------------------------------
  ink1: {
    startup: 6, active: 4, recovery: 8, dmg: 8, posture: 10, reach: 36, arcDeg: 62,
    lunge: 180, chain: 'ink2', form: 'ink', kind: 'chain',
  },
  ink2: {
    startup: 6, active: 4, recovery: 9, dmg: 9, posture: 12, reach: 40, arcDeg: 70,
    lunge: 200, chain: 'ink3', form: 'ink', kind: 'chain',
  },
  ink3: {
    startup: 8, active: 5, recovery: 13, dmg: 15, posture: 22, reach: 44, arcDeg: 90,
    lunge: 240, finisher: true, slam: true, form: 'ink', kind: 'slam',
  },
  inkSpin: {
    startup: 8, active: 4, recovery: 12, dmg: 14, posture: 20, reach: 42, arcDeg: 360,
    lunge: 120, form: 'ink', kind: 'spin',
  },
  yankCharge: {
    startup: 6, active: 4, recovery: 16, dmg: 8, posture: 16, reach: 104, arcDeg: 40,
    lunge: 0, form: 'ink', kind: 'charge', charge: true, maxCharge: 18, release: 'inkYank',
  },
  inkYank: {
    startup: 2, active: 4, recovery: 14, dmg: 8, posture: 24, reach: 110, arcDeg: 44,
    lunge: 0, pull: true, guardBreak: true, form: 'ink', kind: 'yank',
  },
  inkDash: {
    startup: 4, active: 3, recovery: 10, dmg: 10, posture: 14, reach: 40, arcDeg: 130,
    lunge: 260, form: 'ink', kind: 'dashAttack',
  },
};

// KG-045: movement-first pass. Startup and recovery come down 25% across
// every move (active frames and reach stay put, so the hit still reads and the
// cancel windows still line up). The charge cap is untouched: the iai and the
// yank still reward holding the button.
export const FRAME_CUT = 0.75;
for (const A of Object.values(FRAME_DATA)) {
  A.startup = Math.max(1, Math.round(A.startup * FRAME_CUT));
  A.recovery = Math.max(1, Math.round(A.recovery * FRAME_CUT));
}

