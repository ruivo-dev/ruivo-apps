// Spirit bestiary: Chochin, Kasa, Sumi-nezumi and the Ink Crane boss.
// Every creature is built from one strong geometric idea (lantern, umbrella,
// ink blot, crane) and shares the same palette and light: moon rim upper-left,
// vermilion fill lower-right. Reflection variants use the same rows with the
// foxfire key.

import { Paint, blank, stamp, mirror, recolor, outline, rim } from './kit.js';
import { compileSprite, registerSprite } from './sprite.js';
import { reflectLegend } from './palette.js';

const LEGEND = {
  k: 'ink1', K: 'ink0', h: 'plum0', H: 'plum1', p: 'plum0', P: 'plum1',
  m: 'moon0', M: 'moon1', N: 'moon2', S: 'moon3',
  v: 'verm0', V: 'verm1', x: 'verm2', X: 'verm3',
  a: 'sak0', A: 'sak1', B: 'sak2',
  g: 'gold0', G: 'gold1', Y: 'gold2', Z: 'gold3',
  j: 'jade0', J: 'jade1', q: 'jade2', Q: 'jade3',
  i: 'ind0', I: 'ind1', L: 'ind2',
  f: 'skin0', F: 'skin1', T: 'skin2',
  w: 'water0', W: 'water1',
};

export const BESTIARY_LEGEND = LEGEND;
export const BESTIARY_REFLECTION = reflectLegend(LEGEND);

