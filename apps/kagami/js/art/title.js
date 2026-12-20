// Moonlit title screen and the three parallax plates used across KAGAMI.
// Same painting, two lights: the reflection variant is the living plate with
// the palette swapped, never a new drawing. Plates are palette-indexed pixel
// buffers baked once; the 6 fps ambient layer only offsets baked strips.

import { PALETTE, COLOR_NAMES, REFLECTION_MAP, bayer, color } from './palette.js';
import { drawText, drawBrushText, brushWidth } from './font.js';

const INDEX = new Map(COLOR_NAMES.map((n, i) => [n, i + 1]));
const HEX = new Map(COLOR_NAMES.map((n) => [n, PALETTE[n]]));

function hash(x, y, seed = 0) {
  let n = (x * 374761393 + y * 668265263 + seed * 2246822519) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/**
 * A big palette-indexed pixel buffer. 0 is transparent; the rest index the
 * master palette. Baked once into a canvas per light variant.
 */
export class Plate {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.idx = new Uint8Array(w * h);
    this._canvases = [null, null];
  }

  set(x, y, name) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return this;
    if (name == null) return this;
    this.idx[y * this.w + x] = INDEX.get(name) ?? 0;
    return this;
  }

  get(x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
    const i = this.idx[y * this.w + x];
    return i ? COLOR_NAMES[i - 1] : null;
  }

  rect(x, y, w, h, name) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, name);
    return this;
  }

  hline(x0, x1, y, name) {
    const a = Math.min(x0, x1);
    const b = Math.max(x0, x1);
    for (let x = a; x <= b; x++) this.set(x, y, name);
    return this;
  }

  frame(x, y, w, h, name) {
    this.hline(x, x + w - 1, y, name);
    this.hline(x, x + w - 1, y + h - 1, name);
    this.vline(x, y, y + h - 1, name);
    this.vline(x + w - 1, y, y + h - 1, name);
    return this;
  }

  vline(x, y0, y1, name) {
    const a = Math.min(y0, y1);
    const b = Math.max(y0, y1);
    for (let y = a; y <= b; y++) this.set(x, y, name);
    return this;
  }

  line(x0, y0, x1, y1, name) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    let dx = Math.abs(x1 - x0);
    let dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let x = x0;
    let y = y0;
    for (;;) {
      this.set(x, y, name);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x += sx; }
      if (e2 <= dx) { err += dx; y += sy; }
    }
    return this;
  }

  ellipse(cx, cy, rx, ry, name, { hollow = false } = {}) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const nx = (x - cx) / (rx + 0.5);
        const ny = (y - cy) / (ry + 0.5);
        const d = nx * nx + ny * ny;
        if (d > 1) continue;
        if (hollow && d < 0.5) continue;
        this.set(x, y, name);
      }
    }
    return this;
  }

  /** Dithered vertical gradient through colour stops [y, name]. */
  gradient(y0, y1, stops) {
    for (let y = Math.max(0, y0); y <= Math.min(this.h - 1, y1); y++) {
      let a = stops[0];
      let b = stops[stops.length - 1];
      for (let i = 0; i < stops.length - 1; i++) {
        if (y >= stops[i][0] && y <= stops[i + 1][0]) { a = stops[i]; b = stops[i + 1]; break; }
      }
      const span = Math.max(1, b[0] - a[0]);
      const t = Math.max(0, Math.min(1, (y - a[0]) / span));
      for (let x = 0; x < this.w; x++) this.set(x, y, bayer(x, y) < t ? b[1] : a[1]);
    }
    return this;
  }

  /** A pixel cumulus: puffs unioned, then flat bands following the outline. */
  cloud(cx, baseY, size, seed, { lit = 'moon', dark = 'ind1' } = {}) {
    const w = Math.round(size);
    const h = Math.round(size * 0.42);
    const mask = new Uint8Array(w * h);
    const puffs = 2 + Math.floor(size / 20);
    for (let p = 0; p < puffs; p++) {
      const u = (p + 0.5) / puffs;
      const px = Math.round(u * (w - 1));
      const tall = Math.round(h * (0.42 + 0.5 * Math.sin(u * Math.PI)) * (0.75 + hash(p, seed, 1) * 0.4));
      const r = Math.max(4, Math.round(tall * 0.62));
      const cy = h - 2 - Math.round(hash(p, seed, 2) * 2);
      for (let y = -r; y <= r; y++) {
        for (let x = -r; x <= r; x++) {
          if (x * x + y * y > r * r) continue;
          const mx = px + x;
          const my = cy + y;
          if (mx < 0 || mx >= w || my < 0 || my >= h) continue;
          if (y > 0 && my > cy + Math.round(r * 0.5)) continue;
          mask[my * w + mx] = 1;
        }
      }
    }
    const rim = lit === 'moon' ? 'moon2' : 'moon1';
    const top = lit === 'moon' ? 'moon1' : 'moon0';
    for (let x = 0; x < w; x++) {
      let topY = -1;
      let botY = -1;
      for (let y = 0; y < h; y++) {
        if (!mask[y * w + x]) continue;
        if (topY < 0) topY = y;
        botY = y;
      }
      if (topY < 0) continue;
      for (let y = topY; y <= botY; y++) {
        const d = y - topY;
        const e = botY - y;
        let c;
        if (d < 1) c = rim;
        else if (d < 3) c = top;
        else if (e < 3) c = 'ink2';
        else if (e < 6) c = 'plum0';
        else c = dark;
        this.set(cx + x - Math.floor(w / 2), baseY - (h - y), c);
      }
    }
    return this;
  }

  canvas(reflection = false) {
    const slot = reflection ? 1 : 0;
    if (this._canvases[slot]) return this._canvases[slot];
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = this.w;
    c.height = this.h;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(this.w, this.h);
    for (let i = 0; i < this.idx.length; i++) {
      const n = this.idx[i];
      if (!n) continue;
      let name = COLOR_NAMES[n - 1];
      if (reflection) name = REFLECTION_MAP[name] ?? name;
      const hex = HEX.get(name) ?? PALETTE[name];
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      const o = i * 4;
      img.data[o] = r;
      img.data[o + 1] = g;
      img.data[o + 2] = b;
      img.data[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    this._canvases[slot] = c;
    return c;
  }
}

// ---------------------------------------------------------------------------
// Plates
// ---------------------------------------------------------------------------

export const PARALLAX = { far: 0.25, mid: 0.5, near: 1.2 };

function paintSky(w, h) {
  const P = new Plate(w, h);
  P.gradient(0, h - 1, [
    [0, 'ink0'],
    [40, 'ink2'],
    [96, 'ind1'],
    [142, 'plum0'],
    [196, 'ind2'],
    [230, 'ind1'],
    [h - 1, 'ink2'],
  ]);
  // Stars, sparse and dim, thicker near the top.
  for (let i = 0; i < 90; i++) {
    const x = Math.floor(hash(i, 1, 3) * w);
    const y = Math.floor(hash(i, 2, 3) * 150);
    const r = hash(i, 3, 3);
    P.set(x, y, r > 0.7 ? 'moon3' : r > 0.4 ? 'moon1' : 'moon0');
    if (r > 0.85) P.set(x + 1, y, 'moon1');
  }
  return P;
}

function paintMoon(P, cx, cy, r) {
  // Dithered glow, four steps, never a soft blur.
  for (let ring = 4; ring >= 1; ring--) {
    const rr = r + ring * 7;
    for (let y = -rr; y <= rr; y++) {
      for (let x = -rr; x <= rr; x++) {
        const d = Math.sqrt(x * x + y * y);
        if (d > rr || d < r) continue;
        const t = 1 - (d - r) / (rr - r);
        if (bayer(cx + x, cy + y) < t * 0.18 * ring) {
          P.set(cx + x, cy + y, ring < 3 ? 'moon0' : 'ind2');
        }
      }
    }
  }
  // Disc: lit from the upper-left, shaded lower-right.
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      if (x * x + y * y > r * r) continue;
      const nx = x / r;
      const ny = y / r;
      const edge = Math.sqrt(nx * nx + ny * ny);
      let c = 'moon3';
      if (edge > 0.93) c = 'moon2';
      const shade = nx * 0.55 + ny * 0.75;
      if (shade > 0.45) c = 'moon2';
      if (shade > 0.78) c = 'moon1';
      P.set(cx + x, cy + y, c);
    }
  }
  // Craters: small flat patches with a rim, all on the lit half.
  const craters = [[-22, -14, 6], [8, -24, 5], [-8, -4, 3], [18, -8, 4], [-30, 6, 3]];
  for (const [ox, oy, rr] of craters) {
    for (let y = -rr; y <= rr; y++) {
      for (let x = -rr; x <= rr; x++) {
        const d = Math.sqrt(x * x + y * y);
        if (d > rr) continue;
        if (d > rr - 1) P.set(cx + ox + x, cy + oy + y, 'moon2');
        else if (bayer(cx + ox + x, cy + oy + y) < 0.16) P.set(cx + ox + x, cy + oy + y, 'moon2');
      }
    }
  }
  return P;
}

