// KAGAMI art: a tiny crisp rasteriser that bakes every backdrop and sprite to
// offscreen canvases at boot. No blurred scaling, no runtime image meshes:
// shapes are filled scanline by scanline onto whole pixels in the palette.

import { PAL, W, H, rng32, clamp, lerp, TAU } from './core.js';

// ---------------------------------------------------------------------------
// Rasteriser
// ---------------------------------------------------------------------------

export class Pen {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.canvas = document.createElement('canvas');
    this.canvas.width = w;
    this.canvas.height = h;
    this.g = this.canvas.getContext('2d');
    this.g.imageSmoothingEnabled = false;
  }

  hline(x0, x1, y, c) {
    x0 = Math.round(x0); x1 = Math.round(x1); y = Math.round(y);
    if (y < 0 || y >= this.h) return;
    if (x0 > x1) { const t = x0; x0 = x1; x1 = t; }
    if (x0 < 0) x0 = 0;
    if (x1 >= this.w) x1 = this.w - 1;
    if (x0 > x1) return;
    this.g.fillStyle = c;
    this.g.fillRect(x0, y, x1 - x0 + 1, 1);
  }

  vline(x, y0, y1, c) {
    x = Math.round(x); y0 = Math.round(y0); y1 = Math.round(y1);
    if (x < 0 || x >= this.w) return;
    if (y0 > y1) { const t = y0; y0 = y1; y1 = t; }
    if (y0 < 0) y0 = 0;
    if (y1 >= this.h) y1 = this.h - 1;
    if (y0 > y1) return;
    this.g.fillStyle = c;
    this.g.fillRect(x, y0, 1, y1 - y0 + 1);
  }

  px(x, y, c) { this.hline(x, x, y, c); }

  rect(x, y, w, h, c) {
    x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    for (let j = 0; j < h; j++) this.hline(x, x + w - 1, y + j, c);
  }

  ellipse(cx, cy, rx, ry, c) {
    if (rx <= 0 || ry <= 0) return;
    const y0 = Math.ceil(cy - ry);
    const y1 = Math.floor(cy + ry);
    for (let y = y0; y <= y1; y++) {
      const t = (y + 0.5 - cy) / ry;
      if (Math.abs(t) >= 1) continue;
      const hw = rx * Math.sqrt(1 - t * t);
      this.hline(Math.round(cx - hw), Math.round(cx + hw) - 1, y, c);
    }
  }

  ring(cx, cy, rx, ry, thick, c) {
    const y0 = Math.ceil(cy - ry);
    const y1 = Math.floor(cy + ry);
    for (let y = y0; y <= y1; y++) {
      const t = (y + 0.5 - cy) / ry;
      if (Math.abs(t) >= 1) continue;
      const hwO = rx * Math.sqrt(1 - t * t);
      const ti = (y + 0.5 - cy) / Math.max(0.01, ry - thick);
      const hwI = Math.abs(ti) < 1 ? (rx - thick) * Math.sqrt(1 - ti * ti) : 0;
      if (hwO - hwI < 0.5) continue;
      if (hwI <= 0.5) {
        this.hline(cx - hwO, cx - hwI - 0.5, y, c);
        this.hline(cx + hwI + 0.5, cx + hwO, y, c);
      } else {
        this.hline(cx - hwO, cx - hwI, y, c);
        this.hline(cx + hwI, cx + hwO, y, c);
      }
    }
  }

  // Partial ring between two angles (0 = right, clockwise on screen).
  arc(cx, cy, rx, ry, thick, a0, a1, c) {
    const steps = Math.max(12, Math.ceil((Math.abs(a1 - a0) * Math.max(rx, ry)) / 0.6));
    for (let i = 0; i <= steps; i++) {
      const a = a0 + ((a1 - a0) * i) / steps;
      const ex = Math.cos(a) * rx;
      const ey = Math.sin(a) * ry;
      const nx = Math.cos(a);
      const ny = Math.sin(a);
      const r = thick / 2;
      this.ellipse(cx + ex, cy + ey, Math.max(0.5, r * Math.abs(nx) + 0.4), Math.max(0.5, r * Math.abs(ny) + 0.4), c);
    }
  }

  poly(pts, c) {
    let minY = Infinity, maxY = -Infinity;
    for (const [x, y] of pts) { if (y < minY) minY = y; if (y > maxY) maxY = y; }
    const y0 = Math.ceil(minY - 0.5);
    const y1 = Math.floor(maxY - 0.5);
    for (let y = y0; y <= y1; y++) {
      const sy = y + 0.5;
      const xs = [];
      for (let i = 0; i < pts.length; i++) {
        const [x1, y1p] = pts[i];
        const [x2, y2p] = pts[(i + 1) % pts.length];
        if ((y1p <= sy && y2p > sy) || (y2p <= sy && y1p > sy)) {
          xs.push(x1 + ((sy - y1p) * (x2 - x1)) / (y2p - y1p));
        }
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        this.hline(Math.round(xs[i]), Math.round(xs[i + 1]) - 1, y, c);
      }
    }
  }

  // Thick segment with round ends (crisp stamped circles).
  line(x0, y0, x1, y1, width, c) {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.ceil(len * 1.6));
    const r = width / 2;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      this.ellipse(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r, r, c);
    }
  }

  // Tapered polyline: width goes from w0 to w1.
  taper(x0, y0, x1, y1, w0, w1, c) {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.ceil(len * 1.6));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const r = lerp(w0, w1, t) / 2;
      this.ellipse(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r, r, c);
    }
  }

  // Add a 1px ink outline around everything opaque on this canvas.
  outline(color, diag = true) {
    const g = this.g;
    const w = this.w, h = this.h;
    const img = g.getImageData(0, 0, w, h);
    const d = img.data;
    const a = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) a[i] = d[i * 4 + 3] > 0 ? 1 : 0;
    const [r, gg, b] = hexRgb(color);
    const nb = diag ? [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] : [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        if (a[idx]) continue;
        let hit = false;
        for (const [dx, dy] of nb) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          if (a[ny * w + nx]) { hit = true; break; }
        }
        if (hit) {
          d[idx * 4] = r; d[idx * 4 + 1] = gg; d[idx * 4 + 2] = b; d[idx * 4 + 3] = 255;
        }
      }
    }
    g.putImageData(img, 0, 0);
  }

  // Paint over opaque pixels only (lighting/rim/shadow pass on a baked sprite).
  shade(maskFn, color) {
    const g = this.g;
    const img = g.getImageData(0, 0, this.w, this.h);
    const d = img.data;
    const [r, gg, b] = hexRgb(color);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const i = (y * this.w + x) * 4;
        if (d[i + 3] === 0) continue;
        if (maskFn(x, y, d, i)) { d[i] = r; d[i + 1] = gg; d[i + 2] = b; }
      }
    }
    g.putImageData(img, 0, 0);
  }
}