function compose(w, h, entries) {
  let rows = blank(w, h);
  for (const [src, x, y, flip] of entries) {
    if (!src) continue;
    rows = stamp(rows, flip ? mirror(src) : src, x, y);
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Chochin: the paper lantern spirit.
// ---------------------------------------------------------------------------

const CHOCHIN = {
  lantern: [
    '....kkkkkk....',
    '..kkVVVVVVkk..',
    '.kVVVxxxxVVVk.',
    '.kVVxxxxxxVVk.',
    'kVVxxxxxxxxVVk',
    'kVVxxxYYxxxVVk',
    'kVVxxYYYYxxVVk',
    'kVVxYYZZYYxVVk',
    'kVVxYYZZYYxVVk',
    'kVVxxYYYYxxVVk',
    'kVVxxxYYxxxVVk',
    'kVVxxxxxxxxVVk',
    '.kVVxxxxxxVVk.',
    '.kVVVxxxxVVVk.',
    '..kkVVVVVVkk..',
    '....kkkkkk....',
    '.....kkkk.....',
    '......kk......',
  ],
  lanternDim: null,
  capTop: [
    '..kkkkkk..',
    '.kGGGGGGk.',
    '..kkkkkk..',
  ],
  capBottom: [
    '..kkkkkk..',
    '.kGGGGGGk.',
    '..kkkkkk..',
  ],
  tassel: [
    '.kk.',
    '.GG.',
    '.gg.',
    '.gG.',
    '.gg.',
    '..g.',
  ],
  flame: [
    '..g..',
    '.gYg.',
    'gYZYg',
    '.gYg.',
    '..g..',
  ],
  eyeOpen: [
    '.kkk.',
    'kWWWk',
    'kYKYk',
    '.kkk.',
  ],
  eyeHalf: [
    '.....',
    '.kkk.',
    'kWkWk',
    '.kkk.',
  ],
  eyeShut: [
    '.....',
    '.....',
    '.kkk.',
    'k...k',
  ],
  eyeAngry: [
    '.kkk.',
    'kWWWk',
    'kKWKk',
    '.kkk.',
  ],
  mouthClosed: [
    '.kkkk.',
    '..kk..',
  ],
  mouthOpen: [
    '.kkkk.',
    'kKKKKk',
    'kKZZKk',
    '.kkkk.',
  ],
  mouthWide: [
    '..kkkkkk..',
    '.kKKKKKKk.',
    'kKZKKZKKKk',
    '.kKKKKKKk.',
    '..kkkkkk..',
  ],
  arm: [
    '.kk.',
    'kVVk',
    '.kV.',
    '..Vk',
    '..k.',
  ],
  wisp: [
    '.k..k.',
    'k.k.k.',
    '.k.k..',
  ],
};

CHOCHIN.lanternDim = recolor(CHOCHIN.lantern, {
  Y: 'g', Z: 'Y', x: 'v', X: 'V',
});

function chochinFrame({
  bob = 0, sway = 0, eye = 'eyeOpen', mouth = 'mouthClosed', dim = false,
  squash = 0, armA = true, tassel = 0, torn = false,
} = {}) {
  const body = dim ? CHOCHIN.lanternDim : CHOCHIN.lantern;
  // KG-047: 32x40 presence. The lantern keeps its authored core; the spirit
  // gains flame wisps, a longer tassel and wider arms so the silhouette fills
  // the frame instead of floating as a small prop.
  const ox = 4;
  const oy = 8;
  const entries = [
    [CHOCHIN.capTop, ox + 7 + sway, oy + 4 + bob],
    [body, ox + 5 + sway, oy + 7 + bob + squash],
    [CHOCHIN.capBottom, ox + 7 + sway, oy + 25 + bob + squash],
    [CHOCHIN.tassel, ox + 10 + sway, oy + 28 + bob + tassel],
    [CHOCHIN.tassel, ox + 10 + sway, oy + 33 + bob + (tassel >> 1)],
    [CHOCHIN[eye], ox + 9 + sway, oy + 14 + bob + squash],
    [CHOCHIN[mouth], ox + 9 + sway, oy + 19 + bob + squash],
    [CHOCHIN.wisp, ox + 9 + sway, oy + 29 + bob],
    [CHOCHIN.flame, ox - 3 + sway, oy + 12 + bob, true],
    [CHOCHIN.flame, ox + 22 + sway, oy + 12 + bob],
  ];
  if (armA) {
    entries.push([CHOCHIN.arm, ox + 2 + sway, oy + 16 + bob, true]);
    entries.push([CHOCHIN.arm, ox + 18 + sway, oy + 16 + bob]);
  }
  if (torn) {
    entries.push([['....k.....', '..k...k...', '.....k..k.'], ox + 6 + sway, oy + 11 + bob]);
    entries.push([['..k....k..', '....k.....', '.k....k...'], ox + 8 + sway, oy + 21 + bob]);
  }
  return compose(32, 40, entries);
}

// ---------------------------------------------------------------------------
// Kasa: the umbrella yokai.
// ---------------------------------------------------------------------------

function kasaFrame({
  bob = 0, tilt = 0, tongue = 0, eyeOpen = true, mouth = false, leg = 0, torn = false,
} = {}) {
  // KG-047: a full 32x40 yokai. The canopy owns the width, the one leg the height.
  const P = new Paint(32, 40);
  const cx = 15;
  const top = 4 + bob;
  // Canopy dome, wide and shallow.
  for (let y = 0; y < 12; y++) {
    const half = Math.round(2 + y * 1.1);
    for (let x = cx - half; x <= cx + half; x++) {
      const edge = Math.abs(x - cx) >= half;
      let ch = edge ? 'k' : (x < cx ? 'V' : 'v');
      if (!edge && y < 3) ch = 'x';
      if (!edge && Math.abs(x - cx) < 3 && y < 5) ch = 'X';
      P.set(x, top + y, ch);
    }
  }
  // Ribs.
  for (let r = -3; r <= 3; r++) {
    const ex = cx + Math.round(r * 4.2);
    P.line(cx, top, ex, top + 11, r % 2 ? 'G' : 'g');
  }
  // Rim.
  P.hline(cx - 14, cx + 14, top + 11, 'k');
  P.hline(cx - 13, cx + 13, top + 12, 'G');
  // Spike.
  P.vline(cx, top - 3, top, 'Y');
  P.set(cx - 1, top - 2, 'g');
  P.set(cx + 1, top - 1, 'g');
  // Eye.
  if (eyeOpen) {
    P.ellipse(cx, top + 7, 4, 3, 'S');
    P.ellipse(cx, top + 7, 3, 2, 'W');
    P.set(cx, top + 7, 'k');
    P.set(cx + 1, top + 7, 'k');
    P.set(cx - 1, top + 8, 'm');
  } else {
    P.line(cx - 4, top + 7, cx + 4, top + 7, 'k');
    P.set(cx + 4, top + 8, 'k');
  }
  // Mouth / tongue.
  if (mouth) {
    P.ellipse(cx, top + 13, 3, 1, 'K');
    P.set(cx - 1, top + 13, 'W');
    P.set(cx + 1, top + 13, 'W');
  }
  const t = top + 13 + tongue;
  P.vline(cx, t, t + 5, 'x');
  P.set(cx, t + 6, 'v');
  P.set(cx - 1, t + 4, 'V');
  // Single leg with geta.
  const lx = cx + tilt;
  P.vline(lx, top + 16, 34 + leg, 'k');
  P.vline(lx + 1, top + 16, 34 + leg, 'h');
  P.rect(lx - 4, 36 + leg, 10, 2, 'g');
  P.hline(lx - 4, lx + 5, 35 + leg, 'G');
  P.rect(lx - 3, 38 + leg, 2, 1, 'k');
  P.rect(lx + 2, 38 + leg, 3, 1, 'k');
  // Little hanging arms.
  P.line(cx - 11, top + 13, cx - 13, top + 18, 'k');
  P.line(cx + 11, top + 13, cx + 13, top + 18, 'k');
  P.set(cx - 13, top + 19, 'F');
  P.set(cx + 13, top + 19, 'F');
  if (torn) {
    P.set(cx - 7, top + 4, '.');
    P.set(cx - 6, top + 5, '.');
    P.set(cx + 8, top + 7, '.');
    P.set(cx + 7, top + 8, '.');
  }
  return P.out();
}

// ---------------------------------------------------------------------------
// Sumi-nezumi: the ink rat.
// ---------------------------------------------------------------------------

function sumiFrame({ frame = 0, crouch = 0, lunge = 0, splat = false } = {}) {
  const P = new Paint(20, 16);
  if (splat) {
    P.ellipse(10, 13, 8, 2, 'k');
    P.ellipse(10, 12, 5, 2, 'K');
    P.set(3, 10, 'k');
    P.set(16, 11, 'k');
    P.set(13, 8, 'k');
    return P.out();
  }
  const bx = 5 + lunge;
  const by = 8 + crouch;
  const wig = frame % 2 === 0 ? 1 : -1;
  // Tail: a thick brush curl.
  P.line(bx - 5, by + 1, bx - 9, by + wig, 'k');
  P.line(bx - 5, by, bx - 9, by - 1 + wig, 'k');
  P.line(bx - 9, by + wig, bx - 12, by - 3 + wig, 'k');
  P.set(bx - 12, by - 4 + wig, 'K');
  // Body blot.
  P.ellipse(bx, by, 6, 4, 'k');
  P.ellipse(bx + 1, by - 1, 5, 3, 'K');
  // Head.
  P.ellipse(bx + 6, by - 2, 4, 3, 'k');
  P.ellipse(bx + 6, by - 2, 3, 2, 'K');
  // Ears: two ink triangles.
  P.set(bx + 4, by - 5, 'k');
  P.set(bx + 5, by - 5, 'k');
  P.set(bx + 4, by - 6, 'h');
  P.set(bx + 8, by - 5, 'k');
  P.set(bx + 9, by - 5, 'k');
  P.set(bx + 9, by - 6, 'h');
  // Snout.
  P.set(bx + 10, by - 1, 'k');
  P.set(bx + 10, by, 'k');
  // Eye: one bright bead.
  P.set(bx + 7, by - 2, 'Y');
  P.set(bx + 8, by - 2, 'g');
  // Whiskers.
  P.set(bx + 11, by - 2, 'M');
  P.set(bx + 11, by + 1, 'M');
  // Feet.
  P.rect(bx - 2, by + 4, 2, 1, 'k');
  P.rect(bx + 3, by + 4, 2, 1, 'k');
  // Ink drips.
  P.set(bx + 2, by + 4, 'K');
  P.set(bx - 5, by + 3, 'K');
  // Moon rim: top edge only.
  const rows = P.out();
  const out = rows.map((r) => r.split(''));
  for (let y = 1; y < 16; y++) {
    for (let x = 0; x < 20; x++) {
      if (out[y][x] === '.' || out[y - 1][x] !== '.') continue;
      if ((x + y) % 3 === 0) out[y][x] = 'H';
    }
  }
  return out.map((r) => r.join(''));
}

// ---------------------------------------------------------------------------
// The Ink Crane: 96x80 calligraphy boss.
// ---------------------------------------------------------------------------

function brushStroke(P, x0, y0, x1, y1, w0, w1, ch, ch2 = null) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  const n = Math.ceil(len);
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const x = x0 + dx * u;
    const y = y0 + dy * u;
    const w = w0 + (w1 - w0) * u;
    const half = w / 2;
    for (let k = -half; k <= half; k += 0.5) {
      P.set(x + nx * k, y + ny * k, ch2 && k > half * 0.25 ? ch2 : ch);
    }
  }
}

