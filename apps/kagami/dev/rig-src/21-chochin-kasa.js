// ===========================================================================
// YOKAI 2 — CHOCHIN, the lantern imp (~40px, floats)
// ===========================================================================
const CHO_PAL = {
  p0: '#d87a2e', p1: '#ffbe5a', p2: '#ffe08a', p3: '#fff4c8',
  cap: '#1a1428', capHi: '#3a2c52', gold: '#f6c453', goldHi: '#ffe9a8',
  fire0: '#ff6a2a', fire1: '#ff9a3a', fire2: '#ffd05a', fire3: '#fff8e0',
  mouth: '#2a0e1e', throat0: '#7a1e1e', throat1: '#ff7a2a', tongue: '#e8484c', tongueHi: '#ff8a8a',
  tooth: '#fff6e0', ink: '#1a1430', inkHi: '#3a2c6a', tail: '#2a1e4a',
  eye: '#fff8e0', eyeRim: '#ffcf5a', tassel: '#d63a3f',
};
const CHO_PAL_E = Object.assign({}, CHO_PAL, {
  p1: '#ffd27a', p2: '#ffe9a8', cap: '#2a1430', gold: '#ffe9a8',
  tassel: '#ff5a5f', ink: '#2a1438', inkHi: '#7a3a6a',
});

const CHO_BASE = {
  x: 0, lift: 0, bob: 0, sway: 0, lean: 0, swell: 0, deflate: 0, mouth: 0, tongue: 0.25,
  flame: 1, glow: 0, tailA: 0.2, armL: 0, armR: 0, burst: 0, stars: 0, clock: 0, dissolve: 0, blink: 0, spin: 0,
};

const CHO_CLIPS = {
  rise: {
    dur: 0.42,
    keys: [
      K(0, { lift: -16, deflate: 0.45, flame: 0.2, mouth: 0, tongue: 0.1, swell: 0, swirl: 1, stars: 0, dissolve: 0, glow: 0, burst: 0 }),
      K(10, { lift: -7, deflate: 0.1, flame: 0.75, swell: 0.5, tongue: 0.3, swirl: 0.6, mouth: 0.15 }, 'out'),
      K(18, { lift: -3, deflate: 0, flame: 1.1, swell: 0.65, swirl: 0.2, mouth: 0.3 }, 'out'),
      K(25, { lift: 0, deflate: 0, flame: 1, swell: 0.2, swirl: 0, mouth: 0.1, tongue: 0.25 }),
    ],
  },
  chase: {
    loop: true, cycle: 0.8, fps: 15,
    keys: [
      K(0.0, { bob: 1, sway: -1, tailA: -0.5, tongue: 0.3, flame: 1, mouth: 0.15, armL: -1, armR: 1, stars: 0, dissolve: 0 }),
      K(0.25, { bob: -0.4, sway: 0.5, tailA: 0.3, tongue: 0.5, flame: 1.3, mouth: 0.35, armL: 1, armR: -1 }),
      K(0.5, { bob: -1, sway: 1, tailA: 0.8, tongue: 0.25, flame: 0.9, mouth: 0.1, armL: 0, armR: 0 }),
      K(0.75, { bob: -0.3, sway: 0, tailA: 0.0, tongue: 0.45, flame: 1.25, mouth: 0.3, armL: -1, armR: 1 }),
      K(1.0, { bob: 1, sway: -1, tailA: -0.5, tongue: 0.3, flame: 1, mouth: 0.15, armL: -1, armR: 1 }),
    ],
  },
  windup: {
    dur: 0.62,
    keys: [
      K(0, { x: 0, lift: 0, lean: 0, sway: 0, swell: 0, deflate: 0, mouth: 0.15, tongue: 0.25, flame: 1, glow: 0, tailA: 0.2, armL: 0, armR: 0, burst: 0, swirl: 0 }),
      // compress / puff down into a tight hot parcel: body shrinks, tongue
      // retracts, flame dies down, hands pull in, embers gather in the throat.
      K(6, { lift: 1.4, swell: -0.6, deflate: 0.34, mouth: 0.05, tongue: 0.06, flame: 0.5, glow: 0.3, lean: 0, sway: 0, armL: 1.5, armR: 1.5, tailA: 0.1, burst: 0 }, 'out'),
      K(12, { lift: 2.2, swell: -0.95, deflate: 0.52, mouth: 0.12, tongue: 0.05, flame: 0.36, glow: 0.8, lean: -1, sway: -1, armL: 2.5, armR: 2.5, tailA: -0.1 }, 'out'),
      K(24, { lift: 2.6, swell: -1.05, deflate: 0.58, mouth: 0.18, tongue: 0.05, flame: 0.38, glow: 1, lean: -2, sway: -1.6, armL: 2.8, armR: 2.8, tailA: -0.2 }),
      K(37, { lift: 2.4, swell: -1.0, deflate: 0.56, mouth: 0.34, tongue: 0.1, flame: 0.52, glow: 1, lean: -2.4, sway: -2, armL: 2.8, armR: 2.8, tailA: -0.25 }),
    ],
  },
  strike: {
    dur: 0.12,
    keys: [
      K(0, { swell: -0.95, deflate: 0.54, mouth: 0.2, tongue: 0.1, flame: 0.5, glow: 1, lean: -2, lift: 2.2, burst: 0, swirl: 0, sway: -1.5, armL: 2.6, armR: 2.6, tailA: -0.2, x: 0 }),
      // 2 frame snap: puffs huge and bursts with radial flame, tongue snaps out
      K(2, { swell: 1.95, deflate: 0, mouth: 1.15, lean: 5, lift: -3.6, glow: 0.45, burst: 1.75, tongue: 0.5, flame: 2.6, armL: 5, armR: 5, sway: 0.5, tailA: 0.6 }, 'lin'),
      K(4, { swell: 1.7, deflate: 0, mouth: 1.0, lean: 5.6, lift: -2.6, glow: 0.3, burst: 1.35, tongue: 0.65, flame: 2.2, armL: 5, armR: 5 }, 'lin'),
      K(7, { swell: 0.25, deflate: 0.05, mouth: 0.55, lean: 2, lift: -0.5, glow: 0, burst: 0.5, tongue: 0.4, flame: 1.15, armL: 1.5, armR: 1.5 }),
    ],
  },
  recover: {
    dur: 0.55,
    keys: [
      K(0, { deflate: 0.35, mouth: 0.4, tongue: 1.0, flame: 0.4, lean: 1, lift: 0, glow: 0, swell: 0, sway: 1, burst: 0, swirl: 0, armL: -2, armR: -2 }),
      K(8, { deflate: 0.42, tongue: 1.25, flame: 0.3, sway: 1.6, mouth: 0.3, lean: 0, armL: -3, armR: -3 }, 'out'),
      K(16, { deflate: 0.25, tongue: 0.8, flame: 0.65, sway: 0.8, mouth: 0.2, armL: -1, armR: -1 }),
      K(24, { deflate: 0.05, tongue: 0.35, flame: 0.95, sway: 0.1, mouth: 0.12, armL: 0, armR: 0 }),
      K(33, { deflate: 0, tongue: 0.25, flame: 1, sway: 0, mouth: 0.15, armL: 0, armR: 0, lean: 0, lift: 0 }),
    ],
  },
  stun: {
    dur: 0.9, fps: 30,
    keys: [
      K(0, { stars: 1, clock: 0, deflate: 0.2, tongue: 1.1, mouth: 0.35, flame: 0.5, sway: 2.4, lean: 3, armL: -3, armR: 2, swirl: 0 }),
      K(10, { clock: 1.6, sway: 0.4, deflate: 0.24, tongue: 1.3, flame: 0.4, lean: 1 }),
      K(20, { clock: 3.1, sway: -2.4, deflate: 0.2, tongue: 1.1, flame: 0.55, lean: 3 }),
      K(27, { clock: 4.6, sway: 0, deflate: 0.24, tongue: 1.3, flame: 0.4, lean: 1.6 }),
    ],
  },
  dead: {
    dur: 0.5, fps: 30,
    keys: [
      K(0, { lift: -2, burst: 1, mouth: 1, flame: 1.5, dissolve: 0, deflate: 0.1, tongue: 0.8, stars: 0, clock: 0, glow: 0.2 }),
      K(3, { lift: 0, dissolve: 0.15, deflate: 0.35, burst: 0.6, flame: 0.8, tongue: 1.2, mouth: 0.7 }, 'in'),
      K(8, { dissolve: 0.5, deflate: 0.55, flame: 0.4, tongue: 1.4, mouth: 0.4, burst: 0.2 }, 'lin'),
      K(15, { dissolve: 1, deflate: 0.8, flame: 0.1, tongue: 0.6, mouth: 0.1, burst: 0 }, 'lin'),
    ],
  },
};

