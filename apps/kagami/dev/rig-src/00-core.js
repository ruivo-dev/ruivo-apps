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
// Deep plum-navy ink (was flat near-black): hue-shifted outline tone, so
// forms keep material colour at their edges instead of turning into stickers.
const INK = '#1a1228';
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
      if (haloPx) this.polyS(pts, c, a, C(INK), haloPx);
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
  // sub-part scale stack: scale local coordinates around pivot (cx,cy) by k
  pushScale(cx, cy, k) {
    const st = this._st || (this._st = []);
    st.push([this.s, this.ox, this.oy, this.mx]);
    const s0 = this.s;
    this.ox += this.mx * cx * s0 * (1 - k);
    this.oy += cy * s0 * this.sqy * (1 - k);
    this.s = s0 * k;
  }
  popScale() {
    const st = this._st;
    if (!st || !st.length) return;
    const v = st.pop();
    this.s = v[0]; this.ox = v[1]; this.oy = v[2]; this.mx = v[3];
  }
  // The v2 "look" pass, run once per cached frame after the actor is drawn:
  //   1. moon rim on the top/left silhouette edge (cool), lantern rim on the
  //      right/bottom edge (warm), skipping already-bright glow pixels;
  //   2. one selective 1px outer keyline in deep hue-shifted ink.
  polish(o) {
    o = o || {};
    const w = this.w, h = this.h, d = this.d;
    const coolHex = o.cool || '#a9d8ff', warmHex = o.warm || '#ffb872';
    const ck = o.coolK === undefined ? 0.5 : o.coolK, wk = o.warmK === undefined ? 0.3 : o.warmK;
    if (coolHex !== false || warmHex !== false) {
      const cc = C(coolHex), wc = C(warmHex);
      const cr = cc & 255, cg = (cc >> 8) & 255, cb = (cc >> 16) & 255;
      const wr = wc & 255, wg = (wc >> 8) & 255, wb = (wc >> 16) & 255;
      for (let y = 1; y < h; y++) {
        const row = y * w;
        for (let x = 1; x < w; x++) {
          const i = row + x, v = d[i];
          if ((v >>> 24) === 0) continue;
          const up = (d[i - w] >>> 24) === 0, lf = (d[i - 1] >>> 24) === 0;
          const rt = x < w - 1 && (d[i + 1] >>> 24) === 0, dn = y < h - 1 && (d[i + w] >>> 24) === 0;
          if (!(up || lf || rt || dn)) continue;
          const r = v & 255, g = (v >> 8) & 255, b = (v >> 16) & 255;
          const hot = Math.max(r, g, b) > 236;
          if ((up || lf) && coolHex !== false) {
            const k = ck * (hot ? 0.3 : 1);
            d[i] = ((v & 0xff000000) | (((b + (cb - b) * k) | 0) << 16) | (((g + (cg - g) * k) | 0) << 8) | ((r + (cr - r) * k) | 0)) >>> 0;
          } else if ((rt || dn) && warmHex !== false) {
            const k = wk * (hot ? 0.3 : 1);
            d[i] = ((v & 0xff000000) | (((b + (wb - b) * k) | 0) << 16) | (((g + (wg - g) * k) | 0) << 8) | ((r + (wr - r) * k) | 0)) >>> 0;
          }
        }
      }
    }
    if (o.key !== 0) {
      const kc = C(o.ink || '#1a1228');
      const add = this._kadd || (this._kadd = []);
      add.length = 0;
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const i = row + x;
          if ((d[i] >>> 24) !== 0) continue;
          if ((x > 0 && (d[i - 1] >>> 24)) || (x < w - 1 && (d[i + 1] >>> 24)) ||
              (y > 0 && (d[i - w] >>> 24)) || (y < h - 1 && (d[i + w] >>> 24))) add.push(i);
        }
      }
      for (let q = 0; q < add.length; q++) { const i = add[q]; if ((d[i] >>> 24) === 0) d[i] = kc; }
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