export function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// A tinted silhouette copy of a baked canvas, for hit flash and afterimages.
export function makeTint(canvas, color) {
  const c = document.createElement('canvas');
  c.width = canvas.width; c.height = canvas.height;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(canvas, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

// ---------------------------------------------------------------------------
// Shared painting pieces
// ---------------------------------------------------------------------------

const SKY_SHRINE = ['#0b1322', '#0e1a2e', '#12233c', '#172a46', '#1e3454'];

function skyBands(p, y0, y1, cols) {
  const n = cols.length;
  for (let y = y0; y < y1; y++) {
    const t = (y - y0) / Math.max(1, y1 - y0 - 1);
    const i = Math.min(n - 1, Math.floor(t * n));
    p.hline(0, p.w - 1, y, cols[i]);
  }
}

function stars(p, rng, count, x0, y0, x1, y1) {
  const cols = [PAL.steel2, PAL.steel3, PAL.steel1, PAL.steel4];
  for (let i = 0; i < count; i++) {
    const x = x0 + Math.floor(rng() * (x1 - x0));
    const y = y0 + Math.floor(rng() * (y1 - y0));
    const c = cols[Math.floor(rng() * cols.length)];
    p.px(x, y, c);
    if (rng() > 0.86) { p.px(x - 1, y, PAL.steel1); p.px(x + 1, y, PAL.steel1); }
  }
}

function moonDisc(p, cx, cy, r, opts = {}) {
  const { halo = true, cracked = false, tint = 'silver', haloWarm = false } = opts;
  const light = tint === 'jade' ? PAL.fox4 : tint === 'rose' ? PAL.pet4 || PAL.petal4 : PAL.steel4;
  const mid = tint === 'jade' ? PAL.fox3 : tint === 'rose' ? PAL.petal3 : PAL.steel3;
  const shade = tint === 'jade' ? PAL.fox2 : tint === 'rose' ? PAL.petal2 : PAL.steel2;
  const deep = tint === 'jade' ? PAL.fox1 : tint === 'rose' ? PAL.petal1 : PAL.steel1;
  if (halo) {
    p.ring(cx, cy, r + 13, r + 13, 2, haloWarm ? '#3a2c2c' : '#1a2f4a');
    p.ring(cx, cy, r + 7, r + 7, 3, haloWarm ? '#4f3826' : '#203854');
    p.ring(cx, cy, r + 2, r + 2, 2, haloWarm ? '#6b4a28' : '#2a4766');
  }
  p.ellipse(cx, cy, r, r, mid);
  p.ellipse(cx - r * 0.18, cy - r * 0.2, r * 0.78, r * 0.78, light);
  p.ellipse(cx + r * 0.55, cy + r * 0.38, r * 0.55, r * 0.55, shade);
  p.ellipse(cx + r * 0.72, cy + r * 0.55, r * 0.32, r * 0.32, deep);
  // Craters: three soft clusters, lower-right mostly.
  p.ellipse(cx - r * 0.28, cy + r * 0.12, r * 0.2, r * 0.16, mid);
  p.ellipse(cx + r * 0.18, cy - r * 0.32, r * 0.13, r * 0.11, mid);
  p.ellipse(cx + r * 0.35, cy + r * 0.22, r * 0.16, r * 0.12, shade);
  if (cracked) {
    // One bold fracture with two forks: the moon has been struck.
    const pts = [[-0.72, -0.35], [-0.3, -0.12], [-0.08, 0.06], [0.16, 0.02], [0.3, 0.28], [0.55, 0.42], [0.78, 0.76]];
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1];
      p.line(cx + a[0] * r, cy + a[1] * r, cx + b[0] * r, cy + b[1] * r, 2.2, deep);
    }
    p.line(cx - 0.05 * r, cy + 0.05 * r, cx + 0.12 * r, cy - 0.42 * r, 2, deep);
    p.line(cx + 0.28 * r, cy + 0.26 * r, cx + 0.02 * r, cy + 0.62 * r, 2, deep);
    p.poly([[cx + 0.52 * r, cy + 0.34 * r], [cx + 0.78 * r, cy + 0.42 * r], [cx + 0.55 * r, cy + 0.5 * r]], mid);
  }
}

function cloudBar(p, x, y, w, h, c) {
  p.rect(x, y, w, h, c);
  p.rect(x + Math.round(w * 0.2), y - 2, Math.round(w * 0.45), 2, c);
  p.rect(x - Math.round(w * 0.12), y + h, Math.round(w * 0.35), 1, c);
}

function sakuraBranch(p, seed) {
  const rng = rng32(seed);
  const ink = PAL.ink1;
  // Main branch from the top-left corner, tapering right and down.
  p.taper(-6, 46, 70, 28, 9, 6, ink);
  p.taper(70, 28, 146, 42, 6, 3.5, ink);
  p.taper(100, 34, 168, 18, 3.5, 1.6, ink);
  p.taper(42, 34, 52, 72, 4, 2, ink);
  p.taper(132, 40, 146, 64, 2.6, 1.4, ink);
  const clusters = [[28, 38, 12], [62, 24, 10], [96, 34, 12], [136, 46, 10], [164, 22, 8], [52, 68, 9], [146, 62, 8], [112, 46, 8], [196, 40, 7], [12, 20, 9]];
  for (const [cx, cy, r] of clusters) {
    // Leaves/blossoms: layered 5-petal clusters built from pixel discs.
    for (let i = 0; i < 9; i++) {
      const a = rng() * TAU;
      const d = rng() * r;
      const bx = Math.round(cx + Math.cos(a) * d);
      const by = Math.round(cy + Math.sin(a) * d * 0.7);
      p.ellipse(bx, by, 2, 1.6, i % 3 === 0 ? PAL.petal4 : i % 3 === 1 ? PAL.petal3 : PAL.petal2);
    }
    p.ellipse(cx, cy + 1, r * 0.45, r * 0.26, PAL.petal3);
    p.ellipse(cx - 1, cy, 2, 1.4, PAL.petal4);
    p.px(cx + 2, cy + 2, PAL.petal2);
  }
  // Loose petals drifting off the branch.
  for (let i = 0; i < 14; i++) {
    const x = 12 + Math.floor(rng() * 200);
    const y = 44 + Math.floor(rng() * 46);
    p.rect(x, y, 2, 1, i % 2 ? PAL.petal3 : PAL.petal2);
  }
}

function warmthPool(p, cx, cy, rx, ry) {
  // Stepped lantern light on stone: three flat rings, no speckle.
  p.ellipse(cx, cy, rx, ry, '#3a2f33');
  p.ellipse(cx, cy, rx * 0.78, ry * 0.74, '#4a3730');
  p.ellipse(cx, cy, rx * 0.54, ry * 0.5, '#5f402b');
  p.ellipse(cx, cy, rx * 0.3, ry * 0.28, PAL.amber2);
  p.ellipse(cx, cy, rx * 0.14, ry * 0.13, PAL.amber3);
}

function stoneLantern(p, x, y, s = 1, flame = PAL.amber3) {
  // y = ground line.
  p.rect(x - 13 * s, y - 5 * s, 26 * s, 5 * s, PAL.night1);
  p.rect(x - 10 * s, y - 9 * s, 20 * s, 4 * s, PAL.steel0);
  p.rect(x - 5 * s, y - 32 * s, 10 * s, 23 * s, PAL.night2);
  p.rect(x - 4 * s, y - 32 * s, 2 * s, 23 * s, PAL.steel0);
  p.rect(x - 12 * s, y - 37 * s, 24 * s, 5 * s, PAL.steel0);
  p.rect(x - 9 * s, y - 51 * s, 18 * s, 14 * s, PAL.amber1);
  p.rect(x - 6 * s, y - 49 * s, 12 * s, 10 * s, flame);
  p.rect(x - 2 * s, y - 46 * s, 4 * s, 5 * s, PAL.amber4);
  p.rect(x - 1 * s, y - 49 * s, 2 * s, 12 * s, PAL.amber0);
  p.rect(x - 9 * s, y - 52 * s, 4 * s, 14 * s, PAL.night1);
  p.rect(x + 5 * s, y - 52 * s, 4 * s, 14 * s, PAL.night1);
  p.poly([[x - 17 * s, y - 52 * s], [x + 17 * s, y - 52 * s], [x + 10 * s, y - 60 * s], [x - 10 * s, y - 60 * s]], PAL.night2);
  p.poly([[x - 13 * s, y - 56 * s], [x + 13 * s, y - 56 * s], [x + 9 * s, y - 61 * s], [x - 9 * s, y - 61 * s]], PAL.steel0);
  p.px(x, y - 64 * s, PAL.steel2);
  p.rect(x - 2 * s, y - 66 * s, 4 * s, 3 * s, PAL.night1);
}

