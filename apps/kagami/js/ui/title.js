// KAGAMI UI - title, intro cut-in strip and save-slot shell.
//
// Standalone: mock a save store in ui-lab.html, or pass createSaveStore()
// from save.js. No imports from other workstreams.

import {
  PALETTE,
  UI,
  PANEL_DEEP,
  drawText,
  drawTextShadow,
  drawMask,
  panel,
  divider,
  seal,
  torii,
  pixelCircle,
  pixelRing,
  crescent,
  clamp,
  createRng,
  textWidth,
} from './theme.js';
import { drawBrushText } from '../art/font.js';

export const TITLE_ITEMS = Object.freeze([
  Object.freeze({ id: 'new', label: 'New Game' }),
  Object.freeze({ id: 'continue', label: 'Continue' }),
  Object.freeze({ id: 'settings', label: 'Settings' }),
]);

export const INTRO_FRAMES = Object.freeze([
  Object.freeze({
    kicker: 'I',
    title: 'The moon is gone',
    caption: 'Only the mirror remembers it.',
    scene: 'moonMissing',
  }),
  Object.freeze({
    kicker: 'II',
    title: 'The last keeper',
    caption: 'Hina polishes a sky with no moon.',
    scene: 'hina',
  }),
  Object.freeze({
    kicker: 'III',
    title: 'A consultant arrives',
    caption: 'Kiku has nine tails and no manners.',
    scene: 'kiku',
  }),
  Object.freeze({
    kicker: 'IV',
    title: 'The world is memory',
    caption: 'Shards of moon sleep in bells, lanterns, koi.',
    scene: 'shards',
  }),
  Object.freeze({
    kicker: 'V',
    title: 'She wears your face',
    caption: 'The Mirror Thief knows your name.',
    scene: 'thief',
  }),
  Object.freeze({
    kicker: 'VI',
    title: 'Take it back',
    caption: 'One story. Every step kept.',
    scene: 'title',
  }),
]);

const PETAL_COLORS = [PALETTE.sakura1, PALETTE.sakura2, PALETTE.sakura0, PALETTE.moon2];
const SKY_BANDS = [PALETTE.indigo0, PALETTE.indigo0, PALETTE.indigo1, PALETTE.indigo1, PALETTE.indigo0, PALETTE.ink0, PALETTE.ink0];
const TORII_DIM = Object.freeze({
  accent: PALETTE.verm0,
  accentDeep: PALETTE.verm0,
  edge: PALETTE.plum0,
  edgeHi: PALETTE.gold0,
});

function makePetals(rng, count) {
  const petals = [];
  for (let i = 0; i < count; i++) {
    petals.push({
      x: Math.floor(rng() * 500) - 10,
      y: Math.floor(rng() * 280),
      vx: (rng() - 0.35) * 9,
      vy: 6 + rng() * 14,
      phase: rng() * 6.28,
      size: rng() < 0.25 ? 2 : 1,
      color: PETAL_COLORS[Math.floor(rng() * PETAL_COLORS.length)],
    });
  }
  return petals;
}

function makeStars(rng, count) {
  const stars = [];
  for (let i = 0; i < count; i++) {
    stars.push({
      x: Math.floor(rng() * 480),
      y: Math.floor(rng() * 120),
      phase: rng() * 6.28,
      bright: rng() < 0.18,
    });
  }
  return stars;
}

export function createTitleState(seed = 7) {
  const rng = createRng(seed);
  return {
    seed,
    t: 0,
    mode: 'menu', // 'menu' | 'slots' | 'intro'
    menuIndex: 0,
    slotCursor: 0,
    slotPurpose: 'continue', // 'new' | 'continue'
    introFrame: 0,
    introT: 0,
    introDwell: 0,
    petals: makePetals(rng, 44),
    stars: makeStars(rng, 70),
    rng,
    lastEvent: null,
  };
}

export function startIntro(state) {
  state.mode = 'intro';
  state.introFrame = 0;
  state.introT = 0;
  state.introDwell = 0;
}

export function startSlots(state, purpose) {
  state.mode = 'slots';
  state.slotPurpose = purpose || 'continue';
  state.slotCursor = 0;
}

export function advanceIntro(state) {
  if (state.introFrame < INTRO_FRAMES.length - 1) {
    state.introFrame++;
    state.introT = 0;
    state.introDwell = 0;
    return false;
  }
  state.mode = 'menu';
  return true;
}

/**
 * Fixed-step update. `opts.reducedMotion` freezes parallax, petals and the
 * intro reveal instead of removing the screens.
 */
export function updateTitle(state, dt, opts = {}) {
  const reduced = Boolean(opts.reducedMotion);
  if (!reduced) state.t += dt;
  if (reduced) {
    if (state.mode === 'intro') state.introT = 1;
    return;
  }
  if (state.mode === 'intro') {
    state.introT = clamp(state.introT + dt * 1.6, 0, 1);
    // Auto-advance every strip but the last: New Game should reach the hub
    // fast. The final frame waits for the player so the game starts on confirm.
    if (state.introT >= 1 && state.introFrame < INTRO_FRAMES.length - 1) {
      state.introDwell += dt;
      if (state.introDwell >= 1.5) advanceIntro(state);
    }
    return;
  }
  const petals = state.petals;
  for (let i = 0; i < petals.length; i++) {
    const petal = petals[i];
    petal.x += petal.vx * dt;
    petal.y += petal.vy * dt;
    if (petal.y > 278 || petal.x < -16 || petal.x > 496) {
      petal.y = -8;
      petal.x = Math.floor(state.rng() * 500) - 10;
      petal.vy = 6 + state.rng() * 14;
    }
  }
}

/**
 * Title input. Returns { event, payload } where event is one of
 * 'new-game', 'continue', 'settings', 'slot', 'intro-done', or null.
 */
export function handleTitleInput(state, action, opts = {}) {
  const saveStore = opts.saveStore;
  if (state.mode === 'menu') {
    if (action === 'up') state.menuIndex = (state.menuIndex + TITLE_ITEMS.length - 1) % TITLE_ITEMS.length;
    else if (action === 'down') state.menuIndex = (state.menuIndex + 1) % TITLE_ITEMS.length;
    else if (action === 'confirm') {
      const item = TITLE_ITEMS[state.menuIndex];
      if (item.id === 'new') {
        startSlots(state, 'new');
        return { event: 'slots-open', payload: 'new' };
      }
      if (item.id === 'continue') {
        if (saveStore && saveStore.hasContinue()) {
          startSlots(state, 'continue');
          return { event: 'slots-open', payload: 'continue' };
        }
        return { event: 'continue-empty', payload: null };
      }
      if (item.id === 'settings') return { event: 'settings', payload: null };
    }
    return { event: null, payload: null };
  }

  if (state.mode === 'slots') {
    const count = 4; // three records + checkpoint
    if (action === 'up') state.slotCursor = (state.slotCursor + count - 1) % count;
    else if (action === 'down') state.slotCursor = (state.slotCursor + 1) % count;
    else if (action === 'back') {
      state.mode = 'menu';
      return { event: 'back', payload: null };
    } else if (action === 'confirm') {
      const id = state.slotCursor === 3 ? 'checkpoint' : 'slot' + (state.slotCursor + 1);
      return { event: 'slot', payload: { id, purpose: state.slotPurpose } };
    }
    return { event: null, payload: null };
  }

  if (state.mode === 'intro') {
    if (action === 'confirm' || action === 'light' || action === 'skip') {
      const done = advanceIntro(state);
      return { event: done ? 'intro-done' : 'intro-next', payload: state.introFrame };
    }
    if (action === 'back') {
      state.mode = 'menu';
      return { event: 'intro-done', payload: -1 };
    }
  }
  return { event: null, payload: null };
}

