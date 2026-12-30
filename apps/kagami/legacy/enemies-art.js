// Yokai frame generators. Each returns named animation arrays of raw
// { canvas, ax, ay } frames built with the crisp Pen rasteriser.

import { PAL, TAU } from './core.js';
import { Pen } from './art.js';

const INK = PAL.ink0;

function rim(p, col) {
  const W = p.w, H = p.h;
  p.shade((x, y, d) => {
    if (x === 0 || y === 0) return false;
    const up = ((y - 1) * W + x) * 4, left = (y * W + x - 1) * 4;
    if (d[up + 3] !== 0 && d[left + 3] !== 0) return false;
    const i = (y * W + x) * 4;
    const r = d[i], g = d[i + 1], b = d[i + 2];
    return (r + g + b) > 150;
  }, col);
}

// ---------------------------------------------------------------------------
// Chochin — lantern imp
// ---------------------------------------------------------------------------

function chochin(o = {}) {
  const p = new Pen(64, 80);
  const cx = 32, gy = 76;
  const bob = o.bob || 0, lean = o.lean || 0;
  const sx = o.sx || 1, sy = o.sy || 1;
  const open = o.open || 0;
  const bx = cx + lean, by = gy - 30 + bob;
  const rx = 17 * sx, ry = 19 * sy;

  // Stubby legs and feet
  const hopL = o.hopL || 0, hopR = o.hopR || 0;
  p.taper(bx - 8, by + ry - 4, bx - 9, gy - 4 - hopL, 5, 4, PAL.ink1);
  p.taper(bx + 7, by + ry - 4, bx + 8, gy - 4 - hopR, 5, 4, PAL.ink1);
  p.ellipse(bx - 10, gy - 3 - hopL, 7, 4, PAL.ink1);
  p.ellipse(bx + 9, gy - 3 - hopR, 7, 4, PAL.ink1);
  p.rect(bx - 15, gy - 3 - hopL, 9, 2, PAL.steel0);
  p.rect(bx + 4, gy - 3 - hopR, 9, 2, PAL.steel0);

  // Little arms
  p.taper(bx - rx + 2, by + 2, bx - rx - 5, by + 6 + (o.wave || 0), 4.5, 3, PAL.amber1);
  p.taper(bx + rx - 2, by + 2, bx + rx + 5, by + 6 - (o.wave || 0), 4.5, 3, PAL.amber1);

  // Tassel
  p.rect(bx - 1, by + ry + 3, 2, 8, PAL.verm3);
  p.ellipse(bx, by + ry + 12, 2.6, 2.6, PAL.verm2);

  // Paper body
  p.ellipse(bx, by, rx, ry, PAL.amber2);
  p.ellipse(bx - rx * 0.1, by - ry * 0.08, rx * 0.88, ry * 0.9, PAL.amber3);
  p.ellipse(bx - rx * 0.3, by - ry * 0.32, rx * 0.5, ry * 0.5, PAL.amber4);
  // shading crescent lower right
  p.ellipse(bx + rx * 0.45, by + ry * 0.36, rx * 0.5, ry * 0.52, PAL.amber2);
  p.ellipse(bx + rx * 0.62, by + ry * 0.48, rx * 0.3, ry * 0.32, PAL.verm2);
  // paper ribs
  const ribs = [-0.62, -0.24, 0.16, 0.52];
  for (const k of ribs) {
    const y = by + ry * k;
    const hw = rx * Math.sqrt(Math.max(0, 1 - k * k)) * 0.94;
    for (let x = -hw; x <= hw; x += 1) {
      const yy = y + 1.6 * Math.cos((x / hw) * 1.4);
      p.px(bx + x, yy, PAL.amber1);
    }
  }
  for (const k of [-0.55, 0, 0.55]) {
    for (let y = -ry * 0.86; y <= ry * 0.86; y += 1) {
      const t = y / (ry * 0.9);
      if (Math.abs(t) > 1) continue;
      p.px(bx + rx * Math.sqrt(1 - t * t) * k * 1.05, by + y, PAL.amber1);
    }
  }

  // Face
  const fy = by + 1;
  if (open) {
    // wide eyes + gaping mouth
    for (const side of [-1, 1]) {
      p.ellipse(bx + side * 6.4 - 0.6, fy - 3, 4.2, 4.8, PAL.ink1);
      p.ellipse(bx + side * 6.4 - 0.6, fy - 2.4, 2.8, 3.2, PAL.amber4);
      p.ellipse(bx + side * 6.4 - 0.6, fy - 1.8, 1.4, 1.8, PAL.ink0);
      p.rect(bx + side * 6.4 - 2.6, fy - 4.4, 1.8, 1.8, PAL.paper);
    }
    p.ellipse(bx, fy + 8.5, 6.2, 4.6 + (o.gape || 0) * 2, PAL.ink0);
    p.rect(bx - 4, fy + 6, 2, 2, PAL.amber4);
    p.rect(bx + 2, fy + 6, 2, 2, PAL.amber4);
    p.ellipse(bx, fy + 10.6, 3.2, 1.8, PAL.verm3);
  } else {
    // sly squint
    for (const side of [-1, 1]) {
      const ex = bx + side * 6.4 - 0.5;
      p.arc(ex, fy - 1.5, 3.4, 2.6, 2.2, 0.15, Math.PI - 0.15, PAL.ink1);
      p.ellipse(ex, fy - 0.6, 1.5, 1.8, PAL.ink1);
      p.px(ex - 1, fy - 0.8, PAL.amber4);
      // brow
      p.line(ex - 4, fy - 6.6, ex + 3.4, fy - 4.8, 1.6, PAL.amber1);
    }
    // fanged grin
    p.poly([[bx - 5.5, fy + 6], [bx + 5.5, fy + 6], [bx + 3.6, fy + 9.4], [bx - 3.2, fy + 9.4]], PAL.ink1);
    p.poly([[bx - 4, fy + 6.6], [bx - 2, fy + 9], [bx - 0.6, fy + 6.6]], PAL.amber4);
    p.poly([[bx + 2.6, fy + 6.6], [bx + 1.4, fy + 9], [bx + 0.2, fy + 6.6]], PAL.amber4);
    p.rect(bx - 1.4, fy + 7.6, 2.6, 1.4, PAL.verm3);
  }

  // Lacquer caps
  p.ellipse(bx, by - ry + 1, rx * 0.66, 4.4, PAL.ink1);
  p.rect(bx - rx * 0.58, by - ry - 2, rx * 1.16, 5, PAL.ink1);
  p.rect(bx - rx * 0.48, by - ry - 3, rx * 0.96, 2, PAL.steel0);
  p.rect(bx - rx * 0.5, by - ry - 2, rx * 0.9, 1, PAL.steel1);
  p.ellipse(bx, by + ry - 1, rx * 0.62, 4.2, PAL.ink1);
  p.rect(bx - rx * 0.52, by + ry, rx * 1.04, 3, PAL.ink1);
  p.rect(bx - rx * 0.46, by + ry + 2, rx * 0.92, 1, PAL.night3);

  // Flame tuft (height flickers by frame)
  const fl = o.flame ?? 1;
  const sway = o.sway || 0;
  const ft = by - ry - 3;
  p.taper(bx, ft, bx + sway * 3, ft - 10 * fl, 7, 4, PAL.verm3);
  p.poly([[bx - 3, ft - 2], [bx + sway * 2.4, ft - 15 * fl], [bx + 4 + sway * 2, ft - 6], [bx + 2 + sway, ft - 1]], PAL.verm3);
  p.poly([[bx - 1, ft - 3], [bx + sway * 2, ft - 11 * fl], [bx + 3 + sway * 1.4, ft - 5]], PAL.amber3);
  p.poly([[bx + 1, ft - 3], [bx + sway * 1.6, ft - 7 * fl], [bx + 2 + sway, ft - 4]], PAL.amber4);

  p.outline(INK, true);
  rim(p, PAL.amber4);
  return { canvas: p.canvas, ax: 32, ay: 78 };
}

