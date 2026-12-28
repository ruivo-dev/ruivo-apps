// Boss frame generators: the Bell Widow (calm + enraged) and the Ink Crane
// (calm + enraged, four wing beats + dive). The Mirror Thief reuses Hina's
// thief-palette frames from hina.js.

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
    return (d[i] + d[i + 1] + d[i + 2]) > 170;
  }, col);
}

// ---------------------------------------------------------------------------
// The Bell Widow
// ---------------------------------------------------------------------------

function widow(o = {}) {
  const p = new Pen(204, 158);
  p.g.translate(38, 0);
  const cx = 68, gy = 150;
  const float = o.float || 0, sway = o.sway || 0, lean = o.lean || 0;
  const tilt = o.tilt || 0, rage = Boolean(o.rage);
  const mallet = o.mallet ?? -0.55; // radians; 0 right, positive down
  const gaze = o.gaze || 0;
  const bx = cx + lean;
  const top = 46 + float;
  const by = top + 78 + (o.crouch || 0);

  const robeA = rage ? PAL.verm0 : PAL.night3;
  const robeB = rage ? PAL.verm1 : PAL.night2;
  const robeC = rage ? PAL.verm2 : PAL.night3;
  const robeHi = rage ? PAL.verm2 : PAL.steel0;
  const bellA = rage ? PAL.verm2 : PAL.amber2;
  const bellB = rage ? PAL.verm3 : PAL.amber3;
  const bellC = rage ? PAL.verm1 : PAL.amber1;
  const bellHi = rage ? PAL.verm4 : PAL.amber4;
  const eyeC = rage ? PAL.verm4 : PAL.amber4;

  // Trailing veil ribbons behind.
  for (const [dx, len, ph, col, wid] of [[-18, 68, -0.3, robeB, 14], [-24, 58, 0.4, robeA, 11]]) {
    const pts = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      pts.push([bx + dx + Math.sin(ph + t * 3.2 + sway * 0.5) * (8 + t * 10) - t * 14, top + 6 + t * len]);
    }
    for (let i = 0; i < 6; i++) p.taper(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], wid * (1 - i * 0.1), wid * (1 - (i + 1) * 0.1), col);
  }

  // Left sleeve: wide hanging bell sleeve with sway.
  const lsx = bx - 26, lsy = top + 24;
  const lhx = bx - 44 + sway * 2, lhy = top + 64 + sway;
  p.poly([[lsx, lsy], [lsx - 22, lsy + 12], [lhx - 16, lhy - 4], [lhx + 2, lhy + 12], [lhx + 16, lhy + 2], [lsx + 4, lsy + 22]], robeA);
  p.poly([[lsx, lsy], [lsx - 20, lsy + 12], [lhx - 15, lhy - 2], [lhx - 4, lhy + 6], [lsx - 4, lsy + 22]], robeB);
  p.poly([[lsx - 2, lsy + 4], [lsx - 12, lsy + 10], [lhx - 12, lhy], [lhx - 6, lhy + 2]], robeHi);
  p.poly([[lhx - 16, lhy - 4], [lhx + 2, lhy + 12], [lhx + 4, lhy + 8], [lhx - 13, lhy - 7]], PAL.amber1);
  p.ellipse(lhx + 6, lhy + 10, 5, 5, PAL.skin1);
  for (const [ox, oy] of [[8, 2], [12, 6], [2, 8]]) p.ellipse(lhx + ox + 2, lhy + oy + 4, 2, 2, PAL.skin2);

  // Kimono body: tall lacquer bell silhouette.
  const hemY = gy - 4;
  p.poly([[bx - 22, top + 24], [bx + 22, top + 24], [bx + 34, top + 52], [bx + 48 + sway, hemY - 8], [bx + 38 + sway, hemY + 2], [bx + 20, hemY - 4], [bx + 6 + sway, hemY + 4], [bx - 10, hemY - 2], [bx - 26 + sway, hemY + 2], [bx - 46 + sway, hemY - 10], [bx - 32, top + 54]], robeA);
  // Lit left panel
  p.poly([[bx - 22, top + 26], [bx - 4, top + 26], [bx - 2, top + 62], [bx - 10, hemY - 4], [bx - 26 + sway, hemY], [bx - 44 + sway, hemY - 10], [bx - 30, top + 54]], robeC);
  p.poly([[bx - 20, top + 30], [bx - 10, top + 30], [bx - 12, top + 62], [bx - 20, hemY - 12], [bx - 28 + sway, hemY - 4], [bx - 34, top + 56]], robeHi);
  // Deep shadow folds on the right
  p.poly([[bx + 10, top + 28], [bx + 22, top + 24], [bx + 34, top + 52], [bx + 48 + sway, hemY - 8], [bx + 38 + sway, hemY + 2], [bx + 24, hemY - 2], [bx + 22, top + 68]], rage ? PAL.verm0 : PAL.night2);
  p.poly([[bx + 26, top + 58], [bx + 34, top + 56], [bx + 46 + sway, hemY - 10], [bx + 34 + sway, hemY - 2]], rage ? PAL.ink1 : PAL.ink1);
  p.line(bx + 4, top + 32, bx + 4, hemY - 4, 2, rage ? PAL.verm0 : PAL.night1);
  p.line(bx - 6, top + 48, bx - 12, hemY - 6, 2, rage ? PAL.verm0 : PAL.night1);
  // Gold hem
  p.poly([[bx - 46 + sway, hemY - 10], [bx + 48 + sway, hemY - 8], [bx + 46 + sway, hemY - 3], [bx - 44 + sway, hemY - 5]], PAL.amber1);
  p.line(bx - 44 + sway, hemY - 9, bx + 45 + sway, hemY - 7, 1.6, PAL.amber3);
  // Wave pattern on the skirt
  for (const [px, py, rr] of [[-22, hemY - 22, 5], [-4, hemY - 18, 4], [18, hemY - 20, 6], [34, hemY - 24, 4], [-30, hemY - 36, 4], [10, hemY - 34, 4], [28, hemY - 38, 5]]) {
    p.arc(bx + px + sway * 0.5, py, rr, rr * 0.8, 1.6, 0.2, Math.PI - 0.2, rage ? PAL.amber2 : PAL.amber1);
    p.arc(bx + px + sway * 0.5, py + 3, rr * 0.6, rr * 0.5, 1.4, 0.4, Math.PI - 0.4, rage ? PAL.amber3 : PAL.amber2);
  }
  // Obi sash + knot + jewel
  p.poly([[bx - 22, top + 46], [bx + 24, top + 44], [bx + 26, top + 60], [bx - 24, top + 62]], rage ? PAL.verm2 : PAL.amber1);
  p.poly([[bx - 22, top + 46], [bx + 24, top + 44], [bx + 24, top + 48], [bx - 22, top + 50]], PAL.amber3);
  p.poly([[bx - 24, top + 58], [bx + 26, top + 56], [bx + 26, top + 60], [bx - 24, top + 62]], PAL.amber0);
  p.ellipse(bx + 2, top + 53, 8, 8, PAL.amber2);
  p.ellipse(bx + 2, top + 53, 5.6, 5.6, rage ? PAL.verm3 : PAL.verm2);
  p.ellipse(bx, top + 51, 2.6, 2.6, PAL.verm4);
  p.line(bx - 4, top + 51, bx + 6, top + 56, 1.4, PAL.amber4);

  // Right sleeve (mallet arm): shoulder -> sleeve bulging -> hand
  const rsx = bx + 24, rsy = top + 24;
  const md = [Math.cos(mallet), Math.sin(mallet)];
  const mn = [-md[1], md[0]];
  const handX = rsx + 22 + md[0] * 9 + sway;
  const handY = rsy + 30 + md[1] * 7 - 4;
  p.poly([[rsx, rsy], [rsx + 22, rsy + 8], [handX + 8, handY - 6], [handX + 4, handY + 10], [rsx + 10, rsy + 26], [rsx - 6, rsy + 18]], robeB);
  p.poly([[rsx, rsy], [rsx + 18, rsy + 8], [handX + 2, handY - 6], [handX - 2, handY + 2], [rsx + 2, rsy + 20]], robeHi);
  p.poly([[handX + 8, handY - 6], [handX + 4, handY + 10], [handX + 1, handY + 7], [handX + 4, handY - 8]], PAL.amber2);
  p.ellipse(handX + 1, handY + 2, 5.4, 5.2, PAL.skin1);
  p.ellipse(handX, handY + 1, 3, 3, PAL.skin2);
  // Sleeve cord
  p.rect(rsx + 6, rsy + 14, 4, 4, PAL.amber2);
  p.rect(rsx + 7, rsy + 18, 2, 8, PAL.amber1);

  // Temple striker (giant lacquer mallet)
  const hx = handX + 1, hy = handY + 2;
  const grip0 = [hx - md[0] * 10, hy - md[1] * 10];
  const headC = [hx + md[0] * 46, hy + md[1] * 46];
  // Shaft
  p.taper(grip0[0], grip0[1], headC[0], headC[1], 7, 9, PAL.verm1);
  p.taper(grip0[0], grip0[1], headC[0], headC[1], 3, 4, PAL.verm2);
  p.line(grip0[0] + mn[0] * 2, grip0[1] + mn[1] * 2, headC[0] + mn[0] * 2, headC[1] + mn[1] * 2, 1.4, PAL.verm3);
  // Wrapping rings
  for (let i = 1; i <= 4; i++) {
    const t = i / 5;
    const rx0 = grip0[0] + (headC[0] - grip0[0]) * t, ry0 = grip0[1] + (headC[1] - grip0[1]) * t;
    p.line(rx0 - mn[0] * 4, ry0 - mn[1] * 4, rx0 + mn[0] * 4, ry0 + mn[1] * 4, 1.6, PAL.amber2);
  }
  // Mallet head: heavy steel block, perpendicular to shaft
  const hl = 23, hw = 15;
  const corners = [
    [headC[0] + md[0] * hw + mn[0] * hl, headC[1] + md[1] * hw + mn[1] * hl],
    [headC[0] - md[0] * hw + mn[0] * hl, headC[1] - md[1] * hw + mn[1] * hl],
    [headC[0] - md[0] * hw - mn[0] * hl, headC[1] - md[1] * hw - mn[1] * hl],
    [headC[0] + md[0] * hw - mn[0] * hl, headC[1] + md[1] * hw - mn[1] * hl],
  ];
  p.poly(corners, PAL.steel1);
  p.poly([corners[0], corners[1], [headC[0] - md[0] * (hw - 6) + mn[0] * hl, headC[1] - md[1] * (hw - 6) + mn[1] * hl], [headC[0] + md[0] * (hw - 4) + mn[0] * hl, headC[1] + md[1] * (hw - 4) + mn[1] * hl]], PAL.steel2);
  p.poly([corners[2], corners[3], [headC[0] + md[0] * (hw - 4) - mn[0] * hl, headC[1] + md[1] * (hw - 4) - mn[1] * hl], [headC[0] - md[0] * (hw - 6) - mn[0] * hl, headC[1] - md[1] * (hw - 6) - mn[1] * hl]], PAL.steel0);
  // Gold bands + rivets on mallet
  for (const side of [-1, 1]) {
    const bx0 = headC[0] + md[0] * side * 10, by0 = headC[1] + md[1] * side * 10;
    p.line(bx0 + mn[0] * hl, by0 + mn[1] * hl, bx0 - mn[0] * hl, by0 - mn[1] * hl, 3.2, PAL.amber2);
    p.line(bx0 + mn[0] * hl, by0 + mn[1] * hl, bx0 - mn[0] * hl, by0 - mn[1] * hl, 1.2, PAL.amber4);
  }
  for (const off of [-10, 0, 10]) {
    for (const side of [-1, 1]) {
      const rx0 = headC[0] + mn[0] * off * 1.5 + md[0] * side * 3, ry0 = headC[1] + mn[1] * off * 1.5 + md[1] * side * 3;
      p.ellipse(rx0, ry0, 1.8, 1.8, PAL.amber3);
    }
  }

  // Bell head: crown finial, flared bronze bell, rim with glowing eyes.
  const bhx = bx - 1 + tilt * 3, bhy = top + 4;
  p.ellipse(bhx, bhy - 22, 4, 4, PAL.amber2);
  p.ellipse(bhx - 1, bhy - 23, 2, 2, PAL.amber4);
  p.rect(bhx - 2, bhy - 20, 4, 8, PAL.ink1);
  // Bell body
  p.poly([[bhx - 13, bhy - 14], [bhx - 8, bhy - 21], [bhx + 7, bhy - 21], [bhx + 14, bhy - 13], [bhx + 20, bhy + 8], [bhx + 26, bhy + 22], [bhx + 18, bhy + 27], [bhx, bhy + 29], [bhx - 20, bhy + 27], [bhx - 28, bhy + 22], [bhx - 21, bhy + 8]], C_bell(bellA));
  p.poly([[bhx - 13, bhy - 13], [bhx - 8, bhy - 20], [bhx + 2, bhy - 20], [bhx - 4, bhy - 10], [bhx - 12, bhy + 12], [bhx - 23, bhy + 21], [bhx - 19, bhy + 7]], bellB);
  p.poly([[bhx - 10, bhy - 13], [bhx - 5, bhy - 18], [bhx - 2, bhy - 14], [bhx - 8, bhy - 2]], bellHi);
  p.poly([[bhx + 6, bhy - 18], [bhx + 13, bhy - 12], [bhx + 19, bhy + 8], [bhx + 25, bhy + 21], [bhx + 18, bhy + 25], [bhx + 8, bhy + 12], [bhx + 4, bhy - 6]], bellC);
  p.poly([[bhx + 14, bhy + 14], [bhx + 24, bhy + 20], [bhx + 18, bhy + 25], [bhx + 10, bhy + 24]], rage ? PAL.verm0 : PAL.amber0);
  // Horizontal bands on the bell
  for (const [yy, hw] of [[-11, 13], [-2, 17], [9, 22]]) {
    p.line(bhx - hw + 2, bhy + yy, bhx + hw, bhy + yy, 2, bellC);
    p.line(bhx - hw + 2, bhy + yy - 1.6, bhx + hw, bhy + yy - 1.6, 1.2, bellB);
  }
  // Bell lip
  p.poly([[bhx - 29, bhy + 22], [bhx, bhy + 29], [bhx + 27, bhy + 22], [bhx + 24, bhy + 28], [bhx, bhy + 34], [bhx - 26, bhy + 28]], bellC);
  p.line(bhx - 26, bhy + 25, bhx, bhy + 31, 1.6, bellHi);
  // Crack (rage)
  if (rage) {
    p.line(bhx - 10, bhy - 12, bhx - 5, bhy - 2, 2.2, PAL.paper);
    p.line(bhx - 5, bhy - 2, bhx - 10, bhy + 9, 2.2, PAL.paper);
    p.line(bhx - 10, bhy + 9, bhx - 6, bhy + 18, 1.8, PAL.verm4);
  }
  // Eyes in the shadow under the lip
  p.ellipse(bhx, bhy + 22, 15, 6, PAL.ink1);
  for (const side of [-1, 1]) {
    const ex = bhx + side * 6.8 + gaze * 1.6, ey = bhy + 21;
    p.ellipse(ex, ey, 4, 2.8, eyeC);
    p.rect(ex - 1 + gaze, ey - 1.6, 2, 3.2, PAL.ink0);
    p.px(ex - 2, ey - 1.4, PAL.paper);
  }
  // Veil draped from the crown down the sides of the bell
  p.poly([[bhx - 10, bhy - 19], [bhx - 30, bhy - 4], [bhx - 40 + sway, bhy + 26], [bhx - 28 + sway, bhy + 36], [bhx - 28, bhy + 10], [bhx - 12, bhy - 8]], rage ? PAL.verm1 : PAL.night2);
  p.poly([[bhx - 12, bhy - 14], [bhx - 27, bhy - 2], [bhx - 34 + sway, bhy + 22], [bhx - 28 + sway, bhy + 26], [bhx - 24, bhy + 6], [bhx - 12, bhy - 4]], rage ? PAL.verm2 : PAL.night3);
  p.poly([[bhx + 11, bhy - 18], [bhx + 30, bhy - 6], [bhx + 38 + sway, bhy + 22], [bhx + 28 + sway, bhy + 32], [bhx + 24, bhy + 8], [bhx + 12, bhy - 8]], rage ? PAL.verm1 : PAL.night2);
  p.line(bhx + 14, bhy - 14, bhx + 32 + sway * 0.6, bhy + 18, 1.6, rage ? PAL.verm3 : PAL.steel0);
  p.line(bhx - 14, bhy - 12, bhx - 34 + sway * 0.6, bhy + 20, 1.6, rage ? PAL.verm3 : PAL.steel0);

  p.outline(INK, true);
  rim(p, rage ? PAL.verm4 : PAL.amber4);
  return { canvas: p.canvas, ax: 106, ay: 152 };
}

