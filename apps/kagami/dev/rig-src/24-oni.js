// ===========================================================================
// YOKAI 7 — ONI BRUTE (~78px, horned ogre with kanabo club)
// ===========================================================================
const ONI_PAL = {
  s0: '#6a1626', s1: '#a32633', s2: '#d63a3f', s3: '#ff6a60', sHi: '#ffb49a',
  belly0: '#d08a52', belly1: '#f4b070', bellyHi: '#ffd6a0',
  horn0: '#a89a86', horn1: '#e0d4bc', horn2: '#fff8e6',
  mane0: '#8a94b0', mane1: '#ccd6ea', mane2: '#ffffff',
  cloth0: '#0e1630', cloth1: '#18244e', cloth2: '#2c4484', gold: '#f6c453', goldHi: '#ffe9a8', gold0: '#8a5a1e',
  pelt0: '#a86a22', pelt1: '#e8b04a', pelt2: '#ffe08a', stripe: '#2a1a10',
  iron0: '#0e1230', iron1: '#232c54', iron2: '#3a4a82', iron3: '#6e8cc8', ironHi: '#cfe4ff',
  eye: '#ffd23a', eyeHi: '#fff6c0', pupil: '#160c10', tooth: '#fff6e0', tongue: '#e8484c', mouth: '#3a0e1e',
  bracer0: '#1a2040', bracer1: '#3a4a7a', bracer2: '#6a80b8', ink: '#1a1430', dust: '#9fb0c8',
};
const ONI_PAL_E = Object.assign({}, ONI_PAL, {
  s1: '#b02a34', s2: '#e8484c', s3: '#ff8a70', belly0: '#c47a3e',
  gold: '#ffe9a8', goldHi: '#ffffff', iron3: '#a8b8f0', horn1: '#f4e6c4',
});

const ONI_BASE = {
  x: 0, lift: 0, crouch: 0, lean: 0, hipX: 0, headX: 0, headY: 0, jaw: 0.1,
  clubA: -78, clubHandX: 8, clubHandY: -8, clubHandB: 0, offArmX: 2, offArmY: 16,
  legA: 0, legB: 0, glow: 0, stomp: 0, rumble: 0, swirl: 0, stars: 0, clock: 0, dissolve: 0, blink: 0, pelt: 0, glowBreath: 0,
};

const ONI_CLIPS = {
  rise: {
    dur: 0.42,
    keys: [
      K(0, { crouch: 15, lean: 8, headY: 4, clubA: 150, clubHandX: 6, clubHandY: 10, clubHandB: 0, jaw: 0.3, swirl: 1, glow: 0, stars: 0, dissolve: 0, stomp: 0, rumble: 0 }),
      K(10, { crouch: 9, lean: 4, headY: 2, clubA: 160, jaw: 0.6, swirl: 0.6 }, 'out'),
      K(18, { crouch: 3, lean: 1, headY: 1, clubA: 130, jaw: 0.9, swirl: 0.2, clubHandY: 2 }, 'out'),
      K(25, { crouch: 0, lean: 0, headY: 0, clubA: -78, clubHandX: 8, clubHandY: -8, clubHandB: 0, jaw: 0.2, swirl: 0 }),
    ],
  },
  chase: {
    loop: true, cycle: 0.66, fps: 15,
    keys: [
      K(0.0, { lift: -1, crouch: 2, lean: 4, legA: 1, legB: -1, clubA: 168, clubHandX: -8, clubHandY: 12, clubHandB: 0, offArmX: 6, offArmY: 8, headY: 1, jaw: 0.15, glow: 0, stomp: 0, swirl: 0, stars: 0, dissolve: 0 }),
      K(0.25, { lift: -2.5, crouch: 1, lean: 3, legA: 0.2, legB: -0.2, clubA: 160, offArmX: 3, offArmY: 10, headY: 0.4 }),
      K(0.5, { lift: -1, crouch: 3, lean: 5, legA: -1, legB: 1, clubA: 170, offArmX: -4, offArmY: 10, headY: 1 }),
      K(0.75, { lift: -2.5, crouch: 1.5, lean: 4, legA: -0.2, legB: 0.2, clubA: 162, offArmX: 0, offArmY: 12, headY: 0.4 }),
      K(1.0, { lift: -1, crouch: 2, lean: 4, legA: 1, legB: -1, clubA: 168, clubHandX: -8, clubHandY: 12, offArmX: 6, offArmY: 8, headY: 1, jaw: 0.15 }),
    ],
  },
  windup: {
    dur: 0.84,
    keys: [
      K(0, { x: 0, lift: 0, crouch: 1, lean: 0, hipX: 0, clubA: -78, clubHandX: 8, clubHandY: -8, clubHandB: 0, offArmX: 2, offArmY: 16, jaw: 0.1, headY: 0, glow: 0, rumble: 0, glowBreath: 0 }),
      K(10, { crouch: 4, lean: -3, clubHandX: 4, clubHandY: -10, clubA: -95, clubHandB: 0.6, offArmX: 6, offArmY: 0, jaw: 0.3, headY: 0.5, glow: 0.3 }, 'out'),
      K(26, { crouch: 6, lean: -6, clubHandX: 0, clubHandY: -16, clubA: -108, clubHandB: 1, offArmX: 8, offArmY: -4, jaw: 0.6, glow: 0.6, headY: 1 }, 'out'),
      K(44, { crouch: 7, lean: -7, clubHandX: -1, clubHandY: -18, clubA: -112, jaw: 0.8, glow: 1, headY: 1.2 }, 'out'),
      K(49, { crouch: 7, lean: -7, clubHandX: -1, clubHandY: -18.6, clubA: -113, jaw: 0.9, glow: 1, rumble: 1.6, headY: 1.3 }),
      K(50, { crouch: 7, lean: -7, clubHandX: -1, clubHandY: -19, clubA: -113.6, jaw: 0.95, glow: 1, rumble: -1.4, headY: 1.3 }),
    ],
  },
  strike: {
    dur: 0.14,
    keys: [
      K(0, { x: 0, lift: 0, crouch: 7, lean: -6, hipX: 0, clubA: -110, clubHandX: -1, clubHandY: -18, clubHandB: 1, jaw: 0.9, glow: 0.8, rumble: 0, stomp: 0, headY: 1.2 }),
      K(2, { crouch: 5, lean: 3, clubA: -50, clubHandX: 8, clubHandY: -12, clubHandB: 1, jaw: 1, glow: 0.5, headY: 0.8 }, 'lin'),
      K(4, { crouch: 9, lean: 9, hipX: 2, clubA: 58, clubHandX: 16, clubHandY: 8, clubHandB: 1, jaw: 1, glow: 0, stomp: 1, x: 5, headY: 1.5 }, 'lin'),
      K(6, { crouch: 10, lean: 10, clubA: 64, clubHandX: 17, clubHandY: 10, jaw: 1, stomp: 1, x: 5, headY: 1.6 }, 'lin'),
      K(9, { crouch: 9, lean: 8, clubA: 62, clubHandX: 17, clubHandY: 10, jaw: 0.6, stomp: 0.4, x: 5, headY: 1.3 }),
    ],
  },
  recover: {
    dur: 0.92,
    keys: [
      K(0, { x: 5, lift: 0, crouch: 9, lean: 8, hipX: 2, clubA: 62, clubHandX: 17, clubHandY: 10, clubHandB: 1, offArmX: 4, offArmY: 14, jaw: 0.6, stomp: 0.3, glow: 0, rumble: 0, headY: 1.3, glowBreath: 0 }),
      K(16, { crouch: 10, lean: 9, clubA: 64, clubHandX: 17, clubHandY: 11, jaw: 0.5, stomp: 0, headY: 1.8, glowBreath: 1 }, 'out'),
      K(34, { crouch: 8, lean: 6, clubA: 40, clubHandX: 14, clubHandY: 6, clubHandB: 0.5, jaw: 0.3, headY: 1, offArmX: 4, offArmY: 13, glowBreath: 0 }, 'out'),
      K(46, { x: 3, crouch: 4, lean: 3, hipX: 1, clubA: 10, clubHandX: 11, clubHandY: 0, clubHandB: 0, jaw: 0.15, headY: 0.4, offArmX: 3, offArmY: 15 }),
      K(55, { x: 0, crouch: 1, lean: 0, hipX: 0, clubA: -78, clubHandX: 8, clubHandY: -8, clubHandB: 0, jaw: 0.1, headY: 0, offArmX: 2, offArmY: 16 }),
    ],
  },
  stun: {
    dur: 0.9, fps: 30,
    keys: [
      K(0, { x: 0, lift: 0, crouch: 11, lean: 5, hipX: 0, clubA: 88, clubHandX: 14, clubHandY: 12, clubHandB: 0, offArmX: 2, offArmY: 16, jaw: 0.4, headY: 2.2, stars: 1, clock: 0, rumble: 0, glow: 0, stomp: 0, swirl: 0, fade: 0 }),
      K(10, { clock: 1.6, headY: 2.8, lean: 6, jaw: 0.5, headX: 1 }),
      K(20, { clock: 3.1, headY: 2.1, lean: 4.6, jaw: 0.35, headX: -0.6 }),
      K(27, { clock: 4.6, headY: 2.6, lean: 5.6, jaw: 0.45, headX: 0.8 }),
    ],
  },
  dead: {
    dur: 0.6, fps: 30,
    keys: [
      K(0, { x: -2, lift: -2, crouch: 2, lean: -8, hipX: 0, clubA: -40, clubHandX: 4, clubHandY: -8, clubHandB: 0, offArmX: -6, offArmY: -4, jaw: 1, dissolve: 0, swirl: 0, stars: 0, clock: 0, stomp: 0, headY: 0, headX: 0 }),
      K(5, { x: 0, lift: 0, crouch: 11, lean: 9, clubA: 80, clubHandX: 15, clubHandY: 12, offArmX: 4, offArmY: 14, jaw: 0.6, dissolve: 0.08, swirl: 0.4, headY: 2.5 }, 'in'),
      K(12, { crouch: 12, lean: 11, headY: 3, dissolve: 0.4, swirl: 0.7, jaw: 0.3, clubA: 82 }, 'lin'),
      K(18, { crouch: 13, lean: 12, dissolve: 0.8, swirl: 1, jaw: 0.1 }, 'lin'),
      K(22, { crouch: 13, lean: 12, dissolve: 1, swirl: 1 }, 'lin'),
    ],
  },
};

