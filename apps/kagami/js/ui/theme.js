// KAGAMI UI - shared visual language.
//
// Lacquer panels, a 5x7 pixel face, and integer-only pixel primitives.
// Everything here is standalone: it depends on no other workstream. When
// art/palette.js is available, callers may pass it as `art` and the UI will
// prefer its PALETTE over the local copy of the art-bible master palette.

// ---------------------------------------------------------------------------
// Palette (docs/kagami/art-direction.md section 2)
// ---------------------------------------------------------------------------

// Moonlit Lacquer (KAGAMI 3.0): the 30-colour master set, kept in sync with
// js/art/palette.js. This module stays standalone, so it carries its own copy
// of the hex values plus the 2.0 aliases the UI was written against.
export const PALETTE = Object.freeze({
  // 3.0 canonical
  night0: '#070a14', night1: '#0d1626', night2: '#15233b', night3: '#1f3352',
  steel0: '#2c4a6b', steel1: '#49708f', steel2: '#7ba3bf', steel3: '#b4d3e6', steel4: '#e9f5fc',
  vermilion0: '#3f101c', vermilion1: '#7a1a2a', vermilion2: '#b82a31', vermilion3: '#e84a3c', vermilion4: '#ff8f66',
  amber0: '#4d2c12', amber1: '#8a4e1c', amber2: '#cf8527', amber3: '#f6c453', amber4: '#ffe9a8',
  petal0: '#6e2947', petal1: '#a63e63', petal2: '#dd7695', petal3: '#f5b0c3', petal4: '#ffe3ea',
  fox0: '#0f3a37', fox1: '#1c6559', fox2: '#359c84', fox3: '#7fe0b8', fox4: '#d2fff0',
  paper: '#fff8ec',
  // 2.0 aliases
  ink0: '#070a14', ink1: '#0d1626', ink2: '#15233b',
  plum0: '#1f3352', plum1: '#2c4a6b',
  verm0: '#7a1a2a', verm1: '#b82a31', verm2: '#e84a3c', verm3: '#ff8f66',
  sakura0: '#a63e63', sakura1: '#f5b0c3', sakura2: '#ffe3ea',
  moon0: '#49708f', moon1: '#7ba3bf', moon2: '#b4d3e6', moon3: '#e9f5fc',
  gold0: '#8a4e1c', gold1: '#cf8527', gold2: '#f6c453', gold3: '#ffe9a8',
  jade0: '#1c6559', jade1: '#359c84', jade2: '#7fe0b8', jade3: '#d2fff0',
  indigo0: '#070a14', indigo1: '#15233b', indigo2: '#1f3352',
  skin0: '#a63e63', skin1: '#dd7695', skin2: '#f5b0c3',
  water0: '#2c4a6b', water1: '#7ba3bf',
});

// Semantic tokens. Colours always come from the master palette.
export const UI = Object.freeze({
  bg: PALETTE.ink0,
  panel: PALETTE.ink1,
  panelDeep: PALETTE.ink0,
  edge: PALETTE.gold1,
  edgeHi: PALETTE.gold2,
  text: PALETTE.moon3,
  textDim: PALETTE.moon1,
  textFaint: PALETTE.moon0,
  accent: PALETTE.verm2,
  accentDeep: PALETTE.verm1,
  good: PALETTE.jade2,
  warn: PALETTE.gold2,
  danger: PALETTE.verm2,
  paper: PALETTE.moon3,
  ink: PALETTE.ink1,
});

// 85% lacquer fill, per art direction section 9.
export const PANEL_FILL = '#1b1526D9';
export const PANEL_DEEP = '#0b0a12E6';

export function resolvePalette(art) {
  return (art && art.PALETTE) || (art && art.palette) || PALETTE;
}

// ---------------------------------------------------------------------------
// 5x7 pixel face
// ---------------------------------------------------------------------------
// Rows are top-to-bottom, '#' is ink. Lowercase keeps a 5-row x-height with a
// sixth row for descenders. Uppercase and digits span the full 7 rows.

