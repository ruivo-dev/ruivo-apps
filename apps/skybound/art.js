// art.js — SKYBOUND 2.0 procedural comic-ink fighter art (SB-058).
// Hand-drawn-style Canvas 2D vector illustration: chunky proportions, bold
// ink outlines, flat fills, hard shade shapes. No external assets, no
// ctx.filter/shadowBlur. Drawn facing RIGHT in local feet-origin space
// (caller has already translated to feet and scaled by scale*facing).
// Body lifts by -entity.alt internally; the ground shadow stays at y=0.

const INK = "#171310";
const RED = "#e5383b";
const RED_D = "#b81f23";
const YEL = "#ffcf1f";
const YEL_D = "#e0a812";
const BLUE = "#2f63c8";
const SKIN = "#f2c79b";
const SKIN_D = "#dfa875";
const HAIR = "#2a1c16";
const WHITE = "#fffaf0";

let FLASH = false; // hit-flash: fills become hot white, ink becomes gold

// ---------- small math helpers ----------
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, u) => a + (b - a) * u;
const ss = (a, b, v) => { const u = clamp((v - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
const TAU = Math.PI * 2;
const frac = (v) => v - Math.floor(v);

// shade a #rrggbb color by factor f (f<1 darker, f>1 lighter)
function shade(hex, f) {
  if (FLASH) return "#ffffff";
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((n >> 16) & 255) * f), 0, 255);
  const g = clamp(Math.round(((n >> 8) & 255) * f), 0, 255);
  const b = clamp(Math.round((n & 255) * f), 0, 255);
  return `rgb(${r},${g},${b})`;
}
const inkCol = () => (FLASH ? "#ffe27a" : INK);
const fillC = (c) => (FLASH ? "#ffffff" : c);

// piecewise keyframe track: keys = [[u, v], ...] sorted; smoothstep between
function track(u, keys) {
  if (u <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (u <= keys[i][0]) {
      const [u0, v0] = keys[i - 1], [u1, v1] = keys[i];
      return lerp(v0, v1, ss(u0, u1, u));
    }
  }
  return keys[keys.length - 1][1];
}
// 2D keyframe track: keys = [[u, x, y], ...]
function track2(u, keys) {
  if (u <= keys[0][0]) return [keys[0][1], keys[0][2]];
  for (let i = 1; i < keys.length; i++) {
    if (u <= keys[i][0]) {
      const a = keys[i - 1], b = keys[i];
      const s = ss(a[0], b[0], u);
      return [lerp(a[1], b[1], s), lerp(a[2], b[2], s)];
    }
  }
  const l = keys[keys.length - 1];
  return [l[1], l[2]];
}

// two-bone IK: shoulder S -> target T with lengths l1,l2, joint bent toward pole
function ik(sx, sy, tx, ty, l1, l2, poleX, poleY) {
  let dx = tx - sx, dy = ty - sy;
  let d = Math.hypot(dx, dy);
  const maxd = l1 + l2 - 0.01, mind = Math.abs(l1 - l2) + 0.5;
  if (d > maxd) { dx *= maxd / d; dy *= maxd / d; d = maxd; tx = sx + dx; ty = sy + dy; }
  if (d < mind || d < 0.001) { dx = 0; dy = mind; d = mind; ty = sy + mind; tx = sx; }
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const ux = dx / d, uy = dy / d;
  let px = -uy, py = ux;
  if (px * poleX + py * poleY < 0) { px = -px; py = -py; }
  return { jx: sx + ux * a + px * h, jy: sy + uy * a + py * h, tx, ty };
}

function rotAround(x, y, cx, cy, ang) {
  const dx = x - cx, dy = y - cy, c = Math.cos(ang), s = Math.sin(ang);
  return [cx + dx * c - dy * s, cy + dx * s + dy * c];
}

// ---------- drawing primitives (all set round joins; ink under-stroke) ----------
function base(ctx, inkW) {
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  ctx.lineWidth = inkW; ctx.strokeStyle = inkCol();
}
function circle(ctx, x, y, r, fill, inkW = 5.5) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = fillC(fill); ctx.fill();
  base(ctx, inkW); ctx.stroke();
}
function ellipseAt(ctx, x, y, rx, ry, fill, inkW = 0) {
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fillStyle = fillC(fill); ctx.fill();
  if (inkW > 0) { base(ctx, inkW); ctx.stroke(); }
}
function poly(ctx, pts, fill, inkW = 5.5) {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
  ctx.fillStyle = fillC(fill); ctx.fill();
  if (inkW > 0) { base(ctx, inkW); ctx.stroke(); }
}
function quadPath(ctx, pts, fill, inkW = 5.5) {
  // pts: [x0,y0, cx1,cy1, x1,y1, cx2,cy2, x2,y2, ...] smooth closed shape
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i + 3 < pts.length + 1 && i + 3 <= pts.length - 1; i += 4) {
    ctx.quadraticCurveTo(pts[i], pts[i + 1], pts[i + 2], pts[i + 3]);
  }
  ctx.closePath();
  ctx.fillStyle = fillC(fill); ctx.fill();
  if (inkW > 0) { base(ctx, inkW); ctx.stroke(); }
}
// thick tapered-feeling limb segment: ink under-stroke then color
function seg(ctx, x1, y1, x2, y2, w, col) {
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
  ctx.lineWidth = w + 5.5; ctx.strokeStyle = inkCol(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
  ctx.lineWidth = w; ctx.strokeStyle = fillC(col); ctx.stroke();
}
// bent limb through joints [[x,y],...], widths per segment
function limb(ctx, joints, widths, cols) {
  for (let i = 0; i < joints.length - 1; i++) {
    seg(ctx, joints[i][0], joints[i][1], joints[i + 1][0], joints[i + 1][1], widths[i], cols[i]);
  }
}
function lineSeg(ctx, x1, y1, x2, y2, w, col) {
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
  ctx.lineWidth = w; ctx.strokeStyle = col; ctx.stroke();
}
function curve(ctx, x0, y0, cx, cy, x1, y1, w, col) {
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(cx, cy, x1, y1);
  ctx.lineWidth = w; ctx.strokeStyle = col; ctx.stroke();
}

// chunky boot at ankle (x,y), pitch rad (0 flat facing +x, + toe down/back-off)
function boot(ctx, x, y, pitch, s, col, cuffCol) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(pitch); ctx.scale(s, s);
  // boot shaft + foot, sole at y≈+4
  poly(ctx, [-7, -13, 5, -13, 6, -3, 13, 0, 14, 3.5, -7, 4], col, 4.5);
  // cuff band
  poly(ctx, [-7.5, -13, 5.5, -13, 6, -8, -7, -8], cuffCol || col, 0);
  // toe cap shine
  ctx.lineCap = "round";
  lineSeg(ctx, -4, -10, 3, -10.5, 2.2, FLASH ? "#ffffff" : "rgba(255,250,240,0.55)");
  ctx.restore();
}
// sneaker variant (thrower)
function sneaker(ctx, x, y, pitch, s) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(pitch); ctx.scale(s, s);
  poly(ctx, [-6, -8, 4, -8, 7, -2, 12, 1, 12, 3.5, -6, 3.5], WHITE, 4.2);
  poly(ctx, [-6, 1.5, 12, 1.5, 12, 3.5, -6, 3.5], RED, 0); // sole stripe
  ctx.restore();
}
// big comic fist / glove
function fist(ctx, x, y, r, col) {
  circle(ctx, x, y, r, col, 5);
  // thumb bump toward body-back
  circle(ctx, x - r * 0.55, y + r * 0.42, r * 0.52, col, 4);
  // knuckle ticks
  if (!FLASH) {
    ctx.lineCap = "round";
    lineSeg(ctx, x + r * 0.18, y - r * 0.62, x + r * 0.22, y - r * 0.28, 2.4, INK);
    lineSeg(ctx, x + r * 0.58, y - r * 0.5, x + r * 0.6, y - r * 0.18, 2.4, INK);
  }
}
function star4(ctx, x, y, r, col) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + Math.PI / 8;
    const rr = i % 2 === 0 ? r : r * 0.38;
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fillStyle = fillC(col); ctx.fill();
  base(ctx, 2.6); ctx.stroke();
}
function bolt(ctx, x, y, s, col, ang = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.scale(s, s);
  poly(ctx, [2, -11, -5, 1, -0.5, 1, -2, 11, 5, -1, 0.5, -1], col, 3);
  ctx.restore();
}
// orbiting stagger/KO stars above a head point
function orbitStars(ctx, hx, hy, t, n = 3, spread = 20, lift = 14) {
  for (let i = 0; i < n; i++) {
    const a = t * 3.4 + (i * TAU) / n;
    const x = hx + Math.cos(a) * spread;
    const y = hy - lift + Math.sin(a) * 5;
    star4(ctx, x, y, 6.5, YEL);
  }
}
// red "!" telegraph mark (drawn as shapes) above head
function bangMark(ctx, x, y, s, pulse) {
  const sc = s * (1 + 0.14 * Math.sin(pulse * 14));
  ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
  poly(ctx, [-3.4, -13, 3.4, -13, 2.2, 2, -2.2, 2], RED, 3.4);
  circle(ctx, 0, 7.5, 3.4, RED, 3);
  ctx.restore();
}

// ---------- run gait ----------
// Returns foot ankle target + toe pitch for leg phase q (0..1).
// Stance (~42%): foot planted at y=0 sweeping back under the body (grounded!);
// swing: foot lifts, folds, drives forward. Toe pitches toe-off -> swing.
function gaitFoot(q, hipX, stride, lift) {
  const S = 0.48;
  q = frac(q);
  if (q < S) {
    const u = q / S;
    const fx = lerp(stride, -stride * 0.95, u);
    const toe = lerp(0, 0.75, ss(0.72, 1, u)); // heel-rise toe-off
    return { fx: hipX + fx, fy: 0, toe };
  }
  const u = (q - S) / (1 - S);
  const e = u * u * (3 - 2 * u);
  const fx = lerp(-stride * 0.95, stride, e);
  const fy = -lift * Math.sin(Math.PI * clamp(u, 0, 1));
  const toe = lerp(0.75, -0.1, ss(0, 0.45, u)) - 0.25 * Math.sin(Math.PI * clamp((u - 0.5) / 0.5, 0, 1));
  return { fx: hipX + fx, fy, toe };
}

