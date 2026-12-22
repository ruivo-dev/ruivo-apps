// Lacquer-and-gold UI kit.
// Everything is drawn in whole pixels at the 480x270 internal resolution:
// ink lacquer, one gold hairline, moon-silver inner line, vermilion seal
// accents. No rounded cards, no glass, no blur.

import { color, hexToRgb, luminance } from './palette.js';
import { drawText, wrapText, textWidth } from './font.js';
import { drawSprite } from './sprite.js';
import { HINA_PORTRAIT } from './hina.js';

export const UI = { ink: 'ink1', gold: 'gold1', moon: 'moon0', text: 'moon3' };

function rect(ctx, x, y, w, h, fill, alpha = 1) {
  ctx.save();
  if (alpha !== 1) ctx.globalAlpha = alpha;
  ctx.fillStyle = color(fill);
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  ctx.restore();
}

function hairline(ctx, x, y, w, h, fill) {
  ctx.fillStyle = color(fill);
  ctx.fillRect(x, y, w, 1);
  ctx.fillRect(x, y + h - 1, w, 1);
  ctx.fillRect(x, y, 1, h);
  ctx.fillRect(x + w - 1, y, 1, h);
}

/** Brush corner ornament: a short L with a bitten inner edge. */
export function cornerOrnament(ctx, x, y, dir = 'tl', size = 7) {
  ctx.fillStyle = color('gold2');
  const sx = dir.includes('l') ? 1 : -1;
  const sy = dir.includes('t') ? 1 : -1;
  const ox = dir.includes('l') ? x : x;
  const oy = dir.includes('t') ? y : y;
  for (let i = 0; i < size; i++) {
    ctx.fillRect(ox, oy + i * sy, 1, 1);
    ctx.fillRect(ox + i * sx, oy, 1, 1);
  }
  // Thickened brush belly.
  ctx.fillRect(ox + 2 * sx, oy + 2 * sy, 1, 1);
  ctx.fillRect(ox + 2 * sx, oy + 1 * sy, 1, 1);
  ctx.fillRect(ox + 1 * sx, oy + 2 * sy, 1, 1);
}

/**
 * Lacquer panel: Ink 1 at 85%, 1 px Gold 1 border, Gold 2 corner ornaments,
 * inner 1 px Moon 0. Returns the content rect.
 */
export function panel(ctx, x, y, w, h, { title = null, alpha = 0.85 } = {}) {
  x = Math.round(x);
  y = Math.round(y);
  w = Math.round(w);
  h = Math.round(h);
  rect(ctx, x, y, w, h, 'ink1', alpha);
  hairline(ctx, x, y, w, h, 'gold1');
  hairline(ctx, x + 2, y + 2, w - 4, h - 4, 'moon0');
  cornerOrnament(ctx, x + 3, y + 3, 'tl');
  cornerOrnament(ctx, x + w - 4, y + 3, 'tr');
  cornerOrnament(ctx, x + 3, y + h - 4, 'bl');
  cornerOrnament(ctx, x + w - 4, y + h - 4, 'br');
  if (title) {
    const tw = textWidth(title) + 10;
    rect(ctx, x + 8, y - 4, tw, 9, 'ink1');
    hairline(ctx, x + 8, y - 4, tw, 9, 'gold1');
    drawText(ctx, title, x + 13, y - 3, { color: 'gold2' });
  }
  return { x: x + 6, y: y + 6, w: w - 12, h: h - 12 };
}

// Sakura HP. Each point is one blossom; lost blossoms are hollow and fall.
const BLOSSOM = [
  '..a.a..',
  '.aAAAa.',
  'aAABAAa',
  'aAABAAa',
  '.aAAAa.',
  '..a.a..',
];

