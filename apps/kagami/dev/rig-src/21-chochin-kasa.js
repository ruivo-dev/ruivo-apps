// ===========================================================================
// YOKAI 2 — CHOCHIN, the lantern imp (~40px, floats)
// ===========================================================================
const CHO_PAL = {
  p0: '#8a2e18', p1: '#d8621f', p2: '#ff9e3c', p3: '#ffd472', p4: '#fff6da',
  cap0: '#171226', cap1: '#2e264c', capHi: '#5a4e8a',
  gold: '#f6c453', goldHi: '#ffe9a8', gold0: '#8a5a1e',
  fire0: '#c2401c', fire1: '#ff6a22', fire2: '#ffb13c', fire3: '#ffe082', fire4: '#fff8e6',
  mouth: '#1e0812', throat0: '#6a1418', throat1: '#e04a20', tongue: '#ff7a30', tongueHi: '#ffd06a',
  tooth: '#fff4dc', tooth0: '#c9b89a',
  mask0: '#3c0c18', mask1: '#6e1622', mask2: '#a5262c', maskHi: '#e04a42',
  eye: '#ffd24a', eyeCore: '#fffbe8', eyeRim: '#ff8a2a',
  rope: '#c9a05a', rope0: '#7a5a2c', tassel: '#d63a3f', tasselHi: '#ff8a7a',
  wax: '#fff0c8', ink: '#1a1228', tail0: '#2a1640', tail1: '#4a2a6a', inkHi: '#6a4a9a',
};
const CHO_PAL_E = Object.assign({}, CHO_PAL, {
  p1: '#e07a24', p2: '#ffb347', p3: '#ffe08a', cap0: '#241226', cap1: '#3e2450', capHi: '#7a4a9a',
  gold: '#ffe9a8', mask2: '#c0303a', maskHi: '#ff7a62', tassel: '#ff5a5f', tail1: '#5a2a7a',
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

function choFlame(fb, x, y, h, w, pal, ink, lean, hot) {
  const lx = x + (lean || 0) * h * 0.45;
  const c1 = hot ? pal.fire2 : pal.fire1, c2 = hot ? pal.fire3 : pal.fire2, c3 = hot ? pal.fire4 : pal.fire3;
  fb.polyO([x - w, y, x - w * 0.86, y - h * 0.36, lx - w * 0.42, y - h * 0.68, lx - w * 0.1, y - h * 0.9, lx + w * 0.06, y - h, lx + w * 0.4, y - h * 0.62, x + w * 0.84, y - h * 0.42, x + w * 0.96, y - h * 0.12, x + w, y], c1, ink);
  fb.poly([x - w * 0.56, y - 0.8, x - w * 0.34, y - h * 0.4, lx - w * 0.04, y - h * 0.74, lx + w * 0.2, y - h * 0.5, x + w * 0.42, y - h * 0.34, x + w * 0.5, y - 0.8], c2);
  fb.poly([x - w * 0.26, y - 1.2, lx - w * 0.02, y - h * 0.5, x + w * 0.2, y - 1.2], c3);
}

// CHOCHIN v2 — tall hanging lantern specter with a lacquered oni mask, flame-hair
// crown, tattered paper edges, rope + ghost-smoke tail.
function drawChochin(fb, p, view, pose) {
  const pal = (pose && pose.elite) ? CHO_PAL_E : CHO_PAL, ink = INK;
  const elite = pose && pose.elite;
  const back = view === 2, front = view === 1, side = !back && !front;
  const turn = view === 3 ? 1 : view === 4 ? -1 : 0;
  const fi = p._fi || 0;
  const cx = p.x + p.sway * 0.6, lean = p.lean + p.sway * 0.5;
  const cy = -38 + p.lift + p.bob * 1.5;
  const rx = Math.max(4.5, 10.2 + p.swell * 1.7 - p.deflate * 3.4);
  const ry = Math.max(7, 16.5 - p.deflate * 4.4 + p.swell * 2.2);
  const topY = cy - ry + 1.5, botY = cy + ry - 1.5;
  // floor shadow + ember pools
  fb.ell(cx * 0.6, 2.0, 13 + p.flame * 1.6, 3.6, C('#04060d'), 125);
  fb.ell(cx * 0.6, 2.0, 16 + p.flame * 4.2, 4.8, C('#ff7a2a'), 22 + Math.min(30, p.flame * 15));
  // rise swirl
  if (p.swirl > 0.05) {
    const s = p.swirl;
    fb.arc(cx, 7, 20 * s, 0.2, 2.6, 2.4, pal.tail1, 200);
    fb.arc(cx, 7, 12 * s, 3.3, 5.6, 1.9, pal.inkHi, 190);
    fb.arc(cx, 7, 26 * s, 0.8, 2.2, 1.6, pal.fire1, 160);
  }
  // ---- ghost-smoke tail under lantern (curls with tailA) ----
  {
    const t0x = cx - lean * 0.8, t0y = botY + 2.5;
    const swayT = Math.sin(fi * 0.5) * 1.2;
    const tail = new Float32Array(24), tw = [4.2, 4.0, 3.4, 2.6, 1.8, 1.0, 0.4];
    huPts(t0x, t0y, t0x - 1.5 + p.tailA * 3.5 + swayT, t0y + 5.2, t0x - 3 - p.tailA * 6 + swayT * 1.4, t0y + 10 + Math.max(0, 0.6 - p.flame) * 3.5, tw, tail, 0);
    huRibbon(fb, tail, tw, pal.tail1, ink, pal.tail0, -1, pal.inkHi, 1, 0.1, 0.55);
    fb.disk(t0x - 3 - p.tailA * 6 + swayT * 1.4, t0y + 10 + Math.max(0, 0.6 - p.flame) * 3.5, 1.25, pal.fire2, 235);
    // ember motes shedding from the tail
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + fi * 0.3;
      fb.disk(t0x - 6 + Math.cos(a) * 4, t0y + 8 + (i * 2.4) + Math.sin(a) * 1.5, 0.9, i ? pal.fire2 : pal.fire3, 220);
    }
  }
  // ---- hanging rope + iron hook from above (behind the flame crown) ----
  {
    const hookX = cx + lean * 0.4, hookY = topY - 2, topR = hookY - 20;
    fb.thick(hookX, topR, hookX + lean * 0.3, hookY - 4, 2.0, 2.2, pal.rope, 255);
    fb.line(hookX + 0.7, topR + 1, hookX + 0.7 + lean * 0.3, hookY - 5, pal.rope0, 220);
    for (let i = 0; i < 2; i++) {
      const yy = topR + 5 + i * 8;
      fb.thick(hookX - 1.5 + lean * i * 0.08, yy, hookX + 1.7 + lean * i * 0.08, yy + 2.2, 1.1, 1.1, pal.rope0, 230);
    }
    // iron ring at the rope top
    fb.diskO(hookX, topR - 0.6, 1.9, pal.gold0 || pal.cap1, ink); fb.disk(hookX - 0.4, topR - 0.8, 0.7, pal.gold, 230);
  }
  // ---- flame-hair crown (behind cap) ----
  const crownL = Math.max(0.45, p.flame * 0.75 + 0.2) * (p.deflate > 0.3 ? 0.66 : 1);
  const capX = cx + lean * 0.8, capY = topY;
  const flick = Math.sin(fi * 0.8) * 0.35;
  // back row (darker, taller)
  choFlame(fb, capX - 6.0, capY - 1.5, 15 * crownL * (0.86 + 0.1 * Math.sin(fi + 1)), 3.4, pal, ink, -0.5 + flick * 0.4, false);
  choFlame(fb, capX + 5.8, capY - 1.5, 16 * crownL * (0.86 + 0.1 * Math.sin(fi + 2)), 3.4, pal, ink, 0.55 + flick * 0.4, false);
  choFlame(fb, capX - 1.8, capY - 2.5, 21 * crownL, 4.2, pal, ink, -0.22 + flick * 0.5, true);
  choFlame(fb, capX + 2.6, capY - 2.5, 18 * crownL, 3.6, pal, ink, 0.3 + flick * 0.5, false);
  // ---- wisp arms (small flame claws on smoke arms) ----
  for (const s of [-1, 1]) {
    const arm = s < 0 ? p.armL : p.armR;
    const shx = cx + s * (rx - 0.5), shy = cy + 1.5;
    const hx = cx + s * (rx + 5.2 + Math.max(-2, arm) * 1.1), hy = cy + 2 + Math.min(4, arm * 2.0) + Math.sin(fi * 0.6 + s) * 1.2;
    // thin smoke arm ribbon
    const ap = new Float32Array(12), aw = [1.8, 1.5, 1.2, 1.0];
    huPts(shx, shy, shx + s * 2.4, shy + 1.4 - arm * 0.8, hx, hy, aw, ap, 0);
    huRibbon(fb, ap, aw, pal.tail1, ink, pal.tail0, -1, pal.inkHi, 1);
    // flame claw: three tongues
    choFlame(fb, hx, hy + 1.5, 8.5, 2.8, pal, ink, s * 0.4 + arm * 0.25, true);
    fb.line(hx - 1.4 * s, hy - 1.4, hx - 3.0 * s, hy - 3.6, pal.fire3, 230);
    fb.line(hx, hy - 2.2, hx - 0.8 * s, hy - 5.0, pal.fire4, 235);
    fb.line(hx + 1.4 * s, hy - 1.4, hx + 2.6 * s, hy - 3.4, pal.fire2, 230);
  }
  // ---- radial flame burst behind the body on strike ----
  if (p.burst > 0.12) {
    const b = p.burst, nSp = 11;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < nSp; i++) {
        const a = i * Math.PI * 2 / nSp + 0.22 + pass * 0.3;
        const r0 = rx * 0.7, r1 = r0 + (pass ? 4.5 + b * 6 : 8 + b * 13) * (i % 2 ? 0.72 : 1);
        const wA = 0.22 - pass * 0.06;
        const x0 = cx + Math.cos(a - wA) * r0, y0 = cy + Math.sin(a - wA) * r0 * 1.25;
        const x1 = cx + Math.cos(a + wA) * r0, y1 = cy + Math.sin(a + wA) * r0 * 1.25;
        const x2 = cx + Math.cos(a) * r1, y2 = cy + Math.sin(a) * r1 * 1.25;
        fb.polyO([x0, y0, x2, y2, x1, y1], pass ? pal.fire2 : pal.fire1, ink);
        if (!pass) fb.poly([cx + Math.cos(a - wA * 0.5) * r0, cy + Math.sin(a - wA * 0.5) * r0 * 1.25, x2, y2, cx + Math.cos(a + wA * 0.5) * r0, cy + Math.sin(a + wA * 0.5) * r0 * 1.25], pal.fire4, 235);
      }
    }
    fb.ell(cx, cy, rx * 0.8 + b * 3.4, ry * 0.8 + b * 3.4, pal.fire1, 46);
  }
  // ---- tattered paper strips behind the barrel (side tears) ----
  if (!back) {
    for (const s of [-1, 1]) {
      const tx = cx + s * (rx - 0.8), ty = cy - ry * 0.25;
      fb.polyO([tx, ty, tx + s * 4.6, ty + 2.2, tx + s * 2.6, ty + 4.6, tx + s * 5.0, ty + 8.0, tx + s * 1.6, ty + 7.4, tx + s * 0.6, ty + 11.2, tx - s * 1.2, ty + 7.0], s > 0 ? pal.p1 : pal.p1, ink);
      fb.line(tx + s * 0.4, ty + 1.6, tx + s * 3.0, ty + 6.4, s > 0 ? pal.p0 : pal.p2, 220);
    }
  }
  // ---- torn paper hem strips hanging under the barrel ----
  for (let i = 0; i < 5; i++) {
    const hx = cx - rx * 0.78 + i * (rx * 1.56 / 4), hy = botY - 1.2;
    const len = 4.2 + ((i * 7 + fi) % 3) * 1.5;
    const col = i % 2 ? pal.p1 : pal.p0;
    fb.polyO([hx - 2.0, hy, hx + 2.0, hy, hx + 1.2 + (i - 2) * 0.3, hy + len, hx - 1.6 + (i - 2) * 0.3, hy + len * 0.8], col, ink);
  }
  // ---- lantern barrel ----
  const body = [];
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2;
    const bulge = 1 + 0.07 * Math.cos(a * 2);
    body.push(cx + Math.cos(a) * rx * bulge + lean * (0.4 - Math.sin(a) * 0.5), cy + Math.sin(a) * ry);
  }
  fb.polyO(body, pal.p1, ink);
  // 5-tone cylindrical shading: deep right edge, dark low right, lit left band, hot core band, specular
  fb.poly([cx + rx * 0.34, cy - ry * 0.96, cx + rx * 1.05, cy - ry * 0.3, cx + rx * 1.02, cy + ry * 0.5, cx + rx * 0.42, cy + ry * 0.98, cx + rx * 0.58, cy, cx + rx * 0.18, cy - ry * 0.4], pal.p0, 240);
  fb.poly([cx + rx * 0.74, cy - ry * 0.6, cx + rx * 1.0, cy - ry * 0.1, cx + rx * 0.94, cy + ry * 0.42, cx + rx * 0.66, cy + ry * 0.82, cx + rx * 0.74, cy + ry * 0.1], pal.c0, 175);
  // lit left band + highlight
  fb.poly([cx - rx * 0.9, cy - ry * 0.1, cx - rx * 0.74, cy - ry * 0.62, cx - rx * 0.36, cy - ry * 0.94, cx - rx * 0.12, cy - ry * 0.86, cx - rx * 0.5, cy - ry * 0.46, cx - rx * 0.66, cy + ry * 0.2, cx - rx * 0.62, cy + ry * 0.66, cx - rx * 0.86, cy + ry * 0.36], pal.p2);
  fb.thick(cx - rx * 0.62, cy - ry * 0.5, cx - rx * 0.34, cy - ry * 0.8, 1.5, 1.4, pal.p3);
  fb.thick(cx - rx * 0.76, cy - ry * 0.16, cx - rx * 0.66, cy + ry * 0.3, 1.0, 1.0, pal.p4, 230);
  // inner glow behind face (ember core)
  fb.ell(cx + rx * 0.02, cy + ry * 0.12, rx * 0.62, ry * 0.68, pal.p2, 0); // no-op placeholder for symmetry
  fb.ell(cx, cy + 1.5, rx * 0.5, ry * 0.56, pal.p3, 90);
  // paper ribs (bamboo hoops) curved
  for (let i = -3; i <= 3; i++) {
    const f = i / 4.2, y0 = cy + f * ry, hw = rx * Math.sqrt(Math.max(0.08, 1 - f * f * 0.9));
    fb.thick(cx - hw + 1.2, y0, cx + hw - 1.2, y0 + 0.5, 1.0, 1.0, pal.p0, 215);
    if (i !== 0) fb.thick(cx - hw + 2.4, y0 - 0.85, cx + hw - 3.4, y0 - 0.55, 0.8, 0.8, pal.p3, 190);
  }
  // vertical seam
  fb.line(cx + rx * 0.5, cy - ry * 0.8, cx + rx * 0.56, cy + ry * 0.8, pal.p0, 190);
  // ---- iron caps (top + bottom) with gold rim + rivets ----
  fb.polyO([capX - rx * 0.52, capY - 2.0, capX + rx * 0.52, capY - 2.0, capX + rx * 0.46, capY + 2.6, capX - rx * 0.46, capY + 2.6], pal.cap0, ink);
  fb.poly([capX - rx * 0.44, capY - 1.4, capX - rx * 0.1, capY - 1.4, capX - rx * 0.14, capY + 0.6, capX - rx * 0.4, capY + 0.6], pal.capHi, 220);
  fb.thick(capX - rx * 0.44, capY + 1.6, capX + rx * 0.44, capY + 1.6, 1.15, 1.15, pal.gold);
  for (const s of [-1, 1]) { fb.disk(capX + s * rx * 0.3, capY + 0.1, 0.75, pal.goldHi); }
  fb.diskO(capX, capY - 2.6, 2.0, pal.gold, ink); fb.disk(capX - 0.55, capY - 3.1, 0.7, pal.goldHi);
  // bottom cap
  fb.polyO([cx - rx * 0.5, botY - 1.6, cx + rx * 0.5, botY - 1.6, cx + rx * 0.42, botY + 2.4, cx - rx * 0.42, botY + 2.4], pal.cap0, ink);
  fb.poly([cx - rx * 0.42, botY - 1.0, cx - rx * 0.12, botY - 1.0, cx - rx * 0.16, botY + 0.8, cx - rx * 0.38, botY + 0.8], pal.capHi, 215);
  fb.thick(cx - rx * 0.42, botY + 1.4, cx + rx * 0.42, botY + 1.4, 1.1, 1.1, pal.gold);
  // hanging rope knot + tassel under bottom cap
  const ts = Math.sin(fi * 0.5) * 1.4;
  fb.diskO(cx, botY + 3.4, 1.7, pal.tassel, ink);
  fb.thick(cx + 0.4, botY + 4.8, cx + 1.2 + ts, botY + 9.2, 1.4, 1.9, pal.tassel);
  fb.thick(cx + 0.2, botY + 5.4, cx + 0.6 + ts * 0.8, botY + 8.6, 0.7, 0.8, pal.tasselHi, 230);
  fb.ell(cx + 1.3 + ts, botY + 9.9, 1.5, 1.8, pal.tassel);
  fb.disk(cx + 0.9 + ts, botY + 9.4, 0.6, pal.goldHi, 235);
  if (elite) {
    // gold crown spikes beside the flame crown
    fb.polyO([capX - rx * 0.56, capY - 2.4, capX - rx * 0.74, capY - 8.4, capX - rx * 0.26, capY - 4.2, capX, capY - 10.2, capX + rx * 0.26, capY - 4.2, capX + rx * 0.74, capY - 8.4, capX + rx * 0.56, capY - 2.4], pal.gold, ink);
    fb.disk(capX, capY - 4.6, 1.25, pal.tassel);
    fb.disk(capX - 0.4, capY - 5.0, 0.5, P.white, 220);
  }
  // ---- face: oni mask (front & side) ----
  if (!back) {
    const fcx = cx + (side ? 1.8 * (p.faceish || 1) : 0) + lean * 0.15;
    const fcy = cy - 0.4;
    const fw = rx * 0.78, fh = ry * 0.66;
    // lacquered mask plate with jaw extending down
    const maskPts = [fcx - fw, fcy - fh * 0.86, fcx - fw * 0.45, fcy - fh * 1.02, fcx + fw * 0.45, fcy - fh * 1.02, fcx + fw, fcy - fh * 0.86, fcx + fw * 0.88, fcy + fh * 0.2, fcx + fw * 0.55, fcy + fh * 0.78, fcx + fw * 0.2, fcy + fh * (1.02 + Math.min(0.6, p.mouth * 0.4)), fcx - fw * 0.2, fcy + fh * (1.02 + Math.min(0.6, p.mouth * 0.4)), fcx - fw * 0.55, fcy + fh * 0.78, fcx - fw * 0.88, fcy + fh * 0.2];
    fb.polyO(maskPts, pal.mask1, ink);
    // mask shading: deep underside, lit upper-right cheek, highlight ridge
    fb.poly([fcx - fw * 0.82, fcy + fh * 0.1, fcx - fw * 0.5, fcy + fh * 0.72, fcx - fw * 0.18, fcy + fh * 0.96, fcx - fw * 0.25, fcy + fh * 0.3, fcx - fw * 0.55, fcy - fh * 0.4], pal.mask0, 230);
    fb.poly([fcx + fw * 0.2, fcy - fh * 0.96, fcx + fw * 0.92, fcy - fh * 0.8, fcx + fw * 0.8, fcy + fh * 0.1, fcx + fw * 0.5, fcy - fh * 0.2, fcx + fw * 0.36, fcy - fh * 0.7], pal.mask2);
    fb.thick(fcx + fw * 0.2, fcy - fh * 0.9, fcx + fw * 0.8, fcy - fh * 0.76, 1.2, 1.2, pal.maskHi, 230);
    // brow ridges: heavy gold-capped snarl
    fb.polyO([fcx - fw * 0.98, fcy - fh * 0.5, fcx - fw * 0.16, fcy - fh * 0.28, fcx - fw * 0.08, fcy - fh * 0.08, fcx - fw * 0.9, fcy - fh * 0.2], pal.cap0, ink);
    fb.polyO([fcx + fw * 0.98, fcy - fh * 0.5, fcx + fw * 0.16, fcy - fh * 0.28, fcx + fw * 0.08, fcy - fh * 0.08, fcx + fw * 0.9, fcy - fh * 0.2], pal.cap0, ink);
    fb.thick(fcx - fw * 0.86, fcy - fh * 0.42, fcx - fw * 0.22, fcy - fh * 0.24, 0.9, 0.8, pal.gold, 235);
    fb.thick(fcx + fw * 0.86, fcy - fh * 0.42, fcx + fw * 0.22, fcy - fh * 0.24, 0.9, 0.8, pal.goldHi, 235);
    // slit glowing eyes (angled inward)
    for (const s of [-1, 1]) {
      const ex = fcx + s * fw * 0.48, ey = fcy - fh * 0.04;
      const blink = p.blink > 0.5;
      if (blink) { fb.thick(ex - fw * 0.3, ey, ex + fw * 0.3, ey + 0.4, 1.3, 1.3, pal.cap0); continue; }
      const glow = 0.6 + 0.4 * (p.glow || 0);
      fb.ell(ex, ey, fw * 0.4, fh * 0.24, pal.eyeRim, 70 * glow);
      fb.polyO([ex - s * fw * 0.34, ey + fh * 0.06, ex + s * fw * 0.1, ey - fh * 0.17, ex + s * fw * 0.36, ey + fh * 0.04, ex + s * fw * 0.12, ey + fh * 0.15], pal.eye, ink);
      fb.poly([ex - s * fw * 0.14, ey + fh * 0.05, ex + s * fw * 0.12, ey - fh * 0.08, ex + s * fw * 0.24, ey + fh * 0.02, ex + s * fw * 0.08, ey + fh * 0.08], pal.eyeCore);
      fb.disk(ex - s * fw * 0.02, ey + fh * 0.02, 0.7, pal.pupil || pal.cap0);
    }
    // nose ridge
    fb.polyO([fcx - 2.0, fcy - fh * 0.14, fcx + 2.0, fcy - fh * 0.14, fcx + 2.8, fcy + fh * 0.3, fcx, fcy + fh * 0.44, fcx - 2.8, fcy + fh * 0.3], pal.mask2, ink);
    fb.line(fcx - 0.2, fcy - fh * 0.08, fcx - 0.4, fcy + fh * 0.34, pal.maskHi, 220);
    fb.diskO(fcx, fcy + fh * 0.46, 1.15, pal.mask0, ink);
    // fanged grin (opens with p.mouth)
    const open = Math.max(0, Math.min(1.3, p.mouth));
    const my = fcy + fh * 0.62, mw = fw * (0.72 + open * 0.14), mh = 2.4 + open * 5.6;
    fb.polyO([fcx - mw, my - 1.0, fcx - mw * 0.4, my - 1.8, fcx + mw * 0.4, my - 1.8, fcx + mw, my - 1.0, fcx + mw * 0.72, my + mh * 0.62, fcx + mw * 0.24, my + mh, fcx - mw * 0.24, my + mh, fcx - mw * 0.72, my + mh * 0.62], pal.mouth, ink);
    // inner ember fire
    fb.ell(fcx, my + mh * 0.66, mw * 0.56, Math.max(0.7, mh * 0.42), pal.throat0);
    fb.poly([fcx - mw * 0.34, my + mh * 0.94, fcx, my + mh * 0.94 - mh * (0.5 + 0.18 * open), fcx + mw * 0.34, my + mh * 0.94], pal.throat1);
    fb.poly([fcx - mw * 0.14, my + mh * 0.9, fcx, my + mh * 0.9 - mh * (0.26 + 0.1 * open), fcx + mw * 0.14, my + mh * 0.9], pal.fire3);
    // upper fangs (long canines + small teeth)
    for (const s of [-1, 1]) {
      const tx = fcx + s * mw * 0.56;
      fb.polyO([tx - 1.35, my - 1.3, tx + 1.35, my - 1.3, tx + s * 0.3, my + 2.6 + open * 0.9], pal.tooth, ink);
      fb.line(tx - 0.5, my - 0.8, tx, my + 1.4, pal.tooth0, 220);
      const tx2 = fcx + s * mw * 0.2;
      fb.polyO([tx2 - 1.0, my - 1.5, tx2 + 1.0, my - 1.5, tx2 + s * 0.1, my + 1.3], pal.tooth, ink);
    }
    // lower tusks
    for (const s of [-1, 1]) {
      const tx = fcx + s * mw * 0.4;
      fb.polyO([tx - 1.15, my + mh * 0.86, tx + 1.15, my + mh * 0.86, tx + s * 0.2, my + mh * 0.86 - 2.3], pal.tooth, ink);
    }
    // ember tongue wisp when mouth wide (kept subtle, not a mascot tongue)
    if (p.tongue > 0.75 && open > 0.45) {
      const tl = 4 + (p.tongue - 0.75) * 8;
      choFlame(fb, fcx + 1.0, my + mh * 0.9 + tl * 0.4, tl, 1.9, pal, ink, Math.sin(fi * 0.7) * 0.3, true);
    }
    // mask cheek studs
    for (const s of [-1, 1]) { fb.disk(fcx + s * fw * 0.72, fcy + fh * 0.42, 0.95, pal.gold); fb.disk(fcx + s * fw * 0.72 - 0.3, fcy + fh * 0.42 - 0.3, 0.4, pal.goldHi); }
    // mask top rim gold crest
    fb.polyO([fcx - 3.4, fcy - fh * 0.98, fcx, fcy - fh * 1.28, fcx + 3.4, fcy - fh * 0.98, fcx, fcy - fh * 0.86], pal.gold, ink);
    fb.disk(fcx - 0.6, fcy - fh * 1.02, 0.6, pal.goldHi);
  } else {
    // ---- BACK: seal paper + back ribs + ember cracks ----
    fb.ell(cx, cy - 1, rx * 0.58, ry * 0.42, pal.p0, 235);
    fb.ell(cx, cy - 1, rx * 0.46, ry * 0.32, pal.p2, 245);
    // crossed seal strokes (kanji-like)
    fb.thick(cx - 3.4, cy - 3.0, cx + 3.4, cy - 3.0, 1.5, 1.5, pal.cap0);
    fb.thick(cx, cy - 6.0, cx, cy + 3.2, 1.5, 1.5, pal.cap0);
    fb.thick(cx - 2.6, cy + 1.6, cx + 2.6, cy + 1.6, 1.3, 1.3, pal.cap0);
    fb.diskO(cx, cy + 5.6, 1.4, pal.tassel, ink);
    // glowing paper seams
    for (const s of [-1, 1]) fb.thick(cx + s * (rx - 2.6), cy - 4, cx + s * (rx - 2.2), cy + 5, 1.0, 0.8, pal.fire2, 220);
    for (let i = 0; i < 3; i++) { const yy = cy - 7 + i * 7; fb.line(cx - 3 + i, yy, cx - 1 + i * 2, yy + 3, pal.p4, 220); }
  }
  // ---- charging embers ----
  if (p.glow > 0.05) {
    const g = p.glow;
    for (let i = 0; i < 6; i++) {
      const a = fi * 0.5 + i * 1.257, rr = 15 - g * 5 + (i % 2) * 2.5;
      fb.disk(cx + Math.cos(a) * rr, cy + 2 + Math.sin(a) * rr * 0.8, 1.0 + g * 0.9, i % 2 ? pal.fire3 : pal.fire2, 235);
    }
  }
  if (p.burst > 0.25) { const bx2 = cx + 15, by2 = cy + 2; fb.glint(bx2, by2, 3.5 + p.burst * 4.5, pal.fire4, pal.fire2); fb.disk(bx2 - 1, by2 + 1, 3.2 + p.burst * 2.2, pal.fire2, 165); }
  if (p.stars > 0.5) ykStars(fb, cx, topY - 24, 3, p.clock, pal.gold, pal.fire4);
  if (p.dissolve > 0) {
    fb.erode(p.dissolve, 23);
    for (let i = 0; i < 10; i++) {
      const a = i * 0.7 + 0.3, rad = 9 + p.dissolve * 18 + (i % 3) * 3;
      const px = cx + Math.cos(a) * rad, py = cy - 2 + Math.sin(a) * rad * 0.9 - p.dissolve * 8;
      if (i % 3 === 0) fb.disk(px, py, 1.7, pal.fire2, 235);
      else fb.polyO([px - 2, py - 1.5, px + 2, py - 2, px + 2.4, py + 1.4, px - 1.6, py + 1.8], i % 2 ? pal.p2 : pal.p1, ink);
    }
  }
  fb.polish({ cool: '#ffe1a8', warm: '#ff9a5a', ink: '#1e1224', coolK: 0.34, warmK: 0.3 });
}

