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
// Backdrop
// ---------------------------------------------------------------------------

function drawSky(ctx, state) {
  for (let i = 0; i < SKY_BANDS.length; i++) {
    ctx.fillStyle = SKY_BANDS[i];
    ctx.fillRect(0, i * 40, 480, 40);
  }
  // Warm horizon haze: the shrine is lit even at night.
  ctx.save();
  ctx.globalAlpha = 0.2;
  ctx.fillStyle = PALETTE.verm0;
  ctx.fillRect(0, 150, 480, 44);
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = PALETTE.plum0;
  ctx.fillRect(0, 178, 480, 46);
  ctx.restore();

  // The moon: a breathing halo, a slowly turning mirror ring and a cloud
  // band that crosses it, so the sky is never a still image.
  const mx = 356;
  const my = 74;
  const breath = Math.round(Math.sin(state.t * 0.8) * 2);
  for (let ring = 3; ring >= 1; ring--) {
    const rr = 50 + ring * 6 + breath;
    for (let y = -rr; y <= rr; y++) {
      for (let x = -rr; x <= rr; x++) {
        const d = Math.sqrt(x * x + y * y);
        if (d > rr || d < 48) continue;
        const t = 1 - (d - 48) / (rr - 48);
        if (((x * 7 + y * 13 + ring * 5) & 7) < t * (5 - ring)) {
          ctx.fillStyle = ring === 1 ? PALETTE.moon0 : PALETTE.indigo2;
          ctx.fillRect(mx + x, my + y, 1, 1);
        }
      }
    }
  }
  pixelCircle(ctx, mx, my, 46, PALETTE.moon2);
  pixelCircle(ctx, mx - 3, my - 3, 42, PALETTE.moon3);
  // mare / craters
  ctx.fillStyle = PALETTE.moon1;
  ctx.fillRect(mx - 18, my - 16, 12, 7);
  ctx.fillRect(mx - 16, my - 9, 8, 4);
  ctx.fillRect(mx + 6, my - 2, 15, 9);
  ctx.fillRect(mx + 10, my + 7, 8, 5);
  ctx.fillRect(mx - 6, my + 12, 9, 6);
  ctx.fillStyle = PALETTE.moon2;
  ctx.fillRect(mx - 17, my - 15, 9, 4);
  ctx.fillRect(mx + 7, my - 1, 11, 5);
  ctx.fillRect(mx - 5, my + 13, 6, 3);
  // mirror ring with ticks, one tick of drift every half second
  pixelRing(ctx, mx, my, 52, 1, PALETTE.gold1);
  const tickShift = Math.floor(state.t * 2) % 12;
  for (let i = 0; i < 12; i++) {
    const j = (i + tickShift) % 12;
    const angle = (j / 12) * Math.PI * 2;
    const tx = Math.round(mx + Math.cos(angle) * 52);
    const ty = Math.round(my + Math.sin(angle) * 52);
    ctx.fillStyle = j % 3 === 0 ? PALETTE.gold2 : PALETTE.gold0;
    ctx.fillRect(tx, ty, j % 3 === 0 ? 2 : 1, j % 3 === 0 ? 2 : 1);
  }
  // Cloud band crossing the moon's lower half.
  const cloudX = ((state.t * 5) % 560) - 120;
  ctx.fillStyle = PALETTE.indigo1;
  ctx.fillRect(Math.round(cloudX), my + 20, 150, 2);
  ctx.fillRect(Math.round(cloudX) + 30, my + 22, 96, 1);
  ctx.fillStyle = PALETTE.plum0;
  ctx.fillRect(Math.round(cloudX) + 58, my + 19, 60, 1);

  // stars
  for (let i = 0; i < state.stars.length; i++) {
    const star = state.stars[i];
    const twinkle = Math.sin(state.t * 1.4 + star.phase);
    if (twinkle < -0.55) continue;
    ctx.fillStyle = star.bright ? PALETTE.moon3 : PALETTE.moon1;
    ctx.fillRect(star.x, star.y, star.bright ? 2 : 1, 1);
    if (star.bright) ctx.fillRect(star.x - 1, star.y + 1, 1, 1);
  }
}

function drawCloudBand(ctx, x, y, w, color, seed) {
  ctx.fillStyle = color;
  let px = x;
  let i = 0;
  while (px < x + w) {
    const run = 12 + ((i * 17 + seed * 7) % 30);
    ctx.fillRect(px, y, run, 2);
    ctx.fillRect(px + 4, y + 2, Math.max(2, run - 8), 1);
    px += run + 4 + ((i * 11 + seed) % 10);
    i++;
  }
}

