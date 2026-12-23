// Vermilion Shrine tileset and props.
// Ground tiles are one 32x16 iso footprint; walls and cliffs are 32x24
// (footprint plus an 8 px face), a backwards-compatible extension recorded in
// the KG-010 notes. Every tile has a living and a reflection variant drawn
// from the same rows: the reflection only swaps the light.
//
// KAGAMI 2.0 repaint (KG-042): the floor is warm lacquered stone under lantern
// light, not a blue test grid. Vermilion and gold carry the shrine, sakura and
// jade carry the garden, indigo is kept for shadow and the night behind it.
// Texture is authored in 4x2 clusters with deliberate motifs (seams, petals,
// moss, puddles), never single-pixel salt and pepper.

import { Paint, mirror } from './kit.js';
import { reflectLegend } from './palette.js';

export const TILE_W = 32;
export const TILE_H = 16;

// One-char legend for every tile and prop in this module.
export const TILE_LEGEND = {
  k: 'ink1', K: 'ink0', p: 'plum0', P: 'plum1',
  m: 'moon0', M: 'moon1', N: 'moon2', S: 'moon3',
  v: 'verm0', V: 'verm1', x: 'verm2', X: 'verm3',
  a: 'sak0', A: 'sak1', B: 'sak2',
  g: 'gold0', G: 'gold1', Y: 'gold2', Z: 'gold3',
  j: 'jade0', J: 'jade1', q: 'jade2', Q: 'jade3',
  i: 'ind0', I: 'ind1', L: 'ind2',
  f: 'skin0', F: 'skin1', H: 'skin2',
  w: 'water0', W: 'water1',
  // 3.0 deep tones used by the arena walls and foreground
  c: 'fox0', z: 'amber0', r: 'vermilion0',
};

export const REFLECTION_LEGEND = reflectLegend(TILE_LEGEND);

function hash(x, y, seed = 0) {
  let n = (x * 374761393 + y * 668265263 + seed * 2246822519) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  n = (n ^ (n >>> 16)) >>> 0;
  return n / 4294967295;
}

const SPANS = (() => {
  const out = [];
  for (let y = 0; y < TILE_H; y++) {
    const w = 4 * (y < 8 ? y + 1 : TILE_H - y);
    out.push({ x0: (TILE_W - w) / 2, x1: (TILE_W + w) / 2 - 1 });
  }
  return out;
})();

export function tileSpans() {
  return SPANS.map((s) => ({ ...s }));
}

function insideDiamond(x, y) {
  const s = SPANS[y];
  return s ? x >= s.x0 && x <= s.x1 : false;
}

/**
 * Base floor: big 4x2 tone clusters, a hard moon rim upper-left and a plum
 * shadow lower-right. Deliberately low noise; motifs are stamped on top.
 */
function groundBase({ base, lit, dark, edgeLit = null, edgeDark = null, seed = 1, density = 0.16, rimDark = 'K' }) {
  const P = new Paint(TILE_W, TILE_H);
  for (let y = 0; y < TILE_H; y++) {
    const { x0, x1 } = SPANS[y];
    for (let x = x0; x <= x1; x++) {
      // Value separation in 8x4 blocks only. No mid tier, no single pixels:
      // the floor is a surface with large tonal patches, not noise.
      const broad = hash(x >> 3, y >> 2, seed);
      let ch = base;
      if (broad > 1 - density * 0.8) ch = lit;
      else if (broad < density * 0.5) ch = dark;
      P.set(x, y, ch);
    }
  }
  // Rim: moon upper-left, shadow lower-right, one pixel, hard.
  for (let y = 0; y < TILE_H; y++) {
    const { x0, x1 } = SPANS[y];
    if (y <= 1 && edgeLit) P.hline(x0, x1, y, edgeLit);
    if (y >= TILE_H - 2 && edgeDark) P.hline(x0, x1, y, edgeDark);
    if (edgeLit) P.set(x0, y, edgeLit);
    if (edgeDark) P.set(x1, y, edgeDark);
    else if (rimDark) P.set(x1, y, rimDark);
  }
  return P;
}

function petals(P, seed = 3, density = 7) {
  for (let n = 0; n < density; n++) {
    const x = 4 + Math.floor(hash(n, 1, seed) * 24);
    const y = 3 + Math.floor(hash(n, 2, seed) * 10);
    if (!insideDiamond(x, y) || !insideDiamond(x + 1, y)) continue;
    P.set(x, y, 'A');
    P.set(x + 1, y, 'a');
    if (hash(n, 3, seed) > 0.6 && insideDiamond(x, y + 1)) P.set(x, y + 1, 'a');
  }
}

