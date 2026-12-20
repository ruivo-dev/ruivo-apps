// 5x7 pixel font and the hand-cut 9 px brush title face.
// Uppercase-only by design: 5x7 has no descender row, so lowercase input is
// folded to caps rather than faked. Text is baked into small glyph canvases
// once per (glyph, colour, scale) and then blitted.

import { color } from './palette.js';

const G = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#...#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#...#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  0: ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  1: ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  2: ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  3: ['#####', '...#.', '..#..', '...#.', '....#', '#...#', '.###.'],
  4: ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  5: ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  6: ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
  7: ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  8: ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  9: ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.....', '..#..'],
  ',': ['.....', '.....', '.....', '.....', '.....', '..#..', '.#...'],
  ':': ['.....', '..#..', '.....', '.....', '.....', '..#..', '.....'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  '?': ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..'],
  '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  '/': ['....#', '....#', '...#.', '..#..', '.#...', '#....', '#....'],
  "'": ['..#..', '..#..', '.....', '.....', '.....', '.....', '.....'],
  '"': ['.#.#.', '.#.#.', '.....', '.....', '.....', '.....', '.....'],
  '...': ['.....', '.....', '.....', '.....', '.....', '.....', '#.#.#'],
  '>': ['.....', '.#...', '..#..', '...#.', '..#..', '.#...', '.....'],
  '<': ['.....', '...#.', '..#..', '.#...', '..#..', '...#.', '.....'],
  '[': ['..##.', '..#..', '..#..', '..#..', '..#..', '..#..', '..##.'],
  ']': ['.##..', '..#..', '..#..', '..#..', '..#..', '..#..', '.##..'],
  '(': ['...#.', '..#..', '.#...', '.#...', '.#...', '..#..', '...#.'],
  ')': ['.#...', '..#..', '...#.', '...#.', '...#.', '..#..', '.#...'],
  '%': ['##..#', '##.#.', '..#..', '.#...', '#..##', '..###', '.....'],
  '#': ['.#.#.', '.#.#.', '#####', '.#.#.', '#####', '.#.#.', '.#.#.'],
  '*': ['.....', '#.#.#', '.###.', '#####', '.###.', '#.#.#', '.....'],
  '=': ['.....', '.....', '#####', '.....', '#####', '.....', '.....'],
  '~': ['.....', '.....', '.##.#', '#..#.', '.....', '.....', '.....'],
  '|': ['..#..', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  '_': ['.....', '.....', '.....', '.....', '.....', '.....', '#####'],
  '&': ['.##..', '#..#.', '#.#..', '.#...', '#.#.#', '#..#.', '.##.#'],
};

export const FONT = {
  w: 5,
  h: 7,
  spacing: 1,
  glyphs: G,
};

const FOLD = {
  '…': '...',
  '’': "'",
  '‘': "'",
  '“': '"',
  '”': '"',
  '–': '-',
  '—': '-',
  '·': '.',
  '×': 'x',
};

export function glyphFor(ch) {
  const up = ch.toUpperCase();
  if (G[up]) return G[up];
  if (FOLD[ch] && G[FOLD[ch]]) return G[FOLD[ch]];
  return G['?'];
}

export function textWidth(str, { scale = 1, spacing = 1 } = {}) {
  if (!str.length) return 0;
  return (str.length * (FONT.w + spacing) - spacing) * scale;
}

export function textHeight(str, { scale = 1 } = {}) {
  return FONT.h * scale;
}

const glyphCache = new Map();

function glyphCanvas(ch, fill, scale) {
  const key = `${ch}|${fill}|${scale}`;
  const hit = glyphCache.get(key);
  if (hit) return hit;
  if (typeof document === 'undefined') return null;
  const rows = glyphFor(ch);
  const c = document.createElement('canvas');
  c.width = FONT.w * scale;
  c.height = FONT.h * scale;
  const ctx = c.getContext('2d');
  ctx.fillStyle = color(fill);
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < rows[y].length; x++) {
      if (rows[y][x] === '#') ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  }
  glyphCache.set(key, c);
  return c;
}

/**
 * Draw a line of text. (x, y) is the top-left of the first glyph cell.
 * Returns the advance width so callers can chain runs.
 */