export function sakuraHp(ctx, x, y, hp, max, { drop = 0 } = {}) {
  const filled = color('sak2');
  const mid = color('sak1');
  const dark = color('sak0');
  const empty = color('ink2');
  const gap = 9;
  for (let i = 0; i < max; i++) {
    const alive = i < hp;
    const ox = Math.round(x + i * gap);
    const oy = Math.round(y + (alive ? 0 : Math.min(6, drop + i)));
    for (let r = 0; r < BLOSSOM.length; r++) {
      for (let c = 0; c < BLOSSOM[r].length; c++) {
        const ch = BLOSSOM[r][c];
        if (ch === '.') continue;
        let fill;
        if (!alive) fill = empty;
        else if (ch === 'B') fill = filled;
        else if (ch === 'A') fill = mid;
        else fill = dark;
        ctx.fillStyle = fill;
        ctx.fillRect(ox + c, oy + r, 1, 1);
      }
    }
  }
}

/** Crescent Luster gauge, filled tip to tip (top tip to bottom tip). */
export function lusterCrescent(ctx, cx, cy, r, value, max) {
  const t = Math.max(0, Math.min(1, value / max));
  const ox = 5;
  const oy = -4;
  const ir = r - 4;
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      const dOut = x * x + y * y <= r * r;
      const dx = x - ox;
      const dy = y - oy;
      const dIn = dx * dx + dy * dy <= ir * ir;
      if (!dOut || dIn) continue;
      const u = (y + r) / (2 * r);
      const on = u <= t;
      if (!on && u - t > 0.12) continue;
      if (!on && u - t > 0.04 && ((x + y) & 1)) continue;
      ctx.fillStyle = color(on ? (u > t - 0.1 ? 'gold2' : 'moon2') : 'ink2');
      ctx.fillRect(cx + x, cy + y, 1, 1);
    }
  }
  // Tip glints.
  ctx.fillStyle = color('moon3');
  ctx.fillRect(cx - 1, cy - r, 1, 1);
  ctx.fillRect(cx + 3, cy + r - 1, 1, 1);
}

const SLIP_GLYPHS = {
  blossom: ['.a.a.', 'aAAAa', '.aAa.', 'aAAAa', '.a.a.'],
  chain: ['AA.AA', '.A.A.', 'AA.AA', '.A.A.', 'AA.AA'],
  bell: ['.AAA.', 'A...A', 'A...A', '.AAA.', '..A..'],
};

/** Three paper talisman slips, bottom-right. */
export function talismanSlots(ctx, x, y, slots = [], { selected = 0 } = {}) {
  const w = 12;
  const h = 18;
  const gap = 4;
  for (let i = 0; i < 3; i++) {
    const sx = Math.round(x + i * (w + gap));
    const sy = Math.round(y);
    const filled = Boolean(slots[i]);
    if (selected === i) {
      rect(ctx, sx - 2, sy - 2, w + 4, h + 4, 'verm1', 0.9);
      hairline(ctx, sx - 2, sy - 2, w + 4, h + 4, 'gold2');
    }
    rect(ctx, sx, sy, w, h, filled ? 'moon3' : 'ink1', filled ? 0.95 : 0.9);
    hairline(ctx, sx, sy, w, h, filled ? 'gold1' : 'plum0');
    if (filled) {
      const glyph = SLIP_GLYPHS[slots[i]] ?? SLIP_GLYPHS.blossom;
      for (let r = 0; r < glyph.length; r++) {
        for (let c = 0; c < glyph[r].length; c++) {
          if (glyph[r][c] === '.') continue;
          ctx.fillStyle = color(r === 0 ? 'verm1' : 'ink1');
          ctx.fillRect(sx + 3 + c, sy + 4 + r, 1, 1);
        }
      }
      ctx.fillStyle = color('verm1');
      ctx.fillRect(sx + 3, sy + h - 4, w - 6, 1);
    }
  }
}

const RANK_COLOR = { D: 'moon2', C: 'moon2', B: 'moon3', A: 'moon3', S: 'gold3' };

/** Combo rank stamp: a rough vermilion seal with the letter cut out. */
export function rankStamp(ctx, x, y, rank, { scale = 1 } = {}) {
  const s = 16 * scale;
  x = Math.round(x);
  y = Math.round(y);
  rect(ctx, x, y, s, s, 'verm1', 0.92);
  hairline(ctx, x, y, s, s, 'verm0');
  // Rough seal edges.
  ctx.fillStyle = color('ink0');
  ctx.fillRect(x + 2, y, 1, 1);
  ctx.fillRect(x + s - 4, y + s - 1, 2, 1);
  ctx.fillRect(x, y + 5, 1, 1);
  ctx.fillRect(x + s - 1, y + 9, 1, 2);
  drawText(ctx, rank, x + Math.floor(s / 2) - Math.floor(textWidth(rank, { scale }) / 2), y + Math.floor((s - 7 * scale) / 2), {
    color: RANK_COLOR[rank] ?? 'moon3', scale,
  });
}

