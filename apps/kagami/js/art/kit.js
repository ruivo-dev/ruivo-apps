// Row-level pixel authoring helpers.
// Sprites are authored as arrays of equal-width strings: one char per pixel,
// '.' (or ' ') transparent, every other char an index into a legend that maps
// to the master palette. Everything here is integer-only and allocation-light
// at build time; the hot path only ever draws cached canvases.

export const TRANSPARENT = new Set(['.', ' ']);

export function isOpaque(ch) {
  return ch !== undefined && !TRANSPARENT.has(ch);
}

export function width(rows) {
  let w = 0;
  for (const row of rows) w = Math.max(w, row.length);
  return w;
}

export function height(rows) {
  return rows.length;
}

export function blank(w, h, fill = '.') {
  return Array.from({ length: h }, () => fill.repeat(w));
}

export function padRows(rows, w = width(rows), h = rows.length, ox = 0, oy = 0, fill = '.') {
  const out = blank(w, h, fill);
  for (let y = 0; y < rows.length; y++) {
    const ty = y + oy;
    if (ty < 0 || ty >= h) continue;
    const src = rows[y];
    for (let x = 0; x < src.length; x++) {
      const tx = x + ox;
      if (tx < 0 || tx >= w) continue;
      const ch = src[x];
      if (!isOpaque(ch)) continue;
      out[ty] = out[ty].slice(0, tx) + ch + out[ty].slice(tx + 1);
    }
  }
  return out;
}

/** Stamp `src` onto `dst` at integer (x, y); transparent src pixels keep dst. */
export function stamp(dst, src, x = 0, y = 0) {
  const w = width(dst);
  const h = dst.length;
  const out = dst.slice();
  for (let sy = 0; sy < src.length; sy++) {
    const ty = sy + y;
    if (ty < 0 || ty >= h) continue;
    let row = out[ty];
    const line = src[sy];
    for (let sx = 0; sx < line.length; sx++) {
      const ch = line[sx];
      if (!isOpaque(ch)) continue;
      const tx = sx + x;
      if (tx < 0 || tx >= w) continue;
      row = row.slice(0, tx) + ch + row.slice(tx + 1);
    }
    out[ty] = row;
  }
  return out;
}

/** Horizontal mirror. */
export function mirror(rows) {
  return rows.map((r) => r.split('').reverse().join(''));
}

/** Vertical mirror (feet-up frames, reflections). */
export function flipY(rows) {
  return rows.slice().reverse();
}

export function shift(rows, dx, dy) {
  return padRows(rows, width(rows), rows.length, dx, dy);
}

/** Swap chars through a map; unmapped chars pass through. */
export function recolor(rows, map) {
  return rows.map((r) => r.split('').map((ch) => map[ch] ?? ch).join(''));
}

/** Collapse every opaque pixel to one char. */
export function silhouette(rows, ch = 'x') {
  return rows.map((r) => r.split('').map((c) => (isOpaque(c) ? ch : c)).join(''));
}

/**
 * Selective outline: only the outside silhouette, never a per-part ring.
 * `below` reads as shadow (default), `above` as the front-facing edge.
 */
export function outline(rows, {
  char = 'o',
  above = null,
  diagonal = false,
  w = width(rows),
  h = rows.length,
} = {}) {
  const src = padRows(rows, w, h);
  const out = src.slice();
  const offsets = diagonal
    ? [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]
    : [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (isOpaque(src[y][x])) continue;
      let touches = false;
      for (const [dx, dy] of offsets) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        if (isOpaque(src[ny][nx])) { touches = true; break; }
      }
      if (!touches) continue;
      const c = above && y < h / 2 ? above : char;
      out[y] = out[y].slice(0, x) + c + out[y].slice(x + 1);
    }
  }
  return out;
}

/**
 * Rim light on the silhouette edge facing a direction. Only opaque pixels with
 * an open neighbour on that side are touched, so the rim follows the shape.
 */
export function rim(rows, {
  char = 'r',
  side = 'ul',
  w = width(rows),
  h = rows.length,
} = {}) {
  const src = padRows(rows, w, h);
  const out = src.slice();
  const dirs = {
    ul: [[-1, 0], [0, -1]],
    ur: [[1, 0], [0, -1]],
    dl: [[-1, 0], [0, 1]],
    dr: [[1, 0], [0, 1]],
    l: [[-1, 0]],
    r: [[1, 0]],
    u: [[0, -1]],
    d: [[0, 1]],
  }[side];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!isOpaque(src[y][x])) continue;
      let open = false;
      for (const [dx, dy] of dirs) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || !isOpaque(src[ny][nx])) { open = true; break; }
      }
      if (open) out[y] = out[y].slice(0, x) + char + out[y].slice(x + 1);
    }
  }
  return out;
}

/**
 * Ordered-dither between two row maps (same size). `t` is the share of B.
 * Atmosphere only: fog, cloud sea, water, light shafts. Never characters.
 */