function C_bell(c) { return c; }

function widowFrames() {
  const build = (rage) => ({
    idle: [
      widow({ float: 0, sway: 0, mallet: -0.55, rage }),
      widow({ float: -2, sway: 1.5, mallet: -0.66, rage, tilt: 0.3 }),
      widow({ float: -1, sway: -1, mallet: -0.5, rage, tilt: -0.3 }),
      widow({ float: -3, sway: 2, mallet: -0.7, rage, tilt: 0.2 }),
    ],
    windup: [
      widow({ float: -1, sway: -1, mallet: -1.0, rage, tilt: -0.4, gaze: -1 }),
      widow({ float: 0, sway: -2, mallet: -1.3, rage, lean: -1, tilt: -0.6, gaze: -1, crouch: 1 }),
      widow({ float: 0, sway: -2, mallet: -1.62, rage, lean: -2, tilt: -0.8, gaze: -1, crouch: 1 }),
      widow({ float: -1, sway: -2, mallet: -1.8, rage, lean: -3, tilt: -0.95, gaze: -1, crouch: 2 }),
      widow({ float: -1, sway: -1, mallet: -1.95, rage, lean: -4, tilt: -1, gaze: -1, crouch: 2 }),
    ],
    strike: [
      widow({ float: 1, sway: 2, mallet: 0.45, rage, lean: 4, tilt: 0.8, gaze: 1, crouch: 2 }),
      widow({ float: 1, sway: 3, mallet: 0.82, rage, lean: 5, tilt: 1, gaze: 1, crouch: 3 }),
      widow({ float: 0, sway: 2, mallet: 0.9, rage, lean: 3, tilt: 0.6, gaze: 1, crouch: 2 }),
    ],
  });
  return { bell_widow: build(false), bell_widow_rage: build(true) };
}

