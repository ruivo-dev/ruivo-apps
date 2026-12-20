// KAGAMI UI - in-game HUD and the generic canvas menu surface.
//
// Contract (docs/kagami/architecture.md section 3):
//   drawHud(ctx, state, art)
//   drawMenu(ctx, menuState, art)
//
// `art` is optional. Pass art/palette.js (WS-3) to use its PALETTE; without it
// the UI falls back to the art-bible master palette in theme.js.

import {
  PALETTE,
  UI,
  PANEL_FILL,
  resolvePalette,
  drawText,
  drawMask,
  panel,
  divider,
  seal,
  torii,
  paperSlip,
  crescent,
  clamp,
  textWidth,
  stageName,
  checkpointName,
} from './theme.js';

const DEFAULT_VIEW = Object.freeze({
  reducedMotion: false,
  textScale: 1,
  colorblind: 'off',
  touch: false,
});

const RANK_LETTERS = ['D', 'C', 'B', 'A', 'S'];
const RANK_COLORS = [PALETTE.moon1, PALETTE.moon2, PALETTE.gold2, PALETTE.verm2, PALETTE.sakura2];
const RANK_INDEX = Object.freeze({ D: 0, d: 0, C: 1, c: 1, B: 2, b: 2, A: 3, a: 3, S: 4, s: 4 });
const TALISMAN_KEYS = ['I', 'O', 'P'];
const TALISMAN_MARKS = Object.freeze({ blossom: 'petal', chain: 'chain', ward: 'bell' });
const PETAL_COUNT = 8;

let charmLabelCount = -1;
let charmLabel = '';
let lastCheckpointId = null;
let lastCheckpointLabel = '';

function checkpointLabelFor(id) {
  if (id !== lastCheckpointId) {
    lastCheckpointId = id;
    lastCheckpointLabel = checkpointName(id);
  }
  return lastCheckpointLabel;
}

function viewOf(state) {
  return state && state.settings ? state.settings : DEFAULT_VIEW;
}

// ---------------------------------------------------------------------------
// HUD pieces
// ---------------------------------------------------------------------------

function drawStageLine(ctx, state, p) {
  torii(ctx, 12, 8, 12, 10, p, false);
  const stageLabel = state.stage.name || stageName(state.stage.id);
  const checkpointLabel = state.stage.checkpointName || checkpointLabelFor(state.stage.checkpointId);
  drawText(ctx, stageLabel, 30, 8, p.text, 1);
  // checkpoint diamond
  ctx.fillStyle = p.edgeHi;
  ctx.fillRect(30, 19, 3, 3);
  ctx.fillStyle = p.accent;
  ctx.fillRect(31, 20, 1, 1);
  drawText(ctx, checkpointLabel, 37, 18, p.textDim, 1);

  // collected charms as moon-thread pips + equipped sockets
  const equipped = state.player.charms || [];
  let equippedCount = 0;
  for (let i = 0; i < 3; i++) {
    const x = 12 + i * 10;
    const y = 29;
    const has = Boolean(equipped[i]);
    if (has) equippedCount++;
    ctx.fillStyle = has ? p.edgeHi : p.textFaint;
    ctx.fillRect(x, y, 7, 7);
    ctx.fillStyle = has ? p.accent : p.panel;
    ctx.fillRect(x + 1, y + 1, 5, 5);
    if (has) drawMask(ctx, 'magatama', x + 1, y, p.text, 1);
  }
  const count = state.progress && typeof state.progress.charms === 'number' ? state.progress.charms : equippedCount;
  if (count !== charmLabelCount) {
    charmLabelCount = count;
    charmLabel = String(count);
  }
  drawText(ctx, 'CHARMS', 44, 29, p.textFaint, 1);
  drawText(ctx, charmLabel, 44 + textWidth('CHARMS', 1) + 5, 29, p.textDim, 1);
}

