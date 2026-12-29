// Shared pixel-UI kit: panels, pips, keycaps, simple glyphs.
import { PAL, drawText, drawDisplay, textWidth, displayWidth, TAU } from '../core.js';

export const UI = {
  ink: '#070a14', night1: '#0d1626', night2: '#15233b', night3: '#1f3352',
  steel0: '#2c4a6b', steel1: '#6992b0', steel2: '#7ba3bf', steel3: '#b4d3e6', steel4: '#e9f5fc',
  gold: '#f6c453', goldHi: '#ffe9a8', verm: '#e84a3c', vermHi: '#ff8f66',
  petal: '#f5b0c3', petalHi: '#ffe3ea', jade: '#7fe0b8', paper: '#fff8ec', violet: '#7d5cff',
  crimson: '#d63a3f',
};

export function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
  const g = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
  const bl = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
  return `rgb(${r},${g},${bl})`;
}

export function panel(ctx, x, y, w, h, opts = {}) {
  const { fill = 'rgba(9,14,28,0.94)', border = 'rgba(246,196,83,0.78)', accent = null, corner = true, shadow = true, inner = 'rgba(180,211,230,0.10)', radius = 0 } = opts;
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  ctx.save();
  if (shadow) { ctx.fillStyle = 'rgba(0,0,0,0.42)'; ctx.fillRect(x + 3, y + 4, w, h); }
  ctx.fillStyle = fill; ctx.fillRect(x, y, w, h);
  if (inner) {
    ctx.fillStyle = inner; ctx.fillRect(x + 1, y + 1, w - 2, 1); ctx.fillRect(x + 1, y + 3, w - 2, 8);
    ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.fillRect(x + 1, y + 12, w - 2, h - 13);
  }
  ctx.fillStyle = border; ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + h - 1, w, 1); ctx.fillRect(x, y, 1, h); ctx.fillRect(x + w - 1, y, 1, h);
  if (corner) {
    const c = accent || UI.gold;
    for (const [cx, cy, sx, sy] of [[x - 1, y - 1, 1, 1], [x + w, y - 1, -1, 1], [x - 1, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
      ctx.fillStyle = c;
      ctx.fillRect(Math.min(cx, cx + sx * 7), cy - (sy < 0 ? 0 : 0), 8, 2);
      ctx.fillRect(cx - (sx < 0 ? 0 : 0), Math.min(cy, cy + sy * 7), 2, 8);
    }
  }
  ctx.restore();
}

export function bar(ctx, x, y, w, h, frac, col, opts = {}) {
  const { bg = 'rgba(6,10,22,0.9)', edge = 'rgba(180,211,230,0.35)', flip = false, glow = false } = opts;
  x = Math.round(x); y = Math.round(y);
  ctx.fillStyle = bg; ctx.fillRect(x, y, w, h);
  const fw = Math.round(clamp01(frac) * (w - 2));
  if (fw > 0) {
    ctx.fillStyle = col;
    ctx.fillRect(flip ? x + 1 + (w - 2 - fw) : x + 1, y + 1, fw, h - 2);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(flip ? x + 1 + (w - 2 - fw) : x + 1, y + 1, fw, 1);
    if (glow) { ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(flip ? x + 1 + (w - 2 - fw) : x + 1, y + h - 2, fw, 1); }
  }
  if (edge) { ctx.fillStyle = edge; ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + h - 1, w, 1); ctx.fillRect(x, y, 1, h); ctx.fillRect(x + w - 1, y, 1, h); }
}
function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

export function keycap(ctx, label, x, y, opts = {}) {
  const { size = 1, active = false, color = null } = opts;
  const w = textWidth(label, size) + 8, h = 7 * size + 6;
  ctx.fillStyle = 'rgba(4,8,18,0.9)'; ctx.fillRect(x, y + 2, w, h);
  ctx.fillStyle = active ? (color || UI.gold) : '#1a2740'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = active ? '#fff8ec' : 'rgba(180,211,230,0.45)';
  ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + h - 1, w, 1); ctx.fillRect(x, y, 1, h); ctx.fillRect(x + w - 1, y, 1, h);
  drawText(ctx, label, x + 4, y + 3, { size, color: active ? '#0b1020' : UI.steel4 });
  return w;
}

export function drawPetalPip(ctx, x, y, full, opts = {}) {
  const { size = 1, color = '#f5b0c3', dim = 'rgba(110,41,71,0.75)', hi = '#fff8ec' } = opts;
  // 7×7 petal/heart pip
  const rows = ['..###..', '.#####.', '#######', '#######', '.#####.', '..###..', '...#...'];
  for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) {
    if (rows[r][c] !== '#') continue;
    ctx.fillStyle = full ? color : dim;
    ctx.fillRect(x + c * size, y + r * size, size, size);
  }
  if (full) { ctx.fillStyle = hi; ctx.fillRect(x + 2 * size, y + 2 * size, 2 * size, 2 * size); }
}