// ---------------------------------------------------------------------------
// The Ink Crane
// ---------------------------------------------------------------------------

function craneWing(p, bx, by, angle, len, side, pal) {
  // One origami wing: three folded feather blades fanning from the shoulder.
  const blades = [
    [angle - 0.32 * side, len * 0.84, 15],
    [angle, len, 20],
    [angle + 0.3 * side, len * 0.76, 14],
  ];
  for (const [ang, L, w] of blades) {
    const dx = Math.cos(ang), dy = Math.sin(ang);
    const nx = -dy * side, ny = dx * side;
    const tipX = bx + dx * L, tipY = by + dy * L;
    const midX = bx + dx * L * 0.46 + nx * w * 0.5, midY = by + dy * L * 0.46 + ny * w * 0.5;
    const rootX = bx + nx * w * 0.32, rootY = by + ny * w * 0.32;
    // lower/shaded panel
    p.poly([[bx, by], [rootX, rootY], [midX - nx * w * 0.4, midY - ny * w * 0.4], [tipX, tipY]], pal.wingShade);
    // upper/lit panel
    p.poly([[bx, by], [midX + nx * w * 0.5, midY + ny * w * 0.5], [tipX, tipY], [midX - nx * w * 0.4, midY - ny * w * 0.4]], pal.wing);
    p.poly([[bx, by], [midX + nx * w * 0.5, midY + ny * w * 0.5], [midX + nx * w * 0.14, midY + ny * w * 0.14]], pal.wingHi);
    // Ink-dipped tip
    const inkT = 0.3;
    p.line(midX + (tipX - midX) * (1 - inkT), midY + (tipY - midY) * (1 - inkT), tipX, tipY, w * 0.64, pal.inkTip);
    p.line(midX + (tipX - midX) * (1 - inkT * 0.5), midY + (tipY - midY) * (1 - inkT * 0.5), tipX, tipY, w * 0.22, pal.inkTipHi);
    // crease
    p.line(bx, by, midX + (tipX - midX) * 0.86, midY + (tipY - midY) * 0.86, 1.6, pal.crease);
  }
  // shoulder fold
  p.ellipse(bx, by, 7, 6, pal.wing);
  p.ellipse(bx - 1, by - 1, 4.4, 3.6, pal.wingHi);
}

