// KAGAMI 5.0 VFX sheets: every projectile, skill burst, zone and shield is a
// baked multi-frame pixel strip drawn with crisp scanline rasterisation.
// Sheets are world-space sprites (drawn centred at ax/ay, rotated/flipped by
// the renderer); glow layers stay pixel-crisp and can be composited additively.

import { PAL, TAU, rng32, clamp } from './core.js';
import { Pen } from './art.js';

function sheet(w, h, ax, ay, n, fps, loop, draw) {
  const frames = [];
  for (let i = 0; i < n; i++) {
    const p = new Pen(w, h);
    draw(p, i, n);
    frames.push({ canvas: p.canvas, ax, ay });
  }
  return { frames, fps, loop };
}

function petalShape(p, x, y, ang, len, c1, c2) {
  const dx = Math.cos(ang), dy = Math.sin(ang);
  const nx = -dy, ny = dx;
  p.taper(x, y, x + dx * len, y + dy * len, len * 0.58, 0.8, c1);
  p.taper(x + nx * 0.8 - dx * 0.3, y + ny * 0.8 - dy * 0.3, x + dx * len * 0.82 + nx * 0.3, y + dy * len * 0.82 + ny * 0.3, len * 0.3, 0.7, c2);
}

function starDot(p, x, y, s, col, core) {
  p.px(x, y, core || PAL.paper);
  if (s >= 1) { p.px(x - 1, y, col); p.px(x + 1, y, col); p.px(x, y - 1, col); p.px(x, y + 1, col); }
  if (s >= 2) { p.px(x - 2, y, col); p.px(x + 2, y, col); p.px(x, y - 2, col); p.px(x, y + 2, col); }
}

// 1px dark rim around the solid body only (soft glows underneath are left alone).
// Projectile craft rule: pip the silhouette so it reads on any background.
function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function solidOutline(p, color = PAL.ink0, minA = 200) {
  const g = p.g, w = p.w, h = p.h;
  const img = g.getImageData(0, 0, w, h), d = img.data;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) mask[i] = d[i * 4 + 3] >= minA ? 1 : 0;
  const [r, gg, b] = hexRgb(color);
  const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const idx = y * w + x;
    if (mask[idx]) continue;
    for (const [dx, dy] of nb) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      if (mask[ny * w + nx]) { d[idx * 4] = r; d[idx * 4 + 1] = gg; d[idx * 4 + 2] = b; d[idx * 4 + 3] = 255; break; }
    }
  }
  g.putImageData(img, 0, 0);
}

