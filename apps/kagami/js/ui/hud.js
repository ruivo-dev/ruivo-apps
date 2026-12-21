// KAGAMI UI - in-game HUD and the generic canvas menu surface.
//
// Contract (docs/kagami/architecture.md section 3):
//   drawHud(ctx, state, art)
//   drawMenu(ctx, menuState, art)
//
// `art` is optional. Pass art/palette.js (WS-3) to use its PALETTE; without it
// the UI falls back to the art-bible master palette in theme.js.

import {
  UI,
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
} from './theme.js';

const DEFAULT_VIEW = Object.freeze({
  reducedMotion: false,
  textScale: 1,
  colorblind: 'off',
  touch: false,
});

const RANK_LETTERS = ['D', 'C', 'B', 'A', 'S'];
const RANK_INDEX = Object.freeze({ D: 0, d: 0, C: 1, c: 1, B: 2, b: 2, A: 3, a: 3, S: 4, s: 4 });
const TALISMAN_KEYS = ['I', 'O', 'P'];
const TALISMAN_MARKS = Object.freeze({ blossom: 'petal', chain: 'chain', ward: 'bell' });
const PETAL_COUNT = 8;

function viewOf(state) {
  return state && state.settings ? state.settings : DEFAULT_VIEW;
}

// The game hands us art/palette.js or ui/theme.js PALETTE - raw colour names,
// no semantic tokens. Older draws silently kept the previous fillStyle when a
// token was missing (the rank seal once rendered as an empty black box). Fill
// the tokens in once per palette object; the hot path then only reads fields.
const TOKEN_SOURCE = {
  bg: 'ink0', panel: 'ink1', panelDeep: 'ink0',
  edge: 'gold1', edgeHi: 'gold2',
  text: 'moon3', textDim: 'moon1', textFaint: 'moon0',
  accent: 'verm2', accentDeep: 'verm1',
  good: 'jade2', warn: 'gold2', danger: 'verm2',
  paper: 'moon3', ink: 'ink1',
};
// The two palette modules name the same colours differently.
const TOKEN_ALIASES = {
  sakura0: 'sak0', sakura1: 'sak1', sakura2: 'sak2',
  sak0: 'sakura0', sak1: 'sakura1', sak2: 'sakura2',
  indigo0: 'ind0', indigo1: 'ind1', indigo2: 'ind2',
  ind0: 'indigo0', ind1: 'indigo1', ind2: 'indigo2',
};
const tokenCache = new WeakMap();

function hudPalette(art) {
  const base = resolvePalette(art);
  if (base.text && base.panel) return base; // already a token set
  let out = tokenCache.get(base);
  if (!out) {
    out = { ...base };
    for (const token of Object.keys(TOKEN_SOURCE)) {
      if (out[token] === undefined) out[token] = base[TOKEN_SOURCE[token]];
    }
    for (const token of Object.keys(TOKEN_ALIASES)) {
      if (out[token] === undefined) out[token] = base[TOKEN_ALIASES[token]];
    }
    tokenCache.set(base, out);
  }
  return out;
}

// ---------------------------------------------------------------------------
// HUD pieces
//
// Hierarchy, strongest first: location lockup, petal HP, crescent Luster,
// rank stamp, talisman slips, boss bar. Nothing else lives on the field.
// ---------------------------------------------------------------------------

// One lockup: region kicker over the room name, a torii at its shoulder and a
// single brush rule underneath. The checkpoint is deliberately NOT a second
// location line - it caused the Well Shrine double label and it is already
// readable on the map and the save record.
function drawLocationLockup(ctx, state, p) {
  const room = state.stage.name || stageName(state.stage.id);
  const region = stageName(state.stage.id);
  const showRegion = region.toLowerCase() !== room.toLowerCase();
  torii(ctx, 10, 7, 13, 11, p, false);
  let y = 5;
  if (showRegion) {
    drawText(ctx, region.toUpperCase(), 28, y, p.gold1, 1);
    y += 9;
  }
  drawText(ctx, room, 28, y, p.text, 1);
  // Brush rule: thick at the left, thinning to the right.
  const w = Math.max(textWidth(region, 1), textWidth(room, 1)) + 4;
  ctx.fillStyle = p.accent;
  ctx.fillRect(27, y + 9, w, 1);
  ctx.fillStyle = p.accentDeep;
  ctx.fillRect(27, y + 10, Math.max(6, w - 8), 1);
}

