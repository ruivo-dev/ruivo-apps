// KAGAMI UI - in-game HUD and the generic canvas menu surface.
//
// Contract (docs/kagami/architecture.md section 3):
//   drawHud(ctx, state, art)
//   drawMenu(ctx, menuState, art)
//
// KAGAMI 3.0 (redesign-3.0 section 3.6): the HUD is silent by default. Three
// persistent corner elements, zero words:
//   top-left      petal HP row + a slim Luster crescent
//   bottom-right  three skill glyphs with I/O/P keycaps
//   top-right     combo rank brush letter, only when it means something
// plus a 2.5 s room caption on entry and a boss bar in boss fights.
// No panels per system, no location lockup, no sentences, no banners.
//
// `art` is optional. Pass art/palette.js (WS-3) to use its PALETTE; without it
// the UI falls back to the master palette in theme.js.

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
const PETAL_COUNT = 10;

function viewOf(state) {
  return state && state.settings ? state.settings : DEFAULT_VIEW;
}

function reducedOf(state) {
  const v = viewOf(state).reducedMotion;
  return v === true || v === 'on';
}

// The game hands us art/palette.js or ui/theme.js PALETTE - raw colour names,
// no semantic tokens. Fill the tokens in once per palette object; the hot path
// then only reads fields. Each token lists its 3.0 name then its 2.0 alias.
const TOKEN_SOURCE = {
  bg: ['night0', 'ink0'], panel: ['night1', 'ink1'], panelDeep: ['night0', 'ink0'],
  edge: ['amber2', 'gold1'], edgeHi: ['amber3', 'gold2'],
  text: ['steel4', 'moon3'], textDim: ['steel2', 'moon1'], textFaint: ['steel1', 'moon0'],
  accent: ['vermilion3', 'verm2'], accentDeep: ['vermilion2', 'verm1'],
  good: ['fox3', 'jade2'], warn: ['amber3', 'gold2'], danger: ['vermilion3', 'verm2'],
  paper: ['paper', 'moon3'], ink: ['night1', 'ink1'],
  sakura0: ['petal1', 'sak0'], sakura1: ['petal3', 'sak1'], sakura2: ['petal4', 'sak2'],
  moon0: ['steel1', 'moon0'], moon1: ['steel2', 'moon1'], moon2: ['steel3', 'moon2'], moon3: ['steel4', 'moon3'],
  gold0: ['amber1', 'gold0'], gold1: ['amber2', 'gold1'], gold2: ['amber3', 'gold2'], gold3: ['amber4', 'gold3'],
  jade0: ['fox1', 'jade0'], jade1: ['fox2', 'jade1'], jade2: ['fox3', 'jade2'], jade3: ['fox4', 'jade3'],
  verm0: ['vermilion1', 'verm0'], verm1: ['vermilion2', 'verm1'], verm2: ['vermilion3', 'verm2'], verm3: ['vermilion4', 'verm3'],
  indigo0: ['night0', 'ind0'], indigo1: ['night2', 'ind1'], indigo2: ['night3', 'ind2'],
};
const tokenCache = new WeakMap();

