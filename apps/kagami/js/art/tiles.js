// Vermilion Shrine tileset and props.
// Ground tiles are one 32x16 iso footprint; walls and cliffs are 32x24
// (footprint plus an 8 px face), a backwards-compatible extension recorded in
// the KG-010 notes. Every tile has a living and a reflection variant drawn
// from the same rows: the reflection only swaps the light.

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

function groundBase({ base, lit, dark, edgeLit = null, edgeDark = null, seed = 1, density = 0.14 }) {
  const P = new Paint(TILE_W, TILE_H);
  for (let y = 0; y < TILE_H; y++) {
    const { x0, x1 } = SPANS[y];
    for (let x = x0; x <= x1; x++) {
      // Texture comes in 4x2 clusters, never single-pixel salt and pepper.
      const big = hash(x >> 2, y >> 1, seed);
      const fine = hash(x, y, seed + 7);
      let ch = base;
      if (big > 1 - density) ch = lit;
      else if (big < density * 0.55) ch = dark;
      if (fine > 0.965) ch = lit;
      else if (fine < 0.035) ch = dark;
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
      if (insideDiamond(x, y)) P.set(x, y, 'p');
      x += hash(i, r, seed) > 0.5 ? 1 : -1;
      y += hash(i, r + 9, seed) > 0.42 ? 1 : 0;
    }
  }
}

function moss(P, seed = 11) {
  for (let n = 0; n < 14; n++) {
    const x = 3 + Math.floor(hash(n, 4, seed) * 22);
    const y = 9 + Math.floor(hash(n, 5, seed) * 6);
    if (!insideDiamond(x, y)) continue;
    P.set(x, y, hash(n, 6, seed) > 0.5 ? 'j' : 'J');
  }
}

function puddle(P) {
  P.ellipse(16, 10, 6, 2, 'w');
  P.ellipse(16, 10, 4, 1, 'W');
  P.set(12, 9, 'N');
  P.set(13, 9, 'W');
}

function stoneTile(opts = {}) {
  const calm = !!opts.calm;
  const P = groundBase({
    base: 'M', lit: calm ? 'M' : 'N', dark: 'm', seed: 2,
    edgeLit: calm ? null : 'N', edgeDark: calm ? null : 'p',
    density: calm ? 0.02 : 0.045, ...opts,
  });
  // Flagstone seams: broken lines, never a full grid. A calm floor keeps one
  // faint seam so it still reads as stone, not a flat colour.
  for (const y of calm ? [7] : [5, 12]) {
    for (let x = 0; x < TILE_W; x++) {
      if (!insideDiamond(x, y) || hash(x, y, 21) < (calm ? 0.62 : 0.3)) continue;
      P.set(x, y, calm ? 'm' : 'p');
      if (!calm && hash(x, y, 22) > 0.7) P.set(x, y - 1, 'm');
    }
  }
  if (!calm) {
    for (const x of [8, 22]) {
      for (let y = 0; y < TILE_H; y++) {
        if (!insideDiamond(x, y) || hash(x, y, 23) < 0.24) continue;
        P.set(x, y, 'p');
        if (hash(x, y, 24) > 0.7) P.set(x + 1, y, 'm');
      }
    }
  }
  if (opts.crack !== false && !calm) cracks(P);
  return P.out();
}

function gravelTile() {
  const P = groundBase({ base: 'm', lit: 'N', dark: 'M', edgeLit: 'M', edgeDark: 'p', seed: 4 });
  for (let n = 0; n < 40; n++) {
    const x = Math.floor(hash(n, 11, 9) * TILE_W);
    const y = Math.floor(hash(n, 12, 9) * TILE_H);
    if (insideDiamond(x, y)) P.set(x, y, hash(n, 13) > 0.5 ? 'S' : 'M');
  }
  return P.out();
}

function grassTile() {
  const P = groundBase({ base: 'j', lit: 'J', dark: 'k', edgeLit: 'J', edgeDark: 'p', seed: 6 });
  for (let n = 0; n < 18; n++) {
    const x = 3 + Math.floor(hash(n, 21, 6) * 26);
    const y = 4 + Math.floor(hash(n, 22, 6) * 10);
    if (!insideDiamond(x, y)) continue;
    P.set(x, y, 'J');
    if (hash(n, 23) > 0.6) P.set(x, y - 1, 'q');
  }
  return P.out();
}

function sakuraTile(opts = {}) {
  const calm = !!opts.calm;
  const P = groundBase({
    base: 'M', lit: calm ? 'M' : 'N', dark: 'm', seed: 8,
    edgeLit: calm ? null : 'N', edgeDark: calm ? null : 'p',
    density: calm ? 0.02 : 0.14,
  });
  petals(P, 3, calm ? 3 : 14);
  petals(P, 17, calm ? 2 : 8);
  return P.out();
}

function waterTile(frame = 0) {
  const P = new Paint(TILE_W, TILE_H);
  for (let y = 0; y < TILE_H; y++) {
    const { x0, x1 } = SPANS[y];
    for (let x = x0; x <= x1; x++) {
      const wave = Math.sin((x + frame * 3) * 0.7 + y * 1.9) > 0.55;
      P.set(x, y, wave ? 'W' : 'w');
    }
  }
  for (let y = 0; y < TILE_H; y++) {
    const { x0, x1 } = SPANS[y];
    P.set(x0, y, 'N');
    P.set(x1, y, 'i');
  }
  // Moon glint on the upper-left edge.
  P.hline(10, 17, 2, 'N');
  P.hline(8, 12, 3, 'W');
  return P.out();
}

