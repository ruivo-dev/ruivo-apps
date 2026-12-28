// ===========================================================================
// YOKAI 1 — SUMI, the ink rat (~30px tall)
// ===========================================================================
const SUMI_PAL = {
  fur0: '#0a1020', fur1: '#19233e', fur2: '#2c3e66', fur3: '#5f84bc',
  ear: '#3a2e6a', earHi: '#b0648a', eye: '#ff4a55', eyeCore: '#ffe0d0', glow: '#ff7a70',
  nose: '#3a4a72', tooth: '#f6f6ff', tongue: '#d63a3f', whisk: '#8fb0d0',
  ink: '#141a2e', inkHi: '#2c3e66', accent: '#f6c453', accentHi: '#ffe9a8',
};
const SUMI_PAL_E = Object.assign({}, SUMI_PAL, {
  fur1: '#222a4e', fur2: '#3a4c7e', fur3: '#7fa4e0', eye: '#ffb03a', eyeCore: '#fff4d0', glow: '#ffd05a',
  earHi: '#f6c453', ink: '#2a1430', inkHi: '#7a2a4a',
});

const SUMI_BASE = {
  x: 0, lift: 0, crouch: 0, stretch: 0, headX: 0, headY: 0, headUp: 0, jaw: 0,
  tailA: 0.2, tailCurl: 0, legA: 0, legB: 0, glow: 0, stars: 0, clock: 0,
  dissolve: 0, puddle: 0, rise: 1, smear: 0, blink: 0,
};