function chochinFrames() {
  return {
    idle: [
      chochin({ bob: 0, flame: 1, sway: 0 }),
      chochin({ bob: -1, flame: 1.15, sway: 1 }),
      chochin({ bob: -2, flame: 1.0, sway: -1, hopL: 0 }),
      chochin({ bob: -1, flame: 1.1, sway: 0.4 }),
    ],
    chase: [
      chochin({ bob: -3, sx: 0.94, sy: 1.06, hopL: 3, hopR: 0, flame: 1.2, sway: 1 }),
      chochin({ bob: -1, sx: 1.05, sy: 0.95, hopL: 0, hopR: 3, flame: 0.95, sway: -1 }),
      chochin({ bob: -3, sx: 0.95, sy: 1.05, hopL: 0, hopR: 2, lean: 1, flame: 1.15, sway: 1 }),
      chochin({ bob: -1, sx: 1.04, sy: 0.96, hopL: 2, hopR: 0, lean: 1, flame: 1.0, sway: 0 }),
    ],
    windup: [
      chochin({ sx: 1.06, sy: 1.02, open: 0, flame: 1.25, sway: 2, lean: -1 }),
      chochin({ sx: 1.1, sy: 0.98, open: 1, gape: 0, flame: 1.4, sway: 2, lean: -2 }),
      chochin({ sx: 1.14, sy: 0.95, open: 1, gape: 0.35, flame: 1.52, sway: 1.6, lean: -2 }),
      chochin({ sx: 1.19, sy: 0.91, open: 1, gape: 0.8, flame: 1.68, sway: 1.1, lean: -1 }),
      chochin({ sx: 1.23, sy: 0.87, open: 1, gape: 1.4, flame: 1.85, sway: 0.5, lean: 0, bob: -1 }),
    ],
    strike: [
      chochin({ sx: 0.86, sy: 1.1, open: 1, gape: 0.6, lean: 5, flame: 0.65, sway: -2, bob: 1 }),
      chochin({ sx: 0.92, sy: 1.04, open: 1, gape: 0.2, lean: 4, flame: 0.75, sway: -2, bob: 0 }),
      chochin({ sx: 1.0, sy: 1.0, open: 1, gape: 0, lean: 2, flame: 0.9, sway: -1 }),
    ],
  };
}

// ---------------------------------------------------------------------------
// Kasa — umbrella yokai
// ---------------------------------------------------------------------------

function kasa(o = {}) {
  const p = new Pen(90, 88);
  const cx = 45, gy = 84;
  const bob = o.bob || 0, tilt = o.tilt || 0, hop = o.hop || 0;
  const open = o.open || 0;
  const crouch = o.crouch || 0;
  const rimY = gy - 46 + bob + crouch * 3;
  const rimShift = Math.round(tilt * 4);

  // Geta feet + bare-ish legs
  const hopL = o.hopL || 0, hopR = o.hopR || 0;
  p.rect(cx - 14, gy - 8 - hopL, 6, 8, PAL.ink1);
  p.rect(cx - 19, gy - 3 - hopL, 15, 4, PAL.ink1);
  p.rect(cx - 18, gy - 4 - hopL, 12, 1.5, PAL.verm2);
  p.rect(cx + 9, gy - 8 - hopR, 6, 8, PAL.ink1);
  p.rect(cx + 5, gy - 3 - hopR, 15, 4, PAL.ink1);
  p.rect(cx + 7, gy - 4 - hopR, 12, 1.5, PAL.verm2);
  // Robe body hanging under the canopy
  p.poly([[cx - 18 + rimShift * 0.4, rimY + 4], [cx + 18 + rimShift * 0.4, rimY + 4], [cx + 22, gy - 18], [cx + 14, gy - 10], [cx + 6, gy - 16], [cx - 2, gy - 9], [cx - 10, gy - 15], [cx - 20, gy - 12]], PAL.night3);
  p.poly([[cx + 2 + rimShift * 0.3, rimY + 5], [cx + 18 + rimShift * 0.4, rimY + 4], [cx + 22, gy - 18], [cx + 13, gy - 10], [cx + 8, gy - 16]], PAL.night2);
  p.line(cx - 3 + rimShift * 0.3, rimY + 8, cx - 6, gy - 13, 2, PAL.steel0);
  p.line(cx + 3 + rimShift * 0.3, rimY + 8, cx + 2, gy - 12, 2, PAL.steel0);
  // Vermilion cord + tassels
  p.rect(cx - 17, rimY + 12, 34, 2, PAL.verm2);
  p.ellipse(cx + rimShift * 0.4, rimY + 13, 4.6, 4.4, PAL.amber2);
  p.ellipse(cx + rimShift * 0.4, rimY + 12, 2.4, 2.4, PAL.amber4);
  p.poly([[cx + rimShift * 0.4 - 2, rimY + 16], [cx + rimShift * 0.4 + 2, rimY + 16], [cx + rimShift * 0.4 + 3, rimY + 30], [cx + rimShift * 0.4, rimY + 34], [cx + rimShift * 0.4 - 2, rimY + 30]], PAL.verm3);
  // Handle post
  p.rect(cx - 2 + rimShift * 0.5, rimY - 22, 4, 28, PAL.amber1);
  p.rect(cx - 1 + rimShift * 0.5, rimY - 22, 1.4, 28, PAL.amber3);

  // Canopy: dome swept by tilt
  const apexX = cx + Math.round(tilt * 10);
  const apexY = rimY - 27;
  const lx = cx - 32 + rimShift, rxEdge = cx + 32 + rimShift;
  const rl = rimY + (tilt * 2.5), rr = rimY - (tilt * 2.5);
  // dome silhouette
  p.poly([[lx, rl], [lx + 5, rimY - 10], [apexX - 12, apexY + 6], [apexX, apexY - 3], [apexX + 12, apexY + 6], [rxEdge - 5, rr - 10], [rxEdge, rr], [cx + 16, rimY + 5], [cx, rimY + 6], [cx - 16, rimY + 5]], PAL.steel1);
  // lit left panel
  p.poly([[lx, rl], [lx + 5, rimY - 10], [apexX - 12, apexY + 6], [apexX, apexY - 3], [apexX - 3, apexY + 9], [cx - 8, rimY - 8], [cx - 12, rimY + 4]], PAL.steel2);
  p.poly([[lx + 4, rimY - 8], [lx + 8, rimY - 12], [apexX - 12, apexY + 7], [apexX - 3, apexY + 1]], PAL.steel3);
  // dark right panel
  p.poly([[apexX, apexY - 3], [apexX + 12, apexY + 6], [rxEdge - 5, rr - 10], [rxEdge, rr], [cx + 16, rimY + 5], [cx + 10, rimY - 6], [apexX + 3, apexY + 8]], PAL.steel0);
  // ribs
  for (const k of [-0.72, -0.36, 0, 0.36, 0.72]) {
    const bx = cx + k * 24 + rimShift, by = rimY + 4 - Math.abs(k) * 2 + k * tilt * 3;
    p.line(apexX, apexY + 1, bx, by, 1.6, k < 0 ? PAL.steel1 : PAL.night2);
  }
  // inner under-shadow
  p.ellipse(cx + rimShift * 0.5, rimY + 7, 27, 5.5, PAL.night2);
  p.ellipse(cx + rimShift * 0.5, rimY + 7, 22, 3.4, PAL.ink1);
  // Red lacquer rim
  p.poly([[lx - 1, rl + 3], [cx - 16, rimY + 8], [cx, rimY + 10], [cx + 16, rimY + 8], [rxEdge + 1, rr + 3], [rxEdge, rr], [cx + 16, rimY + 5], [cx, rimY + 6], [cx - 16, rimY + 5], [lx, rl]], PAL.verm2);
  p.line(lx + 1, rl + 1, cx - 16, rimY + 6.5, 1.6, PAL.verm3);
  p.line(cx - 16, rimY + 6.5, cx, rimY + 7.5, 1.6, PAL.verm3);
  p.line(cx, rimY + 7.5, cx + 16, rimY + 6.5, 1.4, PAL.verm1);
  // Finial
  p.ellipse(apexX, apexY - 3, 5, 5, PAL.ink1);
  p.ellipse(apexX - 1, apexY - 4, 3, 3, PAL.steel0);
  p.rect(apexX - 1, apexY - 10, 2, 4, PAL.amber2);

  // Eye / face under the rim
  const ex = cx + rimShift * 0.6 + (o.look || 0), ey = rimY + 15;
  if (open) {
    // alarm eye
    p.ellipse(ex, ey, 8.4, 8, PAL.paper);
    p.ellipse(ex + 1, ey, 5.8, 6, PAL.amber3);
    p.ellipse(ex + 1.3, ey, 3.2, 4.4, PAL.ink1);
    p.rect(ex - 1.5, ey - 4, 2, 2, PAL.paper);
    p.ellipse(ex + 3, ey + 2.6, 1.4, 1.4, PAL.amber4);
    // fanged mouth
    p.poly([[ex - 5, ey + 10], [ex + 5, ey + 10], [ex + 3, ey + 15], [ex - 3, ey + 15]], PAL.ink1);
    p.poly([[ex - 2.6, ey + 11], [ex - 1.4, ey + 14], [ex - 0.2, ey + 11]], PAL.paper);
    p.poly([[ex + 1, ey + 11], [ex + 2.2, ey + 14], [ex + 3.4, ey + 11]], PAL.paper);
  } else {
    // half-lidded eye
    p.ellipse(ex, ey, 6.6, 5.4, PAL.paper);
    p.ellipse(ex + 0.8, ey + 0.4, 4.2, 4.2, PAL.amber2);
    p.ellipse(ex + 0.8, ey + 0.4, 2.2, 3.2, PAL.ink1);
    p.rect(ex - 1.6, ey - 2.6, 1.6, 1.6, PAL.paper);
    p.line(ex - 6.4, ey - 1.6, ex + 6.4, ey - 3.2, 2.2, PAL.steel0);
    p.line(ex - 3, ey + 8, ex + 3, ey + 8, 1.6, PAL.ink1);
  }
  // Cap on top of canopy hiding the eye crown seam
  p.ellipse(cx + rimShift * 0.5, rimY + 4.5, 10, 2.8, PAL.verm1);

  p.outline(INK, true);
  rim(p, PAL.steel3);
  return { canvas: p.canvas, ax: 45, ay: 86 };
}