// ---------- shared limb painters ----------
function drawLeg(ctx, hip, knee, foot, toe, cfg, far) {
  const pants = far ? shade(cfg.pants, 0.76) : cfg.pants;
  limb(ctx, [hip, knee, foot], [cfg.legW1, cfg.legW2], [pants, pants]);
  // hard shade patch on back of thigh
  if (!far) {
    const mx = (hip[0] + knee[0]) / 2, my = (hip[1] + knee[1]) / 2;
    ellipseAt(ctx, mx - cfg.legW1 * 0.28, my + 2, cfg.legW1 * 0.3, cfg.legW1 * 0.85, shade(cfg.pants, 0.8), 0);
  }
  if (cfg.shoe === "sneaker") sneaker(ctx, foot[0], foot[1], toe, cfg.bootS);
  else boot(ctx, foot[0], foot[1], toe, cfg.bootS, far ? shade(cfg.boot, 0.76) : cfg.boot, far ? shade(cfg.boot, 0.8) : cfg.boot);
}
function drawArm(ctx, sho, elb, hand, cfg, far, fistCol) {
  const up = far ? shade(cfg.armUp, 0.76) : cfg.armUp;
  const fo = far ? shade(cfg.armFo, 0.76) : cfg.armFo;
  limb(ctx, [sho, elb, hand], [cfg.armW1, cfg.armW2], [up, fo]);
  // sleeve cuff band at forearm start
  if (cfg.cuff) {
    const mx = lerp(elb[0], hand[0], 0.18), my = lerp(elb[1], hand[1], 0.18);
    circle(ctx, mx, my, cfg.armW2 * 0.62, cfg.cuff, 3.4);
  }
  fist(ctx, hand[0], hand[1], cfg.fistR, fistCol);
}
// torso corners from hip/shoulder centers + widths; returns [shoA, shoB, hipB, hipA]
function torsoCorners(hip, sho, wS, wH) {
  let dx = sho[0] - hip[0], dy = sho[1] - hip[1];
  const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
  const px = -dy, py = dx;
  return [
    [sho[0] + px * wS * 0.5, sho[1] + py * wS * 0.5],
    [sho[0] - px * wS * 0.5, sho[1] - py * wS * 0.5],
    [hip[0] - px * wH * 0.5, hip[1] - py * wH * 0.5],
    [hip[0] + px * wH * 0.5, hip[1] + py * wH * 0.5],
  ];
}
const flat = (c) => c.flat();

// ---------- generic face bits (head-local coords, +x forward) ----------
function eyesNorm(ctx, r, expr, glow) {
  const ex = r * 0.28, ey = -r * 0.02, ew = r * 0.34, eh = r * 0.26;
  if (expr === "ko") {
    ctx.lineCap = "round";
    for (const sgn of [-1, 1]) {
      const cx = ex + sgn * r * 0.34;
      lineSeg(ctx, cx - r * 0.16, ey - r * 0.16, cx + r * 0.16, ey + r * 0.16, 3.2, inkCol());
      lineSeg(ctx, cx + r * 0.16, ey - r * 0.16, cx - r * 0.16, ey + r * 0.16, 3.2, inkCol());
    }
    return;
  }
  if (expr === "hurt") { // squeezed > <
    ctx.lineCap = "round";
    lineSeg(ctx, ex - r * 0.1, ey - r * 0.2, ex + r * 0.22, ey, 3.4, inkCol());
    lineSeg(ctx, ex - r * 0.1, ey + r * 0.2, ex + r * 0.22, ey, 3.4, inkCol());
    lineSeg(ctx, ex + r * 0.5, ey - r * 0.2, ex + r * 0.82, ey, 3.4, inkCol());
    lineSeg(ctx, ex + r * 0.5, ey + r * 0.2, ex + r * 0.82, ey, 3.4, inkCol());
    return;
  }
  // determined almond eyes, pupils glancing +x
  for (const sgn of [-1, 1]) {
    const cx = ex + sgn * r * 0.34;
    ctx.save(); ctx.translate(cx, ey); ctx.rotate(sgn * 0.18 + 0.08);
    ellipseAt(ctx, 0, 0, ew * 0.62, eh * 0.62, glow ? YEL : WHITE, 0);
    if (!glow) { ctx.beginPath(); ctx.arc(ew * 0.18, 0, eh * 0.3, 0, TAU); ctx.fillStyle = FLASH ? "#ffffff" : INK; ctx.fill(); }
    ctx.restore();
  }
  if (!FLASH) { // ink upper lids
    ctx.lineCap = "round";
    lineSeg(ctx, ex - r * 0.62, ey - r * 0.12, ex + r * 0.02, ey - r * 0.2, 3, INK);
    lineSeg(ctx, ex + r * 0.18, ey - r * 0.2, ex + r * 0.82, ey - r * 0.1, 3, INK);
  }
}
function browsAngry(ctx, r, raise = 0) {
  if (FLASH) return;
  ctx.lineCap = "round";
  const y = -r * 0.34 - raise;
  lineSeg(ctx, -r * 0.02, y + r * 0.1, r * 0.52, y - r * 0.06, r * 0.13, INK); // front brow slants down-fwd
  lineSeg(ctx, r * 0.58, y - r * 0.02, r * 1.02, y + r * 0.16, r * 0.13, INK);
}
function mouth(ctx, r, expr) {
  const my = r * 0.42, mx = r * 0.38;
  if (FLASH) return;
  ctx.lineCap = "round";
  if (expr === "ko") { curve(ctx, mx - 6, my + 2, mx, my - 3, mx + 7, my + 2, 2.6, INK); return; }
  if (expr === "hurt") { ellipseAt(ctx, mx, my, 4.5, 6, INK, 2.4); return; }
  if (expr === "roar") {
    poly(ctx, [mx - 7, my - 2, mx + 8, my - 3, mx + 6, my + 9, mx - 4, my + 9], INK, 3);
    poly(ctx, [mx - 5, my - 2, mx + 6, my - 3, mx + 5.4, my + 1, mx - 4, my + 1], WHITE, 0);
    return;
  }
  if (expr === "grin") { // toothy grin
    curve(ctx, mx - 8, my - 2, mx, my + 7, mx + 9, my - 3, 3, INK);
    poly(ctx, [mx - 7, my - 1.5, mx + 8, my - 2.5, mx + 6, my + 3.4, mx - 5, my + 3.2], WHITE, 2.6);
    lineSeg(ctx, mx - 1, my - 1.8, mx - 1, my + 3.4, 2, INK);
    return;
  }
  if (expr === "worried") { // wavy
    ctx.beginPath(); ctx.moveTo(mx - 8, my);
    ctx.quadraticCurveTo(mx - 4, my - 4, mx, my);
    ctx.quadraticCurveTo(mx + 4, my + 4, mx + 8, my);
    ctx.lineWidth = 2.8; ctx.strokeStyle = INK; ctx.stroke();
    return;
  }
  if (expr === "teeth") { // gritted
    poly(ctx, [mx - 7, my - 2, mx + 8, my - 2, mx + 8, my + 4, mx - 7, my + 4], WHITE, 2.8);
    lineSeg(ctx, mx - 1.5, my - 2, mx - 1.5, my + 4, 2, INK);
    lineSeg(ctx, mx + 3.5, my - 2, mx + 3.5, my + 4, 2, INK);
    return;
  }
  // confident smirk / sneer
  curve(ctx, mx - 5, my + 1, mx + 2, my + 4, mx + 8, my - 1, 3, INK);
}
function noseHook(ctx, r) {
  if (FLASH) return;
  curve(ctx, r * 0.52, r * 0.02, r * 0.78, r * 0.16, r * 0.5, r * 0.3, 2.6, INK);
}

// ============================== NOVA ==============================
const NOVA = {
  hipY: -52, shoRel: -32, headR: 19.5, neck: 13,
  armL1: 23, armL2: 21, legL1: 28, legL2: 28,
  armW1: 11, armW2: 10, legW1: 13, legW2: 11, fistR: 10.5, bootS: 1.18,
  pants: BLUE, boot: RED, cuff: RED,
};

function novaCape(ctx, nbX, nbY, flow, flutter, pooled) {
  // nb = neck-back anchor. flow 0 = hangs down the back, 1 = streams behind.
  if (pooled) return; // pooled cape for `down` is drawn unrotated by drawHero
  const sway = Math.sin(flutter) * (2.5 + 5 * flow);
  const sway2 = Math.sin(flutter * 1.7 + 1.3) * (2 + 4 * flow);
  // control points interpolated hang -> stream (stream trails down-back in a
  // lazy S with a scalloped hem, never a straight plank)
  const P = (hx, hy, sx, sy) => [lerp(nbX + hx, nbX + sx, flow), lerp(nbY + hy, nbY + sy, flow)];
  const a = P(3, -5, 4, -4);                    // top attach
  const b = P(-15, 20 + sway, -28, 3 + sway);   // upper edge mid
  const c = P(-23, 52 + sway, -57, 13 + sway2); // trailing tip (top)
  const d = P(-12, 64 + sway2, -47, 25 + sway); // hem scallop 1 in
  const e = P(-19, 70 + sway, -63, 29 + sway2); // hem outer point 2
  const f = P(-5, 62 + sway2, -36, 33 + sway);  // hem scallop 2 in
  const g = P(-3, 36, -13, 20);                 // lower edge return
  quadPath(ctx, [
    a[0], a[1],
    b[0] - 6, b[1] - 4, b[0], b[1],
    c[0] - 4, c[1] - 3, c[0], c[1],
    d[0] + 5, d[1] + 2, d[0], d[1],
    e[0] - 2, e[1], e[0], e[1],
    f[0] + 7, f[1] - 2, f[0], f[1],
    g[0], g[1] - 6, g[0], g[1],
    nbX + 3, nbY + 14, a[0], a[1],
  ], YEL, 5.5);
  // fold shade line sweeping from shoulders to hem
  if (!FLASH) curve(ctx, nbX - 3, nbY + 8, lerp(b[0], g[0], 0.5) + 4, lerp(b[1], g[1], 0.5) + sway, f[0] + 8, f[1] - 4, 3.2, YEL_D);
}

function novaHead(ctx, cx, cy, tilt, expr) {
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(tilt);
  const r = NOVA.headR;
  circle(ctx, 0, 0, r, SKIN, 5.5);
  // hair: swept dome over the top/back, hairline well up the forehead with
  // two shallow swoosh tips; skin forehead + brows + mask stay clear below.
  quadPath(ctx, [
    -r * 0.96, -r * 0.02,
    -r * 1.02, -r * 0.55, -r * 0.5, -r * 0.95,
    r * 0.02, -r * 1.12, r * 0.55, -r * 1.02,
    r * 0.9, -r * 0.85, r * 0.98, -r * 0.52,
    r * 0.8, -r * 0.42, r * 0.6, -r * 0.5,
    r * 0.46, -r * 0.64, r * 0.36, -r * 0.4,
    r * 0.22, -r * 0.64, r * 0.1, -r * 0.42,
    -r * 0.16, -r * 0.58, -r * 0.42, -r * 0.44,
    -r * 0.72, -r * 0.34, -r * 0.96, -r * 0.02,
  ], HAIR, 4.5);
  // red domino mask band across the eyes (chunky, wraps the head sides)
  poly(ctx, [-r * 0.9, -r * 0.2, r * 0.92, -r * 0.27, r * 0.97, r * 0.17, -r * 0.87, r * 0.23], RED, 4.2);
  eyesNorm(ctx, r, expr, false);
  // brows on the forehead strip between hairline and mask, determined
  if (!FLASH && expr !== "ko") {
    ctx.lineCap = "round";
    lineSeg(ctx, r * 0.04, -r * 0.33, r * 0.48, -r * 0.41, 3.4, INK);
    lineSeg(ctx, r * 0.56, -r * 0.39, r * 0.94, -r * 0.31, 3.4, INK);
  }
  noseHook(ctx, r);
  mouth(ctx, r, expr === "norm" ? "grin" : expr);
  // hard chin shade
  if (!FLASH) ellipseAt(ctx, -r * 0.25, r * 0.72, r * 0.4, r * 0.16, SKIN_D, 0);
  ctx.restore();
}