function cracks(P, seed = 5, runs = 2) {
  for (let r = 0; r < runs; r++) {
    let x = 6 + Math.floor(hash(r, 7, seed) * 20);
    let y = 4 + Math.floor(hash(r, 8, seed) * 8);
    for (let i = 0; i < 7; i++) {
      if (insideDiamond(x, y)) P.set(x, y, i === 0 ? 'v' : 'p');
      x += hash(i, r, seed) > 0.5 ? 1 : -1;
      y += hash(i, r + 9, seed) > 0.42 ? 1 : 0;
    }
  }
}

function moss(P, seed = 11) {
  for (let n = 0; n < 4; n++) {
    const x = 3 + Math.floor(hash(n, 4, seed) * 22);
    const y = 9 + Math.floor(hash(n, 5, seed) * 6);
    if (!insideDiamond(x, y)) continue;
    const ch = hash(n, 6, seed) > 0.5 ? 'j' : 'J';
    P.set(x, y, ch);
    if (insideDiamond(x + 1, y)) P.set(x + 1, y, 'j');
    if (insideDiamond(x, y + 1)) P.set(x, y + 1, 'J');
  }
}

function puddle(P) {
  P.ellipse(16, 10, 6, 2, 'w');
  P.ellipse(16, 10, 4, 1, 'W');
  P.set(12, 9, 'N');
  P.set(13, 9, 'W');
  P.set(14, 9, 'N');
}

// Warm lacquered flagstone: plum stone, gold seams, vermilion cracks.
function stoneTile(opts = {}) {
  const calm = !!opts.calm;
  const P = groundBase({
    base: 'ink2', lit: calm ? 'plum0' : 'moon0', dark: 'ink1', seed: 2,
    edgeLit: calm ? null : 'moon1', edgeDark: calm ? null : 'ink1', rimDark: calm ? null : 'ink1',
    density: calm ? 0.03 : 0.08, ...opts,
  });
  // Flagstone seams: broken lines, never a full grid. A calm floor keeps two
  // short seams so it still reads as stone without painting a repeating grid.
  if (calm) {
    for (const [sx, sy] of [[6, 6], [20, 9]]) {
      for (let i = 0; i < 5; i++) if (insideDiamond(sx + i, sy)) P.set(sx + i, sy, 'p');
      if (insideDiamond(sx + 5, sy)) P.set(sx + 5, sy, 'P');
    }
  } else {
    for (const y of [5, 12]) {
      // Contiguous seam runs, not scattered single pixels.
      let x = 2 + Math.floor(hash(y, 1, 21) * 8);
      while (x < TILE_W - 2) {
        const run = 3 + Math.floor(hash(x, y, 22) * 6);
        for (let i = 0; i < run && x + i < TILE_W; i++) {
          if (!insideDiamond(x + i, y)) continue;
          P.set(x + i, y, 'P');
          if (hash(x + i, y, 23) > 0.85 && insideDiamond(x + i, y - 1)) P.set(x + i, y - 1, 'm');
        }
        x += run + 4 + Math.floor(hash(x, y, 24) * 6);
      }
    }
  }
  if (!calm) {
    for (const x of [15]) {
      for (let y = 0; y < TILE_H; y++) {
        if (!insideDiamond(x, y) || hash(x, y, 23) < 0.3) continue;
        P.set(x, y, 'p');
        if (hash(x, y, 24) > 0.72) P.set(x + 1, y, 'P');
      }
    }
    cracks(P, 5, 1);
    moss(P);
  }
  if (!calm && hash(9, 9, 31) > 0.2) petals(P, 9, 2);
  return P.out();
}

// Warm raked gravel: dark earth with gold grit and a moon rim.
function gravelTile(seed = 4) {
  const P = groundBase({ base: 'ink2', lit: 'moon0', dark: 'ink1', edgeLit: 'plum0', edgeDark: 'ink1', seed, density: 0.09 });
  // Rake lines, two long curves, not noise.
  for (let y = 4; y < TILE_H - 2; y += 4) {
    for (let x = 2; x < TILE_W - 2; x++) {
      if (!insideDiamond(x, y)) continue;
      P.set(x, y, hash(x, 1, 9) > 0.3 ? 'P' : 'p');
    }
  }
  for (let n = 0; n < 18; n++) {
    const x = Math.floor(hash(n, 11, 9) * TILE_W);
    const y = Math.floor(hash(n, 12, 9) * TILE_H);
    if (insideDiamond(x, y)) P.set(x, y, hash(n, 13) > 0.5 ? 'Y' : 'G');
  }
  return P.out();
}