// ---------------------------------------------------------------------------
// Title poster
//
// One full-bleed key art at 480x270: Hina from behind on a torii crossbeam,
// katana drawn, the giant moon cracked like a mirror, shrine roofs and
// lanterns below, petals sweeping across. Three parallax depths (sky/moon,
// ridge/beam, foreground), animated petals and clouds, a hand-cut brush
// logotype with a vermilion seal, and exactly three menu rows on one lacquer
// strip. No overlapping text anywhere.
// ---------------------------------------------------------------------------

function ell(ctx, cx, cy, rx, ry, fill) {
  ctx.fillStyle = fill;
  for (let y = -ry; y <= ry; y++) {
    const span = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry + 0.4))));
    if (span > 0) ctx.fillRect(Math.round(cx) - span, Math.round(cy) + y, span * 2 + 1, 1);
  }
}

function box(ctx, x, y, w, h, fill) {
  ctx.fillStyle = fill;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function stroke(ctx, x0, y0, x1, y1, fill) {
  ctx.fillStyle = fill;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const n = Math.max(Math.abs(dx), Math.abs(dy));
  for (let i = 0; i <= n; i++) ctx.fillRect(Math.round(x0 + (dx * i) / n), Math.round(y0 + (dy * i) / n), 1, 1);
}

function hash(x, y, seed = 0) {
  let n = (x * 374761393 + y * 668265263 + seed * 2246822519) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

// Sky: stepped bands with ordered dither only in the transitions.
function drawSky(ctx) {
  const stops = [
    [0, PALETTE.night0], [40, PALETTE.night1], [92, PALETTE.night2],
    [146, PALETTE.steel0], [176, PALETTE.night2], [214, PALETTE.night1], [269, PALETTE.night0],
  ];
  for (let y = 0; y < 270; y++) {
    let i = 0;
    while (i < stops.length - 2 && y > stops[i + 1][0]) i++;
    const a = stops[i];
    const b = stops[i + 1];
    const t = Math.max(0, Math.min(1, (y - a[0]) / Math.max(1, b[0] - a[0])));
    if (t < 0.4 || t > 0.6) {
      ctx.fillStyle = t < 0.5 ? a[1] : b[1];
      ctx.fillRect(0, y, 480, 1);
    } else {
      ctx.fillStyle = a[1];
      ctx.fillRect(0, y, 480, 1);
      ctx.fillStyle = b[1];
      const k = (t - 0.4) / 0.2;
      for (let x = 0; x < 480; x += 4) {
        if ((((x >> 2) & 3) + (y & 3) * 4) / 16 < k) ctx.fillRect(x, y, 4, 1);
      }
    }
  }
  // Stars: sparse, concentrated high.
  for (let i = 0; i < 90; i++) {
    const x = Math.floor(((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1 * 480);
    const y = Math.floor(((Math.sin(i * 78.233) * 12345.6789) % 1 + 1) % 1 * 130);
    const v = ((Math.sin(i * 3.7) + 1) / 2);
    ctx.fillStyle = v > 0.8 ? PALETTE.steel4 : v > 0.45 ? PALETTE.steel2 : PALETTE.steel1;
    ctx.fillRect(x, y, 1, 1);
    if (v > 0.92) { ctx.fillRect(x + 1, y, 1, 1); ctx.fillRect(x, y + 1, 1, 1); }
  }
}

// The giant moon, cracked like a mirror: one disc, dark seams, a lifted shard.
function drawMoon(ctx, t) {
  const cx = 342;
  const cy = 88;
  const r = 58;
  for (let ring = 5; ring >= 1; ring--) {
    const rr = r + ring * 6;
    for (let y = -rr; y <= rr; y++) {
      for (let x = -rr; x <= rr; x++) {
        const d = Math.sqrt(x * x + y * y);
        if (d > rr || d < r) continue;
        const k = 1 - (d - r) / (rr - r);
        const h = ((x * 13 + y * 7 + ring * 5) & 7) / 8;
        if (h < k * 0.22 * ring) {
          ctx.fillStyle = ring > 3 ? PALETTE.night2 : PALETTE.steel0;
          ctx.fillRect(cx + x, cy + y, 1, 1);
        }
      }
    }
  }
  // Disc: moon-silver, lit upper-left, shaded lower-right.
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      if (x * x + y * y > r * r) continue;
      const edge = Math.sqrt(x * x + y * y) / r;
      const sh = (x / r) * 0.55 + (y / r) * 0.8;
      let c = PALETTE.steel4;
      if (edge > 0.94) c = PALETTE.steel2;
      else if (sh > 0.5) c = PALETTE.steel3;
      if (sh > 0.88) c = PALETTE.steel2;
      ctx.fillStyle = c;
      ctx.fillRect(cx + x, cy + y, 1, 1);
    }
  }
  // Mare: soft patches, not rectangles.
  for (const [ox, oy, rr] of [[-18, -14, 13], [10, -20, 8], [-6, 14, 10], [22, 12, 7]]) {
    for (let y = -rr; y <= rr; y++) {
      for (let x = -rr; x <= rr; x++) {
        if (x * x + y * y > rr * rr) continue;
        if (((x + y) & 1) && Math.sqrt(x * x + y * y) > rr - 2) continue;
        ctx.fillStyle = PALETTE.steel3;
        ctx.fillRect(cx + ox + x, cy + oy + y, 1, 1);
      }
    }
  }
  // Cracks: three meandering seams from an impact point, each with branches,
  // plus a wedge bitten out of the rim. A mirror cracks from one blow.
  const originX = cx + 10;
  const originY = cy - 6;
  const walk = (startAngle, length, seed) => {
    let x = originX;
    let y = originY;
    let ang = startAngle;
    for (let d = 0; d < length; d++) {
      ang += (hash(seed, d, 4) - 0.5) * 0.55;
      x += Math.cos(ang);
      y += Math.sin(ang) * 0.9;
      if ((x - cx) ** 2 + (y - cy) ** 2 > (r - 1) * (r - 1)) break;
      ctx.fillStyle = PALETTE.night2;
      ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
      ctx.fillStyle = PALETTE.steel1;
      ctx.fillRect(Math.round(x) + 1, Math.round(y) + 1, 1, 1);
      if (d % 7 === 3) {
        const bx = Math.round(x);
        const by = Math.round(y);
        const ba = ang + (hash(seed, d, 9) > 0.5 ? 1.1 : -1.1);
        for (let k = 1; k < 8; k++) {
          const nx = bx + Math.cos(ba) * k;
          const ny = by + Math.sin(ba) * k * 0.9;
          if ((nx - cx) ** 2 + (ny - cy) ** 2 > r * r) break;
          ctx.fillStyle = PALETTE.night2;
          ctx.fillRect(Math.round(nx), Math.round(ny), 1, 1);
        }
      }
    }
  };
  walk(-2.3, 40, 3);
  walk(-0.6, 52, 7);
  walk(1.1, 46, 11);
  walk(2.6, 34, 13);
  // The bitten wedge: a run of sky along the lower-right rim, with a bright
  // mirror edge on its inner side.
  for (let d = 0; d < 16; d++) {
    const a = 0.6 + d * 0.02;
    const rr = r - d * 0.5;
    const wx = Math.round(cx + Math.cos(a) * rr);
    const wy = Math.round(cy + Math.sin(a) * rr);
    ctx.fillStyle = PALETTE.night2;
    ctx.fillRect(wx, wy, 5, 3);
    ctx.fillStyle = PALETTE.steel2;
    ctx.fillRect(wx - 1, wy + 3, 4, 1);
  }
  // Loose shards just off the rim: the mirror is broken, not just drawn on.
  for (const [sx, sy, sw, sh] of [[cx + 46, cy - 32, 3, 5], [cx - 52, cy + 10, 4, 3], [cx + 30, cy + 42, 3, 4]]) {
    ctx.fillStyle = PALETTE.night2;
    ctx.fillRect(sx + 1, sy + 1, sw, sh);
    ctx.fillStyle = PALETTE.steel3;
    ctx.fillRect(sx, sy, sw, sh);
    ctx.fillStyle = PALETTE.steel4;
    ctx.fillRect(sx, sy, 1, sh);
  }
}

function drawCloudBank(ctx, x, y, w, fill, rim) {
  box(ctx, x, y + 3, w, 2, fill);
  box(ctx, x + 6, y + 1, w - 18, 2, fill);
  box(ctx, x + 18, y, w - 44, 1, fill);
  box(ctx, x + 6, y + 1, w - 18, 1, rim);
  box(ctx, x + 18, y, w - 44, 1, rim);
  box(ctx, x + w - 10, y + 2, 8, 1, fill);
}

function drawClouds(ctx, t) {
  const bands = [
    [0.32, 62, 150, PALETTE.night2, PALETTE.steel0],
    [0.5, 96, 190, PALETTE.night2, PALETTE.steel0],
    [0.22, 126, 120, PALETTE.night1, PALETTE.steel0],
    [0.41, 166, 160, PALETTE.night2, PALETTE.steel1],
  ];
  for (let i = 0; i < bands.length; i++) {
    const [speed, y, w, fill, rim] = bands[i];
    const x = ((t * speed * 8 + i * 137) % 620) - 140;
    drawCloudBank(ctx, x, y, w, fill, rim);
    drawCloudBank(ctx, x + 320, y + 4, w * 0.7, fill, rim);
  }
}

// Far shrine ridge: three tones, clustered roofs, warm windows, no noise.
function drawRidge(ctx, t) {
  const baseY = 196;
  for (let x = 0; x < 480; x++) {
    const h = 12 + Math.round(Math.sin(x * 0.012) * 6 + Math.sin(x * 0.031 + 2) * 3);
    box(ctx, x, baseY - h, 1, h + 30, PALETTE.night1);
  }
  // Pagoda left.
  const px = 96;
  for (let tier = 0; tier < 3; tier++) {
    const tw = 26 - tier * 6;
    const ty = 150 - tier * 12;
    box(ctx, px - tw / 2, ty, tw, 3, PALETTE.night1);
    box(ctx, px - tw / 2 + 3, ty + 3, tw - 6, 7, PALETTE.night1);
    box(ctx, px - 1, ty + 4, 2, 2, PALETTE.amber1);
  }
  box(ctx, px - 1, 130, 2, 10, PALETTE.night1);
  // Main hall.
  box(ctx, 200, 168, 84, 16, PALETTE.night1);
  box(ctx, 194, 161, 96, 7, PALETTE.night1);
  box(ctx, 200, 168, 84, 1, PALETTE.steel0);
  for (let i = 0; i < 4; i++) {
    box(ctx, 210 + i * 20, 172, 4, 4, (Math.floor(t * 2) + i) % 3 ? PALETTE.amber1 : PALETTE.amber2);
  }
  // Torii right of the hall.
  box(ctx, 314, 170, 3, 18, PALETTE.vermilion1);
  box(ctx, 338, 170, 3, 18, PALETTE.vermilion1);
  box(ctx, 311, 164, 33, 3, PALETTE.vermilion1);
  box(ctx, 313, 169, 29, 2, PALETTE.vermilion1);
  // Lantern dots down the hill.
  for (let i = 0; i < 6; i++) {
    const x = 40 + i * 76;
    const y = 192 + (i % 2) * 8;
    box(ctx, x, y, 2, 3, PALETTE.vermilion1);
    box(ctx, x, y, 2, 1, PALETTE.amber2);
    box(ctx, x, y + 3, 1, 1, PALETTE.amber1);
  }
}

// The torii the hero stands on: a big, near-black silhouette with a lacquer
// top face, the one warm red mass in the composition.
function drawBeam(ctx) {
  const top = 146;
  // Posts.
  for (const x of [54, 286]) {
    box(ctx, x, top + 4, 7, 66, PALETTE.vermilion1);
    box(ctx, x, top + 4, 2, 66, PALETTE.vermilion2);
    box(ctx, x + 6, top + 4, 1, 66, PALETTE.night1);
    box(ctx, x - 2, top + 68, 11, 3, PALETTE.night1);
  }
  // Lower beam.
  box(ctx, 62, top + 16, 222, 4, PALETTE.vermilion1);
  box(ctx, 62, top + 16, 222, 1, PALETTE.vermilion2);
  box(ctx, 62, top + 20, 222, 1, PALETTE.night1);
  // Top lintel, swept up at the ends.
  box(ctx, 34, top, 274, 5, PALETTE.vermilion1);
  box(ctx, 34, top, 274, 1, PALETTE.vermilion2);
  box(ctx, 30, top - 2, 8, 3, PALETTE.vermilion1);
  box(ctx, 304, top - 2, 8, 3, PALETTE.vermilion1);
  box(ctx, 30, top - 2, 8, 1, PALETTE.vermilion2);
  box(ctx, 304, top - 2, 8, 1, PALETTE.vermilion2);
  box(ctx, 34, top + 5, 274, 1, PALETTE.night1);
  // Plaque.
  box(ctx, 160, top + 8, 20, 12, PALETTE.night1);
  box(ctx, 161, top + 9, 18, 10, PALETTE.amber0);
  box(ctx, 163, top + 11, 14, 6, PALETTE.amber1);
  box(ctx, 165, top + 12, 4, 2, PALETTE.amber3);
  box(ctx, 171, top + 14, 4, 1, PALETTE.amber2);
}

// Hina from behind: silhouette first, rim light on the upper-left, the
// vermilion haori the only saturated warm mass, katana held low.
function drawHinaPoster(ctx, t) {
  const cx = 196;
  const feet = 146;
  const sway = Math.round(Math.sin(t * 0.9) * 1);
  const wind = Math.round(Math.sin(t * 0.7 + 1) * 2);
  const shadow = PALETTE.night0;
  const ink = PALETTE.night1;

  // Cast shadow on the beam.
  ell(ctx, cx + 2, feet, 12, 2, shadow);

  // Long hair behind the body, two tails streaming right.
  ell(ctx, cx + 1, feet - 40, 11, 13, PALETTE.steel1);
  ell(ctx, cx, feet - 41, 10, 12, PALETTE.steel2);
  ell(ctx, cx - 1, feet - 43, 8, 9, PALETTE.steel3);
  for (let i = 0; i < 30; i++) {
    const x = cx + 7 + i;
    const y = feet - 46 + Math.round(Math.sin(i * 0.2 + t * 1.3) * 3) + Math.floor(i * 0.32);
    box(ctx, x + wind, y, 1, 2, i > 22 ? PALETTE.steel1 : i > 12 ? PALETTE.steel2 : PALETTE.steel3);
    if (i % 7 === 0) box(ctx, x + wind, y + 1, 1, 1, PALETTE.steel1);
    if (i % 9 === 4) box(ctx, x + wind, y - 1, 1, 1, PALETTE.steel4);
  }

  // Ribbon, paper-white, trailing left.
  for (let i = 0; i < 20; i++) {
    const x = cx - 7 - i;
    const y = feet - 36 + Math.round(Math.sin(i * 0.28 + t * 2) * 2);
    box(ctx, x + sway, y, 1, 1, i < 12 ? PALETTE.steel4 : PALETTE.steel2);
    if (i % 5 === 0) box(ctx, x + sway, y + 1, 1, 1, PALETTE.steel3);
  }

  // Hakama: wide dark trousers, split into two legs at the knee.
  box(ctx, cx - 9, feet - 19, 18, 9, PALETTE.night2);
  box(ctx, cx - 9, feet - 19, 1, 9, PALETTE.night3);
  box(ctx, cx + 8, feet - 19, 1, 9, PALETTE.night1);
  box(ctx, cx - 10, feet - 10, 9, 7, PALETTE.night2);
  box(ctx, cx + 1, feet - 10, 9, 7, PALETTE.night2);
  box(ctx, cx - 10, feet - 10, 1, 7, PALETTE.night3);
  box(ctx, cx + 1, feet - 10, 1, 7, PALETTE.night1);
  box(ctx, cx - 10, feet - 4, 9, 1, PALETTE.night1);
  box(ctx, cx + 1, feet - 4, 9, 1, PALETTE.night1);
  box(ctx, cx - 8, feet - 3, 6, 2, PALETTE.night1);
  box(ctx, cx + 3, feet - 3, 6, 2, PALETTE.night1);
  box(ctx, cx - 8, feet - 2, 6, 1, PALETTE.steel0);
  box(ctx, cx + 3, feet - 2, 6, 1, PALETTE.steel0);

  // Haori: shoulders wide, waist narrow, hem flared.
  for (let i = 0; i < 20; i++) {
    const half = i < 3 ? 9 + i : i < 12 ? 11 : 10 - Math.floor((i - 12) / 3);
    const y = feet - 36 + i;
    const base = i < 4 ? PALETTE.vermilion3 : i < 13 ? PALETTE.vermilion2 : PALETTE.vermilion1;
    box(ctx, cx - half, y, half * 2, 1, base);
    box(ctx, cx - half, y, 1, 1, PALETTE.vermilion3);
    box(ctx, cx + half - 1, y, 1, 1, PALETTE.vermilion0);
  }
  // White under-robe collar at the neck.
  box(ctx, cx - 3, feet - 36, 6, 2, PALETTE.steel4);
  box(ctx, cx - 1, feet - 34, 2, 7, PALETTE.steel3);
  box(ctx, cx, feet - 34, 1, 7, PALETTE.steel2);
  // Obi.
  box(ctx, cx - 8, feet - 22, 16, 2, PALETTE.amber1);
  box(ctx, cx - 8, feet - 22, 16, 1, PALETTE.amber3);
  box(ctx, cx + 4, feet - 21, 3, 1, PALETTE.amber2);

  // Sleeves: big blocks with a white cuff, left lit, right in shadow. A dark
  // seam keeps them off the torso.
  box(ctx, cx - 21, feet - 34, 9, 16, PALETTE.vermilion2);
  box(ctx, cx - 21, feet - 34, 2, 16, PALETTE.vermilion3);
  box(ctx, cx - 21, feet - 19, 9, 1, PALETTE.vermilion0);
  box(ctx, cx - 13, feet - 34, 1, 16, PALETTE.night1);
  box(ctx, cx - 14, feet - 22, 4, 3, PALETTE.steel3);
  box(ctx, cx + 12, feet - 34, 9, 16, PALETTE.vermilion1);
  box(ctx, cx + 12, feet - 34, 1, 16, PALETTE.vermilion2);
  box(ctx, cx + 12, feet - 19, 9, 1, PALETTE.vermilion0);
  box(ctx, cx + 12, feet - 34, 1, 16, PALETTE.night1);
  box(ctx, cx + 10, feet - 22, 4, 3, PALETTE.steel2);

  // Head: the back of it, all hair with a lit crown and a low knot.
  ell(ctx, cx, feet - 45, 8, 9, PALETTE.steel1);
  ell(ctx, cx - 1, feet - 46, 8, 8, PALETTE.steel2);
  ell(ctx, cx - 2, feet - 48, 6, 6, PALETTE.steel3);
  ell(ctx, cx - 3, feet - 50, 4, 3, PALETTE.steel4);
  box(ctx, cx - 6, feet - 39, 12, 1, PALETTE.steel1);
  // Neck sliver and one ear.
  box(ctx, cx + 5, feet - 41, 2, 4, PALETTE.petal2);
  box(ctx, cx + 5, feet - 40, 1, 2, PALETTE.petal1);
  // Hairpin.
  box(ctx, cx - 6, feet - 52, 5, 1, PALETTE.vermilion2);
  box(ctx, cx - 2, feet - 53, 3, 2, PALETTE.petal3);
  box(ctx, cx - 1, feet - 52, 1, 1, PALETTE.petal4);

  // Side locks: pointed hair falling over the shoulders, connecting head to
  // body instead of leaving a ball on a box.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 13; i++) {
      const x = cx + side * (7 - Math.floor(i / 5));
      const y = feet - 43 + i;
      box(ctx, x, y, 2, 1, i < 4 ? PALETTE.steel3 : i < 9 ? PALETTE.steel2 : PALETTE.steel1);
    }
  }

  // Scabbard at the left hip, angled back.
  for (let i = 0; i < 16; i++) {
    box(ctx, cx - 10 - Math.floor(i * 0.5), feet - 22 + i, 2, 1, i % 5 === 0 ? PALETTE.amber1 : PALETTE.night1);
  }

  // Katana in the right hand: hilt, tsuba, long blade with a white core.
  const hx = cx + 18;
  const hy = feet - 26;
  for (let i = 0; i < 7; i++) box(ctx, hx - i, hy + i, 2, 2, i % 2 ? PALETTE.night2 : PALETTE.steel1);
  box(ctx, hx - 3, hy + 3, 6, 1, PALETTE.amber2);
  box(ctx, hx - 4, hy + 2, 1, 3, PALETTE.amber1);
  for (let i = 0; i < 40; i++) {
    const x = hx + 2 + i;
    const y = hy + 4 + Math.round(i * 0.18);
    box(ctx, x, y, 1, 1, i % 9 === 0 ? PALETTE.steel2 : PALETTE.steel4);
    box(ctx, x, y + 1, 1, 1, PALETTE.steel2);
    if (i < 20 && i % 4 === 0) box(ctx, x, y + 2, 1, 1, PALETTE.steel1);
  }
  box(ctx, hx + 40, hy + 11, 2, 1, PALETTE.steel3);

  // Coat hem blowing right.
  for (let i = 0; i < 8; i++) {
    box(ctx, cx + 8 + i, feet - 16 + Math.round(Math.sin(i + t * 2) * 2), 2, 1, i < 4 ? PALETTE.vermilion1 : PALETTE.vermilion0);
  }
}