function novaTorso(ctx, hip, sho) {
  const c = torsoCorners(hip, sho, 33, 25);
  poly(ctx, [c[0][0], c[0][1], c[1][0], c[1][1], c[2][0], c[2][1], c[3][0], c[3][1]], BLUE, 6);
  // back shade crescent (left strip)
  poly(ctx, [c[1][0], c[1][1], lerp(c[1][0], c[0][0], 0.3), lerp(c[1][1], c[0][1], 0.3),
    lerp(c[2][0], c[3][0], 0.3), lerp(c[2][1], c[3][1], 0.3), c[2][0], c[2][1]], shade(BLUE, 0.8), 0);
  // chest emblem: yellow disc + red star
  const ex = lerp(sho[0], hip[0], 0.3) + 3, ey = lerp(sho[1], hip[1], 0.3);
  circle(ctx, ex, ey, 8, YEL, 4);
  star4(ctx, ex, ey, 5, RED);
  // pec line
  if (!FLASH) curve(ctx, ex - 12, ey + 9, ex, ey + 14, ex + 13, ey + 8, 2.8, shade(BLUE, 0.72));
  // belt (yellow) + red trunks over hips
  const b1 = [lerp(hip[0], sho[0], 0.16), lerp(hip[1], sho[1], 0.16)];
  const bw = 27;
  let dx = sho[0] - hip[0], dy = sho[1] - hip[1];
  const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
  const px = -dy, py = dx;
  poly(ctx, [
    b1[0] - px * bw * 0.52, b1[1] - py * bw * 0.52,
    b1[0] + px * bw * 0.52, b1[1] + py * bw * 0.52,
    hip[0] + px * 15, hip[1] + py * 15,
    hip[0] - px * 15, hip[1] - py * 15,
  ], RED, 4.5);
  const beltTop = [b1[0] - px * 13, b1[1] - py * 13], beltTop2 = [b1[0] + px * 13, b1[1] + py * 13];
  // belt drawn as band above trunk top edge
  seg(ctx, beltTop[0], beltTop[1] - 4.5, beltTop2[0], beltTop2[1] - 4.5, 4, YEL);
  // collar
  const nx = sho[0] + dx * 2, ny = sho[1] + dy * 2;
  poly(ctx, [nx - px * 9, ny - py * 9, nx + px * 9, ny + py * 9, nx + px * 2, ny + py * 2 + 7, nx - px * 2, ny - py * 2 + 7], RED, 3.5);
}

function heroPose(hero, t) {
  const a = hero.action || "idle";
  const at = hero.actionT || 0;
  const rp = hero.runPhase || 0;
  const P = {
    hipX: 0, hipY: NOVA.hipY, lean: 0.07, headTilt: 0.02, expr: "norm",
    handF: [27, -77], handB: [13, -68], footF: [15, 0], footB: [-13, 0],
    toeF: 0, toeB: 0.1, capeFlow: 0.25, capeFlutter: t * 2.1, crouch: 0,
    poleF: [1, 0.9], poleB: [1, 0.9], pooled: false, layAngle: 0,
  };
  if (a === "idle") {
    const bob = Math.sin(t * 6.4) * 1.9;
    P.hipY += bob;
    P.handF = [27, -78 + bob * 0.7];
    P.handB = [14, -69 + bob * 0.7];
    P.footF = [16, 0]; P.footB = [-14, 0];
    P.toeF = 0.05; P.toeB = 0.3;
    P.capeFlutter = t * 2.2;
  } else if (a === "run") {
    const bobY = -52.5 + 2.4 * Math.cos(rp * TAU * 2);
    P.hipY = bobY + 1.5;
    P.lean = 0.17 + 0.03 * Math.sin(rp * TAU * 2 + 0.6);
    P.headTilt = -0.04;
    const gF = gaitFoot(rp, 0, 20, 15);
    const gB = gaitFoot(rp + 0.5, 0, 20, 15);
    P.footF = [gF.fx, gF.fy]; P.toeF = gF.toe;
    P.footB = [gB.fx, gB.fy]; P.toeB = gB.toe;
    // arm pump opposite the same-side leg
    const pumpF = Math.sin(rp * TAU + Math.PI); // front arm vs front leg
    const pumpB = Math.sin(rp * TAU);
    P.handF = [27 + pumpF * 12, -76 - pumpF * 7];
    P.handB = [13 + pumpB * 12, -67 - pumpB * 7];
    P.capeFlow = 0.85;
    P.capeFlutter = rp * TAU * 2 + t * 3;
  } else if (a === "jab" || a === "cross" || a === "upper") {
    const dur = a === "jab" ? 0.3 : a === "cross" ? 0.34 : 0.46;
    const u = clamp(at / dur, 0, 1);
    P.toeF = 0.1; P.toeB = 0.35;
    if (a === "jab") {
      // lead-hand strike: upright torso, fist snaps straight out at eye line,
      // rear fist tucked tight under the chin
      const [hx, hy] = track2(u, [[0, 27, -76], [0.24, 19, -70], [0.42, 57, -82], [0.56, 57, -82], [1, 27, -76]]);
      P.handF = [hx, hy];
      P.handB = [11 - 2 * ss(0.25, 0.45, u) * (1 - ss(0.6, 1, u)), -63 + 1 * ss(0.2, 0.45, u) * (1 - ss(0.6, 1, u))];
      P.hipY += track(u, [[0, 0], [0.24, 2.5], [0.42, -1.5], [1, 0]]);
      P.hipX = track(u, [[0, 0], [0.42, 4], [1, 0]]);
      P.lean = track(u, [[0, 0.08], [0.26, 0.03], [0.42, 0.13], [1, 0.08]]);
      P.footF = [16 + 5 * ss(0.25, 0.45, u) * (1 - ss(0.65, 1, u)), 0];
      P.capeFlow = 0.32;
    } else if (a === "cross") {
      // rear-hand strike: whole torso twists/leans through the blow, arm
      // crosses the chest, lead fist stays glued to the cheek, big step-in
      const [hx, hy] = track2(u, [[0, 13, -67], [0.3, 1, -58], [0.5, 54, -75], [0.64, 54, -75], [1, 13, -67]]);
      P.handB = [hx, hy];
      P.handF = [23 - 3 * ss(0.3, 0.5, u) * (1 - ss(0.7, 1, u)), -71];
      P.hipY += track(u, [[0, 0], [0.3, 3], [0.5, -2], [1, 0]]);
      P.hipX = track(u, [[0, 0], [0.3, -3], [0.5, 6], [1, 0]]);
      P.lean = track(u, [[0, 0.09], [0.3, -0.09], [0.5, 0.36], [1, 0.09]]);
      P.footF = [16 + 10 * ss(0.32, 0.52, u) * (1 - ss(0.72, 1, u)), 0];
      P.toeB = 0.35 + 0.65 * ss(0.3, 0.5, u) * (1 - ss(0.65, 1, u));
      P.capeFlow = 0.42;
      P.headTilt = track(u, [[0, 0.02], [0.5, -0.14], [1, 0.02]]);
    } else { // upper
      const [hx, hy] = track2(u, [[0, 14, -67], [0.34, 17, -48], [0.54, 25, -125], [0.68, 25, -123], [1, 14, -67]]);
      P.handB = [hx, hy];
      P.handF = [25, -71 + 4 * ss(0.35, 0.55, u) * (1 - ss(0.7, 1, u))];
      P.hipX = track(u, [[0, 0], [0.34, -2], [0.54, 5], [1, 0]]);
      P.hipY += track(u, [[0, 0], [0.34, 9], [0.54, -5], [1, 0]]);
      P.lean = track(u, [[0, 0.09], [0.34, 0.2], [0.54, -0.05], [1, 0.09]]);
      const rise = ss(0.38, 0.56, u) * (1 - ss(0.72, 1, u));
      P.footF = [17, -2 * rise]; P.footB = [-15, -6 * rise];
      P.toeF = 0.05 + 0.5 * rise; P.toeB = 0.3 + 0.65 * rise;
      P.headTilt = track(u, [[0, 0.03], [0.34, 0.14], [0.54, -0.14], [1, 0.03]]);
      P.capeFlow = 0.4 + 0.3 * rise;
      P.crouch = ss(0.1, 0.34, u) * (1 - ss(0.5, 0.8, u));
    }
    P.capeFlutter = t * 3 + u * 4;
  } else if (a === "dash") {
    P.lean = 0.62;
    P.hipY = -47;
    P.handF = [-8, -44];      // lead arm swept low along the body (streak)
    P.handB = [42, -60];      // rear fist driving forward low
    P.footF = [27, 0]; P.toeF = 0.15;
    P.footB = [-33, -5]; P.toeB = 0.9;
    P.capeFlow = 1;
    P.capeFlutter = t * 9;
    P.headTilt = -0.12;
  } else if (a === "hurt") {
    const env = ss(0, 0.07, at) * (1 - ss(0.2, 0.3, at) * 0.6);
    P.lean = 0.07 - 0.3 * env;
    P.headTilt = -0.28 * env;
    P.expr = "hurt";
    P.handF = [24 - 6 * env, -66 + 8 * env];
    P.handB = [6 - 6 * env, -58 + 6 * env];
    P.footF = [19, 0]; P.footB = [-18, 0];
    P.toeB = 0.5;
    P.hipY += 2 * env;
    P.capeFlow = 0.5;
  } else if (a === "down") {
    P.layAngle = -1.32;
    P.expr = "ko";
    P.handF = [34, -52]; P.handB = [-22, -88];
    P.footF = [17, -2]; P.footB = [-11, -1];
    P.toeF = 0.4; P.toeB = 0.7;
    P.lean = 0.16; P.headTilt = 0.2;
    P.pooled = true;
  } else if (a === "win") {
    const bob = Math.sin(t * 5.2) * 1.6;
    P.hipY += bob - 1;
    P.lean = -0.03;
    P.handF = [25, -123 + bob]; // fist raised high
    P.handB = [2, -58];         // fist on hip
    P.footF = [18, 0]; P.footB = [-16, 0];
    P.toeF = 0.05; P.toeB = 0.4;
    P.expr = "grin";
    P.capeFlow = 0.55;
    P.capeFlutter = t * 2.6;
    P.headTilt = -0.1;
  }
  return P;
}