function drawHpPetals(ctx, state, p) {
  const player = state.player;
  const ratio = player.maxHp > 0 ? clamp(player.hp / player.maxHp, 0, 1) : 0;
  const x0 = 12;
  const y0 = 42;
  const step = 9;
  for (let i = 0; i < PETAL_COUNT; i++) {
    const x = x0 + i * step;
    const filled = ratio * PETAL_COUNT;
    if (i < Math.floor(filled)) {
      drawMask(ctx, 'petal', x, y0, i === PETAL_COUNT - 1 ? p.sakura2 : p.sakura1, 1);
    } else if (i < filled) {
      const frac = filled - i;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y0, Math.max(1, Math.round(7 * frac)), 7);
      ctx.clip();
      drawMask(ctx, 'petal', x, y0, p.sakura1, 1);
      ctx.restore();
    } else {
      drawMask(ctx, 'petal', x, y0, p.panel, 1);
      ctx.fillStyle = p.textFaint;
      ctx.fillRect(x + 3, y0 + 3, 1, 1);
    }
  }
  // thin underline, never a bar over the petals
  ctx.fillStyle = p.ink0;
  ctx.fillRect(x0, y0 + 8, PETAL_COUNT * step - 2, 1);
  ctx.fillStyle = p.verm0;
  ctx.fillRect(x0, y0 + 8, Math.round((PETAL_COUNT * step - 2) * ratio), 1);
}

function drawLuster(ctx, state, p, t) {
  const player = state.player;
  const ratio = player.maxLuster > 0 ? clamp(player.luster / player.maxLuster, 0, 1) : 0;
  const cx = 20;
  const cy = 64;
  const r = 8;
  crescent(ctx, cx, cy, r, p.panel, 0.45, 0.82);
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - r, cy + r - Math.round(r * 2 * ratio), r * 2 + 1, Math.round(r * 2 * ratio) + 1);
  ctx.clip();
  crescent(ctx, cx, cy, r, ratio >= 1 ? p.gold3 : p.moon3, 0.45, 0.82);
  ctx.restore();
  // tip sparks at full luster, disabled under reduced motion
  if (ratio >= 1 && !viewOf(state).reducedMotion) {
    const tw = Math.sin(t * 5) > 0 ? 1 : 0;
    ctx.fillStyle = p.gold2;
    ctx.fillRect(cx + 2 + tw, cy - r - 1, 1, 1);
    ctx.fillRect(cx - 4, cy + r + 1, 1, 1);
  }
  drawText(ctx, 'LUSTER', 33, 58, p.textFaint, 1);
  // mirror ticks: 5 notches, no numbers
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = ratio * 5 > i ? p.moon2 : p.moon0;
    ctx.fillRect(33 + i * 7, 68, 5, 1);
  }
}

function drawCombo(ctx, state, p, t) {
  const rank = state.stage.rank || 'D';
  const index = RANK_INDEX[rank] === undefined ? 0 : RANK_INDEX[rank];
  const color = RANK_COLORS[index];
  const letter = RANK_LETTERS[index];
  const x = 436;
  const y = viewOf(state).touch ? 92 : 172;
  const size = 30;
  const pulse = viewOf(state).reducedMotion ? 0 : Math.sin(t * 6) > 0.4 ? 1 : 0;
  ctx.fillStyle = p.ink0;
  ctx.fillRect(x - 1, y - 1, size + 2, size + 2);
  ctx.fillStyle = index >= 3 ? p.verm1 : p.panel;
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, size, 1);
  ctx.fillRect(x, y + size - 1, size, 1);
  ctx.fillRect(x, y, 1, size);
  ctx.fillRect(x + size - 1, y, 1, size);
  drawText(ctx, letter, x + size / 2, y + 5, color, 3, 1);
  drawText(ctx, 'CHAIN', x + size / 2, y + size + 3, p.textFaint, 1, 1);
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i <= index ? color : p.moon0;
    ctx.fillRect(x + 3 + i * 5, y + size - 7, 3, 2);
  }
  if (pulse) {
    ctx.fillStyle = p.gold2;
    ctx.fillRect(x - 3, y - 3, 2, 2);
    ctx.fillRect(x + size + 1, y - 3, 2, 2);
  }
}