function paintCloudSea(P, w, y0, seed) {
  // Low scud first, crossing the moon's rows, then the bright sea below.
  for (let i = 0; i < 5; i++) {
    const x = Math.floor(hash(i, 4, seed) * w);
    const y = y0 - 34 + Math.floor(hash(i, 5, seed) * 22);
    P.cloud(x, y, 52 + hash(i, 6, seed) * 46, seed + i, { lit: 'dim', dark: 'ink2' });
  }
  for (let i = 0; i < 6; i++) {
    const x = Math.floor(hash(i, 7, seed) * w);
    const y = y0 + Math.floor(hash(i, 8, seed) * 24);
    P.cloud(x, y, 38 + hash(i, 9, seed) * 48, seed + i * 3);
  }
  // The sea itself: stepped cloud tops, dark underneath.
  for (let y = y0 + 18; y < P.h; y++) {
    const band = Math.floor((y - y0) / 7);
    for (let x = 0; x < w; x++) {
      if (bayer(x, y) > 0.6 - band * 0.08) P.set(x, y, band % 3 === 0 ? 'ind1' : band % 3 === 1 ? 'plum0' : 'ink2');
    }
  }
  // Lit crests on the top edge of the sea.
  for (let x = 0; x < w; x++) {
    if (hash(x, 1, seed) > 0.3) {
      P.set(x, y0 + 18 + Math.floor(hash(x, 2, seed) * 3), 'moon0');
    }
  }
}

