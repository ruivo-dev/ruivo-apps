// ===========================================================================
// YOKAI 4 — KOI SPIRIT (ghost koi, ~40px long, floats)
// ===========================================================================
const KOI_PAL = {
  b0: '#8ea8cc', b1: '#e6f0ff', b2: '#ffffff', belly: '#fff3e0', belly0: '#e6c9a8',
  hi0: '#9c1c2c', hi1: '#ef4a4a', hiHi: '#ff9a84',
  patch: '#2e4480', patchHi: '#5a7ac0',
  f0: '#3a6a96', f1: '#8cc0e4', f2: '#e8f6ff', f3: '#ffffff',
  ink0: '#0c1226', ink1: '#22345e', jade: '#4bbd8c', jadeHi: '#b6ffe6', jade0: '#1c6e62',
  gold: '#f6c453', goldHi: '#ffe9a8', ink: '#1a1228', whisk: '#e2f2ff', orb: '#16284a',
};
const KOI_PAL_E = Object.assign({}, KOI_PAL, {
  hi0: '#8a5a1e', hi1: '#f6c453', hiHi: '#fff0b8', jade: '#ff8f42', jadeHi: '#ffe9a8', jade0: '#a8481c', patch: '#5a3a9a', patchHi: '#9a7ae0',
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

// long flowing fin ribbon blade (veil koi fin) with ray striations
function koiFinBlade(fb, x, y, len, ang, w, fill, shade, hi, ink, curl) {
  const n = 5, pts = new Float32Array(n * 2), ws = [];
  const ux = Math.cos(ang), uy = Math.sin(ang), nx = -uy, ny = ux;
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1), bend = (curl || 0) * f * f * len * 0.42;
    pts[i * 2] = x + ux * len * f + nx * bend;
    pts[i * 2 + 1] = y + uy * len * f + ny * bend;
    ws.push(Math.max(0.5, w * (0.36 + 0.64 * Math.sin(Math.min(1, f * 1.2) * Math.PI * 0.6)) * (1 - 0.74 * Math.pow(f, 2.2))));
  }
  huRibbon(fb, pts, ws, fill, ink, shade, 1, null, 1);
  // fin rays + bright leading edge
  for (let i = 1; i < 4; i++) {
    const f = i / 4.2, f2 = Math.min(1, f + 0.22);
    const bx0 = x + ux * len * f * 0.16, by0 = y + uy * len * f * 0.16;
    const bx1 = x + ux * len * f2 + nx * (curl || 0) * f2 * f2 * len * 0.42, by1 = y + uy * len * f2 + ny * (curl || 0) * f2 * f2 * len * 0.42;
    fb.line(bx0, by0, bx1, by1, i < 3 ? shade : hi, 205);
  }
  fb.thick(x, y, pts[(n - 2) * 2], pts[(n - 2) * 2 + 1], 1.0, 0.6, hi, 225);
  fb.line(pts[(n - 2) * 2], pts[(n - 2) * 2 + 1], pts[(n - 1) * 2], pts[(n - 1) * 2 + 1], hi, 230);
  return pts;
}