function drawOni(fb, p, view, pose) {
  const pal = (pose && pose.elite) ? ONI_PAL_E : ONI_PAL, ink = INK;
  const elite = pose && pose.elite;
  const fi = p._fi || 0;
  const ns = view === 1 ? 1 : view === 2 ? -1 : 0;
  const bx = p.x + p.rumble * 0.8, by = p.lift, cy = by + p.crouch * 0.85;
  const lean = p.lean;
  fb.ell(bx * 0.5, 2.4, 24, 5.6, C('#04060d'), 135);
  fb.ell(bx * 0.5, 2.4, 15, 3.4, C('#04060d'), 110);
  if (p.swirl > 0.05) {
    const s = p.swirl;
    fb.arc(bx, 7, 34 * s, 0.2, 2.8, 3.4, pal.iron1, 215);
    fb.arc(bx, 7, 22 * s, 3.3, 5.7, 2.6, pal.gold, 190);
    fb.arc(bx, 7, 40 * s, 0.9, 2.2, 2.0, pal.s2, 170);
  }
  const sx = bx + 6 + lean, sy = -58 + cy; // weapon shoulder
  const ahx = sx + p.clubHandX, ahy = sy + p.clubHandY; // club hand
  const ca = p.clubA * Math.PI / 180, cux = Math.cos(ca), cuy = Math.sin(ca);
  const clubTipX = ahx + cux * 40, clubTipY = ahy + cuy * 40;
  // ---- stomp / club impact fx (ground) ----
  if (p.stomp > 0.05) {
    const imX = clubTipX, imY = 0.5;
    const s = p.stomp;
    fb.ell(imX, imY + 1, 22 * s, 5.5 * s, pal.gold, 90);
    fb.ell(imX, imY + 1, 12 * s, 3.0 * s, pal.goldHi, 140);
    // cracks
    for (let i = 0; i < 5; i++) {
      const a = -0.4 + i * 0.42, len = (14 + (i % 2) * 8) * s;
      fb.line(imX, imY, imX + Math.cos(a) * len, imY + Math.sin(a) * len * 0.32, pal.iron0);
    }
    // dust puffs
    for (let i = 0; i < 4; i++) {
      const px = imX + (i - 1.5) * 9 * s, py = -3 - (i % 2) * 3 * s;
      fb.ellO(px, py, (3.6 + (i % 2)) * s, (2.8 + (i % 2) * 0.6) * s, pal.dust, ink);
      fb.ell(px - 1, py - 1, 1.6 * s, 1.0 * s, P.white, 200);
    }
  }
  if (ns === 0) {
    // ================= SIDE VIEW =================
    const offBack = p.clubHandB <= 0.3;
    const shBX = bx - 3 + lean, shBY = -57 + cy;
    const bhx = shBX + p.offArmX, bhy = shBY + p.offArmY;
    // off arm behind
    if (offBack) oniArm(fb, shBX, shBY, bhx, bhy, pal, ink, true, 1.0);
    // legs
    oniLeg(fb, bx - 5, -34 + cy, bx - 11 - p.legB * 3, by, false, pal, ink, -Math.max(0, p.legB));
    oniLeg(fb, bx + 4, -33 + cy, bx + 10 + p.legA * 3, by, true, pal, ink, -Math.max(0, -p.legA));
    // tiger pelt at back (sways with pelt)
    {
      const sw = p.pelt;
      const pelt = [bx - 10, -38 + cy, bx - 16 - sw, -30 + cy, bx - 22 - sw * 2.2, -19 + cy, bx - 18 - sw * 2.0, -13 + cy, bx - 13 - sw * 1.2, -16 + cy, bx - 12 - sw * 0.6, -10 + cy, bx - 7, -17 + cy, bx - 5, -32 + cy];
      fb.polyO(pelt, pal.pelt1, ink);
      fb.poly([bx - 10, -37 + cy, bx - 14 - sw, -29 + cy, bx - 12 - sw * 0.8, -22 + cy, bx - 7, -24 + cy, bx - 6, -32 + cy], pal.pelt0);
      for (let i = 0; i < 3; i++) { const sx2 = bx - 17 - sw * (1 + i * 0.4), sy2 = -28 + cy + i * 4.4; fb.thick(sx2, sy2, sx2 + 4.2, sy2 - 1.4, 1.7, 1.2, pal.stripe); }
      fb.thick(bx - 18 - sw * 2.0, -14 + cy, bx - 14 - sw * 1.2, -15.6 + cy, 1.3, 1.0, pal.pelt2);
    }
    // torso (leans with p.lean)
    const T = (dx, dy) => [bx + dx + (dx > -6 ? lean : lean * 0.35), dy + cy];
    const torso = [...T(-10, -34), ...T(-12, -48), ...T(-9, -60), ...T(-2, -67), ...T(7, -65), ...T(14, -56), ...T(17, -44), ...T(15, -35), ...T(9, -30), ...T(0, -31)];
    fb.polyO(torso, pal.s2, ink);
    // back shade
    fb.poly([...T(-10, -34), ...T(-12, -48), ...T(-9, -60), ...T(-2, -67), ...T(0, -62), ...T(-4, -52), ...T(-2, -42), ...T(-2, -33), ...T(0, -31)], pal.s0);
    fb.poly([...T(-12, -48), ...T(-9, -60), ...T(-2, -67), ...T(-1, -63), ...T(-5, -56), ...T(-6, -46)], pal.s1);
    // chest highlight
    fb.poly([...T(7, -65), ...T(14, -56), ...T(16, -48), ...T(12, -52), ...T(8, -60), ...T(3, -64)], pal.s3);
    fb.thick(...T(6, -63), ...T(12, -55), 1.8, 2.0, pal.sHi);
    // belly
    fb.ell(...T(10.5, -42), 7.2, 8.2, pal.belly1);
    fb.ell(...T(12.5, -45), 4.4, 5.0, pal.bellyHi);
    fb.ell(...T(8, -38), 4.2, 3.6, pal.belly0, 200);
    // abs lines
    fb.thick(...T(5.6, -41), ...T(9, -41.4), 1.2, 1.2, pal.s0, 190);
    fb.thick(...T(10.6, -45), ...T(11.0, -37), 1.2, 1.2, pal.s0, 160);
    // navy waist wrap + gold belt
    const wrap = [...T(-10, -35), ...T(15, -36), ...T(16, -30), ...T(9, -25), ...T(1, -24), ...T(-7, -27), ...T(-11, -30)];
    fb.polyO(wrap, pal.cloth1, ink);
    fb.poly([...T(-8, -33), ...T(14, -34), ...T(14.6, -31), ...T(-8.6, -30)], pal.cloth2);
    fb.poly([...T(2, -29), ...T(12, -31), ...T(13.6, -24), ...T(4, -22)], pal.cloth0);
    fb.thick(...T(-9.6, -34.4), ...T(15, -35.4), 2.8, 2.8, pal.gold);
    fb.thick(...T(-9, -35.2), ...T(14, -36.2), 1.0, 1.0, pal.goldHi);
    // front flap
    const flap = [...T(3, -32), ...T(12, -33), ...T(15, -20), ...T(11.6, -17), ...T(8, -21), ...T(4.4, -18), ...T(2.4, -25)];
    fb.polyO(flap, pal.cloth1, ink);
    fb.poly([...T(4.6, -30), ...T(8.2, -30.6), ...T(9.4, -20.6), ...T(6.4, -21.4)], pal.cloth2);
    fb.thick(...T(3.6, -21.6), ...T(14.4, -23.4), 1.8, 1.8, pal.gold);
    // bead necklace
    for (let i = 0; i < 5; i++) {
      const t = i / 4; const nx = bx + lean + 3 + t * 10.5, ny = -61 + cy + Math.sin(t * Math.PI) * 6.4;
      fb.diskO(nx, ny, 2.4, i % 2 ? pal.gold : pal.s1, ink);
      fb.disk(nx - 0.7, ny - 0.8, 0.9, i % 2 ? pal.goldHi : pal.sHi);
    }
    // head
    const hx = bx + 13 + lean + p.headX, hy = -66 + cy + p.headY;
    oniHead(fb, p, hx, hy, pal, ink, elite, 0, fi);
    // off arm in front (two-handing the club) with smaller iron pauldron
    if (!offBack) { oniArm(fb, shBX, shBY, bhx, bhy, pal, ink, false, 1.0); oniPauldron(fb, shBX - 3, shBY - 2, pal, ink, elite); }
    // weapon arm + pauldron
    oniArm(fb, sx, sy, ahx, ahy, pal, ink, false, 1.12);
    oniPauldron(fb, sx - 1, sy - 2, pal, ink, elite);
    // club
    oniClub(fb, ahx, ahy, ca, pal, ink, elite);
    // gripping hand over club
    fb.diskO(ahx, ahy, 4.8, pal.s2, ink);
    fb.disk(ahx - 1.2, ahy - 1.3, 1.9, pal.s3);
    if (!offBack) { fb.diskO(bhx, bhy, 4.4, pal.s2, ink); fb.disk(bhx - 1.0, bhy - 1.2, 1.6, pal.s3); }
  } else if (ns === 1) {
    // ================= FRONT VIEW =================
    // legs
    fb.limbO(bx - 8, -30 + cy, bx - 10, -8 + by, 12, 9, pal.s1, ink);
    fb.limbO(bx - 10, -8 + by, bx - 11, -4 + by, 9, 8, pal.s2, ink);
    fb.ellO(bx - 11, -2.4 + by, 7, 3.2, pal.s2, ink);
    fb.thick(bx - 16.6, -1.6 + by, bx - 13.4, -0.6 + by, 2.2, 1.2, pal.tooth);
    fb.thick(bx - 11.4, -1.2 + by, bx - 8.6, -0.8 + by, 2.2, 1.2, pal.tooth);
    fb.limbO(bx + 8, -30 + cy, bx + 10, -8 + by, 12, 9, pal.s1, ink);
    fb.limbO(bx + 10, -8 + by, bx + 11, -4 + by, 9, 8, pal.s2, ink);
    fb.ellO(bx + 11, -2.4 + by, 7, 3.2, pal.s2, ink);
    fb.thick(bx + 8.6, -1.2 + by, bx + 11.4, -0.8 + by, 2.2, 1.2, pal.tooth);
    fb.thick(bx + 13.4, -0.6 + by, bx + 16.6, -1.6 + by, 2.2, 1.2, pal.tooth);
    // torso
    const T = (dx, dy) => [bx + dx + (dx > 0 ? lean : lean), dy + cy];
    const torso = [...T(-15, -36), ...T(-17, -52), ...T(-12, -62), ...T(-3, -68), ...T(3, -68), ...T(12, -62), ...T(17, -52), ...T(15, -36), ...T(8, -29), ...T(-8, -29)];
    fb.polyO(torso, pal.s2, ink);
    fb.poly([...T(-15, -36), ...T(-17, -52), ...T(-12, -62), ...T(-3, -68), ...T(-6, -58), ...T(-9, -46), ...T(-8, -34)], pal.s0);
    fb.poly([...T(3, -68), ...T(12, -62), ...T(16, -52), ...T(11, -56), ...T(6, -62)], pal.s3);
    // belly
    fb.ell(...T(0, -43), 9.6, 10.6, pal.belly1);
    fb.ell(...T(1, -46), 5.6, 6.4, pal.bellyHi);
    fb.ell(...T(-2, -37), 5.4, 4.4, pal.belly0, 200);
    fb.thick(...T(-3, -42), ...T(3, -42), 1.3, 1.3, pal.s0, 180);
    fb.thick(...T(0, -47), ...T(0, -37), 1.3, 1.3, pal.s0, 150);
    // wrap + flap + belt
    fb.polyO([...T(-16, -34), ...T(16, -34), ...T(15, -24), ...T(6, -20), ...T(0, -24), ...T(-6, -20), ...T(-15, -24)], pal.cloth1, ink);
    fb.poly([...T(-14, -32), ...T(14, -32), ...T(13, -28), ...T(-13, -28)], pal.cloth2);
    fb.poly([...T(-5, -26), ...T(5, -26), ...T(6, -14), ...T(0, -18), ...T(-6, -14)], pal.cloth0);
    fb.thick(...T(-15, -33.4), ...T(15, -33.4), 3.0, 3.0, pal.gold);
    fb.thick(...T(-14, -34.2), ...T(14, -34.2), 1.1, 1.1, pal.goldHi);
    fb.diskO(...T(0, -33.2), 3.0, pal.goldHi, ink);
    // pelt sides
    fb.polyO([...T(-15, -32), ...T(-22, -22), ...T(-20, -12), ...T(-16, -17), ...T(-14, -11), ...T(-11, -22)], pal.pelt1, ink);
    fb.thick(...T(-18, -24), ...T(-15.4, -23), 1.6, 1.6, pal.stripe); fb.thick(...T(-19, -18), ...T(-16, -17.4), 1.5, 1.5, pal.stripe);
    fb.polyO([...T(15, -32), ...T(22, -22), ...T(20, -12), ...T(16, -17), ...T(14, -11), ...T(11, -22)], pal.pelt1, ink);
    fb.thick(...T(18, -24), ...T(15.4, -23), 1.6, 1.6, pal.stripe); fb.thick(...T(19, -18), ...T(16, -17.4), 1.5, 1.5, pal.stripe);
    // necklace
    for (let i = 0; i < 7; i++) { const t = i / 6; const nx = bx + (t - 0.5) * 22, ny = -62 + cy + Math.sin(t * Math.PI) * 7.0; fb.diskO(nx, ny, 2.6, i % 2 ? pal.gold : pal.s1, ink); fb.disk(nx - 0.7, ny - 0.8, 0.9, i % 2 ? pal.goldHi : pal.sHi); }
    // head (front)
    const hx = bx + p.headX, hy = -68 + cy + p.headY;
    oniHeadFront(fb, p, hx, hy, pal, ink, elite, fi);
    // arms: off arm left, club arm right
    const shLX = bx - 15 + lean, shLY = -58 + cy, shRX = bx + 15 + lean, shRY = -58 + cy;
    const bhx = shLX + p.offArmX - 2, bhy = shLY + p.offArmY;
    oniArm(fb, shLX, shLY, bhx, bhy, pal, ink, true, 1.0);
    const ahx = shRX + p.clubHandX, ahy = shRY + p.clubHandY;
    // club held: in front view draw club vertically-ish behind hand using clubA screen angle
    oniArm(fb, shRX, shRY, ahx, ahy, pal, ink, false, 1.12);
    oniPauldron(fb, shRX, shRY - 2, pal, ink, elite);
    oniClub(fb, ahx, ahy, (p.clubHandY < -10 ? -86 : p.clubHandY > 5 ? 90 : -60) * Math.PI / 180, pal, ink, elite);
    fb.diskO(ahx, ahy, 4.8, pal.s2, ink); fb.disk(ahx - 1.2, ahy - 1.3, 1.9, pal.s3);
    fb.diskO(bhx, bhy, 4.6, pal.s1, ink); fb.disk(bhx - 1.0, bhy - 1.1, 1.6, pal.s2);
  } else {
    // ================= BACK VIEW =================
    fb.limbO(bx - 8, -30 + cy, bx - 10, -8 + by, 12, 9, pal.s0, ink);
    fb.limbO(bx - 10, -8 + by, bx - 11, -4 + by, 9, 8, pal.s1, ink);
    fb.ellO(bx - 11, -2.4 + by, 7, 3.2, pal.s1, ink);
    fb.limbO(bx + 8, -30 + cy, bx + 10, -8 + by, 12, 9, pal.s0, ink);
    fb.limbO(bx + 10, -8 + by, bx + 11, -4 + by, 9, 8, pal.s1, ink);
    fb.ellO(bx + 11, -2.4 + by, 7, 3.2, pal.s1, ink);
    // back torso
    const T = (dx, dy) => [bx + dx + lean, dy + cy];
    const torso = [...T(-16, -36), ...T(-18, -52), ...T(-13, -63), ...T(-4, -69), ...T(5, -69), ...T(13, -63), ...T(18, -52), ...T(16, -36), ...T(8, -29), ...T(-8, -29)];
    fb.polyO(torso, pal.s0, ink);
    fb.poly([...T(-8, -67), ...T(2, -69), ...T(8, -62), ...T(4, -50), ...T(-2, -40), ...T(-8, -46), ...T(-9, -58)], pal.s1);
    fb.poly([...T(-11, -60), ...T(-4, -67), ...T(2, -60), ...T(0, -48), ...T(-5, -54)], pal.s2, 220);
    // spine line + scars
    fb.thick(...T(2, -62), ...T(1, -36), 1.6, 1.6, pal.s0);
    fb.thick(...T(-4, -52), ...T(4, -48), 1.4, 1.4, pal.sHi, 200);
    fb.thick(...T(-3, -42), ...T(4, -39), 1.3, 1.3, pal.sHi, 160);
    // wrap back
    fb.polyO([...T(-16, -34), ...T(16, -34), ...T(15, -24), ...T(6, -20), ...T(0, -24), ...T(-6, -20), ...T(-15, -24)], pal.cloth0, ink);
    fb.poly([...T(-13, -31), ...T(13, -31), ...T(12, -27), ...T(-12, -27)], pal.cloth1);
    fb.thick(...T(-15, -33.4), ...T(15, -33.4), 3.0, 3.0, pal.gold);
    fb.thick(...T(-14, -34.2), ...T(14, -34.2), 1.1, 1.1, pal.goldHi);
    // pelt at centre-right
    const sw = p.pelt;
    const pelt = [...T(2, -33), ...T(12, -32), ...T(16 - sw, -20), ...T(12 - sw, -11), ...T(8 - sw, -16), ...T(5 - sw, -10), ...T(2, -19)];
    fb.polyO(pelt, pal.pelt1, ink);
    fb.poly([...T(2, -32), ...T(6, -31.6), ...T(7 - sw, -16), ...T(4 - sw, -18), ...T(2, -22)], pal.pelt0);
    fb.thick(...T(8.4, -27), ...T(11.4, -28), 1.7, 1.7, pal.stripe);
    fb.thick(...T(9.4, -21), ...T(12.4, -22), 1.6, 1.6, pal.stripe);
    for (let i = 0; i < 7; i++) { const t = i / 6; const nx = bx + (t - 0.5) * 22, ny = -63 + cy + Math.sin(t * Math.PI) * 5.5; fb.diskO(nx, ny, 2.6, i % 2 ? pal.gold : pal.s1, ink); }
    // head from behind: mane + horns
    const hx = bx + p.headX, hy = -68 + cy + p.headY;
    fb.polyO([hx - 7, hy - 3, hx - 12, hy - 7, hx - 8.6, hy - 1, hx - 12.6, hy + 3, hx - 7.2, hy + 3.6, hx - 6, hy + 8.4, hx - 2, hy + 5, hx + 2, hy + 8.8, hx + 4.6, hy + 5, hx + 8.6, hy + 7.6, hx + 8, hy + 2.4, hx + 12, hy - 0.6, hx + 8.4, hy - 3.6, hx + 7, hy - 7, hx + 2, hy - 4.6, hx - 2, hy - 7.4], pal.mane1, ink);
    fb.poly([hx - 4, hy - 1, hx + 2, hy - 4, hx + 6, hy + 0.4, hx + 3, hy + 4.4, hx - 2, hy + 3], pal.mane2);
    fb.poly([hx - 3.4, hy - 1.4, hx - 6, hy + 2, hx - 3, hy + 2.6, hx - 4.6, hy + 6, hx - 1.4, hy + 4.2], pal.mane0);
    oniHorns(fb, hx, hy, pal, ink, elite, 0);
    // arms
    const shLX = bx - 15 + lean, shLY = -58 + cy, shRX = bx + 15 + lean, shRY = -58 + cy;
    oniArm(fb, shLX, shLY, shLX + p.offArmX - 1, shLY + p.offArmY, pal, ink, true, 1.0);
    oniArm(fb, shRX, shRY, shRX + p.clubHandX, shRY + p.clubHandY, pal, ink, false, 1.12);
    oniPauldron(fb, shRX, shRY - 2, pal, ink, elite);
    const ahx = shRX + p.clubHandX, ahy = shRY + p.clubHandY;
    oniClub(fb, ahx, ahy, (p.clubHandY < -10 ? -92 : p.clubHandY > 5 ? 84 : -30) * Math.PI / 180, pal, ink, elite);
    fb.diskO(ahx, ahy, 4.8, pal.s2, ink); fb.disk(ahx - 1.2, ahy - 1.3, 1.8, pal.s3);
    fb.diskO(shLX + p.offArmX - 1, shLY + p.offArmY, 4.6, pal.s1, ink);
  }
  // charge glow motes around club head
  if (p.glow > 0.05) {
    const g = p.glow;
    for (let i = 0; i < 6; i++) {
      const a = fi * 0.4 + i * 1.047, rr = 10 + g * 6 + (i % 2) * 3;
      const px = clubTipX + Math.cos(a) * rr, py = clubTipY + Math.sin(a) * rr * 0.7;
      fb.disk(px, py, 1.4 + g * 1.2, i % 2 ? pal.gold : pal.s3, 235);
      fb.disk(px, py, 2.6 + g * 2.0, pal.gold, 45);
    }
    fb.glint(clubTipX, clubTipY - 4, 3 + g * 3, pal.goldHi, pal.s3);
  }
  if (p.stars > 0.5) ykStars(fb, bx + lean + p.headX, -86 + cy + p.headY, 4, p.clock, pal.gold, P.white);
  fb.polish({ cool: '#b8d4ff', warm: '#ffc06a', ink: '#1a0e22', coolK: 0.48, warmK: 0.32 });
  if (p.dissolve > 0) {
    fb.erode(p.dissolve, 53);
    for (let i = 0; i < 12; i++) {
      const a = i * 0.56 + 0.2, rad = 12 + p.dissolve * 24 + (i % 3) * 4;
      const px = bx + Math.cos(a) * rad, py = -36 + cy + Math.sin(a) * rad * 0.8 - p.dissolve * 10;
      fb.disk(px, py, i % 3 ? 1.8 : 2.6, i % 3 ? pal.s3 : pal.gold, 230);
      if (i % 2) fb.ell(px - 1, py - 1, 1.2, 0.8, '#6a2a2a', 210);
      if (i % 4 === 0) fb.poly([px - 3, py, px + 3, py - 1.6, px + 2, py + 1.8], pal.cloth2, 220);
    }
  }
}