/** Combo counter beside the rank stamp. */
export function comboCounter(ctx, x, y, combo, rank) {
  rankStamp(ctx, x, y, rank, { scale: 2 });
  drawText(ctx, `${combo}`, x + 38, y + 5, { color: 'moon3', scale: 2 });
  drawText(ctx, 'HITS', x + 39, y + 22, { color: 'moon1' });
}

/** Dialogue box with a moon-round portrait and a name tab. */
export function dialogueBox(ctx, x, y, w, h, { name = 'HINA', text = '', portrait = 0, showArrow = true } = {}) {
  panel(ctx, x, y, w, h);
  // Portrait frame.
  const px = x + 8;
  const py = y + 10;
  rect(ctx, px - 4, py - 4, 56, 56, 'ink0');
  ctx.save();
  ctx.beginPath();
  ctx.arc(px + 24, py + 24, 26, 0, Math.PI * 2);
  ctx.clip();
  rect(ctx, px - 2, py - 2, 52, 52, 'ink2');
  drawSprite(ctx, HINA_PORTRAIT, portrait, px + 24, py + 24);
  ctx.restore();
  // Moon-round frame.
  ctx.fillStyle = color('gold1');
  for (let a = 0; a < 360; a += 2) {
    const r = (a * Math.PI) / 180;
    ctx.fillRect(Math.round(px + 24 + Math.cos(r) * 26), Math.round(py + 24 + Math.sin(r) * 26), 1, 1);
  }
  ctx.fillStyle = color('moon1');
  for (let a = 0; a < 360; a += 6) {
    const r = (a * Math.PI) / 180;
    ctx.fillRect(Math.round(px + 24 + Math.cos(r) * 27), Math.round(py + 24 + Math.sin(r) * 27), 1, 1);
  }
  // Name tab.
  const nw = textWidth(name) + 10;
  rect(ctx, x + 74, y - 5, nw, 11, 'verm1');
  hairline(ctx, x + 74, y - 5, nw, 11, 'gold2');
  drawText(ctx, name, x + 79, y - 4, { color: 'moon3' });
  // Text.
  const maxW = w - 96;
  const lines = wrapText(text, maxW);
  lines.forEach((line, i) => drawText(ctx, line, x + 74, y + 16 + i * 11, { color: 'moon3' }));
  if (showArrow) {
    ctx.fillStyle = color('gold2');
    ctx.fillRect(x + w - 12, y + h - 10, 1, 1);
    ctx.fillRect(x + w - 11, y + h - 11, 3, 1);
    ctx.fillRect(x + w - 10, y + h - 10, 1, 1);
  }
}

/** Vermilion seal menu cursor. */
export function cursorSeal(ctx, x, y, { frame = 0 } = {}) {
  const pulse = frame % 2;
  rect(ctx, x, y, 9, 9, 'verm1');
  hairline(ctx, x, y, 9, 9, 'verm0');
  ctx.fillStyle = color('moon3');
  ctx.fillRect(x + 2, y + 2, 5, 1);
  ctx.fillRect(x + 2, y + 6, 5, 1);
  ctx.fillRect(x + 4, y + 3, 1, 3);
  if (pulse) {
    ctx.fillStyle = color('gold2');
    ctx.fillRect(x + 9, y + 4, 2, 1);
  }
}

/** Vertical menu list with the seal cursor. No boxes around rows. */
export function menuList(ctx, x, y, items, { selected = 0, frame = 0, gap = 14 } = {}) {
  items.forEach((item, i) => {
    const label = typeof item === 'string' ? item : item.label;
    const dim = typeof item === 'object' && item.disabled;
    if (i === selected) cursorSeal(ctx, x - 15, y + i * gap - 1, { frame });
    drawText(ctx, label, x, y + i * gap, {
      color: dim ? 'moon0' : i === selected ? 'moon3' : 'moon1',
    });
  });
}