function coolPool(p, cx, cy, rx, ry) {
  p.ellipse(cx, cy, rx, ry, '#163a37');
  p.ellipse(cx, cy, rx * 0.78, ry * 0.74, '#1c4d47');
  p.ellipse(cx, cy, rx * 0.54, ry * 0.5, '#286557');
  p.ellipse(cx, cy, rx * 0.3, ry * 0.28, PAL.fox2);
  p.ellipse(cx, cy, rx * 0.14, ry * 0.13, PAL.fox3);
}

function nobori(p, x, baseY, h, s, cloth, stripe, mark) {
  // Tall lacquer pole with a narrow banner that sways a little at its hem.
  p.rect(x, baseY - h, 2, h, PAL.ink1);
  p.rect(x, baseY - h, 1, h, PAL.steel0);
  p.ellipse(x + 1, baseY - h - 2, 3, 3, PAL.amber2);
  p.ellipse(x, baseY - h - 3, 1.4, 1.4, PAL.amber4);
  const bw = 17, bh = 56;
  p.poly([[x + 3, baseY - h + 5], [x + 3 + bw, baseY - h + 8], [x + 3 + bw + 2, baseY - h + 8 + bh], [x + 8 + bw, baseY - h + 2 + bh + 4], [x + 3, baseY - h + 5 + bh]], cloth);
  p.rect(x + 3, baseY - h + 5, 3, bh + 2, stripe);
  p.poly([[x + 3 + bw, baseY - h + 8], [x + 2 + bw, baseY - h + 9], [x + 2 + bw + 2, baseY - h + 8 + bh], [x + 3 + bw + 2, baseY - h + 8 + bh]], PAL.ink1);
  // Painted crest on the cloth.
  p.ellipse(x + 11, baseY - h + 30, 5, 5, mark);
  p.ellipse(x + 11, baseY - h + 30, 2.4, 2.4, cloth);
  p.rect(x + 10, baseY - h + 22, 2, 16, mark);
  p.rect(x + 5, baseY - h + 24, 12, 2, mark);
}

function foxStatue(p, x, y, s = 1) {
  // Stone pedestal + seated shrine fox with a vermilion bib.
  p.rect(x - 11 * s, y - 13 * s, 22 * s, 13 * s, PAL.night2);
  p.rect(x - 9 * s, y - 15 * s, 18 * s, 4 * s, PAL.steel0);
  p.rect(x - 9 * s, y - 15 * s, 18 * s, 1, PAL.steel1);
  p.rect(x - 7 * s, y - 9 * s, 14 * s, 1, PAL.steel0);
  // Body
  p.ellipse(x, y - 26 * s, 9 * s, 12 * s, PAL.steel0);
  p.ellipse(x - 2 * s, y - 28 * s, 5 * s, 8 * s, PAL.steel1);
  // Tail curling up at the back
  p.taper(x + 8 * s, y - 20 * s, x + 17 * s, y - 38 * s, 5 * s, 3 * s, PAL.steel0);
  p.taper(x + 14 * s, y - 32 * s, x + 12 * s, y - 45 * s, 4 * s, 2 * s, PAL.steel1);
  // Head + ears
  p.ellipse(x - 1 * s, y - 41 * s, 7.5 * s, 6.5 * s, PAL.steel0);
  p.ellipse(x - 2 * s, y - 42 * s, 4.6 * s, 4 * s, PAL.steel1);
  p.poly([[x - 8 * s, y - 45 * s], [x - 7 * s, y - 55 * s], [x - 2 * s, y - 47 * s]], PAL.steel0);
  p.poly([[x + 5 * s, y - 45 * s], [x + 5 * s, y - 55 * s], [x, y - 47 * s]], PAL.steel0);
  p.px(x - 6 * s, y - 54 * s, PAL.verm2); p.px(x + 5 * s, y - 54 * s, PAL.verm2);
  p.rect(x - 5 * s, y - 43 * s, 2 * s, 2 * s, PAL.ink1);
  p.rect(x + 1 * s, y - 43 * s, 2 * s, 2 * s, PAL.ink1);
  p.ellipse(x - 1 * s, y - 36 * s, 2.4 * s, 2 * s, PAL.ink1);
  // Bib + bell
  p.poly([[x - 7 * s, y - 35 * s], [x + 5 * s, y - 35 * s], [x + 2 * s, y - 28 * s], [x - 4 * s, y - 28 * s]], PAL.verm2);
  p.ellipse(x - 1 * s, y - 30 * s, 2 * s, 2 * s, PAL.amber2);
  p.px(x - 2 * s, y - 31 * s, PAL.amber4);
}

function sakuraTree(p, x, baseY, s = 1) {
  const rng = rng32(Math.round(x * 13 + baseY));
  // Gnarled trunk + boughs painted in ink, then chunky blossom clusters lit from the upper left.
  p.taper(x, baseY, x - 4 * s, baseY - 42 * s, 12 * s, 8 * s, PAL.ink1);
  p.taper(x - 4 * s, baseY - 36 * s, x - 26 * s, baseY - 62 * s, 7 * s, 4 * s, PAL.ink1);
  p.taper(x - 4 * s, baseY - 40 * s, x + 20 * s, baseY - 68 * s, 7 * s, 4 * s, PAL.ink1);
  p.taper(x - 2 * s, baseY - 30 * s, x - 18 * s, baseY - 40 * s, 6 * s, 3 * s, PAL.ink1);
  p.taper(x, baseY - 20 * s, x + 3 * s, baseY - 44 * s, 3 * s, 2 * s, PAL.night3);
  const clusters = [[-8, -66, 22], [-30, -60, 17], [16, -72, 20], [-2, -84, 20], [-22, -80, 14], [28, -60, 15], [4, -58, 16]];
  for (const [dx, dy, r] of clusters) {
    p.ellipse(x + dx * s, baseY + dy * s, r * s, r * 0.74 * s, PAL.petal1);
    p.ellipse(x + dx * s - 2 * s, baseY + dy * s - 2 * s, r * 0.82 * s, r * 0.62 * s, PAL.petal2);
    p.ellipse(x + dx * s - 4 * s, baseY + dy * s - 5 * s, r * 0.54 * s, r * 0.4 * s, PAL.petal3);
    p.ellipse(x + dx * s - 6 * s, baseY + dy * s - 7 * s, r * 0.28 * s, r * 0.2 * s, PAL.petal4);
    for (let k = 0; k < 5; k++) {
      const ax = x + dx * s + (rng() - 0.5) * r * 1.5 * s, ay = baseY + dy * s + (rng() - 0.3) * r * 0.9 * s;
      p.ellipse(ax, ay, 2.4 * s, 1.8 * s, k % 2 ? PAL.petal3 : PAL.petal4);
    }
  }
  // Fallen petals beneath the tree.
  for (let i = 0; i < 10; i++) {
    p.rect(x - 28 * s + rng() * 56 * s, baseY - 4 + rng() * 6, 2, 1, i % 2 ? PAL.petal2 : PAL.petal3);
  }
}

function toriiBack(p, x, baseY, s, hi, shade) {
  for (const px of [-32, 24]) {
    p.rect(x + px * s, baseY - 76 * s, 8 * s, 76 * s, hi);
    p.rect(x + (px + 5) * s, baseY - 76 * s, 3 * s, 76 * s, shade);
    p.rect(x + px * s, baseY - 76 * s, 1.6 * s, 76 * s, PAL.verm2);
  }
  p.rect(x - 42 * s, baseY - 64 * s, 86 * s, 7 * s, hi);
  p.rect(x - 42 * s, baseY - 58 * s, 86 * s, 2 * s, shade);
  p.poly([[x - 56 * s, baseY - 74 * s], [x - 44 * s, baseY - 82 * s], [x + 44 * s, baseY - 82 * s], [x + 56 * s, baseY - 74 * s], [x + 52 * s, baseY - 68 * s], [x + 42 * s, baseY - 74 * s], [x - 42 * s, baseY - 74 * s], [x - 52 * s, baseY - 68 * s]], hi);
  p.rect(x - 10 * s, baseY - 72 * s, 20 * s, 12 * s, PAL.night1);
  p.rect(x - 7 * s, baseY - 69 * s, 14 * s, 7 * s, PAL.amber1);
}