ACTORS.chochin = {
  cw: 150, ch: 150, ox: 75, oy: 112,
  base: CHO_BASE,
  clips: compileActor({ base: CHO_BASE, clips: CHO_CLIPS }),
  draw(fb, p, pose, view, face) { drawChochin(fb, p, view, pose); },
  variantKey(pose) { return pose.elite ? '1' : '0'; },
};

// ===========================================================================
// YOKAI 3 — KASA, the umbrella yokai (~48px)
// ===========================================================================
const KASA_PAL = {
  c0: '#1a123e', c1: '#2b226c', c2: '#463cb0', c3: '#6e60e0', cHi: '#a89cff',
  rib: '#e8c46a', ribHi: '#fff0b8', rib0: '#9a7a34', trim: '#d63a3f',
  inside: '#3a1438', inside0: '#1a081e',
  straw0: '#3e2a1a', straw1: '#72522a', straw2: '#a88246', straw3: '#e0be7c', strawHi: '#fff0c4',
  bone0: '#7a6e5c', bone1: '#b8a888', bone2: '#ece0c4',
  wood0: '#4a2e1a', wood1: '#8a5e36', wood2: '#c8985a',
  strap: '#d63a3f', eyeW: '#fff2d0', eyeShade: '#e0aa58', iris0: '#2a1248', iris: '#5a2a9a', irisHi: '#c07aff', irisGold: '#ffcf5a', pupil: '#12080c', glow: '#ffd45a',
  tongue: '#e8484c', tongueHi: '#ff9a90', tongue0: '#8e2230',
  shield0: '#4bbd8c', shield1: '#b6ffe6', gold: '#f6c453', goldHi: '#ffe9a8', patch: '#f6e6c8', seal: '#d63a3f', rain: '#a9c8ff', ink: '#1a1228',
};
const KASA_PAL_E = Object.assign({}, KASA_PAL, {
  c0: '#3a0c20', c1: '#6a1630', c2: '#a42238', c3: '#e85058', cHi: '#ff9a90',
  rib: '#ffe9a8', ribHi: '#ffffff', inside: '#2a0c20', gold: '#ffe9a8', iris: '#b0304a', irisHi: '#ff9a8a', iris0: '#3a0c20', irisGold: '#ffe08a',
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
    const a = ang + i * 0.55;
    fb.thick(x, y, x + Math.cos(a) * 4.6, y + Math.sin(a) * 4.6, 1.6, 0.8, pal.bone2);
    fb.line(x + Math.cos(a) * 3.4, y + Math.sin(a) * 3.4, x + Math.cos(a) * 4.8, y + Math.sin(a) * 4.8, ink);
  }
}
function kasaArm(fb, sx, sy, hx, hy, pal, ink, back) {
  const ex = (sx + hx) / 2 + (sy - hy) * 0.14, ey = (sy + hy) / 2 + 3.4;
  fb.limbO(sx, sy, ex, ey, 2.8, 2.4, back ? pal.bone0 : pal.bone1, ink);
  fb.limbO(ex, ey, hx, hy, 2.4, 2.0, back ? pal.bone0 : pal.bone2, ink);
  fb.thick(ex - 0.8, ey - 0.8, hx - 0.8, hy - 0.8, 0.8, 0.6, back ? pal.bone1 : P.paper2, 200);
  fb.diskO(ex, ey, 2.0, back ? pal.bone0 : pal.bone1, ink);
  fb.disk(ex - 0.5, ey - 0.6, 0.7, back ? pal.bone1 : pal.bone2, 230);
  kasaClaw(fb, hx, hy, Math.atan2(hy - ey, hx - ex), pal, ink);
}
function kasaGetaLeg(fb, hipX, hipY, footX, footY, pal, ink, back, dangle) {
  // thin straw-wrapped shin + wooden geta sandal with red strap
  const kx = (hipX + footX) / 2 + (dangle ? -1.5 : 1.2), ky = (hipY + footY) / 2;
  fb.limbO(hipX, hipY, kx, ky, 3.0, 2.6, back ? pal.bone0 : pal.bone1, ink);
  fb.limbO(kx, ky, footX, footY - 1.4, 2.6, 2.2, back ? pal.bone0 : pal.bone2, ink);
  fb.thick(hipX - 0.2, hipY + 1.4, kx - 0.2, ky - 0.4, 0.9, 0.8, back ? pal.straw2 : pal.strawHi, 205);
  fb.diskO(kx, ky, 2.0, back ? pal.bone0 : pal.bone1, ink);
  fb.disk(kx - 0.6, ky - 0.6, 0.7, back ? pal.bone1 : pal.bone2, 235);
  // ankle wrap
  fb.thick(footX - 1.8, footY - 3.4, footX + 1.8, footY - 3.2, 1.3, 1.3, pal.straw2, 235);
  // tabi foot peeking above sandal
  fb.ellO(footX + 0.6, footY - 1.7, 3.0, 1.8, back ? pal.bone1 : pal.bone2, ink);
  // geta plank + two teeth
  fb.rect(footX - 2.6, footY - 0.5, footX - 0.9, footY + 0.8, pal.wood0);
  fb.rect(footX + 1.2, footY - 0.5, footX + 2.9, footY + 0.8, pal.wood0);
  fb.thick(footX - 3.0, footY - 0.55, footX + 4.2, footY - 0.55, 1.55, 1.55, back ? pal.wood0 : pal.wood1);
  fb.thick(footX - 2.6, footY - 1.0, footX + 3.6, footY - 1.0, 0.8, 0.8, back ? pal.wood1 : pal.wood2, 220);
  fb.thick(footX - 1.6, footY - 3.2, footX + 0.4, footY - 1.6, 1.15, 1.15, pal.strap);
  fb.thick(footX + 0.4, footY - 1.6, footX + 2.8, footY - 3.1, 1.15, 1.15, pal.strap);
}

