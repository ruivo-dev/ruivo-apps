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
  if (shade) strip(shadeSide || -1, 0.48, 1.04, shade, 0, n - 1);
  if (hi) { const a = hiFrom === undefined ? 0 : Math.floor(hiFrom * (n - 1)), b = hiTo === undefined ? n - 1 : Math.ceil(hiTo * (n - 1)); strip(hiSide || 1, 0.22, 0.58, hi, a, b); }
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
  // hilt: wrapped lacquer with gold diamond ito + pommel cap
  fb.polyO(poly4(-6.4, 1.6, -1.35 - 0.2 * bw, 1.35 + 0.2 * bw), pal.hilt, ink);
  fb.poly(poly4(-5.8, 0.7, -1.7, 0.7), pal.hiltShade || '#2c0a14');
  for (let i = 0; i < 3; i++) {
    const t0 = -5.4 + i * 1.35;
    fb.line(...pt(t0, -1.0), ...pt(t0 + 0.8, 0), pal.hilt2);
    fb.line(...pt(t0, 1.0), ...pt(t0 + 0.8, 0), pal.hilt2);
  }
  fb.diskO(...pt(-6.5, 0), 1.45, pal.guard, ink);
  fb.disk(...pt(-6.8, -0.4), 0.55, pal.guardHi);
  // guard (tsuba) with punched rim
  const g = [...pt(1.3, -4.1), ...pt(3.1, -4.1), ...pt(3.1, 4.1), ...pt(1.3, 4.1)];
  fb.polyO(g, pal.guard, ink);
  fb.thick(...pt(2.05, -3.2), ...pt(2.05, 3.2), 0.9, 0.9, pal.guardHi);
  fb.diskO(...pt(2.1, -2.6), 0.55, pal.hilt, ink);
  fb.diskO(...pt(2.1, 2.6), 0.55, pal.hilt, ink);
  // blade: tapered gentle curve toward -n
  const seg = 5, top = [], bot = [], curve = 2.2 * (L / 24);
  const halfW = 1.25 * bw;
  for (let i = 0; i <= seg; i++) {
    const s = i / seg, t = 3 + s * L, o = -curve * s * s, w = halfW * (1 - 0.66 * s);
    top.push(...pt(t, o - w)); bot.push(pt(t, o + w));
  }
  bot.reverse();
  const bp = top.slice();
  for (const q of bot) bp.push(q[0], q[1]);
  // glow backing in ink form
  if (pal.bladeGlow) {
    fb.polyO([...pt(3, -3.4 * bw), ...pt(3 + L * 0.9, -3.8 * bw - curve), ...pt(3 + L * 1.06, -curve), ...pt(3 + L * 0.7, 2.6 * bw)], pal.bladeGlow, undefined);
  }
  fb.polyO(bp, pal.blade1, ink);
  // temper line (hamon): bright wavy edge along the cutting side
  fb.thick(...pt(4, 0.25 * bw), ...pt(3 + L * 0.9, -curve * 0.8 + 0.25), 1.15 * bw, 0.55, pal.blade0);
  for (let i = 0; i < 4; i++) {
    const s0 = 0.12 + i * 0.21, s1 = s0 + 0.12;
    fb.line(...pt(3 + L * s0, curve - curve * s0 * s0 + 0.55 * bw), ...pt(3 + L * s1, curve - curve * s1 * s1 + 0.05 * bw), pal.blade2, 220);
  }
  // ridge highlight along spine
  fb.thick(...pt(4, -0.85 * bw), ...pt(3 + L * 0.94, -curve * 0.9 - 0.85 * bw), 0.75 * bw, 0.4, pal.blade2);
  // habaki collar
  fb.polyO(poly4(3.1, -1.5 * bw, 4.1, 1.5 * bw), pal.guard, ink);
  fb.line(...pt(3.5, -1.1 * bw), ...pt(3.5, 1.1 * bw), pal.guardHi, 230);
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
  const drop = Math.min(7.6, 3.4 + len * 0.14) * (back ? 0.84 : 1);
  const pouch = [
    sx - nx * 2.6 - ux * 0.5, sy - ny * 2.6 - uy * 0.5,
    midX - nx * 3.6 + ux * 0.6, midY - ny * 3.6 + uy * 0.6,
    hx - nx * 4.1 - ux * 0.6, hy - ny * 4.1 - uy * 0.6 + drop,
    hx - nx * 0.5 - ux * 3.2, hy - ny * 0.5 - uy * 3.2 + drop * 0.72,
    hx + nx * 1.9 - ux * 2.3, hy + ny * 1.9 - uy * 2.3 + drop * 0.1,
    midX + nx * 3.0, midY + ny * 3.0 + 0.6,
    sx + nx * 2.5, sy + ny * 2.5,
  ];
  fb.polyO(pouch, back ? pal.sleeveBack : pal.sleeveShade, ink);
  // deep inner fold shadow on the pouch
  fb.poly([
    midX - nx * 1.8 + ux * 0.4, midY - ny * 1.8 + uy * 0.4,
    hx - nx * 3.2 - ux * 0.4, hy - ny * 3.2 - uy * 0.4 + drop * 0.96,
    hx - nx * 1.4 - ux * 2.2, hy - ny * 1.4 - uy * 2.2 + drop * 0.76,
    midX - nx * 0.2 + ux * 1.0, midY - ny * 0.2 + uy * 1.0 + 1.4,
  ], back ? pal.sleeveBack : pal.sleeveBack, 235);
  // fold highlight on pouch (warm-lit facing edge)
  fb.thick(hx - nx * 2.2 - ux * 1.0, hy - ny * 2.2 - uy * 1.0 + drop * 0.30, hx - nx * 1.1 - ux * 2.2, hy - ny * 1.1 - uy * 2.2 + drop * 0.76, 1.3, 0.9, back ? pal.sleeveBack : pal.sleeve);
  fb.thick(hx - nx * 3.4 - ux * 0.2, hy - ny * 3.4 - uy * 0.2 + drop * 0.34, hx - nx * 2.7 - ux * 1.4, hy - ny * 2.7 - uy * 1.4 + drop * 0.62, 0.9, 0.7, back ? pal.sleeveBack : pal.sleeveHi, 220);
  // gold hem trim + white inner lining peeking from pouch mouth
  fb.thick(hx - nx * 3.9 - ux * 0.7, hy - ny * 3.9 - uy * 0.7 + drop - 0.5, hx - nx * 0.8 - ux * 3.0, hy - ny * 0.8 - uy * 3.0 + drop * 0.74, 1.15, 1.15, pal.gold, back ? 200 : 255);
  fb.thick(hx - nx * 1.7 - ux * 2.7, hy - ny * 1.7 - uy * 2.7 + drop * 0.34, hx - nx * 1.0 - ux * 3.3, hy - ny * 1.0 - uy * 3.3 + drop * 0.2, 0.9, 0.8, pal.collar1, 215);
  // sleeve tube: shoulder -> wrist (wide furisode)
  fb.limbO(sx, sy, hx, hy, back ? 4.9 : 5.3, back ? 6.7 : 7.4, back ? pal.sleeveBack : pal.sleeve, ink);
  // shaded underside of tube
  fb.thick(sx - nx * 1.4 + ux * 1.2, sy - ny * 1.4 + uy * 1.2, hx - nx * 1.9 + ux * 1.6, hy - ny * 1.9 + uy * 1.6, 1.5, 1.7, back ? pal.sleeveShade : pal.sleeveShade, 235);
  // warm highlight strip along top of sleeve
  fb.thick(sx + nx * 1.2, sy + ny * 1.2, hx + nx * 1.8, hy + ny * 1.8, 1.25, 1.5, back ? pal.sleeveBack : pal.sleeveHi);
  fb.thick(sx + nx * 1.9, sy + ny * 1.9, midX + nx * 2.4, midY + ny * 2.4, 0.75, 0.85, back ? pal.sleeveShade : (pal.sleevePale || pal.sleeveHi), 190);
  // gold band near wrist
  fb.thick(hx - nx * 2.5 - ux * 2.0, hy - ny * 2.5 - uy * 2.0, hx + nx * 2.5 - ux * 2.0, hy + ny * 2.5 - uy * 2.0, 1.5, 1.5, pal.gold, 255);
  fb.thick(hx - nx * 2.4 - ux * 1.7, hy - ny * 2.4 - uy * 1.7, hx - nx * 0.4 - ux * 1.7, hy - ny * 0.4 - uy * 1.7, 0.65, 0.65, pal.goldHi, 235);
  // white cuff at wrist
  fb.thick(hx - nx * 2.6 - ux * 0.9, hy - ny * 2.6 - uy * 0.9, hx + nx * 2.6 - ux * 0.9, hy + ny * 2.6 - uy * 0.9, 2.5, 2.5, pal.collar1);
  fb.line(hx - nx * 2.6 - ux * 0.9, hy - ny * 2.6 - uy * 0.9 - 1.3, hx + nx * 2.6 - ux * 0.9, hy + ny * 2.6 - uy * 0.9 - 1.3, ink);
  fb.thick(hx - nx * 2.0 - ux * 0.7, hy - ny * 2.0 - uy * 0.7, hx + nx * 0.3 - ux * 0.7, hy + ny * 0.3 - uy * 0.7, 0.9, 0.9, pal.collar2);
}

function huHand(fb, hx, hy, pal, r) {
  const R0 = (r || 2.35) * 0.9;
  fb.diskO(hx, hy, R0, pal.skin1, INK);
  fb.disk(hx - 0.5, hy - 0.55, R0 * 0.55, pal.skin2);
  fb.disk(hx + 0.6, hy + 0.7, R0 * 0.45, pal.skin0, 210);
  fb.line(hx - 0.8, hy + 0.4, hx + 0.1, hy + 0.8, pal.skin0, 200);
}