function inkCrane(o = {}) {
  const p = new Pen(176, 156);
  const cx = 86, cy = 76 + (o.bob || 0), rage = Boolean(o.rage);
  const wing = o.wing ?? 0; // -1 up, +1 down
  const dive = o.dive || 0;
  const sway = o.sway || 0;

  const pal = rage
    ? { wing: PAL.steel2, wingShade: PAL.steel0, wingHi: PAL.steel3, inkTip: PAL.ink1, inkTipHi: PAL.fox3, crease: PAL.steel0, body: PAL.steel3, bodyShade: PAL.steel1, light: PAL.paper, ink: PAL.fox0 }
    : { wing: PAL.steel3, wingShade: PAL.steel1, wingHi: PAL.steel4, inkTip: PAL.ink1, inkTipHi: PAL.steel1, crease: PAL.steel0, body: PAL.paper, bodyShade: PAL.steel2, light: PAL.steel4, ink: PAL.ink1 };

  const backBaseX = cx - 4, backBaseY = cy - 10;
  const frontBaseX = cx + 6, frontBaseY = cy - 14;

  // Far wing (behind body) sweeps up-left; near wing sweeps up-right/back-left depending.
  const upA = -2.35 + wing * 0.55 - dive * 0.35;
  craneWing(p, backBaseX - 4, backBaseY + 2, upA, 60 - dive * 8, -1, pal);

  // Tail feathers: three long ink blades trailing down-left
  for (const [ang, L, w] of [[2.35 + sway * 0.1, 52, 15], [2.65 + sway * 0.08, 44, 12], [2.05, 40, 11]]) {
    const dx = Math.cos(ang), dy = Math.sin(ang);
    const nx = -dy, ny = dx;
    p.poly([[cx - 14, cy + 4], [cx - 14 + dx * L - nx * w * 0.4, cy + 4 + dy * L - ny * w * 0.4], [cx - 14 + dx * (L + 8), cy + 4 + dy * (L + 8)], [cx - 14 + dx * L * 0.62 + nx * w * 0.6, cy + 4 + dy * L * 0.62 + ny * w * 0.6]], pal.inkTip);
    p.line(cx - 14, cy + 4, cx - 14 + dx * L * 0.8, cy + 4 + dy * L * 0.8, 2, pal.inkTipHi);
  }

  // Legs trailing
  for (const [ox, len] of [[-8, 44], [6, 40]]) {
    const lx0 = cx + ox, ly0 = cy + 14;
    const lx1 = cx + ox - 10 + sway * 2, ly1 = ly0 + len;
    p.line(lx0, ly0, lx1, ly1, 3.2, PAL.amber1);
    p.line(lx0, ly0, lx1, ly1, 1.2, PAL.amber3);
    p.line(lx1, ly1, lx1 - 8, ly1 + 4, 2.4, PAL.amber2);
    p.line(lx1, ly1, lx1 + 6, ly1 + 6, 2.4, PAL.amber2);
    p.line(lx1, ly1, lx1 + 1, ly1 + 10, 2.2, PAL.amber2);
  }

  // Body: folded paper torso
  p.ellipse(cx, cy + 4, 30, 20, pal.bodyShade);
  p.ellipse(cx - 3, cy, 27, 16, pal.body);
  p.ellipse(cx - 6, cy - 3, 20, 10, pal.light);
  // Ink-dipped belly / breast brush
  p.poly([[cx - 30, cy + 8], [cx - 12, cy + 18], [cx + 12, cy + 20], [cx + 24, cy + 12], [cx + 16, cy + 22], [cx - 10, cy + 24], [cx - 28, cy + 14]], pal.ink);
  p.poly([[cx - 22, cy + 10], [cx - 10, cy + 17], [cx + 8, cy + 18], [cx + 16, cy + 14], [cx + 6, cy + 20], [cx - 10, cy + 21]], rage ? PAL.fox1 : PAL.steel0);
  p.line(cx - 12, cy + 16, cx + 4, cy + 22, 1.6, rage ? PAL.fox3 : PAL.steel2);

  // Neck + head: S-curve
  const neckBase = [cx + 20, cy - 4];
  const bendX = dive * 14, bendY = -dive * 6;
  const headX = cx + 46 + bendX + sway, headY = cy - 28 + bendY + (o.neck || 0);
  p.taper(neckBase[0], neckBase[1], cx + 32 + bendX * 0.5, cy - 14 + bendY * 0.5, 13, 11, pal.body);
  p.taper(cx + 32 + bendX * 0.5, cy - 14 + bendY * 0.5, headX - 6, headY + 6, 11, 9, pal.body);
  p.line(neckBase[0] - 1, neckBase[1] + 2, cx + 32 + bendX * 0.5 - 1, cy - 12 + bendY * 0.5, 4, pal.bodyShade);
  p.line(cx + 32 + bendX * 0.5, cy - 14 + bendY * 0.5, headX - 6, headY + 6, 2, pal.bodyShade);
  // Head
  p.ellipse(headX, headY, 11, 9, pal.body);
  p.ellipse(headX + 1, headY + 2, 9, 6, pal.bodyShade);
  p.ellipse(headX - 2, headY - 2, 6, 4.4, pal.light);
  // Red crown
  p.ellipse(headX - 4, headY - 8, 7, 4.4, rage ? PAL.verm4 : PAL.verm3);
  p.ellipse(headX - 5, headY - 9, 3.6, 2.2, PAL.verm4);
  // Beak: gold, open slight based on dive
  const openB = dive ? 3 : 0;
  p.poly([[headX + 8, headY - 2], [headX + 28, headY + 3], [headX + 10, headY + 4]], PAL.amber2);
  p.poly([[headX + 9, headY - 1], [headX + 26, headY + 2], [headX + 10, headY + 2]], PAL.amber3);
  p.poly([[headX + 9, headY + 4], [headX + 23, headY + 5 + openB], [headX + 9, headY + 7]], PAL.amber1);
  // Eye
  p.ellipse(headX + 2, headY - 1, 3.2, 3.2, rage ? PAL.fox3 : PAL.amber4);
  p.ellipse(headX + 3, headY - 1, 1.6, 2, PAL.ink1);
  p.px(headX + 1, headY - 2.4, PAL.paper);
  // Head plume feathers
  for (const [ang, L] of [[-2.5 + sway * 0.1, 16], [-2.1, 12]]) {
    const px1 = headX - 4 + Math.cos(ang) * L, py1 = headY - 4 + Math.sin(ang) * L;
    p.taper(headX - 4, headY - 5, px1, py1, 4, 1.4, pal.wing);
  }

  // Near wing (in front of body): broad sweep up-right/back-left
  const upB = -2.15 + wing * 0.55 - dive * 0.35;
  craneWing(p, frontBaseX + 2, frontBaseY - 2, upB - 0.2, 66 - dive * 10, 1, pal);

  // Ink drips from wing feathers, more in rage.
  for (const [dx, dy, len] of [[-40, 28, 12], [-22, 38, 8], [12, 40, 10], [34, 24, 8]]) {
    if (rage || dx < 0) {
      p.rect(cx + dx, cy + dy, 2, len, pal.inkTip);
      p.ellipse(cx + dx + 1, cy + dy + len, 2.2, 2.6, pal.inkTip);
    }
  }

  p.outline(INK, true);
  rim(p, rage ? PAL.fox3 : PAL.steel4);
  return { canvas: p.canvas, ax: 88, ay: 138 };
}