function grassTile(seed = 6) {
  const P = groundBase({ base: 'ink1', lit: 'jade0', dark: 'ink0', edgeLit: 'jade0', edgeDark: 'ink0', seed, density: 0.3 });
  for (let n = 0; n < 22; n++) {
    const x = 3 + Math.floor(hash(n, 21, 6) * 26);
    const y = 4 + Math.floor(hash(n, 22, 6) * 10);
    if (!insideDiamond(x, y)) continue;
    P.set(x, y, 'J');
    if (hash(n, 23) > 0.55 && insideDiamond(x, y - 1)) P.set(x, y - 1, 'q');
    if (hash(n, 24) > 0.82 && insideDiamond(x + 1, y)) P.set(x + 1, y, 'a');
  }
  // A few gold seed heads catch the lantern light.
  for (let n = 0; n < 5; n++) {
    const x = 4 + Math.floor(hash(n, 31, 6) * 24);
    const y = 6 + Math.floor(hash(n, 32, 6) * 7);
    if (insideDiamond(x, y)) P.set(x, y, 'Y');
  }
  return P.out();
}

function sakuraTile(opts = {}) {
  const calm = !!opts.calm;
  const seed = opts.seed ?? 8;
  const P = groundBase({
    base: 'ink2', lit: calm ? 'plum0' : 'moon0', dark: 'ink1', seed,
    edgeLit: calm ? null : 'moon1', edgeDark: calm ? null : 'ink1', rimDark: calm ? null : 'ink1',
    density: calm ? 0.025 : 0.07,
  });
  petals(P, seed + 1, calm ? 2 : 5);
  petals(P, seed + 9, calm ? 1 : 3);
  // One fallen blossom cluster with a shadow.
  if (!calm) {
    P.set(14, 6, 'B');
    P.set(15, 6, 'A');
    P.set(14, 7, 'a');
  }
  return P.out();
}

function waterTile(frame = 0) {
  const P = new Paint(TILE_W, TILE_H);
  for (let y = 0; y < TILE_H; y++) {
    const { x0, x1 } = SPANS[y];
    for (let x = x0; x <= x1; x++) {
      // Deep water, one darker toward the bottom of the diamond.
      const deep = y > 9;
      const wave = Math.sin((x + frame * 3) * 0.7 + y * 1.9) > 0.72;
      P.set(x, y, wave ? 'w' : deep ? 'i' : 'I');
      if (wave && hash(x, y, frame + 3) > 0.72) P.set(x, y, 'm');
    }
  }
  for (let y = 0; y < TILE_H; y++) {
    const { x0, x1 } = SPANS[y];
    P.set(x0, y, 'm');
    P.set(x1, y, 'i');
  }
  // Moon glint on the upper-left edge and a warm lantern smear lower-right.
  P.hline(10, 16, 2, 'N');
  P.hline(8, 12, 3, 'M');
  P.hline(18, 24, 11, 'g');
  P.hline(20, 22, 12, 'G');
  // Floating petals.
  if (frame % 2 === 0) {
    P.set(13, 8, 'A');
    P.set(14, 8, 'a');
  } else {
    P.set(9, 9, 'A');
    P.set(21, 6, 'a');
  }
  return P.out();
}

// Inkwell Depths: wet black lacquer, brush ghosts, a little paper gold.
function inkTile(seed = 14) {
  const P = groundBase({ base: 'ink1', lit: 'ink2', dark: 'ink0', edgeLit: 'moon0', edgeDark: 'ink0', seed, density: 0.06 });
  // Two long calligraphy strokes.
  P.line(5, 5, 22, 9, 'P');
  P.line(6, 6, 21, 10, 'p');
  P.line(11, 12, 26, 6, 'p');
  // Wet sheen: a short moon-silver highlight, never a full gloss.
  P.hline(9, 14, 4, 'm');
  P.set(14, 4, 'M');
  // Paper flecks.
  for (let n = 0; n < 5; n++) {
    const x = 4 + Math.floor(hash(n, 5, 14) * 24);
    const y = 4 + Math.floor(hash(n, 6, 14) * 9);
    if (insideDiamond(x, y)) P.set(x, y, n % 2 ? 'N' : 'g');
  }
  return P.out();
}

// Bamboo Sea: mossy dark stone under a jade canopy.
function bambooTile(seed = 15) {
  const P = groundBase({ base: 'ink1', lit: 'jade0', dark: 'ink0', edgeLit: 'jade0', edgeDark: 'ink0', seed, density: 0.26 });
  // Fallen bamboo leaves, 2-3 px strokes.
  for (let n = 0; n < 7; n++) {
    const x = 4 + Math.floor(hash(n, 7, 15) * 22);
    const y = 3 + Math.floor(hash(n, 8, 15) * 10);
    const lean = hash(n, 9, 15) > 0.5 ? 1 : -1;
    if (!insideDiamond(x, y) || !insideDiamond(x + 2 * lean, y + 1)) continue;
    P.set(x, y, 'q');
    P.set(x + lean, y, 'J');
    P.set(x + 2 * lean, y + 1, 'j');
  }
  // Dew catches the moon.
  for (let n = 0; n < 4; n++) {
    const x = 5 + Math.floor(hash(n, 11, 15) * 22);
    const y = 5 + Math.floor(hash(n, 12, 15) * 8);
    if (insideDiamond(x, y)) P.set(x, y, 'N');
  }
  return P.out();
}