// ---------- smear ----------
// The engine now draws the canonical SLASH_ARC at true hit range/arc, so the
// rig's baked smear is only a short body-level ribbon/wedge near the blade
// (<= ~18 px total reach, non-dominant). It no longer competes with the VFX arc.
function huSmear(fb, p, pal, cx, cy) {
  if (!p.smear) return;
  const wpn = p._weapon || 0;
  const a0 = p.sa0 * Math.PI / 180, a1 = p.sa1 * Math.PI / 180;
  // smears stay body-level in screen pixels regardless of the sprite scale
  const k = 1 / (fb.s || 1);
  let R, W, span, cCore, cMid, cOut;
  if (wpn === 1) {
    // tessen: wider, shorter fan-shaped crescent in paper/pink/gold
    R = Math.min(14, (p.smrR || 34) * 0.40) * k;
    W = Math.min(7.4, Math.max(4.4, (p.smrW || 9) * 0.62)) * k;
    span = Math.min(Math.abs(a1 - a0), 1.65);
    cCore = '#ffffff'; cMid = '#ffe3ea'; cOut = '#f6c453';
  } else if (wpn === 2) {
    // odachi: longer, heavier cool-steel arc (still body-level, <= 21 px radius)
    R = Math.min(21, (p.smrR || 34) * 0.585) * k;
    W = Math.min(6.4, Math.max(3.4, (p.smrW || 9) * 0.56)) * k;
    span = Math.min(Math.abs(a1 - a0), 1.32);
    cCore = '#ffffff'; cMid = pal.blade1 || '#b4d3e6'; cOut = pal.blade0 || '#6992b0';
  } else {
    // katana: unchanged short ribbon
    R = Math.min(15.5, (p.smrR || 34) * 0.45) * k;
    W = Math.min(4.6, Math.max(2.4, (p.smrW || 9) * 0.42)) * k;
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
  const maxRR = (wpn === 2 ? 21.5 : wpn === 1 ? 17.0 : 17.6) * k;
  for (let i = 0; i < 2; i++) {
    const ang = a1 - dir * (0.10 + i * 0.12), rr = Math.min(R + (0.2 + i * 0.7) * k, maxRR);
    fb.disk(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr, (1.0 - i * 0.28) * k, i ? cMid : cCore, 200);
  }
}

function huPetalFx(fb, p, pal, cx, baseY) {
  const d = p.dissolve || 0;
  if (d <= 0.02) return;
  const inkF = p.form ? 1 : 0;
  const ps = fb.s || 1;
  for (let i = 0; i < 22; i++) {
    let n = Math.imul(i * 2654435761 + 12345, 2246822519) >>> 0; n = (n ^ (n >>> 15)) >>> 0;
    const r1 = (n & 1023) / 1023, r2 = ((n >>> 10) & 1023) / 1023, r3 = ((n >>> 20) & 1023) / 1023;
    const ang = r1 * Math.PI * 2, rad = (4 + r2 * 13) * ps;
    const sx = cx + Math.cos(ang) * rad + Math.sin(d * 7 + i) * 3 * ps;
    const sy = baseY - 6 * ps - r3 * 24 * ps - d * (16 + r2 * 26) * ps;
    const a = d > 0.86 && r1 < (d - 0.86) / 0.14 ? 0 : 1;
    if (!a) continue;
    const s = (1.1 + r3 * 1.5) * ps;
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
  // taller legs + longer torso + smaller head (anime-heroine proportions)
  const hipX = ox + p.hipX, hipY = -25 + p.crouch + lift;
  const chestX = hipX + p.lean, chestY = hipY - 17.5 + p.chestUp;
  const shX = chestX + 1.5 * wide, shY = chestY + 4.6;
  const shBX = chestX - 2.2 * wide, shBY = chestY + 4.7;
  const headX = chestX + 1.0 + p.headX + turn * 0.8, headY = chestY - 6.7 + p.headY;
  const ffX = ox + 4 + p.flx, ffG = lift + p.fly;
  const bfX = ox - 5.5 + p.blx, bfG = lift + p.bly;
  const flut = p._fi * 0.9 + (p._view || 0);

  // ---- shadow ----
  const shR = Math.max(10, 15.5 - Math.max(0, -lift) * 0.25) * cfg.shadowW;
  fb.ell(ox * 0.5, 1.6, shR, 4.2, C('#04060d'), 135);
  fb.ell(ox * 0.5, 1.6, shR * 0.62, 2.5, C('#04060d'), 105);

  // elite halo ring (behind head)
  if (cfg.elite) {
    const hlx = chestX + 1, hly = chestY - 8.8;
    fb.ell(hlx, hly, 15, 15, C(pal.gold), 36);
    fb.arc(hlx, hly, 14.5, -2.7, -0.5, 2.2, pal.goldHi, 225);
    fb.arc(hlx, hly, 14.5, 0.55, 2.5, 1.8, pal.gold, 190);
    fb.glint(hlx + 10, hly - 11, 2.6, P.white, pal.goldHi);
    fb.glint(hlx - 12, hly - 7, 2.0, P.white, pal.goldHi);
  }
  // ---- ponytail (behind everything) ----
  const tieX = headX - 3.3, tieY = headY - 4.4;
  const tipX = tieX + p.hairX * 1.08, tipY = tieY + p.hairY + 12;
  const midX = tieX + (tipX - tieX) * 0.36 - 1.6, midY = tieY + (tipY - tieY) * 0.34 - 1.2;
  // tie ribbons (vermilion / teal) with highlight strand
  {
    const rp = new Float32Array(10), rw = [1.0, 1.6, 1.25, 0.8, 0.3];
    huPts(tieX, tieY, tieX + p.hairX * 0.32 - 2.5, tieY + Math.min(11, p.hairY * 0.4 + 5) + 1.5 * Math.sin(flut * 1.3), tieX + p.hairX * 0.62 - 4, tieY + Math.min(15, p.hairY * 0.72 + 7) - 1.5 * Math.sin(flut * 1.3 + 1), rw, rp, 0);
    huRibbon(fb, rp, rw, pal.ribbon, ink, pal.ribbon0, -1, pal.ribbonHi || (pal.ribbon === '#d63a3f' ? '#ff8a7a' : pal.goldHi), 1, 0.05, 0.5);
  }
  // dark underside strand (gives ponytail volume + cool shadow)
  {
    const hp0 = new Float32Array(20), hw0 = [1.6, 2.4, 2.2, 1.6, 0.8];
    huPts4(tieX - 0.6, tieY + 0.8, upX0(tieX, p) + 0.6, tieY - 1.6, midX + 2.6, midY + 2.2, tipX + 1.2, tipY + 1.4, hw0, hp0, 0);
    huRibbon(fb, hp0, hw0, pal.hair1, ink, pal.hair0, -1, null, 1);
  }
  const hp = new Float32Array(24), hw = [2.1, 3.0, 3.3, 3.0, 2.1, 0.8];
  const upX = tieX + Math.min(-3.5, p.hairX * 0.25), upY = tieY - (p.hairY > 4 ? 3.6 : 1.2);
  huPts4(tieX, tieY, upX, upY, midX + 1.5, midY - 1.5, tipX, tipY, hw, hp, 0);
  // main tail: silver-white base, cool shade left, soft highlight band right
  huRibbon(fb, hp, hw, pal.hair1, ink, pal.hair0, -1, pal.hair2, 1, 0.12, 0.72);
  // mid-tone sheen along the ponytail
  {
    const hp2b = new Float32Array(18), hw2b = [0.9, 1.4, 1.3, 1.0, 0.5];
    huPts4(tieX + 0.4, tieY + 0.6, upX * 0.65 + tieX * 0.35 + 0.4, upY * 0.6 + tieY * 0.4 + 0.8, midX + 1.4, midY - 0.2, tipX - 0.6, tipY - 1.4, hw2b, hp2b, 0);
    huRibbon(fb, hp2b, hw2b, pal.hair2, ink, pal.hair1, -1, null, 1);
    fb.thick(hp2b[0], hp2b[1], hp2b[4], hp2b[5], 0.9, 0.8, pal.hairHi, 235);
    fb.thick(hp2b[4], hp2b[5], hp2b[6], hp2b[7], 0.8, 0.7, pal.hairWarm || pal.hairHi, 225);
  }
  // second strand (lighter, shorter, offset) catching warm lantern light
  const hp2 = new Float32Array(16), hw2 = [1.2, 1.9, 1.6, 0.5];
  huPts4(tieX - 0.4, tieY + 1.2, upX - 0.5, upY + 2.2, midX + 3.4, midY + 3.6, tieX + p.hairX * 0.82 - 3.0, tieY + p.hairY * 0.9 + 12.0, hw2, hp2, 0);
  huRibbon(fb, hp2, hw2, pal.hair2, ink, pal.hair1, 1, null, 1);
  fb.thick(hp2[2], hp2[3], hp2[6], hp2[7], 1.1, 0.8, pal.hairWarm || pal.hairHi, 215);
  fb.thick(hp2[6], hp2[7], hp2[10], hp2[11], 0.9, 0.6, pal.hairWarm || pal.hairHi, 200);
  // crisp strand lines inside the ponytail
  fb.line(tieX - 0.8, tieY + 2.2, midX + 0.6, midY + 3.4, pal.hair0, 200);
  fb.line(midX + 0.6, midY + 3.4, tipX - 1.2, tipY - 1.2, pal.hair0, 180);

  // ---- off arm (behind torso) ----
  const bhx = shBX + p.bhx, bhy = shBY + p.bhy;
  const offFront = p.offFront > 0.5;
  if (!offFront) huArm(fb, shBX, shBY, bhx, bhy, p, pal, true);

  // ---- haori back tail + obi ribbon tails ----
  const cx0 = p.capeX, cy0 = p.capeY;
  const wave = Math.sin(flut * 1.9) * 1.3;
  const tail = [hipX - 3.0 * wide, hipY - 3.0, hipX - 5.2 + cx0 * 0.45, hipY + 4.0 + cy0 * 0.3, hipX - 3.4 + cx0, hipY + 13.2 + cy0 + wave * 0.6, hipX - 10.6 + cx0 + wave, hipY + 11.2 + cy0, hipX - 8.8 * wide, hipY + 1.0];
  fb.polyO(tail, pal.haori1, ink);
  // deep shadow wedge
  fb.poly([hipX - 8.8 * wide, hipY + 1.0, hipX - 10.6 + cx0 + wave, hipY + 11.2 + cy0, hipX - 7.8 + cx0 + 0.4, hipY + 10.8 + cy0, hipX - 6.2, hipY + 1.6], pal.haori0);
  // lit outer fold
  fb.poly([hipX - 4.6 * wide, hipY - 1.6, hipX - 5.8 + cx0 * 0.5, hipY + 4.4 + cy0 * 0.3, hipX - 4.4 + cx0 * 0.92, hipY + 11.4 + cy0 + wave * 0.5, hipX - 6.4 + cx0 * 0.8, hipY + 10.4 + cy0, hipX - 6.2 * wide, hipY + 2.0], pal.haori2, 230);
  // white inner lining peeking at the hem
  fb.poly([hipX - 3.4 + cx0, hipY + 13.2 + cy0 + wave * 0.6, hipX - 10.6 + cx0 + wave, hipY + 11.2 + cy0, hipX - 9.7 + cx0 + wave, hipY + 9.4 + cy0, hipX - 4.4 + cx0, hipY + 11.0 + cy0], pal.collar1);
  fb.line(hipX - 3.6 + cx0, hipY + 13.1 + cy0 + wave * 0.6, hipX - 10.4 + cx0 + wave, hipY + 11.3 + cy0, pal.collar0, 200);
  // gold hem accent on the tail (double line)
  fb.thick(hipX - 4.2 + cx0, hipY + 11.2 + cy0, hipX - 9.0 + cx0 + wave * 0.6, hipY + 10.2 + cy0, 1.3, 1.3, pal.gold);
  fb.line(hipX - 4.4 + cx0, hipY + 10.2 + cy0, hipX - 8.8 + cx0 + wave * 0.5, hipY + 9.2 + cy0, pal.goldHi, 190);
  // fold line
  fb.line(hipX - 6.8 + cx0 * 0.6, hipY + 3.4, hipX - 7.6 + cx0 * 0.9 + wave * 0.3, hipY + 9.4 + cy0, pal.haori0, 220);
  // obi ribbon tails
  const rp = new Float32Array(15), rw = [1.3, 1.75, 1.45, 1.0, 0.5];
  huPts(hipX - 4.2, hipY - 1.4, hipX - 7 + p.ribX * 0.6, hipY + 4.5 + wave, hipX - 5.6 + p.ribX, hipY + 10.8 + p.ribY + wave, rw, rp, 0);
  huRibbon(fb, rp, rw, pal.ribbon, ink, pal.ribbon0, -1, pal.ribbonHi || pal.goldHi, 1, 0.1, 0.6);
  const rp2 = new Float32Array(15), rw2 = [1.0, 1.3, 1.0, 0.7, 0.4];
  huPts(hipX - 4.6, hipY - 1.4, hipX - 9.2 + p.ribX * 0.8, hipY + 4.0 - wave, hipX - 8.6 + p.ribX * 1.15, hipY + 9.2 + p.ribY - wave, rw2, rp2, 0);
  huRibbon(fb, rp2, rw2, pal.ribbon0, ink, null, 1, pal.ribbon, 1);

  // ---- legs (back leg, then front leg) ----
  huLegSide(fb, hipX - 0.4, hipY + 0.5, bfX, bfG, pal, false, p);
  huLegSide(fb, hipX + 1.0, hipY + 0.5, ffX, ffG, pal, true, p);

  // ---- torso ----
  const w = wide;
  const torso = [
    hipX - 4.7 * w, hipY - 0.6, chestX - 6.3 * w, chestY + 5.4, chestX - 4.8 * w, chestY - 0.6,
    chestX + 1.2 * w, chestY - 2.2, chestX + 5.6 * w, chestY + 0.4, chestX + 6.5 * w, chestY + 5.8, hipX + 4.9 * w, hipY - 0.6,
  ];
  fb.polyO(torso, pal.haori1, ink);
  // back shade (cool side)
  fb.poly([hipX - 4.7 * w, hipY - 0.6, chestX - 6.3 * w, chestY + 5.4, chestX - 4.8 * w, chestY - 0.6, chestX - 1.6 * w, chestY + 2.4, hipX - 1.4 * w, hipY - 0.6], pal.haori0);
  fb.poly([chestX - 6.0 * w, chestY + 5.2, chestX - 4.6 * w, chestY - 0.4, chestX - 3.2 * w, chestY + 0.6, chestX - 4.2 * w, chestY + 4.8], pal.haori1, 240);
  // front chest lit panel (haori2) with bright fold face (haoriHi)
  fb.poly([chestX + 2.8 * w, chestY + 0.4, chestX + 5.6 * w, chestY + 0.8, chestX + 6.3 * w, chestY + 5.2, chestX + 4.2 * w, chestY + 7.2, chestX + 2.2 * w, chestY + 3.0], pal.haori2);
  fb.poly([chestX + 3.3 * w, chestY + 1.0, chestX + 4.9 * w, chestY + 1.2, chestX + 4.7 * w, chestY + 5.6, chestX + 3.5 * w, chestY + 4.9], pal.haoriHi);
  // fold seam + warm rim on front edge
  fb.line(chestX + 2.4 * w, chestY + 2.2, hipX + 2.2 * w, hipY - 2.0, pal.haori0, 220);
  fb.line(chestX + 5.9 * w, chestY + 1.4, chestX + 6.4 * w, chestY + 5.4, pal.haoriHi, 190);
  // white inner collar (V opening) with layered fold
  const col = [chestX + 2.0 * w, chestY - 1.9, chestX + 5.8 * w, chestY + 1.0, chestX + 6.1 * w, chestY + 6.8, chestX + 3.0 * w, chestY + 8.4, chestX + 1.0 * w, chestY + 2.4];
  fb.polyO(col, pal.collar1, ink);
  fb.poly([chestX + 1.8 * w, chestY - 1.4, chestX + 3.0 * w, chestY - 1.2, chestX + 3.0 * w, chestY + 5.2, chestX + 1.8 * w, chestY + 3.0], pal.collar2);
  fb.poly([chestX + 4.6 * w, chestY + 2.4, chestX + 5.8 * w, chestY + 1.9, chestX + 6.0 * w, chestY + 6.2, chestX + 4.9 * w, chestY + 7.2], pal.collar0);
  fb.line(chestX + 2.9 * w, chestY + 0.4, chestX + 4.0 * w, chestY + 6.0, pal.collar0, 220);
  // red under-collar (kasane) peeking from the white collar
  fb.line(chestX + 2.3 * w, chestY - 0.8, chestX + 3.9 * w, chestY + 5.4, pal.haori1, 235);
  // gold trim along front edge + lapel
  fb.thick(chestX + 6.15 * w, chestY + 4.8, hipX + 4.75 * w, hipY - 0.9, 1.5, 1.5, pal.gold);
  fb.line(chestX + 6.15 * w, chestY + 4.6, hipX + 4.75 * w, hipY - 1.1, pal.goldHi, 200);
  fb.thick(chestX + 3.6 * w, chestY + 1.0, chestX + 5.8 * w, chestY + 1.7, 1.3, 1.3, pal.gold);
  // small shoulder crest stud
  fb.diskO(chestX + 2.6 * w, chestY + 1.2, 1.15, pal.gold, ink);
  fb.disk(chestX + 2.35 * w, chestY + 0.95, 0.45, pal.goldHi);
  // obi sash (3 tones + cord)
  const obi = [hipX - 5.0 * w, hipY - 4.6, hipX + 5.0 * w, hipY - 4.6, hipX + 5.0 * w, hipY - 0.8, hipX - 5.0 * w, hipY - 0.8];
  fb.polyO(obi, pal.obi, ink);
  fb.rect(hipX - 4.3 * w, hipY - 4.25, hipX + 4.3 * w, hipY - 3.2, pal.obiHi);
  fb.rect(hipX - 4.5 * w, hipY - 2.2, hipX + 4.5 * w, hipY - 1.5, pal.obi0);
  fb.thick(hipX - 4.9 * w, hipY - 2.85, hipX + 2.6 * w, hipY - 2.85, 0.85, 0.85, pal.obi0, 230);
  fb.diskO(hipX - 3.3 * w, hipY - 2.8, 1.65, pal.obiHi, ink);
  fb.disk(hipX - 3.8 * w, hipY - 3.3, 0.6, P.white, 220);
  fb.line(hipX - 2.4 * w, hipY - 4.1, hipX - 2.4 * w, hipY - 1.2, pal.obi0, 220);

  // ---- head ----
  huHeadSide(fb, p, headX, headY, chestX, chestY, turn, pal, cfg);

  // ---- weapon arm ----
  const ahx = shX + p.ahx, ahy = shY + p.ahy;
  huArm(fb, shX, shY, ahx, ahy, p, pal, false);
  if (offFront) huArm(fb, shBX, shBY, bhx, bhy, p, pal, false);

  // ---- weapon ----
  let tip = [ahx, ahy];
  tip = huDrawWeapon(fb, ahx, ahy, p, pal, cfg.thief);
  huHand(fb, ahx, ahy, pal, 2.55);
  if (offFront) huHand(fb, bhx, bhy, pal, 2.35);
  if (p.castFx > 0.05) { fb.glint(bhx + 2, bhy - 1, 3 + 3 * p.castFx, P.white, pal.mote); fb.disk(bhx + 1, bhy, 2.6 * p.castFx, pal.mote, 150); }

  // ---- smear ----
  if (p.smear) huSmear(fb, p, pal, chestX + (p.smrX || 3), chestY + 6.5 + (p.smrY || 0));

  // ---- fx ----
  huFx(fb, p, pal, tip, ahx, ahy, chestX, chestY, ox, lift, cfg);
}
function upX0(tieX, p) { return tieX + Math.min(-3.5, p.hairX * 0.25); }

// hakama leg + foot in side view.  groundY = floor y for the foot (0 = on floor)
function huLegSide(fb, hx, hy, fx, groundY, pal, front, p) {
  const ink = INK;
  const ay = groundY - 3.6;
  const lifted = -groundY > 1.5;
  const kx = (hx + fx) / 2 + (front ? 1.9 : 1.1) + (lifted ? 1.8 : 0), ky = (hy + ay) / 2 + (lifted ? -0.9 : 0);
  const wT = 4.5, wK = 5.0, wH = 5.9;
  const leg = [
    hx - wT, hy - 1.4, hx + wT, hy - 1.4,
    kx + wK * 0.74, ky - 1.2, kx + wK * 0.9, ky + 3.0,
    fx + wH * 0.9, ay + 2.4, fx + wH * 1.02, ay + 3.6,
    fx - wH * 1.02, ay + 3.6, fx - wH * 0.9, ay + 1.4,
    kx - wK * 0.82, ky + 2.4, kx - wK * 0.7, ky - 1.2,
  ];
  fb.polyO(leg, front ? pal.hakama1 : pal.hakama0, ink);
  const deep = pal.hakamaDeep || '#070c1e';
  // deep back-side shade
  fb.poly([hx - wT, hy - 1.4, kx - wK * 0.72, ky - 1.2, kx - wK * 0.84, ky + 2.4, fx - wH * 0.94, ay + 1.6, fx - wH * 1.02, ay + 3.6, fx - wH * 0.46, ay + 3.6, fx - wH * 0.44, ay + 0.8, kx - wK * 0.28, ky + 1.4, hx - wT * 0.3, hy - 1.4], front ? pal.hakama0 : deep);
  // lit mid panel
  fb.poly([hx + 0.4, hy - 0.8, hx + wT * 0.8, hy - 0.8, kx + wK * 0.62, ky, fx + wH * 0.7, ay + 2.2, fx + wH * 0.3, ay + 2.8, kx + wK * 0.2, ky + 2.0, hx + 0.8, hy + 1.2], front ? pal.hakama2 : pal.hakama1, 225);
  // pleat lines: crisp stripes
  fb.thick(hx + 0.8, hy + 0.6, (kx + fx) / 2 + 1.4, ay + 1.6, 1.5, 2.1, front ? pal.hakama2 : pal.hakama1);
  fb.thick(kx + 2.8, ky + 0.2, fx + 3.3, ay + 2.4, 1.4, 1.6, front ? (pal.hakama3 || pal.hakama2) : pal.hakama1);
  fb.line(hx - 0.6, hy + 1.4, kx - 0.4, ky + 1.2, front ? pal.hakama0 : deep);
  fb.line(kx - 0.4, ky + 1.2, fx - 1.0, ay + 2.0, front ? pal.hakama0 : deep);
  // knee crease highlight
  fb.thick(kx + 0.4, ky - 0.8, kx + 2.8, ky - 0.3, 1.25, 1.0, front ? (pal.hakama3 || pal.hakama2) : pal.hakama1, 235);
  // hakama hem band (gold trim + inner shadow line)
  fb.thick(fx - wH * 0.9, ay + 2.5, fx + wH * 0.95, ay + 2.5, 1.55, 1.55, pal.hem || pal.gold);
  fb.thick(fx - wH * 0.86, ay + 1.6, fx + wH * 0.86, ay + 1.6, 0.8, 0.8, pal.hakama0, 220);
  // foot: tabi + geta sandal with two teeth (tabi first, then sandal in front)
  const gy = groundY;
  fb.ellO(fx + 1.1, gy - 2.75, 3.85, 2.25, pal.tabi, ink);
  fb.ell(fx + 0.6, gy - 2.15, 3.1, 1.15, pal.tabi0);
  fb.ell(fx + 2.0, gy - 3.2, 1.5, 0.8, pal.collar2 || '#ffffff', 205);
  fb.rect(fx - 1.9, gy - 1.0, fx - 0.1, gy + 0.3, pal.sole);
  fb.rect(fx + 2.3, gy - 1.0, fx + 4.1, gy + 0.3, pal.sole);
  fb.thick(fx - 2.8, gy - 1.05, fx + 5.0, gy - 1.05, 1.65, 1.65, pal.sole);
  fb.thick(fx - 1.9, gy - 1.55, fx + 4.4, gy - 1.55, 1.7, 1.7, pal.sandal || '#4a3226');
  fb.thick(fx - 1.5, gy - 4.1, fx + 0.8, gy - 1.9, 1.25, 1.25, pal.strap);
  fb.thick(fx + 0.8, gy - 1.9, fx + 3.8, gy - 3.95, 1.25, 1.25, pal.strap);
  fb.line(fx - 0.1, gy - 3.5, fx + 0.8, gy - 2.35, pal.goldHi || pal.gold, 185);
}

function huHeadSide(fb, p, headX, headY, chestX, chestY, turn, pal, cfg) {
  const ink = INK;
  // neck (body scale) with collar shadow + lit tendon
  fb.polyO([chestX + 0.2, chestY - 2.6, chestX + 3.4, chestY - 2.6, chestX + 3.6, chestY + 1.2, chestX + 0.0, chestY + 1.2], pal.skin0, ink);
  fb.poly([chestX + 2.0, chestY - 2.2, chestX + 3.2, chestY - 2.2, chestX + 3.4, chestY + 1.0, chestX + 2.2, chestY + 1.0], pal.skin1, 235);
  fb.thick(chestX + 2.9, chestY - 1.8, chestX + 3.0, chestY + 0.4, 0.9, 0.7, pal.skin2, 200);
  fb.pushScale(headX, headY + 0.4, 0.92);
  const Hx = headX, Hy = headY + 0.4;
  // ---- back hair mass (multi-tone, strands) ----
  fb.ellO(Hx - 1.4, Hy - 0.8, 6.2, 6.1, pal.hair1, ink);
  fb.ell(Hx - 3.4, Hy + 0.4, 3.6, 4.4, pal.hair0);
  fb.ell(Hx - 1.0, Hy - 3.0, 4.4, 2.6, pal.hair2, 220);
  // lower back hair wisps (behind jaw)
  fb.poly([Hx - 6.0, Hy + 0.4, Hx - 5.8, Hy + 6.2, Hx - 4.0, Hy + 4.0, Hx - 2.8, Hy + 5.8, Hx - 1.2, Hy + 2.2, Hx - 4.2, Hy + 0.8], pal.hair1);
  fb.poly([Hx - 5.6, Hy + 1.0, Hx - 5.2, Hy + 4.6, Hx - 4.2, Hy + 3.2], pal.hair2, 220);
  fb.line(Hx - 6.0, Hy + 0.8, Hx - 5.8, Hy + 6.1, ink);
  fb.line(Hx - 5.8, Hy + 6.2, Hx - 4.0, Hy + 4.1, ink);
  fb.line(Hx - 2.8, Hy + 5.8, Hx - 1.3, Hy + 2.5, ink);
  fb.line(Hx - 4.8, Hy + 1.2, Hx - 4.7, Hy + 4.2, pal.hair0);
  // ---- face ----
  const fx = Hx + 0.9, fy = Hy + 0.2;
  fb.ellO(fx, fy, 5.2, 5.05, pal.skin1, ink);
  // jaw + cheek shading (3-tone skin)
  fb.ell(fx - 1.7, fy + 2.7, 3.5, 2.2, pal.skin0);
  fb.ell(fx - 0.1, fy + 3.7, 3.2, 1.4, pal.skin1);
  fb.ell(fx + 1.5, fy - 1.6, 2.4, 1.9, pal.skin2);
  fb.ell(fx + 2.7, fy - 2.8, 1.2, 1.0, pal.skin3 || pal.skin2, 200);
  // cheek blush + shadow under bangs
  if (p.face !== 2 && !cfg.thief) fb.ell(fx + 1.0, fy + 2.4, 1.7, 0.9, C('#ff8f9a'), 85);
  fb.poly([fx - 3.8, fy - 4.8, fx + 3.2, fy - 5.0, fx + 3.6, fy - 3.0, fx + 0.4, fy - 3.8, fx - 3.2, fy - 2.8], pal.skin0, 130);
  // ---- eye ----
  const ex = fx + 2.4, ey = fy + 0.1;
  const blink = p.blink > 0.5 || p.face === 2 || cfg.closedEyes;
  if (blink) {
    if (p.face === 2) { fb.line(ex - 1.9, ey - 1.5, ex + 0.2, ey, ink); fb.line(ex + 0.2, ey, ex - 1.9, ey + 1.4, ink); }
    else {
      fb.thick(ex - 2.2, ey + 0.2, ex + 1.5, ey + 0.3, 1.4, 1.3, pal.lash);
      fb.line(ex + 1.5, ey + 0.3, ex + 2.9, ey - 0.9, pal.lash);
      fb.line(ex - 1.8, ey + 1.1, ex + 1.0, ey + 1.2, pal.skin0);
    }
  } else if (cfg.thief && !cfg.showFace) {
    // masked Mirror Thief: blazing slit eye with glow halo
    fb.disk(ex + 0.5, ey - 0.2, 3.2, C(pal.eyeGlow), 70);
    fb.polyO([ex - 2.4, ey + 0.8, ex + 0.2, ey - 1.4, ex + 3.0, ey - 1.0, ex + 1.8, ey + 0.8, ex - 0.4, ey + 1.5], pal.eyeGlow, ink);
    fb.poly([ex - 0.8, ey + 0.4, ex + 0.4, ey - 0.8, ex + 2.0, ey - 0.6, ex + 1.0, ey + 0.5], pal.eyeCore);
    fb.thick(ex - 2.6, ey - 0.8, ex + 2.8, ey - 1.8, 1.5, 1.3, pal.lash);
  } else {
    // sclera: big rounded 3/4 eye with upper lid shadow
    fb.ellO(ex + 0.3, ey + 0.1, 2.55, 2.5, pal.eyeWhite, ink);
    fb.ell(ex + 0.3, ey - 1.45, 2.0, 0.62, pal.skin0, 150);
    // iris: 4 tones (deep ring, mid, bright lower arc, pupil) — whites visible left and right
    fb.ell(ex + 1.0, ey + 0.15, 1.42, 2.1, pal.iris0 || pal.pupil);
    fb.ell(ex + 1.0, ey + 0.2, 1.14, 1.8, pal.iris);
    fb.ell(ex + 1.0, ey + 1.02, 0.9, 0.88, pal.irisHi);
    fb.ell(ex + 1.02, ey - 0.12, 0.55, 1.02, pal.pupil);
    fb.disk(ex + 0.42, ey - 1.0, 0.72, P.white);
    fb.disk(ex + 1.68, ey + 1.08, 0.4, P.white, 225);
    // upper lash (crisp, with outer wing), crease, lower lash
    fb.thick(ex - 2.2, ey - 2.1, ex + 2.4, ey - 2.35, 1.2, 1.05, pal.lash);
    fb.line(ex - 2.2, ey - 2.1, ex - 3.3, ey - 2.95, pal.lash);
    fb.line(ex + 2.4, ey - 2.3, ex + 3.4, ey - 2.0, pal.lash);
    fb.thick(ex - 1.2, ey - 3.15, ex + 2.0, ey - 3.35, 0.8, 0.7, pal.skin0, 195);
    fb.line(ex + 0.4, ey + 2.7, ex + 2.1, ey + 2.3, pal.lash, 150);
  }
  // brow (expressive)
  const bAng = p.face === 1 ? 1.4 : p.face === 2 ? -0.8 : 0.2;
  fb.thick(fx + 0.8, fy - 3.6 - bAng * 0.4, fx + 4.4, fy - 3.3 + bAng, 1.25, 0.95, cfg.thief && !cfg.showFace ? pal.lash : pal.brow);
  // nose hint
  fb.thick(fx + 4.4, fy + 1.0, fx + 4.9, fy + 1.9, 0.9, 0.8, pal.skin0, 220);
  fb.disk(fx + 4.85, fy + 2.0, 0.5, pal.skin3 || pal.skin2, 220);
  // mouth
  if (p.face === 1 || p.face === 3) {
    fb.polyO([fx + 2.6, fy + 2.9, fx + 4.9, fy + 2.7, fx + 4.7, fy + 4.2, fx + 3.2, fy + 4.3], pal.mouthIn, ink);
    fb.poly([fx + 3.2, fy + 3.6, fx + 4.4, fy + 3.5, fx + 4.3, fy + 4.1, fx + 3.4, fy + 4.15], pal.tongue);
    fb.line(fx + 2.9, fy + 3.0, fx + 4.4, fy + 3.0, pal.eyeWhite, 230);
  } else if (p.face === 2) {
    fb.ellO(fx + 3.6, fy + 3.4, 1.0, 1.15, pal.mouthIn, ink);
  } else {
    fb.thick(fx + 2.6, fy + 3.3, fx + 4.2, fy + 3.1, 1.0, 1.0, pal.mouth);
    fb.line(fx + 2.9, fy + 3.9, fx + 4.1, fy + 3.8, pal.skin0, 180);
    fb.line(fx + 4.2, fy + 3.1, fx + 4.7, fy + 2.8, pal.mouth);
  }
  // second eye sliver for front-side turn
  if (turn > 0 && !cfg.showFace) {
    const ex2 = fx - 2.1, ey2 = fy + 0.2;
    if (cfg.thief) {
      fb.polyO([ex2 - 1.4, ey2 + 0.4, ex2 + 0.2, ey2 - 1.2, ex2 + 1.3, ey2 - 0.6, ex2 + 0.6, ey2 + 1.2, ex2 - 0.8, ey2 + 1.4], pal.eyeGlow, ink);
      fb.disk(ex2, ey2, 0.6, pal.eyeCore);
    } else if (blink) {
      fb.thick(ex2 - 1.2, ey2 + 0.2, ex2 + 1.0, ey2 + 0.2, 1.2, 1.2, pal.lash);
    } else {
      fb.polyO([ex2 - 1.2, ey2 - 1.2, ex2 + 0.9, ey2 - 1.5, ex2 + 1.1, ey2 + 1.5, ex2 - 1.0, ey2 + 1.6], pal.eyeWhite, ink);
      fb.ell(ex2 + 0.2, ey2 + 0.1, 0.95, 1.65, pal.iris);
      fb.ell(ex2 + 0.2, ey2 + 0.8, 0.7, 0.7, pal.irisHi);
      fb.ell(ex2 + 0.25, ey2 - 0.1, 0.42, 0.9, pal.pupil);
      fb.disk(ex2 - 0.15, ey2 - 0.8, 0.48, P.white);
      fb.thick(ex2 - 1.5, ey2 - 1.3, ex2 + 1.2, ey2 - 1.55, 1.35, 1.15, pal.lash);
    }
  }
  // ---- hair front: top cap + pointed bangs (5-tone silver with warm lowlight) ----
  const backTurn = turn < 0;
  const cap = [
    Hx - 5.1, Hy + 0.6, Hx - 6.4, Hy - 1.9, Hx - 5.1, Hy - 5.5, Hx - 1.6, Hy - 7.0,
    Hx + 2.4, Hy - 6.8, Hx + 5.0, Hy - 4.7, Hx + 5.3, Hy - 2.6, Hx + 3.0, Hy - 4.4, Hx - 1.0, Hy - 4.6, Hx - 4.0, Hy - 2.6,
  ];
  fb.polyO(cap, pal.hair2, ink);
  // cap shade under crown + crown shine band
  fb.poly([Hx - 5.0, Hy - 1.4, Hx - 4.0, Hy - 3.2, Hx + 2.8, Hy - 4.0, Hx + 4.8, Hy - 3.0, Hx + 4.9, Hy - 2.4, Hx + 1.8, Hy - 3.2, Hx - 3.2, Hy - 2.4], pal.hair0, 220);
  fb.thick(Hx - 3.6, Hy - 5.0, Hx + 0.6, Hy - 6.2, 1.5, 1.5, pal.hairHi);
  fb.thick(Hx + 1.0, Hy - 6.1, Hx + 3.6, Hy - 4.9, 1.3, 1.2, pal.hairHi);
  fb.thick(Hx - 5.4, Hy - 2.8, Hx - 4.4, Hy - 4.6, 1.0, 1.0, pal.hairHi, 200);
  // bangs: pointed strands with shadows
  const bangs = [
    Hx + 5.6, Hy - 2.8, Hx + 5.7, Hy - 1.2, Hx + 4.5, Hy - 2.6, Hx + 3.7, Hy - 1.0,
    Hx + 2.4, Hy - 2.7, Hx + 1.2, Hy - 0.9, Hx + 0.0, Hy - 3.0, Hx - 1.4, Hy - 0.8,
    Hx - 2.8, Hy - 2.5, Hx - 3.4, Hy - 1.0, Hx - 4.6, Hy - 2.8, Hx - 4.4, Hy - 4.8, Hx - 1.6, Hy - 6.1, Hx + 2.6, Hy - 6.0, Hx + 4.6, Hy - 4.5,
  ];
  fb.polyO(bangs, pal.hair2, ink);
  fb.poly([Hx + 2.4, Hy - 2.7, Hx + 3.7, Hy - 1.0, Hx + 4.3, Hy - 2.6, Hx + 3.5, Hy - 3.7], pal.hair1);
  fb.poly([Hx + 0.0, Hy - 3.0, Hx + 1.2, Hy - 0.9, Hx + 1.7, Hy - 2.9, Hx + 0.8, Hy - 3.9], pal.hair1);
  fb.poly([Hx - 4.6, Hy - 2.8, Hx - 3.4, Hy - 1.0, Hx - 2.8, Hy - 2.5, Hx - 3.5, Hy - 3.9], pal.hair0);
  // warm lowlight on back-facing strands (lantern glow behind)
  fb.thick(Hx - 3.8, Hy - 1.2, Hx - 2.9, Hy - 2.6, 0.9, 0.9, pal.hairWarm || pal.hairHi, 190);
  fb.thick(Hx - 0.4, Hy - 2.2, Hx + 0.5, Hy - 3.4, 0.9, 0.9, pal.hairWarm || pal.hairHi, 180);
  if (backTurn) {
    fb.polyO([Hx - 0.8, Hy - 4.4, Hx + 2.6, Hy - 4.8, Hx + 2.2, Hy - 2.0, Hx + 0.4, Hy + 1.8, Hx - 1.8, Hy + 4.6, Hx - 3.2, Hy + 1.6], pal.hair1, ink);
    fb.ell(Hx - 2.2, Hy + 0.4, 3.3, 3.8, pal.hair0);
    fb.thick(Hx + 0.4, Hy - 3.6, Hx + 1.0, Hy - 1.0, 1.3, 0.9, pal.hairHi);
  }
  // side lock flowing over chest (lit front strand + warm sheen)
  const lk = new Float32Array(18), lw = [1.5, 2.0, 1.9, 1.6, 1.1, 0.5];
  const lx0 = Hx - 0.4 + (backTurn ? -1.2 : 0), ly0 = Hy + 0.6;
  huPts(lx0, ly0, lx0 + p.lockX * 0.5 - 1.0, ly0 + p.lockY * 0.55, lx0 + p.lockX, ly0 + p.lockY, lw, lk, 0);
  huRibbon(fb, lk, lw, pal.hair2, ink, pal.hair0, -1, pal.hairHi, 1, 0, 0.4);
  fb.thick(lx0 - 0.4, ly0 + 2.2, lx0 + p.lockX * 0.55 - 0.9, ly0 + p.lockY * 0.72, 0.8, 0.6, pal.hairWarm || pal.hairHi, 170);
  // ---- hair tie + ornament ----
  if (!cfg.noTie) {
    fb.ellO(Hx - 3.8, Hy - 4.8, 2.4, 2.0, pal.gold, ink);
    fb.ell(Hx - 4.2, Hy - 5.3, 1.05, 0.8, pal.goldHi);
    fb.ell(Hx - 3.2, Hy - 4.2, 0.6, 0.5, pal.goldHi, 200);
    if (cfg.orn === 'petal') {
      // five-petal sakura hairpin with gold centre + dangling tassel
      const ox2 = Hx - 4.0, oy2 = Hy - 7.6;
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + i * Math.PI * 2 / 5;
        fb.diskO(ox2 + Math.cos(a) * 1.55, oy2 + Math.sin(a) * 1.55, 1.0, i % 2 ? P.petal1 : '#ffd0dc', ink);
      }
      fb.diskO(ox2, oy2, 0.95, pal.goldHi, ink);
      fb.disk(ox2 - 0.3, oy2 - 0.3, 0.35, P.white);
      fb.thick(ox2 + 0.8, oy2 + 2.0, ox2 + 1.6, oy2 + 4.4, 0.8, 0.5, pal.gold, 230);
      fb.disk(ox2 + 1.7, oy2 + 4.8, 0.65, pal.ribbon, 240);
    } else if (cfg.orn === 'fox') {
      fb.polyO([Hx - 5.5, Hy - 6.4, Hx - 3.8, Hy - 9.6, Hx - 2.3, Hy - 6.6, Hx - 3.8, Hy - 5.7], pal.orn, ink);
      fb.poly([Hx - 4.4, Hy - 6.8, Hx - 3.8, Hy - 8.4, Hx - 3.1, Hy - 6.8], pal.ornHi);
      fb.disk(Hx - 4.7, Hy - 7.6, 0.45, P.white);
      fb.disk(Hx - 3.2, Hy - 7.5, 0.45, P.white);
    } else {
      fb.polyO([Hx - 5.6, Hy - 6.6, Hx - 4.2, Hy - 9.8, Hx - 3.4, Hy - 7.8, Hx - 2.2, Hy - 8.8, Hx - 2.9, Hy - 6.2], pal.orn, ink);
      fb.line(Hx - 4.2, Hy - 9.0, Hx - 3.8, Hy - 7.0, pal.ornHi);
    }
  }
  fb.popScale();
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
  const hipY = -24 + p.crouch + lift, hipX = cx;
  const chestX = cx + p.lean * 0.55, chestY = hipY - 17.3 + p.chestUp;
  const headX = chestX + p.headX * 0.7, headY = chestY - 6.5 + p.headY;
  const shRX = chestX + 6.3, shRY = chestY + 4.0, shLX = chestX - 6.3, shLY = chestY + 4.0;
  const frX = cx + 4.6 + p.flx * 0.52, frG = lift + p.fly;
  const flX = cx - 4.6 + p.blx * 0.52, flG = lift + p.bly;
  const flut = (p._fi || 0) * 0.9;

  // shadow
  fb.ell(cx, 1.2, 16 * cfg.shadowW, 4.2, C('#04060d'), 125);
  fb.ell(cx, 1.2, 10 * cfg.shadowW, 2.5, C('#04060d'), 95);
  if (cfg.elite) {
    const hlx = chestX, hly = chestY - 8.8;
    fb.ell(hlx, hly, 15, 15, C(pal.gold), 36);
    fb.arc(hlx, hly, 14.5, -2.7, -0.5, 2.2, pal.goldHi, 225);
    fb.arc(hlx, hly, 14.5, 0.55, 2.5, 1.8, pal.gold, 190);
    fb.glint(hlx + 10, hly - 11, 2.6, P.white, pal.goldHi);
    fb.glint(hlx - 12, hly - 7, 2.0, P.white, pal.goldHi);
  }

  // ponytail flowing to the side (behind)
  const tieX = headX + 4.0, tieY = headY - 3.4;
  const hX = p.hairX, hY = p.hairY;
  const tipX = tieX + 8 + hX * 0.85, tipY = tieY + 7 + hY * 0.8;
  const hp = new Float32Array(30), hw = [2.4, 3.3, 3.5, 3.1, 2.3, 1.2, 0.5];
  huPts(tieX, tieY, tieX + 9 + hX * 0.35, tieY + hY * 0.35 + 3.5, tipX, tipY, hw, hp, 0);
  huRibbon(fb, hp, hw, pal.hair1, ink, pal.hair0, -1, pal.hairHi, 1);
  // warm-lit secondary strand + cool strand
  const hpw = new Float32Array(24), hww = [1.3, 2.0, 1.9, 1.4, 0.9, 0.4];
  huPts(tieX + 0.4, tieY + 0.8, tieX + 8 + hX * 0.32, tieY + hY * 0.3 + 5.0, tipX + 2.6, tipY - 1.4, hww, hpw, 0);
  huRibbon(fb, hpw, hww, pal.hair2, ink, null, 1, pal.hairWarm || pal.hairHi, 1, 0.15, 0.7);
  const hpc = new Float32Array(20), hwc = [1.4, 2.0, 1.8, 1.2, 0.5];
  huPts(tieX - 0.4, tieY + 1.0, tieX + 6.4 + hX * 0.3, tieY + hY * 0.28 + 6.2, tipX - 1.6, tipY + 2.0, hwc, hpc, 0);
  huRibbon(fb, hpc, hwc, pal.hair1, ink, pal.hair0, -1, pal.hairHi, 1, 0.1, 0.5);
  // extra strands on the left for volume
  const hp2 = new Float32Array(20), hw2 = [1.8, 2.5, 2.1, 1.3, 0.5];
  huPts(headX - 5.2, headY + 0.6, headX - 9.2 + hX * 0.3, headY + 4.4 + Math.sin(flut) * 0.8, headX - 8.2 + hX * 0.6, headY + 11.2 + hY * 0.7, hw2, hp2, 0);
  huRibbon(fb, hp2, hw2, pal.hair1, ink, pal.hair0, -1, pal.hairHi, 1);
  fb.line(headX - 6.6, headY + 3.0, headX - 6.0 + hX * 0.45, headY + 9.6 + hY * 0.5, pal.hair0, 200);

  // legs
  huLegFront(fb, hipX + 3.1, hipY + 0.5, frX, frG, pal, true);
  huLegFront(fb, hipX - 3.1, hipY + 0.5, flX, flG, pal, false);

  // arms (sleeves behind torso edge)
  const ahx = shRX + p.ahx, ahy = shRY + p.ahy;
  const bhx = shLX + p.bhx, bhy = shLY + p.bhy;

  // ---- rear haori skirt tails peeking behind the legs ----
  for (const s of [-1, 1]) {
    const bx0 = hipX + s * 5.2, by0 = hipY - 0.4;
    const sway = Math.sin(flut * 1.6 + s) * 0.8 + (s > 0 ? p.ribX * 0.2 : 0);
    const tail = [bx0 - s * 1.8, by0, bx0 + s * 2.6, by0, bx0 + s * 3.4 + sway, by0 + 8.0, bx0 + s * 1.2 + sway * 1.4, by0 + 10.4, bx0 - s * 0.6 + sway, by0 + 7.4];
    fb.polyO(tail, s > 0 ? pal.haori1 : pal.haori0, ink);
    fb.poly([bx0 + s * 1.0 + sway, by0 + 8.6, bx0 + s * 2.2 + sway * 1.2, by0 + 8.0, bx0 + s * 0.8 + sway * 1.4, by0 + 10.0, bx0 - s * 0.2 + sway, by0 + 8.0], pal.collar1);
    fb.thick(bx0 - s * 0.4 + sway * 0.7, by0 + 7.4, bx0 + s * 2.6 + sway * 0.8, by0 + 6.6, 1.2, 1.2, pal.gold);
    fb.line(bx0 + s * 0.8, by0 + 1.4, bx0 + s * 1.4 + sway * 0.6, by0 + 6.4, s > 0 ? pal.haori2 : pal.haori0, 230);
  }

  // ---- torso (front): vermilion haori panels over white inner robe ----
  const torso = [
    hipX - 4.8, hipY - 0.8, chestX - 6.6, chestY + 5.2, chestX - 5.0, chestY - 0.5, chestX - 1.6, chestY - 1.9,
    chestX + 1.6, chestY - 1.9, chestX + 5.0, chestY - 0.5, chestX + 6.6, chestY + 5.2, hipX + 4.8, hipY - 0.8,
  ];
  fb.polyO(torso, pal.haori1, ink);
  // inner white robe
  const robe = [chestX - 2.9, chestY - 1.7, chestX + 2.9, chestY - 1.7, chestX + 3.6, chestY + 5.8, chestX + 2.5, hipY - 1.8, chestX - 2.5, hipY - 1.8, chestX - 3.6, chestY + 5.8];
  fb.poly(robe, pal.collar1);
  // robe shading: left side cool shadow, right highlight, lower fold shadow
  fb.poly([chestX - 2.9, chestY - 1.7, chestX - 0.9, chestY - 1.7, chestX - 1.0, hipY - 1.8, chestX - 2.5, hipY - 1.8, chestX - 3.6, chestY + 5.8], pal.collar0, 235);
  fb.poly([chestX + 1.0, chestY - 0.2, chestX + 2.8, chestY - 0.4, chestX + 3.2, chestY + 5.4, chestX + 1.7, hipY - 2.2, chestX + 0.9, hipY - 2.2], pal.collar2, 235);
  fb.thick(chestX - 2.4, chestY + 7.6, chestX + 2.4, chestY + 7.6, 1.0, 1.0, pal.collar0, 200);
  // crossed kimono collar: two white lapels edged in ink, right over left
  const lL = [chestX - 3.5, chestY - 1.8, chestX - 1.8, chestY - 1.8, chestX + 1.6, chestY + 6.2, chestX + 0.1, chestY + 7.4, chestX - 0.2, chestY + 5.8];
  const lR = [chestX + 3.5, chestY - 1.8, chestX + 1.8, chestY - 1.8, chestX - 1.2, chestY + 6.4, chestX + 0.1, chestY + 7.6, chestX + 0.8, chestY + 5.6];
  fb.polyO(lL, pal.collar1, ink);
  fb.poly([chestX - 3.1, chestY - 1.2, chestX - 2.3, chestY - 1.2, chestX + 0.4, chestY + 4.4, chestX - 0.2, chestY + 3.6], pal.collar2, 235);
  fb.poly([chestX - 1.9, chestY + 0.4, chestX - 1.2, chestY + 0.4, chestX + 0.9, chestY + 5.4, chestX + 0.3, chestY + 5.8], pal.collar0, 220);
  fb.polyO(lR, pal.collar2, ink);
  fb.line(chestX + 2.7, chestY - 1.2, chestX - 0.5, chestY + 5.8, pal.collar0, 200);
  // red under-collar peeking at the throat
  fb.polyO([chestX - 2.2, chestY - 1.9, chestX - 1.0, chestY - 1.9, chestX + 0.6, chestY + 1.8, chestX - 0.1, chestY + 2.8], pal.haori2, ink);
  fb.polyO([chestX + 2.2, chestY - 1.9, chestX + 1.0, chestY - 1.9, chestX - 0.6, chestY + 1.8, chestX + 0.1, chestY + 2.8], pal.haori2, ink);
  fb.line(chestX + 0.1, chestY + 7.6, chestX + 0.1, hipY - 2.0, pal.collar0);
  // haori panel shading + fold highlights
  fb.poly([chestX - 6.1, chestY + 4.9, chestX - 4.9, chestY - 0.2, chestX - 3.7, chestY + 4.2, hipX - 4.1, hipY - 0.8, hipX - 4.8, hipY - 0.8], pal.haori0);
  fb.poly([chestX - 5.2, chestY + 1.6, chestX - 4.7, chestY - 0.2, chestX - 4.1, chestY + 2.6, chestX - 4.4, chestY + 6.6], pal.haori1, 230);
  fb.poly([chestX + 3.8, chestY + 5.6, chestX + 5.0, chestY + 0.0, chestX + 5.9, chestY + 2.4, chestX + 4.8, chestY + 6.9, chestX + 3.9, chestY + 6.9], pal.haori2);
  fb.poly([chestX + 4.4, chestY + 5.2, chestX + 5.0, chestY + 1.0, chestX + 5.4, chestY + 2.8, chestX + 4.8, chestY + 5.6], pal.haoriHi);
  fb.line(chestX + 3.2, chestY + 1.8, hipX + 3.4, hipY - 2.4, pal.haori0, 210);
  fb.line(chestX - 3.2, chestY + 1.8, hipX - 3.4, hipY - 2.4, pal.haori0, 210);
  // gold trim along lapels + hem edges
  fb.thick(chestX + 3.5, chestY + 5.2, hipX + 3.7, hipY - 1.2, 1.5, 1.5, pal.gold);
  fb.line(chestX + 3.9, chestY + 5.0, hipX + 4.1, hipY - 1.4, pal.goldHi, 190);
  fb.thick(chestX - 3.5, chestY + 5.2, hipX - 3.7, hipY - 1.2, 1.5, 1.5, pal.gold);
  fb.line(chestX - 3.9, chestY + 5.0, hipX - 4.1, hipY - 1.4, pal.goldHi, 190);
  // haori cord (agemaki) tied across the chest just above the obi
  fb.thick(chestX - 2.6, chestY + 9.2, chestX + 2.6, chestY + 9.2, 1.1, 1.1, pal.gold);
  fb.diskO(chestX, chestY + 9.2, 1.15, pal.goldHi, ink);
  fb.disk(chestX - 0.3, chestY + 8.9, 0.4, P.white, 230);
  fb.line(chestX - 2.9, chestY + 9.4, chestX - 3.3, chestY + 11.2, pal.gold, 230);
  fb.line(chestX + 2.9, chestY + 9.4, chestX + 3.3, chestY + 11.2, pal.gold, 230);
  // obi
  fb.polyO([hipX - 5.0, hipY - 4.6, hipX + 5.0, hipY - 4.6, hipX + 5.0, hipY - 0.8, hipX - 5.0, hipY - 0.8], pal.obi, ink);
  fb.rect(hipX - 4.3, hipY - 4.25, hipX + 4.3, hipY - 3.2, pal.obiHi);
  fb.rect(hipX - 4.4, hipY - 2.0, hipX + 4.4, hipY - 1.4, pal.obi0);
  fb.thick(hipX - 4.7, hipY - 2.7, hipX + 4.7, hipY - 2.7, 0.8, 0.8, pal.obi0, 230);
  // bow knot
  fb.polyO([hipX - 0.8, hipY - 2.8, hipX - 4.6, hipY - 5.6, hipX - 5.3, hipY - 2.6, hipX - 3.4, hipY - 1.3], pal.obiHi, ink);
  fb.polyO([hipX + 0.8, hipY - 2.8, hipX + 4.6, hipY - 5.6, hipX + 5.3, hipY - 2.6, hipX + 3.4, hipY - 1.3], pal.obiHi, ink);
  fb.line(hipX - 4.0, hipY - 4.2, hipX - 1.6, hipY - 3.0, pal.obi0, 220);
  fb.line(hipX + 4.0, hipY - 4.2, hipX + 1.6, hipY - 3.0, pal.obi0, 220);
  fb.diskO(hipX, hipY - 2.7, 1.65, pal.gold, ink);
  fb.disk(hipX - 0.5, hipY - 3.2, 0.55, pal.goldHi);
  // ribbon tails
  const rp = new Float32Array(15), rw = [1.2, 1.6, 1.25, 0.9, 0.5];
  huPts(hipX - 1.0, hipY - 2.2, hipX - 1.6 + p.ribX * 0.4, hipY + 2.6, hipX - 2.4 + p.ribX * 0.8, hipY + 7.0 + p.ribY, rw, rp, 0);
  huRibbon(fb, rp, rw, pal.ribbon, ink, pal.ribbon0, -1, pal.ribbonHi || pal.goldHi, 1, 0.1, 0.6);
  const rp2 = new Float32Array(15);
  huPts(hipX + 1.0, hipY - 2.2, hipX + 2.0 + p.ribX * 0.5, hipY + 2.3, hipX + 3.2 + p.ribX * 0.9, hipY + 6.4 + p.ribY, rw, rp2, 0);
  huRibbon(fb, rp2, rw, pal.ribbon0, ink, null, 1, pal.ribbon, 1);

  // head (front)
  huHeadFront(fb, p, headX, headY, chestX, chestY, pal, cfg);

  // arms + weapon
  huArm(fb, shLX, shLY, bhx, bhy, p, pal, false);
  huArm(fb, shRX, shRY, ahx, ahy, p, pal, false);
  let tip = [ahx, ahy];
  tip = huDrawWeapon(fb, ahx, ahy, p, pal, cfg.thief);
  huHand(fb, ahx, ahy, pal, 2.55);
  huHand(fb, bhx, bhy, pal, 2.35);
  if (p.castFx > 0.05) { fb.glint(bhx, bhy - 1, 3 + 3 * p.castFx, P.white, pal.mote); fb.disk(bhx, bhy, 2.8 * p.castFx, pal.mote, 150); }
  if (p.smear) huSmear(fb, p, pal, chestX + (p.smrX || 0), chestY + 7 + (p.smrY || 0));
  huFx(fb, p, pal, tip, ahx, ahy, chestX, chestY, cx, lift, cfg);
}

function huLegFront(fb, hx, hy, fx, groundY, pal, right) {
  const ink = INK;
  const ay = groundY - 3.6;
  const midX = (hx + fx) / 2 + (right ? 0.8 : -0.8), midY = (hy + ay) / 2;
  const wT = 4.3, wM = 4.6, wH = 5.4;
  const leg = [
    hx - wT, hy - 1.4, hx + wT, hy - 1.4, midX + wM, midY, fx + wH, ay + 2.4, fx + wH, ay + 3.6,
    fx - wH, ay + 3.6, fx - wH, ay + 1.6, midX - wM, midY,
  ];
  fb.polyO(leg, pal.hakama1, ink);
  const sgn = right ? -1 : 1; // inner side toward centre
  const deep = pal.hakamaDeep || '#070c1e';
  // deep inner shade
  fb.poly([hx + sgn * wT, hy - 1.4, hx + sgn * 0.4, hy - 1.4, midX + sgn * 1.2, midY, fx + sgn * 1.4, ay + 3.6, fx + sgn * wH, ay + 3.6, fx + sgn * wH, ay + 1.6, midX + sgn * 1.4, midY], deep);
  // lit outer panel
  fb.poly([hx - sgn * (wT - 0.6), hy - 0.8, hx - sgn * 0.8, hy - 0.8, midX - sgn * 0.8, midY + 2, fx - sgn * 1.2, ay + 3.0, fx - sgn * (wH - 1.0), ay + 3.0, midX - sgn * (wM - 1.2), midY], pal.hakama2, 235);
  // pleat highlight lines
  fb.thick(hx - sgn * 2.2, hy + 0.4, fx - sgn * 2.8, ay + 1.4, 1.45, 1.9, pal.hakama2);
  fb.thick(fx - sgn * 3.3, ay + 0.2, fx - sgn * 3.1, ay + 2.5, 1.0, 1.15, pal.hakama3 || pal.hakama2);
  fb.line(hx - sgn * 0.6, hy + 1.2, midX - sgn * 0.2, midY, pal.hakama0);
  fb.line(midX - sgn * 0.2, midY, fx - sgn * 0.8, ay + 1.8, pal.hakama0);
  // hem band
  fb.thick(fx - wH + 0.4, ay + 2.7, fx + wH - 0.4, ay + 2.7, 1.45, 1.45, pal.hem || pal.gold);
  fb.thick(fx - wH + 0.8, ay + 1.8, fx + wH - 0.8, ay + 1.8, 0.7, 0.7, pal.hakama0, 210);
  // foot facing camera: tabi first, then geta plank + teeth + strap in front
  const gy = groundY;
  fb.ellO(fx, gy - 2.9, 3.0, 2.2, pal.tabi, ink);
  fb.ell(fx + 0.3, gy - 2.3, 2.2, 1.05, pal.tabi0);
  fb.ell(fx - 0.7, gy - 3.55, 1.1, 0.6, pal.collar2 || '#ffffff', 205);
  fb.rect(fx - 2.3, gy - 1.0, fx - 0.7, gy + 0.3, pal.sole);
  fb.rect(fx + 0.7, gy - 1.0, fx + 2.3, gy + 0.3, pal.sole);
  fb.thick(fx - 3.2, gy - 1.1, fx + 3.2, gy - 1.1, 1.65, 1.65, pal.sole);
  fb.thick(fx - 2.6, gy - 1.5, fx + 2.6, gy - 1.5, 0.8, 0.6, pal.sole, 230);
  fb.thick(fx - 1.9, gy - 3.9, fx - 0.1, gy - 2.0, 1.15, 1.15, pal.strap);
  fb.thick(fx + 1.9, gy - 3.9, fx + 0.1, gy - 2.0, 1.15, 1.15, pal.strap);
  fb.line(fx, gy - 3.5, fx, gy - 2.2, pal.goldHi || pal.gold, 190);
}

function huHeadFront(fb, p, headX, headY, chestX, chestY, pal, cfg) {
  const ink = INK;
  // neck
  fb.polyO([chestX - 1.6, chestY - 2.6, chestX + 1.6, chestY - 2.6, chestX + 1.9, chestY + 1.4, chestX - 1.9, chestY + 1.4], pal.skin0, ink);
  fb.poly([chestX - 1.2, chestY - 2.4, chestX + 0.6, chestY - 2.4, chestX + 0.4, chestY + 1.2, chestX - 1.3, chestY + 1.2], pal.skin1, 220);
  fb.pushScale(headX, headY + 0.5, 0.93);
  const Hx = headX, Hy = headY + 0.5;
  // back hair volume behind face (layered)
  fb.ellO(Hx, Hy - 0.6, 7.1, 6.5, pal.hair1, ink);
  fb.ell(Hx - 3.6, Hy + 2.2, 3.2, 4.8, pal.hair1);
  fb.ell(Hx + 3.6, Hy + 2.2, 3.2, 4.8, pal.hair1);
  // outer hair side panels: cool shade left, lit right
  fb.poly([Hx - 7.1, Hy - 0.4, Hx - 7.0, Hy + 4.0, Hx - 6.2, Hy + 7.4, Hx - 4.8, Hy + 5.0, Hx - 5.4, Hy + 1.6], pal.hair0);
  fb.poly([Hx + 7.1, Hy - 0.4, Hx + 7.0, Hy + 4.0, Hx + 6.2, Hy + 7.4, Hx + 4.8, Hy + 5.0, Hx + 5.4, Hy + 1.6], pal.hair2, 230);
  // warm rim strand right / cool strand left
  fb.thick(Hx + 6.5, Hy + 1.4, Hx + 6.0, Hy + 5.6, 0.9, 0.7, pal.hairWarm || pal.hairHi, 200);
  fb.thick(Hx - 6.4, Hy + 1.6, Hx - 5.9, Hy + 5.6, 0.9, 0.7, pal.hair0, 220);
  fb.line(Hx - 6.9, Hy + 1.2, Hx - 6.7, Hy + 6.4, ink); fb.line(Hx - 6.7, Hy + 6.4, Hx - 5.2, Hy + 5.2, ink);
  fb.line(Hx + 6.9, Hy + 1.2, Hx + 6.7, Hy + 6.4, ink); fb.line(Hx + 6.7, Hy + 6.4, Hx + 5.2, Hy + 5.2, ink);
  // face
  const fx = Hx, fy = Hy + 0.75;
  fb.ellO(fx, fy, 5.5, 4.95, pal.skin1, ink);
  // jaw/cheek shading + forehead light
  fb.ell(fx, fy + 2.9, 4.2, 1.8, pal.skin0);
  fb.ell(fx, fy + 3.4, 3.6, 1.2, pal.skin1);
  fb.ell(fx, fy - 1.5, 3.8, 2.0, pal.skin2);
  fb.ell(fx - 2.9, fy + 1.6, 1.6, 1.6, pal.skin1, 220);
  // cheek shadow under bangs
  fb.poly([fx - 4.4, fy - 3.2, fx + 4.4, fy - 3.2, fx + 3.8, fy - 2.0, fx - 3.8, fy - 2.0], pal.skin0, 110);
  // blush
  if (p.face !== 2 && !cfg.thief) {
    fb.ell(fx - 3.3, fy + 2.1, 1.35, 0.8, C('#ff8f9a'), 85);
    fb.ell(fx + 3.3, fy + 2.1, 1.35, 0.8, C('#ff8f9a'), 85);
  }
  // eyes
  const ey = fy - 0.1;
  for (const s of [-1, 1]) {
    const ex = fx + s * 2.55;
    if (cfg.thief && !cfg.showFace) {
      // burning slit eyes under a jagged mask visor
      fb.disk(ex + s * 0.4, ey - 0.5, 2.8, C(pal.eyeGlow), 70);
      fb.polyO([ex - s * 2.0, ey + 0.6, ex + s * 0.4, ey - 1.5, ex + s * 2.5, ey - 1.1, ex + s * 1.7, ey + 0.6, ex - s * 0.3, ey + 1.5], pal.eyeGlow, ink);
      fb.poly([ex - s * 0.5, ey + 0.2, ex + s * 0.6, ey - 0.8, ex + s * 1.7, ey - 0.6, ex + s * 0.8, ey + 0.4], pal.eyeCore);
      fb.thick(ex - s * 2.2, ey - 0.9, ex + s * 2.6, ey - 1.8, 1.4, 1.2, pal.lash);
    } else if (p.blink > 0.5 || p.face === 2) {
      if (p.face === 2) { fb.line(ex - 1.6 * s, ey - 1.2, ex + 0.2 * s, ey, ink); fb.line(ex + 0.2 * s, ey, ex - 1.6 * s, ey + 1.1, ink); }
      else { fb.thick(ex - 2.0, ey + 0.1, ex + 2.0, ey + 0.15, 1.35, 1.3, pal.lash); fb.line(ex + s * 2.0, ey + 0.1, ex + s * 2.8, ey - 0.5, pal.lash); }
    } else {
      // rounded anime eye: clean white almond, deep outer ring, bright lower iris, twin highlights
      fb.ellO(ex, ey + 0.15, 2.45, 2.55, pal.eyeWhite, ink);
      // upper lid shadow strip
      fb.ell(ex, ey - 1.35, 1.85, 0.65, pal.skin0, 150);
      // iris: 4 tones, sclera stays clearly visible on both sides
      fb.ell(ex, ey + 0.2, 1.42, 2.05, pal.iris0 || pal.pupil);
      fb.ell(ex + 0.06, ey + 0.25, 1.14, 1.74, pal.iris);
      fb.ell(ex + 0.1, ey + 1.0, 0.9, 0.85, pal.irisHi);
      fb.ell(ex + 0.04, ey - 0.12, 0.52, 1.0, pal.pupil);
      fb.disk(ex - 0.62, ey - 1.0, 0.72, P.white);
      fb.disk(ex + 0.62, ey + 1.08, 0.4, P.white, 230);
      // crisp upper lash with outer wing (kept thin so the white stays visible)
      fb.thick(ex - 2.2, ey - 2.05, ex + 2.2, ey - 2.2, 1.05, 0.95, pal.lash);
      fb.line(ex + s * 2.15, ey - 2.1, ex + s * 3.1, ey - 2.75, pal.lash);
      fb.line(ex - s * 1.4, ey - 3.1, ex + s * 1.4, ey - 3.25, pal.skin0, 195);
      // lower lash hint
      fb.line(ex - 0.5, ey + 2.75, ex + 1.2, ey + 2.55, pal.lash, 140);
    }
    // brow (expressive angle)
    const bAng = p.face === 1 ? 1.1 : p.face === 2 ? -0.6 : 0.25;
    fb.thick(ex - s * 2.2, ey - 3.35 - bAng * 0.3, ex + s * 2.0, ey - 3.2 + bAng, 1.15, 0.95, cfg.thief && !cfg.showFace ? pal.lash : pal.brow);
  }
  // nose dot + mouth
  fb.thick(fx - 0.2, fy + 1.7, fx + 0.3, fy + 2.0, 0.75, 0.7, pal.skin0, 210);
  if (p.face === 1 || p.face === 3) {
    fb.polyO([fx - 1.5, fy + 3.1, fx + 1.5, fy + 3.1, fx + 1.1, fy + 4.6, fx, fy + 5.0, fx - 1.1, fy + 4.6], pal.mouthIn, ink);
    fb.poly([fx - 0.8, fy + 3.9, fx + 0.8, fy + 3.9, fx + 0.5, fy + 4.5, fx - 0.5, fy + 4.5], pal.tongue);
    fb.line(fx - 1.0, fy + 3.2, fx + 1.0, fy + 3.2, P.white, 235);
  } else if (p.face === 2) {
    fb.ellO(fx, fy + 3.5, 1.0, 1.15, pal.mouthIn, ink);
  } else {
    fb.thick(fx - 1.2, fy + 3.5, fx, fy + 3.8, 1.0, 0.9, pal.mouth);
    fb.thick(fx, fy + 3.8, fx + 1.2, fy + 3.5, 1.0, 0.9, pal.mouth);
    fb.line(fx - 0.7, fy + 4.1, fx + 0.7, fy + 4.1, pal.skin0, 200);
  }
  // bangs (front): parted, pointed strands ending above the brows
  const bang = [
    Hx - 6.0, Hy - 0.4, Hx - 6.2, Hy - 4.0, Hx - 3.6, Hy - 6.9, Hx + 3.6, Hy - 6.9,
    Hx + 6.2, Hy - 4.0, Hx + 6.0, Hy - 0.4, Hx + 4.9, Hy - 2.6, Hx + 3.4, Hy - 2.25,
    Hx + 2.6, Hy - 3.6, Hx + 1.2, Hy - 2.5, Hx + 0.0, Hy - 4.1, Hx - 1.6, Hy - 2.4,
    Hx - 3.0, Hy - 3.5, Hx - 4.5, Hy - 2.5,
  ];
  fb.polyO(bang, pal.hair2, ink);
  // shadow strands
  fb.poly([Hx + 0.0, Hy - 4.1, Hx + 1.2, Hy - 2.5, Hx + 1.7, Hy - 3.7, Hx + 0.8, Hy - 5.2], pal.hair1);
  fb.poly([Hx + 2.6, Hy - 3.6, Hx + 3.4, Hy - 2.25, Hx + 4.1, Hy - 3.1, Hx + 3.3, Hy - 4.7], pal.hair1);
  fb.poly([Hx - 3.0, Hy - 3.5, Hx - 1.6, Hy - 2.4, Hx - 2.2, Hy - 3.7, Hx - 3.2, Hy - 4.9], pal.hair1);
  fb.poly([Hx - 5.7, Hy - 2.2, Hx - 4.5, Hy - 4.3, Hx - 4.3, Hy - 2.6, Hx - 4.9, Hy - 0.8], pal.hair0, 235);
  // warm sheen on the right-most fringe, cool on the left
  fb.thick(Hx + 5.0, Hy - 3.4, Hx + 4.9, Hy - 1.2, 0.9, 0.8, pal.hairWarm || pal.hairHi, 220);
  fb.line(Hx - 4.7, Hy - 3.7, Hx - 5.3, Hy - 1.6, pal.hair0, 220);
  // crown highlight band (zig-zag anime shine, thin)
  fb.thick(Hx - 2.8, Hy - 5.5, Hx - 0.6, Hy - 6.0, 1.3, 1.3, pal.hairHi);
  fb.thick(Hx - 0.2, Hy - 6.0, Hx + 1.8, Hy - 5.4, 1.25, 1.2, pal.hairHi);
  fb.thick(Hx + 2.2, Hy - 5.2, Hx + 3.2, Hy - 4.5, 1.1, 1.0, pal.hairHi);
  fb.thick(Hx - 4.6, Hy - 4.0, Hx - 3.5, Hy - 5.2, 1.0, 1.0, pal.hairHi, 215);
  fb.thick(Hx - 1.4, Hy - 4.9, Hx + 1.2, Hy - 4.8, 0.75, 0.75, pal.hair1, 230);
  // side locks (long, in front of shoulders)
  for (const s of [-1, 1]) {
    const lk = new Float32Array(18), lw = [1.5, 2.0, 1.9, 1.6, 1.1, 0.5];
    const lx0 = Hx + s * 5.6, ly0 = Hy + 0.2;
    const tipx = lx0 + s * 1.2 + p.lockX, tipy = ly0 + p.lockY + 1.2;
    huPts(lx0, ly0, lx0 + s * 2.0 + p.lockX * 0.4, ly0 + p.lockY * 0.5, tipx, tipy, lw, lk, 0);
    huRibbon(fb, lk, lw, pal.hair1, ink, pal.hair0, s, pal.hair2, s, 0, 0.7);
    fb.thick(lx0 - s * 0.2, ly0 + 1.8, lx0 + s * 1.4 + p.lockX * 0.55, ly0 + p.lockY * 0.7, 0.8, 0.6, s > 0 ? (pal.hairWarm || pal.hairHi) : pal.hairHi, 215);
  }
  // tie + ornament on the right side
  if (!cfg.noTie) {
    fb.ellO(Hx + 5.1, Hy - 3.6, 2.1, 1.9, pal.gold, ink);
    fb.ell(Hx + 4.6, Hy - 4.1, 0.95, 0.8, pal.goldHi);
    fb.ell(Hx + 5.7, Hy - 3.1, 0.5, 0.45, pal.goldHi, 200);
    if (cfg.orn === 'petal') {
      const ox2 = Hx + 4.7, oy2 = Hy - 6.6;
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + i * Math.PI * 2 / 5 + 0.3;
        fb.diskO(ox2 + Math.cos(a) * 1.4, oy2 + Math.sin(a) * 1.4, 0.95, i % 2 ? P.petal1 : '#ffd0dc', ink);
      }
      fb.diskO(ox2, oy2, 0.9, pal.goldHi, ink);
      fb.disk(ox2 - 0.3, oy2 - 0.3, 0.35, P.white);
    } else if (cfg.orn === 'fox') {
      fb.polyO([Hx + 3.2, Hy - 5.8, Hx + 4.4, Hy - 8.9, Hx + 5.9, Hy - 6.0, Hx + 4.6, Hy - 5.0], pal.orn, ink);
      fb.poly([Hx + 4.0, Hy - 6.2, Hx + 4.4, Hy - 7.8, Hx + 5.0, Hy - 6.2], pal.ornHi);
      fb.disk(Hx + 4.0, Hy - 6.9, 0.42, P.white); fb.disk(Hx + 5.0, Hy - 6.9, 0.42, P.white);
    } else {
      fb.polyO([Hx + 3.2, Hy - 6.0, Hx + 4.4, Hy - 9.0, Hx + 5.2, Hy - 7.2, Hx + 6.4, Hy - 8.2, Hx + 5.7, Hy - 5.8], pal.orn, ink);
      fb.line(Hx + 4.4, Hy - 8.4, Hx + 4.8, Hy - 6.4, pal.ornHi);
    }
  }
  fb.popScale();
}