const RAW_FONT = {
  A: '01110/10001/10001/11111/10001/10001/10001',
  B: '11110/10001/10001/11110/10001/10001/11110',
  C: '01110/10001/10000/10000/10000/10001/01110',
  D: '11110/10001/10001/10001/10001/10001/11110',
  E: '11111/10000/10000/11110/10000/10000/11111',
  F: '11111/10000/10000/11110/10000/10000/10000',
  G: '01110/10001/10000/10111/10001/10001/01110',
  H: '10001/10001/10001/11111/10001/10001/10001',
  I: '11111/00100/00100/00100/00100/00100/11111',
  J: '00111/00010/00010/00010/00010/10010/01100',
  K: '10001/10010/10100/11000/10100/10010/10001',
  L: '10000/10000/10000/10000/10000/10000/11111',
  M: '10001/11011/10101/10101/10001/10001/10001',
  N: '10001/11001/10101/10011/10001/10001/10001',
  O: '01110/10001/10001/10001/10001/10001/01110',
  P: '11110/10001/10001/11110/10000/10000/10000',
  Q: '01110/10001/10001/10001/10101/10010/01101',
  R: '11110/10001/10001/11110/10100/10010/10001',
  S: '01111/10000/10000/01110/00001/00001/11110',
  T: '11111/00100/00100/00100/00100/00100/00100',
  U: '10001/10001/10001/10001/10001/10001/01110',
  V: '10001/10001/10001/10001/10001/01010/00100',
  W: '10001/10001/10001/10101/10101/11011/10001',
  X: '10001/10001/01010/00100/01010/10001/10001',
  Y: '10001/10001/01010/00100/00100/00100/00100',
  Z: '11111/00001/00010/00100/01000/10000/11111',
  a: '00000/00000/01110/00001/01111/10001/01111',
  b: '10000/10000/11110/10001/10001/10001/11110',
  c: '00000/00000/01110/10001/10000/10001/01110',
  d: '00001/00001/01111/10001/10001/10001/01111',
  e: '00000/00000/01110/10001/11111/10000/01110',
  f: '00110/01001/01000/11100/01000/01000/01000',
  g: '00000/00000/01111/10001/01111/00001/01110',
  h: '10000/10000/11110/10001/10001/10001/10001',
  i: '00100/00000/01100/00100/00100/00100/01110',
  j: '00010/00000/00110/00010/00010/10010/01100',
  k: '10000/10000/10010/10100/11000/10100/10010',
  l: '01100/00100/00100/00100/00100/00100/01110',
  m: '00000/00000/11010/10101/10101/10001/10001',
  n: '00000/00000/11110/10001/10001/10001/10001',
  o: '00000/00000/01110/10001/10001/10001/01110',
  p: '00000/00000/11110/10001/11110/10000/10000',
  q: '00000/00000/01111/10001/01111/00001/00001',
  r: '00000/00000/10110/11001/10000/10000/10000',
  s: '00000/00000/01111/10000/01110/00001/11110',
  t: '01000/01000/11100/01000/01000/01001/00110',
  u: '00000/00000/10001/10001/10001/10011/01101',
  v: '00000/00000/10001/10001/10001/01010/00100',
  w: '00000/00000/10001/10001/10101/10101/01010',
  x: '00000/00000/10001/01010/00100/01010/10001',
  y: '00000/00000/10001/10001/01111/00001/01110',
  z: '00000/00000/11111/00010/00100/01000/11111',
  0: '01110/10011/10101/10101/10101/11001/01110',
  1: '00100/01100/00100/00100/00100/00100/01110',
  2: '01110/10001/00001/00010/00100/01000/11111',
  3: '11110/00001/00001/01110/00001/00001/11110',
  4: '00010/00110/01010/10010/11111/00010/00010',
  5: '11111/10000/11110/00001/00001/10001/01110',
  6: '00110/01000/10000/11110/10001/10001/01110',
  7: '11111/00001/00010/00100/01000/01000/01000',
  8: '01110/10001/10001/01110/10001/10001/01110',
  9: '01110/10001/10001/01111/00001/00010/01100',
  ' ': '00000/00000/00000/00000/00000/00000/00000',
  '.': '00000/00000/00000/00000/00000/00110/00110',
  ',': '00000/00000/00000/00000/00110/00110/01100',
  ':': '00000/00110/00110/00000/00110/00110/00000',
  ';': '00000/00110/00110/00000/00110/00110/01100',
  '!': '00100/00100/00100/00100/00100/00000/00100',
  '?': '01110/10001/00001/00010/00100/00000/00100',
  "'": '00100/00100/01000/00000/00000/00000/00000',
  '"': '01010/01010/10100/00000/00000/00000/00000',
  '-': '00000/00000/00000/11111/00000/00000/00000',
  '+': '00000/00100/00100/11111/00100/00100/00000',
  '/': '00001/00010/00010/00100/01000/01000/10000',
  '\\': '10000/01000/01000/00100/00010/00010/00001',
  '(': '00010/00100/01000/01000/01000/00100/00010',
  ')': '01000/00100/00010/00010/00010/00100/01000',
  '[': '01110/01000/01000/01000/01000/01000/01110',
  ']': '01110/00010/00010/00010/00010/00010/01110',
  '<': '00010/00100/01000/10000/01000/00100/00010',
  '>': '01000/00100/00010/00001/00010/00100/01000',
  '=': '00000/00000/11111/00000/11111/00000/00000',
  '%': '11001/11010/00010/00100/01000/01011/10011',
  '&': '01100/10010/10100/01000/10101/10010/01101',
  '*': '00000/10101/01110/11111/01110/10101/00000',
  '#': '01010/01010/11111/01010/11111/01010/01010',
  '@': '01110/10001/10111/10101/10111/10000/01110',
  '_': '00000/00000/00000/00000/00000/00000/11111',
  '|': '00100/00100/00100/00100/00100/00100/00100',
  '~': '00000/00000/01000/10101/00010/00000/00000',
  '^': '00100/01010/10001/00000/00000/00000/00000',
  '·': '00000/00000/00000/00100/00000/00000/00000',
  '×': '00000/10001/01010/00100/01010/10001/00000',
  '•': '00000/00000/01110/01110/01110/00000/00000',
};