// KOI v2 — ornate ghost koi: long flowing veil fins, barbels, scale glints,
// vermilion / indigo / gold brocade, spectral jade glow.
function drawKoi(fb, p, view, pose) {
  const pal = (pose && pose.elite) ? KOI_PAL_E : KOI_PAL, ink = INK;
  const elite = pose && pose.elite;
  const fi = p._fi || 0;
  const cx = p.x, cy = -35 + p.lift + p.bob * 2.0, tl = p.tilt, curl = p.curl || 0;
  const back = view === 2, front = view === 1, side = !back && !front;
  // floor shadow + spectral pools
  fb.ell(cx * 0.5, 2.0, 15, 3.8, C('#04060d'), 110);
  fb.ell(cx * 0.5, 2.0, 20, 4.8, C(pal.jade), 26);
  if (p.swirl > 0.05) {
    const s = p.swirl;
    fb.arc(cx * 0.5, 5, 24 * s, 0.2, 2.8, 2.4, pal.ink1, 205);
    fb.arc(cx * 0.5, 5, 14 * s, 3.3, 5.7, 1.9, pal.jadeHi, 190);
    fb.arc(cx * 0.5, 5, 30 * s, 0.9, 2.3, 1.5, pal.f1, 160);
  }
  // ghost halo behind the spirit
  fb.ell(cx - (side ? 2 : 0), cy - 1, 24, 13, C(pal.jade), 24 + (p.glow || 0) * 10);
  if (side) {
    // ================= SIDE PROFILE =================
    const rx = 1 + (p.barrel || 0) * 0.3, ry = 1 + (p.barrel || 0) * 0.36;
    const bendAt = dx => curl * (dx < 0 ? 11.5 * Math.pow(Math.min(1, -dx / 18), 2) : 2.6 * Math.pow(dx / 24, 2));
    const B = (dx, dy) => [cx + dx * rx, cy + dx * tl * 0.7 + dy * ry - bendAt(dx)];
    // ---- trailing veil tail (3 long ribbons, fanning + flowing) ----
    const tb = B(-15.5, -0.5);
    const tAng = Math.PI + 0.16 - (p.tailA || 0) * 0.3 - tl * 0.4 + curl * 0.55 + Math.sin(fi * 0.5) * 0.05;
    koiFinBlade(fb, tb[0] + 1, tb[1] - 1.5, 27 * (1 + Math.max(0, p.finA || 0) * 0.1), tAng - 0.3, 6.2, pal.f1, pal.f0, pal.jadeHi, ink, 0.55 - curl * 0.3);
    koiFinBlade(fb, tb[0], tb[1], 31 * (1 + Math.max(0, p.finA || 0) * 0.1), tAng, 7.0, pal.f2, pal.f1, P.white, ink, 0.4 - curl * 0.2);
    koiFinBlade(fb, tb[0] + 0.5, tb[1] + 1.6, 25 * (1 + Math.max(0, p.finA || 0) * 0.1), tAng + 0.32, 5.6, pal.f1, pal.f0, pal.jade, ink, -0.5 - curl * 0.35);
    // trailing ink ribbons (spirit tatters)
    for (let k = 0; k < 2; k++) {
      const rb = new Float32Array(18), rw = [2.6, 3.0, 2.6, 2.0, 1.4, 0.6];
      const ox0 = cx - 17 - k * 2, oy0 = cy + 3 + k * 5 - curl * 6 + k * tl * 2;
      const sw = Math.sin(fi * 0.5 + k * 1.7) * 2.4;
      huPts(ox0, oy0, ox0 - 11, oy0 + 4 + k * 2 - (p.tailA || 0) * 3 - curl * 4 + sw, ox0 - 23 - k * 3, oy0 + 8 + k * 5 - (p.tailA || 0) * 6 - curl * 9 - sw, rw, rb, 0);
      huRibbon(fb, rb, rw, k ? pal.ink1 : pal.ink0, ink, k ? pal.ink0 : '#070a14', -1, k ? pal.jade : pal.ink1, 1, 0.1, 0.55);
    }
    // far pectoral fin (behind body, darker)
    const fFar = B(8, 4.2);
    koiFinBlade(fb, fFar[0] - 1, fFar[1] + 0.5, 13, 2.2 + tl * 0.3 + curl * 0.3, 4.4, pal.f0, pal.ink1, pal.f1, ink, -0.45);
    // ---- body ----
    const body = [...B(23.5, 0.6), ...B(20.5, -4.4), ...B(14, -8.0), ...B(5, -9.6), ...B(-4, -8.6), ...B(-11, -5.6), ...B(-16.5, -2.2), ...B(-16.5, 2.2), ...B(-11, 5.6), ...B(-4, 8.0), ...B(5, 9.0), ...B(14, 7.0), ...B(20.5, 4.0)];
    fb.polyO(body, pal.b1, ink);
    // 5-tone form shading: deep underside, cream belly, cool flank shade, top light
    fb.poly([...B(-15, 2.0), ...B(-10, 5.4), ...B(-3, 7.8), ...B(6, 8.6), ...B(15, 6.4), ...B(20, 3.4), ...B(12, 5.6), ...B(2, 6.4), ...B(-8, 4.2)], pal.belly);
    fb.poly([...B(-13, 3.6), ...B(-8, 6.6), ...B(-2, 8.2), ...B(-2, 6.4), ...B(-8, 4.4)], pal.belly0, 220);
    fb.poly([...B(-16, -1.4), ...B(-9, -4.8), ...B(-1, -7.2), ...B(7, -7.4), ...B(15, -4.6), ...B(20, -1.2), ...B(13, -3.4), ...B(4, -4.6), ...B(-6, -3.8), ...B(-14, -0.2)], pal.b0, 170);
    // bright back line + warm rim
    fb.poly([...B(21, -3.2), ...B(14, -7.0), ...B(5, -8.6), ...B(-4, -7.6), ...B(-7, -6.6), ...B(-1, -7.0), ...B(6, -7.0), ...B(13, -5.0), ...B(19, -2.2)], pal.b2);
    fb.thick(...B(19, -3.6), ...B(8, -7.6), 1.4, 1.6, pal.f3, 235);
    // ---- brocade patches ----
    const h1 = B(12, -3.6), h2 = B(-4.5, -5.0), h3 = B(3.6, -6.4);
    fb.ell(h1[0], h1[1], 5.2 * rx, 3.0 * ry, pal.hi1);
    fb.ell(h1[0] + 1.2, h1[1] - 0.9, 2.6, 1.2, pal.hiHi);
    fb.ell(h2[0], h2[1], 4.6 * rx, 2.8 * ry, pal.hi0);
    fb.ell(h2[0] - 0.8, h2[1] - 0.6, 2.4, 1.1, pal.hi1);
    fb.ell(h3[0], h3[1], 2.6 * rx, 1.6 * ry, pal.patch, 235);
    const pd = B(-11.5, 0.8);
    fb.ell(pd[0], pd[1], 3.2 * rx, 3.0 * ry, pal.patch, 235);
    fb.ell(pd[0] - 0.6, pd[1] - 0.8, 1.5, 1.2, pal.patchHi, 220);
    const gd = B(7.5, 2.6);
    fb.ell(gd[0], gd[1], 2.0, 1.3, pal.gold, 225);
    fb.disk(gd[0] - 0.4, gd[1] - 0.4, 0.6, pal.goldHi, 235);
    // scale glints (crescents + gold flecks)
    for (let i = 0; i < 5; i++) {
      const sc = B(1.5 + i * 2.4, 0.2 + (i % 2) * 0.9);
      fb.arc(sc[0], sc[1], 2.2, -2.1, -0.9, 0.8, i % 2 ? pal.b0 : pal.f2, 210);
      if (i % 2 === 0) fb.disk(sc[0] + 0.6, sc[1] - 1.7, 0.65, pal.goldHi, 230);
    }
    // gill arc + cheek gold crescent
    const gc = B(15.4, 0.4);
    fb.arc(gc[0], gc[1], 5.0 * ry, 1.75, 2.85, 1.0, pal.b0, 215);
    fb.arc(gc[0] + 0.4, gc[1] + 0.4, 4.4 * ry, 1.95, 2.65, 0.7, pal.gold, 210);
    // ---- dorsal sail fin (3 ribbons) ----
    const finFlare = Math.max(0, p.finA || 0);
    for (let i = 0; i < 3; i++) {
      const bp = B(-5 + i * 5.5, -8.6 + (i === 0 ? 1.4 : 0) + (i === 2 ? 0.8 : 0));
      koiFinBlade(fb, bp[0], bp[1] + 1.2, (10.5 + (i === 1 ? 3.2 : 0)) * (1 + finFlare * 0.32), -2.05 - (i - 1) * 0.24 - tl * 0.5 - curl * 0.3, 3.4, i === 1 ? pal.f2 : pal.f1, pal.f0, pal.jadeHi, ink, 0.42 + i * 0.12);
    }
    // ---- near pectoral veil fins (2 long ribbons) ----
    const pf = B(8.6, 4.6);
    const pfA = 2.28 - (p.finA || 0) * 0.22 + tl * 0.45 + curl * 0.4 + Math.sin(fi * 0.45) * 0.06;
    koiFinBlade(fb, pf[0], pf[1], 20 * (1 + finFlare * 0.2), pfA, 5.4, pal.f1, pal.f0, pal.f2, ink, -0.55 - finFlare * 0.2);
    koiFinBlade(fb, pf[0] - 1.2, pf[1] + 1.2, 15 * (1 + finFlare * 0.2), pfA + 0.34, 4.2, pal.f2, pal.f1, P.white, ink, -0.4);
    // ---- head details ----
    const hp = B(15.0, -2.6), ex = hp[0], ey = hp[1];
    if (p.blink > 0.5) fb.thick(ex - 2.2, ey, ex + 2.2, ey - 0.3, 1.4, 1.4, ink);
    else {
      // spectral eye: gold ring, deep orb, jade glint, highlights, sharp brow
      fb.disk(ex, ey, 3.5, C(pal.jade), 70);
      fb.diskO(ex, ey, 2.85, pal.gold, ink);
      fb.disk(ex + 0.25, ey, 2.0, '#141834');
      fb.disk(ex + 0.3, ey + 0.5, 1.1, pal.jade, 235);
      fb.disk(ex - 0.75, ey - 0.85, 0.8, P.white);
      fb.disk(ex + 1.25, ey + 1.05, 0.45, P.white, 220);
      fb.thick(ex - 3.4, ey - 2.6, ex + 2.8, ey - 3.2, 1.35, 1.2, ink);
      fb.polyO([ex + 2.4, ey - 3.0, ex + 4.4, ey - 3.8, ex + 3.2, ey - 1.8], pal.gold, ink);
    }
    // brow ridge + cheek fin
    const br = B(12.0, -5.4);
    fb.ell(br[0], br[1], 3.4, 1.3, pal.patchHi, 190);
    // mouth + barbels
    const mp = B(22.8, 1.0), mx = mp[0], my = mp[1];
    if (p.mouth > 0.35) {
      const mo = Math.min(1.5, p.mouth);
      fb.ellO(mx + 0.4, my, 1.8 + mo * 1.6, 1.5 + mo * 1.9, '#1a1430', ink);
      fb.ell(mx + 0.8, my + 0.3, 1.3 + mo * 1.2, 1.0 + mo * 1.4, pal.jade, 240);
      fb.ell(mx + 1.0, my + 0.5, 0.7 + mo * 0.6, 0.5 + mo * 0.7, pal.jadeHi);
      fb.thick(mx - 0.4, my - 2.2 - mo, mx + 1.8, my - 2.9 - mo, 1.2, 0.9, pal.f2);
      fb.thick(mx - 0.4, my + 2.1 + mo, mx + 1.8, my + 2.6 + mo, 1.2, 0.9, pal.f2);
    } else {
      fb.thick(mx - 2.0, my + 0.4, mx + 1.0, my + 0.8, 1.3, 1.1, ink);
      fb.thick(mx + 0.8, my + 0.7, mx + 2.0, my + 0.1, 1.0, 0.8, pal.f2, 220);
    }
    // long barbels / whiskers sweeping forward & down
    const wv = Math.sin(fi * 0.4) * 1.0;
    fb.thick(mx + 0.6, my + 1.0, mx + 5.5, my + 3.8 + wv * 0.5, 1.35, 1.0, pal.whisk, 240);
    fb.thick(mx + 5.5, my + 3.8 + wv * 0.5, mx + 9.6, my + 4.4 + wv, 1.0, 0.5, pal.whisk, 215);
    fb.thick(mx + 0.2, my + 2.0, mx + 4.0, my + 6.4 - wv * 0.4, 1.2, 0.9, pal.whisk, 220);
    fb.thick(mx + 4.0, my + 6.4 - wv * 0.4, mx + 7.2, my + 8.4 - wv, 0.9, 0.45, pal.jadeHi, 210);
    fb.disk(mx + 9.8, my + 4.4 + wv, 0.85, pal.jadeHi, 235);
    // charging orb / fired orbs at mouth
    if (p.glow > 0.05 && p.orbs < 0.3) {
      const g = p.glow, ox0 = mx + 4 + g * 3.2, oy0 = my - 0.6;
      fb.disk(ox0, oy0, 3.2 + g * 2.6, C(pal.jade), 55);
      fb.disk(ox0, oy0, 2.2 + g * 2.2, pal.ink1, 235);
      fb.disk(ox0, oy0, 1.2 + g * 1.4, pal.jade, 240);
      fb.disk(ox0 - 0.4, oy0 - 0.5, 0.6 + g * 0.6, pal.jadeHi);
      for (let i = 0; i < 4; i++) { const a = fi * 0.6 + i * 1.57, rr = 12 - g * 6; fb.disk(ox0 + Math.cos(a) * rr, oy0 + Math.sin(a) * rr * 0.6, 1.0 + g * 0.7, i % 2 ? pal.jade : pal.jadeHi, 225); }
    }
    if (p.orbs > 0.25) {
      const ob = p.orbs;
      for (let i = -1; i <= 1; i++) {
        const a = i * 0.3 - 0.05 * i, dist = 14 * ob + 6;
        const ox0 = mx + Math.cos(a) * dist, oy0 = my + Math.sin(a) * dist + 2;
        fb.disk(ox0, oy0, 4.2 * Math.min(1, ob + 0.3), pal.ink1, 232);
        fb.disk(ox0, oy0, 3.0 * Math.min(1, ob + 0.3), pal.ink0, 248);
        fb.disk(ox0 - 0.8, oy0 - 0.9, 1.0, pal.jade, 235);
        fb.disk(ox0 + 1.0, oy0 + 1.1, 0.6, pal.ink1, 235);
      }
    }
  } else if (front) {
    // ================= FRONT (hovering toward camera) =================
    for (let i = -1; i <= 1; i++) {
      koiFinBlade(fb, cx + i * 2.2, cy - 8, 24 - Math.abs(i) * 4, -1.57 + i * 0.42 + (p.tailA || 0) * 0.3 + tl, 5.0, i === 0 ? pal.f2 : pal.f1, pal.f0, pal.jadeHi, ink, i * 0.3 + (p.finA || 0) * 0.12);
    }
    // long side veil fins
    for (const s of [-1, 1]) {
      koiFinBlade(fb, cx + s * 8, cy + 4.5, 21, s > 0 ? 0.62 - (p.finA || 0) * 0.22 : Math.PI - 0.62 + (p.finA || 0) * 0.22, 5.6, pal.f1, pal.f0, pal.f2, ink, s * 0.42);
      koiFinBlade(fb, cx + s * 7, cy + 7.5, 16, s > 0 ? 0.9 - (p.finA || 0) * 0.16 : Math.PI - 0.9 + (p.finA || 0) * 0.16, 4.4, pal.f2, pal.f1, P.white, ink, s * 0.3);
    }
    const ryy = 15.5 * (1 + (p.barrel || 0) * 0.22);
    const rxx = 10.6 * (1 + (p.barrel || 0) * 0.15);
    fb.ellO(cx, cy, rxx, ryy, pal.b1, ink);
    fb.ell(cx, cy + 6.4, rxx * 0.78, ryy * 0.46, pal.belly);
    fb.ell(cx + 2.6, cy + 8.4, rxx * 0.6, ryy * 0.2, pal.belly0, 220);
    fb.ell(cx - 4.6, cy - 6.4, 2.6, 3.4, pal.b2, 235);
    fb.ell(cx + 3.6, cy - 6.6, 5.0, 3.4, pal.hi1);
    fb.ell(cx + 4.4, cy - 7.8, 2.5, 1.4, pal.hiHi);
    fb.ell(cx - 3.6, cy + 1.4, 3.0, 2.4, pal.hi0);
    fb.ell(cx - 0.6, cy + 2.6, 2.0, 1.6, pal.patch, 230);
    for (let i = -1; i <= 1; i++) fb.arc(cx + i * 3.4, cy + 1.2, 2.1, 0.25, 1.35, 0.8, i ? pal.b0 : pal.gold, 215);
    for (const s of [-1, 1]) {
      const ex = cx + s * 4.7, ey = cy - 4.6;
      if (p.blink > 0.5) fb.thick(ex - 2.2, ey, ex + 2.2, ey, 1.4, 1.4, ink);
      else { fb.disk(ex, ey, 3.2, C(pal.jade), 65); fb.diskO(ex, ey, 2.6, pal.gold, ink); fb.disk(ex + s * 0.2, ey, 1.7, '#141834'); fb.disk(ex - 0.6, ey - 0.8, 0.75, P.white); fb.thick(ex - s * 2.8, ey - 2.4, ex + s * 2.0, ey - 2.9, 1.3, 1.1, ink); }
    }
    const mx = cx, my = cy + 3.6;
    if (p.mouth > 0.35) {
      const mo = Math.min(1.5, p.mouth);
      fb.ellO(mx, my, 2.3 + mo * 1.3, 1.8 + mo * 1.7, '#1a1430', ink);
      fb.ell(mx, my + 0.4, 1.6 + mo * 1.0, 1.2 + mo * 1.3, pal.jade, 240);
      fb.ell(mx, my + 0.5, 0.8 + mo * 0.5, 0.6 + mo * 0.6, pal.jadeHi);
    } else { fb.thick(mx - 2.0, my, mx, my + 1.0, 1.3, 1.3, ink); fb.thick(mx, my + 1.0, mx + 2.0, my, 1.3, 1.3, ink); }
    for (const s of [-1, 1]) {
      const wv = Math.sin(fi * 0.4 + s) * 1.2;
      fb.thick(mx + s * 3.0, my + 0.4, mx + s * 6.6, my + 4.6 + wv * 0.4, 1.35, 1.0, pal.whisk, 235);
      fb.thick(mx + s * 6.6, my + 4.6 + wv * 0.4, mx + s * 9.4, my + 7.6 + wv, 1.0, 0.5, pal.whisk, 210);
      fb.disk(mx + s * 9.5, my + 7.7 + wv, 0.85, pal.jadeHi, 235);
    }
    if (p.glow > 0.05 && p.orbs < 0.3) fb.disk(cx, my + 0.5, 3 + p.glow * 3, C(pal.jade), 120);
    if (p.orbs > 0.25) { for (let i = -1; i <= 1; i++) { const ox0 = cx + i * 8 * p.orbs, oy0 = cy + 12; fb.disk(ox0, oy0, 3.6, pal.ink1, 230); fb.disk(ox0 - 0.6, oy0 - 0.8, 0.9, pal.jade, 235); } }
  } else {
    // ================= BACK (swimming away) =================
    for (const s of [-1, 1]) {
      koiFinBlade(fb, cx + s * 8, cy + 4, 21, s > 0 ? 0.62 - (p.finA || 0) * 0.2 : Math.PI - 0.62 + (p.finA || 0) * 0.2, 5.6, pal.f0, pal.ink1, pal.f1, ink, s * 0.4);
    }
    const ryy = 15.5 * (1 + (p.barrel || 0) * 0.22);
    const rxx = 10.6 * (1 + (p.barrel || 0) * 0.15);
    fb.ellO(cx, cy, rxx, ryy, pal.b1, ink);
    fb.ell(cx - 4.2, cy - 6.6, 2.6, 3.4, pal.b2, 235);
    fb.ell(cx + 3.2, cy - 6.0, 4.8, 3.2, pal.hi1);
    fb.ell(cx - 2.4, cy + 3.6, 3.4, 3.0, pal.patch);
    fb.ell(cx - 2.8, cy + 2.8, 1.8, 1.4, pal.patchHi, 220);
    for (let i = 0; i < 3; i++) fb.arc(cx - 4 + i * 4, cy + 0.6, 2.2, 0.25, 1.35, 0.8, i === 1 ? pal.gold : pal.b0, 215);
    // tail fan toward camera (3 long ribbons)
    for (let i = -1; i <= 1; i++) {
      koiFinBlade(fb, cx + i * 1.5, cy + 11, 26 - Math.abs(i) * 5, 1.57 + i * 0.44 + (p.tailA || 0) * 0.4, 5.2, i === 0 ? pal.f2 : pal.f1, pal.f0, pal.jadeHi, ink, i * 0.28);
    }
    fb.ell(cx - 1.6, cy + 11.2, 3.2, 2.2, pal.hi0);
    fb.ell(cx + 1.8, cy + 12.4, 2.6, 1.8, pal.hi1);
  }
  if (p.stars > 0.5) ykStars(fb, cx, cy - 24, 3, p.clock, pal.gold, P.white);
  if (p.dissolve > 0) {
    fb.erode(p.dissolve, 29);
    for (let i = 0; i < 10; i++) {
      const a = i * 0.78 + 0.2, rad = 9 + p.dissolve * 17 + (i % 3) * 3;
      const px = cx + Math.cos(a) * rad, py = cy + Math.sin(a) * rad * 0.8 - p.dissolve * 6;
      if (i % 3 === 0) fb.ell(px, py, 2.2, 1.2, pal.f2, 225);
      else if (i % 3 === 1) fb.disk(px, py, 1.4, pal.jadeHi, 235);
      else fb.ell(px, py, 1.8, 1.1, pal.hi1, 225);
    }
  }
  fb.polish({ cool: '#c8ecff', warm: '#fff0c8', ink: '#161230', coolK: 0.48, warmK: 0.3 });
}