function paintShrine(P, cx, baseY) {
  // Hill.
  for (let x = 0; x < P.w; x++) {
    const y = baseY - 10 - Math.round(Math.sin(x * 0.009) * 10 + Math.sin(x * 0.023 + 1) * 4);
    P.vline(x, y, P.h - 1, 'ink1');
    P.set(x, y, 'plum0');
    P.set(x, y + 1, 'ink2');
    if (hash(x, 3, 2) > 0.92) P.set(x, y - 1, 'ink1');
  }

  // Small three-tier pagoda on the left.
  const px = cx - 104;
  const py = baseY - 22;
  for (let tier = 0; tier < 3; tier++) {
    const ty = py - tier * 14;
    const tw = 24 - tier * 4;
    P.rect(px - 6, ty, 12, 10, 'ink1');
    P.rect(px - 5, ty + 3, 3, 5, 'ink2');
    P.rect(px + 2, ty + 3, 3, 5, 'ink2');
    P.set(px - 4, ty + 4, 'gold2');
    P.set(px + 3, ty + 4, 'gold2');
    for (let i = 0; i < 5; i++) {
      const rw = tw - Math.abs(i - 2) * 4;
      P.hline(px - Math.floor(rw / 2), px + Math.floor(rw / 2), ty - 4 + i, i === 0 ? 'moon1' : 'ink1');
    }
    P.set(px, ty - 6, 'gold1');
  }

  // Main hall.
  const hx = cx - 62;
  const hy = baseY - 56;
  // Stone platform.
  P.rect(hx + 6, baseY - 8, 112, 8, 'plum0');
  P.hline(hx + 4, hx + 119, baseY - 9, 'moon0');
  P.hline(hx + 6, hx + 117, baseY - 1, 'ink2');
  // Pillars.
  for (const ox of [10, 34, 58, 82, 100]) {
    P.rect(hx + ox, hy + 24, 4, 26, 'verm0');
    P.vline(hx + ox, hy + 24, baseY - 9, 'verm1');
    P.vline(hx + ox + 3, hy + 24, baseY - 9, 'ink2');
  }
  // Walls and glowing shoji.
  P.rect(hx + 14, hy + 30, 20, 18, 'ink2');
  P.rect(hx + 38, hy + 30, 20, 18, 'ink2');
  P.rect(hx + 62, hy + 30, 20, 18, 'ink2');
  P.rect(hx + 86, hy + 30, 16, 18, 'ink2');
  for (const wx of [18, 42, 66, 90]) {
    P.rect(hx + wx, hy + 34, 8, 8, 'gold1');
    P.rect(hx + wx + 1, hy + 35, 6, 6, 'gold2');
    P.vline(hx + wx + 3, hy + 35, hy + 40, 'gold0');
    P.hline(hx + wx + 1, hx + wx + 6, hy + 38, 'gold0');
  }
  // Great roof: stepped curve with upturned eaves.
  for (let i = 0; i < 12; i++) {
    const rw = 150 - Math.abs(i - 6) * 8;
    P.hline(cx - Math.floor(rw / 2), cx + Math.floor(rw / 2), hy + i + 8, i < 2 ? 'moon1' : 'ink1');
  }
  P.hline(cx - 74, cx + 74, hy + 20, 'ink1');
  P.hline(cx - 78, cx - 70, hy + 18, 'ink1');
  P.hline(cx + 70, cx + 78, hy + 18, 'ink1');
  P.set(cx - 79, hy + 17, 'moon1');
  P.set(cx + 79, hy + 17, 'moon1');
  P.hline(cx - 74, cx + 74, hy + 21, 'ink2');
  // Ridge and finials.
  P.hline(cx - 34, cx + 34, hy + 7, 'plum0');
  P.hline(cx - 32, cx + 32, hy + 6, 'moon0');
  P.rect(cx - 3, hy + 2, 6, 5, 'gold0');
  P.hline(cx - 4, cx + 4, hy + 1, 'gold1');
  P.set(cx - 6, hy + 1, 'gold2');
  P.set(cx + 6, hy + 1, 'gold2');

  // Big torii to the right.
  const tx = cx + 78;
  const ty = baseY - 62;
  P.rect(tx, ty + 22, 5, 40, 'verm0');
  P.rect(tx + 40, ty + 22, 5, 40, 'verm0');
  P.vline(tx + 1, ty + 22, baseY - 1, 'verm1');
  P.vline(tx + 41, ty + 22, baseY - 1, 'verm1');
  P.vline(tx + 4, ty + 22, baseY - 1, 'ink2');
  P.rect(tx - 10, ty + 10, 66, 5, 'verm0');
  P.hline(tx - 12, tx + 57, ty + 9, 'ink1');
  P.hline(tx - 8, tx + 53, ty + 15, 'verm1');
  P.hline(tx - 14, tx + 59, ty + 4, 'ink1');
  P.hline(tx - 10, tx + 55, ty + 3, 'moon1');
  P.rect(tx + 18, ty + 16, 12, 8, 'ink1');
  P.frame(tx + 18, ty + 16, 12, 8, 'gold1');

  // Steps down the hill.
  for (let i = 0; i < 12; i++) {
    P.hline(cx - 12 - i * 2, cx + 12 + i * 2, baseY - 2 + i * 3, i % 2 ? 'plum0' : 'ink2');
    P.hline(cx - 12 - i * 2, cx + 12 + i * 2, baseY - 3 + i * 3, 'moon0');
  }

  // Bamboo silhouettes, dense at the edges.
  for (let i = 0; i < 22; i++) {
    const left = i < 11;
    const x = left ? 6 + i * 8 : P.w - 8 - (i - 11) * 8;
    const h = 44 + hash(i, 9, 2) * 64;
    P.vline(x, baseY - h, baseY, 'ink1');
    P.set(x, baseY - h, 'plum0');
    for (let n = 0; n < 5; n++) {
      const y = baseY - h + 10 + n * 14;
      const lean = n % 2 ? 7 : -7;
      P.line(x, y, x + lean, y - 5, 'ink1');
      P.line(x + 1, y, x + lean + 1, y - 4, 'plum0');
    }
  }
  return P;
}