function oniLeg(fb, hx, hy, fx, by, front, pal, ink, lift) {
  const gy = -3.4 + by + lift;
  const kx = (hx + fx) / 2 + (front ? 2 : 0.4), ky = (hy + gy) / 2;
  // thick crimson thigh
  fb.limbO(hx, hy, kx, ky, 12.5, 10.2, front ? pal.s2 : pal.s1, ink);
  fb.thick(hx - 2.4, hy + 2, kx - 2.8, ky - 2.2, 2.2, 2.0, front ? pal.s3 : pal.s2, 215);
  // iron greave over the shin
  fb.limbO(kx, ky, fx, gy - 0.4, 9.8, 8.6, front ? pal.iron1 : pal.iron0, ink);
  fb.thick(kx + 0.6, ky + 1.2, fx - 0.2, gy - 3.2, 2.6, 2.2, front ? pal.iron2 : pal.iron1, 235);
  fb.thick(kx + 1.8, ky + 0.8, fx + 0.8, gy - 3.6, 1.1, 0.9, front ? pal.iron3 : pal.iron2, 230);
  // gold shin bands
  fb.thick(kx - 4.2, ky + 2.4, kx + 4.8, ky + 2.0, 2.0, 2.0, pal.gold, 235);
  fb.thick(fx - 4.2, gy - 5.6, fx + 4.4, gy - 5.8, 2.0, 2.0, pal.gold, 235);
  fb.thick(kx - 3.6, ky + 1.6, kx + 2.6, ky + 1.3, 0.8, 0.8, pal.goldHi, 225);
  // knee guard with spike
  fb.diskO(kx, ky - 0.4, 3.6, front ? pal.iron2 : pal.iron1, ink);
  fb.disk(kx - 1.0, ky - 1.3, 1.2, front ? pal.iron3 : pal.iron2, 235);
  fb.polyO([kx + 1.6, ky - 2.2, kx + 7.8, ky - 4.6, kx + 3.2, ky + 0.2], pal.horn1, ink);
  fb.line(kx + 2.4, ky - 2.0, kx + 6.2, ky - 3.6, pal.horn2, 225);
  // big clawed foot
  fb.ellO(fx + 2, gy + 1.6, 7.6, 3.5, front ? pal.s2 : pal.s1, ink);
  fb.ell(fx, gy + 0.6, 4.8, 1.6, front ? pal.s3 : pal.s2, 225);
  fb.thick(fx - 5.2, gy + 2.8, fx + 7.4, gy + 2.8, 1.4, 1.4, pal.iron0, 230);
  // toe claws (ivory, shaded)
  fb.polyO([fx + 6.8, gy + 2.4, fx + 11.2, gy + 3.8, fx + 7.4, gy + 0.2], pal.tooth, ink);
  fb.polyO([fx + 2.4, gy + 3.6, fx + 6.2, gy + 4.8, fx + 3.4, gy + 1.6], pal.tooth, ink);
  fb.line(fx + 8.0, gy + 1.6, fx + 9.6, gy + 2.6, pal.tooth0 || pal.horn0, 220);
}