const FONT = Object.create(null);
for (const key of Object.keys(RAW_FONT)) {
  FONT[key] = RAW_FONT[key].split('/');
}

export const FONT_HEIGHT = 7;
export const FONT_WIDTH = 5;

function glyphFor(code) {
  const ch = String.fromCharCode(code);
  const direct = FONT[ch];
  if (direct) return direct;
  if (code < 128) {
    if (ch >= 'a' && ch <= 'z') return FONT[ch.toUpperCase()] || FONT['?'];
    if (ch >= 'A' && ch <= 'Z') return FONT[ch.toLowerCase()] || FONT['?'];
  }
  return FONT['?'];
}

export function textWidth(text, scale = 1, spacing = 1) {
  if (!text || text.length === 0) return 0;
  return (text.length * (FONT_WIDTH + spacing) - spacing) * scale;
}

/**
 * Draw pixel text. Integer positions only.
 * align: 0 left, 1 centre, 2 right.
 */
export function drawText(ctx, text, x, y, color = UI.text, scale = 1, align = 0, spacing = 1) {
  if (!text || text.length === 0) return;
  let px = x | 0;
  if (align === 1) px = (x - (textWidth(text, scale, spacing) >> 1)) | 0;
  else if (align === 2) px = (x - textWidth(text, scale, spacing)) | 0;
  const py = y | 0;
  ctx.fillStyle = color;
  const step = (FONT_WIDTH + spacing) * scale;
  for (let i = 0; i < text.length; i++) {
    const glyph = glyphFor(text.charCodeAt(i));
    for (let row = 0; row < glyph.length; row++) {
      const line = glyph[row];
      let run = -1;
      for (let col = 0; col <= line.length; col++) {
        const on = col < line.length && line.charCodeAt(col) === 49;
        if (on && run < 0) run = col;
        else if (!on && run >= 0) {
          ctx.fillRect(px + run * scale, py + row * scale, (col - run) * scale, scale);
          run = -1;
        }
      }
    }
    px += step;
  }
}

export function drawTextShadow(ctx, text, x, y, color, shadow, scale = 1, align = 0) {
  drawText(ctx, text, x + scale, y + scale, shadow, scale, align);
  drawText(ctx, text, x, y, color, scale, align);
}