export function drawGlyph(ctx, kind, cx, cy, s, col, time = 0) {
  // crisp 1-shape vector glyphs used on gates, hub stations and stats
  cx = Math.round(cx); cy = Math.round(cy);
  ctx.save();
  ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = Math.max(1, Math.round(s / 8));
  if (kind === 'art') { // blossom
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + i * TAU / 5 + time * 0.3;
      ctx.beginPath(); ctx.ellipse(cx + Math.cos(a) * s * 0.34, cy + Math.sin(a) * s * 0.34, s * 0.24, s * 0.16, a, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = '#fff8ec'; ctx.beginPath(); ctx.arc(cx, cy, s * 0.16, 0, TAU); ctx.fill();
  } else if (kind === 'heal') { // petal cross
    ctx.fillRect(cx - s * 0.12, cy - s * 0.5, s * 0.24, s);
    ctx.fillRect(cx - s * 0.5, cy - s * 0.12, s, s * 0.24);
  } else if (kind === 'shop') { // coin / bag
    ctx.beginPath(); ctx.arc(cx, cy + s * 0.08, s * 0.42, 0, TAU); ctx.fill();
    ctx.fillStyle = '#0b1020'; ctx.fillRect(cx - s * 0.12, cy - s * 0.14, s * 0.24, s * 0.44);
    ctx.fillStyle = col; ctx.fillRect(cx - s * 0.3, cy - s * 0.5, s * 0.2, s * 0.16); ctx.fillRect(cx + s * 0.1, cy - s * 0.5, s * 0.2, s * 0.16);
  } else if (kind === 'moon') { // crescent (even-odd cutout, no pixels erased on the main canvas)
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.5, 0, TAU);
    ctx.arc(cx + s * 0.22, cy - s * 0.12, s * 0.42, 0, TAU, true);
    ctx.fill('evenodd');
  } else if (kind === 'event') { // eye / diamond
    ctx.beginPath(); ctx.moveTo(cx, cy - s * 0.48); ctx.lineTo(cx + s * 0.5, cy); ctx.lineTo(cx, cy + s * 0.48); ctx.lineTo(cx - s * 0.5, cy); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#0b1020'; ctx.beginPath(); ctx.arc(cx, cy, s * 0.16, 0, TAU); ctx.fill();
  } else if (kind === 'spirit') { // flame
    ctx.beginPath(); ctx.moveTo(cx, cy - s * 0.52); ctx.quadraticCurveTo(cx + s * 0.46, cy - s * 0.02, cx + s * 0.25, cy + s * 0.44);
    ctx.quadraticCurveTo(cx, cy + s * 0.56, cx - s * 0.25, cy + s * 0.44); ctx.quadraticCurveTo(cx - s * 0.46, cy - s * 0.02, cx, cy - s * 0.52); ctx.fill();
    ctx.fillStyle = '#fff8ec'; ctx.beginPath(); ctx.arc(cx, cy + s * 0.14, s * 0.15, 0, TAU); ctx.fill();
  } else if (kind === 'coin') {
    ctx.beginPath(); ctx.arc(cx, cy, s * 0.46, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(11,16,32,0.75)'; ctx.beginPath(); ctx.arc(cx, cy, s * 0.26, 0, TAU); ctx.fill();
  } else if (kind === 'blade') {
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-Math.PI / 4);
    ctx.fillRect(-s * 0.07, -s * 0.52, s * 0.14, s * 0.8); ctx.fillRect(-s * 0.26, s * 0.24, s * 0.52, s * 0.1); ctx.restore();
  } else if (kind === 'clock') {
    ctx.beginPath(); ctx.arc(cx, cy, s * 0.46, 0, TAU); ctx.lineWidth = Math.max(2, s * 0.14); ctx.stroke();
    ctx.fillRect(cx - 1, cy - s * 0.3, 2, s * 0.34); ctx.fillRect(cx, cy - 1, s * 0.26, 2);
  } else if (kind === 'skull') {
    ctx.beginPath(); ctx.arc(cx, cy - s * 0.08, s * 0.4, 0, TAU); ctx.fill(); ctx.fillRect(cx - s * 0.24, cy + s * 0.1, s * 0.48, s * 0.32);
    ctx.fillStyle = '#0b1020'; ctx.fillRect(cx - s * 0.2, cy - s * 0.12, s * 0.14, s * 0.16); ctx.fillRect(cx + s * 0.06, cy - s * 0.12, s * 0.14, s * 0.16);
  }
  ctx.restore();
}

export function fadeRect(ctx, alpha, color = 'rgba(4,7,15,1)') {
  if (alpha <= 0) return;
  ctx.save(); ctx.globalAlpha = Math.min(1, alpha); ctx.fillStyle = color; ctx.fillRect(0, 0, 640, 360); ctx.restore();
}

// Wrapped description helper.
export function wrapText(ctx, str, maxW, size = 1) {
  const words = String(str).split(/\s+/).filter(Boolean);
  const lines = []; let cur = '';
  for (const w of words) {
    const test = cur ? cur + ' ' + w : w;
    if (textWidth(test, size) > maxW && cur) { lines.push(cur); cur = w; } else cur = test;
  }
  if (cur) lines.push(cur);
  return lines;
}

export { drawText, drawDisplay, textWidth, displayWidth, PAL };
