// KAGAMI master palette.
// The 32 colours from docs/kagami/art-direction.md section 2. Every pixel in
// the game is authored as an index into this table; nothing ships off-palette.

export const PALETTE = {
  ink0: '#0b0a12',
  ink1: '#1b1526',
  ink2: '#2b1f3d',
  plum0: '#3d2a55',
  plum1: '#5a3f77',
  verm0: '#7a1f2b',
  verm1: '#b8332f',
  verm2: '#e8503a',
  verm3: '#ff8a5c',
  sak0: '#c96f8a',
  sak1: '#f4a7b9',
  sak2: '#ffd3dd',
  moon0: '#4a5670',
  moon1: '#8fa3c8',
  moon2: '#c9d8ee',
  moon3: '#f2f7ff',
  gold0: '#6b4a1f',
  gold1: '#a8752e',
  gold2: '#f2c14e',
  gold3: '#ffe6a1',
  jade0: '#24564d',
  jade1: '#3f8f7a',
  jade2: '#7fd6b2',
  jade3: '#c5ffe3',
  ind0: '#141d3d',
  ind1: '#1d2a5a',
  ind2: '#33478f',
  skin0: '#a8654e',
  skin1: '#d99a76',
  skin2: '#f0c6a8',
  water0: '#2a4f6e',
  water1: '#4f8fb0',
};

// Ramps run dark -> light. Hue shifts, never grey shifts.
export const RAMPS = {
  ink: ['ink0', 'ink1', 'ink2'],
  plum: ['plum0', 'plum1'],
  vermilion: ['verm0', 'verm1', 'verm2', 'verm3'],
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

const NAME_BY_HEX = new Map(COLOR_NAMES.map((n) => [PALETTE[n].toLowerCase(), n]));
const RAMP_OF = new Map();
for (const [name, list] of Object.entries(RAMPS)) {
  for (const colorName of list) RAMP_OF.set(colorName, name);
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
  const j = Math.max(0, Math.min(list.length - 1, i + Math.round(steps)));
  return list[j];
}

/**
 * The reflection world: same drawing, different light. Key light turns foxfire,
 * shadows turn indigo, warm accents cool down. Hand-tuned per master colour so
 * the mirrored shrine still reads as the same place.
 */
export const REFLECTION_MAP = {
  ink0: 'ind0', ink1: 'ind0', ink2: 'ind1',
  plum0: 'ind1', plum1: 'ind2',
  verm0: 'ind2', verm1: 'jade0', verm2: 'jade1', verm3: 'jade2',
  sak0: 'jade1', sak1: 'jade2', sak2: 'jade3',
  // Stone highlights turn foxfire: the reflection is lit, not just darkened.
  moon0: 'jade0', moon1: 'jade1', moon2: 'moon1', moon3: 'moon2',
  gold0: 'ind2', gold1: 'jade0', gold2: 'jade2', gold3: 'jade3',
  jade0: 'jade0', jade1: 'jade1', jade2: 'jade2', jade3: 'jade3',
  ind0: 'ind0', ind1: 'ind1', ind2: 'ind2',
  skin0: 'plum1', skin1: 'moon0', skin2: 'moon1',
  water0: 'ind1', water1: 'jade0',
};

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