function choFlame(fb, x, y, h, w, pal, ink, lean) {
  const lx = x + (lean || 0) * h * 0.4;
  fb.polyO([x - w, y, x - w * 0.7, y - h * 0.45, lx - w * 0.35, y - h * 0.72, lx, y - h, lx + w * 0.5, y - h * 0.62, x + w * 0.9, y - h * 0.4, x + w, y], pal.fire1, ink);
  fb.poly([x - w * 0.55, y - 0.6, x - w * 0.25, y - h * 0.45, lx, y - h * 0.76, x + w * 0.45, y - h * 0.4, x + w * 0.5, y - 0.6], pal.fire2);
  fb.poly([x - w * 0.22, y - 1, lx, y - h * 0.52, x + w * 0.22, y - 1], pal.fire3);
}

function drawChochin(fb, p, view, pose) {
  const pal = (pose && pose.elite) ? CHO_PAL_E : CHO_PAL, ink = INK;
  const elite = pose && pose.elite;
  const back = view === 2;
  const fi = p._fi || 0;
  const cx = p.x + p.sway * 0.5, cy = -29 + p.lift + p.bob * 1.6, lean = p.lean + p.sway * 0.4;
  const rx = 11.5 + p.swell * 2.1 - p.deflate * 4.2, ry = 13 * (1 - p.deflate * 0.30) + p.swell * 2.7;
  // floor shadow + ember glow
  fb.ell(cx * 0.7, 1.8, 12 + p.flame * 1.5, 3.4, C('#04060d'), 120);
  fb.ell(cx * 0.7, 1.8, 15 + p.flame * 4, 4.6, C('#ff7a2a'), 26 + Math.min(30, p.flame * 16));
  // rise swirl
  if (p.swirl > 0.05) {
    const s = p.swirl;
    fb.arc(cx, 6, 18 * s, 0.2, 2.6, 2.2, pal.tail, 200);
    fb.arc(cx, 6, 11 * s, 3.3, 5.6, 1.8, pal.inkHi, 190);
    fb.arc(cx, 6, 23 * s, 0.8, 2.2, 1.5, pal.fire1, 150);
  }
  // ghost tail under lantern
  const t0x = cx - lean * 1.2, t0y = cy + ry + 3;
  const tail = new Float32Array(16), tw = [3.4, 3.8, 3.2, 2.3, 1.3, 0.4];
  huPts(t0x, t0y, t0x - 2 + p.tailA * 3, t0y + 5.5, t0x - 3 - p.tailA * 5, t0y + 11.5 + Math.max(0, 1 - p.flame) * 3, tw, tail, 0);
  huRibbon(fb, tail, tw, pal.tail, ink, '#181030', -1, pal.inkHi, 1, 0.1, 0.6);
  fb.disk(t0x - 3 - p.tailA * 5, t0y + 11 + Math.max(0, 1 - p.flame) * 3, 1.2, pal.fire1, 220);
  // little wisp hands
  for (const s of [-1, 1]) {
    const arm = s < 0 ? p.armL : p.armR;
    const ax = cx + s * (rx + 4.5), ay = cy + 2 + arm * 2.2 + Math.sin(fi * 0.6 + s) * 1.0;
    choFlame(fb, ax, ay, 5.5, 2.6, pal, ink, s * 0.6 + arm * 0.3);
    fb.disk(ax, ay - 0.4, 1.3, pal.fire3);
  }
  // bottom cap + tassel
  const bx = cx - lean * 1.0, by = cy + ry - 1;
  fb.polyO([bx - 6, by, bx + 6, by, bx + 5, by + 3.6, bx - 5, by + 3.6], pal.cap, ink);
  fb.thick(bx - 4.6, by + 1.2, bx + 4.6, by + 1.2, 1.1, 1.1, pal.gold);
  // tassel
  const ts = Math.sin(fi * 0.5) * 1.4;
  fb.thick(bx + 1 + ts * 0.4, by + 3.6, bx + 2 + ts, by + 8.6, 1.3, 1.8, pal.tassel);
  fb.ell(bx + 2 + ts, by + 9.2, 1.6, 1.9, pal.tassel);
  // radial burst flare behind the body on strike (puffs/whoosh of flame)
  if (p.burst > 0.12) {
    const b = p.burst;
    const nSp = 10;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < nSp; i++) {
        const a = i * Math.PI * 2 / nSp + 0.22 + pass * 0.3;
        const r0 = (rx * 0.62), r1 = r0 + (pass ? 4.5 + b * 6 : 7.5 + b * 12) * (i % 2 ? 0.72 : 1);
        const wA = 0.24 - pass * 0.06;
        const x0 = cx + Math.cos(a - wA) * r0, y0 = cy + Math.sin(a - wA) * r0 * 0.95;
        const x1 = cx + Math.cos(a + wA) * r0, y1 = cy + Math.sin(a + wA) * r0 * 0.95;
        const x2 = cx + Math.cos(a) * r1, y2 = cy + Math.sin(a) * r1 * 0.95;
        fb.polyO([x0, y0, x2, y2, x1, y1], pass ? pal.fire2 : pal.fire1, ink);
        if (!pass) fb.poly([cx + Math.cos(a - wA * 0.5) * r0, cy + Math.sin(a - wA * 0.5) * r0 * 0.95, x2, y2, cx + Math.cos(a + wA * 0.5) * r0, cy + Math.sin(a + wA * 0.5) * r0 * 0.95], pal.fire3, 235);
      }
    }
    fb.ell(cx, cy, rx * 0.8 + b * 3, ry * 0.8 + b * 3, pal.fire1, 45);
  }
  // body barrel
  const body = [];
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; body.push(cx + Math.cos(a) * rx * (1 + 0.06 * Math.sin(a * 2)), cy + Math.sin(a) * ry + lean * (1 - Math.sin(a)) * 0.5); }
  fb.polyO(body, pal.p1, ink);
  // shade right side + bottom
  fb.poly([cx + rx * 0.35, cy - ry * 0.8, cx + rx * 0.95, cy - ry * 0.2, cx + rx * 0.95, cy + ry * 0.45, cx + rx * 0.4, cy + ry * 0.92, cx + rx * 0.55, cy, cx + rx * 0.2, cy - ry * 0.4], pal.p0, 235);
  // highlight band left
  fb.poly([cx - rx * 0.72, cy - ry * 0.42, cx - rx * 0.42, cy - ry * 0.8, cx - rx * 0.18, cy - ry * 0.72, cx - rx * 0.46, cy - ry * 0.34, cx - rx * 0.66, cy + ry * 0.2, cx - rx * 0.84, cy + ry * 0.16], pal.p2);
  fb.thick(cx - rx * 0.58, cy - ry * 0.46, cx - rx * 0.36, cy - ry * 0.68, 1.3, 1.3, pal.p3);
  // ribs
  for (let i = -2; i <= 2; i++) {
    const ry2 = i / 2.6;
    const y0 = cy + ry2 * ry, hw = rx * Math.sqrt(Math.max(0.05, 1 - ry2 * ry2 * 0.9));
    fb.thick(cx - hw + 1.5, y0, cx + hw - 1.5, y0 + 0.4, 1.0, 1.0, pal.p0, 200);
    if (i !== 0) fb.line(cx - hw + 3, y0 - 0.8, cx + hw - 3, y0 - 0.6, pal.p2, 150);
  }
  if (back) {
    // back of lantern: paper seal + rib stitches, ember light leaking at seams
    fb.ell(cx, cy - 1, 5.6, 5.6, pal.p0, 255);
    fb.ell(cx, cy - 1, 4.4, 4.4, pal.p2, 255);
    fb.thick(cx - 2.6, cy - 1, cx + 2.6, cy - 1, 1.4, 1.4, pal.cap);
    fb.thick(cx, cy - 3.4, cx, cy + 1.6, 1.4, 1.4, pal.cap);
    fb.disk(cx, cy - 1, 1.2, pal.tassel);
    // seam glow
    for (const s of [-1, 1]) fb.thick(cx + s * (rx - 2), cy - 3, cx + s * (rx - 1.6), cy + 4, 1.0, 0.8, pal.fire2, 200);
  } else {
    // ---- face: glowing eyes + jagged mouth with flame core ----
    const open = Math.max(0, Math.min(1.2, p.mouth));
    // eyes
    for (const s of [-1, 1]) {
      const ex = cx + s * 4.6 + p.sway * 0.4, ey = cy - 4.2;
      if (p.blink > 0.5) { fb.thick(ex - 2.4, ey, ex + 2.4, ey, 1.4, 1.4, ink); continue; }
      fb.polyO([ex - 2.8, ey + 0.2, ex + 2.4 * s, ey - 2.4 - p.mouth * 0.4, ex + 3.2 * s, ey + 0.4, ex, ey + 2.4], pal.eyeRim, ink);
      fb.poly([ex - 1.6, ey + 0.1, ex + 1.8 * s, ey - 1.6, ex + 2.2 * s, ey + 0.2, ex, ey + 1.5], pal.eye);
      fb.disk(ex + s * 0.6, ey + 0.1, 1.2, ink);
      fb.disk(ex + s * 0.4, ey - 0.2, 0.5, P.white);
      // brow (mischief)
      fb.thick(ex - 2.6 * s, ey - 3.4, ex + 2.6 * s, ey - 4.4, 1.3, 1.2, ink);
    }
    // mouth cavity
    const mw = 6.6 + open * 1.6, mh = 2.2 + open * 4.4, my = cy + 2.6;
    const mouth = [cx - mw, my - 0.8, cx - mw * 0.35, my - 1.8, cx + mw * 0.35, my - 1.8, cx + mw, my - 0.8, cx + mw * 0.8, my + mh * 0.55, cx + mw * 0.3, my + mh, cx - mw * 0.3, my + mh, cx - mw * 0.8, my + mh * 0.55];
    fb.polyO(mouth, pal.mouth, ink);
    // inner fire throat
    if (open > 0.15) {
      const fh = (open * 4.4);
      fb.ell(cx, my + mh * 0.72, mw * 0.55, Math.max(0.8, fh * 0.42), pal.throat0);
      fb.poly([cx - 1.8, my + mh * 0.9, cx, my + mh * 0.9 - fh * 0.78, cx + 1.8, my + mh * 0.9], pal.throat1);
      fb.poly([cx - 0.7, my + mh * 0.86, cx, my + mh * 0.86 - fh * 0.42, cx + 0.7, my + mh * 0.86], pal.fire3);
    }
    // teeth (jagged)
    for (const s of [-1, 0, 1]) {
      const tx = cx + s * mw * 0.52;
      fb.polyO([tx - 1.5, my - 1.5, tx + 1.5, my - 1.5, tx, my + 0.4 + (s === 0 ? 0.6 : 0)], pal.tooth, ink);
      if (open > 0.5) fb.polyO([tx + s * 0.4 - 1.2, my + mh * 0.88, tx + s * 0.4 + 1.2, my + mh * 0.88, tx + s * 0.4, my + mh * 0.88 - 2.0], pal.tooth, ink);
    }
    // tongue: curls out and dangles
    if (p.tongue > 0.05) {
      const tl = 8 + p.tongue * 7, tx0 = cx + 1.5, ty0 = my + mh * 0.72;
      const tg = new Float32Array(12), tw = [2.2, 2.5, 2.4, 2.0, 1.6, 1.1];
      huPts(tx0, ty0, tx0 + 3 + p.tongue * 2, ty0 + tl * 0.45, tx0 + 5.5 + p.tongue * 3 + Math.sin(fi * 0.7) * 1.2, ty0 + tl, tw, tg, 0);
      huRibbon(fb, tg, tw, pal.tongue, ink, '#a02a34', -1, pal.tongueHi, 1, 0.15, 0.5);
    }
  }
  // burst flare (strike / death)
  if (p.burst > 0.05) {
    const bxx = cx + 14, byy = cy + 3;
    fb.glint(bxx, byy, 4 + p.burst * 5, pal.fire3, pal.fire2);
    fb.glint(bxx + 5, byy - 4, 2 + p.burst * 2, P.white, pal.fire1);
    fb.disk(bxx - 1, byy + 1, 3.5 + p.burst * 2.5, pal.fire2, 170);
    fb.disk(bxx - 1, byy + 1, 1.8 + p.burst, pal.fire3, 240);
  }
  if (p.glow > 0.05) {
    // charging embers gathering at mouth
    const g = p.glow;
    for (let i = 0; i < 5; i++) {
      const a = fi * 0.5 + i * 1.257;
      const rr = 12 - g * 5 + (i % 2) * 2;
      fb.disk(cx + Math.cos(a) * rr + 5, cy + 3 + Math.sin(a) * rr * 0.6, 1.0 + g * 0.9, i % 2 ? pal.fire3 : pal.fire2, 235);
    }
  }
  // top cap + flame + finial
  const tx = cx + lean * 0.9, ty = cy - ry;
  fb.polyO([tx - 5.4, ty - 1.5, tx + 5.4, ty - 1.5, tx + 4.6, ty + 2.4, tx - 4.6, ty + 2.4], pal.cap, ink);
  fb.thick(tx - 4.2, ty + 0.5, tx + 4.2, ty + 0.5, 1.1, 1.1, pal.gold);
  fb.diskO(tx, ty - 2.6, 1.9, pal.gold, ink);
  fb.disk(tx - 0.5, ty - 3.1, 0.7, pal.goldHi);
  if (elite) {
    // crown spikes
    fb.polyO([tx - 4.6, ty - 2.6, tx - 3.4, ty - 6.8, tx - 1.4, ty - 4.0, tx, ty - 7.8, tx + 1.4, ty - 4.0, tx + 3.4, ty - 6.8, tx + 4.6, ty - 2.6], pal.gold, ink);
    fb.disk(tx, ty - 3.8, 1.0, pal.tassel);
  }
  // top flame wisp
  const fh = (5.2 + p.flame * 2.2) * (p.deflate > 0.3 ? 0.55 : 1);
  choFlame(fb, tx + lean * 0.5, ty - 3.4, fh, 3.2 + p.flame * 0.5, pal, ink, -lean * 0.25 + Math.sin(fi * 0.8) * 0.35);
  if (p.stars > 0.5) ykStars(fb, cx, cy - ry - 8, 3, p.clock, pal.gold, pal.fire3);
  if (p.dissolve > 0) {
    fb.erode(p.dissolve, 23);
    // paper scraps + embers
    for (let i = 0; i < 9; i++) {
      const a = i * 0.7 + 0.3, rad = 8 + p.dissolve * 18 + (i % 3) * 3;
      const px = cx + Math.cos(a) * rad, py = cy - 2 + Math.sin(a) * rad * 0.8 - p.dissolve * 8;
      if (i % 3 === 0) fb.disk(px, py, 1.6, pal.fire2, 230);
      else fb.polyO([px - 2, py - 1.5, px + 2, py - 2, px + 2.4, py + 1.4, px - 1.6, py + 1.8], i % 2 ? pal.p1 : pal.p0, ink);
    }
  }
}