function drawNovaBody(ctx, P, hero) {
  const hip = [P.hipX, P.hipY];
  const c = Math.cos(P.lean), s = Math.sin(P.lean);
  // shoulder center: hip + rotated (2, shoRel)
  const sho = [hip[0] + 2 * c - NOVA.shoRel * s * -1, hip[1] + 2 * s + NOVA.shoRel * c];
  const shoF = [sho[0] + 13, sho[1] + 3];
  const shoB = [sho[0] - 11, sho[1] + 4];
  // head center above shoulders along torso axis
  let dx = sho[0] - hip[0], dy = sho[1] - hip[1];
  const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
  const head = [sho[0] + dx * -4 + dx * 0 + (-dy) * 3, sho[1] + dy * (NOVA.neck - 4)];
  head[0] = sho[0] + dx * 8 + 3; head[1] = sho[1] + dy * 8;
  const hipF = [hip[0] + 5, hip[1] + 2], hipB = [hip[0] - 5, hip[1] + 2];

  // legs (IK knees, pole forward)
  const legF = ik(hipF[0], hipF[1], P.footF[0], P.footF[1], NOVA.legL1, NOVA.legL2, 1, 0.25);
  const legB = ik(hipB[0], hipB[1], P.footB[0], P.footB[1], NOVA.legL1, NOVA.legL2, 1, 0.25);
  // arms
  const armF = ik(shoF[0], shoF[1], P.handF[0], P.handF[1], NOVA.armL1, NOVA.armL2, -0.25, 1);
  const armB = ik(shoB[0], shoB[1], P.handB[0], P.handB[1], NOVA.armL1, NOVA.armL2, -0.25, 1);

  // cape behind (neck-back anchor at back shoulder)
  novaCape(ctx, shoB[0] - 2, shoB[1] + 2, P.capeFlow, P.capeFlutter, P.pooled);

  const cfgF = { ...NOVA, pants: BLUE, armUp: BLUE, armFo: BLUE };
  drawLeg(ctx, hipB, [legB.jx, legB.jy], [legB.tx, legB.ty], P.toeB, cfgF, true);
  drawLeg(ctx, hipF, [legF.jx, legF.jy], [legF.tx, legF.ty], P.toeF, cfgF, false);
  // back arm in front of torso edge but behind head
  drawArm(ctx, shoB, [armB.jx, armB.jy], [armB.tx, armB.ty], cfgF, true, RED_D);
  novaTorso(ctx, hip, sho);
  novaHead(ctx, head[0], head[1], P.headTilt + P.lean * 0.35, P.expr);
  drawArm(ctx, shoF, [armF.jx, armF.jy], [armF.tx, armF.ty], cfgF, false, RED);
}

// ============================== ENEMIES ==============================
const KINDS = {
  grunt: {
    hipY: -52, shoRel: -30, headR: 17, neck: 11, armL1: 21, armL2: 19, legL1: 27, legL2: 27,
    armW1: 11, armW2: 10, legW1: 12, legW2: 10.5, fistR: 9.5, bootS: 0.95,
    pants: "#6f7278", boot: "#5a3d28", armUp: "#356b2f", armFo: SKIN, fist: SKIN, cuff: null,
    torsoW: 36, waistW: 27, skin: SKIN, shadowRx: 30,
  },
  thrower: {
    hipY: -54, shoRel: -31, headR: 16, neck: 11, armL1: 21, armL2: 19, legL1: 28, legL2: 28,
    armW1: 9, armW2: 8.5, legW1: 10, legW2: 9, fistR: 8, bootS: 0.9, shoe: "sneaker",
    pants: "#3a4a6b", boot: WHITE, armUp: "#7b3fa0", armFo: "#7b3fa0", fist: SKIN, cuff: SKIN_D,
    torsoW: 27, waistW: 21, skin: SKIN, shadowRx: 27,
  },
  bruiser: {
    hipY: -68, shoRel: -40, headR: 13.5, neck: 9, armL1: 25, armL2: 23, legL1: 36, legL2: 36,
    armW1: 17, armW2: 15, legW1: 16, legW2: 13, fistR: 13.5, bootS: 1.25,
    pants: "#4c4f57", boot: "#3a2c20", armUp: "#e8b07d", armFo: "#e8b07d", fist: "#e8b07d", cuff: null,
    torsoW: 54, waistW: 32, skin: "#e8b07d", shadowRx: 44,
  },
  boss: {
    hipY: -80, shoRel: -48, headR: 24, neck: 15, armL1: 27, armL2: 26, legL1: 42, legL2: 42,
    armW1: 16, armW2: 16, legW1: 17, legW2: 14.5, fistR: 12, bootS: 1.45,
    pants: "#232f5e", boot: "#1b2347", armUp: "#2a3a75", armFo: "#2a3a75", fist: "#39477f", cuff: null,
    torsoW: 56, waistW: 38, skin: "#d9a877", shadowRx: 58,
  },
};

// ----- enemy heads (local space) -----
function gruntHead(ctx, r, expr, t, sway) {
  circle(ctx, 0, 0, r, SKIN, 5.5);
  // red bandana over the top/back + knot tails streaming behind
  quadPath(ctx, [
    -r * 0.95, r * 0.28,
    -r * 1.0, -r * 0.5, -r * 0.4, -r * 0.95,
    r * 0.15, -r * 1.05, r * 0.8, -r * 0.8,
    r * 1.0, -r * 0.35, r * 0.72, -r * 0.18,
    r * 0.2, -r * 0.3, -r * 0.5, -r * 0.26,
    -r * 0.95, r * 0.28,
  ], RED, 4.5);
  // bandana tails at back
  const fl = Math.sin(t * 5 + sway) * 3;
  poly(ctx, [-r * 0.9, -r * 0.1, -r * 1.55, r * 0.05 + fl, -r * 1.3, r * 0.32 + fl, -r * 0.85, r * 0.3], RED_D, 4);
  poly(ctx, [-r * 0.92, r * 0.18, -r * 1.42, r * 0.42 - fl, -r * 1.1, r * 0.58 - fl, -r * 0.8, r * 0.45], RED_D, 4);
  // lower-face bandit mask (red cloth over nose/mouth)
  quadPath(ctx, [
    -r * 0.72, r * 0.18,
    -r * 0.4, r * 0.3, r * 0.3, r * 0.32,
    r * 0.72, r * 0.22, r * 0.8, r * 0.55,
    r * 0.45, r * 0.92, -r * 0.2, r * 1.0,
    -r * 0.7, r * 0.8, -r * 0.72, r * 0.18,
  ], RED, 4.2);
  if (!FLASH) { // mask seam folds
    curve(ctx, -r * 0.3, r * 0.4, r * 0.05, r * 0.48, r * 0.4, r * 0.38, 2.4, RED_D);
    lineSeg(ctx, r * 0.1, r * 0.62, r * 0.16, r * 0.9, 2.2, RED_D);
  }
  eyesNorm(ctx, r, expr, false);
  browsAngry(ctx, r, expr === "hurt" ? 3 : 0);
  noseHook(ctx, r * 0.9);
}
function throwerHead(ctx, r, expr, t) {
  circle(ctx, 0, 0, r, SKIN, 5.5);
  // hair tuft at back under cap
  poly(ctx, [-r * 0.95, -r * 0.2, -r * 0.7, -r * 0.55, -r * 0.55, -r * 0.1, -r * 0.8, r * 0.15], HAIR, 3.5);
  // cap: dome + forward brim, tilted
  ctx.save(); ctx.rotate(-0.12);
  quadPath(ctx, [
    -r * 0.95, -r * 0.15,
    -r * 0.8, -r * 0.85, -r * 0.1, -r * 1.08,
    r * 0.55, -r * 0.95, r * 0.85, -r * 0.5,
    r * 0.95, -r * 0.18, r * 0.4, -r * 0.22,
    -r * 0.3, -r * 0.28, -r * 0.95, -r * 0.15,
  ], "#4a2a6b", 4.5);
  poly(ctx, [r * 0.55, -r * 0.34, r * 1.5, -r * 0.42, r * 1.52, -r * 0.2, r * 0.7, -r * 0.12], "#5e3584", 4);
  ctx.restore();
  if (!FLASH) circle(ctx, -r * 0.05, -r * 0.98, 3.4, YEL, 2.6); // cap button
  eyesNorm(ctx, r, expr, false);
  if (!FLASH && expr !== "ko") { // raised worried brows
    ctx.lineCap = "round";
    curve(ctx, -r * 0.05, -r * 0.42, r * 0.3, -r * 0.55, r * 0.55, -r * 0.4, 3, INK);
    curve(ctx, r * 0.6, -r * 0.38, r * 0.85, -r * 0.5, r * 1.0, -r * 0.34, 3, INK);
  }
  noseHook(ctx, r);
  mouth(ctx, r, expr === "norm" ? "worried" : expr);
  if (!FLASH && (expr === "hurt" || expr === "worried")) {
    // sweat drop at temple
    ctx.beginPath();
    ctx.moveTo(r * 0.86, -r * 0.3);
    ctx.quadraticCurveTo(r * 1.02, -r * 0.05, r * 0.86, r * 0.08);
    ctx.quadraticCurveTo(r * 0.7, -r * 0.05, r * 0.86, -r * 0.3);
    ctx.fillStyle = "#7fc4e8"; ctx.fill(); base(ctx, 2.2); ctx.stroke();
  }
}
function bruiserHead(ctx, r, expr) {
  // heavy square jaw (rounded rect-ish via quad)
  quadPath(ctx, [
    -r * 0.95, -r * 0.5,
    -r * 0.9, -r * 0.95, -r * 0.2, -r * 1.05,
    r * 0.5, -r * 1.0, r * 0.92, -r * 0.6,
    r * 0.95, r * 0.1, r * 0.7, r * 0.55,
    r * 0.3, r * 1.05, -r * 0.45, r * 1.05,
    -r * 0.9, r * 0.7, -r * 0.95, -r * 0.5,
  ], "#e8b07d", 5);
  // mohawk spikes (reach well above the tiny head)
  poly(ctx, [
    -r * 0.55, -r * 0.8, -r * 0.62, -r * 1.75, -r * 0.18, -r * 1.05,
    -r * 0.05, -r * 1.95, r * 0.22, -r * 1.1,
    r * 0.32, -r * 1.8, r * 0.58, -r * 1.0,
    r * 0.62, -r * 0.78, -r * 0.55, -r * 0.8,
  ], RED_D, 4);
  // thick brow ridge
  poly(ctx, [-r * 0.75, -r * 0.42, r * 0.85, -r * 0.5, r * 0.9, -r * 0.2, -r * 0.6, -r * 0.14], shade("#e8b07d", 0.82), 3.4);
  eyesNorm(ctx, r, expr, false);
  // wide nose bump
  circle(ctx, r * 0.55, r * 0.22, r * 0.22, "#e8b07d", 3.4);
  mouth(ctx, r, expr === "norm" ? "teeth" : expr);
}
function bossHead(ctx, r, expr, phase2) {
  quadPath(ctx, [
    -r * 0.92, -r * 0.45,
    -r * 0.85, -r * 0.9, -r * 0.15, -r * 1.0,
    r * 0.5, -r * 0.95, r * 0.88, -r * 0.55,
    r * 0.92, r * 0.15, r * 0.65, r * 0.62,
    r * 0.25, r * 1.02, -r * 0.5, r * 1.02,
    -r * 0.88, r * 0.65, -r * 0.92, -r * 0.45,
  ], "#d9a877", 6);
  // grey temple/sideburn patches
  poly(ctx, [-r * 0.88, -r * 0.3, -r * 0.6, -r * 0.42, -r * 0.62, r * 0.25, -r * 0.85, r * 0.3], "#9aa0ad", 3);
  // peaked cap: dome + yellow band + black visor
  quadPath(ctx, [
    -r * 0.95, -r * 0.42,
    -r * 0.85, -r * 1.0, -r * 0.1, -r * 1.18,
    r * 0.55, -r * 1.05, r * 0.9, -r * 0.6,
    r * 0.95, -r * 0.4, r * 0.4, -r * 0.38,
    -r * 0.4, -r * 0.4, -r * 0.95, -r * 0.42,
  ], "#1e2a58", 5);
  poly(ctx, [-r * 0.93, -r * 0.44, r * 0.92, -r * 0.42, r * 0.9, -r * 0.24, -r * 0.9, -r * 0.26], YEL, 3.2);
  // visor peak (black, jutting forward)
  poly(ctx, [r * 0.3, -r * 0.3, r * 1.45, -r * 0.18, r * 1.42, -r * 0.02, r * 0.35, -r * 0.08], "#14100e", 4);
  if (!FLASH) bolt(ctx, r * 0.05, -r * 0.82, 0.62, YEL, 0.1); // cap badge
  browsAngry(ctx, r * 1.08, 0);
  eyesNorm(ctx, r, expr, phase2);
  // strong nose + jaw shade
  poly(ctx, [r * 0.42, r * 0.02, r * 0.68, r * 0.3, r * 0.45, r * 0.36, r * 0.3, r * 0.14], shade("#d9a877", 0.85), 3);
  if (!FLASH) ellipseAt(ctx, -r * 0.1, r * 0.78, r * 0.5, r * 0.16, shade("#d9a877", 0.82), 0);
  mouth(ctx, r, expr === "norm" ? "teeth" : expr);
}
function enemyHead(ctx, kind, cx, cy, tilt, expr, t, sway, phase2) {
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(tilt);
  const r = KINDS[kind].headR;
  if (kind === "grunt") gruntHead(ctx, r, expr, t, sway);
  else if (kind === "thrower") throwerHead(ctx, r, expr, t);
  else if (kind === "bruiser") bruiserHead(ctx, r, expr);
  else bossHead(ctx, r, expr, phase2);
  ctx.restore();
}