// Moonmirror Sanctum: polished silver floor with a vermilion seal.
function sanctumTile(seed = 16) {
  const P = groundBase({ base: 'ink2', lit: 'moon0', dark: 'ink1', edgeLit: 'plum0', edgeDark: 'ink1', seed, density: 0.24 });
  // Mirror seam: one long reflected highlight.
  P.hline(8, 23, 6, 'N');
  P.hline(10, 21, 7, 'M');
  P.hline(8, 23, 10, 'p');
  // Vermilion seal at the tile's heart.
  P.rect(15, 8, 2, 2, 'v');
  P.set(15, 8, 'x');
  P.set(16, 9, 'v');
  return P.out();
}

function bridgeTile() {
  const P = groundBase({ base: 'G', lit: 'Y', dark: 'v', edgeLit: 'Y', edgeDark: 'k', seed: 10, density: 0.1 });
  for (let y = 2; y < TILE_H - 2; y++) {
    const { x0, x1 } = SPANS[y];
    for (let x = x0; x <= x1; x++) {
      if ((x + y * 2) % 6 === 0) P.set(x, y, 'v');
      else if ((x + y * 2) % 6 === 1) P.set(x, y, 'G');
    }
  }
  // Rope rail posts at the two near corners.
  P.rect(5, 7, 2, 4, 'k');
  P.rect(25, 7, 2, 4, 'k');
  P.set(5, 7, 'Y');
  P.set(26, 7, 'Y');
  return P.out();
}

function stairsTile() {
  const P = groundBase({ base: 'm', lit: 'M', dark: 'p', edgeLit: 'N', edgeDark: 'K', seed: 12, density: 0.1 });
  for (let step = 0; step < 4; step++) {
    const y = 3 + step * 3;
    for (let x = 0; x < TILE_W; x++) {
      if (!insideDiamond(x, y)) continue;
      P.set(x, y, 'N');
      if (insideDiamond(x, y + 1)) P.set(x, y + 1, step % 2 ? 'p' : 'P');
    }
  }
  // Vermilion hand rails catch the eye on the way up.
  P.set(4, 6, 'v');
  P.set(27, 6, 'v');
  P.set(4, 9, 'V');
  P.set(27, 9, 'V');
  return P.out();
}

function cliffTile() {
  const W = 32;
  const H = 32;
  const P = new Paint(W, H);
  // Top face: dark mossy earth, one moon rim, no per-pixel noise.
  for (let y = 0; y < 16; y++) {
    const { x0, x1 } = SPANS[y];
    for (let x = x0; x <= x1; x++) {
      const broad = hash(x >> 3, y >> 2, 14);
      let ch = 'c';
      if (broad > 0.72) ch = 'j';
      else if (broad < 0.2) ch = 'k';
      P.set(x, y, ch);
    }
    if (y < 2) P.hline(x0, x1, y, 'j');
    P.set(x0, y, 'j');
    P.set(x1, y, 'k');
  }
  // Face: a dark rock mass, vertical strata only, moss at the lip.
  for (let d = 8; d < 16; d++) {
    const { x0, x1 } = SPANS[d];
    const y = 16 + (d - 8);
    for (let x = x0; x <= x1; x++) {
      const left = x < 16;
      let ch = left ? 'k' : 'K';
      if (hash(x >> 2, y >> 3, 15) > 0.78) ch = left ? 'I' : 'k';
      P.set(x, y, ch);
    }
    P.set(x0, y, 'c');
    P.set(x1, y, 'K');
  }
  // Hanging vines and a few bright tips.
  for (let i = 0; i < 5; i++) {
    const x = 4 + i * 6;
    const len = 3 + Math.floor(hash(i, 1, 22) * 6);
    for (let y = 0; y < len; y++) P.set(x, 22 + y - len, y % 3 ? 'j' : 'c');
    P.set(x, 22 - len, 'q');
  }
  return P.out();
}