function craneFrames(rage) {
  const base = { rage };
  const fly = [
    inkCrane({ ...base, wing: -1, bob: -2, sway: 1 }),
    inkCrane({ ...base, wing: -0.45, bob: 0, sway: 0.4 }),
    inkCrane({ ...base, wing: 0.3, bob: 2, sway: -0.3 }),
    inkCrane({ ...base, wing: 0.88, bob: 0, sway: -1 }),
    inkCrane({ ...base, wing: 0.2, bob: -1, sway: -0.2 }),
  ];
  const dive = [
    inkCrane({ ...base, wing: 0.2, dive: 0.4, bob: 1, sway: 0 }),
    inkCrane({ ...base, wing: 0.5, dive: 0.8, bob: 2, sway: 0 }),
    inkCrane({ ...base, wing: 0.8, dive: 1, bob: 3, sway: 0 }),
    inkCrane({ ...base, wing: 0.55, dive: 0.5, bob: 1, sway: -0.4 }),
  ];
  return { fly, dive };
}

// ---------------------------------------------------------------------------
// Generated boss cutouts (4.5): green-screen idle/strike/slam + fly/dive PNGs
// from Bing Image Creator. Rage sets are palette-cloned from the calm art so
// silhouette and timing stay identical.
// ---------------------------------------------------------------------------

