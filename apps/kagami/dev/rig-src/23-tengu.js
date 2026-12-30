// ===========================================================================
// YOKAI 6 — TENGU GALE, winged crow-goblin (~50px, wind fan & red mask)
// ===========================================================================
const TEN_PAL = {
  f0: '#080c1c', f1: '#1a2448', f2: '#33467e', f3: '#5674bc', fHi: '#9fc0f6',
  m0: '#6a1220', m1: '#b02430', m2: '#e04242', mHi: '#ff8a78',
  eye: '#ffd23a', eyeHi: '#fff8d0', eye0: '#e08a1e', pupil: '#140a10',
  h0: '#8a94b0', h1: '#c8d0e4', h2: '#f4f6ff', hHi: '#ffffff',
  gold: '#f6c453', goldHi: '#ffe9a8', gold0: '#8a5a1e',
  fan: '#f6f0e0', fan0: '#c2b8a4', fanR: '#d63a3f', fanRHi: '#ff8a70', fanR0: '#7c1626', fanGold: '#f6c453',
  handle: '#5a3a1c', handleHi: '#a8743a',
  leg0: '#2e3048', leg1: '#5e6484', legHi: '#a4b0cc', claw: '#f6f0d8', claw0: '#c8bca0',
  sash: '#f4efe4', sash0: '#b4bcd0', ink: '#151026', gust: '#b6ffe6', gust0: '#4bbd8c',
  tooth: '#fff8e6', tooth0: '#c8bca4', tongue: '#e8484c', tuft0: '#b4bcd0', tuft1: '#f4f6ff',
};
const TEN_PAL_E = Object.assign({}, TEN_PAL, {
  m0: '#7a1420', m1: '#cc2a30', m2: '#ff7a4a', mHi: '#ffd0a0',
  fan: '#ffe9a8', fan0: '#d8b878', fanR: '#e8484c', fanR0: '#8a1c24', f2: '#2c2a68', f3: '#7a6ad8', fHi: '#c8b8ff',
  gust: '#ffe08a', gust0: '#ff8f42', gold: '#ffe9a8', goldHi: '#ffffff',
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

// crow wing: primaries fan with layered coverts, cool sheen tips
function tenWing(fb, px, py, S, F, pal, ink, back) {
  const n = 7;
  const baseAng = -2.12 - S * 0.5 + F * 0.42 + (back ? -0.14 : 0.08);
  // secondaries / inner fan (shorter, darker)
  for (let i = 3; i >= 0; i--) {
    const k = i / 3, ang = baseAng + 0.5 + k * 0.5 + S * 0.42;
    const len = (10 + S * 9) * (0.7 + 0.3 * Math.sin((k * 0.7 + 0.3) * Math.PI)) * (back ? 0.9 : 1);
    const bw = 2.6 + S * 0.5, tipx = px + Math.cos(ang) * len, tipy = py + Math.sin(ang) * len + F * 2.0 * k;
    const nx = -Math.sin(ang), ny = Math.cos(ang), mx = px + Math.cos(ang) * len * 0.55, my = py + Math.sin(ang) * len * 0.55 + 1.0;
    fb.polyO([px + nx * 1.4, py + ny * 1.4, mx + nx * bw, my + ny * bw, tipx, tipy, mx - nx * bw * 0.7, my - ny * bw * 0.7, px - nx * 1.4, py - ny * 1.4], back ? pal.f0 : pal.f1, ink);
    fb.line(px + nx * 0.8, py + ny * 0.8, tipx, tipy, pal.f2, 200);
  }
  // primaries (long blades)
  for (let i = n - 1; i >= 0; i--) {
    const k = i / (n - 1), ang = baseAng + k * (0.5 + S * 0.86);
    const len = (11 + S * 17) * (0.72 + 0.34 * Math.sin((k * 0.78 + 0.26) * Math.PI)) * (back ? 0.92 : 1);
    const bw = 2.5 + S * 0.85, tipx = px + Math.cos(ang) * len, tipy = py + Math.sin(ang) * len + F * 2.6 * k;
    const nx = -Math.sin(ang), ny = Math.cos(ang), mx = px + Math.cos(ang) * len * 0.55, my = py + Math.sin(ang) * len * 0.55 + 1.2;
    const feather = [px + nx * 1.5, py + ny * 1.5, mx + nx * bw, my + ny * bw, tipx, tipy, mx - nx * bw * 0.84, my - ny * bw * 0.84, px - nx * 1.5, py - ny * 1.5];
    fb.polyO(feather, back ? pal.f0 : pal.f1, ink);
    // lit vane + cool sheen tip
    fb.poly([px + nx * 0.2, py + ny * 0.2, mx + nx * bw * 0.56, my + ny * bw * 0.56, tipx - Math.cos(ang) * 2.0, tipy - Math.sin(ang) * 2.0, mx + nx * bw * 0.1, my + ny * bw * 0.1], back ? pal.f1 : pal.f2, 235);
    fb.thick(mx + nx * bw * 0.5, my + ny * bw * 0.5, tipx - Math.cos(ang) * 2.8, tipy - Math.sin(ang) * 2.8, 1.1, 0.7, back ? pal.f2 : pal.f3, 235);
    fb.thick(tipx - Math.cos(ang) * 5.0, tipy - Math.sin(ang) * 5.0, tipx - Math.cos(ang) * 0.6, tipy - Math.sin(ang) * 0.6, 1.3, 0.7, pal.fHi, 240);
    // feather notch
    const nnx = px + Math.cos(ang) * len * 0.72, nny = py + Math.sin(ang) * len * 0.72;
    fb.line(nnx - nx * bw * 0.2, nny - ny * bw * 0.2, nnx - nx * bw * 0.8, nny - ny * bw * 0.8, ink, 220);
  }
  // covert feathers along the arm (shoulder cap)
  const armA = baseAng + 0.42 + S * 0.28;
  for (let i = 0; i < 4; i++) {
    const tt = 0.12 + i * 0.24, px2 = px + Math.cos(armA) * (7 + S * 7) * tt, py2 = py + Math.sin(armA) * (7 + S * 7) * tt + 0.4;
    fb.ellO(px2, py2, 4.2 + S * 0.9, 3.2 + S * 0.6, i < 2 ? (back ? pal.f1 : pal.f2) : (back ? pal.f0 : pal.f1), ink);
    if (!back) fb.ell(px2 - 1, py2 - 1, 1.9, 1.1, pal.f3, 225);
  }
  fb.diskO(px, py, 4.6, back ? pal.f1 : pal.f2, ink);
  fb.disk(px - 1.2, py - 1.2, 1.6, back ? pal.f2 : pal.f3, 235);
}

function tenFan(fb, fx, fy, fs, rotA, pal, ink, open) {
  // tessen war fan: iron ribs guard, paper leaf with red sun + wind arcs, gold rim
  const R = 9.4 * fs, half = 1.12 * (open === undefined ? 1 : open);
  fb.polyO([fx - 3.4 * fs, fy - 1.3, fx + 1.6 * fs, fy - 1.3, fx + 1.6 * fs, fy + 1.3, fx - 3.4 * fs, fy + 1.3], pal.handle, ink);
  fb.line(fx - 2.8 * fs, fy - 0.4, fx + 1.2 * fs, fy - 0.4, pal.handleHi, 225);
  fb.diskO(fx - 3.4 * fs, fy, 1.5, pal.fanGold, ink);
  const ptf = (a, r) => [fx + Math.cos(a) * r * fs, fy + Math.sin(a) * r * fs];
  const r0 = 2.2 * fs, N = 12, sect = [];
  for (let i = 0; i <= N; i++) { const q = ptf(rotA - half + 2 * half * i / N, R); sect.push(q[0], q[1]); }
  for (let i = N; i >= 0; i--) { const q = ptf(rotA - half + 2 * half * i / N, r0); sect.push(q[0], q[1]); }
  fb.polyO(sect, pal.fan, ink);
  // red sun disc + wind arcs
  fb.disk(ptf(rotA, R * 0.62)[0], ptf(rotA, R * 0.62)[1], R * 0.34, pal.fanR, 245);
  fb.disk(ptf(rotA, R * 0.62)[0] - R * 0.08, ptf(rotA, R * 0.62)[1] - R * 0.08, R * 0.2, pal.fanRHi, 240);
  fb.arc(fx, fy, R * 0.86 * fs, rotA - half * 0.7, rotA - half * 0.2, 1.0, pal.fanR0, 215);
  fb.arc(fx, fy, R * 0.86 * fs, rotA + half * 0.25, rotA + half * 0.72, 1.0, pal.fanR0, 215);
  // gold rim band + ribs
  fb.arc(fx, fy, R * 0.94 * fs, rotA - half + 0.04, rotA + half - 0.04, 1.5 * fs, pal.fanGold, 255);
  for (let i = 0; i <= 6; i++) {
    const an = rotA - half + 2 * half * i / 6, q0 = ptf(an, r0 - 0.3), q1 = ptf(an, R - 0.7);
    fb.thick(q0[0], q0[1], q1[0], q1[1], 1.2 * fs, 0.9 * fs, pal.handle, 225);
    if (i < 3) fb.line(q0[0] - 0.4, q0[1] - 0.4, q1[0] - 0.4, q1[1] - 0.4, pal.fanGold, 200);
  }
  fb.diskO(fx, fy, 2.1 * fs, pal.fanGold, ink);
  fb.disk(fx - 0.6 * fs, fy - 0.6 * fs, 0.7 * fs, P.white, 230);
  // tassel
  fb.thick(fx - 2.4 * fs, fy + 1.0, fx - 4.0 * fs, fy + 5.4, 1.2, 1.8, pal.fanR);
  fb.disk(fx - 4.0 * fs, fy + 5.8, 1.4, pal.fanRHi, 235);
}

// TENGU v2 — fierce yamabushi crow-tengu: crimson long-nosed mask, black
// feathered wings, wind fan, white mane + tokin cap, pom-pom sash tassel.
function drawTengu(fb, p, view, pose) {
  const pal = (pose && pose.elite) ? TEN_PAL_E : TEN_PAL, ink = INK;
  const elite = pose && pose.elite;
  const fi = p._fi || 0;
  const back = view === 2, front = view === 1, side = !back && !front;
  const bx = p.x + p.rumble, by = p.lift, cy = by + p.crouch * 0.85;
  fb.ell(bx * 0.5, 1.8, 16, 3.8, C('#04060d'), 125);
  if (p.swirl > 0.05) {
    const s = p.swirl;
    fb.arc(bx, 5, 24 * s, 0.2, 2.8, 2.4, pal.f2, 210);
    fb.arc(bx, 5, 15 * s, 3.3, 5.7, 2.0, pal.gust, 190);
    fb.arc(bx, 5, 30 * s, 0.9, 2.2, 1.5, pal.gust0, 170);
  }
  const shX = bx + 1, shY = -32 + cy;
  // bird legs (shared): feathered thighs, scaled shins, three-toed talons
  const drawLeg = (lx, sw, far, upX2, upY2) => {
    const pawY = -1.4 + by, fx2 = lx + sw * 3.8, fy2 = pawY - Math.max(0, sw) * 2.6;
    // feathered thigh (hakama-like tuft)
    fb.limbO(upX2, upY2, lx - 1.2 + sw * 1.4, upY2 + 7.4, 6.4, 5.2, far ? pal.f0 : pal.f1, ink);
    fb.thick(upX2 + 1.4, upY2 + 1.2, lx - 0.2 + sw * 1.2, upY2 + 6.2, 1.0, 0.8, far ? pal.f1 : pal.f2, 210);
    // thigh feather tufts
    for (let i = 0; i < 3; i++) fb.polyO([lx - 3.6 + i * 2.4 + sw * 1.2, upY2 + 5.2, lx - 2.6 + i * 2.4 + sw * 1.4, upY2 + 10.4 + (i % 2), lx - 0.8 + i * 2.4 + sw * 1.4, upY2 + 6.2], far ? pal.f0 : pal.f1, ink);
    // scaled shin
    fb.limbO(lx - 1.2 + sw * 1.4, upY2 + 7.2, fx2, fy2 - 1.6, 2.8, 2.3, far ? pal.leg0 : pal.leg1, ink);
    fb.thick(lx - 0.6 + sw * 1.4, upY2 + 8.4, fx2 - 0.4, fy2 - 2.8, 0.9, 0.7, far ? pal.leg1 : pal.legHi, 220);
    for (let i = 0; i < 2; i++) fb.line(lx - 1.4 + sw * 1.4, upY2 + 9.6 + i * 2.2, lx + 0.6 + sw * 1.4, upY2 + 10.2 + i * 2.2, pal.leg0, 225);
    // ankle knob
    fb.diskO(fx2, fy2 - 1.6, 2.2, far ? pal.leg0 : pal.leg1, ink);
    // talons: 3 forward toes with dark claws + rear spur
    for (let t = -1; t <= 1; t++) {
      const tx = fx2 + 3.6 + t * 1.9, ty = fy2 + 0.4 + (t === 0 ? 0.8 : 0);
      fb.thick(fx2, fy2 - 1.3, tx, ty, 2.0, 1.3, far ? pal.leg1 : pal.legHi, 255);
      fb.polyO([tx - 1.0, ty - 0.7, tx + 1.4, ty - 0.2, tx + 0.6, ty + 1.8, tx - 0.8, ty + 0.8], far ? pal.claw0 : pal.claw, ink);
    }
    fb.thick(fx2 - 0.6, fy2 - 1.4, fx2 - 4.0, fy2 - 0.4, 1.7, 1.1, far ? pal.leg1 : pal.legHi, 240);
    fb.polyO([fx2 - 4.0, fy2 - 1.2, fx2 - 5.6, fy2 - 0.2, fx2 - 3.4, fy2 + 0.8], far ? pal.claw0 : pal.claw, ink);
  };
  if (side) {
    // ================= SIDE PROFILE =================
    tenWing(fb, shX - 3, shY - 4, p.wingS * 0.94, -p.wingF + 0.06, pal, ink, true);
    drawLeg(bx - 2.4, p.legB || 0, true, bx - 4, -20 + cy);
    drawLeg(bx + 3.4, p.legA || 0, false, bx + 1, -19 + cy);
    // ---- body (hunched feathered yamabushi cloak) ----
    const body = [bx - 9, -20 + cy, bx - 8.4, -30 + cy, bx - 3.4, -38 + cy, bx + 4.6, -40 + cy, bx + 10.6, -34 + cy, bx + 11.6, -24 + cy, bx + 7, -17 + cy, bx + 0.4, -15.4 + cy, bx - 5.6, -16.4 + cy];
    fb.polyO(body, pal.f1, ink);
    // deep back shade + lit chest
    fb.poly([bx - 8.4, -20 + cy, bx - 8, -30 + cy, bx - 3.4, -37.4 + cy, bx - 1.4, -33 + cy, bx - 4.4, -26 + cy, bx - 4.4, -18.6 + cy], pal.f0);
    fb.poly([bx + 4.8, -39 + cy, bx + 10.2, -33.6 + cy, bx + 11, -25 + cy, bx + 6.4, -27 + cy, bx + 5.2, -33.4 + cy], pal.f2);
    fb.thick(bx + 1.0, -37.4 + cy, bx + 7.2, -32.8 + cy, 1.4, 1.5, pal.f3);
    // layered feather rows on the cloak (scalloped)
    for (let r = 0; r < 3; r++) {
      const ry = -30 + r * 5.2 + cy;
      for (let i = 0; i < 4; i++) {
        const fx0 = bx - 6.4 + i * 4.1 + r * 0.7;
        fb.arc(fx0 + 1.6, ry, 2.6, 0.25, 2.35, 1.2, r === 0 ? pal.f2 : pal.f0, 215);
        fb.arc(fx0 + 1.6, ry - 0.5, 2.4, 0.35, 1.5, 0.8, pal.f3, 160);
      }
    }
    // ragged feather hem tufts
    for (let i = 0; i < 5; i++) {
      const hx = bx - 6.2 + i * 3.2, hy = -16.6 + cy + (i % 2) * 0.7;
      fb.polyO([hx - 2.2, hy - 1.0, hx + 2.2, hy - 1.0, hx + 0.8, hy + 4.8 + (i % 2) * 1.2, hx - 1.2, hy + 2.8], i === 0 ? pal.f0 : pal.f1, ink);
      fb.line(hx + 0.2, hy + 1.0, hx + 0.4, hy + 3.6, i === 0 ? pal.f1 : pal.f2, 210);
    }
    // white yamabushi sash crossing the chest + pom-pom tassel + shoulder plate
    fb.limbO(bx - 6.4, -27.6 + cy, bx + 9.4, -29.4 + cy, 3.0, 3.0, pal.sash, ink);
    fb.thick(bx - 3.6, -27.6 + cy, bx + 4.6, -28.8 + cy, 1.0, 1.0, pal.sash0, 225);
    // shoulder plate (dark iron with gold trim)
    fb.polyO([bx + 0.4, -36.6 + cy, bx + 6.6, -39.4 + cy, bx + 11.4, -35 + cy, bx + 7.6, -31.6 + cy, bx + 1.8, -32.6 + cy], elite ? pal.gold : pal.f2, ink);
    fb.poly([bx + 1.6, -35.8 + cy, bx + 6.4, -38.0 + cy, bx + 10.2, -34.8 + cy, bx + 7.4, -32.6 + cy, bx + 2.6, -33.4 + cy], elite ? pal.goldHi : pal.f3, 235);
    fb.thick(bx + 3.0, -36.6 + cy, bx + 8.8, -35.2 + cy, 1.2, 1.2, elite ? pal.goldHi : pal.fHi, 220);
    fb.diskO(bx + 6.4, -35.2 + cy, 1.2, pal.gold, ink); fb.disk(bx + 6.1, -35.5 + cy, 0.45, P.white, 230);
    // pom-pom tassel (yamabushi tuft) hanging at the chest
    {
      const tx = bx + 8.2, ty = -27.6 + cy, sw = Math.sin(fi * 0.4) * 0.8;
      fb.thick(tx, ty, tx + 1.0 + sw * 0.4, ty + 4.6, 1.2, 1.2, pal.fanR);
      fb.ellO(tx + 1.2 + sw, ty + 7.4, 3.0, 3.4, pal.h2, ink);
      fb.ell(tx + 0.4 + sw, ty + 6.4, 1.6, 1.6, pal.hHi);
      fb.line(tx + 1.2 + sw, ty + 7.0, tx + 1.2 + sw, ty + 10.4, pal.h0, 220);
      fb.disk(tx + 1.2 + sw, ty + 4.6, 1.2, pal.gold, 255);
    }
    // ---- off arm ----
    const oax = bx + 3 + p.offArmX, oay = -29 + cy + p.offArmY;
    fb.limbO(bx + 2.4, -29 + cy, oax, oay, 5.8, 4.6, pal.f1, ink);
    fb.thick(bx + 2.6, -30.4 + cy, oax - 0.4, oay - 1.6, 1.1, 0.9, pal.f2, 225);
    // clawed hand
    fb.diskO(oax, oay, 2.9, pal.leg1, ink);
    fb.disk(oax - 0.7, oay - 0.7, 1.1, pal.legHi, 230);
    for (let i = 0; i < 3; i++) fb.polyO([oax + 1.0 + i * 0.6, oay + 0.6 - i * 0.9, oax + 3.4 + i * 0.8, oay + 1.2 - i * 1.4, oax + 1.4 + i * 0.6, oay + 1.8 - i * 0.9], pal.claw, ink);
    // ---- head: crimson long-nosed mask + white mane + tokin ----
    const hx = bx + 11 + (p.headX || 0), hy = -45 + cy + (p.headY || 0);
    // wild white mane behind the head (layered spikes)
    fb.polyO([hx - 3, hy - 6, hx - 11.6, hy - 10.4, hx - 8.4, hy - 4.6, hx - 15.4, hy - 3.2, hx - 9.2, hy + 0.6, hx - 14.4, hy + 4.8, hx - 7.4, hy + 4.4, hx - 8.6, hy + 9.4, hx - 2.6, hy + 6.4, hx + 0.6, hy + 8.4], pal.h1, ink);
    fb.poly([hx - 5.4, hy - 5.4, hx - 10.4, hy - 8.0, hx - 7.4, hy - 3.8, hx - 11.4, hy - 2.6, hx - 6.6, hy - 0.6], pal.h2);
    fb.poly([hx - 7.0, hy + 2.8, hx - 11.0, hy + 3.8, hx - 6.6, hy + 4.8, hx - 5.0, hy + 3.2], pal.h0, 235);
    fb.line(hx - 6.6, hy - 1.6, hx - 10.4, hy - 5.6, pal.h0, 220);
    fb.line(hx - 7.2, hy + 1.6, hx - 10.6, hy + 2.4, pal.h0, 210);
    // skull / mask
    fb.ellO(hx, hy, 7.0, 6.4, pal.m1, ink);
    fb.ell(hx - 2.2, hy + 2.8, 4.6, 3.0, pal.m0);
    fb.ell(hx + 1.8, hy - 2.4, 4.0, 2.6, pal.m2);
    fb.thick(hx - 3.2, hy - 4.4, hx + 3.4, hy - 4.2, 1.4, 1.3, pal.mHi, 220);
    // cheek ridge + snarl crease
    fb.arc(hx + 1.2, hy + 1.6, 4.2, 0.3, 1.5, 1.0, pal.m0, 225);
    fb.line(hx - 4.6, hy + 0.8, hx - 2.2, hy + 2.2, pal.m0, 230);
    // long nose (protrudes forward-down) with bridge highlight + nostril
    fb.polyO([hx + 3.2, hy - 2.4, hx + 12.6, hy - 0.6, hx + 17.4, hy + 1.8, hx + 16.8, hy + 3.4, hx + 11.4, hy + 3.0, hx + 4.4, hy + 2.4], pal.m1, ink);
    fb.poly([hx + 4.6, hy - 1.8, hx + 12.0, hy - 0.2, hx + 15.6, hy + 1.5, hx + 12.4, hy + 0.8, hx + 5.2, hy - 0.2], pal.m2);
    fb.thick(hx + 5.4, hy - 1.6, hx + 12.4, hy - 0.2, 1.4, 1.0, pal.mHi, 225);
    fb.diskO(hx + 15.8, hy + 2.4, 1.1, pal.m0, ink);
    fb.ell(hx + 13.4, hy + 3.4, 2.6, 1.2, pal.m0, 170);
    if (elite) { fb.diskO(hx + 12.8, hy + 4.6, 2.0, pal.gold, ink); fb.disk(hx + 12.2, hy + 4.0, 0.8, pal.goldHi); }
    // glowing slit eye + aggressive brow ridge
    const ex = hx + 2.6, ey = hy - 1.4;
    if (p.blink > 0.5) {
      fb.thick(ex - 2.8, ey + 0.3, ex + 2.8, ey + 0.1, 1.5, 1.4, ink);
    } else {
      fb.disk(ex + 0.4, ey, 4.4, C(pal.eye), 60);
      fb.polyO([ex - 3.2, ey + 0.6, ex + 0.4, ey - 2.4, ex + 3.4, ey - 0.8, ex + 1.8, ey + 2.0, ex - 1.4, ey + 2.0], pal.eye, ink);
      fb.poly([ex - 1.8, ey + 0.4, ex + 0.2, ey - 1.6, ex + 1.8, ey - 0.8, ex + 0.8, ey + 1.0, ex - 0.6, ey + 1.0], pal.eyeHi, 235);
      fb.ell(ex + 0.6, ey + 0.1, 0.56, 1.7, pal.pupil);
      fb.disk(ex - 0.8, ey - 0.7, 0.7, P.white);
      // heavy black-feather brow
      fb.thick(hx - 2.6, hy - 4.2, hx + 5.8, hy - 2.6, 2.0, 1.7, ink);
      fb.thick(hx - 1.6, hy - 4.8, hx + 5.4, hy - 3.6, 0.9, 0.8, pal.f3, 210);
    }
    // snarling mouth / hooked beak-mouth with fangs
    if ((p.jaw || 0) > 0.15) {
      const jw = p.jaw, jy = hy + 4.6;
      fb.polyO([hx + 0.8, jy - 1.0, hx + 9.8, jy - 0.2, hx + 10.4, jy + 2.6 + jw * 3.6, hx + 5.6, jy + 3.6 + jw * 3.0, hx + 0.6, jy + 2.6 + jw * 1.2], '#3a0c1a', ink);
      fb.poly([hx + 3.0, jy + 1.6 + jw * 1.2, hx + 8.6, jy + 2.0 + jw * 1.2, hx + 7.6, jy + 3.0 + jw * 2.0, hx + 4.2, jy + 3.2 + jw * 1.8], pal.tongue);
      // upper fangs
      fb.polyO([hx + 7.4, jy - 0.6, hx + 9.4, jy - 0.3, hx + 8.6, jy + 2.6], pal.tooth, ink);
      fb.polyO([hx + 3.0, jy - 0.9, hx + 4.8, jy - 0.8, hx + 4.0, jy + 2.0], pal.tooth, ink);
      // lower fang
      fb.polyO([hx + 5.0, jy + 3.4 + jw * 2.4, hx + 6.8, jy + 3.4 + jw * 2.4, hx + 5.9, jy + 0.8 + jw * 2.0], pal.tooth, ink);
    } else {
      fb.polyO([hx + 1.6, hy + 3.6, hx + 9.6, hy + 2.8, hx + 8.8, hy + 5.4, hx + 4.6, hy + 5.8, hx + 1.4, hy + 5.2], pal.m1, ink);
      fb.thick(hx + 2.2, hy + 4.4, hx + 8.6, hy + 3.8, 1.3, 1.2, ink);
      fb.polyO([hx + 7.2, hy + 3.8, hx + 8.8, hy + 3.8, hx + 8.2, hy + 6.4], pal.tooth, ink);
      fb.polyO([hx + 3.4, hy + 4.6, hx + 4.8, hy + 4.6, hx + 4.2, hy + 6.8], pal.tooth, ink);
    }
    // black tokin cap + gold ball + cord
    fb.polyO([hx - 2.8, hy - 5.4, hx - 1.8, hy - 8.8, hx + 2.2, hy - 9.0, hx + 3.6, hy - 5.6], pal.f0, ink);
    fb.poly([hx - 1.8, hy - 7.2, hx - 1.2, hy - 8.4, hx + 1.2, hy - 8.6, hx + 0.4, hy - 7.2], pal.f2, 225);
    fb.diskO(hx + 0.5, hy - 9.4, 1.9, pal.gold, ink); fb.disk(hx - 0.1, hy - 10.0, 0.7, pal.goldHi);
    fb.thick(hx - 2.6, hy - 6.2, hx - 4.4, hy - 4.6, 1.1, 1.1, pal.fanR, 235);
    // ---- near wing + fan arm + war fan ----
    tenWing(fb, shX + 2, shY - 1, p.wingS, p.wingF, pal, ink, false);
    const fax = bx + 2 + p.fanArmX, fay = shY + 2 + p.fanArmY;
    fb.limbO(bx + 4.4, shY + 1.4, fax, fay, 5.4, 4.4, pal.f1, ink);
    fb.thick(bx + 4.2, shY + 0.4, fax - 0.4, fay - 1.2, 1.2, 1.0, pal.f2, 230);
    const fa = p.fanA * Math.PI / 180, fs = p.fanS || 1;
    const fx = fax + Math.cos(fa) * 8.4, fy = fay + Math.sin(fa) * 8.4;
    // handle
    fb.limbO(fax - Math.cos(fa) * 3.2, fay - Math.sin(fa) * 3.2, fx, fy, 2.2, 2.0, pal.handle, ink);
    fb.thick(fax - Math.cos(fa) * 2.2, fay - Math.sin(fa) * 2.2 - 0.5, fx - Math.cos(fa) * 0.4, fy - Math.sin(fa) * 0.4 - 0.5, 0.8, 0.8, pal.handleHi, 225);
    tenFan(fb, fx, fy, fs, p.fanA * Math.PI / 180, pal, ink, 1);
    // gripping hand over handle
    fb.diskO(fax, fay, 3.0, pal.leg1, ink);
    fb.disk(fax - 0.8, fay - 0.8, 1.15, pal.legHi, 235);
    // gust fx
    if (p.gust > 0.05) {
      const g = p.gust;
      for (let i = 0; i < 3; i++) {
        const rr = 7 + i * 5.4, a0 = fi * 0.5 + i * 2.1 + (p.fanA < 0 ? -1.2 : 0.4);
        const gx = p.fanA < 0 ? fx - 2 : fx + 4, gy = p.fanA < 0 ? fy - 4 : fy + 6;
        fb.arc(gx, gy, rr, a0, a0 + 1.7, 1.8, i === 1 ? P.white : pal.gust, 195 * Math.min(1, g));
        if (i === 0) fb.arc(gx, gy, rr + 4, a0 + 2.4, a0 + 3.4, 1.4, pal.gust0, 175 * Math.min(1, g));
      }
      if (p.gust > 0.6) fb.glint(fx + (p.fanA < 0 ? 0 : 8), fy + (p.fanA < 0 ? -8 : 8), 4 + p.gust * 2.2, pal.gust, P.white);
    }
  } else if (front) {
    // ================= FRONT =================
    tenWing(fb, bx - 7, -35 + cy, p.wingS, p.wingF, pal, ink, true);
    tenWing(fb, bx + 7, -35 + cy, p.wingS, -p.wingF, pal, ink, true);
    for (const s of [-1, 1]) drawLeg(bx + s * 4.2, s * 0.4, s < 0, bx + s * 4.4, -21 + cy);
    // body
    fb.ellO(bx, -28 + cy, 11, 13.4, pal.f1, ink);
    fb.ell(bx - 3.6, -27 + cy, 5.2, 9.6, pal.f0, 230);
    fb.ell(bx + 1.4, -25 + cy, 6.4, 8.0, pal.f2, 235);
    // feather rows
    for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) fb.arc(bx - 7.4 + i * 4.8 + (r % 2) * 1.8, -27 + r * 4.6 + cy, 2.6, 0.3, 2.3, 1.1, r === 1 ? pal.f2 : pal.f0, 215);
    for (let i = 0; i < 6; i++) {
      const hx = bx - 8.6 + i * 3.4;
      fb.polyO([hx - 2.2, -17 + cy, hx + 2.2, -17 + cy, hx + 0.6, -11.2 + cy + (i % 2) * 1.6, hx - 1.2, -13.4 + cy], i % 2 ? pal.f1 : pal.f0, ink);
    }
    // sash + shoulder plates + pom-pom
    fb.limbO(bx - 9.4, -28 + cy, bx + 9.4, -28 + cy, 3.0, 3.0, pal.sash, ink);
    fb.thick(bx - 6.6, -27.6 + cy, bx + 6.6, -27.6 + cy, 1.0, 1.0, pal.sash0, 225);
    for (const s of [-1, 1]) {
      fb.polyO([bx + s * 2.2, -37 + cy, bx + s * 8.4, -40 + cy, bx + s * 12.4, -35.4 + cy, bx + s * 8.6, -31.6 + cy, bx + s * 3.2, -32.6 + cy], elite ? pal.gold : pal.f2, ink);
      fb.poly([bx + s * 3.2, -36.2 + cy, bx + s * 8.0, -38.4 + cy, bx + s * 10.8, -35.2 + cy, bx + s * 8.2, -32.8 + cy, bx + s * 3.8, -33.6 + cy], elite ? pal.goldHi : pal.f3, 235);
      fb.diskO(bx + s * 7.0, -35.4 + cy, 1.2, pal.gold, ink);
    }
    fb.ellO(bx, -24 + cy, 3.0, 3.4, pal.h2, ink); fb.ell(bx - 0.8, -25 + cy, 1.5, 1.6, pal.hHi); fb.disk(bx, -27.6 + cy, 1.3, pal.gold, 255);
    // head
    const hx = bx + (p.headX || 0), hy = -44 + cy + (p.headY || 0);
    // mane
    fb.polyO([hx - 5.4, hy - 5.2, hx - 11.6, hy - 9.2, hx - 7.8, hy - 3.6, hx - 12.4, hy - 1.6, hx - 7.0, hy + 0.8, hx - 9.8, hy + 5.0, hx - 3.8, hy + 4.4], pal.h1, ink);
    fb.polyO([hx + 5.4, hy - 5.2, hx + 11.6, hy - 9.2, hx + 7.8, hy - 3.6, hx + 12.4, hy - 1.6, hx + 7.0, hy + 0.8, hx + 9.8, hy + 5.0, hx + 3.8, hy + 4.4], pal.h1, ink);
    fb.poly([hx - 6.0, hy - 5.0, hx - 10.0, hy - 7.6, hx - 7.4, hy - 3.4, hx - 8.8, hy - 0.6, hx - 5.0, hy - 1.2], pal.h2);
    fb.poly([hx + 6.0, hy - 5.0, hx + 10.0, hy - 7.6, hx + 7.4, hy - 3.4, hx + 8.8, hy - 0.6, hx + 5.0, hy - 1.2], pal.h2);
    fb.ellO(hx, hy, 7.2, 6.4, pal.m1, ink);
    fb.ell(hx, hy + 2.8, 4.6, 2.8, pal.m0);
    fb.ell(hx, hy - 2.4, 4.6, 2.6, pal.m2);
    fb.thick(hx - 3.4, hy - 4.6, hx + 3.6, hy - 4.6, 1.4, 1.3, pal.mHi, 220);
    // nose toward camera (foreshortened long drop)
    fb.ellO(hx, hy + 2.6, 3.0, 4.2, pal.m1, ink);
    fb.ell(hx - 0.9, hy + 1.6, 1.3, 2.0, pal.m2);
    fb.line(hx - 0.4, hy + 1.2, hx - 0.6, hy + 5.0, pal.mHi, 210);
    fb.disk(hx, hy + 6.2, 1.3, pal.m0, 255);
    if (elite) { fb.diskO(hx, hy + 7.4, 2.2, pal.gold, ink); fb.disk(hx - 0.6, hy + 6.8, 0.8, P.goldHi || pal.goldHi); }
    for (const s of [-1, 1]) {
      const ex = hx + s * 4.0, ey = hy - 1.6;
      if (p.blink > 0.5) fb.thick(ex - 2.4, ey, ex + 2.4, ey, 1.4, 1.4, ink);
      else {
        fb.disk(ex, ey, 4.0, C(pal.eye), 60);
        fb.polyO([ex - 2.6, ey + 0.4, ex + s * 0.4, ey - 2.8, ex + s * -2.6, ey - 0.4, ex - s * 1.4, ey + 2.0], pal.eye, ink);
        fb.ell(ex, ey, 0.56, 1.5, pal.pupil);
        fb.disk(ex - 0.7, ey - 0.6, 0.65, P.white);
      }
      fb.thick(ex - s * 3.0, ey - 3.8, ex + s * 2.4, ey - 2.4, 2.0, 1.7, ink);
    }
    if ((p.jaw || 0) > 0.15) {
      const jw = p.jaw;
      fb.ellO(hx, hy + 5.6 + jw * 1.2, 3.4, 1.8 + jw * 2.0, '#3a0c1a', ink);
      fb.ell(hx, hy + 6.2 + jw * 1.6, 2.2, 1.1 + jw * 1.2, pal.tongue);
      fb.polyO([hx - 2.8, hy + 4.2, hx - 1.4, hy + 4.2, hx - 2.1, hy + 6.6], pal.tooth, ink);
      fb.polyO([hx + 2.8, hy + 4.2, hx + 1.4, hy + 4.2, hx + 2.1, hy + 6.6], pal.tooth, ink);
    } else {
      fb.thick(hx - 2.8, hy + 5.0, hx + 2.8, hy + 5.0, 1.3, 1.3, ink);
      fb.polyO([hx - 1.2, hy + 4.8, hx + 1.2, hy + 4.8, hx, hy + 6.8], pal.tooth, ink);
    }
    fb.polyO([hx - 2.8, hy - 5.4, hx - 1.8, hy - 8.8, hx + 2.2, hy - 9.0, hx + 3.6, hy - 5.6], pal.f0, ink);
    fb.diskO(hx + 0.4, hy - 9.6, 1.9, pal.gold, ink); fb.disk(hx - 0.2, hy - 10.2, 0.7, pal.goldHi);
    // near wings
    tenWing(fb, bx - 10, -32 + cy, p.wingS, p.wingF, pal, ink, false);
    tenWing(fb, bx + 10, -32 + cy, p.wingS, -p.wingF, pal, ink, false);
    // fan arm (right)
    const fax = bx + 9 + p.fanArmX * 0.7, fay = -31 + cy + p.fanArmY;
    fb.limbO(bx + 8, -30 + cy, fax, fay, 5.4, 4.2, pal.f1, ink);
    fb.thick(bx + 8.2, -31 + cy, fax - 0.2, fay - 1.2, 1.1, 0.9, pal.f2, 225);
    const fs = p.fanS || 1, fx = fax + 5 + (p.fanArmX || 0) * 0.3, fy = fay - 10;
    fb.limbO(fax, fay, fx, fy + 3, 2.2, 2.0, pal.handle, ink);
    tenFan(fb, fx, fy, fs, -Math.PI / 2 + (p.fanA - 90) * 0.006, pal, ink, 1);
    fb.diskO(fax, fay, 3.0, pal.leg1, ink); fb.disk(fax - 0.8, fay - 0.8, 1.1, pal.legHi, 235);
    // off arm (left) fist with claws
    const oax = bx - 9 + p.offArmX * 0.7, oay = -30 + cy + p.offArmY;
    fb.limbO(bx - 8, -29 + cy, oax, oay, 5.4, 4.2, pal.f1, ink);
    fb.diskO(oax, oay, 2.9, pal.leg1, ink); fb.disk(oax - 0.7, oay - 0.7, 1.0, pal.legHi, 230);
    if (p.gust > 0.05) { for (let i = 0; i < 3; i++) { const rr = 8 + i * 5, a0 = fi * 0.5 + i * 2.1; fb.arc(bx, -29 + cy, rr, a0, a0 + 1.5, 1.7, i === 1 ? P.white : pal.gust, 185 * Math.min(1, p.gust)); } }
  } else {
    // ================= BACK =================
    tenWing(fb, bx - 9, -34 + cy, p.wingS, p.wingF, pal, ink, false);
    tenWing(fb, bx + 9, -34 + cy, p.wingS, -p.wingF, pal, ink, false);
    for (const s of [-1, 1]) drawLeg(bx + s * 4.2, s * 0.4, true, bx + s * 4.4, -21 + cy);
    fb.ellO(bx, -28 + cy, 11, 13.4, pal.f0, ink);
    fb.poly([bx - 8.4, -35 + cy, bx, -41 + cy, bx + 8.4, -35 + cy, bx + 6.2, -26 + cy, bx, -30.4 + cy, bx - 6.2, -26 + cy], pal.f1);
    for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) fb.arc(bx - 7.4 + i * 4.8 + (r % 2) * 1.8, -28 + r * 4.6 + cy, 2.6, 0.3, 2.3, 1.1, r === 1 ? pal.f1 : pal.f0, 215);
    for (let i = 0; i < 6; i++) { const hx = bx - 8.6 + i * 3.4; fb.polyO([hx - 2.2, -17 + cy, hx + 2.2, -17 + cy, hx + 0.6, -11.2 + cy + (i % 2) * 1.6, hx - 1.2, -13.4 + cy], pal.f0, ink); }
    fb.limbO(bx - 9.4, -28 + cy, bx + 9.4, -28 + cy, 3.0, 3.0, pal.sash0, ink);
    fb.thick(bx - 6.8, -27.8 + cy, bx + 6.8, -27.8 + cy, 1.0, 1.0, pal.sash, 225);
    for (const s of [-1, 1]) {
      fb.polyO([bx + s * 2.2, -37 + cy, bx + s * 8.4, -40 + cy, bx + s * 12.4, -35.4 + cy, bx + s * 8.6, -31.6 + cy, bx + s * 3.2, -32.6 + cy], elite ? pal.gold : pal.f2, ink);
      fb.poly([bx + s * 3.2, -36.2 + cy, bx + s * 8.0, -38.4 + cy, bx + s * 10.8, -35.2 + cy, bx + s * 8.2, -32.8 + cy, bx + s * 3.8, -33.6 + cy], elite ? pal.goldHi : pal.f3, 235);
    }
    // head from behind: white mane + tokin
    const hx = bx + (p.headX || 0), hy = -44 + cy + (p.headY || 0);
    fb.polyO([hx - 6, hy - 5, hx - 11.4, hy - 9, hx - 7.6, hy - 3.2, hx - 12, hy - 0.6, hx - 6.6, hy + 1.4, hx - 9, hy + 5.6, hx - 3.4, hy + 4.6, hx - 2.4, hy + 8.2, hx, hy + 4.8, hx + 2.4, hy + 8.2, hx + 3.4, hy + 4.6, hx + 9, hy + 5.6, hx + 6.6, hy + 1.4, hx + 12, hy - 0.6, hx + 7.6, hy - 3.2, hx + 11.4, hy - 9, hx + 6, hy - 5], pal.h1, ink);
    fb.poly([hx - 5.2, hy - 2.2, hx, hy - 5.8, hx + 5.2, hy - 2.2, hx + 3.8, hy + 2.8, hx, hy + 0.4, hx - 3.8, hy + 2.8], pal.h2);
    fb.ellO(hx, hy - 1.2, 5.4, 4.0, pal.h0, ink);
    fb.ell(hx, hy - 2.0, 3.2, 1.8, pal.h1, 230);
    fb.polyO([hx - 2.8, hy - 4.8, hx - 1.8, hy - 8.4, hx + 2.2, hy - 8.6, hx + 3.4, hy - 5.0], pal.f0, ink);
    fb.diskO(hx + 0.3, hy - 9.0, 1.9, pal.gold, ink); fb.disk(hx - 0.3, hy - 9.6, 0.7, pal.goldHi);
    // fan peeks on the right
    const fx = bx + 22, fy = -37 + cy + p.fanArmY * 0.5, fsb = p.fanS || 1;
    tenFan(fb, fx, fy, fsb * 0.9, -0.5, pal, ink, 0.9);
  }
  if (p.stars > 0.5) ykStars(fb, bx + (p.headX || 0), -58 + cy + (p.headY || 0), 3, p.clock, pal.gold, P.white);
  if (p.dissolve > 0) {
    fb.erode(p.dissolve, 47);
    for (let i = 0; i < 12; i++) {
      const a = i * 0.66 + 0.2, rad = 10 + p.dissolve * 19 + (i % 3) * 3;
      const px = bx + Math.cos(a) * rad, py = -29 + cy + Math.sin(a) * rad * 0.8 - p.dissolve * 8;
      if (i % 3 === 0) fb.poly([px - 3.4, py, px + 3.4, py - 1.4, px + 1.8, py + 0.6, px + 2.8, py + 2.4, px, py + 1.0, px - 2.8, py + 2.2, px - 1.8, py + 0.6], pal.f1, 240);
      else if (i % 3 === 1) fb.disk(px, py, 1.4, pal.gold, 235);
      else fb.poly([px, py - 2.8, px + 2.4, py, px, py + 2.6, px - 2.4, py], pal.h2, 230);
    }
  }
  fb.polish({ cool: '#a8c4ff', warm: '#ffb06a', ink: '#100e22', coolK: 0.52, warmK: 0.3 });
}

ACTORS.tengu = {
  cw: 192, ch: 164, ox: 96, oy: 120,
  base: TEN_BASE,
  clips: compileActor({ base: TEN_BASE, clips: TEN_CLIPS }),
  draw(fb, p, pose, view, face) { drawTengu(fb, p, view, pose); },
  variantKey(pose) { return pose.elite ? '1' : '0'; },
};