// ----- enemy torsos -----
function partPoint(hip, sho, u, side) { // u along hip->sho, side -1..1 across
  let dx = sho[0] - hip[0], dy = sho[1] - hip[1];
  const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
  const px = -dy, py = dx;
  return [lerp(hip[0], sho[0], u) + px * side, lerp(hip[1], sho[1], u) + py * side];
}
function gruntTorso(ctx, hip, sho) {
  const cfg = KINDS.grunt;
  const c = torsoCorners(hip, sho, cfg.torsoW, cfg.waistW);
  poly(ctx, [c[0][0], c[0][1], c[1][0], c[1][1], c[2][0], c[2][1], c[3][0], c[3][1]], "#356b2f", 5.5);
  // cream tee inset (front)
  const t1 = partPoint(hip, sho, 0.98, 5), t2 = partPoint(hip, sho, 0.98, -6);
  const t3 = partPoint(hip, sho, 0.3, -8), t4 = partPoint(hip, sho, 0.3, 7);
  poly(ctx, [t1[0], t1[1], t2[0], t2[1], t3[0], t3[1], t4[0], t4[1]], WHITE, 4);
  // jacket flaps + collar
  const l1 = partPoint(hip, sho, 0.95, 10), l2 = partPoint(hip, sho, 0.55, 11), l3 = partPoint(hip, sho, 0.28, 9);
  if (!FLASH) { lineSeg(ctx, l1[0], l1[1], l2[0], l2[1], 3.4, INK); lineSeg(ctx, l2[0], l2[1], l3[0], l3[1], 3.4, INK); }
  const p1 = partPoint(hip, sho, 0.62, -9), p2 = partPoint(hip, sho, 0.5, -6), p3 = partPoint(hip, sho, 0.62, -10.5);
  poly(ctx, [p1[0], p1[1], p2[0], p2[1], p3[0], p3[1]], "#274d22", 3);
  // belt
  const b1 = partPoint(hip, sho, 0.12, -14), b2 = partPoint(hip, sho, 0.12, 14);
  seg(ctx, b1[0], b1[1], b2[0], b2[1], 5, "#2a1c16");
  const bk = partPoint(hip, sho, 0.12, 3);
  poly(ctx, [bk[0] - 4, bk[1] - 3.5, bk[0] + 4, bk[1] - 3.5, bk[0] + 4, bk[1] + 3.5, bk[0] - 4, bk[1] + 3.5], YEL, 2.6);
}
function throwerTorso(ctx, hip, sho) {
  const cfg = KINDS.thrower;
  // hood lump behind neck (back side)
  const hb = partPoint(hip, sho, 1.0, -13);
  circle(ctx, hb[0], hb[1] + 4, 11, "#5e2c7d", 4.5);
  const c = torsoCorners(hip, sho, cfg.torsoW, cfg.waistW);
  poly(ctx, [c[0][0], c[0][1], c[1][0], c[1][1], c[2][0], c[2][1], c[3][0], c[3][1]], "#7b3fa0", 5.5);
  // shade strip at back
  poly(ctx, [c[1][0], c[1][1], lerp(c[1][0], c[0][0], 0.3), lerp(c[1][1], c[0][1], 0.3),
    lerp(c[2][0], c[3][0], 0.3), lerp(c[2][1], c[3][1], 0.3), c[2][0], c[2][1]], "#5e2c7d", 0);
  // zipper + drawstrings
  if (!FLASH) {
    const z1 = partPoint(hip, sho, 0.96, 2), z2 = partPoint(hip, sho, 0.35, 2);
    lineSeg(ctx, z1[0], z1[1], z2[0], z2[1], 2.8, "#4a2a6b");
    const d1 = partPoint(hip, sho, 0.93, 0);
    lineSeg(ctx, d1[0] - 3, d1[1], d1[0] - 5, d1[1] + 9, 2.6, WHITE);
    lineSeg(ctx, d1[0] + 3, d1[1], d1[0] + 6, d1[1] + 9, 2.6, WHITE);
  }
  // kangaroo pocket
  const k1 = partPoint(hip, sho, 0.34, -8), k2 = partPoint(hip, sho, 0.34, 9);
  const k3 = partPoint(hip, sho, 0.1, 8), k4 = partPoint(hip, sho, 0.1, -7);
  poly(ctx, [k1[0], k1[1], k2[0], k2[1], k3[0], k3[1], k4[0], k4[1]], "#6a3590", 3.6);
  // satchel strap (diagonal) + bag at back hip
  const s1 = partPoint(hip, sho, 0.92, 12), s2 = partPoint(hip, sho, 0.18, -11);
  seg(ctx, s1[0], s1[1], s2[0], s2[1], 4, "#6e4a26");
  const bg = [hip[0] - 15, hip[1] + 9];
  ctx.save(); ctx.translate(bg[0], bg[1]); ctx.rotate(0.14);
  poly(ctx, [-11, -8, 11, -8, 12, 8, -11, 9], "#a8763e", 4.2);
  poly(ctx, [-11, -8, 11, -8, 11, -1, -11, -1], "#8a5f30", 3);
  ctx.restore();
}
function bruiserTorso(ctx, hip, sho) {
  const cfg = KINDS.bruiser;
  // traps: skin humps from neck to shoulders (drawn behind tank top edge)
  const n1 = partPoint(hip, sho, 1.02, -14), n2 = partPoint(hip, sho, 1.02, 14);
  const s1 = partPoint(hip, sho, 0.88, -27), s2 = partPoint(hip, sho, 0.88, 27);
  poly(ctx, [n1[0], n1[1], s1[0], s1[1], lerp(s1[0], s2[0], 0.5), lerp(s1[1], s2[1], 0.5) + 10, n2[0], n2[1]], "#e8b07d", 5);
  const c = torsoCorners(hip, sho, cfg.torsoW, cfg.waistW);
  poly(ctx, [c[0][0], c[0][1], c[1][0], c[1][1], c[2][0], c[2][1], c[3][0], c[3][1]], "#26221f", 6);
  // chest skin triangle above tank edge? tank top edge line
  const e1 = partPoint(hip, sho, 0.8, -24), e2 = partPoint(hip, sho, 0.8, 24);
  if (!FLASH) lineSeg(ctx, e1[0], e1[1], e2[0], e2[1], 4, shade("#26221f", 1.7));
  // red suspenders (front straps over shoulders + buckles)
  for (const sd of [-11, 11]) {
    const a = partPoint(hip, sho, 0.86, sd), b = partPoint(hip, sho, 0.14, sd * 0.85);
    seg(ctx, a[0], a[1], b[0], b[1], 6.5, RED);
    const bk = partPoint(hip, sho, 0.3, sd * 0.9);
    poly(ctx, [bk[0] - 3.5, bk[1] - 3, bk[0] + 3.5, bk[1] - 3, bk[0] + 3.5, bk[1] + 3, bk[0] - 3.5, bk[1] + 3], "#c8ccd4", 2.4);
  }
  // belly shade + belt
  const bel = partPoint(hip, sho, 0.2, 0);
  if (!FLASH) ellipseAt(ctx, bel[0] + 3, bel[1] + 4, 9, 6, "#171310", 0);
  const b1 = partPoint(hip, sho, 0.08, -16), b2 = partPoint(hip, sho, 0.08, 16);
  seg(ctx, b1[0], b1[1], b2[0], b2[1], 5.5, "#3a2c20");
}
function bossTorso(ctx, hip, sho, phase2, t) {
  const cfg = KINDS.boss;
  const c = torsoCorners(hip, sho, cfg.torsoW, cfg.waistW);
  poly(ctx, [c[0][0], c[0][1], c[1][0], c[1][1], c[2][0], c[2][1], c[3][0], c[3][1]], "#2a3a75", 6);
  // back shade
  poly(ctx, [c[1][0], c[1][1], lerp(c[1][0], c[0][0], 0.26), lerp(c[1][1], c[0][1], 0.26),
    lerp(c[2][0], c[3][0], 0.26), lerp(c[2][1], c[3][1], 0.26), c[2][0], c[2][1]], "#1e2a58", 0);
  // pauldrons (shoulder caps)
  for (const sd of [-1, 1]) {
    const pp = partPoint(hip, sho, 0.99, sd * 25);
    ctx.save(); ctx.translate(pp[0], pp[1]);
    let dx = sho[0] - hip[0], dy = sho[1] - hip[1];
    const d = Math.hypot(dx, dy) || 1;
    ctx.rotate(Math.atan2(dy, dx) + Math.PI / 2);
    quadPath(ctx, [-15, -4, -13, -13, 0, -16, 13, -13, 15, -4, 8, 2, -8, 2, -15, -4], "#39477f", 4.5);
    seg(ctx, -11, -9, 11, -9, 3.4, YEL); // trim line
    ctx.restore();
  }
  // chest plate inset with yellow trim edges
  const p1 = partPoint(hip, sho, 0.94, -17), p2 = partPoint(hip, sho, 0.94, 17);
  const p3 = partPoint(hip, sho, 0.48, 14), p4 = partPoint(hip, sho, 0.48, -14);
  poly(ctx, [p1[0], p1[1], p2[0], p2[1], p3[0], p3[1], p4[0], p4[1]], "#39477f", 4.5);
  if (!FLASH) {
    lineSeg(ctx, p1[0], p1[1], p4[0], p4[1], 3.4, YEL);
    lineSeg(ctx, p2[0], p2[1], p3[0], p3[1], 3.4, YEL);
  }
  // storm bolt emblem on chest
  const bp = partPoint(hip, sho, 0.74, 1);
  bolt(ctx, bp[0], bp[1], 1.25, YEL, 0.08);
  // abs plate seams
  if (!FLASH) {
    const a1 = partPoint(hip, sho, 0.44, -13), a2 = partPoint(hip, sho, 0.44, 13);
    const a3 = partPoint(hip, sho, 0.3, -12), a4 = partPoint(hip, sho, 0.3, 12);
    lineSeg(ctx, a1[0], a1[1], a2[0], a2[1], 3, "#1e2a58");
    lineSeg(ctx, a3[0], a3[1], a4[0], a4[1], 3, "#1e2a58");
  }
  // phase-2 glow cracks across chest plate
  if (phase2 && !FLASH) {
    const pulse = 0.75 + 0.25 * Math.sin(t * 9);
    ctx.save(); ctx.globalAlpha = pulse;
    const cp = partPoint(hip, sho, 0.82, -6);
    crackLine(ctx, cp[0], cp[1], [[-2, -14], [5, -5], [1, 3], [8, 10], [4, 18]]);
    const cp2 = partPoint(hip, sho, 0.62, 10);
    crackLine(ctx, cp2[0], cp2[1], [[0, -8], [-5, 0], [1, 7], [-3, 13]]);
    ctx.restore();
  }
  // belt with pouches + bolt buckle
  const w1 = partPoint(hip, sho, 0.16, -19), w2 = partPoint(hip, sho, 0.16, 19);
  seg(ctx, w1[0], w1[1], w2[0], w2[1], 8, "#141a38");
  for (const sd of [-12, 12]) {
    const pp = partPoint(hip, sho, 0.1, sd);
    poly(ctx, [pp[0] - 6, pp[1] - 2, pp[0] + 6, pp[1] - 2, pp[0] + 6, pp[1] + 9, pp[0] - 6, pp[1] + 9], "#39477f", 3.4);
  }
  const bk = partPoint(hip, sho, 0.16, 0);
  circle(ctx, bk[0], bk[1], 6.5, YEL, 3.4);
  bolt(ctx, bk[0], bk[1], 0.5, "#141a38", 0);
}
function crackLine(ctx, x, y, pts) {
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.beginPath(); ctx.moveTo(x + pts[0][0], y + pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(x + pts[i][0], y + pts[i][1]);
  ctx.lineWidth = 6.5; ctx.strokeStyle = "#ff7a1a"; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + pts[0][0], y + pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(x + pts[i][0], y + pts[i][1]);
  ctx.lineWidth = 2.8; ctx.strokeStyle = "#ffd23f"; ctx.stroke();
}
function hazardBand(ctx, x1, y1, x2, y2, w) {
  // yellow band with black diagonal stripes along a segment (forearm/shin guard)
  seg(ctx, x1, y1, x2, y2, w, YEL);
  if (FLASH) return;
  const dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy) || 1;
  const ux = dx / d, uy = dy / d, px = -uy, py = ux;
  for (let u = 0.12; u < 0.95; u += 0.22) {
    const cx = x1 + dx * u, cy = y1 + dy * u;
    lineSeg(ctx, cx - ux * 3 - px * w * 0.5, cy - uy * 3 - py * w * 0.5,
      cx + ux * 3 + px * w * 0.5, cy + uy * 3 + py * w * 0.5, 3.4, INK);
  }
}