function lightBeam(p, pts, col) { p.poly(pts, col); }

function grassTuft(p, x, y, h, cols) {
  for (let i = 0; i < 7; i++) {
    const ox = i - 3;
    const hh = Math.max(1, Math.round(h * (0.45 + 0.55 * Math.sin((i + 1) * 1.3))));
    p.vline(x + ox * 2, y - hh, y, cols[i % cols.length]);
    if (i % 2 === 0 && hh > 3) p.px(x + ox * 2 + 1, y - hh + 1, cols[0]);
  }
}

function petalDrift(p, rng, count, y0, y1, cols) {
  for (let i = 0; i < count; i++) {
    const x = Math.floor(rng() * (p.w - 10));
    const y = y0 + Math.floor(rng() * (y1 - y0));
    const w = rng() > 0.6 ? 2 : 1;
    p.rect(x, y, w + 1, 1, cols[Math.floor(rng() * cols.length)]);
    if (w === 2) p.px(x + 1, y + 1, cols[0]);
  }
}

// ---------------------------------------------------------------------------
// Region 1: Vermilion Shrine courtyard
// ---------------------------------------------------------------------------

function paintShrine(p, boss = false) {
  const rng = rng32(2101);
  skyBands(p, 0, 178, boss ? ['#0a0f1e', '#150f22', '#271326', '#3a1a28', '#4a2129'] : SKY_SHRINE);
  stars(p, rng, 90, 0, 0, W, 128);
  // Thin cloud bars high up.
  for (let i = 0; i < 6; i++) {
    cloudBar(p, 20 + i * 104 + (i % 2) * 30, 64 + (i % 3) * 18, 80 + (i % 3) * 26, 2, boss ? '#2a1828' : '#182b47');
  }
  moonDisc(p, 504, 64, boss ? 46 : 40, { cracked: boss, haloWarm: boss });
  // Far ridge and pagoda silhouette.
  const ridgeY = 146;
  for (let x = 0; x < W; x++) {
    const h = 8 + Math.round(Math.sin(x * 0.012 + 1) * 5 + Math.sin(x * 0.03) * 3);
    p.vline(x, ridgeY + 12 - h, ridgeY + 24, PAL.night1);
  }
  // Pagoda, far left.
  for (let tier = 0; tier < 3; tier++) {
    const tw = 32 - tier * 6;
    const ty = 104 - tier * 16;
    p.poly([[86 - tw / 2 - 8, ty + 10], [86 + tw / 2 + 8, ty + 10], [86 + tw / 2 - 2, ty + 3], [86 - tw / 2 + 2, ty + 3]], PAL.night1);
    p.rect(86 - tw / 2 + 4, ty + 10, tw - 8, 10, PAL.night1);
    p.px(86, ty + 7, boss ? PAL.verm2 : PAL.amber1);
  }
  p.rect(85, 56, 2, 18, PAL.night1);

  // Shrine hall behind the court, right of the torii.
  p.poly([[404, 142], [576, 142], [548, 118], [432, 118]], PAL.night1);
  p.poly([[414, 124], [566, 124], [552, 108], [428, 108]], PAL.night2);
  p.rect(424, 134, 132, 30, PAL.night2);
  p.rect(424, 134, 132, 2, PAL.steel0);
  for (let i = 0; i < 5; i++) {
    const wx = 438 + i * 24;
    p.rect(wx, 144, 8, 10, boss ? PAL.verm2 : PAL.amber1);
    p.rect(wx + 1, 145, 4, 6, boss ? PAL.verm3 : PAL.amber2);
    p.vline(wx + 3, 144, 153, PAL.night1);
  }
  p.rect(422, 160, 136, 4, PAL.night1);
  // Left hall roof lower.
  p.poly([[72, 144], [198, 144], [176, 124], [94, 124]], PAL.night1);
  p.rect(88, 140, 96, 24, PAL.night2);
  for (let i = 0; i < 3; i++) p.rect(104 + i * 24, 147, 7, 8, boss ? PAL.verm2 : PAL.amber1);

  // Grand torii at centre-back.
  const tx = 320;
  const tcol = boss ? PAL.verm2 : PAL.verm3;
  const tshade = PAL.verm1;
  const thot = PAL.verm2;
  // Posts
  for (const px of [tx - 46, tx + 34]) {
    p.rect(px, 92, 13, 100, tcol);
    p.rect(px + 9, 92, 4, 100, tshade);
    p.rect(px, 92, 2, 100, PAL.verm4);
    p.rect(px - 4, 180, 21, 8, PAL.night1);
    p.rect(px - 2, 180, 17, 2, PAL.steel0);
  }
  // Tie beam
  p.rect(tx - 58, 106, 118, 9, tcol);
  p.rect(tx - 58, 113, 118, 3, tshade);
  p.rect(tx - 58, 106, 118, 2, PAL.verm4);
  // Plaque
  p.rect(tx - 13, 90, 26, 20, PAL.night1);
  p.rect(tx - 11, 92, 22, 16, PAL.amber1);
  p.rect(tx - 9, 94, 18, 12, PAL.amber2);
  p.ellipse(tx, 100, 4, 4, PAL.night1);
  p.ellipse(tx - 1, 99, 2, 2, PAL.amber4);
  // Curved top lintel
  p.poly([[tx - 102, 82], [tx - 78, 70], [tx + 78, 70], [tx + 102, 82], [tx + 94, 90], [tx + 70, 82], [tx - 70, 82], [tx - 94, 90]], tcol);
  p.poly([[tx - 102, 82], [tx - 78, 70], [tx + 78, 70], [tx + 102, 82], [tx + 98, 84], [tx + 76, 74], [tx - 76, 74], [tx - 98, 84]], PAL.verm4);
  p.poly([[tx - 94, 88], [tx + 94, 88], [tx + 86, 94], [tx - 86, 94]], tshade);
  p.rect(tx - 74, 84, 148, 4, thot);
  // Hanging paper streamers (shide): a little motion at rest.
  for (const sx of [tx - 64, tx + 54]) {
    p.rect(sx, 118, 3, 12, PAL.paper);
    p.rect(sx + 3, 124, 3, 6, PAL.steel3);
  }
  // Processional banners, guardian foxes and the old sakura at the shoulder.
  nobori(p, 190, 172, 96, 1, PAL.verm2, PAL.amber1, PAL.amber3);
  nobori(p, 450, 172, 96, 1, PAL.night2, PAL.steel0, PAL.amber2);
  foxStatue(p, 252, 176, 0.9);
  foxStatue(p, 388, 176, 0.9);
  sakuraTree(p, 604, 176, 1.0);
  // Ground mist line before the floor begins.
  p.rect(0, 165, W, 3, boss ? '#3a1a28' : PAL.night3);

  // --- Court floor ---
  const floorTop = 168;
  p.rect(0, floorTop, W, H - floorTop, PAL.floor1);
  p.rect(0, floorTop, W, 18, PAL.floor0);
  // A soft raised stone lip behind the court.
  p.rect(0, floorTop - 2, W, 4, PAL.steel0);
  p.rect(0, floorTop - 2, W, 1, PAL.steel1);
  p.rect(0, floorTop + 2, W, 3, PAL.floor0);

  // Lit central court: nested flat ellipses (stone catching moonlight).
  p.ellipse(320, 272, 268, 80, PAL.floor2);
  p.ellipse(320, 270, 224, 62, '#2c4a6b');
  p.ellipse(320, 268, 168, 44, PAL.steel0);
  // Warm pools under the lanterns, clipped to floor visually (they sit on the floor).
  warmthPool(p, 96, 250, 84, 20);
  warmthPool(p, 546, 250, 84, 20);

  // Flagstone joints: radial seams outside the centre oval + horizontal courses.
  for (let i = 0; i < 15; i++) {
    const bx = -80 + i * 60;
    for (let y = floorTop + 6; y < H; y += 1) {
      const t = (y - floorTop) / (H - floorTop);
      const x = 320 + (bx - 320) * (0.55 + t * 0.65);
      const ex = (x - 320) / 250, ey = (y - 272) / 78;
      if (ex * ex + ey * ey < 1.02) continue;
      p.px(x, y, PAL.floor0);
    }
  }
  for (const yy of [206, 224, 248, 280, 318, 348]) {
    for (let x = 0; x < W; x++) {
      const ex = (x - 320) / 238, ey = (yy - 272) / 72;
      if (ex * ex + ey * ey < 1.06) continue;
      if ((x + yy) % 80 < 66) p.px(x, yy, PAL.floor0);
    }
  }
  // Court inlay: thin antique-gold rings and a crescent at the centre.
  p.ring(320, 270, 150, 40, 2, '#40607f');
  p.ring(320, 270, 138, 36, 1, PAL.amber1);
  p.ellipse(320, 270, 22, 13, PAL.amber1);
  p.ellipse(325, 268, 19, 12, PAL.steel0);
  p.ellipse(320, 270, 6, 4, PAL.amber2);
  // Sparse flagstone highlights and cracks.
  for (let i = 0; i < 26; i++) {
    const x = 30 + Math.floor(rng() * 580);
    const y = 196 + Math.floor(rng() * 140);
    const ex = (x - 320) / 230, ey = (y - 270) / 68;
    if (ex * ex + ey * ey < 1.1) continue;
    p.rect(x, y, 2 + Math.floor(rng() * 5), 1, rng() > 0.5 ? PAL.steel0 : PAL.floor0);
  }

  // Stone lanterns.
  stoneLantern(p, 96, 246, 1, boss ? PAL.verm3 : PAL.amber3);
  stoneLantern(p, 546, 246, 1, boss ? PAL.verm3 : PAL.amber3);

  // Fallen petals on the stone, concentrated near the edges and under the branch.
  petalDrift(p, rng, 60, 184, 352, [PAL.petal3, PAL.petal2, PAL.petal1, PAL.petal4]);
  for (let i = 0; i < 18; i++) {
    const x = Math.floor(rng() * W), y = 336 + Math.floor(rng() * 20);
    grassTuft(p, x, Math.min(H, y), 4 + Math.floor(rng() * 3), [PAL.fox0, PAL.night2]);
  }
  // Puddles catching the moon and moss against the back lip of the court.
  for (const [px, py, prx, pry] of [[176, 318, 22, 6], [458, 210, 16, 4], [492, 326, 20, 5]]) {
    p.ellipse(px, py, prx, pry, PAL.steel0);
    p.ellipse(px - 2, py - 1, prx * 0.6, pry * 0.5, PAL.steel1);
    p.rect(px - prx * 0.4, py - 1, prx * 0.35, 1, PAL.steel3);
  }
  for (let i = 0; i < 9; i++) {
    const gx = 30 + Math.floor(rng() * 570);
    if (Math.abs(gx - 320) < 40) continue;
    grassTuft(p, gx, 176 + Math.floor(rng() * 5), 3 + Math.floor(rng() * 3), [PAL.night2, PAL.fox0]);
  }
  // Foreground frame: sakura bough top-left and a dark stone edge bottom corners.
  sakuraBranch(p, 811);
  // Bottom corner silhouettes keep the eye on the court.
  p.poly([[0, 344], [90, 344], [74, 360], [0, 360]], PAL.ink1);
  p.poly([[640, 340], [568, 340], [588, 360], [640, 360]], PAL.ink1);
  grassTuft(p, 22, 360, 16, [PAL.ink1, PAL.ink0, PAL.night1]);
  grassTuft(p, 618, 360, 18, [PAL.ink1, PAL.ink0, PAL.night1]);
}