ACTORS.chochin = {
  cw: 96, ch: 92, ox: 48, oy: 70,
  base: CHO_BASE,
  clips: compileActor({ base: CHO_BASE, clips: CHO_CLIPS }),
  draw(fb, p, pose, view, face) { drawChochin(fb, p, view, pose); },
  variantKey(pose) { return pose.elite ? '1' : '0'; },
};

// ===========================================================================
// YOKAI 3 — KASA, the umbrella yokai (~48px)
// ===========================================================================
const KASA_PAL = {
  c0: '#231b5e', c1: '#392e94', c2: '#5446c4', c3: '#837aec', rim: '#1a1446',
  rib: '#e8c46a', ribHi: '#fff0b8', trim: '#d63a3f', inside: '#5a1f44',
  bone0: '#8a7a5e', bone1: '#cdbb92', bone2: '#f4e6c4', wood0: '#5a3a22', wood1: '#8a5e36', wood2: '#c08a4e',
  strap: '#d63a3f', eyeW: '#fff0c8', eyeShade: '#e8b868', iris: '#3a1e5e', irisHi: '#b06aff', pupil: '#12080c',
  tongue: '#e8484c', tongueHi: '#ff8a8a', tongue0: '#9a2834',
  shield0: '#4bbd8c', shield1: '#b6ffe6', gold: '#f6c453', goldHi: '#ffe9a8', patch: '#f6e6c8', seal: '#d63a3f', ink: '#1a1430',
};
const KASA_PAL_E = Object.assign({}, KASA_PAL, {
  c0: '#4a0f24', c1: '#7a1830', c2: '#b02538', c3: '#ff6a6a', rim: '#2a0818',
  rib: '#ffe9a8', ribHi: '#ffffff', inside: '#3a1024', gold: '#ffe9a8',
});