function kasaFrames() {
  return {
    idle: [
      kasa({ bob: 0, tilt: -0.25 }),
      kasa({ bob: -1, tilt: 0 }),
      kasa({ bob: 0, tilt: 0.25 }),
      kasa({ bob: -1, tilt: 0.05 }),
    ],
    chase: [
      kasa({ bob: -2, tilt: -0.5, hopL: 3, hopR: 0 }),
      kasa({ bob: 0, tilt: 0.1, hopL: 0, hopR: 0 }),
      kasa({ bob: -2, tilt: 0.5, hopL: 0, hopR: 3 }),
      kasa({ bob: 0, tilt: 0.1, hopL: 0, hopR: 0 }),
    ],
    windup: [
      kasa({ open: 0.45, tilt: -0.35, bob: 1, crouch: 1, flame: 1, look: -1 }),
      kasa({ open: 0.75, tilt: -0.55, bob: 2, crouch: 2, flame: 1.1, look: -1 }),
      kasa({ open: 1, tilt: -0.68, bob: 1, crouch: 2, look: -1 }),
      kasa({ open: 1, tilt: -0.76, bob: 0, crouch: 1, look: -1, hopL: 1 }),
      kasa({ open: 1, tilt: -0.62, bob: 0, crouch: 0, look: -1, hopR: 1 }),
    ],
    strike: [
      kasa({ open: 1, tilt: 0.8, bob: 1, crouch: 2, hop: 1, look: 2 }),
      kasa({ open: 1, tilt: 0.65, bob: 1, crouch: 2, hop: 1, look: 2 }),
      kasa({ open: 1, tilt: 0.35, bob: 0, crouch: 1, look: 1 }),
    ],
    open: [
      kasa({ open: 1, bob: 0, tilt: 0.15, look: 0 }),
      kasa({ open: 1, bob: -1, tilt: -0.15, look: 0 }),
    ],
  };
}

// ---------------------------------------------------------------------------
// Sumi-nezumi — ink rats
// ---------------------------------------------------------------------------

function sumi(o = {}) {
  const p = new Pen(62, 48);
  const cx = 30, gy = 43;
  const bob = o.bob || 0, stretch = o.stretch || 0, crouch = o.crouch || 0;
  const ph = o.phase || 0;
  const by = gy - 10 + bob + crouch;
  const rx = 15 + stretch * 3.5, ry = 9 - crouch * 1.4 - (stretch > 0 ? 1.2 : 0);

  // Tail: curling, tip flutters with the stride phase
  const tx = cx - rx - 2, ty = by - 2;
  const tailPts = [[tx, ty], [tx - 8, ty - 6 + Math.sin(ph) * 2], [tx - 14, ty - 12 + Math.sin(ph) * 4], [tx - 19, ty - 10 + Math.sin(ph + 0.8) * 4]];
  for (let i = 0; i < tailPts.length - 1; i++) p.taper(tailPts[i][0], tailPts[i][1], tailPts[i + 1][0], tailPts[i + 1][1], 4.2 - i * 1, 3.2 - i * 0.9, i === 2 ? PAL.ink1 : PAL.ink0);
  // Legs: two pairs, alternating lift
  const liftA = Math.max(0, Math.sin(ph)) * 4, liftB = Math.max(0, -Math.sin(ph)) * 4;
  const legX = [-7, -3, 5, 9];
  const lift = [liftA, liftB * 0.4, liftB, liftA * 0.4];
  legX.forEach((lx, i) => {
    p.taper(cx + lx, by + ry - 3, cx + lx + (stretch > 0 ? 3 : 0), gy - 3 - lift[i], 4.4, 3.2, PAL.ink1);
    p.ellipse(cx + lx + (stretch > 0 ? 3 : 0), gy - 2 - lift[i], 4.6, 2.8, PAL.ink1);
  });
  // Body blobs
  p.ellipse(cx, by, rx, ry, PAL.ink1);
  p.ellipse(cx - 2, by - 1.5, rx - 3, ry - 2, PAL.ink0);
  p.ellipse(cx + rx - 4, by - 3, 8.5, 7.4, PAL.ink1);
  // Head
  const hx = cx + rx + 1, hy = by - 4;
  p.ellipse(hx + 1, hy + 0.5, 8.4, 7, PAL.ink1);
  // Ears
  p.ellipse(hx - 4, hy - 7, 4.6, 4.8, PAL.ink1);
  p.ellipse(hx - 4, hy - 6, 2.4, 2.6, PAL.petal1);
  p.ellipse(hx + 3, hy - 7.4, 4, 4.2, PAL.ink1);
  p.ellipse(hx + 3, hy - 6.6, 2, 2.2, PAL.petal1);
  // Snout + nose
  p.ellipse(hx + 7, hy + 1.4, 4, 3, PAL.ink0);
  p.ellipse(hx + 10.4, hy + 1, 2, 1.8, PAL.petal3);
  // Ink shine along the back
  p.ellipse(cx - 3, by - ry + 1.2, rx * 0.55, 1.8, PAL.steel1);
  p.ellipse(cx - 5, by - ry + 0.4, rx * 0.3, 1.2, PAL.steel2);
  // Eyes: bright jade glow
  p.ellipse(hx + 3.2, hy - 0.6, 2.2, 2.6, o.fierce ? PAL.amber4 : PAL.fox4);
  p.rect(hx + 3.6, hy - 1.4, 1.2, 2.8, PAL.ink0);
  if (o.fierce) {
    p.line(hx - 1, hy - 4.4, hx + 6.4, hy - 2.8, 1.6, PAL.ink1);
  }
  // Whiskers
  p.line(hx + 9, hy + 2.6, hx + 15, hy + 1.2, 1.1, PAL.steel2);
  p.line(hx + 9, hy + 3.4, hx + 14, hy + 5, 1.1, PAL.steel1);
  // Ink drips under the belly
  for (const [dx, dy, l] of [[-9, 5, 4], [2, 6, 3], [8, 5, 4]]) {
    p.rect(cx + dx, by + dy, 2, l - (stretch > 0 ? 1 : 0), PAL.ink0);
    p.rect(cx + dx, by + dy + l - 1, 2, 1.4, PAL.steel0);
  }
  // Teeth when lunging
  if (stretch > 0.3) {
    p.poly([[hx + 8, hy + 4], [hx + 10, hy + 7], [hx + 11, hy + 4]], PAL.paper);
    p.px(hx + 12, hy + 3, PAL.paper);
  }

  p.outline(PAL.night0, true);
  rim(p, PAL.steel3);
  return { canvas: p.canvas, ax: 30, ay: 45 };
}

function sumiFrames() {
  const run = [];
  for (let i = 0; i < 6; i++) {
    const ph = (i / 6) * TAU;
    run.push(sumi({ phase: ph, bob: -Math.round(Math.max(0, Math.sin(ph * 2)) * 1), stretch: 0.22 }));
  }
  return {
    idle: [
      sumi({ phase: 0, bob: 0 }),
      sumi({ phase: 0.6, bob: 0.4 }),
      sumi({ phase: 1.2, bob: 0 }),
      sumi({ phase: 1.8, bob: -0.4 }),
    ],
    run,
    windup: [
      sumi({ phase: 0.2, crouch: 1.2, stretch: 0.02, fierce: true, bob: 1 }),
      sumi({ phase: 0.2, crouch: 2.0, stretch: 0, fierce: true, bob: 1.6 }),
      sumi({ phase: 0.2, crouch: 2.8, stretch: 0, fierce: true, bob: 2.2 }),
      sumi({ phase: 0.2, crouch: 3.4, stretch: 0, fierce: true, bob: 2.8 }),
      sumi({ phase: 0.2, crouch: 3.8, stretch: 0, fierce: true, bob: 3.2 }),
    ],
    strike: [
      sumi({ phase: 0.8, stretch: 1.0, fierce: true, bob: -1 }),
      sumi({ phase: 1.4, stretch: 0.82, fierce: true, bob: 0 }),
      sumi({ phase: 2.2, stretch: 0.3, fierce: true, bob: 0.5 }),
    ],
  };
}

