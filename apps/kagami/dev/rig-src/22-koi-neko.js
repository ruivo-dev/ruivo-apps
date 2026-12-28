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
