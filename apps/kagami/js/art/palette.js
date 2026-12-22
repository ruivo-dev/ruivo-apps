// KAGAMI 3.0 master palette: Moonlit Lacquer.
// 30 colours from docs/kagami/redesign-3.0.md section 3.1, in seven ramps.
// Every pixel in the game is authored as an index into this table; nothing
// ships off-palette. The 2.0 names are kept as aliases so existing callers
// (combat, content, UI) keep working without edits.
//
// Ramps run dark -> light and hue-rotate on the way: night leans navy, never
// purple; warm surfaces go amber -> vermilion; the moon ramp is cold steel that
// ends near paper-white. Hero colours (vermilion + paper + bright sakura) are
// reserved: the world may not wear them.

// ---------------------------------------------------------------------------
// The 30. Canonical names.
// ---------------------------------------------------------------------------

export const PALETTE = {
  // Night / ink: shadow, sky, lacquer, the dark masses.
  night0: '#070a14',
  night1: '#0d1626',
  night2: '#15233b',
  night3: '#1f3352',
  // Steel / moon: stone, hair, blade, cold light.
  steel0: '#2c4a6b',
  steel1: '#49708f',
  steel2: '#7ba3bf',
  steel3: '#b4d3e6',
  steel4: '#e9f5fc',
  // Vermilion: torii, seals, the hero's haori.
  vermilion0: '#3f101c',
  vermilion1: '#7a1a2a',
  vermilion2: '#b82a31',
  vermilion3: '#e84a3c',
  vermilion4: '#ff8f66',
  // Gold / amber: lantern light, ritual metal.
  amber0: '#4d2c12',
  amber1: '#8a4e1c',
  amber2: '#cf8527',
  amber3: '#f6c453',
  amber4: '#ffe9a8',
  // Sakura / petal: blossoms, skin, blush.
  petal0: '#6e2947',
  petal1: '#a63e63',
  petal2: '#dd7695',
  petal3: '#f5b0c3',
  petal4: '#ffe3ea',
  // Foxfire / jade: reflection light, spirits, moss.
  fox0: '#0f3a37',
  fox1: '#1c6559',
  fox2: '#359c84',
  fox3: '#7fe0b8',
  fox4: '#d2fff0',
  // Paper: the one true white (text, seals, blade core).
  paper: '#fff8ec',
};

// 2.0 aliases -> 3.0 colours. Existing modules keep their authoring chars.
const ALIASES = {
  ink0: 'night0', ink1: 'night1', ink2: 'night2',
  plum0: 'night3', plum1: 'steel0',
  verm0: 'vermilion1', verm1: 'vermilion2', verm2: 'vermilion3', verm3: 'vermilion4',
  sak0: 'petal1', sak1: 'petal3', sak2: 'petal4',
  moon0: 'steel1', moon1: 'steel2', moon2: 'steel3', moon3: 'steel4',
  gold0: 'amber1', gold1: 'amber2', gold2: 'amber3', gold3: 'amber4',
  jade0: 'fox1', jade1: 'fox2', jade2: 'fox3', jade3: 'fox4',
  ind0: 'night0', ind1: 'night2', ind2: 'night3',
  skin0: 'petal1', skin1: 'petal2', skin2: 'petal3',
  water0: 'steel0', water1: 'steel2',
};
for (const [alias, target] of Object.entries(ALIASES)) {
  if (PALETTE[alias] === undefined) PALETTE[alias] = PALETTE[target];
}

// ---------------------------------------------------------------------------
// Ramps
// ---------------------------------------------------------------------------

export const RAMPS = {
  night: ['night0', 'night1', 'night2', 'night3'],
  steel: ['steel0', 'steel1', 'steel2', 'steel3', 'steel4'],
  vermilion: ['vermilion0', 'vermilion1', 'vermilion2', 'vermilion3', 'vermilion4'],
  amber: ['amber0', 'amber1', 'amber2', 'amber3', 'amber4'],
  petal: ['petal0', 'petal1', 'petal2', 'petal3', 'petal4'],
  foxfire: ['fox0', 'fox1', 'fox2', 'fox3', 'fox4'],
  paper: ['paper'],
  // 2.0 ramp names, resolved through the aliases so ramp('moon') still works.
  ink: ['ink0', 'ink1', 'ink2'],
  plum: ['plum0', 'plum1'],
  verm: ['verm0', 'verm1', 'verm2', 'verm3'],
  sakura: ['sak0', 'sak1', 'sak2'],
  moon: ['moon0', 'moon1', 'moon2', 'moon3'],
  gold: ['gold0', 'gold1', 'gold2', 'gold3'],
  jade: ['jade0', 'jade1', 'jade2', 'jade3'],
  indigo: ['ind0', 'ind1', 'ind2'],
  skin: ['skin0', 'skin1', 'skin2'],
  water: ['water0', 'water1'],
};

export const RAMP_NAMES = Object.keys(RAMPS);
export const COLOR_NAMES = Object.keys(PALETTE);

// The alias a canonical colour replaced, so UI code written for 2.0 names can
// still ask "what is moon2?" and get the same pixel as steel3.
const ALIAS_OF = {};
for (const [alias, target] of Object.entries(ALIASES)) {
  if (!ALIAS_OF[target]) ALIAS_OF[target] = alias;
}