// Petal HP. Eight blossoms on a dark plate; lost petals are hollow and dim.
function drawHpPetals(ctx, state, p) {
  const player = state.player;
  const ratio = player.maxHp > 0 ? clamp(player.hp / player.maxHp, 0, 1) : 0;
  const x0 = 10;
  const y0 = 33;
  const step = 11;
  const filled = ratio * PETAL_COUNT;
  // A plate, not a bar: petals must read over sakura floors and ink alike.
  ctx.fillStyle = p.ink0;
  ctx.globalAlpha = 0.55;
  ctx.fillRect(x0 - 2, y0 - 2, PETAL_COUNT * step + 2, 11);
  ctx.globalAlpha = 1;
  for (let i = 0; i < PETAL_COUNT; i++) {
    const x = x0 + i * step;
    if (i < Math.floor(filled)) {
      drawMask(ctx, 'petal', x, y0, i === PETAL_COUNT - 1 ? p.sakura2 : p.sakura1, 1);
      ctx.fillStyle = p.sakura0;
      ctx.fillRect(x + 3, y0 + 6, 1, 1);
    } else if (i < filled) {
      const frac = filled - i;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y0, Math.max(1, Math.round(7 * frac)), 7);
      ctx.clip();
      drawMask(ctx, 'petal', x, y0, p.sakura1, 1);
      ctx.restore();
    } else {
      ctx.fillStyle = p.ink2;
      ctx.fillRect(x + 1, y0 + 1, 5, 5);
      ctx.fillStyle = p.moon0;
      ctx.fillRect(x + 3, y0 + 3, 1, 1);
    }
  }
}

// Crescent Luster: a moon that fills from tip to tip, with five mirror ticks.
function drawLuster(ctx, state, p, t) {
  const player = state.player;
  const ratio = player.maxLuster > 0 ? clamp(player.luster / player.maxLuster, 0, 1) : 0;
  const cx = 18;
  const cy = 56;
  const r = 9;
  crescent(ctx, cx, cy, r, p.ink2, 0.45, 0.82);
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
    ctx.fillRect(cx + 3 + tw, cy - r - 1, 1, 1);
    ctx.fillRect(cx - 4, cy + r + 1, 1, 1);
  }
  // mirror ticks: 5 notches, no numbers
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = ratio * 5 > i ? p.moon2 : p.moon0;
    ctx.fillRect(32 + i * 7, 52, 5, 1);
    if (ratio * 5 > i + 0.5) {
      ctx.fillStyle = p.gold2;
      ctx.fillRect(32 + i * 7 + 4, 51, 1, 1);
    }
  }
  drawText(ctx, 'LUSTER', 32, 57, p.textDim, 1);
}

const RANK_TINT = {
  D: (p) => [p.moon1, p.moon0],
  C: (p) => [p.moon2, p.moon1],
  B: (p) => [p.gold2, p.gold1],
  A: (p) => [p.verm2, p.verm1],
  S: (p) => [p.sakura2, p.sakura1],
};

// Rank stamp: a vermilion seal with the letter cut out, combo beneath it.
function drawRank(ctx, state, p, t) {
  const rank = state.stage.rank || 'D';
  const index = RANK_INDEX[rank] === undefined ? 0 : RANK_INDEX[rank];
  const letter = RANK_LETTERS[index];
  const tint = (RANK_TINT[letter] || RANK_TINT.D)(p);
  const x = 432;
  const y = viewOf(state).touch ? 96 : 164;
  const size = 28;
  const hot = index >= 3;
  const pulse = viewOf(state).reducedMotion ? 0 : Math.sin(t * 6) > 0.4 ? 1 : 0;
  ctx.fillStyle = p.ink0;
  ctx.fillRect(x - 3, y - 3, size + 6, size + 6);
  ctx.fillStyle = hot ? p.accentDeep : p.panel;
  ctx.fillRect(x, y, size, size);
  // Torn seal edge.
  ctx.fillStyle = p.ink0;
  ctx.fillRect(x, y, 2, 1);
  ctx.fillRect(x + size - 3, y + size - 1, 2, 1);
  ctx.fillRect(x + size - 1, y + 4, 1, 2);
  ctx.fillRect(x + 3, y + size - 1, 2, 1);
  ctx.fillStyle = tint[0];
  ctx.fillRect(x, y, size, 1);
  ctx.fillRect(x, y + size - 1, size, 1);
  ctx.fillRect(x, y, 1, size);
  ctx.fillRect(x + size - 1, y, 1, size);
  ctx.fillStyle = tint[1];
  ctx.fillRect(x + 1, y + 1, size - 2, 1);
  drawText(ctx, letter, x + size / 2, y + 7, tint[0], 2, 1);
  // Five-step rank ladder under the letter.
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i <= index ? tint[0] : p.moon0;
    ctx.fillRect(x + 4 + i * 4, y + size - 5, 3, 2);
  }
  if (pulse) {
    ctx.fillStyle = p.gold2;
    ctx.fillRect(x - 4, y - 4, 2, 2);
    ctx.fillRect(x + size + 2, y - 4, 2, 2);
  }
  const combo = state.stage.combo || 0;
  if (combo > 0) drawText(ctx, String(combo), x + size / 2, y + size + 6, p.text, 1, 1);
}