// ---------------------------------------------------------------------------
// Koi spirit — drifting air fish
// ---------------------------------------------------------------------------

function koi(o = {}) {
  const p = new Pen(72, 62);
  const cx = 35, cy = 30 + (o.bob || 0), tilt = o.tilt || 0;
  const ph = o.phase || 0;
  const arch = o.arch || 0; // >0 arches the back up (wind-up)
  const open = o.open || 0;
  const dart = o.dart || 0;
  const flip = o.flip || false;
  const kick = Math.sin(ph) * 6;

  // Tail: two flowing lobes that swing with the phase
  const tailX = cx - 19 + dart * 3;
  p.poly([[tailX + 4, cy], [tailX - 10, cy - 12 + kick], [tailX - 4, cy - 1], [tailX - 13, cy + 8 + kick * 0.5], [tailX + 4, cy + 4]], PAL.verm3);
  p.poly([[tailX + 2, cy - 1], [tailX - 8, cy - 9 + kick], [tailX - 4, cy - 1]], PAL.verm4);
  p.poly([[tailX + 2, cy + 2], [tailX - 10, cy + 7 + kick * 0.5], [tailX - 3, cy + 2]], PAL.verm2);
  // Dorsal fin
  p.poly([[cx - 8, cy - 10], [cx - 2, cy - 19 - arch * 4], [cx + 6, cy - 10]], PAL.paper);
  p.poly([[cx - 5, cy - 10], [cx - 1, cy - 16 - arch * 4], [cx + 2, cy - 10]], PAL.steel4);
  // Ventral fin
  p.poly([[cx - 2, cy + 8], [cx + 3, cy + 17], [cx + 8, cy + 8]], PAL.verm2);
  // Body: white with steel underside and vermilion patches
  p.ellipse(cx, cy, 20 + dart * 2, 11 - dart * 1.2, PAL.paper);
  p.ellipse(cx + 1, cy + 2.4, 18 + dart * 2, 8 - dart * 1, PAL.steel3);
  p.ellipse(cx + 2, cy + 4.4, 14, 5, PAL.steel2);
  // Vermilion markings
  p.poly([[cx + 1, cy - 10], [cx + 12, cy - 8], [cx + 13, cy + 2], [cx + 5, cy + 3], [cx - 1, cy - 2]], PAL.verm3);
  p.poly([[cx - 12, cy - 3], [cx - 4, cy - 7], [cx - 2, cy + 2], [cx - 8, cy + 6]], PAL.verm3);
  p.ellipse(cx + 7, cy - 4, 4, 2.4, PAL.verm4);
  p.ellipse(cx - 8, cy + 2, 3, 2.2, PAL.verm2);
  // Scales on the flank
  for (const sx of [cx - 4, cx + 3, cx + 9]) {
    p.arc(sx, cy + 1.4, 5.4, 5.4, 1.2, 0.6, 2.6, PAL.steel2);
  }
  // Gill line
  p.arc(cx + 12, cy + 0.6, 4.6, 7, 1.4, 2.6, 4.4, PAL.steel1);
  // Pectoral fin (near side, flutters)
  p.ellipse(cx + 6, cy + 7, 6, 2.6, PAL.paper);
  p.ellipse(cx + 7, cy + 8.6, 5, 1.6, PAL.steel3);
  // Head details: eye, mouth, whisker barbels
  p.ellipse(cx + 14, cy - 2.6, 3.2, 3.2, PAL.paper);
  p.ellipse(cx + 15, cy - 2.4, 2, 2.2, PAL.ink1);
  p.rect(cx + 13.8, cy - 3.8, 1.4, 1.4, PAL.paper);
  if (open) {
    p.ellipse(cx + 19.4, cy + 1.6, 3, 2.6, PAL.ink1);
    p.ellipse(cx + 20, cy + 2, 1.4, 1.2, PAL.verm2);
  } else {
    p.line(cx + 18, cy + 1.6, cx + 21, cy + 2.4, 1.4, PAL.verm1);
  }
  // Barbels
  p.taper(cx + 20, cy + 1, cx + 26, cy + 4 - kick * 0.3, 2, 1, PAL.amber3);
  p.taper(cx + 19, cy + 3, cx + 24, cy + 8 + kick * 0.3, 1.6, 0.9, PAL.amber2);

  p.outline(INK, true);
  rim(p, PAL.steel4);
  return { canvas: p.canvas, ax: 36, ay: 44 };
}

function koiFrames() {
  const swim = [];
  for (let i = 0; i < 4; i++) {
    const ph = (i / 4) * TAU;
    swim.push(koi({ phase: ph, bob: Math.round(Math.sin(ph * 1) * 2), tilt: Math.sin(ph) * 0.15 }));
  }
  return {
    swim,
    idle: [koi({ phase: 0, bob: 0 }), koi({ phase: 1.2, bob: 1 }), koi({ phase: 2.4, bob: 0 }), koi({ phase: 3.6, bob: -1 })],
    windup: [
      koi({ phase: 0.4, arch: 0.5, bob: -1, open: 0 }),
      koi({ phase: 0.8, arch: 0.9, bob: -2, open: 0 }),
      koi({ phase: 1.0, arch: 1.2, bob: -3, open: 0.5 }),
      koi({ phase: 1.2, arch: 1.4, bob: -3, open: 1 }),
      koi({ phase: 1.4, arch: 1.55, bob: -4, open: 1 }),
    ],
    strike: [
      koi({ phase: 0.4, dart: 1.1, bob: 1, open: 1 }),
      koi({ phase: 0.9, dart: 1.0, bob: 0.5, open: 1 }),
      koi({ phase: 1.8, dart: 0.4, bob: 0, open: 0.5 }),
    ],
  };
}

// ---------------------------------------------------------------------------
// Oni brute
// ---------------------------------------------------------------------------