function hudPalette(art) {
  const base = resolvePalette(art);
  if (base.text && base.panel && base.sakura1) return base; // already a token set
  let out = tokenCache.get(base);
  if (!out) {
    out = { ...base };
    for (const [token, names] of Object.entries(TOKEN_SOURCE)) {
      if (out[token] !== undefined) continue;
      for (const name of names) {
        if (base[name] !== undefined) { out[token] = base[name]; break; }
      }
    }
    tokenCache.set(base, out);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------

// Petal HP: ten blossoms, lost ones hollow. No plate: a 1 px ink drop shadow
// under each petal is enough to hold them over busy art.
function drawHpPetals(ctx, state, p) {
  const player = state.player || {};
  const ratio = player.maxHp > 0 ? clamp(player.hp / player.maxHp, 0, 1) : 0;
  const x0 = 12;
  const y0 = 12;
  const step = 9;
  const filled = ratio * PETAL_COUNT;
  for (let i = 0; i < PETAL_COUNT; i++) {
    const x = x0 + i * step;
    const alive = i < Math.floor(filled);
    const partial = !alive && i < filled;
    if (alive || partial) {
      ctx.globalAlpha = 0.55;
      drawMask(ctx, 'petal', x + 1, y0 + 1, p.night0 || p.bg, 1);
      ctx.globalAlpha = 1;
    }
    if (alive) {
      drawMask(ctx, 'petal', x, y0, i === PETAL_COUNT - 1 ? p.sakura2 : p.sakura1, 1);
      ctx.fillStyle = p.sakura0;
      ctx.fillRect(x + 3, y0 + 5, 1, 1);
    } else if (partial) {
      const frac = filled - i;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y0, Math.max(1, Math.round(7 * frac)), 7);
      ctx.clip();
      drawMask(ctx, 'petal', x, y0, p.sakura1, 1);
      ctx.restore();
    } else {
      drawMask(ctx, 'petal', x, y0, p.night3 || p.ink2, 1);
      ctx.fillStyle = p.textFaint;
      ctx.fillRect(x + 3, y0 + 3, 1, 1);
    }
  }
}

// Slim Luster crescent under the petals: a horizontal moon sliver filled from
// tip to tip, gold at the leading edge.
function drawLuster(ctx, state, p) {
  const player = state.player || {};
  const max = player.maxLuster || 0;
  if (!max) return;
  const t = clamp((player.luster || 0) / max, 0, 1);
  const cx = 18;
  const cy = 29;
  const rx = 11;
  const ry = 5;
  const lead = -rx + Math.round(rx * 2 * t);
  for (let y = -ry; y <= ry; y++) {
    for (let x = -rx; x <= rx; x++) {
      const outer = (x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1;
      const iy = y + 2;
      const inner = (x * x) / ((rx - 2) * (rx - 2)) + (iy * iy) / ((ry - 2) * (ry - 2)) <= 1;
      if (!outer || (inner && y > -ry + 1)) continue;
      const on = x <= lead;
      if (!on && x - lead > 3) continue;
      if (!on && ((x + y) & 1)) continue;
      ctx.fillStyle = on ? (x > lead - 3 ? p.gold3 : p.moon2) : p.night3 || p.ink2;
      ctx.fillRect(cx + x, cy + y, 1, 1);
    }
  }
  ctx.fillStyle = p.moon3;
  ctx.fillRect(cx - rx, cy - 1, 1, 1);
  ctx.fillRect(cx + rx, cy - 1, 1, 1);
}

// A keycap: one ink plate, one gold hairline, one letter. Only where context
// demands it (tutorials, skill slots, reward cards).
export function drawKeycap(ctx, x, y, label, p, { active = false } = {}) {
  const w = Math.max(7, textWidth(label, 1) + 4);
  ctx.fillStyle = active ? p.accentDeep : p.panelDeep;
  ctx.fillRect(x, y, w, 9);
  ctx.fillStyle = active ? p.edgeHi : p.edge;
  ctx.fillRect(x, y, w, 1);
  ctx.fillRect(x, y + 8, w, 1);
  ctx.fillRect(x, y, 1, 9);
  ctx.fillRect(x + w - 1, y, 1, 9);
  drawText(ctx, label, x + 2, y + 1, active ? p.paper : p.textDim, 1);
}

// Skill glyphs, bottom-right: three marks with keycaps, cooldown as a wipe.
function drawSkillSlots(ctx, state, p) {
  const slots = (state.player && state.player.talismans) || [];
  const touch = viewOf(state).touch;
  const y = touch ? 206 : 244;
  const x0 = 480 - 12 - 3 * 18;
  for (let i = 0; i < 3; i++) {
    const x = x0 + i * 18;
    const slot = slots[i];
    const isObject = slot !== null && typeof slot === 'object';
    const mark = isObject ? slot.mark || 'petal' : TALISMAN_MARKS[slot] || 'petal';
    const ready = isObject ? slot.ready !== false : Boolean(slot);
    const cooldown = isObject ? clamp(slot.cooldown || 0, 0, 1) : 0;
    const active = isObject && slot.active;
    // Ink seat, one pixel outside the mark.
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = p.night0 || p.bg;
    ctx.fillRect(x - 1, y - 1, 9, 9);
    ctx.globalAlpha = 1;
    drawMask(ctx, mark, x, y, active ? p.sakura1 : ready ? p.gold2 : p.textFaint, 1);
    if (cooldown > 0) {
      ctx.fillStyle = p.bg;
      ctx.globalAlpha = 0.72;
      ctx.fillRect(x, y, 7, Math.round(7 * cooldown));
      ctx.globalAlpha = 1;
    } else if (ready) {
      ctx.fillStyle = p.gold3;
      ctx.fillRect(x + 3, y + 5, 1, 1);
    }
    drawKeycap(ctx, x - 1, y + 10, TALISMAN_KEYS[i], p, { active });
  }
}

// Rank brush letter, top-right. D is the resting rank: it draws nothing. The
// letter only appears once a combo or a rank makes it meaningful.
const RANK_TINT = {
  D: (p) => [p.moon1, p.moon0],
  C: (p) => [p.moon2, p.moon1],
  B: (p) => [p.gold2, p.gold1],
  A: (p) => [p.verm2, p.verm1],
  S: (p) => [p.sakura2, p.sakura1],
};

function drawRankMark(ctx, state, p, t) {
  const rank = state.stage.rank || 'D';
  const index = RANK_INDEX[rank] === undefined ? 0 : RANK_INDEX[rank];
  const combo = state.stage.combo || 0;
  if (index <= 0 && combo < 3) return;
  const letter = RANK_LETTERS[index];
  const tint = (RANK_TINT[letter] || RANK_TINT.D)(p);
  const x = 452;
  const y = 14;
  const pulse = index >= 4 && !reducedOf(state) && Math.sin(t * 8) > 0.3;
  // One brush underline, no box.
  ctx.fillStyle = tint[1];
  ctx.fillRect(x - 2, y + 19, 14, 1);
  ctx.fillRect(x + 1, y + 20, 9, 1);
  drawText(ctx, letter, x + 1, y + 1, p.night0 || p.bg, 2, 1);
  drawText(ctx, letter, x, y, pulse ? p.gold3 : tint[0], 2, 1);
  if (letter === 'S') {
    drawText(ctx, 'BLOOM', x - 1, y + 24, pulse ? p.gold3 : p.sakura1, 1, 1);
  }
}

// Boss: name + long HP bar + phase pips, bottom centre. The only wide UI in
// combat, and it still never crosses the corners.
function drawBossBar(ctx, state, p) {
  const boss = state.boss;
  if (!boss) return;
  const w = 250;
  const x = Math.round((480 - w) / 2);
  const y = 228;
  const ratio = boss.maxHp > 0 ? clamp(boss.hp / boss.maxHp, 0, 1) : 0;
  const ts = viewOf(state).textScale >= 2 ? 2 : 1;
  drawText(ctx, String(boss.name || 'BOSS').toUpperCase(), x, y - 9 - (ts - 1) * 7, p.text, ts);
  const phases = boss.phases || 1;
  const phase = boss.phase || 1;
  for (let i = 0; i < phases; i++) {
    ctx.fillStyle = i < phase ? p.gold2 : p.moon0;
    ctx.fillRect(x + w - 4 - (phases - i) * 6, y - 8, 3, 3);
  }
  // Track: one ink line, a vermilion fill, a gold hairline.
  ctx.fillStyle = p.night0 || p.bg;
  ctx.fillRect(x - 1, y - 1, w + 2, 7);
  ctx.fillStyle = p.ink2 || p.panel;
  ctx.fillRect(x, y, w, 5);
  ctx.fillStyle = p.verm1;
  ctx.fillRect(x, y, Math.round(w * ratio), 5);
  ctx.fillStyle = p.verm2;
  ctx.fillRect(x, y, Math.round(w * ratio), 2);
  ctx.fillStyle = p.verm0;
  ctx.fillRect(x, y + 4, Math.round(w * ratio), 1);
  ctx.fillStyle = p.moon1;
  ctx.fillRect(x + Math.round(w * ratio), y, 1, 5);
  ctx.fillStyle = p.gold1;
  ctx.fillRect(x, y + 5, w, 1);
  for (let i = 1; i < 8; i++) {
    ctx.fillStyle = p.night0 || p.bg;
    ctx.fillRect(x + Math.round((w * i) / 8), y, 1, 5);
  }
}

// Room caption, bottom-left: one small line, 2.5 s, then gone. The only words
// the HUD ever shows outside a boss name.
const caption = { room: null, at: -1e9 };

export function resetRoomCaption() {
  caption.room = null;
  caption.at = -1e9;
}

function drawRoomCaption(ctx, state, p) {
  const room = (state.stage && state.stage.name) || '';
  if (!room) return;
  const t = state.time || 0;
  if (room !== caption.room) {
    caption.room = room;
    caption.at = t;
  }
  const age = t - caption.at;
  if (age > 2.5 || age < 0) return;
  const alpha = age < 1.9 ? 1 : 1 - (age - 1.9) / 0.6;
  ctx.globalAlpha = Math.max(0, alpha);
  ctx.fillStyle = p.night0 || p.bg;
  ctx.fillRect(11, 253, textWidth(room.toUpperCase(), 1) + 5, 9);
  drawText(ctx, room.toUpperCase(), 13, 254, p.textDim, 1);
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------------------
// Public HUD
// ---------------------------------------------------------------------------

export function drawHud(ctx, state, art) {
  if (!state) return;
  const p = hudPalette(art);
  const t = reducedOf(state) ? 0 : state.time || 0;
  // HP and Luster stay during dialogue; combat chrome (skills, rank, boss)
  // steps out so it never collides with the dialogue box or its skip prompt.
  drawHpPetals(ctx, state, p);
  drawLuster(ctx, state, p);
  if (!state.dialogue) {
    drawSkillSlots(ctx, state, p);
    drawRankMark(ctx, state, p, t);
    drawBossBar(ctx, state, p);
  }
  // Room caption is drawn by game.js (region + fight label) for the same 2.5 s.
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
        ctx.fillStyle = p.ink0 || p.bg;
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
    ctx.fillStyle = p.ink0 || p.bg;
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