// ----- weapons -----
function bottle(ctx, x, y, ang) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  // bottle along +x from hand grip
  poly(ctx, [-4, -4.5, 8, -4.5, 11, -2.6, 11, 2.6, 8, 4.5, -4, 4.5], "#2e9e5b", 3.6);
  poly(ctx, [11, -2.6, 17, -2, 17, 2, 11, 2.6], "#1f7342", 3.2);
  poly(ctx, [17, -2.4, 20, -2.4, 20, 2.4, 17, 2.4], "#ffd23f", 2.8); // foil top
  if (!FLASH) lineSeg(ctx, -1, -2, 7, -2, 2, "rgba(255,255,255,0.75)");
  ctx.restore();
}
function hammer(ctx, x, y, ang, phase2, t) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  // handle along +x, head at far end (perpendicular block)
  seg(ctx, -6, 0, 34, 0, 6.5, "#4a3220");
  ctx.save(); ctx.translate(40, 0); ctx.rotate(Math.PI / 2);
  poly(ctx, [-8, -13, 8, -13, 9, 13, -9, 13], "#8b93a7", 4.5);
  poly(ctx, [-8, -13, 8, -13, 8, -6, -8, -6], "#aab2c4", 0); // face plate top
  poly(ctx, [-9, 8, 9, 8, 9, 13, -9, 13], "#5c6373", 0);    // bottom shade
  if (!FLASH) bolt(ctx, 0, -1, 0.85, YEL, 0);               // bolt decal on head
  if (phase2 && !FLASH) {
    ctx.save(); ctx.globalAlpha = 0.7 + 0.3 * Math.sin(t * 10);
    crackLine(ctx, -4, -12, [[0, 0], [4, 8], [-2, 16], [3, 24]]);
    crackLine(ctx, 5, -10, [[0, 0], [-4, 9], [2, 17]]);
    ctx.restore();
  }
  ctx.restore();
  ctx.restore();
}
// boss cape (dark indigo, jagged hem) behind shoulders
function bossCape(ctx, nbX, nbY, flare, flutter) {
  const sway = Math.sin(flutter) * 4;
  const len = 74 + flare * 16;
  const wid = 30 + flare * 22;
  quadPath(ctx, [
    nbX + 6, nbY - 6,
    nbX - wid, nbY + len * 0.3 + sway * 0.3, nbX - wid - 6, nbY + len * 0.62 + sway,
    nbX - wid * 0.55, nbY + len + sway, nbX - wid * 0.3, nbY + len * 0.88,
    nbX - wid * 0.08, nbY + len * 1.02 + sway * 0.6, nbX + 2, nbY + len * 0.9,
    nbX + 6, nbY + 10, nbX + 6, nbY - 6,
  ], "#1b2347", 5.5);
  if (!FLASH) curve(ctx, nbX - 4, nbY + 8, nbX - wid * 0.5, nbY + len * 0.5, nbX - wid * 0.3, nbY + len * 0.85, 3.2, "#39477f");
}