function oni(o = {}) {
  const p = new Pen(124, 130);
  const cx = 60, gy = 124;
  const bob = o.bob || 0, lean = o.lean || 0, crouch = o.crouch || 0;
  const club = o.club ?? -0.95; // radians, -up ... +down
  const stride = o.stride || 0;
  const stepL = o.stepL || 0, stepR = o.stepR || 0;
  const eye = o.eye || 0; // 0 normal, 1 flare
  const by = gy - 58 - bob + crouch * 2;
  const bx = cx + lean;

  // Legs: thick, planted wide
  const legY = gy - 18;
  p.poly([[bx - 24, by + 22], [bx - 6, by + 24], [bx - 8 + stepL * 6, gy - 8 - stepL * 5], [bx - 26 + stepL * 5, gy - 5 - stepL * 5]], PAL.steel0);
  p.poly([[bx - 20, by + 24], [bx - 12, by + 24], [bx - 15 + stepL * 5, gy - 8 - stepL * 5], [bx - 23 + stepL * 5, gy - 6 - stepL * 5]], PAL.night3);
  p.poly([[bx + 8, by + 24], [bx + 26, by + 22], [bx + 28 + stepR * 5, gy - 5 - stepR * 5], [bx + 10 + stepR * 6, gy - 8 - stepR * 5]], PAL.steel0);
  p.poly([[bx + 14, by + 25], [bx + 26, by + 23], [bx + 28 + stepR * 5, gy - 6 - stepR * 5], [bx + 18 + stepR * 5, gy - 7 - stepR * 5]], PAL.night3);
  // Sandals + toes
  for (const [fx, lift] of [[bx - 20 + stepL * 5, stepL * 5], [bx + 21 + stepR * 5, stepR * 5]]) {
    p.ellipse(fx, gy - 4 - lift, 14, 6, PAL.ink1);
    p.rect(fx - 12, gy - 5 - lift, 24, 2, PAL.night3);
    p.ellipse(fx + 5, gy - 3 - lift, 3, 2, PAL.skin1);
  }
  // Sumo-style belly + torso
  p.ellipse(bx, by + 10, 30, 28, PAL.steel0);
  p.ellipse(bx - 3, by + 8, 27, 25, PAL.steel1);
  p.ellipse(bx - 10, by + 2, 15, 13, PAL.steel2);
  // Chest/scar
  p.line(bx - 10, by - 6, bx - 2, by + 2, 2, PAL.skin1);
  p.line(bx - 2, by + 2, bx + 4, by - 2, 2, PAL.skin1);
  // Vermilion belly band and rope (shimenawa style)
  p.poly([[bx - 29, by + 20], [bx + 29, by + 19], [bx + 27, by + 31], [bx + 8, by + 36], [bx - 12, by + 35], [bx - 29, by + 30]], PAL.verm2);
  p.poly([[bx + 4, by + 19], [bx + 29, by + 19], [bx + 27, by + 31], [bx + 10, by + 35]], PAL.verm1);
  p.rect(bx - 30, by + 19, 60, 4, PAL.amber1);
  p.rect(bx - 30, by + 19, 60, 1.4, PAL.amber3);
  for (let i = 0; i < 8; i++) {
    const rx = bx - 24 + i * 7;
    p.ellipse(rx, by + 24 + (i % 2), 2.4, 2.4, PAL.paper);
    p.px(rx - 0.5, by + 22.6 + (i % 2), PAL.amber4);
  }
  // Gold belly knot
  p.ellipse(bx + 2, by + 26, 6.4, 6.4, PAL.amber2);
  p.ellipse(bx, by + 24.4, 3.4, 3.4, PAL.amber4);
  p.arc(bx + 2, by + 26, 4.4, 4.4, 1.4, 0.4, 3.6, PAL.amber0);

  // Back shoulder (left) + arm with big fist
  p.ellipse(bx - 32, by - 16, 18, 17, PAL.steel0);
  p.ellipse(bx - 36, by - 22, 11, 9, PAL.steel1);
  p.poly([[bx - 48, by - 26], [bx - 52, by - 36], [bx - 42, by - 30], [bx - 38, by - 38], [bx - 34, by - 28]], PAL.steel0);
  p.poly([[bx - 44, by - 4], [bx - 28, by + 2], [bx - 32, by + 22], [bx - 48, by + 16]], PAL.steel0);
  p.poly([[bx - 44, by - 4], [bx - 36, by - 1], [bx - 40, by + 18], [bx - 48, by + 16]], PAL.steel1);
  p.ellipse(bx - 42, by + 24, 10, 9, PAL.steel1);
  p.ellipse(bx - 44, by + 22, 5.6, 5, PAL.steel2);
  p.rect(bx - 47, by + 24, 9, 2, PAL.night3);
  p.rect(bx - 46, by + 28, 9, 2, PAL.night3);

  // Front shoulder (right, club arm)
  const shX = bx + 30, shY = by - 16;
  p.ellipse(shX, shY, 20, 19, PAL.steel1);
  p.ellipse(shX - 4, shY - 5, 12, 10, PAL.steel2);
  // Spiked pauldron studs
  for (const [dx, dy] of [[-8, -14], [6, -17], [16, -8], [18, 6]]) {
    p.ellipse(shX + dx, shY + dy, 3, 3, PAL.amber2);
    p.ellipse(shX + dx - 0.6, shY + dy - 0.6, 1.4, 1.4, PAL.amber4);
  }
  // Club arm: hand position from club angle (shoulder-relative)
  const handX = shX + 18 + Math.cos(club) * 10;
  const handY = shY + 12 + Math.sin(club) * 8;
  p.poly([[shX - 4, shY + 4], [shX + 14, shY + 2], [handX - 2, handY + 2], [handX - 10, handY + 8]], PAL.steel1);
  p.poly([[shX + 2, shY + 5], [shX + 14, shY + 3], [handX - 4, handY + 4], [handX - 8, handY + 8]], PAL.steel0);
  // Kanabo club: iron rod with studs, drawn from hand along club angle
  const cd = [Math.cos(club), Math.sin(club)];
  const cn = [-cd[1], cd[0]];
  const hx0 = handX + cd[0] * 4, hy0 = handY + cd[1] * 4;
  const hx1 = handX + cd[0] * 12, hy1 = handY + cd[1] * 12;
  const tipX = handX + cd[0] * 58, tipY = handY + cd[1] * 58;
  const w0 = 7, w1 = 12;
  p.poly([[hx0 + cn[0] * w0, hy0 + cn[1] * w0], [tipX + cn[0] * w1, tipY + cn[1] * w1], [tipX + cd[0] * 4 + cn[0] * w1 * 0.7, tipY + cd[1] * 4 + cn[1] * w1 * 0.7], [tipX + cd[0] * 4 - cn[0] * w1 * 0.7, tipY + cd[1] * 4 - cn[1] * w1 * 0.7], [tipX - cn[0] * w1, tipY - cn[1] * w1], [hx0 - cn[0] * w0, hy0 - cn[1] * w0]], PAL.steel0);
  p.poly([[hx0 + cn[0] * w0, hy0 + cn[1] * w0], [tipX + cn[0] * w1, tipY + cn[1] * w1], [tipX + cd[0] * 4 + cn[0] * w1 * 0.7, tipY + cd[1] * 4 + cn[1] * w1 * 0.7], [tipX - cd[0] * 8 + cn[0] * w1 * 0.2, tipY - cd[1] * 8 + cn[1] * w1 * 0.2]], PAL.steel1);
  // Club studs
  for (let i = 1; i <= 5; i++) {
    const t = i / 5.6;
    const sx = handX + cd[0] * (12 + t * 50), sy = handY + cd[1] * (12 + t * 50);
    for (const side of [-1, 1]) {
      p.ellipse(sx + cn[0] * (w1 * 0.6) * side + cd[0] * 2, sy + cn[1] * (w1 * 0.6) * side + cd[1] * 2, 2.6, 2.6, PAL.amber2);
      p.px(sx + cn[0] * (w1 * 0.6) * side + cd[0] * 2 - 0.6, sy + cn[1] * (w1 * 0.6) * side + cd[1] * 2 - 0.6, PAL.amber4);
    }
    p.line(sx - cn[0] * 3.6, sy - cn[1] * 3.6, sx + cn[0] * 3.6, sy + cn[1] * 3.6, 1.4, PAL.steel2);
  }
  // Iron cap
  p.ellipse(tipX + cd[0] * 2, tipY + cd[1] * 2, w1 * 0.86, w1 * 0.7, PAL.steel1);
  p.ellipse(tipX + cd[0] * 1, tipY + cd[1] * 1, w1 * 0.5, w1 * 0.4, PAL.steel2);
  // Grip hand
  p.ellipse(handX, handY, 8.4, 8, PAL.steel1);
  p.ellipse(handX - 1, handY - 1, 4.6, 4, PAL.steel2);
  p.rect(handX - 6, handY - 1.4, 11, 2, PAL.night3);

  // Head
  const hx = bx + 1, hy = by - 40 - crouch * 0.5;
  // Hair mane behind
  p.ellipse(hx - 2, hy - 6, 21, 17, PAL.night3);
  p.ellipse(hx - 8, hy - 10, 15, 11, PAL.ink1);
  // Ears + face
  p.ellipse(hx, hy, 17, 15.4, PAL.steel1);
  p.ellipse(hx - 2, hy - 1.4, 15, 13.4, PAL.steel2);
  p.poly([[hx - 16, hy - 3], [hx - 26, hy - 10], [hx - 15, hy + 3]], PAL.steel1);
  p.poly([[hx + 15, hy - 3], [hx + 25, hy - 10], [hx + 15, hy + 3]], PAL.steel1);
  p.poly([[hx - 18, hy - 3], [hx - 24, hy - 8], [hx - 16, hy]], PAL.verm2);
  p.poly([[hx + 17, hy - 3], [hx + 23, hy - 8], [hx + 17, hy]], PAL.verm2);
  // Horns: twin gold crescents
  p.poly([[hx - 13, hy - 10], [hx - 18, hy - 28], [hx - 10, hy - 16], [hx - 4, hy - 22], [hx - 5, hy - 11]], PAL.amber2);
  p.poly([[hx - 13, hy - 11], [hx - 16, hy - 24], [hx - 11, hy - 16], [hx - 7, hy - 19]], PAL.amber4);
  p.poly([[hx + 8, hy - 11], [hx + 15, hy - 30], [hx + 15, hy - 15], [hx + 21, hy - 19], [hx + 17, hy - 9]], PAL.amber2);
  p.poly([[hx + 10, hy - 12], [hx + 15, hy - 26], [hx + 15, hy - 16], [hx + 19, hy - 18]], PAL.amber3);
  // Heavy brow ridge
  p.line(hx - 16, hy - 6, hx - 2, hy - 2, 3, PAL.night3);
  p.line(hx + 2, hy - 2, hx + 16, hy - 6, 3, PAL.night3);
  // Eyes: burning
  const eyeCol = eye ? PAL.verm4 : PAL.amber3;
  for (const side of [-1, 1]) {
    const ex = hx + side * 8, ey = hy + 1;
    p.ellipse(ex, ey, 4.6, 3.8, eyeCol);
    p.rect(ex - 1.6, ey - 1.6, 2.8, 4, PAL.ink1);
    p.rect(ex - 2.4, ey - 2, 1.6, 1.6, PAL.amber4);
  }
  // Nose ring
  p.ellipse(hx, hy + 7.6, 4.6, 3.4, PAL.steel0);
  p.ellipse(hx, hy + 6, 3, 2.2, PAL.ink1);
  // Mouth: wide underbite with tusks
  p.poly([[hx - 11, hy + 9], [hx + 11, hy + 9], [hx + 8, hy + 16], [hx - 7, hy + 16]], PAL.ink1);
  p.poly([[hx - 8, hy + 10], [hx - 5, hy + 19], [hx - 1, hy + 10]], PAL.paper);
  p.poly([[hx + 2, hy + 10], [hx + 6, hy + 19], [hx + 9, hy + 10]], PAL.paper);
  p.rect(hx - 4, hy + 12, 3, 2, PAL.verm2);
  p.rect(hx + 2, hy + 12, 3, 2, PAL.verm2);
  // Topknot
  p.ellipse(hx + 2, hy - 20, 6.4, 5.4, PAL.night3);
  p.rect(hx, hy - 26, 4, 6, PAL.amber2);
  p.ellipse(hx + 2, hy - 16, 2.4, 2.4, PAL.amber2);

  p.outline(INK, true);
  rim(p, PAL.steel3);
  return { canvas: p.canvas, ax: 60, ay: 126 };
}