// Foreground: sakura branch top-left, stone lantern right, grass fringe.
function drawForeground(ctx, t) {
  const sway = Math.round(Math.sin(t * 0.7) * 2);
  // Branch.
  stroke(ctx, 0, 10, 44, 26 + sway, PALETTE.night1);
  stroke(ctx, 0, 11, 44, 27 + sway, PALETTE.night0);
  stroke(ctx, 44, 26 + sway, 74, 18 + sway, PALETTE.night1);
  stroke(ctx, 44, 26 + sway, 52, 44 + sway, PALETTE.night1);
  stroke(ctx, 0, 9, 44, 25 + sway, PALETTE.steel0);
  // Blossom clusters.
  for (let i = 0; i < 12; i++) {
    const x = 4 + ((i * 17) % 68);
    const y = 8 + ((i * 13) % 34) + sway;
    const big = i % 3 === 0;
    box(ctx, x, y, big ? 3 : 2, 2, big ? PALETTE.petal3 : PALETTE.petal2);
    box(ctx, x, y, 1, 1, PALETTE.petal4);
    if (big) box(ctx, x + 1, y + 2, 1, 1, PALETTE.petal1);
  }
  // Stone lantern lower-right, half in frame, with a real warm pool.
  const lx = 438;
  const ly = 236;
  for (let dy = -8; dy <= 10; dy++) {
    for (let dx = -30; dx <= 30; dx++) {
      const d = (dx * dx) / 900 + (dy * dy) / 100;
      if (d > 1) continue;
      if (d > 0.25 && ((dx + dy) & 1)) continue;
      box(ctx, lx + dx, ly + 8 + dy, 1, 1, d < 0.35 ? PALETTE.amber1 : PALETTE.amber0);
    }
  }
  box(ctx, lx - 6, ly + 18, 14, 6, PALETTE.night1);
  box(ctx, lx - 2, ly + 6, 6, 12, PALETTE.night1);
  box(ctx, lx - 7, ly - 2, 16, 8, PALETTE.night1);
  box(ctx, lx - 4, ly, 10, 4, PALETTE.amber2);
  box(ctx, lx - 2, ly + 1, 6, 2, PALETTE.amber4);
  box(ctx, lx - 9, ly - 3, 20, 2, PALETTE.night1);
  box(ctx, lx - 6, ly - 4, 14, 1, PALETTE.steel0);
  // Embers rising from the lantern.
  for (let i = 0; i < 5; i++) {
    const ey = ly - 6 - ((t * 10 + i * 7) % 26);
    const ex = lx + Math.round(Math.sin(t + i) * 3) + (i % 3) - 1;
    box(ctx, ex, ey, 1, 1, i % 2 ? PALETTE.amber3 : PALETTE.amber2);
  }
  // Grass fringe.
  for (let x = 0; x < 480; x += 2) {
    const h = 2 + Math.floor((Math.sin(x * 1.7) + 1) * 3);
    box(ctx, x, 270 - h, 1, h, PALETTE.night0);
    if (x % 6 === 0) box(ctx, x, 270 - h, 1, 1, PALETTE.fox1);
  }
  box(ctx, 0, 268, 480, 2, PALETTE.night0);
}