function inkCraneFrame({
  wing = 0, neck = 0, head = 0, beak = 0, tilt = 0, ink = 0, collapse = 0,
} = {}) {
  const P = new Paint(96, 80);
  const bx = 44 + tilt;
  const by = 48 + collapse;
  const lift = wing * 4;

  // Ink wash under the bird.
  P.ellipse(bx + 4, 68 + collapse * 2, 24 + ink * 2, 5 + ink, 'K');
  P.ellipse(bx + 8, 66 + collapse * 2, 16, 3, 'k');

  // Legs: two long calligraphy strokes with joints.
  const legA = 70 + collapse * 2;
  const legB = 68 + collapse * 2;
  brushStroke(P, bx + 2, by + 8, bx - 4, legA, 2, 1, 'k');
  brushStroke(P, bx + 8, by + 8, bx + 12, legB, 2, 1, 'k');
  brushStroke(P, bx - 4, legA, bx - 10, legA + 3, 1.5, 1, 'k');
  brushStroke(P, bx - 4, legA, bx - 2, legA + 4, 1.5, 1, 'k');
  brushStroke(P, bx + 12, legB, bx + 8, legB + 4, 1.5, 1, 'k');
  brushStroke(P, bx + 12, legB, bx + 16, legB + 3, 1.5, 1, 'k');

  // Tail fan: long dry-brush strokes to the left.
  for (let i = 0; i < 7; i++) {
    const a = -0.55 + i * 0.16;
    const len = 26 + (i % 3) * 5;
    brushStroke(
      P,
      bx - 12, by + 2,
      bx - 12 - Math.cos(a) * len, by + 2 + Math.sin(a) * len,
      4, 1, i % 2 ? 'K' : 'k', i % 3 === 0 ? 'h' : null,
    );
  }

  // Far wing, behind the body.
  brushStroke(P, bx + 2, by - 6, bx - 16, by - 26 - lift, 6, 2, 'k');
  brushStroke(P, bx - 16, by - 26 - lift, bx - 30, by - 20 - lift * 1.6, 3, 1, 'k');

  // Body: one heavy sweep plus a paper breast.
  brushStroke(P, bx - 12, by + 4, bx + 14, by - 4, 15, 9, 'K', 'k');
  brushStroke(P, bx - 8, by + 7, bx + 12, by + 2, 10, 6, 'k', 'h');
  P.ellipse(bx + 8, by + 2, 8, 6, 'm');
  P.ellipse(bx + 9, by + 2, 6, 4, 'M');
  P.ellipse(bx + 10, by + 1, 3, 2, 'N');

  // Near wing: a broad brush plane with feather strokes.
  const wx = bx - 4;
  const wy = by - 8;
  const tipX = bx - 34;
  const tipY = by - 22 - lift;
  brushStroke(P, wx, wy, tipX, tipY, 10, 3, 'K', 'k');
  for (let i = 0; i < 6; i++) {
    const u = i / 5;
    const sx = wx - 4 - u * 8;
    const sy = wy - 2 + u * 2;
    brushStroke(
      P, sx, sy,
      tipX + 6 - u * 10, tipY + 10 + u * 8,
      3, 1, i % 2 ? 'k' : 'K', i === 2 ? 'h' : null,
    );
  }
  // Wing rim in moon silver, top edge only.
  for (let i = 0; i < 8; i++) {
    const u = i / 7;
    P.set(wx - 4 - u * 26, wy - 6 - u * 10 - lift * u, 'h');
  }

  // Neck: an S curve made of overlapping strokes.
  const nStartX = bx + 12;
  const nStartY = by - 2;
  const nEndX = 70 + neck;
  const nEndY = 17 + head;
  let px = nStartX;
  let py = nStartY;
  for (let t = 1; t <= 22; t++) {
    const u = t / 22;
    const x = Math.round(nStartX + (nEndX - nStartX) * u + Math.sin(u * Math.PI) * 5);
    const y = Math.round(nStartY + (nEndY - nStartY) * u - Math.sin(u * Math.PI) * 3);
    brushStroke(P, px, py, x, y, 5 - u * 2, 4 - u * 2, 'k');
    if (u > 0.55 && u < 0.72) brushStroke(P, px, py, x, y, 4, 4, 'm');
    px = x;
    py = y;
  }

  // Head.
  P.ellipse(nEndX, nEndY, 4, 3, 'k');
  P.set(nEndX - 1, nEndY - 3, 'h');
  P.set(nEndX + 1, nEndY - 3, 'h');
  P.set(nEndX, nEndY - 4, 'x');
  P.set(nEndX + 1, nEndY - 4, 'V');
  P.set(nEndX + 1, nEndY - 1, 'Y');
  P.set(nEndX + 2, nEndY - 1, 'g');
  // Beak: a long brush tip.
  const bl = 11 + beak;
  brushStroke(P, nEndX + 3, nEndY, nEndX + bl, nEndY + 2, 2.5, 1, 'G', 'Y');
  P.set(nEndX + bl, nEndY + 2, 'k');

  // Ink drops.
  for (let i = 0; i < 5 + ink; i++) {
    const sx = 12 + ((i * 37) % 70);
    const sy = 54 + ((i * 13) % 20);
    P.set(sx, sy, 'K');
    P.set(sx + 1, sy - 1, 'k');
    if (i % 2) P.set(sx + 2, sy, 'k');
  }
  return P.out();
}