// ---------------------------------------------------------------------------
// Region 2: Bamboo Sea of Clouds
// ---------------------------------------------------------------------------

function bambooStalk(p, x, y0, y1, w, base, shade, hi, leafCol, rng, leaves = true) {
  p.rect(x, y0, w, y1 - y0, base);
  p.rect(x, y0, Math.max(1, Math.floor(w * 0.3)), y1 - y0, hi);
  p.rect(x + w - 1, y0, 1, y1 - y0, shade);
  const gap = 22 + Math.floor(rng() * 10);
  for (let y = y0 + 8; y < y1; y += gap) {
    p.rect(x - 1, y, w + 2, 2, shade);
    p.rect(x - 1, y, w + 2, 1, hi);
  }
  if (leaves) {
    for (let k = 0; k < 3; k++) {
      const ly = y0 + 10 + Math.floor(rng() * Math.max(1, y1 - y0 - 20));
      const dir = rng() > 0.5 ? 1 : -1;
      const len = 12 + Math.floor(rng() * 14);
      const sx = x + w / 2;
      p.line(sx, ly, sx + dir * len, ly - 4 + rng() * 6, 2, leafCol);
      for (let j = 1; j <= 3; j++) {
        p.poly([[sx + dir * len * (j / 4), ly], [sx + dir * (len * (j / 4) + 7), ly - 3], [sx + dir * (len * (j / 4) + 4), ly + 3]], leafCol);
      }
    }
  }
}