function oniArm(fb, sx, sy, hx, hy, pal, ink, back, scale) {
  const dx = hx - sx, dy = hy - sy, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
  const ex = sx + dx * 0.5 - nx * 2.2 + 0, ey = sy + dy * 0.5 + 3.2;
  const w1 = 11.5 * scale, w2 = 10.5 * scale, w3 = 11.2 * scale;
  fb.limbO(sx, sy, ex, ey, w1, w2, back ? pal.s1 : pal.s2, ink);
  fb.limbO(ex, ey, hx, hy, w2, w3, back ? pal.s1 : pal.s2, ink);
  // rim highlight
  fb.thick(sx - nx * 2.4, sy - ny * 2.4, ex - nx * 2.2, ey - ny * 2.2, 1.8, 1.8, back ? pal.s2 : pal.s3, 210);
  fb.thick(ex - nx * 2.2, ey - ny * 2.2, hx - nx * 2.6, hy - ny * 2.6, 1.7, 1.8, back ? pal.s2 : pal.s3, 210);
  // iron bracer on forearm
  const bx0 = ex + (hx - ex) * 0.3, by0 = ey + (hy - ey) * 0.3, bx1 = ex + (hx - ex) * 0.84, by1 = ey + (hy - ey) * 0.84;
  fb.thick(bx0, by0, bx1, by1, w3 * 0.96, w3 * 0.92, back ? pal.bracer0 : pal.bracer1, 255);
  fb.thick(bx0 - nx * 2.2, by0 - ny * 2.2, bx1 - nx * 2.2, by1 - ny * 2.2, 2.2, 2.2, pal.bracer2, 220);
  for (let i = 0; i < 3; i++) { const t = 0.32 + i * 0.22; fb.diskO(ex + (hx - ex) * t - nx * 1.6, ey + (hy - ey) * t - ny * 1.6, 1.5, back ? pal.gold : pal.goldHi, ink); }
  // elbow spike
  if (!back) fb.polyO([ex + nx * 3.6, ey + ny * 3.6, ex + nx * 8.4 - ux * 1.4, ey + ny * 8.4 - uy * 1.4, ex + nx * 2.6 + ux * 2.6, ey + ny * 2.6 + uy * 2.6], pal.horn1, ink);
}