const SUMI_CLIPS = {
  rise: {
    dur: 0.42,
    keys: [
      K(0, { rise: 0, lift: -8, tailA: -0.8, puddle: 1, crouch: 0, stretch: 0, dissolve: 0, jaw: 0, glow: 0 }),
      K(8, { rise: 0.35, lift: -5, tailA: 0.7, crouch: 1, puddle: 0.8 }, 'out'),
      K(16, { rise: 0.85, lift: -2.5, tailA: 0.95, stretch: 2, puddle: 0.45 }, 'out'),
      K(22, { rise: 1, lift: -1.5, stretch: 3, tailA: 0.4, puddle: 0.15 }, 'out'),
      K(25, { rise: 1, lift: 0, stretch: 0, tailA: 0.2, puddle: 0 }),
    ],
  },
  chase: {
    loop: true, cycle: 0.4, fps: 30,
    keys: [
      K(0.0, { lift: -0.5, crouch: 1, stretch: 4, legA: 1, legB: -1, tailA: 0.85, headUp: 0.2, jaw: 0.15, puddle: 0, dissolve: 0, stars: 0 }),
      K(0.25, { lift: -2, crouch: 0, stretch: -2, legA: 0.2, legB: -0.2, tailA: 0.1, headUp: 0.0, jaw: 0 }),
      K(0.5, { lift: -0.5, crouch: 1, stretch: 4, legA: -1, legB: 1, tailA: 0.85, headUp: 0.2, jaw: 0.15 }),
      K(0.75, { lift: -2, crouch: 0, stretch: -2, legA: -0.2, legB: 0.2, tailA: 0.1, headUp: 0.0, jaw: 0 }),
      K(1.0, { lift: -0.5, crouch: 1, stretch: 4, legA: 1, legB: -1, tailA: 0.85, headUp: 0.2, jaw: 0.15 }),
    ],
  },
  windup: {
    dur: 0.44,
    keys: [
      K(0, { x: 0, lift: 0, crouch: 0, stretch: 0, legA: 0, legB: 0, tailA: 0.2, tailCurl: 0, jaw: 0, glow: 0, headUp: 0, headX: 0, headY: 0, puddle: 0, dissolve: 0, stars: 0 }),
      // 1-2 frame crouch, then coil up on the haunches: body rears tall, head
      // pulls back high with jaws wide, tail curls up over the back, paws tuck.
      K(4, { crouch: 4, lift: 1, stretch: -5, tailA: 0.9, tailCurl: 1.2, jaw: 0.35, glow: 0.35, headX: -1, headY: 0.6, headUp: 0.7, legA: 0.2, legB: 0.2 }, 'out'),
      K(9, { crouch: 2, lift: -3.2, stretch: -8.5, tailA: 1.3, tailCurl: 2.8, jaw: 1, glow: 0.9, headX: -1.6, headY: -1.0, headUp: 1.9, legA: -0.8, legB: -1.2 }, 'out'),
      K(18, { crouch: 2, lift: -3.5, stretch: -9, tailA: 1.35, tailCurl: 3.1, jaw: 1, glow: 1, headX: -1.8, headY: -1.2, headUp: 2.0, legA: -0.9, legB: -1.25 }),
      K(26, { crouch: 2, lift: -3.4, stretch: -9, tailA: 1.3, tailCurl: 3.0, jaw: 1, glow: 1, headX: -1.7, headY: -1.1, headUp: 2.0, legA: -0.9, legB: -1.2 }),
    ],
  },
  strike: {
    dur: 0.12,
    keys: [
      K(0, { x: 0, lift: -3.2, crouch: 2, stretch: -8.5, legA: -0.9, legB: -1.2, jaw: 1, glow: 1, tailA: 1.3, tailCurl: 2.8, headX: -1.6, headY: -1.0, headUp: 1.9, smear: 0 }),
      // 2 frame snap: drops low and stretches into a long horizontal lunge
      K(2, { x: 11, lift: 0.8, crouch: 2, stretch: 14, legA: 1.5, legB: -1.5, jaw: 1.25, glow: 1, tailA: -1.1, tailCurl: -0.2, headX: 2.4, headY: 1.4, headUp: -0.6, smear: 1 }, 'lin'),
      K(4, { x: 16, lift: 1.2, crouch: 1, stretch: 16, legA: 1.3, legB: -1.3, jaw: 1.05, glow: 0.9, tailA: -1.25, tailCurl: -0.3, headX: 2.8, headY: 1.5, headUp: -0.6, smear: 0 }, 'lin'),
      K(7, { x: 13, lift: 0.4, crouch: 1, stretch: 7, jaw: 0.35, glow: 0.4, tailA: -0.5, tailCurl: 0, headX: 1, headY: 0.6, headUp: -0.1, legA: 0.3, legB: -0.3 }),
    ],
  },
  recover: {
    dur: 0.45,
    keys: [
      K(0, { x: 11, lift: 0, crouch: 2, stretch: 2, headUp: -0.2, jaw: 0.5, tailA: -0.3, glow: 0.2, headX: 0.5, headY: 1.2, smear: 0 }),
      K(10, { x: 9, crouch: 3, stretch: -1, jaw: 0.7, tailA: -0.6, headY: 1.6 }, 'out'),
      K(18, { x: 6, crouch: 2.5, stretch: -2, jaw: 0.3, tailA: -0.2 }),
      K(27, { x: 0, crouch: 0, stretch: 0, jaw: 0, tailA: 0.2, headX: 0, headY: 0, headUp: 0, glow: 0 }),
    ],
  },
  stun: {
    dur: 0.9, fps: 30,
    keys: [
      K(0, { x: 0, lift: 0, crouch: 3, stretch: -3, legA: 0, legB: 0, tailA: -0.9, tailCurl: 0, stars: 1, clock: 0, jaw: 0.3, headY: 1.5, headX: 0, glow: 0.1, blink: 1 }),
      K(10, { clock: 1.6, headY: 2.1, tailA: -0.7 }),
      K(20, { clock: 3.1, headY: 1.4, tailA: -1.0 }),
      K(27, { clock: 4.6, headY: 2.0, tailA: -0.8 }),
    ],
  },
  dead: {
    dur: 0.5, fps: 30,
    keys: [
      K(0, { x: -2, lift: -4, stretch: -4, jaw: 1, tailA: 1, glow: 0.6, dissolve: 0, puddle: 0.2, stars: 0, clock: 0, crouch: 0, headUp: 0.4, headX: -1, headY: 0 }),
      K(4, { x: 0, lift: 0, crouch: 4, stretch: 0, jaw: 0.6, tailA: -0.6, dissolve: 0.08, puddle: 0.5, headX: 0, headY: 1 }, 'in'),
      K(9, { dissolve: 0.4, puddle: 0.8, crow: 4 }, 'lin'),
      K(16, { dissolve: 0.8, puddle: 1 }, 'lin'),
      K(20, { dissolve: 1, puddle: 1 }, 'lin'),
    ],
  },
};