function paintForeground(P) {
  // Big sakura branch from the top-left.
  P.line(0, 12, 34, 24, 'ink1');
  P.line(0, 14, 34, 26, 'ink1');
  P.line(0, 13, 34, 25, 'plum0');
  P.line(34, 24, 72, 16, 'ink1');
  P.line(34, 26, 72, 18, 'ink1');
  P.line(34, 25, 72, 17, 'plum0');
  P.line(34, 24, 54, 44, 'ink1');
  P.line(35, 25, 55, 45, 'ink1');
  P.line(54, 44, 58, 62, 'ink1');
  P.line(72, 16, 88, 10, 'ink1');
  // Moon rim on the branch's upper edge.
  P.line(0, 11, 34, 23, 'moon0');
  P.line(34, 23, 72, 15, 'moon0');
  P.line(34, 23, 54, 43, 'plum1');
  P.line(54, 43, 58, 61, 'plum1');
  // Blossom clusters along the branch.
  const branch = [[8, 15], [20, 20], [30, 23], [44, 21], [58, 18], [70, 16], [40, 30], [48, 38], [54, 46], [57, 56], [80, 12]];
  for (let i = 0; i < branch.length; i++) {
    const [bx, by] = branch[i];
    for (let n = 0; n < 5; n++) {
      const ox = Math.round((hash(i, n, 9) - 0.5) * 9);
      const oy = Math.round((hash(i, n + 7, 9) - 0.5) * 7) - 2;
      const x = bx + ox;
      const y = by + oy;
      P.set(x, y, 'A');
      P.set(x + 1, y, 'A');
      P.set(x, y + 1, 'a');
      if (hash(i, n + 13, 9) > 0.5) P.set(x + 1, y + 1, 'B');
      if (hash(i, n + 21, 9) > 0.7) P.set(x + 2, y, 'B');
    }
  }
  // Bamboo on the right, three stalks.
  for (let i = 0; i < 4; i++) {
    const x = P.w - 22 - i * 12;
    const top = 34 + Math.floor(hash(i, 6, 4) * 60);
    P.rect(x, top, 3, P.h - top, 'ink1');
    P.vline(x + 1, top, P.h - 1, 'jade0');
    for (let y = top + 10; y < P.h; y += 18) {
      P.hline(x - 1, x + 3, y, 'jade0');
      P.line(x, y, x + (i % 2 ? 9 : -9), y - 6, 'ink1');
      P.line(x + 1, y, x + (i % 2 ? 10 : -10), y - 5, 'jade0');
      P.line(x + 1, y, x + (i % 2 ? 7 : -7), y + 2, 'ink1');
    }
  }
  // Grass at the bottom edge.
  for (let x = 0; x < P.w; x++) {
    if (hash(x, 7, 4) > 0.42) {
      const h = 2 + Math.floor(hash(x, 8, 4) * 6);
      P.vline(x, P.h - 1 - h, P.h - 1, 'ink1');
      P.set(x, P.h - 1 - h, 'jade0');
      if (hash(x, 9, 4) > 0.8) P.set(x + 1, P.h - 3 - h, 'plum0');
    }
  }
  // Stone lantern at the left, half in frame.
  const lx = 18;
  const ly = 200;
  P.rect(lx - 5, ly + 26, 14, 8, 'plum0');
  P.rect(lx - 2, ly + 12, 8, 15, 'plum0');
  P.rect(lx - 6, ly + 4, 16, 9, 'plum0');
  P.frame(lx - 6, ly + 4, 16, 9, 'ink1');
  P.rect(lx - 2, ly + 7, 8, 4, 'gold2');
  P.rect(lx - 1, ly + 8, 6, 2, 'gold3');
  P.hline(lx - 8, lx + 12, ly + 3, 'ink1');
  P.hline(lx - 4, lx + 8, ly + 2, 'moon1');
  P.set(lx + 4, ly, 'ink1');
  return P;
}