function oniPauldron(fb, x, y, pal, ink, elite) {
  // layered spiked iron shoulder guard: lower lame, upper dome, gold rim, horn spikes
  // lower lame
  fb.polyO([x - 8.4, y + 3.2, x + 10.4, y + 4.0, x + 10.0, y + 8.2, x + 2.0, y + 8.8, x - 7.4, y + 7.4], elite ? pal.gold : pal.iron1, ink);
  fb.poly([x - 6.4, y + 4.2, x + 8.8, y + 4.8, x + 8.4, y + 6.2, x - 5.6, y + 5.8], elite ? pal.goldHi : pal.iron2);
  // upper dome
  const pts = [x - 9.2, y + 3.0, x - 7.4, y - 5.4, x - 1.2, y - 10.6, x + 7.4, y - 9.6, x + 12.2, y - 2.4, x + 10.8, y + 4.0, x + 1.0, y + 4.8];
  fb.polyO(pts, elite ? pal.gold : pal.iron1, ink);
  // lit bevel
  fb.poly([x - 6.4, y - 4.6, x - 1.2, y - 9.2, x + 6.8, y - 8.4, x + 10.0, y - 3.2, x + 4.4, y - 5.2, x - 2.2, y - 4.2, x - 4.6, y - 1.2], elite ? pal.goldHi : pal.iron2);
  fb.thick(x - 4.6, y - 5.2, x + 5.6, y - 7.2, 1.4, 1.3, elite ? P.white : pal.iron3, 235);
  fb.thick(x + 6.0, y - 6.8, x + 9.4, y - 2.6, 1.1, 1.0, elite ? pal.goldHi : pal.iron3, 210);
  // dark underside lip + gold rim
  fb.thick(x - 8.2, y + 3.4, x + 10.2, y + 4.2, 1.7, 1.7, elite ? pal.goldHi : pal.gold);
  fb.thick(x - 7.0, y + 2.2, x + 8.6, y + 2.8, 0.9, 0.9, elite ? pal.gold : pal.goldHi, 215);
  // rivets
  for (const rx of [-5.4, 0.2, 5.6]) { fb.diskO(x + rx, y + 1.4, 1.25, pal.gold, ink); fb.disk(x + rx - 0.4, y + 1.0, 0.5, pal.goldHi); }
  // horn spikes (ivory, dark bases)
  fb.polyO([x - 1.2, y - 10.6, x + 3.6, y - 17.4, x + 5.4, y - 8.6], pal.horn1, ink);
  fb.poly([x + 0.2, y - 11.4, x + 3.4, y - 15.8, x + 3.8, y - 10.4], pal.horn2);
  fb.polyO([x - 7.4, y - 5.4, x - 10.6, y - 12.4, x - 3.6, y - 8.8], pal.horn1, ink);
  fb.poly([x - 7.4, y - 6.6, x - 9.4, y - 10.8, x - 5.2, y - 8.6], pal.horn2);
  // centre medallion
  fb.diskO(x + 3.2, y - 1.6, 2.2, pal.gold, ink); fb.disk(x + 2.5, y - 2.3, 0.9, pal.goldHi);
}