// Drifting paper lanterns: the warm lights that make the shrine feel inhabited.
function drawLanterns(ctx, state) {
  for (let i = 0; i < 7; i++) {
    const speed = 2 + ((i * 7) % 5);
    const x = ((state.t * speed + i * 83) % 560) - 40;
    const y = 128 + ((i * 37) % 86) + Math.round(Math.sin(state.t * 0.6 + i) * 3);
    const flick = Math.sin(state.t * 7 + i * 2) > 0 ? 1 : 0;
    // dithered halo
    for (let r = 7; r >= 3; r--) {
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        if (((a + r + i) & 1) === 0) continue;
        ctx.fillStyle = r > 5 ? PALETTE.plum0 : PALETTE.gold0;
        ctx.fillRect(Math.round(x + Math.cos(ang) * r), Math.round(y + Math.sin(ang) * r * 0.6), 1, 1);
      }
    }
    ctx.fillStyle = PALETTE.ink1;
    ctx.fillRect(Math.round(x) - 2, Math.round(y) - 2, 5, 1);
    ctx.fillStyle = PALETTE.verm1;
    ctx.fillRect(Math.round(x) - 2, Math.round(y) - 1, 4, 5);
    ctx.fillStyle = flick ? PALETTE.gold2 : PALETTE.gold1;
    ctx.fillRect(Math.round(x) - 1, Math.round(y), 2, 3);
    ctx.fillStyle = PALETTE.ink1;
    ctx.fillRect(Math.round(x) - 1, Math.round(y) + 4, 3, 1);
    ctx.fillStyle = PALETTE.gold2;
    ctx.fillRect(Math.round(x), Math.round(y) + 5, 1, 1);
  }
}

function drawMidground(ctx, state) {
  const ox = Math.floor((state.t * 3) % 240);
  drawCloudBand(ctx, -ox, 116, 480, PALETTE.indigo2, 11);
  drawCloudBand(ctx, 240 - ox, 116, 480, PALETTE.indigo2, 11);
  drawCloudBand(ctx, -ox * 2, 134, 480, PALETTE.plum0, 23);
  drawCloudBand(ctx, 240 - ox * 2, 134, 480, PALETTE.plum0, 23);

  // far shrine ridge
  ctx.fillStyle = PALETTE.ink1;
  for (let i = 0; i < 7; i++) {
    const x = i * 80 - Math.floor((state.t * 5) % 80);
    ctx.fillRect(x, 168, 64, 40);
    ctx.fillRect(x + 12, 156, 40, 14);
    ctx.fillRect(x + 20, 146, 24, 12);
    // warm shoji windows; a couple flicker
    ctx.fillStyle = (i + Math.floor(state.t * 2)) % 3 ? PALETTE.gold1 : PALETTE.gold2;
    ctx.fillRect(x + 20, 160, 3, 4);
    ctx.fillRect(x + 30, 160, 3, 4);
    ctx.fillRect(x + 40, 160, 3, 4);
    ctx.fillStyle = PALETTE.ink1;
  }
  ctx.fillStyle = PALETTE.ink0;
  ctx.fillRect(0, 196, 480, 40);

  // pagoda silhouette
  const px = 300 - Math.floor((state.t * 5) % 10);
  ctx.fillStyle = PALETTE.ink1;
  for (let tier = 0; tier < 3; tier++) {
    const w = 54 - tier * 12;
    const y = 150 + tier * 18;
    ctx.fillRect(px + (54 - w) / 2, y, w, 4);
    ctx.fillRect(px + (54 - w) / 2 + 3, y + 4, w - 6, 10);
    ctx.fillStyle = PALETTE.gold1;
    ctx.fillRect(px + 25, y + 6, 2, 3);
    ctx.fillStyle = PALETTE.ink1;
  }
  ctx.fillRect(px + 24, 138, 6, 12);

  // near shrine platform
  ctx.fillStyle = PALETTE.ink0;
  ctx.fillRect(0, 208, 480, 10);
  torii(ctx, 54 - Math.floor((state.t * 7) % 6), 150, 76, 58, TORII_DIM, false);
  torii(ctx, 372 - Math.floor((state.t * 7) % 6), 168, 52, 40, TORII_DIM, false);
  ctx.fillStyle = PALETTE.ink0;
  ctx.fillRect(0, 218, 480, 52);
}