// ---------------------------------------------------------------------------
// Masks (small hand-authored pixel icons)
// ---------------------------------------------------------------------------

const RAW_MASKS = {
  petal: '..#..../..#.#../.#####./#######/.#####./..###../...#...',
  petalSmall: '.#./###/###/.#.',
  charm: '..###../.#####./##.#.##/###.###/##.#.##/.#####./..###..',
  magatama: '..##./.####/##.##/##.##/.####/..##./..#..',
  bell: '..#../.#.#./..#../.###./#...#/##.##/..#..',
  chain: '#..#./##.##/#..#./##.##/#..#./##.##/#..#.',
  mirror: '..###../.#...#./#..#..#/#..#..#/#..#..#/.#...#./..###..',
  shard: '....#./...##./..##../.####./..##../.##.../#.....',
  fox: '.#...#./##.#.##/#######/#.###.#/#######/.#.#.#./##...##',
  toriiSmall: '#######/#######/..###../.#.#.#./.#.#.#./.#.#.#./.#.#.#.',
  sealMoon: '..###../.#####./###.###/##...##/###.###/.#####./..###..',
};

const MASKS = Object.create(null);
for (const key of Object.keys(RAW_MASKS)) MASKS[key] = RAW_MASKS[key].split('/');

export function maskWidth(name) {
  const mask = MASKS[name];
  return mask ? mask[0].length : 0;
}

export function maskHeight(name) {
  const mask = MASKS[name];
  return mask ? mask.length : 0;
}

