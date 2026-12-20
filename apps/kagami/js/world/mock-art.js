// Placeholder art for the engine shell and the engine lab.
//
// WS-3 owns the real art pipeline (js/art/): palette, sprite compiler, tilesets,
// sprites, vfx. Everything here is engine-side mock art painted procedurally into
// cached canvases at boot, using only colours from the master palette
// (docs/kagami/art-direction.md §2). It exists so the engine can be developed,
// screenshotted and tested standalone; it is meant to be replaced wholesale.
//
// No binary assets: every pixel is code, as the art direction requires.

import { PAL, VIEW_W, VIEW_H, WALL_STEP } from '../core/constants.js';
import { makeCanvas, fillEllipse } from '../core/pixel.js';
import { hash2 } from '../core/math.js';

const R = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };

// ---------------------------------------------------------------------------
// Tilesets: char -> tile definition. Wall tiles are one height step tall.
// ---------------------------------------------------------------------------

export function makeTileSet(defs) {
  const tiles = {};
  for (const ch of Object.keys(defs)) tiles[ch.charCodeAt(0)] = defs[ch];
  return { tiles };
}

function groundDef(top, shade, rim, deco = null) { return { top, shade, rim, deco, height: 0 }; }
function wallDef(top, sideL, sideR, rim, base) { return { top, sideL, sideR, rim, base, height: 1 }; }

export const LIVING_TILES = makeTileSet({
  '.': groundDef(PAL.moon0, PAL.indigo1, PAL.moon1),
  ',': groundDef(PAL.plum0, PAL.ink2, PAL.plum1),
  'p': groundDef(PAL.moon1, PAL.indigo2, PAL.moon3),
  '~': groundDef(PAL.water0, PAL.indigo0, PAL.water1, [[-5, 7, 4, PAL.water1], [2, 10, 5, PAL.water1], [-1, 12, 2, PAL.water1]]),
  '=': groundDef(PAL.gold0, PAL.ink1, PAL.gold2, [[-6, 8, 3, PAL.gold1], [3, 11, 3, PAL.gold1]]),
  'f': groundDef(PAL.plum1, PAL.plum0, PAL.sakura1),
  ' ': groundDef(PAL.ink0, PAL.ink0, PAL.ink1),
  '#': wallDef(PAL.plum1, PAL.plum0, PAL.ink2, PAL.sakura1, PAL.ink0),
  'r': wallDef(PAL.verm1, PAL.verm0, PAL.ink1, PAL.verm2, PAL.ink0),
  's': wallDef(PAL.moon1, PAL.moon0, PAL.ink1, PAL.moon3, PAL.ink0),
});

export const REFLECTION_TILES = makeTileSet({
  '.': groundDef(PAL.indigo1, PAL.indigo0, PAL.indigo2),
  ',': groundDef(PAL.jade0, PAL.ink1, PAL.jade1),
  'p': groundDef(PAL.moon0, PAL.indigo1, PAL.moon2),
  '~': groundDef(PAL.indigo1, PAL.ink0, PAL.jade1, [[-4, 8, 3, PAL.jade1], [2, 11, 4, PAL.jade1]]),
  '=': groundDef(PAL.moon1, PAL.indigo2, PAL.moon3, [[-5, 8, 3, PAL.moon2], [2, 11, 4, PAL.moon2]]),
  'f': groundDef(PAL.jade0, PAL.indigo0, PAL.jade2),
  ' ': groundDef(PAL.ink0, PAL.ink0, PAL.indigo0),
  '#': wallDef(PAL.indigo2, PAL.indigo1, PAL.ink1, PAL.jade2, PAL.ink0),
  'r': wallDef(PAL.moon1, PAL.indigo2, PAL.ink1, PAL.moon3, PAL.ink0),
  's': wallDef(PAL.moon0, PAL.indigo1, PAL.ink1, PAL.moon1, PAL.ink0),
});

// ---------------------------------------------------------------------------
// Painting helpers
// ---------------------------------------------------------------------------