function oniFrames() {
  return {
    idle: [
      oni({ bob: 0, club: -0.95, eye: 0 }),
      oni({ bob: -1.5, club: -0.9, eye: 0 }),
      oni({ bob: 0.5, club: -1.0, eye: 0 }),
    ],
    step: [
      oni({ bob: -1, club: -0.95, stepL: 1, eye: 0 }),
      oni({ bob: 0, club: -0.9, stepL: 0.2, stepR: 0.2, eye: 0 }),
      oni({ bob: -1, club: -0.9, stepR: 1, eye: 0 }),
      oni({ bob: 0, club: -0.95, stepL: 0.2, stepR: 0.2, eye: 0 }),
    ],
    windup: [
      oni({ club: -1.25, lean: -1, crouch: 1, eye: 1, bob: 1 }),
      oni({ club: -1.55, lean: -2, crouch: 1, eye: 1, bob: 1.5 }),
      oni({ club: -1.8, lean: -3, crouch: 2, eye: 1, bob: 2 }),
      oni({ club: -2.0, lean: -4, crouch: 2, eye: 1, bob: 2.3 }),
      oni({ club: -2.15, lean: -5, crouch: 2, eye: 1, bob: 2.5, stepL: 1 }),
    ],
    strike: [
      oni({ club: 0.55, lean: 6, crouch: 4, eye: 1, bob: 2 }),
      oni({ club: 0.62, lean: 5, crouch: 4, eye: 1, bob: 2 }),
      oni({ club: 0.2, lean: 3, crouch: 2, eye: 0, bob: 1 }),
    ],
  };
}

// ---------------------------------------------------------------------------
// Generated yokai cutouts (4.5): idle + strike PNGs cut from Bing Image
// Creator green-screen output. buildYokaiFrames() prefers these when loaded
// and falls back to the Pen generators above when ?noart is used.
// ---------------------------------------------------------------------------

const YOKAI_CFG = {
  chochin: { w: 104, h: 104, ax: 52, ay: 96 },
  kasa: { w: 128, h: 120, ax: 64, ay: 112 },
  sumi: { w: 96, h: 64, ax: 48, ay: 56 },
  koi: { w: 160, h: 96, ax: 80, ay: 86 },
  oni: { w: 200, h: 152, ax: 100, ay: 146 },
};
const YOKAI_IMG = {};

export function registerYokaiPose(kind, role, img) {
  if (!img || !img.width) return;
  if (!YOKAI_IMG[kind]) YOKAI_IMG[kind] = {};
  YOKAI_IMG[kind][role] = img;
}

export function hasGeneratedYokai() {
  return Object.keys(YOKAI_CFG).every((k) => YOKAI_IMG[k] && YOKAI_IMG[k].idle);
}

function yokaiFrame(img, cfg) {
  const c = document.createElement('canvas');
  c.width = cfg.w; c.height = cfg.h;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(img, 0, 0);
  return { canvas: c, ax: cfg.ax, ay: cfg.ay };
}

function yokaiTransform(spr, cfg, o = {}) {
  const angle = o.angle || 0, dx = o.dx || 0, dy = o.dy || 0;
  const sx = o.sx ?? 1, sy = o.sy ?? 1;
  if (!angle && !dx && !dy && sx === 1 && sy === 1 && !o.skew) return spr;
  const c = document.createElement('canvas');
  c.width = cfg.w; c.height = cfg.h;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.translate(cfg.ax + dx, cfg.ay + dy);
  g.rotate(angle);
  if (o.skew) g.transform(1, 0, o.skew, 1, 0, 0);
  g.scale(sx, sy);
  g.translate(-cfg.ax, -cfg.ay);
  g.drawImage(spr.canvas, 0, 0);
  return { canvas: c, ax: cfg.ax, ay: cfg.ay };
}

// ---------------------------------------------------------------------------
// Tengu — wind-crow archer (new in 7.1)
// ---------------------------------------------------------------------------