// KASA v2 — tall one-eyed umbrella ghost: tattered violet wagasa canopy with a
// huge glowing eye, lolling tongue, ragged straw cloak, dangling sandaled limbs.
function drawKasa(fb, p, view, pose) {
  const pal = (pose && pose.elite) ? KASA_PAL_E : KASA_PAL, ink = INK;
  const elite = pose && pose.elite;
  const fi = p._fi || 0;
  const back = view === 2, front = view === 1, side = !back && !front;
  const cx = p.x + (p.lean || 0) * 0.5, by = p.lift, sq = p.squash;
  const rimY = -35 + by + (1 - sq) * 11, rimW = 24.5 * (0.92 + 0.08 * sq);
  const topY = rimY - 22.5 * (0.9 + 0.1 * sq) + p.tilt * 0.15;
  const tx = cx + p.tilt + p.tiltY * 0.4, ty = topY, domeH = rimY - ty;
  const footY = -1.6 + Math.min(0, by) * 0.5;
  // floor shadow + swirl
  fb.ell(cx * 0.7, 2.0, 18, 4.4, C('#04060d'), 125);
  if (p.swirl > 0.05) {
    const s = p.swirl;
    fb.arc(cx, 6, 24 * s, 0.3, 2.7, 2.5, pal.c1, 215);
    fb.arc(cx, 6, 14 * s, 3.4, 5.6, 2.0, pal.rib, 195);
    fb.arc(cx, 6, 30 * s, 0.9, 2.3, 1.5, pal.rain, 140);
  }
  // ---- rain streaks around the silhouette ----
  for (let i = 0; i < 7; i++) {
    const rx0 = cx - 26 + ((i * 37 + 11) % 52), ry0 = -66 + ((i * 23 + 7) % 54) + ((fi * 3 + i * 5) % 6);
    fb.line(rx0, ry0, rx0 - 1.6, ry0 + 6.5, pal.rain, 130);
  }
  // ---- dark underside of the canopy ----
  fb.ell(cx + p.tilt * 0.5, rimY + 1.6, rimW - 2.4, 4.6, pal.inside, 255);
  fb.ell(cx + p.tilt * 0.5, rimY + 1.2, rimW - 8, 2.4, pal.inside0, 255);
  // ---- tattered straw cloak body hanging beneath the canopy ----
  {
    const topW = rimW * 0.64, hemY = rimY + 21.5 + Math.min(2, Math.max(-2, by * 0.25)), waistY = (rimY + hemY) / 2 + 1;
    const flutX = Math.sin(fi * 0.5) * 1.5 + (p.tilt || 0) * 0.5;
    // dark robe core
    fb.polyO([cx - topW, rimY + 1.5, cx + topW, rimY + 1.5, cx + topW * 0.86 + flutX * 0.4, waistY, cx + topW * 0.72 + flutX * 0.8, hemY, cx - topW * 0.72 + flutX * 0.8, hemY, cx - topW * 0.86 + flutX * 0.4, waistY], back ? pal.c0 : pal.c1, ink);
    // ragged straw strands (lit left → shade right)
    const n = 9;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), ux2 = (u - 0.5) * 2;
      const x0 = cx + ux2 * (topW - 0.5), x1 = cx + ux2 * (topW * 0.68) + flutX * (0.6 + 0.3 * Math.abs(ux2)), len = 5.5 + ((i * 5 + fi) % 3) * 1.7 + (1 - Math.abs(ux2)) * 2.4;
      const col = back ? (i % 2 ? pal.straw1 : pal.straw0) : (i < 3 ? pal.straw3 : i < 6 ? pal.straw2 : i < 8 ? pal.straw1 : pal.straw0);
      const y1 = hemY + len;
      fb.polyO([x0 - 2.6, rimY + 5, x0 + 2.6, rimY + 5, x1 + 2.4 + ux2 * 1.2, y1, x1 + ux2 * 1.6, y1 + 2.6, x1 - 1.6 + ux2 * 1.6, y1 - 0.6, x1 - 2.2 + ux2 * 1.2, y1 + 1.4], col, ink);
      fb.line(x0 - (i < 4 ? 0.5 : -0.5), rimY + 8, x1 - (i < 4 ? 0.5 : -0.5) + ux2, y1 - 1.5, i < 4 ? pal.strawHi : pal.straw0, i < 4 ? 200 : 215);
    }
    // front lit sheen along the straw
    if (!back) {
      fb.poly([cx - topW * 0.86, rimY + 5, cx - topW * 0.5, rimY + 5, cx - topW * 0.46 + flutX * 0.4, waistY + 2, cx - topW * 0.68 + flutX * 0.5, waistY + 1], pal.straw3, 215);
      fb.thick(cx - topW * 0.76, rimY + 6.5, cx - topW * 0.56 + flutX * 0.4, waistY - 1, 1.2, 1.0, pal.strawHi, 225);
      // shade on right
      fb.poly([cx + topW * 0.5, rimY + 4, cx + topW * 0.9, rimY + 4, cx + topW * 0.72 + flutX * 0.4, waistY + 1, cx + topW * 0.42 + flutX * 0.4, waistY + 2], pal.straw0, 205);
    }
    // shimenawa rope belt + knot + paper shide
    const bw = topW * 0.9;
    fb.thick(cx - bw + flutX * 0.3, waistY + 0.5, cx + bw + flutX * 0.3, waistY + 0.5, 2.8, 2.8, back ? pal.straw1 : pal.rib);
    fb.thick(cx - bw + 1.6 + flutX * 0.3, waistY - 0.5, cx + bw - 2.6 + flutX * 0.3, waistY - 0.5, 0.9, 0.9, back ? pal.straw2 : pal.ribHi, 225);
    for (let i = 0; i < 4; i++) fb.line(cx - bw * 0.6 + i * bw * 0.4 + flutX * 0.3, waistY - 0.6, cx - bw * 0.5 + i * bw * 0.4 + flutX * 0.3, waistY + 1.8, pal.wood0, 210);
    if (!back) {
      // hanging paper shide + rope end tassel
      const sx2 = cx + bw * 0.5 + flutX * 0.4, sy2 = waistY + 1.5;
      fb.polyO([sx2 - 1.6, sy2, sx2 + 1.6, sy2, sx2 + 2.0, sy2 + 3.4, sx2 + 4.2, sy2 + 4.0, sx2 + 0.6, sy2 + 6.8, sx2 - 1.8, sy2 + 9.6, sx2 - 1.8, sy2 + 5.6, sx2 - 3.4, sy2 + 4.2, sx2 - 0.8, sy2 + 2.8], pal.patch, ink);
      fb.line(sx2 + 0.2, sy2 + 4.6, sx2 + 1.0, sy2 + 7.4, pal.seal, 220);
      fb.thick(cx - bw * 0.42 + flutX * 0.4, waistY + 2.2, cx - bw * 0.48 + flutX * 0.8, waistY + 9.5, 1.4, 1.8, pal.trim);
      fb.disk(cx - bw * 0.5 + flutX * 0.8, waistY + 10.2, 1.5, pal.trim);
    }
  }
  // ---- dangling legs (over the ragged cloak hem) ----
  if (front) {
    kasaGetaLeg(fb, cx - 4.6, rimY + 18, cx - 6.2 + p.legT * 2.4, footY, pal, ink, false, false);
    kasaGetaLeg(fb, cx + 4.6, rimY + 18, cx + 6.0 - p.legT * 2.4, footY - Math.max(0, p.legT) * 2.2, pal, ink, false, false);
  } else if (side) {
    // far leg (shorter, dangling behind the hem)
    kasaGetaLeg(fb, cx - 2.6, rimY + 18, cx - 8.6 - p.legT * 3.0, footY - 8 - Math.max(0, -p.legT) * 2.5, pal, ink, true, true);
    // near leg plants / swings on the floor
    kasaGetaLeg(fb, cx + 3.0, rimY + 19, cx + 2.0 + p.legT * 4.8, footY - Math.max(0, p.legT) * 2.4, pal, ink, false, false);
  } else {
    kasaGetaLeg(fb, cx - 4.6, rimY + 18, cx - 6.2, footY, pal, ink, true, false);
    kasaGetaLeg(fb, cx + 4.6, rimY + 18, cx + 6.0, footY, pal, ink, true, false);
  }
  // ---- dangling arms with claws (behind canopy rim) ----
  if (front) {
    kasaArm(fb, cx - rimW + 5, rimY + 3, cx - rimW - 3 + p.armLx, rimY + 10 + p.armLy, pal, ink, true);
    kasaArm(fb, cx + rimW - 5, rimY + 3, cx + rimW + 3 + p.armRx, rimY + 10 + p.armRy, pal, ink, false);
  } else if (side) {
    kasaArm(fb, cx - rimW * 0.62, rimY + 3, cx - rimW * 0.62 - 5 + p.armLx, rimY + 11 + p.armLy, pal, ink, true);
    kasaArm(fb, cx + rimW * 0.5, rimY + 3, cx + rimW * 0.5 + 4 + p.armRx, rimY + 12 + p.armRy, pal, ink, false);
  } else {
    kasaArm(fb, cx - rimW + 6, rimY + 4, cx - rimW - 1 + p.armLx * 0.6, rimY + 12 + p.armLy * 0.6, pal, ink, true);
    kasaArm(fb, cx + rimW - 6, rimY + 4, cx + rimW + 1 + p.armRx * 0.6, rimY + 12 + p.armRy * 0.6, pal, ink, true);
  }
  // ---- canopy dome (tattered wagasa) ----
  const dome = [];
  const N = 12;
  for (let i = 0; i <= N; i++) {
    const s2 = i / N, ang = Math.PI + s2 * Math.PI;
    let x = cx + Math.cos(ang) * rimW, y = rimY + Math.sin(ang) * domeH;
    const wA = Math.sin(s2 * Math.PI);
    x += (tx - cx) * wA; y += (ty - (rimY - domeH)) * wA * 0.9;
    dome.push(x, y);
  }
  // tattered lower rim: zigzag tears hanging below the rim edge
  for (let i = 0; i < 9; i++) {
    const s2 = 1 - i / 8, ux2 = s2 * 2 - 1;
    const ex = tx + (cx + ux2 * rimW - tx) * 1.0, tear = 2.4 + ((i * 7) % 3) * 2.0 + Math.sin(fi * 0.4 + i) * 0.5;
    dome.push(cx + ux2 * rimW, rimY + 2.6 + (i % 2 ? 0.4 : -0.6));
    dome.push(cx + ux2 * (rimW - 2.2), rimY + 3.2 + tear);
  }
  fb.polyO(dome, pal.c1, ink);
  // canopy shading & highlight (right side cool deep shadow, lit left band, specular)
  fb.poly([tx + 2, ty + 2, cx + rimW - 2, rimY - 2, cx + rimW - 1, rimY + 3.4, cx + rimW * 0.45, rimY - 1.4, cx + 5, ty + 4], pal.c0, 238);
  fb.poly([tx + 7, ty + 5, cx + rimW * 0.72, rimY - 2.6, cx + rimW * 0.92, rimY + 1.6, cx + rimW * 0.5, rimY - 3.6, tx + 3.4, ty + 8], pal.c0, 205);
  fb.poly([tx - 2.5, ty + 2.6, tx - 13.5, ty + 8.6, cx - rimW + 1.6, rimY - 1.6, cx - rimW + 4.2, rimY - 5.2, tx - 7.5, ty + 4.6], pal.c2);
  fb.thick(tx - 4.5, ty + 4.2, tx - 11.5, ty + 8.4, 1.8, 2.2, pal.c3);
  fb.thick(tx - 7.5, ty + 4.6, tx - 14, ty + 7.6, 1.0, 1.2, pal.cHi, 235);
  // upper-left sheen patch
  fb.poly([cx - rimW * 0.58, ry2(rimY, ty, 0.62), cx - rimW * 0.3, ry2(rimY, ty, 0.78), cx - rimW * 0.16, ry2(rimY, ty, 0.7), cx - rimW * 0.42, ry2(rimY, ty, 0.52)], pal.c3, 200);
  // bamboo ribs radiating from apex (gold on the face side, dim on the back)
  for (let i = 0; i <= 6; i++) {
    const s2 = i / 6, ang = Math.PI + s2 * Math.PI;
    const ex = cx + Math.cos(ang) * (rimW - 0.8), ey = rimY - 1.4;
    const mx = (tx + ex) / 2 + Math.cos(ang) * 1.5, my = (ty + ey) / 2 + 1.6;
    const ribCol = back ? pal.rib0 : (i < 3 ? pal.ribHi : pal.rib);
    fb.thick(tx, ty + 1, mx, my, 1.1, 1.2, ribCol, back ? 200 : 240);
    fb.thick(mx, my, ex, ey, 1.2, 1.3, ribCol, back ? 200 : 240);
    if (!back && i < 3) fb.line(tx - 0.8, ty + 2.2, ex - 0.8, ey - 0.6, pal.ribHi, 190);
  }
  // red rim trim + gold studs along the tattered rim
  fb.thick(cx - rimW + 1.5, rimY + 0.4, cx + rimW - 1.5, rimY + 0.4, 2.2, 2.2, back ? pal.rib0 : pal.trim);
  fb.thick(cx - rimW + 2.2, rimY - 0.5, cx + rimW * 0.2, rimY - 0.5, 0.9, 0.8, back ? pal.rib : '#ff8a7a', 225);
  for (let i = 0; i < 9; i++) { const s2 = i / 8, px = cx - rimW + 2.5 + s2 * (rimW * 2 - 5); fb.diskO(px, rimY + 2.2, 1.05, pal.gold, ink); }
  // pasted paper patch + crossed seal on upper-left panel
  if (!back) {
    fb.polyO([cx - 12.5 + p.tilt * 0.4, ry2(rimY, ty, 0.42), cx - 6.8 + p.tilt * 0.6, ry2(rimY, ty, 0.58), cx - 8.6 + p.tilt * 0.6, ry2(rimY, ty, 0.74), cx - 14 + p.tilt * 0.4, ry2(rimY, ty, 0.58)], pal.patch, ink);
    fb.line(cx - 11.4 + p.tilt * 0.45, ry2(rimY, ty, 0.52), cx - 9.0 + p.tilt * 0.55, ry2(rimY, ty, 0.66), pal.seal);
    fb.line(cx - 9.4 + p.tilt * 0.5, ry2(rimY, ty, 0.5), cx - 12.0 + p.tilt * 0.45, ry2(rimY, ty, 0.68), pal.seal);
  } else {
    // back of canopy: big paper seal, seam + binding ropes
    fb.ell(cx + p.tilt * 0.3, ry2(rimY, ty, 0.52), rimW * 0.5, domeH * 0.26, pal.c0, 150);
    const pxb = tx - 5 + p.tilt * 0.3, pyb = ty + domeH * 0.55;
    fb.polyO([pxb - 4.4, pyb - 3.2, pxb + 3.6, pyb - 4.0, pxb + 4.8, pyb + 2.8, pxb - 3.0, pyb + 3.8], pal.patch, ink);
    fb.line(pxb - 2.8, pyb - 0.8, pxb + 3.0, pyb - 1.4, pal.seal);
    fb.line(pxb + 0.6, pyb - 2.4, pxb - 0.2, pyb + 2.2, pal.seal);
    fb.thick(tx - 1.4, ty + 3.2, cx - 1.4 + p.tilt * 0.2, rimY + 1.6, 3.0, 2.6, pal.wood1, 240);
    fb.thick(tx - 2.0, ty + 4.0, cx - 2.0 + p.tilt * 0.2, rimY + 1.2, 1.0, 0.9, pal.wood2, 225);
  }
  // apex finial: gold cap + ring + spike
  fb.diskO(tx, ty, 2.8, pal.gold, ink);
  fb.disk(tx - 0.75, ty - 0.85, 1.05, pal.goldHi);
  fb.polyO([tx - 1.7, ty - 2.3, tx, ty - 8.4, tx + 1.7, ty - 2.3], pal.gold, ink);
  fb.line(tx - 0.2, ty - 3.4, tx - 0.2, ty - 7.0, pal.goldHi, 235);
  if (elite) {
    fb.polyO([tx - 5.2, ty - 1.6, tx - 4.6, ty - 6.2, tx - 2.4, ty - 3.6, tx - 0.8, ty - 7.2, tx + 0.8, ty - 3.6, tx + 3.4, ty - 7.4, tx + 4.8, ty - 1.6], pal.gold, ink);
    fb.disk(tx, ty - 3.4, 1.1, pal.trim);
  }
  // ---- the great eye (front / side) ----
  if (!back) {
    const ex = cx + (front ? 0 : 5.2) + p.tilt * 0.5, ey = rimY - 9.6 + (front ? -1.2 : 0) + (p.pupilY || 0) * 0.25;
    const er = front ? 7.2 : 6.4;
    const open = Math.max(0.06, Math.min(1.35, p.eyeOpen));
    // glow halo behind the eye
    fb.ell(ex, ey, er + 3.2, er * 0.9 + 3.0, pal.glow, 46 + (p.pupilX || 0) * 6);
    if (p.blink > 0.5) {
      fb.thick(ex - er - 1.2, ey + 0.6, ex + er + 1.2, ey + 0.2, 1.7, 1.7, ink);
      fb.thick(ex - er + 0.6, ey + 1.8, ex + er - 0.8, ey + 1.4, 1.0, 1.0, pal.eyeShade, 235);
    } else if (open <= 0.36) {
      // squinting / dizzy slit
      fb.ellO(ex, ey, er * 0.92, 2.4 * (open / 0.36 + 0.35), pal.eyeW, ink);
      fb.disk(ex + (p.pupilX || 0) * 0.8, ey, 2.0, pal.iris);
      fb.disk(ex + (p.pupilX || 0) * 0.8, ey, 1.0, pal.pupil);
      fb.thick(ex - er * 0.9, ey - 0.8, ex + er * 0.9, ey - 0.8, 1.5, 1.5, ink);
    } else {
      const ryE = er * Math.min(1, 0.6 + open * 0.4) * 0.94;
      // eye white with 3-tone shading
      fb.ellO(ex, ey, er, ryE, pal.eyeW, ink);
      fb.ell(ex, ey + ryE * 0.5, er - 1.0, ryE * 0.46, pal.eyeShade, 240);
      fb.ell(ex - er * 0.34, ey - ryE * 0.36, er * 0.46, ryE * 0.36, P.paper2, 225);
      // iris: outer ring, gold mid ring, bright lower arc, slit pupil, highlights
      const ix = ex + (front ? 0.2 : 1.6) + (p.pupilX || 0) * 1.3, iy = ey + 0.25;
      fb.ellO(ix, iy, er * 0.52, er * 0.62, pal.iris0, ink);
      fb.ell(ix, iy, er * 0.44, er * 0.54, pal.iris);
      fb.ell(ix, iy + er * 0.2, er * 0.32, er * 0.3, pal.irisGold, 245);
      fb.ell(ix, iy + er * 0.02, er * 0.22, er * 0.36, pal.pupil);
      fb.ell(ix + 0.2, iy + 0.3, er * 0.1, er * 0.3, P.white, 240);
      fb.disk(ix - er * 0.2, iy - er * 0.26, er * 0.17, P.white);
      fb.disk(ix + er * 0.2, iy + er * 0.28, er * 0.08, P.white, 220);
      // heavy angry upper lid (canopy paper pressing down from the left) + lash
      fb.polyO([ex - er - 1.4, ey - ryE - 2.4, ex + er + 1.4, ey - ryE * 0.86, ex + er + 0.8, ey - ryE * 0.56, ex - er - 0.8, ey - ryE * 0.9], pal.c1, ink);
      fb.thick(ex - er - 1.2, ey - ryE * 0.86, ex + er + 1.2, ey - ryE * 0.56, 1.4, 1.3, ink);
      fb.line(ex - er * 0.5, ey - ryE - 1.9, ex - er * 0.1, ey - ryE - 2.9, pal.cHi, 220);
    }
    // small brow tuft / crease lines beside the eye (umbrella fold marks)
    fb.arc(ex + 1.5, ey - 1.0, er + 2.0, -2.5, -1.9, 1.0, pal.c3, 200);
    fb.arc(ex + 1.5, ey - 1.0, er + 2.6, -0.9, -0.4, 0.9, pal.c0, 200);
  }
  // ---- mouth + long lolling tongue (under the rim, front/side) ----
  if (!back) {
    const mx = cx + (front ? 2.6 : 8.0) + p.tilt * 0.4, my = rimY + 1.6 + (1 - sq) * 3.0;
    const mo = p.mouthOpen;
    // lips / maw
    if (mo > 0.08) {
      fb.ellO(mx, my, 3.8 + mo * 1.8, 1.8 + mo * 2.4, pal.inside0, ink);
      fb.ell(mx + 0.4, my + 0.8 + mo * 0.9, 2.2, 1.0 + mo, pal.tongue0);
      // tiny fangs
      fb.polyO([mx - 2.6, my - 1.2 - mo, mx - 1.2, my - 1.2 - mo, mx - 1.9, my + 0.4], pal.bone2, ink);
      fb.polyO([mx + 2.6, my - 1.2 - mo, mx + 1.2, my - 1.2 - mo, mx + 1.9, my + 0.4], pal.bone2, ink);
    } else {
      fb.thick(mx - 3.8, my, mx + 3.8, my + 0.3, 1.4, 1.4, ink);
    }
    // tongue: long, wet, tapered ribbon lolling out and down across the cloak
    const tl = Math.max(4, p.tongueLen * 1.55 * (0.66 + Math.max(0, p.tongueA) * 0.5));
    const wob = Math.sin(fi * 0.6) * (0.8 + p.tongueWob) + (p.tongueWob || 0) * 1.5;
    const tx0 = mx + 0.4, ty0 = my + 0.8 + mo * 0.8;
    const tg = new Float32Array(21), tw = [2.0, 2.7, 2.9, 2.6, 2.2, 1.7, 1.1, 0.5];
    huPts(tx0, ty0, tx0 + 3.4 + p.tongueA * 3.2 + wob * 0.5, ty0 + tl * 0.46 - p.tongueA * 1.8, tx0 + 2.6 + p.tongueA * 5.4 + wob, ty0 + tl, tw, tg, 0);
    huRibbon(fb, tg, tw, pal.tongue, ink, pal.tongue0, -1, pal.tongueHi, 1, 0.1, 0.55);
    fb.thick(tg[6], tg[7], tg[12], tg[13], 0.9, 0.7, pal.tongueHi, 225);
    const tipx = tg[18], tipy = tg[19];
    fb.line(tx0 + 0.4, ty0 + 2.2, tipx - 0.4, tipy - 2.2, pal.tongue0, 210);
    fb.ell(tipx, tipy + 0.4, 1.1, 1.3, pal.tongue, 240);
  }
  // ---- shield ward (dome in front) ----
  if (p.shield > 0.05) {
    const s2 = Math.min(1.2, p.shield);
    const wx = cx + 21 * s2, wy = -30 + by;
    fb.crescent(wx, wy, 27 * s2 + 4, 18 * s2 + 2, -1.25, 1.25, P.white, pal.shield1, pal.shield0);
    fb.crescent(wx - 1.5, wy, 24 * s2 + 3, 19 * s2 + 2, -1.05, 1.05, P.white, pal.shield1, pal.shield0);
    for (let i = -1; i <= 1; i++) {
      const a = i * 0.55, rx2 = wx + Math.cos(a) * 22 * s2, ry2v = wy + Math.sin(a) * 21 * s2;
      fb.glint(rx2, ry2v, 2.2 + (p.shield > 1 ? 0.6 : 0), P.white, pal.shield1);
    }
  }
  // steam puffs (overheated during recover)
  if (p.steam > 0.05) {
    for (let i = 0; i < 3; i++) {
      const px = tx + 8 + i * 5 + ((fi + i * 2) % 3), py = ty + 1 - i * 4 - ((fi + i) % 2);
      fb.ellO(px, py, 2.2 + p.steam * 1.2, 1.8 + p.steam * 0.9, '#cfd8ea', ink);
      fb.ell(px - 0.6, py - 0.5, 1.2, 0.8, P.white);
    }
  }
  if (p.stars > 0.5) ykStars(fb, tx, ty - 14, 3, p.clock, pal.gold, P.white);
  if (p.dissolve > 0) {
    fb.erode(p.dissolve, 37);
    for (let i = 0; i < 10; i++) {
      const a = i * 0.8 + 0.2, rad = 11 + p.dissolve * 17 + (i % 3) * 3;
      const px = cx + Math.cos(a) * rad, py = -30 + by + Math.sin(a) * rad * 0.8 - p.dissolve * 6;
      if (i % 3 === 0) fb.poly([px - 2.4, py - 1.2, px + 2.2, py - 2.2, px + 2.6, py + 1.2, px - 1.8, py + 1.8], i % 2 ? pal.c2 : pal.c1);
      else if (i % 3 === 1) fb.poly([px - 2, py, px + 2, py - 1.2, px + 1, py + 2.4], i % 2 ? pal.straw2 : pal.straw3, 235);
      else fb.disk(px, py, 1.4, pal.gold, 235);
    }
  }
  fb.polish({ cool: '#b6c8ff', warm: '#ffb872', ink: '#180f2a', coolK: 0.46, warmK: 0.3 });
}
function ry2(rimY, ty, f) { return rimY + (ty - rimY) * f; }

ACTORS.kasa = {
  cw: 190, ch: 168, ox: 95, oy: 128,
  base: KASA_BASE,
  clips: compileActor({ base: KASA_BASE, clips: KASA_CLIPS }),
  draw(fb, p, pose, view, face) { drawKasa(fb, p, view, pose); },
  variantKey(pose) { return pose.elite ? '1' : '0'; },
};