function buildPlates() {
  const far = paintSky(560, 270);
  paintMoon(far, 150, 82, 54);
  paintCloudSea(far, 560, 196, 21);

  const mid = new Plate(640, 270);
  paintShrine(mid, 320, 238);

  const near = new Plate(720, 270);
  paintForeground(near);

  return { far, mid, near };
}

// Separate animated cloud strips so clouds actually cross the moon.
function buildCloudStrips() {
  const high = new Plate(560, 70);
  for (let i = 0; i < 4; i++) high.cloud(70 + i * 140, 52 + (i % 2) * 8, 58 + i * 8, 40 + i);
  const low = new Plate(560, 50);
  for (let i = 0; i < 5; i++) low.cloud(50 + i * 112, 34 + (i % 3) * 5, 50 + (i % 3) * 10, 60 + i, { lit: 'dim', dark: 'ink2' });
  return { high, low };
}

let PLATES = null;
let CLOUDS = null;

function ensure() {
  if (!PLATES) {
    PLATES = buildPlates();
    CLOUDS = buildCloudStrips();
  }
  return PLATES;
}

function blit(ctx, plate, x, y, reflection) {
  const c = plate.canvas(reflection);
  if (c) ctx.drawImage(c, Math.round(x), Math.round(y));
}

function blitWrapped(ctx, plate, x, y, reflection) {
  const c = plate.canvas(reflection);
  if (!c) return;
  const w = c.width;
  let ox = Math.round(x) % w;
  if (ox > 0) ox -= w;
  for (let px = ox; px < 480; px += w) ctx.drawImage(c, px, Math.round(y));
}