function oniClub(fb, hx, hy, a, pal, ink, elite) {
  const ux = Math.cos(a), uy = Math.sin(a), nx = -uy, ny = ux;
  const pt = (t, o) => [hx + ux * t + nx * o, hy + uy * t + ny * o];
  const quad = (t0, t1, w0, w1) => [...pt(t0, -w0), ...pt(t1, -w1), ...pt(t1, w1), ...pt(t0, w0)];
  // grip (wrapped, slightly curved)
  fb.polyO(quad(-8, 7, 2.4, 2.8), pal.iron1, ink);
  fb.polyO(quad(-6.6, 5.6, 2.9, 3.2), pal.s1, ink);
  for (let i = 0; i < 3; i++) { const p0 = pt(-5 + i * 3.6, -2.6), p1 = pt(-3.4 + i * 3.6, 2.6); fb.thick(p0[0], p0[1], p1[0], p1[1], 1.4, 1.4, pal.gold, 235); }
  // shaft
  fb.polyO(quad(6, 25, 3.4, 4.8), pal.iron1, ink);
  // head (thick octagonal)
  const headPts = [...pt(24, -4.8), ...pt(30, -5.6), ...pt(37, -5.4), ...pt(41, -3.0), ...pt(41, 3.0), ...pt(37, 5.4), ...pt(30, 5.6), ...pt(24, 4.8)];
  fb.polyO(headPts, pal.iron1, ink);
  // highlight along upper edge
  fb.thick(...pt(10, -2.2), ...pt(24, -3.6), 1.8, 2.0, pal.iron2);
  fb.thick(...pt(26, -3.6), ...pt(38, -3.4), 2.2, 1.6, pal.iron3);
  fb.thick(...pt(28, -4.2), ...pt(35, -4.0), 1.0, 0.9, pal.ironHi);
  // dark lower edge
  fb.thick(...pt(27, 4.0), ...pt(39, 3.6), 1.6, 1.4, pal.iron0);
  // gold rings
  fb.thick(...pt(7, -3.2), ...pt(7, 3.2), 2.2, 2.2, pal.gold);
  fb.thick(...pt(23, -4.8), ...pt(23, 4.8), 2.4, 2.4, pal.gold);
  fb.thick(...pt(22, -4.2), ...pt(22, 4.2), 1.0, 1.0, pal.goldHi);
  // studs (diamond spikes) rows
  for (let row = 0; row < 3; row++) {
    const t = 28 + row * 4.6;
    for (const s of [-1, 1]) {
      const c = pt(t, s * 4.4);
      const d = [...pt(t, s * 8.6), ...pt(t + 2.4, s * 4.4), ...pt(t, s * 0.8), ...pt(t - 2.4, s * 4.4)];
      fb.polyO(d, elite ? pal.goldHi : pal.gold, ink);
      const cc = pt(t - 0.4, s * 4.2);
      fb.disk(cc[0], cc[1], 0.9, pal.goldHi);
    }
  }
  // pommel ring
  const pm = pt(-8.4, 0);
  fb.diskO(pm[0], pm[1], 2.6, pal.gold, ink); fb.disk(pm[0] - 0.6, pm[1] - 0.6, 1.0, pal.goldHi);
}