function tengu(o = {}) {
  const p = new Pen(78, 90);
  const cx = 39, gy = 86;
  const bob = o.bob || 0, flap = o.flap || 0, lean = o.lean || 0, open = o.open || 0;
  const bx = cx + lean, by = gy - 42 + bob;
  // Geta + taloned feet
  p.rect(bx - 11, gy - 14, 5, 10, PAL.ink1); p.rect(bx + 5, gy - 14, 5, 10, PAL.ink1);
  p.rect(bx - 16, gy - 5, 12, 4, PAL.ink0); p.rect(bx + 3, gy - 5, 12, 4, PAL.ink0);
  p.rect(bx - 15, gy - 5, 10, 2, PAL.verm3); p.rect(bx + 4, gy - 5, 10, 2, PAL.verm3);
  // Wings behind
  for (const side of [-1, 1]) {
    const wy = -flap * 12;
    p.poly([[bx + side * 9, by - 4], [bx + side * 30, by - 20 + wy], [bx + side * 36, by - 4 + wy * 0.5], [bx + side * 28, by + 10], [bx + side * 13, by + 7]], PAL.night2);
    p.poly([[bx + side * 11, by - 2], [bx + side * 28, by - 15 + wy], [bx + side * 32, by - 4 + wy * 0.5], [bx + side * 22, by + 5]], PAL.steel1);
    p.line(bx + side * 14, by, bx + side * 28, by - 12 + wy, 1.4, PAL.steel3);
    p.line(bx + side * 16, by + 4, bx + side * 29, by - 4 + wy * 0.5, 1.2, PAL.steel2);
  }
  // Haori body
  p.poly([[bx - 13, by - 12], [bx + 13, by - 12], [bx + 17, gy - 12], [bx - 17, gy - 12]], PAL.night3);
  p.poly([[bx - 9, by - 10], [bx + 9, by - 10], [bx + 11, gy - 14], [bx - 11, gy - 14]], PAL.steel1);
  p.rect(bx - 15, by + 13, 30, 3, PAL.paper);
  p.rect(bx - 2, by + 11, 4, 7, PAL.amber3);
  // Vermilion scarf streaming behind
  p.poly([[bx + 6, by - 9], [bx + 27, by - 12 + lean * 0.6], [bx + 31, by - 5 + lean * 0.4], [bx + 8, by - 3]], PAL.verm2);
  p.poly([[bx + 8, by - 8], [bx + 25, by - 9 + lean * 0.6], [bx + 27, by - 5 + lean * 0.4], [bx + 8, by - 4]], PAL.verm3);
  // Robe fold lines + sleeve cuff
  p.line(bx - 8, by - 4, bx - 10, gy - 16, 1.3, PAL.night2);
  p.line(bx + 7, by - 2, bx + 10, gy - 16, 1.3, PAL.night2);
  p.rect(bx + 9, by + 2, 8, 6, PAL.ink1); p.rect(bx + 10, by + 3, 6, 4, PAL.verm2);
  // Leaf fan (tessen): larger open fan with ribs and gust trail
  const fanCol = open ? PAL.fox3 : PAL.fox2;
  p.rect(bx + 13, by + 3, 2, 14, PAL.amber1);
  p.poly([[bx + 14, by + 4], [bx + 27, by - 11], [bx + 37, by - 2], [bx + 31, by + 12], [bx + 17, by + 11]], fanCol);
  p.poly([[bx + 17, by + 4], [bx + 27, by - 7], [bx + 33, by - 1], [bx + 29, by + 8], [bx + 20, by + 8]], PAL.fox4);
  for (let i = 0; i < 5; i++) p.line(bx + 15, by + 6, bx + 19 + i * 4, by - 7 + i * 4, 1, PAL.ink1);
  if (open > 0.6) {
    p.line(bx + 34, by - 8, bx + 42, by - 12, 1.4, PAL.fox3);
    p.line(bx + 36, by - 2, bx + 45, by - 3, 1.4, PAL.fox4);
    p.line(bx + 34, by + 5, bx + 42, by + 8, 1.2, PAL.fox2);
  }
  // Crow mask head with long tengu nose + white beard
  p.ellipse(bx, by - 21, 12, 11, PAL.verm2);
  p.ellipse(bx - 3, by - 23, 8, 7, PAL.verm3);
  p.poly([[bx + 2, by - 24], [bx + 29 + open * 3, by - 18], [bx + 25 + open * 3, by - 13], [bx + 2, by - 13]], PAL.verm3);
  p.poly([[bx + 3, by - 23], [bx + 27 + open * 3, by - 18], [bx + 3, by - 16]], PAL.verm4);
  p.line(bx + 5, by - 20, bx + 24 + open * 3, by - 17, 1.5, PAL.verm2);
  p.ellipse(bx + 25 + open * 3, by - 15, 1.8, 1.8, PAL.ink1);
  p.poly([[bx - 12, by - 29], [bx + 3, by - 27], [bx - 3, by - 23], [bx - 12, by - 24]], PAL.ink1);
  p.ellipse(bx - 6, by - 24, 3.4, 2.6, PAL.amber4); p.ellipse(bx + 4, by - 24, 2.8, 2.2, PAL.amber4);
  p.rect(bx - 7, by - 25, 2, 3, PAL.ink0); p.rect(bx + 3, by - 25, 2, 3, PAL.ink0);
  // White yamabushi beard tufts
  p.poly([[bx - 7, by - 11], [bx - 10, by - 1], [bx - 4, by - 6]], PAL.paper);
  p.poly([[bx + 1, by - 11], [bx, by + 1], [bx + 6, by - 7]], PAL.steel4);
  p.poly([[bx + 7, by - 12], [bx + 10, by - 3], [bx + 12, by - 9]], PAL.paper);
  p.ellipse(bx - 1, by - 31, 8, 5, PAL.ink1);
  p.rect(bx - 2, by - 39, 4, 8, PAL.ink0);
  p.rect(bx - 6, by - 36, 3, 3, PAL.verm3); p.rect(bx + 3, by - 36, 3, 3, PAL.verm3);
  p.ellipse(bx, by - 40, 3.2, 3.2, PAL.amber3);
  p.px(bx, by - 41, PAL.paper);
  p.outline(INK, true);
  rim(p, PAL.steel3);
  return { canvas: p.canvas, ax: 39, ay: 86 };
}

function tenguFrames() {
  const idle = [
    tengu({ bob: 0, flap: 0 }), tengu({ bob: -1, flap: 0.25 }),
    tengu({ bob: -2, flap: 0.45 }), tengu({ bob: -1, flap: 0.2 }),
  ];
  const chase = [
    tengu({ bob: -3, flap: 1, lean: -1 }), tengu({ bob: -1, flap: 0.4, lean: 0 }),
    tengu({ bob: -3, flap: -0.5, lean: 1 }), tengu({ bob: -1, flap: 0.2, lean: 0 }),
  ];
  const windup = [
    tengu({ flap: 0.3, lean: -1 }), tengu({ flap: 0.6, lean: -2 }),
    tengu({ flap: 0.9, lean: -3, open: 0.3 }), tengu({ flap: 1.1, lean: -4, open: 0.6, bob: -2 }),
    tengu({ flap: 1.3, lean: -5, open: 0.9, bob: -3 }), tengu({ flap: 1.4, lean: -5, open: 1.2, bob: -3 }),
    tengu({ flap: 0.2, lean: 3, open: 1.5, bob: 0 }),
  ];
  const strike = [
    tengu({ flap: -0.4, lean: 4, open: 1.4 }), tengu({ flap: -0.7, lean: 5, open: 1.2 }),
    tengu({ flap: -0.4, lean: 4, open: 1.0 }), tengu({ flap: 0, lean: 2, open: 0.7 }),
    tengu({ flap: 0.2, lean: 1, open: 0.3 }),
  ];
  return { idle, chase, windup, strike };
}

// ---------------------------------------------------------------------------
// Nekomata — twin-tailed pouncer (new in 7.1)
// ---------------------------------------------------------------------------

function nekomata(o = {}) {
  const p = new Pen(88, 78);
  const cx = 44, gy = 74;
  const bob = o.bob || 0, stride = o.stride || 0, tilt = o.tilt || 0, crouch = o.crouch || 0, stretch = o.stretch || 0;
  const by = gy - 22 + bob + crouch * 4;
  // Twin tails arcing up behind
  for (const [dx, dir] of [[-15, -1], [-8, -1]]) {
    p.ellipse(cx + dx - 8, by - 20, 4.6, 14, PAL.night2);
    p.ellipse(cx + dx - 12, by - 34 - (o.tail || 0), 6.5, 6.5, PAL.night2);
    p.ellipse(cx + dx - 12, by - 35 - (o.tail || 0), 3.6, 3.6, PAL.verm3);
    p.ellipse(cx + dx - 8, by - 20, 2.2, 10, PAL.steel1);
    p.rect(cx + dx - 11, by - 22, 7, 2, PAL.steel2);
    p.rect(cx + dx - 10, by - 14, 7, 2, PAL.ink1);
  }
  // Legs + paws
  const legY = gy - 15;
  for (const [lx, lift] of [[-17, stride], [-8, -stride], [8, -stride], [17, stride]]) {
    p.rect(cx + lx - 2, legY + bob, 5, 13 - Math.max(0, lift), PAL.night2);
    p.ellipse(cx + lx + 1, gy - 2, 5, 3, PAL.night2);
    p.rect(cx + lx - 2, gy - 3, 7, 2, PAL.steel1);
    p.px(cx + lx + 4, gy - 2, PAL.paper);
  }
  // Sleek body
  p.ellipse(cx + 2, by, 22 + stretch, 13 - stretch * 0.25, PAL.ink1);
  p.ellipse(cx + 2, by - 1, 20 + stretch, 11 - stretch * 0.25, PAL.night2);
  p.ellipse(cx, by - 4, 14 + stretch * 0.6, 6, PAL.steel1);
  p.ellipse(cx + 6, by + 4, 12, 5, PAL.steel0);
  // Fur tufts, belly highlight, ribs / flank stripes
  p.poly([[cx - 18, by - 8], [cx - 25, by - 4], [cx - 17, by - 1]], PAL.night2);
  p.poly([[cx + 18, by - 8], [cx + 24, by - 4], [cx + 17, by]], PAL.night2);
  p.ellipse(cx, by + 7, 13, 4, PAL.steel3);
  for (let i = 0; i < 4; i++) p.line(cx - 12 + i * 7, by - 10, cx - 8 + i * 7, by + 3, 1.5, PAL.ink1);
  p.line(cx - 15, by + 8, cx + 15, by + 8, 1, PAL.ink1);
  // paw claws
  for (const lx of [-17, -8, 8, 17]) { p.px(cx + lx + 5, gy - 3, PAL.paper); p.px(cx + lx + 6, gy - 2, PAL.steel4); }
  // Head (faces right)
  const hx = cx + 22 - tilt * 4 + stretch * 4, hy = gy - 37 + bob - tilt * 3;
  p.ellipse(hx, hy, 13, 12, PAL.night2);
  p.ellipse(hx + 2, hy + 1, 10, 9, PAL.steel1);
  // Ears
  p.poly([[hx - 10, hy - 8], [hx - 13, hy - 23], [hx - 1, hy - 12]], PAL.night2);
  p.poly([[hx + 4, hy - 11], [hx + 10, hy - 24], [hx + 14, hy - 8]], PAL.night2);
  p.poly([[hx - 9, hy - 10], [hx - 10, hy - 20], [hx - 3, hy - 13]], PAL.petal2);
  p.poly([[hx + 6, hy - 12], [hx + 10, hy - 21], [hx + 12, hy - 10]], PAL.petal2);
  // Muzzle
  p.ellipse(hx + 9, hy + 4, 7, 5, PAL.paper);
  p.ellipse(hx + 11, hy + 2, 2.4, 1.8, PAL.verm3);
  p.line(hx + 11, hy + 4, hx + 7, hy + 7, 1.2, PAL.ink1); p.line(hx + 11, hy + 4, hx + 15, hy + 7, 1.2, PAL.ink1);
  // Eyes: heterochromia amber + jade, slit pupils
  p.poly([[hx - 4, hy - 3], [hx + 4, hy - 2], [hx + 2, hy + 2], [hx - 4, hy + 1]], PAL.amber4);
  p.poly([[hx + 6, hy - 2], [hx + 13, hy - 3], [hx + 12, hy + 1], [hx + 6, hy + 2]], PAL.fox3);
  p.rect(hx - 1, hy - 3, 2, 5, PAL.ink0); p.rect(hx + 9, hy - 3, 2, 5, PAL.ink0);
  p.poly([[hx - 5, hy - 6], [hx + 4, hy - 4], [hx + 3, hy - 3]], PAL.ink1);
  p.poly([[hx + 6, hy - 4], [hx + 15, hy - 6], [hx + 13, hy - 4]], PAL.ink1);
  // Collar + bell + mane ruff
  p.poly([[hx - 13, hy + 6], [hx - 17, hy + 12], [hx - 8, hy + 11]], PAL.steel4);
  p.poly([[hx + 2, hy + 10], [hx + 9, hy + 15], [hx + 11, hy + 8]], PAL.paper);
  p.rect(hx - 10, hy + 9, 19, 4, PAL.verm2);
  p.rect(hx - 10, hy + 9, 19, 1, PAL.verm3);
  p.ellipse(hx - 1, hy + 14, 3.8, 3.8, PAL.amber3); p.ellipse(hx - 1, hy + 14, 2.2, 2.2, PAL.amber4); p.px(hx - 2, hy + 13, PAL.paper);
  // Whiskers
  p.line(hx + 12, hy + 5, hx + 21, hy + 2, 0.8, PAL.steel4); p.line(hx + 12, hy + 6, hx + 21, hy + 8, 0.8, PAL.steel4);
  p.outline(INK, true);
  rim(p, PAL.steel4);
  return { canvas: p.canvas, ax: 44, ay: 74 };
}