// ----- enemy pose engine -----
// Returns joint targets for the state machine. cfg drives proportions.
function enemyPose(e, t) {
  const kind = e.kind || "grunt";
  const cfg = KINDS[kind];
  const st = e.state || "chase";
  const stt = e.stateT || 0;
  const P = {
    hipX: 0, hipY: cfg.hipY, lean: 0.08, headTilt: 0.03, expr: "norm",
    handF: null, handB: null, footF: null, footB: null, toeF: 0.08, toeB: 0.3,
    mode: "stand", layAngle: 0, weaponAng: 0, showWeapon: false, hasBottle: false,
    bottleHand: "F", burst: 0, dust: 0,
  };
  const swayId = ((e.id || 0) % 7) * 1.37;
  // stance defaults (feet planted, guard hands)
  const stance = (spread, lx) => {
    P.footF = [spread, 0]; P.footB = [-spread * 0.85, 0];
    P.toeB = 0.35; P.hipY = cfg.hipY + 2;
    if (lx !== undefined) P.footB[0] = lx;
  };
  const guardHands = (k) => {
    P.handF = [26 * k, SY + 8];
    P.handB = [10 * k, SY + 22];
  };
  const k = cfg.hipY / -57; // proportion scale vs Nova
  const SY = cfg.hipY + cfg.shoRel; // shoulder-center absolute Y (hand targets are SY-relative)

  if (st === "spawn") {
    const u = ss(0, 0.45, stt);
    stance(15 * k, -13 * k);
    P.hipY = cfg.hipY + (1 - u) * 20 * k + 2;
    P.lean = 0.3 * (1 - u) + 0.08;
    P.handF = [24 * k, SY + 10 + (1 - u) * 12];
    P.handB = [2, SY + 22];
    P.dust = 1 - u;
    P.toeF = 0.1; P.toeB = 0.4;
  } else if (st === "chase" || st === "idle") {
    const rate = kind === "boss" ? 1.05 : kind === "bruiser" ? 1.15 : 1.55;
    const ph = frac(stt * rate + swayId);
    const stride = kind === "boss" ? 21 : kind === "bruiser" ? 18 : kind === "thrower" ? 15 : 16;
    const lift = kind === "boss" ? 11 : 13;
    const gF = gaitFoot(ph, 0, stride, lift);
    const gB = gaitFoot(ph + 0.5, 0, stride, lift);
    P.footF = [gF.fx, gF.fy]; P.toeF = gF.toe;
    P.footB = [gB.fx, gB.fy]; P.toeB = gB.toe;
    P.hipY = cfg.hipY + 2.4 * Math.cos(ph * TAU * 2) + 1;
    P.lean = kind === "boss" ? 0.1 : 0.13;
    const pumpF = Math.sin(ph * TAU + Math.PI), pumpB = Math.sin(ph * TAU);
    if (kind === "grunt") {
      P.handF = [25 + pumpF * 5, SY + 10 - pumpF * 3];
      P.handB = [9 + pumpB * 5, SY + 22 - pumpB * 3];
    } else if (kind === "thrower") {
      P.handF = [20, SY + 30]; // bottle hand carried low-forward
      P.handB = [4 + pumpB * 7, SY + 30 - pumpB * 4];
      P.hasBottle = true;
    } else if (kind === "bruiser") {
      P.handF = [16 + pumpF * 6, SY + 38 - pumpF * 4]; // heavy low swing
      P.handB = [2 + pumpB * 6, SY + 38 - pumpB * 4];
    } else { // boss: hammer rested on shoulder in front hand
      P.handF = [16, SY - 16];
      P.handB = [2 + pumpB * 7, SY + 30 - pumpB * 4];
      P.showWeapon = true; P.weaponAng = -2.25; // head up behind
    }
  } else if (st === "windup") {
    const u = ss(0, 0.32, stt);
    const charge = e.bossMove === "charge";
    stance(16 * k, -15 * k);
    if (kind === "grunt") {
      P.handF = [27 - 32 * u, SY - 2 - 22 * u]; // fist pulled way back-up
      P.handB = [12, SY + 20];
      P.lean = 0.08 - 0.16 * u;
    } else if (kind === "thrower") {
      P.handF = [20 - 14 * u, SY + 26 - 58 * u]; // bottle raised high-back
      P.handB = [8, SY + 20];
      P.lean = 0.1 - 0.14 * u;
      P.headTilt = -0.08 * u;
      P.hasBottle = true;
    } else if (kind === "bruiser") {
      P.handF = [22 - 26 * u, SY + 2 - 40 * u]; // haymaker cocked overhead
      P.handB = [8, SY + 28];
      P.lean = 0.06 - 0.18 * u;
      P.hipY += 3 * u;
    } else { // boss
      if (charge) {
        P.lean = 0.1 + 0.3 * u;
        P.hipY += 6 * u;
        P.handF = [6, SY + 36 * u]; // hammer dragged low-back
        P.handB = [-6, SY + 24];
        P.footF = [20 * k, 0]; P.footB = [-18 * k, 0];
      } else {
        P.handF = [14 - 8 * u, SY - 18 - 34 * u]; // hammer raised overhead
        P.handB = [-8, SY + 16];
        P.lean = 0.08 - 0.14 * u;
        P.hipY += 2 * u;
      }
      P.showWeapon = true;
      P.weaponAng = charge ? 0.9 : -2.5 + 0.3 * u;
    }
    P.expr = "teeth";
  } else if (st === "attack") {
    const u = clamp(stt / 0.26, 0, 1);
    const ext = ss(0.05, 0.4, u);
    stance(16 * k, -15 * k);
    if (kind === "grunt") {
      P.handF = [lerp(-3, 54, ext), lerp(SY - 24, SY - 6, ext)];
      P.handB = [10, SY + 20];
      P.lean = lerp(-0.08, 0.26, ext);
      P.hipX = 9 * ext; P.footF = [26 * k, 0];
    } else if (kind === "thrower") {
      // throwing follow-through: hand whipped across/down front, bottle released
      P.handF = [lerp(54, 36, ext), lerp(SY - 26, SY + 16, ext)];
      P.handB = [-4, SY + 26];
      P.lean = lerp(-0.04, 0.3, ext);
      P.hipX = 5 * ext;
    } else if (kind === "bruiser") {
      // overhead haymaker arcing down-forward
      P.handF = [lerp(-2, 48, ext), lerp(SY - 40, SY + 60, ext * ext)];
      P.handB = [6, SY + 28];
      P.lean = lerp(-0.12, 0.34, ext);
      P.hipX = 7 * ext; P.footF = [26 * k, 0];
    } else { // boss slam
      P.handF = [lerp(6, 52, ext), lerp(SY - 48, SY + 70, ext)];
      P.handB = [-10, SY + 28];
      P.lean = lerp(-0.06, 0.6, ext);
      P.hipY += 10 * ext; // crouch into the slam so the hammer head reaches the ground
      P.hipX = 8 * ext; P.footF = [24 * k, 0]; P.footB = [-20 * k, 0];
      P.showWeapon = true; P.weaponAng = lerp(-2.2, 1.05, ext);
      P.burst = ss(0.35, 0.5, u) * (1 - ss(0.6, 1, u));
    }
    P.expr = "roar";
  } else if (st === "charge") { // boss charge dash
    const ph = frac(stt * 2.3 + swayId);
    const gF = gaitFoot(ph, 0, 22, 12);
    const gB = gaitFoot(ph + 0.5, 0, 22, 12);
    P.footF = [gF.fx, gF.fy]; P.toeF = gF.toe;
    P.footB = [gB.fx, gB.fy]; P.toeB = gB.toe;
    P.hipY = cfg.hipY + 2 * Math.cos(ph * TAU * 2);
    P.lean = 0.55;
    P.headTilt = -0.1;
    P.handF = [10, SY + 38];  // hammer trailing low behind
    P.handB = [28, SY + 10];   // free arm driving forward
    P.showWeapon = true; P.weaponAng = 1.15;
    P.expr = "roar";
  } else if (st === "recover") {
    const u = ss(0, 0.4, stt);
    stance(15 * k, -13 * k);
    if (kind === "boss") {
      P.handF = [lerp(52, 16, u), lerp(SY + 70, SY - 16, u)];
      P.handB = [-8, SY + 28];
      P.showWeapon = true; P.weaponAng = lerp(1.05, -2.25, u);
    } else if (kind === "thrower") {
      P.handF = [lerp(36, 20, u), lerp(SY + 16, SY + 30, u)];
      P.handB = [4, SY + 28];
    } else if (kind === "bruiser") {
      P.handF = [lerp(48, 18, u), lerp(SY + 60, SY + 36, u)];
      P.handB = [4, SY + 30];
    } else {
      P.handF = [lerp(54, 25, u), lerp(SY - 6, SY + 8, u)];
      P.handB = [9, SY + 20];
    }
    P.lean = lerp(0.3, 0.1, u);
    P.hipX = lerp(6, 0, u);
    P.headTilt = 0.12 * (1 - u);
  } else if (st === "hurt") {
    const env = ss(0, 0.07, stt) * (1 - ss(0.16, 0.3, stt) * 0.55);
    stance(15 * k, -14 * k);
    P.lean = 0.08 - 0.3 * env;
    P.headTilt = -0.3 * env;
    P.expr = "hurt";
    P.handF = [22 * k - 8 * env, SY + 4 + 18 * env];
    P.handB = [4 - 8 * env, SY + 24 + 12 * env];
    P.hipY += 2 * env;
    if (kind === "boss") { P.showWeapon = true; P.weaponAng = -1.9; }
    if (kind === "thrower") P.hasBottle = env < 0.5;
  } else if (st === "launched") {
    P.mode = "air";
    P.expr = "hurt";
    P.lean = -0.42;
    P.handF = [34 * k, SY - 32 * k];
    P.handB = [-30 * k, SY - 20 * k];
    P.footF = [20 * k, -8]; P.toeF = 0.9;
    P.footB = [-16 * k, -14]; P.toeB = 0.7;
    P.hipY = cfg.hipY + 4;
    if (kind === "boss") { P.showWeapon = true; P.weaponAng = -0.6; }
    if (kind === "thrower") P.hasBottle = true;
  } else if (st === "down" || st === "dead") {
    P.mode = "down";
    P.layAngle = st === "dead" ? -1.45 : -1.38;
    P.expr = "ko";
    P.lean = 0.14;
    P.headTilt = 0.25;
    const spreadHands = st === "dead" ? 1.5 : 1;
    P.handF = [36 * k * spreadHands, SY + 10];
    P.handB = [-26 * k, SY - 24 * k];
    P.footF = [18 * k, -3]; P.toeF = 0.5;
    P.footB = [-9 * k, -1]; P.toeB = 0.8;
    if (kind === "boss") { P.showWeapon = true; P.weaponAng = 0.4; }
  } else if (st === "getup") {
    const u = ss(0.05, 0.42, stt);
    P.mode = "getup";
    P.lean = lerp(0.62, 0.12, u);
    P.hipY = lerp(cfg.hipY * 0.68, cfg.hipY + 2, u);
    P.footF = [19 * k, 0]; P.toeF = 0.1;
    P.footB = [-15 * k, -3]; P.toeB = 0.95;
    P.handF = [lerp(-24 * k, 24 * k, u), lerp(-4, SY + 8, u)]; // planted -> guard
    P.handB = [lerp(-4, 8 * k, u), lerp(SY + 26, SY + 20, u)];
    P.headTilt = lerp(-0.25, 0.03, u);
    if (kind === "boss") { P.showWeapon = true; P.weaponAng = lerp(0.2, -2.25, u); }
  } else if (st === "stagger") {
    stance(17 * k, -16 * k);
    P.lean = 0.34 + 0.05 * Math.sin(t * 3.1 + swayId);
    P.headTilt = 0.42;
    P.expr = "hurt";
    P.handF = [18 * k, SY + 42 * k]; // dangling
    P.handB = [0, SY + 44 * k];
    P.hipY += 3;
    if (kind === "boss") { P.showWeapon = true; P.weaponAng = 0.7; }
  } else if (st === "phase") { // boss roar / phase change
    stance(20 * k, -19 * k);
    P.lean = -0.14;
    P.headTilt = -0.3;
    P.expr = "roar";
    P.handF = [14 * k, SY - 54 * k]; // hammer raised skyward
    P.handB = [-30 * k, SY + 2];
    P.burst = 1;
    P.showWeapon = true; P.weaponAng = -2.7;
    P.hipY = cfg.hipY - 2;
  } else { // fallback: chase-ish stance guard
    stance(15 * k, -13 * k);
    guardHands(k);
  }
  if (!P.handF) P.handF = [26 * k, SY + 8];
  if (!P.handB) P.handB = [10 * k, SY + 22];
  if (!P.footF) P.footF = [15 * k, 0];
  if (!P.footB) P.footB = [-13 * k, 0];
  P.swayId = swayId;
  return P;
}