function drawBossBar(ctx, state, p) {
  const boss = state.boss;
  if (!boss) return;
  const x = 150;
  const y = 8;
  const w = 320;
  const h = 20;
  panel(ctx, x, y, w, h, p, false);
  drawText(ctx, boss.name || 'BOSS', x + 6, y + 4, p.text, 1);
  const ratio = boss.maxHp > 0 ? clamp(boss.hp / boss.maxHp, 0, 1) : 0;
  const bx = x + 6;
  const by = y + 13;
  const bw = w - 12;
  ctx.fillStyle = p.ink0;
  ctx.fillRect(bx, by, bw, 4);
  ctx.fillStyle = p.verm1;
  ctx.fillRect(bx, by, Math.round(bw * ratio), 4);
  ctx.fillStyle = p.verm2;
  ctx.fillRect(bx, by, Math.round(bw * ratio), 1);
  ctx.fillStyle = p.gold1;
  for (let i = 1; i < 8; i++) ctx.fillRect(bx + Math.round((bw * i) / 8), by, 1, 4);
  // phase pips
  const phase = boss.phase || 1;
  const phases = boss.phases || 1;
  for (let i = 0; i < phases; i++) {
    ctx.fillStyle = i < phase ? p.gold2 : p.moon0;
    ctx.fillRect(x + w - 8 - (phases - i) * 6, y + 5, 4, 4);
  }
}

function drawTalismans(ctx, state, p) {
  const slots = state.player.talismans || [];
  const y = viewOf(state).touch ? 140 : 232;
  for (let i = 0; i < 3; i++) {
    const x = 402 + i * 24;
    const slot = slots[i];
    const isObject = slot !== null && typeof slot === 'object';
    const mark = isObject ? slot.mark || 'petal' : TALISMAN_MARKS[slot] || 'petal';
    const ready = isObject ? slot.ready !== false : Boolean(slot);
    const cooldown = isObject ? slot.cooldown || 0 : 0;
    paperSlip(ctx, x, y, 20, 28, p, mark, ready);
    drawText(ctx, TALISMAN_KEYS[i], x + 10, y + 30, ready ? p.textDim : p.textFaint, 1, 1);
    if (cooldown > 0) {
      const frac = clamp(cooldown, 0, 1);
      ctx.fillStyle = PANEL_FILL;
      ctx.fillRect(x + 1, y + 2, 18, Math.round(24 * frac));
    }
    if (isObject && slot.active) {
      ctx.fillStyle = p.gold2;
      ctx.fillRect(x - 1, y - 1, 22, 1);
      ctx.fillRect(x - 1, y + 29, 22, 1);
      ctx.fillRect(x - 1, y - 1, 1, 31);
      ctx.fillRect(x + 20, y - 1, 1, 31);
    }
  }
}

// ---------------------------------------------------------------------------
// Public HUD
// ---------------------------------------------------------------------------

export function drawHud(ctx, state, art) {
  if (!state) return;
  const p = resolvePalette(art);
  const view = viewOf(state);
  const t = view.reducedMotion ? 0 : state.time || 0;
  // keep HUD at integer coordinates; callers pass an untransformed context
  drawStageLine(ctx, state, p);
  drawHpPetals(ctx, state, p);
  drawLuster(ctx, state, p, t);
  // A dialogue is a scene: the combo box and talisman slips would sit on the
  // panel, so they step out while someone is speaking.
  if (!state.dialogue) {
    drawCombo(ctx, state, p, t);
    drawTalismans(ctx, state, p);
  }
  drawBossBar(ctx, state, p);
}

// ---------------------------------------------------------------------------
// Generic menu surface (architecture contract)
// ---------------------------------------------------------------------------
// menuState = {
//   title, subtitle, items: [{ label, value, disabled, checked }],
//   cursor, footer, x, y, w, h, scroll, textScale
// }