const VFX = {
  // ------------------------------------------------------------ projectiles
  ember: (() => sheet(52, 40, 26, 20, 10, 18, true, (p, i, n) => {
    const t = (i / n) * TAU;
    const fl = Math.sin(t), fl2 = Math.cos(t * 2);
    const cx = 31 + Math.sin(t) * 0.8, cy = 20 + Math.cos(t) * 1.1;
    // smoke tail
    for (let k = 0; k < 3; k++) {
      const tx = cx - 10 - k * 5, ty = cy + Math.sin(t + k * 1.7) * (2.2 + k);
      p.ellipse(tx, ty, 7 - k * 1.5, 5 - k, k === 0 ? 'rgba(184,42,49,0.30)' : 'rgba(63,16,28,0.34)');
    }
    // outer flame teardrop
    p.poly([[cx + 7, cy], [cx + 1, cy - 7 - fl], [cx - 12, cy - 4 + fl2], [cx - 22 - fl * 2, cy + fl * 2], [cx - 10, cy + 5 - fl2], [cx + 2, cy + 7 + fl]], PAL.verm3);
    p.poly([[cx + 5, cy], [cx, cy - 5 - fl * 0.6], [cx - 9, cy - 2 + fl2], [cx - 15, cy + fl], [cx - 7, cy + 3], [cx + 2, cy + 5]], PAL.amber2);
    p.poly([[cx + 4, cy], [cx + 1, cy - 3.4], [cx - 6, cy - 1], [cx - 9, cy + 0.6], [cx - 3, cy + 2.4], [cx + 2, cy + 3]], PAL.amber3);
    p.ellipse(cx + 1, cy, 4.2, 3.8, PAL.amber4);
    p.ellipse(cx - 1.8, cy - 0.6, 2.4, 2.2, PAL.amber4);
    p.ellipse(cx + 2.4, cy, 2.2, 2.0, PAL.amber3);
    p.ellipse(cx - 2.6, cy - 0.4, 1.5, 1.4, PAL.paper);
    p.px(cx + 1, cy - 2, PAL.paper);
    // flying sparks
    for (let k = 0; k < 4; k++) {
      const ph = t + k * 1.6;
      const sx = cx - 12 - ((i * 3 + k * 7) % 18), sy = cy + Math.sin(ph) * (4 + k);
      p.px(sx, sy, k % 2 ? PAL.amber4 : PAL.verm4);
    }
    p.ellipse(cx, cy, 10, 8, 'rgba(246,196,83,0.08)');
    solidOutline(p, PAL.ink0, 200);
  }))(),

  ink: (() => sheet(48, 48, 24, 24, 12, 16, true, (p, i, n) => {
    const t = (i / n) * TAU, wob = Math.sin(t), wob2 = Math.cos(t * 2 + 0.7);
    const cx = 25, cy = 24;
    p.ellipse(cx, cy, 13, 11, 'rgba(127,224,184,0.10)');
    // orbiting ink tendrils
    for (let k = 0; k < 3; k++) {
      const a = t + k * 2.1, r = 10 + Math.sin(t + k) * 2;
      const tx = cx + Math.cos(a) * r, ty = cy + Math.sin(a) * r * 0.7;
      p.ellipse(tx, ty, 3.6, 3, PAL.steel1);
      p.ellipse(tx - 0.8, ty - 0.8, 2, 1.6, PAL.steel2);
      p.px(tx + 3, ty + 2, PAL.fox3);
    }
    // main blob, wobbling silhouette
    p.ellipse(cx, cy, 9 + wob, 8.4 - wob * 0.6, PAL.steel0);
    p.ellipse(cx - 0.8, cy - 0.8, 8 + wob, 7.2, PAL.night3);
    p.ellipse(cx + 1, cy + 1, 6.6, 5.8, PAL.ink1);
    p.ellipse(cx - 2.2, cy - 2.4, 4.2, 3.3, PAL.steel1);
    p.ellipse(cx - 3, cy - 3, 2.2, 1.6, PAL.steel2);
    // jade core eye
    p.ellipse(cx + 1.4, cy + 0.6, 2.8 + wob2 * 0.4, 2.4, PAL.fox2);
    p.ellipse(cx + 1.4, cy + 0.6, 1.6, 1.3, PAL.fox3);
    p.px(cx + 0.8, cy + 0.2, PAL.fox4);
    // droplets peeling off
    p.px(cx - 11 + Math.sin(t) * 2, cy - 5 + Math.cos(t) * 3, PAL.steel1);
    p.px(cx + 9, cy + 7 + Math.sin(t * 2) * 2, PAL.steel0);
    p.px(cx - 7, cy + 8, PAL.fox3);
    solidOutline(p, PAL.ink0, 200);
  }))(),

  wave: (() => sheet(72, 46, 36, 23, 8, 18, true, (p, i, n) => {
    const t = (i / n) * TAU, fl = Math.sin(t);
    // crescent ink blade facing right
    p.arc(22, 23, 26, 18 + fl, 8, -1.18, 1.18, PAL.ink1);
    p.arc(24, 23, 24, 15.5 + fl, 5, -1.1, 1.1, PAL.steel1);
    p.arc(26, 23, 21, 12.5 + fl, 3.4, -1.0, 1.0, PAL.steel3);
    p.arc(28, 23, 18, 9.6 + fl * 0.7, 2, -0.86, 0.86, PAL.fox3);
    p.arc(30, 23, 16, 7.6 + fl * 0.5, 1.4, -0.7, 0.7, PAL.fox4);
    p.arc(31, 23, 15, 6.8, 1.2, -0.35, 0.35, PAL.paper);
    // ink droplets trailing off the tips
    for (let k = 0; k < 5; k++) {
      const a = -1.15 + k * 0.58;
      const r = 18 + (k % 2) * 4 + fl;
      p.px(Math.round(26 + Math.cos(a) * r * 1.2), Math.round(23 + Math.sin(a) * r * 0.85), k % 2 ? PAL.ink1 : PAL.steel1);
    }
    p.ellipse(31, 23, 9, 6, 'rgba(127,224,184,0.10)');
    solidOutline(p, PAL.ink0, 200);
  }))(),

  feather: (() => sheet(44, 30, 22, 15, 12, 24, true, (p, i, n) => {
    const t = (i / n) * TAU, fl = Math.sin(t) * 1.4;
    const cx = 20, cy = 15 + Math.sin(t * 2) * 1.2;
    // curled paper feather blade pointing right
    p.poly([[cx + 15, cy], [cx + 4, cy - 6 - fl], [cx - 7, cy - 3], [cx - 3, cy + 1], [cx - 10, cy + 4], [cx + 4, cy + 6 + fl]], PAL.paper);
    p.poly([[cx + 13, cy + 2], [cx + 2, cy + 6 + fl], [cx - 8, cy + 5], [cx - 2, cy + 3], [cx + 5, cy + 2]], PAL.steel3);
    p.rect(cx - 12, cy + 4, 10, 2, PAL.steel2);
    p.line(cx - 8, cy + 5, cx + 11, cy + 0.4, 1.2, PAL.ink1);
    p.poly([[cx + 4, cy - 6 - fl], [cx + 12, cy - 1], [cx + 7, cy - 2]], PAL.verm3);
    p.poly([[cx + 8, cy - 2], [cx + 14, cy], [cx + 8, cy + 2]], PAL.verm2);
    p.px(cx + 12, cy, PAL.paper);
    // ink beads dripping
    p.px(cx - 6, cy + 8 + ((i % 3)), PAL.ink1);
    p.px(cx + 2, cy + 9 + ((i + 1) % 3), PAL.ink1);
    p.px(cx + 9, cy + 8, PAL.steel1);
    p.ellipse(cx + 4, cy, 12, 7, 'rgba(180,211,230,0.06)');
    solidOutline(p, PAL.ink0, 200);
  }))(),

  blade: (() => sheet(64, 48, 32, 24, 10, 20, true, (p, i, n) => {
    const t = (i / n) * TAU, fl = Math.sin(t);
    p.arc(18, 24, 22, 16, 7, -1.16, 1.16, PAL.petal2);
    p.arc(20, 24, 20, 13 + fl, 4.6, -1.05, 1.05, PAL.petal3);
    p.arc(22, 24, 17, 10 + fl * 0.6, 2.6, -0.92, 0.92, PAL.petal4);
    p.arc(23, 24, 15, 8.2, 1.5, -0.7, 0.7, PAL.paper);
    // petal shards trailing
    for (let k = 0; k < 4; k++) {
      const a = -0.95 + k * 0.63;
      const r = 17 + (k % 2) * 4 + fl;
      const px = 22 + Math.cos(a) * r * 1.15, py = 24 + Math.sin(a) * r * 0.8;
      petalShape(p, px, py, a + Math.PI * 0.5, 5, k % 2 ? PAL.petal3 : PAL.petal4, PAL.paper);
    }
    p.ellipse(24, 24, 13, 9, 'rgba(255,227,234,0.08)');
    solidOutline(p, PAL.ink0, 200);
  }))(),

  bladeInk: (() => sheet(64, 48, 32, 24, 10, 20, true, (p, i, n) => {
    const t = (i / n) * TAU, fl = Math.sin(t);
    p.arc(18, 24, 22, 16, 7, -1.16, 1.16, PAL.fox1);
    p.arc(20, 24, 20, 13 + fl, 4.6, -1.05, 1.05, PAL.fox2);
    p.arc(22, 24, 17, 10 + fl * 0.6, 2.6, -0.92, 0.92, PAL.fox3);
    p.arc(23, 24, 15, 8.2, 1.5, -0.7, 0.7, PAL.paper);
    for (let k = 0; k < 4; k++) {
      const a = -0.95 + k * 0.63;
      const r = 17 + (k % 2) * 4 + fl;
      p.px(Math.round(22 + Math.cos(a) * r * 1.15), Math.round(24 + Math.sin(a) * r * 0.8), k % 2 ? PAL.fox3 : PAL.fox4);
    }
    p.ellipse(24, 24, 13, 9, 'rgba(127,224,184,0.10)');
    solidOutline(p, PAL.ink0, 200);
  }))(),

  tide: (() => sheet(104, 78, 52, 42, 12, 16, true, (p, i, n) => {
    const t = (i / n) * TAU, s = Math.sin(t), c = Math.cos(t);
    // cresting ink wave moving right
    p.ellipse(52, 52, 40, 16, 'rgba(8,13,26,0.40)');
    for (let k = 0; k < 3; k++) {
      const yy = 46 + k * 7 + s * 1.5;
      const ww = 38 - k * 5, amp = 5 + k;
      p.poly([[52 - ww, yy + 4], [52 - ww * 0.5, yy - amp], [52, yy + 1 + s], [52 + ww * 0.45, yy - amp * 1.15 - s], [52 + ww, yy - 2], [52 + ww * 0.55, yy + 7], [52, yy + 8 + s], [52 - ww * 0.5, yy + 9]], k === 0 ? PAL.steel0 : k === 1 ? PAL.steel1 : PAL.fox1);
    }
    // curling crest
    p.arc(64, 42, 22 + c * 2, 18 + s, 9, -2.0, 0.7, PAL.night2);
    p.arc(64, 42, 18 + c * 2, 14 + s, 5, -1.9, 0.55, PAL.steel2);
    p.arc(63, 41, 12 + c, 9, 2.6, -1.75, 0.2, PAL.fox3);
    p.arc(61, 40, 9, 6.6, 2, -1.25, -0.25, PAL.fox4);
    for (let k = 0; k < 7; k++) {
      const a = -2.1 + k * 0.34;
      const r = 20 + (k % 3) * 4 + s * 2;
      p.px(Math.round(64 + Math.cos(a) * r), Math.round(42 + Math.sin(a) * r * 0.8), k % 2 ? PAL.paper : PAL.fox4);
    }
    // foam ticks + splashes
    for (let k = 0; k < 5; k++) {
      const fx = 42 + ((i * 7 + k * 13) % 42), fy = 55 + ((k * 11 + i * 3) % 10);
      p.px(fx, fy, PAL.steel3);
      p.px(fx + 2, fy - 1, PAL.paper);
    }
    for (let k = 0; k < 3; k++) {
      p.ellipse(36 + k * 14, 60 - k * 2, 4, 1.5, PAL.steel1);
    }
    p.ellipse(58, 34, 20, 12, 'rgba(127,224,184,0.07)');
    solidOutline(p, PAL.ink0, 200);
  }))(),

  // ------------------------------------------------------------ skill bursts
  petalStorm: sheet(196, 168, 98, 84, 14, 30, false, (p, i, n) => {
    const k = i / (n - 1), e = 1 - Math.pow(1 - k, 2);
    const cx = 98, cy = 84;
    // expanding layered rings on the ground plane
    p.ring(cx, cy, 26 + e * 64, (26 + e * 64) * 0.62, Math.max(1, 6 * (1 - k) + 1), k < 0.6 ? PAL.petal3 : 'rgba(245,176,195,0.45)');
    p.ring(cx, cy, 14 + e * 46, (14 + e * 46) * 0.62, 3, k < 0.7 ? PAL.petal4 : 'rgba(255,227,234,0.4)');
    // three spiral arms of petals
    const arms = 3, per = 8;
    for (let a = 0; a < arms; a++) {
      for (let j = 0; j < per; j++) {
        const u = (j / per + k * 0.55 + a / arms) % 1;
        const ang = a * TAU / arms + u * 5.4 + k * 1.2;
        const r = 12 + u * 76 + Math.sin(u * 8) * 3;
        const x = cx + Math.cos(ang) * r, y = cy + Math.sin(ang) * r * 0.62 - (1 - k) * 8 + Math.sin(ang * 2 + i) * 2;
        const fade = clamp(1.25 - u * 0.82, 0, 1) * clamp(k * 5, 0, 1) * clamp((1 - k) * 3.5, 0, 1);
        if (fade <= 0.06) continue;
        const col = u < 0.35 ? PAL.petal4 : u < 0.68 ? PAL.petal3 : PAL.petal2;
        const len = 5 + (1 - u) * 5 + Math.sin(i + j) * 1.2;
        petalShape(p, x, y, ang + Math.PI / 2 + Math.sin(i * 0.9 + j) * 0.5, len, col, u < 0.5 ? PAL.paper : PAL.petal3);
      }
    }
    // centre flash
    if (k < 0.35) {
      const rr = 16 + k * 90;
      p.ellipse(cx, cy, rr * 0.7, rr * 0.44, `rgba(255,227,234,${0.25 * (1 - k / 0.35)})`);
      p.ellipse(cx, cy, rr * 0.32, rr * 0.2, `rgba(255,248,236,${0.45 * (1 - k / 0.35)})`);
    }
    // flying petals / grit
    for (let q = 0; q < 14; q++) {
      const ang = (q / 14) * TAU + 0.4;
      const rr = 20 + e * 78 + Math.sin(q * 3 + i) * 4;
      const x = Math.round(cx + Math.cos(ang) * rr), y = Math.round(cy + Math.sin(ang) * rr * 0.62 - k * 8);
      if (q % 3 === 0) starDot(p, x, y, 1, PAL.petal3, PAL.paper); else p.px(x, y, q % 2 ? PAL.petal4 : PAL.petal2);
    }
  }),

  castRing: sheet(112, 76, 56, 40, 10, 22, false, (p, i, n) => {
    const k = i / (n - 1), e = 1 - Math.pow(1 - k, 2);
    const cx = 56, cy = 40, r = 22 + e * 30, sq = 0.62;
    const a = i / n * TAU;
    p.ring(cx, cy, r, r * sq, 3, `rgba(246,196,83,${0.85 * (1 - k * 0.7)})`);
    p.ring(cx, cy, r * 0.72, r * 0.72 * sq, 2, `rgba(180,211,230,${0.6 * (1 - k * 0.6)})`);
    for (let j = 0; j < 10; j++) {
      const ang = a + (j / 10) * TAU, rr = r * (j % 2 ? 0.9 : 1.08);
      p.px(Math.round(cx + Math.cos(ang) * rr), Math.round(cy + Math.sin(ang) * rr * sq), j % 2 ? PAL.paper : PAL.amber4);
    }
    for (let j = 0; j < 4; j++) {
      const ang = -a * 1.5 + (j / 4) * TAU;
      petalShape(p, cx + Math.cos(ang) * r * 0.55, cy + Math.sin(ang) * r * 0.55 * sq, ang + Math.PI / 2, 6, PAL.petal3, PAL.petal4);
    }
    p.ring(cx, cy, 8 + e * 10, (8 + e * 10) * sq, 2, `rgba(255,248,236,${0.7 * (1 - k)})`);
  }),

  // ------------------------------------------------------------ chain draw
  chainLink: sheet(20, 14, 10, 7, 4, 22, true, (p, i) => {
    const fl = Math.sin((i / 4) * TAU);
    p.ellipse(10, 7, 8, 5 + fl * 0.4, PAL.ink1);
    p.ring(10, 7, 7.4, 4.4 + fl * 0.3, 2.2, PAL.steel2);
    p.ring(10, 7, 6.4, 3.5 + fl * 0.3, 1.1, PAL.steel4);
    p.ellipse(10, 7, 4.2, 2.1, PAL.night2);
    p.px(6, 4, PAL.paper); p.px(14, 10, PAL.fox3);
  }),
  hookHead: sheet(52, 40, 26, 20, 8, 22, true, (p, i, n) => {
    const t = (i / n) * TAU, fl = Math.sin(t);
    // jade crescent hook pointing right
    p.arc(20, 20, 16, 13, 5, -1.1, 1.35, PAL.fox1);
    p.arc(22, 20, 14, 11 + fl * 0.6, 3.6, -1.0, 1.25, PAL.fox2);
    p.arc(23, 20, 12, 9 + fl * 0.5, 2.2, -0.9, 1.1, PAL.fox3);
    p.arc(23, 20, 10, 7.2, 1.2, -0.6, 0.85, PAL.paper);
    p.poly([[30, 14], [42, 18], [39, 23], [29, 22]], PAL.steel3);
    p.poly([[31, 16], [39, 19], [36, 21]], PAL.paper);
    p.px(28, 21, PAL.fox4);
    for (let k = 0; k < 4; k++) p.px(12 + k * 5, 24 + ((i + k) % 4), k % 2 ? PAL.fox3 : PAL.steel2);
    p.ellipse(28, 20, 12, 9, 'rgba(127,224,184,0.09)');
    solidOutline(p, PAL.ink0, 200);
  }),

  // ------------------------------------------------------------ mirror image
  mirrorCut: sheet(88, 60, 44, 30, 8, 28, false, (p, i, n) => {
    const k = i / (n - 1), e = 1 - Math.pow(1 - k, 2);
    p.arc(14, 30, 38 - k * 4, 25 - k * 3, 4, -1.02, 1.02, k < 0.75 ? PAL.steel4 : 'rgba(180,211,230,0.4)');
    p.arc(18, 30, 32 - k * 3, 20 - k * 2, 2.4, -0.9, 0.9, PAL.paper);
    // glass shard slivers along the arc
    for (let j = 0; j < 9; j++) {
      const ang = -1.0 + j * 0.25;
      const rr = 32 + e * 8 + (j % 2) * 4;
      const x = 22 + Math.cos(ang) * rr, y = 30 + Math.sin(ang) * rr * 0.8;
      p.poly([[x, y - 4], [x + 5, y], [x + 1, y + 4], [x - 3, y + 1]], j % 2 ? PAL.steel3 : PAL.steel4);
      p.px(x + 1, y - 1, PAL.paper);
    }
    p.ellipse(28, 30, 20, 13, `rgba(233,245,252,${0.14 * (1 - k)})`);
  }),
  mirrorBurst: sheet(104, 88, 52, 44, 10, 30, false, (p, i, n) => {
    const k = i / (n - 1), e = 1 - Math.pow(1 - k, 2);
    const cx = 52, cy = 44;
    p.ring(cx, cy, 8 + e * 36, (8 + e * 36) * 0.8, Math.max(1, 3 - k * 2), `rgba(233,245,252,${0.9 * (1 - k)})`);
    p.ring(cx, cy, 4 + e * 22, (4 + e * 22) * 0.8, 2, `rgba(127,224,184,${0.6 * (1 - k)})`);
    for (let j = 0; j < 12; j++) {
      const ang = (j / 12) * TAU + 0.3 + k * 0.5;
      const rr = 6 + e * (28 + (j % 3) * 9);
      const x = cx + Math.cos(ang) * rr, y = cy + Math.sin(ang) * rr * 0.82;
      const s = 3 + (j % 3) * 1.6;
      p.poly([[x, y - s], [x + s * 0.8, y], [x, y + s], [x - s * 0.8, y]], j % 2 ? PAL.steel4 : PAL.steel3);
      p.poly([[x, y - s], [x + s * 0.8, y], [x, y]], PAL.paper);
      if (k > 0.3) p.px(x, y, PAL.fox3);
    }
    starDot(p, cx, cy, k < 0.6 ? 3 : 1, PAL.steel3, PAL.paper);
  }),

  // ------------------------------------------------------------ glass bell
  glassBell: sheet(188, 188, 94, 94, 14, 24, false, (p, i, n) => {
    const k = i / (n - 1), e = 1 - Math.pow(1 - k, 2);
    const cx = 94, cy = 94;
    // soundwave rings
    for (let j = 0; j < 3; j++) {
      const rr = 20 + j * 14 + e * 52;
      p.ring(cx, cy, rr, rr, Math.max(1, 4 - j - k * 2), j === 0 ? PAL.amber4 : j === 1 ? PAL.amber3 : 'rgba(246,196,83,0.45)');
    }
    // bell dome silhouette shrinking outward in golden shards
    const domeR = 22 + e * 46;
    p.arc(cx, cy, domeR, domeR, 4, 0, TAU, `rgba(246,196,83,${0.75 * (1 - k * 0.6)})`);
    p.arc(cx, cy, domeR * 0.82, domeR * 0.82, 2.4, 0, TAU, `rgba(255,233,168,${0.70 * (1 - k * 0.5)})`);
    // radial mandala spokes
    for (let j = 0; j < 12; j++) {
      const ang = (j / 12) * TAU + k * 0.25;
      const r0 = 12 + e * 8, r1 = 22 + e * 40 + (j % 2) * 8;
      const x0 = cx + Math.cos(ang) * r0, y0 = cy + Math.sin(ang) * r0;
      const x1 = cx + Math.cos(ang) * r1, y1 = cy + Math.sin(ang) * r1;
      p.line(x0, y0, x1, y1, 1.6, j % 2 ? PAL.amber4 : PAL.amber3);
      if (k > 0.35) {
        const rr = (j % 2 ? 34 : 42) + (k - 0.35) * 60;
        const x2 = cx + Math.cos(ang) * rr, y2 = cy + Math.sin(ang) * rr;
        p.poly([[x2, y2 - 5], [x2 + 4, y2 + 1], [x2 - 1, y2 + 5], [x2 - 4, y2]], j % 2 ? PAL.amber4 : PAL.paper);
      }
    }
    // centre bell clapper flash
    if (k < 0.5) {
      const f = 1 - k / 0.5;
      p.ellipse(cx, cy, 10 * f + 3, 10 * f + 3, `rgba(255,248,236,${0.55 * f})`);
      starDot(p, cx, cy, k < 0.25 ? 3 : 2, PAL.amber3, PAL.paper);
    }
    // glass glints
    for (let j = 0; j < 8; j++) {
      const ang = (j / 8) * TAU + 0.7 + k;
      const rr = 16 + ((j * 13) % 50) + k * 20;
      p.px(Math.round(cx + Math.cos(ang) * rr), Math.round(cy + Math.sin(ang) * rr), j % 2 ? PAL.paper : PAL.amber4);
    }
  }),
  glassShatter: sheet(200, 170, 100, 85, 12, 26, false, (p, i, n) => {
    const k = i / (n - 1), e = 1 - Math.pow(1 - k, 2);
    const cx = 100, cy = 85;
    p.ellipse(cx, cy, 30 + e * 62, 20 + e * 42, `rgba(246,196,83,${0.10 * (1 - k)})`);
    for (let j = 0; j < 18; j++) {
      const ang = (j / 18) * TAU + (j % 3) * 0.3;
      const rr = 10 + e * (48 + (j % 4) * 12);
      const x = cx + Math.cos(ang) * rr, y = cy + Math.sin(ang) * rr * 0.75 - k * 8;
      const sz = 3 + (j % 3) * 1.5;
      p.poly([[x, y - sz], [x + sz * 0.9, y], [x, y + sz], [x - sz * 0.7, y + sz * 0.3]], j % 2 ? PAL.amber4 : PAL.amber3);
      p.line(x, y - sz, x + sz * 0.5, y, 1, PAL.paper);
    }
    for (let j = 0; j < 10; j++) {
      const ang = (j / 10) * TAU + 0.4;
      const rr = 20 + e * 68;
      starDot(p, Math.round(cx + Math.cos(ang) * rr), Math.round(cy + Math.sin(ang) * rr * 0.75 - k * 6), j % 3 === 0 ? 1 : 0, PAL.amber3, PAL.paper);
    }
    p.ring(cx, cy, 14 + e * 66, (14 + e * 66) * 0.7, Math.max(1, 3 - k * 2), `rgba(255,233,168,${0.8 * (1 - k)})`);
  }),

  // ------------------------------------------------------------ foxfire
  foxfirePool: sheet(104, 82, 52, 42, 12, 16, true, (p, i, n) => {
    const t = (i / n) * TAU;
    const cx = 52, cy = 46;
    p.ellipse(cx, cy, 40, 22, 'rgba(15,58,55,0.55)');
    p.ellipse(cx, cy, 30, 16, 'rgba(28,101,89,0.65)');
    p.ellipse(cx, cy, 18, 9, 'rgba(53,156,132,0.55)');
    p.ring(cx, cy, 38 + Math.sin(t) * 1.5, (38 + Math.sin(t) * 1.5) * 0.52, 2, PAL.fox2);
    p.ring(cx, cy, 24, 24 * 0.52, 1.5, 'rgba(127,224,184,0.7)');
    for (let j = 0; j < 6; j++) {
      const ph = t + j * 1.1;
      const fx = cx + Math.cos(j * 1.7 + 0.4) * (15 + (j % 3) * 7);
      const fy = cy + Math.sin(j * 1.7 + 0.4) * (8 + (j % 2) * 4);
      const h = 12 + Math.sin(ph * 2) * 4 + (j % 3) * 3;
      const sway = Math.sin(ph) * 3;
      p.taper(fx, fy, fx + sway, fy - h * 0.5, 8, 5, PAL.fox1);
      p.taper(fx, fy - 1, fx + sway * 0.7, fy - h * 0.55, 5.4, 3, PAL.fox2);
      p.taper(fx, fy - 2, fx + sway * 0.4, fy - h * 0.6, 3, 1.2, PAL.fox3);
      p.ellipse(fx + sway * 0.3, fy - h * 0.25, 2.2, 2.8, PAL.fox4);
      p.px(fx + sway, fy - h - 1, PAL.paper);
    }
    for (let j = 0; j < 7; j++) {
      const ph = t * 1.5 + j * 0.9;
      p.px(Math.round(cx + Math.sin(ph) * 30), Math.round(cy - 8 - ((j * 7 + i * 2) % 26)), j % 2 ? PAL.fox3 : PAL.amber4);
    }
  }),
  foxfireBurst: sheet(112, 88, 56, 46, 8, 24, false, (p, i, n) => {
    const k = i / (n - 1), e = 1 - Math.pow(1 - k, 2);
    const cx = 56, cy = 46;
    p.ring(cx, cy, 10 + e * 36, (10 + e * 36) * 0.62, 3, `rgba(127,224,184,${0.9 * (1 - k)})`);
    for (let j = 0; j < 10; j++) {
      const ang = (j / 10) * TAU + 0.4;
      const r = 10 + e * (28 + (j % 3) * 8);
      const x = cx + Math.cos(ang) * r, y = cy + Math.sin(ang) * r * 0.62 - e * 10;
      p.ellipse(x, y, 3.4 - k * 1.6, 4.8 - k * 2, j % 2 ? PAL.fox3 : PAL.fox4);
      p.px(x, y - 4 - k * 3, PAL.paper);
    }
    if (k < 0.5) starDot(p, cx, cy - 4, 2, PAL.fox3, PAL.paper);
  }),

  // ------------------------------------------------------------ plum rain
  plumMark: sheet(84, 60, 42, 30, 10, 14, true, (p, i, n) => {
    const k = i / n, cx = 42, cy = 30;
    const sq = 0.62;
    p.ring(cx, cy, 26, 26 * sq, 2, PAL.petal2);
    p.ring(cx, cy, 20 + Math.sin(k * TAU) * 2, (20 + Math.sin(k * TAU) * 2) * sq, 1.5, PAL.petal3);
    p.ring(cx, cy, 14, 14 * sq, 2.5, 'rgba(245,176,195,0.75)');
    for (let j = 0; j < 5; j++) {
      const a = k * TAU + (j / 5) * TAU;
      petalShape(p, cx + Math.cos(a) * 14, cy + Math.sin(a) * 14 * sq, a + Math.PI / 2, 7, PAL.petal4, PAL.paper);
    }
    for (let j = 0; j < 10; j++) {
      const a = k * TAU + (j / 10) * TAU;
      p.px(Math.round(cx + Math.cos(a) * 29), Math.round(cy + Math.sin(a) * 29 * sq), j % 2 ? PAL.petal3 : PAL.paper);
    }
  }),
  plumBolt: sheet(36, 54, 18, 34, 8, 22, true, (p, i, n) => {
    const t = (i / n) * TAU, sw = Math.sin(t) * 2.2;
    p.ellipse(18, 34, 7, 5, PAL.petal2);
    p.ellipse(18, 31, 6, 5, PAL.petal3);
    p.ellipse(17, 29, 4, 3.4, PAL.petal4);
    p.px(19, 27, PAL.paper);
    petalShape(p, 18, 36, Math.PI / 2 + 0.25, 14, PAL.petal3, PAL.petal4);
    petalShape(p, 18, 36, Math.PI / 2 - 0.25, 14, PAL.petal2, PAL.petal3);
    p.px(16 + sw, 20, PAL.petal4); p.px(20 - sw, 14, PAL.paper); p.px(18 + sw * 0.5, 8, PAL.petal3);
    p.ellipse(18, 32, 12, 8, 'rgba(245,176,195,0.10)');
    solidOutline(p, PAL.ink0, 200);
  }),
  plumBurst: sheet(108, 92, 54, 46, 10, 26, false, (p, i, n) => {
    const k = i / (n - 1), e = 1 - Math.pow(1 - k, 2);
    const cx = 54, cy = 46;
    p.ellipse(cx, cy, 18 + e * 34, (18 + e * 34) * 0.72, `rgba(245,176,195,${0.16 * (1 - k)})`);
    for (let j = 0; j < 14; j++) {
      const ang = (j / 14) * TAU + 0.3;
      const r = 8 + e * (26 + (j % 4) * 8);
      const x = cx + Math.cos(ang) * r, y = cy + Math.sin(ang) * r * 0.72 - k * 6;
      petalShape(p, x, y, ang + Math.PI / 2 + k * 1.5, 7 - k * 2, j % 2 ? PAL.petal4 : PAL.petal3, PAL.paper);
    }
    // a five-petal plum blossom flash
    if (k < 0.55) {
      const rr = 10 + e * 18;
      for (let j = 0; j < 5; j++) {
        const a = j * TAU / 5 + 0.2;
        p.ellipse(cx + Math.cos(a) * rr * 0.45, cy + Math.sin(a) * rr * 0.45 * 0.8, rr * 0.34, rr * 0.27, j % 2 ? PAL.petal4 : PAL.petal3);
      }
      p.ellipse(cx, cy, rr * 0.22, rr * 0.22, PAL.amber4);
      starDot(p, cx, cy, 2, PAL.petal3, PAL.paper);
    }
    p.ring(cx, cy, 10 + e * 38, (10 + e * 38) * 0.72, Math.max(1, 2.5 - k * 2), `rgba(255,227,234,${0.8 * (1 - k)})`);
  }),

  // ------------------------------------------------------------ ink pool
  inkPool: sheet(116, 84, 58, 44, 12, 14, true, (p, i, n) => {
    const t = (i / n) * TAU;
    const cx = 58, cy = 46;
    p.ellipse(cx, cy, 46, 23, 'rgba(8,13,26,0.78)');
    p.ellipse(cx, cy, 38, 18, PAL.ink1);
    p.ellipse(cx - 4, cy - 1, 30, 13, PAL.steel0);
    for (let j = 0; j < 4; j++) {
      const a = t + j * 1.57;
      const rx = cx + Math.cos(a) * 27, ry = cy + Math.sin(a) * 13;
      p.ellipse(rx, ry, 6, 3.4, PAL.steel1);
      p.ellipse(rx - 1, ry - 1, 3.4, 1.8, PAL.steel2);
    }
    for (let j = 0; j < 6; j++) {
      const ph = (t * 1.2 + j * 1.1) % 1;
      const bx = cx + Math.cos(j * 1.9 + 0.4) * (16 + j * 3);
      const by = cy + Math.sin(j * 1.9 + 0.4) * (8 + (j % 2) * 2) - ph * 8;
      p.ellipse(bx, by, 3.2 * (1 - ph) + 1, 3 * (1 - ph) + 1, j % 2 ? PAL.fox2 : PAL.fox3);
      p.px(bx, by - 1, PAL.fox4);
    }
    p.ring(cx, cy, 43, 21, 2, `rgba(53,156,132,${0.35 + 0.25 * Math.sin(t * 2)})`);
  }),

  // ------------------------------------------------------------ sakura guard
  petalGuard: sheet(132, 120, 66, 60, 10, 16, true, (p, i, n) => {
    const t = (i / n) * TAU;
    const cx = 66, cy = 60;
    p.ring(cx, cy, 40 + Math.sin(t) * 2, (40 + Math.sin(t) * 2) * 0.72, 2, 'rgba(245,176,195,0.55)');
    p.ring(cx, cy, 30, 30 * 0.72, 1.4, 'rgba(255,227,234,0.55)');
    for (let j = 0; j < 7; j++) {
      const a = t + (j / 7) * TAU;
      const r = 36 + Math.sin(t * 2 + j) * 5;
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.72;
      petalShape(p, x, y, a + Math.PI / 2 + 0.5, 10, j % 2 ? PAL.petal4 : PAL.petal3, PAL.paper);
      p.px(Math.round(x), Math.round(y - 3), PAL.paper);
    }
    for (let j = 0; j < 6; j++) {
      const a = -t * 1.3 + (j / 6) * TAU;
      p.px(Math.round(cx + Math.cos(a) * 24), Math.round(cy + Math.sin(a) * 24 * 0.72), PAL.petal3);
    }
    p.ellipse(cx, cy, 26, 18, 'rgba(245,176,195,0.06)');
  }),
  guardBreak: sheet(104, 90, 52, 45, 10, 26, false, (p, i, n) => {
    const k = i / (n - 1), e = 1 - Math.pow(1 - k, 2);
    const cx = 52, cy = 45;
    p.ring(cx, cy, 14 + e * 36, (14 + e * 36) * 0.72, Math.max(1, 3 - k * 2), `rgba(255,227,234,${0.85 * (1 - k)})`);
    for (let j = 0; j < 12; j++) {
      const a = (j / 12) * TAU + 0.3;
      const r = 8 + e * (26 + (j % 3) * 8);
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.72 - k * 6;
      petalShape(p, x, y, a + Math.PI / 2, 7 - k * 2, j % 2 ? PAL.petal3 : PAL.petal4, PAL.paper);
      if (j % 3 === 0) p.px(x, y, PAL.fox3);
    }
  }),
};

const CACHE = {};
export function getVfx(name) {
  if (CACHE[name]) return CACHE[name];
  CACHE[name] = VFX[name] || null;
  return CACHE[name];
}

export const VFX_NAMES = Object.keys(VFX);

export function vfxFrame(name, t, fps = 20, loop = true) {
  const s = getVfx(name);
  if (!s) return null;
  const n = s.frames.length;
  const idx = loop ? Math.floor(t * (s.fps || fps)) % n : Math.min(n - 1, Math.floor(t * (s.fps || fps)));
  return s.frames[Math.max(0, idx)];
}