function wallTile() {
  const H = 32;
  const P = new Paint(32, H);
  // Front faces: the prism silhouette below the diamond's midline. A quiet
  // lacquer mass, not a brick conveyor: two faces, one warm base, a few seams.
  for (let y = 8; y < H; y++) {
    let x0;
    let x1;
    if (y <= 24) { x0 = 0; x1 = 31; } else { const s = SPANS[y - 16]; x0 = s.x0; x1 = s.x1; }
    for (let x = x0; x <= x1; x++) {
      const left = x < 16;
      let ch = left ? 'k' : 'K';
      // Long vertical joins, sparse.
      if (left && x % 11 === 2) ch = 'I';
      if (!left && x % 13 === 7) ch = 'k';
      P.set(x, y, ch);
    }
    P.set(x0, y, 'I');
    P.set(x1, y, 'K');
  }
  // Top face: flat slate, no per-tile rim - repeated wall tiles must read as
  // one continuous dark mass, not a lattice of diamonds.
  for (let y = 0; y < 16; y++) {
    const { x0, x1 } = SPANS[y];
    for (let x = x0; x <= x1; x++) {
      const broad = hash(x >> 4, y >> 3, 16);
      P.set(x, y, broad > 0.9 ? 'I' : broad < 0.12 ? 'K' : 'k');
    }
    P.set(x1, y, 'K');
    if (y > 13) P.hline(x0, x1, y, 'K');
  }
  // A single warm pin at the near corner; no gold cap on every tile.
  P.set(0, 8, 'g');
  return P.out();
}

// A low interior obstacle: a mossy shrine base / boulder, 32x24 with an 8 px
// face. Interior wall blocks read at a glance as something you walk around,
// not a black hole or a full-height prism.
function lowWallTile() {
  const P = new Paint(32, 24);
  for (let y = 0; y < 16; y++) {
    const { x0, x1 } = SPANS[y];
    for (let x = x0; x <= x1; x++) {
      const broad = hash(x >> 3, y >> 2, 61);
      let ch = 'I';
      if (broad > 0.78) ch = 'L';
      else if (broad < 0.2) ch = 'k';
      if (y > 11) ch = broad > 0.5 ? 'k' : 'K';
      P.set(x, y, ch);
    }
    P.set(x0, y, y < 3 ? 'M' : 'm');
    P.set(x1, y, 'K');
  }
  // Moss cushions on top.
  for (let i = 0; i < 5; i++) {
    const x = 5 + i * 5;
    P.set(x, 6 + (i % 2), 'j');
    P.set(x + 1, 5 + (i % 2), 'J');
    P.set(x + 2, 6 + (i % 2), 'j');
  }
  // 8 px face: dark rock, moss lip, warm base.
  for (let y = 16; y < 24; y++) {
    for (let x = 0; x < 32; x++) {
      const left = x < 16;
      let ch = left ? 'k' : 'K';
      if (y === 16) ch = left ? 'j' : 'c';
      if (y === 17 && (x + y) % 3 === 0) ch = 'J';
      if (y === 23) ch = left ? 'z' : 'K';
      P.set(x, y, ch);
    }
  }
  return P.out();
}