export function drawMenu(ctx, menuState, art) {
  if (!menuState) return;
  const p = resolvePalette(art);
  const x = menuState.x === undefined ? 64 : menuState.x;
  const y = menuState.y === undefined ? 40 : menuState.y;
  const w = menuState.w === undefined ? 352 : menuState.w;
  const h = menuState.h === undefined ? 196 : menuState.h;
  const scale = menuState.textScale === 2 ? 2 : 1;
  const lineH = 10 * scale + 4;
  panel(ctx, x, y, w, h, p, true);
  if (menuState.title) {
    drawText(ctx, menuState.title, x + 12, y + 10, p.text, scale + 1);
    if (menuState.subtitle) drawText(ctx, menuState.subtitle, x + 12, y + 14 + 7 * (scale + 1), p.textDim, 1);
    divider(ctx, x + 12, y + 14 + 7 * (scale + 1) + 10, w - 24, p);
  }
  const listTop = y + 40 + (menuState.subtitle ? 10 : 0);
  const itemH = lineH;
  const visible = Math.max(1, Math.floor((h - 62) / itemH));
  const scroll = clamp(menuState.scroll || 0, 0, Math.max(0, menuState.items.length - visible));
  const cursor = menuState.cursor || 0;
  for (let i = 0; i < visible; i++) {
    const index = i + scroll;
    const item = menuState.items[index];
    if (!item) break;
    const iy = listTop + i * itemH;
    const active = index === cursor;
    if (active) seal(ctx, x + 10, iy - 2 + (scale === 2 ? 2 : 0), 9 * scale, p, true);
    const color = item.disabled ? p.textFaint : active ? p.text : p.textDim;
    drawText(ctx, item.label, x + 24 + 9 * scale, iy, color, scale);
    if (item.value !== undefined && item.value !== null) {
      drawText(ctx, item.value, x + w - 12, iy, item.disabled ? p.textFaint : p.edgeHi, scale, 2);
    }
    if (item.checked !== undefined) {
      const cx = x + w - 16;
      ctx.fillStyle = item.checked ? p.gold2 : p.moon0;
      ctx.fillRect(cx, iy + 2, 6, 6);
      if (item.checked) {
        ctx.fillStyle = p.ink0;
        ctx.fillRect(cx + 1, iy + 3, 4, 1);
        ctx.fillRect(cx + 1, iy + 4, 1, 2);
      }
    }
    if (active) {
      ctx.fillStyle = p.verm0;
      ctx.fillRect(x + 24 + 9 * scale - 5, iy + 7 * scale, 3, 1);
    }
  }
  if (menuState.items.length > visible) {
    const trackH = h - 66;
    const thumbH = Math.max(8, Math.round(trackH * (visible / menuState.items.length)));
    const thumbY = listTop + Math.round((trackH - thumbH) * (scroll / Math.max(1, menuState.items.length - visible)));
    ctx.fillStyle = p.ink0;
    ctx.fillRect(x + w - 4, listTop, 2, trackH);
    ctx.fillStyle = p.edgeHi;
    ctx.fillRect(x + w - 4, thumbY, 2, thumbH);
  }
  if (menuState.footer) {
    divider(ctx, x + 12, y + h - 18, w - 24, p);
    drawText(ctx, menuState.footer, x + 12, y + h - 12, p.textFaint, 1);
  }
}

// ---------------------------------------------------------------------------
// Small shared pieces used by menus.js
// ---------------------------------------------------------------------------

export function drawHeader(ctx, title, subtitle, p = UI) {
  drawText(ctx, title, 24, 16, p.text, 2);
  if (subtitle) drawText(ctx, subtitle, 24, 34, p.textDim, 1);
  divider(ctx, 24, 46, 432, p);
}

export function drawChevron(ctx, x, y, direction, color) {
  ctx.fillStyle = color;
  if (direction === 'left') {
    ctx.fillRect(x + 2, y, 1, 5);
    ctx.fillRect(x + 1, y + 1, 1, 3);
    ctx.fillRect(x, y + 2, 1, 1);
  } else {
    ctx.fillRect(x, y, 1, 5);
    ctx.fillRect(x + 1, y + 1, 1, 3);
    ctx.fillRect(x + 2, y + 2, 1, 1);
  }
}
