// ===========================================================================
// YOKAI 1 — SUMI, the ink rat (~30px tall)
// ===========================================================================
const SUMI_PAL = {
  fur0: '#070b16', fur1: '#111a30', fur2: '#1f2e52', fur3: '#365488', furHi: '#6f9ed0', rim: '#8fd6e8',
  ear: '#2e2858', earHi: '#c0609a', eye: '#ff3a4a', eyeCore: '#ffe6dc', eyeRim: '#ff8a6a', glow: '#ff5a5a',
  nose: '#101826', tooth: '#fff8ee', tooth0: '#c8c4d8', tongue: '#d63a4a', tongueHi: '#ff8a8a', whisk: '#9fc4e0',
  ink: '#0e1628', inkHi: '#25406c', accent: '#f6c453', accentHi: '#ffe9a8', puddle: '#0c1426', puddleHi: '#2a466e',
};
const SUMI_PAL_E = Object.assign({}, SUMI_PAL, {
  fur1: '#1a1e3e', fur2: '#2e3a6e', fur3: '#4e6aa8', furHi: '#8fb8ec', rim: '#ffd27a',
  eye: '#ffb03a', eyeCore: '#fff4d0', eyeRim: '#ffd27a', glow: '#ffb84a', earHi: '#f6c453', ink: '#26122e', inkHi: '#6a2a4a', puddleHi: '#5a2a4a',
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

// SUMI v2 — sleek elongated ink-wolf: hunched shoulders, sharp ears, burning red
// eyes, brush-stroke tail dripping into wisps, pale teal rim so it reads on slate.
function drawSumi(fb, p, view, pose, face) {
  const pal = sumiNSPal(pose), ink = INK;
  const elite = pose && pose.elite;
  const back = view === 2, front = view === 1, side = !back && !front;
  const fi = p._fi || 0;
  const bx = p.x, by = p.lift, cy = by + (p.crouch || 0) * 0.7, st = p.stretch || 0;
  // ---- puddle (ink pool while rising / dead) ----
  if ((p.puddle || 0) > 0.02) {
    const px = bx * 0.4, r = p.puddle;
    fb.ell(px, 2.0, 21 * r, 5.4 * r, pal.puddle, 238);
    fb.ell(px - 2.5, 1.4, 11 * r, 2.8 * r, pal.puddleHi, 225);
    fb.ell(px + 6, 2.8, 5 * r, 1.4 * r, pal.rim, 150);
    fb.ell(px - 7, 3.4, 1.6 * r, 0.9 * r, pal.fur2, 255);
    for (let i = 0; i < 3; i++) fb.arc(px - 10 + i * 9, 2.2, 6 * r, 0.2, 1.1, 0.8, pal.rim, 150);
  }
  if (p.dissolve >= 0.985) { if (p.stars) ykStars(fb, bx, -16, 3, p.clock, pal.accent, P.white); return; }
  fb.ell(bx * 0.5, 1.6, 18, 4.0, C('#04060d'), 130);
  const eyeG = 0.65 + (p.glow || 0) * 0.75;
  // helper for stretched x
  const SX = x => x + (x > 0 ? st * 0.6 : -st * 0.26);
  if (side) {
    // ================= SIDE PROFILE =================
    // ---- brush-stroke tail (behind) ----
    const rx0 = bx - 19 + (st > 0 ? 0 : 0), ry0 = -14.5 + cy;
    const tA = p.tailA || 0, tC = p.tailCurl || 0;
    const tx = rx0 - 14 - tA * 7, ty = ry0 - 8 - tA * 13 - tC * 7;
    // thin bristle strands (behind main tail)
    {
      const bp1 = new Float32Array(12), bw1 = [1.6, 1.8, 1.4, 0.9, 0.4];
      huPts(rx0, ry0, rx0 - 10 - tA * 3, ry0 - 2 - tA * 4 - tC * 3, tx - 7 - tA * 2, ty - 4 - tC * 2, bw1, bp1, 0);
      huRibbon(fb, bp1, bw1, pal.fur2, ink, null, -1, pal.rim, 1, 0.1, 0.6);
      const bp2 = new Float32Array(12);
      huPts(rx0 + 1, ry0 + 1.4, rx0 - 9 - tA * 2, ry0 + 3 - tA * 3 - tC * 2, tx - 3 - tA * 2, ty + 6 + tC * 2, bw1, bp2, 0);
      huRibbon(fb, bp2, bw1, pal.fur1, ink, pal.fur0, -1, pal.fur3, 1, 0.1, 0.55);
    }
    // main tail: broad brush stroke tapering to a dab
    {
      const tp = new Float32Array(21), tw = [3.8, 4.8, 4.4, 3.6, 2.7, 1.9, 1.1, 0.5];
      huPts(rx0, ry0, rx0 - 9 - tA * 4, ry0 - 3 - tA * 4 - tC * 6, tx, ty, tw, tp, 0);
      huRibbon(fb, tp, tw, pal.fur1, ink, pal.fur0, -1, pal.fur3, 1, 0.12, 0.62);
      // pale teal top sheen + inner stroke lines
      fb.thick(tp[4], tp[5] - 0.6, tp[10], tp[11] - 0.4, 1.2, 0.9, pal.rim, 220);
      fb.thick(tp[10], tp[11] - 0.4, tp[14], tp[15], 0.9, 0.6, pal.rim, 190);
      fb.line(tp[6], tp[7] + 1.2, tp[12], tp[13] + 1.4, pal.fur0, 220);
      // ink drips + rising wisps from the tail tip
      for (let i = 0; i < 3; i++) {
        const dx = tx - 1 + i * 2.6, dy = ty + 8 + i * 2.4 + ((fi + i) % 2) * 0.8;
        fb.ell(dx, dy, 1.3 - i * 0.22, 1.7 - i * 0.24, i === 0 ? pal.inkHi : pal.ink, 235);
      }
      fb.ell(tx - 2.2, ty + 2.6, 1.5, 2.0, pal.inkHi, 235);
      fb.disk(tx - 2.6, ty + 2.2, 0.55, pal.rim, 230);
    }
    // ---- far legs (darker, behind body) ----
    const legY = 0 + by;
    sumiLeg(fb, bx + SX(10) - 0 + (p.legB || 0) * 3.2, cy, legY, -Math.max(0, p.legB || 0) * 2.2, pal, true);
    sumiLeg(fb, bx - 13 - st * 0.2 + (p.legA || 0) * 3.2, cy, legY, -Math.max(0, -(p.legA || 0)) * 2.2, pal, true);
    // ---- body: long, low, hunched at the shoulders ----
    const body = [
      bx + SX(-21), -15 + cy, bx + SX(-18), -20 + cy, bx + SX(-11), -22.5 + cy, bx + SX(-2), -23.5 + cy, bx + SX(7), -22 + cy, bx + SX(14), -17.5 + cy,
      bx + SX(16), -12 + cy, bx + SX(11), -8 + cy, bx + SX(3), -7 + cy, bx + SX(-6), -7.6 + cy, bx + SX(-15), -9.6 + cy, bx + SX(-21), -11.8 + cy,
    ];
    fb.polyO(body, pal.fur1, ink);
    // deep belly shade
    fb.poly([bx + SX(-20), -11.6 + cy, bx + SX(-14), -9.4 + cy, bx + SX(-5), -7.4 + cy, bx + SX(4), -6.8 + cy, bx + SX(11), -7.8 + cy, bx + SX(15), -10.6 + cy, bx + SX(10), -11.4 + cy, bx + SX(2), -10.2 + cy, bx + SX(-8), -10.8 + cy, bx + SX(-15), -12.4 + cy], pal.fur0);
    // lit back band + pale teal rim (hunched back)
    fb.poly([bx + SX(-14), -21 + cy, bx + SX(-7), -23.2 + cy, bx + SX(1), -23.8 + cy, bx + SX(8), -22.6 + cy, bx + SX(13.6), -18.4 + cy, bx + SX(11), -15.8 + cy, bx + SX(5), -19.2 + cy, bx + SX(-2), -20.4 + cy, bx + SX(-8), -19.8 + cy, bx + SX(-13), -18.2 + cy], pal.fur2);
    fb.thick(bx + SX(-12), -20.6 + cy, bx + SX(-2), -22.6 + cy, 1.5, 1.6, pal.rim, 225);
    fb.thick(bx + SX(-2), -22.6 + cy, bx + SX(8), -21.6 + cy, 1.6, 1.3, pal.furHi, 235);
    // shoulder / haunch muscle lines + ink sheen streaks
    fb.arc(bx + SX(8.5), -14 + cy, 5.0, -1.4, 0.9, 1.1, pal.fur0, 220);
    fb.arc(bx + SX(-11), -13.4 + cy, 5.4, -1.2, 1.1, 1.0, pal.fur0, 210);
    fb.thick(bx + SX(2), -15.6 + cy, bx + SX(8), -14.8 + cy, 0.9, 0.8, pal.fur2, 220);
    fb.thick(bx + SX(-8), -14.4 + cy, bx + SX(-2), -13.8 + cy, 0.9, 0.8, pal.fur2, 210);
    // hackle ink tufts along neck/shoulder
    for (let i = 0; i < 4; i++) {
      const hx = bx + SX(2 + i * 3.4), hy = -22.6 + cy + i * 0.9;
      fb.polyO([hx - 2.2, hy + 1.6, hx + 0.6 + i * 0.2, hy - 3.4 - (i % 2) * 0.8, hx + 2.6, hy + 1.8], i % 2 ? pal.fur2 : pal.fur1, ink);
      fb.line(hx + 0.4 + i * 0.1, hy - 0.2, hx + 0.6 + i * 0.2, hy - 3.0, pal.rim, 205);
    }
    // ink droplets beading along the flank
    ykDrip(fb, bx + SX(-6) + ((fi + 1) % 3), -12 + cy, 1.15, pal, ink);
    ykDrip(fb, bx + SX(4), -10.6 + cy + ((fi) % 2), 1.0, pal, ink);
    // ---- near legs ----
    sumiLeg(fb, bx - 13 - st * 0.2 - (p.legB || 0) * 3.4, cy, legY, -Math.max(0, -(p.legB || 0)) * 2.6, pal, false);
    sumiLeg(fb, bx + SX(10) + (p.legA || 0) * 3.6, cy, legY, -Math.max(0, p.legA || 0) * 2.6, pal, false);
    // ---- head ----
    const hx = bx + SX(15) + (p.headX || 0), hy = -20 + cy - (p.headUp || 0) * 3.2 + (p.headY || 0);
    // far ear (behind)
    fb.polyO([hx - 5.2, hy - 4.2, hx - 6.0, hy - 15.6, hx - 0.4, hy - 7.2], pal.fur1, ink);
    fb.poly([hx - 4.2, hy - 5.4, hx - 5.0, hy - 13.2, hx - 1.6, hy - 7.4], pal.ear);
    fb.line(hx - 4.8, hy - 7.0, hx - 5.2, hy - 12.0, pal.rim, 200);
    // open jaw (behind upper head)
    if ((p.jaw || 0) > 0.12) {
      const jw = p.jaw, jy = hy + 2.6 + jw * 3.2;
      fb.polyO([hx + 0.8, hy + 1.6, hx + 8.8, hy + 0.2, hx + 10.4, jy + 0.6, hx + 5.0, jy + 2.8, hx + 0.4, jy + 2.0], pal.fur1, ink);
      fb.poly([hx + 2.6, hy + 2.2, hx + 8.4, hy + 1.0, hx + 8.4, jy + 0.2, hx + 3.6, jy + 1.4], '#3a1024');
      fb.poly([hx + 4.0, hy + 2.6, hx + 7.6, hy + 1.8, hx + 7.2, jy - 0.4, hx + 4.6, jy + 0.4], pal.tongue);
      fb.line(hx + 4.4, hy + 2.6, hx + 6.8, hy + 2.2, pal.tongueHi, 220);
      // fangs: upper long canine + lower fang
      fb.polyO([hx + 6.8, hy + 1.4, hx + 8.4, hy + 0.9, hx + 8.0, hy + 4.8], pal.tooth, ink);
      fb.polyO([hx + 3.4, jy + 1.0, hx + 4.8, jy + 1.2, hx + 4.4, jy - 2.2], pal.tooth, ink);
      fb.polyO([hx + 9.2, hy + 0.4, hx + 10.4, hy + 0.6, hx + 9.8, jy + 0.6, hx + 9.0, jy + 0.2], pal.fur1, ink);
    }
    // head wedge (skull → long snout)
    const head = [
      hx - 6.2, hy - 1.6, hx - 4.0, hy - 7.2, hx + 1.4, hy - 7.6, hx + 6.4, hy - 4.2, hx + 11.0, hy - 1.6, hx + 14.6, hy + 0.2,
      hx + 14.8, hy + 2.0, hx + 10.4, hy + 2.8, hx + 5.6, hy + 3.8, hx + 0.8, hy + 4.4, hx - 4.6, hy + 3.4, hx - 7.2, hy + 1.4,
    ];
    fb.polyO(head, pal.fur1, ink);
    // lit crown + brow ridge + cheek shading
    fb.poly([hx - 3.2, hy - 6.4, hx + 1.4, hy - 6.8, hx + 5.8, hy - 3.8, hx + 10.2, hy - 1.4, hx + 7.4, hy - 1.0, hx + 3.4, hy - 2.8, hx - 0.6, hy - 3.4, hx - 3.6, hy - 2.2], pal.fur2);
    fb.thick(hx - 2.4, hy - 5.8, hx + 2.4, hy - 5.6, 1.2, 1.2, pal.rim, 225);
    fb.poly([hx - 6.4, hy - 0.6, hx - 3.4, hy + 2.6, hx + 0.8, hy + 4.0, hx + 4.4, hy + 3.0, hx + 2.0, hy + 1.2, hx - 2.4, hy + 0.6, hx - 5.0, hy - 1.8], pal.fur0, 230);
    // cheek ruff tufts
    fb.polyO([hx - 5.6, hy - 1.6, hx - 10.4, hy - 0.4, hx - 6.6, hy + 1.6, hx - 9.2, hy + 4.4, hx - 3.6, hy + 3.8], pal.fur1, ink);
    fb.line(hx - 6.2, hy - 0.6, hx - 9.2, hy - 0.2, pal.rim, 200);
    // near ear (big, sharp, tufted)
    fb.polyO([hx + 0.2, hy - 5.8, hx + 3.4, hy - 17.8, hx + 7.6, hy - 4.4], pal.fur1, ink);
    fb.poly([hx + 1.8, hy - 6.6, hx + 3.8, hy - 15.0, hx + 6.0, hy - 5.6], pal.ear);
    fb.poly([hx + 2.8, hy - 7.4, hx + 3.8, hy - 12.4, hx + 4.8, hy - 7.0], pal.earHi, 235);
    fb.thick(hx + 3.6, hy - 14.2, hx + 3.8, hy - 16.6, 1.2, 0.8, pal.rim, 235);
    // snout top light + nose
    fb.thick(hx + 5.4, hy - 2.6, hx + 11.6, hy - 1.0, 1.2, 1.1, pal.fur2, 225);
    fb.diskO(hx + 14.5, hy + 1.0, 1.8, '#0c1020', ink);
    fb.disk(hx + 14.0, hy + 0.4, 0.7, pal.rim, 235);
    fb.line(hx + 12.8, hy - 0.2, hx + 14.8, hy + 0.2, pal.rim, 220);
    // ---- burning eye (red) with glow halo, slit pupil, highlights, angry brow ----
    const ex = hx + 3.6, ey = hy - 1.4;
    if (p.blink > 0.5) { fb.thick(ex - 2.8, ey + 0.5, ex + 2.8, ey + 0.2, 1.4, 1.4, pal.eye); }
    else {
      fb.ell(ex + 0.4, ey, 4.8 + (p.glow || 0) * 1.4, 3.6 + (p.glow || 0) * 1.0, pal.glow, 62 * eyeG);
      fb.disk(ex + 0.3, ey, 3.6 + (p.glow || 0) * 1.2, pal.eyeRim, 70 * eyeG);
      fb.polyO([ex - 3.2, ey + 0.6, ex + 0.4, ey - 2.2, ex + 3.8, ey - 1.0, ex + 3.0, ey + 1.6, ex - 1.0, ey + 2.2], pal.eye, ink);
      fb.poly([ex - 2.0, ey + 0.5, ex + 0.2, ey - 1.4, ex + 2.2, ey - 0.7, ex + 1.6, ey + 0.8, ex - 0.6, ey + 1.2], pal.eyeRim, 225);
      fb.ell(ex + 0.8, ey + 0.1, 0.7, 1.7, '#2a0a14');
      fb.disk(ex + 0.6, ey + 0.2, 1.15, pal.eyeCore);
      fb.disk(ex - 0.9, ey - 0.8, 0.72, P.white);
      fb.thick(ex - 3.6, ey - 1.6, ex + 3.6, ey - 2.6, 1.5, 1.3, ink);
      fb.thick(ex - 2.8, ey - 2.6, ex + 2.2, ey - 3.4, 1.1, 0.9, pal.fur2, 230);
    }
    // cheek mark (lightning scar) + whiskers
    fb.line(hx + 1.4, hy + 1.4, hx + 3.6, hy + 2.2, pal.rim, 210);
    fb.line(hx + 3.6, hy + 2.2, hx + 2.4, hy + 3.4, pal.rim, 190);
    fb.line(hx + 9.6, hy + 1.8, hx + 16.0, hy - 0.6, pal.whisk, 215);
    fb.line(hx + 9.8, hy + 2.6, hx + 16.2, hy + 4.2, pal.whisk, 185);
    fb.line(hx + 9.2, hy + 2.2, hx + 15.6, hy + 7.4, pal.whisk, 160);
    // elite: gold collar + crest
    if (elite) {
      fb.limbO(hx - 6.4, hy + 3.2, hx + 0.6, hy + 4.6, 2.8, 2.8, pal.accent, ink);
      fb.thick(hx - 5.0, hy + 3.0, hx - 0.2, hy + 4.0, 0.9, 0.9, pal.accentHi, 230);
      fb.polyO([hx - 1.4, hy - 6.6, hx - 2.6, hy - 11.2, hx - 0.2, hy - 8.4, hx + 1.0, hy - 12.0, hx + 2.0, hy - 8.2, hx + 4.4, hy - 10.8, hx + 3.8, hy - 6.2], pal.accent, ink);
      fb.disk(hx + 1.0, hy - 7.8, 0.95, pal.accentHi);
    }
    if (p.stars > 0.5) ykStars(fb, hx + 1, hy - 17, 3, p.clock, pal.accent, P.white);
    // lunge speed streaks
    if (p.smear) {
      fb.thick(bx - 14, -19 + cy, bx - 32, -17 + cy, 2.4, 0.6, pal.rim, 170);
      fb.thick(bx - 10, -11 + cy, bx - 28, -9 + cy, 1.9, 0.5, pal.furHi, 165);
      fb.thick(bx - 8, -24 + cy, bx - 22, -25 + cy, 1.5, 0.4, pal.fur3, 140);
    }
  } else if (front) {
    // ================= FRONT =================
    // tail rising behind
    {
      const txp = bx + 12, typ = -30 + cy - (p.tailA || 0) * 8;
      const tp = new Float32Array(15), tw = [2.6, 3.4, 3.0, 2.2, 1.3, 0.5];
      huPts(bx + 4, -10 + cy, bx + 14, -16 + cy - (p.tailA || 0) * 3, txp, typ, tw, tp, 0);
      huRibbon(fb, tp, tw, pal.fur1, ink, pal.fur0, -1, pal.fur3, 1, 0.1, 0.55);
      fb.thick(tp[4], tp[5], tp[10], tp[11], 1.1, 0.7, pal.rim, 215);
      fb.ell(txp - 2, typ + 3, 1.3, 1.8, pal.inkHi, 235);
    }
    // body behind head
    fb.ellO(bx, -11 + cy, 12.5 + Math.max(0, st) * 0.2, 10.5, pal.fur1, ink);
    fb.ell(bx - 3.6, -10.4 + cy, 4.2, 8.0, pal.fur0, 230);
    fb.poly([bx - 8, -16 + cy, bx, -21.4 + cy, bx + 8, -16 + cy, bx + 5.4, -14 + cy, bx, -16.6 + cy, bx - 5.4, -14 + cy], pal.fur2);
    fb.thick(bx - 4, -17.6 + cy, bx + 4.4, -17.6 + cy, 1.3, 1.3, pal.rim, 225);
    // paws
    sumiLeg(fb, bx - 7.6 + (p.legA || 0) * 2.0, cy + 1, by, -Math.max(0, p.legA || 0) * 2.2, pal, false);
    sumiLeg(fb, bx + 7.6 - (p.legB || 0) * 2.0, cy + 1, by, -Math.max(0, p.legB || 0) * 2.2, pal, false);
    // head facing camera
    const hy = -21 + cy - (p.headUp || 0) * 2.0 + (p.headY || 0);
    // ears
    fb.polyO([bx - 9.6, hy - 3.2, bx - 11.0, hy - 16.0, bx - 2.8, hy - 7.4], pal.fur1, ink);
    fb.poly([bx - 8.4, hy - 4.8, bx - 9.4, hy - 13.2, bx - 4.0, hy - 7.6], pal.ear);
    fb.line(bx - 9.0, hy - 6.6, bx - 9.6, hy - 12.2, pal.rim, 205);
    fb.polyO([bx + 9.6, hy - 3.2, bx + 11.0, hy - 16.0, bx + 2.8, hy - 7.4], pal.fur1, ink);
    fb.poly([bx + 8.4, hy - 4.8, bx + 9.4, hy - 13.2, bx + 4.0, hy - 7.6], pal.ear);
    fb.poly([bx + 7.4, hy - 6.2, bx + 8.6, hy - 11.4, bx + 5.2, hy - 7.8], pal.earHi, 235);
    fb.line(bx + 9.0, hy - 6.6, bx + 9.6, hy - 12.2, pal.rim, 225);
    // skull + cheek ruffs
    fb.ellO(bx, hy, 9.2, 7.2, pal.fur1, ink);
    fb.polyO([bx - 8.6, hy - 0.6, bx - 13.0, hy + 1.4, bx - 8.8, hy + 2.6, bx - 12.2, hy + 5.8, bx - 5.4, hy + 5.0], pal.fur1, ink);
    fb.polyO([bx + 8.6, hy - 0.6, bx + 13.0, hy + 1.4, bx + 8.8, hy + 2.6, bx + 12.2, hy + 5.8, bx + 5.4, hy + 5.0], pal.fur1, ink);
    fb.ell(bx, hy - 2.4, 6.4, 2.8, pal.fur2);
    fb.thick(bx - 3.6, hy - 4.6, bx + 3.6, hy - 4.6, 1.3, 1.3, pal.rim, 225);
    // muzzle + brow mask
    fb.ell(bx, hy + 3.4, 4.4, 3.4, pal.fur2);
    fb.ell(bx, hy + 4.4, 3.4, 2.2, pal.fur3, 200);
    fb.poly([bx - 6.6, hy - 2.2, bx, hy - 5.0, bx + 6.6, hy - 2.2, bx + 3.6, hy - 0.4, bx, hy - 2.0, bx - 3.6, hy - 0.4], pal.fur0, 235);
    // eyes: burning red slits with glow
    for (const s of [-1, 1]) {
      const ex = bx + s * 4.2, ey = hy - 0.4;
      if (p.blink > 0.5) fb.thick(ex - 2.6, ey + 0.3, ex + 2.6, ey + 0.3, 1.4, 1.4, pal.eye);
      else {
        fb.ell(ex, ey, 4.4 + (p.glow || 0) * 1.2, 3.4 + (p.glow || 0) * 0.8, pal.glow, 62 * eyeG);
        fb.disk(ex, ey, 3.3 + (p.glow || 0) * 1.0, pal.eyeRim, 65 * eyeG);
        fb.polyO([ex - 2.6, ey + 0.5, ex + s * 0.4, ey - 2.6, ex + s * -2.4, ey - 0.4, ex - s * 1.4, ey + 2.0], pal.eye, ink);
        fb.poly([ex - 1.6, ey + 0.4, ex + s * 0.2, ey - 1.6, ex + s * -1.4, ey - 0.4, ex - s * 0.6, ey + 1.0], pal.eyeRim, 225);
        fb.ell(ex, ey, 0.62, 1.6, '#2a0a14');
        fb.disk(ex, ey + 0.2, 1.0, pal.eyeCore);
        fb.disk(ex - s * 0.8, ey - 0.9, 0.65, P.white);
        fb.thick(ex - s * 2.8, ey - 2.6, ex + s * 2.2, ey - 3.0, 1.4, 1.2, ink);
      }
    }
    // nose + jaw
    fb.diskO(bx, hy + 3.6, 2.0, '#0c1020', ink);
    fb.disk(bx - 0.5, hy + 3.0, 0.75, pal.rim, 235);
    if ((p.jaw || 0) > 0.12) {
      const jw = p.jaw;
      fb.ellO(bx, hy + 6.4 + jw * 1.2, 3.4, 1.8 + jw * 2.0, '#3a1024', ink);
      fb.ell(bx, hy + 6.9 + jw * 1.5, 2.0, 1.0 + jw * 1.1, pal.tongue);
      for (const s of [-1, 1]) {
        fb.polyO([bx + s * 2.8, hy + 4.8, bx + s * 1.4, hy + 4.8, bx + s * 2.1, hy + 7.4], pal.tooth, ink);
        fb.polyO([bx + s * 3.0, hy + 7.6 + jw * 1.6, bx + s * 1.8, hy + 7.6 + jw * 1.6, bx + s * 2.4, hy + 5.4 + jw * 1.4], pal.tooth, ink);
      }
    } else {
      fb.thick(bx - 2.6, hy + 5.4, bx, hy + 6.4, 1.25, 1.25, ink);
      fb.thick(bx, hy + 6.4, bx + 2.6, hy + 5.4, 1.25, 1.25, ink);
      fb.polyO([bx - 2.4, hy + 5.2, bx - 1.2, hy + 5.4, bx - 1.8, hy + 7.6], pal.tooth, ink);
      fb.polyO([bx + 2.4, hy + 5.2, bx + 1.2, hy + 5.4, bx + 1.8, hy + 7.6], pal.tooth, ink);
    }
    // whiskers
    fb.line(bx - 4.6, hy + 4.0, bx - 12.0, hy + 3.0, pal.whisk, 205); fb.line(bx + 4.6, hy + 4.0, bx + 12.0, hy + 3.0, pal.whisk, 205);
    fb.line(bx - 4.4, hy + 4.8, bx - 11.4, hy + 6.6, pal.whisk, 170); fb.line(bx + 4.4, hy + 4.8, bx + 11.4, hy + 6.6, pal.whisk, 170);
    if (elite) { fb.diskO(bx, hy - 5.6, 1.8, pal.accent, ink); fb.disk(bx - 0.5, hy - 6.1, 0.7, pal.accentHi); fb.polyO([bx - 2.6, hy - 7.4, bx - 3.4, hy - 11.4, bx - 0.6, hy - 8.8, bx + 0.4, hy - 11.8, bx + 1.4, hy - 8.6, bx + 3.6, hy - 11.0, bx + 2.8, hy - 7.2], pal.accent, ink); }
    if (p.stars > 0.5) ykStars(fb, bx, hy - 20, 3, p.clock, pal.accent, P.white);
    if (p.smear) { fb.thick(bx - 12, -13 + cy, bx - 28, -11 + cy, 2.1, 0.5, pal.eye, 160); fb.thick(bx + 12, -13 + cy, bx + 28, -11 + cy, 2.1, 0.5, pal.eye, 160); }
  } else {
    // ================= BACK =================
    // haunches + hind legs
    fb.ellO(bx - 9.0 + (p.legB || 0) * 1.8, -6.4 + cy, 4.2, 5.4, pal.fur1, ink);
    fb.ellO(bx + 9.0 - (p.legA || 0) * 1.8, -6.4 + cy, 4.2, 5.4, pal.fur1, ink);
    fb.ell(bx - 9.2 + (p.legB || 0) * 1.8, -5.2 + cy, 2.0, 2.8, pal.fur0);
    fb.ell(bx + 9.2 - (p.legA || 0) * 1.8, -5.2 + cy, 2.0, 2.8, pal.fur0);
    const pl = -1.4 + by - Math.max(0, p.legB || 0) * 1.8, pr = -1.4 + by - Math.max(0, p.legA || 0) * 1.8;
    fb.ellO(bx - 7.6 + (p.legB || 0) * 1.8, pl, 3.4, 2.2, pal.fur2, ink);
    fb.ellO(bx + 7.6 - (p.legA || 0) * 1.8, pr, 3.4, 2.2, pal.fur2, ink);
    fb.line(bx - 8.8 + (p.legB || 0) * 1.8, pl + 0.4, bx - 10.4 + (p.legB || 0) * 1.8, pl + 1.6, pal.tooth, 235);
    fb.line(bx + 8.8 - (p.legA || 0) * 1.8, pr + 0.4, bx + 10.4 - (p.legA || 0) * 1.8, pr + 1.6, pal.tooth, 235);
    // hunched back silhouette
    const bodyR = [
      bx - 11.4, -13.6 + cy, bx - 7.6, -21.6 + cy, bx - 1.6, -25.0 + cy, bx + 4.4, -24.4 + cy, bx + 9.6, -20.4 + cy, bx + 11.6, -13.6 + cy,
      bx + 9.8, -6.6 + cy, bx, -4.4 + cy, bx - 9.8, -6.6 + cy,
    ];
    fb.polyO(bodyR, pal.fur1, ink);
    fb.ell(bx, -7.6 + cy, 7.6, 3.2, pal.fur0);
    fb.ell(bx - 7.0, -12.6 + cy, 2.8, 2.2, pal.fur2); fb.ell(bx + 7.0, -12.6 + cy, 2.8, 2.2, pal.fur2);
    // spine ridge: bold segmented highlight + pale rim
    fb.thick(bx, -19.4 + cy, bx, -5.0 + cy, 3.8, 2.2, pal.fur2);
    fb.thick(bx - 0.4, -18.4 + cy, bx - 0.4, -5.6 + cy, 1.6, 1.0, pal.rim, 225);
    for (let i = 0; i < 4; i++) {
      const sy2 = -17.4 + i * 3.1 + cy;
      fb.thick(bx - 5.0, sy2 + 0.5, bx + 5.0, sy2, 1.3, 1.3, pal.furHi, 215);
      fb.thick(bx - 3.0, sy2 + 1.4, bx + 3.2, sy2 + 1.0, 1.1, 1.1, pal.fur0, 220);
    }
    // hackle tufts along the spine top
    for (let i = 0; i < 3; i++) { const hx = bx - 3 + i * 3, hy = -24.4 + cy + Math.abs(i - 1) * 1.2; fb.polyO([hx - 2.2, hy + 1.8, hx + 0.4, hy - 3.2, hx + 2.4, hy + 2.0], pal.fur2, ink); fb.line(hx + 0.4, hy + 0.6, hx + 0.4, hy - 2.4, pal.rim, 210); }
    // brush tail curling up across the rump
    {
      const tr = p.tailA || 0, tc = p.tailCurl || 0;
      const tp = new Float32Array(21), tw = [3.0, 4.2, 3.8, 3.0, 2.2, 1.5, 0.9, 0.4];
      huPts(bx + 0.6, -9.0 + cy, bx + 8.0 + tr * 3, -14.5 + cy - tc * 0.6, bx + 14.0 + tr * 8 - tc * 2.4, -30.0 + cy - tc * 3.8, tw, tp, 0);
      huRibbon(fb, tp, tw, pal.fur1, ink, pal.fur0, -1, pal.fur3, 1, 0.1, 0.58);
      fb.thick(tp[6], tp[7] - 0.4, tp[12], tp[13] - 0.2, 1.2, 0.9, pal.rim, 220);
      const ttx = bx + 14.0 + tr * 8 - tc * 2.4, tty = -30.0 + cy - tc * 3.8;
      // brush tip: flared bristles + ink drip
      fb.polyO([ttx - 3.0, tty + 2.6, ttx - 4.6, tty - 2.6, ttx - 0.6, tty - 0.6, ttx + 1.0, tty - 5.4, ttx + 3.2, tty - 1.0, ttx + 5.2, tty - 3.4, ttx + 4.0, tty + 2.6], pal.fur1, ink);
      fb.line(ttx - 0.8, tty - 1.2, ttx + 1.4, tty + 2.4, pal.rim, 220);
      fb.line(ttx + 2.6, tty - 1.4, ttx + 3.2, tty + 2.0, pal.fur3, 220);
      fb.ell(ttx + 2.6, tty + 6.0 + ((fi) % 2), 1.2, 1.6, pal.inkHi, 235);
      fb.ell(ttx - 2.0, tty + 8.2, 1.0, 1.3, pal.ink, 225);
    }
    ykDrip(fb, bx - 6.4, -11.6 + cy, 1.0, pal, ink);
    ykDrip(fb, bx + 5.8, -13.4 + cy, 0.9, pal, ink);
    // ears from behind
    const hy = -22 + cy - (p.headUp || 0) * 1.2 + (p.headY || 0);
    fb.polyO([bx - 9.0, hy - 2.8, bx - 10.4, hy - 14.4, bx - 3.2, hy - 6.6], pal.fur1, ink);
    fb.polyO([bx + 9.0, hy - 2.8, bx + 10.4, hy - 14.4, bx + 3.2, hy - 6.6], pal.fur1, ink);
    fb.poly([bx - 8.2, hy - 4.2, bx - 9.0, hy - 11.6, bx - 4.6, hy - 6.4], pal.fur0);
    fb.poly([bx + 8.2, hy - 4.2, bx + 9.0, hy - 11.6, bx + 4.6, hy - 6.4], pal.fur0);
    fb.poly([bx - 6.2, hy - 5.6, bx - 7.0, hy - 10.2, bx - 4.8, hy - 7.0], pal.ear, 235);
    fb.poly([bx + 6.2, hy - 5.6, bx + 7.0, hy - 10.2, bx + 4.8, hy - 7.0], pal.earHi, 235);
    fb.line(bx - 8.4, hy - 5.0, bx - 9.2, hy - 11.0, pal.rim, 200);
    fb.line(bx + 8.4, hy - 5.0, bx + 9.2, hy - 11.0, pal.rim, 220);
    // back of head
    fb.ellO(bx, hy, 8.6, 6.6, pal.fur1, ink);
    fb.ell(bx, hy - 2.0, 6.0, 2.8, pal.fur2);
    fb.thick(bx - 3.6, hy - 2.8, bx + 3.6, hy - 2.8, 1.2, 1.2, pal.rim, 225);
    fb.poly([bx - 6.2, hy + 3.8, bx - 4.2, hy + 6.8, bx - 2.0, hy + 4.6, bx, hy + 7.2, bx + 2.4, hy + 4.4, bx + 4.4, hy + 6.6, bx + 6.2, hy + 3.6], pal.fur1);
    if (elite) { fb.diskO(bx, hy - 5.4, 2.0, pal.accent, ink); fb.disk(bx - 0.6, hy - 6.0, 0.8, pal.accentHi); }
    if (p.stars > 0.5) ykStars(fb, bx, -34 + cy, 3, p.clock, pal.accent, P.white);
    if (p.smear) { fb.thick(bx - 9, -14 + cy, bx - 25, -12 + cy, 2.1, 0.5, pal.eye, 160); fb.thick(bx + 9, -14 + cy, bx + 25, -12 + cy, 2.1, 0.5, pal.eye, 160); }
  }
  if (p.dissolve > 0) {
    fb.erode(p.dissolve, 11);
    const d = p.dissolve;
    for (let i = 0; i < 8; i++) {
      const a = i * 0.9 + 0.4, rad = 9 + d * 16 + (i % 3) * 3;
      fb.ell(bx + Math.cos(a) * rad, -9 + Math.sin(a) * rad * 0.7 - d * 6, 1.6 * (1 - d * 0.5), 1.2, i % 2 ? pal.ink : pal.inkHi, 232);
      if (i % 3 === 0) fb.disk(bx + Math.cos(a) * rad - 1, -10 + Math.sin(a) * rad * 0.7 - d * 6, 0.8, pal.rim, 225);
    }
  }
  fb.polish({ cool: '#b0e4ff', warm: '#ffc27a', ink: '#0c1020', coolK: 0.56, warmK: 0.28 });
}

function sumiLeg(fb, x, cy, groundY, lift, pal, far) {
  const hipY = -8.6 + cy, pawY = -1.6 + groundY + lift;
  const col = far ? pal.fur0 : pal.fur1;
  const kx = x + 1.8, ky = (hipY + pawY) / 2 - 0.6;
  fb.limbO(x, hipY, kx, ky, 3.8, 3.0, col, INK);
  fb.limbO(kx, ky, x + 0.4, pawY - 0.6, 3.0, 2.5, col, INK);
  if (!far) {
    fb.thick(x + 0.8, hipY + 1.2, kx + 0.8, ky - 0.4, 0.9, 0.8, pal.fur3, 220);
    fb.thick(kx + 0.8, ky + 0.4, x + 1.0, pawY - 1.6, 0.9, 0.7, pal.fur2, 210);
  }
  fb.ellO(x + 1.4, pawY - 0.2, 2.8, 1.9, far ? pal.fur1 : pal.fur2, INK);
  if (!far) {
    fb.line(x + 2.4, pawY + 0.6, x + 4.6, pawY + 0.2, pal.tooth, 240);
    fb.line(x + 0.8, pawY - 0.8, x + 2.4, pawY - 1.2, pal.rim, 210);
  }
}

ACTORS.sumi = {
  cw: 168, ch: 116, ox: 84, oy: 84,
  base: SUMI_BASE,
  clips: compileActor({ base: SUMI_BASE, clips: SUMI_CLIPS }),
  draw(fb, p, pose, view, face) { drawSumi(fb, p, view, pose, face); },
  variantKey(pose) { return pose.elite ? '1' : '0'; },
};