// Hand-cut logotype + seal. The brush face is 9 px tall per glyph.
function drawLogotype(ctx, state, opts = {}) {
  const steel = PALETTE.steel4;
  const shadow = PALETTE.night0;
  // Drop shadow, then the brush letters.
  drawBrushText(ctx, 'KAGAMI', 27, 23, { color: shadow, scale: 3 });
  drawBrushText(ctx, 'KAGAMI', 25, 21, { color: steel, scale: 3 });
  // A vermilion brush underline with a dry tail.
  box(ctx, 24, 52, 118, 2, PALETTE.vermilion2);
  box(ctx, 26, 54, 96, 1, PALETTE.vermilion1);
  box(ctx, 142, 52, 22, 1, PALETTE.vermilion1);
  box(ctx, 168, 52, 6, 1, PALETTE.vermilion0);
  // Seal: a vermilion square with a hand-cut 鏡.
  const sx = 232;
  const sy = 20;
  const S = 21;
  box(ctx, sx, sy, S, S, PALETTE.vermilion2);
  box(ctx, sx, sy, S, 1, PALETTE.vermilion3);
  box(ctx, sx + S - 1, sy + 2, 1, S - 3, PALETTE.vermilion1);
  box(ctx, sx + 2, sy + S - 1, S - 4, 1, PALETTE.vermilion1);
  // 金 on the left half of the glyph.
  box(ctx, sx + 4, sy + 4, 1, 6, PALETTE.paper);
  box(ctx, sx + 6, sy + 3, 1, 5, PALETTE.paper);
  box(ctx, sx + 8, sy + 4, 1, 6, PALETTE.paper);
  box(ctx, sx + 4, sy + 6, 5, 1, PALETTE.paper);
  box(ctx, sx + 5, sy + 12, 3, 1, PALETTE.paper);
  box(ctx, sx + 4, sy + 14, 5, 1, PALETTE.paper);
  // 竟 on the right.
  box(ctx, sx + 12, sy + 3, 5, 1, PALETTE.paper);
  box(ctx, sx + 14, sy + 4, 1, 4, PALETTE.paper);
  box(ctx, sx + 12, sy + 8, 5, 1, PALETTE.paper);
  box(ctx, sx + 12, sy + 10, 1, 4, PALETTE.paper);
  box(ctx, sx + 16, sy + 10, 1, 4, PALETTE.paper);
  box(ctx, sx + 12, sy + 14, 5, 1, PALETTE.paper);
  box(ctx, sx + 13, sy + 12, 3, 1, PALETTE.paper);
  // Subtitle.
  drawText(ctx, 'A MOON IN TWO WORLDS', 27, 60, PALETTE.steel2, 1);
}