function brushUnderline(ctx, x, y, w, fill) {
  ctx.fillStyle = color(fill);
  ctx.fillRect(x, y, w, 1);
  ctx.fillRect(x + 1, y + 1, w - 3, 1);
  ctx.fillRect(x + 3, y + 2, w - 7, 1);
}

/** Title-screen buttons: vertical list, vermilion seal cursor. */
export function titleButtons(ctx, x, y, items, { selected = 0, frame = 0, gap = 16 } = {}) {
  items.forEach((item, i) => {
    const label = typeof item === 'string' ? item : item.label;
    const on = i === selected;
    if (on) cursorSeal(ctx, x - 15, y + i * gap - 1, { frame });
    drawText(ctx, label, x, y + i * gap, { color: on ? 'moon3' : 'moon1' });
    if (on) brushUnderline(ctx, x, y + i * gap + 8, textWidth(label), 'verm1');
  });
}

/** Boss bar across the top of the arena. */
export function bossBar(ctx, x, y, w, value, max, { name = '', phase = 1, stagger = 0 } = {}) {
  rect(ctx, x - 2, y - 12, w + 4, 22, 'ink0', 0.8);
  hairline(ctx, x - 2, y - 12, w + 4, 22, 'gold1');
  drawText(ctx, name, x, y - 9, { color: 'moon2' });
  drawText(ctx, `${phase}`, x + w - 6, y - 9, { color: 'gold2' });
  rect(ctx, x, y + 2, w, 6, 'ink2');
  const t = Math.max(0, Math.min(1, value / max));
  const fillW = Math.round(w * t);
  rect(ctx, x, y + 2, fillW, 6, 'verm1');
  rect(ctx, x, y + 2, fillW, 2, 'verm2');
  rect(ctx, x, y + 6, fillW, 1, 'verm0');
  // Notches every 10%.
  ctx.fillStyle = color('ink0');
  for (let i = 1; i < 10; i++) ctx.fillRect(x + Math.round((w * i) / 10), y + 2, 1, 6);
  hairline(ctx, x, y + 2, w, 6, 'gold1');
  if (stagger > 0) {
    const sw = Math.round(w * Math.min(1, stagger));
    rect(ctx, x, y + 9, sw, 2, 'gold2');
  }
}

/** Moon-round portrait frame around a 48x48 portrait. */
export function portraitFrame(ctx, x, y, portrait = 0) {
  const cx = x + 24;
  const cy = y + 24;
  rect(ctx, x - 5, y - 5, 58, 58, 'ink1', 0.9);
  ctx.fillStyle = color('gold1');
  for (let a = 0; a < 360; a += 2) {
    const r = (a * Math.PI) / 180;
    ctx.fillRect(Math.round(cx + Math.cos(r) * 29), Math.round(cy + Math.sin(r) * 29), 1, 1);
  }
  drawSprite(ctx, HINA_PORTRAIT, portrait, cx, cy);
  // Moon rim, upper-left only.
  ctx.fillStyle = color('moon2');
  for (let a = 150; a < 260; a += 3) {
    const r = (a * Math.PI) / 180;
    ctx.fillRect(Math.round(cx + Math.cos(r) * 30), Math.round(cy + Math.sin(r) * 30), 1, 1);
  }
}

