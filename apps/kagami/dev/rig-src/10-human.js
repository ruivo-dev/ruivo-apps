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