function drawForeground(ctx, state) {
  const sway = Math.round(Math.sin(state.t * 0.8) * 1.5);
  // bamboo left
  ctx.fillStyle = PALETTE.jade0;
  ctx.fillRect(0, 100, 5, 170);
  ctx.fillRect(14, 60, 4, 210);
  ctx.fillStyle = PALETTE.jade1;
  ctx.fillRect(1, 120, 1, 60);
  ctx.fillRect(15, 84, 1, 48);
  for (let i = 0; i < 5; i++) {
    const y = 110 + i * 30;
    ctx.fillStyle = i % 2 ? PALETTE.jade1 : PALETTE.jade0;
    ctx.fillRect(4, y + sway, 12, 2);
    ctx.fillRect(18, y + 12 - sway, 10, 2);
  }
  // bamboo right
  ctx.fillStyle = PALETTE.jade0;
  ctx.fillRect(468, 86, 5, 184);
  ctx.fillRect(456, 130, 4, 140);
  ctx.fillStyle = PALETTE.jade1;
  ctx.fillRect(469, 110, 1, 54);
  for (let i = 0; i < 4; i++) {
    const y = 140 + i * 30;
    ctx.fillStyle = i % 2 ? PALETTE.jade0 : PALETTE.jade1;
    ctx.fillRect(458, y - sway, 10, 2);
    ctx.fillRect(464, y + 14 + sway, 12, 2);
  }
  // Sakura branch from the top-left corner: big blossoms, moon-rimmed.
  const bx = sway;
  ctx.fillStyle = PALETTE.plum0;
  ctx.fillRect(0, 12 + bx, 30, 2);
  ctx.fillRect(20, 8 + bx, 26, 1);
  ctx.fillRect(40, 10 + bx, 18, 1);
  ctx.fillRect(28, 12 + bx, 1, 10);
  ctx.fillStyle = PALETTE.plum1;
  ctx.fillRect(0, 11 + bx, 30, 1);
  for (let i = 0; i < 9; i++) {
    const x = 6 + i * 11 + (i % 2) * 4;
    const y = 8 + ((i * 7) % 11) + bx;
    drawMask(ctx, i % 3 === 0 ? 'petal' : 'petalSmall', x, y, i % 2 ? PALETTE.sakura1 : PALETTE.sakura2, 1);
    ctx.fillStyle = PALETTE.sakura0;
    ctx.fillRect(x + 1, y + 2, 1, 1);
  }
  // near cloud bank
  drawCloudBand(ctx, 0, 246, 480, PALETTE.plum0, 31);
}

function drawPetals(ctx, state) {
  for (let i = 0; i < state.petals.length; i++) {
    const petal = state.petals[i];
    const wobble = Math.round(Math.sin(state.t * 2 + petal.phase) * 3);
    if (petal.size === 2) drawMask(ctx, 'petal', Math.round(petal.x) + wobble, Math.round(petal.y), petal.color, 1);
    else drawMask(ctx, 'petalSmall', Math.round(petal.x) + wobble, Math.round(petal.y), petal.color, 1);
  }
}

// ---------------------------------------------------------------------------
// Title screen
// ---------------------------------------------------------------------------

function drawWordmark(ctx, state) {
  const bounce = Math.round(Math.sin(state.t * 1.2) * 1);
  drawTextShadow(ctx, 'KAGAMI', 46, 46 + bounce, PALETTE.moon3, PALETTE.ink0, 4);
  // brush underline
  ctx.fillStyle = PALETTE.verm1;
  ctx.fillRect(44, 78 + bounce, 116, 3);
  ctx.fillRect(160, 79 + bounce, 26, 1);
  ctx.fillStyle = PALETTE.gold1;
  ctx.fillRect(44, 81 + bounce, 142, 1);
  drawText(ctx, 'A MOON IN TWO WORLDS', 47, 88 + bounce, PALETTE.moon1, 1);
  seal(ctx, 196, 44 + bounce, 18, UI, true);
}

function drawMenu(ctx, state, latest) {
  const baseY = 142;
  // A lacquer strip keeps the labels off the busy shrine below.
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = PALETTE.ink1;
  ctx.fillRect(38, 134, 272, 84);
  ctx.restore();
  ctx.fillStyle = PALETTE.verm0;
  ctx.fillRect(38, 134, 1, 84);
  ctx.fillStyle = PALETTE.gold0;
  ctx.fillRect(38, 134, 272, 1);
  for (let i = 0; i < TITLE_ITEMS.length; i++) {
    const y = baseY + i * 22;
    const active = i === state.menuIndex;
    const item = TITLE_ITEMS[i];
    const dim = item.id === 'continue' && !latest;
    if (active) seal(ctx, 48, y - 3, 11, UI, true);
    drawText(ctx, item.label, 66, y, dim ? PALETTE.moon0 : active ? PALETTE.moon3 : PALETTE.moon1, 2);
    if (item.id === 'continue' && latest) {
      drawText(ctx, latest.stageName, 66 + textWidth(item.label, 2) + 12, y + 5, PALETTE.gold2, 1);
    }
  }
  drawText(ctx, 'Progress is kept. The story only moves forward.', 48, 226, PALETTE.moon1, 1);
  divider(ctx, 48, 236, 180, UI);
  drawText(ctx, 'ENTER SELECT', 48, 244, PALETTE.moon0, 1);
  drawText(ctx, 'ARROWS MOVE', 132, 244, PALETTE.moon0, 1);
}

export function drawTitle(ctx, state, opts = {}) {
  drawSky(ctx, state);
  drawMidground(ctx, state);
  drawLanterns(ctx, state);
  drawForeground(ctx, state);
  drawWordmark(ctx, state);
  drawMenu(ctx, state, opts.latest || null);
  drawPetals(ctx, state);
  // vignette corners in ink
  ctx.fillStyle = PALETTE.ink0;
  ctx.fillRect(0, 0, 480, 2);
  ctx.fillRect(0, 268, 480, 2);
  ctx.fillRect(0, 0, 2, 270);
  ctx.fillRect(478, 0, 2, 270);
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