function crackedWallTile() {
  const P = new Paint(32, 32);
  P.stamp(wallTile(), 0, 0);
  P.line(13, 12, 15, 18, 'x');
  P.line(15, 18, 12, 24, 'x');
  P.line(12, 24, 14, 28, 'v');
  P.line(15, 13, 17, 16, 'v');
  P.set(12, 14, 'Y');
  P.set(14, 21, 'Y');
  P.set(13, 27, 'Y');
  P.set(16, 19, 'Z');
  return P.out();
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

function toriiRows() {
  const P = new Paint(56, 56);
  // Pillars.
  for (const x of [10, 44]) {
    P.rect(x, 22, 4, 32, 'v');
    P.vline(x, 22, 53, 'V');
    P.vline(x + 3, 22, 53, 'k');
    P.vline(x + 1, 22, 53, 'x');
    P.rect(x - 1, 52, 6, 3, 'p');
    P.hline(x - 1, x + 4, 52, 'P');
  }
  // Nuki (lower beam).
  P.rect(8, 26, 40, 4, 'v');
  P.hline(8, 47, 26, 'x');
  P.hline(8, 47, 29, 'k');
  // Kasagi (top lintel), ends sweep up.
  P.rect(3, 13, 50, 5, 'v');
  P.hline(2, 53, 13, 'V');
  P.hline(1, 54, 12, 'x');
  P.hline(0, 55, 11, 'X');
  P.hline(3, 52, 17, 'k');
  // Second lintel.
  P.rect(6, 19, 44, 3, 'v');
  P.hline(6, 49, 19, 'x');
  // Plaque.
  P.rect(24, 18, 8, 8, 'K');
  P.frame(24, 18, 8, 8, 'G');
  P.rect(26, 20, 4, 4, 'g');
  P.set(27, 21, 'Y');
  P.set(28, 22, 'Y');
  // Moon rim on the upper-left of every silhouette.
  for (let y = 0; y < 56; y++) {
    for (let x = 1; x < 28; x++) {
      if (P.get(x, y) !== '.' && P.get(x - 1, y) === '.') P.set(x, y, 'N');
      if (P.get(x, y) !== '.' && P.get(x, y - 1) === '.') P.set(x, y, 'P');
    }
  }
  P.mirrorX(28);
  return P.out();
}

function lanternRows(frame = 0) {
  const P = new Paint(16, 34);
  // Base.
  P.rect(4, 29, 8, 5, 'p');
  P.hline(3, 12, 33, 'k');
  P.hline(4, 11, 29, 'P');
  // Shaft.
  P.rect(6, 20, 4, 9, 'p');
  P.vline(6, 20, 28, 'P');
  P.vline(9, 20, 28, 'k');
  // Housing.
  P.rect(3, 12, 10, 8, 'p');
  P.frame(3, 12, 10, 8, 'k');
  P.rect(5, 14, 6, 4, frame % 2 ? 'Y' : 'Z');
  P.rect(6, 15, 4, 2, frame % 2 ? 'X' : 'Y');
  P.set(7, 16, 'S');
  // Roof.
  P.rect(1, 8, 14, 4, 'p');
  P.hline(0, 15, 11, 'k');
  P.hline(2, 13, 8, 'P');
  P.set(0, 10, 'P');
  P.set(15, 10, 'K');
  // Finial.
  P.rect(7, 3, 2, 5, 'p');
  P.set(6, 4, 'P');
  P.set(7, 1, 'P');
  P.set(8, 2, 'k');
  // Moon rim.
  for (let y = 0; y < 34; y++) {
    for (let x = 0; x < 16; x++) {
      if (P.get(x, y) !== '.' && P.get(x, y - 1) === '.') P.set(x, y, 'N');
    }
  }
  return P.out();
}

function bambooRows(sway = 0) {
  const P = new Paint(24, 56);
  const stalks = [
    { x: 4, base: 55, top: 4, seg: 8 },
    { x: 11, base: 55, top: 14, seg: 9 },
    { x: 19, base: 55, top: 8, seg: 7 },
  ];
  for (const s of stalks) {
    let prevNode = 0;
    for (let y = s.base; y >= s.top; y--) {
      const u = (s.base - y) / (s.base - s.top);
      const dx = Math.round(sway * u * u);
      const x = s.x + dx;
      const node = (s.base - y) % s.seg;
      if (node === 0) {
        P.hline(x - 1, x + 2, y, 'G');
        P.set(x, y, 'j');
      } else {
        P.set(x, y, 'j');
        P.set(x + 1, y, 'J');
        if (node < 3) P.set(x + 1, y, 'g');
      }
      if (node === 0 && prevNode !== 0) {
        // leaf burst at a node
        const dir = hash(s.x, y, 3) > 0.5 ? 1 : -1;
        P.line(x, y, x + dir * 4, y - 3, 'J');
        P.line(x, y, x + dir * 3, y - 1, 'j');
        if (hash(s.x, y, 8) > 0.55) P.line(x, y, x - dir * 3, y - 4, 'j');
        if (hash(s.x, y, 12) > 0.7) P.set(x + dir * 4, y - 3, 'q');
      }
      prevNode = node;
    }
  }
  // Ground shadow at the roots.
  P.ellipse(12, 55, 9, 2, 'k');
  return P.out();
}

function bannerRows(frame = 0) {
  const P = new Paint(16, 32);
  P.rect(2, 0, 2, 32, 'g');
  P.vline(2, 0, 31, 'G');
  P.vline(3, 0, 31, 'k');
  P.rect(4, 3, 9, 22, 'v');
  P.hline(4, 12, 3, 'x');
  for (let y = 4; y < 25; y++) {
    const edge = 12 - Math.floor((y - 4) / 8) + (frame ? 1 : 0);
    P.set(edge, y, 'k');
    if (y > 24) P.set(edge - 1, y, 'k');
  }
  // Seal.
  P.rect(6, 8, 5, 5, 'K');
  P.frame(6, 8, 5, 5, 'Y');
  P.set(8, 10, 'v');
  P.set(8, 11, 'v');
  // Moon rim on the cloth.
  for (let y = 3; y < 25; y++) if (P.get(4, y) !== '.') P.set(4, y, 'N');
  return P.out();
}

// A flowering sakura tree: trunk in ink-plum, a big blossom canopy.
function sakuraTreeRows() {
  const P = new Paint(40, 48);
  // Trunk and roots.
  P.rect(18, 22, 4, 24, 'p');
  P.vline(18, 22, 45, 'P');
  P.vline(21, 22, 45, 'k');
  P.line(20, 40, 13, 46, 'p');
  P.line(20, 40, 27, 46, 'p');
  P.ellipse(20, 46, 10, 2, 'k');
  // Branches.
  P.line(20, 24, 12, 16, 'p');
  P.line(20, 22, 29, 14, 'p');
  P.line(20, 20, 20, 10, 'p');
  // Canopy: big clusters, pink on top-left, shadow lower-right.
  const puffs = [[12, 12, 8], [22, 8, 9], [31, 13, 8], [17, 16, 8], [26, 18, 7], [7, 18, 5], [34, 20, 5]];
  for (const [cx, cy, rr] of puffs) {
    P.ellipse(cx, cy, rr, Math.max(3, rr - 2), 'a');
    P.ellipse(cx - 1, cy - 1, rr - 2, Math.max(2, rr - 4), 'a');
    P.ellipse(cx - 2, cy - 2, Math.max(1, rr - 5), Math.max(1, rr - 6), 'A');
  }
  // Hanging petals.
  for (let i = 0; i < 12; i++) {
    const x = 4 + Math.floor(hash(i, 3, 41) * 34);
    const y = 22 + Math.floor(hash(i, 4, 41) * 14);
    P.set(x, y, i % 3 ? 'a' : 'A');
  }
  return P.out();
}

// A fox spirit sitting on a stone: Kiku as a hub silhouette.
function foxRows() {
  const P = new Paint(22, 24);
  // stone
  P.ellipse(11, 21, 9, 3, 'p');
  P.ellipse(11, 20, 7, 2, 'P');
  // body
  P.ellipse(11, 15, 5, 5, 'B');
  P.ellipse(11, 14, 4, 4, 'A');
  // head
  P.ellipse(11, 9, 4, 3, 'B');
  P.set(9, 8, 'k');
  P.set(13, 8, 'k');
  P.set(10, 7, 'k');
  P.set(12, 7, 'k');
  // ears
  P.line(8, 6, 7, 3, 'B');
  P.line(14, 6, 15, 3, 'B');
  P.set(7, 3, 'a');
  P.set(15, 3, 'a');
  // tails, three arcs of foxfire
  for (let i = 0; i < 3; i++) {
    const y = 12 + i * 3;
    P.line(15, y, 19, y - 2, 'q');
    P.set(20, y - 3, 'Q');
    P.set(21, y - 4, 'J');
  }
  // gold earrings
  P.set(6, 5, 'Y');
  P.set(16, 5, 'Y');
  return P.out();
}

// A shrine keeper NPC: small robed figure with a broom.
function keeperRows() {
  const P = new Paint(16, 26);
  // shadow
  P.ellipse(8, 24, 6, 2, 'k');
  // robe
  P.rect(5, 13, 7, 9, 'V');
  P.rect(5, 13, 2, 9, 'x');
  P.hline(4, 11, 21, 'v');
  P.hline(5, 10, 22, 'k');
  // head
  P.ellipse(8, 9, 4, 4, 'F');
  P.ellipse(8, 7, 4, 3, 'p');
  P.set(6, 8, 'k');
  P.set(9, 8, 'k');
  P.set(10, 6, 'N');
  // arms
  P.line(11, 15, 14, 13, 'F');
  P.line(5, 15, 3, 13, 'F');
  // broom
  P.line(13, 12, 14, 3, 'g');
  P.line(12, 22, 16, 22, 'G');
  P.line(12, 23, 16, 23, 'g');
  return P.out();
}

// Foreground branch, top-left, drawn over the scene at 1.2x parallax.
// It is unlit (fx layer), so it carries its own rim and bright blossom tones.
function frondRows() {
  const P = new Paint(96, 40);
  // Branch, moon-rimmed.
  P.line(0, 9, 34, 19, 'k');
  P.line(0, 10, 34, 20, 'P');
  P.line(34, 19, 64, 11, 'k');
  P.line(34, 20, 64, 12, 'P');
  P.line(64, 11, 92, 15, 'k');
  P.line(64, 12, 92, 16, 'P');
  P.line(0, 8, 34, 18, 'm');
  P.line(34, 18, 64, 10, 'm');
  // Leaves / blossoms.
  for (let i = 0; i < 20; i++) {
    const x = 6 + Math.floor(hash(i, 1, 51) * 84);
    const y = 3 + Math.floor(hash(i, 2, 51) * 24);
    const big = hash(i, 3, 51) > 0.5;
    P.set(x, y, big ? 'B' : 'A');
    P.set(x + 1, y, big ? 'A' : 'B');
    if (big) P.set(x, y + 1, 'a');
    if (hash(i, 4, 51) > 0.78) P.set(x + 2, y - 1, 'B');
  }
  // Jade leaves.
  for (let i = 0; i < 8; i++) {
    const x = 10 + i * 10;
    P.line(x, 23, x + 5, 19, 'j');
    P.set(x + 5, 18, 'J');
    P.set(x + 6, 18, 'q');
  }
  return P.out();
}

export function contactShadow(rx = 10, ry = 4) {
  const P = new Paint(rx * 2 + 2, ry * 2 + 2);
  P.ellipse(rx + 1, ry + 1, rx, ry, 'k');
  P.ellipse(rx + 1, ry, rx - 2, Math.max(1, ry - 2), 'K');
  return P.out();
}

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

export const TILES = {
  // Two or three frames per ground tile are *variants*, not animation: the
  // room plate picks one per tile from a seeded hash so the floor never reads
  // as one stamp repeated.
  ground_stone: { w: 32, h: 16, frames: [stoneTile(), stoneTile({ seed: 23 }), stoneTile({ seed: 41 })] },
  // Calm variants: same stone, no per-tile rim or salt-and-pepper, for rooms
  // where characters have to read over a large open floor (the hub courtyard).
  ground_stone_calm: { w: 32, h: 16, frames: [stoneTile({ calm: true }), stoneTile({ calm: true, seed: 33 })] },
  ground_sakura_calm: { w: 32, h: 16, frames: [sakuraTile({ calm: true }), sakuraTile({ calm: true, seed: 29 })] },
  ground_gravel: { w: 32, h: 16, frames: [gravelTile(), gravelTile(16)] },
  ground_grass: { w: 32, h: 16, frames: [grassTile(), grassTile(18)] },
  ground_sakura: { w: 32, h: 16, frames: [sakuraTile(), sakuraTile({ seed: 21 })] },
  ground_ink: { w: 32, h: 16, frames: [inkTile(), inkTile(26)] },
  ground_bamboo: { w: 32, h: 16, frames: [bambooTile(), bambooTile(27)] },
  ground_sanctum: { w: 32, h: 16, frames: [sanctumTile(), sanctumTile(28)] },
  ground_water: { w: 32, h: 16, frames: [waterTile(0), waterTile(1)] },
  bridge: { w: 32, h: 16, frames: [bridgeTile()] },
  stairs: { w: 32, h: 16, frames: [stairsTile()] },
  cliff: { w: 32, h: 32, anchor: [16, 31], frames: [cliffTile()] },
  wall: { w: 32, h: 32, anchor: [16, 31], frames: [wallTile()] },
  wall_low: { w: 32, h: 24, anchor: [16, 23], frames: [lowWallTile()] },
  wall_cracked: { w: 32, h: 32, anchor: [16, 31], frames: [crackedWallTile()] },
  shadow: { w: 22, h: 10, anchor: [11, 5], frames: [contactShadow()] },
  decal_petals: { w: 16, h: 8, frames: [(() => { const P = new Paint(16, 8); petals(P, 5, 10); return P.out(); })()] },
  decal_moss: { w: 16, h: 8, frames: [(() => { const P = new Paint(16, 8); moss(P); return P.out(); })()] },
  decal_puddle: { w: 20, h: 10, frames: [(() => { const P = new Paint(20, 10); puddle(P); return P.out(); })()] },
};

export const PROPS = {
  torii: { w: 56, h: 56, anchor: [28, 55], frames: [toriiRows()] },
  lantern: { w: 16, h: 34, anchor: [8, 33], frames: [lanternRows(0), lanternRows(1)] },
  bamboo: { w: 24, h: 56, anchor: [12, 55], frames: [bambooRows(-1), bambooRows(0), bambooRows(1)] },
  banner: { w: 16, h: 32, anchor: [2, 31], frames: [bannerRows(0), bannerRows(1)] },
  sakura_tree: { w: 40, h: 48, anchor: [20, 47], frames: [sakuraTreeRows()] },
  fox_spirit: { w: 22, h: 24, anchor: [11, 23], frames: [foxRows()] },
  shrine_keeper: { w: 16, h: 26, anchor: [8, 25], frames: [keeperRows()] },
  frond: { w: 96, h: 40, anchor: [0, 0], frames: [frondRows()] },
};

/**
 * A tile or prop for a layer and orientation. 'ne' is the authored art;
 * 'nw' is its exact horizontal mirror (the other iso orientation).
 */
export function tileArt(name, { layer = 'living', orient = 'ne', frame = 0 } = {}) {
  const src = TILES[name] ?? PROPS[name];
  if (!src) throw new Error(`unknown tile: ${name}`);
  const rows = src.frames[frame % src.frames.length];
  const mirrored = orient === 'nw' ? mirror(rows) : rows;
  return {
    w: src.w,
    h: src.h,
    anchor: src.anchor ?? [src.w / 2, src.h - 1],
    legend: layer === 'reflection' ? REFLECTION_LEGEND : TILE_LEGEND,
    rows: mirrored,
    frames: src.frames.length,
  };
}

export function tileCount() {
  return Object.keys(TILES).length + Object.keys(PROPS).length;
}