// ===========================================================================
// BACK VIEW ASSEMBLY (facing away)
// ===========================================================================
function huBack(fb, p, cfg) {
  const pal = cfg.pal, ink = INK;
  const cx = p.x + p.hipX * 0.4, lift = p.lift;
  const hipY = -24 + p.crouch + lift, hipX = cx;
  const chestX = cx + p.lean * 0.55, chestY = hipY - 17.3 + p.chestUp;
  const headX = chestX + p.headX * 0.7, headY = chestY - 6.5 + p.headY;
  const shRX = chestX + 6.3, shRY = chestY + 4.0, shLX = chestX - 6.3, shLY = chestY + 4.0;
  const frX = cx + 4.6 + p.flx * 0.52, frG = lift + p.fly;
  const flX = cx - 4.6 + p.blx * 0.52, flG = lift + p.bly;

  fb.ell(cx, 1.2, 16 * cfg.shadowW, 4.2, C('#04060d'), 125);
  fb.ell(cx, 1.2, 10 * cfg.shadowW, 2.5, C('#04060d'), 95);
  if (cfg.elite) {
    const hlx = chestX, hly = chestY - 8.8;
    fb.ell(hlx, hly, 15, 15, C(pal.gold), 36);
    fb.arc(hlx, hly, 14.5, -2.7, -0.5, 2.2, pal.goldHi, 225);
    fb.arc(hlx, hly, 14.5, 0.55, 2.5, 1.8, pal.gold, 190);
    fb.glint(hlx + 10, hly - 11, 2.6, P.white, pal.goldHi);
  }

  // legs (seen from behind)
  huLegFront(fb, hipX - 3.1, hipY + 0.5, flX, flG, pal, false);
  huLegFront(fb, hipX + 3.1, hipY + 0.5, frX, frG, pal, true);

  // arms behind torso from this angle: sleeves first, torso overlaps at shoulder
  const ahx = shRX + p.ahx, ahy = shRY + p.ahy;
  const bhx = shLX + p.bhx, bhy = shLY + p.bhy;

  // rear haori skirt tails
  for (const s of [-1, 1]) {
    const bx0 = hipX + s * 5.2, by0 = hipY - 0.4;
    const sway = Math.sin((p._fi || 0) * 1.6 + s) * 0.8 + (s > 0 ? p.ribX * 0.2 : 0);
    const tail = [bx0 - s * 1.8, by0, bx0 + s * 2.6, by0, bx0 + s * 3.4 + sway, by0 + 8.0, bx0 + s * 1.2 + sway * 1.4, by0 + 10.4, bx0 - s * 0.6 + sway, by0 + 7.4];
    fb.polyO(tail, s > 0 ? pal.haori1 : pal.haori0, ink);
    fb.poly([bx0 + s * 1.0 + sway, by0 + 8.6, bx0 + s * 2.2 + sway * 1.2, by0 + 8.0, bx0 + s * 0.8 + sway * 1.4, by0 + 10.0, bx0 - s * 0.2 + sway, by0 + 8.0], pal.collar1);
    fb.thick(bx0 - s * 0.4 + sway * 0.7, by0 + 7.4, bx0 + s * 2.6 + sway * 0.8, by0 + 6.6, 1.2, 1.2, pal.gold);
  }

  // torso back: haori back panel + big crest
  const torso = [
    hipX - 4.8, hipY - 0.8, chestX - 6.6, chestY + 5.2, chestX - 5.0, chestY - 0.5, chestX - 2.0, chestY - 1.9,
    chestX + 2.0, chestY - 1.9, chestX + 5.0, chestY - 0.5, chestX + 6.6, chestY + 5.2, hipX + 4.8, hipY - 0.8,
  ];
  fb.polyO(torso, pal.haori1, ink);
  // shading: cool left third, fold highlight on right, shoulder light
  fb.poly([chestX - 6.2, chestY + 4.8, chestX - 4.8, chestY - 0.2, chestX - 2.4, chestY + 2.2, hipX - 2.8, hipY - 0.8, hipX - 4.8, hipY - 0.8], pal.haori0);
  fb.poly([chestX + 2.8, chestY + 2.0, chestX + 5.0, chestY - 0.2, chestX + 5.9, chestY + 2.2, chestX + 4.5, chestY + 6.2, chestX + 2.6, chestY + 7.6], pal.haori2);
  fb.poly([chestX + 3.6, chestY + 2.6, chestX + 4.9, chestY + 0.6, chestX + 5.3, chestY + 2.8, chestX + 4.2, chestY + 6.4], pal.haoriHi);
  fb.line(chestX - 3.2, chestY + 1.8, hipX - 3.4, hipY - 2.2, pal.haori0, 210);
  fb.line(chestX + 3.2, chestY + 1.8, hipX + 3.4, hipY - 2.2, pal.haori0, 210);
  // white nape collar
  fb.polyO([chestX - 3.4, chestY - 1.9, chestX + 3.4, chestY - 1.9, chestX + 2.6, chestY + 1.0, chestX - 2.6, chestY + 1.0], pal.collar1, ink);
  fb.thick(chestX - 2.8, chestY - 0.8, chestX + 2.8, chestY - 0.8, 1.2, 1.2, pal.collar0);
  fb.line(chestX - 3.3, chestY - 1.6, chestX - 2.7, chestY + 0.6, pal.collar2, 230);
  // crest emblem on back (gold crescent moon over mirror roundel)
  if (!cfg.noCrest) {
    const ey = chestY + 5.8;
    fb.diskO(chestX + 0.2, ey, 4.0, pal.haori0, ink);
    fb.diskO(chestX + 0.2, ey, 3.2, pal.gold, undefined);
    fb.disk(chestX + 0.6, ey - 0.3, 1.9, pal.haori1);
    fb.disk(chestX + 1.6, ey - 0.9, 1.5, pal.gold);
    fb.disk(chestX + 1.9, ey - 1.2, 0.7, pal.goldHi);
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + i * Math.PI * 2 / 5;
      fb.disk(chestX + 0.2 + Math.cos(a) * 4.6, ey + Math.sin(a) * 4.6, 0.7, pal.goldHi, 220);
    }
    fb.diskO(chestX + 0.2, ey, 1.0, pal.goldHi, undefined);
  }
  // gold trim along bottom hem
  fb.thick(hipX - 4.6, hipY - 1.3, hipX + 4.6, hipY - 1.3, 1.5, 1.5, pal.gold);
  fb.line(hipX - 4.2, hipY - 2.0, hipX + 4.2, hipY - 2.0, pal.goldHi, 180);
  // obi
  fb.polyO([hipX - 5.0, hipY - 4.6, hipX + 5.0, hipY - 4.6, hipX + 5.0, hipY - 0.8, hipX - 5.0, hipY - 0.8], pal.obi, ink);
  fb.rect(hipX - 4.3, hipY - 4.25, hipX + 4.3, hipY - 3.2, pal.obiHi);
  fb.rect(hipX - 4.4, hipY - 2.0, hipX + 4.4, hipY - 1.4, pal.obi0);
  // big back bow
  fb.polyO([hipX - 0.8, hipY - 2.8, hipX - 5.4, hipY - 5.8, hipX - 6.0, hipY - 2.0, hipX - 3.4, hipY - 1.0], pal.obiHi, ink);
  fb.polyO([hipX + 0.8, hipY - 2.8, hipX + 5.4, hipY - 5.8, hipX + 6.0, hipY - 2.0, hipX + 3.4, hipY - 1.0], pal.obiHi, ink);
  fb.poly([hipX - 3.6, hipY - 5.0, hipX - 2.3, hipY - 3.0, hipX - 4.0, hipY - 2.1], pal.obi);
  fb.poly([hipX + 3.6, hipY - 5.0, hipX + 2.3, hipY - 3.0, hipX + 4.0, hipY - 2.1], pal.obi);
  fb.diskO(hipX, hipY - 2.7, 1.75, pal.gold, ink);
  fb.disk(hipX - 0.55, hipY - 3.25, 0.6, pal.goldHi);
  // ribbon tails
  const rp = new Float32Array(15), rw = [1.2, 1.55, 1.25, 0.9, 0.5];
  huPts(hipX - 1.0, hipY - 2.2, hipX - 2.0 + p.ribX * 0.4, hipY + 2.8, hipX - 3.0 + p.ribX * 0.8, hipY + 7.2 + p.ribY, rw, rp, 0);
  huRibbon(fb, rp, rw, pal.ribbon, ink, pal.ribbon0, -1, pal.ribbonHi || pal.goldHi, 1, 0.1, 0.6);
  const rp2 = new Float32Array(15);
  huPts(hipX + 1.0, hipY - 2.2, hipX + 2.2 + p.ribX * 0.5, hipY + 2.6, hipX + 3.6 + p.ribX * 0.9, hipY + 6.6 + p.ribY, rw, rp2, 0);
  huRibbon(fb, rp2, rw, pal.ribbon0, ink, null, 1, pal.ribbon, 1);

  // head from behind: big hair mass + ponytail
  huHeadBack(fb, p, headX, headY, chestX, chestY, pal, cfg);

  // arms + weapon
  huArm(fb, shLX, shLY, bhx, bhy, p, pal, false);
  huArm(fb, shRX, shRY, ahx, ahy, p, pal, false);
  let tip = [ahx, ahy];
  tip = huDrawWeapon(fb, ahx, ahy, p, pal, cfg.thief);
  huHand(fb, ahx, ahy, pal, 2.55);
  huHand(fb, bhx, bhy, pal, 2.35);
  if (p.castFx > 0.05) { fb.glint(bhx, bhy - 1, 3 + 3 * p.castFx, P.white, pal.mote); fb.disk(bhx, bhy, 2.8 * p.castFx, pal.mote, 150); }
  if (p.smear) huSmear(fb, p, pal, chestX + (p.smrX || 0), chestY + 7 + (p.smrY || 0));
  huFx(fb, p, pal, tip, ahx, ahy, chestX, chestY, cx, lift, cfg);
}