function hexRgb(hex) {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

// A 1px ink silhouette around every opaque pixel (boot-time readback only).
function outlineCanvas(c, color = PAL.ink1) {
  const g = c.getContext('2d');
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const w = c.width, h = c.height;
  const [rr, gg, bb] = hexRgb(color);
  const out = new Uint8ClampedArray(d);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] !== 0) continue;
      const near =
        (y > 0 && d[i - w * 4 + 3] > 0) ||
        (y < h - 1 && d[i + w * 4 + 3] > 0) ||
        (x > 0 && d[i - 4 + 3] > 0) ||
        (x < w - 1 && d[i + 4 + 3] > 0);
      if (near) { out[i] = rr; out[i + 1] = gg; out[i + 2] = bb; out[i + 3] = 255; }
    }
  }
  g.putImageData(new ImageData(out, w, h), 0, 0);
  return c;
}

function spriteFrom(canvas, { ax = canvas.width >> 1, ay = canvas.height - 1, shadow = null } = {}) {
  return { w: canvas.width, h: canvas.height, ax, ay, frames: [canvas], flipped: null, shadow };
}

// ---------------------------------------------------------------------------
// Hina placeholder: a 16x26 chibi painted pose by pose.
// ---------------------------------------------------------------------------

const HINA_W = 16, HINA_H = 26;

function paintHina({ bob = 0, leg = 0, lean = 0, dash = false } = {}) {
  const [c, g] = makeCanvas(HINA_W, HINA_H);
  const y = bob;
  const x = lean;

  // back hair: a rounded cap with two side locks that outlive the face
  R(g, 5 + x, 1 + y, 6, 2, PAL.plum0);
  R(g, 4 + x, 2 + y, 8, 4, PAL.plum0);
  R(g, 3 + x, 4 + y, 2, 7, PAL.plum0);
  R(g, 11 + x, 4 + y, 2, 7, PAL.plum0);
  R(g, 3 + x, 10 + y, 1, 2, PAL.plum0);
  R(g, 12 + x, 10 + y, 1, 2, PAL.plum0);

  // face + neck
  R(g, 5 + x, 3 + y, 6, 5, PAL.skin2);
  R(g, 7 + x, 8 + y, 2, 2, PAL.skin1);

  // fringe over the forehead
  R(g, 4 + x, 2 + y, 8, 2, PAL.plum1);
  R(g, 5 + x, 4 + y, 1, 1, PAL.plum1);
  R(g, 10 + x, 4 + y, 1, 1, PAL.plum1);
  // the moon-silver streak
  R(g, 9 + x, 1 + y, 2, 1, PAL.moon2);

  // eyes with a moon highlight, blush, mouth
  R(g, 6 + x, 5 + y, 1, 2, PAL.ink1);
  R(g, 9 + x, 5 + y, 1, 2, PAL.ink1);
  R(g, 6 + x, 5 + y, 1, 1, PAL.moon3);
  R(g, 9 + x, 5 + y, 1, 1, PAL.moon3);
  R(g, 5 + x, 6 + y, 1, 1, PAL.sakura0);
  R(g, 10 + x, 6 + y, 1, 1, PAL.sakura0);
  R(g, 7 + x, 7 + y, 2, 1, PAL.verm0);

  // haori: shoulders, sleeves, body
  R(g, 5 + x, 10 + y, 6, 3, PAL.verm1);
  R(g, 4 + x, 11 + y, 1, 4, PAL.verm0);
  R(g, 11 + x, 11 + y, 1, 4, PAL.verm0);
  R(g, 5 + x, 13 + y, 6, 3, PAL.verm1);
  R(g, 5 + x, 10 + y, 6, 1, PAL.verm2);
  R(g, 4 + x, 15 + y, 1, 1, PAL.skin1);
  R(g, 11 + x, 15 + y, 1, 1, PAL.skin1);
  // white under-robe in a V
  R(g, 7 + x, 10 + y, 1, 1, PAL.moon2);
  R(g, 9 + x, 10 + y, 1, 1, PAL.moon2);
  R(g, 8 + x, 11 + y, 1, 2, PAL.moon2);
  R(g, 7 + x, 12 + y, 1, 1, PAL.moon1);
  R(g, 9 + x, 12 + y, 1, 1, PAL.moon1);

  // obi, skirt
  R(g, 5 + x, 15 + y, 6, 2, PAL.gold1);
  R(g, 5 + x, 15 + y, 6, 1, PAL.gold2);
  R(g, 5 + x, 17 + y, 6, 2, PAL.moon1);
  R(g, 5 + x, 17 + y, 6, 1, PAL.moon2);

  // mirror on the hip
  R(g, 11 + x, 13 + y, 2, 2, PAL.gold2);
  R(g, 11 + x, 13 + y, 1, 1, PAL.moon3);

  // legs + boots
  const ly = 19;
  if (leg === 0) {
    R(g, 5 + x, ly + y, 2, 5, PAL.ink1); R(g, 9 + x, ly + y, 2, 4, PAL.ink1);
    R(g, 4 + x, ly + 4 + y, 3, 1, PAL.moon0); R(g, 9 + x, ly + 3 + y, 3, 1, PAL.moon0);
  } else if (leg === 1) {
    R(g, 6 + x, ly + y, 2, 5, PAL.ink1); R(g, 9 + x, ly + y, 2, 5, PAL.ink1);
    R(g, 5 + x, ly + 4 + y, 3, 1, PAL.moon0); R(g, 9 + x, ly + 4 + y, 3, 1, PAL.moon0);
  } else if (leg === 2) {
    R(g, 5 + x, ly + y, 2, 4, PAL.ink1); R(g, 9 + x, ly + y, 2, 5, PAL.ink1);
    R(g, 4 + x, ly + 3 + y, 3, 1, PAL.moon0); R(g, 9 + x, ly + 4 + y, 3, 1, PAL.moon0);
  } else {
    R(g, 6 + x, ly + y, 2, 5, PAL.ink1); R(g, 8 + x, ly + y, 2, 5, PAL.ink1);
    R(g, 5 + x, ly + 4 + y, 3, 1, PAL.moon0); R(g, 8 + x, ly + 4 + y, 3, 1, PAL.moon0);
  }

  // sleeve swing, one frame behind the legs
  R(g, 3 + x - (leg === 1 ? 1 : 0), 13 + y, 1, 3, PAL.verm0);
  R(g, 12 + x + (leg === 1 ? 1 : 0), 13 + y, 1, 3, PAL.verm0);

  if (dash) {
    // trailing scarf pixels
    R(g, 2, 12 + y, 2, 1, PAL.sakura1);
    R(g, 0, 13 + y, 2, 1, PAL.sakura0);
    R(g, 1, 11 + y, 1, 1, PAL.sakura2);
  }

  outlineCanvas(c);
  return c;
}

