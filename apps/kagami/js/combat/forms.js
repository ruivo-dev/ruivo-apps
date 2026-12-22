// The two forms, one body.
//
// Living world: the Sakura Blade. A four-hit chain ending in a launch, a
// quick-draw heavy, and a charged iai that rewards holding the heavy button.
// Reflection: the Ink Chain. Three fast swings ending in a ground slam, a
// wide spin, and a charged yank that drags a foe to you.
//
// A flip swaps the form and keeps momentum. Flipping after a chain's active
// frames is the MIRROR CANCEL: it resets the chain and opens a short damage
// window. Flipping *through* a foe marks it, and a marked foe takes more from
// the form you flipped into.
//
// KAGAMI 3.0 (KG-052): the chain is four hits of roughly 0.22 s each, with a
// 3-frame startup so the first press answers instantly. Every move's recovery
// is cancellable - dash, flip, parry or the next chain link - so the player is
// always choosing the next verb instead of waiting for an animation.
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
    chain: ['light1', 'light2', 'light3', 'light4'],
    finisher: 'light4',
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
//
// `shape` is the floor telegraph the enemy layer and the debug overlay read:
// 'arc' | 'line' | 'circle'. `hitWindows` (frames, relative to the attack's
// start) turns one swing into a multi-beat hit, used by the dash attack.
export const FRAME_DATA = {
  // --- Sakura Blade -------------------------------------------------------
  light1: {
    startup: 3, active: 3, recovery: 6, dmg: 6, posture: 8, reach: 30, arcDeg: 80,
    lunge: 250, chain: 'light2', form: 'sakura', kind: 'slash', shape: 'arc',
  },
  light2: {
    startup: 3, active: 3, recovery: 6, dmg: 7, posture: 9, reach: 32, arcDeg: 80,
    lunge: 260, chain: 'light3', form: 'sakura', kind: 'slash', shape: 'arc',
  },
  light3: {
    startup: 3, active: 3, recovery: 7, dmg: 9, posture: 12, reach: 34, arcDeg: 85,
    lunge: 270, chain: 'light4', form: 'sakura', kind: 'slash', shape: 'arc',
  },
  light4: {
    startup: 4, active: 4, recovery: 9, dmg: 12, posture: 18, reach: 38, arcDeg: 90,
    lunge: 290, launch: true, finisher: true, form: 'sakura', kind: 'slash', shape: 'arc',
  },
  heavy: {
    startup: 7, active: 4, recovery: 11, dmg: 15, posture: 26, reach: 46, arcDeg: 55,
    lunge: 230, guardBreak: true, heavy: true, form: 'sakura', kind: 'draw', shape: 'arc',
  },
  iaiCharge: {
    // Stays in startup while the button is held, up to maxCharge frames.
    startup: 3, active: 4, recovery: 11, dmg: 22, posture: 40, reach: 54, arcDeg: 36,
    lunge: 280, form: 'sakura', kind: 'charge', charge: true, maxCharge: 21, release: 'iai',
    shape: 'line',
  },
  iai: {
    startup: 2, active: 4, recovery: 14, dmg: 24, posture: 44, reach: 58, arcDeg: 34,
    lunge: 320, guardBreak: true, heavy: true, launch: true, charged: true,
    form: 'sakura', kind: 'iai', shape: 'line',
  },
  sakuraDash: {
    startup: 2, active: 8, recovery: 6, dmg: 8, posture: 10, reach: 36,
    lunge: 340, form: 'sakura', kind: 'dashAttack', shape: 'arc', arcDeg: 360,
    hitWindows: [[2, 3], [6, 7]],
  },

  // --- Ink Chain ----------------------------------------------------------
  ink1: {
    startup: 4, active: 3, recovery: 6, dmg: 8, posture: 10, reach: 36, arcDeg: 62,
    lunge: 210, chain: 'ink2', form: 'ink', kind: 'chain', shape: 'arc',
  },
  ink2: {
    startup: 4, active: 3, recovery: 7, dmg: 9, posture: 12, reach: 40, arcDeg: 70,
    lunge: 220, chain: 'ink3', form: 'ink', kind: 'chain', shape: 'arc',
  },
  ink3: {
    startup: 5, active: 4, recovery: 9, dmg: 15, posture: 22, reach: 44, arcDeg: 90,
    lunge: 260, finisher: true, slam: true, form: 'ink', kind: 'slam', shape: 'circle',
  },
  inkSpin: {
    startup: 5, active: 4, recovery: 9, dmg: 13, posture: 20, reach: 42, arcDeg: 360,
    lunge: 130, form: 'ink', kind: 'spin', shape: 'circle',
  },
  yankCharge: {
    startup: 4, active: 4, recovery: 12, dmg: 8, posture: 16, reach: 104, arcDeg: 40,
    lunge: 0, form: 'ink', kind: 'charge', charge: true, maxCharge: 12, release: 'inkYank',
    shape: 'line',
  },
  inkYank: {
    startup: 2, active: 4, recovery: 10, dmg: 8, posture: 24, reach: 110, arcDeg: 44,
    lunge: 0, pull: true, guardBreak: true, form: 'ink', kind: 'yank', shape: 'line',
  },
  inkDash: {
    startup: 3, active: 6, recovery: 8, dmg: 10, posture: 14, reach: 42,
    lunge: 280, form: 'ink', kind: 'dashAttack', shape: 'arc', arcDeg: 360,
    hitWindows: [[3, 4], [6, 7]],
  },
};