function drawMenuStrip(ctx, state, opts) {
  const latest = opts.latest || null;
  const textScale = opts.textScale || (opts.settings && opts.settings.textScale) || 1;
  const scale = textScale >= 2 ? 3 : 2;
  const rowH = 7 * scale + 7;
  const labelW = Math.max(...TITLE_ITEMS.map((it) => textWidth(it.label.toUpperCase(), scale)));
  const w = labelW + 40;
  const h = rowH * 3 + 14;
  const x = 24;
  const y = 244 - h;
  // One lacquer strip, square corners.
  ctx.globalAlpha = 0.84;
  box(ctx, x, y, w, h, PALETTE.night1);
  ctx.globalAlpha = 1;
  box(ctx, x, y, w, 1, PALETTE.amber1);
  box(ctx, x, y + h - 1, w, 1, PALETTE.night3);
  box(ctx, x, y, 1, h, PALETTE.vermilion1);
  box(ctx, x + 2, y + 2, w - 4, 1, PALETTE.night2);
  for (let i = 0; i < TITLE_ITEMS.length; i++) {
    const item = TITLE_ITEMS[i];
    const iy = y + 8 + i * rowH;
    const active = i === state.menuIndex;
    const dim = item.id === 'continue' && !latest;
    if (active) {
      box(ctx, x + 8, iy - 1, 9, 9, PALETTE.vermilion2);
      box(ctx, x + 8, iy - 1, 9, 1, PALETTE.vermilion3);
      box(ctx, x + 10, iy + 1, 5, 1, PALETTE.paper);
      box(ctx, x + 10, iy + 5, 5, 1, PALETTE.paper);
      box(ctx, x + 12, iy + 2, 1, 3, PALETTE.paper);
    }
    drawText(ctx, item.label.toUpperCase(), x + 24, iy, dim ? PALETTE.steel1 : active ? PALETTE.steel4 : PALETTE.steel2, scale);
    if (item.id === 'continue' && latest) {
      drawText(ctx, latest.stageName || '', x + 24 + textWidth(item.label.toUpperCase(), scale) + 8, iy + 7 * scale - 7, PALETTE.amber3, 1);
    }
  }
}