function paintBamboo(p, boss = false) {
  const rng = rng32(3202);
  skyBands(p, 0, 180, boss ? ['#081a1c', '#0c2428', '#123435', '#183c3c', '#204a46'] : ['#0a1820', '#0e2429', '#12312f', '#183b38', '#1f4640']);
  stars(p, rng, 60, 0, 0, W, 110);
  // Jade moon, bigger when the Crane calls it.
  moonDisc(p, 494, 68, boss ? 46 : 38, { tint: 'jade', cracked: boss, haloWarm: false });
  // Layered mist banks.
  for (let i = 0; i < 6; i++) {
    cloudBar(p, (i * 137) % 560 - 40, 118 + i * 13, 130 + (i % 3) * 44, 2, boss ? '#1d4a4a' : '#24524d');
  }
  // Far bamboo (thin, low contrast).
  for (let i = 0; i < 26; i++) {
    const x = Math.floor(rng() * W);
    bambooStalk(p, x, 52 + Math.floor(rng() * 30), 214, 2, boss ? '#123638' : '#153d3b', '#0f2f31', '#1b4a44', '#1b4743', rng, i % 2 === 0);
  }
  // A weathered torii half-swallowed by the grove.
  toriiBack(p, 122, 190, 1.5, PAL.verm1, PAL.verm0);
  // Mid bamboo (darker silhouettes, thicker).
  for (let i = 0; i < 14; i++) {
    const x = Math.floor(rng() * (W + 20)) - 10;
    const y0 = 30 + Math.floor(rng() * 50);
    bambooStalk(p, x, y0, 236, 4, boss ? '#0d2a2b' : '#103132', '#0a2224', '#1c4a45', '#1a4942', rng, i % 3 !== 0);
  }
  // Shafts of moonlit mist falling through the canopy.
  lightBeam(p, [[410, 0], [486, 0], [262, 240], [188, 240]], 'rgba(127,224,184,0.055)');
  lightBeam(p, [[520, 12], [556, 12], [384, 240], [348, 240]], 'rgba(210,255,240,0.045)');
  lightBeam(p, [[250, 30], [274, 30], [92, 240], [62, 240]], 'rgba(127,224,184,0.035)');
  // Floating land + stone court.
  p.poly([[0, 170], [W, 170], [W, H], [0, H]], PAL.moss0);
  p.rect(0, 170, W, 14, '#0c2628');
  // Far clouds below the platform edge.
  for (let i = 0; i < 7; i++) {
    const x = i * 96 - 20;
    p.ellipse(x + 40, 344 + (i % 2) * 8, 64, 14, boss ? '#173c3e' : '#1f4b48');
    p.ellipse(x + 32, 340 + (i % 2) * 8, 40, 8, boss ? '#1e4a48' : '#285955');
  }
  // Court: moss-stone slab floor, slightly lighter centre.
  const floorTop = 176;
  p.rect(0, floorTop, W, 180, PAL.moss1);
  p.rect(0, floorTop, W, 14, PAL.moss0);
  p.rect(0, floorTop - 3, W, 4, PAL.fox1);
  p.rect(0, floorTop - 3, W, 1, PAL.fox2);
  p.ellipse(320, 276, 262, 78, PAL.moss2);
  p.ellipse(320, 272, 206, 58, '#2d6a60');
  p.ellipse(320, 268, 150, 40, PAL.fox1);
  // Flagstone joints outside the lit oval.
  for (let i = 0; i < 13; i++) {
    const bx = -70 + i * 64;
    for (let y = floorTop + 6; y < H; y++) {
      const t = (y - floorTop) / (H - floorTop);
      const x = 320 + (bx - 320) * (0.55 + t * 0.65);
      const ex = (x - 320) / 250, ey = (y - 276) / 78;
      if (ex * ex + ey * ey < 1.02) continue;
      p.px(x, y, PAL.moss0);
    }
  }
  for (const yy of [208, 232, 264, 302, 340]) {
    for (let x = 0; x < W; x++) {
      const ex = (x - 320) / 238, ey = (yy - 276) / 72;
      if (ex * ex + ey * ey < 1.06) continue;
      if ((x + yy) % 76 < 62) p.px(x, yy, PAL.moss0);
    }
  }
  // Inlaid wind-ring in jade.
  p.ring(320, 272, 146, 40, 2, PAL.fox1);
  p.ring(320, 272, 132, 35, 1, PAL.fox3);
  p.arc(320, 272, 46, 14, 3, 0.2, 3.2, PAL.fox3);
  p.ellipse(302, 270, 12, 4, PAL.fox2);
  // Jade stone lanterns with bioluminescent pools.
  stoneLantern(p, 90, 248, 1, PAL.fox3);
  stoneLantern(p, 552, 248, 1, PAL.fox3);
  coolPool(p, 90, 252, 68, 16);
  coolPool(p, 552, 252, 68, 16);
  // Floating stepping stones and lily pads.
  for (const [sx, sy, srx, sry] of [[74, 304, 24, 8], [562, 312, 26, 9], [520, 214, 17, 5], [148, 218, 15, 5], [404, 326, 18, 6]]) {
    p.ellipse(sx, sy, srx, sry, PAL.moss2);
    p.ellipse(sx - 2, sy - 1, srx * 0.7, sry * 0.62, PAL.fox1);
    p.arc(sx, sy, srx * 0.86, sry * 0.8, 1.4, 3.5, 5.6, PAL.fox2);
  }
  for (const [lx, ly] of [[268, 330], [458, 224], [356, 206]]) {
    p.ellipse(lx, ly, 7, 2.6, PAL.fox1);
    p.ellipse(lx - 1, ly - 0.6, 3.4, 1.2, PAL.fox2);
    p.px(lx + 3, ly - 2, PAL.petal3);
  }
  // Moss, fireflies and fallen leaves.
  for (let i = 0; i < 26; i++) {
    const x = 20 + Math.floor(rng() * 600), y = 190 + Math.floor(rng() * 152);
    const ex = (x - 320) / 250, ey = (y - 272) / 74;
    if (ex * ex + ey * ey < 1.08) continue;
    grassTuft(p, x, y + 4, 5 + Math.floor(rng() * 4), [PAL.moss2, PAL.fox1, PAL.moss0]);
  }
  for (let i = 0; i < 34; i++) {
    const x = Math.floor(rng() * W), y = 186 + Math.floor(rng() * 160);
    p.rect(x, y, 3, 1, i % 2 ? PAL.fox2 : PAL.moss2);
  }
  // Foreground bamboo frame at both edges (dark silhouette, rim-lit).
  bambooStalk(p, 6, 0, H, 10, PAL.ink1, PAL.ink0, PAL.fox1, PAL.night2, rng, true);
  bambooStalk(p, 26, 0, H, 6, PAL.night2, PAL.ink1, PAL.fox2, PAL.fox1, rng, true);
  bambooStalk(p, 608, 0, H, 10, PAL.ink1, PAL.ink0, PAL.fox1, PAL.night2, rng, true);
  bambooStalk(p, 622, 0, H, 5, PAL.night2, PAL.ink1, PAL.fox2, PAL.fox1, rng, true);
  // Drifting leaves overhead.
  for (let i = 0; i < 14; i++) {
    const x = 40 + Math.floor(rng() * 560), y = Math.floor(rng() * 70);
    p.poly([[x, y], [x + 10, y - 3], [x + 6, y + 3]], i % 2 ? PAL.fox2 : PAL.fox1);
  }
  if (boss) {
    // Ink stains creeping over the court.
    for (let i = 0; i < 8; i++) {
      const x = 40 + Math.floor(rng() * 560), y = 200 + Math.floor(rng() * 140);
      p.ellipse(x, y, 10 + rng() * 16, 4 + rng() * 5, PAL.ink1);
      p.ellipse(x + 4, y + 1, 5, 2, PAL.ink0);
    }
  }
}

// ---------------------------------------------------------------------------
// Region 3: Moonmirror Sanctum
// ---------------------------------------------------------------------------