export function makePlayerSprites() {
  const wrap = (frames) => ({ w: HINA_W, h: HINA_H, ax: 8, ay: HINA_H - 1, frames, flipped: null, shadow: { rx: 5, ry: 2, color: 'rgba(11,10,18,0.5)' } });
  return {
    idle: wrap([paintHina({ bob: 0 }), paintHina({ bob: 1 })]),
    walk: wrap([
      paintHina({ leg: 0 }),
      paintHina({ leg: 1, bob: 1 }),
      paintHina({ leg: 2 }),
      paintHina({ leg: 3, bob: 1 }),
    ]),
    dash: wrap([paintHina({ dash: true, lean: 1 }), paintHina({ dash: true, lean: 2, bob: 1 })]),
  };
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

function paintTorii(layer) {
  const [c, g] = makeCanvas(44, 42);
  const ref = layer === 'reflection';
  const main = ref ? PAL.indigo2 : PAL.verm1;
  const lit = ref ? PAL.moon1 : PAL.verm2;
  const hi = ref ? PAL.moon2 : PAL.verm3;
  const dark = ref ? PAL.indigo0 : PAL.verm0;
  // pillars
  R(g, 10, 12, 4, 30, main);
  R(g, 10, 12, 1, 30, lit);
  R(g, 13, 12, 1, 30, dark);
  R(g, 31, 12, 4, 30, main);
  R(g, 31, 12, 1, 30, lit);
  R(g, 34, 12, 1, 30, dark);
  // kasagi (top lintel) with upturned ends
  R(g, 6, 3, 33, 2, lit);
  R(g, 4, 4, 37, 3, main);
  R(g, 2, 2, 4, 2, lit);
  R(g, 39, 2, 4, 2, lit);
  R(g, 4, 7, 37, 1, dark);
  R(g, 6, 3, 33, 1, hi);
  // nuki (second beam)
  R(g, 7, 13, 31, 3, main);
  R(g, 7, 13, 31, 1, lit);
  R(g, 7, 15, 31, 1, dark);
  // plaque
  R(g, 19, 8, 7, 6, PAL.gold1);
  R(g, 20, 9, 5, 4, PAL.gold0);
  R(g, 21, 10, 3, 2, PAL.moon2);
  outlineCanvas(c);
  return spriteFrom(c, { ay: 41, shadow: { rx: 16, ry: 4, color: 'rgba(11,10,18,0.4)' } });
}

function paintShrine() {
  const [c, g] = makeCanvas(58, 44);
  // stone base
  R(g, 4, 37, 50, 6, PAL.moon0);
  R(g, 4, 37, 50, 1, PAL.moon1);
  for (let x = 8; x < 54; x += 8) R(g, x, 38, 1, 5, PAL.indigo1);
  // steps
  R(g, 20, 33, 18, 5, PAL.moon1);
  R(g, 20, 33, 18, 1, PAL.moon3);
  R(g, 24, 31, 10, 2, PAL.moon1);
  // pillars
  for (const x of [10, 18, 36, 44]) {
    R(g, x, 16, 3, 20, PAL.verm1);
    R(g, x, 16, 1, 20, PAL.verm2);
    R(g, x + 2, 16, 1, 20, PAL.verm0);
  }
  // walls
  R(g, 13, 20, 30, 16, PAL.moon1);
  R(g, 13, 20, 30, 1, PAL.moon2);
  for (let x = 16; x < 42; x += 6) R(g, x, 21, 1, 15, PAL.moon0);
  // door
  R(g, 25, 26, 8, 10, PAL.ink1);
  R(g, 26, 27, 6, 9, PAL.ink2);
  // roof: curved eaves, ridge in gold
  for (let i = 0; i < 9; i++) {
    const w = 20 + i * 4;
    const x = (58 - w) >> 1;
    R(g, x, 8 + i, w, 1, i < 2 ? PAL.ink2 : i < 6 ? PAL.plum0 : PAL.ink1);
  }
  R(g, 8, 14, 42, 2, PAL.ink2);
  R(g, 26, 3, 6, 6, PAL.gold1);
  R(g, 27, 4, 4, 4, PAL.gold2);
  R(g, 24, 2, 10, 2, PAL.gold0);
  R(g, 12, 9, 8, 1, PAL.moon2);
  R(g, 38, 9, 8, 1, PAL.moon2);
  // the mirror in the hall
  fillEllipse(g, 29, 24, 5, 5, PAL.gold2);
  fillEllipse(g, 29, 24, 4, 4, PAL.moon2);
  fillEllipse(g, 28, 23, 1, 1, PAL.moon3);
  outlineCanvas(c);
  return spriteFrom(c, { ay: 43, shadow: { rx: 22, ry: 5, color: 'rgba(11,10,18,0.42)' } });
}

function paintLantern(layer) {
  const [c, g] = makeCanvas(12, 24);
  const paper = layer === 'reflection' ? PAL.jade1 : PAL.verm2;
  const lit = layer === 'reflection' ? PAL.jade3 : PAL.gold3;
  const rib = layer === 'reflection' ? PAL.jade0 : PAL.gold1;
  R(g, 5, 8, 2, 16, PAL.ink1);
  R(g, 5, 8, 1, 16, PAL.ink2);
  R(g, 3, 2, 6, 2, PAL.ink1);
  R(g, 2, 4, 8, 5, paper);
  R(g, 2, 4, 8, 1, rib);
  R(g, 2, 8, 8, 1, rib);
  R(g, 4, 5, 4, 3, lit);
  R(g, 3, 9, 6, 1, PAL.ink1);
  outlineCanvas(c);
  return spriteFrom(c, { ay: 23 });
}

function paintSakura(layer) {
  const [c, g] = makeCanvas(38, 46);
  const base = layer === 'reflection' ? PAL.jade0 : PAL.plum0;
  const mid = layer === 'reflection' ? PAL.jade1 : PAL.sakura0;
  const lit = layer === 'reflection' ? PAL.jade2 : PAL.sakura1;
  const hi = layer === 'reflection' ? PAL.jade3 : PAL.sakura2;
  // trunk
  R(g, 17, 28, 4, 17, PAL.plum0);
  R(g, 17, 28, 1, 17, PAL.plum1);
  R(g, 12, 30, 6, 2, PAL.plum0);
  R(g, 21, 26, 5, 2, PAL.plum0);
  // canopy: clustered discs, three tones, light from upper-left
  const blobs = [[19, 14, 12], [10, 19, 7], [28, 19, 7], [15, 9, 7], [25, 10, 6], [31, 25, 5]];
  for (const [x, y, r] of blobs) fillEllipse(g, x, y, r, r * 0.85, base);
  for (const [x, y, r] of blobs) fillEllipse(g, x - 1, y - 1, r * 0.7, r * 0.6, mid);
  for (const [x, y, r] of blobs) fillEllipse(g, x - 2, y - 2, r * 0.38, r * 0.32, lit);
  for (const [x, y, r] of blobs) if (r > 6) fillEllipse(g, x - 3, y - 3, r * 0.16, r * 0.14, hi);
  // falling petals
  for (let i = 0; i < 6; i++) R(g, 4 + ((i * 7) % 30), 30 + ((i * 5) % 14), 1, 1, lit);
  outlineCanvas(c);
  return spriteFrom(c, { ay: 45, shadow: { rx: 14, ry: 4, color: 'rgba(11,10,18,0.4)' } });
}

function paintCheckpoint(layer) {
  const [c, g] = makeCanvas(20, 28);
  const glow = layer === 'reflection' ? PAL.jade2 : PAL.sakura1;
  // stone pedestal
  R(g, 4, 22, 12, 5, PAL.moon0);
  R(g, 4, 22, 12, 1, PAL.moon1);
  R(g, 6, 18, 8, 4, PAL.moon1);
  R(g, 6, 18, 8, 1, PAL.moon2);
  // the little mirror
  fillEllipse(g, 10, 12, 6, 6, PAL.gold1);
  fillEllipse(g, 10, 12, 5, 5, PAL.moon2);
  fillEllipse(g, 9, 11, 2, 2, PAL.moon3);
  R(g, 9, 5, 2, 2, PAL.gold2);
  // petals / foxfire at the base
  R(g, 2, 25, 2, 1, glow);
  R(g, 16, 24, 2, 1, glow);
  R(g, 3, 26, 1, 1, glow);
  outlineCanvas(c);
  return spriteFrom(c, { ay: 27, shadow: { rx: 7, ry: 3, color: 'rgba(11,10,18,0.45)' } });
}

export function makePropArt() {
  return {
    living: {
      torii: paintTorii('living'),
      shrine: paintShrine(),
      lantern: paintLantern('living'),
      sakura: paintSakura('living'),
      checkpoint: paintCheckpoint('living'),
    },
    reflection: {
      torii: paintTorii('reflection'),
      shrine: paintShrine(),
      lantern: paintLantern('reflection'),
      sakura: paintSakura('reflection'),
      checkpoint: paintCheckpoint('reflection'),
    },
  };
}

// ---------------------------------------------------------------------------
// Backdrops: baked once per layer, drawn with a small parallax.
// ---------------------------------------------------------------------------

const BACKDROP_W = VIEW_W + 80;

function bandGradient(g, x, y, w, h, colors) {
  const n = colors.length;
  const band = h / n;
  for (let i = 0; i < n; i++) {
    const y0 = Math.round(y + i * band);
    const y1 = Math.round(y + (i + 1) * band);
    g.fillStyle = colors[i];
    g.fillRect(x, y0, w, y1 - y0);
    // dithered seam into the next colour, atmosphere only
    if (i < n - 1) {
      const next = colors[i + 1];
      for (let yy = y1 - 6; yy < y1 + 6; yy++) {
        for (let xx = 0; xx < w; xx++) {
          const b = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5][(yy & 3) * 4 + (xx & 3)];
          const k = (yy - (y1 - 6)) / 12;
          if (b / 16 < k) { g.fillStyle = next; g.fillRect(x + xx, yy, 1, 1); }
        }
      }
    }
  }
}