/** WCAG contrast ratio, used by the art lab on the dark panel. */
export function contrastRatio(a, b) {
  const la = luminance(hexToRgb(color(a)) ? color(a) : '#000');
  const lb = luminance(hexToRgb(color(b)) ? color(b) : '#000');
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

// ---------------------------------------------------------------------------
// 3.0 kit: keycaps, skill glyphs, rank pips, reward cards, menu tablet.
//
// WS-13 owns the reward draft and the Shrine menu. These are the pieces they
// draw with; all of them are ink-and-lacquer, square, integer-pixel.
// ---------------------------------------------------------------------------

const GLYPHS = {
  petal: ['..A..', '.AAA.', 'AABAA', '.AAA.', '..A..'],
  chain: ['A...A', '.A.A.', '..A..', '.A.A.', 'A...A'],
  bell: ['..A..', '.AAA.', 'A...A', 'A...A', '.AAA.'],
  mirror: ['..A..', '.A.A.', 'A...A', '.A.A.', '..A..'],
  ink: ['A....', '.AA..', '..AAA', '.AA..', 'A....'],
  fox: ['A...A', '.A.A.', '..A..', '.A.A.', 'A...A'],
  blade: ['....A', '...A.', '..A..', '.A...', 'A....'],
};

export function drawGlyph(ctx, mark, x, y, fill, scale = 1) {
  const rows = GLYPHS[mark] || GLYPHS.petal;
  ctx.fillStyle = color(fill);
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < rows[r].length; c++) {
      if (rows[r][c] === '.') continue;
      ctx.fillRect(x + c * scale, y + r * scale, scale, scale);
    }
  }
}

/** A keycap: ink plate, gold hairline, one letter. */
export function keycap(ctx, x, y, label, { active = false, scale = 1 } = {}) {
  const w = Math.max(7, textWidth(label) + 4) * scale;
  const h = 9 * scale;
  rect(ctx, x, y, w, h, active ? 'verm1' : 'ink0', 0.95);
  hairline(ctx, x, y, w, h, active ? 'gold3' : 'gold1');
  drawText(ctx, label, x + 2 * scale, y + 1 * scale, { color: active ? 'moon3' : 'moon1', scale });
}

/** Rank pips: filled dots for the skill's current rank, hollow for the rest. */
export function rankPips(ctx, x, y, rank = 1, max = 3) {
  for (let i = 0; i < max; i++) {
    const filled = i < rank;
    ctx.fillStyle = color(filled ? 'gold2' : 'ink2');
    ctx.fillRect(x + i * 5, y, 3, 3);
    if (filled) {
      ctx.fillStyle = color('gold3');
      ctx.fillRect(x + i * 5, y, 1, 1);
    }
  }
}

/** Tag sigil: a 7x7 seal with the tag's glyph. */
export function tagSigil(ctx, x, y, tag, { active = true } = {}) {
  const marks = { petal: 'petal', ink: 'ink', mirror: 'mirror', bell: 'bell' };
  rect(ctx, x, y, 9, 9, active ? 'verm1' : 'ink2', 0.95);
  hairline(ctx, x, y, 9, 9, active ? 'verm2' : 'plum0');
  drawGlyph(ctx, marks[tag] || 'petal', x + 2, y + 2, active ? 'moon3' : 'moon0', 1);
}

/**
 * Reward skill card, 104x132. card = { name, desc, tag, rank, mark, keycap }.
 * Selected cards get a vermilion frame and a lifted 2 px shadow; the ink stays.
 */