function drawHelp(ctx) {
  drawText(ctx, 'ENTER SELECT', 24, 256, PALETTE.steel1, 1);
  drawText(ctx, 'ARROWS MOVE', 106, 256, PALETTE.steel1, 1);
  drawText(ctx, 'ESC BACK', 188, 256, PALETTE.steel1, 1);
  drawText(ctx, 'MOONLIT LACQUER', 456, 256, PALETTE.steel0, 1, 2);
}

function drawPetals(ctx, state, t) {
  for (let i = 0; i < state.petals.length; i++) {
    const petal = state.petals[i];
    const wobble = Math.round(Math.sin(t * 2 + petal.phase) * 3);
    const x = Math.round(petal.x) + wobble;
    const y = Math.round(petal.y);
    if (petal.size === 2) {
      box(ctx, x, y, 2, 1, petal.color);
      box(ctx, x + 1, y + 1, 1, 1, PALETTE.petal1);
    } else {
      box(ctx, x, y, 1, 1, petal.color);
    }
  }
}

export function drawTitle(ctx, state, opts = {}) {
  const reduced = Boolean(opts.reducedMotion);
  const t = reduced ? 0 : state.t;
  drawSky(ctx);
  drawMoon(ctx, t);
  drawClouds(ctx, t);
  drawRidge(ctx, t);
  drawBeam(ctx);
  drawHinaPoster(ctx, t);
  drawForeground(ctx, t);
  drawLogotype(ctx, state, opts);
  drawMenuStrip(ctx, state, opts);
  drawHelp(ctx);
  drawPetals(ctx, state, t);
  // Ink corner clamp.
  box(ctx, 0, 0, 480, 2, PALETTE.night0);
  box(ctx, 0, 268, 480, 2, PALETTE.night0);
  box(ctx, 0, 0, 2, 270, PALETTE.night0);
  box(ctx, 478, 0, 2, 270, PALETTE.night0);
}

// ---------------------------------------------------------------------------
// Save slots
// ---------------------------------------------------------------------------

function drawSlotRow(ctx, slot, x, y, w, active, isCheckpoint) {
  panel(ctx, x, y, w, 38, UI, true);
  const left = x + 10;
  const accent = isCheckpoint ? PALETTE.accent : PALETTE.edgeHi;
  if (active) seal(ctx, x - 14, y + 13, 11, UI, true);
  drawText(ctx, slot.label, left, y + 6, accent, 1);
  if (slot.empty) {
    drawText(ctx, isCheckpoint ? 'The shrine has not remembered yet.' : 'No record yet.', left, y + 20, PALETTE.moon0, 1);
    return;
  }
  drawText(ctx, slot.stageName, left, y + 18, PALETTE.moon3, 1);
  drawText(ctx, '·', left + textWidth(slot.stageName, 1) + 4, y + 18, PALETTE.gold1, 1);
  drawText(ctx, slot.checkpointName, left + textWidth(slot.stageName, 1) + 12, y + 18, PALETTE.moon1, 1);
  drawText(ctx, slot.playtimeLabel, x + w - 10, y + 6, PALETTE.gold2, 1, 2);
  drawText(ctx, slot.charmsLabel, x + w - 10, y + 20, PALETTE.moon1, 1, 2);
}

export function drawSaveSlots(ctx, state, slots, opts = {}) {
  ctx.fillStyle = PANEL_DEEP;
  ctx.fillRect(0, 0, 480, 270);
  // faint moon behind
  pixelCircle(ctx, 240, 140, 120, PALETTE.indigo0);
  pixelRing(ctx, 240, 140, 122, 1, PALETTE.indigo1);
  drawText(ctx, state.slotPurpose === 'new' ? 'BEGIN A RECORD' : 'RETURN TO THE STORY', 240, 18, PALETTE.moon3, 2, 1);
  drawText(ctx, 'Three records and the checkpoint the shrine keeps for you.', 240, 38, PALETTE.moon1, 1, 1);

  for (let i = 0; i < 3; i++) {
    if (slots[i]) drawSlotRow(ctx, slots[i], 70, 58 + i * 46, 340, state.slotCursor === i, false);
  }
  if (slots[3]) drawSlotRow(ctx, slots[3], 70, 202, 340, state.slotCursor === 3, true);

  drawText(ctx, 'ENTER OPEN', 70, 252, PALETTE.moon0, 1);
  drawText(ctx, 'ESC BACK', 410, 252, PALETTE.moon0, 1, 2);
}

// ---------------------------------------------------------------------------
// Intro cut-in strip
// ---------------------------------------------------------------------------