ACTORS.koi = {
  cw: 184, ch: 140, ox: 92, oy: 98,
  base: KOI_BASE,
  clips: compileActor({ base: KOI_BASE, clips: KOI_CLIPS }),
  draw(fb, p, pose, view, face) { drawKoi(fb, p, view, pose); },
  variantKey(pose) { return pose.elite ? '1' : '0'; },
};

// ===========================================================================
// YOKAI 5 — NEKOMATA, twin-tailed cat yokai (~40px)
// ===========================================================================
const NEKO_PAL = {
  fur0: '#0a0c1e', fur1: '#181c3a', fur2: '#2e3868', fur3: '#5f74bc', furHi: '#9fb4ee',
  belly: '#e8ecfa', belly0: '#b8c0dc', paw: '#f4f6ff',
  ear: '#e88aa8', earHi: '#ffc4d6', ear0: '#9a4a6a',
  eye: '#ffd45a', eyeHi: '#fff4c0', eye0: '#e08a2a', pupil: '#141024', glow: '#ffd45a',
  flame0: '#1f8a78', flame1: '#5fd8b0', flame2: '#c6ffe4', flameCore: '#ffffff',
  collar: '#d63a3f', collar0: '#8a1c28', bell: '#f6c453', bellHi: '#ffe9a8', tooth: '#ffffff', tooth0: '#c8c4d8', tongue: '#ff7a8a', whisk: '#b4d3e6', claw: '#fff6e0',
};
const NEKO_PAL_E = Object.assign({}, NEKO_PAL, {
  fur1: '#221c40', fur2: '#42326e', fur3: '#8a6ad4', furHi: '#c8b0ff', flame0: '#c2481e', flame1: '#ff8f42', flame2: '#ffe9a8', bell: '#ffe9a8', ear: '#f6c453', earHi: '#fff0b8', eye: '#ffe06a', glow: '#ffb04a',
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

// ghost-flame plume (layered, sharp tongues)
function nekoFlame(fb, x, y, s, pal, ink, lean) {
  const lx = x + (lean || 0) * 5 * s;
  fb.polyO([x - 3.2 * s, y + 1.6 * s, x - 3.8 * s, y - 1.8 * s, lx - 2.2 * s, y - 2.4 * s, lx - 0.8 * s, y - 7.4 * s, lx + 0.8 * s, y - 3.4 * s, x + 3.2 * s, y - 4.8 * s, x + 3.6 * s, y - 2.2 * s, x + 3.0 * s, y + 1.6 * s], pal.flame1, ink);
  fb.poly([x - 1.8 * s, y + 0.8 * s, x - 1.6 * s, y - 1.6 * s, lx - 0.2 * s, y - 3.0 * s, lx + 0.6 * s, y - 5.2 * s, x + 1.8 * s, y - 2.4 * s, x + 1.8 * s, y + 0.8 * s], pal.flame2);
  fb.poly([x - 0.6 * s, y + 0.4 * s, x + 0.2 * s, y - 1.6 * s, lx + 0.5 * s, y - 2.8 * s, x + 1.0 * s, y + 0.4 * s], pal.flameCore);
  fb.ell(x, y + 1.4 * s, 3.8 * s, 2.2 * s, pal.flame0, 50);
}

function nekoLeg(fb, x, hy, groundY, lift, swing, pal, back, front) {
  const ink = INK;
  const pawY = groundY - 1.6 + lift;
  const hipY = hy - 10.5;
  const kneeX = x + (front ? 2.2 : -2.8) + swing * 2.4, kneeY = (hipY + pawY) / 2 - 0.6;
  // upper leg
  fb.limbO(x, hipY, kneeX, kneeY, 4.2, 3.4, back ? pal.fur0 : pal.fur1, ink);
  // lower leg
  fb.limbO(kneeX, kneeY, x + 0.8 + (front ? 1.2 : -0.8), pawY - 0.6, 3.4, 2.8, back ? pal.fur0 : pal.fur1, ink);
  // lit edge on near legs
  if (!back) {
    fb.thick(x + 0.8, hipY + 1.5, kneeX + 0.8, kneeY - 0.4, 1.0, 0.8, pal.fur2, 220);
    fb.thick(kneeX + 0.8, kneeY + 0.4, x + 1.4 + (front ? 1.2 : -0.8), pawY - 1.6, 1.0, 0.8, pal.fur2, 205);
  }
  // big fluffy paw
  const px = x + 1.0 + (front ? 1.2 : -0.8);
  fb.ellO(px, pawY, 3.2, 2.1, back ? pal.belly0 : (front ? pal.paw : pal.belly), ink);
  fb.ell(px - 0.6, pawY - 0.6, 1.6, 0.8, back ? pal.belly : pal.paw, 235);
  // toe claws
  fb.line(px + 2.2, pawY + 0.8, px + 3.8, pawY + 0.2, back ? pal.tooth0 : pal.claw, 240);
  fb.line(px + 1.4, pawY + 1.3, px + 3.2, pawY + 1.4, back ? pal.tooth0 : pal.claw, 220);
  if (!back) fb.line(px - 0.4, pawY + 1.4, px + 0.2, pawY + 1.4, pal.belly0, 230);
}

// NEKOMATA v2 — sleek demon-cat: raised hackles, slit burning eyes, fangs,
// twin flame-tipped tails, red collar with gold bell, pale rim to pop on slate.
function drawNekomata(fb, p, view, pose) {
  const pal = (pose && pose.elite) ? NEKO_PAL_E : NEKO_PAL, ink = INK;
  const elite = pose && pose.elite;
  const fi = p._fi || 0;
  const back = view === 2, front = view === 1, side = !back && !front;
  const bx = p.x, by = p.lift, cy = by + p.crouch * 0.75, st = p.stretch;
  // shadow + ghost fire pool
  fb.ell(bx * 0.5, 1.8, 17, 4.0, C('#04060d'), 130);
  fb.ell(bx * 0.5 + 3, 2.2, 14, 2.8, C(pal.flame0), 30);
  if (p.swirl > 0.05) {
    const s = p.swirl;
    fb.arc(bx, 4, 24 * s, 0.2, 2.8, 2.5, pal.flame0, 205);
    fb.arc(bx, 4, 15 * s, 3.3, 5.7, 2.0, pal.flame1, 195);
    fb.arc(bx, 4, 30 * s, 0.9, 2.3, 1.5, pal.fur3, 170);
  }
  const glowK = 0.7 + (p.glow || 0) * 0.7;
  if (side) {
    // ================= SIDE PROFILE =================
    const tA = p.tailA || 0;
    const rumpX = bx - 13 - st * 0.3, rumpY = -15.5 + cy;
    // far tail (higher, darker)
    {
      const fp = new Float32Array(21), fw = [2.0, 2.8, 2.6, 2.1, 1.4, 0.9, 0.4];
      huPts(rumpX + 1, rumpY - 1, rumpX - 5 - tA * 2.5, rumpY - 8 - tA * 2.5, rumpX - 9 - tA * 6, rumpY - 16 - tA * 6, fw, fp, 0);
      huRibbon(fb, fp, fw, pal.fur0, ink, null, -1, pal.fur2, 1, 0.15, 0.55);
      nekoFlame(fb, rumpX - 9 - tA * 6, rumpY - 19 - tA * 6, 1.05 * glowK, pal, ink, -0.2 - tA * 0.15);
    }
    // far legs
    nekoLeg(fb, bx - 9 - st * 0.3 + (p.legB || 0) * 3, rumpY + 3, by, -Math.max(0, p.legB || 0) * 2.6, p.legB || 0, pal, true, false);
    nekoLeg(fb, bx + 8 + st * 0.5 - (p.legA || 0) * 3, -13 + cy, by, -Math.max(0, -(p.legA || 0)) * 2.6, p.legA || 0, pal, true, true);
    // sleek body (rump → shoulder, stretch shifts the front half)
    const body = [
      bx - 15 - st * 0.3, -14 + cy, bx - 11, -20 + cy, bx - 4, -22.4 + cy, bx + 4 + st * 0.28, -22 + cy, bx + 11 + st * 0.42, -19 + cy,
      bx + 13 + st * 0.5, -15 + cy, bx + 11 + st * 0.5, -10.4 + cy, bx + 5 + st * 0.4, -8.4 + cy, bx - 3, -8.2 + cy, bx - 11, -10 + cy, bx - 15.5 - st * 0.3, -11.5 + cy,
    ];
    fb.polyO(body, pal.fur1, ink);
    // raised hackles along the back (spiky fur silhouette)
    const hack = [[bx - 10.5, -19.8, 4.6, -1.6], [bx - 6.2, -21.8, 5.6, -1.0], [bx - 1.6, -22.8, 6.2, -0.6], [bx + 3.0 + st * 0.25, -22.4, 5.4, -0.2], [bx + 7.2 + st * 0.34, -20.8, 4.4, 0.2]];
    for (let i = 0; i < hack.length; i++) {
      const [hx, hy, hh, lean] = hack[i];
      fb.polyO([hx - 2.6, hy + 1.4 + cy, hx + lean + (i - 2) * 0.5, hy - hh + cy, hx + 2.8, hy + 1.8 + cy], i % 2 ? pal.fur1 : pal.fur2, ink);
      fb.line(hx + 0.4, hy - 0.6 + cy, hx + lean * 0.6, hy - hh + 1.6 + cy, i % 2 ? pal.fur3 : pal.furHi, 230);
    }
    // belly / pale underside
    fb.poly([bx - 13 - st * 0.3, -11.6 + cy, bx - 10, -10 + cy, bx - 3, -8.4 + cy, bx + 5 + st * 0.4, -8.6 + cy, bx + 10.6 + st * 0.5, -10.8 + cy, bx + 8 + st * 0.5, -12 + cy, bx + 1, -10.6 + cy, bx - 7, -11 + cy], pal.belly);
    fb.poly([bx - 12, -11.4 + cy, bx - 7, -10 + cy, bx + 0.5, -9.6 + cy, bx + 0.5, -10.8 + cy, bx - 7, -11.2 + cy], pal.belly0, 225);
    // back light band + haunch shading
    fb.poly([bx - 11, -19.4 + cy, bx - 4, -21.6 + cy, bx + 4 + st * 0.28, -21.2 + cy, bx + 10.4 + st * 0.4, -18.6 + cy, bx + 9 + st * 0.4, -16.8 + cy, bx + 3 + st * 0.25, -19 + cy, bx - 4, -19.6 + cy, bx - 10, -17.6 + cy], pal.fur2);
    fb.thick(bx - 8, -19.6 + cy, bx + 6 + st * 0.3, -20 + cy, 1.3, 1.4, pal.furHi, 230);
    fb.arc(bx - 9, -13 + cy, 4.2, 0.4, 2.2, 1.0, pal.fur0, 225);
    fb.arc(bx + 5 + st * 0.3, -12.6 + cy, 3.8, 0.5, 2.3, 0.9, pal.fur0, 215);
    // near tail sweeping over the rump with forked flame tips
    const tnX = bx - 17 - tA * 6.5, tnY = -29 - tA * 7 + cy;
    {
      const fp = new Float32Array(21), fw = [2.4, 3.2, 3.0, 2.4, 1.6, 1.0, 0.4];
      huPts(rumpX, rumpY, rumpX - 6 - tA * 1.5, rumpY - 7.5 - tA * 2, tnX + 1, tnY + 1.5, fw, fp, 0);
      huRibbon(fb, fp, fw, pal.fur1, ink, pal.fur0, -1, pal.furHi, 1, 0.1, 0.55);
      fb.thick(rumpX - 5 - tA * 1.6, rumpY - 6 - tA * 1.8, tnX + 2.2, tnY + 3.2, 1.0, 0.7, pal.fur3, 215);
      nekoFlame(fb, tnX, tnY - 1.6, 1.25 * glowK, pal, ink, 0.15 - tA * 0.2);
      nekoFlame(fb, tnX + 4.4, tnY + 2.6, 0.85 * glowK, pal, ink, 0.5);
    }
    // near legs (drawn over body edge)
    nekoLeg(fb, bx - 10 - st * 0.3 - (p.legA || 0) * 2.4, rumpY + 3, by, -Math.max(0, -(p.legA || 0)) * 2.6, p.legA || 0, pal, false, false);
    nekoLeg(fb, bx + 8.6 + st * 0.48 + (p.legB || 0) * 2.6, -13 + cy, by, -Math.max(0, p.legB || 0) * 2.6, p.legB || 0, pal, false, true);
    // ---- head ----
    const hx = bx + 19 + st * 0.62 + (p.headX || 0), hy = -25 + cy + (p.headY || 0), ht = (p.headTilt || 0) * 0.1;
    // far ear
    fb.polyO([hx - 4.6, hy - 3.2, hx - 4.4, hy - 13.2, hx + 1.4, hy - 6.2], pal.fur1, ink);
    fb.poly([hx - 3.4, hy - 5.0, hx - 3.6, hy - 10.8, hx - 0.2, hy - 6.6], pal.ear, 240);
    // near ear (big, tufted)
    fb.polyO([hx + 1.2, hy - 5.2, hx + 5.4, hy - 14.6, hx + 9.0, hy - 3.4], pal.fur1, ink);
    fb.poly([hx + 3.2, hy - 6.2, hx + 5.6, hy - 12.0, hx + 7.6, hy - 4.8], pal.earHi);
    fb.line(hx + 4.6, hy - 8.2, hx + 5.6, hy - 11.2, pal.ear0, 220);
    fb.line(hx + 5.8, hy - 14.2, hx + 7.2, hy - 16.6, pal.furHi, 230);
    // fluffy cheek + skull wedge
    fb.polyO([hx - 6.4, hy - 2.6, hx - 10.6, hy + 0.8, hx - 6.6, hy + 1.6, hx - 9.4, hy + 5.6, hx - 3.4, hy + 4.4, hx - 2.4, hy + 8.0, hx + 2.4, hy + 5.0, hx + 8.6, hy + 3.4, hx + 11.8, hy + 0.6, hx + 9.4, hy - 3.4, hx + 4.6, hy - 6.6, hx - 2.6, hy - 6.8], pal.fur1, ink);
    // pale muzzle + cheek ruff
    fb.poly([hx - 4.6, hy + 1.4, hx - 0.4, hy + 0.6, hx + 5.6, hy + 2.6, hx + 8.6, hy + 3.0, hx + 4.4, hy + 5.4, hx + 0.4, hy + 5.2, hx - 2.6, hy + 5.6, hx - 3.2, hy + 3.0], pal.belly);
    fb.poly([hx - 4.2, hy + 2.0, hx - 6.6, hy + 3.4, hx - 3.4, hy + 3.8], pal.belly0, 230);
    // forehead / brow shading + lit crown
    fb.poly([hx - 3.4, hy - 4.8, hx + 0.8, hy - 6.2, hx + 5.4, hy - 3.4, hx + 2.6, hy - 2.2, hx - 1.8, hy - 3.2], pal.fur2);
    fb.thick(hx - 1.6, hy - 5.4, hx + 3.2, hy - 4.4, 1.2, 1.1, pal.furHi, 230);
    // stripe marks on the brow (demon cat)
    fb.thick(hx + 0.6, hy - 4.8, hx + 1.4, hy - 3.2, 1.0, 0.8, pal.fur0, 230);
    fb.thick(hx + 3.4, hy - 4.2, hx + 4.2, hy - 2.8, 1.0, 0.8, pal.fur0, 230);
    // ---- burning slit eye ----
    const ex = hx + 3.4, ey = hy - 0.4;
    fb.disk(ex, ey, 4.8 + (p.glow || 0) * 1.3, pal.glow, 52);
    if (p.blink > 0.5) {
      fb.thick(ex - 2.8, ey + 0.2, ex + 2.6, ey + 0.4, 1.5, 1.4, ink);
      fb.thick(ex - 2.2, ey + 1.0, ex + 1.8, ey + 1.1, 0.9, 0.8, pal.belly0, 230);
    } else {
      fb.polyO([ex - 3.2, ey + 0.6, ex - 0.4, ey - 2.7, ex + 3.2, ey - 1.2, ex + 2.6, ey + 1.5, ex - 0.8, ey + 2.2], pal.eye, ink);
      fb.poly([ex - 2.2, ey + 0.6, ex - 0.4, ey - 1.9, ex + 1.6, ey - 1.1, ex + 1.2, ey + 0.8, ex - 0.6, ey + 1.4], pal.eyeHi, 235);
      fb.ell(ex + 0.6, ey + 0.1, 0.62, 2.0, pal.pupil);
      fb.ell(ex + 0.6, ey + 0.1, 0.34, 1.5, '#000000', 220);
      fb.disk(ex - 0.9, ey - 1.0, 0.66, P.white);
      fb.thick(ex - 3.6, ey - 1.4, ex + 3.4, ey - 2.4, 1.4, 1.3, ink);
      fb.poly([ex + 2.6, ey - 1.8, ex + 5.0, ey - 2.8, ex + 3.6, ey - 0.6], pal.fur2, 235);
    }
    // nose + snarl / jaw
    fb.polyO([hx + 9.4, hy + 0.6, hx + 12.2, hy + 1.2, hx + 10.2, hy + 2.6], pal.ear, ink);
    fb.line(hx + 9.6, hy + 0.8, hx + 10.6, hy + 1.4, pal.earHi, 220);
    if ((p.jaw || 0) > 0.15) {
      const jw = p.jaw;
      fb.polyO([hx + 2.6, hy + 4.0, hx + 9.6, hy + 2.6, hx + 10.4, hy + 4.6 + jw * 3.6, hx + 5.6, hy + 5.4 + jw * 3.4, hx + 2.4, hy + 5.0 + jw * 1.4], '#3a1024', ink);
      fb.poly([hx + 5.0, hy + 4.8 + jw * 1.4, hx + 8.6, hy + 4.0 + jw * 1.6, hx + 8.4, hy + 5.4 + jw * 2.2, hx + 5.6, hy + 6.0 + jw * 2.0], pal.tongue);
      fb.polyO([hx + 7.6, hy + 2.2, hx + 9.4, hy + 2.2, hx + 8.4, hy + 5.0], pal.tooth, ink);
      fb.polyO([hx + 4.2, hy + 2.6, hx + 5.6, hy + 2.6, hx + 4.8, hy + 4.8], pal.tooth, ink);
      fb.polyO([hx + 4.4, hy + 5.0 + jw * 2.8, hx + 6.2, hy + 5.0 + jw * 2.8, hx + 5.4, hy + 2.2 + jw * 2.4], pal.tooth, ink);
    } else {
      fb.thick(hx + 3.4, hy + 4.4, hx + 6.4, hy + 4.8, 1.1, 1.0, ink);
      fb.thick(hx + 6.4, hy + 4.8, hx + 8.8, hy + 3.4, 1.1, 1.0, ink);
      fb.polyO([hx + 6.4, hy + 4.4, hx + 7.6, hy + 4.4, hx + 7.0, hy + 6.4], pal.tooth, ink);
      fb.polyO([hx + 3.2, hy + 4.2, hx + 4.2, hy + 4.4, hx + 3.8, hy + 6.0], pal.tooth, ink);
    }
    // whiskers (pale, sweeping, catching light)
    fb.thick(hx + 8.4, hy + 2.6, hx + 15.6, hy + 1.2, 0.95, 0.5, pal.whisk, 230);
    fb.thick(hx + 8.4, hy + 3.4, hx + 15.0, hy + 5.4, 0.95, 0.5, pal.whisk, 215);
    fb.thick(hx + 7.6, hy + 2.0, hx + 13.2, hy - 2.0, 0.85, 0.45, pal.whisk, 190);
    // red collar + gold bell around the neck
    fb.limbO(hx - 7.6, hy + 6.0, hx + 0.4, hy + 7.0, 2.8, 2.8, pal.collar, ink);
    fb.thick(hx - 6.4, hy + 5.6, hx - 0.4, hy + 6.3, 0.9, 0.9, '#ff8a7a', 230);
    fb.diskO(hx - 0.6, hy + 9.2, 2.4, pal.bell, ink);
    fb.disk(hx - 1.3, hy + 8.4, 0.9, pal.bellHi);
    fb.line(hx - 1.9, hy + 9.6, hx + 0.7, hy + 9.8, ink);
    fb.disk(hx - 0.6, hy + 10.6, 0.75, pal.collar0);
    if (elite) { fb.polyO([hx + 1.4, hy - 4.8, hx + 2.6, hy - 7.8, hx + 4.2, hy - 4.6], pal.bell, ink); }
    // pounce claws + speed streaks
    if ((p.claws || 0) > 0.1) {
      for (let i = 0; i < 3; i++) {
        const cxx = bx + 19 + i * 2.4, cyy = -19 + cy + i * 2.4;
        const ln = 8 * p.claws;
        fb.polyO([cxx, cyy - 1.0, cxx + ln, cyy + 1.6, cxx + 0.8, cyy + 1.4], P.white, ink);
        fb.thick(cxx - 0.5, cyy + 1.0, cxx + ln * 0.8, cyy + 3.0, 1.2, 0.4, pal.fur3, 200);
      }
      fb.thick(bx - 10, -19 + cy, bx - 26, -17 + cy, 2.2, 0.5, pal.flame1, 165);
      fb.thick(bx - 8, -11 + cy, bx - 22, -9 + cy, 1.6, 0.4, pal.fur3, 160);
    }
  } else if (front) {
    // ================= FRONT =================
    for (const s of [-1, 1]) {
      const ptr = s < 0 ? (p.tailA || 0) : ((p.tails || 1) - (p.tailA || 0));
      const fp = new Float32Array(18), fw = [2.2, 3.0, 2.8, 2.2, 1.5, 0.9, 0.4];
      huPts(bx + s * 6, -15 + cy, bx + s * (11 + ptr * 2), -24 + cy, bx + s * (13 + ptr * 4), -31 + cy - ptr * 3, fw, fp, 0);
      huRibbon(fb, fp, fw, pal.fur1, ink, pal.fur0, -s, pal.furHi, -s);
      nekoFlame(fb, bx + s * (13 + ptr * 4), -33 + cy - ptr * 3, 1.0 * glowK, pal, ink, s * 0.3);
    }
    // body
    fb.ellO(bx, -12 + cy, 10.5, 11.5, pal.fur1, ink);
    fb.ell(bx, -8.6 + cy, 6.4, 7.4, pal.belly);
    fb.ell(bx - 2.4, -6.4 + cy, 2.4, 3.6, pal.belly0, 210);
    // lit shoulder + hackle tufts
    fb.poly([bx - 7.4, -17 + cy, bx - 3, -22 + cy, bx + 3, -22 + cy, bx + 7.4, -17 + cy, bx + 4.6, -18.2 + cy, bx, -20.4 + cy, bx - 4.6, -18.2 + cy], pal.fur2);
    fb.thick(bx - 4.6, -18.8 + cy, bx + 4.6, -18.8 + cy, 1.2, 1.2, pal.furHi, 225);
    for (const s of [-1, 1]) fb.polyO([bx + s * 6.4, -20 + cy, bx + s * 9.2, -25.4 + cy, bx + s * 8.8, -18 + cy], pal.fur2, ink);
    // front paws
    for (const s of [-1, 1]) {
      const lift = -Math.max(0, s * (s < 0 ? p.legA || 0 : p.legB || 0)) * 2.4;
      const px = bx + s * 5.8 - s * (s < 0 ? p.legA || 0 : p.legB || 0) * 2.0;
      fb.ellO(px, -2.2 + by + lift, 3.4, 2.4, pal.paw, ink);
      fb.ell(px - 0.6, -2.8 + by + lift, 1.8, 0.9, P.white, 230);
      fb.line(px + s * 2.4, -1.4 + by + lift, px + s * 4.0, -2.0 + by + lift, pal.claw, 240);
    }
    // head
    const hy = -25 + cy + (p.headY || 0), hx = bx + (p.headX || 0);
    // ears
    fb.polyO([hx - 9.4, hy - 3.4, hx - 10.4, hy - 14.2, hx - 2.6, hy - 7.0], pal.fur1, ink);
    fb.poly([hx - 8.2, hy - 4.8, hx - 8.8, hy - 11.6, hx - 4.0, hy - 7.0], pal.ear);
    fb.line(hx - 7.6, hy - 6.0, hx - 8.2, hy - 10.0, pal.ear0, 220);
    fb.polyO([hx + 9.4, hy - 3.4, hx + 10.4, hy - 14.2, hx + 2.6, hy - 7.0], pal.fur1, ink);
    fb.poly([hx + 8.2, hy - 4.8, hx + 8.8, hy - 11.6, hx + 4.0, hy - 7.0], pal.earHi);
    fb.line(hx + 7.6, hy - 6.0, hx + 8.2, hy - 10.0, pal.ear0, 220);
    // skull + cheek fluff
    fb.ellO(hx, hy, 9.0, 7.2, pal.fur1, ink);
    fb.poly([hx - 8.6, hy + 1.2, hx - 12.0, hy + 4.2, hx - 8.2, hy + 4.4, hx - 10.2, hy + 7.0, hx - 5.0, hy + 6.0], pal.fur1);
    fb.poly([hx + 8.6, hy + 1.2, hx + 12.0, hy + 4.2, hx + 8.2, hy + 4.4, hx + 10.2, hy + 7.0, hx + 5.0, hy + 6.0], pal.fur1);
    fb.ell(hx, hy - 2.4, 6.2, 2.8, pal.fur2);
    fb.thick(hx - 3.4, hy - 3.6, hx + 3.6, hy - 3.6, 1.2, 1.2, pal.furHi, 230);
    fb.ell(hx, hy + 3.6, 4.8, 2.8, pal.belly);
    fb.ell(hx, hy + 5.0, 3.2, 1.2, pal.belly0, 220);
    // forehead marks
    fb.thick(hx, hy - 5.2, hx, hy - 3.2, 1.1, 0.9, pal.fur0, 230);
    fb.thick(hx - 2.6, hy - 4.8, hx - 1.6, hy - 3.0, 1.0, 0.8, pal.fur0, 230);
    fb.thick(hx + 2.6, hy - 4.8, hx + 1.6, hy - 3.0, 1.0, 0.8, pal.fur0, 230);
    // eyes
    for (const s of [-1, 1]) {
      const ex = hx + s * 4.0, ey = hy - 0.4;
      fb.disk(ex, ey, 4.4 + (p.glow || 0) * 1.2, pal.glow, 52);
      if (p.blink > 0.5) fb.thick(ex - 2.6, ey + 0.2, ex + 2.6, ey + 0.2, 1.5, 1.4, ink);
      else {
        fb.polyO([ex - 2.8, ey + 0.4, ex, ey - 3.0, ex + 2.8, ey - 0.2, ex + 1.6, ey + 2.2, ex - 1.4, ey + 2.2], pal.eye, ink);
        fb.poly([ex - 1.6, ey + 0.4, ex, ey - 2.0, ex + 1.4, ey - 0.6, ex + 0.6, ey + 1.2, ex - 0.6, ey + 1.2], pal.eyeHi, 235);
        fb.ell(ex, ey - 0.1, 0.66, 1.9, pal.pupil);
        fb.ell(ex, ey - 0.1, 0.34, 1.4, '#000000', 220);
        fb.disk(ex - s * 0.8, ey - 1.0, 0.62, P.white);
        fb.thick(ex - s * 2.8, ey - 2.4, ex + s * 2.6, ey - 2.8, 1.4, 1.3, ink);
      }
    }
    // nose + mouth
    fb.polyO([hx - 1.7, hy + 2.0, hx + 1.7, hy + 2.0, hx, hy + 4.0], pal.ear, ink);
    fb.disk(hx - 0.5, hy + 2.6, 0.45, pal.earHi, 225);
    if ((p.jaw || 0) > 0.15) {
      const jw = p.jaw;
      fb.ellO(hx, hy + 5.6 + jw * 0.8, 3.0, 1.6 + jw * 2.0, '#3a1024', ink);
      fb.ell(hx, hy + 6.2 + jw * 1.2, 1.9, 1.0 + jw * 1.2, pal.tongue);
      for (const s of [-1, 1]) fb.polyO([hx + s * 2.6, hy + 4.4, hx + s * 1.2, hy + 4.4, hx + s * 1.9, hy + 6.6], pal.tooth, ink);
    } else {
      fb.thick(hx - 2.6, hy + 4.8, hx, hy + 5.8, 1.2, 1.2, ink);
      fb.thick(hx, hy + 5.8, hx + 2.6, hy + 4.8, 1.2, 1.2, ink);
      fb.polyO([hx - 3.4, hy + 4.4, hx - 2.2, hy + 4.6, hx - 2.8, hy + 6.4], pal.tooth, ink);
      fb.polyO([hx + 3.4, hy + 4.4, hx + 2.2, hy + 4.6, hx + 2.8, hy + 6.4], pal.tooth, ink);
    }
    // whiskers
    for (const s of [-1, 1]) {
      fb.thick(hx + s * 5.6, hy + 3.2, hx + s * 12.6, hy + 2.2, 0.95, 0.5, pal.whisk, 230);
      fb.thick(hx + s * 5.6, hy + 3.8, hx + s * 12.0, hy + 6.0, 0.95, 0.5, pal.whisk, 210);
    }
    // collar + bell
    fb.limbO(hx - 7.0, hy + 6.8, hx + 7.0, hy + 6.8, 2.8, 2.8, pal.collar, ink);
    fb.thick(hx - 5.4, hy + 6.2, hx + 5.4, hy + 6.2, 0.9, 0.9, '#ff8a7a', 225);
    fb.diskO(hx, hy + 9.4, 2.7, pal.bell, ink);
    fb.disk(hx - 0.8, hy + 8.6, 1.0, pal.bellHi);
    fb.line(hx - 1.8, hy + 9.8, hx + 1.8, hy + 9.8, ink);
    fb.disk(hx, hy + 11.0, 0.85, pal.collar0);
    if (elite) { fb.diskO(hx, hy - 5.4, 1.5, pal.bell, ink); fb.disk(hx - 0.4, hy - 5.8, 0.5, pal.bellHi); }
  } else {
    // ================= BACK =================
    for (const s of [-1, 1]) {
      const ptr = s < 0 ? (p.tailA || 0) : ((p.tails || 1) - (p.tailA || 0));
      const fp = new Float32Array(18), fw = [2.2, 3.0, 2.8, 2.2, 1.5, 0.9, 0.4];
      huPts(bx + s * 5.6, -13 + cy, bx + s * (10 + ptr * 2), -22 + cy, bx + s * (11 + ptr * 4), -29 + cy - ptr * 3, fw, fp, 0);
      huRibbon(fb, fp, fw, pal.fur1, ink, pal.fur0, -s, pal.furHi, -s);
      nekoFlame(fb, bx + s * (11 + ptr * 4), -31 + cy - ptr * 3, 1.0 * glowK, pal, ink, s * 0.3);
    }
    // hind legs / haunches
    for (const s of [-1, 1]) {
      fb.limbO(bx + s * 7.4, -14 + cy, bx + s * 8.6, -7.6 + cy, 6.4, 4.8, pal.fur0, ink);
      fb.ellO(bx + s * 7.8 - s * (s < 0 ? p.legB || 0 : p.legA || 0) * 2.0, -2.4 + by, 3.6, 2.5, pal.belly0, ink);
    }
    // body from behind
    fb.ellO(bx, -12 + cy, 10.5, 11.6, pal.fur1, ink);
    fb.ell(bx - 3.2, -12 + cy, 3.2, 7.4, pal.fur0, 230);
    fb.poly([bx - 6.6, -17 + cy, bx, -22.4 + cy, bx + 6.6, -17 + cy, bx + 4.4, -17.8 + cy, bx, -20 + cy, bx - 4.4, -17.8 + cy], pal.fur2);
    fb.thick(bx - 0.2, -19.6 + cy, bx - 0.2, -5.6 + cy, 2.6, 1.6, pal.fur2);
    fb.thick(bx - 0.4, -18.8 + cy, bx - 0.4, -6.4 + cy, 1.1, 0.8, pal.furHi, 220);
    for (let i = 0; i < 4; i++) { const yy = -16.4 + i * 2.8 + cy; fb.thick(bx - 4.2, yy + 0.4, bx + 4.2, yy, 1.0, 1.0, pal.fur3, 205); }
    for (const s of [-1, 1]) fb.polyO([bx + s * 6.2, -20 + cy, bx + s * 9.0, -25.6 + cy, bx + s * 8.8, -18 + cy], pal.fur2, ink);
    // head from behind
    const hy = -25 + cy + (p.headY || 0), hx = bx + (p.headX || 0);
    fb.polyO([hx - 9.4, hy - 3.4, hx - 10.4, hy - 14.2, hx - 2.6, hy - 7.0], pal.fur1, ink);
    fb.polyO([hx + 9.4, hy - 3.4, hx + 10.4, hy - 14.2, hx + 2.6, hy - 7.0], pal.fur1, ink);
    fb.poly([hx - 8.4, hy - 4.6, hx - 8.8, hy - 11.4, hx - 4.2, hy - 7.2], pal.fur0);
    fb.poly([hx + 8.4, hy - 4.6, hx + 8.8, hy - 11.4, hx + 4.2, hy - 7.2], pal.fur0);
    fb.poly([hx - 7.4, hy - 5.6, hx - 8.0, hy - 10.4, hx - 4.8, hy - 7.4], pal.ear, 235);
    fb.poly([hx + 7.4, hy - 5.6, hx + 8.0, hy - 10.4, hx + 4.8, hy - 7.4], pal.earHi, 235);
    fb.ellO(hx, hy, 9.0, 7.2, pal.fur1, ink);
    fb.ell(hx, hy - 2.2, 6.2, 2.8, pal.fur2);
    fb.thick(hx - 3.4, hy - 3.4, hx + 3.6, hy - 3.4, 1.2, 1.2, pal.furHi, 230);
    fb.poly([hx - 5.8, hy + 4.2, hx - 4.0, hy + 7.0, hx - 2.0, hy + 5.0, hx, hy + 7.4, hx + 2.2, hy + 5.0, hx + 4.2, hy + 6.8, hx + 5.8, hy + 4.0], pal.fur1);
    fb.limbO(hx - 7.0, hy + 7.6, hx + 7.0, hy + 7.6, 2.8, 2.8, pal.collar0, ink);
    fb.thick(hx - 5.2, hy + 7.2, hx + 5.2, hy + 7.2, 0.8, 0.8, pal.collar, 225);
    for (let i = -1; i <= 1; i++) fb.disk(hx + i * 5.2, hy + 8.2, 0.9, pal.bell, 235);
  }
  if (p.stars > 0.5) ykStars(fb, bx, (side ? -38 : -40) + cy, 3, p.clock, pal.bell, P.white);
  if (p.dissolve > 0) {
    fb.erode(p.dissolve, 41);
    for (let i = 0; i < 10; i++) {
      const a = i * 0.8 + 0.3, rad = 9 + p.dissolve * 17 + (i % 3) * 3;
      const px = bx + Math.cos(a) * rad, py = -13 + cy + Math.sin(a) * rad * 0.8 - p.dissolve * 7;
      if (i % 3 === 0) fb.disk(px, py, 1.6, pal.flame2, 235);
      else fb.poly([px, py - 2.6, px + 2.3, py, px, py + 2.3, px - 2.3, py], i % 2 ? pal.flame1 : pal.fur2, 235);
    }
  }
  fb.polish({ cool: '#bcd4ff', warm: '#ffd8a0', ink: '#100e24', coolK: 0.55, warmK: 0.32 });
}

ACTORS.nekomata = {
  cw: 184, ch: 140, ox: 92, oy: 100,
  base: NEKO_BASE,
  clips: compileActor({ base: NEKO_BASE, clips: NEKO_CLIPS }),
  draw(fb, p, pose, view, face) { drawNekomata(fb, p, view, pose); },
  variantKey(pose) { return pose.elite ? '1' : '0'; },
};