function paintSanctum(p, boss = false) {
  const rng = rng32(4303);
  skyBands(p, 0, 182, boss ? ['#0a0e20', '#10132c', '#181838', '#221c44', '#2c224e'] : ['#0a0f20', '#0d152b', '#121c38', '#172345', '#1e2c52']);
  stars(p, rng, 110, 0, 0, W, 150);
  // Giant moon-mirror disc.
  const mx = 320, my = 92, mr = 70;
  p.ring(mx, my, mr + 14, mr + 14, 3, PAL.amber1);
  p.ring(mx, my, mr + 8, mr + 8, 4, PAL.amber2);
  p.ellipse(mx, my, mr, mr, PAL.steel3);
  p.ellipse(mx - 14, my - 18, mr * 0.76, mr * 0.76, PAL.steel4);
  p.ellipse(mx + 30, my + 26, mr * 0.56, mr * 0.56, PAL.steel2);
  p.ellipse(mx + 42, my + 40, mr * 0.3, mr * 0.3, PAL.steel1);
  p.ellipse(mx - 22, my + 10, 14, 12, PAL.steel3);
  p.ellipse(mx + 14, my - 26, 10, 9, PAL.steel3);
  // Cracked glass across the mirror.
  for (const [a, b] of [
    [[-0.8, -0.3], [-0.25, -0.1]], [[-0.25, -0.1], [0.05, 0.08]], [[0.05, 0.08], [0.34, -0.06]], [[0.34, -0.06], [0.8, 0.1]],
    [[-0.25, -0.1], [-0.1, -0.5]], [[0.05, 0.08], [0.16, 0.48]], [[0.34, -0.06], [0.58, 0.36]], [[0.05, 0.08], [-0.34, 0.42]],
  ]) p.line(mx + a[0] * mr, my + a[1] * mr, mx + b[0] * mr, my + b[1] * mr, 2, PAL.steel1);
  p.line(mx - 0.25 * mr, my - 0.1 * mr, mx + 0.05 * mr, my + 0.08 * mr, 1.2, PAL.steel4);
  // Floating shards around the mirror.
  for (const [sx, sy, sz] of [[212, 60, 7], [424, 74, 9], [236, 128, 5], [408, 134, 6], [178, 110, 4], [462, 44, 5]]) {
    p.poly([[sx, sy - sz], [sx + sz * 0.7, sy], [sx, sy + sz], [sx - sz * 0.7, sy]], PAL.steel3);
    p.poly([[sx, sy - sz], [sx + sz * 0.7, sy], [sx, sy]], PAL.steel4);
  }
  // Cloud bands.
  for (let i = 0; i < 5; i++) cloudBar(p, 10 + i * 132, 128 + (i % 3) * 14, 90 + (i % 2) * 50, 2, '#1c2a4d');

  // Distant shrine walls + pillars.
  for (let i = 0; i < 7; i++) {
    const wx = 210 + i * 34;
    p.rect(wx, 144, 18, 40, PAL.night1);
    p.rect(wx + 2, 142, 14, 2, PAL.steel0);
    if (i % 2 === 0) p.rect(wx + 7, 150, 4, 14, PAL.amber1);
  }
  // Grand pillars left and right.
  for (const px of [24, 590]) {
    p.rect(px, 20, 26, 200, PAL.steel0);
    p.rect(px, 20, 5, 200, PAL.steel1);
    p.rect(px + 19, 20, 7, 200, PAL.night2);
    p.rect(px - 4, 20, 34, 10, PAL.amber1);
    p.rect(px - 4, 20, 34, 2, PAL.amber3);
    p.rect(px - 2, 146, 30, 8, PAL.amber1);
    // Hanging drapery.
    p.poly([[px + 2, 30], [px + 24, 30], [px + 24, 96], [px + 14, 112], [px + 2, 96]], i_drape(px));
  }
  // Ceiling beams with lantern strips top centre.
  p.rect(150, 0, 340, 8, PAL.night1);
  p.rect(150, 8, 340, 2, PAL.steel0);
  for (let i = 0; i < 5; i++) {
    const lx = 210 + i * 55;
    p.vline(lx, 8, 26, PAL.steel0);
    p.rect(lx - 4, 26, 9, 12, PAL.amber1);
    p.rect(lx - 2, 28, 5, 8, PAL.amber3);
    p.rect(lx - 1, 30, 3, 4, PAL.amber4);
  }

  // Shrine steps rising to the mirror dais.
  p.rect(236, 160, 168, 16, PAL.steel0);
  p.rect(236, 160, 168, 2, PAL.steel1);
  p.rect(256, 154, 128, 6, PAL.steel1);
  p.rect(256, 154, 128, 1, PAL.steel2);
  p.rect(278, 148, 84, 6, PAL.steel2);
  p.rect(278, 148, 84, 1, PAL.steel3);
  for (const gx of [236, 284, 332, 380]) p.rect(gx, 160, 3, 16, PAL.amber1);
  // — Mirror floor —
  const floorTop = 176;
  p.rect(0, floorTop, W, H - floorTop, PAL.night2);
  p.rect(0, floorTop, W, 16, PAL.steel0);
  p.rect(0, floorTop - 3, W, 4, PAL.steel1);
  p.rect(0, floorTop - 3, W, 1, PAL.steel2);
  // Polished floor: nested ellipses + reflected moon disc beneath the fighters.
  p.ellipse(320, 278, 278, 84, PAL.steel0);
  p.ellipse(320, 274, 224, 64, '#34567d');
  p.ellipse(320, 270, 164, 44, PAL.steel1);
  // Mirror reflection of the moon on the floor (low contrast, silver streaks).
  p.ellipse(320, 292, 78, 18, '#4b7398');
  p.ellipse(320, 292, 48, 10, PAL.steel2);
  p.rect(306, 286, 28, 2, PAL.steel3);
  p.rect(284, 296, 18, 1, PAL.steel2);
  p.rect(340, 300, 12, 1, PAL.steel2);
  // Pillar reflections: soft broken columns descending from each pillar foot.
  for (const [px, pw] of [[27, 20], [593, 20]]) {
    for (let y = floorTop + 12; y < H - 8; y += 6) {
      const t = (y - floorTop) / (H - floorTop);
      const w = Math.max(5, Math.round(pw * (1.05 - t * 0.35) + Math.sin(y * 0.9) * 1.5));
      const x = px + Math.round(Math.sin(y * 0.45 + px) * 2);
      p.rect(x, y, w, 2, '#2b4468');
      p.rect(x + 2, y, Math.floor(w * 0.35), 1, PAL.steel0);
    }
  }
  lightBeam(p, [[270, 110], [370, 110], [482, 306], [158, 306]], 'rgba(233,245,252,0.045)');
  // Rose-gold inlay ring.
  p.ring(320, 274, 156, 42, 2, PAL.petal1);
  p.ring(320, 274, 140, 37, 1, PAL.amber2);
  p.ring(320, 274, 76, 20, 2, PAL.steel2);
  // Seams outside oval.
  for (let i = 0; i < 15; i++) {
    const bx = -80 + i * 60;
    for (let y = floorTop + 6; y < H; y++) {
      const t = (y - floorTop) / (H - floorTop);
      const x = 320 + (bx - 320) * (0.55 + t * 0.65);
      const ex = (x - 320) / 262, ey = (y - 278) / 82;
      if (ex * ex + ey * ey < 1.02) continue;
      p.px(x, y, PAL.night3);
    }
  }
  for (const yy of [208, 234, 270, 314, 346]) {
    for (let x = 0; x < W; x++) {
      const ex = (x - 320) / 250, ey = (yy - 278) / 76;
      if (ex * ex + ey * ey < 1.06) continue;
      if ((x + yy) % 84 < 68) p.px(x, yy, PAL.night3);
    }
  }
  // Floor candles / rose motes.
  for (const [cx, cy] of [[70, 240], [570, 240], [48, 320], [592, 320]]) {
    p.rect(cx - 3, cy - 2, 6, 4, PAL.amber1);
    p.rect(cx - 1, cy - 8, 2, 6, PAL.amber3);
    p.px(cx, cy - 10, PAL.amber4);
    warmthPool(p, cx, cy + 8, 44, 12);
  }
  // Scattered petals / glass glints.
  petalDrift(p, rng, 46, 186, 350, [PAL.petal2, PAL.petal3, PAL.petal4, PAL.steel3]);
  for (let i = 0; i < 18; i++) {
    const x = 30 + Math.floor(rng() * 580), y = 200 + Math.floor(rng() * 140);
    p.rect(x, y, 2, 1, i % 2 ? PAL.steel3 : PAL.steel2);
  }
  // Foreground drapery corners + shard.
  p.poly([[0, 0], [84, 0], [58, 34], [30, 58], [0, 72]], PAL.verm0);
  p.poly([[0, 0], [70, 0], [44, 26], [20, 44], [0, 54]], PAL.verm1);
  p.poly([[640, 0], [556, 0], [582, 30], [610, 52], [640, 64]], PAL.night3);
  p.poly([[640, 0], [570, 0], [596, 24], [620, 40], [640, 48]], PAL.steel1);
  p.poly([[0, 348], [76, 348], [58, 360], [0, 360]], PAL.ink1);
  p.poly([[640, 344], [572, 344], [590, 360], [640, 360]], PAL.ink1);
  if (boss) {
    // Dark rose petals storm stains.
    for (let i = 0; i < 12; i++) {
      const x = 30 + Math.floor(rng() * 580), y = 190 + Math.floor(rng() * 150);
      p.ellipse(x, y, 8 + rng() * 10, 4 + rng() * 5, i % 2 ? PAL.petal0 : PAL.verm0);
    }
  }
}
function i_drape(px) { return px < 300 ? PAL.verm1 : PAL.fox1; }