const NAME_BY_HEX = new Map();
for (const n of COLOR_NAMES) {
  const hex = PALETTE[n].toLowerCase();
  if (!NAME_BY_HEX.has(hex)) NAME_BY_HEX.set(hex, n);
}
const RAMP_OF = new Map();
for (const [name, list] of Object.entries(RAMPS)) {
  for (const colorName of list) if (!RAMP_OF.has(colorName)) RAMP_OF.set(colorName, name);
}

export function isColorName(value) {
  return Object.prototype.hasOwnProperty.call(PALETTE, value);
}

/** Resolve a palette name to hex. Hex strings pass through unchanged. */
export function color(name) {
  return PALETTE[name] ?? name;
}

export function nameOf(hex) {
  return NAME_BY_HEX.get(String(hex).toLowerCase()) ?? null;
}

/** A copy of a named ramp, dark -> light. */
export function ramp(name) {
  const list = RAMPS[name];
  if (!list) throw new Error(`unknown ramp: ${name}`);
  return list.slice();
}

export function hexToRgb(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgbToHex(r, g, b) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

export function luminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

export function mix(a, b, t = 0.5) {
  const ca = hexToRgb(color(a));
  const cb = hexToRgb(color(b));
  return rgbToHex(
    ca.r + (cb.r - ca.r) * t,
    ca.g + (cb.g - ca.g) * t,
    ca.b + (cb.b - ca.b) * t,
  );
}

export function distance(a, b) {
  const ca = hexToRgb(color(a));
  const cb = hexToRgb(color(b));
  // Weighted to keep perceived value close; hue matters less than brightness.
  const dr = (ca.r - cb.r) / 255;
  const dg = (ca.g - cb.g) / 255;
  const db = (ca.b - cb.b) / 255;
  return dr * dr * 2 + dg * dg * 4 + db * db;
}

/** Nearest master-palette colour name to any hex. */
export function nearest(hex, filter = null) {
  const pool = filter ? COLOR_NAMES.filter(filter) : COLOR_NAMES;
  let best = pool[0];
  let bestD = Infinity;
  for (const n of pool) {
    const d = distance(hex, PALETTE[n]);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

/**
 * Palette-aware shade: step along the colour's own ramp instead of adding grey.
 * Positive steps lighten, negative steps darken, clamped at the ramp ends.
 */
export function shade(colorName, steps) {
  const name = isColorName(colorName) ? colorName : nearest(colorName);
  const rampName = RAMP_OF.get(name);
  if (!rampName) return name;
  const list = RAMPS[rampName];
  const i = list.indexOf(name);
  if (i < 0) return name;
  const j = Math.max(0, Math.min(list.length - 1, i + Math.round(steps)));
  return list[j];
}

/** Canonical 3.0 name for any alias or hex. */
export function canonical(name) {
  if (!isColorName(name)) return nearest(name);
  const rampName = RAMP_OF.get(name);
  if (!rampName) return name;
  const list = RAMPS[rampName];
  return list.includes(name) ? name : list.find((c) => c === name) || name;
}

// ---------------------------------------------------------------------------
// Reflection: same drawing, different light.
//
// The living world is warm lacquer under a cold moon. The reflection keeps the
// composition but swaps the key: amber pools become foxfire, vermilion cloth
// goes jade, sakura goes mint, and stone highlights turn bright so the mirror
// side reads *lit*, not merely tinted.
// ---------------------------------------------------------------------------

const CANON_REFLECTION = {
  night0: 'night0', night1: 'night1', night2: 'night2', night3: 'fox0',
  steel0: 'fox1', steel1: 'fox2', steel2: 'steel2', steel3: 'steel3', steel4: 'steel4',
  vermilion0: 'night2', vermilion1: 'fox1', vermilion2: 'fox2', vermilion3: 'fox3', vermilion4: 'fox4',
  amber0: 'night3', amber1: 'fox0', amber2: 'fox2', amber3: 'fox3', amber4: 'fox4',
  petal0: 'fox1', petal1: 'fox2', petal2: 'fox3', petal3: 'fox4', petal4: 'fox4',
  fox0: 'fox0', fox1: 'fox1', fox2: 'fox2', fox3: 'fox3', fox4: 'fox4',
  paper: 'steel4',
};

export const REFLECTION_MAP = { ...CANON_REFLECTION };
for (const [alias, target] of Object.entries(ALIASES)) {
  if (REFLECTION_MAP[alias] === undefined) REFLECTION_MAP[alias] = CANON_REFLECTION[target] ?? target;
}

export function reflectName(name) {
  if (!isColorName(name)) return nearest(name);
  return REFLECTION_MAP[name] ?? name;
}

export function reflect(hex) {
  return PALETTE[reflectName(nearest(hex))];
}

/** Map a char -> colour-name legend into its reflection counterpart. */
export function reflectLegend(legend) {
  const out = {};
  for (const [key, value] of Object.entries(legend)) {
    out[key] = isColorName(value) ? reflectName(value) : nearest(value);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Ordered dither
// ---------------------------------------------------------------------------

/** Ordered 4x4 Bayer matrix, values 0..15. */
export const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

export function bayer(x, y) {
  return (BAYER4[y & 3][x & 3] + 0.5) / 16;
}

/** True when a pixel at (x, y) should show for an alpha in 0..1. */
export function ditherOn(x, y, alpha) {
  if (alpha >= 1) return true;
  if (alpha <= 0) return false;
  return alpha > bayer(x, y);
}