// Boss bar: a slim plate on the top right, never across the location lockup.
function drawBossBar(ctx, state, p) {
  const boss = state.boss;
  if (!boss) return;
  const x = 150;
  const y = 6;
  const w = 322;
  const h = 22;
  ctx.fillStyle = p.ink0;
  ctx.globalAlpha = 0.82;
  ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  ctx.globalAlpha = 1;
  ctx.fillStyle = p.gold1;
  ctx.fillRect(x - 2, y - 2, w + 4, 1);
  ctx.fillRect(x - 2, y + h + 1, w + 4, 1);
  drawText(ctx, boss.name || 'BOSS', x + 2, y + 2, p.text, 1);
  const ratio = boss.maxHp > 0 ? clamp(boss.hp / boss.maxHp, 0, 1) : 0;
  const bx = x + 2;
  const by = y + 12;
  const bw = w - 4;
  ctx.fillStyle = p.ink2;
  ctx.fillRect(bx, by, bw, 5);
  ctx.fillStyle = p.verm1;
  ctx.fillRect(bx, by, Math.round(bw * ratio), 5);
  ctx.fillStyle = p.verm2;
  ctx.fillRect(bx, by, Math.round(bw * ratio), 2);
  ctx.fillStyle = p.verm0;
  ctx.fillRect(bx, by + 4, Math.round(bw * ratio), 1);
  // Ghost of the damage just taken.
  ctx.fillStyle = p.moon1;
  ctx.fillRect(bx + Math.round(bw * ratio), by, 1, 5);
  ctx.fillStyle = p.gold1;
  for (let i = 1; i < 8; i++) ctx.fillRect(bx + Math.round((bw * i) / 8), by, 1, 5);
  // phase pips, moon-round
  const phase = boss.phase || 1;
  const phases = boss.phases || 1;
  for (let i = 0; i < phases; i++) {
    ctx.fillStyle = i < phase ? p.gold2 : p.moon0;
    ctx.fillRect(x + w - 6 - (phases - i) * 7, y + 3, 4, 4);
  }
}

// Talisman slips: three paper charms bottom-right, keys printed on the slip.
function drawTalismans(ctx, state, p) {
  const slots = state.player.talismans || [];
  const y = viewOf(state).touch ? 140 : 232;
  for (let i = 0; i < 3; i++) {
    const x = 404 + i * 24;
    const slot = slots[i];
    const isObject = slot !== null && typeof slot === 'object';
    const mark = isObject ? slot.mark || 'petal' : TALISMAN_MARKS[slot] || 'petal';
    const ready = isObject ? slot.ready !== false : Boolean(slot);
    const cooldown = isObject ? slot.cooldown || 0 : 0;
    paperSlip(ctx, x, y, 18, 26, p, mark, ready);
    drawText(ctx, TALISMAN_KEYS[i], x + 9, y + 28, ready ? p.textDim : p.textFaint, 1, 1);
    if (cooldown > 0) {
      const frac = clamp(cooldown, 0, 1);
      ctx.fillStyle = p.ink0;
      ctx.globalAlpha = 0.72;
      ctx.fillRect(x + 1, y + 2, 16, Math.round(22 * frac));
      ctx.globalAlpha = 1;
      ctx.fillStyle = p.moon1;
      ctx.fillRect(x + 1, y + 2 + Math.round(22 * frac), 16, 1);
    }
    if (isObject && slot.active) {
      ctx.fillStyle = p.gold2;
      ctx.fillRect(x - 1, y - 1, 20, 1);
      ctx.fillRect(x - 1, y + 26, 20, 1);
      ctx.fillRect(x - 1, y - 1, 1, 28);
      ctx.fillRect(x + 18, y - 1, 1, 28);
    }
  }
}

// ---------------------------------------------------------------------------
// Public HUD
// ---------------------------------------------------------------------------

export function drawHud(ctx, state, art) {
  if (!state) return;
  const p = hudPalette(art);
  const view = viewOf(state);
  const t = view.reducedMotion ? 0 : state.time || 0;
  // keep HUD at integer coordinates; callers pass an untransformed context
  drawLocationLockup(ctx, state, p);
  drawHpPetals(ctx, state, p);
  drawLuster(ctx, state, p, t);
  // A dialogue is a scene: the rank stamp and talisman slips would sit on the
  // panel, so they step out while someone is speaking.
  if (!state.dialogue) {
    drawRank(ctx, state, p, t);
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
  const p = hudPalette(art);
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