export function drawText(ctx, str, x = 0, y = 0, opts = {}) {
  const {
    color: fill = 'moon3',
    scale = 1,
    spacing = 1,
    shadow = null,
    align = 'left',
    alpha = 1,
  } = opts;
  const s = String(str);
  const w = textWidth(s, { scale, spacing });
  let px = Math.round(x);
  if (align === 'center') px -= Math.floor(w / 2);
  else if (align === 'right') px -= w;
  const py = Math.round(y);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (alpha !== 1) ctx.globalAlpha = alpha;
  if (shadow) {
    let sx = px + scale;
    for (const ch of s) {
      const c = glyphCanvas(ch, shadow, scale);
      if (c) ctx.drawImage(c, sx, py + scale);
      sx += (FONT.w + spacing) * scale;
    }
  }
  for (const ch of s) {
    const c = glyphCanvas(ch, fill, scale);
    if (c) ctx.drawImage(c, px, py);
    px += (FONT.w + spacing) * scale;
  }
  ctx.restore();
  return w;
}

/** Word-wrap into lines no wider than maxWidth (pixels at the given scale). */
export function wrapText(str, maxWidth, { scale = 1, spacing = 1 } = {}) {
  const words = String(str).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && textWidth(next, { scale, spacing }) > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

// ---------------------------------------------------------------------------
// Brush title face. Hand-cut, 9 rows tall, uneven widths, chisel edges.
// ---------------------------------------------------------------------------

const BRUSH = {
  K: [
    '##....##.',
    '##...##..',
    '##..##...',
    '##.##....',
    '####.....',
    '##.##....',
    '##..##...',
    '##...##..',
    '##....##.',
  ],
  A: [
    '...##....',
    '...##....',
    '..####...',
    '..#.##...',
    '.##..##..',
    '.######..',
    '##....##.',
    '##....##.',
    '#......#.',
  ],
  G: [
    '..#####..',
    '.##...##.',
    '##.......',
    '##.......',
    '##..####.',
    '##....##.',
    '.##...##.',
    '..#####..',
    '.........',
  ],
  M: [
    '#.........#',
    '##.......##',
    '###.....###',
    '####...####',
    '##.##.##.##',
    '##..###..##',
    '##...#...##',
    '##.......##',
    '##.......##',
  ],
  I: [
    '.#####.',
    '...#...',
    '...#...',
    '...#...',
    '...#...',
    '...#...',
    '...#...',
    '.#####.',
    '.......',
  ],
  // Moon seal: a hand-cut crescent, used inside the vermilion title seal.
  moon: [
    '..#####..',
    '.####....',
    '####.....',
    '###......',
    '###......',
    '###......',
    '####.....',
    '.####....',
    '..#####..',
  ],
};

export const BRUSH_FACE = {
  h: 9,
  glyphs: BRUSH,
  advance(ch) {
    const g = BRUSH[ch];
    return g ? g[0].length + 2 : 0;
  },
};

export function brushWidth(str, scale = 1) {
  let w = 0;
  for (const ch of str) w += BRUSH_FACE.advance(ch) * scale;
  return w;
}

const brushCache = new Map();

function brushCanvas(ch, fill) {
  const key = `${ch}|${fill}`;
  const hit = brushCache.get(key);
  if (hit) return hit;
  if (typeof document === 'undefined') return null;
  const rows = BRUSH[ch];
  if (!rows) return null;
  const c = document.createElement('canvas');
  c.width = rows[0].length;
  c.height = rows.length;
  const ctx = c.getContext('2d');
  ctx.fillStyle = color(fill);
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < rows[y].length; x++) {
      if (rows[y][x] === '#') ctx.fillRect(x, y, 1, 1);
    }
  }
  brushCache.set(key, c);
  return c;
}

/** Draw the 9 px brush face at an integer scale. */
export function drawBrushText(ctx, str, x = 0, y = 0, { color: fill = 'moon3', scale = 1, alpha = 1 } = {}) {
  let px = Math.round(x);
  const py = Math.round(y);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (alpha !== 1) ctx.globalAlpha = alpha;
  for (const ch of str) {
    const c = brushCanvas(ch, fill);
    if (c) ctx.drawImage(c, px, py, c.width * scale, c.height * scale);
    px += BRUSH_FACE.advance(ch) * scale;
  }
  ctx.restore();
  return px - Math.round(x);
}
