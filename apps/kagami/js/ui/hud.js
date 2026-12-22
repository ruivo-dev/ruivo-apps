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
// Hierarchy, strongest first: one location line, petal HP, Luster on the
// player, contextual rank letter and talisman glyphs, boss bar. Nothing else.
// ---------------------------------------------------------------------------

// One location line, maximum. Torii mark, room name, one gold rule. No region
// kicker, no checkpoint line, no second row.
//
// KG-049: it is also temporary. Five seconds after entering a safe room the
// line fades out; it comes back on a room change and stays while fighting.
// Module-level memo only (no allocation): the last room and when it changed.
let lastRoom = null;
let roomShownAt = -1e9;

function locationAlpha(state, t) {
  const room = state.stage.name || '';
  if (room !== lastRoom) {
    lastRoom = room;
    roomShownAt = t;
  }
  const rankIndex = RANK_INDEX[state.stage.rank] ?? 0;
  const inCombat = Boolean(state.boss) || rankIndex > 0 || (state.stage.combo || 0) > 0;
  if (inCombat) {
    roomShownAt = t;
    return 1;
  }
  const age = t - roomShownAt;
  if (age < 5) return 1;
  if (age < 5.6) return 1 - (age - 5) / 0.6;
  return 0;
}

function drawLocationLine(ctx, state, p, alpha = 1) {
  if (alpha <= 0) return;
  if (alpha < 1) ctx.globalAlpha = alpha;
  const room = state.stage.name || stageName(state.stage.id);
  torii(ctx, 10, 8, 10, 9, p, false);
  drawText(ctx, room, 24, 8, p.text, 1);
  const w = textWidth(room, 1) + 3;
  ctx.fillStyle = p.accent;
  ctx.fillRect(23, 17, w, 1);
  ctx.fillStyle = p.accentDeep;
  ctx.fillRect(23, 18, Math.max(5, w - 6), 1);
  if (alpha < 1) ctx.globalAlpha = 1;
}

// Petal HP. Eight blossoms on a dark plate; lost petals are hollow and dim.
function drawHpPetals(ctx, state, p) {
  const player = state.player;
  const ratio = player.maxHp > 0 ? clamp(player.hp / player.maxHp, 0, 1) : 0;
  const x0 = 10;
  const y0 = 26;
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

// Rank, one letter. Contextual: D is the resting rank and draws nothing.
const RANK_TINT = {
  D: (p) => [p.moon1, p.moon0],
  C: (p) => [p.moon2, p.moon1],
  B: (p) => [p.gold2, p.gold1],
  A: (p) => [p.verm2, p.verm1],
  S: (p) => [p.sakura2, p.sakura1],
};

function drawRank(ctx, state, p, t) {
  const rank = state.stage.rank || 'D';
  const index = RANK_INDEX[rank] === undefined ? 0 : RANK_INDEX[rank];
  if (index <= 0) return;
  const letter = RANK_LETTERS[index];
  const tint = (RANK_TINT[letter] || RANK_TINT.D)(p);
  const x = 444;
  const y = viewOf(state).touch ? 104 : 172;
  const pulse = index >= 4 && !viewOf(state).reducedMotion && Math.sin(t * 8) > 0.3;
  drawText(ctx, letter, x + 1, y + 1, p.ink0, 2, 1);
  drawText(ctx, letter, x, y, pulse ? p.gold3 : tint[0], 2, 1);
  ctx.fillStyle = tint[1];
  ctx.fillRect(x - 5, y + 15, 10, 1);
}

// Boss bar: a slim plate on the top right, never across the location line.
function drawBossBar(ctx, state, p) {
  const boss = state.boss;
  if (!boss) return;
  const x = 150;
  const y = 6;
  const w = 322;
  const h = 20;
  ctx.fillStyle = p.ink0;
  ctx.globalAlpha = 0.82;
  ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  ctx.globalAlpha = 1;
  ctx.fillStyle = p.gold1;
  ctx.fillRect(x - 2, y - 2, w + 4, 1);
  ctx.fillRect(x - 2, y + h + 1, w + 4, 1);
  drawText(ctx, boss.name || 'BOSS', x + 2, y + 1, p.text, 1);
  const ratio = boss.maxHp > 0 ? clamp(boss.hp / boss.maxHp, 0, 1) : 0;
  const bx = x + 2;
  const by = y + 10;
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
    ctx.fillRect(x + w - 6 - (phases - i) * 7, y + 2, 4, 4);
  }
}

// Talismans as glyphs: no paper boxes, no frames. A mark, a key, a wipe.
function drawTalismans(ctx, state, p) {
  const slots = state.player.talismans || [];
  const y = viewOf(state).touch ? 152 : 244;
  for (let i = 0; i < 3; i++) {
    const x = 426 + i * 18;
    const slot = slots[i];
    const isObject = slot !== null && typeof slot === 'object';
    const mark = isObject ? slot.mark || 'petal' : TALISMAN_MARKS[slot] || 'petal';
    const ready = isObject ? slot.ready !== false : Boolean(slot);
    const cooldown = isObject ? clamp(slot.cooldown || 0, 0, 1) : 0;
    const active = isObject && slot.active;
    drawMask(ctx, mark, x, y, active ? p.sakura1 : ready ? p.gold2 : p.moon0, 1);
    drawText(ctx, TALISMAN_KEYS[i], x + 1, y + 9, ready ? p.textDim : p.textFaint, 1);
    if (cooldown > 0) {
      ctx.fillStyle = p.ink0;
      ctx.fillRect(x, y, 7, Math.round(7 * cooldown));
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
  // reducedMotion arrives as 'auto' | 'on' | 'off' from settings, or a boolean.
  const reduced = view.reducedMotion === true || view.reducedMotion === 'on';
  const t = reduced ? 0 : state.time || 0;
  const rankIndex = RANK_INDEX[state.stage.rank] ?? 0;
  const inCombat = Boolean(state.boss) || rankIndex > 0 || (state.stage.combo || 0) > 0;
  // Combat chrome is HP, Luster (the ring on Hina) and the boss bar. Rank and
  // talisman glyphs are contextual and step out during dialogue; the location
  // line is temporary and fades after 5 s in a safe room.
  drawLocationLine(ctx, state, p, locationAlpha(state, t));
  drawHpPetals(ctx, state, p);
  if (!state.dialogue) {
    drawRank(ctx, state, p, t);
    if (inCombat) drawTalismans(ctx, state, p);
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