function drawPetals(ctx, frame, reflection) {
  const c1 = color(reflection ? 'jade2' : 'sak1');
  const c2 = color(reflection ? 'jade1' : 'sak0');
  for (let i = 0; i < 34; i++) {
    const speed = 1.2 + hash(i, 11, 2) * 2.2;
    const y = (hash(i, 12, 2) * 270 + frame * speed * 1.4) % 270;
    const x = (hash(i, 13, 2) * 480 + Math.sin(frame * 0.18 + i) * 6 + frame * 0.6) % 480;
    ctx.fillStyle = i % 3 ? c1 : c2;
    ctx.fillRect(Math.round(x), Math.round(y), i % 4 ? 2 : 1, 1);
  }
}

function drawLanterns(ctx, frame, reflection) {
  const body = color(reflection ? 'jade1' : 'verm1');
  const glow = color(reflection ? 'jade3' : 'gold2');
  const cap = color('ink1');
  for (let i = 0; i < 7; i++) {
    const x = (hash(i, 21, 5) * 480 + frame * (2 + hash(i, 22, 5) * 3)) % 480;
    const y = 150 + hash(i, 23, 5) * 100 + Math.round(Math.sin(frame * 0.2 + i) * 2);
    // Dithered warm halo.
    for (let r = 6; r >= 1; r--) {
      for (let a = 0; a < 10; a++) {
        const ang = (a / 10) * Math.PI * 2;
        const gx = Math.round(x + Math.cos(ang) * r);
        const gy = Math.round(y + 2 + Math.sin(ang) * r * 0.6);
        if (bayer(gx, gy) < (1 - r / 7) * 0.5) {
          ctx.fillStyle = color(reflection ? 'jade0' : 'gold0');
          ctx.fillRect(gx, gy, 1, 1);
        }
      }
    }
    ctx.fillStyle = cap;
    ctx.fillRect(Math.round(x) - 2, Math.round(y) - 1, 5, 1);
    ctx.fillStyle = body;
    ctx.fillRect(Math.round(x) - 2, Math.round(y), 4, 6);
    ctx.fillStyle = glow;
    ctx.fillRect(Math.round(x) - 1, Math.round(y) + 1, 2, 4);
    ctx.fillStyle = cap;
    ctx.fillRect(Math.round(x) - 1, Math.round(y) + 6, 2, 1);
    ctx.fillStyle = glow;
    ctx.fillRect(Math.round(x), Math.round(y) + 7, 1, 1);
  }
}

function drawWindowLights(ctx, reflection, frame) {
  const warm = color(reflection ? 'jade2' : 'gold2');
  const dim = color(reflection ? 'jade1' : 'gold1');
  const flicker = Math.floor(frame / 2) % 3 !== 0;
  ctx.fillStyle = flicker ? warm : dim;
  // Matches the painted windows of the hall on the mid plate (offset -80).
  ctx.fillRect(158, 200, 3, 3);
  ctx.fillRect(182, 200, 3, 3);
  ctx.fillRect(206, 200, 2, 3);
  ctx.fillRect(230, 200, 2, 3);
}