function bakeBackdrop(layer) {
  const [c, g] = makeCanvas(BACKDROP_W, VIEW_H);
  const living = layer === 'living';
  // sky
  bandGradient(g, 0, 0, BACKDROP_W, 200, living
    ? [PAL.indigo0, PAL.indigo1, PAL.indigo2, PAL.plum0, PAL.plum0]
    : [PAL.ink0, PAL.ink0, PAL.indigo0, PAL.indigo1, PAL.jade0]);
  // stars
  for (let i = 0; i < 90; i++) {
    const x = (hash2(i, 3) * BACKDROP_W) | 0;
    const y = (hash2(i, 7) * 120) | 0;
    g.fillStyle = hash2(i, 11) > 0.7 ? PAL.moon2 : PAL.moon0;
    g.fillRect(x, y, 1, 1);
  }
  // the moon
  const mx = living ? 372 : 108;
  const my = living ? 54 : 62;
  const mr = living ? 27 : 31;
  fillEllipse(g, mx, my, mr + 6, mr + 6, living ? PAL.indigo1 : PAL.jade0);
  fillEllipse(g, mx, my, mr + 2, mr + 2, living ? PAL.plum1 : PAL.jade1);
  fillEllipse(g, mx, my, mr, mr, living ? PAL.moon2 : PAL.jade2);
  fillEllipse(g, mx - mr * 0.2, my - mr * 0.2, mr * 0.8, mr * 0.8, living ? PAL.moon3 : PAL.jade3);
  for (let i = 0; i < 5; i++) {
    const a = hash2(i, 21) * 6.28;
    const rr = hash2(i, 23) * mr * 0.6;
    fillEllipse(g, mx + Math.cos(a) * rr, my + Math.sin(a) * rr, 2 + (i % 3), 1 + (i % 2), living ? PAL.moon1 : PAL.jade1);
  }
  // cloud bands crossing the moon
  for (let i = 0; i < 7; i++) {
    const y = 70 + i * 11;
    const w = 120 + hash2(i, 31) * 220;
    const x = (hash2(i, 37) * BACKDROP_W - w / 2) | 0;
    g.fillStyle = living ? PAL.indigo1 : PAL.indigo0;
    g.fillRect(x, y, w, 3);
    g.fillStyle = living ? PAL.plum0 : PAL.indigo1;
    g.fillRect(x + 12, y + 3, w - 30, 2);
    if (living) { g.fillStyle = PAL.moon1; g.fillRect(x + Math.max(0, mx - x - 20), y - 1, 44, 1); }
  }
  // far shrine silhouette
  g.fillStyle = living ? PAL.ink1 : PAL.indigo0;
  g.fillRect(0, 168, BACKDROP_W, 40);
  for (let x = 0; x < BACKDROP_W; x += 47) {
    const h = 10 + hash2(x, 41) * 18;
    g.fillRect(x, 168 - h, 22, h + 2);
    g.fillRect(x + 4, 168 - h - 4, 14, 4);
  }
  // a pagoda and a torii in silhouette
  const px = living ? 92 : 300;
  for (let i = 0; i < 3; i++) {
    const w = 42 - i * 9;
    g.fillRect(px - w / 2, 150 - i * 16, w, 5);
    g.fillRect(px - 8, 155 - i * 16, 16, 12);
  }
  g.fillRect(px - 2, 118, 4, 36);
  const tx = living ? 300 : 60;
  g.fillRect(tx - 18, 152, 3, 18);
  g.fillRect(tx + 15, 152, 3, 18);
  g.fillRect(tx - 24, 148, 48, 4);
  g.fillRect(tx - 16, 155, 32, 3);
  // ground haze
  bandGradient(g, 0, 190, BACKDROP_W, 80, living ? [PAL.ink0, PAL.ink0] : [PAL.ink0, PAL.ink0]);
  return c;
}

let backdrops = null;

export function drawBackdrop(r, layer, time) {
  if (!backdrops) backdrops = { living: bakeBackdrop('living'), reflection: bakeBackdrop('reflection') };
  const img = backdrops[layer === 'reflection' ? 'reflection' : 'living'];
  const drift = Math.round(Math.sin(time * 0.02) * 4);
  r.ctx.drawImage(img, -40 - Math.round(r.camera.x * 0.06) + drift, -Math.round(r.camera.y * 0.04));
}

// ---------------------------------------------------------------------------
// Tile height helper used by the room painter.
// ---------------------------------------------------------------------------

export function wallHeight(tileset, ch) {
  const def = tileset.tiles[ch];
  return def && def.height ? def.height * WALL_STEP : 0;
}