export function drawMask(ctx, name, x, y, color, scale = 1) {
  const mask = MASKS[name];
  if (!mask) return;
  ctx.fillStyle = color;
  const px = x | 0;
  const py = y | 0;
  for (let row = 0; row < mask.length; row++) {
    const line = mask[row];
    let run = -1;
    for (let col = 0; col <= line.length; col++) {
      const on = col < line.length && line.charCodeAt(col) === 35;
      if (on && run < 0) run = col;
      else if (!on && run >= 0) {
        ctx.fillRect(px + run * scale, py + row * scale, (col - run) * scale, scale);
        run = -1;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Pixel primitives
// ---------------------------------------------------------------------------

export function clamp(value, lo, hi) {
  return value < lo ? lo : value > hi ? hi : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function hline(ctx, x, y, w, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x | 0, y | 0, w | 0, 1);
}

export function vline(ctx, x, y, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x | 0, y | 0, 1, h | 0);
}

/** Filled pixel circle built from integer scanlines. */
export function pixelCircle(ctx, cx, cy, r, color) {
  ctx.fillStyle = color;
  const x0 = cx | 0;
  const y0 = cy | 0;
  const rr = r | 0;
  for (let dy = -rr; dy <= rr; dy++) {
    const span = Math.floor(Math.sqrt(rr * rr - dy * dy));
    ctx.fillRect(x0 - span, y0 + dy, span * 2 + 1, 1);
  }
}

/** Pixel ring (annulus) without painting the interior. */
export function pixelRing(ctx, cx, cy, r, thickness, color) {
  ctx.fillStyle = color;
  const x0 = cx | 0;
  const y0 = cy | 0;
  const rr = r | 0;
  const inner = Math.max(0, rr - (thickness | 0));
  for (let dy = -rr; dy <= rr; dy++) {
    const outer = Math.floor(Math.sqrt(rr * rr - dy * dy));
    const inside = Math.abs(dy) <= inner ? Math.floor(Math.sqrt(inner * inner - dy * dy)) : -1;
    if (inside < 0) {
      ctx.fillRect(x0 - outer, y0 + dy, outer * 2 + 1, 1);
    } else {
      ctx.fillRect(x0 - outer, y0 + dy, outer - inside, 1);
      ctx.fillRect(x0 + inside + 1, y0 + dy, outer - inside, 1);
    }
  }
}

/**
 * Crescent moon. `offset` pushes the cut-out circle toward +x, making the
 * crescent open to the left like a waning moon.
 */
export function crescent(ctx, cx, cy, r, color, offset = 0.45, cut = 0.82) {
  ctx.fillStyle = color;
  const x0 = cx | 0;
  const y0 = cy | 0;
  const rr = r;
  const ir = r * cut;
  const ix = x0 + r * offset;
  const iy = y0 - r * 0.1;
  for (let dy = -Math.ceil(rr); dy <= Math.ceil(rr); dy++) {
    const outer = Math.sqrt(Math.max(0, rr * rr - dy * dy));
    const innerDy = dy + (y0 - iy);
    const inner = Math.abs(innerDy) <= ir ? Math.sqrt(Math.max(0, ir * ir - innerDy * innerDy)) : -1;
    if (inner < 0) {
      ctx.fillRect(x0 - Math.floor(outer), y0 + dy, Math.floor(outer) * 2 + 1, 1);
    } else {
      const left = Math.max(x0 - Math.floor(outer), ix - inner);
      const right = Math.min(x0 + Math.floor(outer), ix + inner);
      // crescent is the moon minus the offset circle
      ctx.fillRect(x0 - Math.floor(outer), y0 + dy, Math.max(0, left - (x0 - Math.floor(outer))), 1);
      if (right < x0 + Math.floor(outer)) {
        ctx.fillRect(Math.ceil(right), y0 + dy, x0 + Math.floor(outer) - Math.ceil(right) + 1, 1);
      }
    }
  }
}

export function pixelTriangle(ctx, x, y, dir, size, color) {
  ctx.fillStyle = color;
  for (let i = 0; i < size; i++) {
    if (dir === 1) ctx.fillRect(x + i, y - i, 1, i * 2 + 1);
    else if (dir === -1) ctx.fillRect(x - i, y - i, 1, i * 2 + 1);
    else if (dir === 2) ctx.fillRect(x - i, y + i, i * 2 + 1, 1);
    else ctx.fillRect(x - i, y - i, i * 2 + 1, 1);
  }
}

// ---------------------------------------------------------------------------
// Lacquer surfaces
// ---------------------------------------------------------------------------

/**
 * Lacquer panel: Ink 1 at 85%, 1 px Gold 1 border, Gold 2 corner ornaments,
 * inner 1 px Moon 0. Square corners only.
 */
export function panel(ctx, x, y, w, h, p = UI, ornaments = true) {
  const px = x | 0;
  const py = y | 0;
  const pw = w | 0;
  const ph = h | 0;
  ctx.fillStyle = PANEL_FILL;
  ctx.fillRect(px, py, pw, ph);
  ctx.fillStyle = p.edge;
  ctx.fillRect(px, py, pw, 1);
  ctx.fillRect(px, py + ph - 1, pw, 1);
  ctx.fillRect(px, py, 1, ph);
  ctx.fillRect(px + pw - 1, py, 1, ph);
  ctx.fillStyle = p.textFaint;
  ctx.fillRect(px + 2, py + 2, pw - 4, 1);
  ctx.fillRect(px + 2, py + ph - 3, pw - 4, 1);
  ctx.fillRect(px + 2, py + 2, 1, ph - 4);
  ctx.fillRect(px + pw - 3, py + 2, 1, ph - 4);
  if (ornaments) {
    ctx.fillStyle = p.edgeHi;
    const c = 4;
    ctx.fillRect(px, py, c, 1);
    ctx.fillRect(px, py, 1, c);
    ctx.fillRect(px + pw - c, py, c, 1);
    ctx.fillRect(px + pw - 1, py, 1, c);
    ctx.fillRect(px, py + ph - 1, c, 1);
    ctx.fillRect(px, py + ph - c, 1, c);
    ctx.fillRect(px + pw - c, py + ph - 1, c, 1);
    ctx.fillRect(px + pw - 1, py + ph - c, 1, c);
  }
}

export function divider(ctx, x, y, w, p = UI) {
  hline(ctx, x, y, w, p.edge);
  hline(ctx, x + 1, y + 1, w - 2, p.textFaint);
}

/** Vermilion seal used as the menu cursor. */
export function seal(ctx, x, y, size, p = UI, active = true) {
  const fill = active ? p.accentDeep : p.panel;
  ctx.fillStyle = fill;
  ctx.fillRect(x | 0, y | 0, size | 0, size | 0);
  ctx.fillStyle = active ? p.accent : p.textFaint;
  ctx.fillRect(x, y, size, 1);
  ctx.fillRect(x, y + size - 1, size, 1);
  ctx.fillRect(x, y, 1, size);
  ctx.fillRect(x + size - 1, y, 1, size);
  drawMask(ctx, 'sealMoon', x + ((size - 7) >> 1), y + ((size - 7) >> 1), active ? p.paper : p.textDim, 1);
}

export function torii(ctx, x, y, w, h, p = UI, lit = false) {
  const post = Math.max(2, Math.round(w * 0.09));
  const top = Math.max(2, Math.round(h * 0.14));
  const beam = Math.max(2, Math.round(h * 0.1));
  const color = lit ? p.accent : p.accentDeep;
  const cap = lit ? p.edgeHi : p.edge;
  // top lintel with upturned ends
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, top);
  ctx.fillRect(x - 2, y - 1, 2, top + 1);
  ctx.fillRect(x + w, y - 1, 2, top + 1);
  // second beam
  ctx.fillRect(x + Math.round(w * 0.08), y + top + 2, Math.round(w * 0.84), beam);
  // pillars
  ctx.fillRect(x + Math.round(w * 0.16), y + top, post, h - top);
  ctx.fillRect(x + w - Math.round(w * 0.16) - post, y + top, post, h - top);
  // caps
  ctx.fillStyle = cap;
  ctx.fillRect(x, y, w, 1);
  ctx.fillRect(x + Math.round(w * 0.16), y + top, post, 1);
  ctx.fillRect(x + w - Math.round(w * 0.16) - post, y + top, post, 1);
}

/** Paper talisman slip with a folded corner and an ink mark. */
export function paperSlip(ctx, x, y, w, h, p = UI, mark = 'petal', active = true) {
  const paper = active ? p.paper : p.textFaint;
  ctx.fillStyle = paper;
  ctx.fillRect(x | 0, y | 0, w | 0, h | 0);
  ctx.fillStyle = active ? p.sakura1 : p.moon0;
  ctx.fillRect(x, y, w, 2);
  ctx.fillRect(x, y + h - 2, w, 2);
  // folded corner
  ctx.fillStyle = p.panel;
  ctx.fillRect(x + w - 3, y, 3, 3);
  ctx.fillStyle = p.edge;
  ctx.fillRect(x + w - 4, y + 3, 1, 1);
  ctx.fillRect(x + w - 3, y + 3, 1, 1);
  drawMask(ctx, mark, x + ((w - maskWidth(mark)) >> 1), y + ((h - maskHeight(mark)) >> 1), active ? p.verm1 : p.moon0, 1);
}

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

const STAGES = ['Vermilion Shrine', 'Bamboo Sea of Clouds', 'Inkwell Depths', 'Moonmirror Sanctum'];
const CHECKPOINT_WORDS = ['Gate', 'Bell Pavilion', 'Moonmirror Hall', 'Cloud Pier', 'Koi Steps', 'Brush Gate', 'Paper Ward', 'Ink Well', 'Sanctum Door', 'Folding Screen'];

const STAGE_INDEX = { shrine: 0, bamboo: 1, inkwell: 2, sanctum: 3 };

export function stageName(id) {
  const index = STAGE_INDEX[id];
  return STAGES[index === undefined ? 0 : index];
}

export function checkpointName(id) {
  if (!id) return CHECKPOINT_WORDS[0];
  const found = CHECKPOINT_WORDS.find((word) => word.toLowerCase().replace(/[^a-z]/g, '') === String(id).toLowerCase().replace(/[^a-z]/g, ''));
  return found || String(id);
}

export function formatTime(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = m < 10 ? '0' + m : '' + m;
  const ss = sec < 10 ? '0' + sec : '' + sec;
  return h > 0 ? h + ':' + mm + ':' + ss : mm + ':' + ss;
}

// ---------------------------------------------------------------------------
// Seeded RNG (UI-local; core/rng.js can be injected when integrated)
// ---------------------------------------------------------------------------

export function createRng(seed = 7) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(value) {
  let h = 2166136261;
  const s = String(value);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