function nekomataFrames() {
  const idle = [
    nekomata({ bob: 0 }), nekomata({ bob: -1, tail: 1 }),
    nekomata({ bob: -2, tail: 2 }), nekomata({ bob: -1, tail: 1 }),
  ];
  const run = [
    nekomata({ bob: -2, stride: 3, tilt: 0.4, stretch: 2 }), nekomata({ bob: -1, stride: -3, tilt: 0.2, stretch: 1 }),
    nekomata({ bob: -2, stride: 3, tilt: 0.4, stretch: 2 }), nekomata({ bob: -1, stride: -3, tilt: 0.2, stretch: 1 }),
  ];
  const windup = [
    nekomata({ crouch: 0.4, tilt: -0.3, stretch: -1 }), nekomata({ crouch: 0.8, tilt: -0.5, stretch: -2 }),
    nekomata({ crouch: 1.1, tilt: -0.7, stretch: -3, tail: 1 }), nekomata({ crouch: 1.3, tilt: -0.8, stretch: -4, tail: 2 }),
    nekomata({ crouch: 1.5, tilt: -0.9, stretch: -5, tail: 2 }), nekomata({ crouch: 1.6, tilt: -1.0, stretch: -6, tail: 3 }),
    nekomata({ crouch: 1.0, tilt: 0.5, stretch: 4, tail: 3 }),
  ];
  const strike = [
    nekomata({ bob: -2, tilt: 0.8, stretch: 6, stride: 4 }), nekomata({ bob: -2, tilt: 1.0, stretch: 7, stride: 5 }),
    nekomata({ bob: -1, tilt: 0.8, stretch: 6, stride: 4 }), nekomata({ bob: 0, tilt: 0.5, stretch: 4, stride: 2 }),
    nekomata({ bob: 0, tilt: 0.2, stretch: 2, stride: 1 }),
  ];
  return { idle, run, windup, strike };
}

function generatedYokai(kind) {
  const cfg = YOKAI_CFG[kind];
  const poses = YOKAI_IMG[kind];
  if (!poses || !poses.idle) return null;
  const idle = yokaiFrame(poses.idle, cfg);
  const strike = poses.strike ? yokaiFrame(poses.strike, cfg) : idle;
  const fx = (spr, o) => yokaiTransform(spr, cfg, o);
  const idleFrames = [
    idle,
    fx(idle, { angle: 0.012, dy: -1 }),
    fx(idle, { angle: 0.004, sx: 1.015, sy: 0.985 }),
    fx(idle, { angle: -0.004 }),
    fx(idle, { angle: -0.012, dy: -1 }),
    fx(idle, { angle: -0.005, sx: 0.995, sy: 1.005 }),
  ];
  // Wind-up coils the idle silhouette; the strike drawing only appears at
  // contact instead of popping in mid-wind-up.
  const windup = [
    idle,
    fx(idle, { angle: -0.02, sx: 1.015, sy: 0.985 }),
    fx(idle, { angle: -0.03, sx: 1.03, sy: 0.97, dy: -1 }),
    fx(idle, { angle: -0.08, sx: 0.94, sy: 1.05 }),
    fx(idle, { angle: -0.11, sx: 0.95, sy: 1.07, dy: -1 }),
    fx(idle, { angle: -0.06, sx: 0.98, sy: 1.04, dy: -1 }),
    // final wind-up drawing is an opaque smear right before the strike lands
    fx(idle, { angle: 0.09, dx: 2, sx: 1.12, sy: 0.93, skew: -0.14 }),
  ];
  const strikeFrames = [
    strike,
    fx(strike, { angle: 0.04, dx: 1, sx: 1.015, sy: 0.985 }),
    fx(strike, { angle: 0.07, dx: 2, dy: 1, sx: 1.02, sy: 0.98 }),
    fx(strike, { angle: 0.11, dx: 2, dy: 2, sx: 0.98, sy: 0.97 }),
    fx(idle, { angle: 0.04, dy: 1 }),
  ];
  const bounce = (n, amp) => {
    const out = [];
    for (let i = 0; i < n; i++) {
      const ph = (i / n) * TAU, s = Math.sin(ph);
      out.push(fx(idle, {
        angle: s * 0.03, dy: -Math.round(Math.abs(s) * amp),
        sx: 1 + (s > 0 ? s * 0.025 : 0), sy: 1 - Math.abs(s) * 0.025,
      }));
    }
    return out;
  };
  const base = { idle: idleFrames, windup, strike: strikeFrames };
  if (kind === 'chochin') return { ...base, chase: bounce(4, 4) };
  if (kind === 'kasa') return { ...base, chase: bounce(4, 5), open: [strike, fx(strike, { angle: 0.05, dy: 1 })] };
  if (kind === 'sumi') {
    const run = [];
    for (let i = 0; i < 6; i++) {
      const ph = (i / 6) * TAU, s = Math.sin(ph);
      run.push(fx(idle, { angle: s * 0.05, dy: -Math.round(Math.abs(s) * 2), sx: 1 + s * 0.035, sy: 1 - Math.abs(s) * 0.025 }));
    }
    return { ...base, run };
  }
  if (kind === 'koi') {
    const swim = [];
    for (let i = 0; i < 4; i++) {
      const ph = (i / 4) * TAU, s = Math.sin(ph);
      swim.push(fx(idle, { angle: s * 0.09, dy: -Math.round(s * 2), sy: 1 + s * 0.04 }));
    }
    return { ...base, swim };
  }
  // oni
  const step = [];
  for (let i = 0; i < 4; i++) {
    const ph = (i / 4) * TAU, s = Math.sin(ph);
    step.push(fx(idle, { angle: s * 0.035, dy: -Math.round(Math.abs(s) * 2), dx: Math.round(s * 1) }));
  }
  return { ...base, step };
}

export function buildYokaiFrames() {
  const procedural = {
    chochin: chochinFrames(),
    kasa: kasaFrames(),
    sumi: sumiFrames(),
    koi: koiFrames(),
    oni: oniFrames(),
    tengu: tenguFrames(),
    nekomata: nekomataFrames(),
  };
  const out = {};
  for (const kind of Object.keys(procedural)) {
    const gen = generatedYokai(kind);
    out[kind] = gen || procedural[kind];
  }
  return out;
}