function sceneMoonMissing(ctx, x, y, w, h, t) {
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i % 2 ? PALETTE.indigo0 : PALETTE.indigo1;
    ctx.fillRect(x, y + i * Math.ceil(h / 5), w, Math.ceil(h / 5));
  }
  // empty moon
  pixelRing(ctx, x + w - 60, y + 40, 26, 1, PALETTE.moon1);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + t;
    ctx.fillStyle = PALETTE.moon0;
    ctx.fillRect(Math.round(x + w - 60 + Math.cos(a) * 26), Math.round(y + 40 + Math.sin(a) * 26), 2, 1);
  }
  ctx.fillStyle = PALETTE.ink0;
  ctx.fillRect(x, y + h - 24, w, 24);
  torii(ctx, x + 18, y + h - 58, 54, 34, UI, false);
  ctx.fillStyle = PALETTE.sakura1;
  ctx.fillRect(x + 28, y + h - 26, 2, 2);
  ctx.fillRect(x + 92, y + h - 34, 1, 1);
}

function drawHina(ctx, cx, cy, scale) {
  const s = scale;
  // shadow
  ctx.fillStyle = PALETTE.ink0;
  ctx.fillRect(cx - 8 * s, cy + 10 * s, 16 * s, 2 * s);
  // hair
  ctx.fillStyle = PALETTE.plum0;
  ctx.fillRect(cx - 6 * s, cy - 13 * s, 12 * s, 8 * s);
  ctx.fillRect(cx - 7 * s, cy - 10 * s, 3 * s, 10 * s);
  ctx.fillRect(cx + 4 * s, cy - 10 * s, 3 * s, 10 * s);
  // face
  ctx.fillStyle = PALETTE.skin2;
  ctx.fillRect(cx - 4 * s, cy - 10 * s, 8 * s, 7 * s);
  // eyes
  ctx.fillStyle = PALETTE.ink1;
  ctx.fillRect(cx - 3 * s, cy - 7 * s, 2 * s, 2 * s);
  ctx.fillRect(cx + 1 * s, cy - 7 * s, 2 * s, 2 * s);
  // moon-silver streak
  ctx.fillStyle = PALETTE.moon3;
  ctx.fillRect(cx - 6 * s, cy - 12 * s, 2 * s, 9 * s);
  // haori
  ctx.fillStyle = PALETTE.verm1;
  ctx.fillRect(cx - 7 * s, cy - 3 * s, 14 * s, 9 * s);
  ctx.fillStyle = PALETTE.verm2;
  ctx.fillRect(cx - 7 * s, cy - 3 * s, 2 * s, 9 * s);
  ctx.fillStyle = PALETTE.moon3;
  ctx.fillRect(cx - 2 * s, cy - 2 * s, 4 * s, 7 * s);
  // legs
  ctx.fillStyle = PALETTE.ink2;
  ctx.fillRect(cx - 4 * s, cy + 6 * s, 3 * s, 5 * s);
  ctx.fillRect(cx + 1 * s, cy + 6 * s, 3 * s, 5 * s);
  // mirror on hip
  pixelCircle(ctx, cx + 7 * s, cy + 3 * s, 3 * s, PALETTE.gold1);
  pixelCircle(ctx, cx + 7 * s, cy + 3 * s, 2 * s, PALETTE.moon2);
  crescent(ctx, cx + 7 * s, cy + 3 * s, 2 * s, PALETTE.moon3, 0.5, 0.8);
}

function sceneHina(ctx, x, y, w, h, t) {
  ctx.fillStyle = PALETTE.ink1;
  ctx.fillRect(x, y, w, h);
  pixelCircle(ctx, x + 60, y + 34, 30, PALETTE.indigo1);
  pixelCircle(ctx, x + 60, y + 34, 26, PALETTE.indigo0);
  ctx.fillStyle = PALETTE.ink0;
  ctx.fillRect(x, y + h - 20, w, 20);
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 ? PALETTE.gold0 : PALETTE.gold1;
    ctx.fillRect(x + 16 + i * 18, y + h - 21, 14, 2);
  }
  drawHina(ctx, x + 70, y + h - 36, 2);
  // mirror light beam
  ctx.fillStyle = PALETTE.moon1;
  ctx.fillRect(x + 84, y + 12, 1, 40);
  ctx.fillRect(x + 82, y + 18, 5, 1);
  drawMask(ctx, 'petal', x + 110, y + 26 + Math.round(Math.sin(t) * 2), PALETTE.sakura1, 1);
  drawMask(ctx, 'petalSmall', x + 132, y + 54, PALETTE.sakura2, 1);
}

function sceneKiku(ctx, x, y, w, h, t) {
  ctx.fillStyle = PALETTE.indigo0;
  ctx.fillRect(x, y, w, h);
  pixelCircle(ctx, x + w - 70, y + 34, 26, PALETTE.jade0);
  pixelCircle(ctx, x + w - 70, y + 34, 20, PALETTE.jade1);
  // tails
  for (let i = 0; i < 9; i++) {
    const a = -0.9 + i * 0.22 + Math.sin(t + i) * 0.03;
    const len = 38 + (i % 3) * 8;
    const tx = Math.round(x + w / 2 + Math.cos(a) * len);
    const ty = Math.round(y + h / 2 + 8 + Math.sin(a) * len * 0.6);
    ctx.fillStyle = i % 2 ? PALETTE.jade2 : PALETTE.jade1;
    ctx.fillRect(tx, ty, 4, 3);
    ctx.fillRect(tx + (i % 2 ? 2 : -2), ty - 2, 2, 2);
  }
  // fox face
  ctx.fillStyle = PALETTE.moon3;
  ctx.fillRect(x + w / 2 - 16, y + h / 2 - 12, 32, 22);
  ctx.fillStyle = PALETTE.jade2;
  ctx.fillRect(x + w / 2 - 16, y + h / 2 - 12, 6, 22);
  ctx.fillStyle = PALETTE.moon3;
  ctx.fillRect(x + w / 2 - 22, y + h / 2 - 22, 8, 12);
  ctx.fillRect(x + w / 2 + 14, y + h / 2 - 22, 8, 12);
  ctx.fillStyle = PALETTE.sakura1;
  ctx.fillRect(x + w / 2 - 20, y + h / 2 - 20, 4, 8);
  ctx.fillRect(x + w / 2 + 16, y + h / 2 - 20, 4, 8);
  ctx.fillStyle = PALETTE.gold2;
  ctx.fillRect(x + w / 2 - 12, y + h / 2 - 6, 3, 2);
  ctx.fillRect(x + w / 2 + 9, y + h / 2 - 6, 3, 2);
  ctx.fillStyle = PALETTE.ink1;
  ctx.fillRect(x + w / 2 - 12, y + h / 2 - 4, 3, 2);
  ctx.fillRect(x + w / 2 + 9, y + h / 2 - 4, 3, 2);
  // earrings
  ctx.fillStyle = PALETTE.gold2;
  ctx.fillRect(x + w / 2 - 24, y + h / 2 - 8, 2, 2);
  ctx.fillRect(x + w / 2 + 22, y + h / 2 - 8, 2, 2);
}

