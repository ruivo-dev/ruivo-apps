
// ---- 00-core.js ----
/* KAGAMI 9.0 "Blood Moon" — unified procedural pixel rig.
 *
 * Self-contained ES module. No imports, no external assets.
 *
 *   drawActor(ctx, kind, x, y, pose)
 *   drawActorFrame(ctx, kind, x, y, pose)  // alias, same thing
 *   drawRigSheet(ctx, opts)                // contact-sheet helper for the lab
 *   RIG_CLIPS                              // clip name docs per kind
 *   RIG_KINDS                              // kind list
 *
 * Rendering model: every actor frame is rasterised once into a software
 * framebuffer (flat cel colours, 1px ink outline, no gradients, no AA),
 * trimmed to its bounding box and cached.  drawActor() then only computes a
 * cache key and blits the cached frame at the snapped floor point, so the hot
 * path has near-zero allocations and no filters/shadows.
 */
'use strict';

// ---------------------------------------------------------------------------
// Palette (host palette from docs/kagami/9.0-overhaul.md §7 + extra ramps)
// ---------------------------------------------------------------------------
const INK = '#0a0d18';
const P = {
  ink: INK, ink2: '#131a2e', night: '#0b1020',
  // steel
  steel0: '#2e4a66', steel1: '#49708f', steel2: '#6992b0', steel3: '#b4d3e6', steelHi: '#e6f4ff',
  paper0: '#c9d0d8', paper1: '#f4efe4', paper2: '#fffaf0', white: '#ffffff',
  // vermilion
  verm0: '#6e1626', verm1: '#a32633', verm2: '#d63a3f', verm3: '#ff5a5f', vermHi: '#ff9d8a',
  // gold
  gold0: '#8a5a1e', gold1: '#c98a2e', gold2: '#f6c453', gold3: '#ffe9a8',
  // petal / skin
  petal0: '#c9708e', petal1: '#f5b0c3', petal2: '#ffe3ea',
  skin0: '#d9947f', skin1: '#f6c3a8', skin2: '#ffe3cf', skin3: '#fff3e6',
  // jade / teal
  jade0: '#15574c', jade1: '#248a70', jade2: '#4bbd8c', jade3: '#7fe0b8', jade4: '#d6ffe9',
  // foxfire / ember
  ember0: '#9a3a1e', ember1: '#e0642a', ember2: '#ff8f42', ember3: '#ffc76a', ember4: '#fff0c0',
  // violet / indigo
  vio0: '#1b1748', vio1: '#2e2a78', vio2: '#4b3fc4', vio3: '#7d5cff', vio4: '#b9a6ff', vio5: '#e6dcff',
  // oxblood
  ox0: '#3d0d1a', ox1: '#5a1220', ox2: '#8a1f2c', ox3: '#c0303a', ox4: '#ff6a55',
  // moon blue
  moon0: '#1d2f5c', moon1: '#2c4a8a', moon2: '#4a70c4', moon3: '#86a8f0', moon4: '#cfe0ff',
  // misc
  navy0: '#0e1430', navy1: '#172352', navy2: '#243a72', navy3: '#3f62a8', navy4: '#6e93d6',
  bronze0: '#3a2a1c', bronze1: '#6b4a22', bronze2: '#a06c2c', bronze3: '#d49a44', bronze4: '#ffd27a',
  bone0: '#a89a86', bone1: '#d8cdb8', bone2: '#f4ecd8', bone3: '#fffaf0',
  fur0: '#141a2c', fur1: '#222c48', fur2: '#3a4a72', fur3: '#6280b0',
  purple0: '#231a4e', purple1: '#3a2a80', purple2: '#5a44b8', purple3: '#8a6af0', purple4: '#c0a8ff',
};

// Actor registry, filled in by the actor sections below.
const ACTORS = {};

// ---------------------------------------------------------------------------
// Colour cache + software framebuffer
// ---------------------------------------------------------------------------
const _cc = new Map();
/** '#rrggbb' -> 0xAABBGGRR (little-endian RGBA in Uint32) */
function C(hex) {
  let c = _cc.get(hex);
  if (c === undefined) {
    const n = parseInt(hex.slice(1), 16);
    c = (0xff000000 | ((n & 0xff) << 16) | (n & 0xff00) | ((n >> 16) & 0xff)) >>> 0;
    _cc.set(hex, c);
  }
  return c;
}

class FB {
  constructor(w, h, ox, oy) {
    this.w = w; this.h = h; this.ox = ox; this.oy = oy;
    this.img = new ImageData(w, h);
    this.d = new Uint32Array(this.img.data.buffer);
    this.mx = 1; this.s = 1; this.sqy = 1; this.bx = 0; this.by = 0;
    this._sp = new Int32Array(6144); // reusable span scratch
  }
  reset() { this.d.fill(0); this.mx = 1; this.s = 1; this.sqy = 1; this.bx = 0; this.by = 0; this.ga = 255; }
  // screen-space float transforms
  sx(x) { return this.ox + this.mx * x * this.s + this.bx; }
  sy(y) { return this.oy + y * this.s * this.sqy + this.by; }
  // dissolve: deterministic pixel erosion for death clips. t in 0..1
  erode(t, seed) {
    if (t <= 0) return;
    const w = this.w, h = this.h, d = this.d;
    const th = t * 1.28 * 255;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const i = row + x, v = d[i];
        if ((v >>> 24) === 0) continue;
        // value noise, biased upward: higher pixels dissolve first
        let n = (Math.imul(x * 374761393 + y * 668265263 + seed * 982451653, 1274126177) >>> 0);
        n = ((n ^ (n >>> 13)) * 1274126177) >>> 0;
        const r = (n >>> 24) & 255;
        const bias = ((h - y) / h) * 70 * t; // top erodes earlier
        if (r + bias < th) d[i] = 0;
      }
    }
  }

  // ---- raw pixel ops (screen space) ----
  pset(ix, iy, c) {
    if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h) return;
    this.d[iy * this.w + ix] = c;
  }
  hspan(iy, i0, i1, c, a) {
    if (typeof c === 'string') c = C(c);
    if (iy < 0 || iy >= this.h) return;
    if (i0 < 0) i0 = 0; if (i1 >= this.w) i1 = this.w - 1;
    if (i1 < i0) return;
    const d = this.d, row = iy * this.w;
    let i = row + i0, e = row + i1;
    if (a === undefined) a = 255;
    if (this.ga !== 255) a = (a * this.ga / 255) | 0;
    if (a >= 255) { for (; i <= e; i++) d[i] = c; return; }
    const ia = 255 - a, sr = c & 255, sg = (c >> 8) & 255, sb = (c >> 16) & 255;
    for (; i <= e; i++) {
      const o = d[i], oa = o >>> 24;
      if (oa === 0) {
        d[i] = ((a << 24) | ((sb * a / 255) << 16) | ((sg * a / 255) << 8) | (sr * a / 255)) >>> 0;
      } else {
        const r = (sr * a + (o & 255) * ia) / 255 | 0;
        const g = (sg * a + ((o >> 8) & 255) * ia) / 255 | 0;
        const b = (sb * a + ((o >> 16) & 255) * ia) / 255 | 0;
        const al = (a + oa * ia / 255) | 0;
        d[i] = ((al << 24) | (b << 16) | (g << 8) | r) >>> 0;
      }
    }
  }
  // raw screen-space bbox fill: [x0,x1) × [y0,y1)
  pbox(x0, y0, x1, y1, c, a) {
    for (let y = y0; y < y1; y++) this.hspan(y, x0, x1 - 1, c, a);
  }
  // screen-space span from local rect
  rect(x0, y0, x1, y1, c, a) {
    let i0 = Math.round(this.sx(x0)), i1 = Math.round(this.sx(x1));
    if (i0 > i1) { const t = i0; i0 = i1; i1 = t; }
    const j0 = Math.round(this.sy(y0)), j1 = Math.round(this.sy(y1));
    this.pbox(i0, j0, i1, j1, c, a);
  }
  // screen-space polygon fill: tx,ty arrays of n screen points
  fillPoly(tx, ty, n, c, a, halo, haloW) {
    if (typeof c === 'string') c = C(c);
    if (halo !== undefined && typeof halo === 'string') halo = C(halo);
    const sp = this._sp; let ns = 0; // spans: iy, i0, i1
    const xs = this._xs || (this._xs = new Float64Array(64));
    let miny = 1e9, maxy = -1e9;
    for (let i = 0; i < n; i++) { const y = ty[i]; if (y < miny) miny = y; if (y > maxy) maxy = y; }
    const y0 = Math.max(0, Math.floor(miny)), y1 = Math.min(this.h - 1, Math.ceil(maxy));
    for (let py = y0; py <= y1; py++) {
      const yc = py + 0.5; let cnt = 0;
      for (let i = 0; i < n; i++) {
        const j = i + 1 === n ? 0 : i + 1;
        const ay = ty[i], by = ty[j];
        if ((ay <= yc && by > yc) || (by <= yc && ay > yc)) {
          const ax = tx[i], bx = tx[j];
          if (cnt < 64) xs[cnt++] = ax + (yc - ay) / (by - ay) * (bx - ax);
        }
      }
      if (cnt < 2) continue;
      for (let i = 1; i < cnt; i++) { const v = xs[i]; let j = i - 1; while (j >= 0 && xs[j] > v) { xs[j + 1] = xs[j]; j--; } xs[j + 1] = v; }
      for (let k = 0; k + 1 < cnt; k += 2) {
        const i0 = Math.ceil(xs[k] - 0.5), i1 = Math.floor(xs[k + 1] - 0.5);
        if (i1 < i0) continue;
        if (ns + 3 > sp.length) break;
        sp[ns++] = py; sp[ns++] = i0; sp[ns++] = i1;
      }
    }
    if (halo !== undefined) {
      const hw = haloW || 1;
      for (let k = 0; k < ns; k += 3) {
        const py = sp[k], i0 = sp[k + 1] - hw, i1 = sp[k + 2] + hw;
        for (let yy = py - hw; yy <= py + hw; yy++) this.hspan(yy, i0, i1, halo, 255);
      }
    }
    for (let k = 0; k < ns; k += 3) this.hspan(sp[k], sp[k + 1], sp[k + 2], c, a === undefined ? 255 : a);
  }
  // local-space polygon; optional ink outline
  ppoly(pts, c, a, halo, haloW) {
    const n = pts.length >> 1;
    if (n < 3) return;
    const tx = new Float64Array(n), ty = new Float64Array(n);
    for (let i = 0; i < n; i++) { tx[i] = this.sx(pts[i * 2]); ty[i] = this.sy(pts[i * 2 + 1]); }
    this.fillPoly(tx, ty, n, c, a, halo, haloW);
  }
  poly(pts, c, a) { this.ppoly(pts, c, a); }
  polyO(pts, fill, ink) {
    if (ink !== undefined && ink !== null) this.ppoly(pts, fill, 255, ink, 1);
    else this.ppoly(pts, fill);
  }
  // screen-space polygon (already transformed)
  polyS(pts, c, a, halo, hw) {
    const n = pts.length >> 1; if (n < 3) return;
    const tx = new Float64Array(n), ty = new Float64Array(n);
    for (let i = 0; i < n; i++) { tx[i] = pts[i * 2]; ty[i] = pts[i * 2 + 1]; }
    this.fillPoly(tx, ty, n, c, a, halo, hw);
  }
  // screen-space filled ellipse; local-space wrapper
  pdisk(cx, cy, rx, ry, c, a) {
    if (typeof c === 'string') c = C(c);
    if (rx <= 0 || ry <= 0) return;
    const y0 = Math.max(0, Math.floor(cy - ry + 0.5)), y1 = Math.min(this.h - 1, Math.ceil(cy + ry - 0.5));
    const rx2 = rx * rx, ry2 = ry * ry;
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - cy;
      const q = 1 - (dy * dy) / ry2;
      if (q < 0) continue;
      const hw = Math.sqrt(q) * rx;
      const i0 = Math.ceil(cx - hw - 0.5), i1 = Math.floor(cx + hw - 0.5);
      if (i1 >= i0) this.hspan(y, i0, i1, c, a);
    }
  }
  disk(cx, cy, r, c, a) {
    this.pdisk(this.sx(cx), this.sy(cy), r * this.s, r * this.s, c, a);
  }
  ell(cx, cy, rx, ry, c, a) {
    this.pdisk(this.sx(cx), this.sy(cy), rx * this.s, ry * this.s, c, a);
  }
  // outlined local ellipse. outline is 1 screen px regardless of scale
  diskO(cx, cy, r, fill, ink) {
    const X = this.sx(cx), Y = this.sy(cy), R = r * this.s;
    if (ink) this.pdisk(X, Y, R + 1, R + 1, C(ink));
    this.pdisk(X, Y, R, R, C(fill));
  }
  ellO(cx, cy, rx, ry, fill, ink) {
    const X = this.sx(cx), Y = this.sy(cy), RX = rx * this.s + 1, RY = ry * this.s + 1;
    if (ink) this.pdisk(X, Y, RX, RY, C(ink));
    this.pdisk(X, Y, RX - 1, RY - 1, C(fill));
  }
  ring(cx, cy, r, th, c, a) {
    this.ell(cx, cy, r, r, c, a);
    // caller wanting a hole should use arc; this is a filled ring drawn via arc
  }
  // crisp 1px line (Bresenham) in local coords
  line(x0, y0, x1, y1, c, a) {
    let ix0 = Math.round(this.sx(x0)), iy0 = Math.round(this.sy(y0));
    let ix1 = Math.round(this.sx(x1)), iy1 = Math.round(this.sy(y1));
    const cc = typeof c === 'string' ? C(c) : c;
    const dx = Math.abs(ix1 - ix0), sx = ix0 < ix1 ? 1 : -1;
    const dy = -Math.abs(iy1 - iy0), sy = iy0 < iy1 ? 1 : -1;
    let err = dx + dy, guard = 0;
    for (;;) {
      if (a === undefined || a >= 255) this.pset(ix0, iy0, cc);
      else this.hspan(iy0, ix0, ix0, cc, a);
      if ((ix0 === ix1 && iy0 === iy1) || guard++ > 600) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; ix0 += sx; }
      if (e2 <= dx) { err += dx; iy0 += sy; }
    }
  }
  // thick local-space segment (no outline), quad + round caps
  thick(x0, y0, x1, y1, w0, w1, c, a) {
    const X0 = this.sx(x0), Y0 = this.sy(y0), X1 = this.sx(x1), Y1 = this.sy(y1);
    const dx = X1 - X0, dy = Y1 - Y0, L = Math.hypot(dx, dy) || 1;
    const nx = -dy / L, ny = dx / L, r0 = w0 * this.s * 0.5, r1 = w1 * this.s * 0.5;
    const col = C(c);
    this.ppoly([X0 + nx * r0, Y0 + ny * r0, X1 + nx * r1, Y1 + ny * r1, X1 - nx * r1, Y1 - ny * r1, X0 - nx * r0, Y0 - ny * r0], col, a);
    this.pdisk(X0, Y0, r0, r0, col, a);
    this.pdisk(X1, Y1, r1, r1, col, a);
  }
  // outlined limb (local coords), tapered, with round caps
  limb(x0, y0, x1, y1, w0, w1, fill, ink) {
    const X0 = this.sx(x0), Y0 = this.sy(y0), X1 = this.sx(x1), Y1 = this.sy(y1);
    const dx = X1 - X0, dy = Y1 - Y0, L = Math.hypot(dx, dy) || 1;
    const nx = -dy / L, ny = dx / L, r0 = w0 * this.s * 0.5, r1 = w1 * this.s * 0.5;
    const pts = [X0 + nx * r0, Y0 + ny * r0, X1 + nx * r1, Y1 + ny * r1, X1 - nx * r1, Y1 - ny * r1, X0 - nx * r0, Y0 - ny * r0];
    const fc = C(fill), ic = ink !== undefined && ink !== null ? C(ink) : null;
    if (ic !== null) {
      // ink halo
      if (this._haloOn(pts, ic, r0, r1)) return;
    } else {
      this.ppoly(pts, fc);
      this.pdisk(X0, Y0, r0, r0, fc); this.pdisk(X1, Y1, r1, r1, fc);
    }
  }
  _haloOn(pts, ic, r0, r1) {
    // helper used by limb: expanded quad + caps in ink, then inner fill handled by caller via _limbFill
    return false;
  }
  // outlined limb: ink pass (quad expanded by 1px + caps) then fill
  limbO(x0, y0, x1, y1, w0, w1, fill, ink) {
    const X0 = this.sx(x0), Y0 = this.sy(y0), X1 = this.sx(x1), Y1 = this.sy(y1);
    const dx = X1 - X0, dy = Y1 - Y0, L = Math.hypot(dx, dy) || 1;
    const nx = -dy / L, ny = dx / L, r0 = w0 * this.s * 0.5, r1 = w1 * this.s * 0.5;
    const fc = C(fill), ic = C(ink);
    // ink
    this.ppoly([X0 + nx * (r0 + 1), Y0 + ny * (r0 + 1), X1 + nx * (r1 + 1), Y1 + ny * (r1 + 1), X1 - nx * (r1 + 1), Y1 - ny * (r1 + 1), X0 - nx * (r0 + 1), Y0 - ny * (r0 + 1)], ic);
    this.pdisk(X0, Y0, r0 + 1, r0 + 1, ic); this.pdisk(X1, Y1, r1 + 1, r1 + 1, ic);
    // fill
    this.ppoly([X0 + nx * r0, Y0 + ny * r0, X1 + nx * r1, Y1 + ny * r1, X1 - nx * r1, Y1 - ny * r1, X0 - nx * r0, Y0 - ny * r0], fc);
    this.pdisk(X0, Y0, r0, r0, fc); this.pdisk(X1, Y1, r1, r1, fc);
  }
  // arc band (local angles: 0 = +x, PI/2 = +y/down; mirrored with the fb)
  arc(cx, cy, r, a0, a1, th, c, a) {
    const col = typeof c === 'string' ? C(c) : c;
    const steps = Math.max(2, Math.ceil(Math.abs(a1 - a0) * r * this.s / Math.max(1, th * 0.55)));
    for (let i = 0; i <= steps; i++) {
      const ang = a0 + (a1 - a0) * (i / steps);
      const taper = 1 - 0.6 * (i / steps);
      const rr = th * 0.5 * taper * this.s;
      this.pdisk(this.sx(cx + Math.cos(ang) * r), this.sy(cy + Math.sin(ang) * r), rr, rr, col, a);
    }
  }
  // crescent smear: thick at a1 (leading head), thin at a0 (tail); local-space angles
  crescent(cx, cy, rOut, rIn, a0, a1, cCore, cMid, cOut) {
    const A = Math.abs(a1 - a0);
    if (A < 0.02) return;
    const steps = Math.max(8, Math.min(30, Math.ceil(A * 6)));
    const dir = a1 > a0 ? 1 : -1;
    const W = rOut - rIn;
    // outer crescent curve
    const outer = [], inner = [], coreO = [], coreI = [];
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const ang = a0 + (a1 - a0) * f;
      const tp = Math.pow(f, 2.0) * 0.92 + 0.08 * f; // widens toward head
      const ro = rOut, ri = rOut - W * tp;
      outer.push(this.sx(cx + Math.cos(ang) * ro), this.sy(cy + Math.sin(ang) * ro));
      inner.push(this.sx(cx + Math.cos(ang) * ri), this.sy(cy + Math.sin(ang) * ri));
      // core hugs the outer 38% of the band
      coreO.push(this.sx(cx + Math.cos(ang) * (ro - 2)), this.sy(cy + Math.sin(ang) * (ro - 2)));
      coreI.push(this.sx(cx + Math.cos(ang) * Math.max(ri, ro - W * tp * 0.42 - 2)), this.sy(cy + Math.sin(ang) * Math.max(ri, ro - W * tp * 0.42 - 2)));
    }
    const closePoly = (o, inn, haloPx, c, a) => {
      const pts = o.slice();
      for (let i = steps; i >= 0; i--) pts.push(inn[i * 2], inn[i * 2 + 1]);
      if (haloPx) this.polyS(pts, c, a, C('#0a0d18'), haloPx);
      else this.polyS(pts, c, a);
    };
    closePoly(outer, inner, 1, cOut, 140);
    // mid band inset 1px from the halo
    const outer2 = [], inner2 = [];
    for (let i = 0; i <= steps; i++) { outer2.push(outer[i * 2], outer[i * 2 + 1]); }
    for (let i = 0; i <= steps; i++) {
      const f = i / steps, ang = a0 + (a1 - a0) * f;
      const tp = Math.pow(f, 2.0) * 0.84 + 0.02 * f;
      inner2.push(this.sx(cx + Math.cos(ang) * (rOut - 1 - Math.max(0.5, W * tp - 1))), this.sy(cy + Math.sin(ang) * (rOut - 1 - Math.max(0.5, W * tp - 1))));
    }
    closePoly(outer2, inner2, 0, cMid, 250);
    closePoly(coreO, coreI, 0, cCore, 255);
  }
  // star / glint: 4-point sparkle at local position
  glint(cx, cy, r, c, c2) {
    const X = this.sx(cx), Y = this.sy(cy), R = Math.max(1, Math.round(r * this.s));
    const col = C(c), col2 = c2 ? C(c2) : col;
    for (let i = 1; i <= R; i++) {
      const t = i <= R * 0.55 ? 1 : 0;
      this.pdisk(X, Y, i <= R * 0.3 ? 1.6 : 1.1, i <= R * 0.3 ? 1.6 : 1.1, i > R * 0.62 ? col2 : col, 255);
    }
    for (let i = -R; i <= R; i++) {
      const w = Math.abs(i) < R * 0.35 ? 1 : 0;
      const cc = Math.abs(i) > R * 0.6 ? col2 : col;
      this.pset(Math.round(X) + i, Math.round(Y), cc);
      this.pset(Math.round(X) + w, Math.round(Y) + i, cc);
      if (w) { this.pset(Math.round(X) + 1, Math.round(Y) + i, cc); this.pset(Math.round(X) - 1, Math.round(Y) + i, cc); }
    }
    // diagonal short rays
    const d = Math.max(1, Math.round(R * 0.45));
    for (let i = 1; i <= d; i++) {
      const cc = i > d * 0.6 ? col2 : col;
      this.pset(Math.round(X) + i, Math.round(Y) + i, cc); this.pset(Math.round(X) - i, Math.round(Y) + i, cc);
      this.pset(Math.round(X) + i, Math.round(Y) - i, cc); this.pset(Math.round(X) - i, Math.round(Y) - i, cc);
    }
  }
  // 1px ink keyline around the whole opaque silhouette (used on the Mirror Thief)
  keyline(hex) {
    const w = this.w, h = this.h, d = this.d, col = C(hex);
    const add = [];
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const i = row + x;
        if ((d[i] >>> 24) !== 0) continue;
        if ((x > 0 && (d[i - 1] >>> 24)) || (x < w - 1 && (d[i + 1] >>> 24)) ||
            (y > 0 && (d[i - w] >>> 24)) || (y < h - 1 && (d[i + w] >>> 24))) add.push(i);
      }
    }
    for (let k = 0; k < add.length; k++) d[add[k]] = col;
  }
  // cool rim light on the top/left silhouette edges (run before keyline)
  rimLight(hex, strength) {
    const w = this.w, h = this.h, d = this.d, c = C(hex);
    const tr = c & 255, tg = (c >> 8) & 255, tb = (c >> 16) & 255;
    const k = strength === undefined ? 0.7 : strength;
    const mark = [];
    for (let y = 1; y < h; y++) {
      const row = y * w;
      for (let x = 1; x < w; x++) {
        const i = row + x;
        if ((d[i] >>> 24) === 0) continue;
        if ((d[i - w] >>> 24) === 0 || (d[i - 1] >>> 24) === 0) mark.push(i);
      }
    }
    for (let q = 0; q < mark.length; q++) {
      const v = d[mark[q]], r = v & 255, g = (v >> 8) & 255, b = (v >> 16) & 255;
      d[mark[q]] = ((v & 0xff000000) | (((b + (tb - b) * k) | 0) << 16) | (((g + (tg - g) * k) | 0) << 8) | ((r + (tr - r) * k) | 0)) >>> 0;
    }
  }
  // ----- screen -> trimmed canvas -----
  finish(flash) {
    const w = this.w, h = this.h, d = this.d;
    if (flash > 0.01) {
      // Warm paper/amber hit reaction: body is tinted toward amber (drawing
      // stays readable), silhouette edges get a paper-hot rim, and at high
      // flash a 1px amber halo sits just outside the sprite. No full-white
      // silhouette wipe.
      const f = flash;
      const trB = 255, tgB = 203, tbB = 122;  // body amber tint
      const trE = 255, tgE = 243, tbE = 214;  // edge hot paper rim
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const i = row + x, v = d[i];
          if ((v >>> 24) === 0) continue;
          const edge = (y === 0 || (d[i - w] >>> 24) === 0) || (y === h - 1 || (d[i + w] >>> 24) === 0) ||
                       (x === 0 || (d[i - 1] >>> 24) === 0) || (x === w - 1 || (d[i + 1] >>> 24) === 0);
          const r = v & 255, g = (v >> 8) & 255, b = (v >> 16) & 255;
          const k = edge ? Math.min(0.86, f * 0.84) : f * 0.32;
          const tr = edge ? trE : trB, tg = edge ? tgE : tgB, tb = edge ? tbE : tbB;
          d[i] = ((v & 0xff000000) | (((b + (tb - b) * k) | 0) << 16) | (((g + (tg - g) * k) | 0) << 8) | ((r + (tr - r) * k) | 0)) >>> 0;
        }
      }
      if (f >= 0.6) {
        if (!this._halo) this._halo = [];
        const add = this._halo; add.length = 0;
        for (let y = 1; y < h - 1; y++) {
          const row = y * w;
          for (let x = 1; x < w - 1; x++) {
            const i = row + x;
            if ((d[i] >>> 24) !== 0) continue;
            if ((d[i - 1] >>> 24) || (d[i + 1] >>> 24) || (d[i - w] >>> 24) || (d[i + w] >>> 24)) add.push(i);
          }
        }
        const a = (f * 0.78 * 255) | 0;
        const halo = ((a << 24) | (C('#ffb347') & 0x00ffffff)) >>> 0;
        for (let i = 0; i < add.length; i++) d[add[i]] = halo;
      }
    }
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        if ((d[row + x] >>> 24) !== 0) {
          if (x < x0) x0 = x; if (x > x1) x1 = x;
          if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < 0) return { canvas: null, ox: 0, oy: 0 };
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
    const out = new ImageData(cw, ch);
    const od = new Uint32Array(out.data.buffer);
    for (let y = 0; y < ch; y++) {
      const src = (y + y0) * w + x0, dst = y * cw;
      for (let x = 0; x < cw; x++) od[dst + x] = d[src + x];
    }
    const cv = makeCanvas(cw, ch);
    cv.getContext('2d').putImageData(out, 0, 0);
    // ox/oy = anchor position inside the trimmed canvas
    return { canvas: cv, ox: this.ox - x0, oy: this.oy - y0 };
  }
}

function makeCanvas(w, h) {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
  }
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  return null;
}

// ---------------------------------------------------------------------------
// Clip authoring / sampling
// ---------------------------------------------------------------------------
const EASES = {
  lin: f => f,
  io: f => f * f * (3 - 2 * f),
  in: f => f * f,
  in3: f => f * f * f,
  out: f => 1 - (1 - f) * (1 - f),
  out3: f => 1 - Math.pow(1 - f, 3),
  back: f => { const c = 1.9; const g = f - 1; return 1 + (c + 1) * g * g * g + c * g * g; },
  snap: f => (f >= 0.999 ? 1 : 0),
};
/** key helper: K(time, props, ease?) — time is frame@60 for one-shots, 0..1 for loops */
function K(t, props, e) { return { t, props, e: e || null }; }

/** Compile keys for a view group ('S' side, 'F' front, 'B' back) into full poses. */
function compileClip(keys, loop, cycle, vg, base) {
  const out = [];
  let prev = base;
  const mask = new Set();
  if (vg !== 'S' && base[vg]) {
    const b2 = Object.assign({}, base);
    for (const f in base[vg]) { b2[f] = base[vg][f]; mask.add(f); }
    prev = b2;
  }
  for (const k of keys) {
    const props = k.props;
    const cur = Object.assign({}, prev);
    cur.smear = 0; // smear is a one-key flag (never sticky)
    // sticky per-view override mask: once a clip overrides a field for F/B it stays authoritative
    for (const f in props) {
      if (f === 'S' || f === 'F' || f === 'B') continue;
      if (vg !== 'S' && mask.has(f)) continue;
      cur[f] = props[f];
    }
    const ov = vg !== 'S' ? props[vg] : null;
    if (ov) for (const f in ov) { cur[f] = ov[f]; mask.add(f); }
    prev = cur;
    out.push({ t: k.t, e: k.e, p: cur });
  }
  return { loop, cycle: cycle || 0.5, keys: out, n: 0 };
}

function compileActor(def) {
  const clips = {};
  for (const name in def.clips) {
    const cd = def.clips[name];
    const loop = !!cd.loop;
    const cycle = cd.cycle || 0.5;
    const fps = cd.fps || 60;
    const dur = cd.dur || 0.3;
    const n60 = Math.max(1, Math.round(dur * 60));
    const base = Object.assign({}, def.base, cd.base || {});
    const kS = loop ? cd.keys : cd.keys.map(k => ({ t: k.t / n60, props: k.props, e: k.e }));
    const c = { S: compileClip(kS, loop, cycle, 'S', base), F: compileClip(kS, loop, cycle, 'F', base), B: compileClip(kS, loop, cycle, 'B', base) };
    clips[name] = { loop, cycle, fps, frames: loop ? Math.max(1, Math.round(cycle * fps)) : 0, defDur: dur, v: c };
  }
  return clips;
}

function sampleClip(track, u, out) {
  const keys = track.keys, n = keys.length;
  let k0, k1, f;
  if (u <= keys[0].t) { k0 = k1 = keys[0]; f = 0; }
  else if (u >= keys[n - 1].t) { k0 = k1 = keys[n - 1]; f = 0; }
  else {
    let i = 1;
    while (i < n && keys[i].t < u) i++;
    k0 = keys[i - 1]; k1 = keys[i];
    const span = k1.t - k0.t;
    f = span > 1e-9 ? (u - k0.t) / span : 1;
    const e = EASES[k1.e] || EASES.io;
    f = e(f);
  }
  const a = k0.p, b = k1.p;
  for (const key in a) {
    const va = a[key];
    if (typeof va === 'number') {
      const vb = b[key];
      out[key] = k0 === k1 ? va : va + (vb - va) * f;
    } else if (k0 === k1 || f >= 0.5) out[key] = b[key];
    else out[key] = va;
  }
  return out;
}



// ---- 10-human.js ----
// ===========================================================================
// HUMANOID RIG (Hina + Mirror Thief)
// ===========================================================================

function huRibbon(fb, pts, ws, fill, ink, shade, shadeSide, hi, hiSide, hiFrom, hiTo) {
  const n = ws.length, Lx = [], Ly = [], Rx = [], Ry = [];
  const nxA = huTmpNx, nyA = huTmpNy; // scratch normals
  for (let i = 0; i < n; i++) {
    const x = pts[i * 2], y = pts[i * 2 + 1];
    const px = i === 0 ? pts[2] : pts[i * 2 - 2], py = i === 0 ? pts[3] : pts[i * 2 - 1];
    const qx = i === n - 1 ? x : pts[i * 2 + 2], qy = i === n - 1 ? y : pts[i * 2 + 3];
    let tx = qx - px, ty = qy - py; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    nxA[i] = -ty; nyA[i] = tx; // L normal
    const w = ws[i];
    Lx.push(x - ty * w); Ly.push(y + tx * w); Rx.push(x + ty * w); Ry.push(y - tx * w);
  }
  const poly = [];
  for (let i = 0; i < n; i++) poly.push(Lx[i], Ly[i]);
  for (let i = n - 1; i >= 0; i--) poly.push(Rx[i], Ry[i]);
  fb.polyO(poly, fill, ink);
  const strip = (side, a, b, col, i0, i1) => {
    const sp = [];
    for (let i = i0; i <= i1; i++) { const x = pts[i * 2], y = pts[i * 2 + 1], w = ws[i] * a; sp.push(x + nxA[i] * side * w, y + nyA[i] * side * w); }
    for (let i = i1; i >= i0; i--) { const x = pts[i * 2], y = pts[i * 2 + 1], w = ws[i] * b; sp.push(x + nxA[i] * side * w, y + nyA[i] * side * w); }
    fb.poly(sp, col);
  };
  if (shade) strip(shadeSide || -1, 0.46, 1.04, shade, 0, n - 1);
  if (hi) { const a = hiFrom === undefined ? 0 : Math.floor(hiFrom * (n - 1)), b = hiTo === undefined ? n - 1 : Math.ceil(hiTo * (n - 1)); strip(hiSide || 1, 0.16, 0.5, hi, a, b); }
}
const huTmpNx = new Float32Array(32), huTmpNy = new Float32Array(32);

function huPts4(x0, y0, x1, y1, x2, y2, x3, y3, ws, out, off) {
  const n = ws.length;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), u = 1 - t;
    const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    out[off + i * 2] = a * x0 + b * x1 + c * x2 + d * x3;
    out[off + i * 2 + 1] = a * y0 + b * y1 + c * y2 + d * y3;
  }
  return n;
}
function huPts(x0, y0, x1, y1, x2, y2, ws, out, off) {
  const n = ws.length;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t;
    out[off + i * 2] = a * x0 + b * x1 + c * x2;
    out[off + i * 2 + 1] = a * y0 + b * y1 + c * y2;
  }
  return n;
}

// ---------- katana / shard blades ----------
function huKatana(fb, hx, hy, p, pal) {
  if (p.bld < 0.5) return [hx, hy];
  const a = p.sw * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a), nx = -uy, ny = ux;
  const bw = p.bwide || 1, L = p.bladeL || 24, ink = INK;
  const pt = (t, o) => [hx + ux * t + nx * o, hy + uy * t + ny * o];
  const poly4 = (t0, t1, o0, o1) => [...pt(t0, o0), ...pt(t1, o0), ...pt(t1, o1), ...pt(t0, o1)];
  // hilt
  fb.polyO(poly4(-6.2, 1.6, -1.35 - 0.2 * bw, 1.35 + 0.2 * bw), pal.hilt, ink);
  fb.thick(...pt(-4.6, 0), ...pt(-1.0, 0), 1.4, 1.4, pal.hilt2);
  // guard
  const g = [...pt(1.3, -3.9), ...pt(3.0, -3.9), ...pt(3.0, 3.9), ...pt(1.3, 3.9)];
  fb.polyO(g, pal.guard, ink);
  fb.thick(...pt(2.0, -2.9), ...pt(2.0, 2.9), 0.9, 0.9, pal.guardHi);
  // blade: tapered gentle curve toward -n
  const seg = 4, top = [], bot = [], curve = 2.1 * (L / 24);
  const halfW = 1.18 * bw;
  for (let i = 0; i <= seg; i++) {
    const s = i / seg, t = 3 + s * L, o = -curve * s * s, w = halfW * (1 - 0.62 * s);
    top.push(...pt(t, o - w)); bot.push(pt(t, o + w));
  }
  bot.reverse();
  const bp = top.slice();
  for (const q of bot) bp.push(q[0], q[1]);
  // glow backing in ink form
  if (pal.bladeGlow) {
    fb.polyO([...pt(3, -3.2 * bw), ...pt(3 + L * 0.9, -3.6 * bw - curve), ...pt(3 + L * 1.06, -curve), ...pt(3 + L * 0.7, 2.6 * bw)], pal.bladeGlow, undefined);
  }
  fb.polyO(bp, pal.blade1, ink);
  // bevels
  fb.thick(...pt(4, 0.2 * bw), ...pt(3 + L * 0.9, -curve * 0.8 + 0.2), 1.0 * bw, 0.5, pal.blade0);
  fb.thick(...pt(4, -0.75 * bw), ...pt(3 + L * 0.94, -curve * 0.88 - 0.75 * bw), 0.8 * bw, 0.45, pal.blade2);
  return pt(3 + L, -curve);
}

function huShard(fb, hx, hy, p, pal) {
  if (p.bld < 0.5) return [hx, hy];
  const a = p.sw * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a), nx = -uy, ny = ux;
  const bw = p.bwide || 1, L = p.bladeL || 27, ink = INK;
  const pt = (t, o) => [hx + ux * t + nx * o, hy + uy * t + ny * o];
  const poly4 = (t0, t1, o0, o1) => [...pt(t0, o0), ...pt(t1, o0), ...pt(t1, o1), ...pt(t0, o1)];
  // dark hilt with violet wrap
  fb.polyO(poly4(-6.4, 1.4, -1.5 - 0.15 * bw, 1.5 + 0.15 * bw), pal.hilt, ink);
  fb.thick(...pt(-4.8, 0), ...pt(-1.2, 0), 1.4, 1.4, pal.hilt2);
  // jagged crystal blade: asymmetric shards
  const w = 2.5 * bw, Lm = L * 0.55;
  const outline = [
    ...pt(1.2, -2.5 * bw - 1), ...pt(3.0, -2.9 * bw - 1),
    ...pt(3 + Lm * 0.55, -w * 1.25), ...pt(3 + Lm * 0.8, -w * 0.55),
    ...pt(3 + L * 0.98, -w * 0.95), ...pt(3 + L, -w * 0.1),
    ...pt(3 + L * 0.86, w * 0.55), ...pt(3 + L * 0.62, w * 0.35),
    ...pt(3 + Lm * 0.8, w * 1.05), ...pt(3 + Lm * 0.45, w * 0.8),
    ...pt(3.2, w * 1.45 + 0.5 * bw), ...pt(1.4, w * 1.1 + 0.6 * bw),
  ];
  // glow
  fb.polyO([...pt(4, -w * 1.9), ...pt(3 + L * 1.04, -w * 1.3), ...pt(3 + L * 1.04, w * 1.3), ...pt(4, w * 1.9)], pal.shardGlow, undefined);
  fb.polyO(outline, pal.blade0, ink);
  // inner facets
  fb.polyO([...pt(4, -w * 0.75), ...pt(3 + Lm * 0.55, -w * 0.95), ...pt(3 + L * 0.94, -w * 0.55), ...pt(3 + L * 0.7, 0), ...pt(3 + Lm * 0.4, -w * 0.1)], pal.blade1, undefined);
  fb.polyO([...pt(4, 0.2), ...pt(3 + Lm * 0.4, 0.1), ...pt(3 + L * 0.7, 0.15), ...pt(3 + L * 0.55, w * 0.45), ...pt(3.4, w * 0.95)], pal.blade2, undefined);
  const l0 = pt(4, -w * 0.7), l1 = pt(3 + L * 0.92, -w * 0.72);
  fb.line(l0[0], l0[1], l1[0], l1[1], pal.bladeHi);
  // guard: diamond
  const g = [...pt(1.0, 0), ...pt(2.2, -3.6 * bw), ...pt(3.4, 0), ...pt(2.2, 3.6 * bw)];
  fb.polyO(g, pal.guard, ink);
  fb.diskO(...pt(2.2, 0), 1.1 * bw, pal.guardHi, ink);
  return pt(3 + L, 0);
}

// ---------- tessen (war fan) ----------
function huTessen(fb, hx, hy, p, pal) {
  if (p.bld < 0.5) return [hx, hy];
  const a = p.sw * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a), nx = -uy, ny = ux;
  const ink = INK;
  const R = 10.5, half = 1.12; // ~128° open fan, 21 px diameter
  const red = '#d63a3f', redD = '#a32633', paper = '#fff3e0';
  const gold = '#f6c453', goldHi = '#ffe9a8', goldD = '#8a5a1e';
  const pt = (ang, r) => [hx + Math.cos(ang) * r, hy + Math.sin(ang) * r];
  // folded grip / handle stub behind the hand
  fb.polyO([hx - ux * 3.6 - nx * 1.2, hy - uy * 3.6 - ny * 1.2, hx + ux * 1.6 - nx * 1.4, hy + uy * 1.6 - ny * 1.4,
            hx + ux * 1.6 + nx * 1.4, hy + uy * 1.6 + ny * 1.4, hx - ux * 3.6 + nx * 1.2, hy - uy * 3.6 + ny * 1.2], goldD, ink);
  fb.thick(hx - ux * 3.2, hy - uy * 3.2, hx + ux * 1.2, hy + uy * 1.2, 1.2, 1.2, gold);
  // leaf sector (paper base) with ink outline
  const r0 = 2.6, r1 = R, N = 10, sect = [];
  for (let i = 0; i <= N; i++) { const q = pt(a - half + 2 * half * i / N, r1); sect.push(q[0], q[1]); }
  for (let i = N; i >= 0; i--) { const q = pt(a - half + 2 * half * i / N, r0); sect.push(q[0], q[1]); }
  fb.polyO(sect, paper, ink);
  // vermilion gores alternating with paper
  const G = 6;
  for (let g = 1; g < G; g += 2) {
    const a0 = a - half + 2 * half * g / G + 0.03, a1 = a - half + 2 * half * (g + 1) / G - 0.03;
    const pts = [];
    for (let i = 0; i <= 3; i++) { const q = pt(a0 + (a1 - a0) * i / 3, r1 - 1.5); pts.push(q[0], q[1]); }
    for (let i = 3; i >= 0; i--) { const q = pt(a0 + (a1 - a0) * i / 3, r0 + 0.6); pts.push(q[0], q[1]); }
    fb.poly(pts, g === 3 ? redD : red);
  }
  // gold outer rim band
  fb.arc(hx, hy, R - 0.7, a - half + 0.04, a + half - 0.04, 1.5, gold, 255);
  fb.arc(hx, hy, R - 0.2, a - half + 0.12, a + half - 0.12, 0.8, goldHi, 220);
  // gold ribs radiating from pivot to rim
  const ribs = 6;
  for (let i = 0; i <= ribs; i++) {
    const an = a - half + 2 * half * i / ribs;
    const q0 = pt(an, r0 - 0.2), q1 = pt(an, R - 0.6);
    fb.thick(q0[0], q0[1], q1[0], q1[1], 1.4, 1.0, gold);
    fb.line(q0[0] - nx * 0.3, q0[1] - ny * 0.3, q1[0] - nx * 0.3, q1[1] - ny * 0.3, goldHi, 170);
  }
  // pivot guard
  fb.diskO(hx, hy, 2.5, gold, ink);
  fb.disk(hx - 0.6, hy - 0.7, 1.1, goldHi);
  fb.diskO(hx, hy, 1.1, red, ink);
  // sakura crest near the outer fan
  const cxp = hx + ux * R * 0.62, cyp = hy + uy * R * 0.62;
  for (let i = 0; i < 5; i++) {
    const an = a + i * Math.PI * 2 / 5 + 0.3;
    fb.diskO(cxp + Math.cos(an) * 2.0, cyp + Math.sin(an) * 2.0, 1.35, i % 2 ? '#f5b0c3' : '#ffd0dc', '#8a1b2c');
  }
  fb.diskO(cxp, cyp, 1.05, gold, ink);
  // ribbon tail from the handle stub
  const tx = hx - ux * 3.4 + nx * 1.2, ty = hy - uy * 3.4 + ny * 1.2;
  fb.thick(tx, ty, tx - ux * 2.8 + nx * 2.2, ty - uy * 2.8 + ny * 2.2 + 1.2, 1.3, 0.7, red);
  // hard swing / cleave: fan-spin ghost arcs
  if (p.bwide > 1.15) {
    fb.arc(hx, hy, R + 1.2, a - half + 0.2, a + half + 0.55, 1.6, gold, 145);
    fb.arc(hx, hy, R - 2.2, a - half - 0.55, a + half - 0.1, 1.2, red, 130);
  }
  return [hx + ux * R, hy + uy * R];
}

// ---------- odachi (great curved blade, ~36 px) ----------
function huOdachi(fb, hx, hy, p, pal) {
  if (p.bld < 0.5) return [hx, hy];
  const a = p.sw * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a), nx = -uy, ny = ux;
  const bw = p.bwide || 1, L = 36, ink = INK;
  const gold = '#f6c453', goldHi = '#ffe9a8', steel = '#dbe7f2', steelEdge = '#6992b0';
  const pt = (t, o) => [hx + ux * t + nx * o, hy + uy * t + ny * o];
  const poly4 = (t0, t1, o0, o1) => [...pt(t0, o0), ...pt(t1, o0), ...pt(t1, o1), ...pt(t0, o1)];
  // long hilt with gold wrap
  fb.polyO(poly4(-9.4, 1.8, -1.65, 1.65), '#2a1424', ink);
  for (let i = 0; i < 4; i++) {
    const t0 = -8.4 + i * 2.3;
    fb.thick(...pt(t0, -1.5), ...pt(t0 + 0.6, 1.5), 1.2, 1.2, i % 2 ? goldHi : gold);
  }
  // pommel + tassel
  fb.diskO(...pt(-9.6, 0), 1.9, gold, ink);
  fb.disk(...pt(-10, -0.4), 0.8, goldHi);
  const tx0 = pt(-10.2, 0.6);
  const tx1 = [tx0[0] - ux * 2.5 - nx * 2.2, tx0[1] - uy * 2.5 - ny * 2.2 + 1.6];
  const tx2 = [tx0[0] - ux * 4.4 - nx * 3.6, tx0[1] - uy * 4.4 - ny * 3.6 + 4.2];
  fb.thick(tx0[0], tx0[1], tx1[0], tx1[1], 1.5, 1.2, '#d63a3f');
  fb.thick(tx1[0], tx1[1], tx2[0], tx2[1], 1.2, 0.6, '#d63a3f');
  fb.diskO(tx0[0], tx0[1], 1.4, gold, ink);
  // wide gold guard (tsuba)
  fb.polyO([...pt(1.4, -5.2), ...pt(3.5, -5.2), ...pt(3.5, 5.2), ...pt(1.4, 5.2)], gold, ink);
  fb.thick(...pt(2.2, -4.1), ...pt(2.2, 4.1), 1.0, 1.0, goldHi);
  // gold habaki collar
  fb.polyO(poly4(3.5, 5.2, -2.3, 2.3), goldHi, ink);
  // heavy curved blade: pale steel, longer/wider than katana
  const seg = 5, top = [], bot = [], curve = 3.6 * (L / 36), halfW = 2.15 * bw;
  for (let i = 0; i <= seg; i++) {
    const s = i / seg, t = 5 + s * L, o = -curve * s * s, w = halfW * (1 - 0.58 * s);
    top.push(...pt(t, o - w)); bot.push(pt(t, o + w));
  }
  bot.reverse();
  const bp = top.slice();
  for (const q of bot) bp.push(q[0], q[1]);
  fb.polyO(bp, steel, ink);
  // lower-edge shade, spine bevel, fuller groove
  fb.thick(...pt(6, 0.9 * bw), ...pt(5 + L * 0.9, -curve * 0.82 + 0.9 * bw), 1.5 * bw, 0.8, steelEdge);
  fb.thick(...pt(6, -1.55 * bw), ...pt(5 + L * 0.93, -curve * 0.88 - 1.35 * bw), 1.3 * bw, 0.6, '#ffffff');
  fb.thick(...pt(8, -0.15), ...pt(5 + L * 0.76, -curve * 0.62 - 0.1), 0.9, 0.5, steelEdge, 230);
  return pt(5 + L, -curve);
}

function huDrawWeapon(fb, hx, hy, p, pal, thief) {
  if (thief) return huShard(fb, hx, hy, p, pal);
  const w = p._weapon | 0;
  if (w === 1) return huTessen(fb, hx, hy, p, pal);
  if (w === 2) return huOdachi(fb, hx, hy, p, pal);
  return huKatana(fb, hx, hy, p, pal);
}

// ---------- arms ----------
function huArm(fb, sx, sy, hx, hy, p, pal, back) {
  const ink = INK;
  const dx = hx - sx, dy = hy - sy, len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
  const midX = (sx + hx) / 2, midY = (sy + hy) / 2;
  // hanging sleeve pouch (behind the arm tube)
  const drop = Math.min(7.0, 3.2 + len * 0.13) * (back ? 0.8 : 1);
  const pouch = [
    sx - nx * 2.4 - ux * 0.5, sy - ny * 2.4 - uy * 0.5,
    midX - nx * 3.4 + ux * 0.6, midY - ny * 3.4 + uy * 0.6,
    hx - nx * 3.8 - ux * 0.6, hy - ny * 3.8 - uy * 0.6 + drop,
    hx - nx * 0.5 - ux * 3.0, hy - ny * 0.5 - uy * 3.0 + drop * 0.72,
    hx + nx * 1.8 - ux * 2.2, hy + ny * 1.8 - uy * 2.2 + drop * 0.1,
    midX + nx * 2.8, midY + ny * 2.8 + 0.6,
    sx + nx * 2.4, sy + ny * 2.4,
  ];
  fb.polyO(pouch, back ? pal.sleeveBack : pal.sleeveShade, ink);
  // fold highlight on pouch
  fb.thick(hx - nx * 2.0 - ux * 1.0, hy - ny * 2.0 - uy * 1.0 + drop * 0.32, hx - nx * 1.1 - ux * 2.1, hy - ny * 1.1 - uy * 2.1 + drop * 0.74, 1.2, 0.9, back ? pal.sleeveBack : pal.sleeve);
  // sleeve tube: shoulder -> wrist (wide furisode)
  fb.limbO(sx, sy, hx, hy, back ? 4.8 : 5.2, back ? 6.6 : 7.3, back ? pal.sleeveBack : pal.sleeve, ink);
  // top highlight strip along sleeve
  fb.thick(sx + nx * 1.3, sy + ny * 1.3, hx + nx * 1.8, hy + ny * 1.8, 1.2, 1.4, back ? pal.sleeveBack : pal.sleeveHi);
  // gold band near wrist
  fb.thick(hx - nx * 2.4 - ux * 2.0, hy - ny * 2.4 - uy * 2.0, hx + nx * 2.4 - ux * 2.0, hy + ny * 2.4 - uy * 2.0, 1.4, 1.4, pal.gold, 255);
  // white cuff at wrist
  fb.thick(hx - nx * 2.5 - ux * 0.9, hy - ny * 2.5 - uy * 0.9, hx + nx * 2.5 - ux * 0.9, hy + ny * 2.5 - uy * 0.9, 2.5, 2.5, pal.collar1);
  fb.line(hx - nx * 2.5 - ux * 0.9, hy - ny * 2.5 - uy * 0.9 - 1.3, hx + nx * 2.5 - ux * 0.9, hy + ny * 2.5 - uy * 0.9 - 1.3, ink);
  fb.thick(hx - nx * 1.9 - ux * 0.7, hy - ny * 1.9 - uy * 0.7, hx + nx * 0.3 - ux * 0.7, hy + ny * 0.3 - uy * 0.7, 0.9, 0.9, pal.collar2);
}

function huHand(fb, hx, hy, pal, r) {
  fb.diskO(hx, hy, r || 2.35, pal.skin1, INK);
  fb.disk(hx - 0.6, hy - 0.7, (r || 2.35) * 0.5, pal.skin2);
}

// ---------- smear ----------
// The engine now draws the canonical SLASH_ARC at true hit range/arc, so the
// rig's baked smear is only a short body-level ribbon/wedge near the blade
// (<= ~18 px total reach, non-dominant). It no longer competes with the VFX arc.
function huSmear(fb, p, pal, cx, cy) {
  if (!p.smear) return;
  const wpn = p._weapon || 0;
  const a0 = p.sa0 * Math.PI / 180, a1 = p.sa1 * Math.PI / 180;
  let R, W, span, cCore, cMid, cOut;
  if (wpn === 1) {
    // tessen: wider, shorter fan-shaped crescent in paper/pink/gold
    R = Math.min(14, (p.smrR || 34) * 0.40);
    W = Math.min(7.4, Math.max(4.4, (p.smrW || 9) * 0.62));
    span = Math.min(Math.abs(a1 - a0), 1.65);
    cCore = '#ffffff'; cMid = '#ffe3ea'; cOut = '#f6c453';
  } else if (wpn === 2) {
    // odachi: longer, heavier cool-steel arc (still body-level, <= 21 px radius)
    R = Math.min(21, (p.smrR || 34) * 0.585);
    W = Math.min(6.4, Math.max(3.4, (p.smrW || 9) * 0.56));
    span = Math.min(Math.abs(a1 - a0), 1.32);
    cCore = '#ffffff'; cMid = pal.blade1 || '#b4d3e6'; cOut = pal.blade0 || '#6992b0';
  } else {
    // katana: unchanged short ribbon
    R = Math.min(15.5, (p.smrR || 34) * 0.45);
    W = Math.min(4.6, Math.max(2.4, (p.smrW || 9) * 0.42));
    span = Math.min(Math.abs(a1 - a0), 1.2);
    cCore = pal.slashCore; cMid = pal.slashMid; cOut = pal.slashOut;
  }
  const dir = a1 >= a0 ? 1 : -1;
  const b0 = a1 - dir * span;
  fb.crescent(cx, cy, R, R - W * 1.9, b0, a1, cCore, cMid, cOut);
  if (wpn === 1) {
    // gold rib echo arc inside the fan smear
    fb.crescent(cx, cy, R - W * 0.85, R - W * 1.65, a1 - dir * span * 0.82, a1, '#ffe9a8', '#f6c453', '#c98a2e');
  } else if (wpn === 2 && p.bwide > 1.15) {
    // heavier follow-through silhouette for heavy / cleave
    fb.crescent(cx, cy, R - W * 0.65, R - W * 1.85, a1 - dir * span * 0.84, a1, cCore, cMid, cOut);
  }
  if (p.smr2) {
    const a1b = (p.sb1 || 0) * Math.PI / 180;
    const b0b = a1b - dir * span;
    fb.crescent(cx, cy, R * 0.82, R * 0.82 - W * 1.5, b0b, a1b, cCore, cMid, cOut);
  }
  // a couple of small droplets just past the leading edge
  const maxRR = wpn === 2 ? 21.5 : wpn === 1 ? 17.0 : 17.6;
  for (let i = 0; i < 2; i++) {
    const ang = a1 - dir * (0.10 + i * 0.12), rr = Math.min(R + 0.2 + i * 0.7, maxRR);
    fb.disk(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr, 1.0 - i * 0.28, i ? cMid : cCore, 200);
  }
}

function huPetalFx(fb, p, pal, cx, baseY) {
  const d = p.dissolve || 0;
  if (d <= 0.02) return;
  const inkF = p.form ? 1 : 0;
  for (let i = 0; i < 22; i++) {
    let n = Math.imul(i * 2654435761 + 12345, 2246822519) >>> 0; n = (n ^ (n >>> 15)) >>> 0;
    const r1 = (n & 1023) / 1023, r2 = ((n >>> 10) & 1023) / 1023, r3 = ((n >>> 20) & 1023) / 1023;
    const ang = r1 * Math.PI * 2, rad = 4 + r2 * 13;
    const sx = cx + Math.cos(ang) * rad + Math.sin(d * 7 + i) * 3;
    const sy = baseY - 6 - r3 * 24 - d * (16 + r2 * 26);
    const a = d > 0.86 && r1 < (d - 0.86) / 0.14 ? 0 : 1;
    if (!a) continue;
    const s = 1.1 + r3 * 1.5;
    if (inkF) {
      fb.poly([sx, sy - s * 1.4, sx + s, sy, sx, sy + s * 1.3, sx - s, sy], pal.mote, 235);
      fb.disk(sx, sy - 0.2, s * 0.45, P.white);
    } else {
      fb.ell(sx, sy, s * 1.2, s * 0.85, i % 3 ? pal.mote : pal.moteCore, 245);
      fb.ell(sx - s * 0.3, sy - s * 0.25, s * 0.45, s * 0.35, pal.moteCore, 255);
    }
  }
}

// ===========================================================================
// SIDE VIEW ASSEMBLY (turn: 0 pure side, +1 front-side, -1 back-side)
// ===========================================================================
function huSide(fb, p, view, cfg) {
  const pal = cfg.pal, ink = INK;
  const turn = view === 3 ? 1 : view === 4 ? -1 : 0;
  const wide = 1 + 0.15 * Math.abs(turn);
  const ox = p.x, lift = p.lift;
  const hipX = ox + p.hipX, hipY = -24 + p.crouch + lift;
  const chestX = hipX + p.lean, chestY = hipY - 18 + p.chestUp;
  const shX = chestX + 1.6 * wide, shY = chestY + 4.6;
  const shBX = chestX - 2.4 * wide, shBY = chestY + 4.8;
  const headX = chestX + 1.0 + p.headX + turn * 0.8, headY = chestY - 6.9 + p.headY;
  const ffX = ox + 4 + p.flx, ffG = lift + p.fly;
  const bfX = ox - 5.5 + p.blx, bfG = lift + p.bly;
  const flut = p._fi * 0.9 + (p._view || 0);

  // ---- shadow ----
  const shR = Math.max(9, 14.5 - Math.max(0, -lift) * 0.25) * cfg.shadowW;
  fb.ell(ox * 0.5, 1.6, shR, 4.0, C('#04060d'), 130);
  fb.ell(ox * 0.5, 1.6, shR * 0.62, 2.4, C('#04060d'), 105);

  // elite halo ring (behind head)
  if (cfg.elite) {
    const hlx = chestX + 1, hly = chestY - 8.5;
    fb.ell(hlx, hly, 15, 15, C(pal.gold), 36);
    fb.arc(hlx, hly, 14.5, -2.7, -0.5, 2.2, pal.goldHi, 225);
    fb.arc(hlx, hly, 14.5, 0.55, 2.5, 1.8, pal.gold, 190);
    fb.glint(hlx + 10, hly - 11, 2.6, P.white, pal.goldHi);
    fb.glint(hlx - 12, hly - 7, 2.0, P.white, pal.goldHi);
  }
  // ---- ponytail (behind everything) ----
  const tieX = headX - 3.5, tieY = headY - 4.7;
  const tipX = tieX + p.hairX * 1.08, tipY = tieY + p.hairY + 12;
  const midX = tieX + (tipX - tieX) * 0.36 - 1.6, midY = tieY + (tipY - tieY) * 0.34 - 1.2;
  // tie ribbons (vermilion / teal)
  {
    const rp = new Float32Array(10), rw = [1.0, 1.5, 1.2, 0.8, 0.3];
    huPts(tieX, tieY, tieX + p.hairX * 0.32 - 2.5, tieY + Math.min(11, p.hairY * 0.4 + 5) + 1.5 * Math.sin(flut * 1.3), tieX + p.hairX * 0.62 - 4, tieY + Math.min(15, p.hairY * 0.72 + 7) - 1.5 * Math.sin(flut * 1.3 + 1), rw, rp, 0);
    huRibbon(fb, rp, rw, pal.ribbon, ink, pal.ribbon0, -1, null, 1);
  }
  const hp = new Float32Array(24), hw = [2.4, 3.4, 3.8, 3.4, 2.4, 0.9];
  const upX = tieX + Math.min(-3.5, p.hairX * 0.25), upY = tieY - (p.hairY > 4 ? 3.6 : 1.2);
  huPts4(tieX, tieY, upX, upY, midX + 1.5, midY - 1.5, tipX, tipY, hw, hp, 0);
  huRibbon(fb, hp, hw, pal.hair1, ink, pal.hair0, -1, pal.hairHi, 1, 0.06, 0.38);
  // second strand (lighter, shorter, offset)
  const hp2 = new Float32Array(16), hw2 = [1.1, 1.8, 1.5, 0.5];
  huPts4(tieX - 0.4, tieY + 1.2, upX - 0.5, upY + 2.2, midX + 3.4, midY + 3.6, tieX + p.hairX * 0.82 - 3.0, tieY + p.hairY * 0.9 + 12.0, hw2, hp2, 0);
  huRibbon(fb, hp2, hw2, pal.hair2, ink, pal.hair0, 1, pal.hairHi, 1, 0.25, 0.7);

  // ---- off arm (behind torso) ----
  const bhx = shBX + p.bhx, bhy = shBY + p.bhy;
  const offFront = p.offFront > 0.5;
  if (!offFront) huArm(fb, shBX, shBY, bhx, bhy, p, pal, true);

  // ---- haori back tail + obi ribbon tails ----
  const cx0 = p.capeX, cy0 = p.capeY;
  const wave = Math.sin(flut * 1.9) * 1.3;
  const tail = [hipX - 3.0 * wide, hipY - 3.0, hipX - 5.2 + cx0 * 0.45, hipY + 4.0 + cy0 * 0.3, hipX - 3.4 + cx0, hipY + 12.5 + cy0 + wave * 0.6, hipX - 10.0 + cx0 + wave, hipY + 10.5 + cy0, hipX - 8.8 * wide, hipY + 1.0];
  fb.polyO(tail, pal.haori1, ink);
  fb.poly([hipX - 8.8 * wide, hipY + 1.0, hipX - 10.0 + cx0 + wave, hipY + 10.5 + cy0, hipX - 7.4 + cx0 + 0.4, hipY + 10.2 + cy0, hipX - 6.2, hipY + 1.6], pal.haori0);
  fb.poly([hipX - 3.4 + cx0, hipY + 12.5 + cy0 + wave * 0.6, hipX - 10.0 + cx0 + wave, hipY + 10.5 + cy0, hipX - 9.2 + cx0 + wave, hipY + 8.6 + cy0, hipX - 4.4 + cx0, hipY + 10.4 + cy0], pal.collar1);
  // gold hem accent on the tail
  fb.thick(hipX - 4.2 + cx0, hipY + 10.6 + cy0, hipX - 8.6 + cx0 + wave * 0.6, hipY + 9.6 + cy0, 1.2, 1.2, pal.gold);
  // obi ribbon tails
  const rp = new Float32Array(15), rw = [1.3, 1.7, 1.4, 1.0, 0.5];
  huPts(hipX - 4.2, hipY - 1.4, hipX - 7 + p.ribX * 0.6, hipY + 4.5 + wave, hipX - 5.6 + p.ribX, hipY + 10.5 + p.ribY + wave, rw, rp, 0);
  huRibbon(fb, rp, rw, pal.ribbon, ink, pal.ribbon0, -1, null, 1);
  const rp2 = new Float32Array(15), rw2 = [1.0, 1.3, 1.0, 0.7, 0.4];
  huPts(hipX - 4.6, hipY - 1.4, hipX - 9.2 + p.ribX * 0.8, hipY + 4.0 - wave, hipX - 8.6 + p.ribX * 1.15, hipY + 9.0 + p.ribY - wave, rw2, rp2, 0);
  huRibbon(fb, rp2, rw2, pal.ribbon0, ink, null, 1, pal.ribbon, 1);

  // ---- legs (back leg, then front leg) ----
  huLegSide(fb, hipX - 0.4, hipY + 0.5, bfX, bfG, pal, false, p);
  huLegSide(fb, hipX + 1.0, hipY + 0.5, ffX, ffG, pal, true, p);

  // ---- torso ----
  const w = wide;
  const torso = [
    hipX - 4.9 * w, hipY - 1.0, chestX - 6.3 * w, chestY + 5.6, chestX - 4.8 * w, chestY - 0.6,
    chestX + 1.4 * w, chestY - 2.1, chestX + 5.6 * w, chestY + 0.4, chestX + 6.4 * w, chestY + 6.0, hipX + 4.9 * w, hipY - 1.0,
  ];
  fb.polyO(torso, pal.haori1, ink);
  // back shade
  fb.poly([hipX - 4.9 * w, hipY - 1.0, chestX - 6.3 * w, chestY + 5.6, chestX - 4.8 * w, chestY - 0.6, chestX - 1.6 * w, chestY + 2.6, hipX - 1.4 * w, hipY - 1.0], pal.haori0);
  // front chest highlight
  fb.poly([chestX + 3.2 * w, chestY + 0.6, chestX + 5.6 * w, chestY + 1.2, chestX + 6.2 * w, chestY + 5.2, chestX + 4.0 * w, chestY + 7.0, chestX + 2.4 * w, chestY + 3.0], pal.haori2);
  fb.poly([chestX + 3.4 * w, chestY + 1.0, chestX + 4.8 * w, chestY + 1.4, chestX + 4.5 * w, chestY + 5.4, chestX + 3.4 * w, chestY + 4.8], pal.haoriHi);
  // white inner collar (V opening)
  const col = [chestX + 2.2 * w, chestY - 1.8, chestX + 5.8 * w, chestY + 1.2, chestX + 6.0 * w, chestY + 7.0, chestX + 3.0 * w, chestY + 8.4, chestX + 1.2 * w, chestY + 2.4];
  fb.polyO(col, pal.collar1, ink);
  fb.poly([chestX + 2.0 * w, chestY - 1.4, chestX + 3.1 * w, chestY - 1.2, chestX + 3.1 * w, chestY + 5.2, chestX + 1.9 * w, chestY + 3.2], pal.collar2);
  fb.poly([chestX + 4.7 * w, chestY + 2.2, chestX + 5.7 * w, chestY + 1.8, chestX + 5.9 * w, chestY + 6.2, chestX + 4.9 * w, chestY + 7.0], pal.collar0);
  // gold trim along front edge + collar
  fb.thick(chestX + 6.1 * w, chestY + 4.8, hipX + 4.7 * w, hipY - 1.2, 1.5, 1.5, pal.gold);
  fb.thick(chestX + 3.9 * w, chestY + 1.2, chestX + 5.8 * w, chestY + 1.8, 1.3, 1.3, pal.gold);
  // obi sash
  const obi = [hipX - 5.1 * w, hipY - 4.6, hipX + 5.1 * w, hipY - 4.6, hipX + 5.1 * w, hipY - 1.0, hipX - 5.1 * w, hipY - 1.0];
  fb.polyO(obi, pal.obi, ink);
  fb.rect(hipX - 4.4 * w, hipY - 4.3, hipX + 4.4 * w, hipY - 3.3, pal.obiHi);
  fb.rect(hipX - 4.6 * w, hipY - 2.0, hipX + 4.6 * w, hipY - 1.4, pal.obi0);
  fb.diskO(hipX - 3.8 * w, hipY - 2.8, 1.6, pal.obiHi, ink);

  // ---- head ----
  huHeadSide(fb, p, headX, headY, chestX, chestY, turn, pal, cfg);

  // ---- weapon arm ----
  const ahx = shX + p.ahx, ahy = shY + p.ahy;
  huArm(fb, shX, shY, ahx, ahy, p, pal, false);
  if (offFront) huArm(fb, shBX, shBY, bhx, bhy, p, pal, false);

  // ---- weapon ----
  let tip = [ahx, ahy];
  tip = huDrawWeapon(fb, ahx, ahy, p, pal, cfg.thief);
  huHand(fb, ahx, ahy, pal, 2.5);
  if (offFront) huHand(fb, bhx, bhy, pal, 2.3);
  if (p.castFx > 0.05) { fb.glint(bhx + 2, bhy - 1, 3 + 3 * p.castFx, P.white, pal.mote); fb.disk(bhx + 1, bhy, 2.6 * p.castFx, pal.mote, 150); }

  // ---- smear ----
  if (p.smear) huSmear(fb, p, pal, chestX + (p.smrX || 3), chestY + 6 + (p.smrY || 0));

  // ---- fx ----
  huFx(fb, p, pal, tip, ahx, ahy, chestX, chestY, ox, lift, cfg);
}

// hakama leg + foot in side view.  groundY = floor y for the foot (0 = on floor)
function huLegSide(fb, hx, hy, fx, groundY, pal, front, p) {
  const ink = INK;
  const ay = groundY - 3.4; // ankle centre
  const lifted = -groundY > 1.5;
  const kx = (hx + fx) / 2 + (front ? 1.7 : 1.0) + (lifted ? 1.6 : 0), ky = (hy + ay) / 2 + (lifted ? -0.8 : 0);
  const wT = 4.4, wK = 4.9, wH = 5.6;
  const leg = [
    hx - wT, hy - 1.2, hx + wT, hy - 1.2,
    kx + wK * 0.72, ky - 1.0, kx + wK * 0.86, ky + 3.0,
    fx + wH * 0.98, ay + 2.6, fx + wH * 0.86, ay + 3.6,
    fx - wH * 0.86, ay + 3.6, fx - wH * 0.98, ay + 1.6,
    kx - wK * 0.8, ky + 2.4, kx - wK * 0.7, ky - 1.2,
  ];
  fb.polyO(leg, front ? pal.hakama1 : pal.hakama0, ink);
  // back shade
  fb.poly([hx - wT, hy - 1.2, kx - wK * 0.7, ky - 1.2, kx - wK * 0.8, ky + 2.4, fx - wH * 0.98, ay + 1.6, fx - wH * 0.86, ay + 3.6, fx - wH * 0.4, ay + 3.6, fx - wH * 0.42, ay + 1.0, kx - wK * 0.25, ky + 1.6, hx - wT * 0.3, hy - 1.2], pal.hakama0);
  // pleat highlight stripes
  fb.thick(hx + 0.6, hy + 0.5, (kx + fx) / 2 + 1.0, ay + 1.2, 1.3, 1.9, front ? pal.hakama2 : pal.hakama1);
  fb.thick(kx + 2.4, ky + 0.5, fx + 2.8, ay + 2.3, 1.0, 1.2, front ? (pal.hakama3 || pal.hakama2) : pal.hakama1);
  // hakama hem band (gold in sakura, teal in ink)
  fb.thick(fx - wH * 0.84, ay + 2.9, fx + wH * 0.86, ay + 2.9, 1.3, 1.3, pal.hem || pal.gold);
  // foot: tabi + sandal
  const gy = groundY;
  fb.ellO(fx + 1.0, gy - 2.1, 3.8, 2.3, pal.tabi, ink);
  fb.ell(fx + 1.6, gy - 1.5, 2.7, 1.1, pal.tabi0);
  // sole
  fb.thick(fx - 2.4, gy - 0.4, fx + 4.8, gy - 0.4, 1.5, 1.5, pal.sole);
  // sandal strap (vermilion)
  fb.thick(fx - 1.2, gy - 3.3, fx + 0.9, gy - 1.2, 1.2, 1.2, pal.strap);
  fb.thick(fx + 0.9, gy - 1.2, fx + 3.5, gy - 3.1, 1.2, 1.2, pal.strap);
}

function huHeadSide(fb, p, headX, headY, chestX, chestY, turn, pal, cfg) {
  const ink = INK;
  // neck
  fb.polyO([chestX + 0.4, chestY - 2.8, chestX + 3.4, chestY - 2.8, chestX + 3.6, chestY + 1.2, chestX + 0.2, chestY + 1.2], pal.skin0, ink);
  // back hair mass
  fb.ellO(headX - 1.6, headY - 1.0, 6.0, 5.9, pal.hair1, ink);
  fb.ell(headX - 3.6, headY + 0.6, 3.4, 4.2, pal.hair0);
  // lower back hair wisps (behind jaw)
  fb.poly([headX - 6.2, headY + 0.6, headX - 5.8, headY + 5.6, headX - 3.8, headY + 3.6, headX - 2.6, headY + 5.4, headX - 1.2, headY + 2.2, headX - 4.2, headY + 1.0], pal.hair1);
  fb.line(headX - 6.0, headY + 1.0, headX - 5.8, headY + 5.5, ink);
  fb.line(headX - 5.8, headY + 5.6, headX - 3.8, headY + 3.7, ink);
  fb.line(headX - 2.6, headY + 5.4, headX - 1.3, headY + 2.6, ink);
  // face
  const fx = headX + 0.9, fy = headY + 0.5;
  fb.ellO(fx, fy, 5.2, 5.15, pal.skin1, ink);
  // jaw shade + cheek
  fb.ell(fx - 1.6, fy + 2.9, 3.4, 2.0, pal.skin0);
  fb.ell(fx - 0.2, fy + 3.7, 3.0, 1.3, pal.skin1);
  fb.ell(fx + 1.6, fy - 1.4, 2.2, 1.7, pal.skin2);
  // blush
  if (p.face !== 2 && !cfg.thief) fb.ell(fx + 1.4, fy + 2.5, 1.6, 0.9, C("#ff8f9a"), 95);
  // eye
  const ex = fx + 2.6, ey = fy + 0.3;
  const blink = p.blink > 0.5 || p.face === 2 || cfg.closedEyes;
  if (blink) {
    if (p.face === 2) { fb.line(ex - 1.7, ey - 1.3, ex + 0.4, ey, ink); fb.line(ex + 0.4, ey, ex - 1.7, ey + 1.2, ink); }
    else { fb.thick(ex - 2.0, ey + 0.2, ex + 1.5, ey + 0.2, 1.3, 1.3, pal.lash); fb.line(ex + 1.5, ey + 0.2, ex + 2.5, ey - 0.6, ink); }
  } else if (cfg.thief && !cfg.showFace) {
    // glowing slit eye
    fb.thick(ex - 1.4, ey + 0.1, ex + 2.3, ey - 0.8, 1.6, 2.1, pal.eyeGlow);
    fb.thick(ex - 0.4, ey - 0.2, ex + 1.8, ey - 0.7, 0.9, 0.9, pal.eyeCore);
  } else {
    // sclera + iris
    fb.rect(ex - 1.8, ey - 1.7, ex + 2.2, ey + 2.0, pal.eyeWhite);
    fb.rect(ex - 0.7, ey - 1.9, ex + 2.1, ey + 2.1, pal.iris);
    fb.rect(ex - 0.1, ey - 0.4, ex + 1.6, ey + 1.3, pal.pupil);
    fb.rect(ex + 0.6, ey + 0.7, ex + 1.6, ey + 1.7, pal.irisHi);
    fb.rect(ex - 0.3, ey - 1.5, ex + 0.8, ey - 0.4, P.white);
    // upper lash
    fb.thick(ex - 2.5, ey - 1.8, ex + 2.7, ey - 2.1, 1.6, 1.4, pal.lash);
    fb.line(ex - 2.6, ey - 1.6, ex - 3.6, ey - 2.4, pal.lash);
    fb.line(ex + 2.7, ey - 2.1, ex + 3.3, ey - 2.8, pal.lash);
    // lower lash hint
    fb.line(ex - 0.2, ey + 2.2, ex + 1.8, ey + 2.05, pal.lash, 160);
  }
  // brow
  const bAng = p.face === 1 ? 1.2 : p.face === 2 ? -0.6 : 0.25;
  fb.thick(fx + 0.9, fy - 3.5 - bAng * 0.4, fx + 4.2, fy - 3.2 + bAng, 1.1, 0.9, pal.brow);
  // mouth
  if (p.face === 1 || p.face === 3) {
    fb.rect(fx + 2.8, fy + 2.8, fx + 4.8, fy + 4.3, pal.mouthIn);
    fb.rect(fx + 3.1, fy + 3.5, fx + 4.4, fy + 4.2, pal.tongue);
  } else if (p.face === 2) {
    fb.ell(fx + 3.9, fy + 3.6, 1.0, 1.2, pal.mouthIn);
  } else {
    fb.thick(fx + 2.8, fy + 3.3, fx + 4.3, fy + 3.2, 1.0, 1.0, pal.mouth);
  }
  // second eye sliver for front-side turn
  if (turn > 0 && !cfg.showFace) {
    const ex2 = fx - 1.9, ey2 = fy + 0.4;
    fb.rect(ex2 - 0.7, ey2 - 1.3, ex2 + 0.8, ey2 + 1.8, pal.iris);
    fb.rect(ex2 - 0.4, ey2 - 0.6, ex2 + 0.6, ey2 + 0.6, pal.pupil);
    fb.rect(ex2 - 0.8, ey2 - 1.2, ex2 - 0.1, ey2 - 0.5, P.white);
    fb.thick(ex2 - 1.4, ey2 - 1.6, ex2 + 1.4, ey2 - 1.5, 1.3, 1.3, pal.lash);
  }
  // ---- hair front: top + bangs ----
  const backTurn = turn < 0;
  const cap = [
    headX - 5.0, headY + 0.4, headX - 6.2, headY - 2.0, headX - 5.0, headY - 5.4, headX - 1.6, headY - 6.9,
    headX + 2.4, headY - 6.7, headX + 4.9, headY - 4.6, headX + 5.3, headY - 2.6,
  ];
  fb.polyO(cap, pal.hair2, ink);
  // bangs: pointed strands above the eye
  const bangs = [
    headX + 5.4, headY - 2.8, headX + 5.5, headY - 0.9, headX + 4.4, headY - 2.5, headX + 3.5, headY - 0.7,
    headX + 2.3, headY - 2.6, headX + 1.2, headY - 0.6, headX + 0.1, headY - 2.9, headX - 1.3, headY - 0.4,
    headX - 2.6, headY - 2.4, headX - 3.2, headY - 0.6, headX - 4.4, headY - 2.6, headX - 4.2, headY - 4.6, headX - 1.6, headY - 6.0, headX + 2.6, headY - 5.9, headX + 4.4, headY - 4.4,
  ];
  fb.polyO(bangs, pal.hair2, ink);
  // bang shadows
  fb.poly([headX + 2.3, headY - 2.6, headX + 3.5, headY - 0.7, headX + 4.1, headY - 2.4, headX + 3.4, headY - 3.3], pal.hair0);
  fb.poly([headX + 0.1, headY - 2.9, headX + 1.2, headY - 0.6, headX + 1.6, headY - 2.8], pal.hair0);
  fb.poly([headX - 4.4, headY - 2.6, headX - 3.2, headY - 0.6, headX - 2.6, headY - 2.4, headX - 3.4, headY - 3.6], pal.hair0);
  // hair shine
  fb.thick(headX - 1.6, headY - 5.3, headX + 2.6, headY - 5.0, 1.5, 1.7, pal.hairHi);
  fb.thick(headX - 4.2, headY - 3.4, headX - 3.0, headY - 5.0, 1.1, 1.1, pal.hair1);
  if (backTurn) {
    // 3/4 back: hair sweeps across the cheek
    fb.polyO([headX - 0.8, headY - 4.4, headX + 2.6, headY - 4.8, headX + 2.2, headY - 2.0, headX + 0.4, headY + 1.8, headX - 1.8, headY + 4.6, headX - 3.2, headY + 1.6], pal.hair1, ink);
    fb.ell(headX - 2.2, headY + 0.6, 3.3, 3.8, pal.hair0);
    fb.thick(headX + 0.4, headY - 3.6, headX + 1.0, headY - 1.0, 1.3, 0.9, pal.hairHi);
  }
  // side lock (front of ear, flows over chest)
  const lk = new Float32Array(18), lw = [1.5, 2.0, 1.9, 1.6, 1.1, 0.5];
  const lx0 = headX - 0.4 + (backTurn ? -1.2 : 0), ly0 = headY + 0.4;
  huPts(lx0, ly0, lx0 + p.lockX * 0.5 - 1.0, ly0 + p.lockY * 0.55, lx0 + p.lockX, ly0 + p.lockY, lw, lk, 0);
  huRibbon(fb, lk, lw, pal.hair2, ink, pal.hair0, -1, pal.hairHi, 1, 0, 0.4);
  // hair tie + ornament at ponytail base
  if (!cfg.noTie) {
    fb.ellO(headX - 3.7, headY - 4.7, 2.3, 2.0, pal.gold, ink);
    fb.ell(headX - 4.1, headY - 5.2, 1.0, 0.8, pal.goldHi);
    if (cfg.orn === 'petal') {
      fb.diskO(headX - 4.4, headY - 7.4, 1.8, P.petal1, ink);
      fb.diskO(headX - 2.6, headY - 8.0, 1.6, P.petal2, ink);
      fb.diskO(headX - 3.7, headY - 6.7, 1.1, pal.goldHi, ink);
    } else if (cfg.orn === 'fox') {
      fb.polyO([headX - 5.2, headY - 6.4, headX - 3.7, headY - 9.2, headX - 2.4, headY - 6.6, headX - 3.7, headY - 5.8], pal.orn, ink);
      fb.poly([headX - 4.2, headY - 6.8, headX - 3.7, headY - 8.2, headX - 3.2, headY - 6.8], pal.ornHi);
    } else {
      fb.polyO([headX - 5.4, headY - 6.6, headX - 4.2, headY - 9.4, headX - 3.3, headY - 7.6, headX - 2.3, headY - 8.4, headX - 3.0, headY - 6.2], pal.orn, ink);
    }
  }
}


// fx drawn on top of the humanoid
function huFx(fb, p, pal, tip, ahx, ahy, chestX, chestY, ox, lift, cfg) {
  const ink = INK;
  if (p.glint > 0.05) {
    const g = p.glint;
    fb.glint(tip[0] + 1, tip[1] - 1, 4 + g * 5, P.white, pal.goldHi);
    fb.glint(tip[0] + 1, tip[1] - 1, 2 + g * 3, P.white, P.white);
  }
  if (p.glow > 0.05) {
    const g = p.glow;
    const gi = p._fi || 0;
    // aura ring behind? draw small orbiting foxfire/ink motes around blade & body
    for (let i = 0; i < 7; i++) {
      const ph = i * 0.897 + gi * 0.21;
      const ang = ph * 2.2, rad = 13 + (i % 3) * 4 + g * 5;
      const gx = chestX + Math.cos(ang) * rad * 0.8 + 3, gy = chestY + 6 + Math.sin(ang) * rad * 0.55 - g * 5;
      const s = 1.2 + ((i + gi) % 3) * 0.5 + g * 0.9;
      fb.poly([gx, gy - s * 1.7, gx + s * 0.9, gy, gx, gy + s * 1.4, gx - s * 0.9, gy], pal.mote, 235);
      fb.disk(gx, gy - 0.2, s * 0.45, pal.moteCore, 255);
      fb.disk(gx, gy, s * 1.6, pal.mote, 50);
    }
    // blade glint in charge
    if (g > 0.6) fb.glint(tip[0], tip[1], 2 + g * 3, P.white, pal.moteCore);
  }
  if (p.guardFx > 0.05) {
    // parry / counter ward: faceted diamond rune in front
    const g = p.guardFx;
    const cx = chestX + 13, cy = chestY + 1;
    const ang = (p._fi || 0) * 0.3;
    for (let i = 0; i < 4; i++) {
      const a = ang + i * Math.PI / 2;
      fb.glint(cx + Math.cos(a) * 7 * g, cy + Math.sin(a) * 10 * g, 2.5, pal.slashCore, pal.goldHi);
    }
    fb.arc(cx, cy, 10 * g, 0, Math.PI * 2, 1.8, pal.guardCol, 170);
  }
}

// ===========================================================================
// FRONT VIEW ASSEMBLY (facing camera)
// ===========================================================================
function huFront(fb, p, cfg) {
  const pal = cfg.pal, ink = INK;
  const cx = p.x + p.hipX * 0.4, lift = p.lift;
  const hipY = -22 + p.crouch + lift, hipX = cx;
  const chestX = cx + p.lean * 0.55, chestY = hipY - 17 + p.chestUp;
  const headX = chestX + p.headX * 0.7, headY = chestY - 6.3 + p.headY;
  const shRX = chestX + 6.0, shRY = chestY + 4.2, shLX = chestX - 6.0, shLY = chestY + 4.2;
  const frX = cx + 4.4 + p.flx * 0.52, frG = lift + p.fly;
  const flX = cx - 4.4 + p.blx * 0.52, flG = lift + p.bly;
  const flut = (p._fi || 0) * 0.9;

  // shadow
  fb.ell(cx, 1.2, 15 * cfg.shadowW, 4.0, C('#04060d'), 120);
  fb.ell(cx, 1.2, 9.5 * cfg.shadowW, 2.4, C('#04060d'), 90);
  if (cfg.elite) {
    const hlx = chestX, hly = chestY - 8.5;
    fb.ell(hlx, hly, 15, 15, C(pal.gold), 36);
    fb.arc(hlx, hly, 14.5, -2.7, -0.5, 2.2, pal.goldHi, 225);
    fb.arc(hlx, hly, 14.5, 0.55, 2.5, 1.8, pal.gold, 190);
    fb.glint(hlx + 10, hly - 11, 2.6, P.white, pal.goldHi);
    fb.glint(hlx - 12, hly - 7, 2.0, P.white, pal.goldHi);
  }

  // ponytail flowing to the side (behind)
  const tieX = headX + 4.3, tieY = headY - 3.6;
  const hX = p.hairX, hY = p.hairY;
  const tipX = tieX + 8 + hX * 0.85, tipY = tieY + 6 + hY * 0.8;
  const hp = new Float32Array(30), hw = [2.4, 3.2, 3.4, 3.0, 2.2, 1.2, 0.5];
  huPts(tieX, tieY, tieX + 9 + hX * 0.35, tieY + hY * 0.35 + 3.5, tipX, tipY, hw, hp, 0);
  huRibbon(fb, hp, hw, pal.hair1, ink, pal.hair0, -1, pal.hairHi, 1);
  // extra strands on the left for volume
  const hp2 = new Float32Array(20), hw2 = [1.8, 2.4, 2.0, 1.2, 0.5];
  huPts(headX - 5.2, headY + 0.6, headX - 9 + hX * 0.3, headY + 4.2 + Math.sin(flut) * 0.8, headX - 8.2 + hX * 0.6, headY + 11 + hY * 0.7, hw2, hp2, 0);
  huRibbon(fb, hp2, hw2, pal.hair1, ink, pal.hair0, -1, pal.hairHi, 1);

  // legs
  huLegFront(fb, hipX + 3.0, hipY + 0.5, frX, frG, pal, true);
  huLegFront(fb, hipX - 3.0, hipY + 0.5, flX, flG, pal, false);

  // back arms are just at the sides (no behind-arm in front view)
  const ahx = shRX + p.ahx, ahy = shRY + p.ahy;
  const bhx = shLX + p.bhx, bhy = shLY + p.bhy;

  // torso (front): haori panels with white inner robe
  const torso = [
    hipX - 4.8, hipY - 1.2, chestX - 6.6, chestY + 5.4, chestX - 5.0, chestY - 0.4, chestX - 1.6, chestY - 1.8,
    chestX + 1.6, chestY - 1.8, chestX + 5.0, chestY - 0.4, chestX + 6.6, chestY + 5.4, hipX + 4.8, hipY - 1.2,
  ];
  fb.polyO(torso, pal.haori1, ink);
  // inner white robe
  const robe = [chestX - 3.2, chestY - 1.6, chestX + 3.2, chestY - 1.6, chestX + 3.8, chestY + 6, chestX + 2.6, hipY - 2.0, chestX - 2.6, hipY - 2.0, chestX - 3.8, chestY + 6];
  fb.poly(robe, pal.collar1);
  // collar V lines
  fb.thick(chestX - 3.4, chestY - 1.2, chestX + 0.4, chestY + 6.4, 1.5, 1.3, pal.collar2);
  fb.thick(chestX + 3.4, chestY - 1.2, chestX - 0.4, chestY + 6.4, 1.5, 1.3, pal.collar2);
  fb.thick(chestX + 0.4, chestY + 6.6, chestX + 0.2, hipY - 2.0, 1.2, 1.2, pal.collar0);
  // haori panel highlights + shades
  fb.poly([chestX - 6.0, chestY + 5.0, chestX - 4.8, chestY - 0.2, chestX - 3.6, chestY + 4.4, hipX - 4.2, hipY - 1.2, hipX - 4.8, hipY - 1.2], pal.haori0);
  fb.poly([chestX + 3.9, chestY + 5.6, chestX + 5.0, chestY + 0.0, chestX + 5.7, chestY + 2.4, chestX + 4.6, chestY + 7.0], pal.haori2);
  fb.thick(chestX + 3.4, chestY + 5.2, hipX + 3.7, hipY - 1.8, 1.4, 1.4, pal.gold);
  fb.thick(chestX - 3.4, chestY + 5.2, hipX - 3.7, hipY - 1.8, 1.4, 1.4, pal.gold);
  // obi
  fb.polyO([hipX - 5.0, hipY - 4.6, hipX + 5.0, hipY - 4.6, hipX + 5.0, hipY - 1.0, hipX - 5.0, hipY - 1.0], pal.obi, ink);
  fb.rect(hipX - 4.4, hipY - 4.3, hipX + 4.4, hipY - 3.3, pal.obiHi);
  fb.rect(hipX - 4.4, hipY - 1.9, hipX + 4.4, hipY - 1.4, pal.obi0);
  // bow knot
  fb.polyO([hipX - 0.8, hipY - 2.8, hipX - 4.6, hipY - 5.4, hipX - 5.2, hipY - 2.6, hipX - 3.4, hipY - 1.4], pal.obiHi, ink);
  fb.polyO([hipX + 0.8, hipY - 2.8, hipX + 4.6, hipY - 5.4, hipX + 5.2, hipY - 2.6, hipX + 3.4, hipY - 1.4], pal.obiHi, ink);
  fb.diskO(hipX, hipY - 2.7, 1.6, pal.gold, ink);
  // ribbon tails
  const rp = new Float32Array(15), rw = [1.2, 1.5, 1.2, 0.9, 0.5];
  huPts(hipX - 1.0, hipY - 2.2, hipX - 1.6 + p.ribX * 0.4, hipY + 2.5, hipX - 2.4 + p.ribX * 0.8, hipY + 6.6 + p.ribY, rw, rp, 0);
  huRibbon(fb, rp, rw, pal.ribbon, ink, pal.ribbon0, -1, null, 1);
  const rp2 = new Float32Array(15);
  huPts(hipX + 1.0, hipY - 2.2, hipX + 2.0 + p.ribX * 0.5, hipY + 2.2, hipX + 3.2 + p.ribX * 0.9, hipY + 6.0 + p.ribY, rw, rp2, 0);
  huRibbon(fb, rp2, rw, pal.ribbon0, ink, null, 1, pal.ribbon, 1);

  // head (front)
  huHeadFront(fb, p, headX, headY, chestX, chestY, pal, cfg);

  // arms
  huArm(fb, shLX, shLY, bhx, bhy, p, pal, false);
  huArm(fb, shRX, shRY, ahx, ahy, p, pal, false);
  let tip = [ahx, ahy];
  tip = huDrawWeapon(fb, ahx, ahy, p, pal, cfg.thief);
  huHand(fb, ahx, ahy, pal, 2.5);
  huHand(fb, bhx, bhy, pal, 2.3);
  if (p.castFx > 0.05) { fb.glint(bhx, bhy - 1, 3 + 3 * p.castFx, P.white, pal.mote); fb.disk(bhx, bhy, 2.8 * p.castFx, pal.mote, 150); }
  if (p.smear) huSmear(fb, p, pal, chestX + (p.smrX || 0), chestY + 7 + (p.smrY || 0));
  huFx(fb, p, pal, tip, ahx, ahy, chestX, chestY, cx, lift, cfg);
}

function huLegFront(fb, hx, hy, fx, groundY, pal, right) {
  const ink = INK;
  const ay = groundY - 3.4;
  const midX = (hx + fx) / 2 + (right ? 0.8 : -0.8), midY = (hy + ay) / 2;
  const wT = 4.2, wM = 4.5, wH = 5.0;
  // full column leg
  const leg = [
    hx - wT, hy - 1.2, hx + wT, hy - 1.2, midX + wM, midY, fx + wH, ay + 2.6, fx + wH, ay + 3.4,
    fx - wH, ay + 3.4, fx - wH, ay + 1.8, midX - wM, midY,
  ];
  fb.polyO(leg, pal.hakama1, ink);
  // inner shade
  const sgn = right ? -1 : 1; // inner side toward centre
  fb.poly([hx + sgn * wT, hy - 1.2, hx + sgn * 0.5, hy - 1.2, midX + sgn * 1.2, midY, fx + sgn * 1.4, ay + 3.4, fx + sgn * wH, ay + 3.4, fx + sgn * wH, ay + 1.8, midX + sgn * 1.4, midY], pal.hakama0);
  // outer pleat highlight
  fb.thick(hx - sgn * 2.2, hy + 0.4, fx - sgn * 2.6, ay + 1.2, 1.3, 1.8, pal.hakama2);
  fb.thick(fx - sgn * 3.2, ay + 0.4, fx - sgn * 3.0, ay + 2.4, 0.9, 1.0, pal.hakama3 || pal.hakama2);
  // hem band
  fb.thick(fx - wH + 0.4, ay + 2.8, fx + wH - 0.4, ay + 2.8, 1.3, 1.3, pal.hem || pal.gold);
  // foot facing camera
  const gy = groundY;
  fb.ellO(fx, gy - 2.0, 3.1, 2.2, pal.tabi, ink);
  fb.ell(fx + 0.4, gy - 1.4, 2.2, 1.0, pal.tabi0);
  fb.thick(fx - 2.4, gy - 0.4, fx + 2.6, gy - 0.4, 1.5, 1.5, pal.sole);
  fb.thick(fx - 1.8, gy - 3.2, fx, gy - 1.3, 1.1, 1.1, pal.strap);
  fb.thick(fx + 1.8, gy - 3.2, fx, gy - 1.3, 1.1, 1.1, pal.strap);
}

function huHeadFront(fb, p, headX, headY, chestX, chestY, pal, cfg) {
  const ink = INK;
  // neck
  fb.polyO([chestX - 1.6, chestY - 2.6, chestX + 1.6, chestY - 2.6, chestX + 1.9, chestY + 1.4, chestX - 1.9, chestY + 1.4], pal.skin0, ink);
  // back hair volume behind face
  fb.ellO(headX, headY - 0.6, 7.0, 6.4, pal.hair1, ink);
  fb.ell(headX - 4.2, headY + 2.4, 2.8, 4.6, pal.hair1);
  fb.ell(headX + 4.2, headY + 2.4, 2.8, 4.6, pal.hair1);
  fb.line(headX - 6.8, headY + 1.6, headX - 6.6, headY + 6.4, ink); fb.line(headX + 6.8, headY + 1.6, headX + 6.6, headY + 6.4, ink);
  fb.line(headX - 6.8, headY + 7.0, headX - 5.2, headY + 5.0, ink); fb.line(headX + 6.8, headY + 7.0, headX + 5.2, headY + 5.0, ink);
  // face
  const fx = headX, fy = headY + 0.5;
  fb.ellO(fx, fy, 5.3, 5.0, pal.skin1, ink);
  fb.ell(fx, fy + 3.0, 4.2, 1.7, pal.skin0);
  fb.ell(fx, fy + 3.5, 3.7, 1.2, pal.skin1);
  fb.ell(fx, fy - 1.2, 3.8, 2.2, pal.skin2);
  // blush
  if (p.face !== 2 && !cfg.thief) { fb.ell(fx - 3.3, fy + 2.2, 1.3, 0.8, C("#ff8f9a"), 100); fb.ell(fx + 3.3, fy + 2.2, 1.3, 0.8, C("#ff8f9a"), 100); }
  // eyes
  const ey = fy + 0.1;
  for (const s of [-1, 1]) {
    const ex = fx + s * 2.5;
    if (cfg.thief && !cfg.showFace) {
      fb.thick(ex - s * 1.3, ey - 0.3, ex + s * 1.5, ey - 0.8, 1.7, 1.9, pal.eyeGlow);
      fb.thick(ex - s * 0.5, ey - 0.4, ex + s * 1.1, ey - 0.7, 0.8, 0.8, pal.eyeCore);
    } else if (p.blink > 0.5 || p.face === 2) {
      if (p.face === 2) { fb.line(ex - 1.5 * s, ey - 1.1, ex + 0.2 * s, ey, ink); fb.line(ex + 0.2 * s, ey, ex - 1.5 * s, ey + 1.1, ink); }
      else { fb.thick(ex - 1.8, ey, ex + 1.8, ey, 1.2, 1.2, pal.lash); }
    } else {
      fb.rect(ex - 1.6, ey - 1.6, ex + 1.6, ey + 2.0, pal.eyeWhite);
      fb.rect(ex - 1.25, ey - 1.8, ex + 1.25, ey + 2.1, pal.iris);
      fb.rect(ex - 0.7, ey - 0.4, ex + 0.7, ey + 1.3, pal.pupil);
      fb.rect(ex - 0.7, ey + 0.8, ex + 0.6, ey + 1.8, pal.irisHi);
      fb.rect(ex - 0.9, ey - 1.5, ex + 0.1, ey - 0.5, P.white);
      // lash
      fb.thick(ex - 2.3, ey - 1.8, ex + 2.3, ey - 1.9, 1.5, 1.3, pal.lash);
      fb.line(ex + s * 2.2, ey - 1.8, ex + s * 3.0, ey - 2.4, pal.lash);
    }
    // brow
    const bAng = p.face === 1 ? 1.0 : p.face === 2 ? -0.5 : 0.2;
    fb.thick(ex - s * 2.2, ey - 3.3 - bAng * 0.3, ex + s * 2.0, ey - 3.2 + bAng, 1.0, 0.9, pal.brow);
  }
  // mouth
  if (p.face === 1 || p.face === 3) { fb.ell(fx, fy + 3.5, 1.4, 1.2, pal.mouthIn); fb.ell(fx, fy + 3.9, 0.9, 0.7, pal.tongue); }
  else if (p.face === 2) fb.ell(fx, fy + 3.6, 1.0, 1.2, pal.mouthIn);
  else fb.thick(fx - 1.1, fy + 3.4, fx + 1.1, fy + 3.4, 1.0, 1.0, pal.mouth);
  // bangs (front): centre-parted strands
  const bang = [
    headX - 5.8, headY + 0.2, headX - 6.0, headY - 3.6, headX - 3.6, headY - 6.4, headX + 3.6, headY - 6.4,
    headX + 6.0, headY - 3.6, headX + 5.8, headY + 0.2, headX + 4.6, headY - 1.6, headX + 3.0, headY - 0.2,
    headX + 2.2, headY - 2.6, headX + 0.6, headY - 0.8, headX - 0.2, headY - 3.0, headX - 1.8, headY - 0.6,
    headX - 3.0, headY - 2.4, headX - 4.4, headY - 0.6,
  ];
  fb.polyO(bang, pal.hair2, ink);
  fb.poly([headX - 0.2, headY - 3.0, headX + 0.6, headY - 0.8, headX + 1.0, headY - 2.8], pal.hair0);
  fb.poly([headX + 2.2, headY - 2.6, headX + 3.0, headY - 0.2, headX + 3.6, headY - 2.0], pal.hair0);
  fb.poly([headX - 3.0, headY - 2.4, headX - 1.8, headY - 0.6, headX - 2.2, headY - 2.8], pal.hair0);
  // crown highlight arc
  fb.thick(headX - 2.8, headY - 5.2, headX + 2.8, headY - 5.2, 1.8, 1.8, pal.hairHi);
  fb.thick(headX - 4.6, headY - 3.6, headX - 3.4, headY - 4.9, 1.2, 1.2, pal.hairHi);
  fb.thick(headX + 3.4, headY - 4.9, headX + 4.6, headY - 3.6, 1.2, 1.2, pal.hairHi);
  // side locks
  for (const s of [-1, 1]) {
    const lk = new Float32Array(18), lw = [1.6, 2.0, 1.9, 1.6, 1.1, 0.5];
    const lx0 = headX + s * 5.2, ly0 = headY - 0.2;
    const tipx = lx0 + s * 1.4 + p.lockX, tipy = ly0 + p.lockY + 1.2;
    huPts(lx0, ly0, lx0 + s * 2.6 + p.lockX * 0.4, ly0 + p.lockY * 0.5, tipx, tipy, lw, lk, 0);
    huRibbon(fb, lk, lw, pal.hair2, ink, pal.hair0, s, pal.hairHi, s);
  }
  // tie + ornament on the right side
  if (!cfg.noTie) {
    fb.ellO(headX + 5.0, headY - 3.8, 2.0, 1.9, pal.gold, ink);
    fb.ell(headX + 4.6, headY - 4.3, 0.9, 0.8, pal.goldHi);
    if (cfg.orn === 'petal') {
      fb.diskO(headX + 3.8, headY - 6.6, 1.7, P.petal1, ink);
      fb.diskO(headX + 5.6, headY - 6.4, 1.5, P.petal2, ink);
      fb.diskO(headX + 4.6, headY - 5.4, 1.0, pal.goldHi, ink);
    } else if (cfg.orn === 'fox') {
      fb.polyO([headX + 3.2, headY - 5.8, headX + 4.4, headY - 8.6, headX + 5.8, headY - 6.0, headX + 4.6, headY - 5.0], pal.orn, ink);
      fb.poly([headX + 4.0, headY - 6.2, headX + 4.4, headY - 7.6, headX + 5.0, headY - 6.2], pal.ornHi);
    }
  }
}

// ===========================================================================
// BACK VIEW ASSEMBLY (facing away)
// ===========================================================================
function huBack(fb, p, cfg) {
  const pal = cfg.pal, ink = INK;
  const cx = p.x + p.hipX * 0.4, lift = p.lift;
  const hipY = -22 + p.crouch + lift, hipX = cx;
  const chestX = cx + p.lean * 0.55, chestY = hipY - 17 + p.chestUp;
  const headX = chestX + p.headX * 0.7, headY = chestY - 6.3 + p.headY;
  const shRX = chestX + 6.0, shRY = chestY + 4.2, shLX = chestX - 6.0, shLY = chestY + 4.2;
  const frX = cx + 4.4 + p.flx * 0.52, frG = lift + p.fly;
  const flX = cx - 4.4 + p.blx * 0.52, flG = lift + p.bly;

  fb.ell(cx, 1.2, 15 * cfg.shadowW, 4.0, C('#04060d'), 120);
  fb.ell(cx, 1.2, 9.5 * cfg.shadowW, 2.4, C('#04060d'), 90);
  if (cfg.elite) {
    const hlx = chestX, hly = chestY - 8.5;
    fb.ell(hlx, hly, 15, 15, C(pal.gold), 36);
    fb.arc(hlx, hly, 14.5, -2.7, -0.5, 2.2, pal.goldHi, 225);
    fb.arc(hlx, hly, 14.5, 0.55, 2.5, 1.8, pal.gold, 190);
    fb.glint(hlx + 10, hly - 11, 2.6, P.white, pal.goldHi);
  }

  // legs (seen from behind)
  huLegFront(fb, hipX - 3.0, hipY + 0.5, flX, flG, pal, false);
  huLegFront(fb, hipX + 3.0, hipY + 0.5, frX, frG, pal, true);

  // arms behind torso from this angle: draw sleeves first, then torso overlaps at shoulder
  const ahx = shRX + p.ahx, ahy = shRY + p.ahy;
  const bhx = shLX + p.bhx, bhy = shLY + p.bhy;

  // torso back: haori back panel + crest
  const torso = [
    hipX - 4.8, hipY - 1.2, chestX - 6.6, chestY + 5.4, chestX - 5.0, chestY - 0.4, chestX - 2.0, chestY - 1.8,
    chestX + 2.0, chestY - 1.8, chestX + 5.0, chestY - 0.4, chestX + 6.6, chestY + 5.4, hipX + 4.8, hipY - 1.2,
  ];
  fb.polyO(torso, pal.haori1, ink);
  // shading
  fb.poly([chestX - 6.2, chestY + 4.8, chestX - 4.8, chestY - 0.2, chestX - 2.2, chestY + 2.4, hipX - 2.6, hipY - 1.2, hipX - 4.8, hipY - 1.2], pal.haori0);
  fb.poly([chestX + 2.6, chestY + 2.2, chestX + 5.0, chestY - 0.2, chestX + 5.8, chestY + 2.2, chestX + 4.4, chestY + 6.4, chestX + 2.4, chestY + 7.6], pal.haori2);
  // white nape collar
  fb.polyO([chestX - 3.4, chestY - 1.9, chestX + 3.4, chestY - 1.9, chestX + 2.6, chestY + 1.0, chestX - 2.6, chestY + 1.0], pal.collar1, ink);
  fb.thick(chestX - 2.8, chestY - 0.8, chestX + 2.8, chestY - 0.8, 1.2, 1.2, pal.collar0);
  // crest emblem on back (gold circle + moon / mirror)
  if (!cfg.noCrest) {
    const ey = chestY + 6.4;
    fb.diskO(chestX + 0.2, ey, 3.4, pal.haori0, ink);
    fb.diskO(chestX + 0.2, ey, 2.6, pal.gold, undefined);
    fb.disk(chestX + 0.6, ey - 0.3, 1.5, pal.haori1);
    fb.disk(chestX + 1.3, ey - 0.8, 1.2, pal.gold);
    fb.diskO(chestX + 0.2, ey, 0.9, pal.goldHi, undefined);
  }
  // gold trim along bottom hem
  fb.thick(hipX - 4.6, hipY - 1.6, hipX + 4.6, hipY - 1.6, 1.5, 1.5, pal.gold);
  // obi
  fb.polyO([hipX - 5.0, hipY - 4.6, hipX + 5.0, hipY - 4.6, hipX + 5.0, hipY - 1.0, hipX - 5.0, hipY - 1.0], pal.obi, ink);
  fb.rect(hipX - 4.4, hipY - 4.3, hipX + 4.4, hipY - 3.3, pal.obiHi);
  fb.rect(hipX - 4.4, hipY - 1.9, hipX + 4.4, hipY - 1.4, pal.obi0);
  // big back bow
  fb.polyO([hipX - 0.8, hipY - 2.8, hipX - 5.2, hipY - 5.6, hipX - 5.8, hipY - 2.2, hipX - 3.4, hipY - 1.2], pal.obiHi, ink);
  fb.polyO([hipX + 0.8, hipY - 2.8, hipX + 5.2, hipY - 5.6, hipX + 5.8, hipY - 2.2, hipX + 3.4, hipY - 1.2], pal.obiHi, ink);
  fb.poly([hipX - 3.4, hipY - 4.8, hipX - 2.2, hipY - 3.0, hipX - 3.8, hipY - 2.2], pal.obi);
  fb.poly([hipX + 3.4, hipY - 4.8, hipX + 2.2, hipY - 3.0, hipX + 3.8, hipY - 2.2], pal.obi);
  fb.diskO(hipX, hipY - 2.7, 1.7, pal.gold, ink);
  // ribbon tails
  const rp = new Float32Array(15), rw = [1.2, 1.5, 1.2, 0.9, 0.5];
  huPts(hipX - 1.0, hipY - 2.2, hipX - 2.0 + p.ribX * 0.4, hipY + 2.8, hipX - 3.0 + p.ribX * 0.8, hipY + 7.0 + p.ribY, rw, rp, 0);
  huRibbon(fb, rp, rw, pal.ribbon, ink, pal.ribbon0, -1, null, 1);
  const rp2 = new Float32Array(15);
  huPts(hipX + 1.0, hipY - 2.2, hipX + 2.2 + p.ribX * 0.5, hipY + 2.6, hipX + 3.6 + p.ribX * 0.9, hipY + 6.4 + p.ribY, rw, rp2, 0);
  huRibbon(fb, rp2, rw, pal.ribbon0, ink, null, 1, pal.ribbon, 1);

  // head from behind: big hair mass + ponytail
  huHeadBack(fb, p, headX, headY, chestX, chestY, pal, cfg);

  // arms + weapon
  huArm(fb, shLX, shLY, bhx, bhy, p, pal, false);
  huArm(fb, shRX, shRY, ahx, ahy, p, pal, false);
  let tip = [ahx, ahy];
  tip = huDrawWeapon(fb, ahx, ahy, p, pal, cfg.thief);
  huHand(fb, ahx, ahy, pal, 2.5);
  huHand(fb, bhx, bhy, pal, 2.3);
  if (p.castFx > 0.05) { fb.glint(bhx, bhy - 1, 3 + 3 * p.castFx, P.white, pal.mote); fb.disk(bhx, bhy, 2.8 * p.castFx, pal.mote, 150); }
  if (p.smear) huSmear(fb, p, pal, chestX + (p.smrX || 0), chestY + 7 + (p.smrY || 0));
  huFx(fb, p, pal, tip, ahx, ahy, chestX, chestY, cx, lift, cfg);
}

function huHeadBack(fb, p, headX, headY, chestX, chestY, pal, cfg) {
  const ink = INK;
  // neck
  fb.polyO([chestX - 1.6, chestY - 2.4, chestX + 1.6, chestY - 2.4, chestX + 1.9, chestY + 1.2, chestX - 1.9, chestY + 1.2], pal.skin0, ink);
  // hair mass
  fb.ellO(headX, headY - 1.0, 6.8, 6.2, pal.hair1, ink);
  fb.ell(headX - 2.4, headY + 1.6, 4.2, 4.6, pal.hair0);
  // face hint on the side when turned? none for pure back
  // ponytail: from high tie down the back, swinging with hairX/hairY
  const tieX = headX + 0.2, tieY = headY - 4.6;
  const tipX = tieX + p.hairX * 1.05, tipY = tieY + 10 + p.hairY * 0.95;
  const hp = new Float32Array(24), hw = [2.6, 3.5, 3.7, 3.3, 2.4, 0.7];
  huPts(tieX, tieY, tieX + (tipX - tieX) * 0.4 + 1.2, tieY + (tipY - tieY) * 0.42, tipX, tipY, hw, hp, 0);
  huRibbon(fb, hp, hw, pal.hair2, ink, pal.hair0, -1, pal.hairHi, 1);
  // strand detail
  const hp2 = new Float32Array(16), hw2 = [1.4, 1.9, 1.5, 0.5];
  huPts(tieX - 1.2, tieY + 0.6, tieX + (tipX - tieX) * 0.45 - 2.0, tieY + (tipY - tieY) * 0.48, tipX - 3.2, tipY + 1.2, hw2, hp2, 0);
  huRibbon(fb, hp2, hw2, pal.hair1, ink, pal.hair0, 1, pal.hairHi, 1);
  // top shine arc
  fb.arc(headX, headY - 0.6, 4.8, -2.55, -0.6, 1.5, pal.hairHi, 235);
  fb.arc(headX, headY - 0.2, 5.6, -2.6, -1.0, 1.1, pal.hair1, 220);
  // nape wisps
  fb.poly([headX - 4.6, headY + 3.4, headX - 3.2, headY + 7.0, headX - 1.8, headY + 4.6, headX, headY + 7.2, headX + 1.2, headY + 4.6], pal.hair1);
  fb.line(headX - 4.6, headY + 3.6, headX - 3.2, headY + 7.0, ink); fb.line(headX - 3.2, headY + 7.0, headX - 1.8, headY + 4.8, ink);
  fb.line(headX - 1.8, headY + 4.8, headX, headY + 7.2, ink); fb.line(headX, headY + 7.2, headX + 1.6, headY + 4.6, ink);
  // tie
  if (!cfg.noTie) {
    fb.ellO(tieX, tieY, 3.0, 1.9, pal.gold, ink);
    fb.ell(tieX - 0.6, tieY - 0.5, 1.6, 0.8, pal.goldHi);
    if (cfg.orn === 'petal') {
      fb.diskO(tieX - 0.4, tieY - 2.6, 1.9, P.petal1, ink);
      fb.diskO(tieX + 2.0, tieY - 2.4, 1.6, P.petal2, ink);
      fb.diskO(tieX + 0.8, tieY - 1.6, 1.0, pal.goldHi, ink);
    } else if (cfg.orn === 'fox') {
      fb.polyO([tieX - 1.6, tieY - 2.0, tieX - 0.4, tieY - 5.2, tieX + 1.2, tieY - 2.2, tieX, tieY - 1.2], pal.orn, ink);
      fb.poly([tieX - 0.8, tieY - 2.4, tieX - 0.4, tieY - 4.2, tieX + 0.4, tieY - 2.4], pal.ornHi);
    }
  }
}

function huSideEntry(fb, p, view, cfg) {
  if (p.ghost && !p._gh) {
    const q = Object.assign({}, p, { ghost: 0, _gh: 1, dissolve: 0, castFx: 0, glow: 0 });
    fb.ga = 62; q.x -= 8; q.lift = (q.lift || 0) + 1.5; huSide(fb, q, view, cfg);
    fb.ga = 38; q.x -= 8; q.lift = (q.lift || 0) + 3; huSide(fb, q, view, cfg);
    fb.ga = 255;
  }
  huSide(fb, p, view, cfg);
}

function huDraw(fb, p, view, cfg, wpn) {
  const pal = cfg.pal;
  const cx = p.x || 0;
  p._weapon = wpn || 0;
  if (view === 0 || view === 3 || view === 4) huSideEntry(fb, p, view, cfg);
  else if (view === 1) huFront(fb, p, cfg);
  else huBack(fb, p, cfg);
  if (cfg.thief) {
    // Mirror Thief: cool rim highlight + true 1px ink keyline around the whole
    // silhouette so the dark violet figure separates on pale backdrops (both phases).
    fb.rimLight(cfg.pal.rim || '#bfe2ff', 0.66);
    fb.keyline(INK);
  }
  const d = p.dissolve || 0;
  if (d > 0) {
    fb.erode(d, cfg.thief ? 31 : 7);
    huPetalFx(fb, p, pal, cx, -6);
  }
}


// ---- 11-hina.js ----
// ===========================================================================
// HINA — shrine keeper (sakura / ink forms).  ~50 px tall, long silver ponytail.
// ===========================================================================
const HINA_PAL_S = {
  hair0: '#8f98c4', hair1: '#cdd4ee', hair2: '#f3f4ff', hairHi: '#ffffff',
  haori0: '#8a1b2c', haori1: '#c62f3b', haori2: '#e8484c', haoriHi: '#ff8a78',
  sleeve: '#d23840', sleeveShade: '#a32230', sleeveBack: '#8a1c29', sleeveHi: '#f4605c',
  collar0: '#b9c4d6', collar1: '#f6f1e6', collar2: '#ffffff',
  hakama0: '#101a38', hakama1: '#1d2c5c', hakama2: '#2e4a8a', hakama3: '#4f74bc', hem: '#f6c453',
  obi: '#e2a23a', obi0: '#96601f', obiHi: '#ffe08a',
  gold: '#f6c453', goldHi: '#ffe9a8',
  ribbon: '#d63a3f', ribbon0: '#8e1f2b',
  skin0: '#d9947f', skin1: '#f9cdb2', skin2: '#ffe6d2',
  iris: '#3b2fa8', irisHi: '#7d6cff', pupil: '#18123a', lash: '#1a1830', brow: '#7e8fb0', eyeWhite: '#f6f6ff',
  mouth: '#b0605a', mouthIn: '#5a1c2a', tongue: '#e8606a',
  tabi: '#f6f1e6', tabi0: '#c4cede', sole: '#3a2a22', strap: '#d63a3f',
  hilt: '#4c1220', hilt2: '#f6c453', guard: '#f6c453', guardHi: '#ffe9a8',
  blade0: '#6992b0', blade1: '#b4d3e6', blade2: '#ffffff', bladeGlow: null,
  slashCore: '#ffffff', slashMid: '#f5b0c3', slashOut: '#ff8fa8',
  mote: '#ffd0dc', moteCore: '#ffffff', guardCol: '#f6c453', orn: '#f5b0c3', ornHi: '#ffe3ea',
};
const HINA_PAL_I = {
  hair0: '#7f84c8', hair1: '#b8b6ea', hair2: '#eeecff', hairHi: '#ffffff',
  haori0: '#211a62', haori1: '#3c2eb0', haori2: '#5a48e0', haoriHi: '#a493ff',
  sleeve: '#4a3acc', sleeveShade: '#2c2290', sleeveBack: '#251d7c', sleeveHi: '#8f7dff',
  collar0: '#8fa4c8', collar1: '#dde8f5', collar2: '#f2fbff',
  hakama0: '#0c1230', hakama1: '#14205a', hakama2: '#1e3480', hakama3: '#3a62b8', hem: '#7fe0b8',
  obi: '#35a888', obi0: '#1a5e52', obiHi: '#b6ffe2',
  gold: '#4bbd8c', goldHi: '#d6ffe9',
  ribbon: '#7fe0b8', ribbon0: '#1e7a66',
  skin0: '#d9947f', skin1: '#f9cdb2', skin2: '#ffe6d2',
  iris: '#2fa888', irisHi: '#b6ffe2', pupil: '#0e2a34', lash: '#131a3a', brow: '#8a90bc', eyeWhite: '#f2fbff',
  mouth: '#b0605a', mouthIn: '#5a1c2a', tongue: '#e8606a',
  tabi: '#e8eef6', tabi0: '#a9b8d4', sole: '#201c2c', strap: '#4bbd8c',
  hilt: '#1c1750', hilt2: '#7fe0b8', guard: '#4bbd8c', guardHi: '#d6ffe9',
  blade0: '#247a70', blade1: '#9ef0da', blade2: '#ffffff', bladeGlow: '#1e5e5a',
  slashCore: '#ffffff', slashMid: '#7fe0b8', slashOut: '#3fd0b0',
  mote: '#7fe0b8', moteCore: '#ffffff', guardCol: '#7fe0b8', orn: '#7fe0b8', ornHi: '#d6ffe9',
};

const HINA_BASE = {
  x: 0, lift: 0, hipX: 0, crouch: 1, lean: 0, chestUp: 0, headX: 0, headY: 0,
  flx: 1, fly: 0, blx: -1, bly: 0,
  ahx: 4.5, ahy: 11.5, bhx: 0, bhy: 12.5, sw: 150, bladeL: 24, bwide: 1,
  hairX: -15, hairY: 12, lockX: -1.2, lockY: 12.5, capeX: -2.5, capeY: 0, ribX: -4, ribY: 2,
  smear: 0, sa0: 0, sa1: 0, smrX: 3, smrY: 0, smrR: 34, smrW: 8,
  glow: 0, glint: 0, guardFx: 0, castFx: 0, face: 0, blink: 0, bld: 1, offFront: 0, ghost: 0, dissolve: 0,
  F: { ahx: 7.5, ahy: 11.5, sw: 80, bhx: -1, bhy: 12.5, flx: 0, blx: 0, sa0: 0, sa1: 0, smrR: 34, smrX: 0, smrY: 2 },
  B: { ahx: 6.5, ahy: 12, sw: 78, bhx: -1.5, bhy: 12.5, flx: 0, blx: 0, sa0: 0, sa1: 0, smrR: 34, smrX: 0, smrY: 2 },
};

// ---------- reusable side-view F/B override sets ----------------
// Attack facing camera (F): arcs sweep across the front, lower half.
// Attack facing away (B): arcs sweep across/above, upper half.

const HINA_CLIPS = {
  idle: {
    loop: true, cycle: 2.4, fps: 15,
    keys: [
      K(0.0, { chestUp: 0, headY: 0, ahy: 11.5, ahx: 4.5, sw: 150, hairX: -15, hairY: 12, capeX: -2.5, ribX: -4, lean: 0, blink: 0 }),
      K(0.22, { chestUp: -0.8, headY: -0.3, ahy: 10.8, ahx: 4.9, sw: 147, hairX: -16.8, hairY: 11.0, capeX: -3.6, ribX: -5.2, lockX: -1.8 }),
      K(0.42, { blink: 0 }),
      K(0.455, { blink: 1 }),
      K(0.50, { blink: 0 }),
      K(0.72, { chestUp: 0.3, headY: 0.25, ahy: 12.2, ahx: 4.2, sw: 152, hairX: -13.8, hairY: 13.2, capeX: -1.6, ribX: -3.0, lockX: -0.8 }),
      K(1.0, { chestUp: 0, headY: 0, ahy: 11.5, ahx: 4.5, sw: 150, hairX: -15, hairY: 12, capeX: -2.5, ribX: -4, lockX: -1.2 }),
    ],
  },

  run: {
    loop: true, cycle: 0.40, fps: 30,
    keys: [
      K(0.0, {
        flx: 8, fly: 0, blx: -7, bly: -2, lift: 0, lean: 5, crouch: 2, chestUp: 0, headX: 1.2, headY: 0.3,
        ahx: -7.5, ahy: 7, sw: 166, bhx: 9, bhy: 3, offFront: 1, hairX: -23, hairY: 5, capeX: -10, capeY: -2, ribX: -12, ribY: -3,
        lockX: -6, lockY: 10, face: 0,
        F: { flx: 5, fly: 0, blx: -2, bly: -5.5, ahx: -3, ahy: 8, sw: 160, bhx: 5, bhy: 4 },
        B: { flx: 5, fly: 0, blx: -2, bly: -5.5, ahx: -4, ahy: 8, sw: 140, bhx: 5, bhy: 4 },
      }),
      K(0.25, {
        flx: 1, fly: 0, blx: 1, bly: -6.5, lift: -1.4, lean: 5, ahx: -2, ahy: 9.5, sw: 158, bhx: 6, bhy: 6,
        hairX: -21, hairY: 8.5, capeX: -7, capeY: 0.5, ribX: -9, ribY: 0, lockX: -4, lockY: 11, headY: 0,
        F: { flx: 1, fly: -5, blx: -2, bly: 0, ahx: -3, ahy: 9, sw: 152, bhx: 4, bhy: 7 },
        B: { flx: 1, fly: -5, blx: -2, bly: 0, ahx: -3, ahy: 9, sw: 132, bhx: 4, bhy: 7 },
      }),
      K(0.5, {
        flx: -7, fly: -2, blx: 8, bly: 0, lift: 0, lean: 5, ahx: -8, ahy: 7, sw: 170, bhx: 8, bhy: 4,
        hairX: -23.5, hairY: 4.5, capeX: -10.5, capeY: -2, ribX: -12.5, ribY: -3,
        F: { flx: -2, fly: -5.5, blx: 5, bly: 0, ahx: -4, ahy: 8, sw: 162, bhx: 5, bhy: 5 },
        B: { flx: -2, fly: -5.5, blx: 5, bly: 0, ahx: -4, ahy: 8, sw: 144, bhx: 5, bhy: 5 },
      }),
      K(0.75, {
        flx: 1, fly: -6.5, blx: 1, bly: 0, lift: -1.4, lean: 5, ahx: -2, ahy: 9.5, sw: 158, bhx: 6, bhy: 6,
        hairX: -21, hairY: 8.5, capeX: -7, capeY: 0.5, ribX: -9, ribY: 0, lockX: -4, lockY: 11, headY: 0,
        F: { flx: 2, fly: 0, blx: -2, bly: -5, ahx: -3, ahy: 9, sw: 150, bhx: 4, bhy: 7 },
        B: { flx: 2, fly: 0, blx: -2, bly: -5, ahx: -3, ahy: 9, sw: 130, bhx: 4, bhy: 7 },
      }),
      K(1.0, {
        flx: 8, fly: 0, blx: -7, bly: -2, lift: 0, lean: 5, crouch: 2, chestUp: 0, headX: 1.2, headY: 0.3,
        ahx: -7.5, ahy: 7, sw: 166, bhx: 9, bhy: 3, hairX: -23, hairY: 5, capeX: -10, capeY: -2, ribX: -12, ribY: -3,
        lockX: -6, lockY: 10,
        F: { flx: 5, fly: 0, blx: -2, bly: -5.5, ahx: -3, ahy: 8, sw: 160, bhx: 5, bhy: 4 },
        B: { flx: 5, fly: 0, blx: -2, bly: -5.5, ahx: -4, ahy: 8, sw: 140, bhx: 5, bhy: 4 },
      }),
    ],
  },

  // ---- LIGHT 1: iaido draw-cut, horizontal, 10 frames (dur .16) ----
  light1: {
    dur: 0.16,
    keys: [
      K(0, { x: 0, crouch: 1, lean: -1, ahx: 1, ahy: 5, sw: 172, bhx: 2.5, bhy: 6, offFront: 1, flx: 1, blx: -1, hairX: -15, hairY: 12, capeX: -2.5, face: 0, smear: 0, bwide: 1, bld: 1 },
        null,),
      K(2, { x: -2, crouch: 3, lean: -4, hipX: -1, headX: -1, ahx: -6, ahy: 3, sw: -148, bhx: 6, bhy: 4, hairX: -11, hairY: 10, capeX: -1, face: 1, flx: 1, blx: -1,
        F: { ahx: 8, ahy: -1, sw: -34, bhx: -3, bhy: 6, smear: 0 }, B: { ahx: 8, ahy: 0, sw: -28, bhx: -3, bhy: 6, smear: 0 } }, 'out'),
      K(3, { x: 2, crouch: 3, lean: 4, ahx: 6, ahy: 1, sw: -35, bhx: -5, bhy: 7, smear: 1, sa0: -128, sa1: -6, smrR: 34, hairX: -19, hairY: 8, capeX: -5, flx: 3, blx: -3, bwide: 1.3,
        F: { ahx: 2, ahy: 0, sw: 30, smear: 1, sa0: -25, sa1: 138, smrX: 0, smrY: 4, smrR: 35 }, B: { ahx: 2, ahy: -2, sw: 30, smear: 1, sa0: -20, sa1: -150, smrX: 0, smrY: -2, smrR: 34 } }, 'lin'),
      K(4, { x: 6, crouch: 3, lean: 5, hipX: 1, ahx: 12, ahy: 2, sw: 8, bhx: -8, bhy: 8, offFront: 0, hairX: -22, hairY: 7, capeX: -7, flx: 6, blx: -4, headX: 1, bwide: 1,
        F: { ahx: -8, ahy: 4, sw: 168, bhx: 4, bhy: 5, smear: 0 }, B: { ahx: -8, ahy: -3, sw: 190, bhx: 4, bhy: 4, smear: 0 } }, 'lin'),
      K(6, { x: 7, crouch: 4, lean: 6, ahx: 13, ahy: 5, sw: 34, bhx: -8, bhy: 9, hairX: -19, hairY: 9, capeX: -5, flx: 6, blx: -4, headX: 1.5,
        F: { ahx: -9, ahy: 6, sw: 178, bhx: 4, bhy: 5 }, B: { ahx: -9, ahy: -1, sw: 200, bhx: 4, bhy: 4 } }),
      K(8, { x: 4, crouch: 2, lean: 2, ahx: 9, ahy: 8, sw: 70, bhx: -4, bhy: 11, hairX: -15, hairY: 11, capeX: -2, face: 0, flx: 4, blx: -3,
        F: { ahx: -3, ahy: 9, sw: 120, bhx: 0, bhy: 11 }, B: { ahx: -3, ahy: 6, sw: 150, bhx: 0, bhy: 11 } }),
      K(10, { x: 0, crouch: 1, lean: 0, ahx: 3, ahy: 10, sw: 140, bhx: 0, bhy: 12, hairX: -15, hairY: 12, capeX: -2.5, face: 0, flx: 1, blx: -1, offFront: 0, smrX: 3, smrY: 0,
        F: { ahx: 6, ahy: 12, sw: 104, bhx: -1, bhy: 12.5, smrY: 2 }, B: { ahx: 6.5, ahy: 12, sw: 78, bhx: -1.5, bhy: 12.5, smrY: 2 } }),
    ],
  },

  // ---- LIGHT 2: rising backhand cut, 10 frames (dur .17) ----
  light2: {
    dur: 0.17,
    keys: [
      K(0, { x: 5, crouch: 3, lean: 4, ahx: 11, ahy: 7, sw: 48, bhx: -6, bhy: 9, flx: 5, blx: -4, hairX: -17, hairY: 9, capeX: -4, face: 1, bwide: 1, smear: 0, offFront: 0, hipX: 1, headX: 1,
        F: { ahx: -7, ahy: 7, sw: 160, bhx: 3, bhy: 6, smear: 0 }, B: { ahx: -6, ahy: 5, sw: 180, bhx: 3, bhy: 5, smear: 0 } }),
      K(2, { x: 3, crouch: 5, lean: 2, ahx: 6, ahy: 10, sw: 78, bhx: -2, bhy: 8, headX: 0, hairX: -14, hairY: 10, flx: 4, blx: -3, bwide: 1,
        F: { ahx: -6, ahy: 8, sw: 138, bhx: 2, bhy: 7 }, B: { ahx: -5, ahy: 6, sw: 162, bhx: 2, bhy: 6 } }, 'out'),
      K(3, { x: 4, crouch: 4, lean: 5, ahx: 9, ahy: 4, sw: 10, bhx: -4, bhy: 7, smear: 1, sa0: 116, sa1: 6, smrR: 34, hairX: -18, hairY: 8, flx: 6, blx: -4, bwide: 1.3,
        F: { ahx: -2, ahy: 7, sw: 170, smear: 1, sa0: 128, sa1: 8, smrR: 36, smrX: 0, smrY: 4 }, B: { ahx: -1, ahy: -2, sw: 196, smear: 1, sa0: 42, sa1: -74, smrR: 34, smrX: 0, smrY: 2 } }, 'lin'),
      K(4, { x: 6, crouch: 3, lean: 5, hipX: 1, ahx: 16, ahy: 2, sw: 20, bhx: -7, bhy: 9, flx: 7, blx: -4, hairX: -21, hairY: 7, capeX: -7, headX: 1, bwide: 1,
        F: { ahx: 7, ahy: -2, sw: -38, bhx: -4, bhy: 6, smear: 0 }, B: { ahx: 6, ahy: -4, sw: -46, bhx: -4, bhy: 5, smear: 0 } }, 'lin'),
      K(6, { x: 7, crouch: 3, lean: 3, ahx: 17, ahy: -2, sw: 8, bhx: -7, bhy: 9, hairX: -18, hairY: 8, capeX: -5, headX: 1,
        F: { ahx: 8, ahy: -4, sw: -44, bhx: -4, bhy: 6 }, B: { ahx: 7, ahy: -6, sw: -52, bhx: -4, bhy: 5 } }),
      K(8, { x: 4, crouch: 2, lean: 1, ahx: 10, ahy: 5, sw: 60, bhx: -3, bhy: 11, flx: 4, blx: -3, hairX: -16, hairY: 11, capeX: -3, face: 0,
        F: { ahx: 6, ahy: 4, sw: 20, bhx: -1, bhy: 11 }, B: { ahx: 6, ahy: 2, sw: 40, bhx: -1, bhy: 11 } }),
      K(10, { x: 0, crouch: 1, lean: 0, ahx: 3, ahy: 10, sw: 140, bhx: 0, bhy: 12, hairX: -15, hairY: 12, capeX: -2.5, flx: 1, blx: -1,
        F: { ahx: 6, ahy: 12, sw: 104, bhx: -1, bhy: 12.5 }, B: { ahx: 6.5, ahy: 12, sw: 78, bhx: -1.5, bhy: 12.5 } }),
    ],
  },

  // ---- LIGHT 3: overhead two-hand finisher, 16 frames (dur .26) ----
  light3: {
    dur: 0.26,
    keys: [
      K(0, { x: 2, crouch: 2, lean: 1, ahx: 4, ahy: 10, sw: 120, bhx: 1, bhy: 11, flx: 3, blx: -2, offFront: 1, hairX: -15, hairY: 11, capeX: -3, face: 0, bwide: 1, smear: 0, hipX: 0, headX: 0, lift: 0,
        F: { ahx: 7, ahy: 8, sw: 60, bhx: -2, bhy: 10, smear: 0 }, B: { ahx: 5, ahy: 6, sw: 110, bhx: -2, bhy: 10, smear: 0 } }),
      K(3, { x: -2, crouch: 4, lean: -4, hipX: -1, ahx: -3, ahy: -15, sw: -115, bhx: 7, bhy: -11, face: 1, hairX: -10, hairY: 9, capeX: 0, flx: 2, blx: -3, headX: -1, chestUp: -1,
        F: { ahx: 2, ahy: -15, sw: -86, bhx: -2, bhy: -6 }, B: { ahx: 2, ahy: -16, sw: -94, bhx: -2, bhy: -6 } }, 'out'),
      K(5, { x: 3, crouch: 3, lean: 3, ahx: 9, ahy: -12, sw: -28, bhx: 6, bhy: -7, smear: 1, sa0: -118, sa1: 6, smrR: 36, flx: 6, blx: -3, bwide: 1.3, hairX: -18, hairY: 6, capeX: -5, offFront: 1, chestUp: 0,
        F: { ahx: 0, ahy: -16, sw: -80, bhx: 2, bhy: -6, smear: 1, sa0: -150, sa1: -20, smrX: 0, smrY: 3, smrR: 36, offFront: 1 }, B: { ahx: 0, ahy: -15, sw: -95, bhx: 2, bhy: -6, smear: 1, sa0: -28, sa1: -160, smrX: 0, smrY: -2, smrR: 36, offFront: 1 } }, 'lin'),
      K(6, { x: 6, crouch: 5, lean: 7, hipX: 1, ahx: 14, ahy: 5, sw: 52, bhx: -7, bhy: 6, offFront: 0, smear: 1, sa0: -45, sa1: 72, smrR: 34, flx: 9, blx: -5, hairX: -24, hairY: 8, capeX: -9, bwide: 1.3,
        F: { ahx: 2, ahy: 6, sw: 96, bhx: -5, bhy: 7, smear: 1, sa0: -150, sa1: 72, smrR: 36, offFront: 0 }, B: { ahx: 2, ahy: 5, sw: 70, bhx: -5, bhy: 7, smear: 1, sa0: -20, sa1: -166, smrR: 36, offFront: 0 } }, 'lin'),
      K(7, { x: 8, crouch: 6, lean: 7, ahx: 15, ahy: 8, sw: 70, bhx: -8, bhy: 8, flx: 10, blx: -5, hairX: -25, hairY: 9, capeX: -10, headX: 1, bwide: 1.15, smear: 0,
        F: { ahx: 3, ahy: 10, sw: 96, bhx: -6, bhy: 8, smear: 0 }, B: { ahx: 2, ahy: 9, sw: 78, bhx: -6, bhy: 8, smear: 0 } }, 'lin'),
      K(9, { x: 9, crouch: 7, lean: 8, ahx: 15, ahy: 10, sw: 86, bhx: -8, bhy: 9, flx: 10, blx: -5, hairX: -22, hairY: 10, capeX: -8, headX: 1.5,
        F: { ahx: 4, ahy: 11, sw: 104, bhx: -6, bhy: 9 }, B: { ahx: 3, ahy: 10, sw: 86, bhx: -6, bhy: 9 } }),
      K(12, { x: 5, crouch: 3, lean: 2, ahx: 10, ahy: 9, sw: 110, bhx: -4, bhy: 11, flx: 6, blx: -4, hairX: -17, hairY: 11, capeX: -4, face: 0, headX: 0,
        F: { ahx: 6, ahy: 10, sw: 100, bhx: -2, bhy: 11 }, B: { ahx: 5, ahy: 9, sw: 88, bhx: -2, bhy: 11 } }),
      K(16, { x: 0, crouch: 1, lean: 0, ahx: 4.5, ahy: 11.5, sw: 150, bhx: 0, bhy: 12.5, flx: 1, blx: -1, offFront: 0, hairX: -15, hairY: 12, capeX: -2.5, face: 0, hipX: 0,
        F: { ahx: 6, ahy: 12, sw: 104, bhx: -1, bhy: 12.5 }, B: { ahx: 6.5, ahy: 12, sw: 78, bhx: -1.5, bhy: 12.5 } }),
    ],
  },

  // ---- HEAVY: charged drawing overhead diagonal cut, 23 frames (dur .38) ----
  heavy: {
    dur: 0.38,
    keys: [
      K(0, { x: 0, crouch: 1, lean: 0, ahx: 4, ahy: 10, sw: 140, bhx: 2, bhy: 10, offFront: 1, flx: 1, blx: -1, hairX: -15, hairY: 12, capeX: -2.5, face: 0, bwide: 1, smear: 0, headX: 0, headY: 0, hipX: 0,
        F: { ahx: 7, ahy: 9, sw: 70, bhx: -2, bhy: 10, smear: 0 }, B: { ahx: 6, ahy: 8, sw: 100, bhx: -2, bhy: 10, smear: 0 } }),
      K(5, { x: -1, crouch: 4, lean: -3, ahx: 0, ahy: 6, sw: 150, bhx: 3, bhy: 9, headY: 0.5, face: 1, hairX: -13, hairY: 11, capeX: -2,
        F: { ahx: 7, ahy: 4, sw: 28, bhx: 2, bhy: 7 }, B: { ahx: 6, ahy: 3, sw: 50, bhx: 2, bhy: 7 } }, 'out'),
      K(8, { x: -2, crouch: 5, lean: -5, hipX: -1, ahx: -5, ahy: -3, sw: -145, bhx: 3, bhy: -2, headX: -1, hairX: -11, hairY: 9, capeX: -1, flx: 1, blx: -2, chestUp: -0.8,
        F: { ahx: 5, ahy: -10, sw: -60, bhx: 0, bhy: -5 }, B: { ahx: 4, ahy: -11, sw: -75, bhx: 0, bhy: -5 } }, 'out'),
      K(10, { x: -3, crouch: 5, lean: -6, ahx: -4, ahy: -8, sw: -128, bhx: 4, bhy: -6, hairX: -9, hairY: 9, capeX: 0, flx: 1, blx: -2, headX: -1.5, headY: -0.5,
        F: { ahx: 3, ahy: -16, sw: -90, bhx: -1, bhy: -6 }, B: { ahx: 3, ahy: -17, sw: -98, bhx: -1, bhy: -6 } }, 'out'),
      K(11, { x: 2, crouch: 3, lean: 4, ahx: 9, ahy: -9, sw: -42, bhx: 5, bhy: -8, smear: 1, sa0: -150, sa1: -14, smrR: 36, smrW: 9, hairX: -17, hairY: 6, flx: 5, blx: -3, bwide: 1.5, capeX: -5, offFront: 1,
        F: { ahx: 0, ahy: -17, sw: -86, bhx: 0, bhy: -6, smear: 1, sa0: -155, sa1: -18, smrR: 36, offFront: 1 }, B: { ahx: 0, ahy: -16, sw: -96, bhx: 0, bhy: -6, smear: 1, sa0: -26, sa1: -162, smrR: 36, offFront: 1 } }, 'lin'),
      K(12, { x: 8, crouch: 6, lean: 7, hipX: 1, ahx: 15, ahy: 4, sw: 38, bhx: -8, bhy: 7, offFront: 0, smear: 0, flx: 10, blx: -5, hairX: -24, hairY: 8, capeX: -10, bwide: 1.2, headX: 1, headY: 0.3,
        F: { ahx: 4, ahy: 9, sw: 92, bhx: -6, bhy: 8, smear: 0, offFront: 0 }, B: { ahx: 3, ahy: 8, sw: 82, bhx: -6, bhy: 8, smear: 0, offFront: 0 } }, 'lin'),
      K(16, { x: 9, crouch: 7, lean: 8, ahx: 15, ahy: 8, sw: 62, bhx: -8, bhy: 9, flx: 10, blx: -5, hairX: -22, hairY: 10, capeX: -8, headX: 1.2,
        F: { ahx: 5, ahy: 11, sw: 104, bhx: -6, bhy: 9 }, B: { ahx: 4, ahy: 10, sw: 92, bhx: -6, bhy: 9 } }),
      K(19, { x: 6, crouch: 4, lean: 3, ahx: 11, ahy: 9, sw: 96, bhx: -4, bhy: 11, flx: 7, blx: -4, hairX: -17, hairY: 11, capeX: -4, face: 0, headX: 0.5, headY: 0.1, hipX: 0,
        F: { ahx: 6, ahy: 10, sw: 102, bhx: -2, bhy: 11 }, B: { ahx: 5, ahy: 9, sw: 90, bhx: -2, bhy: 11 } }),
      K(23, { x: 0, crouch: 1, lean: 0, ahx: 4.5, ahy: 11.5, sw: 150, bhx: 0, bhy: 12.5, flx: 1, blx: -1, offFront: 0, hairX: -15, hairY: 12, capeX: -2.5, face: 0, headX: 0, headY: 0, hpX: 0,
        F: { ahx: 6, ahy: 12, sw: 104, bhx: -1, bhy: 12.5 }, B: { ahx: 6.5, ahy: 12, sw: 78, bhx: -1.5, bhy: 12.5 } }),
    ],
  },

  // ---- CLEAVE: wide spinning cleave, 24 frames (dur .40) ----
  cleave: {
    dur: 0.40,
    keys: [
      K(0, { x: 0, crouch: 2, lean: 0, ahx: 4, ahy: 10, sw: 130, bhx: 0, bhy: 10, offFront: 1, flx: 2, blx: -2, hairX: -15, hairY: 11, capeX: -3, face: 0, bwide: 1, smear: 0, glow: 0, hipX: 0, headX: 0,
        F: { ahx: 7, ahy: 8, sw: 60, bhx: -2, bhy: 10, smear: 0 }, B: { ahx: 6, ahy: 7, sw: 100, bhx: -2, bhy: 10, smear: 0 } }),
      K(4, { x: -2, crouch: 6, lean: -4, hipX: -1, ahx: -4, ahy: 6, sw: 165, bhx: 4, bhy: 5, headX: -1, face: 1, hairX: -12, hairY: 10, capeX: -1, flx: 2, blx: -2,
        F: { ahx: 8, ahy: 2, sw: 20, bhx: 2, bhy: 7 }, B: { ahx: 7, ahy: 2, sw: 40, bhx: 2, bhy: 7 } }, 'out'),
      K(6, { x: -3, crouch: 7, lean: -5, ahx: -6, ahy: 7, sw: 175, bhx: 5, bhy: 5, headX: -1.5, hairX: -10, hairY: 10, bwide: 1.5, glow: 0.3,
        F: { ahx: 9, ahy: 3, sw: 30 }, B: { ahx: 8, ahy: 3, sw: 50 } }, 'out'),
      K(7, { x: 1, crouch: 4, lean: 3, ahx: 8, ahy: 2, sw: -15, bhx: -5, bhy: 3, smear: 1, sa0: 150, sa1: -20, smrR: 36, smrW: 9, hairX: -20, hairY: 6, capeX: -8, flx: 5, blx: -3, bwide: 1.25, offFront: 0, glow: 0.2,
        F: { ahx: 3, ahy: 4, sw: 60, smear: 1, sa0: 150, sa1: -25, smrR: 36, smrY: 4, offFront: 0 }, B: { ahx: 3, ahy: 3, sw: 80, smear: 1, sa0: -20, sa1: -190, smrR: 36, offFront: 0 } }, 'lin'),
      K(8, { x: 5, crouch: 4, lean: 5, ahx: 14, ahy: 1, sw: 5, bhx: -8, bhy: 5, flx: 8, blx: -4, hairX: -24, hairY: 6, capeX: -10, face: 1, headX: 1, smear: 0, glow: 0, bwide: 1.1,
        F: { ahx: 12, ahy: 3, sw: 20, smear: 0, bhx: -6, bhy: 6 }, B: { ahx: 11, ahy: 2, sw: 40, smear: 0, bhx: -6, bhy: 6 } }, 'lin'),
      K(9, { x: 5, crouch: 4, lean: 4, ahx: 14, ahy: -3, sw: -22, bhx: -9, bhy: 2, flx: 8, blx: -4, hairX: -23, hairY: 5, capeX: -11, smear: 1, sa0: 70, sa1: -150, smrR: 36, smrW: 8.5, bwide: 1.4,
        F: { ahx: 10, ahy: -2, sw: -10, smear: 1, sa0: 95, sa1: 235, smrR: 36, offFront: 0 }, B: { ahx: 9, ahy: -3, sw: 10, smear: 1, sa0: 120, sa1: 250, smrR: 36, offFront: 0 } }, 'lin'),
      K(10, { x: 5, crouch: 4, lean: 4, ahx: 13, ahy: -6, sw: -45, bhx: -9, bhy: 1, flx: 8, blx: -4, hairX: -22, hairY: 5, capeX: -11, smear: 1, sa0: 0, sa1: 250, smrR: 36, smrW: 8.5, bwide: 1.45,
        F: { ahx: 6, ahy: -7, sw: -50, smear: 1, sa0: 110, sa1: 250, smrR: 36 }, B: { ahx: 5, ahy: -8, sw: -30, smear: 1, sa0: 130, sa1: 265, smrR: 36 } }, 'lin'),
      K(12, { x: 4, crouch: 5, lean: 2, ahx: 9, ahy: -10, sw: -80, bhx: -7, bhy: 2, flx: 7, blx: -4, hairX: -19, hairY: 7, capeX: -8, smear: 0, bwide: 1.2,
        F: { ahx: 2, ahy: -10, sw: -80, smear: 0 }, B: { ahx: 1, ahy: -11, sw: -70, smear: 0 } }),
      K(14, { x: 3, crouch: 5, lean: 0, ahx: 4, ahy: -8, sw: -120, bhx: -6, bhy: 5, flx: 6, blx: -4, hairX: -16, hairY: 9, capeX: -5, smear: 0,
        F: { ahx: 1, ahy: -6, sw: -96, smear: 0 }, B: { ahx: 0, ahy: -7, sw: -88, smear: 0 } }),
      K(18, { x: 1, crouch: 3, lean: 1, ahx: 7, ahy: 8, sw: 60, bhx: -2, bhy: 11, flx: 3, blx: -2, hairX: -15, hairY: 11, capeX: -3, face: 0, offFront: 1, headX: 0.3,
        F: { ahx: 7, ahy: 8, sw: 60, bhx: -2, bhy: 10 }, B: { ahx: 6, ahy: 7, sw: 100, bhx: -2, bhy: 10 } }),
      K(24, { x: 0, crouch: 1, lean: 0, ahx: 4.5, ahy: 11.5, sw: 150, bhx: 0, bhy: 12.5, flx: 1, blx: -1, offFront: 0, hairX: -15, hairY: 12, capeX: -2.5, face: 0, headX: 0,
        F: { ahx: 6, ahy: 12, sw: 104, bhx: -1, bhy: 12.5 }, B: { ahx: 6.5, ahy: 12, sw: 78, bhx: -1.5, bhy: 12.5 } }),
    ],
  },

  // ---- DASH ATTACK: lunging thrust-slash, 14 frames (dur .24) ----
  dashatk: {
    dur: 0.24,
    keys: [
      K(0, { x: 0, crouch: 6, lean: 4, hipX: 1, ahx: -3, ahy: 6, sw: 170, bhx: 5, bhy: 6, offFront: 1, flx: 5, blx: -5, bly: -3, hairX: -23, hairY: 4, capeX: -11, capeY: -2, ribX: -13, ribY: -2, face: 1, headX: 1, headY: 1, bwide: 1.4, smear: 0,
        F: { ahx: 6, ahy: 6, sw: 40, bhx: 0, bhy: 8, flx: 2, bly: -3, smear: 0, sa0: 0, sa1: 0 }, B: { ahx: 6, ahy: 5, sw: 70, bhx: 0, bhy: 8, flx: 2, bly: -3, smear: 0, sa0: 0, sa1: 0 } }),
      K(1, { x: 1, crouch: 7, lean: 5, ahx: -5, ahy: 6, sw: 176, hairX: -24, hairY: 3, capeX: -13 }, 'out'),
      K(2, { x: 9, lift: -2, crouch: 6, lean: 8, hipX: 2, ahx: 8, ahy: 4, sw: -25, bhx: -7, bhy: 6, offFront: 0, smear: 1, sa0: -100, sa1: 28, smrR: 36, smrW: 9, hairX: -30, hairY: 2, capeX: -15, capeY: -2, ribX: -16, ribY: -2, flx: 9, blx: -7, bly: -5, bwide: 1.25, headX: 1.5,
        F: { ahx: 3, ahy: 2, sw: 70, bhx: -4, bhy: 7, smear: 1, sa0: -120, sa1: 40, smrR: 36, smrY: 4, flx: 4, bly: -3, lift: -1 }, B: { ahx: 3, ahy: 1, sw: 88, bhx: -4, bhy: 7, smear: 1, sa0: -50, sa1: -190, smrR: 36, flx: 4, bly: -3, lift: -1 } }, 'lin'),
      K(3, { x: 13, lift: -1, crouch: 7, lean: 9, ahx: 17, ahy: 5, sw: 14, bhx: -9, bhy: 8, flx: 11, blx: -8, bly: -6, hairX: -34, hairY: 3, capeX: -17, capeY: -2, ribX: -18, ribY: -2, headX: 2, headY: 0.5, smear: 0, bwide: 1.2,
        F: { ahx: 6, ahy: 8, sw: 84, bhx: -5, bhy: 9, smear: 0, lift: -2 }, B: { ahx: 6, ahy: 7, sw: 76, bhx: -5, bhy: 9, smear: 0, lift: -2 } }, 'lin'),
      K(5, { x: 14, crouch: 8, lean: 10, ahx: 17, ahy: 8, sw: 32, bhx: -9, bhy: 9, flx: 11, blx: -8, bly: -5, hairX: -32, hairY: 5, capeX: -15, ribX: -16,
        F: { ahx: 7, ahy: 10, sw: 94, bhx: -5, bhy: 9, lift: -1 }, B: { ahx: 7, ahy: 9, sw: 86, bhx: -5, bhy: 9, lift: -1 } }),
      K(8, { x: 12, lift: 0, crouch: 6, lean: 6, ahx: 14, ahy: 8, sw: 62, bhx: -6, bhy: 10, flx: 9, blx: -6, bly: -3, hairX: -26, hairY: 8, capeX: -10, ribX: -10, bly: -3,
        F: { ahx: 7, ahy: 10, sw: 100, bhx: -3, bhy: 11 }, B: { ahx: 7, ahy: 9, sw: 92, bhx: -3, bhy: 11 } }),
      K(11, { x: 5, crouch: 3, lean: 2, ahx: 8, ahy: 10, sw: 110, bhx: -2, bhy: 12, flx: 4, blx: -3, bly: 0, hairX: -18, hairY: 11, capeX: -5, face: 0, offFront: 0, headX: 0.5, headY: 0, hipX: 0,
        F: { ahx: 6, ahy: 11, sw: 102, bhx: -1, bhy: 12 }, B: { ahx: 6, ahy: 10, sw: 90, bhx: -1, bhy: 12 } }),
      K(14, { x: 0, lift: 0, crouch: 1, lean: 0, ahx: 4.5, ahy: 11.5, sw: 150, bhx: 0, bhy: 12.5, flx: 1, blx: -1, hairX: -15, hairY: 12, capeX: -2.5, face: 0, headX: 0, hipX: 0, ribX: -4, ribY: 2, capeY: 0,
        F: { ahx: 6, ahy: 12, sw: 104, bhx: -1, bhy: 12.5 }, B: { ahx: 6.5, ahy: 12, sw: 78, bhx: -1.5, bhy: 12.5 } }),
    ],
  },

  // ---- CAST: instant charm/blade fling, 9 frames (dur .15) ----
  cast: {
    dur: 0.15,
    keys: [
      K(0, { ahx: 4, ahy: 10, sw: 140, bhx: 0, bhy: 8, lean: 0, crouch: 1, x: 0, castFx: 0, offFront: 0, face: 0, hairX: -15, hairY: 12, capeX: -2.5, flx: 1, blx: -1, headX: 0,
        F: { ahx: 6, ahy: 10, sw: 96, bhx: -2, bhy: 9 }, B: { ahx: 6, ahy: 9, sw: 82, bhx: -2, bhy: 9 } }),
      K(2, { lean: -3, crouch: 2, x: -1, bhx: -6, bhy: 1, offFront: 1, ahx: 2, ahy: 10, sw: 150, face: 1, hairX: -12, hairY: 10, capeX: -1, castFx: 0,
        F: { ahx: 3, ahy: 8, sw: 120, bhx: 7, bhy: -2, offFront: 1 }, B: { ahx: 3, ahy: 7, sw: 100, bhx: 7, bhy: -2, offFront: 1 } }, 'out'),
      K(3, { lean: 4, crouch: 2, x: 1, bhx: 12, bhy: -2, ahx: -3, ahy: 9, sw: 160, face: 1, hairX: -19, hairY: 8, capeX: -5, flx: 4, blx: -3, castFx: 1,
        F: { bhx: -7, bhy: 1, ahx: 4, ahy: 8, sw: 110 }, B: { bhx: -7, bhy: 1, ahx: 4, ahy: 7, sw: 95 } }, 'lin'),
      K(4, { lean: 5, bhx: 13, bhy: 1, ahx: -4, ahy: 9, sw: 165, hairX: -18, hairY: 9, capeX: -4, flx: 4, blx: -3, castFx: 0.8,
        F: { bhx: -8, bhy: 2 }, B: { bhx: -8, bhy: 2 } }, 'lin'),
      K(6, { lean: 2, bhx: 5, bhy: 6, ahx: 1, ahy: 10, sw: 150, hairX: -16, hairY: 11, capeX: -3, face: 0, castFx: 0, flx: 2, blx: -2,
        F: { bhx: -2, bhy: 8, ahx: 5, ahy: 10, sw: 104 }, B: { bhx: -2, bhy: 8, ahx: 5, ahy: 9, sw: 86 } }),
      K(9, { x: 0, crouch: 1, lean: 0, ahx: 4.5, ahy: 11.5, bhx: 0, bhy: 12.5, sw: 150, offFront: 0, hairX: -15, hairY: 12, capeX: -2.5, flx: 1, blx: -1,
        F: { ahx: 6, ahy: 12, sw: 104, bhx: -1, bhy: 12.5, offFront: 0 }, B: { ahx: 6.5, ahy: 12, sw: 78, bhx: -1.5, bhy: 12.5, offFront: 0 } }),
    ],
  },

  // ---- PARRY: blade raised as a ward, glint at contact, 17 frames (dur .28) ----
  parry: {
    dur: 0.28,
    keys: [
      K(0, { ahx: 5, ahy: 6, sw: -60, bhx: 2, bhy: 6, offFront: 1, crouch: 2, lean: 0, x: 0, face: 1, hairX: -15, hairY: 10, capeX: -3, flx: 2, blx: -2, glint: 0, guardFx: 0, smrX: 3, smrY: 0,
        F: { ahx: 4, ahy: 4, sw: -40, bhx: -2, bhy: 5, offFront: 1 }, B: { ahx: 4, ahy: 3, sw: -50, bhx: -2, bhy: 5, offFront: 1 } }),
      K(2, { ahx: 9, ahy: -1, sw: -88, bhx: 6, bhy: 0, crouch: 3, lean: 1, x: 1, flx: 3, blx: -3, hairX: -14, hairY: 8, capeX: -6, glint: 0.5, guardFx: 0.6,
        F: { ahx: 1, ahy: -4, sw: -90, bhx: -5, bhy: 1, smrX: 0, smrY: 2 }, B: { ahx: 1, ahy: -4, sw: -90, bhx: -5, bhy: 1 } }, 'out'),
      K(4, { ahx: 9.6, ahy: -1.6, sw: -86, bhx: 6.2, bhy: -0.4, glint: 1, guardFx: 1, hairX: -15, hairY: 9 }, 'out'),
      K(8, { ahx: 9, ahy: -1, sw: -88, bhx: 6, bhy: 0, glint: 0.7, guardFx: 0.85, hairX: -14, hairY: 8 }),
      K(11, { ahx: 8, ahy: 4, sw: -20, bhx: 3, bhy: 5, crouch: 2, lean: 0, x: 0, flx: 2, blx: -2, glint: 0, guardFx: 0, face: 0, hairX: -15, hairY: 10, capeX: -4,
        F: { ahx: 6, ahy: 4, sw: 10, bhx: -2, bhy: 6 }, B: { ahx: 6, ahy: 3, sw: 20, bhx: -2, bhy: 6 } }),
      K(14, { ahx: 5, ahy: 10, sw: 120, bhx: 0, bhy: 10, offFront: 0,
        F: { ahx: 6, ahy: 10, sw: 80, bhx: -1, bhy: 11, offFront: 0 }, B: { ahx: 6, ahy: 9, sw: 82, bhx: -1, bhy: 11, offFront: 0 } }),
      K(17, { x: 0, crouch: 1, lean: 0, ahx: 4.5, ahy: 11.5, sw: 150, bhx: 0, bhy: 12.5, flx: 1, blx: -1, hairX: -15, hairY: 12, capeX: -2.5, face: 0,
        F: { ahx: 6, ahy: 12, sw: 104, bhx: -1, bhy: 12.5 }, B: { ahx: 6.5, ahy: 12, sw: 78, bhx: -1.5, bhy: 12.5 } }),
    ],
  },

  // ---- DASH: low glide with after-images, 9 frames (dur .14) ----
  dash: {
    dur: 0.14,
    keys: [
      K(0, { x: 0, lift: -2, crouch: 8, lean: 8, hipX: 2, ahx: -9, ahy: 6, sw: 172, bhx: -3, bhy: 7, offFront: 1, flx: 8, fly: -2, blx: -10, bly: -4, hairX: -34, hairY: 2, capeX: -18, capeY: -3, ribX: -20, ribY: -3, face: 1, headX: 1.5, headY: 1, ghost: 1,
        F: { ahx: -5, ahy: 7, sw: 150, bhx: 4, bhy: 6, lift: -2, flx: 2, fly: -3, blx: -2, bly: -3, ghost: 1 }, B: { ahx: -5, ahy: 6, sw: 140, bhx: 4, bhy: 6, lift: -2, flx: 2, fly: -3, blx: -2, bly: -3, ghost: 1 } }),
      K(2, { lift: -3, crouch: 7, lean: 9, ahx: -10, ahy: 5, sw: 170, flx: 9, fly: -3, blx: -9, bly: -5, hairX: -36, hairY: 1, capeX: -20, capeY: -4, ribX: -22, ribY: -4, headX: 1.8 }),
      K(5, { lift: -2, crouch: 8, lean: 8, ahx: -9, ahy: 6, sw: 173, flx: 7, fly: -1, blx: -10, bly: -3, hairX: -33, hairY: 3, capeX: -17, capeY: -2, ribX: -19, ribY: -2 }),
      K(9, { lift: -2, crouch: 8, lean: 8, hipX: 2, ahx: -9, ahy: 6, sw: 172, bhx: -3, bhy: 7, flx: 8, fly: -2, blx: -10, bly: -4, hairX: -34, hairY: 2, capeX: -18, capeY: -3, ribX: -20, ribY: -3, face: 1, headX: 1.5, headY: 1, ghost: 1 }),
    ],
  },

  // ---- HURT: knocked back, stumble, 15 frames (dur .25) ----
  hurt: {
    dur: 0.25,
    keys: [
      K(0, { x: -4, lift: -1, crouch: 2, lean: -6, hipX: -1, headX: -2, headY: 1.5, ahx: -2, ahy: 2, sw: -140, bhx: -6, bhy: 2, offFront: 1, flx: -1, blx: 1, fly: -3, bly: 0, face: 2, hairX: -6, hairY: 8, capeX: 3, capeY: -1, ribX: 2, ribY: 2, glint: 0, guardFx: 0, ghost: 0, bld: 1, smear: 0, glow: 0,
        F: { ahx: -5, ahy: 4, sw: -160, bhx: 4, bhy: 5, fly: -2, bly: 0 }, B: { ahx: -5, ahy: 3, sw: -150, bhx: 4, bhy: 5, fly: -2, bly: 0 } }),
      K(2, { x: -7, lift: 0, crouch: 4, lean: -8, ahx: -4, ahy: 4, sw: -120, bhx: -7, bhy: 4, flx: -3, blx: 3, fly: -4, bly: 0, face: 2, hairX: 0, hairY: 10, capeX: 5, capeY: 1, ribX: 4, headX: -1 }, 'out'),
      K(5, { x: -6, lift: 0, crouch: 6, lean: -3, hipX: -1, ahx: 1, ahy: 9, sw: 140, bhx: -3, bhy: 9, offFront: 0, flx: -1, blx: 4, fly: 0, bly: 0, face: 2, hairX: -8, hairY: 11, capeX: 1, ribX: 0, headX: 0, headY: 0.5 }),
      K(8, { x: -4, crouch: 4, lean: 1, ahx: 3, ahy: 11, sw: 150, bhx: -1, bhy: 11, offFront: 0, flx: 1, blx: 1, face: 0, hairX: -13, hairY: 11, capeX: -2, ribX: -2, headY: 0 }),
      K(11, { x: -1, crouch: 2, lean: 0, flx: 1, blx: 0, ahx: 4, ahy: 12, sw: 156, face: 0, hairX: -15, hairY: 12, capeX: -2.5, ribX: -4 }),
      K(15, { x: 0, crouch: 1, lean: 0, flx: 1, blx: -1, ahx: 4.5, ahy: 11.5, sw: 150, bhx: 0, bhy: 12.5, face: 0, hairX: -15, hairY: 12, capeX: -2.5, ribX: -4, headX: 0,
        F: { ahx: 6, ahy: 12, sw: 104, bhx: -1, bhy: 12.5, fly: 0, bly: 0 }, B: { ahx: 6.5, ahy: 12, sw: 78, bhx: -1.5, bhy: 12.5, fly: 0, bly: 0 } }),
    ],
  },

  // ---- FLIP: form-swap shimmy, 7 frames (dur .12) ----
  flip: {
    dur: 0.12,
    keys: [
      K(0, { x: 0, lift: 0, crouch: 1, lean: 0, ahx: 4.5, ahy: 11.5, sw: 150, bhx: 0, bhy: 12.5, offFront: 0, hairX: -15, hairY: 12, capeX: -2.5, capeY: 0, ribX: -4, ribY: 2, face: 0, glow: 0, glint: 0, hand: 0, headX: 0, headY: 0, flx: 1, blx: -1, smear: 0, lockX: -1.2, lockY: 12.5,
        F: { ahx: 6, ahy: 12, sw: 104, bhx: -1, bhy: 12.5 }, B: { ahx: 6.5, ahy: 12, sw: 78, bhx: -1.5, bhy: 12.5 } }),
      K(1, { crouch: 5, lift: -1, lean: 0, ahx: 6, ahy: 4, sw: 100, bhx: -6, bhy: 4, offFront: 1, hairX: -10, hairY: 6, capeX: -6, capeY: -3, face: 1, glow: 0.5, lockX: 1, lockY: 6,
        F: { ahx: 9, ahy: 4, sw: 60, bhx: -7, bhy: 4, offFront: 1 }, B: { ahx: 9, ahy: 3, sw: 70, bhx: -7, bhy: 4, offFront: 1 } }, 'out'),
      K(3, { crouch: 6, lift: -3, ahx: 9, ahy: 0, sw: 40, bhx: -8, bhy: 0, hairX: -4, hairY: 2, capeX: 0, capeY: -4, ribX: 0, ribY: -3, face: 1, glow: 1, glint: 1, headY: -1,
        F: { ahx: 11, ahy: -4, sw: 10, bhx: -10, bhy: -4 }, B: { ahx: 11, ahy: -5, sw: 20, bhx: -10, bhy: -4 } }, 'lin'),
      K(5, { crouch: 3, lift: -1, ahx: 6, ahy: 8, sw: 110, bhx: -4, bhy: 8, hairX: -13, hairY: 9, capeX: -4, capeY: 0, face: 0, glow: 0.3, glint: 0, headY: 0, ribX: -3, ribY: 1, lockX: -1, lockY: 10, offFront: 1,
        F: { ahx: 8, ahy: 8, sw: 80, bhx: -5, bhy: 8 }, B: { ahx: 8, ahy: 7, sw: 84, bhx: -5, bhy: 8 } }),
      K(7, { crouch: 1, lift: 0, lean: 0, ahx: 4.5, ahy: 11.5, sw: 150, bhx: 0, bhy: 12.5, offFront: 0, hairX: -15, hairY: 12, capeX: -2.5, capeY: 0, ribX: -4, ribY: 2, face: 0, glow: 0, lip: 0,
        F: { ahx: 6, ahy: 12, sw: 104, bhx: -1, bhy: 12.5 }, B: { ahx: 6.5, ahy: 12, sw: 78, bhx: -1.5, bhy: 12.5 } }),
    ],
  },

  // ---- DEAD: crumple + dissolve into petals / ink, 51 frames (.85s) @30fps ----
  dead: {
    dur: 0.85, fps: 30,
    keys: [
      K(0, { x: -3, lift: 0, crouch: 2, lean: -5, hipX: 0, ahx: 0, ahy: 4, sw: -130, bhx: -5, bhy: 3, offFront: 1, face: 2, hairX: -8, hairY: 9, capeX: 2, flx: 1, blx: -1, fly: 0, bly: 0, headX: -1, headY: 1, dissolve: 0, bld: 1, glow: 0, glint: 0, guardFx: 0, ghost: 0, smear: 0, lift: 0,
        F: { ahx: -4, ahy: 4, sw: -160, bhx: 4, bhy: 5 }, B: { ahx: -4, ahy: 3, sw: -150, bhx: 4, bhy: 5 } }),
      K(4, { x: -2, crouch: 8, lean: 2, ahx: 3, ahy: 10, sw: 120, bhx: 2, bhy: 10, face: 2, hairX: -10, hairY: 12, capeX: -1, flx: 1, blx: -4, fly: -2, bly: -2, headX: 0, headY: 0.6,
        F: { ahx: 5, ahy: 9, sw: 80, bhx: -2, bhy: 10 }, B: { ahx: 5, ahy: 8, sw: 100, bhx: -2, bhy: 10 } }, 'out'),
      K(8, { x: -2, crouch: 12, lean: 5, ahx: 5, ahy: 12, sw: 100, bhx: 4, bhy: 13, offFront: 1, face: 2, hairX: -10, hairY: 14, capeX: -3, capeY: 2, headY: 1.5, flx: 2, blx: -7, fly: -1, bly: -5, dissolve: 0.02,
        F: { ahx: 8, ahy: 8, sw: 120, bhx: -6, bhy: 8, flx: 2, blx: -2, fly: 0, bly: -3 }, B: { ahx: 8, ahy: 7, sw: 110, bhx: -6, bhy: 8, flx: 2, blx: -2 } }, 'out'),
      K(14, { crouch: 13, lean: 8, headX: 1, headY: 2.5, ahx: 6, ahy: 14, sw: 88, bhx: 5, bhy: 15, hairX: -12, hairY: 15, capeX: -4, capeY: 2, dissolve: 0.10 }, 'out'),
      K(22, { crouch: 14, lean: 9, headY: 3.5, bld: 0.4, dissolve: 0.34, hairX: -12, hairY: 15, ahx: 7, ahy: 15, bhx: 6, bhy: 15, sw: 70 }, 'lin'),
      K(34, { crouch: 15, lean: 10, headY: 4, bld: 0, dissolve: 0.66, hairX: -13, hairY: 15 }, 'lin'),
      K(44, { dissolve: 0.93, bld: 0, headY: 5, lean: 10 }, 'lin'),
      K(51, { dissolve: 1.0, bld: 0 }, 'lin'),
    ],
  },

  // ---- CHARGE: held heavy charge stance, 8 frame loop (.4s) ----
  charge: {
    loop: true, cycle: 0.4, fps: 20,
    keys: [
      K(0.0, { x: -3, crouch: 7, lean: -4, hipX: -1, ahx: -5, ahy: 5, sw: 172, bhx: 2, bhy: 2, offFront: 1, flx: 3, blx: -4, bly: -2, bly2: 0, face: 1, hairX: -11, hairY: 9, capeX: -2, glow: 0.35, headX: -1, headY: 0.5, bwide: 1.5, smear: 0, lift: 0, gface: 0,
        F: { ahx: 6, ahy: 3, sw: 30, bhx: 0, bhy: 6, offFront: 1, flx: 2, bly: 0, smear: 0 }, B: { ahx: 6, ahy: 2, sw: 50, bhx: 0, bhy: 6, offFront: 1, flx: 2, bly: 0, smear: 0 } }),
      K(0.25, { crouch: 8, lean: -5, ahx: -6, ahy: 5.5, sw: 175, glow: 0.75, hairX: -13, hairY: 8, capeX: -4, bwide: 1.3, bhx: 2, bhy: 2,
        F: { ahx: 7, ahy: 3, sw: 26 }, B: { ahx: 7, ahy: 2, sw: 46 } }),
      K(0.5, { crouch: 8, lean: -5, ahx: -6.5, ahy: 5, sw: 176, glow: 1, hairX: -10, hairY: 10, capeX: -1, bwide: 1.35, headX: -1.2,
        F: { ahx: 8, ahy: 4, sw: 24 }, B: { ahx: 8, ahy: 3, sw: 44 } }),
      K(0.75, { crouch: 7, lean: -4, ahx: -5, ahy: 5, sw: 172, glow: 0.65, hairX: -12, hairY: 9, capeX: -3, bwide: 1.25, headX: -0.8,
        F: { ahx: 6.5, ahy: 3, sw: 30 }, B: { ahx: 6.5, ahy: 2, sw: 50 } }),
      K(1.0, { crouch: 7, lean: -4, ahx: -5, ahy: 5, sw: 172, glow: 0.35, hairX: -11, hairY: 9, capeX: -2, bwide: 1.5, headX: -1, bhx: 2, bhy: 2,
        F: { ahx: 6, ahy: 3, sw: 30 }, B: { ahx: 6, ahy: 2, sw: 50 } }),
    ],
  },
};
HINA_CLIPS.light2.keys[0].e = null;

const HINA_SAKURA_CFG = { pal: HINA_PAL_S, thief: false, orn: 'petal', shadowW: 1.0 };
const HINA_INK_CFG = { pal: HINA_PAL_I, thief: false, orn: 'fox', shadowW: 1.0 };
const HINA_SAKURA_ELITE = Object.assign({}, HINA_SAKURA_CFG, { elite: true, shadowW: 1.06 });
const HINA_INK_ELITE = Object.assign({}, HINA_INK_CFG, { elite: true, shadowW: 1.06 });

// optional weapon selector: 0 katana (default), 1 tessen fan, 2 odachi
function huWeaponOf(pose) {
  const w = (pose && pose.weapon) | 0;
  return (w === 1 || w === 2) ? w : 0;
}
function hinaDraw(fb, p, pose, view, face) {
  const cfg = pose.form ? (pose.elite ? HINA_INK_ELITE : HINA_INK_CFG) : (pose.elite ? HINA_SAKURA_ELITE : HINA_SAKURA_CFG);
  huDraw(fb, p, view, cfg, huWeaponOf(pose));
}

ACTORS.hina = {
  cw: 176, ch: 128, ox: 88, oy: 108,
  base: HINA_BASE,
  clips: compileActor({ base: HINA_BASE, clips: HINA_CLIPS }),
  draw: hinaDraw,
  variantKey(pose) { return (pose.form ? 1 : 0) + '' + huWeaponOf(pose); },
};


// ---- 12-thief.js ----
// ===========================================================================
// MIRROR THIEF — dark mirrored Hina. Violet/black/steel, glowing eyes,
// mirror-shard blade. Used as both elite mirror-shade and sanctum boss.
// ===========================================================================
const THIEF_PAL = {
  hair0: '#6a62a6', hair1: '#a79ee0', hair2: '#dcd6ff', hairHi: '#ffffff',
  haori0: '#120e22', haori1: '#231b44', haori2: '#3a2c70', haoriHi: '#6a52c8',
  sleeve: '#2e2458', sleeveShade: '#1c1638', sleeveBack: '#15112c', sleeveHi: '#5a48b8',
  collar0: '#5a5a8a', collar1: '#d8d4f0', collar2: '#f4f2ff',
  hakama0: '#0b0b1a', hakama1: '#14142c', hakama2: '#242450', hakama3: '#3e3e86', hem: '#7d5cff',
  obi: '#5a48c8', obi0: '#2a2266', obiHi: '#b9a6ff',
  gold: '#9a8cf0', goldHi: '#e6dcff',
  ribbon: '#7d5cff', ribbon0: '#3a2c8a',
  skin0: '#9a90b8', skin1: '#cfc6e2', skin2: '#ece6f8',
  iris: '#c4b8ff', irisHi: '#ffffff', pupil: '#2a1a6a', lash: '#15102c', brow: '#7a72b0', eyeWhite: '#ece8ff',
  eyeGlow: '#c9a8ff', eyeCore: '#ffffff',
  mouth: '#6a5a8a', mouthIn: '#2a1436', tongue: '#a85878',
  tabi: '#1c1a34', tabi0: '#0e0c1c', sole: '#07070f', strap: '#7d5cff',
  hilt: '#241e4a', hilt2: '#7d5cff', guard: '#8a7ad8', guardHi: '#e6dcff',
  blade0: '#3c2fb0', blade1: '#8f7dff', blade2: '#e6dcff', bladeHi: '#ffffff', shardGlow: '#1e1760', bladeGlow: null,
  slashCore: '#ffffff', slashMid: '#b9a6ff', slashOut: '#7d5cff',
  mote: '#c9b8ff', moteCore: '#ffffff', guardCol: '#c9a8ff', orn: '#9fe8ff', ornHi: '#ffffff',
  rim: '#bfe2ff',
};
const THIEF_PAL_R = Object.assign({}, THIEF_PAL, {
  hair0: '#a05a8a', hair1: '#d090c0', hair2: '#ffd6f0', hairHi: '#ffffff',
  haori0: '#2a0a24', haori1: '#4a1038', haori2: '#7a1a54', haoriHi: '#d44a9a',
  sleeve: '#5a1444', sleeveShade: '#3a0c30', sleeveBack: '#2a0822', sleeveHi: '#a02c78',
  collar0: '#8a5a8a', collar1: '#f0d0ec', collar2: '#fff4ff',
  hakama0: '#14081c', hakama1: '#241030', hakama2: '#3c1a52', hakama3: '#6a2a88', hem: '#ff5a8a',
  obi: '#c0306a', obi0: '#6a1840', obiHi: '#ffb6d6',
  gold: '#ff7ab0', goldHi: '#ffe0f0',
  ribbon: '#ff5a8a', ribbon0: '#8a1f4a',
  eyeGlow: '#ff5a7a', eyeCore: '#fff0f4',
  strap: '#ff5a8a', hilt2: '#ff5a8a', guard: '#d060a8', guardHi: '#ffe0f0',
  blade0: '#8a1f5a', blade1: '#ff7ab0', blade2: '#ffe0f0', shardGlow: '#5a1038',
  slashCore: '#ffffff', slashMid: '#ff8ac0', slashOut: '#ff4a8a',
  mote: '#ff8ac0', moteCore: '#ffffff', guardCol: '#ff7ab0', orn: '#ffd6f0',
  rim: '#d6f0ff',
});

const THIEF_BASE = Object.assign({}, HINA_BASE, {
  bladeL: 27, hairX: -16, hairY: 12, form: 1, smr2: 0, sb0: 0, sb1: 0,
  F: { ahx: 8, ahy: 11, sw: 76, bhx: -1, bhy: 12.5, flx: 0, blx: 0, sa0: 0, sa1: 0, smrR: 36, smrX: 0, smrY: 2 },
  B: { ahx: 8, ahy: 11, sw: 100, bhx: -1.5, bhy: 12.5, flx: 0, blx: 0, sa0: 0, sa1: 0, smrR: 36, smrX: 0, smrY: 2 },
});
delete THIEF_BASE.smrR; THIEF_BASE.smrR = 36;

const THIEF_EXTRA = {
  // ---- COUNTER: mirror stance, shard upright in front, ward glyph (loop .6s) ----
  counter: {
    loop: true, cycle: 0.6, fps: 15,
    keys: [
      K(0.0, { x: 0, crouch: 3, lean: 1, hipX: 0, ahx: 8, ahy: -2, sw: -90, bhx: 7, bhy: -2, offFront: 1, guardFx: 0.9, glint: 0.6, hairX: -14, hairY: 12, capeX: -5, face: 1, flx: 3, blx: -3, headX: 0, headY: 0, lift: 0, bwide: 1.1, smear: 0, glow: 0.2, dissolve: 0, ghost: 0, blink: 0, castFx: 0,
        F: { ahx: 1, ahy: -3, sw: -90, bhx: -6, bhy: 0, offFront: 1, flx: 1, blx: -1, smear: 0 }, B: { ahx: 1, ahy: -3, sw: -90, bhx: -6, bhy: 0, offFront: 1, flx: 1, blx: -1, smear: 0 } }),
      K(0.5, { crouch: 4, ahx: 8.5, ahy: -1, sw: -86, guardFx: 1, glint: 0.95, glow: 0.45, hairX: -15.5, hairY: 13, capeX: -6.5,
        F: { ahx: 1.4, ahy: -2, sw: -86 }, B: { ahx: 1.4, ahy: -2, sw: -86 } }, 'out'),
      K(1.0, { crouch: 3, ahx: 8, ahy: -2, sw: -90, guardFx: 0.9, glint: 0.6, glow: 0.2, hairX: -14, hairY: 12, capeX: -5,
        F: { ahx: 1, ahy: -3, sw: -90 }, B: { ahx: 1, ahy: -3, sw: -90 } }),
    ],
  },

  // ---- INTRO: rises out of a mirror puddle, sweeps shard wide (0.8s) ----
  intro: {
    dur: 0.8,
    keys: [
      K(0, { x: 0, lift: -2, crouch: 13, lean: 6, headY: 3, headX: 0, ahx: 6, ahy: 6, sw: 120, bhx: 4, bhy: 8, offFront: 1, face: 2, hairX: -8, hairY: 16, capeX: -6, capeY: 3, flx: 3, blx: -7, bly: -4, dissolve: 0.24, bld: 1, bwide: 1, smear: 0, sa0: 0, sa1: 0, glint: 0, glow: 0, guardFx: 0, ghost: 0,
        F: { ahx: 5, ahy: 8, sw: 100, bhx: -4, bhy: 9, blx: -2, bly: -3, smear: 0, sa0: 0, sa1: 0 }, B: { ahx: 5, ahy: 8, sw: 80, bhx: -4, bhy: 9, blx: -2, bly: -3, smear: 0, sa0: 0, sa1: 0 } }),
      K(8, { lift: -1, crouch: 8, lean: 4, headY: 1.5, ahx: 5, ahy: 6, sw: 140, dissolve: 0.05, face: 2, flx: 2, blx: -7, bly: -3, hairX: -10, hairY: 15, capeY: 2,
        F: { ahx: 6, ahy: 8, sw: 96 }, B: { ahx: 6, ahy: 8, sw: 84 } }, 'out'),
      K(14, { lift: 0, crouch: 1, lean: 0, headY: 0, ahx: 3, ahy: 8, sw: 150, bhx: 0, bhy: 11, face: 0, hairX: -15, hairY: 12, capeX: -3, capeY: 0, dissolve: 0, flx: 1, blx: -2, bly: 0, offFront: 1, glint: 0,
        F: { ahx: 6, ahy: 9, sw: 90, bhx: -1, bhy: 11 }, B: { ahx: 6, ahy: 9, sw: 92, bhx: -1, bhy: 11 } }, 'out'),
      K(19, { x: 2, lean: 3, crouch: 2, ahx: 9, ahy: 2, sw: 6, bhx: -4, bhy: 6, offFront: 0, glint: 1, hairX: -19, hairY: 8, capeX: -6, flx: 3, blx: -3, face: 1,
        F: { ahx: 11, ahy: 2, sw: 34, bhx: -6, bhy: 6 }, B: { ahx: 11, ahy: 2, sw: 50, bhx: -6, bhy: 6 } }, 'lin'),
      K(28, { x: 2, lean: 2, crouch: 2, ahx: 11, ahy: 4, sw: 28, glint: 0.6, hairX: -16, hairY: 10, capeX: -4,
        F: { ahx: 10, ahy: 5, sw: 58 }, B: { ahx: 10, ahy: 5, sw: 66 } }, 'out'),
      K(40, { x: 0, lean: 0, crouch: 1, ahx: 4, ahy: 11, sw: 150, bhx: 0, bhy: 12.5, glint: 0, hairX: -15, hairY: 12, capeX: -2.5, face: 0, flx: 1, blx: -1, offFront: 0,
        F: { ahx: 8, ahy: 11, sw: 76, bhx: -1, bhy: 12.5, offFront: 0 }, B: { ahx: 8, ahy: 11, sw: 100, bhx: -1.5, bhy: 12.5, offFront: 0 } }),
      K(48, { x: 0, lean: 0, crouch: 1, ahx: 4, ahy: 11, sw: 150, bhx: 0, bhy: 12.5, glint: 0, hairX: -15, hairY: 12, capeX: -2.5, face: 0, flx: 1, blx: -1, offFront: 0 }),
    ],
  },

  // ---- TELL (default: shade-dash coil / blink coil) ----
  tell: {
    dur: 0.5,
    keys: [
      K(0, { x: 0, lift: 0, crouch: 1, lean: 0, hipX: 0, ahx: 4, ahy: 11, sw: 150, bhx: 0, bhy: 12.5, offFront: 0, face: 0, hairX: -15, hairY: 12, capeX: -2.5, capeY: 0, glow: 0, glint: 0, guardFx: 0, smear: 0, smr2: 0, bwide: 1, flx: 1, blx: -1, bly: 0, fly: 0, headX: 0, headY: 0,
        F: { ahx: 8, ahy: 11, sw: 76, bhx: -1, bhy: 12.5, offFront: 0, smear: 0, sa0: 0, sa1: 0 }, B: { ahx: 8, ahy: 11, sw: 100, bhx: -1.5, bhy: 12.5, offFront: 0, smear: 0, sa0: 0, sa1: 0 } }),
      K(14, { x: -3, crouch: 6, lean: -4, hipX: -1, headX: -1, ahx: -5, ahy: 4, sw: 172, bhx: 3, bhy: 3, offFront: 1, face: 1, hairX: -11, hairY: 9, capeX: -1, glow: 0.35, flx: 2, blx: -3, bly: -1, bwide: 1.2,
        F: { ahx: 7, ahy: 3, sw: 34, bhx: 0, bhy: 6, offFront: 1, flx: 2, bly: -1 }, B: { ahx: 7, ahy: 3, sw: 46, bhx: 0, bhy: 6, offFront: 1, flx: 2, bly: -1 } }, 'out'),
      K(24, { crouch: 7, lean: -5, x: -4, ahx: -6, ahy: 4, sw: 176, glow: 0.85, hairX: -13, hairY: 8, capeX: -4, headX: -1.5, bwide: 1.35,
        F: { ahx: 8, ahy: 3, sw: 28 }, B: { ahx: 8, ahy: 3, sw: 40 } }, 'out'),
      K(30, { crouch: 7, lean: -5, x: -4, ahx: -6, ahy: 4, sw: 176, glow: 1, hairX: -13, hairY: 8, capeX: -4, headX: -1.5, bwide: 1.35,
        F: { ahx: 8, ahy: 3, sw: 28 }, B: { ahx: 8, ahy: 3, sw: 40 } }),
    ],
  },
  // twin-cut tell: shard cocked high across shoulder, off hand forward
  tell_1: {
    dur: 0.42,
    keys: [
      K(0, { x: 0, crouch: 3, lean: 1, hipX: 0, ahx: 2, ahy: 4, sw: 140, bhx: 2, bhy: 6, offFront: 1, face: 1, hairX: -15, hairY: 12, capeX: -3, capeY: 0, glow: 0.2, glint: 0, guardFx: 0, smear: 0, smr2: 0, bwide: 1.1, flx: 2, blx: -2, bly: 0, fly: 0,
        F: { ahx: 8, ahy: 6, sw: 50, bhx: -3, bhy: 8 }, B: { ahx: 8, ahy: 6, sw: 64, bhx: -3, bhy: 8 } }),
      K(12, { x: -1, crouch: 5, lean: -2, ahx: -4, ahy: -1, sw: -140, bhx: 5, bhy: 1, offFront: 1, glow: 0.6, glint: 0.4, hairX: -12, hairY: 10, capeX: -4, flx: 2, blx: -3,
        F: { ahx: 7, ahy: -5, sw: -62, bhx: -5, bhy: 2 }, B: { ahx: 7, ahy: -5, sw: -54, bhx: -5, bhy: 2 } }, 'out'),
      K(20, { crouch: 6, lean: -3, x: -2, ahx: -5, ahy: -2, sw: -146, glow: 0.95, glint: 1, hairX: -11, hairY: 9, capeX: -5, bwide: 1.3,
        F: { ahx: 8, ahy: -6, sw: -68 }, B: { ahx: 8, ahy: -6, sw: -60 } }, 'out'),
      K(25, { crouch: 6, lean: -3, x: -2, ahx: -5, ahy: -2, sw: -146, glow: 1, glint: 0.9, hairX: -11, hairY: 9, capeX: -5, bwide: 1.3,
        F: { ahx: 8, ahy: -6, sw: -68 }, B: { ahx: 8, ahy: -6, sw: -60 } }),
    ],
  },
  // mirror-ring tell: arms spread, glyph blooming
  tell_2: {
    dur: 0.5,
    keys: [
      K(0, { x: 0, crouch: 2, lean: 0, hipX: 0, ahx: 6, ahy: 4, sw: 60, bhx: -4, bhy: 5, offFront: 1, face: 1, hairX: -15, hairY: 11, capeX: -3, capeY: 0, glow: 0.2, glint: 0, guardFx: 0.3, smear: 0, smr2: 0, bwide: 1.1, flx: 2, blx: -2, bly: 0, fly: 0, headY: 0, lockX: -1.2, lockY: 12.5,
        F: { ahx: 7, ahy: 2, sw: 60, bhx: -6, bhy: 2 }, B: { ahx: 7, ahy: 2, sw: 70, bhx: -6, bhy: 2 } }),
      K(16, { x: 0, lift: -1, crouch: 2, lean: 0, ahx: 9, ahy: -6, sw: -70, bhx: -7, bhy: -4, offFront: 1, glow: 0.7, guardFx: 1, hairX: -10, hairY: 6, capeX: -4, capeY: -4, lockX: 3, lockY: 7, face: 1,
        F: { ahx: 6, ahy: -8, sw: -56, bhx: -6, bhy: -8 }, B: { ahx: 6, ahy: -8, sw: -46, bhx: -6, bhy: -8 } }, 'out'),
      K(26, { lift: -2, ahx: 10, ahy: -7, sw: -72, bhx: -8, bhy: -5, glow: 1, guardFx: 1.1, glint: 1, hairX: -7, hairY: 4, capeX: -5, capeY: -6, face: 1 }, 'out'),
      K(30, { lift: -2, ahx: 10, ahy: -7, sw: -72, bhx: -8, bhy: -5, glow: 1, guardFx: 1.1, glint: 0.9, hairX: -7, hairY: 4, capeX: -5, capeY: -6 }),
    ],
  },
  // counter tell: same stance as counter
  tell_3: {
    dur: 0.5,
    keys: [
      K(0, { x: 0, lift: 0, crouch: 3, lean: 1, hipX: 0, ahx: 8, ahy: -2, sw: -90, bhx: 7, bhy: -2, offFront: 1, guardFx: 0.9, glint: 0.6, hairX: -14, hairY: 12, capeX: -5, face: 1, flx: 3, blx: -3, headX: 0, headY: 0, glow: 0.2, smear: 0, smr2: 0, bwide: 1.1, bly: 0, fly: 0,
        F: { ahx: 1, ahy: -3, sw: -90, bhx: -6, bhy: 0, offFront: 1, flx: 1, blx: -1 }, B: { ahx: 1, ahy: -3, sw: -90, bhx: -6, bhy: 0, offFront: 1, flx: 1, blx: -1 } }),
      K(20, { crouch: 4, ahx: 8.5, ahy: -1, sw: -86, guardFx: 1, glint: 1, glow: 0.6, hairX: -15.5, hairY: 13, capeX: -6.5,
        F: { ahx: 1.4, ahy: -2, sw: -86 }, B: { ahx: 1.4, ahy: -2, sw: -86 } }, 'out'),
      K(30, { crouch: 4, ahx: 8.5, ahy: -1, sw: -86, guardFx: 1, glint: 0.9, glow: 0.7, hairX: -15.5, hairY: 13, capeX: -6.5 }),
    ],
  },

  // ---- STRIKE (default / mv0 / mv4: dash slash) ----
  strike: {
    dur: 0.15,
    keys: [
      K(0, { x: -2, lift: 0, crouch: 6, lean: 2, hipX: -1, ahx: 2, ahy: 3, sw: 150, bhx: 3, bhy: 5, offFront: 1, face: 1, hairX: -12, hairY: 8, capeX: -2, smear: 0, smr2: 0, bwide: 1.3, glow: 0.6, flx: 2, blx: -3, bly: -1, slide: 0,
        F: { ahx: 6, ahy: 3, sw: 60, bhx: 0, bhy: 6, smear: 0, sa0: 0, sa1: 0, sa0b: 0, sa1b: 0 }, B: { ahx: 6, ahy: 3, sw: 70, bhx: 0, bhy: 6, smear: 0, sa0: 0, sa1: 0 } }),
      K(2, { x: 6, lift: 0, crouch: 5, lean: 8, ahx: 9, ahy: 3, sw: -30, bhx: -6, bhy: 5, offFront: 0, smear: 1, sa0: -112, sa1: 22, smrR: 35, hairX: -26, hairY: 4, capeX: -12, capeY: -1, flx: 7, blx: -5, bly: -3, bwide: 1.4, glow: 0.3,
        F: { ahx: 3, ahy: 1, sw: 50, bhx: -5, bhy: 6, smear: 1, sa0: -110, sa1: 46, smrX: 0, smrY: 4, offFront: 0, flx: 4, bly: -3 }, B: { ahx: 3, ahy: 1, sw: 62, bhx: -5, bhy: 6, smear: 1, sa0: -46, sa1: -190, smrX: 0, smrY: -2, offFront: 0, flx: 4, bly: -3 } }, 'lin'),
      K(4, { x: 12, lift: -1, crouch: 6, lean: 9, hipX: 1, ahx: 17, ahy: 4, sw: 12, bhx: -8, bhy: 7, smear: 0, flx: 9, blx: -6, bly: -4, hairX: -30, hairY: 3, capeX: -15, capeY: -2, bwide: 1.1, glow: 0, headX: 1.5, headY: 0.4,
        F: { ahx: 6, ahy: 8, sw: 88, bhx: -5, bhy: 9, smear: 0 }, B: { ahx: 6, ahy: 7, sw: 76, bhx: -5, bhy: 9, smear: 0 } }, 'lin'),
      K(6, { x: 12, lift: -1, crouch: 7, lean: 10, ahx: 17, ahy: 7, sw: 28, bhx: -8, bhy: 8, hairX: -28, hairY: 5, capeX: -13, bwide: 1,
        F: { ahx: 7, ahy: 10, sw: 98, bhx: -5, bhy: 9 }, B: { ahx: 7, ahy: 9, sw: 86, bhx: -5, bhy: 9 } }),
      K(9, { x: 4, lift: 0, crouch: 3, lean: 2, hipX: 0, ahx: 8, ahy: 9, sw: 110, bhx: -2, bhy: 11, flx: 4, blx: -3, bly: 0, hairX: -17, hairY: 11, capeX: -5, capeY: 0, face: 0, headX: 0.4, headY: 0, offFront: 0,
        F: { ahx: 8, ahy: 10, sw: 84, bhx: -1, bhy: 12 }, B: { ahx: 8, ahy: 10, sw: 96, bhx: -1, bhy: 12 } }),
    ],
  },
  // twin cut: crossing X slashes
  strike_1: {
    dur: 0.12,
    keys: [
      K(0, { x: -1, lift: 0, crouch: 5, lean: -2, hipX: 0, ahx: -4, ahy: -1, sw: -140, bhx: 5, bhy: 1, offFront: 1, face: 1, hairX: -12, hairY: 10, capeX: -4, smear: 0, smr2: 0, bwide: 1.3, glow: 0.6, flx: 2, blx: -3, bly: 0,
        F: { ahx: 7, ahy: -5, sw: -62, bhx: -5, bhy: 2, smear: 0, sa0: 0, sa1: 0, smr2: 0, sb0: 0, sb1: 0 }, B: { ahx: 7, ahy: -5, sw: -54, bhx: -5, bhy: 2, smear: 0, sa0: 0, sa1: 0, smr2: 0, sb0: 0, sb1: 0 } }),
      K(1, { x: 3, crouch: 5, lean: 4, ahx: 6, ahy: 0, sw: -28, bhx: -5, bhy: 4, offFront: 0, smear: 1, sa0: -120, sa1: 36, smrR: 36, smr2: 1, sb0: 118, sb1: -36, hairX: -20, hairY: 6, capeX: -8, flx: 5, blx: -4, bly: -2, bwide: 1.4, glow: 0.3,
        F: { ahx: 4, ahy: -2, sw: 40, bhx: -4, bhy: 4, smear: 1, sa0: -130, sa1: 44, smrX: 0, smrY: 4, smr2: 1, sb0: 130, sb1: -44, offFront: 0, flx: 3, bly: -2 }, B: { ahx: 4, ahy: -2, sw: 56, bhx: -4, bhy: 4, smear: 1, sa0: -50, sa1: -196, smrX: 0, smrY: -2, smr2: 1, sb0: 50, sb1: 196, offFront: 0, flx: 3, bly: -2 } }, 'lin'),
      K(2, { x: 6, crouch: 6, lean: 5, ahx: 13, ahy: -4, sw: -36, bhx: -10, bhy: 5, smear: 0, flx: 7, blx: -5, bly: -3, hairX: -24, hairY: 5, capeX: -10, bwide: 1.2, glow: 0, headX: 1,
        F: { ahx: 12, ahy: -3, sw: -30, bhx: -11, bhy: 4, smear: 0 }, B: { ahx: 12, ahy: -3, sw: -22, bhx: -11, bhy: 4, smear: 0 } }, 'lin'),
      K(4, { x: 6, crouch: 6, lean: 5, ahx: 13, ahy: 5, sw: 34, bhx: 6, bhy: 6, offFront: 1, hairX: -21, hairY: 7, capeX: -8, bwide: 1.1,
        F: { ahx: 12, ahy: 6, sw: 40, bhx: 9, bhy: 4 }, B: { ahx: 12, ahy: 6, sw: 46, bhx: 9, bhy: 4 } }),
      K(7, { x: 3, crouch: 3, lean: 2, ahx: 9, ahy: 8, sw: 96, bhx: -3, bhy: 10, offFront: 0, flx: 4, blx: -3, bly: 0, hairX: -17, hairY: 10, capeX: -5, face: 0, headX: 0.4,
        F: { ahx: 8, ahy: 10, sw: 84, bhx: -1, bhy: 12 }, B: { ahx: 8, ahy: 10, sw: 96, bhx: -1, bhy: 12 } }),
    ],
  },
  // mirror ring release: arms thrown wide, orb bloom
  strike_2: {
    dur: 0.16,
    keys: [
      K(0, { x: 0, lift: -2, crouch: 2, lean: 0, hipX: 0, ahx: 6, ahy: -4, sw: -60, bhx: -5, bhy: -2, offFront: 1, face: 1, hairX: -7, hairY: 4, capeX: -5, capeY: -6, glow: 1, glint: 0.8, guardFx: 1, smear: 0, smr2: 0, bwide: 1.2, flx: 2, blx: -2, bly: 0, lockX: 3, lockY: 7,
        F: { ahx: 5, ahy: -6, sw: -56, bhx: -5, bhy: -6, smear: 0, sa0: 0, sa1: 0 }, B: { ahx: 5, ahy: -6, sw: -46, bhx: -5, bhy: -6, smear: 0, sa0: 0, sa1: 0 } }),
      K(2, { lift: -3, x: 2, ahx: 12, ahy: -8, sw: -30, bhx: -11, bhy: -6, glow: 1, glint: 1, guardFx: 1.25, hairX: -24, hairY: 4, capeX: -12, capeY: -7, smear: 1, sa0: 70, sa1: 300, smrR: 37, smrW: 6.5, bwide: 1.3, lockX: 5, lockY: 4,
        F: { ahx: 11, ahy: -7, sw: -30, bhx: -11, bhy: -7, smear: 1, sa0: 100, sa1: 330, smrX: 0, smrY: 3, smrW: 6.5, offFront: 1 }, B: { ahx: 11, ahy: -7, sw: -20, bhx: -11, bhy: -7, smear: 1, sa0: 100, sa1: 330, smrX: 0, smrY: 3, smrW: 6.5, offFront: 1 } }, 'lin'),
      K(4, { lift: -2, x: 2, ahx: 13, ahy: -5, sw: -10, bhx: -11, bhy: -4, smear: 0, glow: 0.7, glint: 0.7, guardFx: 1.2, sa0: 0, sa1: 0,
        F: { ahx: 12, ahy: -3, sw: -4, bhx: -11, bhy: -3, smear: 0 }, B: { ahx: 12, ahy: -3, sw: 8, bhx: -11, bhy: -3, smear: 0 } }),
      K(9, { lift: 0, x: 1, crouch: 3, lean: 1, ahx: 9, ahy: 6, sw: 70, bhx: -5, bhy: 8, glow: 0.2, glint: 0, guardFx: 0.3, hairX: -16, hairY: 10, capeX: -5, capeY: -1, lockX: -1, lockY: 11, face: 0,
        F: { ahx: 8, ahy: 8, sw: 76, bhx: -2, bhy: 10 }, B: { ahx: 8, ahy: 8, sw: 92, bhx: -2, bhy: 10 } }),
    ],
  },
  // mirror rain: arms high then sweep down
  strike_5: {
    dur: 0.16,
    keys: [
      K(0, { x: 0, lift: -2, crouch: 2, lean: -1, hipX: 0, ahx: 4, ahy: -16, sw: -76, bhx: 2, bhy: -14, offFront: 1, face: 1, hairX: -8, hairY: 4, capeX: -4, capeY: -6, glow: 1, glint: 1, guardFx: 1, smear: 0, smr2: 0, bwide: 1.2, flx: 2, blx: -2, bly: 0,
        F: { ahx: 3, ahy: -17, sw: -90, bhx: -3, bhy: -16, smear: 0, sa0: 0, sa1: 0 }, B: { ahx: 3, ahy: -17, sw: -90, bhx: -3, bhy: -16, smear: 0, sa0: 0, sa1: 0 } }),
      K(2, { x: 2, crouch: 4, lean: 5, ahx: 11, ahy: 2, sw: 44, bhx: -8, bhy: 3, glow: 0.7, glint: 0, guardFx: 0.8, smear: 1, sa0: -70, sa1: 78, smrR: 36, hairX: -22, hairY: 6, capeX: -10, flx: 5, blx: -3, bwide: 1.3,
        F: { ahx: 9, ahy: 6, sw: 76, bhx: -9, bhy: 6, smear: 1, sa0: -140, sa1: 44, smrX: 0, smrY: 4, offFront: 1 }, B: { ahx: 9, ahy: 4, sw: 66, bhx: -9, bhy: 6, smear: 1, sa0: -40, sa1: -206, smrX: 0, smrY: 2, offFront: 1 } }, 'lin'),
      K(4, { x: 2, crouch: 5, lean: 6, ahx: 11, ahy: 7, sw: 70, bhx: -8, bhy: 7, smear: 0, glow: 0.3, guardFx: 0.3, sa0: 0, sa1: 0,
        F: { ahx: 8, ahy: 10, sw: 90, bhx: -7, bhy: 9, smear: 0 }, B: { ahx: 8, ahy: 8, sw: 80, bhx: -7, bhy: 9, smear: 0 } }),
      K(9, { x: 1, crouch: 3, lean: 2, ahx: 8, ahy: 9, sw: 100, bhx: -3, bhy: 10, glow: 0, hairX: -17, hairY: 10, capeX: -5, face: 0,
        F: { ahx: 8, ahy: 10, sw: 82, bhx: -1, bhy: 12 }, B: { ahx: 8, ahy: 10, sw: 96, bhx: -1, bhy: 12 } }),
    ],
  },

  // ---- RECOVER (default; used after any strike) ----
  recover: {
    dur: 0.45,
    keys: [
      K(0, { x: 5, lift: 0, crouch: 6, lean: 5, hipX: 1, ahx: 13, ahy: 9, sw: 80, bhx: -6, bhy: 10, offFront: 0, face: 1, headX: 1, headY: 1, hairX: -22, hairY: 9, capeX: -8, capeY: -1, glow: 0, glint: 0, guardFx: 0, smear: 0, smr2: 0, bwide: 1, flx: 7, blx: -4, bly: -2, lockX: -3, lockY: 11,
        F: { ahx: 8, ahy: 10, sw: 92, bhx: -4, bhy: 10, offFront: 0, smear: 0, sa0: 0, sa1: 0 }, B: { ahx: 8, ahy: 9, sw: 84, bhx: -4, bhy: 10, offFront: 0, smear: 0, sa0: 0, sa1: 0 } }),
      K(10, { crouch: 7, lean: 6, headY: 1.5, ahx: 13, ahy: 11, sw: 96, hairX: -18, hairY: 11, capeX: -5, capeY: 0, lockX: -1.5, lockY: 12,
        F: { ahx: 8, ahy: 11, sw: 96 }, B: { ahx: 8, ahy: 10, sw: 92 } }, 'out'),
      K(18, { x: 3, crouch: 5, lean: 3, headX: 0, headY: 0.6, ahx: 10, ahy: 10, sw: 120, bhx: -3, bhy: 11, flx: 4, blx: -3, bly: 0, hairX: -16, hairY: 11, capeX: -3,
        F: { ahx: 8, ahy: 11, sw: 88, bhx: -2, bhy: 12 }, B: { ahx: 8, ahy: 10, sw: 98, bhx: -2, bhy: 12 } }),
      K(27, { x: 0, crouch: 1, lean: 0, headX: 0, headY: 0, ahx: 4, ahy: 11, sw: 150, bhx: 0, bhy: 12.5, flx: 1, blx: -1, hairX: -15, hairY: 12, capeX: -2.5, face: 0, lockX: -1.2, lockY: 12.5,
        F: { ahx: 8, ahy: 11, sw: 76, bhx: -1, bhy: 12.5 }, B: { ahx: 8, ahy: 11, sw: 100, bhx: -1.5, bhy: 12.5 } }),
    ],
  },

  // ---- PHASE SHIFT: mirror shatter, levitates, slams shard down (1.2s) ----
  phaseShift: {
    dur: 1.2,
    keys: [
      K(0, { x: 0, lift: 0, crouch: 1, lean: 0, hipX: 0, ahx: 4, ahy: 11, sw: 150, bhx: 0, bhy: 12.5, offFront: 0, face: 0, hairX: -15, hairY: 12, capeX: -2.5, capeY: 0, glow: 0, glint: 0, guardFx: 0, smear: 0, bwide: 1, flx: 1, blx: -1, bly: 0, fly: 0, headX: 0, headY: 0, lockX: -1.2, lockY: 12.5,
        F: { ahx: 8, ahy: 11, sw: 76, bhx: -1, bhy: 12.5, offFront: 0, smear: 0, sa0: 0, sa1: 0, flx: 0, blx: 0 }, B: { ahx: 8, ahy: 11, sw: 100, bhx: -1.5, bhy: 12.5, offFront: 0, smear: 0, sa0: 0, sa1: 0, flx: 0, blx: 0 } }),
      K(6, { crouch: 7, lean: 2, x: 0, ahx: 4, ahy: 4, sw: -80, bhx: -4, bhy: 4, offFront: 1, glow: 0.3, face: 1, hairX: -12, hairY: 10, capeX: -3,
        F: { ahx: 2, ahy: 4, sw: -80, bhx: -4, bhy: 4, offFront: 1 }, B: { ahx: 2, ahy: 4, sw: -80, bhx: -4, bhy: 4, offFront: 1 } }, 'out'),
      K(13, { lift: -6, crouch: 2, lean: -4, x: 0, ahx: 10, ahy: -10, sw: -40, bhx: -9, bhy: -8, offFront: 1, glow: 1, guardFx: 1, glint: 1, headY: -1, hairX: -8, hairY: 2, capeX: 0, capeY: -6, face: 3, lockX: 2, lockY: 7, flx: 2, fly: -2, blx: -2, bly: -2,
        F: { ahx: 10, ahy: -9, sw: -36, bhx: -9, bhy: -8 }, B: { ahx: 10, ahy: -9, sw: -24, bhx: -9, bhy: -8 } }, 'out'),
      K(23, { lift: -11, crouch: 1, lean: -5, ahx: 11, ahy: -14, sw: -65, bhx: -10, bhy: -12, glow: 1, guardFx: 1.2, glint: 1, hairX: -4, hairY: -4, capeX: 1, capeY: -8, lockX: 4, lockY: 3, face: 3, flx: 3, fly: -4, blx: -3, bly: -4,
        F: { ahx: 8, ahy: -16, sw: -70, bhx: -8, bhy: -15 }, B: { ahx: 8, ahy: -16, sw: -60, bhx: -8, bhy: -15 } }, 'out'),
      K(36, { lift: 0, crouch: 8, lean: 4, x: 1, ahx: 12, ahy: 6, sw: 70, bhx: -8, bhy: 8, offFront: 1, glow: 0.4, guardFx: 0.5, glint: 0.3, hairX: -22, hairY: 9, capeX: -10, capeY: -1, lockX: -2, lockY: 12, face: 1, flx: 4, fly: 0, blx: -5, bly: 0,
        F: { ahx: 9, ahy: 8, sw: 90, bhx: -8, bhy: 8 }, B: { ahx: 9, ahy: 7, sw: 80, bhx: -8, bhy: 8 } }, 'in'),
      K(48, { lift: 0, crouch: 5, lean: 2, x: 0, ahx: 9, ahy: 8, sw: 96, bhx: -4, bhy: 10, glow: 0.3, guardFx: 0.2, glint: 0.1, hairX: -17, hairY: 11, capeX: -5, lockX: -1.5, lockY: 12, face: 1, flx: 3, blx: -3,
        F: { ahx: 8, ahy: 10, sw: 86, bhx: -3, bhy: 11 }, B: { ahx: 8, ahy: 10, sw: 96, bhx: -3, bhy: 11 } }, 'out'),
      K(62, { crouch: 2, lean: 0, x: 0, ahx: 5, ahy: 11, sw: 140, bhx: 0, bhy: 12.5, offFront: 0, glow: 0.1, guardFx: 0, glint: 0, hairX: -15, hairY: 12, capeX: -2.5, capeY: 0, lockX: -1.2, lockY: 12.5, face: 0, flx: 1, blx: -1,
        F: { ahx: 8, ahy: 11, sw: 78, bhx: -1, bhy: 12.5 }, B: { ahx: 8, ahy: 11, sw: 98, bhx: -1.5, bhy: 12.5 } }),
      K(72, { crouch: 1, ahx: 4, ahy: 11, sw: 150, glow: 0, face: 0,
        F: { ahx: 8, ahy: 11, sw: 76 }, B: { ahx: 8, ahy: 11, sw: 100 } }),
    ],
  },

  // ---- BREAK: staggers to a knee, shard planted, head hung (1.5s) ----
  break: {
    dur: 1.5, fps: 30,
    keys: [
      K(0, { x: -3, lift: 0, crouch: 3, lean: -6, hipX: -1, ahx: -2, ahy: 4, sw: -120, bhx: -5, bhy: 4, offFront: 1, face: 2, hairX: -6, hairY: 9, capeX: 3, flx: 1, fly: -1, blx: -1, bly: 0, glow: 0, glint: 0, guardFx: 0, smear: 0, bwide: 1, headX: -1, headY: 1,
        F: { ahx: -3, ahy: 4, sw: -130, bhx: 4, bhy: 5, fly: -1, bly: 0 }, B: { ahx: -3, ahy: 3, sw: -120, bhx: 4, bhy: 5, fly: -1, bly: 0 } }),
      K(7, { x: -1, crouch: 12, lean: 6, hipX: 0, headX: 0, headY: 2.5, ahx: 8, ahy: 12, sw: 95, bhx: 4, bhy: 13, offFront: 1, face: 2, hairX: -10, hairY: 14, capeX: -2, capeY: 2, flx: 2, blx: -7, bly: -4, fly: 0, glow: 0.15,
        F: { ahx: 9, ahy: 8, sw: 88, bhx: 4, bhy: 11, flx: 2, blx: -3, bly: -3 }, B: { ahx: 9, ahy: 7, sw: 72, bhx: 4, bhy: 11, flx: 2, blx: -3, bly: -3 } }, 'out'),
      K(18, { crouch: 14, lean: 8, x: -1, headX: 1, headY: 3.5, ahx: 9, ahy: 13, sw: 88, bhx: 5, bhy: 14, hairX: -12, hairY: 15, capeX: -3, capeY: 3, glow: 0.1, ba: 0 }, 'out'),
      K(34, { crouch: 13.4, lean: 7.4, headY: 3.1, ahx: 9, ahy: 12.6, sw: 90, hairX: -11, hairY: 14.4, capeX: -3.6, glow: 0.25 }, 'out'),
      K(48, { crouch: 14, lean: 8, headY: 3.5, ahx: 9, ahy: 13, sw: 88, hairX: -12, hairY: 15, capeX: -3, glow: 0.1 }, 'out'),
      K(60, { crouch: 13.5, lean: 7.5, headY: 3.2, ahx: 9, ahy: 12.6, sw: 90, hairX: -11, hairY: 14.5, capeX: -3.4, glow: 0.2 }),
      K(75, { crouch: 14, lean: 8, headY: 3.5, ahx: 9, ahy: 13, sw: 88, hairX: -12, hairY: 15, capeX: -3, glow: 0.1 }),
      K(90, { crouch: 14, lean: 8, x: -1, headX: 1, headY: 3.5, ahx: 9, ahy: 13, sw: 88, bhx: 5, bhy: 14, hairX: -12, hairY: 15, capeX: -3, capeY: 3 }),
    ],
  },
};

const THIEF_CLIPS = {
  idle: HINA_CLIPS.idle, run: HINA_CLIPS.run, light1: HINA_CLIPS.light1, light2: HINA_CLIPS.light2, light3: HINA_CLIPS.light3,
  heavy: HINA_CLIPS.heavy, cleave: HINA_CLIPS.cleave, dashatk: HINA_CLIPS.dashatk, cast: HINA_CLIPS.cast, parry: HINA_CLIPS.parry,
  dash: HINA_CLIPS.dash, hurt: HINA_CLIPS.hurt, flip: HINA_CLIPS.flip, dead: HINA_CLIPS.dead, charge: HINA_CLIPS.charge,
  counter: THIEF_EXTRA.counter, intro: THIEF_EXTRA.intro, tell: THIEF_EXTRA.tell, strike: THIEF_EXTRA.strike, recover: THIEF_EXTRA.recover,
  phaseShift: THIEF_EXTRA.phaseShift, break: THIEF_EXTRA.break,
  tell_1: THIEF_EXTRA.tell_1, tell_2: THIEF_EXTRA.tell_2, tell_3: THIEF_EXTRA.tell_3,
  strike_1: THIEF_EXTRA.strike_1, strike_2: THIEF_EXTRA.strike_2, strike_5: THIEF_EXTRA.strike_5,
};

const THIEF_CFG = { pal: THIEF_PAL, thief: true, orn: 'shard', shadowW: 1.0 };
const THIEF_CFG_R = { pal: THIEF_PAL_R, thief: true, orn: 'shard', shadowW: 1.05 };

function thiefDraw(fb, p, pose, view, face) {
  const cfg = (pose && (pose.enraged || pose.phase)) ? THIEF_CFG_R : THIEF_CFG;
  huDraw(fb, p, view, cfg);
}

ACTORS.thief = {
  cw: 140, ch: 128, ox: 70, oy: 108, bossStates: true,
  base: THIEF_BASE,
  clips: compileActor({ base: THIEF_BASE, clips: THIEF_CLIPS }),
  draw: thiefDraw,
  variantKey(pose) { return ((pose.enraged || pose.phase) ? 1 : 0) + '' + (pose.moveId | 0); },
  pickClip(clipName, pose) {
    if (clipName === 'tell' || clipName === 'strike') {
      const m = pose.moveId | 0;
      let v = null;
      if (clipName === 'tell') v = m === 1 || m === 4 ? 'tell_1' : m === 2 || m === 5 ? 'tell_2' : m === 3 ? 'tell_3' : null;
      else v = m === 1 || m === 4 ? 'strike_1' : m === 2 ? 'strike_2' : m === 5 ? 'strike_5' : null;
      if (v && ACTORS.thief.clips[v]) return ACTORS.thief.clips[v];
    }
    return null;
  },
};


// ---- 20-sumi.js ----
// ===========================================================================
// YOKAI 1 — SUMI, the ink rat (~30px tall)
// ===========================================================================
const SUMI_PAL = {
  fur0: '#0a1020', fur1: '#19233e', fur2: '#2c3e66', fur3: '#5f84bc',
  ear: '#3a2e6a', earHi: '#b0648a', eye: '#ff4a55', eyeCore: '#ffe0d0', glow: '#ff7a70',
  nose: '#3a4a72', tooth: '#f6f6ff', tongue: '#d63a3f', whisk: '#8fb0d0',
  ink: '#141a2e', inkHi: '#2c3e66', accent: '#f6c453', accentHi: '#ffe9a8',
};
const SUMI_PAL_E = Object.assign({}, SUMI_PAL, {
  fur1: '#222a4e', fur2: '#3a4c7e', fur3: '#7fa4e0', eye: '#ffb03a', eyeCore: '#fff4d0', glow: '#ffd05a',
  earHi: '#f6c453', ink: '#2a1430', inkHi: '#7a2a4a',
});

const SUMI_BASE = {
  x: 0, lift: 0, crouch: 0, stretch: 0, headX: 0, headY: 0, headUp: 0, jaw: 0,
  tailA: 0.2, tailCurl: 0, legA: 0, legB: 0, glow: 0, stars: 0, clock: 0,
  dissolve: 0, puddle: 0, rise: 1, smear: 0, blink: 0,
};

const SUMI_CLIPS = {
  rise: {
    dur: 0.42,
    keys: [
      K(0, { rise: 0, lift: -8, tailA: -0.8, puddle: 1, crouch: 0, stretch: 0, dissolve: 0, jaw: 0, glow: 0 }),
      K(8, { rise: 0.35, lift: -5, tailA: 0.7, crouch: 1, puddle: 0.8 }, 'out'),
      K(16, { rise: 0.85, lift: -2.5, tailA: 0.95, stretch: 2, puddle: 0.45 }, 'out'),
      K(22, { rise: 1, lift: -1.5, stretch: 3, tailA: 0.4, puddle: 0.15 }, 'out'),
      K(25, { rise: 1, lift: 0, stretch: 0, tailA: 0.2, puddle: 0 }),
    ],
  },
  chase: {
    loop: true, cycle: 0.4, fps: 30,
    keys: [
      K(0.0, { lift: -0.5, crouch: 1, stretch: 4, legA: 1, legB: -1, tailA: 0.85, headUp: 0.2, jaw: 0.15, puddle: 0, dissolve: 0, stars: 0 }),
      K(0.25, { lift: -2, crouch: 0, stretch: -2, legA: 0.2, legB: -0.2, tailA: 0.1, headUp: 0.0, jaw: 0 }),
      K(0.5, { lift: -0.5, crouch: 1, stretch: 4, legA: -1, legB: 1, tailA: 0.85, headUp: 0.2, jaw: 0.15 }),
      K(0.75, { lift: -2, crouch: 0, stretch: -2, legA: -0.2, legB: 0.2, tailA: 0.1, headUp: 0.0, jaw: 0 }),
      K(1.0, { lift: -0.5, crouch: 1, stretch: 4, legA: 1, legB: -1, tailA: 0.85, headUp: 0.2, jaw: 0.15 }),
    ],
  },
  windup: {
    dur: 0.44,
    keys: [
      K(0, { x: 0, lift: 0, crouch: 0, stretch: 0, legA: 0, legB: 0, tailA: 0.2, tailCurl: 0, jaw: 0, glow: 0, headUp: 0, headX: 0, headY: 0, puddle: 0, dissolve: 0, stars: 0 }),
      // 1-2 frame crouch, then coil up on the haunches: body rears tall, head
      // pulls back high with jaws wide, tail curls up over the back, paws tuck.
      K(4, { crouch: 4, lift: 1, stretch: -5, tailA: 0.9, tailCurl: 1.2, jaw: 0.35, glow: 0.35, headX: -1, headY: 0.6, headUp: 0.7, legA: 0.2, legB: 0.2 }, 'out'),
      K(9, { crouch: 2, lift: -3.2, stretch: -8.5, tailA: 1.3, tailCurl: 2.8, jaw: 1, glow: 0.9, headX: -1.6, headY: -1.0, headUp: 1.9, legA: -0.8, legB: -1.2 }, 'out'),
      K(18, { crouch: 2, lift: -3.5, stretch: -9, tailA: 1.35, tailCurl: 3.1, jaw: 1, glow: 1, headX: -1.8, headY: -1.2, headUp: 2.0, legA: -0.9, legB: -1.25 }),
      K(26, { crouch: 2, lift: -3.4, stretch: -9, tailA: 1.3, tailCurl: 3.0, jaw: 1, glow: 1, headX: -1.7, headY: -1.1, headUp: 2.0, legA: -0.9, legB: -1.2 }),
    ],
  },
  strike: {
    dur: 0.12,
    keys: [
      K(0, { x: 0, lift: -3.2, crouch: 2, stretch: -8.5, legA: -0.9, legB: -1.2, jaw: 1, glow: 1, tailA: 1.3, tailCurl: 2.8, headX: -1.6, headY: -1.0, headUp: 1.9, smear: 0 }),
      // 2 frame snap: drops low and stretches into a long horizontal lunge
      K(2, { x: 11, lift: 0.8, crouch: 2, stretch: 14, legA: 1.5, legB: -1.5, jaw: 1.25, glow: 1, tailA: -1.1, tailCurl: -0.2, headX: 2.4, headY: 1.4, headUp: -0.6, smear: 1 }, 'lin'),
      K(4, { x: 16, lift: 1.2, crouch: 1, stretch: 16, legA: 1.3, legB: -1.3, jaw: 1.05, glow: 0.9, tailA: -1.25, tailCurl: -0.3, headX: 2.8, headY: 1.5, headUp: -0.6, smear: 0 }, 'lin'),
      K(7, { x: 13, lift: 0.4, crouch: 1, stretch: 7, jaw: 0.35, glow: 0.4, tailA: -0.5, tailCurl: 0, headX: 1, headY: 0.6, headUp: -0.1, legA: 0.3, legB: -0.3 }),
    ],
  },
  recover: {
    dur: 0.45,
    keys: [
      K(0, { x: 11, lift: 0, crouch: 2, stretch: 2, headUp: -0.2, jaw: 0.5, tailA: -0.3, glow: 0.2, headX: 0.5, headY: 1.2, smear: 0 }),
      K(10, { x: 9, crouch: 3, stretch: -1, jaw: 0.7, tailA: -0.6, headY: 1.6 }, 'out'),
      K(18, { x: 6, crouch: 2.5, stretch: -2, jaw: 0.3, tailA: -0.2 }),
      K(27, { x: 0, crouch: 0, stretch: 0, jaw: 0, tailA: 0.2, headX: 0, headY: 0, headUp: 0, glow: 0 }),
    ],
  },
  stun: {
    dur: 0.9, fps: 30,
    keys: [
      K(0, { x: 0, lift: 0, crouch: 3, stretch: -3, legA: 0, legB: 0, tailA: -0.9, tailCurl: 0, stars: 1, clock: 0, jaw: 0.3, headY: 1.5, headX: 0, glow: 0.1, blink: 1 }),
      K(10, { clock: 1.6, headY: 2.1, tailA: -0.7 }),
      K(20, { clock: 3.1, headY: 1.4, tailA: -1.0 }),
      K(27, { clock: 4.6, headY: 2.0, tailA: -0.8 }),
    ],
  },
  dead: {
    dur: 0.5, fps: 30,
    keys: [
      K(0, { x: -2, lift: -4, stretch: -4, jaw: 1, tailA: 1, glow: 0.6, dissolve: 0, puddle: 0.2, stars: 0, clock: 0, crouch: 0, headUp: 0.4, headX: -1, headY: 0 }),
      K(4, { x: 0, lift: 0, crouch: 4, stretch: 0, jaw: 0.6, tailA: -0.6, dissolve: 0.08, puddle: 0.5, headX: 0, headY: 1 }, 'in'),
      K(9, { dissolve: 0.4, puddle: 0.8, crow: 4 }, 'lin'),
      K(16, { dissolve: 0.8, puddle: 1 }, 'lin'),
      K(20, { dissolve: 1, puddle: 1 }, 'lin'),
    ],
  },
};

function ykDrip(fb, x, y, s, pal, ink) {
  fb.ell(x - 0.3, y, s * 0.9, s * 0.6, pal.ink, 240);
  fb.ell(x - s * 0.3, y - s * 0.25, s * 0.35, s * 0.22, pal.inkHi || '#3a4a72', 220);
}
function ykStars(fb, cx, cy, n, clock, c1, c2) {
  for (let i = 0; i < n; i++) {
    const a = clock + i * Math.PI * 2 / n;
    const x = cx + Math.cos(a) * 11, y = cy + Math.sin(a) * 3.4;
    fb.glint(x, y, 2.4, c1, c2);
  }
}

function sumiNSPal(pose) { return pose.elite ? SUMI_PAL_E : SUMI_PAL; }

function drawSumi(fb, p, view, pose, face) {
  const pal = sumiNSPal(pose), ink = INK;
  const elite = pose && pose.elite;
  const ns = view === 1 ? 1 : view === 2 ? -1 : 0;
  // puddle
  if (p.puddle > 0.02) {
    const px = p.x * 0.4, r = p.puddle;
    fb.ell(px, 2.0, 17 * r, 4.8 * r, pal.ink, 235);
    fb.ell(px - 2.5, 1.2, 9 * r, 2.4 * r, pal.inkHi, 220);
    fb.ell(px + 5, 2.6, 4 * r, 1.2 * r, pal.fur3, 180);
    fb.ell(px - 6, 3.2, 1.3 * r, 0.8 * r, pal.fur2, 255);
  }
  if (p.dissolve >= 0.985) { if (p.stars) ykStars(fb, p.x, -14, 3, p.clock, pal.accent, P.white); return; }
  fb.ell(p.x * 0.5, 1.6, 15, 3.8, C('#04060d'), 125);
  const bx = p.x, by = p.lift, cy = by + p.crouch * 0.7, st = p.stretch;
  if (ns === 0) {
    // --- SIDE VIEW ---
    // tail (behind)
    const tx0 = bx - 12 - st * 0.4, ty0 = -9 + cy;
    const tail = new Float32Array(14), tw = [1.6, 2.1, 1.9, 1.4, 1.0, 0.6];
    huPts(tx0, ty0, tx0 - 5.5, ty0 + 1.5 - p.tailA * 5, tx0 - 11.5, ty0 + 3 - p.tailA * 13 - p.tailCurl * 4.5, tw, tail, 0);
    huRibbon(fb, tail, tw, pal.fur1, ink, pal.fur0, -1, pal.fur3, 1, 0.1, 0.6);
    // far legs (darker)
    const legY = 0 + by;
    sumiLeg(fb, bx + 7 + st * 0.5 - p.legB * 3.2, cy, legY, -Math.max(0, p.legB) * 2.2, pal, true);
    sumiLeg(fb, bx - 9 - st * 0.4 + p.legA * 3.2, cy, legY, -Math.max(0, -p.legA) * 2.2, pal, true);
    // body
    const body = [
      tx0, ty0 + 1, bx - 11, -17 + cy, bx - 3, -19.5 + cy, bx + 5 + st * 0.3, -17 + cy, bx + 10 + st * 0.5, -14 + cy,
      bx + 8 + st * 0.5, -6 + cy, bx - 1, -4.5 + cy, bx - 10, -5.5 + cy,
    ];
    fb.polyO(body, pal.fur1, ink);
    // belly/under shade
    fb.poly([bx - 10, -5.5 + cy, bx - 1, -4.5 + cy, bx + 8 + st * 0.5, -6 + cy, bx + 6 + st * 0.5, -9.5 + cy, bx - 2, -8.5 + cy, bx - 9, -9.5 + cy], pal.fur0);
    // back highlight rim
    fb.poly([bx - 9.5, -16 + cy, bx - 3, -18 + cy, bx + 4.5 + st * 0.3, -15.6 + cy, bx + 3.5 + st * 0.3, -13.4 + cy, bx - 3, -15.4 + cy, bx - 9, -13.6 + cy], pal.fur2);
    fb.thick(bx - 6.5, -17 + cy, bx + 2.5 + st * 0.25, -16.6 + cy, 1.3, 1.5, pal.fur3);
    // ink drips along back
    const fi = p._fi || 0;
    ykDrip(fb, bx - 7 + ((fi + 1) % 3), -15 + cy + 8, 1.2, pal, ink);
    ykDrip(fb, bx - 1.5, -13 + cy + 9.5, 1.0, pal, ink);
    // near legs
    const nxF = bx + 9 + st * 0.5 + p.legA * 3.4, nxB = bx - 8 - st * 0.4 - p.legB * 3.4;
    sumiLeg(fb, nxB, cy, legY, -Math.max(0, p.legB) * 2.6, pal, false);
    sumiLeg(fb, nxF, cy, legY, -Math.max(0, p.legA) * 2.6, pal, false);
    // head
    const hx = bx + 12 + st * 0.62 + p.headX, hy = -13.5 + cy - p.headUp * 3.5 + p.headY;
    // ears (behind head)
    fb.polyO([hx - 4.5, hy - 3.2, hx - 5.6, hy - 9.2, hx - 1.2, hy - 6.2], pal.fur1, ink);
    fb.poly([hx - 4.3, hy - 4.4, hx - 5.0, hy - 7.8, hx - 2.4, hy - 5.9], pal.ear);
    fb.polyO([hx + 0.2, hy - 4.0, hx + 0.8, hy - 10.0, hx + 4.6, hy - 6.0], pal.fur1, ink);
    fb.poly([hx + 0.8, hy - 5.2, hx + 1.2, hy - 8.5, hx + 3.5, hy - 6.0], pal.earHi);
    // jaw (if open)
    if (p.jaw > 0.12) {
      const jy = hy + 2.6 + p.jaw * 3.0;
      fb.polyO([hx + 0.5, hy + 2.2, hx + 7.6, hy + 0.8, hx + 8.4, jy + 1.2, hx + 3.5, jy + 2.6, hx + 0.2, jy + 2.0], pal.fur1, ink);
      fb.poly([hx + 2.2, hy + 2.6, hx + 7.0, hy + 1.6, hx + 6.6, jy + 0.9, hx + 3.0, jy + 1.6], pal.tongue);
      // fangs
      fb.polyO([hx + 5.4, hy + 1.4, hx + 6.4, hy + 1.0, hx + 6.0, hy + 3.4], pal.tooth, ink);
      fb.polyO([hx + 3.0, jy + 1.6, hx + 4.0, jy + 1.4, hx + 3.7, jy - 0.8], pal.tooth, ink);
    }
    // head wedge
    const head = [
      hx - 5.2, hy - 1.2, hx - 3.4, hy - 6.0, hx + 1.6, hy - 6.2, hx + 6.0, hy - 3.2, hx + 10.2, hy - 0.6,
      hx + 10.4, hy + 1.6, hx + 6.0, hy + 2.4, hx + 1.4, hy + 3.4, hx - 4.0, hy + 3.0, hx - 6.0, hy + 1.2,
    ];
    fb.polyO(head, pal.fur1, ink);
    // cheek highlight
    fb.poly([hx - 2.8, hy - 5.0, hx + 1.4, hy - 5.2, hx + 5.4, hy - 2.6, hx + 8.6, hy - 0.6, hx + 4.4, hy - 1.6, hx + 0.4, hy - 2.2, hx - 2.8, hy - 1.2], pal.fur2);
    fb.thick(hx - 1.6, hy - 4.4, hx + 2.2, hy - 4.2, 1.0, 1.1, pal.fur3);
    // nose
    fb.diskO(hx + 10.0, hy + 0.6, 1.5, '#1a1430', ink);
    fb.disk(hx + 9.6, hy + 0.1, 0.6, pal.fur3);
    // mouth line
    if (p.jaw <= 0.12) fb.thick(hx + 6.2, hy + 2.2, hx + 9.4, hy + 1.8, 1.0, 0.9, ink);
    // whiskers
    fb.line(hx + 8.6, hy + 1.2, hx + 14.0, hy - 0.8, pal.whisk, 200);
    fb.line(hx + 8.8, hy + 1.8, hx + 14.2, hy + 2.8, pal.whisk, 170);
    // eye
    const ex = hx + 2.2, ey = hy - 1.2;
    if (p.blink > 0.5) { fb.thick(ex - 2.0, ey + 0.4, ex + 2.0, ey + 0.2, 1.3, 1.3, pal.eye); }
    else {
      if (p.glow > 0.05) fb.disk(ex, ey, 3.2 + p.glow * 1.6, pal.glow, 70);
      fb.polyO([ex - 2.6, ey - 1.2, ex + 2.6, ey - 2.0, ex + 2.4, ey + 1.6, ex - 2.2, ey + 1.6], '#140c1c', ink);
      fb.disk(ex + 0.1, ey - 0.1, 1.9, pal.eye);
      fb.disk(ex + 0.5, ey + 0.1, 0.9, pal.eyeCore);
      fb.disk(ex - 0.8, ey - 0.9, 0.6, P.white);
    }
    // angry brow
    fb.thick(hx - 1.2, hy - 4.4, hx + 5.2, hy - 2.6, 1.3, 1.2, ink);
    // elite: gold collar + crest
    if (elite) {
      fb.limbO(hx - 4.4, hy + 3.4, hx + 1.2, hy + 4.4, 2.4, 2.4, pal.accent, ink);
      fb.thick(hx - 3.4, hy + 3.2, hx + 0.2, hy + 4.0, 0.9, 0.9, pal.accentHi);
      fb.polyO([hx - 1.6, hy - 5.4, hx - 2.6, hy - 9.4, hx - 0.4, hy - 7.0, hx + 0.6, hy - 10.2, hx + 1.6, hy - 7.0, hx + 3.6, hy - 9.2, hx + 3.2, hy - 5.2], pal.accent, ink);
      fb.disk(hx + 0.8, hy - 6.6, 0.9, pal.accentHi);
    }
    // stun stars over head
    if (p.stars > 0.5) ykStars(fb, hx + 1, hy - 13, 3, p.clock, pal.accent, P.white);
    // strike speed lines
    if (p.smear) {
      fb.thick(bx - 10, -15 + cy, bx - 24, -13 + cy, 2.2, 0.6, pal.eye, 150);
      fb.thick(bx - 6, -8 + cy, bx - 20, -6 + cy, 1.8, 0.5, pal.fur3, 150);
      fb.thick(bx - 4, -20 + cy, bx - 15, -21 + cy, 1.4, 0.4, pal.fur3, 120);
    }
  } else {
    // --- FRONT (ns=1) / BACK (ns=-1) ---
    const fx = bx;
    if (ns === 1) {
      // tail peeking behind
      const tail = new Float32Array(10), tw = [1.4, 1.9, 1.6, 1.0, 0.5];
      huPts(fx + 9, -8 + cy, fx + 15, -12 + cy - p.tailA * 3, fx + 17, -18 + cy - p.tailA * 8, tw, tail, 0);
      huRibbon(fb, tail, tw, pal.fur1, ink, pal.fur0, -1, pal.fur3, 1);
      // body
      fb.ellO(fx, -9 + cy, 10 + st * 0.2, 8.5, pal.fur1, ink);
      fb.ell(fx, -5.5 + cy, 7.5, 4.2, pal.fur0);
      fb.poly([fx - 6, -14 + cy, fx, -17.5 + cy, fx + 6, -14 + cy, fx + 4, -11.2 + cy, fx, -13.2 + cy, fx - 4, -11.2 + cy], pal.fur2);
      fb.thick(fx - 3, -15 + cy, fx + 3.5, -15 + cy, 1.2, 1.2, pal.fur3);
      // paws
      fb.ellO(fx - 6 + p.legA * 2, -2 - Math.max(0, p.legA) * 2.2 + by, 2.6, 2.0, pal.fur1, ink);
      fb.ellO(fx + 6 - p.legB * 2, -2 - Math.max(0, p.legB) * 2.2 + by, 2.6, 2.0, pal.fur1, ink);
      // ears
      fb.polyO([fx - 8.4, -15 + cy, fx - 9.6, -24 + cy, fx - 3.4, -19 + cy], pal.fur1, ink);
      fb.polyO([fx + 8.4, -15 + cy, fx + 9.6, -24 + cy, fx + 3.4, -19 + cy], pal.fur1, ink);
      fb.poly([fx - 8.0, -16.4 + cy, fx - 8.6, -21.8 + cy, fx - 4.8, -18.8 + cy], pal.ear);
      fb.poly([fx + 8.0, -16.4 + cy, fx + 8.6, -21.8 + cy, fx + 4.8, -18.8 + cy], pal.earHi);
      // head
      const hy = -17.5 + cy - p.headUp * 2.5 + p.headY;
      fb.ellO(fx, hy, 8.2, 6.6, pal.fur1, ink);
      fb.ell(fx, hy - 2.2, 6.0, 2.6, pal.fur2);
      fb.ell(fx, hy + 4.4, 4.6, 2.2, pal.fur0);
      // snout + nose
      fb.ellO(fx, hy + 3.0, 3.4, 2.4, pal.fur2, ink);
      fb.diskO(fx, hy + 2.2, 1.5, '#1a1430', ink); fb.disk(fx - 0.4, hy + 1.8, 0.6, pal.fur3);
      if (p.jaw > 0.12) { fb.ellO(fx, hy + 5.4 + p.jaw, 2.2, 1.8 + p.jaw, pal.tongue, ink); fb.polyO([fx - 1.8, hy + 4.2, fx - 1.0, hy + 4.2, fx - 1.4, hy + 6.2], pal.tooth, ink); fb.polyO([fx + 1.8, hy + 4.2, fx + 1.0, hy + 4.2, fx + 1.4, hy + 6.2], pal.tooth, ink); }
      // eyes
      for (const s of [-1, 1]) {
        const ex = fx + s * 3.6, ey = hy - 0.4;
        if (p.glow > 0.05) fb.disk(ex, ey, 3.0 + p.glow * 1.4, pal.glow, 70);
        fb.polyO([ex - 2.2, ey - 0.8, ex + 2.2, ey - (s < 0 ? 1.6 : 0.2), ex + 1.8, ey + 1.7, ex - 1.8, ey + 1.7], '#140c1c', ink);
        fb.disk(ex, ey + 0.1, 1.6, pal.eye); fb.disk(ex + 0.2, ey, 0.7, pal.eyeCore);
      }
      if (elite) { fb.polyO([fx - 2.6, hy - 5.2, fx - 3.4, hy - 9.6, fx - 0.4, hy - 6.8, fx + 0.6, hy - 10.4, fx + 1.6, hy - 6.8, fx + 3.6, hy - 9.4, fx + 2.8, hy - 5.0], pal.accent, ink); fb.disk(fx + 0.2, hy - 6.4, 0.9, pal.accentHi); }
    } else {
      // BACK / TOP-DOWN view (facing away): hunched rump, bright segmented spine
      // ridge, tail curling up across the rump, haunches and ears — no face.
      const hy = -17.5 + cy - p.headUp * 1.2 + p.headY;
      const tr = p.tailA, tc = p.tailCurl;
      // haunches + rear legs planted either side of the rump
      fb.ellO(fx - 7.6 + p.legB * 1.8, -6.2 + cy, 3.8, 5.0, pal.fur1, ink);
      fb.ellO(fx + 7.6 - p.legA * 1.8, -6.2 + cy, 3.8, 5.0, pal.fur1, ink);
      fb.ell(fx - 7.8 + p.legB * 1.8, -5.0 + cy, 1.9, 2.6, pal.fur0);
      fb.ell(fx + 7.8 - p.legA * 1.8, -5.0 + cy, 1.9, 2.6, pal.fur0);
      // hind paws with ink-claw hints
      const pl = -1.6 + by - Math.max(0, p.legB) * 1.6;
      const pr = -1.6 + by - Math.max(0, p.legA) * 1.6;
      fb.ellO(fx - 7.0 + p.legB * 1.8, pl, 3.1, 2.1, pal.fur2, ink);
      fb.ellO(fx + 7.0 - p.legA * 1.8, pr, 3.1, 2.1, pal.fur2, ink);
      fb.line(fx - 8.2 + p.legB * 1.8, pl + 0.4, fx - 9.6 + p.legB * 1.8, pl + 1.6, pal.fur3, 210);
      fb.line(fx + 8.2 - p.legA * 1.8, pr + 0.4, fx + 9.6 - p.legA * 1.8, pr + 1.6, pal.fur3, 210);
      // hunched back: narrower at shoulders, broader rump
      const bodyR = [
        fx - 9.8, -13.0 + cy, fx - 5.6, -19.4 + cy, fx, -21.0 + cy, fx + 5.6, -19.4 + cy, fx + 9.8, -13.0 + cy,
        fx + 8.8, -6.4 + cy, fx, -4.4 + cy, fx - 8.8, -6.4 + cy,
      ];
      fb.polyO(bodyR, pal.fur1, ink);
      // rump / flank shading
      fb.ell(fx, -7.4 + cy, 6.8, 3.0, pal.fur0);
      fb.ell(fx - 6.2, -12.0 + cy, 2.4, 2.0, pal.fur2);
      fb.ell(fx + 6.2, -12.0 + cy, 2.4, 2.0, pal.fur2);
      // spine ridge from nape to tail root: bold segmented highlight
      fb.thick(fx, -16.2 + cy, fx, -4.8 + cy, 3.2, 2.0, pal.fur2);
      fb.thick(fx - 0.4, -15.2 + cy, fx - 0.4, -5.4 + cy, 1.5, 1.0, pal.fur3);
      for (let i = 0; i < 4; i++) {
        const sy2 = -14.6 + i * 2.7 + cy;
        fb.thick(fx - 4.2, sy2 + 0.5, fx + 4.2, sy2, 1.2, 1.2, pal.fur3, 220);
        fb.thick(fx - 2.6, sy2 + 1.2, fx + 2.8, sy2 + 0.8, 1.0, 1.0, pal.fur0, 210);
      }
      // tail rising from the rump, curving out to the right so it reads in silhouette
      const tail = new Float32Array(18), tw = [2.4, 3.4, 3.2, 2.6, 1.8, 1.2, 0.5];
      huPts(fx + 0.6, -8.4 + cy, fx + 7.5 + tr * 3, -13.5 + cy - tc * 0.6, fx + 12.5 + tr * 8 - tc * 2.2, -27.5 + cy - tc * 3.6, tw, tail, 0);
      huRibbon(fb, tail, tw, pal.fur1, ink, pal.fur0, -1, pal.fur3, 1, 0.1, 0.6);
      // dark ink-tuft tip at the end of the tail
      const ttx = fx + 12.5 + tr * 8 - tc * 2.2, tty = -27.5 + cy - tc * 3.6;
      fb.polyO([ttx - 2.6, tty + 1.6, ttx + 0.4, tty - 3.8, ttx + 3.4, tty + 0.8, ttx + 1.0, tty + 4.0], pal.fur1, ink);
      fb.line(ttx - 0.6, tty - 1.8, ttx + 1.2, tty + 1.6, pal.fur3, 210);
      // ink drips down the back
      ykDrip(fb, fx - 5.6, -10.8 + cy, 1.0, pal, ink);
      ykDrip(fb, fx + 5.2, -12.2 + cy, 0.9, pal, ink);
      // ears from behind
      fb.polyO([fx - 8.4, hy - 2.6, fx - 9.8, hy - 11.0, fx - 3.2, hy - 6.2], pal.fur1, ink);
      fb.polyO([fx + 8.4, hy - 2.6, fx + 9.8, hy - 11.0, fx + 3.2, hy - 6.2], pal.fur1, ink);
      fb.poly([fx - 7.8, hy - 4.0, fx - 8.6, hy - 9.2, fx - 4.4, hy - 6.0], pal.fur0);
      fb.poly([fx + 7.8, hy - 4.0, fx + 8.6, hy - 9.2, fx + 4.4, hy - 6.0], pal.fur0);
      fb.poly([fx - 5.4, hy - 5.2, fx - 6.4, hy - 8.4, fx - 4.2, hy - 6.4], pal.ear);
      fb.poly([fx + 5.4, hy - 5.2, fx + 6.4, hy - 8.4, fx + 4.2, hy - 6.4], pal.earHi);
      // back of head: rounded, with fur tufts, no face
      fb.ellO(fx, hy, 8.0, 6.2, pal.fur1, ink);
      fb.ell(fx, hy - 2.0, 5.6, 2.8, pal.fur2);
      fb.thick(fx - 3.4, hy - 2.8, fx + 3.6, hy - 2.8, 1.2, 1.2, pal.fur3);
      fb.poly([fx - 5.8, hy + 3.6, fx - 4.0, hy + 6.4, fx - 2.0, hy + 4.4, fx, hy + 6.8, fx + 2.2, hy + 4.2, fx + 4.2, hy + 6.2, fx + 5.8, hy + 3.4], pal.fur1);
      if (elite) { fb.diskO(fx, -21 + cy, 2.4, pal.accent, ink); fb.disk(fx - 0.6, -21.6 + cy, 1.0, pal.accentHi); }
    }
    if (p.stars > 0.5) ykStars(fb, fx, -28 + cy, 3, p.clock, pal.accent, P.white);
    if (p.smear) { fb.thick(fx - 8, -12 + cy, fx - 22, -10 + cy, 2.0, 0.5, pal.eye, 150); fb.thick(fx + 8, -12 + cy, fx + 22, -10 + cy, 2.0, 0.5, pal.eye, 150); }
  }
  if (p.dissolve > 0) {
    fb.erode(p.dissolve, 11);
    // splatter droplets
    const d = p.dissolve;
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9 + 0.4, rad = 8 + d * 14 + (i % 3) * 3;
      fb.ell(bx + Math.cos(a) * rad, -8 + Math.sin(a) * rad * 0.7 - d * 6, 1.5 * (1 - d * 0.5), 1.1, i % 2 ? pal.ink : pal.inkHi, 230);
    }
  }
}

function sumiLeg(fb, x, cy, groundY, lift, pal, far) {
  const hipY = -7 + cy, pawY = -1.4 + groundY + lift;
  const col = far ? pal.fur0 : pal.fur1;
  fb.limbO(x, hipY, x + 0.6, pawY, 3.4, 2.7, col, INK);
  fb.ellO(x + 1.4, pawY - 0.2, 2.5, 1.8, far ? pal.fur0 : pal.fur2, INK);
  if (!far) { fb.line(x + 2.6, pawY + 0.6, x + 4.4, pawY + 0.2, pal.tooth); }
}

ACTORS.sumi = {
  cw: 96, ch: 72, ox: 48, oy: 52,
  base: SUMI_BASE,
  clips: compileActor({ base: SUMI_BASE, clips: SUMI_CLIPS }),
  draw(fb, p, pose, view, face) { drawSumi(fb, p, view, pose, face); },
  variantKey(pose) { return pose.elite ? '1' : '0'; },
};


// ---- 21-chochin-kasa.js ----
// ===========================================================================
// YOKAI 2 — CHOCHIN, the lantern imp (~40px, floats)
// ===========================================================================
const CHO_PAL = {
  p0: '#d87a2e', p1: '#ffbe5a', p2: '#ffe08a', p3: '#fff4c8',
  cap: '#1a1428', capHi: '#3a2c52', gold: '#f6c453', goldHi: '#ffe9a8',
  fire0: '#ff6a2a', fire1: '#ff9a3a', fire2: '#ffd05a', fire3: '#fff8e0',
  mouth: '#2a0e1e', throat0: '#7a1e1e', throat1: '#ff7a2a', tongue: '#e8484c', tongueHi: '#ff8a8a',
  tooth: '#fff6e0', ink: '#1a1430', inkHi: '#3a2c6a', tail: '#2a1e4a',
  eye: '#fff8e0', eyeRim: '#ffcf5a', tassel: '#d63a3f',
};
const CHO_PAL_E = Object.assign({}, CHO_PAL, {
  p1: '#ffd27a', p2: '#ffe9a8', cap: '#2a1430', gold: '#ffe9a8',
  tassel: '#ff5a5f', ink: '#2a1438', inkHi: '#7a3a6a',
});

const CHO_BASE = {
  x: 0, lift: 0, bob: 0, sway: 0, lean: 0, swell: 0, deflate: 0, mouth: 0, tongue: 0.25,
  flame: 1, glow: 0, tailA: 0.2, armL: 0, armR: 0, burst: 0, stars: 0, clock: 0, dissolve: 0, blink: 0, spin: 0,
};

const CHO_CLIPS = {
  rise: {
    dur: 0.42,
    keys: [
      K(0, { lift: -16, deflate: 0.45, flame: 0.2, mouth: 0, tongue: 0.1, swell: 0, swirl: 1, stars: 0, dissolve: 0, glow: 0, burst: 0 }),
      K(10, { lift: -7, deflate: 0.1, flame: 0.75, swell: 0.5, tongue: 0.3, swirl: 0.6, mouth: 0.15 }, 'out'),
      K(18, { lift: -3, deflate: 0, flame: 1.1, swell: 0.65, swirl: 0.2, mouth: 0.3 }, 'out'),
      K(25, { lift: 0, deflate: 0, flame: 1, swell: 0.2, swirl: 0, mouth: 0.1, tongue: 0.25 }),
    ],
  },
  chase: {
    loop: true, cycle: 0.8, fps: 15,
    keys: [
      K(0.0, { bob: 1, sway: -1, tailA: -0.5, tongue: 0.3, flame: 1, mouth: 0.15, armL: -1, armR: 1, stars: 0, dissolve: 0 }),
      K(0.25, { bob: -0.4, sway: 0.5, tailA: 0.3, tongue: 0.5, flame: 1.3, mouth: 0.35, armL: 1, armR: -1 }),
      K(0.5, { bob: -1, sway: 1, tailA: 0.8, tongue: 0.25, flame: 0.9, mouth: 0.1, armL: 0, armR: 0 }),
      K(0.75, { bob: -0.3, sway: 0, tailA: 0.0, tongue: 0.45, flame: 1.25, mouth: 0.3, armL: -1, armR: 1 }),
      K(1.0, { bob: 1, sway: -1, tailA: -0.5, tongue: 0.3, flame: 1, mouth: 0.15, armL: -1, armR: 1 }),
    ],
  },
  windup: {
    dur: 0.62,
    keys: [
      K(0, { x: 0, lift: 0, lean: 0, sway: 0, swell: 0, deflate: 0, mouth: 0.15, tongue: 0.25, flame: 1, glow: 0, tailA: 0.2, armL: 0, armR: 0, burst: 0, swirl: 0 }),
      // compress / puff down into a tight hot parcel: body shrinks, tongue
      // retracts, flame dies down, hands pull in, embers gather in the throat.
      K(6, { lift: 1.4, swell: -0.6, deflate: 0.34, mouth: 0.05, tongue: 0.06, flame: 0.5, glow: 0.3, lean: 0, sway: 0, armL: 1.5, armR: 1.5, tailA: 0.1, burst: 0 }, 'out'),
      K(12, { lift: 2.2, swell: -0.95, deflate: 0.52, mouth: 0.12, tongue: 0.05, flame: 0.36, glow: 0.8, lean: -1, sway: -1, armL: 2.5, armR: 2.5, tailA: -0.1 }, 'out'),
      K(24, { lift: 2.6, swell: -1.05, deflate: 0.58, mouth: 0.18, tongue: 0.05, flame: 0.38, glow: 1, lean: -2, sway: -1.6, armL: 2.8, armR: 2.8, tailA: -0.2 }),
      K(37, { lift: 2.4, swell: -1.0, deflate: 0.56, mouth: 0.34, tongue: 0.1, flame: 0.52, glow: 1, lean: -2.4, sway: -2, armL: 2.8, armR: 2.8, tailA: -0.25 }),
    ],
  },
  strike: {
    dur: 0.12,
    keys: [
      K(0, { swell: -0.95, deflate: 0.54, mouth: 0.2, tongue: 0.1, flame: 0.5, glow: 1, lean: -2, lift: 2.2, burst: 0, swirl: 0, sway: -1.5, armL: 2.6, armR: 2.6, tailA: -0.2, x: 0 }),
      // 2 frame snap: puffs huge and bursts with radial flame, tongue snaps out
      K(2, { swell: 1.95, deflate: 0, mouth: 1.15, lean: 5, lift: -3.6, glow: 0.45, burst: 1.75, tongue: 0.5, flame: 2.6, armL: 5, armR: 5, sway: 0.5, tailA: 0.6 }, 'lin'),
      K(4, { swell: 1.7, deflate: 0, mouth: 1.0, lean: 5.6, lift: -2.6, glow: 0.3, burst: 1.35, tongue: 0.65, flame: 2.2, armL: 5, armR: 5 }, 'lin'),
      K(7, { swell: 0.25, deflate: 0.05, mouth: 0.55, lean: 2, lift: -0.5, glow: 0, burst: 0.5, tongue: 0.4, flame: 1.15, armL: 1.5, armR: 1.5 }),
    ],
  },
  recover: {
    dur: 0.55,
    keys: [
      K(0, { deflate: 0.35, mouth: 0.4, tongue: 1.0, flame: 0.4, lean: 1, lift: 0, glow: 0, swell: 0, sway: 1, burst: 0, swirl: 0, armL: -2, armR: -2 }),
      K(8, { deflate: 0.42, tongue: 1.25, flame: 0.3, sway: 1.6, mouth: 0.3, lean: 0, armL: -3, armR: -3 }, 'out'),
      K(16, { deflate: 0.25, tongue: 0.8, flame: 0.65, sway: 0.8, mouth: 0.2, armL: -1, armR: -1 }),
      K(24, { deflate: 0.05, tongue: 0.35, flame: 0.95, sway: 0.1, mouth: 0.12, armL: 0, armR: 0 }),
      K(33, { deflate: 0, tongue: 0.25, flame: 1, sway: 0, mouth: 0.15, armL: 0, armR: 0, lean: 0, lift: 0 }),
    ],
  },
  stun: {
    dur: 0.9, fps: 30,
    keys: [
      K(0, { stars: 1, clock: 0, deflate: 0.2, tongue: 1.1, mouth: 0.35, flame: 0.5, sway: 2.4, lean: 3, armL: -3, armR: 2, swirl: 0 }),
      K(10, { clock: 1.6, sway: 0.4, deflate: 0.24, tongue: 1.3, flame: 0.4, lean: 1 }),
      K(20, { clock: 3.1, sway: -2.4, deflate: 0.2, tongue: 1.1, flame: 0.55, lean: 3 }),
      K(27, { clock: 4.6, sway: 0, deflate: 0.24, tongue: 1.3, flame: 0.4, lean: 1.6 }),
    ],
  },
  dead: {
    dur: 0.5, fps: 30,
    keys: [
      K(0, { lift: -2, burst: 1, mouth: 1, flame: 1.5, dissolve: 0, deflate: 0.1, tongue: 0.8, stars: 0, clock: 0, glow: 0.2 }),
      K(3, { lift: 0, dissolve: 0.15, deflate: 0.35, burst: 0.6, flame: 0.8, tongue: 1.2, mouth: 0.7 }, 'in'),
      K(8, { dissolve: 0.5, deflate: 0.55, flame: 0.4, tongue: 1.4, mouth: 0.4, burst: 0.2 }, 'lin'),
      K(15, { dissolve: 1, deflate: 0.8, flame: 0.1, tongue: 0.6, mouth: 0.1, burst: 0 }, 'lin'),
    ],
  },
};

function choFlame(fb, x, y, h, w, pal, ink, lean) {
  const lx = x + (lean || 0) * h * 0.4;
  fb.polyO([x - w, y, x - w * 0.7, y - h * 0.45, lx - w * 0.35, y - h * 0.72, lx, y - h, lx + w * 0.5, y - h * 0.62, x + w * 0.9, y - h * 0.4, x + w, y], pal.fire1, ink);
  fb.poly([x - w * 0.55, y - 0.6, x - w * 0.25, y - h * 0.45, lx, y - h * 0.76, x + w * 0.45, y - h * 0.4, x + w * 0.5, y - 0.6], pal.fire2);
  fb.poly([x - w * 0.22, y - 1, lx, y - h * 0.52, x + w * 0.22, y - 1], pal.fire3);
}

function drawChochin(fb, p, view, pose) {
  const pal = (pose && pose.elite) ? CHO_PAL_E : CHO_PAL, ink = INK;
  const elite = pose && pose.elite;
  const back = view === 2;
  const fi = p._fi || 0;
  const cx = p.x + p.sway * 0.5, cy = -29 + p.lift + p.bob * 1.6, lean = p.lean + p.sway * 0.4;
  const rx = 11.5 + p.swell * 2.1 - p.deflate * 4.2, ry = 13 * (1 - p.deflate * 0.30) + p.swell * 2.7;
  // floor shadow + ember glow
  fb.ell(cx * 0.7, 1.8, 12 + p.flame * 1.5, 3.4, C('#04060d'), 120);
  fb.ell(cx * 0.7, 1.8, 15 + p.flame * 4, 4.6, C('#ff7a2a'), 26 + Math.min(30, p.flame * 16));
  // rise swirl
  if (p.swirl > 0.05) {
    const s = p.swirl;
    fb.arc(cx, 6, 18 * s, 0.2, 2.6, 2.2, pal.tail, 200);
    fb.arc(cx, 6, 11 * s, 3.3, 5.6, 1.8, pal.inkHi, 190);
    fb.arc(cx, 6, 23 * s, 0.8, 2.2, 1.5, pal.fire1, 150);
  }
  // ghost tail under lantern
  const t0x = cx - lean * 1.2, t0y = cy + ry + 3;
  const tail = new Float32Array(16), tw = [3.4, 3.8, 3.2, 2.3, 1.3, 0.4];
  huPts(t0x, t0y, t0x - 2 + p.tailA * 3, t0y + 5.5, t0x - 3 - p.tailA * 5, t0y + 11.5 + Math.max(0, 1 - p.flame) * 3, tw, tail, 0);
  huRibbon(fb, tail, tw, pal.tail, ink, '#181030', -1, pal.inkHi, 1, 0.1, 0.6);
  fb.disk(t0x - 3 - p.tailA * 5, t0y + 11 + Math.max(0, 1 - p.flame) * 3, 1.2, pal.fire1, 220);
  // little wisp hands
  for (const s of [-1, 1]) {
    const arm = s < 0 ? p.armL : p.armR;
    const ax = cx + s * (rx + 4.5), ay = cy + 2 + arm * 2.2 + Math.sin(fi * 0.6 + s) * 1.0;
    choFlame(fb, ax, ay, 5.5, 2.6, pal, ink, s * 0.6 + arm * 0.3);
    fb.disk(ax, ay - 0.4, 1.3, pal.fire3);
  }
  // bottom cap + tassel
  const bx = cx - lean * 1.0, by = cy + ry - 1;
  fb.polyO([bx - 6, by, bx + 6, by, bx + 5, by + 3.6, bx - 5, by + 3.6], pal.cap, ink);
  fb.thick(bx - 4.6, by + 1.2, bx + 4.6, by + 1.2, 1.1, 1.1, pal.gold);
  // tassel
  const ts = Math.sin(fi * 0.5) * 1.4;
  fb.thick(bx + 1 + ts * 0.4, by + 3.6, bx + 2 + ts, by + 8.6, 1.3, 1.8, pal.tassel);
  fb.ell(bx + 2 + ts, by + 9.2, 1.6, 1.9, pal.tassel);
  // radial burst flare behind the body on strike (puffs/whoosh of flame)
  if (p.burst > 0.12) {
    const b = p.burst;
    const nSp = 10;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < nSp; i++) {
        const a = i * Math.PI * 2 / nSp + 0.22 + pass * 0.3;
        const r0 = (rx * 0.62), r1 = r0 + (pass ? 4.5 + b * 6 : 7.5 + b * 12) * (i % 2 ? 0.72 : 1);
        const wA = 0.24 - pass * 0.06;
        const x0 = cx + Math.cos(a - wA) * r0, y0 = cy + Math.sin(a - wA) * r0 * 0.95;
        const x1 = cx + Math.cos(a + wA) * r0, y1 = cy + Math.sin(a + wA) * r0 * 0.95;
        const x2 = cx + Math.cos(a) * r1, y2 = cy + Math.sin(a) * r1 * 0.95;
        fb.polyO([x0, y0, x2, y2, x1, y1], pass ? pal.fire2 : pal.fire1, ink);
        if (!pass) fb.poly([cx + Math.cos(a - wA * 0.5) * r0, cy + Math.sin(a - wA * 0.5) * r0 * 0.95, x2, y2, cx + Math.cos(a + wA * 0.5) * r0, cy + Math.sin(a + wA * 0.5) * r0 * 0.95], pal.fire3, 235);
      }
    }
    fb.ell(cx, cy, rx * 0.8 + b * 3, ry * 0.8 + b * 3, pal.fire1, 45);
  }
  // body barrel
  const body = [];
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; body.push(cx + Math.cos(a) * rx * (1 + 0.06 * Math.sin(a * 2)), cy + Math.sin(a) * ry + lean * (1 - Math.sin(a)) * 0.5); }
  fb.polyO(body, pal.p1, ink);
  // shade right side + bottom
  fb.poly([cx + rx * 0.35, cy - ry * 0.8, cx + rx * 0.95, cy - ry * 0.2, cx + rx * 0.95, cy + ry * 0.45, cx + rx * 0.4, cy + ry * 0.92, cx + rx * 0.55, cy, cx + rx * 0.2, cy - ry * 0.4], pal.p0, 235);
  // highlight band left
  fb.poly([cx - rx * 0.72, cy - ry * 0.42, cx - rx * 0.42, cy - ry * 0.8, cx - rx * 0.18, cy - ry * 0.72, cx - rx * 0.46, cy - ry * 0.34, cx - rx * 0.66, cy + ry * 0.2, cx - rx * 0.84, cy + ry * 0.16], pal.p2);
  fb.thick(cx - rx * 0.58, cy - ry * 0.46, cx - rx * 0.36, cy - ry * 0.68, 1.3, 1.3, pal.p3);
  // ribs
  for (let i = -2; i <= 2; i++) {
    const ry2 = i / 2.6;
    const y0 = cy + ry2 * ry, hw = rx * Math.sqrt(Math.max(0.05, 1 - ry2 * ry2 * 0.9));
    fb.thick(cx - hw + 1.5, y0, cx + hw - 1.5, y0 + 0.4, 1.0, 1.0, pal.p0, 200);
    if (i !== 0) fb.line(cx - hw + 3, y0 - 0.8, cx + hw - 3, y0 - 0.6, pal.p2, 150);
  }
  if (back) {
    // back of lantern: paper seal + rib stitches, ember light leaking at seams
    fb.ell(cx, cy - 1, 5.6, 5.6, pal.p0, 255);
    fb.ell(cx, cy - 1, 4.4, 4.4, pal.p2, 255);
    fb.thick(cx - 2.6, cy - 1, cx + 2.6, cy - 1, 1.4, 1.4, pal.cap);
    fb.thick(cx, cy - 3.4, cx, cy + 1.6, 1.4, 1.4, pal.cap);
    fb.disk(cx, cy - 1, 1.2, pal.tassel);
    // seam glow
    for (const s of [-1, 1]) fb.thick(cx + s * (rx - 2), cy - 3, cx + s * (rx - 1.6), cy + 4, 1.0, 0.8, pal.fire2, 200);
  } else {
    // ---- face: glowing eyes + jagged mouth with flame core ----
    const open = Math.max(0, Math.min(1.2, p.mouth));
    // eyes
    for (const s of [-1, 1]) {
      const ex = cx + s * 4.6 + p.sway * 0.4, ey = cy - 4.2;
      if (p.blink > 0.5) { fb.thick(ex - 2.4, ey, ex + 2.4, ey, 1.4, 1.4, ink); continue; }
      fb.polyO([ex - 2.8, ey + 0.2, ex + 2.4 * s, ey - 2.4 - p.mouth * 0.4, ex + 3.2 * s, ey + 0.4, ex, ey + 2.4], pal.eyeRim, ink);
      fb.poly([ex - 1.6, ey + 0.1, ex + 1.8 * s, ey - 1.6, ex + 2.2 * s, ey + 0.2, ex, ey + 1.5], pal.eye);
      fb.disk(ex + s * 0.6, ey + 0.1, 1.2, ink);
      fb.disk(ex + s * 0.4, ey - 0.2, 0.5, P.white);
      // brow (mischief)
      fb.thick(ex - 2.6 * s, ey - 3.4, ex + 2.6 * s, ey - 4.4, 1.3, 1.2, ink);
    }
    // mouth cavity
    const mw = 6.6 + open * 1.6, mh = 2.2 + open * 4.4, my = cy + 2.6;
    const mouth = [cx - mw, my - 0.8, cx - mw * 0.35, my - 1.8, cx + mw * 0.35, my - 1.8, cx + mw, my - 0.8, cx + mw * 0.8, my + mh * 0.55, cx + mw * 0.3, my + mh, cx - mw * 0.3, my + mh, cx - mw * 0.8, my + mh * 0.55];
    fb.polyO(mouth, pal.mouth, ink);
    // inner fire throat
    if (open > 0.15) {
      const fh = (open * 4.4);
      fb.ell(cx, my + mh * 0.72, mw * 0.55, Math.max(0.8, fh * 0.42), pal.throat0);
      fb.poly([cx - 1.8, my + mh * 0.9, cx, my + mh * 0.9 - fh * 0.78, cx + 1.8, my + mh * 0.9], pal.throat1);
      fb.poly([cx - 0.7, my + mh * 0.86, cx, my + mh * 0.86 - fh * 0.42, cx + 0.7, my + mh * 0.86], pal.fire3);
    }
    // teeth (jagged)
    for (const s of [-1, 0, 1]) {
      const tx = cx + s * mw * 0.52;
      fb.polyO([tx - 1.5, my - 1.5, tx + 1.5, my - 1.5, tx, my + 0.4 + (s === 0 ? 0.6 : 0)], pal.tooth, ink);
      if (open > 0.5) fb.polyO([tx + s * 0.4 - 1.2, my + mh * 0.88, tx + s * 0.4 + 1.2, my + mh * 0.88, tx + s * 0.4, my + mh * 0.88 - 2.0], pal.tooth, ink);
    }
    // tongue: curls out and dangles
    if (p.tongue > 0.05) {
      const tl = 8 + p.tongue * 7, tx0 = cx + 1.5, ty0 = my + mh * 0.72;
      const tg = new Float32Array(12), tw = [2.2, 2.5, 2.4, 2.0, 1.6, 1.1];
      huPts(tx0, ty0, tx0 + 3 + p.tongue * 2, ty0 + tl * 0.45, tx0 + 5.5 + p.tongue * 3 + Math.sin(fi * 0.7) * 1.2, ty0 + tl, tw, tg, 0);
      huRibbon(fb, tg, tw, pal.tongue, ink, '#a02a34', -1, pal.tongueHi, 1, 0.15, 0.5);
    }
  }
  // burst flare (strike / death)
  if (p.burst > 0.05) {
    const bxx = cx + 14, byy = cy + 3;
    fb.glint(bxx, byy, 4 + p.burst * 5, pal.fire3, pal.fire2);
    fb.glint(bxx + 5, byy - 4, 2 + p.burst * 2, P.white, pal.fire1);
    fb.disk(bxx - 1, byy + 1, 3.5 + p.burst * 2.5, pal.fire2, 170);
    fb.disk(bxx - 1, byy + 1, 1.8 + p.burst, pal.fire3, 240);
  }
  if (p.glow > 0.05) {
    // charging embers gathering at mouth
    const g = p.glow;
    for (let i = 0; i < 5; i++) {
      const a = fi * 0.5 + i * 1.257;
      const rr = 12 - g * 5 + (i % 2) * 2;
      fb.disk(cx + Math.cos(a) * rr + 5, cy + 3 + Math.sin(a) * rr * 0.6, 1.0 + g * 0.9, i % 2 ? pal.fire3 : pal.fire2, 235);
    }
  }
  // top cap + flame + finial
  const tx = cx + lean * 0.9, ty = cy - ry;
  fb.polyO([tx - 5.4, ty - 1.5, tx + 5.4, ty - 1.5, tx + 4.6, ty + 2.4, tx - 4.6, ty + 2.4], pal.cap, ink);
  fb.thick(tx - 4.2, ty + 0.5, tx + 4.2, ty + 0.5, 1.1, 1.1, pal.gold);
  fb.diskO(tx, ty - 2.6, 1.9, pal.gold, ink);
  fb.disk(tx - 0.5, ty - 3.1, 0.7, pal.goldHi);
  if (elite) {
    // crown spikes
    fb.polyO([tx - 4.6, ty - 2.6, tx - 3.4, ty - 6.8, tx - 1.4, ty - 4.0, tx, ty - 7.8, tx + 1.4, ty - 4.0, tx + 3.4, ty - 6.8, tx + 4.6, ty - 2.6], pal.gold, ink);
    fb.disk(tx, ty - 3.8, 1.0, pal.tassel);
  }
  // top flame wisp
  const fh = (5.2 + p.flame * 2.2) * (p.deflate > 0.3 ? 0.55 : 1);
  choFlame(fb, tx + lean * 0.5, ty - 3.4, fh, 3.2 + p.flame * 0.5, pal, ink, -lean * 0.25 + Math.sin(fi * 0.8) * 0.35);
  if (p.stars > 0.5) ykStars(fb, cx, cy - ry - 8, 3, p.clock, pal.gold, pal.fire3);
  if (p.dissolve > 0) {
    fb.erode(p.dissolve, 23);
    // paper scraps + embers
    for (let i = 0; i < 9; i++) {
      const a = i * 0.7 + 0.3, rad = 8 + p.dissolve * 18 + (i % 3) * 3;
      const px = cx + Math.cos(a) * rad, py = cy - 2 + Math.sin(a) * rad * 0.8 - p.dissolve * 8;
      if (i % 3 === 0) fb.disk(px, py, 1.6, pal.fire2, 230);
      else fb.polyO([px - 2, py - 1.5, px + 2, py - 2, px + 2.4, py + 1.4, px - 1.6, py + 1.8], i % 2 ? pal.p1 : pal.p0, ink);
    }
  }
}

ACTORS.chochin = {
  cw: 96, ch: 92, ox: 48, oy: 70,
  base: CHO_BASE,
  clips: compileActor({ base: CHO_BASE, clips: CHO_CLIPS }),
  draw(fb, p, pose, view, face) { drawChochin(fb, p, view, pose); },
  variantKey(pose) { return pose.elite ? '1' : '0'; },
};

// ===========================================================================
// YOKAI 3 — KASA, the umbrella yokai (~48px)
// ===========================================================================
const KASA_PAL = {
  c0: '#231b5e', c1: '#392e94', c2: '#5446c4', c3: '#837aec', rim: '#1a1446',
  rib: '#e8c46a', ribHi: '#fff0b8', trim: '#d63a3f', inside: '#5a1f44',
  bone0: '#8a7a5e', bone1: '#cdbb92', bone2: '#f4e6c4', wood0: '#5a3a22', wood1: '#8a5e36', wood2: '#c08a4e',
  strap: '#d63a3f', eyeW: '#fff0c8', eyeShade: '#e8b868', iris: '#3a1e5e', irisHi: '#b06aff', pupil: '#12080c',
  tongue: '#e8484c', tongueHi: '#ff8a8a', tongue0: '#9a2834',
  shield0: '#4bbd8c', shield1: '#b6ffe6', gold: '#f6c453', goldHi: '#ffe9a8', patch: '#f6e6c8', seal: '#d63a3f', ink: '#1a1430',
};
const KASA_PAL_E = Object.assign({}, KASA_PAL, {
  c0: '#4a0f24', c1: '#7a1830', c2: '#b02538', c3: '#ff6a6a', rim: '#2a0818',
  rib: '#ffe9a8', ribHi: '#ffffff', inside: '#3a1024', gold: '#ffe9a8',
});

const KASA_BASE = {
  x: 0, lift: 0, lean: 0, tilt: 0, tiltY: 0, squash: 1, legT: 0, armLx: 0, armLy: 0, armRx: 0, armRy: 0,
  eyeOpen: 1, pupilX: 0, pupilY: 0, tongueA: 0.3, tongueLen: 9, mouthOpen: 0, shield: 0, spin: 0,
  stars: 0, clock: 0, dissolve: 0, swirl: 0, tongueWob: 0, blink: 0, steam: 0,
};

const KASA_CLIPS = {
  rise: {
    dur: 0.42,
    keys: [
      K(0, { lift: -12, tilt: -10, eyeOpen: 0.1, spin: 1, swirl: 1, squash: 0.9, tongueA: -0.4, shield: 0, stars: 0, dissolve: 0, steam: 0 }),
      K(9, { lift: -7, tilt: -5, eyeOpen: 0.45, spin: 0.55, swirl: 0.7, squash: 0.95, tongueA: 0.1 }, 'out'),
      K(17, { lift: -2, tilt: 2, eyeOpen: 1, spin: 0.15, swirl: 0.25, squash: 1.04, tongueA: 0.5 }, 'out'),
      K(25, { lift: 0, tilt: 0, eyeOpen: 1, spin: 0, swirl: 0, squash: 1, tongueA: 0.3, tongueLen: 9 }),
    ],
  },
  chase: {
    loop: true, cycle: 0.56, fps: 20,
    keys: [
      K(0.0, { lift: 0, tilt: 2, squash: 1.07, armLx: -2, armLy: 2, armRx: 2, armRy: 2, tongueA: 0.2, legT: 1, tongueLen: 9, stars: 0, dissolve: 0, shield: 0, swirl: 0, spin: 0, eyeOpen: 1 }),
      K(0.25, { lift: -5, tilt: -3, squash: 0.94, armLx: -5, armLy: -5, armRx: 5, armRy: -4, tongueA: -0.5, legT: -0.5, tongueLen: 11 }),
      K(0.5, { lift: -2, tilt: 3, squash: 1.0, armLx: 0, armLy: 0, armRx: 0, armRy: 0, tongueA: 0.6, legT: 0, tongueLen: 9 }),
      K(0.75, { lift: 0, tilt: 4, squash: 1.08, armLx: 3, armLy: 2, armRx: -2, armRy: 3, tongueA: 0.8, legT: 0.6, tongueLen: 10 }),
      K(1.0, { lift: 0, tilt: 2, squash: 1.07, armLx: -2, armLy: 2, armRx: 2, armRy: 2, tongueA: 0.2, legT: 1, tongueLen: 9 }),
    ],
  },
  windup: {
    dur: 0.64,
    keys: [
      K(0, { x: 0, lift: 0, tilt: 0, squash: 1, armLx: 0, armLy: 0, armRx: 0, armRy: 0, eyeOpen: 1, pupilX: 0, tongueA: 0.3, shield: 0, spin: 0, mouthOpen: 0, steam: 0, swirl: 0 }),
      K(16, { lift: -3, tilt: -4, armLx: 4, armLy: -3, armRx: 5, armRy: -4, eyeOpen: 1.25, pupilX: 1.5, shield: 0.15, tongueA: 0.8, spin: 0.3, mouthOpen: 0.4, steam: 0.4 }, 'out'),
      K(30, { lift: -5, tilt: -6, armLx: 6, armLy: -5, armRx: 7, armRy: -6, squash: 0.92, tongueA: 1.1, spin: 0.85, shield: 0.1, eyeOpen: 1.35, pupilX: 2, mouthOpen: 0.8, steam: 0.9, squash2: 0 }, 'out'),
      K(38, { lift: -5.5, tilt: -7, armLx: 6.4, armLy: -5.4, armRx: 7.4, armRy: -6.4, squash: 0.9, tongueA: 1.2, spin: 1, shield: 0, eyeOpen: 1.4, pupilX: 2.2, mouthOpen: 0.9, steam: 1 }),
    ],
  },
  strike: {
    dur: 0.2,
    keys: [
      K(0, { x: 0, lift: -5, tilt: -6, squash: 0.92, armLx: 6, armLy: -5, armRx: 7, armRy: -6, shield: 0.1, spin: 0.6, eyeOpen: 1.3, tongueA: 1.1, mouthOpen: 0.8, steam: 0.6, swirl: 0 }),
      K(2, { x: 8, lift: -4, tilt: 8, squash: 0.95, armLx: -4, armLy: 2, armRx: 9, armRy: -1, shield: 0.5, spin: 1, tongueA: -0.4, eyeOpen: 1.35, pupilX: 2.4, mouthOpen: 0.5 }, 'lin'),
      K(5, { x: 15, lift: -2, tilt: 12, squash: 0.97, armLx: -6, armLy: 4, armRx: 12, armRy: 2, shield: 1, spin: 1, tongueA: -0.7, eyeOpen: 1.2, pupilX: 2.4, mouthOpen: 0.3 }, 'lin'),
      K(8, { x: 16, lift: 0, tilt: 10, squash: 1.05, armLx: -6, armLy: 6, armRx: 11, armRy: 5, shield: 0.9, tongueA: -0.3, eyeOpen: 1, mouthOpen: 0.2 }, 'lin'),
      K(12, { x: 13, lift: 0, tilt: 6, squash: 1, armLx: -4, armLy: 6, armRx: 8, armRy: 6, shield: 0.7, tongueA: 0.2, eyeOpen: 1, mouthOpen: 0.1 }),
    ],
  },
  recover: {
    dur: 0.68,
    keys: [
      K(0, { x: 10, lift: 0, tilt: 14, squash: 0.95, armLx: -6, armLy: 8, armRx: 10, armRy: 8, tongueA: 1.3, eyeOpen: 0.5, shield: 0.2, spin: 0, pupilX: 0, pupilY: 1.5, mouthOpen: 0.3, steam: 0.8, swirl: 0 }),
      K(14, { x: 8, tilt: -6, squash: 1.04, tongueA: 1.6, eyeOpen: 0.7, armLx: 4, armLy: 6, armRx: -3, armRy: 8, steam: 0.5, shield: 0 }, 'out'),
      K(28, { x: 5, tilt: 5, squash: 0.98, tongueA: 1.2, eyeOpen: 0.9, armLx: 0, armLy: 2, armRx: 0, armRy: 2, pupilY: 0.5, mouthOpen: 0.15, steam: 0.3 }),
      K(40, { x: 0, tilt: 0, squash: 1, tongueA: 0.3, eyeOpen: 1, armLx: 0, armLy: 0, armRx: 0, armRy: 0, pupilY: 0, mouthOpen: 0, steam: 0.1 }),
    ],
  },
  stun: {
    dur: 0.9, fps: 30,
    keys: [
      K(0, { lift: 0, tilt: -8, squash: 0.96, eyeOpen: 0.3, tongueA: 1.6, tongueLen: 12, armLx: -3, armLy: 8, armRx: 3, armRy: 8, stars: 1, clock: 0, pupilX: 0, steam: 0.2, swirl: 0 }),
      K(10, { clock: 1.6, tilt: 6, tongueA: 1.3, tongueWob: 1 }),
      K(20, { clock: 3.1, tilt: -5, tongueA: 1.7, tongueWob: -1 }),
      K(27, { clock: 4.6, tilt: 4, tongueA: 1.4, tongueWob: 1 }),
    ],
  },
  dead: {
    dur: 0.55, fps: 30,
    keys: [
      K(0, { x: -2, lift: -3, tilt: -14, eyeOpen: 1.4, tongueA: 1.8, armLx: -4, armLy: -6, armRx: 4, armRy: -6, squash: 1.05, dissolve: 0, stars: 0, steam: 0.4, swirl: 0 }),
      K(5, { x: 0, lift: 0, tilt: 8, squash: 0.8, dissolve: 0.1, eyeOpen: 0.6, tongueA: 1.2, armLx: -2, armLy: 6, armRx: 2, armRy: 6, shield: 0 }, 'in'),
      K(12, { tilt: 16, squash: 0.6, dissolve: 0.45, eyeOpen: 0.2, tongueA: 0.8, armLx: 0, armLy: 2, armRx: 0, armRy: 0, tongueLen: 8 }, 'lin'),
      K(25, { tilt: 18, squash: 0.45, dissolve: 0.85, eyeOpen: 0.05, tongueA: 0.4, armLx: 0, armLy: 0, armRx: 0, armRy: 0 }, 'lin'),
      K(33, { tilt: 18, squash: 0.4, dissolve: 1, eyeOpen: 0 }, 'lin'),
    ],
  },
  shield: {
    loop: true, cycle: 0.7, fps: 15,
    keys: [
      K(0.0, { x: 0, lift: 0, tilt: 2, squash: 0.96, eyeOpen: 0.55, shield: 1, tongueA: 0.4, armLx: -4, armLy: 3, armRx: 8, armRy: 1, stars: 0, clock: 0, steam: 0, swirl: 0, pupilX: 0, pupilY: 0 }),
      K(0.5, { squash: 1.0, eyeOpen: 0.7, tongueA: 0.55, armLx: -3, armLy: 2, armRx: 7, armRy: 0, shield: 1.04 }, 'out'),
      K(1.0, { squash: 0.96, eyeOpen: 0.55, tongueA: 0.4, armLx: -4, armLy: 3, armRx: 8, armRy: 1, shield: 1 }),
    ],
  },
};
KASA_CLIPS.guard = KASA_CLIPS.shield;

function kasaClaw(fb, x, y, ang, pal, ink) {
  for (let i = -1; i <= 1; i++) {
    const a = ang + i * 0.5;
    fb.thick(x, y, x + Math.cos(a) * 4.2, y + Math.sin(a) * 4.2, 1.6, 0.8, pal.bone2);
    fb.line(x + Math.cos(a) * 3.2, y + Math.sin(a) * 3.2, x + Math.cos(a) * 4.4, y + Math.sin(a) * 4.4, ink);
  }
}
function kasaArm(fb, sx, sy, hx, hy, pal, ink, back) {
  const ex = (sx + hx) / 2 + (sy - hy) * 0.12, ey = (sy + hy) / 2 + 3.2;
  fb.limbO(sx, sy, ex, ey, 3.0, 2.6, back ? pal.bone0 : pal.bone1, ink);
  fb.limbO(ex, ey, hx, hy, 2.6, 2.2, back ? pal.bone0 : pal.bone2, ink);
  fb.disk(ex, ey, 1.8, back ? pal.bone0 : pal.bone2);
  kasaClaw(fb, hx, hy, Math.atan2(hy - ey, hx - ex), pal, ink);
}

function drawKasa(fb, p, view, pose) {
  const pal = (pose && pose.elite) ? KASA_PAL_E : KASA_PAL, ink = INK;
  const elite = pose && pose.elite;
  const fi = p._fi || 0;
  const cx = p.x + p.lean * 0, by = p.lift, sq = p.squash;
  // geometry
  const rimY = -25 + by + (1 - sq) * 14, rimW = 21.5 * (0.92 + 0.08 * sq);
  const topY = rimY - 17 * (0.9 + 0.1 * sq) + p.tilt * 0.15;
  const tx = cx + p.tilt + p.tiltY * 0.4, ty = topY;
  const domeH = rimY - ty;
  // shadow
  fb.ell(cx * 0.7, 1.8, 17, 4.2, C('#04060d'), 125);
  if (p.swirl > 0.05) {
    const s = p.swirl;
    fb.arc(cx, 5, 22 * s, 0.3, 2.7, 2.4, pal.c1, 210);
    fb.arc(cx, 5, 13 * s, 3.4, 5.6, 2.0, pal.rib, 190);
  }
  // --- geta leg + pole (drawn behind body) ---
  const legPivotX = cx - 1, legGround = 0 + Math.max(-3, by * 0.6) + Math.abs(p.legT) * 0;
  // single straw/bone leg with foot on floor: ankle swings with legT
  const kneeX = legPivotX + p.legT * 2.5, kneeY = rimY + 8 + by * 0.3, footX = legPivotX + p.legT * 4.5 - 1, footY = -3.2 + by * 0.5 + Math.max(0, -by * 0.2) + (p.lift > -1 ? 0 : 0);
  // wooden shaft (center pole)
  fb.limbO(cx, rimY + 1, footX - 1, kneeY + 2, 4.4, 3.6, pal.wood1, ink);
  fb.thick(cx + 0.8, rimY + 2, footX - 0.4, kneeY + 1, 1.3, 1.1, pal.wood2);
  fb.thick(cx - 1.6, rimY + 4.5, footX - 2.4, rimY + 5.2, 1.6, 1.6, pal.gold);
  // shin
  fb.limbO(footX - 1, kneeY + 2, footX, footY - 1, 3.4, 2.8, pal.bone1, ink);
  fb.thick(footX - 2, kneeY + 4, footX - 1.2, footY - 2, 1.0, 0.9, pal.bone2);
  // geta sandal
  fb.polyO([footX - 6.5, footY - 0.6, footX + 6.5, footY - 0.6, footX + 6, footY + 0.6, footX - 6, footY + 0.6], pal.wood1, ink);
  fb.polyO([footX - 5.5, footY + 0.6, footX - 3.6, footY + 0.6, footX - 3.6, footY + 2.8, footX - 5.5, footY + 2.8], pal.wood0, ink);
  fb.polyO([footX + 2.2, footY + 0.6, footX + 4.2, footY + 0.6, footX + 4.2, footY + 2.8, footX + 2.2, footY + 2.8], pal.wood0, ink);
  fb.thick(footX - 3.4, footY - 1.6, footX + 3.4, footY - 1.6, 1.2, 1.2, pal.strap);
  fb.thick(footX - 3.4, footY - 1.6, footX, footY - 0.6, 1.6, 1.6, pal.bone2);
  fb.thick(footX + 3.4, footY - 1.6, footX, footY - 0.6, 1.6, 1.6, pal.bone2);
  // --- arms (behind canopy rim) ---
  kasaArm(fb, cx + rimW - 2 + p.tilt * 0.4, rimY + 2, cx + rimW + 5 + p.armRx, rimY + 6 + p.armRy + by * 0.4, pal, ink, false);
  kasaArm(fb, cx - rimW + 4 + p.tilt * 0.4, rimY + 2, cx - rimW - 4 + p.armLx, rimY + 6 + p.armLy + by * 0.4, pal, ink, true);
  // --- inside of canopy (visible under rim when tilted/lifted) ---
  fb.ell(cx + p.tilt * 0.5, rimY + 2.2 + by * 0.1, rimW - 1.5, 4.6, pal.inside, 255);
  fb.ell(cx + p.tilt * 0.5, rimY + 1.6 + by * 0.1, rimW - 6, 2.4, '#2a0c24', 255);
  // --- canopy dome ---
  const dome = [];
  const N = 12;
  // left rim → arc over top → right rim, apex shifted by tilt
  for (let i = 0; i <= N; i++) { const a = Math.PI + i / N * Math.PI; const x = cx + Math.cos(a) * rimW + (1 + Math.cos(a + Math.PI)) * 0.0 + (1 - Math.sin(a)) * 0 + (-Math.cos(a) > 0 ? 0 : 0); const px = cx + Math.cos(a) * rimW + (Math.cos(a) * 0.5 + 0.5) * p.tilt + p.tilt * 0; const py = ty + Math.sin(a) * domeH + (1 + Math.cos(a + Math.PI)) * 0; dome.push(px, py); }
  // replace arc with cubic-ish curve pinning apex to (tx, ty)
  dome.length = 0;
  for (let i = 0; i <= N; i++) {
    const s = i / N; // 0 left rim .. 1 right rim
    const ang = Math.PI + s * Math.PI;
    let x = cx + Math.cos(ang) * rimW, y = rimY + Math.sin(ang) * domeH;
    // pull apex toward (tx, ty)
    const wA = Math.sin(s * Math.PI);
    x += (tx - cx) * wA; y += (ty - (rimY - domeH)) * wA * 0.9;
    dome.push(x, y);
  }
  dome.push(cx + rimW - 2, rimY + 2.4, cx - rimW + 2, rimY + 2.4);
  fb.polyO(dome, pal.c1, ink);
  // dome shading: right side darker
  fb.poly([tx + 2, ty + 2, cx + rimW - 2, rimY - 2, cx + rimW - 1, rimY + 1.5, cx + rimW * 0.45, rimY - 2, cx + 5, ty + 4], pal.c0, 235);
  // highlight left-center sweep
  fb.poly([tx - 2.5, ty + 2.6, tx - 13, ty + 8.5, cx - rimW + 2, rimY - 2.4, cx - rimW + 4.5, rimY - 5.5, tx - 7.5, ty + 4.6], pal.c2);
  fb.thick(tx - 4.5, ty + 4.2, tx - 11, ty + 8.2, 1.7, 2.1, pal.c3);
  // ribs radiating from apex
  for (let i = 0; i <= 6; i++) {
    const s = i / 6, ang = Math.PI + s * Math.PI;
    const ex = cx + Math.cos(ang) * (rimW - 1), ey = rimY - 1.2;
    const mx = (tx + ex) / 2 + Math.cos(ang) * 1.5, my = (ty + ey) / 2 + 1.6;
    fb.thick(tx, ty + 1, mx, my, 1.1, 1.2, pal.rib, 235);
    fb.thick(mx, my, ex, ey, 1.2, 1.3, pal.rib, 235);
  }
  // rim trim
  fb.thick(cx - rimW + 1.5, rimY + 0.6, cx + rimW - 1.5, rimY + 0.6, 2.0, 2.0, pal.trim);
  for (let i = 0; i < 9; i++) { const s = i / 8, px = cx - rimW + 2.5 + s * (rimW * 2 - 5); fb.disk(px, rimY + 2.2, 1.0, pal.gold); }
  // patch + seal on the upper-left panel
  fb.polyO([cx - 12 + p.tilt * 0.4, ry2(rimY, ty, 0.42), cx - 6.5 + p.tilt * 0.6, ry2(rimY, ty, 0.58), cx - 8.4 + p.tilt * 0.6, ry2(rimY, ty, 0.74), cx - 13.6 + p.tilt * 0.4, ry2(rimY, ty, 0.58)], pal.patch, ink);
  fb.line(cx - 11 + p.tilt * 0.45, ry2(rimY, ty, 0.52), cx - 8.6 + p.tilt * 0.55, ry2(rimY, ty, 0.66), pal.seal);
  fb.line(cx - 9 + p.tilt * 0.5, ry2(rimY, ty, 0.5), cx - 11.6 + p.tilt * 0.45, ry2(rimY, ty, 0.68), pal.seal);
  // apex finial
  fb.diskO(tx, ty, 2.6, pal.gold, ink);
  fb.disk(tx - 0.7, ty - 0.8, 1.0, pal.goldHi);
  fb.polyO([tx - 1.6, ty - 2.2, tx, ty - 7.2, tx + 1.6, ty - 2.2], pal.gold, ink);
  fb.line(tx, ty - 3, tx, ty - 6, pal.goldHi);
  if (elite) {
    fb.polyO([tx - 4.8, ty - 1.6, tx - 4.4, ty - 5.6, tx - 2.2, ty - 3.2, tx - 0.8, ty - 6.4, tx + 0.8, ty - 3.2, tx + 3.2, ty - 6.6, tx + 4.6, ty - 1.6], pal.gold, ink);
    fb.disk(tx, ty - 3.0, 1.0, pal.trim);
  }
  // --- face: single big eye on the front of the dome ---
  const ns = view === 1 ? 1 : view === 2 ? -1 : (p.tilt >= 0 ? 0.45 : -0.35);
  const look = view === 2 ? 0 : 1;
  const ex = cx + (view === 1 ? 0 : 5.2) + p.tilt * 0.55, ey = rimY - 9.2 + (view === 1 ? -1.5 : 0) + p.pupilY;
  const er = view === 1 ? 6.6 : 6.0;
  const open = Math.max(0.06, Math.min(1.35, p.eyeOpen));
  if (look) {
    if (p.blink > 0.5) {
      fb.thick(ex - 5, ey, ex + 5, ey, 1.6, 1.6, ink);
    } else if (open <= 0.34) {
      // squinting / dizzy: spiral or slit
      fb.polyO([ex - 6, ey, ex, ey - 2.4 * (open / 0.34 + 0.4), ex + 6, ey, ex, ey + 2.4 * (open / 0.34 + 0.4)], pal.eyeW, ink);
      fb.disk(ex + p.pupilX, ey, 2.2 * Math.min(1, open * 2.2), pal.iris);
      fb.disk(ex + p.pupilX, ey, 1.1 * Math.min(1, open * 2.2), pal.pupil);
      fb.thick(ex - 5.2, ey - 0.6, ex + 5.2, ey - 0.6, 1.4, 1.4, ink);
    } else {
      // eye white (clipped vertically by eyelid)
      const ryE = er * Math.min(1, 0.55 + open * 0.45);
      fb.ellO(ex, ey, er, ryE, pal.eyeW, ink);
      fb.ell(ex, ey + ryE * 0.45, er - 1.1, ryE * 0.5, pal.eyeShade, 235);
      fb.ell(ex - 1.6, ey - ryE * 0.35, er * 0.5, ryE * 0.4, P.paper2, 200);
      // iris + pupil
      const ix = ex + (view === 2 ? 0 : 1.4) + p.pupilX, iy = ey + 0.2;
      fb.ellO(ix, iy, 3.1, 3.4, pal.iris, ink);
      fb.ell(ix, iy + 1.2, 2.3, 2.0, pal.irisHi, 235);
      fb.disk(ix, iy, 1.5, pal.pupil);
      fb.disk(ix - 1.1, iy - 1.3, 0.85, P.white);
      // upper lid paper edge
      fb.thick(ex - er - 0.4, ey - ryE * 0.82, ex + er + 0.4, ey - ryE * 0.82, 1.5, 1.5, ink);
      fb.poly([ex - er - 1, ey - ryE - 2.2, ex + er + 1, ey - ryE - 2.2, ex + er + 0.6, ey - ryE * 0.86, ex - er - 0.6, ey - ryE * 0.86], pal.c1);
      fb.thick(ex - er - 0.6, ey - ryE * 0.9, ex + er + 0.6, ey - ryE * 0.9, 1.3, 1.3, ink);
    }
  } else {
    // back / top view of the canopy (facing up/away): NO eye, mouth or tongue —
    // only the paper back with radiating ribs, centre shaft and a small pasted seal.
    fb.ell(cx + p.tilt * 0.3, ry2(rimY, ty, 0.55), rimW * 0.72, domeH * 0.30, pal.c0, 150);
    // bamboo centre shaft running down the back of the canopy
    fb.thick(tx - 1.2, ty + 3.2, cx - 1.2 + p.tilt * 0.2, rimY + 1.6, 3.1, 2.6, pal.wood1, 255);
    fb.thick(tx - 1.8, ty + 4.0, cx - 1.8 + p.tilt * 0.2, rimY + 1.2, 1.1, 0.9, pal.wood2, 235);
    // back ribs fanning from the apex to the rim
    for (let i = 1; i <= 5; i++) {
      const s = i / 6, ang = Math.PI + s * Math.PI;
      const ex = cx + Math.cos(ang) * (rimW - 1.5), ey = rimY - 1.6;
      const mxb = (tx + ex) / 2 + Math.cos(ang) * 1.2, myb = (ty + ey) / 2 + 1.2;
      fb.thick(tx, ty + 2, mxb, myb, 1.0, 1.1, pal.rib, 175);
      fb.thick(mxb, myb, ex, ey, 1.1, 1.2, pal.rib, 175);
    }
    // pasted paper patch + crossed seal strips (asymmetric, clearly not a face)
    const pxb = tx - 6 + p.tilt * 0.3, pyb = ty + domeH * 0.52;
    fb.polyO([pxb - 4, pyb - 3, pxb + 3.4, pyb - 3.8, pxb + 4.6, pyb + 2.6, pxb - 2.8, pyb + 3.6], pal.patch, ink);
    fb.line(pxb - 2.6, pyb - 0.8, pxb + 2.8, pyb - 1.4, pal.seal);
    fb.line(pxb + 0.6, pyb - 2.4, pxb - 0.2, pyb + 2.2, pal.seal);
    // stitched seam along the lower back panel
    fb.thick(cx - rimW * 0.55, rimY - 4.6, cx + rimW * 0.5, rimY - 4.2, 1.1, 1.1, pal.c0, 200);
  }
  // --- mouth + tongue below eye ---
  if (look) {
    const mx = ex + 1.5, my = rimY + 2.8 + (1 - sq) * 4;
    const mo = p.mouthOpen;
    if (mo > 0.08) {
      fb.ellO(mx, my, 3.4 + mo * 1.6, 1.6 + mo * 2.4, pal.inside, ink);
      fb.ell(mx + 0.5, my + 0.6 + mo, 2.0, 1.2 + mo, pal.tongue0);
    } else {
      fb.thick(mx - 3.4, my, mx + 3.4, my + 0.3, 1.3, 1.3, ink);
    }
    // tongue
    const tl = p.tongueLen * (0.65 + Math.max(0, p.tongueA) * 0.5);
    const tx0 = mx + 0.5, ty0 = my + 0.6;
    const tg = new Float32Array(14), tw = [2.0, 2.6, 2.5, 2.2, 1.7, 1.1, 0.6];
    huPts(tx0, ty0, tx0 + 4 + p.tongueA * 3 + Math.sin(fi * 0.6) * (0.8 + p.tongueWob), ty0 + tl * 0.5 - p.tongueA * 2, tx0 + 3.5 + p.tongueA * 6 + Math.sin(fi * 0.6 + 1) * (1.2 + p.tongueWob), ty0 + tl * 0.92, tw, tg, 0);
    huRibbon(fb, tg, tw, pal.tongue, ink, pal.tongue0, -1, pal.tongueHi, 1, 0.15, 0.5);
  }
  // --- shield ward (dome in front) ---
  if (p.shield > 0.05) {
    const s = Math.min(1.2, p.shield);
    const wx = cx + 19 * s, wy = -25 + by;
    // translucent ward crescent
    fb.crescent(wx, wy, 25 * s + 4, 17 * s + 2, -1.25, 1.25, P.white, pal.shield1, pal.shield0);
    fb.crescent(wx - 1.5, wy, 22 * s + 3, 18 * s + 2, -1.05, 1.05, P.white, pal.shield1, pal.shield0);
    // rune diamonds
    for (let i = -1; i <= 1; i++) {
      const a = i * 0.55, rx2 = wx + Math.cos(a) * 21 * s, ry2v = wy + Math.sin(a) * 20 * s;
      fb.glint(rx2, ry2v, 2.2 + (p.shield > 1 ? 0.6 : 0), P.white, pal.shield1);
    }
  }
  // steam puffs when overheated (recover)
  if (p.steam > 0.05) {
    for (let i = 0; i < 3; i++) {
      const px = tx + 8 + i * 5 + ((fi + i * 2) % 3), py = ty + 1 - i * 4 - ((fi + i) % 2);
      fb.ellO(px, py, 2.2 + p.steam * 1.2, 1.8 + p.steam * 0.9, '#cfd8ea', ink);
      fb.ell(px - 0.6, py - 0.5, 1.2, 0.8, P.white);
    }
  }
  if (p.stars > 0.5) ykStars(fb, tx, ty - 12, 3, p.clock, pal.gold, P.white);
  if (p.dissolve > 0) {
    fb.erode(p.dissolve, 37);
    for (let i = 0; i < 8; i++) {
      const a = i * 0.8 + 0.2, rad = 10 + p.dissolve * 16 + (i % 3) * 3;
      const px = cx + Math.cos(a) * rad, py = -22 + Math.sin(a) * rad * 0.8 - p.dissolve * 6;
      fb.poly([px - 2.4, py - 1.2, px + 2.2, py - 2.2, px + 2.6, py + 1.2, px - 1.8, py + 1.8], i % 2 ? pal.c2 : pal.c1);
    }
  }
}
function ry2(rimY, ty, f) { return rimY + (ty - rimY) * f; }

ACTORS.kasa = {
  cw: 112, ch: 104, ox: 56, oy: 82,
  base: KASA_BASE,
  clips: compileActor({ base: KASA_BASE, clips: KASA_CLIPS }),
  draw(fb, p, pose, view, face) { drawKasa(fb, p, view, pose); },
  variantKey(pose) { return pose.elite ? '1' : '0'; },
};


// ---- 22-koi-neko.js ----
// ===========================================================================
// YOKAI 4 — KOI SPIRIT (ghost koi, ~40px long, floats)
// ===========================================================================
const KOI_PAL = {
  b0: '#9ab6d8', b1: '#e9f1ff', b2: '#ffffff', belly: '#fff3e0',
  hi0: '#b32632', hi1: '#f2544e', hiHi: '#ff9a84', patch: '#3a4c86',
  f0: '#5884aa', f1: '#a8cce8', f2: '#e8f6ff',
  ink0: '#0e1428', ink1: '#25355e', jade: '#4bbd8c', jadeHi: '#b6ffe6',
  gold: '#f6c453', goldHi: '#ffe9a8', ink: '#1a1430', whisk: '#d8ecff',
};
const KOI_PAL_E = Object.assign({}, KOI_PAL, {
  hi0: '#8a5a1e', hi1: '#f6c453', hiHi: '#ffe9a8', jade: '#ff8f42', jadeHi: '#ffe9a8', patch: '#6a4a9a',
});

const KOI_BASE = {
  x: 0, lift: 0, bob: 0, tilt: 0, tailA: 0.2, finA: 0, barrel: 0, curl: 0, mouth: 0.15,
  glow: 0, orbs: 0, swirl: 0, stars: 0, clock: 0, dissolve: 0, blink: 0,
};

const KOI_CLIPS = {
  rise: {
    dur: 0.42,
    keys: [
      K(0, { lift: 18, swirl: 1, tailA: -0.6, finA: -0.8, mouth: 0.2, barrel: -0.1, glow: 0, orbs: 0, stars: 0, dissolve: 0, tilt: 0.4, bob: 0 }),
      K(10, { lift: 8, swirl: 0.7, tailA: 0.4, finA: 0.6, tilt: 0.2, wave: 1 }, 'out'),
      K(18, { lift: 2, swirl: 0.25, tailA: 0.8, finA: 0, tilt: -0.05, mouth: 0.3, barrel: 0.1 }, 'out'),
      K(25, { lift: 0, swirl: 0, tailA: 0.2, finA: 0, tilt: 0, mouth: 0.15, barrel: 0, wave: 0 }),
    ],
  },
  chase: {
    loop: true, cycle: 1.0, fps: 15,
    keys: [
      K(0.0, { bob: 1.2, tilt: -0.06, tailA: 0.9, finA: 0.9, mouth: 0.1, swirl: 0, stars: 0, dissolve: 0, barrel: 0 }),
      K(0.25, { bob: 0, tilt: 0, tailA: 0, finA: 0, mouth: 0.2 }),
      K(0.5, { bob: -1.2, tilt: 0.06, tailA: -0.9, finA: -0.9, mouth: 0.1 }),
      K(0.75, { bob: 0, tilt: 0, tailA: 0, finA: 0, mouth: 0.2 }),
      K(1.0, { bob: 1.2, tilt: -0.06, tailA: 0.9, finA: 0.9, mouth: 0.1 }),
    ],
  },
  windup: {
    dur: 0.66,
    keys: [
      K(0, { x: 0, lift: 0, bob: 0, tilt: 0, tailA: 0.2, finA: 0, barrel: 0, curl: 0, mouth: 0.15, glow: 0, orbs: 0, swirl: 0 }),
      // curl into a fat C: body fattens, tail curls up over the back, fins flare
      // wide and stiff like a warning fan, mouth clamped shut.
      K(12, { tilt: -0.28, tailA: 0.9, finA: 1.5, barrel: 0.75, curl: 0.65, mouth: 0.0, glow: 0.45, bob: -1.4, lift: -1.8 }, 'out'),
      K(24, { barrel: 1.25, curl: 1.05, tilt: -0.48, tailA: 1.55, finA: 1.9, glow: 0.9, mouth: 0.04, lift: -4, bob: -2.2 }, 'out'),
      K(34, { barrel: 1.35, curl: 1.15, tilt: -0.55, tailA: 1.7, finA: 2.0, glow: 1, mouth: 0.08, lift: -4.6, bob: -1.8 }, 'out'),
      K(40, { barrel: 1.38, curl: 1.2, tilt: -0.58, tailA: 1.78, finA: 2.1, glow: 1, mouth: 0.2, lift: -4.8, bob: -1.6, swirl: 0.18 }),
    ],
  },
  strike: {
    dur: 0.12,
    keys: [
      K(0, { x: 0, lift: -4.6, bob: 0, tilt: -0.52, barrel: 1.28, curl: 1.12, mouth: 0.9, glow: 1, orbs: 0, tailA: 1.6, finA: 1.9, swirl: 0 }),
      // 2 frame snap: uncoils into a long open-mouthed lunge, fins trailing
      K(2, { x: 7, lift: 2, tilt: 0.28, mouth: 1.45, glow: 0.7, barrel: 0.12, curl: -0.35, orbs: 1, tailA: -1.45, finA: -0.9, bob: 1, swirl: 0.22 }, 'lin'),
      K(4, { x: 14, lift: 1, tilt: 0.22, mouth: 1.25, glow: 0.4, barrel: 0, curl: -0.25, orbs: 1, tailA: -1.5, finA: -0.7, bob: -1 }, 'lin'),
      K(7, { x: 12, lift: 0, tilt: 0.05, mouth: 0.3, glow: 0.1, orbs: 0.6, tailA: -0.4, curl: 0, finA: 0.2, bob: 0 }),
    ],
  },
  recover: {
    dur: 0.55,
    keys: [
      K(0, { x: 8, lift: 0, bob: 1, tilt: 0.12, barrel: 0, mouth: 0.25, tailA: -0.2, glow: 0, orbs: 0.2, finA: -0.6, swirl: 0 }),
      K(12, { x: 6, bob: -1.5, tilt: -0.08, mouth: 0.15, finA: 0.4, orbs: 0, tailA: 0.1 }, 'out'),
      K(22, { x: 3, bob: 0.6, tilt: 0.04, finA: -0.1 }),
      K(33, { x: 0, bob: 0, tilt: 0, mouth: 0.15, tailA: 0.2, finA: 0 }),
    ],
  },
  stun: {
    dur: 0.9, fps: 30,
    keys: [
      K(0, { x: 0, lift: 0, bob: 0, tilt: 0.3, mouth: 0.5, stars: 1, clock: 0, tailA: -0.7, finA: -0.5, barrel: 0.3, glow: 0, orbs: 0, swirl: 0, blink: 1 }),
      K(10, { clock: 1.6, tilt: -0.28, bob: -1.5, tailA: -0.5, finA: 0.3 }),
      K(20, { clock: 3.1, tilt: 0.32, bob: 1.2, tailA: -0.8, finA: -0.4 }),
      K(27, { clock: 4.6, tilt: -0.2, bob: -1, tailA: -0.6, finA: 0.2 }),
    ],
  },
  dead: {
    dur: 0.5, fps: 30,
    keys: [
      K(0, { x: -2, lift: 0, bob: 0, tilt: -0.3, mouth: 0.9, dissolve: 0, barrel: 0.5, glow: 0.5, orbs: 0.2, stars: 0, clock: 0, swirl: 0, tailA: 0.8, finA: -0.8 }),
      K(4, { dissolve: 0.15, swirl: 0.5, barrel: 0.2, mouth: 0.4, tilt: 0.1, lift: 2 }, 'in'),
      K(9, { dissolve: 0.5, swirl: 0.8, lift: 4, tailA: 0 }, 'lin'),
      K(15, { dissolve: 1, swirl: 1, lift: 5 }, 'lin'),
    ],
  },
};

function koiFinFan(fb, x, y, len, ang, spread, fill, shade, hi, ink) {
  // fan of fin rays from (x,y)
  const pts = [x, y];
  const n = 4;
  for (let i = 0; i <= n; i++) {
    const a = ang - spread / 2 + spread * (i / n);
    const l = len * (0.72 + 0.28 * Math.sin(i / n * Math.PI));
    pts.push(x + Math.cos(a) * l, y + Math.sin(a) * l * 0.9);
  }
  fb.polyO(pts, fill, ink);
  for (let i = 1; i < n; i++) {
    const a = ang - spread / 2 + spread * (i / n);
    fb.thick(x + Math.cos(a) * 2.5, y + Math.sin(a) * 2.5, x + Math.cos(a) * len * 0.82, y + Math.sin(a) * len * 0.82 * 0.9, 1.0, 0.6, shade, 220);
  }
  fb.thick(x + Math.cos(ang - spread * 0.22) * len * 0.9, y + Math.sin(ang - spread * 0.22) * len * 0.9, x + Math.cos(ang) * len * 0.4, y + Math.sin(ang) * len * 0.4, 1.1, 0.7, hi, 230);
}

function drawKoi(fb, p, view, pose) {
  const pal = (pose && pose.elite) ? KOI_PAL_E : KOI_PAL, ink = INK;
  const elite = pose && pose.elite;
  const fi = p._fi || 0;
  const cx = p.x, cy = -27 + p.lift + p.bob, tl = p.tilt;
  // floor shadow + spectral glow
  fb.ell(cx * 0.5, 2.0, 13, 3.6, C('#04060d'), 105);
  fb.ell(cx * 0.5, 2.0, 17, 4.6, C(pal.jade), 24);
  if (p.swirl > 0.05) {
    const s = p.swirl;
    fb.arc(cx * 0.5, 4, 20 * s, 0.2, 2.8, 2.2, pal.ink1, 200);
    fb.arc(cx * 0.5, 4, 12 * s, 3.3, 5.7, 1.8, pal.jade, 190);
    fb.arc(cx * 0.5, 4, 25 * s, 0.9, 2.3, 1.4, pal.f1, 150);
  }
  const ns = view === 1 ? 1 : view === 2 ? -1 : 0;
  if (ns === 0) {
    // ---- side view ----
    // ink ribbons trailing
    const curl = p.curl || 0;
    for (let k = 0; k < 2; k++) {
      const rb = new Float32Array(20), rw = [2.6, 3.0, 2.6, 2.0, 1.4, 0.6];
      const ox0 = cx - 12 - k * 1.5, oy0 = cy + 1 + k * 4 - curl * 6;
      const sw = Math.sin(fi * 0.5 + k * 1.7) * 2.2;
      huPts(ox0, oy0, ox0 - 10, oy0 + 4 + k * 2 - p.tailA * 3 - curl * 4 + sw, ox0 - 21 - k * 2, oy0 + 7 + k * 5 - p.tailA * 6 - curl * 9 - sw, rw, rb, 0);
      huRibbon(fb, rb, rw, k ? pal.ink1 : pal.ink0, ink, k ? pal.ink0 : '#070a14', -1, k ? pal.jade : pal.ink1, 1, 0.1, 0.55);
    }
    // tail fin (large veil) — curls up with curl, swings with tailA
    const tbx = cx - 12, tby = cy + tl * 4 - curl * 9.5;
    const ta = -0.15 - p.tailA * 0.28 - tl * 0.5 + curl * 0.9;
    koiFinFan(fb, tbx, tby, 21 * (1 + Math.max(0, p.finA) * 0.16), Math.PI + ta, 1.25 * (1 + Math.max(0, p.finA) * 0.35), pal.f1, pal.f0, pal.f2, ink);
    koiFinFan(fb, tbx + 1, tby - 1, 15, Math.PI + ta - 0.12, 0.8, pal.f2, pal.f1, P.white, ink);
    // body
    const rx = 1 + p.barrel * 0.34, ry = 1 + p.barrel * 0.42;
    const bendAt = dx => curl * 10.5 * Math.pow(Math.max(0, -dx / 13.5), 2);
    const B = (dx, dy) => [cx + dx * rx, cy + dx * tl * 0.9 + dy * ry - bendAt(dx)];
    const body = [...B(19, 0.5), ...B(14, -6.2), ...B(6, -9.2), ...B(-3, -8.6), ...B(-10, -4.6), ...B(-13.5, -1.4), ...B(-13.5, 1.4), ...B(-10, 5.0), ...B(-3, 8.6), ...B(6, 9.2), ...B(14, 6.4), ...B(19, 1.8)];
    fb.polyO(body, pal.b1, ink);
    // belly shade + cream
    fb.poly([...B(-12, 1.4), ...B(-9, 5.2), ...B(-3, 8.6), ...B(6, 9.2), ...B(14, 6.4), ...B(18, 2.4), ...B(10, 5.4), ...B(0, 6.2), ...B(-9, 3.6)], pal.belly);
    fb.poly([...B(-12, 2.6), ...B(-8, 6.0), ...B(-2, 8.6), ...B(-2, 6.6), ...B(-8, 3.8)], pal.b0, 235);
    // bright back rim
    fb.poly([...B(15, -4.6), ...B(7, -8.4), ...B(-3, -7.8), ...B(-9, -4.4), ...B(-8, -5.6), ...B(-2, -6.6), ...B(6, -7.0), ...B(13, -4.2)], pal.f2);
    // vermilion hi patches (clipped to body by careful placement)
    fb.ell(cx + 6 * rx, cy + 6 * tl - 5.8 * ry, 5.6, 2.6 + p.barrel, pal.hi1);
    fb.ell(cx + 8 * rx, cy + 8 * tl - 6.6 * ry, 3.0, 1.2, pal.hiHi);
    fb.ell(cx - 4.5 * rx, cy - 4.5 * tl - 4.6 * ry, 4.6, 2.6, pal.hi0);
    fb.ell(cx - 5.5 * rx, cy - 5.2 * tl - 5.2 * ry, 2.4, 1.1, pal.hi1);
    // dark saddle near tail
    fb.ell(cx - 9.6 * rx, cy - 0.6 * tl - 2.4 * ry - bendAt(-9.6), 3.0, 2.8, pal.patch);
    // scale hints
    for (let i = 0; i < 3; i++) fb.arc(cx - 1 + i * 4, cy + 1.2, 2.6, -1.9, -1.1, 0.9, pal.b0, 190);
    // dorsal fin (flares with finA)
    const finFlare = Math.max(0, p.finA);
    koiFinFan(fb, cx + 1, cy - 8.6 * ry - curl * 2.5, 8.5 * (1 + finFlare * 0.55), -1.9 + p.finA * 0.12 - tl - curl * 0.35, 0.85 * (1 + finFlare * 0.65), pal.f1, pal.f0, pal.f2, ink);
    // pectoral fin (side, near; flares with finA)
    koiFinFan(fb, cx + 7.5, cy + 5.2 * ry + 1, 10.5 * (1 + finFlare * 0.45), 2.35 - p.finA * 0.35 + tl * 0.3 + curl * 0.35, 0.85 * (1 + finFlare * 0.5), pal.f1, pal.f0, pal.f2, ink);
    // head details: eye
    const hx = cx + 11.5, hy = cy + 11.5 * tl - 1.8 * ry;
    const ex = hx, ey = hy;
    if (p.blink > 0.5) fb.thick(ex - 2, ey, ex + 2, ey, 1.3, 1.3, ink);
    else {
      fb.diskO(ex, ey, 2.7, pal.gold, ink);
      fb.disk(ex + 0.2, ey, 1.7, '#141024');
      fb.disk(ex - 0.7, ey - 0.8, 0.8, P.white);
    }
    fb.thick(ex - 3.2, ey - 2.6, ex + 2.6, ey - 3.0, 1.2, 1.1, ink);
    // cheek gill arc
    fb.arc(cx + 11.5, cy + 1.2, 5.2, 1.9, 2.9, 1.0, pal.b0, 200);
    // barbels
    fb.thick(cx + 18.2, cy + 1.8 + tl * 5, cx + 22.5, cy + 4.4 + tl * 5 + Math.sin(fi * 0.4) * 0.8, 1.1, 0.6, pal.whisk, 220);
    fb.thick(cx + 17.6, cy + 2.8 + tl * 5, cx + 20.6, cy + 6.6 + tl * 5 - Math.sin(fi * 0.4) * 0.6, 1.0, 0.5, pal.whisk, 180);
    // mouth
    const mx = cx + 18.6 * rx, my = cy + 0.9 + 18.6 * tl * 0.9;
    if (p.mouth > 0.35) {
      const mo = Math.min(1.5, p.mouth);
      fb.ellO(mx + 0.5, my, 1.9 + mo * 1.7, 1.6 + mo * 1.9, '#1a1430', ink);
      fb.ell(mx + 0.8, my + 0.2, 1.4 + mo * 1.3, 1.1 + mo * 1.5, pal.jade, 235);
      fb.ell(mx + 0.9, my + 0.4, 0.7 + mo * 0.6, 0.5 + mo * 0.7, pal.jadeHi);
      // lips
      fb.thick(mx - 0.4, my - 2.2 - mo, mx + 1.8, my - 2.8 - mo, 1.1, 0.9, pal.f2);
      fb.thick(mx - 0.2, my + 2.2 + mo, mx + 1.8, my + 2.6 + mo, 1.1, 0.9, pal.f2);
    } else {
      fb.thick(mx - 1.2, my + 0.4, mx + 1.2, my + 0.6, 1.2, 1.2, ink);
    }
    // charging / fired ink orbs
    if (p.glow > 0.05 && p.orbs < 0.3) {
      const g = p.glow, ox0 = mx + 4 + g * 3, oy0 = my - 1;
      fb.disk(ox0, oy0, 2.2 + g * 2.2, pal.ink1, 220);
      fb.disk(ox0, oy0, 1.2 + g * 1.4, pal.jade, 235);
      fb.disk(ox0 - 0.4, oy0 - 0.5, 0.6 + g * 0.6, pal.jadeHi);
      for (let i = 0; i < 4; i++) { const a = fi * 0.6 + i * 1.57, rr = 12 - g * 6; fb.disk(ox0 + Math.cos(a) * rr, oy0 + Math.sin(a) * rr * 0.6, 1.0 + g * 0.7, i % 2 ? pal.jade : pal.jadeHi, 225); }
    }
    if (p.orbs > 0.25) {
      const ob = p.orbs;
      for (let i = -1; i <= 1; i++) {
        const a = i * 0.3 - 0.05 * i, dist = 14 * ob + 5;
        const ox0 = mx + Math.cos(a) * dist, oy0 = my + Math.sin(a) * dist + 2;
        fb.disk(ox0, oy0, 4.0 * Math.min(1, ob + 0.3), pal.ink1, 230);
        fb.disk(ox0, oy0, 2.8 * Math.min(1, ob + 0.3), pal.ink0, 245);
        fb.disk(ox0 - 0.8, oy0 - 0.9, 1.0, pal.jade, 235);
        fb.disk(ox0 + 1.0, oy0 + 1.1, 0.6, pal.ink1, 235);
      }
    }
  } else if (ns === 1) {
    // ---- front view (hovering toward camera) ----
    // tail fin behind (up)
    koiFinFan(fb, cx, cy - 8, 17, -1.57 + p.tailA * 0.4 + tl, 1.3, pal.f1, pal.f0, pal.f2, ink);
    // side fins
    koiFinFan(fb, cx - 7, cy + 5, 12, 2.5 - p.finA * 0.35, 0.8, pal.f1, pal.f0, pal.f2, ink);
    koiFinFan(fb, cx + 7, cy + 5, 12, 0.64 + p.finA * 0.35, 0.8, pal.f1, pal.f0, pal.f2, ink);
    // body oval
    const ryy = 14 * (1 + p.barrel * 0.2);
    fb.ellO(cx, cy, 9.5 * (1 + p.barrel * 0.14), ryy, pal.b1, ink);
    fb.ell(cx, cy + 6, 7.5, 6.5, pal.belly);
    fb.ell(cx - 4.5, cy - 6.5, 2.2, 2.8, pal.f2, 235);
    // hi patches
    fb.ell(cx + 3.2, cy - 6.4, 4.6, 3.0, pal.hi1);
    fb.ell(cx + 4.0, cy - 7.4, 2.2, 1.2, pal.hiHi);
    fb.ell(cx - 3.6, cy + 2.6, 2.8, 2.2, pal.hi0);
    // eyes
    for (const s of [-1, 1]) {
      const ex = cx + s * 4.6, ey = cy - 4.4;
      if (p.blink > 0.5) fb.thick(ex - 2, ey, ex + 2, ey, 1.3, 1.3, ink);
      else { fb.diskO(ex, ey, 2.4, pal.gold, ink); fb.disk(ex, ey, 1.5, '#141024'); fb.disk(ex - 0.6, ey - 0.7, 0.7, P.white); }
    }
    // mouth
    const mx = cx, my = cy + 3.2;
    if (p.mouth > 0.35) {
      const mo = Math.min(1.5, p.mouth);
      fb.ellO(mx, my, 2.0 + mo * 1.3, 1.6 + mo * 1.7, '#1a1430', ink);
      fb.ell(mx, my + 0.3, 1.4 + mo * 1.0, 1.1 + mo * 1.3, pal.jade, 235);
      fb.ell(mx, my + 0.4, 0.7 + mo * 0.5, 0.5 + mo * 0.6, pal.jadeHi);
    } else fb.thick(mx - 1.6, my, mx, my + 0.8, 1.2, 1.2, ink), fb.thick(mx, my + 0.8, mx + 1.6, my, 1.2, 1.2, ink);
    // barbels
    fb.thick(cx - 2.6, cy + 6.8, cx - 5.4, cy + 10.2, 1.1, 0.6, pal.whisk, 220);
    fb.thick(cx + 2.6, cy + 6.8, cx + 5.4, cy + 10.2, 1.1, 0.6, pal.whisk, 220);
  } else {
    // ---- back view (swimming away): tail toward camera ----
    koiFinFan(fb, cx - 6, cy + 4, 13, 2.5, 0.8, pal.f1, pal.f0, pal.f2, ink);
    koiFinFan(fb, cx + 6, cy + 4, 13, 0.64, 0.8, pal.f1, pal.f0, pal.f2, ink);
    const ryy = 14 * (1 + p.barrel * 0.2);
    fb.ellO(cx, cy, 9.5 * (1 + p.barrel * 0.14), ryy, pal.b1, ink);
    fb.ell(cx - 4.2, cy - 6.5, 2.4, 3.0, pal.f2, 235);
    fb.ell(cx + 3.2, cy - 6.2, 4.4, 3.0, pal.hi1);
    fb.ell(cx - 2.6, cy + 4.2, 3.0, 2.6, pal.patch);
    // tail base + fan toward viewer
    koiFinFan(fb, cx, cy + 10, 15, 1.57 + p.tailA * 0.5, 1.25, pal.f1, pal.f0, pal.f2, ink);
    fb.ell(cx - 2, cy + 10.5, 3.2, 2.2, pal.hi0);
  }
  // glow halo
  if (p.glow > 0.1) fb.disk(cx + 14, cy + 1, 9 + p.glow * 4, C(pal.jade), 0.35 * p.glow * 255);
  if (p.stars > 0.5) ykStars(fb, cx, cy - 20, 3, p.clock, pal.gold, P.white);
  if (p.dissolve > 0) {
    fb.erode(p.dissolve, 29);
    for (let i = 0; i < 8; i++) {
      const a = i * 0.78 + 0.2, rad = 8 + p.dissolve * 15 + (i % 3) * 3;
      const px = cx + Math.cos(a) * rad, py = cy + Math.sin(a) * rad * 0.8 - p.dissolve * 6;
      fb.ell(px, py, i % 2 ? 2.0 : 1.3, i % 2 ? 1.2 : 1.0, i % 2 ? pal.hi1 : pal.ink1, 225);
      if (i % 3 === 0) fb.disk(px, py, 1.0, pal.jade, 235);
    }
  }
}

ACTORS.koi = {
  cw: 112, ch: 96, ox: 56, oy: 70,
  base: KOI_BASE,
  clips: compileActor({ base: KOI_BASE, clips: KOI_CLIPS }),
  draw(fb, p, pose, view, face) { drawKoi(fb, p, view, pose); },
  variantKey(pose) { return pose.elite ? '1' : '0'; },
};

// ===========================================================================
// YOKAI 5 — NEKOMATA, twin-tailed cat yokai (~40px)
// ===========================================================================
const NEKO_PAL = {
  fur0: '#0a0c1c', fur1: '#1a1e3a', fur2: '#303a6a', fur3: '#6478c4',
  belly: '#e8ecfa', paw: '#f4f6ff', ear: '#e88aa8', earHi: '#ffc4d6',
  eye: '#ffd45a', eyeHi: '#fff4c0', pupil: '#141024',
  flame0: '#2f9a88', flame1: '#7fe0b8', flame2: '#d6ffe9', flameCore: '#ffffff',
  collar: '#d63a3f', bell: '#f6c453', bellHi: '#ffe9a8', tooth: '#ffffff', tongue: '#ff7a8a', whisk: '#b4d3e6',
};
const NEKO_PAL_E = Object.assign({}, NEKO_PAL, {
  fur1: '#221c3e', fur2: '#40306a', fur3: '#8a6ad0', flame0: '#c2481e', flame1: '#ff8f42', flame2: '#ffe9a8', flameCore: '#ffffff', bell: '#ffe9a8', ear: '#f6c453',
});

const NEKO_BASE = {
  x: 0, lift: 0, crouch: 0, stretch: 0, headX: 0, headY: 0, headTilt: 0, jaw: 0, tailA: 0.4, tails: 1, legA: 0, legB: 0,
  glow: 0.3, claws: 0, swirl: 0, stars: 0, clock: 0, dissolve: 0, blink: 0,
};

const NEKO_CLIPS = {
  rise: {
    dur: 0.42,
    keys: [
      K(0, { crouch: 4, lift: -1, tailA: -1, glow: 0, swirl: 1, jaw: 0, stretch: 0, stars: 0, dissolve: 0, headY: 1 }),
      K(10, { crouch: 2, lift: 0, tailA: 0.3, glow: 0.4, swirl: 0.5, jaw: 0.2, headY: 0.5 }, 'out'),
      K(18, { crouch: 0, lift: -2.5, tailA: 1.1, glow: 0.8, swirl: 0.15, jaw: 0.4, stretch: 2, headY: 0 }, 'out'),
      K(25, { crouch: 0, lift: 0, tailA: 0.6, glow: 0.4, swirl: 0, jaw: 0, stretch: 0 }),
    ],
  },
  chase: {
    loop: true, cycle: 0.42, fps: 30,
    keys: [
      K(0.0, { lift: -0.5, crouch: 1, stretch: 5, legA: 1, legB: -1, tailA: -0.7, headY: 0.3, headX: 1, claws: 0, jaw: 0.1, swirl: 0, stars: 0, dissolve: 0, glow: 0.4 }),
      K(0.25, { lift: -3.5, crouch: 0, stretch: -3, legA: 0.2, legB: -0.2, tailA: -0.2, headY: 0, headX: 0 }),
      K(0.5, { lift: -0.5, crouch: 1, stretch: 5, legA: -1, legB: 1, tailA: -0.7, headY: 0.3, headX: 1, jaw: 0.1 }),
      K(0.75, { lift: -3.5, crouch: 0, stretch: -3, legA: -0.2, legB: 0.2, tailA: -0.2, headY: 0, headX: 0 }),
      K(1.0, { lift: -0.5, crouch: 1, stretch: 5, legA: 1, legB: -1, tailA: -0.7, headY: 0.3, headX: 1, jaw: 0.1 }),
    ],
  },
  windup: {
    dur: 0.34,
    keys: [
      K(0, { x: 0, lift: 0, crouch: 0, stretch: 0, legA: 0, legB: 0, tailA: 0.4, jaw: 0, glow: 0.3, headY: 0, headX: 0, headTilt: 0, claws: 0, swirl: 0 }),
      // drops into a tight low crouch, tails hoisted high, ears/head low
      K(5, { crouch: 8, lift: 0, stretch: -6, tailA: 1.5, glow: 0.55, headX: -1, headY: 2.6, headTilt: 10, legA: 0.2, legB: 0.2, jaw: 0.05 }, 'out'),
      K(10, { crouch: 12.5, lift: -0.5, stretch: -10, tailA: 2.1, glow: 0.85, jaw: 0.35, headX: -2, headY: 4.2, headTilt: 14, legA: 0.5, legB: 0.5 }, 'out'),
      K(16, { crouch: 13.5, lift: -0.5, stretch: -11, tailA: 2.2, glow: 1, jaw: 0.5, headX: -2.4, headY: 4.6, headTilt: 15, legA: 0.7, legB: 0.7 }),
      K(20, { crouch: 13.5, lift: -0.5, stretch: -11, tailA: 2.25, glow: 1, jaw: 0.55, headX: -2.4, headY: 4.6, headTilt: 15, legA: 0.7, legB: 0.7 }),
    ],
  },
  strike: {
    dur: 0.1,
    keys: [
      K(0, { x: 0, lift: -0.5, crouch: 13, stretch: -11, legA: 0.7, legB: 0.7, tailA: 2.2, jaw: 0.55, glow: 1, claws: 0, headX: -2.2, headY: 4.4, headTilt: 12 }),
      // 2 frame snap: full-body pounce, stretched long and airborne, claws out
      K(2, { x: 12, lift: -5, crouch: -1, stretch: 16, legA: 1.4, legB: -1.4, tailA: -1.5, jaw: 1.15, glow: 0.8, claws: 1, headX: 2.5, headY: -1.2, headTilt: -8 }, 'lin'),
      K(3, { x: 17, lift: -4, crouch: -2, stretch: 19, legA: 1.5, legB: -1.5, tailA: -1.7, jaw: 1.15, glow: 0.8, claws: 1, headX: 3, headY: -1.5, headTilt: -10 }, 'lin'),
      K(6, { x: 14, lift: -1, crouch: 1, stretch: 7, legA: 0.4, legB: -0.4, tailA: -0.6, jaw: 0.4, glow: 0.4, claws: 0.4, headX: 1, headY: 0.2, headTilt: -2 }),
    ],
  },
  recover: {
    dur: 0.36,
    keys: [
      K(0, { x: 10, lift: 0, crouch: 3, stretch: 1, legA: 0.2, legB: 0.2, tailA: -0.4, jaw: 0.4, glow: 0.2, claws: 0.2, headX: 0.6, headY: 0.6, headTilt: 0 }),
      K(10, { x: 8, crouch: 2, stretch: -1, tailA: 0.2, jaw: 0.2, headY: 0.3, claws: 0 }, 'out'),
      K(22, { x: 0, crouch: 0, stretch: 0, tailA: 0.6, jaw: 0, glow: 0.3, headX: 0, headY: 0 }),
    ],
  },
  stun: {
    dur: 0.9, fps: 30,
    keys: [
      K(0, { x: 0, lift: 0, crouch: 4, stretch: -3, tailA: -1, tail2: 0, jaw: 0.3, glow: 0.2, stars: 1, clock: 0, headY: 1.5, headTilt: 8, blink: 1, claws: 0, swirl: 0 }),
      K(10, { clock: 1.6, headY: 2.1, headTilt: -8, tailA: -0.8 }),
      K(20, { clock: 3.1, headY: 1.4, headTilt: 8, tailA: -1.1 }),
      K(27, { clock: 4.6, headY: 2.0, headTilt: -6, tailA: -0.9 }),
    ],
  },
  dead: {
    dur: 0.45, fps: 30,
    keys: [
      K(0, { x: -2, lift: -3, crouch: 0, stretch: -2, jaw: 1, tailA: 1, glow: 0.8, dissolve: 0, stars: 0, clock: 0, swirl: 0, headTilt: -10 }),
      K(4, { x: 0, lift: 0, crouch: 4, stretch: 0, jaw: 0.5, tailA: -1, glow: 0.3, dissolve: 0.1, swirl: 0.4, headTilt: 4 }, 'in'),
      K(9, { dissolve: 0.45, swirl: 0.7, crouch: 5, tailA: -1.2, jaw: 0.2 }, 'lin'),
      K(14, { dissolve: 1, swirl: 1, crouch: 5 }, 'lin'),
    ],
  },
};

function nekoFlameTail(fb, x0, y0, tx, ty, pal, ink, widths) {
  // tail ribbon + ghost flame at tip
  const S = 10;
  for (let k = 0; k < 2; k++) {
    const w = widths[k];
    const fp = new Float32Array(16), fw = [2.0, 2.9, 2.6, 1.8, 1.0, 0.4];
    const dir = k === 0 ? 0.25 : -0.2;
    huPts(x0, y0, x0 + 5.5 * Math.sin(dir * 3.1), y0 - 9.5 - k * 1.5, tx, ty, fw, fp, 0);
    huRibbon(fb, fp, fw, pal.fur1, ink, pal.fur0, -1, pal.fur3, 1, 0.1, 0.5);
    // flame plume
    const fl = 1 + (k === 0 ? 0.9 : 0.75) * (0.6 + 0.2 * Math.sin((x0 + y0) * 0.7));
    const fx = (k === 0 ? x0 + 4.5 : x0 - 2.5), fy = y0 - 10.5 - k * 2.2;
    fb.polyO([fx - 3.4, fy, fx - 1.6, fy - 4.6, fx + 0.8, fy - 2.6, fx + 2.8, fy - 7.4 * fl, fx + 4.2, fy - 2.8, fx + 4.8, fy + 0.2], pal.flame1, ink);
    fb.poly([fx - 1.4, fy - 0.2, fx, fy - 3.2, fx + 1.6, fy - 4.8 * fl, fx + 2.8, fy - 1.8, fx + 2.4, fy - 0.2], pal.flame2);
    fb.poly([fx + 0.2, fy - 0.4, fx + 1.2, fy - 2.0, fx + 2.0, fy - 0.4], pal.flameCore);
  }
}

function nekoLeg(fb, x, cy, groundY, lift, swing, pal, back, front) {
  const ink = INK;
  const hipY = -11 + cy, pawY = -1.6 + groundY + lift;
  const kneeX = x + (front ? 1.6 : -2.0) + swing * 2.2, kneeY = (hipY + pawY) / 2 - 0.4;
  fb.limbO(x, hipY, kneeX, kneeY, 3.6, 3.0, back ? pal.fur0 : pal.fur1, ink);
  fb.limbO(kneeX, kneeY, x + 0.6 + (front ? 1 : -0.6), pawY, 3.0, 2.6, back ? pal.fur0 : pal.fur1, ink);
  fb.ellO(x + 1.0 + (front ? 1 : -0.6), pawY, 2.8, 2.0, back ? pal.belly : pal.paw, ink);
}

function drawNekomata(fb, p, view, pose) {
  const pal = (pose && pose.elite) ? NEKO_PAL_E : NEKO_PAL, ink = INK;
  const elite = pose && pose.elite;
  const fi = p._fi || 0;
  const ns = view === 1 ? 1 : view === 2 ? -1 : 0;
  const bx = p.x, by = p.lift, cy = by + p.crouch * 0.75, st = p.stretch;
  fb.ell(p.x * 0.5, 1.8, 14, 3.6, C('#04060d'), 120);
  fb.ell(p.x * 0.5 + 3, 2.2, 12, 2.6, C(pal.flame0), 26);
  if (p.swirl > 0.05) {
    const s = p.swirl;
    fb.arc(bx, 4, 21 * s, 0.2, 2.8, 2.2, pal.flame0, 200);
    fb.arc(bx, 4, 13 * s, 3.3, 5.7, 1.8, pal.fur3, 190);
    fb.arc(bx, 4, 26 * s, 0.9, 2.3, 1.4, pal.flame1, 150);
  }
  if (ns === 0) {
    // ---- side view ----
    // tails (two, behind)
    const tb = -0.9 + p.tailA * 1.9;
    const t0x = bx - 11 - st * 0.4, t0y = -15 + cy;
    // tail 1 (far, higher)
    {
      const fp = new Float32Array(16), fw = [1.8, 2.4, 2.2, 1.7, 1.0, 0.4];
      huPts(t0x + 1, t0y - 1, t0x - 4 - p.tailA * 2, t0y - 8 - p.tailA * 2.5, t0x - 6 - p.tailA * 6, t0y - 15 - p.tailA * 6, fw, fp, 0);
      huRibbon(fb, fp, fw, pal.fur0, ink, null, -1, pal.fur3, 1, 0.15, 0.55);
    }
    nekoLeg(fb, bx - 8 - st * 0.4 + p.legB * 3, cy, by, -Math.max(0, p.legB) * 2.6, p.legB, pal, true, false);
    nekoLeg(fb, bx + 7 + st * 0.5 - p.legA * 3, cy, by, -Math.max(0, -p.legA) * 2.6, p.legA, pal, true, true);
    // body sleek
    const body = [
      bx - 12 - st * 0.4, -14 + cy, bx - 8, -19.5 + cy, bx - 1, -20 + cy, bx + 6 + st * 0.3, -18 + cy, bx + 10 + st * 0.5, -15 + cy,
      bx + 9 + st * 0.5, -9 + cy, bx + 3, -7 + cy, bx - 5, -7.5 + cy, bx - 11, -9.5 + cy,
    ];
    fb.polyO(body, pal.fur1, ink);
    fb.poly([bx - 10, -9.5 + cy, bx - 4, -7.6 + cy, bx + 3, -7.2 + cy, bx + 8.6 + st * 0.5, -9.4 + cy, bx + 7 + st * 0.5, -11.6 + cy, bx + 1, -10.4 + cy, bx - 6, -10.6 + cy], pal.belly);
    fb.poly([bx - 8, -18.2 + cy, bx - 1, -19 + cy, bx + 5.6 + st * 0.3, -16.8 + cy, bx + 5 + st * 0.3, -14.6 + cy, bx - 1, -16.8 + cy, bx - 7.6, -15.8 + cy], pal.fur2);
    fb.thick(bx - 5.5, -17.6 + cy, bx + 3.2 + st * 0.25, -17.2 + cy, 1.2, 1.3, pal.fur3);
    // near legs
    nekoLeg(fb, bx - 9 - st * 0.4 - p.legA * 2.2, cy, by, -Math.max(0, -p.legA) * 2.6, p.legA, pal, false, false);
    nekoLeg(fb, bx + 8 + st * 0.5 + p.legB * 2.4, cy, by, -Math.max(0, p.legB) * 2.6, p.legB, pal, false, true);
    // near tail (drawn over body rear)
    {
      const tx = t0x - 2 - p.tailA * 6, ty = t0y - 13 - p.tailA * 5;
      const fp = new Float32Array(16), fw = [2.0, 2.6, 2.4, 1.8, 1.1, 0.4];
      huPts(t0x, t0y, t0x - 5 - p.tailA * 1.5, t0y - 7.5 - p.tailA * 2, tx + 2.5, ty + 1.5, fw, fp, 0);
      huRibbon(fb, fp, fw, pal.fur1, ink, pal.fur0, -1, pal.fur3, 1, 0.1, 0.5);
      // ghost flames at both tips
      const fl = 1 + p.glow * 0.5;
      fb.polyO([tx - 2.2, ty + 2.5, tx - 2.8, ty - 1.6, tx - 0.8, ty - 0.4, tx + 0.6, ty - 4.4 * fl, tx + 2.2, ty - 0.6, tx + 3.0, ty + 2.5], pal.flame1, ink);
      fb.poly([tx - 0.8, ty + 1.6, tx + 0.2, ty - 1.2, tx + 1.0, ty - 2.6 * fl, tx + 1.8, ty - 0.2, tx + 1.6, ty + 1.8], pal.flame2);
      fb.poly([tx + 0.1, ty + 1.4, tx + 0.7, ty - 0.4, tx + 1.4, ty + 1.4], pal.flameCore);
      const tx2 = t0x - 6 - p.tailA * 6, ty2 = t0y - 15 - p.tailA * 6;
      fb.poly([tx2 - 2, ty2 + 1, tx2 - 1.6, ty2 - 2.6, tx2, ty2 - 1.2, tx2 + 1.6, ty2 - 4 * fl, tx2 + 2.6, ty2 - 0.4, tx2 + 2.2, ty2 + 2], pal.flame1);
      fb.poly([tx2, ty2 + 0.8, tx2 + 0.8, ty2 - 1.8 * fl, tx2 + 1.8, ty2 + 0.8], pal.flame2);
    }
    // head
    const hx = bx + 14 + st * 0.6 + p.headX, hy = -21 + cy + p.headY;
    const ht = p.headTilt * 0.12;
    // ears
    fb.polyO([hx - 5.6, hy - 3.2, hx - 5.0, hy - 11.2, hx + 0.2, hy - 5.8], pal.fur1, ink);
    fb.poly([hx - 4.4, hy - 4.6, hx - 4.2, hy - 9.2, hx - 0.8, hy - 5.8], pal.ear);
    fb.polyO([hx + 0.6, hy - 4.6, hx + 3.4, hy - 11.4, hx + 5.8, hy - 3.4], pal.fur1, ink);
    fb.poly([hx + 2.0, hy - 5.4, hx + 3.4, hy - 9.4, hx + 4.8, hy - 4.4], pal.earHi);
    // fluffy cheek
    fb.polyO([hx - 5.4, hy - 1.2, hx - 8.6, hy + 2.2, hx - 5.4, hy + 2.6, hx - 7.2, hy + 5.2, hx - 2.4, hy + 4.6, hx - 2.0, hy + 6.6, hx + 1.6, hy + 4.0, hx + 6.6, hy + 1.6, hx + 8.2, hy - 1.2, hx + 4.6, hy - 5.4, hx - 2.6, hy - 5.8], pal.fur1, ink);
    fb.poly([hx - 2.6, hy + 1.4, hx + 1.2, hy + 3.2, hx + 5.6, hy + 1.2, hx + 4.2, hy - 1.2, hx - 1.8, hy - 2.4] , pal.belly);
    fb.poly([hx - 4.4, hy - 4.2, hx - 0.4, hy - 5.0, hx + 3.8, hy - 3.0, hx + 1.8, hy - 2.6, hx - 2.4, hy - 3.0], pal.fur2);
    fb.thick(hx - 2.4, hy - 4.6, hx + 2.0, hy - 4.2, 1.2, 1.2, pal.fur3);
    // eye (big, glowing)
    const ex = hx + 2.8, ey = hy - 0.6;
    if (p.glow > 0.05) fb.disk(ex, ey, 4.0 + p.glow * 1.6, pal.eye, 55);
    if (p.blink > 0.5) fb.thick(ex - 2.6, ey + 0.2, ex + 2.4, ey + 0.2, 1.5, 1.4, ink);
    else {
      fb.polyO([ex - 3.0, ey + 0.2, ex + 0.2, ey - 2.8, ex + 3.0, ey - 0.4, ex + 1.6, ey + 2.2, ex - 1.4, ey + 2.2], pal.eye, ink);
      fb.poly([ex - 1.2, ey + 1.8, ex + 0.2, ey - 2.2, ex + 1.8, ey - 1.0, ex + 0.8, ey + 1.8], pal.pupil);
      fb.poly([ex - 1.6, ey - 0.2, ex - 0.4, ey - 1.6, ex + 0.6, ey - 0.4, ex - 0.2, ey + 0.8], pal.eyeHi);
      fb.disk(ex - 0.9, ey - 1.2, 0.7, P.white);
      // slit pupil
      fb.thick(ex + p.glow * 0.4, ey - 1.6, ex + p.glow * 0.4, ey + 1.6, 1.2, 1.2, pal.pupil);
    }
    // brow furrow
    fb.thick(hx - 0.2, hy - 3.6, hx + 5.2, hy - 2.4, 1.3, 1.2, ink);
    // nose + mouth
    fb.diskO(hx + 6.6, hy + 1.0, 1.2, pal.ear, ink);
    if (p.jaw > 0.15) {
      fb.polyO([hx + 2.4, hy + 3.4, hx + 6.8, hy + 2.6, hx + 6.6, hy + 4.6 + p.jaw * 3.2, hx + 3.8, hy + 5.0 + p.jaw * 2.6], '#3a1024', ink);
      fb.poly([hx + 4.2, hy + 4.8 + p.jaw * 1.4, hx + 6.2, hy + 4.4 + p.jaw * 1.4, hx + 5.8, hy + 5.2 + p.jaw * 1.8, hx + 4.4, hy + 5.4 + p.jaw * 1.8], pal.tongue);
      fb.polyO([hx + 5.4, hy + 2.4, hx + 6.6, hy + 2.2, hx + 6.2, hy + 4.4], pal.tooth, ink);
      fb.polyO([hx + 3.4, hy + 4.6 + p.jaw * 2.4, hx + 4.6, hy + 4.4 + p.jaw * 2.4, hx + 4.2, hy + 3.0 + p.jaw * 2.2], pal.tooth, ink);
    } else {
      fb.thick(hx + 3.6, hy + 3.8, hx + 5.2, hy + 4.4, 1.0, 1.0, ink); fb.thick(hx + 5.2, hy + 4.4, hx + 6.8, hy + 3.2, 1.0, 1.0, ink);
    }
    // whiskers
    fb.line(hx + 6, hy + 2.4, hx + 12.4, hy + 1.2, pal.whisk, 210);
    fb.line(hx + 6, hy + 3.0, hx + 12.0, hy + 4.6, pal.whisk, 190);
    fb.line(hx + 5.4, hy + 2.2, hx + 10.4, hy - 1.2, pal.whisk, 160);
    // collar + bell
    fb.limbO(hx - 5.2, hy + 5.4, hx + 1.6, hy + 6.0, 2.2, 2.2, pal.collar, ink);
    fb.diskO(hx + 1.4, hy + 7.6, 2.0, pal.bell, ink); fb.disk(hx + 0.8, hy + 7.0, 0.7, pal.bellHi);
    fb.line(hx + 0.6, hy + 7.8, hx + 2.2, hy + 7.8, ink);
    // claw flash
    if (p.claws > 0.1) {
      for (let i = 0; i < 3; i++) {
        const cxx = bx + 15 + i * 2.2, cyy = -15 + cy + i * 2.2;
        fb.thick(cxx, cyy, cxx + 6.5 * p.claws, cyy + 2.4, 2.0, 0.5, P.white);
        fb.thick(cxx - 0.5, cyy + 0.8, cxx + 6.0 * p.claws, cyy + 3.4, 1.2, 0.4, pal.fur3);
      }
      // pounce streak
      fb.thick(bx - 8, -17 + cy, bx - 22, -15 + cy, 2.0, 0.5, pal.flame1, 150);
    }
  } else if (ns === 1) {
    // ---- front view ----
    // tails up behind
    for (const s of [-1, 1]) {
      const ptr = s < 0 ? p.tailA : (p.tails - p.tailA);
      const fp = new Float32Array(12), fw = [1.8, 2.4, 2.2, 1.6, 0.9, 0.4];
      huPts(bx + s * 5, -14 + cy, bx + s * (10 + ptr * 2), -22 + cy, bx + s * (12 + ptr * 4), -29 + cy - ptr * 3, fw, fp, 0);
      huRibbon(fb, fp, fw, pal.fur1, ink, pal.fur0, -1, pal.fur3, 1);
      const fx = bx + s * (12 + ptr * 4), fy = -29 + cy - ptr * 3;
      fb.polyO([fx - 2.6, fy + 2.4, fx - 2.4, fy - 1.6, fx - 0.4, fy - 0.6, fx + 0.8, fy - 5.2 * (1 + p.glow * 0.4), fx + 2.6, fy - 0.6, fx + 3.2, fy + 2.4], pal.flame1, ink);
      fb.poly([fx - 0.8, fy + 1.6, fx + 0.4, fy - 1.8, fx + 1.4, fy - 2.6, fx + 2.0, fy + 1.6], pal.flame2);
      fb.disk(fx + 0.6, fy + 0.8, 0.8, pal.flameCore);
    }
    // body
    fb.ellO(bx, -11 + cy, 9, 10, pal.fur1, ink);
    fb.ell(bx, -8 + cy, 5.6, 6.4, pal.belly);
    fb.poly([bx - 5.4, -15 + cy, bx, -20 + cy, bx + 5.4, -15 + cy, bx + 3.6, -12.6 + cy, bx, -14.8 + cy, bx - 3.6, -12.6 + cy], pal.fur2);
    fb.thick(bx - 2.6, -16.4 + cy, bx + 3.2, -16.4 + cy, 1.2, 1.2, pal.fur3);
    // paws
    fb.ellO(bx - 5.4 + p.legA * 2, -2 - Math.max(0, p.legA) * 2 + by, 3.0, 2.2, pal.paw, ink);
    fb.ellO(bx + 5.4 - p.legB * 2, -2 - Math.max(0, p.legB) * 2 + by, 3.0, 2.2, pal.paw, ink);
    // head
    const hy = -22 + cy + p.headY;
    fb.polyO([bx - 8.6, hy - 3.4, bx - 9.4, hy - 12.6, bx - 2.4, hy - 6.6], pal.fur1, ink);
    fb.poly([bx - 7.6, hy - 4.6, bx - 8.2, hy - 10.4, bx - 3.8, hy - 6.4], pal.ear);
    fb.polyO([bx + 8.6, hy - 3.4, bx + 9.4, hy - 12.6, bx + 2.4, hy - 6.6], pal.fur1, ink);
    fb.poly([bx + 7.6, hy - 4.6, bx + 8.2, hy - 10.4, bx + 3.8, hy - 6.4], pal.earHi);
    fb.ellO(bx, hy, 8.4, 6.8, pal.fur1, ink);
    // cheek fluff
    fb.poly([bx - 8.2, hy + 1.2, bx - 11, hy + 3.8, bx - 7.8, hy + 4.0, bx - 9.2, hy + 6.2, bx - 4.8, hy + 5.6], pal.fur1); fb.poly([bx + 8.2, hy + 1.2, bx + 11, hy + 3.8, bx + 7.8, hy + 4.0, bx + 9.2, hy + 6.2, bx + 4.8, hy + 5.6], pal.fur1);
    fb.ell(bx, hy - 2.2, 6.0, 2.6, pal.fur2);
    fb.ell(bx, hy + 3.6, 4.6, 2.6, pal.belly);
    for (const s of [-1, 1]) {
      const ex = bx + s * 3.8, ey = hy - 0.4;
      if (p.glow > 0.05) fb.disk(ex, ey, 4.0 + p.glow * 1.4, pal.eye, 55);
      if (p.blink > 0.5) fb.thick(ex - 2.4, ey, ex + 2.4, ey, 1.4, 1.4, ink);
      else {
        fb.polyO([ex - 2.6, ey + 0.2, ex, ey - 2.8, ex + 2.6, ey + 0.2, ex + 1.4, ey + 2.2, ex - 1.4, ey + 2.2], pal.eye, ink);
        fb.thick(ex, ey - 1.6, ex, ey + 1.6, 1.4, 1.4, pal.pupil);
        fb.rect(ex - 1.4, ey - 1.2, ex - 0.4, ey - 0.2, P.white);
      }
    }
    fb.polyO([bx - 1.3, hy + 2.2, bx + 1.3, hy + 2.2, bx, hy + 3.8], pal.ear, ink);
    if (p.jaw > 0.15) { fb.ellO(bx, hy + 5.4 + p.jaw * 1.2, 2.2, 1.4 + p.jaw * 1.6, '#3a1024', ink); fb.ell(bx, hy + 6.0 + p.jaw * 1.6, 1.4, 0.9 + p.jaw, pal.tongue); }
    else { fb.thick(bx - 2, hy + 4.6, bx, hy + 5.4, 1.1, 1.1, ink); fb.thick(bx, hy + 5.4, bx + 2, hy + 4.6, 1.1, 1.1, ink); }
    fb.line(bx - 5, hy + 3.2, bx - 11, hy + 2.4, pal.whisk, 200); fb.line(bx + 5, hy + 3.2, bx + 11, hy + 2.4, pal.whisk, 200);
    fb.limbO(bx - 6.4, hy + 6.0, bx + 6.4, hy + 6.4, 2.2, 2.2, pal.collar, ink);
    fb.diskO(bx, hy + 8.2, 2.2, pal.bell, ink); fb.disk(bx - 0.7, hy + 7.6, 0.7, pal.bellHi);
  } else {
    // ---- back view ----
    for (const s of [-1, 1]) {
      const ptr = s < 0 ? p.tailA : (p.tails - p.tailA);
      const fp = new Float32Array(12), fw = [1.8, 2.4, 2.2, 1.6, 0.9, 0.4];
      huPts(bx + s * 4.6, -12 + cy, bx + s * (9 + ptr * 2), -20 + cy, bx + s * (10 + ptr * 4), -27 + cy - ptr * 3, fw, fp, 0);
      huRibbon(fb, fp, fw, pal.fur1, ink, pal.fur0, -1, pal.fur3, 1);
      const fx = bx + s * (10 + ptr * 4), fy = -27 + cy - ptr * 3;
      fb.polyO([fx - 2.6, fy + 2.4, fx - 2.4, fy - 1.6, fx - 0.4, fy - 0.6, fx + 0.8, fy - 5.2 * (1 + p.glow * 0.4), fx + 2.6, fy - 0.6, fx + 3.2, fy + 2.4], pal.flame1, ink);
      fb.poly([fx - 0.8, fy + 1.6, fx + 0.4, fy - 1.8, fx + 1.4, fy - 2.6, fx + 2.0, fy + 1.6], pal.flame2);
    }
    fb.ellO(bx, -11 + cy, 9, 10, pal.fur1, ink);
    fb.poly([bx - 5, -15 + cy, bx, -19.5 + cy, bx + 5, -15 + cy, bx + 3.4, -12.6 + cy, bx, -14.6 + cy, bx - 3.4, -12.6 + cy], pal.fur2);
    fb.thick(bx - 2.6, -16.2 + cy, bx + 3.2, -16.2 + cy, 1.2, 1.2, pal.fur3);
    // hind paws
    fb.ellO(bx - 5.4 + p.legB * 2, -2.4 - Math.max(0, -p.legB) * 2 + by, 3.2, 2.4, pal.belly, ink);
    fb.ellO(bx + 5.4 - p.legA * 2, -2.4 - Math.max(0, p.legA) * 2 + by, 3.2, 2.4, pal.belly, ink);
    // head from behind
    const hy = -22 + cy + p.headY;
    fb.polyO([bx - 8.6, hy - 3.4, bx - 9.4, hy - 12.6, bx - 2.4, hy - 6.6], pal.fur1, ink);
    fb.polyO([bx + 8.6, hy - 3.4, bx + 9.4, hy - 12.6, bx + 2.4, hy - 6.6], pal.fur1, ink);
    fb.poly([bx - 7.6, hy - 4.8, bx - 8.2, hy - 10.2, bx - 4.0, hy - 6.6], pal.fur0);
    fb.poly([bx + 7.6, hy - 4.8, bx + 8.2, hy - 10.2, bx + 4.0, hy - 6.6], pal.fur0);
    fb.ellO(bx, hy, 8.4, 6.8, pal.fur1, ink);
    fb.ell(bx, hy - 2.0, 6.0, 2.8, pal.fur2);
    fb.thick(bx - 3.4, hy - 3.0, bx + 3.6, hy - 3.0, 1.2, 1.2, pal.fur3);
    // collar seen from back
    fb.limbO(bx - 6.4, hy + 6.2, bx + 6.4, hy + 6.2, 2.2, 2.2, pal.collar, ink);
  }
  // elite: gold bell + forehead mark are in palette; add small glow
  if (p.stars > 0.5) ykStars(fb, bx, (ns === 0 ? -34 : -36) + cy, 3, p.clock, pal.bell, P.white);
  if (p.dissolve > 0) {
    fb.erode(p.dissolve, 41);
    for (let i = 0; i < 8; i++) {
      const a = i * 0.8 + 0.3, rad = 8 + p.dissolve * 16 + (i % 3) * 3;
      const px = bx + Math.cos(a) * rad, py = -12 + cy + Math.sin(a) * rad * 0.8 - p.dissolve * 7;
      fb.poly([px, py - 2.4, px + 2.2, py, px, py + 2.2, px - 2.2, py], i % 2 ? pal.flame1 : pal.flame2, 235);
    }
  }
}

ACTORS.nekomata = {
  cw: 132, ch: 96, ox: 66, oy: 72,
  base: NEKO_BASE,
  clips: compileActor({ base: NEKO_BASE, clips: NEKO_CLIPS }),
  draw(fb, p, pose, view, face) { drawNekomata(fb, p, view, pose); },
  variantKey(pose) { return pose.elite ? '1' : '0'; },
};


// ---- 23-tengu.js ----
// ===========================================================================
// YOKAI 6 — TENGU GALE, winged crow-goblin (~50px, wind fan & red mask)
// ===========================================================================
const TEN_PAL = {
  f0: '#0c1024', f1: '#222c52', f2: '#3e5088', f3: '#88a8e0',
  m0: '#8a1c2c', m1: '#d63a3f', m2: '#ff6a62', mHi: '#ffb49a',
  eye: '#ffd45a', eyeHi: '#fff6d0', pupil: '#1a0f14',
  h0: '#9aa8c8', h1: '#dbe4f6', h2: '#ffffff',
  gold: '#f6c453', goldHi: '#ffe9a8', gold0: '#8a5a1e',
  fan: '#f4efe4', fan0: '#c2bcae', fanR: '#d63a3f', fanRHi: '#ff7a6a', fanR0: '#8a1c2c',
  handle: '#6b4a22', handleHi: '#b07a38',
  leg0: '#3a3c52', leg1: '#6c7088', legHi: '#b0b8d0', claw: '#f6f0d8',
  sash: '#f6f1e6', sash0: '#b9c0d0', ink: '#1a1430', gust: '#b6ffe6', gust0: '#4bbd8c',
  tooth: '#fff6e0', tongue: '#e8484c',
};
const TEN_PAL_E = Object.assign({}, TEN_PAL, {
  m1: '#c0303a', m2: '#ff8a5a', fan: '#ffe9a8', fanR: '#ff5a5f', f2: '#3e3a7a', f3: '#a08cff', f1: '#1c1c4a', gust: '#ffd27a', gust0: '#ff8f42',
});

const TEN_BASE = {
  x: 0, lift: 0, crouch: 0, lean: 0, hipX: 0, headX: 0, headY: 0, jaw: 0, wingS: 0.55, wingF: 0, wingS2: 1,
  fanA: 120, fanArmX: 6, fanArmY: 8, fanS: 1, offArmX: 2, offArmY: 10, legA: 0, legB: 0, glow: 0, gust: 0,
  stars: 0, clock: 0, dissolve: 0, blink: 0, swirl: 0, stomp: 0, rumble: 0,
};

const TEN_CLIPS = {
  rise: {
    dur: 0.42,
    keys: [
      K(0, { lift: -10, wingS: 0.3, wingF: 1, crouch: 4, swirl: 1, glow: 0, jaw: 0.2, stars: 0, dissolve: 0, gust: 0 }),
      K(10, { lift: -6, wingS: 1.0, wingF: -0.6, swirl: 0.65, crouch: 1, jaw: 0.4 }, 'out'),
      K(18, { lift: -2, wingS: 0.8, wingF: 0.6, swirl: 0.2, crouch: 0, jaw: 0.3 }, 'out'),
      K(25, { lift: 0, wingS: 0.55, wingF: 0, swirl: 0, jaw: 0.1 }),
    ],
  },
  chase: {
    loop: true, cycle: 0.7, fps: 15,
    keys: [
      K(0.0, { lift: 0, wingS: 0.5, wingF: 0.7, fanA: 120, legA: 1, legB: -1, lean: 3, crouch: 2, headY: 0.3, gust: 0, swirl: 0, stars: 0, dissolve: 0, jaw: 0.1, glow: 0 }),
      K(0.25, { lift: -4, wingS: 0.9, wingF: -0.7, legA: 0.2, legB: -0.2, lean: 2, crouch: 1, fanA: 140, headY: 0 }),
      K(0.5, { lift: -1, wingS: 0.5, wingF: 0.7, legA: -1, legB: 1, crouch: 3, lean: 3, fanA: 120, headY: 0.3 }),
      K(0.75, { lift: -4, wingS: 0.9, wingF: -0.7, legA: -0.2, legB: 0.2, lean: 2, crouch: 1, fanA: 140, headY: 0 }),
      K(1.0, { lift: 0, wingS: 0.5, wingF: 0.7, fanA: 120, legA: 1, legB: -1, lean: 3, crouch: 2, headY: 0.3 }),
    ],
  },
  windup: {
    dur: 0.68,
    keys: [
      K(0, { x: 0, lift: 0, crouch: 2, lean: 0, wingS: 0.55, wingF: 0, fanA: 120, fanArmX: 6, fanArmY: 8, fanS: 1, offArmX: 2, offArmY: 10, jaw: 0, glow: 0, gust: 0, headY: 0, headX: 0 }),
      // snaps into a crouched fan-caster: wings flung wide/high behind, fan
      // cocked back overhead, off arm raised, knees bent and leaning away.
      K(7, { crouch: 5, lean: -5, wingS: 1.35, wingF: 0.7, fanA: -95, fanArmX: 4, fanArmY: -12, fanS: 1.14, jaw: 0.25, glow: 0.5, gust: 0.25, offArmX: -3, offArmY: 2, headY: -0.4, headX: -0.5 }, 'out'),
      K(14, { crouch: 8, lean: -8, wingS: 1.75, wingF: 1.1, fanA: -118, fanArmX: 1, fanArmY: -18, fanS: 1.3, jaw: 0.6, glow: 1, gust: 0.8, offArmX: -6, offArmY: -4, headY: -0.9, headX: -1 }, 'out'),
      K(30, { crouch: 8.5, lean: -8.4, wingS: 1.8, wingF: 1.15, fanA: -122, fanArmX: 0, fanArmY: -19, fanS: 1.34, jaw: 0.75, glow: 1, gust: 1, offArmX: -6, offArmY: -5, headY: -1, headX: -1.2, legA: 0.4, legB: 0.4 }),
      K(40, { crouch: 8.5, lean: -8.5, wingS: 1.82, wingF: 1.16, fanA: -122, fanArmX: 0, fanArmY: -19.5, fanS: 1.35, jaw: 0.8, glow: 1, gust: 1.1, offArmX: -6, offArmY: -5, headY: -1.1, headX: -1.2, legA: 0.4, legB: 0.4 }),
    ],
  },
  strike: {
    dur: 0.12,
    keys: [
      K(0, { x: 0, lift: 0, crouch: 8, lean: -8, wingS: 1.75, wingF: 1.1, fanA: -118, fanArmX: 1, fanArmY: -18, fanS: 1.3, jaw: 0.8, glow: 0.9, gust: 1, offArmX: -6, offArmY: -4, swirl: 0, legA: 0.4, legB: 0.4, headX: -1.2, headY: -1 }),
      // 2 frame snap: lunges, wings clap forward/down, fan sweeps across the front
      K(2, { x: 7, lift: -1.5, lean: 10, crouch: 8, wingS: 1.0, wingF: -1.25, fanA: 28, fanArmX: 19, fanArmY: 0, fanS: 1.15, jaw: 1.1, glow: 0.6, gust: 1.35, offArmX: -8, offArmY: 3, headY: 0.8, headX: 1.5, legA: -0.6, legB: 0.6 }, 'lin'),
      K(4, { x: 9, lift: -1, lean: 12, crouch: 9, wingS: 0.95, wingF: -1.1, fanA: 52, fanArmX: 22, fanArmY: 4, fanS: 1.05, jaw: 1.1, gust: 1.3, glow: 0.3, offArmX: -8, offArmY: 4, headY: 1, headX: 1.8, legA: -0.5, legB: 0.5 }, 'lin'),
      K(7, { x: 6, lift: 0, lean: 5, crouch: 5, wingS: 0.7, wingF: -0.2, fanA: 98, fanArmX: 15, fanArmY: 8, fanS: 1, jaw: 0.4, gust: 0.6, glow: 0, headY: 0.4, headX: 0.6, legA: 0, legB: 0 }),
    ],
  },
  recover: {
    dur: 0.52,
    keys: [
      K(0, { x: 2, lift: 0, crouch: 5, lean: 4, wingS: 0.5, wingF: 0.2, fanA: 125, fanArmX: 10, fanArmY: 10, jaw: 0.4, glow: 0, gust: 0.2, offArmX: 2, offArmY: 10, headY: 0.8, swirl: 0 }),
      K(12, { crouch: 4, lean: 2, wingS: 0.4, wingF: -0.2, fanA: 135, jaw: 0.2, headY: 0.4, gust: 0 }, 'out'),
      K(20, { crouch: 2, lean: 1, wingS: 0.55, wingF: 0.3, fanA: 120, fanArmX: 8, fanArmY: 8, headY: 0.1 }),
      K(31, { x: 0, crouch: 2, lean: 0, wingS: 0.55, wingF: 0, fanA: 120, fanArmX: 6, fanArmY: 8, jaw: 0, headY: 0 }),
    ],
  },
  stun: {
    dur: 0.9, fps: 30,
    keys: [
      K(0, { x: 0, lift: 0, crouch: 5, lean: 3, wingS: 0.22, wingF: 0, fanA: 150, fanArmX: 4, fanArmY: 12, jaw: 0.35, stars: 1, clock: 0, headY: 1.5, blink: 1, glow: 0, gust: 0, swirl: 0, offArmX: 2, offArmY: 12 }),
      K(10, { clock: 1.6, headY: 2.1, lean: 4 }),
      K(20, { clock: 3.1, headY: 1.5, lean: 2 }),
      K(27, { clock: 4.6, headY: 2.0, lean: 3.6 }),
    ],
  },
  dead: {
    dur: 0.5, fps: 30,
    keys: [
      K(0, { x: -2, lift: -3, crouch: 1, lean: -6, wingS: 1.25, wingF: -1, jaw: 1, glow: 0.6, dissolve: 0, swirl: 0, stars: 0, clock: 0, headY: 0 }),
      K(4, { x: 0, lift: 0, crouch: 5, lean: 5, wingS: 0.4, wingF: 0.2, jaw: 0.5, glow: 0.2, dissolve: 0.1, swirl: 0.4, headY: 1 }, 'in'),
      K(9, { crouch: 6, lean: 6, wingS: 0.2, wingF: 0, dissolve: 0.45, swirl: 0.7, jaw: 0.3 }, 'lin'),
      K(15, { crouch: 7, lean: 6, wingS: 0.1, dissolve: 1, swirl: 1, jaw: 0, glow: 0 }, 'lin'),
    ],
  },
};

function tenWing(fb, px, py, S, F, pal, ink, back) {
  // crow wing: 5 blade feathers fanning from shoulder
  const n = 5;
  const baseAng = -2.05 - S * 0.55 + F * 0.38 + (back ? -0.12 : 0.06);
  for (let i = n - 1; i >= 0; i--) {
    const k = i / (n - 1);
    const ang = baseAng + k * (0.5 + S * 0.95);
    const len = (10 + S * 16) * (0.72 + 0.32 * Math.sin((k * 0.8 + 0.25) * Math.PI)) * (back ? 0.92 : 1);
    const bw = 2.6 + S * 1.0;
    const tipx = px + Math.cos(ang) * len, tipy = py + Math.sin(ang) * len + F * 2.5 * k;
    const nx = -Math.sin(ang), ny = Math.cos(ang);
    const midx = px + Math.cos(ang) * len * 0.55, midy = py + Math.sin(ang) * len * 0.55 + 1.2;
    const feather = [px + nx * 1.6, py + ny * 1.6, midx + nx * bw, midy + ny * bw, tipx, tipy, midx - nx * bw * 0.8, midy - ny * bw * 0.8, px - nx * 1.6, py - ny * 1.6];
    fb.polyO(feather, back ? pal.f0 : pal.f1, ink);
    // feather edge highlight + blue sheen tip
    fb.thick(midx + nx * bw * 0.55, midy + ny * bw * 0.55, tipx - Math.cos(ang) * 2.2, tipy - Math.sin(ang) * 2.2, 1.2, 0.7, back ? pal.f1 : pal.f2);
    fb.thick(tipx - Math.cos(ang) * 4.4, tipy - Math.sin(ang) * 4.4, tipx - Math.cos(ang) * 0.8, tipy - Math.sin(ang) * 0.8, 1.3, 0.8, pal.f3);
  }
}

function drawTengu(fb, p, view, pose) {
  const pal = (pose && pose.elite) ? TEN_PAL_E : TEN_PAL, ink = INK;
  const elite = pose && pose.elite;
  const fi = p._fi || 0;
  const ns = view === 1 ? 1 : view === 2 ? -1 : 0;
  const bx = p.x + p.rumble, by = p.lift, cy = by + p.crouch * 0.8, st = 0;
  fb.ell(bx * 0.5, 1.8, 14, 3.6, C('#04060d'), 120);
  if (p.swirl > 0.05) {
    const s = p.swirl;
    fb.arc(bx, 5, 22 * s, 0.2, 2.8, 2.2, pal.f2, 210);
    fb.arc(bx, 5, 13 * s, 3.3, 5.7, 1.9, pal.gust, 190);
    fb.arc(bx, 5, 26 * s, 0.9, 2.2, 1.4, pal.gust0, 170);
  }
  const shX = bx + 1, shY = -30 + cy; // shoulder pivot for wings
  if (ns === 0) {
    // ---- side view ----
    // far wing
    tenWing(fb, shX - 2, shY - 2, p.wingS * 0.92, -p.wingF, pal, ink, true);
    // bird legs
    const hipY = -15 + cy, pawY = -1.4 + by;
    for (const [lx, sw, far] of [[bx - 2, p.legB, true], [bx + 3, p.legA, false]]) {
      const fx = lx + sw * 3.6, fy = pawY - Math.max(0, sw) * 2.6;
      fb.limbO(lx, hipY, lx - 1.4 + sw * 1.6, hipY + 7, 5.0, 4.2, far ? pal.f0 : pal.f1, ink);
      fb.limbO(lx - 1.4 + sw * 1.6, hipY + 7, fx, fy - 1.4, 2.4, 2.0, far ? pal.leg0 : pal.leg1, ink);
      fb.thick(lx - 1.0 + sw * 1.6, hipY + 8, fx - 0.4, fy - 2.4, 0.8, 0.7, far ? pal.leg1 : pal.legHi);
      // talons (3 toes)
      for (let t = -1; t <= 1; t++) {
        fb.thick(fx, fy - 1.2, fx + 3.6 + t * 1.2, fy + 0.6, 1.8, 1.0, pal.claw);
        fb.line(fx + 2.4 + t * 1.0, fy - 0.2, fx + 3.8 + t * 1.2, fy + 0.8, ink);
      }
      fb.line(fx - 2.2, fy - 1.0, fx - 4.2, fy + 0.4, pal.claw);
    }
    // body (feathered cloak)
    const body = [
      bx - 8, -18 + cy, bx - 7, -28 + cy, bx - 2, -35 + cy, bx + 5, -36 + cy, bx + 10, -30 + cy,
      bx + 10, -20 + cy, bx + 6, -13 + cy, bx - 1, -12 + cy, bx - 6, -13 + cy, bx - 9, -15 + cy,
    ];
    fb.polyO(body, pal.f1, ink);
    fb.poly([bx - 8, -16 + cy, bx - 7, -27 + cy, bx - 3, -34 + cy, bx - 1, -30 + cy, bx - 4, -24 + cy, bx - 4, -16 + cy], pal.f0);
    fb.poly([bx + 5, -35 + cy, bx + 9, -30 + cy, bx + 9, -23 + cy, bx + 6, -26 + cy, bx + 4.6, -31 + cy], pal.f2);
    fb.thick(bx + 1, -33 + cy, bx + 6.4, -29 + cy, 1.3, 1.4, pal.f3);
    // feather hem tufts
    for (let i = 0; i < 4; i++) { const hx = bx - 6 + i * 4.2, hy = -13 + cy + (i % 2) * 0.8; fb.polyO([hx - 2, hy - 1, hx + 2, hy - 1, hx + 0.6, hy + 4.2 + (i % 2) * 1.2, hx - 1.0, hy + 2.6], i === 0 ? pal.f0 : pal.f1, ink); }
    // white sash + shoulder plate
    fb.limbO(bx - 5, -24 + cy, bx + 8, -25 + cy, 2.8, 2.8, pal.sash, ink);
    fb.thick(bx - 2, -23.2 + cy, bx + 4, -24.2 + cy, 1.2, 1.2, pal.sash0);
    fb.polyO([bx + 1, -33 + cy, bx + 7, -35 + cy, bx + 11, -31 + cy, bx + 7, -28 + cy, bx + 2, -29 + cy], elite ? pal.gold : pal.f2, ink);
    fb.thick(bx + 3.4, -32.6 + cy, bx + 8, -32.6 + cy, 1.2, 1.2, elite ? pal.goldHi : pal.f3);
    // off arm
    const oax = bx + 3 + p.offArmX, oay = -28 + cy + p.offArmY;
    fb.limbO(bx + 2, -27 + cy, oax, oay, 5.6, 4.6, pal.f1, ink);
    fb.diskO(oax, oay, 2.8, pal.leg1, ink);
    // head: red mask + long nose + white mane
    const hx = bx + 10 + p.headX, hy = -40 + cy + p.headY;
    // mane (back)
    fb.polyO([hx - 4, hy - 5, hx - 12, hy - 8, hx - 8.4, hy - 3.4, hx - 14.4, hy - 2.3, hx - 8.4, hy + 0.6, hx - 12.6, hy + 4.6, hx - 5.6, hy + 4.0, hx - 6.6, hy + 8.0, hx - 1.6, hy + 5.4], pal.h1, ink);
    fb.poly([hx - 6, hy - 5.2, hx - 10.6, hy - 6.8, hx - 7.6, hy - 3.2, hx - 8.6, hy - 0.6, hx - 4.6, hy - 1.2], pal.h2);
    fb.poly([hx - 7.4, hy + 1.6, hx - 10.4, hy + 2.6, hx - 6.4, hy + 3.4, hx - 4.4, hy + 2.2], pal.h0);
    // head base (mask)
    fb.ellO(hx, hy, 6.6, 6.0, pal.m1, ink);
    fb.ell(hx - 2.2, hy + 2.6, 4.2, 2.8, pal.m0);
    fb.ell(hx + 1.8, hy - 2.2, 3.6, 2.4, pal.m2);
    // long nose (protrudes forward-down)
    fb.polyO([hx + 3.4, hy - 1.6, hx + 14.6, hy + 1.4, hx + 15.0, hy + 2.8, hx + 4.2, hy + 2.8], pal.m1, ink);
    fb.thick(hx + 4.6, hy - 0.8, hx + 12.6, hy + 1.2, 1.8, 1.2, pal.m2);
    fb.disk(hx + 14.6, hy + 2.0, 1.1, pal.m0);
    // nose ring (elite) or highlight
    if (elite) { fb.diskO(hx + 12.2, hy + 3.6, 1.7, pal.gold, ink); fb.disk(hx + 12.2, hy + 3.6, 0.7, pal.m0); }
    // eye
    const ex = hx + 2.6, ey = hy - 1.6;
    if (p.blink > 0.5) fb.thick(ex - 2.4, ey + 0.2, ex + 2.4, ey + 0.2, 1.4, 1.4, ink);
    else {
      fb.polyO([ex - 3.0, ey + 0.2, ex + 0.2, ey - 2.4, ex + 3.0, ey - 0.2, ex + 1.4, ey + 1.8, ex - 1.6, ey + 1.8], pal.eye, ink);
      fb.thick(ex + 0.6, ey - 1.6, ex + 0.4, ey + 1.4, 1.3, 1.3, pal.pupil);
      fb.disk(ex - 0.8, ey - 0.5, 0.8, P.white);
    }
    // angry brow
    fb.thick(hx - 2.4, hy - 3.6, hx + 5.0, hy - 2.2, 1.6, 1.4, ink);
    // mouth / beak
    if (p.jaw > 0.15) {
      const jy = hy + 4.4;
      fb.polyO([hx + 1.6, jy - 1.0, hx + 9.4, jy - 0.4, hx + 8.6, jy + 2.4 + p.jaw * 3.4, hx + 4.4, jy + 3.0 + p.jaw * 2.6, hx + 1.4, jy + 2.2], '#3a1020', ink);
      fb.poly([hx + 3.4, jy + 1.6 + p.jaw * 1.2, hx + 7.6, jy + 1.8 + p.jaw * 1.2, hx + 6.6, jy + 2.6 + p.jaw * 2.0, hx + 4.2, jy + 2.6 + p.jaw * 1.8], pal.tongue);
      fb.polyO([hx + 7.0, jy - 0.4, hx + 8.8, jy - 0.2, hx + 8.2, jy + 1.8], pal.tooth, ink);
      fb.polyO([hx + 2.6, jy - 0.8, hx + 4.2, jy - 0.8, hx + 3.6, jy + 1.4], pal.tooth, ink);
      fb.polyO([hx + 4.6, jy + 2.4 + p.jaw * 2.2, hx + 5.8, jy + 2.4 + p.jaw * 2.2, hx + 5.2, jy + 0.8 + p.jaw * 2.0], pal.tooth, ink);
    } else {
      fb.thick(hx + 2.8, hy + 4.0, hx + 8.8, hy + 3.4, 1.2, 1.1, ink);
      fb.poly([hx + 7.4, hy + 3.8, hx + 8.8, hy + 3.6, hx + 8.2, hy + 5.4], pal.tooth);
    }
    // black tokin cap + gold ball
    fb.polyO([hx - 2.6, hy - 5.2, hx - 1.6, hy - 8.2, hx + 2.2, hy - 8.4, hx + 3.4, hy - 5.4], ink, ink);
    fb.diskO(hx + 0.6, hy - 8.6, 1.7, pal.gold, ink); fb.disk(hx + 0.1, hy - 9.1, 0.6, pal.goldHi);
    // near wing (in front of body, behind arm)
    tenWing(fb, shX + 3, shY, p.wingS, p.wingF, pal, ink, false);
    // fan arm + fan
    const fax = bx + 2 + p.fanArmX + 0, fay = shY + 2 + p.fanArmY;
    fb.limbO(bx + 4, shY + 1, fax, fay, 5.0, 4.0, pal.f1, ink);
    const fa = p.fanA * Math.PI / 180;
    const fx = fax + Math.cos(fa) * 9.5, fy = fay + Math.sin(fa) * 9.5;
    // handle
    fb.limbO(fax - Math.cos(fa) * 3, fay - Math.sin(fa) * 3, fx, fy, 2.0, 2.0, pal.handle, ink);
    fb.thick(fax - Math.cos(fa) * 2, fay - Math.sin(fa) * 2, fx - Math.cos(fa) * 2, fy - Math.sin(fa) * 2, 0.8, 0.8, pal.handleHi);
    // fan disk (scales with fanS for big windup/strike silhouettes)
    const fs = p.fanS || 1;
    fb.diskO(fx, fy, 7.6 * fs, pal.fan, ink);
    fb.disk(fx + 0.8 * fs, fy + 1.0 * fs, 6.4 * fs, pal.fan0);
    fb.disk(fx - 0.4 * fs, fy - 0.6 * fs, 6.0 * fs, pal.fan);
    // rising sun / wind motif
    fb.diskO(fx - 0.2, fy - 0.2, 3.4 * fs, pal.fanR, ink);
    fb.disk(fx - 0.8 * fs, fy - 0.8 * fs, 2.0 * fs, pal.fanRHi);
    fb.arc(fx, fy, 5.4 * fs, 0.3, 1.6, 1.2, pal.fanR0, 230);
    fb.arc(fx, fy, 5.4 * fs, 3.5, 4.8, 1.2, pal.fanR0, 230);
    // rim studs
    for (let i = 0; i < 5; i++) { const a = i * 1.257 + 0.4; fb.disk(fx + Math.cos(a) * 6.4 * fs, fy + Math.sin(a) * 6.4 * fs, 0.9, pal.gold); }
    if (elite) fb.diskO(fx, fy, 1.4, pal.goldHi, ink);
    // gripping hand over handle
    fb.diskO(fax, fay, 2.9, pal.leg1, ink);
    fb.disk(fax - 0.7, fay - 0.8, 1.1, pal.legHi);
    // gust fx during windup/strike
    if (p.gust > 0.05) {
      const g = p.gust;
      for (let i = 0; i < 3; i++) {
        const rr = 6 + i * 5, a0 = fi * 0.5 + i * 2.1 + (p.fanA < 0 ? -1.2 : 0.4);
        const gx = p.fanA < 0 ? fx - 2 : fx + 4, gy = p.fanA < 0 ? fy - 4 : fy + 6;
        fb.arc(gx, gy, rr, a0, a0 + 1.6, 1.7, i === 1 ? P.white : pal.gust, 190 * g);
        if (i === 0) fb.arc(gx, gy, rr + 4, a0 + 2.4, a0 + 3.4, 1.3, pal.gust0, 170 * g);
      }
      if (p.gust > 0.6) { fb.glint(fx + (p.fanA < 0 ? 0 : 8), fy + (p.fanA < 0 ? -8 : 8), 4 + p.gust * 2, pal.gust, P.white); }
    }
  } else if (ns === 1) {
    // ---- front view ----
    tenWing(fb, bx - 7, -31 + cy, p.wingS, p.wingF, pal, ink, true);
    tenWing(fb, bx + 7, -31 + cy, p.wingS, -p.wingF, pal, ink, true);
    // legs
    for (const s of [-1, 1]) {
      const lx = bx + s * 4, fx = lx + s * (p.legA * s > 0 ? 2.4 : 1.2), fy = -1.4 + by - Math.max(0, s * p.legA) * 2.2;
      fb.limbO(lx, -15 + cy, lx + s * 1.2, -8 + cy, 5.0, 4.0, pal.f1, ink);
      fb.limbO(lx + s * 1.2, -8 + cy, fx, fy - 1.4, 2.4, 2.0, pal.leg1, ink);
      for (let t = -1; t <= 1; t++) fb.thick(fx, fy - 1.2, fx + t * 2.2, fy + 0.6, 1.8, 1.0, pal.claw);
    }
    // body
    fb.ellO(bx, -25 + cy, 10, 12, pal.f1, ink);
    fb.ell(bx, -20 + cy, 6.4, 6.0, pal.f2);
    for (let i = 0; i < 5; i++) { const hx = bx - 8 + i * 4; fb.polyO([hx - 2, -14 + cy, hx + 2, -14 + cy, hx + 0.5, -9.4 + cy + (i % 2), hx - 1, -11 + cy], i % 2 ? pal.f1 : pal.f0, ink); }
    fb.limbO(bx - 8, -25 + cy, bx + 8, -25 + cy, 2.6, 2.6, pal.sash, ink);
    // head
    const hx = bx + p.headX, hy = -40 + cy + p.headY;
    fb.polyO([hx - 5, hy - 5, hx - 10, hy - 8.4, hx - 7, hy - 3.4, hx - 11, hy - 1.4, hx - 6.4, hy + 0.4, hx - 8.6, hy + 4, hx - 3.4, hy + 3.4], pal.h1, ink);
    fb.polyO([hx + 5, hy - 5, hx + 10, hy - 8.4, hx + 7, hy - 3.4, hx + 11, hy - 1.4, hx + 6.4, hy + 0.4, hx + 8.6, hy + 4, hx + 3.4, hy + 3.4], pal.h1, ink);
    fb.ellO(hx, hy, 6.8, 6.0, pal.m1, ink);
    fb.ell(hx, hy + 2.6, 4.4, 2.6, pal.m0);
    fb.ell(hx, hy - 2.2, 4.4, 2.4, pal.m2);
    // nose protruding toward camera (foreshortened drop)
    fb.ellO(hx, hy + 2.4, 2.8, 3.8, pal.m1, ink);
    fb.ell(hx - 0.8, hy + 1.6, 1.2, 1.8, pal.m2);
    if (elite) fb.diskO(hx, hy + 6.0, 1.7, pal.gold, ink);
    for (const s of [-1, 1]) {
      const ex = hx + s * 3.9, ey = hy - 1.6;
      if (p.blink > 0.5) fb.thick(ex - 2.2, ey, ex + 2.2, ey, 1.4, 1.4, ink);
      else { fb.polyO([ex - 2.4, ey, ex, ey - 2.4, ex + 2.4, ey - 0.6, ex + 1.4, ey + 1.6, ex - 1.4, ey + 1.6], pal.eye, ink); fb.thick(ex, ey - 1.2, ex, ey + 1.2, 1.2, 1.2, pal.pupil); fb.disk(ex - 0.7, ey - 0.4, 0.7, P.white); }
      fb.thick(ex - s * 2.6, ey - 3.2, ex + s * 2.2, ey - 3.8, 1.5, 1.4, ink);
    }
    if (p.jaw > 0.15) { fb.ellO(hx, hy + 5.0 + p.jaw * 0.6, 3.0, 1.6 + p.jaw * 1.8, '#3a1020', ink); fb.ell(hx, hy + 5.6 + p.jaw, 1.9, 0.9 + p.jaw, pal.tongue); fb.polyO([hx - 2.4, hy + 3.8, hx - 1.0, hy + 3.8, hx - 1.7, hy + 5.8], pal.tooth, ink); fb.polyO([hx + 2.4, hy + 3.8, hx + 1.0, hy + 3.8, hx + 1.7, hy + 5.8], pal.tooth, ink); }
    else fb.thick(hx - 2.2, hy + 4.6, hx + 2.2, hy + 4.6, 1.2, 1.2, ink);
    fb.polyO([hx - 2.6, hy - 5.2, hx - 1.6, hy - 8.2, hx + 2.2, hy - 8.4, hx + 3.4, hy - 5.4], ink, ink);
    fb.diskO(hx + 0.4, hy - 8.6, 1.7, pal.gold, ink); fb.disk(hx - 0.1, hy - 9.1, 0.6, pal.goldHi);
    // near wings (front)
    tenWing(fb, bx - 9, -30 + cy, p.wingS, p.wingF, pal, ink, false);
    tenWing(fb, bx + 9, -30 + cy, p.wingS, -p.wingF, pal, ink, false);
    // fan arm (right)
    const fax = bx + 8 + p.fanArmX * 0.7, fay = -28 + cy + p.fanArmY;
    fb.limbO(bx + 8, -27 + cy, fax, fay, 5.0, 4.0, pal.f1, ink);
    const fa = p.fanA * Math.PI / 180, fx = fax + Math.cos(fa) * 9.5 * 0.6, fy = fay - 9.5;
    const fsf = p.fanS || 1;
    fb.limbO(fax, fay, fx, fy, 2.0, 2.0, pal.handle, ink);
    fb.diskO(fx, fy, 7.6 * fsf, pal.fan, ink); fb.disk(fx + 0.6 * fsf, fy + 0.8 * fsf, 6.2 * fsf, pal.fan0); fb.disk(fx - 0.4 * fsf, fy - 0.4 * fsf, 6.0 * fsf, pal.fan);
    fb.diskO(fx, fy, 3.2 * fsf, pal.fanR, ink); fb.disk(fx - 0.6 * fsf, fy - 0.6 * fsf, 1.8 * fsf, pal.fanRHi);
    fb.diskO(fax, fay, 2.9, pal.leg1, ink);
    // off arm (left) fist
    const oax = bx - 8 + p.offArmX * 0.7, oay = -27 + cy + p.offArmY;
    fb.limbO(bx - 8, -26 + cy, oax, oay, 5.2, 4.2, pal.f1, ink);
    fb.diskO(oax, oay, 2.8, pal.leg1, ink);
    if (p.gust > 0.05) { for (let i = 0; i < 3; i++) { const rr = 8 + i * 5, a0 = fi * 0.5 + i * 2.1; fb.arc(bx, -26 + cy, rr, a0, a0 + 1.5, 1.6, i === 1 ? P.white : pal.gust, 180 * p.gust); } }
  } else {
    // ---- back view ----
    tenWing(fb, bx - 8, -31 + cy, p.wingS, p.wingF, pal, ink, false);
    tenWing(fb, bx + 8, -31 + cy, p.wingS, -p.wingF, pal, ink, false);
    for (const s of [-1, 1]) {
      const lx = bx + s * 4, fx = lx + s * 1.4, fy = -1.4 + by - Math.max(0, -s * p.legA) * 2.2;
      fb.limbO(lx, -15 + cy, lx + s * 1.2, -8 + cy, 5.0, 4.0, pal.f0, ink);
      fb.limbO(lx + s * 1.2, -8 + cy, fx, fy - 1.4, 2.4, 2.0, pal.leg0, ink);
      for (let t = -1; t <= 1; t++) fb.thick(fx, fy - 1.2, fx + t * 2.2, fy + 0.6, 1.8, 1.0, pal.claw);
    }
    fb.ellO(bx, -25 + cy, 10, 12, pal.f0, ink);
    fb.poly([bx - 8, -32 + cy, bx, -37 + cy, bx + 8, -32 + cy, bx + 6, -24 + cy, bx, -28 + cy, bx - 6, -24 + cy], pal.f1);
    for (let i = 0; i < 5; i++) { const hx = bx - 8 + i * 4; fb.polyO([hx - 2, -14 + cy, hx + 2, -14 + cy, hx + 0.5, -9.4 + cy + (i % 2), hx - 1, -11 + cy], pal.f0, ink); }
    fb.limbO(bx - 8, -25 + cy, bx + 8, -25 + cy, 2.6, 2.6, pal.sash0, ink);
    // head from behind: white mane + cap
    const hx = bx + p.headX, hy = -40 + cy + p.headY;
    fb.polyO([hx - 6, hy - 5, hx - 11, hy - 8, hx - 7.6, hy - 3, hx - 11.4, hy, hx - 6.4, hy + 1.4, hx - 8.6, hy + 5, hx - 3.4, hy + 4.2, hx - 2.4, hy + 7.4, hx, hy + 4.4, hx + 2.4, hy + 7.4, hx + 3.4, hy + 4.2, hx + 8.6, hy + 5, hx + 6.4, hy + 1.4, hx + 11.4, hy, hx + 7.6, hy - 3, hx + 11, hy - 8, hx + 6, hy - 5], pal.h1, ink);
    fb.poly([hx - 5, hy - 2, hx, hy - 5.4, hx + 5, hy - 2, hx + 3.6, hy + 2.6, hx, hy + 0.4, hx - 3.6, hy + 2.6], pal.h2);
    fb.ellO(hx, hy - 1, 5.2, 3.8, pal.h0, ink);
    fb.polyO([hx - 2.6, hy - 4.6, hx - 1.6, hy - 8.0, hx + 2.2, hy - 8.2, hx + 3.2, hy - 4.8], ink, ink);
    fb.diskO(hx + 0.3, hy - 8.3, 1.7, pal.gold, ink);
    tenWing(fb, bx - 9, -30 + cy, p.wingS * 0.95, p.wingF, pal, ink, true);
    tenWing(fb, bx + 9, -30 + cy, p.wingS * 0.95, -p.wingF, pal, ink, true);
    // fan peeks on right
    const fx = bx + 20, fy = -34 + cy + p.fanArmY * 0.5;
    const fsb = p.fanS || 1;
    fb.diskO(fx, fy, 6.6 * fsb, pal.fan, ink); fb.diskO(fx, fy, 2.8 * fsb, pal.fanR, ink);
  }
  if (p.stars > 0.5) ykStars(fb, bx + p.headX, -52 + cy + p.headY, 3, p.clock, pal.gold, P.white);
  if (p.dissolve > 0) {
    fb.erode(p.dissolve, 47);
    for (let i = 0; i < 10; i++) {
      const a = i * 0.66 + 0.2, rad = 9 + p.dissolve * 18 + (i % 3) * 3;
      const px = bx + Math.cos(a) * rad, py = -26 + cy + Math.sin(a) * rad * 0.8 - p.dissolve * 8;
      fb.poly([px - 3.2, py, px + 3.2, py - 1.3, px + 1.6, py + 0.6, px + 2.6, py + 2.2, px, py + 1.0, px - 2.6, py + 2.0, px - 1.8, py + 0.6], i % 2 ? pal.h2 : pal.f2, 240);
      if (i % 3 === 0) fb.disk(px - 2, py - 2, 1.3, pal.gold, 235);
    }
  }
}

ACTORS.tengu = {
  cw: 132, ch: 108, ox: 66, oy: 82,
  base: TEN_BASE,
  clips: compileActor({ base: TEN_BASE, clips: TEN_CLIPS }),
  draw(fb, p, pose, view, face) { drawTengu(fb, p, view, pose); },
  variantKey(pose) { return pose.elite ? '1' : '0'; },
};


// ---- 24-oni.js ----
// ===========================================================================
// YOKAI 7 — ONI BRUTE (~78px, horned ogre with kanabo club)
// ===========================================================================
const ONI_PAL = {
  s0: '#6a1626', s1: '#a32633', s2: '#d63a3f', s3: '#ff6a60', sHi: '#ffb49a',
  belly0: '#d08a52', belly1: '#f4b070', bellyHi: '#ffd6a0',
  horn0: '#a89a86', horn1: '#e0d4bc', horn2: '#fff8e6',
  mane0: '#8a94b0', mane1: '#ccd6ea', mane2: '#ffffff',
  cloth0: '#0e1630', cloth1: '#18244e', cloth2: '#2c4484', gold: '#f6c453', goldHi: '#ffe9a8', gold0: '#8a5a1e',
  pelt0: '#a86a22', pelt1: '#e8b04a', pelt2: '#ffe08a', stripe: '#2a1a10',
  iron0: '#12173a', iron1: '#262f56', iron2: '#3e4e84', iron3: '#7a96cc', ironHi: '#cfe4ff',
  eye: '#ffd23a', eyeHi: '#fff6c0', pupil: '#160c10', tooth: '#fff6e0', tongue: '#e8484c', mouth: '#3a0e1e',
  bracer0: '#1a2040', bracer1: '#3a4a7a', bracer2: '#6a80b8', ink: '#1a1430', dust: '#9fb0c8',
};
const ONI_PAL_E = Object.assign({}, ONI_PAL, {
  s1: '#b02a34', s2: '#e8484c', s3: '#ff8a70', belly0: '#c47a3e',
  gold: '#ffe9a8', goldHi: '#ffffff', iron3: '#a8b8f0', horn1: '#f4e6c4',
});

const ONI_BASE = {
  x: 0, lift: 0, crouch: 0, lean: 0, hipX: 0, headX: 0, headY: 0, jaw: 0.1,
  clubA: -78, clubHandX: 8, clubHandY: -8, clubHandB: 0, offArmX: 2, offArmY: 16,
  legA: 0, legB: 0, glow: 0, stomp: 0, rumble: 0, swirl: 0, stars: 0, clock: 0, dissolve: 0, blink: 0, pelt: 0, glowBreath: 0,
};

const ONI_CLIPS = {
  rise: {
    dur: 0.42,
    keys: [
      K(0, { crouch: 15, lean: 8, headY: 4, clubA: 150, clubHandX: 6, clubHandY: 10, clubHandB: 0, jaw: 0.3, swirl: 1, glow: 0, stars: 0, dissolve: 0, stomp: 0, rumble: 0 }),
      K(10, { crouch: 9, lean: 4, headY: 2, clubA: 160, jaw: 0.6, swirl: 0.6 }, 'out'),
      K(18, { crouch: 3, lean: 1, headY: 1, clubA: 130, jaw: 0.9, swirl: 0.2, clubHandY: 2 }, 'out'),
      K(25, { crouch: 0, lean: 0, headY: 0, clubA: -78, clubHandX: 8, clubHandY: -8, clubHandB: 0, jaw: 0.2, swirl: 0 }),
    ],
  },
  chase: {
    loop: true, cycle: 0.66, fps: 15,
    keys: [
      K(0.0, { lift: -1, crouch: 2, lean: 4, legA: 1, legB: -1, clubA: 168, clubHandX: -8, clubHandY: 12, clubHandB: 0, offArmX: 6, offArmY: 8, headY: 1, jaw: 0.15, glow: 0, stomp: 0, swirl: 0, stars: 0, dissolve: 0 }),
      K(0.25, { lift: -2.5, crouch: 1, lean: 3, legA: 0.2, legB: -0.2, clubA: 160, offArmX: 3, offArmY: 10, headY: 0.4 }),
      K(0.5, { lift: -1, crouch: 3, lean: 5, legA: -1, legB: 1, clubA: 170, offArmX: -4, offArmY: 10, headY: 1 }),
      K(0.75, { lift: -2.5, crouch: 1.5, lean: 4, legA: -0.2, legB: 0.2, clubA: 162, offArmX: 0, offArmY: 12, headY: 0.4 }),
      K(1.0, { lift: -1, crouch: 2, lean: 4, legA: 1, legB: -1, clubA: 168, clubHandX: -8, clubHandY: 12, offArmX: 6, offArmY: 8, headY: 1, jaw: 0.15 }),
    ],
  },
  windup: {
    dur: 0.84,
    keys: [
      K(0, { x: 0, lift: 0, crouch: 1, lean: 0, hipX: 0, clubA: -78, clubHandX: 8, clubHandY: -8, clubHandB: 0, offArmX: 2, offArmY: 16, jaw: 0.1, headY: 0, glow: 0, rumble: 0, glowBreath: 0 }),
      K(10, { crouch: 4, lean: -3, clubHandX: 4, clubHandY: -10, clubA: -95, clubHandB: 0.6, offArmX: 6, offArmY: 0, jaw: 0.3, headY: 0.5, glow: 0.3 }, 'out'),
      K(26, { crouch: 6, lean: -6, clubHandX: 0, clubHandY: -16, clubA: -108, clubHandB: 1, offArmX: 8, offArmY: -4, jaw: 0.6, glow: 0.6, headY: 1 }, 'out'),
      K(44, { crouch: 7, lean: -7, clubHandX: -1, clubHandY: -18, clubA: -112, jaw: 0.8, glow: 1, headY: 1.2 }, 'out'),
      K(49, { crouch: 7, lean: -7, clubHandX: -1, clubHandY: -18.6, clubA: -113, jaw: 0.9, glow: 1, rumble: 1.6, headY: 1.3 }),
      K(50, { crouch: 7, lean: -7, clubHandX: -1, clubHandY: -19, clubA: -113.6, jaw: 0.95, glow: 1, rumble: -1.4, headY: 1.3 }),
    ],
  },
  strike: {
    dur: 0.14,
    keys: [
      K(0, { x: 0, lift: 0, crouch: 7, lean: -6, hipX: 0, clubA: -110, clubHandX: -1, clubHandY: -18, clubHandB: 1, jaw: 0.9, glow: 0.8, rumble: 0, stomp: 0, headY: 1.2 }),
      K(2, { crouch: 5, lean: 3, clubA: -50, clubHandX: 8, clubHandY: -12, clubHandB: 1, jaw: 1, glow: 0.5, headY: 0.8 }, 'lin'),
      K(4, { crouch: 9, lean: 9, hipX: 2, clubA: 58, clubHandX: 16, clubHandY: 8, clubHandB: 1, jaw: 1, glow: 0, stomp: 1, x: 5, headY: 1.5 }, 'lin'),
      K(6, { crouch: 10, lean: 10, clubA: 64, clubHandX: 17, clubHandY: 10, jaw: 1, stomp: 1, x: 5, headY: 1.6 }, 'lin'),
      K(9, { crouch: 9, lean: 8, clubA: 62, clubHandX: 17, clubHandY: 10, jaw: 0.6, stomp: 0.4, x: 5, headY: 1.3 }),
    ],
  },
  recover: {
    dur: 0.92,
    keys: [
      K(0, { x: 5, lift: 0, crouch: 9, lean: 8, hipX: 2, clubA: 62, clubHandX: 17, clubHandY: 10, clubHandB: 1, offArmX: 4, offArmY: 14, jaw: 0.6, stomp: 0.3, glow: 0, rumble: 0, headY: 1.3, glowBreath: 0 }),
      K(16, { crouch: 10, lean: 9, clubA: 64, clubHandX: 17, clubHandY: 11, jaw: 0.5, stomp: 0, headY: 1.8, glowBreath: 1 }, 'out'),
      K(34, { crouch: 8, lean: 6, clubA: 40, clubHandX: 14, clubHandY: 6, clubHandB: 0.5, jaw: 0.3, headY: 1, offArmX: 4, offArmY: 13, glowBreath: 0 }, 'out'),
      K(46, { x: 3, crouch: 4, lean: 3, hipX: 1, clubA: 10, clubHandX: 11, clubHandY: 0, clubHandB: 0, jaw: 0.15, headY: 0.4, offArmX: 3, offArmY: 15 }),
      K(55, { x: 0, crouch: 1, lean: 0, hipX: 0, clubA: -78, clubHandX: 8, clubHandY: -8, clubHandB: 0, jaw: 0.1, headY: 0, offArmX: 2, offArmY: 16 }),
    ],
  },
  stun: {
    dur: 0.9, fps: 30,
    keys: [
      K(0, { x: 0, lift: 0, crouch: 11, lean: 5, hipX: 0, clubA: 88, clubHandX: 14, clubHandY: 12, clubHandB: 0, offArmX: 2, offArmY: 16, jaw: 0.4, headY: 2.2, stars: 1, clock: 0, rumble: 0, glow: 0, stomp: 0, swirl: 0, fade: 0 }),
      K(10, { clock: 1.6, headY: 2.8, lean: 6, jaw: 0.5, headX: 1 }),
      K(20, { clock: 3.1, headY: 2.1, lean: 4.6, jaw: 0.35, headX: -0.6 }),
      K(27, { clock: 4.6, headY: 2.6, lean: 5.6, jaw: 0.45, headX: 0.8 }),
    ],
  },
  dead: {
    dur: 0.6, fps: 30,
    keys: [
      K(0, { x: -2, lift: -2, crouch: 2, lean: -8, hipX: 0, clubA: -40, clubHandX: 4, clubHandY: -8, clubHandB: 0, offArmX: -6, offArmY: -4, jaw: 1, dissolve: 0, swirl: 0, stars: 0, clock: 0, stomp: 0, headY: 0, headX: 0 }),
      K(5, { x: 0, lift: 0, crouch: 11, lean: 9, clubA: 80, clubHandX: 15, clubHandY: 12, offArmX: 4, offArmY: 14, jaw: 0.6, dissolve: 0.08, swirl: 0.4, headY: 2.5 }, 'in'),
      K(12, { crouch: 12, lean: 11, headY: 3, dissolve: 0.4, swirl: 0.7, jaw: 0.3, clubA: 82 }, 'lin'),
      K(18, { crouch: 13, lean: 12, dissolve: 0.8, swirl: 1, jaw: 0.1 }, 'lin'),
      K(22, { crouch: 13, lean: 12, dissolve: 1, swirl: 1 }, 'lin'),
    ],
  },
};

function drawOni(fb, p, view, pose) {
  const pal = (pose && pose.elite) ? ONI_PAL_E : ONI_PAL, ink = INK;
  const elite = pose && pose.elite;
  const fi = p._fi || 0;
  const ns = view === 1 ? 1 : view === 2 ? -1 : 0;
  const bx = p.x + p.rumble * 0.8, by = p.lift, cy = by + p.crouch * 0.85;
  const lean = p.lean;
  fb.ell(bx * 0.5, 2.4, 24, 5.6, C('#04060d'), 135);
  fb.ell(bx * 0.5, 2.4, 15, 3.4, C('#04060d'), 110);
  if (p.swirl > 0.05) {
    const s = p.swirl;
    fb.arc(bx, 7, 34 * s, 0.2, 2.8, 3.4, pal.iron1, 215);
    fb.arc(bx, 7, 22 * s, 3.3, 5.7, 2.6, pal.gold, 190);
    fb.arc(bx, 7, 40 * s, 0.9, 2.2, 2.0, pal.s2, 170);
  }
  const sx = bx + 6 + lean, sy = -58 + cy; // weapon shoulder
  const ahx = sx + p.clubHandX, ahy = sy + p.clubHandY; // club hand
  const ca = p.clubA * Math.PI / 180, cux = Math.cos(ca), cuy = Math.sin(ca);
  const clubTipX = ahx + cux * 40, clubTipY = ahy + cuy * 40;
  // ---- stomp / club impact fx (ground) ----
  if (p.stomp > 0.05) {
    const imX = clubTipX, imY = 0.5;
    const s = p.stomp;
    fb.ell(imX, imY + 1, 22 * s, 5.5 * s, pal.gold, 90);
    fb.ell(imX, imY + 1, 12 * s, 3.0 * s, pal.goldHi, 140);
    // cracks
    for (let i = 0; i < 5; i++) {
      const a = -0.4 + i * 0.42, len = (14 + (i % 2) * 8) * s;
      fb.line(imX, imY, imX + Math.cos(a) * len, imY + Math.sin(a) * len * 0.32, pal.iron0);
    }
    // dust puffs
    for (let i = 0; i < 4; i++) {
      const px = imX + (i - 1.5) * 9 * s, py = -3 - (i % 2) * 3 * s;
      fb.ellO(px, py, (3.6 + (i % 2)) * s, (2.8 + (i % 2) * 0.6) * s, pal.dust, ink);
      fb.ell(px - 1, py - 1, 1.6 * s, 1.0 * s, P.white, 200);
    }
  }
  if (ns === 0) {
    // ================= SIDE VIEW =================
    const offBack = p.clubHandB <= 0.3;
    const shBX = bx - 3 + lean, shBY = -57 + cy;
    const bhx = shBX + p.offArmX, bhy = shBY + p.offArmY;
    // off arm behind
    if (offBack) oniArm(fb, shBX, shBY, bhx, bhy, pal, ink, true, 1.0);
    // legs
    oniLeg(fb, bx - 5, -34 + cy, bx - 11 - p.legB * 3, by, false, pal, ink, -Math.max(0, p.legB));
    oniLeg(fb, bx + 4, -33 + cy, bx + 10 + p.legA * 3, by, true, pal, ink, -Math.max(0, -p.legA));
    // tiger pelt at back (sways with pelt)
    {
      const sw = p.pelt;
      const pelt = [bx - 10, -38 + cy, bx - 16 - sw, -30 + cy, bx - 22 - sw * 2.2, -19 + cy, bx - 18 - sw * 2.0, -13 + cy, bx - 13 - sw * 1.2, -16 + cy, bx - 12 - sw * 0.6, -10 + cy, bx - 7, -17 + cy, bx - 5, -32 + cy];
      fb.polyO(pelt, pal.pelt1, ink);
      fb.poly([bx - 10, -37 + cy, bx - 14 - sw, -29 + cy, bx - 12 - sw * 0.8, -22 + cy, bx - 7, -24 + cy, bx - 6, -32 + cy], pal.pelt0);
      for (let i = 0; i < 3; i++) { const sx2 = bx - 17 - sw * (1 + i * 0.4), sy2 = -28 + cy + i * 4.4; fb.thick(sx2, sy2, sx2 + 4.2, sy2 - 1.4, 1.7, 1.2, pal.stripe); }
      fb.thick(bx - 18 - sw * 2.0, -14 + cy, bx - 14 - sw * 1.2, -15.6 + cy, 1.3, 1.0, pal.pelt2);
    }
    // torso (leans with p.lean)
    const T = (dx, dy) => [bx + dx + (dx > -6 ? lean : lean * 0.35), dy + cy];
    const torso = [...T(-10, -34), ...T(-12, -48), ...T(-9, -60), ...T(-2, -67), ...T(7, -65), ...T(14, -56), ...T(17, -44), ...T(15, -35), ...T(9, -30), ...T(0, -31)];
    fb.polyO(torso, pal.s2, ink);
    // back shade
    fb.poly([...T(-10, -34), ...T(-12, -48), ...T(-9, -60), ...T(-2, -67), ...T(0, -62), ...T(-4, -52), ...T(-2, -42), ...T(-2, -33), ...T(0, -31)], pal.s0);
    fb.poly([...T(-12, -48), ...T(-9, -60), ...T(-2, -67), ...T(-1, -63), ...T(-5, -56), ...T(-6, -46)], pal.s1);
    // chest highlight
    fb.poly([...T(7, -65), ...T(14, -56), ...T(16, -48), ...T(12, -52), ...T(8, -60), ...T(3, -64)], pal.s3);
    fb.thick(...T(6, -63), ...T(12, -55), 1.8, 2.0, pal.sHi);
    // belly
    fb.ell(...T(10.5, -42), 7.2, 8.2, pal.belly1);
    fb.ell(...T(12.5, -45), 4.4, 5.0, pal.bellyHi);
    fb.ell(...T(8, -38), 4.2, 3.6, pal.belly0, 200);
    // abs lines
    fb.thick(...T(5.6, -41), ...T(9, -41.4), 1.2, 1.2, pal.s0, 190);
    fb.thick(...T(10.6, -45), ...T(11.0, -37), 1.2, 1.2, pal.s0, 160);
    // navy waist wrap + gold belt
    const wrap = [...T(-10, -35), ...T(15, -36), ...T(16, -30), ...T(9, -25), ...T(1, -24), ...T(-7, -27), ...T(-11, -30)];
    fb.polyO(wrap, pal.cloth1, ink);
    fb.poly([...T(-8, -33), ...T(14, -34), ...T(14.6, -31), ...T(-8.6, -30)], pal.cloth2);
    fb.poly([...T(2, -29), ...T(12, -31), ...T(13.6, -24), ...T(4, -22)], pal.cloth0);
    fb.thick(...T(-9.6, -34.4), ...T(15, -35.4), 2.8, 2.8, pal.gold);
    fb.thick(...T(-9, -35.2), ...T(14, -36.2), 1.0, 1.0, pal.goldHi);
    // front flap
    const flap = [...T(3, -32), ...T(12, -33), ...T(15, -20), ...T(11.6, -17), ...T(8, -21), ...T(4.4, -18), ...T(2.4, -25)];
    fb.polyO(flap, pal.cloth1, ink);
    fb.poly([...T(4.6, -30), ...T(8.2, -30.6), ...T(9.4, -20.6), ...T(6.4, -21.4)], pal.cloth2);
    fb.thick(...T(3.6, -21.6), ...T(14.4, -23.4), 1.8, 1.8, pal.gold);
    // bead necklace
    for (let i = 0; i < 5; i++) {
      const t = i / 4; const nx = bx + lean + 3 + t * 10.5, ny = -61 + cy + Math.sin(t * Math.PI) * 6.4;
      fb.diskO(nx, ny, 2.4, i % 2 ? pal.gold : pal.s1, ink);
      fb.disk(nx - 0.7, ny - 0.8, 0.9, i % 2 ? pal.goldHi : pal.sHi);
    }
    // head
    const hx = bx + 13 + lean + p.headX, hy = -66 + cy + p.headY;
    oniHead(fb, p, hx, hy, pal, ink, elite, 0, fi);
    // off arm in front (two-handing the club)
    if (!offBack) oniArm(fb, shBX, shBY, bhx, bhy, pal, ink, false, 1.0);
    // weapon arm + pauldron
    oniArm(fb, sx, sy, ahx, ahy, pal, ink, false, 1.12);
    oniPauldron(fb, sx - 1, sy - 2, pal, ink, elite);
    // club
    oniClub(fb, ahx, ahy, ca, pal, ink, elite);
    // gripping hand over club
    fb.diskO(ahx, ahy, 4.8, pal.s2, ink);
    fb.disk(ahx - 1.2, ahy - 1.3, 1.9, pal.s3);
    if (!offBack) { fb.diskO(bhx, bhy, 4.4, pal.s2, ink); fb.disk(bhx - 1.0, bhy - 1.2, 1.6, pal.s3); }
  } else if (ns === 1) {
    // ================= FRONT VIEW =================
    // legs
    fb.limbO(bx - 8, -30 + cy, bx - 10, -8 + by, 12, 9, pal.s1, ink);
    fb.limbO(bx - 10, -8 + by, bx - 11, -4 + by, 9, 8, pal.s2, ink);
    fb.ellO(bx - 11, -2.4 + by, 7, 3.2, pal.s2, ink);
    fb.thick(bx - 16.6, -1.6 + by, bx - 13.4, -0.6 + by, 2.2, 1.2, pal.tooth);
    fb.thick(bx - 11.4, -1.2 + by, bx - 8.6, -0.8 + by, 2.2, 1.2, pal.tooth);
    fb.limbO(bx + 8, -30 + cy, bx + 10, -8 + by, 12, 9, pal.s1, ink);
    fb.limbO(bx + 10, -8 + by, bx + 11, -4 + by, 9, 8, pal.s2, ink);
    fb.ellO(bx + 11, -2.4 + by, 7, 3.2, pal.s2, ink);
    fb.thick(bx + 8.6, -1.2 + by, bx + 11.4, -0.8 + by, 2.2, 1.2, pal.tooth);
    fb.thick(bx + 13.4, -0.6 + by, bx + 16.6, -1.6 + by, 2.2, 1.2, pal.tooth);
    // torso
    const T = (dx, dy) => [bx + dx + (dx > 0 ? lean : lean), dy + cy];
    const torso = [...T(-15, -36), ...T(-17, -52), ...T(-12, -62), ...T(-3, -68), ...T(3, -68), ...T(12, -62), ...T(17, -52), ...T(15, -36), ...T(8, -29), ...T(-8, -29)];
    fb.polyO(torso, pal.s2, ink);
    fb.poly([...T(-15, -36), ...T(-17, -52), ...T(-12, -62), ...T(-3, -68), ...T(-6, -58), ...T(-9, -46), ...T(-8, -34)], pal.s0);
    fb.poly([...T(3, -68), ...T(12, -62), ...T(16, -52), ...T(11, -56), ...T(6, -62)], pal.s3);
    // belly
    fb.ell(...T(0, -43), 9.6, 10.6, pal.belly1);
    fb.ell(...T(1, -46), 5.6, 6.4, pal.bellyHi);
    fb.ell(...T(-2, -37), 5.4, 4.4, pal.belly0, 200);
    fb.thick(...T(-3, -42), ...T(3, -42), 1.3, 1.3, pal.s0, 180);
    fb.thick(...T(0, -47), ...T(0, -37), 1.3, 1.3, pal.s0, 150);
    // wrap + flap + belt
    fb.polyO([...T(-16, -34), ...T(16, -34), ...T(15, -24), ...T(6, -20), ...T(0, -24), ...T(-6, -20), ...T(-15, -24)], pal.cloth1, ink);
    fb.poly([...T(-14, -32), ...T(14, -32), ...T(13, -28), ...T(-13, -28)], pal.cloth2);
    fb.poly([...T(-5, -26), ...T(5, -26), ...T(6, -14), ...T(0, -18), ...T(-6, -14)], pal.cloth0);
    fb.thick(...T(-15, -33.4), ...T(15, -33.4), 3.0, 3.0, pal.gold);
    fb.thick(...T(-14, -34.2), ...T(14, -34.2), 1.1, 1.1, pal.goldHi);
    fb.diskO(...T(0, -33.2), 3.0, pal.goldHi, ink);
    // pelt sides
    fb.polyO([...T(-15, -32), ...T(-22, -22), ...T(-20, -12), ...T(-16, -17), ...T(-14, -11), ...T(-11, -22)], pal.pelt1, ink);
    fb.thick(...T(-18, -24), ...T(-15.4, -23), 1.6, 1.6, pal.stripe); fb.thick(...T(-19, -18), ...T(-16, -17.4), 1.5, 1.5, pal.stripe);
    fb.polyO([...T(15, -32), ...T(22, -22), ...T(20, -12), ...T(16, -17), ...T(14, -11), ...T(11, -22)], pal.pelt1, ink);
    fb.thick(...T(18, -24), ...T(15.4, -23), 1.6, 1.6, pal.stripe); fb.thick(...T(19, -18), ...T(16, -17.4), 1.5, 1.5, pal.stripe);
    // necklace
    for (let i = 0; i < 7; i++) { const t = i / 6; const nx = bx + (t - 0.5) * 22, ny = -62 + cy + Math.sin(t * Math.PI) * 7.0; fb.diskO(nx, ny, 2.6, i % 2 ? pal.gold : pal.s1, ink); fb.disk(nx - 0.7, ny - 0.8, 0.9, i % 2 ? pal.goldHi : pal.sHi); }
    // head (front)
    const hx = bx + p.headX, hy = -68 + cy + p.headY;
    oniHeadFront(fb, p, hx, hy, pal, ink, elite, fi);
    // arms: off arm left, club arm right
    const shLX = bx - 15 + lean, shLY = -58 + cy, shRX = bx + 15 + lean, shRY = -58 + cy;
    const bhx = shLX + p.offArmX - 2, bhy = shLY + p.offArmY;
    oniArm(fb, shLX, shLY, bhx, bhy, pal, ink, true, 1.0);
    const ahx = shRX + p.clubHandX, ahy = shRY + p.clubHandY;
    // club held: in front view draw club vertically-ish behind hand using clubA screen angle
    oniArm(fb, shRX, shRY, ahx, ahy, pal, ink, false, 1.12);
    oniPauldron(fb, shRX, shRY - 2, pal, ink, elite);
    oniClub(fb, ahx, ahy, (p.clubHandY < -10 ? -86 : p.clubHandY > 5 ? 90 : -60) * Math.PI / 180, pal, ink, elite);
    fb.diskO(ahx, ahy, 4.8, pal.s2, ink); fb.disk(ahx - 1.2, ahy - 1.3, 1.9, pal.s3);
    fb.diskO(bhx, bhy, 4.6, pal.s1, ink); fb.disk(bhx - 1.0, bhy - 1.1, 1.6, pal.s2);
  } else {
    // ================= BACK VIEW =================
    fb.limbO(bx - 8, -30 + cy, bx - 10, -8 + by, 12, 9, pal.s0, ink);
    fb.limbO(bx - 10, -8 + by, bx - 11, -4 + by, 9, 8, pal.s1, ink);
    fb.ellO(bx - 11, -2.4 + by, 7, 3.2, pal.s1, ink);
    fb.limbO(bx + 8, -30 + cy, bx + 10, -8 + by, 12, 9, pal.s0, ink);
    fb.limbO(bx + 10, -8 + by, bx + 11, -4 + by, 9, 8, pal.s1, ink);
    fb.ellO(bx + 11, -2.4 + by, 7, 3.2, pal.s1, ink);
    // back torso
    const T = (dx, dy) => [bx + dx + lean, dy + cy];
    const torso = [...T(-16, -36), ...T(-18, -52), ...T(-13, -63), ...T(-4, -69), ...T(5, -69), ...T(13, -63), ...T(18, -52), ...T(16, -36), ...T(8, -29), ...T(-8, -29)];
    fb.polyO(torso, pal.s0, ink);
    fb.poly([...T(-8, -67), ...T(2, -69), ...T(8, -62), ...T(4, -50), ...T(-2, -40), ...T(-8, -46), ...T(-9, -58)], pal.s1);
    fb.poly([...T(-11, -60), ...T(-4, -67), ...T(2, -60), ...T(0, -48), ...T(-5, -54)], pal.s2, 220);
    // spine line + scars
    fb.thick(...T(2, -62), ...T(1, -36), 1.6, 1.6, pal.s0);
    fb.thick(...T(-4, -52), ...T(4, -48), 1.4, 1.4, pal.sHi, 200);
    fb.thick(...T(-3, -42), ...T(4, -39), 1.3, 1.3, pal.sHi, 160);
    // wrap back
    fb.polyO([...T(-16, -34), ...T(16, -34), ...T(15, -24), ...T(6, -20), ...T(0, -24), ...T(-6, -20), ...T(-15, -24)], pal.cloth0, ink);
    fb.poly([...T(-13, -31), ...T(13, -31), ...T(12, -27), ...T(-12, -27)], pal.cloth1);
    fb.thick(...T(-15, -33.4), ...T(15, -33.4), 3.0, 3.0, pal.gold);
    fb.thick(...T(-14, -34.2), ...T(14, -34.2), 1.1, 1.1, pal.goldHi);
    // pelt at centre-right
    const sw = p.pelt;
    const pelt = [...T(2, -33), ...T(12, -32), ...T(16 - sw, -20), ...T(12 - sw, -11), ...T(8 - sw, -16), ...T(5 - sw, -10), ...T(2, -19)];
    fb.polyO(pelt, pal.pelt1, ink);
    fb.poly([...T(2, -32), ...T(6, -31.6), ...T(7 - sw, -16), ...T(4 - sw, -18), ...T(2, -22)], pal.pelt0);
    fb.thick(...T(8.4, -27), ...T(11.4, -28), 1.7, 1.7, pal.stripe);
    fb.thick(...T(9.4, -21), ...T(12.4, -22), 1.6, 1.6, pal.stripe);
    for (let i = 0; i < 7; i++) { const t = i / 6; const nx = bx + (t - 0.5) * 22, ny = -63 + cy + Math.sin(t * Math.PI) * 5.5; fb.diskO(nx, ny, 2.6, i % 2 ? pal.gold : pal.s1, ink); }
    // head from behind: mane + horns
    const hx = bx + p.headX, hy = -68 + cy + p.headY;
    fb.polyO([hx - 7, hy - 3, hx - 12, hy - 7, hx - 8.6, hy - 1, hx - 12.6, hy + 3, hx - 7.2, hy + 3.6, hx - 6, hy + 8.4, hx - 2, hy + 5, hx + 2, hy + 8.8, hx + 4.6, hy + 5, hx + 8.6, hy + 7.6, hx + 8, hy + 2.4, hx + 12, hy - 0.6, hx + 8.4, hy - 3.6, hx + 7, hy - 7, hx + 2, hy - 4.6, hx - 2, hy - 7.4], pal.mane1, ink);
    fb.poly([hx - 4, hy - 1, hx + 2, hy - 4, hx + 6, hy + 0.4, hx + 3, hy + 4.4, hx - 2, hy + 3], pal.mane2);
    fb.poly([hx - 3.4, hy - 1.4, hx - 6, hy + 2, hx - 3, hy + 2.6, hx - 4.6, hy + 6, hx - 1.4, hy + 4.2], pal.mane0);
    oniHorns(fb, hx, hy, pal, ink, elite, 0);
    // arms
    const shLX = bx - 15 + lean, shLY = -58 + cy, shRX = bx + 15 + lean, shRY = -58 + cy;
    oniArm(fb, shLX, shLY, shLX + p.offArmX - 1, shLY + p.offArmY, pal, ink, true, 1.0);
    oniArm(fb, shRX, shRY, shRX + p.clubHandX, shRY + p.clubHandY, pal, ink, false, 1.12);
    oniPauldron(fb, shRX, shRY - 2, pal, ink, elite);
    const ahx = shRX + p.clubHandX, ahy = shRY + p.clubHandY;
    oniClub(fb, ahx, ahy, (p.clubHandY < -10 ? -92 : p.clubHandY > 5 ? 84 : -30) * Math.PI / 180, pal, ink, elite);
    fb.diskO(ahx, ahy, 4.8, pal.s2, ink); fb.disk(ahx - 1.2, ahy - 1.3, 1.8, pal.s3);
    fb.diskO(shLX + p.offArmX - 1, shLY + p.offArmY, 4.6, pal.s1, ink);
  }
  // charge glow motes around club head
  if (p.glow > 0.05) {
    const g = p.glow;
    for (let i = 0; i < 6; i++) {
      const a = fi * 0.4 + i * 1.047, rr = 10 + g * 6 + (i % 2) * 3;
      const px = clubTipX + Math.cos(a) * rr, py = clubTipY + Math.sin(a) * rr * 0.7;
      fb.disk(px, py, 1.4 + g * 1.2, i % 2 ? pal.gold : pal.s3, 235);
      fb.disk(px, py, 2.6 + g * 2.0, pal.gold, 45);
    }
    fb.glint(clubTipX, clubTipY - 4, 3 + g * 3, pal.goldHi, pal.s3);
  }
  if (p.stars > 0.5) ykStars(fb, bx + lean + p.headX, -86 + cy + p.headY, 4, p.clock, pal.gold, P.white);
  if (p.dissolve > 0) {
    fb.erode(p.dissolve, 53);
    for (let i = 0; i < 12; i++) {
      const a = i * 0.56 + 0.2, rad = 12 + p.dissolve * 24 + (i % 3) * 4;
      const px = bx + Math.cos(a) * rad, py = -36 + cy + Math.sin(a) * rad * 0.8 - p.dissolve * 10;
      fb.disk(px, py, i % 3 ? 1.8 : 2.6, i % 3 ? pal.s3 : pal.gold, 230);
      if (i % 2) fb.ell(px - 1, py - 1, 1.2, 0.8, '#6a2a2a', 210);
      if (i % 4 === 0) fb.poly([px - 3, py, px + 3, py - 1.6, px + 2, py + 1.8], pal.cloth2, 220);
    }
  }
}

function oniLeg(fb, hx, hy, fx, by, front, pal, ink, lift) {
  const gy = -3.4 + by + lift;
  fb.limbO(hx, hy, (hx + fx) / 2 + (front ? 2 : 0.4), (hy + gy) / 2, 12.5, 10.5, front ? pal.s2 : pal.s1, ink);
  fb.limbO((hx + fx) / 2 + (front ? 2 : 0.4), (hy + gy) / 2, fx, gy, 10.5, 9.5, front ? pal.s2 : pal.s1, ink);
  fb.thick(hx - 2.4, hy + 2, fx - 3.4, gy - 3.6, 2.2, 2.4, front ? pal.s3 : pal.s2, 200);
  // big foot
  fb.ellO(fx + 2, gy + 1.6, 7.4, 3.4, front ? pal.s2 : pal.s1, ink);
  fb.ell(fx, gy + 0.6, 4.6, 1.6, front ? pal.s3 : pal.s2, 220);
  // toe claws
  fb.polyO([fx + 6.6, gy + 2.6, fx + 10.4, gy + 3.6, fx + 7.2, gy + 0.4], pal.tooth, ink);
  fb.polyO([fx + 2.4, gy + 3.6, fx + 5.8, gy + 4.6, fx + 3.4, gy + 1.8], pal.tooth, ink);
  // knee wrap
  fb.thick(fx - 4.6, gy - 7.4, fx + 3.2, gy - 7.0, 2.4, 2.4, pal.gold, 235);
}

function oniArm(fb, sx, sy, hx, hy, pal, ink, back, scale) {
  const dx = hx - sx, dy = hy - sy, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
  const ex = sx + dx * 0.5 - nx * 2.2 + 0, ey = sy + dy * 0.5 + 3.2;
  const w1 = 11.5 * scale, w2 = 10.5 * scale, w3 = 11.2 * scale;
  fb.limbO(sx, sy, ex, ey, w1, w2, back ? pal.s1 : pal.s2, ink);
  fb.limbO(ex, ey, hx, hy, w2, w3, back ? pal.s1 : pal.s2, ink);
  // rim highlight
  fb.thick(sx - nx * 2.4, sy - ny * 2.4, ex - nx * 2.2, ey - ny * 2.2, 1.8, 1.8, back ? pal.s2 : pal.s3, 210);
  fb.thick(ex - nx * 2.2, ey - ny * 2.2, hx - nx * 2.6, hy - ny * 2.6, 1.7, 1.8, back ? pal.s2 : pal.s3, 210);
  // iron bracer on forearm
  const bx0 = ex + (hx - ex) * 0.3, by0 = ey + (hy - ey) * 0.3, bx1 = ex + (hx - ex) * 0.84, by1 = ey + (hy - ey) * 0.84;
  fb.thick(bx0, by0, bx1, by1, w3 * 0.96, w3 * 0.92, back ? pal.bracer0 : pal.bracer1, 255);
  fb.thick(bx0 - nx * 2.2, by0 - ny * 2.2, bx1 - nx * 2.2, by1 - ny * 2.2, 2.2, 2.2, pal.bracer2, 220);
  for (let i = 0; i < 3; i++) { const t = 0.32 + i * 0.22; fb.diskO(ex + (hx - ex) * t - nx * 1.6, ey + (hy - ey) * t - ny * 1.6, 1.5, back ? pal.gold : pal.goldHi, ink); }
  // elbow spike
  if (!back) fb.polyO([ex + nx * 3.6, ey + ny * 3.6, ex + nx * 8.4 - ux * 1.4, ey + ny * 8.4 - uy * 1.4, ex + nx * 2.6 + ux * 2.6, ey + ny * 2.6 + uy * 2.6], pal.horn1, ink);
}

function oniPauldron(fb, x, y, pal, ink, elite) {
  // big spiked shoulder guard
  const pts = [x - 8, y + 2, x - 6, y - 6, x + 1, y - 10, x + 9, y - 8, x + 12, y - 1, x + 9, y + 5, x - 1, y + 5];
  fb.polyO(pts, elite ? pal.gold : pal.bracer1, ink);
  fb.poly([x - 5, y - 5, x + 1, y - 8.6, x + 8, y - 7, x + 9.6, y - 2.4, x + 3, y - 4.4, x - 2.6, y - 1.6], elite ? pal.goldHi : pal.bracer2);
  fb.poly([x + 1, y - 10, x + 5.4, y - 15.4, x + 6.4, y - 8.2], pal.horn1, ink);
  fb.poly([x - 6, y - 6, x - 8, y - 11.4, x - 2, y - 8.6], pal.horn1, ink);
  fb.diskO(x + 2.4, y - 1.2, 2.0, pal.gold, ink); fb.disk(x + 1.8, y - 1.8, 0.8, pal.goldHi);
}

function oniClub(fb, hx, hy, a, pal, ink, elite) {
  const ux = Math.cos(a), uy = Math.sin(a), nx = -uy, ny = ux;
  const pt = (t, o) => [hx + ux * t + nx * o, hy + uy * t + ny * o];
  const quad = (t0, t1, w0, w1) => [...pt(t0, -w0), ...pt(t1, -w1), ...pt(t1, w1), ...pt(t0, w0)];
  // grip (wrapped, slightly curved)
  fb.polyO(quad(-8, 7, 2.4, 2.8), pal.iron1, ink);
  fb.polyO(quad(-6.6, 5.6, 2.9, 3.2), pal.s1, ink);
  for (let i = 0; i < 3; i++) { const p0 = pt(-5 + i * 3.6, -2.6), p1 = pt(-3.4 + i * 3.6, 2.6); fb.thick(p0[0], p0[1], p1[0], p1[1], 1.4, 1.4, pal.gold, 235); }
  // shaft
  fb.polyO(quad(6, 25, 3.4, 4.8), pal.iron1, ink);
  // head (thick octagonal)
  const headPts = [...pt(24, -4.8), ...pt(30, -5.6), ...pt(37, -5.4), ...pt(41, -3.0), ...pt(41, 3.0), ...pt(37, 5.4), ...pt(30, 5.6), ...pt(24, 4.8)];
  fb.polyO(headPts, pal.iron1, ink);
  // highlight along upper edge
  fb.thick(...pt(10, -2.2), ...pt(24, -3.6), 1.8, 2.0, pal.iron2);
  fb.thick(...pt(26, -3.6), ...pt(38, -3.4), 2.2, 1.6, pal.iron3);
  fb.thick(...pt(28, -4.2), ...pt(35, -4.0), 1.0, 0.9, pal.ironHi);
  // dark lower edge
  fb.thick(...pt(27, 4.0), ...pt(39, 3.6), 1.6, 1.4, pal.iron0);
  // gold rings
  fb.thick(...pt(7, -3.2), ...pt(7, 3.2), 2.2, 2.2, pal.gold);
  fb.thick(...pt(23, -4.8), ...pt(23, 4.8), 2.4, 2.4, pal.gold);
  fb.thick(...pt(22, -4.2), ...pt(22, 4.2), 1.0, 1.0, pal.goldHi);
  // studs (diamond spikes) rows
  for (let row = 0; row < 3; row++) {
    const t = 28 + row * 4.6;
    for (const s of [-1, 1]) {
      const c = pt(t, s * 4.4);
      const d = [...pt(t, s * 8.6), ...pt(t + 2.4, s * 4.4), ...pt(t, s * 0.8), ...pt(t - 2.4, s * 4.4)];
      fb.polyO(d, elite ? pal.goldHi : pal.gold, ink);
      const cc = pt(t - 0.4, s * 4.2);
      fb.disk(cc[0], cc[1], 0.9, pal.goldHi);
    }
  }
  // pommel ring
  const pm = pt(-8.4, 0);
  fb.diskO(pm[0], pm[1], 2.6, pal.gold, ink); fb.disk(pm[0] - 0.6, pm[1] - 0.6, 1.0, pal.goldHi);
}

function oniHorns(fb, hx, hy, pal, ink, elite, mode) {
  if (mode === 1) {
    // front view: two symmetric horns (this helper draws the right horn; caller mirrors)
    fb.polyO([hx + 3.4, hy - 5, hx + 8.4, hy - 11.4, hx + 12.4, hy - 17.4, hx + 11.6, hy - 11.4, hx + 9.2, hy - 5.2, hx + 6.4, hy - 3.6], pal.horn1, ink);
    fb.poly([hx + 5.4, hy - 5.2, hx + 9.4, hy - 11.8, hx + 11.4, hy - 15.0, hx + 8.6, hy - 8.4], pal.horn2);
    fb.thick(hx + 5.4, hy - 6.2, hx + 7.6, hy - 9.0, 1.2, 1.2, pal.horn0, 220);
    if (elite) { fb.thick(hx + 6.0, hy - 7.2, hx + 8.2, hy - 8.6, 0.0, 0.0, pal.gold); fb.thick(hx + 5.6, hy - 6.8, hx + 8.4, hy - 8.8, 1.8, 1.8, pal.gold); }
    return;
  }
  // far horn (smaller, behind)
  fb.polyO([hx + 3.2, hy - 4.6, hx + 8.8, hy - 10.4, hx + 13.4, hy - 16.0, hx + 12.4, hy - 10.4, hx + 9.2, hy - 4.8, hx + 5.4, hy - 2.0], pal.horn0, ink);
  fb.thick(hx + 5.0, hy - 4.6, hx + 9.6, hy - 9.4, 1.6, 1.2, pal.horn1, 210);
  // near horn (big, curving up-forward)
  const nh = [hx - 3.2, hy - 4.4, hx - 3.0, hy - 10.4, hx + 0.6, hy - 17.4, hx + 7.4, hy - 22.4, hx + 4.0, hy - 15.4, hx + 4.2, hy - 8.6, hx + 2.4, hy - 3.6];
  fb.polyO(nh, pal.horn1, ink);
  fb.poly([hx - 1.8, hy - 5.6, hx - 1.2, hy - 11.4, hx + 1.8, hy - 16.8, hx + 5.2, hy - 19.8, hx + 2.8, hy - 14.0, hx + 2.2, hy - 8.0], pal.horn2);
  fb.thick(hx - 2.2, hy - 7.4, hx + 3.4, hy - 7.0, 1.3, 1.3, pal.horn0, 200);
  fb.thick(hx - 1.8, hy - 11.0, hx + 3.4, hy - 11.2, 1.2, 1.2, pal.horn0, 190);
  fb.thick(hx + 0.4, hy - 14.6, hx + 4.0, hy - 15.4, 1.1, 1.1, pal.horn0, 180);
  if (elite) {
    fb.thick(hx - 3.4, hy - 6.4, hx + 4.0, hy - 5.6, 2.6, 2.6, pal.gold);
    fb.thick(hx - 3.2, hy - 6.6, hx + 3.8, hy - 5.8, 1.0, 1.0, pal.goldHi);
    fb.diskO(hx + 8.4, hy - 21.8, 1.6, pal.goldHi, ink);
  }
}

function oniHead(fb, p, hx, hy, pal, ink, elite, mode, fi) {
  // mane (behind)
  fb.polyO([hx - 3, hy - 6, hx - 11, hy - 10, hx - 8, hy - 4, hx - 13, hy - 1, hx - 8, hy + 1.6, hx - 11.6, hy + 6.4, hx - 5.6, hy + 5, hx - 5.6, hy + 9.4, hx - 0.6, hy + 6.6], pal.mane1, ink);
  fb.poly([hx - 5, hy - 6, hx - 9.4, hy - 8.4, hx - 7.2, hy - 3.6, hx - 9, hy - 0.6, hx - 5, hy - 1.2], pal.mane2);
  fb.poly([hx - 6.6, hy + 2.2, hx - 9.8, hy + 4.2, hx - 5.8, hy + 4.6], pal.mane0);
  // horns
  oniHorns(fb, hx, hy, pal, ink, elite, 0);
  // ear
  fb.polyO([hx - 5.6, hy - 1.2, hx - 10.2, hy - 3.4, hx - 6.8, hy + 2.6], pal.s1, ink);
  fb.diskO(hx - 7.6, hy + 3.8, 1.8, pal.gold, ink); fb.disk(hx - 8.1, hy + 3.3, 0.6, pal.goldHi);
  // skull
  fb.ellO(hx, hy, 8.8, 8.4, pal.s2, ink);
  fb.ell(hx - 2.4, hy + 3.6, 5.6, 3.8, pal.s0);
  fb.ell(hx + 2.4, hy - 3.2, 4.6, 3.0, pal.s3);
  fb.thick(hx - 2.6, hy - 4.8, hx + 3.4, hy - 4.4, 1.5, 1.6, pal.sHi);
  // jaw
  const j = p.jaw;
  if (j > 0.12) {
    const jy = hy + 5.2 + j * 3.2;
    fb.polyO([hx - 1.6, hy + 3.4, hx + 8.6, hy + 2.8, hx + 9.6, jy + 1.6, hx + 4.4, jy + 3.4, hx - 1.4, jy + 1.4], pal.s1, ink);
    // mouth interior
    fb.poly([hx + 0.4, hy + 3.2, hx + 8.4, hy + 2.8, hx + 8.8, jy + 1.0, hx + 4.2, jy + 2.2, hx + 0.4, jy + 0.6], pal.mouth);
    if (j > 0.35) fb.poly([hx + 2.4, hy + 3.8, hx + 6.8, hy + 3.6, hx + 6.2, jy + 0.6, hx + 3.6, jy + 0.8], pal.tongue);
    // teeth: upper
    for (let i = 0; i < 3; i++) { const tx = hx + 3.4 + i * 2.0; fb.polyO([tx - 1.0, hy + 3.0, tx + 1.0, hy + 3.0, tx, hy + 5.0], pal.tooth, ink); }
    // lower tusk
    fb.polyO([hx + 5.4, jy + 2.0, hx + 7.4, jy + 1.4, hx + 8.4, jy - 3.6, hx + 6.6, jy - 0.6], pal.tooth, ink);
    fb.poly([hx + 6.4, jy + 1.2, hx + 7.2, jy + 0.8, hx + 7.8, jy - 2.4], P.white);
    fb.polyO([hx + 1.0, jy + 1.6, hx + 2.8, jy + 2.2, hx + 2.4, jy - 1.0, hx + 1.4, jy + 0.4], pal.tooth, ink);
  } else {
    fb.thick(hx + 2.2, hy + 5.6, hx + 8.6, hy + 4.8, 1.5, 1.3, ink);
    // tusks peeking
    fb.polyO([hx + 5.0, hy + 5.8, hx + 6.8, hy + 5.4, hx + 6.6, hy + 0.6, hx + 5.4, hy + 3.0], pal.tooth, ink);
    fb.polyO([hx + 1.6, hy + 5.8, hx + 3.0, hy + 5.8, hx + 2.8, hy + 2.4], pal.tooth, ink);
  }
  // nose
  fb.ellO(hx + 7.2, hy + 1.2, 2.4, 2.2, pal.s1, ink);
  fb.ell(hx + 6.8, hy + 0.4, 1.2, 0.9, pal.s3);
  fb.disk(hx + 8.0, hy + 1.8, 0.9, pal.s0);
  // brow ridge + eye
  fb.thick(hx - 0.6, hy - 3.6, hx + 6.8, hy - 1.8, 2.4, 2.2, pal.s0);
  const ex = hx + 3.4, ey = hy - 0.4;
  if (p.blink > 0.5) fb.thick(ex - 2.6, ey + 0.4, ex + 2.6, ey + 0.2, 1.6, 1.6, ink);
  else {
    fb.polyO([ex - 3.2, ey + 0.2, ex + 0.2, ey - 2.4, ex + 3.2, ey - 0.4, ex + 1.6, ey + 1.8, ex - 1.6, ey + 1.9], pal.eye, ink);
    fb.thick(ex + 0.6, ey - 1.6, ex + 0.4, ey + 1.4, 1.4, 1.4, pal.pupil);
    fb.disk(ex - 0.8, ey - 0.4, 0.8, P.white);
  }
  fb.thick(hx - 0.2, hy - 4.0, hx + 6.4, hy - 2.4, 2.0, 1.9, ink);
  // far eye hint / brow
  fb.thick(hx + 6.4, hy - 2.6, hx + 8.8, hy - 2.0, 1.6, 1.4, ink);
}

function oniHeadFront(fb, p, hx, hy, pal, ink, elite, fi) {
  // mane
  fb.polyO([hx - 8, hy - 4, hx - 14, hy - 8, hx - 9.6, hy - 1, hx - 14.6, hy + 3, hx - 8, hy + 3.4, hx - 8, hy + 9, hx - 3.4, hy + 5.4, hx, hy + 9.6, hx + 3.4, hy + 5.4, hx + 8, hy + 9, hx + 8, hy + 3.4, hx + 14.6, hy + 3, hx + 9.6, hy - 1, hx + 14, hy - 8, hx + 8, hy - 4], pal.mane1, ink);
  fb.poly([hx - 6, hy - 3, hx - 11, hy - 6, hx - 8, hy - 0.6, hx - 10, hy + 2, hx - 6, hy + 1.4], pal.mane2);
  fb.poly([hx + 6, hy - 3, hx + 11, hy - 6, hx + 8, hy - 0.6, hx + 10, hy + 2, hx + 6, hy + 1.4], pal.mane2);
  // horns (mirrored)
  oniHorns(fb, hx, hy, pal, ink, elite, 1);
  fb.save && 0;
  // left horn manually (mirror x)
  {
    fb.polyO([hx - 3.4, hy - 5, hx - 8.4, hy - 11.4, hx - 12.4, hy - 17.4, hx - 11.6, hy - 11.4, hx - 9.2, hy - 5.2, hx - 6.4, hy - 3.6], pal.horn1, ink);
    fb.poly([hx - 5.4, hy - 5.2, hx - 9.4, hy - 11.8, hx - 11.4, hy - 15.0, hx - 8.6, hy - 8.4], pal.horn2);
    fb.thick(hx - 5.4, hy - 6.2, hx - 7.6, hy - 9.0, 1.2, 1.2, pal.horn0, 220);
    if (elite) fb.thick(hx - 5.6, hy - 6.8, hx - 8.4, hy - 8.8, 1.8, 1.8, pal.gold);
  }
  // ears
  fb.polyO([hx - 8.6, hy - 0.6, hx - 13.4, hy - 3.4, hx - 9.6, hy + 3.2], pal.s1, ink);
  fb.polyO([hx + 8.6, hy - 0.6, hx + 13.4, hy - 3.4, hx + 9.6, hy + 3.2], pal.s1, ink);
  fb.diskO(hx - 10.4, hy + 4.2, 1.8, pal.gold, ink); fb.diskO(hx + 10.4, hy + 4.2, 1.8, pal.gold, ink);
  // skull
  fb.ellO(hx, hy, 9.4, 8.6, pal.s2, ink);
  fb.ell(hx, hy + 4.0, 6.6, 3.6, pal.s0);
  fb.ell(hx, hy - 3.4, 5.4, 2.8, pal.s3);
  fb.thick(hx - 3, hy - 5.2, hx + 3.2, hy - 5.2, 1.5, 1.5, pal.sHi);
  // brows
  fb.thick(hx - 7.0, hy - 3.8, hx - 1.2, hy - 1.4, 2.4, 2.2, ink);
  fb.thick(hx + 7.0, hy - 3.8, hx + 1.2, hy - 1.4, 2.4, 2.2, ink);
  // eyes
  for (const s of [-1, 1]) {
    const ex = hx + s * 4.2, ey = hy - 0.4;
    if (p.blink > 0.5) fb.thick(ex - 2.4, ey + 0.4, ex + 2.4, ey + 0.2, 1.6, 1.6, ink);
    else {
      if (p.glow > 0.2) fb.disk(ex, ey, 4.2 + p.glow * 1.4, pal.glowBreath ? pal.gold : pal.eye, 40);
      fb.polyO([ex - 2.8, ey + 0.2, ex, ey - 2.4, ex + 2.8, ey - 0.2, ex + 1.4, ey + 1.8, ex - 1.4, ey + 1.8], pal.eye, ink);
      fb.thick(ex, ey - 1.4, ex, ey + 1.4, 1.4, 1.4, pal.pupil);
      fb.disk(ex - 0.8, ey - 0.4, 0.7, P.white);
    }
  }
  // nose
  fb.ellO(hx, hy + 1.6, 3.0, 2.6, pal.s1, ink);
  fb.ell(hx - 0.8, hy + 0.6, 1.4, 1.0, pal.s3);
  // jaw
  const j = p.jaw;
  if (j > 0.12) {
    const jy = hy + 5.0 + j * 2.4;
    fb.ellO(hx, jy + 1.2, 5.2, 2.2 + j * 1.2, pal.s1, ink);
    fb.ellO(hx, hy + 5.4 + j * 0.6, 4.4, 1.6 + j * 1.4, pal.mouth, ink);
    fb.ell(hx, hy + 6.0 + j * 1.2, 2.8, 0.9 + j * 0.8, pal.tongue);
    // upper teeth
    for (let i = -1; i <= 1; i++) { const tx = hx + i * 2.4; fb.polyO([tx - 1.1, hy + 4.2, tx + 1.1, hy + 4.2, tx, hy + 6.2], pal.tooth, ink); }
    // tusks up
    fb.polyO([hx - 5.0, jy + 1.4, hx - 3.0, jy + 1.4, hx - 3.2, jy - 3.2, hx - 4.6, jy - 0.4], pal.tooth, ink);
    fb.polyO([hx + 5.0, jy + 1.4, hx + 3.0, jy + 1.4, hx + 3.2, jy - 3.2, hx + 4.6, jy - 0.4], pal.tooth, ink);
  } else {
    fb.thick(hx - 4.2, hy + 5.6, hx + 4.2, hy + 5.6, 1.6, 1.6, ink);
    fb.polyO([hx - 5.0, hy + 5.8, hx - 3.0, hy + 5.8, hx - 3.2, hy + 0.8, hx - 4.4, hy + 3.4], pal.tooth, ink);
    fb.polyO([hx + 5.0, hy + 5.8, hx + 3.0, hy + 5.8, hx + 3.2, hy + 0.8, hx + 4.4, hy + 3.4], pal.tooth, ink);
  }
}

ACTORS.oni = {
  cw: 190, ch: 160, ox: 95, oy: 128,
  base: ONI_BASE,
  clips: compileActor({ base: ONI_BASE, clips: ONI_CLIPS }),
  draw(fb, p, pose, view, face) { drawOni(fb, p, view, pose); },
  variantKey(pose) { return pose.elite ? '1' : '0'; },
};


// ---- 30-bell_widow.js ----
// ===========================================================================
// BOSS 1 — BELL WIDOW (shrine bell-lantern spider maiden, ~130px)
// ===========================================================================
const WID_PAL = {
  b0: '#4a2e16', b1: '#8a5a24', b2: '#c98a2e', b3: '#f6c453', b4: '#ffe9a8', bHi: '#fff8e0',
  bellDark: '#2a1a12', bellIn: '#140c14',
  leg0: '#1e1a5a', leg1: '#352e9a', leg2: '#4c42c4', legHi: '#8a7cf0',
  tip: '#ff6a66', tip0: '#a32633',
  robe0: '#4e0e1a', robe1: '#7a1524', robe2: '#a82434', robeHi: '#e8505a',
  robeIn: '#2a1230', collar0: '#b8b0c8', collar1: '#f2ecf2', collar2: '#ffffff',
  sash0: '#7a1524', sash1: '#c0303a', gold: '#f6c453', goldHi: '#ffe9a8', gold0: '#8a5a1e',
  hair0: '#12123a', hair1: '#22225e', hair2: '#3e3e94', hairHi: '#7a78d8',
  mask0: '#b8a8c0', mask1: '#ece4f0', mask2: '#fffaff',
  eye: '#ffd45a', eyeCore: '#fff8e0', pupil: '#1a0c14', lip: '#d63a3f', mark: '#f6c453',
  rope0: '#8a6a2e', rope1: '#d8ae5a', ropeHi: '#ffe9a8', shide: '#f8f4ec', shide0: '#c8c4bc',
  ember0: '#ff6a2a', ember1: '#ffb04a', ember2: '#fff0b0',
  slashMid: '#ffe9a8', slashCore: '#ffffff', slashOut: '#ffb04a',
  mote: '#ffd27a', moteCore: '#ffffff', ink: '#1a0c18',
};
const WID_PAL_R = Object.assign({}, WID_PAL, {
  b0: '#3a1418', b1: '#6e1a1c', b2: '#b02a24', b3: '#ff6a3a', b4: '#ffc46a', bHi: '#fff0c8',
  leg0: '#3a0c18', leg1: '#7a1424', leg2: '#b02430', legHi: '#ff6a5a', tip: '#ffcf6a', tip0: '#c0303a',
  robe0: '#2a0a16', robe1: '#4a0e1c', robe2: '#7a1626', robeHi: '#e8484c',
  hair0: '#200c26', hair1: '#3a1238', hair2: '#5e1e54', hairHi: '#b03a80',
  eye: '#ff8a3a', eyeCore: '#fff2c8', mask0: '#c09a90', mask1: '#f4dcd0', mask2: '#fff6ee',
  rope1: '#e89a4a', ropeHi: '#ffd08a', mark: '#ff7a3a', lip: '#ff6a4a',
  ember0: '#ff5a2a', ember1: '#ff9a3a', ember2: '#fff4c8', mote: '#ff9a4a',
  slashOut: '#ff7a3a', slashMid: '#ffd27a',
});

const WID_BASE = {
  x: 0, float: 0, sway: 0, lean: 0, hipX: 0, headX: 0, headY: 0, headTilt: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9,
  legK: 1, legPush: 0, legAsym: 0, bellA: 0, bellTilt: 0, glow: 0.12, cracks: 0, sfx: 0, sfxR: 0, swirl: 0,
  stars: 0, clock: 0, dissolve: 0, jaw: 0, blink: 0, bellSwing: 0,
  // optional pose controls (defaults = neutral idle)
  orbR: 44, orbY: -84, orbA: 0, orbSide: 0, bellFan: 0, hunch: 0,
};

const WID_CLIPS = {
  intro: {
    dur: 1.0,
    keys: [
      K(0, { float: -44, sway: 0, lean: 0, legK: 0.22, legPush: 0, armLx: -12, armLy: -8, armRx: 12, armRy: -8, bellA: -8, glow: 0.5, cracks: 0, swirl: 1, sfx: 0, sfxR: 0, stars: 0, dissolve: 0, headY: -1, jaw: 0 }),
      K(16, { float: -20, legK: 0.62, swirl: 0.6, glow: 0.3, armLx: -10, armLy: 2, armRx: 10, armRy: 2, bellA: -4 }, 'out'),
      K(30, { float: 5, legK: 1.12, legPush: 0.1, swirl: 0.2, armLx: -9, armLy: 10, armRx: 9, armRy: 10, bellA: 6, headY: 0.8, glow: 0.5 }, 'out'),
      K(42, { float: -4, legK: 0.98, legPush: 0, bellA: -2, headY: -0.3 }, 'io'),
      K(54, { float: 1, legK: 1.02, bellA: 1, glow: 0.2 }, 'io'),
      K(60, { float: 0, legK: 1, armLx: -7, armLy: 9, armRx: 7, armRy: 9, bellA: 0, glow: 0.12, swirl: 0, headY: 0 }),
    ],
  },
  idle: {
    loop: true, cycle: 2.4, fps: 12,
    keys: [
      K(0.0, { float: 0, sway: 0, lean: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, legK: 1, legPush: 0, bellA: 0, glow: 0.12, cracks: 0, headY: 0, stars: 0, clock: 0, dissolve: 0, swirl: 0, sfx: 0, sfxR: 0, blink: 0, jaw: 0 }),
      K(0.25, { float: -3, sway: 2.4, armLx: -8.4, armLy: 8, armRx: 8.4, armRy: 8.4, bellA: -1.8, glow: 0.28, headY: -0.6, legK: 1.02 }),
      K(0.5, { float: -1, sway: 0, armLx: -7, armLy: 9.2, armRx: 7, armRy: 9.6, bellA: 1.2, glow: 0.16, headY: 0.3, legK: 1, blink: 1 },
        ),
      K(0.56, { blink: 0 }),
      K(0.75, { float: -3.4, sway: -2.4, armLx: -8.6, armLy: 8.4, armRx: 8.2, armRy: 8, bellA: 1.8, glow: 0.34, headY: -0.5, legK: 1.02 }),
      K(1.0, { float: 0, sway: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, bellA: 0, glow: 0.12, headY: 0, legK: 1, blink: 0 }),
    ],
  },
  // ---- TELL default (SWING / SWING2): one-sided coil — bells and blade arm
  //      drawn far back to the left, body swayed away from the swing ----
  tell: {
    dur: 0.55,
    keys: [
      K(0, { x: 0, float: 0, sway: 0, lean: 0, hipX: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, legK: 1, legPush: 0, legAsym: 0, bellA: 0, glow: 0.2, cracks: 0.1, sfx: 0, sfxR: 0, sfx2: 0, swirl: 0, headX: 0, headY: 0, stars: 0, dissolve: 0, jaw: 0, orbR: 44, orbY: -84, orbA: 0, orbSide: 0, bellFan: 0, hunch: 0 }),
      K(10, { sway: -4, lean: -5, armRx: 16, armRy: -9, armLx: -5, armLy: 5, legK: 0.92, legPush: -0.25, bellA: -6, glow: 0.45, cracks: 0.2, headY: 0.6, orbR: 34, orbY: -74, orbSide: -18, orbA: -0.2, hunch: 0 }, 'out'),
      K(22, { sway: -7.5, lean: -9, armRx: 28, armRy: -20, armLx: -12, armLy: 3, legK: 0.84, legPush: -0.55, bellA: -12, glow: 0.9, cracks: 0.35, headY: 1.2, headX: 1, orbR: 24, orbY: -68, orbSide: -34, orbA: -0.5 }, 'out'),
      K(33, { sway: -8.2, lean: -9.6, armRx: 30, armRy: -22, armLx: -13, armLy: 2, legK: 0.83, legPush: -0.6, bellA: -13, glow: 1, cracks: 0.4, headY: 1.3, headX: 1.2, orbR: 22, orbY: -66, orbSide: -38, orbA: -0.6 }),
    ],
  },
  strike: {
    dur: 0.15,
    keys: [
      K(0, { x: 0, float: 0, sway: -6.5, lean: -8.5, hipX: 0, armRx: 28, armRy: -20, armLx: -12, armLy: 3, legK: 0.85, legPush: -0.5, bellA: -12, glow: 0.9, cracks: 0.35, sfx: 0, sfxR: 0, sfx2: 0, swirl: 0, headX: 1, stars: 0, headY: 1.1, orbR: 24, orbY: -68, orbSide: -34, orbA: -0.5, bellFan: 0, hunch: 0 }),
      K(2, { x: 8, sway: 4, lean: 6, armRx: 4, armRy: -8, armLx: -10, armLy: 4, legK: 1.05, legPush: 1.0, bellA: 6, glow: 0.4, sfx: 1, sfxR: 0.35, headY: 0, orbR: 36, orbY: -76, orbSide: 12, orbA: 0.3 }, 'lin'),
      K(4, { x: 12, sway: 7, lean: 9, armRx: -8, armRy: 10, armLx: -16, armLy: 8, legK: 1.15, legPush: 1.35, bellA: 10, glow: 0.2, sfx: 1, sfxR: 1, cracks: 0.3, headY: -0.2, orbR: 42, orbY: -78, orbSide: 24, orbA: 0.6 }, 'lin'),
      K(7, { x: 12, sway: 6, lean: 8, armRx: -14, armRy: 14, armLx: -18, armLy: 9, legK: 1.1, legPush: 1.15, bellA: 8, glow: 0.2, sfx: 1, sfxR: 0.6, orbR: 44, orbY: -80, orbSide: 20, orbA: 0.7 }),
      K(9, { x: 8, sway: 4, lean: 4, armRx: -6, armRy: 12, armLx: -10, armLy: 10, legK: 1.05, legPush: 0.6, bellA: 3, glow: 0.15, sfx: 0, sfxR: 0, orbR: 44, orbY: -82, orbSide: 8, orbA: 0.4 }),
    ],
  },
  // ---- TELL_1 (TOLL): rises tall, arms hoisted straight overhead, the three
  //      bells gathered above her crown ----
  tell_1: {
    dur: 0.8,
    keys: [
      K(0, { x: 0, float: 0, sway: 0, lean: 0, hipX: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, legK: 1, legPush: 0, legAsym: 0, bellA: 0, glow: 0.2, cracks: 0.1, sfx: 0, sfxR: 0, sfx2: 0, swirl: 0, headX: 0, headY: 0, stars: 0, dissolve: 0, jaw: 0, orbR: 44, orbY: -84, orbA: 0, orbSide: 0, bellFan: 0, hunch: 0 }),
      K(12, { float: -8, sway: 0, lean: 0, armLx: -4, armLy: -16, armRx: 4, armRy: -16, legK: 1.08, bellA: 0, glow: 0.5, cracks: 0.2, orbR: 18, orbY: -106, orbA: 0.2, hunch: 0 }, 'out'),
      K(26, { float: -20, sway: 0, lean: 0, armLx: -2.5, armLy: -29.5, armRx: 2.5, armRy: -29.5, glow: 1, cracks: 0.4, bellA: 3, legK: 1.2, headY: -1, orbR: 11, orbY: -130, orbA: 0.5 }, 'out'),
      K(44, { float: -22, sway: 0, lean: 0, armLx: -2.5, armLy: -31, armRx: 2.5, armRy: -31, glow: 1.2, cracks: 0.5, bellA: 4, legK: 1.28, headY: -1.2, orbR: 10, orbY: -132, orbA: 0.6 }),
      K(48, { float: -22, sway: 0, armLx: -2.5, armLy: -31, armRx: 2.5, armRy: -31, glow: 1.2, orbR: 10, orbY: -132, orbA: 0.6 }),
    ],
  },
  strike_1: {
    dur: 0.3,
    keys: [
      K(0, { x: 0, float: -21.5, sway: 0, lean: 0, hipX: 0, armLx: -2.5, armLy: -31, armRx: 2.5, armRy: -31, legK: 1.27, legPush: 0, bellA: 4, glow: 1.2, cracks: 0.5, sfx: 0, sfxR: 0, sfx2: 0, swirl: 0, headX: 0, stars: 0, orbR: 10, orbY: -132, orbA: 0.6, orbSide: 0, bellFan: 0, hunch: 0 }),
      K(2, { float: 6, sway: 0, lean: 2, armLx: -16, armLy: 10, armRx: 16, armRy: 10, legK: 1.3, legPush: 0.1, bellA: -9, glow: 1, cracks: 0.5, sfx: 2, sfxR: 0.22, swirl: 0, headY: 0.5, orbR: 62, orbY: -86, orbA: 1.0 }, 'lin'),
      K(4, { float: 3, armLx: -13, armLy: 12, armRx: 13, armRy: 12, legK: 1.22, bellA: -5, glow: 0.6, sfx: 2, sfxR: 0.55, cracks: 0.45, orbR: 72, orbY: -80, orbA: 1.2 }, 'lin'),
      K(8, { float: 0, armLx: -9, armLy: 11, armRx: 9, armRy: 11, legK: 1.12, bellA: 2, glow: 0.35, sfx: 2, sfxR: 1, cracks: 0.4, orbR: 58, orbY: -82, orbA: 1.4 }, 'lin'),
      K(12, { float: 1, legK: 1.06, bellA: 0, glow: 0.25, sfx: 2, sfxR: 1.15, orbR: 48, orbY: -84 }, 'lin'),
      K(18, { float: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, legK: 1, bellA: 0, glow: 0.2, sfx: 0, sfxR: 0, orbR: 44, orbY: -84, orbA: 0 }),
    ],
  },
  // ---- TELL_2 (CHARGE): hunched low and leaning forward, legs coiled under
  //      the skirt, arms tucked — a compressed spring ----
  tell_2: {
    dur: 0.62,
    keys: [
      K(0, { x: 0, float: 0, sway: 0, lean: 0, hipX: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, legK: 1, legPush: 0, legAsym: 0, bellA: 0, glow: 0.2, cracks: 0.1, sfx: 0, sfxR: 0, sfx2: 0, swirl: 0, headX: 0, headY: 0, stars: 0, dissolve: 0, jaw: 0, orbR: 44, orbY: -84, orbA: 0, orbSide: 0, bellFan: 0, hunch: 0 }),
      K(12, { float: 3, sway: 1.5, lean: 5, hunch: 0.55, headX: 1.5, headY: 2.2, armLx: 5, armLy: 8, armRx: -4, armRy: 8, legK: 0.72, legPush: -0.35, bellA: -5, glow: 0.6, cracks: 0.25, orbR: 36, orbY: -76, orbSide: 6, legAsym: 0.05 }, 'out'),
      K(24, { float: 6, sway: 2.5, lean: 8, hunch: 1.0, headX: 2.8, headY: 3.2, armLx: 7, armLy: 10, armRx: -6, armRy: 10, legK: 0.58, legPush: -0.7, bellA: -10, glow: 1, cracks: 0.45, orbR: 28, orbY: -72, orbSide: 10, legAsym: 0.1 }, 'out'),
      K(37, { float: 7, sway: 3, lean: 9, hunch: 1.05, headX: 3.2, headY: 3.5, armLx: 7.5, armLy: 10.5, armRx: -6.5, armRy: 10.5, legK: 0.56, legPush: -0.75, bellA: -11, glow: 1, cracks: 0.45, orbR: 27, orbY: -70, orbSide: 11, legAsym: 0.1 }),
    ],
  },
  strike_2: {
    dur: 0.26,
    keys: [
      K(0, { x: 0, float: 7, sway: 3, lean: 9, hunch: 1.0, hipX: 0, armLx: 7, armLy: 10, armRx: -6, armRy: 10, legK: 0.57, legPush: -0.7, bellA: -10, glow: 1, cracks: 0.45, sfx: 0, sfxR: 0, sfx2: 0, swirl: 0, headX: 3, stars: 0, headY: 3.4, orbR: 27, orbY: -70, orbSide: 11, bellFan: 0 }),
      K(2, { x: 14, float: 2, sway: 4, lean: 12, hunch: 0.55, armLx: -10, armLy: 4, armRx: -6, armRy: 8, legK: 0.95, legPush: 1.3, bellA: 10, glow: 1, cracks: 0.5, sfx: 3, sfxR: 0.4, swirl: 0.3, headX: 1.5, headY: 0.6, orbR: 38, orbY: -76, orbSide: -4 }, 'lin'),
      K(5, { x: 22, float: 0, sway: 6, lean: 14, hunch: 0.25, armLx: -14, armLy: 6, armRx: -10, armRy: 8, legK: 0.9, legPush: 1.55, bellA: 12, glow: 0.8, sfx: 3, sfxR: 1, swirl: 0.6, headX: 1, headY: 0.4, orbR: 34, orbY: -80, orbSide: -8 }, 'lin'),
      K(10, { x: 26, float: 1, sway: 3, lean: 9, hunch: 0.1, armLx: -10, armLy: 8, armRx: -4, armRy: 9, legK: 1.0, legPush: 1.1, bellA: 6, glow: 0.5, sfx: 3, sfxR: 1, swirl: 0.3, headX: 0.6, headY: 0.2, orbR: 36, orbY: -82, orbSide: -4 }, 'lin'),
      K(16, { x: 26, float: 0, sway: 0, lean: 2, hunch: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, legK: 1, legPush: 0.2, bellA: 1, glow: 0.25, sfx: 0, sfxR: 0, swirl: 0, headX: 0, headY: 0, orbR: 44, orbY: -84, orbSide: 0 }),
    ],
  },
  // ---- TELL_3 (BARRAGE): arms flung wide and the three bells spun open in a
  //      fan across her chest, tethered by taut golden strings ----
  tell_3: {
    dur: 0.58,
    keys: [
      K(0, { x: 0, float: 0, sway: 0, lean: 0, hipX: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, legK: 1, legPush: 0, legAsym: 0, bellA: 0, glow: 0.2, cracks: 0.1, sfx: 0, sfxR: 0, sfx2: 0, swirl: 0, headX: 0, headY: 0, stars: 0, dissolve: 0, jaw: 0, orbR: 44, orbY: -84, orbA: 0, orbSide: 0, bellFan: 0, hunch: 0 }),
      K(12, { float: -3, sway: 0, lean: -3, armLx: -10, armLy: -2, armRx: 10, armRy: -2, legK: 0.96, bellA: 0, glow: 0.6, cracks: 0.25, bellFan: 0.6, orbA: 0.2, headY: 0.3, hunch: 0 }, 'out'),
      K(26, { float: -6, sway: 0, lean: -4, armLx: -17, armLy: -5, armRx: 17, armRy: -5, legK: 1.0, bellA: 2, glow: 1, cracks: 0.35, bellFan: 1.05, orbA: 0.5, headY: 0.1 }, 'out'),
      K(35, { float: -6.4, sway: 0, lean: -4, armLx: -18, armLy: -6, armRx: 18, armRy: -6, glow: 1.15, cracks: 0.4, bellFan: 1.15, orbA: 0.6, legK: 1.02 }),
    ],
  },
  strike_3: {
    dur: 0.15,
    keys: [
      K(0, { x: 0, float: -6, sway: 0, lean: -4, hipX: 0, armLx: -18, armLy: -6, armRx: 18, armRy: -6, legK: 1.02, legPush: 0, bellA: 2, glow: 1.15, cracks: 0.4, sfx: 0, sfxR: 0, sfx2: 0, swirl: 0, headX: 0, stars: 0, bellFan: 1.15, orbA: 0.6, orbR: 44, orbY: -84, orbSide: 0, hunch: 0 }),
      K(2, { x: 4, float: 0, lean: 5, armLx: -6, armLy: 2, armRx: 22, armRy: -2, legK: 1.08, legPush: 0.3, bellA: 4, glow: 0.8, cracks: 0.4, sfx: 4, sfxR: 0.5, bellFan: 1.45, orbA: 0.9 }, 'lin'),
      K(4, { x: 5, lean: 6, armLx: 12, armLy: 2, armRx: 24, armRy: 0, legK: 1.08, glow: 0.5, sfx: 4, sfxR: 1, cracks: 0.35, bellFan: 1.75, orbA: 1.1 }, 'lin'),
      K(6, { x: 4, lean: 3, armLx: 6, armLy: 4, armRx: 15, armRy: 4, glow: 0.3, sfx: 4, sfxR: 1, legK: 1.04, bellFan: 1.2 }, 'lin'),
      K(9, { x: 2, float: 0, lean: 1, armLx: 0, armLy: 8, armRx: 9, armRy: 8, legK: 1, legPush: 0, bellA: 0, glow: 0.2, sfx: 0, sfxR: 0, bellFan: 0, orbA: 0 }),
    ],
  },
  // ---- TELL_4 (phase-1 TOLL double): wide V arms hoisted high with a wider,
  //      higher bell ring & heavier cracking — distinct from mv1's tight toll ----
  tell_4: {
    dur: 0.8,
    keys: [
      K(0, { x: 0, float: 0, sway: 0, lean: 0, hipX: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, legK: 1, legPush: 0, legAsym: 0, bellA: 0, glow: 0.2, cracks: 0.1, sfx: 0, sfxR: 0, sfx2: 0, swirl: 0, headX: 0, headY: 0, stars: 0, dissolve: 0, jaw: 0, orbR: 44, orbY: -84, orbA: 0, orbSide: 0, bellFan: 0, hunch: 0 }),
      K(14, { float: -8, sway: 2, lean: -1, armLx: -13, armLy: -11, armRx: 13, armRy: -11, legK: 1.06, bellA: -1, glow: 0.5, cracks: 0.25, orbR: 30, orbY: -94, orbA: 1.4, hunch: 0 }, 'out'),
      K(30, { float: -18, sway: 2.4, lean: -1, armLx: -17, armLy: -20, armRx: 17, armRy: -20, glow: 1, cracks: 0.45, bellA: 5, legK: 1.18, headY: -0.8, orbR: 40, orbY: -112, orbA: 2.2 }, 'out'),
      K(46, { float: -19.5, sway: 2.8, lean: -1, armLx: -18, armLy: -22, armRx: 18, armRy: -22, glow: 1.2, cracks: 0.55, bellA: 7, legK: 1.22, headY: -1, orbR: 44, orbY: -116, orbA: 2.6 }),
      K(50, { float: -19.5, sway: 2.8, armLx: -18, armLy: -22, armRx: 18, armRy: -22, glow: 1.2, orbR: 44, orbY: -116, orbA: 2.6 }),
    ],
  },
  // ---- strike_4: double toll (wide bell slam, two rings) ----
  strike_4: {
    dur: 0.3,
    keys: [
      K(0, { x: 0, float: -19.5, sway: 2.6, lean: -1, hipX: 0, armLx: -18, armLy: -22, armRx: 18, armRy: -22, legK: 1.22, legPush: 0, bellA: 6, glow: 1.2, cracks: 0.5, sfx: 0, sfxR: 0, sfx2: 0, swirl: 0, headX: 0, stars: 0, orbR: 44, orbY: -116, orbA: 2.6, orbSide: 0, bellFan: 0, hunch: 0 }),
      K(2, { float: 6, sway: -2, lean: 3, armLx: -18, armLy: 5, armRx: 18, armRy: 5, legK: 1.32, legPush: 0.1, bellA: -10, glow: 1.1, cracks: 0.5, sfx: 2, sfxR: 0.15, sfx2: 1, swirl: 0.2, orbR: 72, orbY: -84, orbA: 3.0 }, 'lin'),
      K(5, { float: 3, sway: 0, armLx: -15, armLy: 10, armRx: 15, armRy: 10, legK: 1.24, bellA: -5, glow: 0.8, sfx: 2, sfxR: 0.4, sfx2: 1, orbR: 64, orbY: -82, orbA: 3.4 }, 'lin'),
      K(9, { float: 0, armLx: -11, armLy: 11, armRx: 11, armRy: 11, legK: 1.12, bellA: 2, glow: 0.4, sfx: 2, sfxR: 0.75, sfx2: 1, orbR: 52, orbY: -84 }, 'lin'),
      K(13, { float: 1, legK: 1.04, bellA: 0, glow: 0.25, sfx: 2, sfxR: 1, sfx2: 1, orbR: 46, orbY: -84 }, 'lin'),
      K(18, { float: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, legK: 1, bellA: 0, glow: 0.2, sfx: 0, sfxR: 0, sfx2: 0, orbR: 44, orbY: -84, orbA: 0 }),
    ],
  },
  recover: {
    dur: 0.5,
    keys: [
      K(0, { x: 8, float: 3, sway: 2, lean: 5, hipX: 0, armLx: -8, armLy: 14, armRx: 10, armRy: 15, legK: 0.94, legPush: 0.5, bellA: 4, glow: 0.2, cracks: 0.3, sfx: 0, sfxR: 0, swirl: 0, headX: 0, headY: 1, stars: 0 }),
      K(14, { x: 5, float: 0, sway: -2, lean: 3, armLx: -6, armLy: 12, armRx: 8, armRy: 12, legK: 0.96, legPush: 0.2, bellA: -2, glow: 0.15, cracks: 0.2, headY: 0.5 }, 'out'),
      K(22, { x: 2, sway: 0, lean: 1, armLx: -7, armLy: 10, armRx: 4, armRy: 10, bellA: 1 }),
      K(30, { x: 0, float: 0, sway: 0, lean: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, legK: 1, legPush: 0, bellA: 0, glow: 0.12, headY: 0, cracks: 0.1 }),
    ],
  },
  phaseShift: {
    dur: 1.2,
    keys: [
      K(0, { x: 0, float: 0, sway: 0, lean: 0, hipX: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, legK: 1, legPush: 0, legAsym: 0, bellA: 0, glow: 0.3, cracks: 0.3, sfx: 0, sfxR: 0, sfx2: 0, swirl: 0, headX: 0, headY: 0, stars: 0, dissolve: 0, jaw: 0 }),
      K(10, { float: 5, sway: -2, lean: -3, armLx: 4, armLy: 2, armRx: 8, armRy: 0, legK: 0.6, bellA: -5, glow: 0.6, cracks: 0.5, headY: 1 }, 'out'),
      K(22, { float: -16, sway: 0, lean: -4, armLx: -18, armLy: -12, armRx: 18, armRy: -12, legK: 1.35, legPush: 0.2, bellA: 8, glow: 1.5, cracks: 0.8, swirl: 1, sfx: 2, sfxR: 0.4, sfx2: 1, headY: -1.4, jaw: 0.8, legAsym: 0 }, 'out'),
      K(36, { float: -20, sway: 0, lean: 0, armLx: -20, armLy: -16, armRx: 20, armRy: -16, legK: 1.42, legPush: 0.1, bellA: -4, glow: 1.6, cracks: 1, swirl: 1, sfx: 2, sfxR: 1, sfx2: 1, headY: -1.8, jaw: 1 }, 'out'),
      K(52, { float: -6, sway: 0, lean: 2, armLx: -12, armLy: 0, armRx: 12, armRy: 0, legK: 1.12, legPush: 0, bellA: 3, glow: 1.1, cracks: 0.85, swirl: 0.4, sfx: 0, sfxR: 0, sfx2: 0, headY: 0.6, jaw: 0.3 }, 'io'),
      K(64, { float: 0, sway: 0, lean: 0, armLx: -8, armLy: 8, armRx: 8, armRy: 8, legK: 1, bellA: 0, glow: 0.7, cracks: 0.7, swirl: 0, headY: 0, jaw: 0 }),
      K(72, { float: 0, armLx: -7, armLy: 9, armRx: 7, armRy: 9, legK: 1, bellA: 0, glow: 0.5, cracks: 0.6 }),
    ],
  },
  break: {
    dur: 1.5, fps: 30,
    keys: [
      K(0, { x: 0, float: -6, sway: 6, lean: -8, hipX: 0, armLx: -14, armLy: -14, armRx: 16, armRy: -14, legK: 1.2, legPush: 0, legAsym: 0.1, bellA: 6, glow: 0.5, cracks: 1, stars: 1, clock: 0, swirl: 0, sfx: 0, sfxR: 0, sfx2: 0, headY: -0.6, dissolve: 0 }),
      K(12, { float: 8, sway: 0, lean: 6, armLx: -8, armLy: 16, armRx: 8, armRy: 16, legK: 0.8, bellA: -10, glow: 0.3, clock: 2.2, headY: 1.6, legAsym: 0.2 }, 'in'),
      K(24, { float: 12, lean: 8, sway: -2, legK: 0.72, bellA: -6, clock: 4.4, headY: 2 }, 'out'),
      K(36, { float: 11, sway: 2, legK: 0.74, bellA: -9, clock: 6.6, headY: 1.8 }),
      K(45, { float: 12, sway: 0, legK: 0.72, bellA: -7, clock: 8.2, headY: 2 }),
    ],
  },
  dead: {
    dur: 1.1, fps: 30,
    keys: [
      K(0, { x: 0, float: -6, sway: 6, lean: -8, hipX: 0, armLx: -14, armLy: -14, armRx: 16, armRy: -14, legK: 1.25, legPush: 0, legAsym: 0.1, bellA: 6, glow: 0.8, cracks: 1, stars: 0, clock: 0, swirl: 0, sfx: 0, sfxR: 0, sfx2: 0, dissolve: 0, headY: -0.6 }),
      K(5, { float: 12, sway: 0, lean: 8, armLx: -8, armLy: 14, armRx: 8, armRy: 14, legK: 0.62, bellA: -12, glow: 0.5, dissolve: 0.06, swirl: 0.4, headY: 1.8 }, 'in'),
      K(12, { float: 16, lean: 10, legK: 0.45, dissolve: 0.3, swirl: 0.8, bellA: -8, glow: 0.4, headY: 2.2 }, 'lin'),
      K(22, { float: 18, lean: 10, legK: 0.35, dissolve: 0.65, swirl: 1, bellA: -10, glow: 0.2 }, 'lin'),
      K(33, { float: 18, dissolve: 1, swirl: 1, legK: 0.3, glow: 0 }, 'lin'),
    ],
  },
};

function widLeg(fb, cx, cy, side, idx, len, p, pal, ink, phase, front) {
  const baseA = side < 0 ? [-2.66, -2.2, -1.74][idx] : [-1.4, -0.94, -0.48][idx];
  const center = -Math.PI / 2;
  let a = center + (baseA - center) * p.legK;
  a += Math.sin(phase * 0.5 + idx * 1.7 + side) * 0.06 + p.sway * 0.012;
  if (side > 0) a += p.legPush * (0.22 + idx * 0.17);
  else a -= Math.max(0, p.legPush) * 0.05 * idx;
  const L = len * (1 + Math.max(0, p.legPush) * (side > 0 ? 0.22 : 0) - Math.abs(p.legAsym) * 0.08) * (0.92 + 0.1 * p.legK);
  const rx = cx + side * (7 + idx * 2), ry = cy - 2 + idx * 2.2;
  const tx = rx + Math.cos(a) * L, ty = ry + Math.sin(a) * L;
  const arch = 8.5 * (0.5 + 0.5 * p.legK);
  const mx = rx + Math.cos(a) * L * 0.44 + side * 1.6, my = ry + Math.sin(a) * L * 0.36 - arch;
  const pts = new Float32Array(18), ws = [4.6, 5.2, 4.8, 4.0, 3.0, 1.6];
  huPts(rx, ry, mx, my, tx, ty, ws, pts, 0);
  huRibbon(fb, pts, ws, pal.leg1, ink, pal.leg0, -1, pal.legHi, 1, 0.1, 0.5);
  // banded stripe at mid
  fb.thick(mx - 3.6, my + 0.5, mx + 3.4, my - 0.5, 1.5, 1.5, pal.gold, 235);
  // blade tip
  const ta = Math.atan2(ty - my, tx - mx);
  const nx = -Math.sin(ta), ny = Math.cos(ta);
  fb.polyO([tx + nx * 2.4, ty + ny * 2.4, tx + Math.cos(ta) * 8.5, ty + Math.sin(ta) * 8.5, tx - nx * 2.4, ty - ny * 2.4], pal.tip, ink);
  fb.line(tx + nx * 0.8, ty + ny * 0.8, tx + Math.cos(ta) * 6.4, ty + Math.sin(ta) * 6.4, pal.slashCore);
  // gold joint bell near the knee
  fb.diskO(mx, my, 4.4, pal.gold, ink);
  fb.disk(mx - 1.2, my - 1.4, 1.5, pal.goldHi);
  fb.thick(mx - 2.2, my + 1.8, mx + 2.2, my + 1.8, 1.2, 1.2, pal.ink);
  fb.disk(mx, my + 3.0, 1.2, pal.gold);
}

function widFloatingBell(fb, x, y, r, rot, pal, ink) {
  // small brass bell with rim
  fb.polyO([x - r * 0.55, y - r * 0.9, x + r * 0.55, y - r * 0.9, x + r * 0.86, y + r * 0.5, x + r, y + r * 0.82, x - r, y + r * 0.82, x - r * 0.86, y + r * 0.5], pal.b2, ink);
  fb.poly([x - r * 0.4, y - r * 0.7, x - r * 0.05, y - r * 0.8, x - r * 0.2, y + r * 0.5, x - r * 0.66, y + r * 0.68], pal.b4);
  fb.thick(x - r, y + r * 0.7, x + r, y + r * 0.7, r * 0.28, r * 0.28, pal.b1);
  fb.thick(x - r * 0.5, y - r * 0.1, x + r * 0.5, y - r * 0.1, 1.3, 1.3, pal.b0, 220);
  fb.diskO(x, y - r * 1.05, r * 0.3, pal.gold, ink);
  fb.disk(x, y + r * 1.1, r * 0.34, pal.gold);
  // tiny ribbon streamer
  fb.thick(x - r * 0.2, y + r * 1.2, x - r * 0.8 - Math.sin(rot) * 1.5, y + r * 2.2, 1.5, 1.0, pal.robe2);
}

function drawWidow(fb, p, view, pose) {
  const pal = (pose && (pose.enraged || pose.phase)) ? WID_PAL_R : WID_PAL, ink = INK;
  const enr = pose && (pose.enraged || pose.phase);
  const fi = p._fi || 0;
  const cx = p.x + p.sway, bob = p.float - 4 + Math.sin(fi * 0.2) * 1.2, cy = bob;
  const cr = Math.max(p.cracks, enr ? 0.55 : 0);
  // ---- floor: shadow + glow + threads + swirl ----
  fb.ell(cx * 0.75, 5, 38, 8.6, C('#04060d'), 130);
  fb.ell(cx * 0.75, 5, 24, 5.2, C('#04060d'), 115);
  fb.ell(cx * 0.75, 5, 44 + p.glow * 8, 10, C(enr ? '#ff7a2a' : '#7d5cff'), 22 + p.glow * 16);
  // silk threads from bell to ground
  for (let i = -1; i <= 1; i++) {
    const tx = cx + i * 9 + p.bellA * 0.6, bx2 = cx * 0.8 + i * 26;
    fb.line(tx, 26 + cy, bx2, 5, enr ? '#a84a5a' : '#5a5ab0', 120);
    fb.disk(bx2, 5, 1.5, enr ? '#ff8a4a' : '#8a8af0', 200);
  }
  if (p.swirl > 0.05) {
    const s = p.swirl;
    fb.arc(cx, 8, 44 * s, 0.2, 2.8, 4.2, enr ? pal.ember0 : pal.leg2, 200);
    fb.arc(cx, 8, 30 * s, 3.3, 5.7, 3.2, pal.gold, 190);
    fb.arc(cx, 8, 56 * s, 0.9, 2.3, 2.6, pal.ember1, 160);
  }
  // ground ring fx (toll shockwave) drawn on the floor
  if (p.sfx === 2 || p.sfx === 3) {
    const rr = 26 + p.sfxR * 88;
    fb.arc(cx * 0.8, 7, rr, 0, Math.PI * 2, 4.4 - p.sfxR * 2.2, pal.ember1, Math.max(0, 200 * (1 - p.sfxR * 0.6)));
    fb.arc(cx * 0.8, 7, rr * 0.72, 0, Math.PI * 2, 2.4, pal.slashMid, Math.max(0, 150 * (1 - p.sfxR)));
    if (p.sfxR > 0.35) fb.arc(cx * 0.8, 7, rr * 0.5, 0, Math.PI * 2, 1.8, pal.ember2, Math.max(0, 140 * (1 - p.sfxR * 0.8)));
  }
  // radial toll: a second shock ring blooms around the great bell itself
  if (p.sfx === 2) {
    const rrB = 20 + p.sfxR * 46;
    fb.arc(cx, -52 + cy, rrB, 0, Math.PI * 2, 3.8 - p.sfxR * 1.8, pal.slashMid, Math.max(0, 190 * (1 - p.sfxR * 0.55)));
    fb.arc(cx, -52 + cy, rrB * 0.72, 0, Math.PI * 2, 2.0, pal.slashCore, Math.max(0, 140 * (1 - p.sfxR * 0.8)));
  }
  // double toll (mv4): delayed second golden shock ring (floor + bell)
  if (p.sfx2 > 0.5) {
    const r2 = 34 + p.sfxR * 100;
    fb.arc(cx * 0.8, 7, r2, 0, Math.PI * 2, 4.0 - p.sfxR * 1.8, enr ? pal.tip : pal.gold, Math.max(0, 190 * (1 - p.sfxR * 0.55)));
    fb.arc(cx * 0.8, 7, r2 * 0.84, 0, Math.PI * 2, 2.0, pal.slashMid, Math.max(0, 130 * (1 - p.sfxR)));
    const rb2 = 14 + p.sfxR * 40;
    fb.arc(cx, -52 + cy, rb2, 0, Math.PI * 2, 3.0, pal.goldHi, Math.max(0, 170 * (1 - p.sfxR * 0.6)));
  }
  // ---- floating bells (back) ----
  const orbitA = fi * 0.045 + p.sway * 0.03;
  const fanOn = p.bellFan > 0.02;
  const bellPos = bi => {
    if (fanOn) {
      const f = p.bellFan, k = bi - 1;
      const ang = k * 0.52 * Math.min(1.6, f);
      const rad = 33 + Math.min(1.5, f) * 15;
      return [cx + 6 + Math.cos(ang) * rad, -84 + cy * 0.7 + Math.sin(ang) * rad * 0.72];
    }
    const a = orbitA + (p.orbA || 0) + bi * 2.094;
    return [cx + (p.orbSide || 0) + Math.cos(a) * p.orbR, p.orbY + cy * 0.7 + Math.sin(a) * 9];
  };
  if (!fanOn) {
    for (const bi of [0, 2]) {
      const a = orbitA + (p.orbA || 0) + bi * 2.094;
      if (Math.sin(a) < 0.2) { const bp = bellPos(bi); widFloatingBell(fb, bp[0], bp[1], 5.6 + (bi === 0 ? 1.2 : 0), a, pal, ink); }
    }
  }
  // ---- ribbon legs (behind bell) ----
  const legCY = -72 + cy * 0.85;
  const lensL = [60, 68, 62], lensR = [60, 68, 62];
  for (let i = 0; i < 3; i++) widLeg(fb, cx, legCY + cy * 0.15, -1, i, lensL[i], p, pal, ink, fi, false);
  for (let i = 0; i < 3; i++) widLeg(fb, cx + 6, legCY + cy * 0.15, 1, i, lensR[i], p, pal, ink, fi + 1.4, true);
  // ---- the great bell ----
  const bx = cx, topY = -76 + cy * 0.9, botY = -25 + cy * 0.7;
  const tilt = p.bellA * 0.5 + p.sway * 0.3;
  const wTop = 28, wMid = 35, wBot = 46;
  const bell = [
    bx - wTop / 2 + tilt * 0.2, topY, bx - wMid / 2 + tilt * 0.5, topY + 15, bx - wBot / 2 + tilt, botY - 10, bx - wBot / 2 - 2 + tilt, botY - 2,
    bx - wBot / 2 + 3 + tilt, botY + 3, bx + wBot / 2 - 3 + tilt, botY + 3, bx + wBot / 2 + 2 + tilt, botY - 2, bx + wBot / 2 + tilt, botY - 10, bx + wMid / 2 + tilt * 0.5, topY + 15, bx + wTop / 2 + tilt * 0.2, topY,
  ];
  fb.polyO(bell, pal.b2, ink);
  // bell shading: left highlight, right shade
  fb.poly([bx - wTop / 2 + 3 + tilt * 0.2, topY + 2, bx - wMid / 2 + 5 + tilt * 0.5, topY + 15, bx - wBot / 2 + 7 + tilt, botY - 10, bx - wBot / 2 + 5 + tilt, botY, bx - wBot / 2 + 13 + tilt, botY, bx - wMid / 2 + 13 + tilt * 0.5, topY + 15, bx - wTop / 2 + 9 + tilt * 0.2, topY + 2], pal.b3);
  fb.poly([bx - wTop / 2 + 5 + tilt * 0.2, topY + 3, bx - wMid / 2 + 7 + tilt * 0.5, topY + 15, bx - wBot / 2 + 10 + tilt, botY - 11, bx - wBot / 2 + 8 + tilt, botY - 4, bx - wBot / 2 + 11 + tilt, botY - 4, bx - wMid / 2 + 9 + tilt * 0.5, topY + 15, bx - wTop / 2 + 7 + tilt * 0.2, topY + 3], pal.b4);
  fb.poly([bx + wTop / 2 - 8 + tilt * 0.2, topY + 2, bx + wMid / 2 - 9 + tilt * 0.5, topY + 15, bx + wBot / 2 - 10 + tilt, botY - 10, bx + wBot / 2 - 3 + tilt, botY - 2, bx + wBot / 2 - 2 + tilt, botY - 12, bx + wMid / 2 - 3 + tilt * 0.5, topY + 16, bx + wTop / 2 - 3 + tilt * 0.2, topY + 2], pal.b1);
  fb.poly([bx + wTop / 2 - 4 + tilt * 0.2, topY + 2, bx + wMid / 2 - 4 + tilt * 0.5, topY + 15, bx + wBot / 2 - 4 + tilt, botY - 10, bx + wBot / 2 - 2 + tilt, botY - 4, bx + wBot / 2 + 1 + tilt, botY - 5, bx + wMid / 2 + tilt * 0.5, topY + 15, bx + wTop / 2 + tilt * 0.2, topY + 2], pal.b0);
  // horizontal raised bands
  for (const [fy, th] of [[0.16, 2.6], [0.36, 1.8], [0.8, 2.8]]) {
    const yy = topY + (botY - topY) * fy;
    const hw = (wTop + (wMid - wTop) * Math.min(1, fy * 2.4)) * 0.5 + (fy > 0.4 ? (wBot - wMid) * 0.5 * ((fy - 0.4) / 0.6) : 0);
    const ox = tilt * fy;
    fb.thick(bx - hw + 2 + ox, yy, bx + hw - 2 + ox, yy, th, th, pal.b1);
    fb.thick(bx - hw + 4 + ox, yy - th * 0.4, bx + hw - 8 + ox, yy - th * 0.4, 1.1, 1.1, pal.b4, 220);
  }
  // vertical ribs
  for (const o of [-11, 0, 11]) {
    fb.thick(bx + o * 0.7 + tilt * 0.35, topY + 5, bx + o * 1.05 + tilt * 0.85, botY - 4, 2.0, 2.6, o === 0 ? pal.b3 : pal.b2, 235);
    fb.thick(bx + o * 0.7 - 0.8 + tilt * 0.35, topY + 6, bx + o * 1.05 - 1.0 + tilt * 0.85, botY - 5, 0.9, 0.9, o === 0 ? pal.b4 : pal.b3, 200);
  }
  // studs (bosses) rows on the lower panel
  for (const row of [0, 1]) {
    const fy = 0.52 + row * 0.14, yy = topY + (botY - topY) * fy, ox = tilt * fy;
    const hw = 13 + row * 2.2;
    for (let i = -2; i <= 2; i++) {
      const sx2 = bx + ox + i * (hw / 2.2), sy2 = yy + Math.abs(i) * (i % 2 ? 0.6 : 0.8);
      fb.diskO(sx2, sy2, 2.3, pal.b4, ink);
      fb.disk(sx2 - 0.7, sy2 - 0.8, 0.9, pal.bHi);
      fb.disk(sx2 + 0.7, sy2 + 0.9, 0.8, pal.b0, 220);
    }
  }
  // central crest: lotus / moon roundel
  const ey = topY + (botY - topY) * 0.44;
  fb.diskO(bx + tilt * 0.45, ey, 6.4, pal.b1, ink);
  fb.disk(bx + tilt * 0.45, ey, 4.8, pal.b3);
  fb.disk(bx + tilt * 0.45 + 1.4, ey - 1.0, 3.2, pal.b1);
  fb.disk(bx + tilt * 0.45 + 2.2, ey - 1.8, 2.4, pal.b3);
  fb.disk(bx + tilt * 0.45 - 1.6, ey - 2.0, 1.2, pal.bHi);
  // bottom lip + dark opening + clapper
  fb.ell(cx + tilt, botY + 1.4, wBot / 2 - 2, 5.2, pal.b1);
  fb.ell(cx + tilt, botY + 2.2, wBot / 2 - 4.6, 4.0, pal.b0);
  fb.ell(cx + tilt, botY + 2.8, wBot / 2 - 6.8, 3.0, pal.bellIn);
  // clapper hanging
  const swx = Math.sin(fi * 0.25 + p.bellA * 0.2) * 3 + p.sway * 0.8;
  fb.thick(cx + tilt + swx * 0.3, botY + 1, cx + tilt + swx, botY + 10, 2.2, 2.2, pal.rope1);
  fb.diskO(cx + tilt + swx, botY + 13, 4.2, pal.gold, ink);
  fb.disk(cx + tilt + swx - 1.2, botY + 11.8, 1.3, pal.goldHi);
  fb.thick(cx + tilt + swx, botY + 17, cx + tilt + swx + 1, botY + 24, 2.2, 3.0, pal.robe2);
  // cracks (glowing in phase 1 / break)
  if (cr > 0.02) {
    const ccol = cr > 0.5 || enr ? pal.ember1 : pal.b0;
    const glowC = enr ? pal.ember2 : P.white;
    const crackPts = [[bx - 6 + tilt * 0.7, topY + 26, bx - 1 + tilt * 0.75, topY + 32, bx - 5 + tilt * 0.8, topY + 37, bx + 2 + tilt * 0.86, topY + 43, bx - 2 + tilt * 0.9, botY - 8],
      [bx + 9 + tilt * 0.65, topY + 24, bx + 6 + tilt * 0.72, topY + 30, bx + 11 + tilt * 0.8, topY + 34, bx + 7 + tilt * 0.86, topY + 40]];
    for (let k = 0; k < crackPts.length; k++) {
      if (k === 1 && cr < 0.5) continue;
      const cp = crackPts[k];
      for (let i = 0; i < cp.length - 2; i += 2) {
        fb.thick(cp[i], cp[i + 1], cp[i + 2], cp[i + 3], 1.6, 1.4, ink);
        if (cr > 0.25) fb.thick(cp[i], cp[i + 1], cp[i + 2], cp[i + 3], 0.8, 0.7, ccol, 230);
      }
    }
    if (cr > 0.6 && enr) for (let i = 0; i < 4; i++) fb.disk(bx - 2 + tilt * 0.8 + i * 1.6, topY + 30 + i * 4 + ((fi + i) % 3), 1.0, glowC, 220);
  }
  // ember glow inside bell mouth
  if (enr || p.glow > 0.6) {
    const g = Math.min(1, (p.glow - 0.3) * 1.4);
    fb.ell(cx + tilt, botY + 3, wBot / 2 - 8, 2.4, pal.ember0, 140 * Math.max(0.3, cr));
    fb.ell(cx + tilt, botY + 3, wBot / 2 - 12, 1.5, pal.ember1, 170 * Math.max(0.3, cr));
  }
  // ---- shimenawa rope + shide + torso ----
  const hxShift = (p.hunch || 0) * 10;
  const hipY = -74 + cy * 0.9, chY = -94 + cy * 0.9 + p.lean * 0.3, shX = cx + hxShift, shY = -92 + cy * 0.9 + p.lean * 0.3;
  // rope across bell shoulders
  fb.limbO(bx - 19 + tilt * 0.2, topY + 1, bx + 19 + tilt * 0.2, topY + 1, 5.2, 5.2, pal.rope1, ink);
  for (let i = 0; i < 8; i++) { const rx2 = bx - 16 + i * 4.6 + tilt * 0.2; fb.thick(rx2, topY - 1.2, rx2 + 2.4, topY + 3.2, 1.1, 1.1, pal.rope0, 230); }
  for (let i = 0; i < 3; i++) {
    const sxp = bx - 11 + i * 11 + tilt * 0.25, syp = topY + 3;
    fb.polyO([sxp - 2, syp, sxp + 2, syp, sxp + 2.4, syp + 4, sxp + 5.2, syp + 5, sxp + 0.6, syp + 8.4, sxp + 3.4, syp + 10, sxp - 2.2, syp + 13.4, sxp - 2.2, syp + 8.6, sxp - 4.4, syp + 7.4, sxp - 0.6, syp + 5.4, sxp - 2.6, syp + 3.6], pal.shide, ink);
    fb.thick(sxp + 0.2, syp + 6, sxp + 1.6, syp + 9.4, 1.0, 1.0, pal.shide0, 230);
  }
  // torso: kimono bodice (leans forward with hunch)
  const body = [bx - 10, hipY + 2, bx - 12, hipY - 8, bx - 14 + hxShift * 0.35, shY + 2, bx - 8 + hxShift * 0.7, shY - 5, cx + p.lean * 0.4 + hxShift * 0.9, shY - 7, shX + 9, shY - 5, shX + 13, shY + 2, cx + 11, hipY - 8, cx + 10, hipY + 2, cx, hipY + 6];
  fb.polyO(body, pal.robe1, ink);
  // shade + highlights
  fb.poly([bx - 10, hipY + 2, bx - 12, hipY - 8, bx - 14 + hxShift * 0.35, shY + 2, bx - 8 + hxShift * 0.7, shY - 5, bx - 6 + hxShift * 0.4, shY + 2, bx - 6, hipY + 2], pal.robe0);
  fb.poly([shX + 5, shY - 4, shX + 11, shY + 2, cx + 9, hipY - 8, cx + 6, hipY - 4, shX + 6, shY + 2, shX + 2, shY - 2], pal.robe2);
  // white inner collar V
  fb.polyO([shX - 4, shY - 6, shX + 4, shY - 6, shX + 1, shY + 8, shX - 1, shY + 8], pal.collar1, ink);
  fb.thick(shX - 3.4, shY - 5, shX, shY + 5, 1.2, 1.1, pal.gold);
  fb.thick(shX + 3.4, shY - 5, shX, shY + 5, 1.2, 1.1, pal.gold);
  // obi sash: big gold + oxblood bow
  fb.polyO([cx - 11, hipY - 8, cx + 11, hipY - 8, cx + 10, hipY + 1, cx - 10, hipY + 1], pal.gold, ink);
  fb.rect(cx - 9, hipY - 7, cx + 9, hipY - 5.2, pal.goldHi);
  fb.rect(cx - 9.4, hipY - 2.6, cx + 9.4, hipY - 1.2, pal.gold0);
  fb.diskO(cx, hipY - 3.4, 3.2, pal.robe2, ink); fb.disk(cx - 0.9, hipY - 4.2, 1.2, pal.robeHi);
  // bow loops at the waist sides
  fb.polyO([cx - 3, hipY - 3, cx - 14, hipY - 9, cx - 16, hipY - 2, cx - 9, hipY + 2], pal.robe2, ink);
  fb.poly([cx - 4.4, hipY - 3.4, cx - 13, hipY - 8, cx - 14.4, hipY - 3.4, cx - 9, hipY - 0.8], pal.robeHi);
  fb.polyO([cx + 3, hipY - 3, cx + 14, hipY - 9, cx + 16, hipY - 2, cx + 9, hipY + 2], pal.robe1, ink);
  fb.poly([cx + 4.4, hipY - 3.4, cx + 13, hipY - 8, cx + 14.4, hipY - 3.4, cx + 9, hipY - 0.8], pal.robe2);
  // sash tails hanging
  for (const s of [-1, 1]) {
    const rp = new Float32Array(12), rw = [2.4, 2.8, 2.4, 1.8, 1.2, 0.7];
    huPts(cx + s * 7, hipY, cx + s * (11 + Math.sin(fi * 0.2 + s) * 1.5), hipY + 12, cx + s * (10 + Math.sin(fi * 0.2 + 1 + s) * 2.5) + p.sway * 0.6, hipY + 25, rw, rp, 0);
    huRibbon(fb, rp, rw, s < 0 ? pal.robe2 : pal.robe1, ink, pal.robe0, -1, pal.robeHi, 1, 0.1, 0.5);
  }
  // ---- arms with kimono sleeves ----
  for (const s of [-1, 1]) {
    const sx2 = shX + s * 12, sy2 = shY + 1;
    const hx2 = sx2 + (s < 0 ? p.armLx : p.armRx), hy2 = sy2 + (s < 0 ? p.armLy : p.armRy);
    drawWidArm(fb, sx2, sy2, hx2, hy2, s, pal, ink, fi);
  }
  // ---- head + hair ----
  const hx = shX + p.lean * 0.5 + p.headX, hy = shY - 15 + p.headY;
  widHead(fb, p, hx, hy, pal, ink, fi, enr);
  // ---- floating bells (front) ----
  if (fanOn) {
    for (let bi = 0; bi < 3; bi++) {
      const bp = bellPos(bi);
      fb.line(cx + 4, -86 + cy * 0.7, bp[0], bp[1], pal.rope1, 165);
    }
    for (let bi = 0; bi < 3; bi++) {
      const bp = bellPos(bi);
      widFloatingBell(fb, bp[0], bp[1], 6.2 + (bi === 1 ? 1.4 : 0), orbitA + bi, pal, ink);
    }
  } else {
    for (const bi of [1, 0, 2]) {
      const a = orbitA + (p.orbA || 0) + bi * 2.094;
      if (Math.sin(a) >= 0.2) { const bp = bellPos(bi); widFloatingBell(fb, bp[0], bp[1], 5.6 + (bi === 1 ? 1.2 : 0), a, pal, ink); }
    }
  }
  // ---- attack fx: slash ribbon arcs (front) ----
  if (p.sfx === 1) {
    const ox = cx + 22, oy = -52 + cy, R = 38 + p.sfxR * 12, a0 = -1.7, a1 = -1.7 + 2.5 * Math.min(1, p.sfxR + 0.2);
    fb.crescent(ox, oy, R + 6, R - 8, a0, a1, pal.slashCore, pal.slashMid, pal.slashOut);
    fb.crescent(ox - 8, oy + 4, R - 4, R - 13, a0 + 0.3, a1 - 0.2, pal.slashCore, pal.tip, pal.slashOut);
  }
  if (p.sfx === 3) {
    const ox = cx + p.x * 0.2, oy = -52 + cy;
    for (let i = 0; i < 3; i++) fb.crescent(ox + 12, oy, 34 + i * 7, 26 + i * 7, -0.9 + i * 0.12, 0.9 - i * 0.12, P.white, pal.slashMid, pal.slashOut);
  }
  if (p.sfx === 4) {
    // barrage flare at hands
    const hxr = shX + 12 + p.armRx, hyr = shY + 1 + p.armRy;
    fb.glint(hxr + 3, hyr - 1, 5 + p.sfxR * 4, pal.goldHi, pal.ember1);
    fb.glint(cx - 4, shY + 2 + p.armLy, 4 + p.sfxR * 3, pal.goldHi, pal.ember1);
    fb.disk(hxr + 2, hyr, 4 + p.sfxR * 2, pal.ember1, 170);
  }
  // drifting embers
  if (p.glow > 0.3) {
    const n = enr ? 8 : 5, g = Math.min(1, p.glow);
    for (let i = 0; i < n; i++) {
      const a = fi * 0.12 + i * (6.283 / n), rr = 36 + (i % 3) * 9;
      const px = cx + Math.cos(a) * rr, py = -60 + cy + Math.sin(a) * rr * 0.62 - g * 4;
      fb.disk(px, py, 1.3 + (i % 2) * 0.7, i % 2 ? pal.ember1 : pal.mote, 200);
      fb.disk(px, py, 2.8 + g * 1.2, i % 2 ? pal.ember0 : pal.mote, 45);
    }
  }
  if (p.stars > 0.5) ykStars(fb, hx, hy - 27, 4, p.clock, pal.gold, P.white);
  if (p.dissolve > 0) {
    fb.erode(p.dissolve, 61);
    for (let i = 0; i < 16; i++) {
      const a = i * 0.48 + 0.2, rad = 16 + p.dissolve * 34 + (i % 3) * 6;
      const px = cx + Math.cos(a) * rad, py = -56 + cy + Math.sin(a) * rad * 0.85 - p.dissolve * 14;
      if (i % 3 === 0) { fb.disk(px, py, 2.2, pal.ember1, 235); fb.disk(px, py, 3.8, pal.ember0, 60); }
      else if (i % 3 === 1) fb.poly([px - 3, py - 2, px + 3, py - 3, px + 4, py + 2, px - 2, py + 3], pal.shide, 235);
      else fb.poly([px, py - 3, px + 3, py, px, py + 3, px - 3, py], pal.b3, 235);
    }
  }
}

function drawWidArm(fb, sx, sy, hx, hy, side, pal, ink, fi) {
  const dx = hx - sx, dy = hy - sy, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
  // hanging furisode sleeve pouch
  const drop = 13.5;
  const pouch = [
    sx - nx * 3.2, sy - ny * 3.2, (sx + hx) / 2 - nx * 5.2 - 1, (sy + hy) / 2 - ny * 5.2 + 4,
    hx - nx * 6.2 - ux * 1, hy - ny * 6.2 - uy * 1 + drop, hx - nx * 1 - ux * 5, hy - ny * 1 - uy * 5 + drop * 0.7,
    hx + nx * 3.4 - ux * 3, hy + ny * 3.4 - uy * 3 + 2, (sx + hx) / 2 + nx * 3.6, (sy + hy) / 2 + ny * 3.6 + 1, sx + nx * 3, sy + ny * 3,
  ];
  fb.polyO(pouch, pal.robe1, ink);
  fb.poly([sx - nx * 3, sy - ny * 3, (sx + hx) / 2 - nx * 5, (sy + hy) / 2 - ny * 5 + 4, hx - nx * 5.6 - ux * 1, hy - ny * 5.6 - uy + drop - 1, hx - nx * 3.2 - ux * 2, hy - ny * 3.2 - uy * 2 + drop * 0.7, (sx + hx) / 2 - nx * 1.6, (sy + hy) / 2 - ny * 1.6 + 2], pal.robe0);
  fb.thick(hx - nx * 5.6 - ux * 1.4, hy - ny * 5.6 - uy * 1.4 + drop - 2.2, hx - nx * 2.2 - ux * 4.4, hy - ny * 2.2 - uy * 4.4 + drop * 0.72, 1.8, 1.8, pal.gold);
  fb.thick((sx + hx) / 2 - nx * 4.2, (sy + hy) / 2 - ny * 4.2 + 5, hx - nx * 5.0 - ux * 1.2, hy - ny * 5.0 - uy * 1.2 + drop - 4.4, 1.4, 1.4, pal.robe2);
  // sleeve tube
  fb.limbO(sx, sy, hx, hy, 6.4, 8.8, pal.robe2, ink);
  fb.thick(sx + nx * 1.8, sy + ny * 1.8, hx + nx * 2.4, hy + ny * 2.4, 1.5, 1.5, pal.robeHi, 220);
  // gold cuff
  fb.thick(hx - nx * 3.4 - ux * 1.6, hy - ny * 3.4 - uy * 1.6, hx + nx * 3.4 - ux * 1.6, hy + ny * 3.4 - uy * 1.6, 2.0, 2.0, pal.gold);
  // white inner cuff + pale hand
  fb.thick(hx - nx * 2.6 - ux * 0.2, hy - ny * 2.6 - uy * 0.2, hx + nx * 2.6 - ux * 0.2, hy + ny * 2.6 - uy * 0.2, 1.8, 1.8, pal.collar1);
  fb.diskO(hx, hy, 2.9, pal.mask0, ink);
  fb.disk(hx - 0.7, hy - 0.8, 1.3, pal.mask1);
}

function widHead(fb, p, hx, hy, pal, ink, fi, enr) {
  const sway = Math.sin(fi * 0.16) * 1.6 + p.sway * 0.5;
  // long back hair (two great streams down either side)
  for (const s of [-1, 1]) {
    const hp = new Float32Array(24), hw = [5.4, 5.8, 5.2, 4.4, 3.4, 2.2, 1.2];
    huPts(hx + s * 5, hy - 2, hx + s * (15 + sway * 0.5), hy + 14, hx + s * (17 + sway + Math.sin(fi * 0.14 + s)) , hy + 44, hw, hp, 0);
    huRibbon(fb, hp, hw, s < 0 ? pal.hair1 : pal.hair0, ink, s < 0 ? pal.hair0 : '#0a0a24', -1, s < 0 ? pal.hair2 : pal.hair1, 1, 0.05, 0.45);
    // gold hair binding rings
    const bx2 = hx + s * 15.5, by2 = hy + 15;
    fb.thick(bx2 - 4.6, by2 - 1, bx2 + 4.6, by2 + 1, 2.0, 2.0, pal.gold);
    fb.thick(bx2 - 4.0, by2 - 1.8, bx2 + 2.0, by2 - 0.6, 0.9, 0.9, pal.goldHi);
  }
  // back hair mass
  fb.ellO(hx, hy - 2, 10.4, 9.8, pal.hair1, ink);
  fb.ell(hx - 2.6, hy + 2.6, 6.8, 6.0, pal.hair0);
  // neck
  fb.polyO([hx - 2.4, hy + 5, hx + 2.4, hy + 5, hx + 2.8, hy + 11, hx - 2.8, hy + 11], pal.mask0, ink);
  // face mask (pale)
  fb.ellO(hx, hy + 1.0, 7.2, 7.6, pal.mask1, ink);
  fb.ell(hx - 2.0, hy + 5.0, 4.6, 3.2, pal.mask0);
  fb.ell(hx, hy + 4.4, 4.6, 2.4, pal.mask1);
  fb.ell(hx + 0.6, hy - 1.6, 4.6, 2.8, pal.mask2);
  // forehead mark (gold crescent + red dot)
  fb.diskO(hx, hy - 3.8, 1.7, enr ? pal.ember1 : pal.mark, ink);
  fb.disk(hx - 0.8, hy - 4.2, 0.9, P.white);
  // lips (small red)
  fb.polyO([hx - 1.8, hy + 5.0, hx, hy + 4.4, hx + 1.8, hy + 5.0, hx, hy + 6.4], pal.lip, ink);
  // eyes
  if (p.blink > 0.5) {
    for (const s of [-1, 1]) fb.thick(hx + s * 3.4 - 2.2, hy - 0.2, hx + s * 3.4 + 2.2, hy - 0.2, 1.4, 1.4, ink);
  } else {
    for (const s of [-1, 1]) {
      const ex = hx + s * 3.6, ey = hy - 0.4, op = p.jaw > 0.5 ? 1.35 : p.jaw > 0.2 ? 1.15 : 1;
      fb.disk(ex, ey, 3.8 + p.glow * 1.2, pal.eye, 45);
      fb.polyO([ex - 2.6, ey + 0.2, ex, ey - 2.4 * op, ex + 2.6, ey + 0.2, ex + 1.4, ey + 1.8 * op, ex - 1.4, ey + 1.8 * op], pal.eye, ink);
      fb.thick(ex, ey - 1.5 * op, ex, ey + 1.4 * op, 1.3, 1.3, pal.pupil);
      fb.disk(ex - 0.8, ey - 0.6, 0.8, P.white);
      // lash
      fb.thick(ex - 2.8, ey - 2.0 * op, ex + 2.8, ey - 2.2 * op, 1.4, 1.3, ink);
    }
  }
  // spider eyes: two small extra brow dots
  for (const s of [-1, 1]) { fb.diskO(hx + s * 5.2, hy - 3.6, 1.1, enr ? pal.ember1 : pal.eye, ink); fb.disk(hx + s * 5.2, hy - 3.6, 0.5, ink); }
  // brows thin
  fb.thick(hx - 6.2, hy - 3.4, hx - 1.4, hy - 4.0, 1.0, 1.0, pal.hair0);
  fb.thick(hx + 1.4, hy - 4.0, hx + 6.2, hy - 3.4, 1.0, 1.0, pal.hair0);
  if (p.jaw > 0.15) { fb.ell(hx, hy + 5.6, 1.8, 1.0 + p.jaw * 1.2, '#3a0c1c'); }
  // hime-cut bangs
  const bangs = [hx - 7.6, hy - 0.4, hx - 7.8, hy - 5.0, hx - 4.4, hy - 8.6, hx + 4.4, hy - 8.6, hx + 7.8, hy - 5.0, hx + 7.6, hy - 0.4, hx + 5.6, hy - 1.6, hx + 4.4, hy - 3.6, hx + 2.6, hy - 1.8, hx + 0.6, hy - 4.4, hx - 1.2, hy - 1.8, hx - 3.2, hy - 3.6, hx - 5.0, hy - 1.4];
  fb.polyO(bangs, pal.hair2, ink);
  fb.poly([hx - 1.2, hy - 4.8, hx + 0.6, hy - 1.8, hx + 1.2, hy - 5.0, hx + 0.2, hy - 7.6], pal.hair1);
  fb.poly([hx + 2.6, hy - 1.8, hx + 4.4, hy - 3.6, hx + 4.8, hy - 5.4, hx + 3.4, hy - 2.8], pal.hair0);
  fb.thick(hx - 4.6, hy - 6.4, hx - 1.8, hy - 7.4, 1.4, 1.6, pal.hairHi);
  fb.thick(hx + 2.0, hy - 7.4, hx + 4.6, hy - 6.2, 1.4, 1.6, pal.hairHi);
  // side locks (straight hime locks with gold rings)
  for (const s of [-1, 1]) {
    const lk = new Float32Array(15), lw = [1.8, 2.2, 2.1, 1.8, 1.3, 0.9];
    huPts(hx + s * 7.2, hy - 1.6, hx + s * 8.6, hy + 8, hx + s * 7.8 + sway * 0.4, hy + 19, lw, lk, 0);
    huRibbon(fb, lk, lw, pal.hair2, ink, pal.hair0, s, pal.hairHi, s, 0, 0.4);
    fb.thick(hx + s * 7.6, hy + 12.6, hx + s * 9.0, hy + 12.8, 1.8, 1.8, pal.gold);
  }
  // crown: kanzashi hairpin with bells + torii crest
  fb.limbO(hx - 9.4, hy - 8.2, hx + 9.4, hy - 9.6, 2.4, 2.4, pal.gold, ink);
  fb.thick(hx - 7.4, hy - 9.0, hx + 6.4, hy - 10.0, 0.9, 0.9, pal.goldHi);
  for (const s of [-1, 0, 1]) {
    const bx2 = hx + s * 7.4, by2 = hy - 8.4 + (s > 0 ? 0.5 : 0) - (s === 0 ? 1.8 : 0);
    fb.diskO(bx2, by2, s === 0 ? 3.0 : 2.4, enr ? pal.ember1 : pal.robe2, ink);
    fb.disk(bx2 - 0.8, by2 - 0.9, s === 0 ? 1.1 : 0.8, pal.goldHi);
    fb.thick(bx2 - 0.6, by2 + (s === 0 ? 3.0 : 2.4), bx2 - 0.8 + s * 0.6, by2 + (s === 0 ? 8.0 : 6.2), 1.3, 1.7, pal.gold);
  }
  // dangling bell tassels
  fb.diskO(hx - 10.6, hy - 4.0, 2.0, pal.gold, ink); fb.disk(hx - 11.2, hy - 4.6, 0.7, pal.goldHi);
  fb.diskO(hx + 10.6, hy - 4.6, 2.0, pal.gold, ink); fb.disk(hx + 10.0, hy - 5.2, 0.7, pal.goldHi);
  // hannya horns (small) to mark her as a maiden-demon
  for (const s of [-1, 1]) {
    fb.polyO([hx + s * 5.2, hy - 7.4, hx + s * 8.2, hy - 14.6, hx + s * 9.4, hy - 7.8], pal.mask1, ink);
    fb.poly([hx + s * 6.2, hy - 7.8, hx + s * 8.2, hy - 12.6, hx + s * 8.6, hy - 8.0], pal.mask2);
  }
}

ACTORS.bell_widow = {
  cw: 260, ch: 236, ox: 130, oy: 190, bossStates: true,
  base: WID_BASE,
  clips: compileActor({ base: WID_BASE, clips: WID_CLIPS }),
  draw(fb, p, pose, view, face) { drawWidow(fb, p, view, pose); },
  variantKey(pose) { return ((pose.enraged || pose.phase) ? 1 : 0) + '' + (pose.moveId | 0); },
  pickClip(clipName, pose) {
    const m = pose.moveId | 0;
    if (clipName === 'tell') { if (m === 1) return ACTORS.bell_widow.clips.tell_1; if (m === 4) return ACTORS.bell_widow.clips.tell_4; if (m === 2) return ACTORS.bell_widow.clips.tell_2; if (m === 3) return ACTORS.bell_widow.clips.tell_3; return null; }
    if (clipName === 'strike') { if (m === 1) return ACTORS.bell_widow.clips.strike_1; if (m === 2) return ACTORS.bell_widow.clips.strike_2; if (m === 3) return ACTORS.bell_widow.clips.strike_3; if (m === 4) return ACTORS.bell_widow.clips.strike_4; return null; }
    return null;
  },
};


// ---- 31-ink_crane.js ----
// ===========================================================================
// BOSS 2 — INK CRANE (great origami/ink crane, ~150px wingspan, floats)
// ===========================================================================
const CRA_PAL = {
  p0: '#8fa8c4', p1: '#dfe8f2', p2: '#fbf9f2', p3: '#ffffff',
  s0: '#2e4a66', s1: '#49708f', s2: '#6992b0', s3: '#b4d3e6',
  j0: '#17604e', j1: '#2f9a78', j2: '#4bbd8c', j3: '#7fe0b8', j4: '#d6ffe9',
  ink0: '#0c1022', ink1: '#1c2440', ink2: '#33436c', ink3: '#6c8cc4',
  crown: '#d63a3f', crownHi: '#ff7a6a', beak0: '#9a6420', beak1: '#e0a23a', beak2: '#ffe08a', leg0: '#1a2038', leg1: '#49708f',
  eye: '#ffd45a', eyeCore: '#fff8e0', pupil: '#14101c',
  slashCore: '#ffffff', slashMid: '#7fe0b8', slashOut: '#4bbd8c',
  mote: '#7fe0b8', moteCore: '#ffffff', ink: '#141024', gold: '#f6c453', goldHi: '#ffe9a8',
};
const CRA_PAL_R = Object.assign({}, CRA_PAL, {
  // Phase 2 "ember dawn": crimson body/ink, warm paper panels, jade breast,
  // gold beak + talons, red-orange eye, smoldering ember accents.
  p0: '#6a2a2e', p1: '#a83a34', p2: '#ffe0c4', p3: '#fff6e0',
  s0: '#3a0c16', s1: '#6e1a22', s2: '#b02a2a', s3: '#ff9a62',
  j0: '#0e5a4a', j1: '#1f9a78', j2: '#3ad0a0', j3: '#7ff0c0', j4: '#e6fff4',
  ink0: '#1a0812', ink1: '#3a0e1c', ink2: '#6e1c26', ink3: '#ff8a4a',
  crown: '#ff3a2a', crownHi: '#ffc0a6', beak0: '#8a5a1e', beak1: '#f6c453', beak2: '#ffe9a8',
  leg0: '#8a5a1e', leg1: '#f6c453',
  eye: '#ff5a2a', eyeCore: '#fff2cc', pupil: '#2a080c',
  slashCore: '#ffffff', slashMid: '#ffd27a', slashOut: '#ff7a3a',
  mote: '#ffb04a', moteCore: '#fff2cc', gold: '#f6c453', goldHi: '#ffe9a8',
  ember0: '#ff5a2a', ember1: '#ffa53a', ember2: '#ffe9a8',
  rim: '#ffb07a',
});

const CRA_BASE = {
  x: 0, float: 0, bob: 0, tilt: 0, wingS: 0.72, wingF: 0.05, wingS2: 1, neckC: 0.1, neckF: 0, jaw: 0,
  legA: 0.6, glow: 0.1, swirl: 0, sfx: 0, sfxR: 0, spin: 0, stars: 0, clock: 0, dissolve: 0, blink: 0, headX: 0, headY: 0, glintF: 0,
};

const CRA_CLIPS = {
  intro: {
    dur: 1.0,
    keys: [
      K(0, { x: 0, float: -46, tilt: -0.2, wingS: 1.1, wingF: 0.9, neckC: 0, neckF: 0.2, jaw: 0.3, swirl: 1, sfx: 0, sfxR: 0, glow: 0.4, stars: 0, clock: 0, dissolve: 0, legA: 0.3 }),
      K(16, { float: -16, tilt: -0.05, wingS: 1.05, wingF: -0.3, swirl: 0.6, neckC: 0.1, jaw: 0.2 }, 'out'),
      K(30, { float: 5, tilt: 0.1, wingS: 0.98, wingF: -0.8, swirl: 0.25, neckC: 0.2, glow: 0.5, legA: 0.5 }, 'out'),
      K(42, { float: -2, tilt: -0.02, wingS: 0.86, wingF: 0.35, swirl: 0.1, neckC: 0.1, jaw: 0.1 }, 'io'),
      K(54, { float: 1, tilt: 0, wingS: 0.76, wingF: 0, swirl: 0, glow: 0.2, neckC: 0.1, legA: 0.6 }, 'io'),
      K(60, { float: 0, tilt: 0, wingS: 0.72, wingF: 0.05, neckC: 0.1, neckF: 0, jaw: 0, glow: 0.1 }),
    ],
  },
  idle: {
    loop: true, cycle: 2.4, fps: 12,
    keys: [
      K(0.0, { float: 0, bob: 1.2, tilt: 0, wingS: 0.72, wingF: 0.12, neckC: 0.1, neckF: 0, jaw: 0, glow: 0.1, swirl: 0, sfx: 0, sfxR: 0, stars: 0, clock: 0, dissolve: 0, spin: 0 }),
      K(0.25, { float: -2.2, bob: 1.8, tilt: -0.03, wingS: 0.82, wingF: -0.18, neckC: 0.22, glow: 0.22 }, 'io'),
      K(0.5, { float: -1, bob: 1.2, tilt: 0.02, wingS: 0.76, wingF: 0.2, neckC: 0.08, glow: 0.12 }, 'io'),
      K(0.75, { float: -2.6, bob: 1.8, tilt: 0.03, wingS: 0.84, wingF: -0.22, neckC: 0.2, glow: 0.26 }, 'io'),
      K(1.0, { float: 0, bob: 1.2, tilt: 0, wingS: 0.72, wingF: 0.12, neckC: 0.1, glow: 0.1 }, 'io'),
    ],
  },
  // ---- TELL default (DIVE): hovers high with wings folded tight, beak pitched down ----
  tell: {
    dur: 0.72,
    keys: [
      K(0, { x: 0, float: 0, tilt: 0, wingS: 0.72, wingF: 0.1, neckC: 0.1, neckF: 0, jaw: 0, legA: 0.6, glow: 0.15, swirl: 0, sfx: 0, sfxR: 0, spin: 0, stars: 0, clock: 0, dissolve: 0, glintF: 0 }),
      K(14, { float: -10, tilt: 0.30, wingS: 0.52, wingF: -0.35, neckC: 0.22, neckF: 0.48, jaw: 0.3, legA: 0.9, glow: 0.5, swirl: 0.25 }, 'out'),
      K(26, { float: -18, tilt: 0.55, wingS: 0.30, wingF: -0.62, neckC: 0.35, neckF: 0.78, jaw: 0.55, legA: 1, glow: 1, swirl: 0.4 }, 'out'),
      K(38, { float: -19.5, tilt: 0.60, wingS: 0.26, wingF: -0.68, neckC: 0.38, neckF: 0.85, jaw: 0.65, legA: 1, glow: 1, swirl: 0.45 }, 'out'),
      K(44, { float: -19, tilt: 0.58, wingS: 0.28, wingF: -0.64, neckC: 0.36, neckF: 0.82, jaw: 0.65, legA: 1, glow: 1, swirl: 0.45 }),
    ],
  },
  strike: {
    dur: 0.16,
    keys: [
      K(0, { x: 0, float: -18, tilt: 0.58, wingS: 0.28, wingF: -0.65, neckC: 0.36, neckF: 0.82, jaw: 0.6, legA: 1, glow: 0.9, sfx: 0, sfxR: 0, swirl: 0.3, spin: 0 }),
      K(2, { x: 14, float: 14, tilt: 0.72, wingS: 0.55, wingF: -0.95, neckC: 0.25, neckF: 1.0, jaw: 0.9, sfx: 2, sfxR: 0.5, glow: 0.8, swirl: 0, legA: 1 }, 'lin'),
      K(4, { x: 26, float: 23, tilt: 0.78, wingS: 0.45, wingF: -0.85, neckC: 0.2, neckF: 1.04, jaw: 1.05, sfx: 2, sfxR: 1, glow: 0.5, legA: 1 }, 'lin'),
      K(7, { x: 28, float: 17, tilt: 0.45, wingS: 0.65, wingF: 0.2, neckC: 0.2, neckF: 0.8, jaw: 0.6, sfx: 2, sfxR: 1.2, glow: 0.3 }),
      K(10, { x: 26, float: 8, tilt: 0.14, wingS: 0.78, wingF: 0.1, neckC: 0.1, neckF: 0.3, jaw: 0.2, sfx: 0, sfxR: 0, glow: 0.15 }),
    ],
  },
  // ---- tell_1 (WING_WAVES): banks back, wings raised wide and high ----
  tell_1: {
    dur: 0.62,
    keys: [
      K(0, { x: 0, float: 0, tilt: 0, wingS: 0.72, wingF: 0.1, neckC: 0.1, neckF: 0, jaw: 0, legA: 0.6, glow: 0.15, swirl: 0, sfx: 0, sfxR: 0, spin: 0, stars: 0, clock: 0, dissolve: 0, glintF: 0 }),
      K(14, { x: -4, float: -6, tilt: -0.12, wingS: 1.3, wingF: 0.9, neckC: 0.05, neckF: 0.15, jaw: 0.25, glow: 0.6, swirl: 0.25, legA: 0.85 }, 'out'),
      K(28, { x: -6, float: -10, tilt: -0.22, wingS: 1.62, wingF: 1.2, neckC: -0.05, neckF: 0.2, jaw: 0.45, glow: 1, swirl: 0.4, legA: 0.95 }, 'out'),
      K(37, { x: -6.4, float: -10.5, tilt: -0.24, wingS: 1.66, wingF: 1.24, neckC: -0.05, neckF: 0.22, jaw: 0.5, glow: 1, swirl: 0.45, legA: 0.95 }),
    ],
  },
  strike_1: {
    dur: 0.24,
    keys: [
      K(0, { x: 0, float: -10, tilt: -0.22, wingS: 1.62, wingF: 1.22, neckC: -0.05, neckF: 0.2, jaw: 0.4, legA: 0.95, glow: 0.9, sfx: 0, sfxR: 0, swirl: 0.3, spin: 0 }),
      K(2, { x: 6, float: -2, tilt: 0.15, wingS: 1.15, wingF: -1.25, neckC: 0.1, neckF: 0.4, jaw: 0.6, sfx: 1, sfxR: 0.45, glow: 1, swirl: 0.1, legA: 0.9 }, 'lin'),
      K(5, { x: 8, float: 0, tilt: -0.06, wingS: 1.35, wingF: -0.2, neckC: 0.1, neckF: 0.4, jaw: 0.5, sfx: 1, sfxR: 1, glow: 0.8, legA: 0.9 }, 'lin'),
      K(9, { x: 8, float: 0, tilt: 0.02, wingS: 1.38, wingF: 0.5, neckC: 0.1, neckF: 0.3, jaw: 0.3, sfx: 1, sfxR: 1.25, glow: 0.6 }, 'lin'),
      K(14, { x: 4, float: 0, tilt: 0, wingS: 0.8, wingF: 0, neckC: 0.1, neckF: 0.1, jaw: 0.15, sfx: 0, sfxR: 0, glow: 0.2 }),
    ],
  },
  strike_4: {
    dur: 0.3,
    keys: [
      K(0, { x: 0, float: -14, tilt: 0, wingS: 1.52, wingF: 0.36, neckC: -0.15, neckF: 0.16, jaw: 0.5, legA: 0.92, glow: 0.9, sfx: 0, sfxR: 0, swirl: 0.5, spin: 6.6 }),
      K(2, { x: 5, float: -2, tilt: -0.15, wingS: 1.2, wingF: -1.1, neckC: 0.1, neckF: 0.4, jaw: 0.6, sfx: 1, sfxR: 0.35, glow: 1, legA: 0.9, spin: 7.0 }, 'lin'),
      K(5, { x: 7, float: 0, tilt: -0.05, wingS: 1.5, wingF: 0.7, neckC: 0.1, neckF: 0.4, jaw: 0.5, sfx: 1, sfxR: 0.75, glow: 0.9, spin: 7.8 }, 'lin'),
      K(8, { x: 8, float: 0, tilt: -0.12, wingS: 1.2, wingF: -1.05, neckC: 0.1, neckF: 0.4, jaw: 0.5, sfx: 1, sfxR: 1.0, glow: 0.8, spin: 8.6 }, 'lin'),
      K(11, { x: 8, float: 0, tilt: -0.02, wingS: 1.48, wingF: 0.6, neckC: 0.1, neckF: 0.35, jaw: 0.4, sfx: 1, sfxR: 1.25, glow: 0.6, spin: 9.4 }, 'lin'),
      K(15, { x: 8, float: 0, tilt: -0.08, wingS: 1.22, wingF: -0.7, neckC: 0.1, neckF: 0.3, jaw: 0.3, sfx: 1, sfxR: 1.45, glow: 0.4, spin: 10.2 }, 'lin'),
      K(18, { x: 5, float: 0, tilt: 0, wingS: 0.82, wingF: 0, neckC: 0.1, neckF: 0.1, jaw: 0.15, sfx: 0, sfxR: 0, glow: 0.2, spin: 0 }),
    ],
  },
  // ---- tell_2 (FEATHER_RAIN): wings straight up, feathers bristling and glinting ----
  tell_2: {
    dur: 0.66,
    keys: [
      K(0, { x: 0, float: 0, tilt: 0, wingS: 0.72, wingF: 0.1, neckC: 0.1, neckF: 0, jaw: 0, legA: 0.6, glow: 0.15, swirl: 0, sfx: 0, sfxR: 0, spin: 0, stars: 0, clock: 0, dissolve: 0, glintF: 0 }),
      K(16, { float: -8, tilt: -0.15, wingS: 1.25, wingF: 1.0, neckC: -0.15, neckF: 0.1, jaw: 0.3, glow: 0.8, swirl: 0.3, legA: 0.7, glintF: 0.5 }, 'out'),
      K(30, { float: -13, tilt: -0.25, wingS: 1.48, wingF: 1.4, neckC: -0.25, neckF: 0.12, jaw: 0.55, glow: 1, swirl: 0.45, legA: 0.75, glintF: 1 }, 'out'),
      K(38, { float: -13.6, tilt: -0.27, wingS: 1.52, wingF: 1.45, neckC: -0.27, neckF: 0.12, jaw: 0.6, glow: 1, swirl: 0.5, legA: 0.75, glintF: 1 }),
      K(42, { float: -13.2, tilt: -0.25, wingS: 1.5, wingF: 1.42, neckC: -0.25, neckF: 0.12, jaw: 0.6, glow: 1, swirl: 0.5, glintF: 0.75 }),
    ],
  },
  strike_2: {
    dur: 0.2,
    keys: [
      K(0, { x: 0, float: -12, tilt: -0.2, wingS: 1.3, wingF: 0.9, neckC: -0.2, neckF: 0.15, jaw: 0.5, legA: 0.7, glow: 1, sfx: 0, sfxR: 0, swirl: 0.4, spin: 0, glintF: 1 }),
      K(2, { x: 3, float: -2, tilt: 0.15, wingS: 1.0, wingF: -1.15, neckC: 0.1, neckF: 0.3, jaw: 0.7, sfx: 3, sfxR: 0.4, glow: 1, swirl: 0.1, legA: 0.9, glintF: 0 }, 'lin'),
      K(5, { x: 3, float: 0, tilt: 0.1, wingS: 1.02, wingF: -0.7, neckC: 0.1, neckF: 0.3, jaw: 0.5, sfx: 3, sfxR: 1, glow: 0.7, legA: 0.9, glintF: 0 }, 'lin'),
      K(9, { x: 2, float: 0, tilt: 0, wingS: 0.9, wingF: -0.2, neckC: 0.1, neckF: 0.2, jaw: 0.3, sfx: 3, sfxR: 1, glow: 0.4, glintF: 0 }, 'lin'),
      K(12, { x: 0, float: 0, tilt: 0, wingS: 0.78, wingF: 0, neckC: 0.1, neckF: 0.05, jaw: 0.15, sfx: 0, sfxR: 0, glow: 0.2, glintF: 0 }),
    ],
  },
  // ---- tell_3 (SWEEP): skims low to the ground, wings folded back like blades ----
  tell_3: {
    dur: 0.6,
    keys: [
      K(0, { x: 0, float: 0, tilt: 0, wingS: 0.72, wingF: 0.1, neckC: 0.1, neckF: 0, jaw: 0, legA: 0.6, glow: 0.15, swirl: 0, sfx: 0, sfxR: 0, spin: 0, stars: 0, clock: 0, dissolve: 0, glintF: 0 }),
      K(14, { x: -9, float: 6, tilt: 0.22, wingS: 0.58, wingF: -1.05, neckC: 0.05, neckF: 0.6, jaw: 0.3, glow: 0.7, swirl: 0.3, legA: 1 }, 'out'),
      K(28, { x: -14, float: 10, tilt: 0.32, wingS: 0.46, wingF: -1.35, neckC: 0.05, neckF: 0.8, jaw: 0.55, glow: 0.95, swirl: 0.45, legA: 1 }, 'out'),
      K(36, { x: -15, float: 10.6, tilt: 0.34, wingS: 0.42, wingF: -1.42, neckC: 0.05, neckF: 0.84, jaw: 0.65, glow: 1, swirl: 0.5, legA: 1 }),
    ],
  },
  strike_3: {
    dur: 0.3,
    keys: [
      K(0, { x: -14, float: 10, tilt: 0.32, wingS: 0.46, wingF: -1.35, neckC: 0.05, neckF: 0.8, jaw: 0.5, legA: 1, glow: 0.95, sfx: 0, sfxR: 0, swirl: 0.4, spin: 0 }),
      K(3, { x: 12, float: 9, tilt: 0.34, wingS: 0.38, wingF: -1.5, neckC: 0.05, neckF: 0.95, jaw: 0.8, sfx: 4, sfxR: 0.4, glow: 1, swirl: 0.2 }, 'lin'),
      K(8, { x: 30, float: 7, tilt: 0.25, wingS: 0.32, wingF: -1.3, neckC: 0.05, neckF: 1.0, jaw: 0.8, sfx: 4, sfxR: 1, glow: 0.8 }, 'lin'),
      K(11, { x: 38, float: 5, tilt: 0.2, wingS: 0.34, wingF: -0.8, neckC: 0.1, neckF: 0.9, jaw: 0.6, sfx: 4, sfxR: 1.15, glow: 0.6 }, 'lin'),
      K(15, { x: 40, float: 3, tilt: 0.08, wingS: 0.6, wingF: 0.1, neckC: 0.1, neckF: 0.5, jaw: 0.3, sfx: 0, sfxR: 0, glow: 0.3 }, 'lin'),
      K(18, { x: 40, float: 1, tilt: 0, wingS: 0.74, wingF: 0.05, neckC: 0.1, neckF: 0.2, jaw: 0.15, glow: 0.2 }),
    ],
  },
  // ---- tell_4 (STORM): rises and spins, wings half-open, vortex feathers whirling ----
  tell_4: {
    dur: 0.55,
    keys: [
      K(0, { x: 0, float: 0, tilt: 0, wingS: 0.72, wingF: 0.1, neckC: 0.1, neckF: 0, jaw: 0, legA: 0.6, glow: 0.15, swirl: 0, sfx: 0, sfxR: 0, spin: 0, stars: 0, clock: 0, dissolve: 0, glintF: 0 }),
      K(10, { float: -8, tilt: -0.05, wingS: 1.2, wingF: 0.5, neckC: -0.1, neckF: 0.1, jaw: 0.3, glow: 0.7, swirl: 0.4, spin: 1.8, legA: 0.8 }, 'out'),
      K(22, { float: -14, tilt: 0.0, wingS: 1.5, wingF: 0.35, neckC: -0.15, neckF: 0.15, jaw: 0.5, glow: 1, swirl: 0.6, spin: 4.4, legA: 0.9 }, 'out'),
      K(33, { float: -15.5, tilt: 0.0, wingS: 1.58, wingF: 0.3, neckC: -0.15, neckF: 0.18, jaw: 0.6, glow: 1, swirl: 0.65, spin: 6.6, legA: 0.95 }),
    ],
  },
  recover: {
    dur: 0.55,
    keys: [
      K(0, { x: 8, float: 3, tilt: 0.16, wingS: 0.55, wingF: -0.55, neckC: 0.5, neckF: 0.1, jaw: 0.3, legA: 0.7, glow: 0.1, sfx: 0, sfxR: 0, swirl: 0, spin: 0, stars: 0, clock: 0, dissolve: 0 }),
      K(14, { x: 6, float: -2, tilt: 0.06, wingS: 0.62, wingF: -0.2, neckC: 0.34, neckF: 0.05, jaw: 0.2, legA: 0.65 }, 'out'),
      K(24, { x: 3, float: 0, tilt: 0.02, wingS: 0.72, wingF: 0.16, neckC: 0.16, jaw: 0.1, glow: 0.15, legA: 0.6 }),
      K(33, { x: 0, float: 0, tilt: 0, wingS: 0.72, wingF: 0.05, neckC: 0.1, neckF: 0, jaw: 0, glow: 0.1, legA: 0.6 }),
    ],
  },
  phaseShift: {
    dur: 1.2,
    keys: [
      K(0, { x: 0, float: 0, tilt: 0, wingS: 0.72, wingF: 0.05, neckC: 0.1, neckF: 0, jaw: 0, legA: 0.6, glow: 0.2, swirl: 0, sfx: 0, sfxR: 0, spin: 0, stars: 0, clock: 0, dissolve: 0 }),
      K(10, { float: 4, tilt: 0.1, wingS: 0.4, wingF: -0.2, neckC: 0.5, neckF: 0, jaw: 0.3, glow: 0.6, swirl: 0.2, legA: 0.8 }, 'out'),
      K(22, { float: -16, tilt: -0.2, wingS: 1.35, wingF: 0.8, neckC: -0.2, neckF: 0.2, jaw: 0.8, glow: 1.5, swirl: 1, sfx: 5, sfxR: 0.4, legA: 0.5 }, 'out'),
      K(36, { float: -22, tilt: -0.05, wingS: 1.45, wingF: 0.2, neckC: -0.3, neckF: 0.3, jaw: 1, glow: 1.5, swirl: 1, sfx: 5, sfxR: 1, legA: 0.5 }, 'out'),
      K(52, { float: -8, tilt: 0.05, wingS: 1.0, wingF: -0.3, neckC: 0.1, neckF: 0.1, jaw: 0.4, glow: 1, swirl: 0.4, sfx: 0, sfxR: 0, legA: 0.6 }, 'io'),
      K(64, { float: 0, tilt: 0, wingS: 0.75, wingF: 0, neckC: 0.1, neckF: 0, jaw: 0.1, glow: 0.5, swirl: 0, legA: 0.6 }),
      K(72, { float: 0, tilt: 0, wingS: 0.72, wingF: 0.05, neckC: 0.1, neckF: 0, jaw: 0, glow: 0.4 }),
    ],
  },
  break: {
    dur: 1.5, fps: 30,
    keys: [
      K(0, { x: 0, float: 6, tilt: 0.2, wingS: 0.7, wingF: -0.8, neckC: 0.2, neckF: 0.1, jaw: 0.6, legA: 0.8, glow: 0.3, swirl: 0.2, sfx: 0, sfxR: 0, spin: 0, stars: 0, clock: 0, dissolve: 0 }),
      K(6, { float: 40, tilt: 0.25, wingS: 0.5, wingF: -0.75, neckC: 0.5, neckF: 0, jaw: 0.6, legA: 0.2, glow: 0.2, swirl: 0.35, stars: 1, clock: 0, x: 2 }, 'in'),
      K(16, { float: 44, tilt: 0.35, wingS: 0.38, wingF: -0.85, neckC: 0.7, jaw: 0.4, clock: 2.2, swirl: 0.1 }, 'out'),
      K(30, { float: 43, tilt: 0.32, wingS: 0.4, wingF: -0.8, neckC: 0.62, jaw: 0.45, clock: 4.4 }),
      K(45, { float: 44, tilt: 0.35, wingS: 0.38, wingF: -0.86, neckC: 0.72, jaw: 0.4, clock: 6.2 }),
    ],
  },
  dead: {
    dur: 1.1, fps: 30,
    keys: [
      K(0, { x: 0, float: 6, tilt: 0.3, wingS: 0.9, wingF: -0.7, neckC: 0.3, neckF: 0.2, jaw: 0.8, legA: 0.6, glow: 0.6, swirl: 0.2, sfx: 0, sfxR: 0, stars: 0, clock: 0, dissolve: 0 }),
      K(5, { float: 40, tilt: 0.4, wingS: 0.5, wingF: -0.85, neckC: 0.6, neckF: 0, jaw: 0.5, legA: 0.2, glow: 0.4, dissolve: 0.06, swirl: 0.5 }, 'in'),
      K(12, { float: 44, tilt: 0.45, wingS: 0.35, wingF: -0.9, neckC: 0.8, jaw: 0.3, dissolve: 0.3, swirl: 0.8, glow: 0.3 }, 'lin'),
      K(22, { float: 45, tilt: 0.45, wingS: 0.3, wingF: -0.9, dissolve: 0.65, swirl: 1, glow: 0.2 }, 'lin'),
      K(33, { float: 45, dissolve: 1, swirl: 1, glow: 0 }, 'lin'),
    ],
  },
};

function craFeather(fb, x0, y0, ang, len, w, base, shade, tip, ink, edge) {
  const ux = Math.cos(ang), uy = Math.sin(ang), nx = -uy, ny = ux;
  const mx = x0 + ux * len * 0.55, my = y0 + uy * len * 0.55 + 1.0;
  const tx = x0 + ux * len, ty = y0 + uy * len;
  const f = [x0 + nx * w * 0.3, y0 + ny * w * 0.3, mx + nx * w, my + ny * w, tx, ty, mx - nx * w * 0.9, my - ny * w * 0.9, x0 - nx * w * 0.3, y0 - ny * w * 0.3];
  fb.polyO(f, base, ink);
  // shade half
  fb.poly([x0, y0, mx - nx * w * 0.85, my - ny * w * 0.85, tx, ty, mx + nx * w * 0.1, my + ny * w * 0.1], shade, 220);
  // jade tip
  const t0x = x0 + ux * len * 0.68, t0y = y0 + uy * len * 0.68;
  fb.poly([t0x + nx * w * 0.62, t0y + ny * w * 0.62, tx, ty, t0x - nx * w * 0.5, t0y - ny * w * 0.5], tip, 235);
  if (edge) fb.thick(mx + nx * w * 0.7, my + ny * w * 0.7, tx - ux * 2, ty - uy * 2, 1.1, 0.6, edge, 220);
}

function craWing(fb, sx, sy, S, F, pal, ink, back, flipY) {
  const sgn = flipY ? -1 : 1;
  const enr = !!pal.ember0;
  const wa = -1.2 - F * 1.25; // wing arm angle
  const armL = 15 + S * 11;
  const wx = sx + Math.cos(wa) * armL, wy = sy + Math.sin(wa) * armL * sgn;
  const base = back ? pal.s1 : pal.p2, shade = back ? pal.s0 : pal.p1, tip = back ? pal.j1 : pal.j2, edge = back ? pal.s2 : pal.p3;
  // secondaries (from arm, fanning back)
  const nS = 4;
  for (let i = nS - 1; i >= 0; i--) {
    const k = i / (nS - 1);
    const ang = wa - 0.95 - k * 0.35 - S * 0.18 + (F < 0 ? 0.12 : 0);
    const len = (15 + S * 11) * (0.72 + 0.3 * k);
    const ax = sx + Math.cos(wa) * armL * (0.3 + 0.5 * k), ay = sy + Math.sin(wa) * armL * (0.3 + 0.5 * k) * sgn;
    craFeather(fb, ax, ay, ang, len, 3.4 + S * 1.1, shade, base, enr ? pal.ember1 : tip, ink, enr ? pal.ember0 : null);
  }
  // primaries (from wrist, the big fan)
  const nP = 6;
  const spread = 0.42 + S * 0.78;
  for (let i = nP - 1; i >= 0; i--) {
    const k = i / (nP - 1);
    const ang = wa - spread * 0.5 + spread * k + (k - 0.5) * 0.12;
    const len = (16 + S * 21) * (0.78 + 0.3 * Math.sin((0.25 + k * 0.75) * Math.PI));
    craFeather(fb, wx - Math.cos(wa) * 1.5, wy - Math.sin(wa) * 1.5 * sgn, ang, len, 3.6 + S * 1.3, base, shade, tip, ink, enr ? pal.ember2 : edge);
  }
  // coverts along arm
  for (let i = 0; i < 4; i++) {
    const t = 0.15 + i * 0.25;
    const px = sx + Math.cos(wa) * armL * t, py = sy + Math.sin(wa) * armL * t * sgn;
    fb.ellO(px, py, 4.4 + S * 1.2, 3.4 + S * 0.8, i < 2 ? base : shade, ink);
    if (!back) fb.ell(px - 1, py - 1, 2.0, 1.2, edge, 220);
    if (enr) fb.ell(px + 1.2, py + 0.8, 2.4, 1.2, pal.crown, 210);
  }
  // shoulder + wrist knuckles
  fb.diskO(sx, sy, 4.6, back ? pal.s1 : pal.p1, ink);
  fb.diskO(wx, wy, 3.4, back ? pal.s0 : pal.p1, ink);
  fb.disk(wx + 3.6 * Math.cos(wa + 1.3), wy + 3.6 * Math.sin(wa + 1.3) * sgn, 1.6, pal.j2, 235);
  return [wx, wy];
}

function drawCrane(fb, p, view, pose) {
  const pal = (pose && (pose.enraged || pose.phase)) ? CRA_PAL_R : CRA_PAL, ink = INK;
  const enr = pose && (pose.enraged || pose.phase);
  const fi = p._fi || 0;
  const ns = view === 1 ? 1 : view === 2 ? -1 : 0;
  const cx = p.x, cy = -66 + p.float + p.bob + Math.sin(fi * 0.22) * 1.2;
  const spinA = p.spin || 0;
  const tilt = p.tilt + (spinA > 0.02 ? Math.sin(spinA) * 0.16 : 0);
  const bobX = Math.sin(fi * 0.1) * 1.5;
  // ---- floor shadow + ink pool + swirl ----
  fb.ell(cx * 0.8, 5, 32, 7.6, C('#04060d'), 120);
  fb.ell(cx * 0.8, 5, 20, 4.4, C('#04060d'), 105);
  fb.ell(cx * 0.8, 5, 38 + p.glow * 6, 8.6, C(enr ? pal.ember1 : pal.j2), 20 + p.glow * 15);
  if (p.swirl > 0.05) {
    const s = p.swirl;
    fb.arc(cx * 0.8, 7, 40 * s, 0.2, 2.8, 3.6, enr ? pal.ink1 : pal.ink1, 210);
    fb.arc(cx * 0.8, 7, 28 * s, 3.3, 5.7, 2.8, enr ? pal.ember1 : pal.j2, 190);
    fb.arc(cx * 0.8, 7, 52 * s, 0.9, 2.2, 2.2, enr ? pal.ember2 : pal.j3, 160);
  }
  // impact ring when breaking/dead on ground
  if ((p.float > 30) && (p.dissolve < 0.5)) {
    fb.arc(cx * 0.8, 6, 30, 0.3, 1.4, 2.6, pal.j2, 200);
    fb.arc(cx * 0.8, 6, 24, 3.3, 4.6, 2.0, pal.j3, 170);
  }

  // trailing ink brush strokes (behind) — smolder with embers in phase 2
  const inkN = enr ? 4 : 3;
  for (let k = 0; k < inkN; k++) {
    const rb = new Float32Array(24), rw = enr ? [4.2, 5.0, 4.4, 3.4, 2.4, 1.3, 0.5] : [3.4, 4.4, 3.8, 2.8, 1.9, 1.0, 0.4];
    const ox0 = cx - 26 - k * 3, oy0 = cy - 4 + k * 6 + tilt * 18;
    const sw = Math.sin(fi * 0.3 + k * 1.6) * 3.0;
    const drift = (1 - Math.min(1, p.wingS)) * 10 + Math.abs(p.wingF) * 5;
    huPts(ox0, oy0, ox0 - 16 - drift, oy0 + 5 + k * 3 - p.wingF * 5 + sw, ox0 - 36 - drift * 1.6 - k * 2, oy0 + 10 + k * 5 + p.wingF * 8 - sw, rw, rb, 0);
    huRibbon(fb, rb, rw, k === 0 ? pal.ink1 : pal.ink0, ink, enr ? '#24060f' : '#06080f', -1, enr ? pal.ember1 : pal.j2, 1, 0.1, 0.55);
    // ink droplets
    fb.ell(ox0 - 34 - drift * 1.4 - k * 3, oy0 + 15 + k * 5, 1.8, 1.2, pal.ink0, 230);
    if (k === 0) fb.ell(ox0 - 24 - drift, oy0 - 3 + sw * 0.5, 1.3, 1.0, enr ? pal.ember1 : pal.j3, 220);
    if (enr && k < 2) {
      for (let m = 0; m < 4; m++) {
        const ex = ox0 - 10 - drift * 0.35 - m * 8 + ((fi + m) % 3) * 1.4;
        const ey = oy0 + 2 + k * 3 + m * 2 + Math.sin(fi * 0.6 + m * 1.7 + k) * 1.8;
        fb.disk(ex, ey, 1.5, m % 2 ? pal.ember1 : pal.ember0, 235);
        fb.disk(ex, ey, 3.0, pal.ember0, 55);
        if (m % 2 === 0) fb.thick(ex, ey - 2, ex + 2 + ((fi + m) % 2), ey - 6, 1.5, 0.5, pal.ink2, 170);
      }
    }
  }
  // STORM vortex: spinning arcs + orbiting feathers
  if (spinA > 0.05) {
    fb.arc(cx, cy - 4, 40, spinA, spinA + 3.6, 3.0, enr ? pal.ember1 : pal.j2, 155);
    fb.arc(cx, cy - 4, 52, spinA + 2.0, spinA + 5.0, 2.0, pal.p3, 175);
    fb.arc(cx, cy - 4, 29, spinA + 3.8, spinA + 6.0, 2.2, enr ? pal.ember2 : pal.j3, 185);
    for (let i = 0; i < 5; i++) {
      const a = spinA + i * 1.257, ex = cx + Math.cos(a) * 46, ey = cy - 4 + Math.sin(a) * 30;
      craFeather(fb, ex - Math.cos(a + 1.3) * 12, ey - Math.sin(a + 1.3) * 8, a + 1.3, 14, 3.0, i % 2 ? pal.p2 : pal.crown, pal.p1, enr ? pal.ember1 : pal.j2, ink, enr ? pal.ember2 : null);
    }
  }

  if (ns === 0) {
    // ================= SIDE PROFILE =================
    // far wing (behind)
    const fw = craWing(fb, cx - 3, cy - 5, p.wingS * 0.92 * p.wingS2, p.wingF + 0.12, pal, ink, true, false);
    // far leg
    craneLeg(fb, cx - 10, cy + 8, tilt, p.legA, true, pal, ink, fi, enr);
    // tail fan
    for (let i = 0; i < 4; i++) {
      const a = 2.72 + tilt * 0.6 + (i - 1.5) * 0.17 - p.wingF * 0.06;
      craFeather(fb, cx - 22, cy + 0.5, a, 20 + (i === 1 || i === 2 ? 7 : 2), 4.6, i % 2 ? pal.p2 : pal.p1, pal.p0, enr ? pal.ember1 : pal.j1, ink, pal.p3);
    }
    // body
    const bodyR = [];
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2;
      let bx2 = Math.cos(a) * 22, by2 = Math.sin(a) * 10.5;
      if (bx2 < -12) by2 *= 0.72;
      // pitch by tilt around centre
      const rx2 = bx2 * Math.cos(tilt * 0.5) - by2 * Math.sin(tilt * 0.5), ry2 = bx2 * Math.sin(tilt * 0.5) + by2 * Math.cos(tilt * 0.5);
      bodyR.push(cx + rx2, cy + ry2);
    }
    fb.polyO(bodyR, pal.p2, ink);
    // shading on body: belly steel, back dark band
    fb.ell(cx - 2, cy + 5 + tilt * 4, 18, 4.6, pal.p1, 235);
    fb.ell(cx - 8, cy + 7.4 + tilt * 4, 11, 2.4, pal.s2, 200);
    fb.ell(cx + 6, cy - 4.4 + tilt * 2, 11, 3.2, pal.p3, 235);
    fb.thick(cx - 16, cy - 3 + tilt * 2, cx + 10, cy - 5.6 + tilt * 3, 1.8, 1.6, pal.s3, 210);
    // jade breast patch
    fb.poly([cx + 9, cy - 5, cx + 19, cy - 2 + tilt * 3, cx + 17, cy + 5 + tilt * 3, cx + 8, cy + 5, cx + 11, cy], pal.j2, 235);
    fb.poly([cx + 12, cy - 3, cx + 18, cy - 1 + tilt * 2, cx + 16, cy + 2 + tilt * 2, cx + 11, cy + 1], pal.j3, 235);
    // feather scallops on flank
    for (let i = 0; i < 4; i++) fb.arc(cx - 12 + i * 6, cy + 2 + i * 0.4, 3.4, 0.3, 2.3, 1.0, pal.s2, 170);
    // neck + head + beak
    const neck = craneNeck(fb, cx + 15, cy - 5 + tilt * 8, tilt, p, pal, ink, fi, enr, 1);
    // near leg
    craneLeg(fb, cx - 6, cy + 8, tilt, p.legA, false, pal, ink, fi, enr);
    // near wing (in front)
    const nw = craWing(fb, cx - 1 + bobX, cy - 4, p.wingS, p.wingF, pal, ink, false, false);
    // flight feathers over body front edge
    fb.diskO(cx - 1 + bobX, cy - 4, 5.0, pal.p1, ink);
    fb.disk(cx - 2 + bobX, cy - 5, 2.2, pal.p3);
    // sfx
    craneSfx(fb, p, pal, ink, cx, cy, tilt, neck, fi);
  } else if (ns === 1) {
    // ================= FRONT VIEW (flying at camera) =================
    // wings spread both sides behind
    craWing(fb, cx - 8, cy - 4, p.wingS, p.wingF + 0.1, pal, ink, true, true);
    craWing(fb, cx + 8, cy - 4, p.wingS, p.wingF + 0.1, pal, ink, true, false);
    // tail fan behind/below
    for (let i = -2; i <= 2; i++) craFeather(fb, cx, cy + 8, 1.57 + i * 0.24, 18, 3.8, pal.p1, pal.p0, enr ? pal.ember1 : pal.j1, ink, null);
    // body oval
    fb.ellO(cx, cy, 13, 14, pal.p2, ink);
    fb.ell(cx - 3, cy - 4, 8, 7, pal.p3);
    fb.ell(cx, cy + 7, 9.6, 5.6, pal.p1);
    fb.ell(cx + 4, cy + 4, 6.4, 6.0, pal.j2, 220);
    fb.ell(cx + 5, cy + 2, 3.4, 3.0, pal.j3, 230);
    // legs
    craneLegFront(fb, cx - 5, cy + 11, p, pal, ink, -1, enr);
    craneLegFront(fb, cx + 5, cy + 11, p, pal, ink, 1, enr);
    // neck + head toward camera (foreshortened)
    const hx = cx + p.neckF * 2, hy = cy - 22 - p.neckF * 4 + tilt * 10;
    craneNeckFront(fb, cx, cy - 10, hx, hy, p, pal, ink, fi, enr, 0);
    // wings in front (near)
    craWing(fb, cx - 10, cy - 3, p.wingS, p.wingF, pal, ink, false, true);
    craWing(fb, cx + 10, cy - 3, p.wingS, p.wingF, pal, ink, false, false);
    craneSfx(fb, p, pal, ink, cx, cy, tilt, [hx, hy], fi);
  } else {
    // ================= BACK VIEW (flying away) =================
    craWing(fb, cx - 8, cy - 4, p.wingS, p.wingF + 0.1, pal, ink, true, true);
    craWing(fb, cx + 8, cy - 4, p.wingS, p.wingF + 0.1, pal, ink, true, false);
    // tail fan toward camera (big, prominent)
    for (let i = -2; i <= 2; i++) craFeather(fb, cx, cy + 8, 1.57 + i * 0.22, 26 + (i === 0 ? 5 : 0), 4.6, i % 2 ? pal.p2 : pal.p1, pal.p0, enr ? pal.ember1 : pal.j1, ink, pal.p3);
    // body
    fb.ellO(cx, cy, 13, 14, pal.p1, ink);
    fb.ell(cx - 3, cy - 3, 8, 7, pal.p2);
    fb.ell(cx, cy + 2, 9, 8, pal.p0, 200);
    // neck up & away
    const hx = cx + p.neckF * 3, hy = cy - 34 - p.neckF * 6;
    fb.limbO(cx, cy - 9, hx, hy + 3, 6.4, 4.6, pal.p2, ink);
    fb.thick(cx + 1.6, cy - 10, hx + 1.4, hy + 4, 1.6, 1.2, pal.p3, 220);
    fb.ellO(hx, hy, 5.8, 4.8, pal.p2, ink);
    fb.ell(hx - 1.6, hy - 1.2, 3.0, 1.8, pal.p3);
    fb.diskO(hx, hy - 3.8, 2.0, pal.crown, ink); fb.disk(hx - 0.6, hy - 4.4, 0.8, pal.crownHi);
    craneLegFront(fb, cx - 5, cy + 11, p, pal, ink, -1, enr);
    craneLegFront(fb, cx + 5, cy + 11, p, pal, ink, 1, enr);
    craWing(fb, cx - 10, cy - 3, p.wingS * 1.02, p.wingF, pal, ink, false, true);
    craWing(fb, cx + 10, cy - 3, p.wingS * 1.02, p.wingF, pal, ink, false, false);
    craneSfx(fb, p, pal, ink, cx, cy, tilt, [hx, hy], fi);
  }
  // feather glints (FEATHER_RAIN tell)
  if (p.glintF > 0.05) {
    const g = p.glintF;
    const gp = [[-32, -32], [-14, -48], [6, -54], [24, -38], [-44, -14]];
    for (let i = 0; i < gp.length; i++) {
      const sc = (2.2 + (i % 2) * 0.9) * (0.55 + 0.45 * g);
      fb.glint(cx + gp[i][0] + Math.sin(fi * 0.8 + i) * 1.5, cy + gp[i][1] + Math.cos(fi * 0.7 + i * 1.4) * 1.2, sc, P.white, enr ? pal.ember2 : pal.j3);
    }
  }
  // phase 2: smoldering ink edges — ember beads + flickering wisps around the silhouette
  if (enr) {
    for (let i = 0; i < 9; i++) {
      const a = i * 0.698 + fi * 0.13;
      const px = cx + Math.cos(a) * (21 + (i % 2) * 3), py = cy + Math.sin(a) * (11 + (i % 3)) - 2;
      const fl = (fi + i) % 3;
      fb.disk(px, py, 1.2 + fl * 0.35, i % 2 ? pal.ember1 : pal.ember2, 225);
      fb.disk(px + 0.6, py - 2.2 - fl, 1.0, pal.ember0, 150);
      if (fl === 0) fb.thick(px + 1, py - 4, px + 2.5, py - 8, 1.6, 0.6, pal.ink2, 185);
    }
  }
  // glow motes
  if (p.glow > 0.3) {
    const g = Math.min(1.2, p.glow);
    for (let i = 0; i < 6; i++) {
      const a = fi * 0.15 + i * 1.047, rr = 30 + (i % 3) * 8;
      const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr * 0.6 - g * 3;
      fb.disk(px, py, 1.4 + (i % 2) * 0.7, i % 2 ? (enr ? pal.ember2 : pal.j3) : (enr ? pal.ember1 : pal.j4), 210);
      fb.disk(px, py, 3.0, enr ? pal.ember0 : pal.j2, 40);
    }
  }
  if (p.stars > 0.5) ykStars(fb, cx, cy - 30, 4, p.clock, pal.gold, P.white);
  if (p.dissolve > 0) {
    fb.erode(p.dissolve, 71);
    for (let i = 0; i < 16; i++) {
      const a = i * 0.5 + 0.2, rad = 14 + p.dissolve * 32 + (i % 3) * 6;
      const px = cx + Math.cos(a) * rad, py = cy + Math.sin(a) * rad * 0.8 - p.dissolve * 12;
      if (i % 4 === 0) { fb.thick(px, py, px + 6, py - 5, 2.6, 1.2, pal.ink0, 230); fb.disk(px + 7, py - 6, 1.2, pal.j3, 230); }
      else if (i % 4 === 1) { fb.disk(px, py, 2.2, pal.j3, 230); fb.disk(px, py, 3.8, pal.j2, 55); }
      else { fb.poly([px - 4, py, px + 4, py - 2.2, px + 2, py + 2.2, px - 2.6, py + 1.6], i % 2 ? pal.p2 : pal.p1, 235); }
    }
  }
}

function craneLeg(fb, x, y, tilt, legA, back, pal, ink, fi, enr) {
  // trailing legs from body bottom
  const kx = x - 9 - legA * 6, ky = y + 12 - legA * 4;
  const fx = x - 20 - legA * 14 + Math.sin(fi * 0.2) * 1.2, fy = y + 24 + legA * 14;
  fb.limbO(x, y, kx, ky, 3.6, 2.8, back ? pal.leg0 : pal.ink1, ink);
  fb.limbO(kx, ky, fx, fy, 2.6, 2.0, back ? pal.leg0 : (enr ? pal.gold : pal.leg1), ink);
  fb.diskO(kx, ky, 2.2, back ? pal.leg0 : (enr ? pal.gold : pal.j1), ink);
  // foot: three toes (gold talons in phase 2)
  const clawCol = enr ? pal.gold : (back ? pal.leg0 : pal.leg1);
  for (let t = -1; t <= 1; t++) {
    const a = 2.2 + t * 0.42;
    fb.thick(fx, fy, fx + Math.cos(a) * 8, fy + Math.sin(a) * 6, 1.9, 0.9, clawCol);
    if (enr) fb.thick(fx + Math.cos(a) * 3, fy + Math.sin(a) * 2, fx + Math.cos(a) * 6.4, fy + Math.sin(a) * 4.8, 0.9, 0.5, pal.goldHi);
    fb.line(fx + Math.cos(a) * 5, fy + Math.sin(a) * 4, fx + Math.cos(a) * 8.4, fy + Math.sin(a) * 6.4, ink);
  }
}

function craneLegFront(fb, x, y, p, pal, ink, side, enr) {
  // dangling legs (front/back views)
  const l = 18 + (1 - Math.min(1, p.legA)) * 6;
  const kx = x + side * 3, ky = y + l * 0.5, fx = x + side * 1.5 - p.tilt * 6, fy = y + l;
  fb.limbO(x, y, kx, ky, 3.6, 2.8, pal.ink1, ink);
  fb.limbO(kx, ky, fx, fy, 2.6, 2.0, enr ? pal.gold : pal.leg1, ink);
  fb.diskO(kx, ky, 2.2, enr ? pal.gold : pal.j1, ink);
  const clawCol = enr ? pal.gold : pal.leg1;
  for (let t = -1; t <= 1; t++) { fb.thick(fx, fy, fx + t * 4.2, fy + 5.4, 2.0, 0.9, clawCol); if (enr) fb.thick(fx + t * 1.8, fy + 2.0, fx + t * 4.0, fy + 5.0, 1.0, 0.5, pal.goldHi); fb.line(fx + t * 2.4, fy + 3.4, fx + t * 4.4, fy + 5.6, ink); }
}

function craneNeck(fb, x0, y0, tilt, p, pal, ink, fi, enr, dir) {
  // S-curved neck from body to head; returns head position
  const nc = p.neckC, nf = p.neckF;
  const hx = x0 + 9 + nf * 15 + nc * 7 + tilt * 8, hy = y0 - 30 + nf * 3 + nc * 15 + tilt * 9 + p.headY;
  const mx = x0 + 10 - nc * 6 + nf * 3, my = y0 - 19 + nc * 10 + nf * 2;
  const pts = new Float32Array(18), ws = [5.4, 4.8, 4.2, 3.8, 3.6, 3.8];
  huPts(x0, y0, mx, my, hx - 1, hy + 4, ws, pts, 0);
  huRibbon(fb, pts, ws, pal.p2, ink, pal.p1, -1, pal.p3, 1, 0.1, 0.55);
  // black neck stripe
  fb.thick(x0 + 1, y0 - 2, mx + 2, my, 1.8, 1.6, enr ? pal.crown : pal.ink1, 230);
  fb.thick(mx + 1, my + 1, hx, hy + 5, 1.6, 1.4, enr ? pal.crown : pal.ink1, 235);
  return craneHead(fb, hx, hy, p, pal, ink, enr, fi, 1);
}

function craneNeckFront(fb, x0, y0, hx, hy, p, pal, ink, fi, enr, mode) {
  const mx = x0 + 4 + p.neckC * 4, my = (y0 + hy) / 2;
  fb.limbO(x0, y0, mx, my, 6.0, 5.0, pal.p2, ink);
  fb.limbO(mx, my, hx, hy + 3, 5.0, 4.2, pal.p2, ink);
  fb.thick(x0 + 1.4, y0 - 1, mx + 1.2, my, 1.8, 1.6, enr ? pal.crown : pal.ink1, 230);
  fb.thick(mx + 1.2, my + 1, hx + 1, hy + 4, 1.6, 1.4, enr ? pal.crown : pal.ink1, 235);
  return craneHead(fb, hx, hy, p, pal, ink, enr, fi, 0);
}

function craneHead(fb, hx, hy, p, pal, ink, enr, fi, mode) {
  // head
  fb.ellO(hx, hy, 6.4, 5.2, pal.p2, ink);
  fb.ell(hx - 1.6, hy - 1.2, 3.4, 2.2, pal.p3);
  fb.ell(hx - 1.4, hy + 2.6, 3.6, 1.8, pal.p1);
  // crown patch
  fb.ellO(hx - 0.6, hy - 3.6, 3.2, 2.2, pal.crown, ink);
  fb.ell(hx - 1.4, hy - 4.0, 1.4, 0.9, pal.crownHi);
  // eye
  const ex = hx + 2.2, ey = hy - 0.8;
  if (p.blink > 0.5) fb.thick(ex - 2, ey, ex + 2, ey, 1.3, 1.3, ink);
  else {
    if (enr || p.glow > 0.5) fb.disk(ex, ey, 3.4 + p.glow * 1.2, pal.eye, 60);
    fb.diskO(ex, ey, 2.3, pal.eye, ink);
    fb.disk(ex + 0.4, ey, 1.2, pal.pupil);
    fb.disk(ex - 0.5, ey - 0.6, 0.6, P.white);
    fb.thick(ex - 2.8, ey - 2.2, ex + 2.6, ey - 2.8, 1.3, 1.2, ink);
  }
  // beak: upper + lower mandibles with jaw opening
  const j = p.jaw;
  const b0x = hx + 4.6, b0y = hy + 0.6;
  const tipX = b0x + 19, tipY = b0y + 2.6 - j * 2.0 + (mode ? 0 : 2.4);
  fb.polyO([b0x, b0y - 2.6, tipX, tipY - 0.6, b0x + 15, b0y + 1.4, b0x, b0y + 1.4], pal.beak1, ink);
  fb.poly([b0x + 1, b0y - 1.8, tipX - 3, tipY - 0.9, b0x + 12, b0y - 0.2], pal.beak2);
  fb.thick(b0x + 2, b0y + 0.8, b0x + 14, b0y + 1.4, 1.0, 1.0, pal.beak0, 230);
  // lower mandible
  const ly = b0y + 1.4 + j * 3.6;
  fb.polyO([b0x, b0y + 1.2, b0x + 14, b0y + 2.0 + j * 1.2, tipX - 2.6, tipY + 1.6 + j * 2.6, b0x + 1, ly + 1.6], pal.beak1, ink);
  fb.poly([b0x + 2, b0y + 2.0, b0x + 12, b0y + 2.6 + j, b0x + 3, ly + 0.6], pal.beak0, 220);
  if (j > 0.15) {
    // dark mouth + tongue
    fb.poly([b0x + 0.4, b0y + 1.0, b0x + 13, b0y + 2.2 + j * 0.8, b0x + 1.4, ly + 0.6], '#3a1024');
    if (j > 0.45) fb.ell(b0x + 5, b0y + 2.4 + j * 1.2, 2.6, 1.0, pal.crown);
  }
  // gold beak base band
  fb.thick(b0x + 2.4, b0y - 2.2, b0x + 2.4, b0y + 2.8, 1.5, 1.5, pal.gold, 235);
  return [tipX, tipY];
}

function craneSfx(fb, p, pal, ink, cx, cy, tilt, neck, fi) {
  const s = p.sfx, r = p.sfxR;
  if (s === 1) {
    // wing wave crescents flying forward
    const ox = cx + 14 + r * 36, oy = cy - 2;
    const al = Math.max(0, 1.15 - r * 0.55);
    fb.crescent(ox, oy, 34, 20, -1.25, 1.25, pal.slashCore, pal.slashMid, pal.slashOut);
    fb.crescent(ox - 9, oy, 30, 20, -1.05, 1.05, pal.slashCore, pal.slashMid, pal.slashOut);
    if (r > 0.5) fb.crescent(ox - 24, oy, 26, 18, -0.95, 0.95, pal.slashCore, pal.slashMid, pal.slashOut);
  } else if (s === 2) {
    // dive: speed streak + beak glint
    for (let i = 0; i < 3; i++) fb.thick(cx - 16 - i * 7, cy - 14 + i * 9, cx - 46 - r * 14 - i * 8, cy - 32 + i * 11, 2.6, 0.6, i === 0 ? pal.j3 : pal.slashMid, 170);
    const bx = neck[0], by = neck[1];
    fb.glint(bx + 3, by, 4 + r * 3, P.white, pal.j3);
  } else if (s === 3) {
    // feather rain: feathers scatter ahead & below
    for (let i = 0; i < 9; i++) {
      const fx = cx + 4 + ((i * 37) % 58) - 12, fy = cy + 8 + ((i * 53) % 46) + r * 26;
      const ang2 = 1.2 + ((i * 29) % 10) * 0.08 + Math.sin(fi + i) * 0.2;
      craFeather(fb, fx, fy, ang2, 10 + (i % 3) * 2, 2.6, i % 2 ? pal.p2 : pal.j3, pal.s1, pal.j2, ink, null);
    }
  } else if (s === 4) {
    // sweep: long speed lines + forward crescent
    for (let i = 0; i < 3; i++) fb.thick(cx - 30, cy - 6 + i * 6, cx - 62 - r * 10, cy - 8 + i * 7, 2.6, 0.6, i === 1 ? pal.j3 : pal.slashMid, 160);
    fb.crescent(cx + 26 + r * 16, cy - 2, 30, 18, -1.15, 1.15, pal.slashCore, pal.slashMid, pal.slashOut);
  } else if (s === 5) {
    // feather burst (phase shift)
    const rr = 18 + r * 44;
    for (let i = 0; i < 12; i++) {
      const a = i * 0.524 + fi * 0.05, dx = Math.cos(a) * rr, dy = Math.sin(a) * rr * 0.8;
      craFeather(fb, cx + dx * 0.6, cy + dy * 0.6, a, 14, 3.4, i % 3 === 0 ? pal.j3 : i % 3 === 1 ? pal.p2 : pal.j2, pal.s2, pal.j3, ink, null);
    }
    fb.arc(cx, cy, rr * 0.8, 0, Math.PI * 2, 3.4, pal.j2, Math.max(0, 190 * (1 - r * 0.6)));
    fb.arc(cx, cy, rr * 0.6, 0, Math.PI * 2, 2.0, pal.j4, Math.max(0, 150 * (1 - r)));
  }
}

ACTORS.ink_crane = {
  cw: 300, ch: 264, ox: 150, oy: 190, bossStates: true,
  base: CRA_BASE,
  clips: compileActor({ base: CRA_BASE, clips: CRA_CLIPS }),
  draw(fb, p, pose, view, face) { drawCrane(fb, p, view, pose); },
  variantKey(pose) { return ((pose.enraged || pose.phase) ? 1 : 0) + '' + (pose.moveId | 0); },
  pickClip(clipName, pose) {
    const m = pose.moveId | 0;
    if (clipName === 'tell') { if (m === 1) return ACTORS.ink_crane.clips.tell_1; if (m === 2) return ACTORS.ink_crane.clips.tell_2; if (m === 3) return ACTORS.ink_crane.clips.tell_3; if (m === 4) return ACTORS.ink_crane.clips.tell_4; return null; }
    if (clipName === 'strike') { if (m === 1) return ACTORS.ink_crane.clips.strike_1; if (m === 2) return ACTORS.ink_crane.clips.strike_2; if (m === 3) return ACTORS.ink_crane.clips.strike_3; if (m === 4) return ACTORS.ink_crane.clips.strike_4; return null; }
    return null;
  },
};


// ---- 99-tail.js ----
// ---------------------------------------------------------------------------
// Frame cache + public drawActor
// ---------------------------------------------------------------------------
const CACHE = new Map();
const CACHE_MAX = 2800;
const EMPTY_POSE = { clip: 'idle', t: 0, dirX: 1, dirY: 0, form: 0, alpha: 1, scale: 1, time: 0 };

function viewOf(dx, dy) {
  // views: 0 side, 1 front, 2 back, 3 front-side, 4 back-side
  const l = Math.hypot(dx, dy);
  if (l > 1e-6) { dx /= l; dy /= l; } else { dx = 1; dy = 0; }
  const ax = Math.abs(dx);
  if (dy > 0.62 && ax < 0.62) return [1, 1];
  if (dy < -0.62 && ax < 0.62) return [2, 1];
  const face = dx < 0 ? -1 : 1;
  if (dy > 0.30) return [3, face];
  if (dy < -0.30) return [4, face];
  return [0, face];
}

function buildFrame(actor, clipName, clip, view, face, frameIdx, u, pose, flash) {
  const fb = actor._fb || (actor._fb = new FB(actor.cw, actor.ch, actor.ox, actor.oy));
  fb.reset();
  let c2 = actor.pickClip ? (actor.pickClip(clipName, pose) || clip) : clip;
  const vg = view === 1 ? 'F' : view === 2 ? 'B' : 'S';
  const track = c2.v[vg];
  const p = actor._pose || (actor._pose = {});
  sampleClip(track, u, p);
  fb.mx = (view === 0 || view === 3 || view === 4) ? face : 1;
  fb.s = (pose.scale || 1) * (actor.baseScale || 1);
  // hit recoil / squash derived purely from hitFlash (no extra pose fields):
  // a 1-2px knock away from facing on side views + a small vertical squash.
  const fq = flash || 0;
  fb.sqy = 1 - 0.055 * fq;
  fb.bx = (fq > 0 && (view === 0 || view === 3 || view === 4)) ? -face * 2.2 * fq : 0;
  fb.by = 0;
  p._u = u; p._view = view; p._face = face; p._fi = frameIdx;
  actor.draw(fb, p, pose || EMPTY_POSE, view, face);
  const r = fb.finish(flash);
  return r;
}

function drawActor(ctx, kind, x, y, pose) {
  const actor = ACTORS[kind];
  if (!actor) return;
  pose = pose || EMPTY_POSE;
  const clipName = actor.clips[pose.clip] ? pose.clip : (actor.clips.idle ? 'idle' : Object.keys(actor.clips)[0]);
  const clip = actor.clips[clipName];
  let t = pose.t || 0, dur = pose.dur || 0;
  if (actor.bossStates && pose.stateDur > 0 && pose.stateT !== undefined && !pose._lab) { t = pose.stateT; dur = pose.stateDur; }
  const dx = pose.dirX === undefined ? 1 : pose.dirX, dy = pose.dirY === undefined ? 0 : pose.dirY;
  const vw = viewOf(dx, dy);
  const view = vw[0], face = vw[1];
  let frameIdx, u;
  if (clip.loop) {
    const cyc = clip.cycle;
    let ph = cyc > 0 ? (t / cyc) : 0; ph -= Math.floor(ph);
    frameIdx = Math.floor(ph * clip.frames) % clip.frames;
    u = (frameIdx + 0.5) / clip.frames;
  } else {
    if (dur <= 0) dur = clip.defDur || (actor.clipDur && actor.clipDur[clipName]) || 0.3;
    const tt = Math.max(0, Math.min(dur, t));
    const fps = clip.fps || 60;
    const total = Math.max(1, Math.round(dur * fps));
    frameIdx = Math.min(total, Math.round(tt * fps));
    u = frameIdx / total;
  }
  const hf = Math.max(0, Math.min(1, pose.hitFlash || 0));
  const flashQ = hf < 0.12 ? 0 : hf < 0.42 ? 0.35 : hf < 0.72 ? 0.65 : 1;
  let extra = actor.variantKey ? actor.variantKey(pose, clipName) : ((pose.form ? 1 : 0) + '' + (pose.elite ? 1 : 0) + ((pose.enraged || pose.phase) ? 1 : 0));
  const key = kind + '|' + clipName + '|' + view + (face < 0 ? 'L' : 'R') + '|' + frameIdx + '|' + extra + '|' + flashQ;
  let fr = CACHE.get(key);
  if (fr === undefined) {
    fr = buildFrame(actor, clipName, clip, view, face, frameIdx, u, pose, flashQ);
    if (CACHE.size >= CACHE_MAX) {
      let drop = 420;
      for (const k of CACHE.keys()) { CACHE.delete(k); if (--drop <= 0) break; }
    }
    CACHE.set(key, fr);
  }
  if (!fr.canvas) return;
  const a = pose.alpha === undefined ? 1 : pose.alpha;
  if (a <= 0.01) return;
  const px = Math.round(x) - fr.ox, py = Math.round(y) - fr.oy;
  if (a < 0.999) { const g = ctx.globalAlpha; ctx.globalAlpha = g * a; ctx.drawImage(fr.canvas, px, py); ctx.globalAlpha = g; }
  else ctx.drawImage(fr.canvas, px, py);
}

function drawActorPreview(ctx, kind, x, y, pose) { drawActor(ctx, kind, x, y, pose); }

function rigCacheInfo() { return { size: CACHE.size, max: CACHE_MAX }; }

// ---------------------------------------------------------------------------
// Contact-sheet helper (used by dev/rig-lab.html)
// opts: { actor, clip, frames:[u...], dir:[dx,dy], form, elite, enraged, phase, moveId,
//         hitFlash, scale, x, y, w, h }
// ---------------------------------------------------------------------------
function drawRigSheet(ctx, opts) {
  const o = opts || {};
  const actorKinds = o.kinds || RIG_KINDS;
  let cx = o.x || 64, cy = o.y || 84, rowH = o.rowH || 76;
  for (const kind of actorKinds) {
    const rows = o.rows || [['idle', [0.5]]];
    for (const [clip, times] of rows) {
      let px = cx;
      for (const tt of times) {
        drawActor(ctx, kind, px, cy, {
          clip, t: tt, dur: (o.durs && o.durs[clip]) || 0.4, dirX: o.dir ? o.dir[0] : 1, dirY: o.dir ? o.dir[1] : 0,
          form: o.form || 0, elite: o.elite, enraged: o.enraged, phase: o.phase, moveId: o.moveId || 0,
          scale: o.scale || 1, hitFlash: o.hitFlash || 0, _lab: true,
        });
        px += o.colW || 64;
      }
      cy += rowH;
    }
  }
}

export { drawActor, drawActorPreview, drawRigSheet, rigCacheInfo, C, P, FB, EASES };
export const RIG_KINDS = ['hina', 'thief', 'sumi', 'chochin', 'kasa', 'koi', 'oni', 'nekomata', 'tengu', 'bell_widow', 'ink_crane'];
export const RIG_CLIPS = {
  hina: ['idle', 'run', 'light1', 'light2', 'light3', 'heavy', 'cleave', 'dashatk', 'cast', 'parry', 'dash', 'hurt', 'flip', 'dead', 'charge'],
  thief: ['idle', 'run', 'light1', 'light2', 'light3', 'heavy', 'cleave', 'dashatk', 'cast', 'parry', 'dash', 'hurt', 'flip', 'dead', 'charge', 'counter', 'intro', 'tell', 'phaseShift', 'break'],
  yokai: ['rise', 'chase', 'windup', 'strike', 'recover', 'stun', 'dead'],
  kasa: ['rise', 'chase', 'windup', 'strike', 'recover', 'stun', 'dead', 'shield', 'guard'],
  boss: ['intro', 'idle', 'tell', 'strike', 'recover', 'phaseShift', 'break', 'dead'],
};