// ---------------------------------------------------------------------------
// Sprite assembly
// ---------------------------------------------------------------------------

function statesFrom(list, fps = 10) {
  const states = {};
  let i = 0;
  for (const [name, frames, loop = false] of list) {
    states[name] = { frames: Array.from({ length: frames }, (_, n) => i + n), loop, fps };
    i += frames;
  }
  return states;
}

// Each archetype owns a hue: the lantern is warm paper, the umbrella is plum
// with jade ribs, the rat is ink and the crane is moon-silver.
const ARCHETYPE_LEGEND = {
  // Warm paper lantern: vermilion and gold, the brightest small enemy.
  chochin: { V: 'verm2', v: 'verm1', x: 'gold2', K: 'gold0' },
  // Sakura wagasa: pink canopy, jade ribs, moon eye.
  kasa: { V: 'sak1', v: 'sak0', x: 'sak2', X: 'moon3', G: 'jade2', g: 'jade1', K: 'sak0' },
  // Ink rat: moonlit ink, not a black blob.
  sumi_nezumi: { h: 'moon0', H: 'moon1', K: 'moon2', N: 'moon3' },
  // Calligraphy crane: moon-silver body with ink brush strokes left dark.
  ink_crane: { k: 'moon1', K: 'moon2', h: 'moon0', N: 'moon3' },
};