// ---------------------------------------------------------------------------
// Title key art
// ---------------------------------------------------------------------------

function paintTitle(p) {
  const rng = rng32(5505);
  skyBands(p, 0, 260, ['#080e1c', '#0b1528', '#0f1e36', '#152746', '#1d3256', '#243a60']);
  stars(p, rng, 170, 0, 0, W, 210);
  // Cloud banks behind the moon.
  for (let i = 0; i < 7; i++) cloudBar(p, (i * 117) % 560 - 30, 170 + (i % 3) * 16, 120 + (i % 3) * 50, 3, '#1a2c4a');
  // Huge cracked moon, upper right.
  const mx = 478, my = 112, mr = 86;
  p.ring(mx, my, mr + 18, mr + 18, 3, '#15294a');
  p.ring(mx, my, mr + 11, mr + 11, 4, '#1e3657');
  p.ring(mx, my, mr + 4, mr + 4, 3, PAL.amber1);
  p.ellipse(mx, my, mr, mr, PAL.steel3);
  p.ellipse(mx - 16, my - 18, mr * 0.84, mr * 0.84, PAL.steel4);
  p.ellipse(mx + 38, my + 36, mr * 0.56, mr * 0.56, PAL.steel2);
  p.ellipse(mx + 54, my + 52, mr * 0.32, mr * 0.32, PAL.steel1);
  for (const [ex, ey, erx, ery, c] of [[-34, 4, 15, 12, PAL.steel3], [8, -36, 11, 9, PAL.steel3], [30, 20, 13, 10, PAL.steel2], [-14, 40, 10, 8, PAL.steel3]]) {
    p.ellipse(mx + ex, my + ey, erx, ery, c);
  }
  for (const [a, b] of [
    [[-0.78, -0.34], [-0.34, -0.14]], [[-0.34, -0.14], [-0.08, 0.04]], [[-0.08, 0.04], [0.22, 0.0]], [[0.22, 0.0], [0.4, 0.3]], [[0.4, 0.3], [0.66, 0.46]], [[0.66, 0.46], [0.8, 0.76]],
    [[-0.08, 0.04], [0.12, -0.42]], [[0.22, 0.0], [0.02, 0.56]], [[0.4, 0.3], [0.3, 0.68]],
  ]) p.line(mx + a[0] * mr, my + a[1] * mr, mx + b[0] * mr, my + b[1] * mr, 2.6, PAL.steel1);
  // A few loose moon shards.
  for (const [sx, sy, sz] of [[352, 96, 7], [372, 154, 5], [590, 106, 6], [566, 178, 4]]) {
    p.poly([[sx, sy - sz], [sx + sz * 0.8, sy], [sx, sy + sz], [sx - sz * 0.8, sy]], PAL.steel3);
    p.poly([[sx, sy - sz], [sx + sz * 0.8, sy], [sx, sy]], PAL.steel4);
  }
  // Distant mountain ridges.
  for (let x = 0; x < W; x++) {
    const h1 = 20 + Math.round(Math.sin(x * 0.008 + 2) * 10 + Math.sin(x * 0.021) * 5);
    p.vline(x, 238 - h1, 270, '#111e36');
  }
  for (let x = 0; x < W; x++) {
    const h2 = 12 + Math.round(Math.sin(x * 0.012 + 4) * 7 + Math.sin(x * 0.029) * 4);
    p.vline(x, 252 - h2, 280, PAL.night1);
  }
  // Shrine roofs and lanterns along the bottom.
  p.rect(0, 270, W, 90, PAL.night1);
  // Layered roofs across the mid-ground.
  const roofs = [[20, 274, 150, 30], [190, 284, 170, 34], [420, 276, 190, 32], [310, 300, 150, 30]];
  for (const [rx, ry, rw, rh] of roofs) {
    p.poly([[rx - 8, ry], [rx + rw + 8, ry], [rx + rw - 18, ry - rh * 0.55], [rx + 18, ry - rh * 0.55]], PAL.night2);
    p.rect(rx + 6, ry, rw - 12, rh, PAL.night1);
    for (let wx = rx + 18; wx < rx + rw - 14; wx += 22) {
      p.rect(wx, ry + 8, 5, 7, PAL.amber1);
      p.rect(wx + 1, ry + 9, 2, 4, PAL.amber3);
    }
  }
  // Right mid-ground torii.
  for (const px of [520, 600]) {
    p.rect(px, 252, 9, 64, PAL.verm2);
    p.rect(px + 6, 252, 3, 64, PAL.verm1);
    p.rect(px, 252, 2, 64, PAL.verm3);
  }
  p.rect(508, 260, 114, 6, PAL.verm3);
  p.poly([[496, 252], [634, 252], [624, 244], [506, 244]], PAL.verm2);
  p.rect(508, 260, 114, 2, PAL.verm4);
  // Big foreground torii crossbeam the heroine stands on (centre-left).
  p.poly([[0, 314], [44, 302], [352, 298], [372, 306], [356, 318], [40, 322], [0, 330]], PAL.verm2);
  p.poly([[0, 314], [44, 302], [352, 298], [350, 304], [46, 308], [0, 319]], PAL.verm3);
  p.poly([[44, 308], [352, 304], [352, 308], [46, 312]], PAL.verm4);
  // Posts and lower beam.
  p.rect(58, 318, 18, 42, PAL.verm2);
  p.rect(58, 318, 4, 42, PAL.verm3);
  p.rect(64, 318, 12, 42, PAL.verm1);
  p.rect(300, 314, 16, 46, PAL.verm2);
  p.rect(300, 314, 4, 46, PAL.verm3);
  p.rect(305, 314, 11, 46, PAL.verm1);
  p.rect(30, 336, 286, 9, PAL.verm1);
  p.rect(30, 336, 286, 2, PAL.verm2);
  // Distant lanterns:
  for (const [lx, ly] of [[118, 272], [160, 280], [404, 282], [454, 276], [590, 300]]) {
    p.rect(lx - 3, ly, 6, 8, PAL.amber2);
    p.rect(lx - 1, ly + 1, 3, 5, PAL.amber4);
    p.rect(lx, ly - 5, 1, 5, PAL.night1);
  }
  // Sakura branch framing top-left.
  sakuraBranch(p, 991);
  // Petal drift in the foreground air.
  petalDrift(p, rng, 90, 80, 350, [PAL.petal3, PAL.petal2, PAL.petal4, PAL.petal1]);
  // Dark foreground fringe bottom.
  p.rect(0, 352, W, 8, PAL.ink0);
  grassTuft(p, 28, 360, 20, [PAL.ink1, PAL.ink0, PAL.night1]);
  grassTuft(p, 610, 360, 22, [PAL.ink1, PAL.ink0, PAL.night1]);
}

export const FLOOR = { x0: 58, x1: 582, y0: 216, y1: 340 };

const bgCache = new Map();

export function getBackground(id) {
  if (bgCache.has(id)) return bgCache.get(id);
  const p = new Pen(W, H);
  if (id === 'title') paintTitle(p);
  else if (id === 'shrine') paintShrine(p, false);
  else if (id === 'shrineBoss') paintShrine(p, true);
  else if (id === 'bamboo') paintBamboo(p, false);
  else if (id === 'bambooBoss') paintBamboo(p, true);
  else if (id === 'sanctum') paintSanctum(p, false);
  else if (id === 'sanctumBoss') paintSanctum(p, true);
  else paintShrine(p, false);
  bgCache.set(id, p.canvas);
  return p.canvas;
}