const KASA_BASE = {
  x: 0, lift: 0, lean: 0, tilt: 0, tiltY: 0, squash: 1, legT: 0, armLx: 0, armLy: 0, armRx: 0, armRy: 0,
  eyeOpen: 1, pupilX: 0, pupilY: 0, tongueA: 0.3, tongueLen: 9, mouthOpen: 0, shield: 0, spin: 0,
  stars: 0, clock: 0, dissolve: 0, swirl: 0, tongueWob: 0, blink: 0, steam: 0,
};

const KASA_CLIPS = {
  rise: {
    dur: 0.42,
    keys: [
      K(0, { lift: -12, tilt: -10, eyeOpen: 0.1, spin: 1, swirl: 1, squash: 0.9, tongueA: -0.4, shield: 0, stars: 0, dissolve: 0, steam: 0 }),
      K(9, { lift: -7, tilt: -5, eyeOpen: 0.45, spin: 0.55, swirl: 0.7, squash: 0.95, tongueA: 0.1 }, 'out'),
      K(17, { lift: -2, tilt: 2, eyeOpen: 1, spin: 0.15, swirl: 0.25, squash: 1.04, tongueA: 0.5 }, 'out'),
      K(25, { lift: 0, tilt: 0, eyeOpen: 1, spin: 0, swirl: 0, squash: 1, tongueA: 0.3, tongueLen: 9 }),
    ],
  },
  chase: {
    loop: true, cycle: 0.56, fps: 20,
    keys: [
      K(0.0, { lift: 0, tilt: 2, squash: 1.07, armLx: -2, armLy: 2, armRx: 2, armRy: 2, tongueA: 0.2, legT: 1, tongueLen: 9, stars: 0, dissolve: 0, shield: 0, swirl: 0, spin: 0, eyeOpen: 1 }),
      K(0.25, { lift: -5, tilt: -3, squash: 0.94, armLx: -5, armLy: -5, armRx: 5, armRy: -4, tongueA: -0.5, legT: -0.5, tongueLen: 11 }),
      K(0.5, { lift: -2, tilt: 3, squash: 1.0, armLx: 0, armLy: 0, armRx: 0, armRy: 0, tongueA: 0.6, legT: 0, tongueLen: 9 }),
      K(0.75, { lift: 0, tilt: 4, squash: 1.08, armLx: 3, armLy: 2, armRx: -2, armRy: 3, tongueA: 0.8, legT: 0.6, tongueLen: 10 }),
      K(1.0, { lift: 0, tilt: 2, squash: 1.07, armLx: -2, armLy: 2, armRx: 2, armRy: 2, tongueA: 0.2, legT: 1, tongueLen: 9 }),
    ],
  },
  windup: {
    dur: 0.64,
    keys: [
      K(0, { x: 0, lift: 0, tilt: 0, squash: 1, armLx: 0, armLy: 0, armRx: 0, armRy: 0, eyeOpen: 1, pupilX: 0, tongueA: 0.3, shield: 0, spin: 0, mouthOpen: 0, steam: 0, swirl: 0 }),
      K(16, { lift: -3, tilt: -4, armLx: 4, armLy: -3, armRx: 5, armRy: -4, eyeOpen: 1.25, pupilX: 1.5, shield: 0.15, tongueA: 0.8, spin: 0.3, mouthOpen: 0.4, steam: 0.4 }, 'out'),
      K(30, { lift: -5, tilt: -6, armLx: 6, armLy: -5, armRx: 7, armRy: -6, squash: 0.92, tongueA: 1.1, spin: 0.85, shield: 0.1, eyeOpen: 1.35, pupilX: 2, mouthOpen: 0.8, steam: 0.9, squash2: 0 }, 'out'),
      K(38, { lift: -5.5, tilt: -7, armLx: 6.4, armLy: -5.4, armRx: 7.4, armRy: -6.4, squash: 0.9, tongueA: 1.2, spin: 1, shield: 0, eyeOpen: 1.4, pupilX: 2.2, mouthOpen: 0.9, steam: 1 }),
    ],
  },
  strike: {
    dur: 0.2,
    keys: [
      K(0, { x: 0, lift: -5, tilt: -6, squash: 0.92, armLx: 6, armLy: -5, armRx: 7, armRy: -6, shield: 0.1, spin: 0.6, eyeOpen: 1.3, tongueA: 1.1, mouthOpen: 0.8, steam: 0.6, swirl: 0 }),
      K(2, { x: 8, lift: -4, tilt: 8, squash: 0.95, armLx: -4, armLy: 2, armRx: 9, armRy: -1, shield: 0.5, spin: 1, tongueA: -0.4, eyeOpen: 1.35, pupilX: 2.4, mouthOpen: 0.5 }, 'lin'),
      K(5, { x: 15, lift: -2, tilt: 12, squash: 0.97, armLx: -6, armLy: 4, armRx: 12, armRy: 2, shield: 1, spin: 1, tongueA: -0.7, eyeOpen: 1.2, pupilX: 2.4, mouthOpen: 0.3 }, 'lin'),
      K(8, { x: 16, lift: 0, tilt: 10, squash: 1.05, armLx: -6, armLy: 6, armRx: 11, armRy: 5, shield: 0.9, tongueA: -0.3, eyeOpen: 1, mouthOpen: 0.2 }, 'lin'),
      K(12, { x: 13, lift: 0, tilt: 6, squash: 1, armLx: -4, armLy: 6, armRx: 8, armRy: 6, shield: 0.7, tongueA: 0.2, eyeOpen: 1, mouthOpen: 0.1 }),
    ],
  },
  recover: {
    dur: 0.68,
    keys: [
      K(0, { x: 10, lift: 0, tilt: 14, squash: 0.95, armLx: -6, armLy: 8, armRx: 10, armRy: 8, tongueA: 1.3, eyeOpen: 0.5, shield: 0.2, spin: 0, pupilX: 0, pupilY: 1.5, mouthOpen: 0.3, steam: 0.8, swirl: 0 }),
      K(14, { x: 8, tilt: -6, squash: 1.04, tongueA: 1.6, eyeOpen: 0.7, armLx: 4, armLy: 6, armRx: -3, armRy: 8, steam: 0.5, shield: 0 }, 'out'),
      K(28, { x: 5, tilt: 5, squash: 0.98, tongueA: 1.2, eyeOpen: 0.9, armLx: 0, armLy: 2, armRx: 0, armRy: 2, pupilY: 0.5, mouthOpen: 0.15, steam: 0.3 }),
      K(40, { x: 0, tilt: 0, squash: 1, tongueA: 0.3, eyeOpen: 1, armLx: 0, armLy: 0, armRx: 0, armRy: 0, pupilY: 0, mouthOpen: 0, steam: 0.1 }),
    ],
  },
  stun: {
    dur: 0.9, fps: 30,
    keys: [
      K(0, { lift: 0, tilt: -8, squash: 0.96, eyeOpen: 0.3, tongueA: 1.6, tongueLen: 12, armLx: -3, armLy: 8, armRx: 3, armRy: 8, stars: 1, clock: 0, pupilX: 0, steam: 0.2, swirl: 0 }),
      K(10, { clock: 1.6, tilt: 6, tongueA: 1.3, tongueWob: 1 }),
      K(20, { clock: 3.1, tilt: -5, tongueA: 1.7, tongueWob: -1 }),
      K(27, { clock: 4.6, tilt: 4, tongueA: 1.4, tongueWob: 1 }),
    ],
  },
  dead: {
    dur: 0.55, fps: 30,
    keys: [
      K(0, { x: -2, lift: -3, tilt: -14, eyeOpen: 1.4, tongueA: 1.8, armLx: -4, armLy: -6, armRx: 4, armRy: -6, squash: 1.05, dissolve: 0, stars: 0, steam: 0.4, swirl: 0 }),
      K(5, { x: 0, lift: 0, tilt: 8, squash: 0.8, dissolve: 0.1, eyeOpen: 0.6, tongueA: 1.2, armLx: -2, armLy: 6, armRx: 2, armRy: 6, shield: 0 }, 'in'),
      K(12, { tilt: 16, squash: 0.6, dissolve: 0.45, eyeOpen: 0.2, tongueA: 0.8, armLx: 0, armLy: 2, armRx: 0, armRy: 0, tongueLen: 8 }, 'lin'),
      K(25, { tilt: 18, squash: 0.45, dissolve: 0.85, eyeOpen: 0.05, tongueA: 0.4, armLx: 0, armLy: 0, armRx: 0, armRy: 0 }, 'lin'),
      K(33, { tilt: 18, squash: 0.4, dissolve: 1, eyeOpen: 0 }, 'lin'),
    ],
  },
  shield: {
    loop: true, cycle: 0.7, fps: 15,
    keys: [
      K(0.0, { x: 0, lift: 0, tilt: 2, squash: 0.96, eyeOpen: 0.55, shield: 1, tongueA: 0.4, armLx: -4, armLy: 3, armRx: 8, armRy: 1, stars: 0, clock: 0, steam: 0, swirl: 0, pupilX: 0, pupilY: 0 }),
      K(0.5, { squash: 1.0, eyeOpen: 0.7, tongueA: 0.55, armLx: -3, armLy: 2, armRx: 7, armRy: 0, shield: 1.04 }, 'out'),
      K(1.0, { squash: 0.96, eyeOpen: 0.55, tongueA: 0.4, armLx: -4, armLy: 3, armRx: 8, armRy: 1, shield: 1 }),
    ],
  },
};
KASA_CLIPS.guard = KASA_CLIPS.shield;