function buildEnemy(name, w, h, frames, stateList) {
  // 1 px ink outline and moon rim on every frame, on top of the archetype hue.
  const dressed = frames.map((rows) => outline(rim(rows, { char: 'r', side: 'u' }), { char: 'o', above: 'r' }));
  return compileSprite({
    w, h, anchor: [Math.floor(w / 2), h - 1],
    legend: { ...LEGEND, o: 'ink1', r: 'moon2', ...(ARCHETYPE_LEGEND[name] || {}) },
    frames: dressed,
    states: statesFrom(stateList),
    fps: 10,
    name,
  });
}

const chochinFrames = [
  chochinFrame({ bob: 0 }),
  chochinFrame({ bob: -1 }),
  chochinFrame({ bob: 0, sway: 1, tassel: 1 }),
  chochinFrame({ bob: -1, sway: -1, tassel: -1 }),
  chochinFrame({ squash: 1, eye: 'eyeAngry', mouth: 'mouthOpen', bob: 1 }),
  chochinFrame({ squash: 2, eye: 'eyeAngry', mouth: 'mouthWide', bob: 2 }),
  chochinFrame({ sway: 2, mouth: 'mouthWide', armA: false }),
  chochinFrame({ bob: 1, eye: 'eyeHalf', mouth: 'mouthOpen' }),
  chochinFrame({ dim: true, eye: 'eyeShut', mouth: 'mouthOpen', tassel: -2, bob: 2 }),
  chochinFrame({ dim: true, eye: 'eyeShut', torn: true, tassel: -3, bob: 3 }),
  chochinFrame({ dim: true, eye: 'eyeShut', torn: true, tassel: 4, bob: 4, squash: 2 }),
];