const BOSS_CFG = {
  bell_widow: { w: 256, h: 216, ax: 128, ay: 208 },
  ink_crane: { w: 288, h: 208, ax: 144, ay: 200 },
};
const BOSS_IMG = { bell_widow: {}, ink_crane: {} };

export function registerBossPose(group, role, img) {
  if (!img || !img.width || !BOSS_IMG[group]) return;
  BOSS_IMG[group][role] = img;
}

export function hasGeneratedBossArt() {
  return Boolean(BOSS_IMG.bell_widow.idle && BOSS_IMG.ink_crane.fly);
}

function bossFrame(img, cfg) {
  const c = document.createElement('canvas');
  c.width = cfg.w; c.height = cfg.h;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(img, 0, 0);
  return { canvas: c, ax: cfg.ax, ay: cfg.ay };
}

function bossTransform(spr, cfg, o = {}) {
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

function bossRgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d > 1e-6) {
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return [h, mx <= 0 ? 0 : d / mx, mx];
}

function bossHsvToRgb(h, s, v) {
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else { r = c; b = x; }
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

function recolorBossFrame(spr, kind) {
  const c = document.createElement('canvas');
  c.width = spr.canvas.width; c.height = spr.canvas.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = false;
  g.drawImage(spr.canvas, 0, 0);
  const id = g.getImageData(0, 0, c.width, c.height);
  const d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    let [h, s, v] = bossRgbToHsv(d[i], d[i + 1], d[i + 2]);
    if (kind === 'bell_widow') {
      if (s > 0.18 && h >= 185 && h <= 285) { h = 352; s = Math.min(0.72, s * 0.95 + 0.1); v *= 0.72; }
      else if (s > 0.3 && h >= 36 && h <= 66) { h = 20; s = Math.min(0.85, s * 1.05); v = Math.min(1, v * 1.05); }
      else if (s > 0.32 && (h < 18 || h > 340)) { h = 352; v *= 0.9; }
      else if (s > 0.1 && s < 0.4 && h > 15 && h < 40) { s *= 0.85; v *= 0.94; }
    } else {
      if (s < 0.24 && v > 0.55) { h = 212; s = 0.32; v *= 0.5; }
      else if (s > 0.3 && (h < 20 || h > 335)) { h = 162; s = 0.7; v = Math.min(1, v * 0.9 + 0.05); }
      else if (s > 0.3 && h >= 30 && h <= 66) { h = 165; s = Math.max(0.35, s * 0.7); v = Math.min(1, v + 0.05); }
      else if (s > 0.2 && h > 180 && h < 290) { h = 222; s = 0.35; v *= 0.62; }
    }
    const [nr, ng, nb] = bossHsvToRgb(h, s, v);
    d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
  }
  g.putImageData(id, 0, 0);
  return { canvas: c, ax: spr.ax, ay: spr.ay };
}