function kasaClaw(fb, x, y, ang, pal, ink) {
  for (let i = -1; i <= 1; i++) {
    const a = ang + i * 0.5;
    fb.thick(x, y, x + Math.cos(a) * 4.2, y + Math.sin(a) * 4.2, 1.6, 0.8, pal.bone2);
    fb.line(x + Math.cos(a) * 3.2, y + Math.sin(a) * 3.2, x + Math.cos(a) * 4.4, y + Math.sin(a) * 4.4, ink);
  }
}
function kasaArm(fb, sx, sy, hx, hy, pal, ink, back) {
  const ex = (sx + hx) / 2 + (sy - hy) * 0.12, ey = (sy + hy) / 2 + 3.2;
  fb.limbO(sx, sy, ex, ey, 3.0, 2.6, back ? pal.bone0 : pal.bone1, ink);
  fb.limbO(ex, ey, hx, hy, 2.6, 2.2, back ? pal.bone0 : pal.bone2, ink);
  fb.disk(ex, ey, 1.8, back ? pal.bone0 : pal.bone2);
  kasaClaw(fb, hx, hy, Math.atan2(hy - ey, hx - ex), pal, ink);
}

function drawKasa(fb, p, view, pose) {
  const pal = (pose && pose.elite) ? KASA_PAL_E : KASA_PAL, ink = INK;
  const elite = pose && pose.elite;
  const fi = p._fi || 0;
  const cx = p.x + p.lean * 0, by = p.lift, sq = p.squash;
  // geometry
  const rimY = -25 + by + (1 - sq) * 14, rimW = 21.5 * (0.92 + 0.08 * sq);
  const topY = rimY - 17 * (0.9 + 0.1 * sq) + p.tilt * 0.15;
  const tx = cx + p.tilt + p.tiltY * 0.4, ty = topY;
  const domeH = rimY - ty;
  // shadow
  fb.ell(cx * 0.7, 1.8, 17, 4.2, C('#04060d'), 125);
  if (p.swirl > 0.05) {
    const s = p.swirl;
    fb.arc(cx, 5, 22 * s, 0.3, 2.7, 2.4, pal.c1, 210);
    fb.arc(cx, 5, 13 * s, 3.4, 5.6, 2.0, pal.rib, 190);
  }
  // --- geta leg + pole (drawn behind body) ---
  const legPivotX = cx - 1, legGround = 0 + Math.max(-3, by * 0.6) + Math.abs(p.legT) * 0;
  // single straw/bone leg with foot on floor: ankle swings with legT
  const kneeX = legPivotX + p.legT * 2.5, kneeY = rimY + 8 + by * 0.3, footX = legPivotX + p.legT * 4.5 - 1, footY = -3.2 + by * 0.5 + Math.max(0, -by * 0.2) + (p.lift > -1 ? 0 : 0);
  // wooden shaft (center pole)
  fb.limbO(cx, rimY + 1, footX - 1, kneeY + 2, 4.4, 3.6, pal.wood1, ink);
  fb.thick(cx + 0.8, rimY + 2, footX - 0.4, kneeY + 1, 1.3, 1.1, pal.wood2);
  fb.thick(cx - 1.6, rimY + 4.5, footX - 2.4, rimY + 5.2, 1.6, 1.6, pal.gold);
  // shin
  fb.limbO(footX - 1, kneeY + 2, footX, footY - 1, 3.4, 2.8, pal.bone1, ink);
  fb.thick(footX - 2, kneeY + 4, footX - 1.2, footY - 2, 1.0, 0.9, pal.bone2);
  // geta sandal
  fb.polyO([footX - 6.5, footY - 0.6, footX + 6.5, footY - 0.6, footX + 6, footY + 0.6, footX - 6, footY + 0.6], pal.wood1, ink);
  fb.polyO([footX - 5.5, footY + 0.6, footX - 3.6, footY + 0.6, footX - 3.6, footY + 2.8, footX - 5.5, footY + 2.8], pal.wood0, ink);
  fb.polyO([footX + 2.2, footY + 0.6, footX + 4.2, footY + 0.6, footX + 4.2, footY + 2.8, footX + 2.2, footY + 2.8], pal.wood0, ink);
  fb.thick(footX - 3.4, footY - 1.6, footX + 3.4, footY - 1.6, 1.2, 1.2, pal.strap);
  fb.thick(footX - 3.4, footY - 1.6, footX, footY - 0.6, 1.6, 1.6, pal.bone2);
  fb.thick(footX + 3.4, footY - 1.6, footX, footY - 0.6, 1.6, 1.6, pal.bone2);
  // --- arms (behind canopy rim) ---
  kasaArm(fb, cx + rimW - 2 + p.tilt * 0.4, rimY + 2, cx + rimW + 5 + p.armRx, rimY + 6 + p.armRy + by * 0.4, pal, ink, false);
  kasaArm(fb, cx - rimW + 4 + p.tilt * 0.4, rimY + 2, cx - rimW - 4 + p.armLx, rimY + 6 + p.armLy + by * 0.4, pal, ink, true);
  // --- inside of canopy (visible under rim when tilted/lifted) ---
  fb.ell(cx + p.tilt * 0.5, rimY + 2.2 + by * 0.1, rimW - 1.5, 4.6, pal.inside, 255);
  fb.ell(cx + p.tilt * 0.5, rimY + 1.6 + by * 0.1, rimW - 6, 2.4, '#2a0c24', 255);
  // --- canopy dome ---
  const dome = [];
  const N = 12;
  // left rim → arc over top → right rim, apex shifted by tilt
  for (let i = 0; i <= N; i++) { const a = Math.PI + i / N * Math.PI; const x = cx + Math.cos(a) * rimW + (1 + Math.cos(a + Math.PI)) * 0.0 + (1 - Math.sin(a)) * 0 + (-Math.cos(a) > 0 ? 0 : 0); const px = cx + Math.cos(a) * rimW + (Math.cos(a) * 0.5 + 0.5) * p.tilt + p.tilt * 0; const py = ty + Math.sin(a) * domeH + (1 + Math.cos(a + Math.PI)) * 0; dome.push(px, py); }
  // replace arc with cubic-ish curve pinning apex to (tx, ty)
  dome.length = 0;
  for (let i = 0; i <= N; i++) {
    const s = i / N; // 0 left rim .. 1 right rim
    const ang = Math.PI + s * Math.PI;
    let x = cx + Math.cos(ang) * rimW, y = rimY + Math.sin(ang) * domeH;
    // pull apex toward (tx, ty)
    const wA = Math.sin(s * Math.PI);
    x += (tx - cx) * wA; y += (ty - (rimY - domeH)) * wA * 0.9;
    dome.push(x, y);
  }
  dome.push(cx + rimW - 2, rimY + 2.4, cx - rimW + 2, rimY + 2.4);
  fb.polyO(dome, pal.c1, ink);
  // dome shading: right side darker
  fb.poly([tx + 2, ty + 2, cx + rimW - 2, rimY - 2, cx + rimW - 1, rimY + 1.5, cx + rimW * 0.45, rimY - 2, cx + 5, ty + 4], pal.c0, 235);
  // highlight left-center sweep
  fb.poly([tx - 2.5, ty + 2.6, tx - 13, ty + 8.5, cx - rimW + 2, rimY - 2.4, cx - rimW + 4.5, rimY - 5.5, tx - 7.5, ty + 4.6], pal.c2);
  fb.thick(tx - 4.5, ty + 4.2, tx - 11, ty + 8.2, 1.7, 2.1, pal.c3);
  // ribs radiating from apex
  for (let i = 0; i <= 6; i++) {
    const s = i / 6, ang = Math.PI + s * Math.PI;
    const ex = cx + Math.cos(ang) * (rimW - 1), ey = rimY - 1.2;
    const mx = (tx + ex) / 2 + Math.cos(ang) * 1.5, my = (ty + ey) / 2 + 1.6;
    fb.thick(tx, ty + 1, mx, my, 1.1, 1.2, pal.rib, 235);
    fb.thick(mx, my, ex, ey, 1.2, 1.3, pal.rib, 235);
  }
  // rim trim
  fb.thick(cx - rimW + 1.5, rimY + 0.6, cx + rimW - 1.5, rimY + 0.6, 2.0, 2.0, pal.trim);
  for (let i = 0; i < 9; i++) { const s = i / 8, px = cx - rimW + 2.5 + s * (rimW * 2 - 5); fb.disk(px, rimY + 2.2, 1.0, pal.gold); }
  // patch + seal on the upper-left panel
  fb.polyO([cx - 12 + p.tilt * 0.4, ry2(rimY, ty, 0.42), cx - 6.5 + p.tilt * 0.6, ry2(rimY, ty, 0.58), cx - 8.4 + p.tilt * 0.6, ry2(rimY, ty, 0.74), cx - 13.6 + p.tilt * 0.4, ry2(rimY, ty, 0.58)], pal.patch, ink);
  fb.line(cx - 11 + p.tilt * 0.45, ry2(rimY, ty, 0.52), cx - 8.6 + p.tilt * 0.55, ry2(rimY, ty, 0.66), pal.seal);
  fb.line(cx - 9 + p.tilt * 0.5, ry2(rimY, ty, 0.5), cx - 11.6 + p.tilt * 0.45, ry2(rimY, ty, 0.68), pal.seal);
  // apex finial
  fb.diskO(tx, ty, 2.6, pal.gold, ink);
  fb.disk(tx - 0.7, ty - 0.8, 1.0, pal.goldHi);
  fb.polyO([tx - 1.6, ty - 2.2, tx, ty - 7.2, tx + 1.6, ty - 2.2], pal.gold, ink);
  fb.line(tx, ty - 3, tx, ty - 6, pal.goldHi);
  if (elite) {
    fb.polyO([tx - 4.8, ty - 1.6, tx - 4.4, ty - 5.6, tx - 2.2, ty - 3.2, tx - 0.8, ty - 6.4, tx + 0.8, ty - 3.2, tx + 3.2, ty - 6.6, tx + 4.6, ty - 1.6], pal.gold, ink);
    fb.disk(tx, ty - 3.0, 1.0, pal.trim);
  }
  // --- face: single big eye on the front of the dome ---
  const ns = view === 1 ? 1 : view === 2 ? -1 : (p.tilt >= 0 ? 0.45 : -0.35);
  const look = view === 2 ? 0 : 1;
  const ex = cx + (view === 1 ? 0 : 5.2) + p.tilt * 0.55, ey = rimY - 9.2 + (view === 1 ? -1.5 : 0) + p.pupilY;
  const er = view === 1 ? 6.6 : 6.0;
  const open = Math.max(0.06, Math.min(1.35, p.eyeOpen));
  if (look) {
    if (p.blink > 0.5) {
      fb.thick(ex - 5, ey, ex + 5, ey, 1.6, 1.6, ink);
    } else if (open <= 0.34) {
      // squinting / dizzy: spiral or slit
      fb.polyO([ex - 6, ey, ex, ey - 2.4 * (open / 0.34 + 0.4), ex + 6, ey, ex, ey + 2.4 * (open / 0.34 + 0.4)], pal.eyeW, ink);
      fb.disk(ex + p.pupilX, ey, 2.2 * Math.min(1, open * 2.2), pal.iris);
      fb.disk(ex + p.pupilX, ey, 1.1 * Math.min(1, open * 2.2), pal.pupil);
      fb.thick(ex - 5.2, ey - 0.6, ex + 5.2, ey - 0.6, 1.4, 1.4, ink);
    } else {
      // eye white (clipped vertically by eyelid)
      const ryE = er * Math.min(1, 0.55 + open * 0.45);
      fb.ellO(ex, ey, er, ryE, pal.eyeW, ink);
      fb.ell(ex, ey + ryE * 0.45, er - 1.1, ryE * 0.5, pal.eyeShade, 235);
      fb.ell(ex - 1.6, ey - ryE * 0.35, er * 0.5, ryE * 0.4, P.paper2, 200);
      // iris + pupil
      const ix = ex + (view === 2 ? 0 : 1.4) + p.pupilX, iy = ey + 0.2;
      fb.ellO(ix, iy, 3.1, 3.4, pal.iris, ink);
      fb.ell(ix, iy + 1.2, 2.3, 2.0, pal.irisHi, 235);
      fb.disk(ix, iy, 1.5, pal.pupil);
      fb.disk(ix - 1.1, iy - 1.3, 0.85, P.white);
      // upper lid paper edge
      fb.thick(ex - er - 0.4, ey - ryE * 0.82, ex + er + 0.4, ey - ryE * 0.82, 1.5, 1.5, ink);
      fb.poly([ex - er - 1, ey - ryE - 2.2, ex + er + 1, ey - ryE - 2.2, ex + er + 0.6, ey - ryE * 0.86, ex - er - 0.6, ey - ryE * 0.86], pal.c1);
      fb.thick(ex - er - 0.6, ey - ryE * 0.9, ex + er + 0.6, ey - ryE * 0.9, 1.3, 1.3, ink);
    }
  } else {
    // back / top view of the canopy (facing up/away): NO eye, mouth or tongue —
    // only the paper back with radiating ribs, centre shaft and a small pasted seal.
    fb.ell(cx + p.tilt * 0.3, ry2(rimY, ty, 0.55), rimW * 0.72, domeH * 0.30, pal.c0, 150);
    // bamboo centre shaft running down the back of the canopy
    fb.thick(tx - 1.2, ty + 3.2, cx - 1.2 + p.tilt * 0.2, rimY + 1.6, 3.1, 2.6, pal.wood1, 255);
    fb.thick(tx - 1.8, ty + 4.0, cx - 1.8 + p.tilt * 0.2, rimY + 1.2, 1.1, 0.9, pal.wood2, 235);
    // back ribs fanning from the apex to the rim
    for (let i = 1; i <= 5; i++) {
      const s = i / 6, ang = Math.PI + s * Math.PI;
      const ex = cx + Math.cos(ang) * (rimW - 1.5), ey = rimY - 1.6;
      const mxb = (tx + ex) / 2 + Math.cos(ang) * 1.2, myb = (ty + ey) / 2 + 1.2;
      fb.thick(tx, ty + 2, mxb, myb, 1.0, 1.1, pal.rib, 175);
      fb.thick(mxb, myb, ex, ey, 1.1, 1.2, pal.rib, 175);
    }
    // pasted paper patch + crossed seal strips (asymmetric, clearly not a face)
    const pxb = tx - 6 + p.tilt * 0.3, pyb = ty + domeH * 0.52;
    fb.polyO([pxb - 4, pyb - 3, pxb + 3.4, pyb - 3.8, pxb + 4.6, pyb + 2.6, pxb - 2.8, pyb + 3.6], pal.patch, ink);
    fb.line(pxb - 2.6, pyb - 0.8, pxb + 2.8, pyb - 1.4, pal.seal);
    fb.line(pxb + 0.6, pyb - 2.4, pxb - 0.2, pyb + 2.2, pal.seal);
    // stitched seam along the lower back panel
    fb.thick(cx - rimW * 0.55, rimY - 4.6, cx + rimW * 0.5, rimY - 4.2, 1.1, 1.1, pal.c0, 200);
  }
  // --- mouth + tongue below eye ---
  if (look) {
    const mx = ex + 1.5, my = rimY + 2.8 + (1 - sq) * 4;
    const mo = p.mouthOpen;
    if (mo > 0.08) {
      fb.ellO(mx, my, 3.4 + mo * 1.6, 1.6 + mo * 2.4, pal.inside, ink);
      fb.ell(mx + 0.5, my + 0.6 + mo, 2.0, 1.2 + mo, pal.tongue0);
    } else {
      fb.thick(mx - 3.4, my, mx + 3.4, my + 0.3, 1.3, 1.3, ink);
    }
    // tongue
    const tl = p.tongueLen * (0.65 + Math.max(0, p.tongueA) * 0.5);
    const tx0 = mx + 0.5, ty0 = my + 0.6;
    const tg = new Float32Array(14), tw = [2.0, 2.6, 2.5, 2.2, 1.7, 1.1, 0.6];
    huPts(tx0, ty0, tx0 + 4 + p.tongueA * 3 + Math.sin(fi * 0.6) * (0.8 + p.tongueWob), ty0 + tl * 0.5 - p.tongueA * 2, tx0 + 3.5 + p.tongueA * 6 + Math.sin(fi * 0.6 + 1) * (1.2 + p.tongueWob), ty0 + tl * 0.92, tw, tg, 0);
    huRibbon(fb, tg, tw, pal.tongue, ink, pal.tongue0, -1, pal.tongueHi, 1, 0.15, 0.5);
  }
  // --- shield ward (dome in front) ---
  if (p.shield > 0.05) {
    const s = Math.min(1.2, p.shield);
    const wx = cx + 19 * s, wy = -25 + by;
    // translucent ward crescent
    fb.crescent(wx, wy, 25 * s + 4, 17 * s + 2, -1.25, 1.25, P.white, pal.shield1, pal.shield0);
    fb.crescent(wx - 1.5, wy, 22 * s + 3, 18 * s + 2, -1.05, 1.05, P.white, pal.shield1, pal.shield0);
    // rune diamonds
    for (let i = -1; i <= 1; i++) {
      const a = i * 0.55, rx2 = wx + Math.cos(a) * 21 * s, ry2v = wy + Math.sin(a) * 20 * s;
      fb.glint(rx2, ry2v, 2.2 + (p.shield > 1 ? 0.6 : 0), P.white, pal.shield1);
    }
  }
  // steam puffs when overheated (recover)
  if (p.steam > 0.05) {
    for (let i = 0; i < 3; i++) {
      const px = tx + 8 + i * 5 + ((fi + i * 2) % 3), py = ty + 1 - i * 4 - ((fi + i) % 2);
      fb.ellO(px, py, 2.2 + p.steam * 1.2, 1.8 + p.steam * 0.9, '#cfd8ea', ink);
      fb.ell(px - 0.6, py - 0.5, 1.2, 0.8, P.white);
    }
  }
  if (p.stars > 0.5) ykStars(fb, tx, ty - 12, 3, p.clock, pal.gold, P.white);
  if (p.dissolve > 0) {
    fb.erode(p.dissolve, 37);
    for (let i = 0; i < 8; i++) {
      const a = i * 0.8 + 0.2, rad = 10 + p.dissolve * 16 + (i % 3) * 3;
      const px = cx + Math.cos(a) * rad, py = -22 + Math.sin(a) * rad * 0.8 - p.dissolve * 6;
      fb.poly([px - 2.4, py - 1.2, px + 2.2, py - 2.2, px + 2.6, py + 1.2, px - 1.8, py + 1.8], i % 2 ? pal.c2 : pal.c1);
    }
  }
}
function ry2(rimY, ty, f) { return rimY + (ty - rimY) * f; }

ACTORS.kasa = {
  cw: 112, ch: 104, ox: 56, oy: 82,
  base: KASA_BASE,
  clips: compileActor({ base: KASA_BASE, clips: KASA_CLIPS }),
  draw(fb, p, pose, view, face) { drawKasa(fb, p, view, pose); },
  variantKey(pose) { return pose.elite ? '1' : '0'; },
};