export function dither(a, b, t, bayerFn) {
  if (!bayerFn) throw new Error('dither needs a bayer function');
  const h = Math.max(a.length, b.length);
  const w = Math.max(width(a), width(b));
  const A = padRows(a, w, h);
  const B = padRows(b, w, h);
  const out = [];
  for (let y = 0; y < h; y++) {
    let row = '';
    for (let x = 0; x < w; x++) {
      const pickB = t > bayerFn(x, y);
      const ch = pickB ? B[y][x] : A[y][x];
      row += ch;
    }
    out.push(row);
  }
  return out;
}

/** Replace a rectangular region; used for faces, eyes and UI ornaments. */
export function replaceRegion(rows, patch, x, y) {
  const out = rows.slice();
  for (let sy = 0; sy < patch.length; sy++) {
    const ty = sy + y;
    if (ty < 0 || ty >= out.length) continue;
    let row = out[ty];
    for (let sx = 0; sx < patch[sy].length; sx++) {
      const tx = sx + x;
      if (tx < 0 || tx >= row.length) continue;
      row = row.slice(0, tx) + patch[sy][sx] + row.slice(tx + 1);
    }
    out[ty] = row;
  }
  return out;
}

/**
 * A tiny char-grid painter for build-time art. Every primitive writes whole
 * pixels; there is no alpha and no smoothing, so what it makes is pixel art.
 */
export class Paint {
  constructor(w, h, fill = '.') {
    this.w = w;
    this.h = h;
    // A char matrix for O(1) writes; joined to strings only on out().
    this.grid = Array.from({ length: h }, () => new Array(w).fill(fill));
  }

  set(x, y, ch) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return this;
    this.grid[y][x] = ch;
    return this;
  }

  get(x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return '.';
    return this.grid[y][x];
  }

  rect(x, y, w, h, ch) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, ch);
    return this;
  }

  frame(x, y, w, h, ch) {
    this.hline(x, x + w - 1, y, ch);
    this.hline(x, x + w - 1, y + h - 1, ch);
    this.vline(x, y, y + h - 1, ch);
    this.vline(x + w - 1, y, y + h - 1, ch);
    return this;
  }

  hline(x0, x1, y, ch) {
    const a = Math.min(x0, x1);
    const b = Math.max(x0, x1);
    for (let x = a; x <= b; x++) this.set(x, y, ch);
    return this;
  }

  vline(x, y0, y1, ch) {
    const a = Math.min(y0, y1);
    const b = Math.max(y0, y1);
    for (let y = a; y <= b; y++) this.set(x, y, ch);
    return this;
  }

  line(x0, y0, x1, y1, ch) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    let dx = Math.abs(x1 - x0);
    let dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let x = x0;
    let y = y0;
    for (;;) {
      this.set(x, y, ch);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x += sx; }
      if (e2 <= dx) { err += dx; y += sy; }
    }
    return this;
  }

  /** One-pixel circle outline. */
  circle(cx, cy, r, ch) {
    let x = Math.ceil(r);
    let y = 0;
    let err = 0;
    while (x >= y) {
      for (const [ox, oy] of [[x, y], [y, x], [-y, x], [-x, y], [-x, -y], [-y, -x], [y, -x], [x, -y]]) {
        this.set(cx + ox, cy + oy, ch);
      }
      y++;
      if (err <= 0) err += 2 * y + 1;
      if (err > 0) { x--; err -= 2 * x + 1; }
    }
    return this;
  }

  /** Filled ellipse on the 2:1 iso grid when ry = rx / 2. */
  ellipse(cx, cy, rx, ry, ch, fill = true) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const nx = (x - cx) / (rx + 0.5);
        const ny = (y - cy) / (ry + 0.5);
        const d = nx * nx + ny * ny;
        if (d > 1) continue;
        if (!fill && d < 0.55) continue;
        this.set(x, y, ch);
      }
    }
    return this;
  }

  /** Filled iso diamond (a tile footprint). */
  diamond(cx, cy, rx, ry, ch) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const d = Math.abs(x - cx) / (rx + 0.5) + Math.abs(y - cy) / (ry + 0.5);
        if (d <= 1) this.set(x, y, ch);
      }
    }
    return this;
  }

  /** Mirror the left half (x < axis) onto the right, axis excluded. */
  mirrorX(axis = Math.floor(this.w / 2)) {
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < axis; x++) {
        const mx = axis * 2 - 1 - x;
        if (mx >= 0 && mx < this.w) this.set(mx, y, this.get(x, y));
      }
    }
    return this;
  }

  stamp(rows, x = 0, y = 0) {
    const joined = this.out();
    const next = stamp(joined, rows, x, y);
    this.grid = next.map((r) => r.split(''));
    return this;
  }

  out() {
    return this.grid.map((r) => r.join(''));
  }
}

/** Count opaque pixels; the art lab uses it to reject empty frames. */
export function ink(rows) {
  let n = 0;
  for (const r of rows) for (const ch of r) if (isOpaque(ch)) n++;
  return n;
}

/** Bounding box of opaque pixels, or null. */
export function bounds(rows) {
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < rows[y].length; x++) {
      if (!isOpaque(rows[y][x])) continue;
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