const kasaFrames = [
  kasaFrame({}),
  kasaFrame({ bob: -1 }),
  kasaFrame({ bob: 0, tilt: 1, tongue: 1 }),
  kasaFrame({ bob: -1, tilt: -1, tongue: 0 }),
  kasaFrame({ bob: 1, tongue: 1, eyeOpen: false, mouth: true }),
  kasaFrame({ bob: 2, tilt: 2, tongue: 3, mouth: true }),
  kasaFrame({ bob: 0, tilt: 3, tongue: 2 }),
  kasaFrame({ bob: 1, eyeOpen: false, tongue: -1 }),
  kasaFrame({ bob: 2, tilt: -2, eyeOpen: false, tongue: 2, torn: true }),
  kasaFrame({ bob: 3, tilt: -3, eyeOpen: false, tongue: 3, torn: true, leg: 2 }),
  kasaFrame({ bob: 4, tilt: -4, eyeOpen: false, tongue: 4, torn: true, leg: 3 }),
];

const sumiFrames = [
  sumiFrame({ frame: 0 }),
  sumiFrame({ frame: 1 }),
  sumiFrame({ frame: 0, lunge: 1 }),
  sumiFrame({ frame: 1, lunge: 1 }),
  sumiFrame({ crouch: 2 }),
  sumiFrame({ lunge: 3 }),
  sumiFrame({ frame: 0 }),
  sumiFrame({ frame: 1, crouch: 1 }),
  sumiFrame({ frame: 0, crouch: 2 }),
  sumiFrame({ splat: true }),
];

const craneFrames = [
  inkCraneFrame({ wing: 0 }),
  inkCraneFrame({ wing: 1, neck: -2 }),
  inkCraneFrame({ wing: -1, neck: 1 }),
  inkCraneFrame({ wing: 2, neck: -4, head: -2 }),
  inkCraneFrame({ wing: -2, neck: 4, head: 2, beak: 3 }),
  inkCraneFrame({ wing: 1, neck: 2, head: 1 }),
  inkCraneFrame({ wing: -1, neck: -3, head: -1, tilt: -2, ink: 1 }),
  inkCraneFrame({ wing: -2, neck: -5, head: -3, tilt: -3, ink: 2 }),
  inkCraneFrame({ wing: 0, neck: 2, head: 2, tilt: 2, ink: 2 }),
  inkCraneFrame({ wing: -2, neck: 5, head: 4, tilt: 3, ink: 3, collapse: 2 }),
  inkCraneFrame({ wing: -2, neck: 6, head: 5, tilt: 4, ink: 4, collapse: 4 }),
];

export const BESTIARY = {
  chochin: buildEnemy('chochin', 32, 40, chochinFrames, [
    ['idle', 2, true], ['move', 2, true], ['windup', 1], ['strike', 1],
    ['recover', 1], ['stagger', 1], ['death', 3],
  ]),
  kasa: buildEnemy('kasa', 32, 40, kasaFrames, [
    ['idle', 2, true], ['move', 2, true], ['windup', 1], ['strike', 1],
    ['recover', 1], ['stagger', 1], ['death', 3],
  ]),
  sumi: buildEnemy('sumi_nezumi', 20, 16, sumiFrames, [
    ['idle', 2, true], ['move', 2, true], ['windup', 1], ['strike', 1],
    ['recover', 1], ['stagger', 1], ['death', 2],
  ]),
  inkCrane: buildEnemy('ink_crane', 96, 80, craneFrames, [
    ['idle', 3, true], ['move', 1, true], ['windup', 1], ['strike', 1],
    ['recover', 1], ['stagger', 1], ['death', 3],
  ]),
};

for (const [name, sprite] of Object.entries(BESTIARY)) registerSprite(name, sprite);

// Reflection variants (same rows, foxfire key). Registered with _r suffixes.
export const BESTIARY_REFLECTIONS = {};
for (const [name, sprite] of Object.entries(BESTIARY)) {
  const r = compileSprite({ ...sprite, name: `${name}_reflection`, legend: BESTIARY_REFLECTION, _cache: undefined });
  BESTIARY_REFLECTIONS[name] = r;
  registerSprite(`${name}_reflection`, r);
}