function drawEnemyBody(ctx, e, t) {
  const kind = e.kind || "grunt";
  const cfg = KINDS[kind];
  const P = enemyPose(e, t);
  const phase2 = kind === "boss" && ((e.phase || 1) >= 2 || e.state === "phase");
  const st = e.state || "chase";

  // boss cape behind everything (not when flat down lately: still pooled behind reads fine)
  const hip0 = [P.hipX, P.hipY];
  const cc = Math.cos(P.lean), sc = Math.sin(P.lean);
  // quick shoulder estimate for cape anchor
  const shoEst = [hip0[0] + 2 * cc - cfg.shoRel * sc * 1, hip0[1] + 2 * sc + cfg.shoRel * cc];
  if (kind === "boss") {
    const flare = st === "phase" ? 1 : st === "charge" ? 0.5 : 0.15;
    bossCape(ctx, shoEst[0] - 12, shoEst[1] + 4, flare, t * 2.4 + P.swayId);
  }
  if (st === "phase") { // roar burst lines behind shoulders
    if (!FLASH) {
      ctx.lineCap = "round";
      for (let i = 0; i < 6; i++) {
        const a = -2.4 + i * 0.62;
        const bx = shoEst[0] + Math.cos(a) * 34, by = shoEst[1] + Math.sin(a) * 30;
        lineSeg(ctx, bx, by, bx + Math.cos(a) * 13, by + Math.sin(a) * 13, 4.5, i % 2 ? YEL : RED);
      }
    }
  }

  // down/dead: rotate the whole template flat about the feet
  if (P.mode === "down") {
    ctx.save();
    ctx.translate(4, -7);
    ctx.rotate(P.layAngle);
    ctx.translate(-4, 0);
    drawEnemyTemplate(ctx, e, cfg, P, t, phase2, true);
    ctx.restore();
    // dropped hammer beside a downed boss
    if (kind === "boss") hammer(ctx, 38, -4, 0.5, phase2, t);
    return;
  }
  drawEnemyTemplate(ctx, e, cfg, P, t, phase2, false);
}

function drawEnemyTemplate(ctx, e, cfg, P, t, phase2, flat_) {
  const kind = e.kind || "grunt";
  const hip = [P.hipX, P.hipY];
  const c = Math.cos(P.lean), s = Math.sin(P.lean);
  const sho = [hip[0] + 2 * c - cfg.shoRel * s, hip[1] + 2 * s + cfg.shoRel * c];
  const shoF = [sho[0] + cfg.torsoW * 0.3, sho[1] + 3];
  const shoB = [sho[0] - cfg.torsoW * 0.3, sho[1] + 4];
  let dx = sho[0] - hip[0], dy = sho[1] - hip[1];
  const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
  const head = [sho[0] + dx * (cfg.neck + 2) + 2, sho[1] + dy * (cfg.neck + 2)];
  const hipF = [hip[0] + cfg.hipY * -0.09, hip[1] + 2];
  const hipB = [hip[0] + cfg.hipY * 0.09, hip[1] + 2];

  const legF = ik(hipF[0], hipF[1], P.footF[0], P.footF[1], cfg.legL1, cfg.legL2, 1, 0.25);
  const legB = ik(hipB[0], hipB[1], P.footB[0], P.footB[1], cfg.legL1, cfg.legL2, 1, 0.25);
  const armF = ik(shoF[0], shoF[1], P.handF[0], P.handF[1], cfg.armL1, cfg.armL2, -0.25, 1);
  const armB = ik(shoB[0], shoB[1], P.handB[0], P.handB[1], cfg.armL1, cfg.armL2, -0.25, 1);

  const legCfgF = { pants: cfg.pants, boot: cfg.boot, shoe: cfg.shoe, bootS: cfg.bootS, legW1: cfg.legW1, legW2: cfg.legW2 };
  drawLeg(ctx, hipB, [legB.jx, legB.jy], [legB.tx, legB.ty], P.toeB, legCfgF, true);
  // boss shin hazard guard on front leg
  drawLeg(ctx, hipF, [legF.jx, legF.jy], [legF.tx, legF.ty], P.toeF, legCfgF, false);
  if (kind === "boss" && !flat_) {
    hazardBand(ctx, legF.jx, legF.jy - 4, legF.tx, legF.ty - 8, cfg.legW2 * 0.82);
  }

  const armCfgF = { armUp: cfg.armUp, armFo: cfg.armFo, armW1: cfg.armW1, armW2: cfg.armW2, fistR: cfg.fistR, cuff: cfg.cuff };
  // back arm
  drawArm(ctx, shoB, [armB.jx, armB.jy], [armB.tx, armB.ty], armCfgF, true, shade(cfg.fist, 0.78));

  // torso per kind
  if (kind === "grunt") gruntTorso(ctx, hip, sho);
  else if (kind === "thrower") throwerTorso(ctx, hip, sho);
  else if (kind === "bruiser") bruiserTorso(ctx, hip, sho);
  else bossTorso(ctx, hip, sho, phase2, t);

  // head
  enemyHead(ctx, kind, head[0], head[1], P.headTilt + P.lean * 0.3, P.expr, t, P.swayId, phase2);

  // front arm (with boss forearm hazard guard drawn over forearm segment)
  drawArm(ctx, shoF, [armF.jx, armF.jy], [armF.tx, armF.ty], armCfgF, false, cfg.fist);
  if (kind === "boss" && !flat_) {
    hazardBand(ctx, armF.jx, armF.jy, lerp(armF.jx, armF.tx, 0.72), lerp(armF.jy, armF.ty, 0.72), cfg.armW2 * 0.95);
  }

  // weapons / props in front hand
  if (P.showWeapon && kind === "boss") {
    const hx = armF.tx, hy = armF.ty;
    // gauntlet grip over handle root
    hammer(ctx, hx, hy, P.weaponAng, phase2, t);
    circle(ctx, hx, hy, cfg.fistR * 0.72, cfg.fist, 4.2);
  }
  if (P.hasBottle && kind === "thrower") {
    const bx = armF.tx, by = armF.ty;
    const ang = Math.atan2(by - armF.jy, bx - armF.jx) + 0.35;
    bottle(ctx, bx + 4, by, ang);
    circle(ctx, bx, by, cfg.fistR * 0.8, cfg.fist, 3.8);
  }

  // slam impact dust at hammer ground point
  if (P.burst > 0 && !FLASH) {
    const bxf = P.footF[0] + 44, byf = -3;
    ctx.save(); ctx.globalAlpha = 0.85 * P.burst;
    circle(ctx, bxf - 14, byf - 2, 7, "#d8cdb2", 3.4);
    circle(ctx, bxf + 4, byf - 6, 9, "#e6dcc0", 3.4);
    circle(ctx, bxf + 20, byf - 2, 6.5, "#d8cdb2", 3.4);
    ctx.restore();
  }
  // spawn dust
  if (P.dust > 0.05 && !FLASH) {
    ctx.save(); ctx.globalAlpha = 0.8 * P.dust;
    circle(ctx, P.footB[0] - 4, -4, 7, "#d8cdb2", 3.2);
    circle(ctx, P.footF[0] + 6, -5, 8, "#e6dcc0", 3.2);
    ctx.restore();
  }

  // telegraph "!" during windup
  if (e.state === "windup" && !flat_) {
    const bs = kind === "boss" ? 1.7 : kind === "bruiser" ? 1.45 : 1.2;
    bangMark(ctx, head[0] + 10, head[1] - cfg.headR - 20 * bs + Math.sin(t * 10) * 2, bs, t);
  }
  // stagger stars
  if (e.state === "stagger" && !flat_) orbitStars(ctx, head[0], head[1] - cfg.headR - 6, t, 3, 20, 4);
  if ((e.state === "dead") && flat_) orbitStars(ctx, head[0] + 6, head[1] - 4, t, 2, 15, 8);
}

// ============================== PUBLIC API ==============================
function drawShadow(ctx, rx, alt, wide) {
  const shrink = 1 / (1 + Math.max(0, alt) * 0.004);
  const alpha = clamp(0.3 - Math.max(0, alt) * 0.0009, 0.1, 0.3);
  ctx.save();
  ctx.globalAlpha = FLASH ? 0.35 : alpha;
  ctx.beginPath();
  ctx.ellipse(0, 2, rx * shrink * (wide || 1), rx * 0.3 * shrink * 1, 0, 0, TAU);
  ctx.fillStyle = INK; ctx.fill();
  ctx.restore();
}

export function drawHero(ctx, hero, t) {
  const alt = hero.alt || 0;
  const action = hero.action || "idle";
  const P = heroPose(hero, t);
  ctx.save();
  // invulnerability blink (not during dash, which has its own read)
  let alpha = 1;
  if ((hero.invuln || 0) > 0 && action !== "dash") {
    alpha = Math.floor((t || 0) * 12) % 2 === 0 ? 0.45 : 1;
  }
  drawShadow(ctx, 31, alt, action === "down" ? 1.7 : 1);
  ctx.translate(0, -alt);
  ctx.globalAlpha = alpha;
  const prevFlash = FLASH;
  FLASH = (hero.flash || 0) > 0;
  if (P.layAngle) {
    // cape pooled on the ground behind the fallen body (drawn unrotated)
    quadPath(ctx, [-8, -4, -30, -16, -54, -10, -42, -2, -18, 2, -4, -1, -8, -4], YEL, 5);
    curve(ctx, -14, -6, -30, -11, -44, -7, 3, YEL_D);
    ctx.save();
    ctx.translate(5, -6);
    ctx.rotate(P.layAngle);
    ctx.translate(-5, 0);
    drawNovaBody(ctx, P, hero);
    ctx.restore();
  } else {
    drawNovaBody(ctx, P, hero);
  }
  FLASH = prevFlash;
  ctx.restore();
}

export function drawEnemy(ctx, enemy, t) {
  const alt = enemy.alt || 0;
  const cfg = KINDS[enemy.kind] || KINDS.grunt;
  const st = enemy.state || "chase";
  const wide = st === "down" || st === "dead" ? 1.75 : 1;
  ctx.save();
  drawShadow(ctx, cfg.shadowRx, alt, wide);
  ctx.translate(0, -alt);
  // spawn fade-in
  if (st === "spawn") ctx.globalAlpha = 0.35 + 0.65 * ss(0, 0.3, enemy.stateT || 0);
  const prevFlash = FLASH;
  FLASH = (enemy.flash || 0) > 0;
  drawEnemyBody(ctx, enemy, t);
  FLASH = prevFlash;
  ctx.restore();
}

export function drawFighter(ctx, entity, t) {
  if (!entity) return;
  if (!entity.kind) drawHero(ctx, entity, t);
  else drawEnemy(ctx, entity, t);
}