export function skillCard(ctx, x, y, card = {}, { selected = false, frame = 0 } = {}) {
  const w = 104;
  const h = 132;
  const lift = selected ? 2 : 0;
  const px = Math.round(x);
  const py = Math.round(y) - lift;
  // Shadow.
  rect(ctx, px + 2, py + 3, w, h, 'ink0', 0.55);
  // Lacquer body.
  rect(ctx, px, py, w, h, 'ink1', 0.96);
  hairline(ctx, px, py, w, h, selected ? 'verm2' : 'gold1');
  hairline(ctx, px + 2, py + 2, w - 4, h - 4, selected ? 'verm0' : 'plum0');
  cornerOrnament(ctx, px + 4, py + 4, 'tl');
  cornerOrnament(ctx, px + w - 5, py + 4, 'tr');
  cornerOrnament(ctx, px + 4, py + h - 5, 'bl');
  cornerOrnament(ctx, px + w - 5, py + h - 5, 'br');
  // Icon well: 28x28, moon-round, the glyph at 3x.
  const ix = px + 8;
  const iy = py + 8;
  rect(ctx, ix, iy, 28, 28, 'ink0', 0.9);
  hairline(ctx, ix, iy, 28, 28, 'moon0');
  ctx.fillStyle = color('ink2');
  for (let a = 0; a < 360; a += 4) {
    const rr = (a * Math.PI) / 180;
    ctx.fillRect(Math.round(ix + 14 + Math.cos(rr) * 12), Math.round(iy + 14 + Math.sin(rr) * 12), 1, 1);
  }
  drawGlyph(ctx, card.mark || 'petal', ix + 7, iy + 7, selected ? 'gold3' : 'moon2', 3);
  // Tag + rank.
  tagSigil(ctx, px + w - 17, py + 8, card.tag || 'petal', { active: true });
  rankPips(ctx, px + w - 20, py + 21, card.rank || 1, 3);
  // Name.
  drawText(ctx, String(card.name || 'SKILL').toUpperCase(), px + 8, py + 43, { color: 'moon3', scale: 1 });
  // One-line effect, wrapped to the card, max two short lines.
  const lines = wrapText(String(card.desc || ''), w - 16);
  for (let i = 0; i < Math.min(3, lines.length); i++) {
    drawText(ctx, lines[i], px + 8, py + 55 + i * 9, { color: 'moon1' });
  }
  // Footer: a hairline, the select keycap.
  hairline(ctx, px + 8, py + h - 22, w - 16, 1, 'plum0');
  if (card.keycap) keycap(ctx, px + 8, py + h - 16, String(card.keycap), { active: selected });
  if (selected) {
    const blink = Math.floor(frame / 3) % 2;
    drawText(ctx, 'TAKE', px + w - 8, py + h - 14, { color: blink ? 'gold2' : 'gold1', align: 'right' });
  }
}

/** Face-down card for the deck behind the draft. */
export function cardBack(ctx, x, y) {
  rect(ctx, x, y, 104, 132, 'ink0', 0.92);
  hairline(ctx, x, y, 104, 132, 'plum0');
  ctx.fillStyle = color('ink2');
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 5; j++) {
      if ((i + j) & 1) continue;
      ctx.fillRect(x + 12 + i * 20, y + 14 + j * 20, 16, 16);
    }
  }
  drawGlyph(ctx, 'mirror', x + 46, y + 58, 'plum0', 2);
}

/** One tabbed lacquer tablet for the Shrine / pause menus. */
export function menuTablet(ctx, x, y, w, h, { title = '', tabs = null, activeTab = 0 } = {}) {
  rect(ctx, x + 3, y + 4, w, h, 'ink0', 0.5);
  rect(ctx, x, y, w, h, 'ink1', 0.95);
  hairline(ctx, x, y, w, h, 'gold1');
  hairline(ctx, x + 2, y + 2, w - 4, h - 4, 'plum0');
  cornerOrnament(ctx, x + 4, y + 4, 'tl');
  cornerOrnament(ctx, x + w - 5, y + 4, 'tr');
  cornerOrnament(ctx, x + 4, y + h - 5, 'bl');
  cornerOrnament(ctx, x + w - 5, y + h - 5, 'br');
  if (title) {
    drawText(ctx, title.toUpperCase(), x + 12, y + 10, { color: 'gold2', scale: 2 });
    hairline(ctx, x + 12, y + 27, w - 24, 1, 'gold0');
  }
  if (tabs) {
    let tx = x + 12;
    for (let i = 0; i < tabs.length; i++) {
      const label = String(tabs[i]).toUpperCase();
      const tw = textWidth(label) + 12;
      const active = i === activeTab;
      rect(ctx, tx, y + 32, tw, 12, active ? 'verm1' : 'ink2', active ? 0.95 : 0.7);
      hairline(ctx, tx, y + 32, tw, 12, active ? 'gold2' : 'plum0');
      drawText(ctx, label, tx + 6, y + 35, { color: active ? 'moon3' : 'moon1' });
      tx += tw + 4;
    }
  }
  return { x: x + 12, y: y + (tabs ? 50 : 36), w: w - 24, h: h - (tabs ? 62 : 48) };
}

/** Footer hint row for a menu tablet: keycaps + three-word labels, one row. */
export function footerHints(ctx, x, y, hints = []) {
  let px = x;
  for (const [key, label] of hints) {
    keycap(ctx, px, y, key);
    drawText(ctx, label, px + 12, y + 1, { color: 'moon0' });
    px += 12 + textWidth(label) + 12;
  }
}