function oniHorns(fb, hx, hy, pal, ink, elite, mode) {
  if (mode === 1) {
    // front view: two symmetric horns (this helper draws the right horn; caller mirrors)
    fb.polyO([hx + 3.4, hy - 5, hx + 8.4, hy - 11.4, hx + 12.4, hy - 17.4, hx + 11.6, hy - 11.4, hx + 9.2, hy - 5.2, hx + 6.4, hy - 3.6], pal.horn1, ink);
    fb.poly([hx + 5.4, hy - 5.2, hx + 9.4, hy - 11.8, hx + 11.4, hy - 15.0, hx + 8.6, hy - 8.4], pal.horn2);
    fb.thick(hx + 5.4, hy - 6.2, hx + 7.6, hy - 9.0, 1.2, 1.2, pal.horn0, 220);
    if (elite) { fb.thick(hx + 6.0, hy - 7.2, hx + 8.2, hy - 8.6, 0.0, 0.0, pal.gold); fb.thick(hx + 5.6, hy - 6.8, hx + 8.4, hy - 8.8, 1.8, 1.8, pal.gold); }
    return;
  }
  // far horn (smaller, behind)
  fb.polyO([hx + 3.2, hy - 4.6, hx + 8.8, hy - 10.4, hx + 13.4, hy - 16.0, hx + 12.4, hy - 10.4, hx + 9.2, hy - 4.8, hx + 5.4, hy - 2.0], pal.horn0, ink);
  fb.thick(hx + 5.0, hy - 4.6, hx + 9.6, hy - 9.4, 1.6, 1.2, pal.horn1, 210);
  // near horn (big, curving up-forward)
  const nh = [hx - 3.2, hy - 4.4, hx - 3.0, hy - 10.4, hx + 0.6, hy - 17.4, hx + 7.4, hy - 22.4, hx + 4.0, hy - 15.4, hx + 4.2, hy - 8.6, hx + 2.4, hy - 3.6];
  fb.polyO(nh, pal.horn1, ink);
  fb.poly([hx - 1.8, hy - 5.6, hx - 1.2, hy - 11.4, hx + 1.8, hy - 16.8, hx + 5.2, hy - 19.8, hx + 2.8, hy - 14.0, hx + 2.2, hy - 8.0], pal.horn2);
  fb.thick(hx - 2.2, hy - 7.4, hx + 3.4, hy - 7.0, 1.3, 1.3, pal.horn0, 200);
  fb.thick(hx - 1.8, hy - 11.0, hx + 3.4, hy - 11.2, 1.2, 1.2, pal.horn0, 190);
  fb.thick(hx + 0.4, hy - 14.6, hx + 4.0, hy - 15.4, 1.1, 1.1, pal.horn0, 180);
  if (elite) {
    fb.thick(hx - 3.4, hy - 6.4, hx + 4.0, hy - 5.6, 2.6, 2.6, pal.gold);
    fb.thick(hx - 3.2, hy - 6.6, hx + 3.8, hy - 5.8, 1.0, 1.0, pal.goldHi);
    fb.diskO(hx + 8.4, hy - 21.8, 1.6, pal.goldHi, ink);
  }
}

function oniHead(fb, p, hx, hy, pal, ink, elite, mode, fi) {
  // mane (behind)
  fb.polyO([hx - 3, hy - 6, hx - 11, hy - 10, hx - 8, hy - 4, hx - 13, hy - 1, hx - 8, hy + 1.6, hx - 11.6, hy + 6.4, hx - 5.6, hy + 5, hx - 5.6, hy + 9.4, hx - 0.6, hy + 6.6], pal.mane1, ink);
  fb.poly([hx - 5, hy - 6, hx - 9.4, hy - 8.4, hx - 7.2, hy - 3.6, hx - 9, hy - 0.6, hx - 5, hy - 1.2], pal.mane2);
  fb.poly([hx - 6.6, hy + 2.2, hx - 9.8, hy + 4.2, hx - 5.8, hy + 4.6], pal.mane0);
  // topknot (dark hair bound with gold ring, sweeping back)
  {
    const kx = hx - 6.4, ky = hy - 7.6, sw = Math.sin(fi * 0.3) * 0.8;
    fb.polyO([kx + 1.4, ky + 1.2, kx - 2.6, ky - 2.2, kx - 8.2 + sw, ky - 3.0, kx - 10.6 + sw, ky - 6.8, kx - 7.2 + sw, ky - 5.0, kx - 8.0 + sw, ky - 1.2, kx - 3.0, ky + 2.2], pal.iron0, ink);
    fb.poly([kx - 2.6, ky - 1.0, kx - 7.2 + sw, ky - 2.0, kx - 9.2 + sw, ky - 4.8, kx - 6.4 + sw, ky - 3.2, kx - 4.0, ky - 1.8], pal.iron2, 225);
    fb.thick(kx - 0.2, ky - 1.4, kx + 2.2, ky + 1.6, 2.6, 2.6, pal.gold);
    fb.line(kx + 0.2, ky - 1.0, kx + 1.6, ky + 0.6, pal.goldHi, 230);
  }
  // horns
  oniHorns(fb, hx, hy, pal, ink, elite, 0);
  // ear
  fb.polyO([hx - 5.6, hy - 1.2, hx - 10.2, hy - 3.4, hx - 6.8, hy + 2.6], pal.s1, ink);
  fb.diskO(hx - 7.6, hy + 3.8, 1.8, pal.gold, ink); fb.disk(hx - 8.1, hy + 3.3, 0.6, pal.goldHi);
  // skull
  fb.ellO(hx, hy, 8.8, 8.4, pal.s2, ink);
  fb.ell(hx - 2.4, hy + 3.6, 5.6, 3.8, pal.s0);
  fb.ell(hx + 2.4, hy - 3.2, 4.6, 3.0, pal.s3);
  fb.thick(hx - 2.6, hy - 4.8, hx + 3.4, hy - 4.4, 1.5, 1.6, pal.sHi);
  // jaw
  const j = p.jaw;
  if (j > 0.12) {
    const jy = hy + 5.2 + j * 3.2;
    fb.polyO([hx - 1.6, hy + 3.4, hx + 8.6, hy + 2.8, hx + 9.6, jy + 1.6, hx + 4.4, jy + 3.4, hx - 1.4, jy + 1.4], pal.s1, ink);
    // mouth interior
    fb.poly([hx + 0.4, hy + 3.2, hx + 8.4, hy + 2.8, hx + 8.8, jy + 1.0, hx + 4.2, jy + 2.2, hx + 0.4, jy + 0.6], pal.mouth);
    if (j > 0.35) fb.poly([hx + 2.4, hy + 3.8, hx + 6.8, hy + 3.6, hx + 6.2, jy + 0.6, hx + 3.6, jy + 0.8], pal.tongue);
    // teeth: upper
    for (let i = 0; i < 3; i++) { const tx = hx + 3.4 + i * 2.0; fb.polyO([tx - 1.0, hy + 3.0, tx + 1.0, hy + 3.0, tx, hy + 5.0], pal.tooth, ink); }
    // lower tusk
    fb.polyO([hx + 5.4, jy + 2.0, hx + 7.4, jy + 1.4, hx + 8.4, jy - 3.6, hx + 6.6, jy - 0.6], pal.tooth, ink);
    fb.poly([hx + 6.4, jy + 1.2, hx + 7.2, jy + 0.8, hx + 7.8, jy - 2.4], P.white);
    fb.polyO([hx + 1.0, jy + 1.6, hx + 2.8, jy + 2.2, hx + 2.4, jy - 1.0, hx + 1.4, jy + 0.4], pal.tooth, ink);
  } else {
    fb.thick(hx + 2.2, hy + 5.6, hx + 8.6, hy + 4.8, 1.5, 1.3, ink);
    // tusks peeking
    fb.polyO([hx + 5.0, hy + 5.8, hx + 6.8, hy + 5.4, hx + 6.6, hy + 0.6, hx + 5.4, hy + 3.0], pal.tooth, ink);
    fb.polyO([hx + 1.6, hy + 5.8, hx + 3.0, hy + 5.8, hx + 2.8, hy + 2.4], pal.tooth, ink);
  }
  // nose
  fb.ellO(hx + 7.2, hy + 1.2, 2.4, 2.2, pal.s1, ink);
  fb.ell(hx + 6.8, hy + 0.4, 1.2, 0.9, pal.s3);
  fb.disk(hx + 8.0, hy + 1.8, 0.9, pal.s0);
  // brow ridge + eye
  fb.thick(hx - 0.6, hy - 3.6, hx + 6.8, hy - 1.8, 2.4, 2.2, pal.s0);
  const ex = hx + 3.4, ey = hy - 0.4;
  if (p.blink > 0.5) fb.thick(ex - 2.6, ey + 0.4, ex + 2.6, ey + 0.2, 1.6, 1.6, ink);
  else {
    fb.polyO([ex - 3.2, ey + 0.2, ex + 0.2, ey - 2.4, ex + 3.2, ey - 0.4, ex + 1.6, ey + 1.8, ex - 1.6, ey + 1.9], pal.eye, ink);
    fb.thick(ex + 0.6, ey - 1.6, ex + 0.4, ey + 1.4, 1.4, 1.4, pal.pupil);
    fb.disk(ex - 0.8, ey - 0.4, 0.8, P.white);
  }
  fb.thick(hx - 0.2, hy - 4.0, hx + 6.4, hy - 2.4, 2.0, 1.9, ink);
  // far eye hint / brow
  fb.thick(hx + 6.4, hy - 2.6, hx + 8.8, hy - 2.0, 1.6, 1.4, ink);
}