function generatedBossSet(group) {
  const rage = group.endsWith('_rage');
  const kind = rage ? group.slice(0, -5) : group;
  const cfg = BOSS_CFG[kind];
  const poses = BOSS_IMG[kind];
  if (!cfg || !poses) return null;
  const mk = (img) => {
    const f = bossFrame(img, cfg);
    return rage ? recolorBossFrame(f, kind) : f;
  };
  const fx = (spr, o) => bossTransform(spr, cfg, o);
  if (kind === 'bell_widow') {
    if (!poses.idle) return null;
    const base = mk(poses.idle);
    const strike = poses.strike ? mk(poses.strike) : base;
    const slamBase = poses.slam ? mk(poses.slam) : fx(base, { angle: 0.09, dx: 4, dy: 2 });
    const idle = [
      base,
      fx(base, { angle: 0.008, dy: -1 }),
      fx(base, { sx: 1.008, sy: 0.992, dy: -2 }),
      fx(base, { angle: 0.004, dy: -3 }),
      fx(base, { dy: -2 }),
      fx(base, { angle: -0.008, dy: -1 }),
      fx(base, { angle: -0.005, sx: 0.996, sy: 1.004 }),
    ];
    const windup = [
      base,
      fx(base, { angle: -0.015, dy: -1, sx: 1.01, sy: 0.99 }),
      fx(base, { angle: -0.03, dy: -2, sx: 1.02, sy: 0.98 }),
      fx(base, { angle: -0.055, sx: 0.94, sy: 1.05 }),
      fx(base, { angle: -0.075, sx: 0.95, sy: 1.065, dy: -1 }),
      fx(base, { angle: -0.055, sx: 0.98, sy: 1.045, dy: -2 }),
      // final wind-up drawing is an opaque smear right before the strike
      fx(base, { angle: 0.11, dx: 3, dy: 1, sx: 1.12, sy: 0.93, skew: -0.14 }),
    ];
    const strikeFrames = [
      slamBase,
      fx(slamBase, { angle: 0.03, dx: 1, dy: 1, sx: 1.01, sy: 0.99 }),
      fx(slamBase, { angle: 0.07, dx: 2, dy: 2, sx: 1.015, sy: 0.985 }),
      fx(slamBase, { angle: 0.11, dx: 2, dy: 3, sx: 0.98, sy: 0.955 }),
      fx(base, { angle: 0.03 }),
    ];
    return { idle, windup, strike: strikeFrames };
  }
  // ink_crane
  if (!poses.fly) return null;
  const baseFly = mk(poses.fly);
  const fly = [];
  for (let i = 0; i < 8; i++) {
    const ph = (i / 8) * TAU, s = Math.sin(ph);
    fly.push(fx(baseFly, { angle: s * 0.035, dy: -Math.round(s * 2 + 1), sy: 1 + s * 0.05, sx: 1 - s * 0.025 }));
  }
  const baseDive = poses.dive ? mk(poses.dive) : baseFly;
  const dive = [
    baseDive,
    fx(baseDive, { angle: 0.04, dx: 1, dy: 1, sx: 1.015, sy: 0.985 }),
    fx(baseDive, { angle: 0.09, dx: 3, dy: 2, sx: 1.12, sy: 0.92, skew: -0.15 }),
    fx(baseDive, { angle: 0.12, dx: 3, dy: 2, sx: 1.04, sy: 0.95 }),
    fx(fly[0], { angle: 0.08, dy: 1 }),
    fx(fly[2], { angle: 0.02 }),
  ];
  return { fly, dive, idle: fly };
}

export function buildBossFrames() {
  const widow = widowFrames();
  const procedural = {
    bell_widow: widow.bell_widow,
    bell_widow_rage: widow.bell_widow_rage,
    ink_crane: craneFrames(false),
    ink_crane_rage: craneFrames(true),
  };
  const out = {};
  for (const key of Object.keys(procedural)) out[key] = generatedBossSet(key) || procedural[key];
  return out;
}