function huHeadBack(fb, p, headX, headY, chestX, chestY, pal, cfg) {
  const ink = INK;
  // neck
  fb.polyO([chestX - 1.6, chestY - 2.4, chestX + 1.6, chestY - 2.4, chestX + 1.9, chestY + 1.2, chestX - 1.9, chestY + 1.2], pal.skin0, ink);
  fb.thick(chestX - 1.0, chestY - 1.8, chestX - 0.8, chestY + 0.8, 0.9, 0.8, pal.skin1, 200);
  fb.pushScale(headX, headY + 0.2, 0.93);
  const Hx = headX, Hy = headY + 0.2;
  // hair mass (layered)
  fb.ellO(Hx, Hy - 0.9, 6.9, 6.3, pal.hair1, ink);
  fb.ell(Hx - 2.4, Hy + 1.6, 4.3, 4.7, pal.hair0);
  fb.ell(Hx + 2.6, Hy - 1.6, 4.2, 3.4, pal.hair2, 210);
  // strand lines
  fb.line(Hx - 4.6, Hy - 1.6, Hx - 3.4, Hy + 3.4, pal.hair0, 220);
  fb.line(Hx + 4.8, Hy - 1.2, Hx + 4.0, Hy + 3.8, pal.hair0, 210);
  // ponytail: from high tie down the back, swinging with hairX/hairY
  const tieX = Hx + 0.2, tieY = Hy - 4.4;
  const tipX = tieX + p.hairX * 1.05, tipY = tieY + 10 + p.hairY * 0.95;
  // dark under strand
  const hp0 = new Float32Array(20), hw0 = [1.6, 2.5, 2.3, 1.7, 0.8];
  huPts(tieX + 0.6, tieY + 0.8, tieX + (tipX - tieX) * 0.42 + 1.8, tieY + (tipY - tieY) * 0.42, tipX + 1.6, tipY + 1.2, hw0, hp0, 0);
  huRibbon(fb, hp0, hw0, pal.hair1, ink, pal.hair0, -1, null, 1);
  const hp = new Float32Array(24), hw = [2.6, 3.6, 3.8, 3.4, 2.4, 0.7];
  huPts(tieX, tieY, tieX + (tipX - tieX) * 0.4 + 1.2, tieY + (tipY - tieY) * 0.42, tipX, tipY, hw, hp, 0);
  huRibbon(fb, hp, hw, pal.hair2, ink, pal.hair0, -1, pal.hairHi, 1);
  // warm-lit mid strand
  const hp2 = new Float32Array(16), hw2 = [1.4, 1.9, 1.5, 0.5];
  huPts(tieX - 1.2, tieY + 0.6, tieX + (tipX - tieX) * 0.45 - 2.0, tieY + (tipY - tieY) * 0.48, tipX - 3.2, tipY + 1.2, hw2, hp2, 0);
  huRibbon(fb, hp2, hw2, pal.hair1, ink, pal.hair0, 1, pal.hairWarm || pal.hairHi, 1);
  fb.line(tieX + 1.0, tieY + 2.0, tipX + 0.6, tipY - 2.0, pal.hair0, 190);
  // top shine arc (crescent highlight)
  fb.arc(Hx, Hy - 0.6, 4.8, -2.55, -0.6, 1.55, pal.hairHi, 235);
  fb.arc(Hx, Hy - 0.2, 5.6, -2.6, -1.0, 1.1, pal.hair2, 220);
  fb.thick(Hx - 5.4, Hy - 2.0, Hx - 4.4, Hy - 3.8, 1.0, 1.0, pal.hairHi, 200);
  // nape wisps
  fb.poly([Hx - 4.6, Hy + 3.4, Hx - 3.2, Hy + 7.2, Hx - 1.8, Hy + 4.6, Hx, Hy + 7.4, Hx + 1.2, Hy + 4.6, Hx + 3.0, Hy + 7.0, Hx + 4.6, Hy + 3.4], pal.hair1);
  fb.line(Hx - 4.6, Hy + 3.6, Hx - 3.2, Hy + 7.1, ink); fb.line(Hx - 3.2, Hy + 7.2, Hx - 1.8, Hy + 4.8, ink);
  fb.line(Hx - 1.8, Hy + 4.8, Hx, Hy + 7.4, ink); fb.line(Hx, Hy + 7.4, Hx + 1.6, Hy + 4.6, ink);
  // tie + ornament
  if (!cfg.noTie) {
    fb.ellO(tieX, tieY, 3.0, 1.9, pal.gold, ink);
    fb.ell(tieX - 0.6, tieY - 0.5, 1.6, 0.8, pal.goldHi);
    if (cfg.orn === 'petal') {
      const ox2 = tieX + 0.6, oy2 = tieY - 2.8;
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + i * Math.PI * 2 / 5;
        fb.diskO(ox2 + Math.cos(a) * 1.4, oy2 + Math.sin(a) * 1.4, 0.95, i % 2 ? P.petal1 : '#ffd0dc', ink);
      }
      fb.diskO(ox2, oy2, 0.9, pal.goldHi, ink);
      fb.disk(ox2 - 0.3, oy2 - 0.3, 0.35, P.white);
    } else if (cfg.orn === 'fox') {
      fb.polyO([tieX - 1.6, tieY - 2.0, tieX - 0.4, tieY - 5.2, tieX + 1.2, tieY - 2.2, tieX, tieY - 1.2], pal.orn, ink);
      fb.poly([tieX - 0.8, tieY - 2.4, tieX - 0.4, tieY - 4.2, tieX + 0.4, tieY - 2.4], pal.ornHi);
    }
  }
  fb.popScale();
}

function huSideEntry(fb, p, view, cfg) {
  if (p.ghost && !p._gh) {
    const q = Object.assign({}, p, { ghost: 0, _gh: 1, dissolve: 0, castFx: 0, glow: 0, smear: 0 });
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
  // unified v2 look: moon + lantern rim on the silhouette, one selective deep-plum keyline
  fb.polish({
    cool: cfg.rimCool || '#bfe0ff', warm: cfg.rimWarm || '#ffc27a', ink: cfg.keyInk || '#1a1128',
    coolK: cfg.rimCoolK === undefined ? 0.5 : cfg.rimCoolK,
    warmK: cfg.rimWarmK === undefined ? 0.32 : cfg.rimWarmK,
  });
  const d = p.dissolve || 0;
  if (d > 0) {
    fb.erode(d, cfg.thief ? 31 : 7);
    huPetalFx(fb, p, pal, cx, -6);
  }
}
