// Card art: small procedural pixel illustrations for boons, Sigils and
// sanctum choices. Each card gets a motif (drawn from its tag/element/id), a
// rarity ring and a few rune ticks/sparks derived from a hash of its id, so no
// two cards look the same. Rendered at 24x24 and scaled up nearest-neighbour.

import { pxRect, pxLine, pxCircle, pxRing, pxEllipse, pxDiamond } from './art.js';
import { ELEMENTS } from './elements.js';

const SIZE = 24;

const RARITY_HEX = {
  common: '#9aa8c8', rare: '#6fd0ff', element: '#ffcf6d', epic: '#d78aff',
};

const TAG_HEX = {
  burn: '#ff7a3c', chain: '#ffe66d', poise: '#c9a06a', mobility: '#6fe8c0',
  leech: '#ff5d7a', mark: '#c07aff', guard: '#6fb8ff',
};

function mix(hex, to, t) {
  const a = parseInt(hex.slice(1), 16);
  const b = parseInt(to.slice(1), 16);
  const r = Math.round(((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t);
  const g = Math.round(((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t);
  const bl = Math.round((a & 255) * (1 - t) + (b & 255) * t);
  return `rgb(${r},${g},${bl})`;
}

// ---------------------------------------------------------------- motifs
// Each motif draws inside a 24x24 box around (12,12) with a 4-color palette:
// d = shadow, m = main, l = light, h = highlight.
const MOTIFS = {
  flame(x, cx, cy, p) {
    pxCircle(x, cx, cy + 3, 5, p.d);
    pxCircle(x, cx, cy + 2, 4, p.m);
    pxCircle(x, cx, cy - 1, 3, p.l);
    pxRect(x, cx - 1, cy - 7, 2, 5, p.m);
    pxRect(x, cx, cy - 9, 1, 3, p.l);
    pxRect(x, cx - 1, cy + 3, 2, 2, p.h);
  },
  drop(x, cx, cy, p) {
    pxCircle(x, cx, cy + 3, 4, p.m);
    for (let i = 0; i < 5; i++) pxRect(x, cx - Math.floor(i / 2), cy - 2 - i, 1 + (i % 2), 1, p.m);
    pxCircle(x, cx - 1, cy + 2, 1.4, p.l);
    pxRect(x, cx, cy + 4, 1, 1, p.h);
  },
  bolt(x, cx, cy, p) {
    const pts = [[2, -8], [-3, -1], [1, -1], [-2, 8], [4, 0], [0, 0]];
    for (let i = 0; i < pts.length - 1; i++) {
      pxLine(x, cx + pts[i][0], cy + pts[i][1], cx + pts[i + 1][0], cy + pts[i + 1][1], 2, p.l);
    }
    pxLine(x, cx + 2, cy - 8, cx - 3, cy - 1, 1, p.h);
  },
  stone(x, cx, cy, p) {
    pxDiamond(x, cx - 3, cy + 3, 4, 3, p.d);
    pxDiamond(x, cx + 3, cy + 2, 4, 3, p.m);
    pxDiamond(x, cx, cy - 3, 4, 4, p.l);
    pxRect(x, cx - 1, cy - 5, 2, 2, p.h);
  },
  gust(x, cx, cy, p) {
    for (let i = 0; i < 3; i++) {
      const yy = cy - 4 + i * 4;
      for (let xx = -5; xx <= 4; xx++) pxRect(x, cx + xx, yy + (xx < -2 ? 1 : 0), 1, 1, i === 1 ? p.l : p.m);
      pxRect(x, cx + 5, yy - 1, 1, 2, p.l);
    }
  },
  eye(x, cx, cy, p) {
    pxDiamond(x, cx, cy, 9, 5, p.d);
    pxDiamond(x, cx, cy, 7, 3, p.m);
    pxCircle(x, cx, cy, 2.6, p.l);
    pxCircle(x, cx, cy, 1.2, p.h);
    pxRect(x, cx - 4, cy - 2, 1, 1, p.h);
  },
  heart(x, cx, cy, p) {
    pxCircle(x, cx - 3, cy - 2, 3, p.m);
    pxCircle(x, cx + 3, cy - 2, 3, p.m);
    for (let i = 0; i < 6; i++) pxRect(x, cx - 5 + i, cy + 1 + i, 10 - i * 2, 1, p.m);
    pxRect(x, cx - 2, cy - 4, 2, 2, p.l);
  },
  shield(x, cx, cy, p) {
    const rows = [[-6, 10], [-5, 12], [-4, 12], [-3, 10], [-2, 10], [-1, 8], [0, 6], [1, 4], [2, 2]];
    for (const [dy, w] of rows) pxRect(x, cx - w / 2, cy + dy, w, 1, p.m);
    pxRect(x, cx - 1, cy - 5, 2, 8, p.l);
    pxRect(x, cx - 4, cy - 2, 8, 2, p.l);
    pxRect(x, cx, cy - 4, 1, 5, p.h);
  },
  blade(x, cx, cy, p) {
    pxLine(x, cx - 6, cy + 6, cx + 5, cy - 5, 2, p.l);
    pxLine(x, cx - 7, cy + 3, cx - 3, cy + 7, 2, p.d);
    pxRect(x, cx + 4, cy - 8, 2, 3, p.h);
  },
  ring(x, cx, cy, p) {
    pxRing(x, cx, cy, 8, p.d);
    pxRing(x, cx, cy, 7, p.m);
    pxRing(x, cx, cy, 5, p.d);
    pxCircle(x, cx, cy, 2, p.l);
    pxRect(x, cx, cy - 9, 1, 2, p.h);
  },
  feather(x, cx, cy, p) {
    for (let i = 0; i < 10; i++) pxRect(x, cx - 5 + i, cy + 5 - i, 1, 1, p.d);
    for (let i = 0; i < 5; i++) {
      pxRect(x, cx - 2 + i, cy + 2 - i, 3, 1, p.m);
      pxRect(x, cx - 3 + i, cy + 3 - i, 2, 1, p.l);
    }
  },
  hourglass(x, cx, cy, p) {
    for (let i = 0; i < 6; i++) {
      pxRect(x, cx - 4 + i, cy - 6 + i, 8 - i * 2, 1, p.m);
      pxRect(x, cx - 4 + i, cy + 5 - i, 8 - i * 2, 1, p.m);
    }
    pxRect(x, cx - 2, cy - 6, 5, 1, p.l);
    pxRect(x, cx - 2, cy + 5, 5, 1, p.l);
    pxRect(x, cx - 1, cy, 2, 1, p.h);
  },
  skull(x, cx, cy, p) {
    pxCircle(x, cx, cy - 1, 6, p.m);
    pxRect(x, cx - 3, cy + 4, 6, 3, p.m);
    pxRect(x, cx - 4, cy - 2, 3, 3, p.d);
    pxRect(x, cx + 1, cy - 2, 3, 3, p.d);
    pxRect(x, cx - 1, cy + 2, 2, 2, p.d);
    pxRect(x, cx - 2, cy + 5, 1, 2, p.d);
    pxRect(x, cx + 1, cy + 5, 1, 2, p.d);
  },
  star(x, cx, cy, p) {
    pxDiamond(x, cx, cy, 2, 8, p.m);
    pxDiamond(x, cx, cy, 8, 2, p.m);
    pxDiamond(x, cx, cy, 1, 4, p.l);
    pxDiamond(x, cx, cy, 4, 1, p.l);
    pxRect(x, cx, cy, 1, 1, p.h);
  },
};

const BY_TAG = { burn: 'flame', chain: 'bolt', poise: 'stone', mobility: 'gust', leech: 'heart', mark: 'eye', guard: 'shield' };
const BY_ELEMENT = { fire: 'flame', water: 'drop', earth: 'stone', wind: 'gust', lightning: 'bolt', void: 'eye' };
const BY_REST = { heal: 'heart', reroll: 'star', vitality: 'shield' };
const BY_SIGIL = {
  vital_ember: 'heart', fleet_sigil: 'feather', war_sigil: 'blade', keen_sigil: 'eye',
  ward_sigil: 'shield', rift_sigil: 'ring', blood_sigil: 'drop', quick_sigil: 'hourglass',
};

function motifFor(card) {
  if (card.kind === 'rest') return BY_REST[card.id] || 'star';
  if (BY_SIGIL[card.id]) return BY_SIGIL[card.id];
  if (card.tag && BY_TAG[card.tag]) return BY_TAG[card.tag];
  if (card.element && BY_ELEMENT[card.element]) return BY_ELEMENT[card.element];
  return 'star';
}

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function palette(card) {
  const rc = card.accent || RARITY_HEX[card.rarity] || '#9aa8c8';
  const el = card.element && ELEMENTS[card.element];
  const base = el ? el.color : (card.accent || TAG_HEX[card.tag] || rc);
  const light = el ? el.light : mix(base, '#ffffff', 0.55);
  return { d: '#141a26', m: base, l: light, h: '#ffffff', ring: rc };
}

const CACHE = {};

/** A cached 24x24 canvas for a card ({id, tag, element, rarity, kind, accent}). */
export function cardIcon(card) {
  const key = `${card.id || ''}|${card.tag || ''}|${card.element || ''}|${card.rarity || ''}|${card.kind || ''}|${card.accent || ''}`;
  if (CACHE[key]) return CACHE[key];

  const c = document.createElement('canvas');
  c.width = SIZE;
  c.height = SIZE;
  const x = c.getContext('2d');
  x.imageSmoothingEnabled = false;
  const pal = palette(card);
  const h = hash(key);

  // medallion disc, lit from above
  pxCircle(x, 12, 12, 11, '#080b11');
  pxCircle(x, 12, 11, 10, '#0e1420');
  pxCircle(x, 12, 9, 7, '#141c2c');
  pxCircle(x, 12, 8, 4, '#1a2338');
  pxRing(x, 12, 12, 10, pal.ring);
  pxRing(x, 12, 12, 9, '#0b0f18');

  // rune ticks, count and phase unique per card
  const ticks = 4 + (h % 3);
  for (let i = 0; i < ticks; i++) {
    const a = (i / ticks) * Math.PI * 2 + (h % 11) * 0.09;
    pxRect(x, 12 + Math.cos(a) * 9.5, 12 + Math.sin(a) * 9.5, 1, 1, pal.ring);
  }

  const motif = motifFor(card);
  const pass = (cx, cy, p) => MOTIFS[motif](x, cx, cy, p);

  // drop shadow
  pass(13, 13, { d: 'rgba(0,0,0,0)', m: '#05070b', l: '#0a0e16', h: '#0a0e16' });
  // soft glow in the motif's own color
  x.globalAlpha = 0.14;
  for (const [ox, oy] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) {
    pass(12 + ox, 12 + oy, { d: 'rgba(0,0,0,0)', m: pal.m, l: pal.m, h: pal.m });
  }
  x.globalAlpha = 1;
  // body
  pass(12, 12, pal);
  // top-left rim
  x.globalAlpha = 0.38;
  pass(11, 11, { d: 'rgba(0,0,0,0)', m: pal.h, l: pal.h, h: pal.h });
  x.globalAlpha = 1;

  // accent sparkle, placed from the card hash
  const ax = 5 + (h % 4);
  const ay = 5 + ((h >> 4) % 4);
  pxDiamond(x, ax, ay, 1, 2, pal.l);
  pxRect(x, ax, ay, 1, 1, pal.h);

  // orbiting sparks, unique per card
  const sparks = 2 + (h % 3);
  for (let i = 0; i < sparks; i++) {
    const a = ((h >> (i * 3)) % 628) / 100;
    const r = 6 + (i % 3);
    pxRect(x, 12 + Math.cos(a) * r, 12 + Math.sin(a) * r, 1, 1, pal.l);
  }

  CACHE[key] = c;
  return c;
}

/** Draw a card's illustration at (cx,cy), `size` pixels square. */
export function drawCardIcon(ctx, card, cx, cy, size) {
  const c = cardIcon(card);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(c, Math.round(cx - size / 2), Math.round(cy - size / 2), size, size);
}