/** Draw one parallax layer at its depth. Exposed for tests and the art lab. */
export function drawLayer(ctx, name, { cam = 0, reflection = false, frame = 0 } = {}) {
  const plates = ensure();
  const z = PARALLAX[name];
  const plate = plates[name];
  const x = -cam * z;
  if (name === 'far') {
    blit(ctx, plate, x, 0, reflection);
    blitWrapped(ctx, CLOUDS.high, x * 1.3 + frame * 0.35, 54, reflection);
    blitWrapped(ctx, CLOUDS.low, x * 1.6 + 80 + frame * 0.7, 112, reflection);
  } else if (name === 'mid') {
    blit(ctx, plate, x - 80, 0, reflection);
    drawWindowLights(ctx, reflection, frame);
  } else {
    blit(ctx, plate, x - 120, 0, reflection);
    drawLanterns(ctx, frame, reflection);
    drawPetals(ctx, frame, reflection);
  }
}

export function drawTitleLockup(ctx, { frame = 0, reflection = false } = {}) {
  const main = reflection ? 'jade2' : 'moon3';
  const sub = reflection ? 'jade1' : 'moon1';
  const seal = reflection ? 'jade0' : 'verm1';
  const sealInk = 'moon3';
  const right = 456;
  const w = brushWidth('KAGAMI', 3);
  const x = right - w;
  // Ink backing keeps the letters off the sky.
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = color('ink1');
  ctx.fillRect(x - 6, 34, w + 12, 34);
  ctx.restore();
  drawBrushText(ctx, 'KAGAMI', x, 36, { color: main, scale: 3 });
  // Seal under the title's right end, with a hand-cut crescent.
  const sx = right - 15;
  const sy = 76;
  ctx.fillStyle = color(seal);
  ctx.fillRect(sx, sy, 15, 15);
  ctx.fillStyle = color('verm0');
  ctx.fillRect(sx + 2, sy, 1, 1);
  ctx.fillRect(sx + 11, sy + 14, 2, 1);
  ctx.fillRect(sx, sy + 4, 1, 1);
  for (let y = 0; y < 15; y++) {
    for (let x = 0; x < 15; x++) {
      const dx = x - 7;
      const dy = y - 7;
      const outer = dx * dx + dy * dy <= 30;
      const ix = x - 9.4;
      const inner = ix * ix + dy * dy <= 24;
      if (outer && !inner) {
        ctx.fillStyle = color(sealInk);
        ctx.fillRect(sx + x, sy + y, 1, 1);
      }
    }
  }

  // Subtitle on a thin ink strip so clouds never eat it.
  ctx.save();
  ctx.globalAlpha = 0.7;
  ctx.fillStyle = color('ink1');
  ctx.fillRect(right - 152, 93, 152, 10);
  ctx.restore();
  drawText(ctx, 'A MOON IN TWO WORLDS', right, 96, { color: sub, align: 'right' });
  // Gold rule with a diamond.
  ctx.fillStyle = color('gold1');
  ctx.fillRect(right - 150, 106, 150, 1);
  ctx.fillStyle = color('gold2');
  ctx.fillRect(right - 4, 104, 3, 3);
  // Blinking prompt, 6 fps.
  if (Math.floor(frame / 3) % 2 === 0) {
    drawText(ctx, 'PRESS ENTER', right, 234, { color: reflection ? 'moon3' : 'gold2', align: 'right' });
  }
  drawText(ctx, 'KAGAMI  ·  VERMILION SHRINE', right, 246, { color: reflection ? 'jade1' : 'moon0', align: 'right' });
}

/**
 * The title scene. Draw at 1x on a 480x270 canvas; the lab scales the result
 * with nearest-neighbour 3x.
 */
export const TITLE = {
  w: 480,
  h: 270,
  fps: 6,
  parallax: PARALLAX,
  draw(ctx, { time = 0, cam = null, reflection = false, lockup = true } = {}) {
    ensure();
    const frame = Math.floor(time * 6);
    const drift = cam == null
      ? Math.sin(time * 0.11) * 40 + Math.sin(time * 0.045 + 1) * 18
      : cam;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, 480, 270);
    drawLayer(ctx, 'far', { cam: drift, reflection, frame });
    drawLayer(ctx, 'mid', { cam: drift, reflection, frame });
    drawLayer(ctx, 'near', { cam: drift, reflection, frame });
    if (lockup) drawTitleLockup(ctx, { frame, reflection });
    ctx.restore();
  },
  plates: () => ensure(),
};