function ykDrip(fb, x, y, s, pal, ink) {
  fb.ell(x - 0.3, y, s * 0.9, s * 0.6, pal.ink, 240);
  fb.ell(x - s * 0.3, y - s * 0.25, s * 0.35, s * 0.22, pal.inkHi || '#3a4a72', 220);
}
function ykStars(fb, cx, cy, n, clock, c1, c2) {
  for (let i = 0; i < n; i++) {
    const a = clock + i * Math.PI * 2 / n;
    const x = cx + Math.cos(a) * 11, y = cy + Math.sin(a) * 3.4;
    fb.glint(x, y, 2.4, c1, c2);
  }
}

function sumiNSPal(pose) { return pose.elite ? SUMI_PAL_E : SUMI_PAL; }

function drawSumi(fb, p, view, pose, face) {
  const pal = sumiNSPal(pose), ink = INK;
  const elite = pose && pose.elite;
  const ns = view === 1 ? 1 : view === 2 ? -1 : 0;
  // puddle
  if (p.puddle > 0.02) {
    const px = p.x * 0.4, r = p.puddle;
    fb.ell(px, 2.0, 17 * r, 4.8 * r, pal.ink, 235);
    fb.ell(px - 2.5, 1.2, 9 * r, 2.4 * r, pal.inkHi, 220);
    fb.ell(px + 5, 2.6, 4 * r, 1.2 * r, pal.fur3, 180);
    fb.ell(px - 6, 3.2, 1.3 * r, 0.8 * r, pal.fur2, 255);
  }
  if (p.dissolve >= 0.985) { if (p.stars) ykStars(fb, p.x, -14, 3, p.clock, pal.accent, P.white); return; }
  fb.ell(p.x * 0.5, 1.6, 15, 3.8, C('#04060d'), 125);
  const bx = p.x, by = p.lift, cy = by + p.crouch * 0.7, st = p.stretch;
  if (ns === 0) {
    // --- SIDE VIEW ---
    // tail (behind)
    const tx0 = bx - 12 - st * 0.4, ty0 = -9 + cy;
    const tail = new Float32Array(14), tw = [1.6, 2.1, 1.9, 1.4, 1.0, 0.6];
    huPts(tx0, ty0, tx0 - 5.5, ty0 + 1.5 - p.tailA * 5, tx0 - 11.5, ty0 + 3 - p.tailA * 13 - p.tailCurl * 4.5, tw, tail, 0);
    huRibbon(fb, tail, tw, pal.fur1, ink, pal.fur0, -1, pal.fur3, 1, 0.1, 0.6);
    // far legs (darker)
    const legY = 0 + by;
    sumiLeg(fb, bx + 7 + st * 0.5 - p.legB * 3.2, cy, legY, -Math.max(0, p.legB) * 2.2, pal, true);
    sumiLeg(fb, bx - 9 - st * 0.4 + p.legA * 3.2, cy, legY, -Math.max(0, -p.legA) * 2.2, pal, true);
    // body
    const body = [
      tx0, ty0 + 1, bx - 11, -17 + cy, bx - 3, -19.5 + cy, bx + 5 + st * 0.3, -17 + cy, bx + 10 + st * 0.5, -14 + cy,
      bx + 8 + st * 0.5, -6 + cy, bx - 1, -4.5 + cy, bx - 10, -5.5 + cy,
    ];
    fb.polyO(body, pal.fur1, ink);
    // belly/under shade
    fb.poly([bx - 10, -5.5 + cy, bx - 1, -4.5 + cy, bx + 8 + st * 0.5, -6 + cy, bx + 6 + st * 0.5, -9.5 + cy, bx - 2, -8.5 + cy, bx - 9, -9.5 + cy], pal.fur0);
    // back highlight rim
    fb.poly([bx - 9.5, -16 + cy, bx - 3, -18 + cy, bx + 4.5 + st * 0.3, -15.6 + cy, bx + 3.5 + st * 0.3, -13.4 + cy, bx - 3, -15.4 + cy, bx - 9, -13.6 + cy], pal.fur2);
    fb.thick(bx - 6.5, -17 + cy, bx + 2.5 + st * 0.25, -16.6 + cy, 1.3, 1.5, pal.fur3);
    // ink drips along back
    const fi = p._fi || 0;
    ykDrip(fb, bx - 7 + ((fi + 1) % 3), -15 + cy + 8, 1.2, pal, ink);
    ykDrip(fb, bx - 1.5, -13 + cy + 9.5, 1.0, pal, ink);
    // near legs
    const nxF = bx + 9 + st * 0.5 + p.legA * 3.4, nxB = bx - 8 - st * 0.4 - p.legB * 3.4;
    sumiLeg(fb, nxB, cy, legY, -Math.max(0, p.legB) * 2.6, pal, false);
    sumiLeg(fb, nxF, cy, legY, -Math.max(0, p.legA) * 2.6, pal, false);
    // head
    const hx = bx + 12 + st * 0.62 + p.headX, hy = -13.5 + cy - p.headUp * 3.5 + p.headY;
    // ears (behind head)
    fb.polyO([hx - 4.5, hy - 3.2, hx - 5.6, hy - 9.2, hx - 1.2, hy - 6.2], pal.fur1, ink);
    fb.poly([hx - 4.3, hy - 4.4, hx - 5.0, hy - 7.8, hx - 2.4, hy - 5.9], pal.ear);
    fb.polyO([hx + 0.2, hy - 4.0, hx + 0.8, hy - 10.0, hx + 4.6, hy - 6.0], pal.fur1, ink);
    fb.poly([hx + 0.8, hy - 5.2, hx + 1.2, hy - 8.5, hx + 3.5, hy - 6.0], pal.earHi);
    // jaw (if open)
    if (p.jaw > 0.12) {
      const jy = hy + 2.6 + p.jaw * 3.0;
      fb.polyO([hx + 0.5, hy + 2.2, hx + 7.6, hy + 0.8, hx + 8.4, jy + 1.2, hx + 3.5, jy + 2.6, hx + 0.2, jy + 2.0], pal.fur1, ink);
      fb.poly([hx + 2.2, hy + 2.6, hx + 7.0, hy + 1.6, hx + 6.6, jy + 0.9, hx + 3.0, jy + 1.6], pal.tongue);
      // fangs
      fb.polyO([hx + 5.4, hy + 1.4, hx + 6.4, hy + 1.0, hx + 6.0, hy + 3.4], pal.tooth, ink);
      fb.polyO([hx + 3.0, jy + 1.6, hx + 4.0, jy + 1.4, hx + 3.7, jy - 0.8], pal.tooth, ink);
    }
    // head wedge
    const head = [
      hx - 5.2, hy - 1.2, hx - 3.4, hy - 6.0, hx + 1.6, hy - 6.2, hx + 6.0, hy - 3.2, hx + 10.2, hy - 0.6,
      hx + 10.4, hy + 1.6, hx + 6.0, hy + 2.4, hx + 1.4, hy + 3.4, hx - 4.0, hy + 3.0, hx - 6.0, hy + 1.2,
    ];
    fb.polyO(head, pal.fur1, ink);
    // cheek highlight
    fb.poly([hx - 2.8, hy - 5.0, hx + 1.4, hy - 5.2, hx + 5.4, hy - 2.6, hx + 8.6, hy - 0.6, hx + 4.4, hy - 1.6, hx + 0.4, hy - 2.2, hx - 2.8, hy - 1.2], pal.fur2);
    fb.thick(hx - 1.6, hy - 4.4, hx + 2.2, hy - 4.2, 1.0, 1.1, pal.fur3);
    // nose
    fb.diskO(hx + 10.0, hy + 0.6, 1.5, '#1a1430', ink);
    fb.disk(hx + 9.6, hy + 0.1, 0.6, pal.fur3);
    // mouth line
    if (p.jaw <= 0.12) fb.thick(hx + 6.2, hy + 2.2, hx + 9.4, hy + 1.8, 1.0, 0.9, ink);
    // whiskers
    fb.line(hx + 8.6, hy + 1.2, hx + 14.0, hy - 0.8, pal.whisk, 200);
    fb.line(hx + 8.8, hy + 1.8, hx + 14.2, hy + 2.8, pal.whisk, 170);
    // eye
    const ex = hx + 2.2, ey = hy - 1.2;
    if (p.blink > 0.5) { fb.thick(ex - 2.0, ey + 0.4, ex + 2.0, ey + 0.2, 1.3, 1.3, pal.eye); }
    else {
      if (p.glow > 0.05) fb.disk(ex, ey, 3.2 + p.glow * 1.6, pal.glow, 70);
      fb.polyO([ex - 2.6, ey - 1.2, ex + 2.6, ey - 2.0, ex + 2.4, ey + 1.6, ex - 2.2, ey + 1.6], '#140c1c', ink);
      fb.disk(ex + 0.1, ey - 0.1, 1.9, pal.eye);
      fb.disk(ex + 0.5, ey + 0.1, 0.9, pal.eyeCore);
      fb.disk(ex - 0.8, ey - 0.9, 0.6, P.white);
    }
    // angry brow
    fb.thick(hx - 1.2, hy - 4.4, hx + 5.2, hy - 2.6, 1.3, 1.2, ink);
    // elite: gold collar + crest
    if (elite) {
      fb.limbO(hx - 4.4, hy + 3.4, hx + 1.2, hy + 4.4, 2.4, 2.4, pal.accent, ink);
      fb.thick(hx - 3.4, hy + 3.2, hx + 0.2, hy + 4.0, 0.9, 0.9, pal.accentHi);
      fb.polyO([hx - 1.6, hy - 5.4, hx - 2.6, hy - 9.4, hx - 0.4, hy - 7.0, hx + 0.6, hy - 10.2, hx + 1.6, hy - 7.0, hx + 3.6, hy - 9.2, hx + 3.2, hy - 5.2], pal.accent, ink);
      fb.disk(hx + 0.8, hy - 6.6, 0.9, pal.accentHi);
    }
    // stun stars over head
    if (p.stars > 0.5) ykStars(fb, hx + 1, hy - 13, 3, p.clock, pal.accent, P.white);
    // strike speed lines
    if (p.smear) {
      fb.thick(bx - 10, -15 + cy, bx - 24, -13 + cy, 2.2, 0.6, pal.eye, 150);
      fb.thick(bx - 6, -8 + cy, bx - 20, -6 + cy, 1.8, 0.5, pal.fur3, 150);
      fb.thick(bx - 4, -20 + cy, bx - 15, -21 + cy, 1.4, 0.4, pal.fur3, 120);
    }
  } else {
    // --- FRONT (ns=1) / BACK (ns=-1) ---
    const fx = bx;
    if (ns === 1) {
      // tail peeking behind
      const tail = new Float32Array(10), tw = [1.4, 1.9, 1.6, 1.0, 0.5];
      huPts(fx + 9, -8 + cy, fx + 15, -12 + cy - p.tailA * 3, fx + 17, -18 + cy - p.tailA * 8, tw, tail, 0);
      huRibbon(fb, tail, tw, pal.fur1, ink, pal.fur0, -1, pal.fur3, 1);
      // body
      fb.ellO(fx, -9 + cy, 10 + st * 0.2, 8.5, pal.fur1, ink);
      fb.ell(fx, -5.5 + cy, 7.5, 4.2, pal.fur0);
      fb.poly([fx - 6, -14 + cy, fx, -17.5 + cy, fx + 6, -14 + cy, fx + 4, -11.2 + cy, fx, -13.2 + cy, fx - 4, -11.2 + cy], pal.fur2);
      fb.thick(fx - 3, -15 + cy, fx + 3.5, -15 + cy, 1.2, 1.2, pal.fur3);
      // paws
      fb.ellO(fx - 6 + p.legA * 2, -2 - Math.max(0, p.legA) * 2.2 + by, 2.6, 2.0, pal.fur1, ink);
      fb.ellO(fx + 6 - p.legB * 2, -2 - Math.max(0, p.legB) * 2.2 + by, 2.6, 2.0, pal.fur1, ink);
      // ears
      fb.polyO([fx - 8.4, -15 + cy, fx - 9.6, -24 + cy, fx - 3.4, -19 + cy], pal.fur1, ink);
      fb.polyO([fx + 8.4, -15 + cy, fx + 9.6, -24 + cy, fx + 3.4, -19 + cy], pal.fur1, ink);
      fb.poly([fx - 8.0, -16.4 + cy, fx - 8.6, -21.8 + cy, fx - 4.8, -18.8 + cy], pal.ear);
      fb.poly([fx + 8.0, -16.4 + cy, fx + 8.6, -21.8 + cy, fx + 4.8, -18.8 + cy], pal.earHi);
      // head
      const hy = -17.5 + cy - p.headUp * 2.5 + p.headY;
      fb.ellO(fx, hy, 8.2, 6.6, pal.fur1, ink);
      fb.ell(fx, hy - 2.2, 6.0, 2.6, pal.fur2);
      fb.ell(fx, hy + 4.4, 4.6, 2.2, pal.fur0);
      // snout + nose
      fb.ellO(fx, hy + 3.0, 3.4, 2.4, pal.fur2, ink);
      fb.diskO(fx, hy + 2.2, 1.5, '#1a1430', ink); fb.disk(fx - 0.4, hy + 1.8, 0.6, pal.fur3);
      if (p.jaw > 0.12) { fb.ellO(fx, hy + 5.4 + p.jaw, 2.2, 1.8 + p.jaw, pal.tongue, ink); fb.polyO([fx - 1.8, hy + 4.2, fx - 1.0, hy + 4.2, fx - 1.4, hy + 6.2], pal.tooth, ink); fb.polyO([fx + 1.8, hy + 4.2, fx + 1.0, hy + 4.2, fx + 1.4, hy + 6.2], pal.tooth, ink); }
      // eyes
      for (const s of [-1, 1]) {
        const ex = fx + s * 3.6, ey = hy - 0.4;
        if (p.glow > 0.05) fb.disk(ex, ey, 3.0 + p.glow * 1.4, pal.glow, 70);
        fb.polyO([ex - 2.2, ey - 0.8, ex + 2.2, ey - (s < 0 ? 1.6 : 0.2), ex + 1.8, ey + 1.7, ex - 1.8, ey + 1.7], '#140c1c', ink);
        fb.disk(ex, ey + 0.1, 1.6, pal.eye); fb.disk(ex + 0.2, ey, 0.7, pal.eyeCore);
      }
      if (elite) { fb.polyO([fx - 2.6, hy - 5.2, fx - 3.4, hy - 9.6, fx - 0.4, hy - 6.8, fx + 0.6, hy - 10.4, fx + 1.6, hy - 6.8, fx + 3.6, hy - 9.4, fx + 2.8, hy - 5.0], pal.accent, ink); fb.disk(fx + 0.2, hy - 6.4, 0.9, pal.accentHi); }
    } else {
      // BACK / TOP-DOWN view (facing away): hunched rump, bright segmented spine
      // ridge, tail curling up across the rump, haunches and ears — no face.
      const hy = -17.5 + cy - p.headUp * 1.2 + p.headY;
      const tr = p.tailA, tc = p.tailCurl;
      // haunches + rear legs planted either side of the rump
      fb.ellO(fx - 7.6 + p.legB * 1.8, -6.2 + cy, 3.8, 5.0, pal.fur1, ink);
      fb.ellO(fx + 7.6 - p.legA * 1.8, -6.2 + cy, 3.8, 5.0, pal.fur1, ink);
      fb.ell(fx - 7.8 + p.legB * 1.8, -5.0 + cy, 1.9, 2.6, pal.fur0);
      fb.ell(fx + 7.8 - p.legA * 1.8, -5.0 + cy, 1.9, 2.6, pal.fur0);
      // hind paws with ink-claw hints
      const pl = -1.6 + by - Math.max(0, p.legB) * 1.6;
      const pr = -1.6 + by - Math.max(0, p.legA) * 1.6;
      fb.ellO(fx - 7.0 + p.legB * 1.8, pl, 3.1, 2.1, pal.fur2, ink);
      fb.ellO(fx + 7.0 - p.legA * 1.8, pr, 3.1, 2.1, pal.fur2, ink);
      fb.line(fx - 8.2 + p.legB * 1.8, pl + 0.4, fx - 9.6 + p.legB * 1.8, pl + 1.6, pal.fur3, 210);
      fb.line(fx + 8.2 - p.legA * 1.8, pr + 0.4, fx + 9.6 - p.legA * 1.8, pr + 1.6, pal.fur3, 210);
      // hunched back: narrower at shoulders, broader rump
      const bodyR = [
        fx - 9.8, -13.0 + cy, fx - 5.6, -19.4 + cy, fx, -21.0 + cy, fx + 5.6, -19.4 + cy, fx + 9.8, -13.0 + cy,
        fx + 8.8, -6.4 + cy, fx, -4.4 + cy, fx - 8.8, -6.4 + cy,
      ];
      fb.polyO(bodyR, pal.fur1, ink);
      // rump / flank shading
      fb.ell(fx, -7.4 + cy, 6.8, 3.0, pal.fur0);
      fb.ell(fx - 6.2, -12.0 + cy, 2.4, 2.0, pal.fur2);
      fb.ell(fx + 6.2, -12.0 + cy, 2.4, 2.0, pal.fur2);
      // spine ridge from nape to tail root: bold segmented highlight
      fb.thick(fx, -16.2 + cy, fx, -4.8 + cy, 3.2, 2.0, pal.fur2);
      fb.thick(fx - 0.4, -15.2 + cy, fx - 0.4, -5.4 + cy, 1.5, 1.0, pal.fur3);
      for (let i = 0; i < 4; i++) {
        const sy2 = -14.6 + i * 2.7 + cy;
        fb.thick(fx - 4.2, sy2 + 0.5, fx + 4.2, sy2, 1.2, 1.2, pal.fur3, 220);
        fb.thick(fx - 2.6, sy2 + 1.2, fx + 2.8, sy2 + 0.8, 1.0, 1.0, pal.fur0, 210);
      }
      // tail rising from the rump, curving out to the right so it reads in silhouette
      const tail = new Float32Array(18), tw = [2.4, 3.4, 3.2, 2.6, 1.8, 1.2, 0.5];
      huPts(fx + 0.6, -8.4 + cy, fx + 7.5 + tr * 3, -13.5 + cy - tc * 0.6, fx + 12.5 + tr * 8 - tc * 2.2, -27.5 + cy - tc * 3.6, tw, tail, 0);
      huRibbon(fb, tail, tw, pal.fur1, ink, pal.fur0, -1, pal.fur3, 1, 0.1, 0.6);
      // dark ink-tuft tip at the end of the tail
      const ttx = fx + 12.5 + tr * 8 - tc * 2.2, tty = -27.5 + cy - tc * 3.6;
      fb.polyO([ttx - 2.6, tty + 1.6, ttx + 0.4, tty - 3.8, ttx + 3.4, tty + 0.8, ttx + 1.0, tty + 4.0], pal.fur1, ink);
      fb.line(ttx - 0.6, tty - 1.8, ttx + 1.2, tty + 1.6, pal.fur3, 210);
      // ink drips down the back
      ykDrip(fb, fx - 5.6, -10.8 + cy, 1.0, pal, ink);
      ykDrip(fb, fx + 5.2, -12.2 + cy, 0.9, pal, ink);
      // ears from behind
      fb.polyO([fx - 8.4, hy - 2.6, fx - 9.8, hy - 11.0, fx - 3.2, hy - 6.2], pal.fur1, ink);
      fb.polyO([fx + 8.4, hy - 2.6, fx + 9.8, hy - 11.0, fx + 3.2, hy - 6.2], pal.fur1, ink);
      fb.poly([fx - 7.8, hy - 4.0, fx - 8.6, hy - 9.2, fx - 4.4, hy - 6.0], pal.fur0);
      fb.poly([fx + 7.8, hy - 4.0, fx + 8.6, hy - 9.2, fx + 4.4, hy - 6.0], pal.fur0);
      fb.poly([fx - 5.4, hy - 5.2, fx - 6.4, hy - 8.4, fx - 4.2, hy - 6.4], pal.ear);
      fb.poly([fx + 5.4, hy - 5.2, fx + 6.4, hy - 8.4, fx + 4.2, hy - 6.4], pal.earHi);
      // back of head: rounded, with fur tufts, no face
      fb.ellO(fx, hy, 8.0, 6.2, pal.fur1, ink);
      fb.ell(fx, hy - 2.0, 5.6, 2.8, pal.fur2);
      fb.thick(fx - 3.4, hy - 2.8, fx + 3.6, hy - 2.8, 1.2, 1.2, pal.fur3);
      fb.poly([fx - 5.8, hy + 3.6, fx - 4.0, hy + 6.4, fx - 2.0, hy + 4.4, fx, hy + 6.8, fx + 2.2, hy + 4.2, fx + 4.2, hy + 6.2, fx + 5.8, hy + 3.4], pal.fur1);
      if (elite) { fb.diskO(fx, -21 + cy, 2.4, pal.accent, ink); fb.disk(fx - 0.6, -21.6 + cy, 1.0, pal.accentHi); }
    }
    if (p.stars > 0.5) ykStars(fb, fx, -28 + cy, 3, p.clock, pal.accent, P.white);
    if (p.smear) { fb.thick(fx - 8, -12 + cy, fx - 22, -10 + cy, 2.0, 0.5, pal.eye, 150); fb.thick(fx + 8, -12 + cy, fx + 22, -10 + cy, 2.0, 0.5, pal.eye, 150); }
  }
  if (p.dissolve > 0) {
    fb.erode(p.dissolve, 11);
    // splatter droplets
    const d = p.dissolve;
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9 + 0.4, rad = 8 + d * 14 + (i % 3) * 3;
      fb.ell(bx + Math.cos(a) * rad, -8 + Math.sin(a) * rad * 0.7 - d * 6, 1.5 * (1 - d * 0.5), 1.1, i % 2 ? pal.ink : pal.inkHi, 230);
    }
  }
}

function sumiLeg(fb, x, cy, groundY, lift, pal, far) {
  const hipY = -7 + cy, pawY = -1.4 + groundY + lift;
  const col = far ? pal.fur0 : pal.fur1;
  fb.limbO(x, hipY, x + 0.6, pawY, 3.4, 2.7, col, INK);
  fb.ellO(x + 1.4, pawY - 0.2, 2.5, 1.8, far ? pal.fur0 : pal.fur2, INK);
  if (!far) { fb.line(x + 2.6, pawY + 0.6, x + 4.4, pawY + 0.2, pal.tooth); }
}

ACTORS.sumi = {
  cw: 96, ch: 72, ox: 48, oy: 52,
  base: SUMI_BASE,
  clips: compileActor({ base: SUMI_BASE, clips: SUMI_CLIPS }),
  draw(fb, p, pose, view, face) { drawSumi(fb, p, view, pose, face); },
  variantKey(pose) { return pose.elite ? '1' : '0'; },
};