function bridgeTile() {
  const P = groundBase({ base: 'g', lit: 'G', dark: 'v', edgeLit: 'Y', edgeDark: 'k', seed: 10 });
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
  return P.out();
}

function stairsTile() {
  const P = groundBase({ base: 'M', lit: 'N', dark: 'm', edgeLit: 'N', edgeDark: 'p', seed: 12 });
  for (let step = 0; step < 4; step++) {
    const y = 3 + step * 3;
    for (let x = 0; x < TILE_W; x++) {
      if (!insideDiamond(x, y)) continue;
      P.set(x, y, 'N');
      if (insideDiamond(x, y + 1)) P.set(x, y + 1, step % 2 ? 'm' : 'p');
    }
  }
  return P.out();
}

function cliffTile() {
  const W = 32;
  const H = 32;
  const P = new Paint(W, H);
  // Top face: full diamond, rock.
  for (let y = 0; y < 16; y++) {
    const { x0, x1 } = SPANS[y];
    for (let x = x0; x <= x1; x++) {
      let ch = 'p';
      const r = hash(x, y, 14);
      if (r > 0.8) ch = 'P';
      else if (r < 0.15) ch = 'k';
      P.set(x, y, ch);
    }
    P.set(x0, y, 'P');
  }
  // 16 px face: bottom half of the diamond pushed down.
  for (let d = 8; d < 16; d++) {
    const { x0, x1 } = SPANS[d];
    const y = 16 + (d - 8);
    for (let x = x0; x <= x1; x++) {
      const left = x < 16;
      let ch = left ? 'p' : 'k';
      const r = hash(x, y, 15);
      if (r > 0.85) ch = left ? 'P' : 'p';
      else if (r < 0.12) ch = 'K';
      if ((y - 16) % 4 === 3) ch = 'k';
      P.set(x, y, ch);
    }
    P.set(x0, y, 'P');
    P.set(x1, y, 'K');
  }
  return P.out();
}

function wallTile() {
  const P = new Paint(32, 24);
  // Top: stone coping.
  for (let y = 0; y < 16; y++) {
    const { x0, x1 } = SPANS[y];
    for (let x = x0; x <= x1; x++) {
      const r = hash(x, y, 16);
      P.set(x, y, r > 0.82 ? 'N' : r < 0.12 ? 'm' : 'M');
    }
    P.set(x0, y, 'N');
    P.set(x1, y, 'p');
  }
  // Front faces: vermilion plaster with ink sill.
  for (let d = 8; d < 16; d++) {
    const { x0, x1 } = SPANS[d];
    const y = 8 + d; // rows 16..23
    for (let x = x0; x <= x1; x++) {
      const left = x < 16;
      let ch = left ? 'V' : 'v';
      if (y >= 22) ch = 'k';
      else if ((x + d) % 7 === 0) ch = left ? 'x' : 'V';
      P.set(x, y, ch);
    }
    P.set(x0, y, 'p');
    P.set(x1, y, 'K');
  }
  // Gold pin caps.
  P.set(2, 17, 'G');
  P.set(29, 17, 'G');
  P.set(2, 16, 'Y');
  P.set(29, 16, 'Y');
  return P.out();
}

// A cracked wall: the one wall you can break reads as cracked before you hit it.
function crackedWallTile() {
  const P = new Paint(32, 24);
  P.stamp(wallTile(), 0, 0);
  P.line(13, 16, 15, 19, 'x');
  P.line(15, 19, 12, 22, 'x');
  P.line(12, 22, 14, 23, 'v');
  P.line(15, 17, 17, 18, 'v');
  P.set(12, 17, 'Y');
  P.set(14, 20, 'Y');
  P.set(13, 23, 'Y');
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
  ground_stone: { w: 32, h: 16, frames: [stoneTile()] },
  // Calm variants: same stone, no per-tile rim or salt-and-pepper, for rooms
  // where characters have to read over a large open floor (the hub courtyard).
  ground_stone_calm: { w: 32, h: 16, frames: [stoneTile({ calm: true })] },
  ground_sakura_calm: { w: 32, h: 16, frames: [sakuraTile({ calm: true })] },
  ground_gravel: { w: 32, h: 16, frames: [gravelTile()] },
  ground_grass: { w: 32, h: 16, frames: [grassTile()] },
  ground_sakura: { w: 32, h: 16, frames: [sakuraTile()] },
  ground_water: { w: 32, h: 16, frames: [waterTile(0), waterTile(1)] },
  bridge: { w: 32, h: 16, frames: [bridgeTile()] },
  stairs: { w: 32, h: 16, frames: [stairsTile()] },
  cliff: { w: 32, h: 32, anchor: [16, 31], frames: [cliffTile()] },
  wall: { w: 32, h: 24, anchor: [16, 23], frames: [wallTile()] },
  wall_cracked: { w: 32, h: 24, anchor: [16, 23], frames: [crackedWallTile()] },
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