function oniHeadFront(fb, p, hx, hy, pal, ink, elite, fi) {
  // mane
  fb.polyO([hx - 8, hy - 4, hx - 14, hy - 8, hx - 9.6, hy - 1, hx - 14.6, hy + 3, hx - 8, hy + 3.4, hx - 8, hy + 9, hx - 3.4, hy + 5.4, hx, hy + 9.6, hx + 3.4, hy + 5.4, hx + 8, hy + 9, hx + 8, hy + 3.4, hx + 14.6, hy + 3, hx + 9.6, hy - 1, hx + 14, hy - 8, hx + 8, hy - 4], pal.mane1, ink);
  fb.poly([hx - 6, hy - 3, hx - 11, hy - 6, hx - 8, hy - 0.6, hx - 10, hy + 2, hx - 6, hy + 1.4], pal.mane2);
  fb.poly([hx + 6, hy - 3, hx + 11, hy - 6, hx + 8, hy - 0.6, hx + 10, hy + 2, hx + 6, hy + 1.4], pal.mane2);
  // topknot (front)
  fb.polyO([hx - 3.4, hy - 8.6, hx - 3.8, hy - 12.6, hx - 1.2, hy - 14.4, hx + 1.8, hy - 13.4, hx + 3.0, hy - 10.0, hx + 1.2, hy - 8.2], pal.iron0, ink);
  fb.poly([hx - 2.4, hy - 10.4, hx - 2.4, hy - 12.6, hx - 0.8, hy - 13.6, hx + 0.8, hy - 12.8, hx + 0.6, hy - 10.8], pal.iron2, 235);
  fb.thick(hx - 3.6, hy - 9.2, hx + 3.0, hy - 9.4, 2.4, 2.4, pal.gold);
  fb.line(hx - 2.4, hy - 10.0, hx + 1.6, hy - 10.2, pal.goldHi, 230);
  // horns (mirrored)
  oniHorns(fb, hx, hy, pal, ink, elite, 1);
  fb.save && 0;
  // left horn manually (mirror x)
  {
    fb.polyO([hx - 3.4, hy - 5, hx - 8.4, hy - 11.4, hx - 12.4, hy - 17.4, hx - 11.6, hy - 11.4, hx - 9.2, hy - 5.2, hx - 6.4, hy - 3.6], pal.horn1, ink);
    fb.poly([hx - 5.4, hy - 5.2, hx - 9.4, hy - 11.8, hx - 11.4, hy - 15.0, hx - 8.6, hy - 8.4], pal.horn2);
    fb.thick(hx - 5.4, hy - 6.2, hx - 7.6, hy - 9.0, 1.2, 1.2, pal.horn0, 220);
    if (elite) fb.thick(hx - 5.6, hy - 6.8, hx - 8.4, hy - 8.8, 1.8, 1.8, pal.gold);
  }
  // ears
  fb.polyO([hx - 8.6, hy - 0.6, hx - 13.4, hy - 3.4, hx - 9.6, hy + 3.2], pal.s1, ink);
  fb.polyO([hx + 8.6, hy - 0.6, hx + 13.4, hy - 3.4, hx + 9.6, hy + 3.2], pal.s1, ink);
  fb.diskO(hx - 10.4, hy + 4.2, 1.8, pal.gold, ink); fb.diskO(hx + 10.4, hy + 4.2, 1.8, pal.gold, ink);
  // skull
  fb.ellO(hx, hy, 9.4, 8.6, pal.s2, ink);
  fb.ell(hx, hy + 4.0, 6.6, 3.6, pal.s0);
  fb.ell(hx, hy - 3.4, 5.4, 2.8, pal.s3);
  fb.thick(hx - 3, hy - 5.2, hx + 3.2, hy - 5.2, 1.5, 1.5, pal.sHi);
  // brows
  fb.thick(hx - 7.0, hy - 3.8, hx - 1.2, hy - 1.4, 2.4, 2.2, ink);
  fb.thick(hx + 7.0, hy - 3.8, hx + 1.2, hy - 1.4, 2.4, 2.2, ink);
  // eyes
  for (const s of [-1, 1]) {
    const ex = hx + s * 4.2, ey = hy - 0.4;
    if (p.blink > 0.5) fb.thick(ex - 2.4, ey + 0.4, ex + 2.4, ey + 0.2, 1.6, 1.6, ink);
    else {
      if (p.glow > 0.2) fb.disk(ex, ey, 4.2 + p.glow * 1.4, pal.glowBreath ? pal.gold : pal.eye, 40);
      fb.polyO([ex - 2.8, ey + 0.2, ex, ey - 2.4, ex + 2.8, ey - 0.2, ex + 1.4, ey + 1.8, ex - 1.4, ey + 1.8], pal.eye, ink);
      fb.thick(ex, ey - 1.4, ex, ey + 1.4, 1.4, 1.4, pal.pupil);
      fb.disk(ex - 0.8, ey - 0.4, 0.7, P.white);
    }
  }
  // nose
  fb.ellO(hx, hy + 1.6, 3.0, 2.6, pal.s1, ink);
  fb.ell(hx - 0.8, hy + 0.6, 1.4, 1.0, pal.s3);
  // jaw
  const j = p.jaw;
  if (j > 0.12) {
    const jy = hy + 5.0 + j * 2.4;
    fb.ellO(hx, jy + 1.2, 5.2, 2.2 + j * 1.2, pal.s1, ink);
    fb.ellO(hx, hy + 5.4 + j * 0.6, 4.4, 1.6 + j * 1.4, pal.mouth, ink);
    fb.ell(hx, hy + 6.0 + j * 1.2, 2.8, 0.9 + j * 0.8, pal.tongue);
    // upper teeth
    for (let i = -1; i <= 1; i++) { const tx = hx + i * 2.4; fb.polyO([tx - 1.1, hy + 4.2, tx + 1.1, hy + 4.2, tx, hy + 6.2], pal.tooth, ink); }
    // tusks up
    fb.polyO([hx - 5.0, jy + 1.4, hx - 3.0, jy + 1.4, hx - 3.2, jy - 3.2, hx - 4.6, jy - 0.4], pal.tooth, ink);
    fb.polyO([hx + 5.0, jy + 1.4, hx + 3.0, jy + 1.4, hx + 3.2, jy - 3.2, hx + 4.6, jy - 0.4], pal.tooth, ink);
  } else {
    fb.thick(hx - 4.2, hy + 5.6, hx + 4.2, hy + 5.6, 1.6, 1.6, ink);
    fb.polyO([hx - 5.0, hy + 5.8, hx - 3.0, hy + 5.8, hx - 3.2, hy + 0.8, hx - 4.4, hy + 3.4], pal.tooth, ink);
    fb.polyO([hx + 5.0, hy + 5.8, hx + 3.0, hy + 5.8, hx + 3.2, hy + 0.8, hx + 4.4, hy + 3.4], pal.tooth, ink);
  }
}

ACTORS.oni = {
  cw: 224, ch: 176, ox: 112, oy: 140, baseScale: 1.08,
  base: ONI_BASE,
  clips: compileActor({ base: ONI_BASE, clips: ONI_CLIPS }),
  draw(fb, p, pose, view, face) { drawOni(fb, p, view, pose); },
  variantKey(pose) { return pose.elite ? '1' : '0'; },
};
