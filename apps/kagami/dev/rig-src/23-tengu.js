// ===========================================================================
// YOKAI 6 — TENGU GALE, winged crow-goblin (~50px, wind fan & red mask)
// ===========================================================================
const TEN_PAL = {
  f0: '#0c1024', f1: '#222c52', f2: '#3e5088', f3: '#88a8e0',
  m0: '#8a1c2c', m1: '#d63a3f', m2: '#ff6a62', mHi: '#ffb49a',
  eye: '#ffd45a', eyeHi: '#fff6d0', pupil: '#1a0f14',
  h0: '#9aa8c8', h1: '#dbe4f6', h2: '#ffffff',
  gold: '#f6c453', goldHi: '#ffe9a8', gold0: '#8a5a1e',
  fan: '#f4efe4', fan0: '#c2bcae', fanR: '#d63a3f', fanRHi: '#ff7a6a', fanR0: '#8a1c2c',
  handle: '#6b4a22', handleHi: '#b07a38',
  leg0: '#3a3c52', leg1: '#6c7088', legHi: '#b0b8d0', claw: '#f6f0d8',
  sash: '#f6f1e6', sash0: '#b9c0d0', ink: '#1a1430', gust: '#b6ffe6', gust0: '#4bbd8c',
  tooth: '#fff6e0', tongue: '#e8484c',
};
const TEN_PAL_E = Object.assign({}, TEN_PAL, {
  m1: '#c0303a', m2: '#ff8a5a', fan: '#ffe9a8', fanR: '#ff5a5f', f2: '#3e3a7a', f3: '#a08cff', f1: '#1c1c4a', gust: '#ffd27a', gust0: '#ff8f42',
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

function tenWing(fb, px, py, S, F, pal, ink, back) {
  // crow wing: 5 blade feathers fanning from shoulder
  const n = 5;
  const baseAng = -2.05 - S * 0.55 + F * 0.38 + (back ? -0.12 : 0.06);
  for (let i = n - 1; i >= 0; i--) {
    const k = i / (n - 1);
    const ang = baseAng + k * (0.5 + S * 0.95);
    const len = (10 + S * 16) * (0.72 + 0.32 * Math.sin((k * 0.8 + 0.25) * Math.PI)) * (back ? 0.92 : 1);
    const bw = 2.6 + S * 1.0;
    const tipx = px + Math.cos(ang) * len, tipy = py + Math.sin(ang) * len + F * 2.5 * k;
    const nx = -Math.sin(ang), ny = Math.cos(ang);
    const midx = px + Math.cos(ang) * len * 0.55, midy = py + Math.sin(ang) * len * 0.55 + 1.2;
    const feather = [px + nx * 1.6, py + ny * 1.6, midx + nx * bw, midy + ny * bw, tipx, tipy, midx - nx * bw * 0.8, midy - ny * bw * 0.8, px - nx * 1.6, py - ny * 1.6];
    fb.polyO(feather, back ? pal.f0 : pal.f1, ink);
    // feather edge highlight + blue sheen tip
    fb.thick(midx + nx * bw * 0.55, midy + ny * bw * 0.55, tipx - Math.cos(ang) * 2.2, tipy - Math.sin(ang) * 2.2, 1.2, 0.7, back ? pal.f1 : pal.f2);
    fb.thick(tipx - Math.cos(ang) * 4.4, tipy - Math.sin(ang) * 4.4, tipx - Math.cos(ang) * 0.8, tipy - Math.sin(ang) * 0.8, 1.3, 0.8, pal.f3);
  }
}

function drawTengu(fb, p, view, pose) {
  const pal = (pose && pose.elite) ? TEN_PAL_E : TEN_PAL, ink = INK;
  const elite = pose && pose.elite;
  const fi = p._fi || 0;
  const ns = view === 1 ? 1 : view === 2 ? -1 : 0;
  const bx = p.x + p.rumble, by = p.lift, cy = by + p.crouch * 0.8, st = 0;
  fb.ell(bx * 0.5, 1.8, 14, 3.6, C('#04060d'), 120);
  if (p.swirl > 0.05) {
    const s = p.swirl;
    fb.arc(bx, 5, 22 * s, 0.2, 2.8, 2.2, pal.f2, 210);
    fb.arc(bx, 5, 13 * s, 3.3, 5.7, 1.9, pal.gust, 190);
    fb.arc(bx, 5, 26 * s, 0.9, 2.2, 1.4, pal.gust0, 170);
  }
  const shX = bx + 1, shY = -30 + cy; // shoulder pivot for wings
  if (ns === 0) {
    // ---- side view ----
    // far wing
    tenWing(fb, shX - 2, shY - 2, p.wingS * 0.92, -p.wingF, pal, ink, true);
    // bird legs
    const hipY = -15 + cy, pawY = -1.4 + by;
    for (const [lx, sw, far] of [[bx - 2, p.legB, true], [bx + 3, p.legA, false]]) {
      const fx = lx + sw * 3.6, fy = pawY - Math.max(0, sw) * 2.6;
      fb.limbO(lx, hipY, lx - 1.4 + sw * 1.6, hipY + 7, 5.0, 4.2, far ? pal.f0 : pal.f1, ink);
      fb.limbO(lx - 1.4 + sw * 1.6, hipY + 7, fx, fy - 1.4, 2.4, 2.0, far ? pal.leg0 : pal.leg1, ink);
      fb.thick(lx - 1.0 + sw * 1.6, hipY + 8, fx - 0.4, fy - 2.4, 0.8, 0.7, far ? pal.leg1 : pal.legHi);
      // talons (3 toes)
      for (let t = -1; t <= 1; t++) {
        fb.thick(fx, fy - 1.2, fx + 3.6 + t * 1.2, fy + 0.6, 1.8, 1.0, pal.claw);
        fb.line(fx + 2.4 + t * 1.0, fy - 0.2, fx + 3.8 + t * 1.2, fy + 0.8, ink);
      }
      fb.line(fx - 2.2, fy - 1.0, fx - 4.2, fy + 0.4, pal.claw);
    }
    // body (feathered cloak)
    const body = [
      bx - 8, -18 + cy, bx - 7, -28 + cy, bx - 2, -35 + cy, bx + 5, -36 + cy, bx + 10, -30 + cy,
      bx + 10, -20 + cy, bx + 6, -13 + cy, bx - 1, -12 + cy, bx - 6, -13 + cy, bx - 9, -15 + cy,
    ];
    fb.polyO(body, pal.f1, ink);
    fb.poly([bx - 8, -16 + cy, bx - 7, -27 + cy, bx - 3, -34 + cy, bx - 1, -30 + cy, bx - 4, -24 + cy, bx - 4, -16 + cy], pal.f0);
    fb.poly([bx + 5, -35 + cy, bx + 9, -30 + cy, bx + 9, -23 + cy, bx + 6, -26 + cy, bx + 4.6, -31 + cy], pal.f2);
    fb.thick(bx + 1, -33 + cy, bx + 6.4, -29 + cy, 1.3, 1.4, pal.f3);
    // feather hem tufts
    for (let i = 0; i < 4; i++) { const hx = bx - 6 + i * 4.2, hy = -13 + cy + (i % 2) * 0.8; fb.polyO([hx - 2, hy - 1, hx + 2, hy - 1, hx + 0.6, hy + 4.2 + (i % 2) * 1.2, hx - 1.0, hy + 2.6], i === 0 ? pal.f0 : pal.f1, ink); }
    // white sash + shoulder plate
    fb.limbO(bx - 5, -24 + cy, bx + 8, -25 + cy, 2.8, 2.8, pal.sash, ink);
    fb.thick(bx - 2, -23.2 + cy, bx + 4, -24.2 + cy, 1.2, 1.2, pal.sash0);
    fb.polyO([bx + 1, -33 + cy, bx + 7, -35 + cy, bx + 11, -31 + cy, bx + 7, -28 + cy, bx + 2, -29 + cy], elite ? pal.gold : pal.f2, ink);
    fb.thick(bx + 3.4, -32.6 + cy, bx + 8, -32.6 + cy, 1.2, 1.2, elite ? pal.goldHi : pal.f3);
    // off arm
    const oax = bx + 3 + p.offArmX, oay = -28 + cy + p.offArmY;
    fb.limbO(bx + 2, -27 + cy, oax, oay, 5.6, 4.6, pal.f1, ink);
    fb.diskO(oax, oay, 2.8, pal.leg1, ink);
    // head: red mask + long nose + white mane
    const hx = bx + 10 + p.headX, hy = -40 + cy + p.headY;
    // mane (back)
    fb.polyO([hx - 4, hy - 5, hx - 12, hy - 8, hx - 8.4, hy - 3.4, hx - 14.4, hy - 2.3, hx - 8.4, hy + 0.6, hx - 12.6, hy + 4.6, hx - 5.6, hy + 4.0, hx - 6.6, hy + 8.0, hx - 1.6, hy + 5.4], pal.h1, ink);
    fb.poly([hx - 6, hy - 5.2, hx - 10.6, hy - 6.8, hx - 7.6, hy - 3.2, hx - 8.6, hy - 0.6, hx - 4.6, hy - 1.2], pal.h2);
    fb.poly([hx - 7.4, hy + 1.6, hx - 10.4, hy + 2.6, hx - 6.4, hy + 3.4, hx - 4.4, hy + 2.2], pal.h0);
    // head base (mask)
    fb.ellO(hx, hy, 6.6, 6.0, pal.m1, ink);
    fb.ell(hx - 2.2, hy + 2.6, 4.2, 2.8, pal.m0);
    fb.ell(hx + 1.8, hy - 2.2, 3.6, 2.4, pal.m2);
    // long nose (protrudes forward-down)
    fb.polyO([hx + 3.4, hy - 1.6, hx + 14.6, hy + 1.4, hx + 15.0, hy + 2.8, hx + 4.2, hy + 2.8], pal.m1, ink);
    fb.thick(hx + 4.6, hy - 0.8, hx + 12.6, hy + 1.2, 1.8, 1.2, pal.m2);
    fb.disk(hx + 14.6, hy + 2.0, 1.1, pal.m0);
    // nose ring (elite) or highlight
    if (elite) { fb.diskO(hx + 12.2, hy + 3.6, 1.7, pal.gold, ink); fb.disk(hx + 12.2, hy + 3.6, 0.7, pal.m0); }
    // eye
    const ex = hx + 2.6, ey = hy - 1.6;
    if (p.blink > 0.5) fb.thick(ex - 2.4, ey + 0.2, ex + 2.4, ey + 0.2, 1.4, 1.4, ink);
    else {
      fb.polyO([ex - 3.0, ey + 0.2, ex + 0.2, ey - 2.4, ex + 3.0, ey - 0.2, ex + 1.4, ey + 1.8, ex - 1.6, ey + 1.8], pal.eye, ink);
      fb.thick(ex + 0.6, ey - 1.6, ex + 0.4, ey + 1.4, 1.3, 1.3, pal.pupil);
      fb.disk(ex - 0.8, ey - 0.5, 0.8, P.white);
    }
    // angry brow
    fb.thick(hx - 2.4, hy - 3.6, hx + 5.0, hy - 2.2, 1.6, 1.4, ink);
    // mouth / beak
    if (p.jaw > 0.15) {
      const jy = hy + 4.4;
      fb.polyO([hx + 1.6, jy - 1.0, hx + 9.4, jy - 0.4, hx + 8.6, jy + 2.4 + p.jaw * 3.4, hx + 4.4, jy + 3.0 + p.jaw * 2.6, hx + 1.4, jy + 2.2], '#3a1020', ink);
      fb.poly([hx + 3.4, jy + 1.6 + p.jaw * 1.2, hx + 7.6, jy + 1.8 + p.jaw * 1.2, hx + 6.6, jy + 2.6 + p.jaw * 2.0, hx + 4.2, jy + 2.6 + p.jaw * 1.8], pal.tongue);
      fb.polyO([hx + 7.0, jy - 0.4, hx + 8.8, jy - 0.2, hx + 8.2, jy + 1.8], pal.tooth, ink);
      fb.polyO([hx + 2.6, jy - 0.8, hx + 4.2, jy - 0.8, hx + 3.6, jy + 1.4], pal.tooth, ink);
      fb.polyO([hx + 4.6, jy + 2.4 + p.jaw * 2.2, hx + 5.8, jy + 2.4 + p.jaw * 2.2, hx + 5.2, jy + 0.8 + p.jaw * 2.0], pal.tooth, ink);
    } else {
      fb.thick(hx + 2.8, hy + 4.0, hx + 8.8, hy + 3.4, 1.2, 1.1, ink);
      fb.poly([hx + 7.4, hy + 3.8, hx + 8.8, hy + 3.6, hx + 8.2, hy + 5.4], pal.tooth);
    }
    // black tokin cap + gold ball
    fb.polyO([hx - 2.6, hy - 5.2, hx - 1.6, hy - 8.2, hx + 2.2, hy - 8.4, hx + 3.4, hy - 5.4], ink, ink);
    fb.diskO(hx + 0.6, hy - 8.6, 1.7, pal.gold, ink); fb.disk(hx + 0.1, hy - 9.1, 0.6, pal.goldHi);
    // near wing (in front of body, behind arm)
    tenWing(fb, shX + 3, shY, p.wingS, p.wingF, pal, ink, false);
    // fan arm + fan
    const fax = bx + 2 + p.fanArmX + 0, fay = shY + 2 + p.fanArmY;
    fb.limbO(bx + 4, shY + 1, fax, fay, 5.0, 4.0, pal.f1, ink);
    const fa = p.fanA * Math.PI / 180;
    const fx = fax + Math.cos(fa) * 9.5, fy = fay + Math.sin(fa) * 9.5;
    // handle
    fb.limbO(fax - Math.cos(fa) * 3, fay - Math.sin(fa) * 3, fx, fy, 2.0, 2.0, pal.handle, ink);
    fb.thick(fax - Math.cos(fa) * 2, fay - Math.sin(fa) * 2, fx - Math.cos(fa) * 2, fy - Math.sin(fa) * 2, 0.8, 0.8, pal.handleHi);
    // fan disk (scales with fanS for big windup/strike silhouettes)
    const fs = p.fanS || 1;
    fb.diskO(fx, fy, 7.6 * fs, pal.fan, ink);
    fb.disk(fx + 0.8 * fs, fy + 1.0 * fs, 6.4 * fs, pal.fan0);
    fb.disk(fx - 0.4 * fs, fy - 0.6 * fs, 6.0 * fs, pal.fan);
    // rising sun / wind motif
    fb.diskO(fx - 0.2, fy - 0.2, 3.4 * fs, pal.fanR, ink);
    fb.disk(fx - 0.8 * fs, fy - 0.8 * fs, 2.0 * fs, pal.fanRHi);
    fb.arc(fx, fy, 5.4 * fs, 0.3, 1.6, 1.2, pal.fanR0, 230);
    fb.arc(fx, fy, 5.4 * fs, 3.5, 4.8, 1.2, pal.fanR0, 230);
    // rim studs
    for (let i = 0; i < 5; i++) { const a = i * 1.257 + 0.4; fb.disk(fx + Math.cos(a) * 6.4 * fs, fy + Math.sin(a) * 6.4 * fs, 0.9, pal.gold); }
    if (elite) fb.diskO(fx, fy, 1.4, pal.goldHi, ink);
    // gripping hand over handle
    fb.diskO(fax, fay, 2.9, pal.leg1, ink);
    fb.disk(fax - 0.7, fay - 0.8, 1.1, pal.legHi);
    // gust fx during windup/strike
    if (p.gust > 0.05) {
      const g = p.gust;
      for (let i = 0; i < 3; i++) {
        const rr = 6 + i * 5, a0 = fi * 0.5 + i * 2.1 + (p.fanA < 0 ? -1.2 : 0.4);
        const gx = p.fanA < 0 ? fx - 2 : fx + 4, gy = p.fanA < 0 ? fy - 4 : fy + 6;
        fb.arc(gx, gy, rr, a0, a0 + 1.6, 1.7, i === 1 ? P.white : pal.gust, 190 * g);
        if (i === 0) fb.arc(gx, gy, rr + 4, a0 + 2.4, a0 + 3.4, 1.3, pal.gust0, 170 * g);
      }
      if (p.gust > 0.6) { fb.glint(fx + (p.fanA < 0 ? 0 : 8), fy + (p.fanA < 0 ? -8 : 8), 4 + p.gust * 2, pal.gust, P.white); }
    }
  } else if (ns === 1) {
    // ---- front view ----
    tenWing(fb, bx - 7, -31 + cy, p.wingS, p.wingF, pal, ink, true);
    tenWing(fb, bx + 7, -31 + cy, p.wingS, -p.wingF, pal, ink, true);
    // legs
    for (const s of [-1, 1]) {
      const lx = bx + s * 4, fx = lx + s * (p.legA * s > 0 ? 2.4 : 1.2), fy = -1.4 + by - Math.max(0, s * p.legA) * 2.2;
      fb.limbO(lx, -15 + cy, lx + s * 1.2, -8 + cy, 5.0, 4.0, pal.f1, ink);
      fb.limbO(lx + s * 1.2, -8 + cy, fx, fy - 1.4, 2.4, 2.0, pal.leg1, ink);
      for (let t = -1; t <= 1; t++) fb.thick(fx, fy - 1.2, fx + t * 2.2, fy + 0.6, 1.8, 1.0, pal.claw);
    }
    // body
    fb.ellO(bx, -25 + cy, 10, 12, pal.f1, ink);
    fb.ell(bx, -20 + cy, 6.4, 6.0, pal.f2);
    for (let i = 0; i < 5; i++) { const hx = bx - 8 + i * 4; fb.polyO([hx - 2, -14 + cy, hx + 2, -14 + cy, hx + 0.5, -9.4 + cy + (i % 2), hx - 1, -11 + cy], i % 2 ? pal.f1 : pal.f0, ink); }
    fb.limbO(bx - 8, -25 + cy, bx + 8, -25 + cy, 2.6, 2.6, pal.sash, ink);
    // head
    const hx = bx + p.headX, hy = -40 + cy + p.headY;
    fb.polyO([hx - 5, hy - 5, hx - 10, hy - 8.4, hx - 7, hy - 3.4, hx - 11, hy - 1.4, hx - 6.4, hy + 0.4, hx - 8.6, hy + 4, hx - 3.4, hy + 3.4], pal.h1, ink);
    fb.polyO([hx + 5, hy - 5, hx + 10, hy - 8.4, hx + 7, hy - 3.4, hx + 11, hy - 1.4, hx + 6.4, hy + 0.4, hx + 8.6, hy + 4, hx + 3.4, hy + 3.4], pal.h1, ink);
    fb.ellO(hx, hy, 6.8, 6.0, pal.m1, ink);
    fb.ell(hx, hy + 2.6, 4.4, 2.6, pal.m0);
    fb.ell(hx, hy - 2.2, 4.4, 2.4, pal.m2);
    // nose protruding toward camera (foreshortened drop)
    fb.ellO(hx, hy + 2.4, 2.8, 3.8, pal.m1, ink);
    fb.ell(hx - 0.8, hy + 1.6, 1.2, 1.8, pal.m2);
    if (elite) fb.diskO(hx, hy + 6.0, 1.7, pal.gold, ink);
    for (const s of [-1, 1]) {
      const ex = hx + s * 3.9, ey = hy - 1.6;
      if (p.blink > 0.5) fb.thick(ex - 2.2, ey, ex + 2.2, ey, 1.4, 1.4, ink);
      else { fb.polyO([ex - 2.4, ey, ex, ey - 2.4, ex + 2.4, ey - 0.6, ex + 1.4, ey + 1.6, ex - 1.4, ey + 1.6], pal.eye, ink); fb.thick(ex, ey - 1.2, ex, ey + 1.2, 1.2, 1.2, pal.pupil); fb.disk(ex - 0.7, ey - 0.4, 0.7, P.white); }
      fb.thick(ex - s * 2.6, ey - 3.2, ex + s * 2.2, ey - 3.8, 1.5, 1.4, ink);
    }
    if (p.jaw > 0.15) { fb.ellO(hx, hy + 5.0 + p.jaw * 0.6, 3.0, 1.6 + p.jaw * 1.8, '#3a1020', ink); fb.ell(hx, hy + 5.6 + p.jaw, 1.9, 0.9 + p.jaw, pal.tongue); fb.polyO([hx - 2.4, hy + 3.8, hx - 1.0, hy + 3.8, hx - 1.7, hy + 5.8], pal.tooth, ink); fb.polyO([hx + 2.4, hy + 3.8, hx + 1.0, hy + 3.8, hx + 1.7, hy + 5.8], pal.tooth, ink); }
    else fb.thick(hx - 2.2, hy + 4.6, hx + 2.2, hy + 4.6, 1.2, 1.2, ink);
    fb.polyO([hx - 2.6, hy - 5.2, hx - 1.6, hy - 8.2, hx + 2.2, hy - 8.4, hx + 3.4, hy - 5.4], ink, ink);
    fb.diskO(hx + 0.4, hy - 8.6, 1.7, pal.gold, ink); fb.disk(hx - 0.1, hy - 9.1, 0.6, pal.goldHi);
    // near wings (front)
    tenWing(fb, bx - 9, -30 + cy, p.wingS, p.wingF, pal, ink, false);
    tenWing(fb, bx + 9, -30 + cy, p.wingS, -p.wingF, pal, ink, false);
    // fan arm (right)
    const fax = bx + 8 + p.fanArmX * 0.7, fay = -28 + cy + p.fanArmY;
    fb.limbO(bx + 8, -27 + cy, fax, fay, 5.0, 4.0, pal.f1, ink);
    const fa = p.fanA * Math.PI / 180, fx = fax + Math.cos(fa) * 9.5 * 0.6, fy = fay - 9.5;
    const fsf = p.fanS || 1;
    fb.limbO(fax, fay, fx, fy, 2.0, 2.0, pal.handle, ink);
    fb.diskO(fx, fy, 7.6 * fsf, pal.fan, ink); fb.disk(fx + 0.6 * fsf, fy + 0.8 * fsf, 6.2 * fsf, pal.fan0); fb.disk(fx - 0.4 * fsf, fy - 0.4 * fsf, 6.0 * fsf, pal.fan);
    fb.diskO(fx, fy, 3.2 * fsf, pal.fanR, ink); fb.disk(fx - 0.6 * fsf, fy - 0.6 * fsf, 1.8 * fsf, pal.fanRHi);
    fb.diskO(fax, fay, 2.9, pal.leg1, ink);
    // off arm (left) fist
    const oax = bx - 8 + p.offArmX * 0.7, oay = -27 + cy + p.offArmY;
    fb.limbO(bx - 8, -26 + cy, oax, oay, 5.2, 4.2, pal.f1, ink);
    fb.diskO(oax, oay, 2.8, pal.leg1, ink);
    if (p.gust > 0.05) { for (let i = 0; i < 3; i++) { const rr = 8 + i * 5, a0 = fi * 0.5 + i * 2.1; fb.arc(bx, -26 + cy, rr, a0, a0 + 1.5, 1.6, i === 1 ? P.white : pal.gust, 180 * p.gust); } }
  } else {
    // ---- back view ----
    tenWing(fb, bx - 8, -31 + cy, p.wingS, p.wingF, pal, ink, false);
    tenWing(fb, bx + 8, -31 + cy, p.wingS, -p.wingF, pal, ink, false);
    for (const s of [-1, 1]) {
      const lx = bx + s * 4, fx = lx + s * 1.4, fy = -1.4 + by - Math.max(0, -s * p.legA) * 2.2;
      fb.limbO(lx, -15 + cy, lx + s * 1.2, -8 + cy, 5.0, 4.0, pal.f0, ink);
      fb.limbO(lx + s * 1.2, -8 + cy, fx, fy - 1.4, 2.4, 2.0, pal.leg0, ink);
      for (let t = -1; t <= 1; t++) fb.thick(fx, fy - 1.2, fx + t * 2.2, fy + 0.6, 1.8, 1.0, pal.claw);
    }
    fb.ellO(bx, -25 + cy, 10, 12, pal.f0, ink);
    fb.poly([bx - 8, -32 + cy, bx, -37 + cy, bx + 8, -32 + cy, bx + 6, -24 + cy, bx, -28 + cy, bx - 6, -24 + cy], pal.f1);
    for (let i = 0; i < 5; i++) { const hx = bx - 8 + i * 4; fb.polyO([hx - 2, -14 + cy, hx + 2, -14 + cy, hx + 0.5, -9.4 + cy + (i % 2), hx - 1, -11 + cy], pal.f0, ink); }
    fb.limbO(bx - 8, -25 + cy, bx + 8, -25 + cy, 2.6, 2.6, pal.sash0, ink);
    // head from behind: white mane + cap
    const hx = bx + p.headX, hy = -40 + cy + p.headY;
    fb.polyO([hx - 6, hy - 5, hx - 11, hy - 8, hx - 7.6, hy - 3, hx - 11.4, hy, hx - 6.4, hy + 1.4, hx - 8.6, hy + 5, hx - 3.4, hy + 4.2, hx - 2.4, hy + 7.4, hx, hy + 4.4, hx + 2.4, hy + 7.4, hx + 3.4, hy + 4.2, hx + 8.6, hy + 5, hx + 6.4, hy + 1.4, hx + 11.4, hy, hx + 7.6, hy - 3, hx + 11, hy - 8, hx + 6, hy - 5], pal.h1, ink);
    fb.poly([hx - 5, hy - 2, hx, hy - 5.4, hx + 5, hy - 2, hx + 3.6, hy + 2.6, hx, hy + 0.4, hx - 3.6, hy + 2.6], pal.h2);
    fb.ellO(hx, hy - 1, 5.2, 3.8, pal.h0, ink);
    fb.polyO([hx - 2.6, hy - 4.6, hx - 1.6, hy - 8.0, hx + 2.2, hy - 8.2, hx + 3.2, hy - 4.8], ink, ink);
    fb.diskO(hx + 0.3, hy - 8.3, 1.7, pal.gold, ink);
    tenWing(fb, bx - 9, -30 + cy, p.wingS * 0.95, p.wingF, pal, ink, true);
    tenWing(fb, bx + 9, -30 + cy, p.wingS * 0.95, -p.wingF, pal, ink, true);
    // fan peeks on right
    const fx = bx + 20, fy = -34 + cy + p.fanArmY * 0.5;
    const fsb = p.fanS || 1;
    fb.diskO(fx, fy, 6.6 * fsb, pal.fan, ink); fb.diskO(fx, fy, 2.8 * fsb, pal.fanR, ink);
  }
  if (p.stars > 0.5) ykStars(fb, bx + p.headX, -52 + cy + p.headY, 3, p.clock, pal.gold, P.white);
  if (p.dissolve > 0) {
    fb.erode(p.dissolve, 47);
    for (let i = 0; i < 10; i++) {
      const a = i * 0.66 + 0.2, rad = 9 + p.dissolve * 18 + (i % 3) * 3;
      const px = bx + Math.cos(a) * rad, py = -26 + cy + Math.sin(a) * rad * 0.8 - p.dissolve * 8;
      fb.poly([px - 3.2, py, px + 3.2, py - 1.3, px + 1.6, py + 0.6, px + 2.6, py + 2.2, px, py + 1.0, px - 2.6, py + 2.0, px - 1.8, py + 0.6], i % 2 ? pal.h2 : pal.f2, 240);
      if (i % 3 === 0) fb.disk(px - 2, py - 2, 1.3, pal.gold, 235);
    }
  }
}

ACTORS.tengu = {
  cw: 132, ch: 108, ox: 66, oy: 82,
  base: TEN_BASE,
  clips: compileActor({ base: TEN_BASE, clips: TEN_CLIPS }),
  draw(fb, p, pose, view, face) { drawTengu(fb, p, view, pose); },
  variantKey(pose) { return pose.elite ? '1' : '0'; },
};