function sceneShards(ctx, x, y, w, h, t) {
  ctx.fillStyle = PALETTE.ink1;
  ctx.fillRect(x, y, w, h);
  const bob = Math.round(Math.sin(t) * 2);
  // bell
  drawMask(ctx, 'bell', x + 30, y + 22 + bob, PALETTE.gold1, 2);
  // lantern
  ctx.fillStyle = PALETTE.verm1;
  ctx.fillRect(x + 90, y + 24 + bob, 18, 24);
  ctx.fillStyle = PALETTE.gold1;
  ctx.fillRect(x + 88, y + 20 + bob, 22, 3);
  ctx.fillRect(x + 88, y + 48 + bob, 22, 3);
  ctx.fillStyle = PALETTE.gold2;
  ctx.fillRect(x + 98, y + 30 + bob, 2, 12);
  // koi
  ctx.fillStyle = PALETTE.water1;
  ctx.fillRect(x + 150, y + 44, 26, 8);
  ctx.fillRect(x + 174, y + 40, 8, 6);
  ctx.fillRect(x + 174, y + 50, 8, 6);
  ctx.fillStyle = PALETTE.sakura2;
  ctx.fillRect(x + 158, y + 46, 8, 3);
  // shards
  for (let i = 0; i < 3; i++) {
    const shardX = x + 70 + i * 58;
    const yy = y + 18 + ((i * 17 + Math.round(t * 4)) % 60);
    drawMask(ctx, 'shard', shardX, yy, PALETTE.moon2, 1);
    ctx.fillStyle = PALETTE.moon3;
    ctx.fillRect(shardX + 3, yy + 3, 1, 1);
  }
}

function sceneThief(ctx, x, y, w, h, t) {
  ctx.fillStyle = PALETTE.ink0;
  ctx.fillRect(x, y, w, h);
  const mid = x + w / 2;
  // living half
  ctx.fillStyle = PALETTE.verm0;
  ctx.fillRect(x, y, w / 2, h);
  // reflection half
  ctx.fillStyle = PALETTE.indigo1;
  ctx.fillRect(mid, y, w / 2, h);
  // split line
  ctx.fillStyle = PALETTE.moon3;
  ctx.fillRect(mid, y, 1, h);
  drawHina(ctx, mid - 20, y + h - 26, 2);
  // mirrored silhouette
  ctx.fillStyle = PALETTE.ink0;
  ctx.fillRect(mid + 2, y + h - 58, 26, 54);
  ctx.fillStyle = PALETTE.moon1;
  ctx.fillRect(mid + 8, y + h - 50, 12, 8);
  ctx.fillStyle = PALETTE.ink1;
  ctx.fillRect(mid + 10, y + h - 47, 2, 2);
  ctx.fillRect(mid + 17, y + h - 47, 2, 2);
  ctx.fillStyle = PALETTE.jade2;
  ctx.fillRect(mid + 6, y + h - 40, 18, 24);
  ctx.fillStyle = PALETTE.jade1;
  ctx.fillRect(mid + 4, y + h - 36, 2, 18);
  // foxfire
  for (let i = 0; i < 4; i++) {
    const yy = y + 20 + ((i * 13 + Math.round(t * 6)) % 60);
    ctx.fillStyle = i % 2 ? PALETTE.jade2 : PALETTE.jade3;
    ctx.fillRect(mid + 34 + i * 3, yy, 2, 3);
  }
}

function sceneTitle(ctx, x, y, w, h, t) {
  ctx.fillStyle = PALETTE.indigo0;
  ctx.fillRect(x, y, w, h);
  pixelCircle(ctx, x + w - 70, y + 46, 30, PALETTE.moon2);
  pixelCircle(ctx, x + w - 72, y + 44, 26, PALETTE.moon3);
  ctx.fillStyle = PALETTE.ink0;
  ctx.fillRect(x, y + h - 30, w, 30);
  torii(ctx, x + 44, y + h - 76, 86, 50, UI, true);
  drawText(ctx, 'KAGAMI', x + 24, y + 20, PALETTE.moon3, 3);
  ctx.fillStyle = PALETTE.verm1;
  ctx.fillRect(x + 24, y + 44, 70, 2);
  drawMask(ctx, 'petal', x + 170, y + 26 + Math.round(Math.sin(t) * 2), PALETTE.sakura1, 1);
  drawMask(ctx, 'petalSmall', x + 210, y + 66, PALETTE.sakura2, 1);
}

const SCENES = {
  moonMissing: sceneMoonMissing,
  hina: sceneHina,
  kiku: sceneKiku,
  shards: sceneShards,
  thief: sceneThief,
  title: sceneTitle,
};

export function drawIntro(ctx, state, opts = {}) {
  const reduced = Boolean(opts.reducedMotion);
  const frame = INTRO_FRAMES[state.introFrame];
  const reveal = reduced ? 1 : clamp(state.introT * 1.8, 0, 1);
  ctx.fillStyle = PANEL_DEEP;
  ctx.fillRect(0, 0, 480, 270);

  panel(ctx, 40, 24, 400, 222, UI, true);
  drawText(ctx, 'KAGAMI', 56, 36, PALETTE.gold2, 1);
  drawText(ctx, 'INTRO', 424, 36, PALETTE.moon0, 1, 2);
  divider(ctx, 56, 46, 368, UI);

  const sx = 56;
  const sy = 56;
  const sw = 368;
  const sh = 116;
  // Cut-in strips animate on tens: 10 fps, hand-keyed, never smooth tweening.
  const stripT = Math.floor(state.t * 10) / 10;
  ctx.save();
  ctx.beginPath();
  ctx.rect(sx, sy, sw, sh);
  ctx.clip();
  SCENES[frame.scene](ctx, sx, sy, sw, sh, stripT);
  // reveal mask: un-revealed area stays lacquer
  if (reveal < 1) {
    ctx.fillStyle = PANEL_DEEP;
    ctx.fillRect(sx + Math.floor(sw * reveal), sy, sw - Math.floor(sw * reveal), sh);
  }
  ctx.restore();

  ctx.fillStyle = PALETTE.edge;
  ctx.fillRect(sx, sy, sw, 1);
  ctx.fillRect(sx, sy + sh - 1, sw, 1);
  ctx.fillRect(sx, sy, 1, sh);
  ctx.fillRect(sx + sw - 1, sy, 1, sh);

  drawText(ctx, frame.kicker, 56, 184, PALETTE.accent, 1);
  drawText(ctx, frame.title, 56 + textWidth(frame.kicker, 1) + 8, 184, PALETTE.moon3, 2);
  drawText(ctx, frame.caption, 56, 206, PALETTE.moon1, 1);

  // six-frame strip pips
  for (let i = 0; i < INTRO_FRAMES.length; i++) {
    const px = 56 + i * 14;
    ctx.fillStyle = i === state.introFrame ? PALETTE.accent : i < state.introFrame ? PALETTE.gold1 : PALETTE.moon0;
    ctx.fillRect(px, 226, 10, 3);
    if (i === state.introFrame) ctx.fillRect(px + 3, 224, 4, 1);
  }
  drawText(ctx, 'ENTER NEXT', 424, 226, PALETTE.moon0, 1, 2);
  drawText(ctx, 'ESC SKIP', 424, 236, PALETTE.moon0, 1, 2);
}

export function drawTitleScreen(ctx, state, opts) {
  if (state.mode === 'intro') drawIntro(ctx, state, opts);
  else if (state.mode === 'slots') drawSaveSlots(ctx, state, opts.slots || [], opts);
  else drawTitle(ctx, state, opts);
}
