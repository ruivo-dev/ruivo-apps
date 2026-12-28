// KAGAMI presentation: draws the baked backdrops, actors, VFX, HUD, dialogue,
// draft cards, menus, title and ending. Pure drawing; reads game state only.

import {
  W, H, PAL, PAL_LIST, clamp, lerp, TAU, drawText, textWidth, wrapLines, rng32, drawDisplay, displayWidth,
} from './core.js';
import { getBackground, hasGeneratedBackground, Pen, FLOOR } from './art.js';
import { getSprites, getDissolve } from './sprites.js';
import { getVfx } from './vfx-art.js';
import { SKILLS, ENEMIES, BOSSES, REGIONS, TOTAL_STAGES, ENDING, stageInfo, STYLE_RANKS, MIRROR_UPGRADES, WEAPONS, SKILL_META, EVENTS } from './content.js';

let SP = null;
function sprites() { return SP || (SP = getSprites()); }
function paintBg(ctx, id) {
  const bg = getBackground(id);
  if (hasGeneratedBackground(id)) ctx.drawImage(bg, -48, -27);
  else ctx.drawImage(bg, 0, 0);
}

let kikuCache = null;
let generatedKiku = null;
export function registerKikuPortrait(img) {
  if (img && img.width > 0) { generatedKiku = img; kikuCache = null; }
}
function kikuPortrait() {
  if (kikuCache) return kikuCache;
  if (generatedKiku) {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingEnabled = false;
    g.drawImage(generatedKiku, 0, 0);
    kikuCache = c;
    return kikuCache;
  }
  const p = new Pen(64, 64);
  // Night sky disc with moon halo
  p.rect(0, 0, 64, 64, PAL.night1);
  p.ellipse(32, 30, 31, 31, PAL.night2);
  p.ellipse(32, 29, 26, 26, PAL.night3);
  p.ring(32, 29, 29, 29, 2, PAL.amber1);
  p.ellipse(32, 18, 11, 11, PAL.amber1);
  p.ellipse(33, 17, 8, 8, PAL.amber2);
  p.ellipse(35, 15, 5, 5, PAL.amber4);
  p.ellipse(37, 13, 2, 2, PAL.paper);
  // scattered petals / stars
  p.px(8, 12, PAL.petal3); p.px(10, 16, PAL.petal2); p.px(55, 22, PAL.petal3);
  p.px(50, 8, PAL.steel3); p.px(14, 40, PAL.steel3); p.px(58, 44, PAL.petal2);
  // Shoulders / haori
  p.poly([[2, 64], [10, 50], [24, 46], [32, 56], [40, 46], [54, 50], [62, 64]], PAL.ink1);
  p.poly([[4, 64], [12, 52], [24, 48], [31, 58], [33, 58], [34, 48], [46, 50], [56, 54], [60, 64]], PAL.verm1);
  p.poly([[6, 64], [13, 54], [22, 50], [20, 64]], PAL.verm2);
  p.poly([[58, 64], [51, 54], [42, 50], [44, 64]], PAL.verm2);
  p.poly([[26, 46], [32, 54], [38, 46], [36, 64], [28, 64]], PAL.paper);
  p.poly([[29, 52], [35, 52], [34, 64], [30, 64]], PAL.verm2);
  // Gold bell + cord
  p.line(30, 55, 32, 58, 1, PAL.ink1); p.line(34, 55, 32, 58, 1, PAL.ink1);
  p.ellipse(32, 59, 4, 4, PAL.ink1);
  p.ellipse(32, 59, 3, 3, PAL.amber3);
  p.rect(31, 57, 2, 2, PAL.amber4);
  p.rect(31, 61, 2, 1, PAL.ink1);
  // Ears (outline, white, pink inner)
  p.poly([[13, 29], [9, 5], [29, 19]], PAL.ink1);
  p.poly([[14, 26], [12, 9], [26, 19]], PAL.paper);
  p.poly([[16, 23], [15, 14], [22, 19]], PAL.petal2);
  p.poly([[51, 29], [55, 5], [35, 19]], PAL.ink1);
  p.poly([[50, 26], [52, 9], [38, 19]], PAL.paper);
  p.poly([[48, 23], [49, 14], [42, 19]], PAL.petal2);
  // Head mass
  p.ellipse(32, 35, 21, 17, PAL.ink1);
  p.ellipse(32, 35, 19, 15, PAL.paper);
  p.ellipse(39, 38, 12, 12, PAL.steel4);
  p.ellipse(11, 36, 4, 6, PAL.ink1); p.ellipse(53, 36, 4, 6, PAL.ink1);
  p.poly([[12, 34], [6, 39], [14, 41]], PAL.paper);
  p.poly([[52, 34], [58, 39], [50, 41]], PAL.paper);
  // Lower jaw / muzzle
  p.ellipse(32, 43, 11, 8, PAL.paper);
  p.ellipse(36, 45, 8, 6, PAL.steel4);
  p.ellipse(32, 42, 4, 3, PAL.steel4);
  // Vermilion brow mark
  p.poly([[32, 19], [35, 24], [32, 28], [29, 24]], PAL.verm3);
  p.poly([[32, 21], [33, 24], [32, 26], [31, 24]], PAL.verm4);
  p.line(35, 27, 45, 27, 1, PAL.verm3);
  p.line(29, 27, 19, 27, 1, PAL.verm3);
  // Eyes: teal almond with dark liner and slit pupil
  p.poly([[16, 33], [28, 35], [25, 40], [17, 38]], PAL.ink1);
  p.poly([[17, 34], [26, 36], [24, 38], [18, 37]], PAL.fox3);
  p.rect(21, 35, 2, 4, PAL.ink1); p.px(20, 35, PAL.fox4);
  p.poly([[48, 33], [36, 35], [39, 40], [47, 38]], PAL.ink1);
  p.poly([[47, 34], [38, 36], [40, 38], [46, 37]], PAL.fox3);
  p.rect(41, 35, 2, 4, PAL.ink1); p.px(43, 35, PAL.fox4);
  // Cheek markings
  p.rect(13, 41, 5, 2, PAL.verm3); p.rect(46, 41, 5, 2, PAL.verm3);
  p.rect(14, 44, 3, 1, PAL.verm2); p.rect(47, 44, 3, 1, PAL.verm2);
  // Nose + mouth
  p.ellipse(32, 42, 3, 2, PAL.ink1);
  p.rect(31, 41, 2, 1, PAL.steel4);
  p.rect(32, 44, 1, 3, PAL.ink1);
  p.line(32, 46, 27, 48, 1, PAL.ink1);
  p.line(32, 46, 37, 48, 1, PAL.ink1);
  // Whiskers
  p.px(18, 44, PAL.steel2); p.px(16, 46, PAL.steel2); p.px(46, 44, PAL.steel2); p.px(48, 46, PAL.steel2);
  kikuCache = p.canvas;
  return kikuCache;
}

let thiefCache = null;
let hinaCache = null;
function thiefPortrait() {
  if (thiefCache) return thiefCache;
  const p = new Pen(64, 64);
  p.rect(0, 0, 64, 64, PAL.night1);
  p.ellipse(32, 30, 31, 31, PAL.night2);
  p.ellipse(32, 28, 25, 25, PAL.night3);
  p.ring(32, 28, 28, 28, 2, PAL.steel2);
  // crescent glint
  p.ellipse(49, 14, 8, 8, PAL.steel3);
  p.ellipse(51, 12, 7, 7, PAL.night2);
  // shard crown
  p.poly([[8, 30], [2, 8], [18, 22]], PAL.steel1);
  p.poly([[14, 24], [10, 12], [20, 21]], PAL.steel4);
  p.poly([[56, 30], [62, 8], [46, 22]], PAL.steel1);
  p.poly([[50, 24], [54, 12], [44, 21]], PAL.steel4);
  p.poly([[24, 18], [28, 2], [34, 17]], PAL.steel1);
  p.poly([[28, 16], [30, 7], [33, 16]], PAL.petal3);
  // cloak / shoulders
  p.poly([[2, 64], [8, 47], [22, 42], [32, 51], [42, 42], [56, 47], [62, 64]], PAL.ink1);
  p.poly([[5, 64], [12, 50], [23, 45], [31, 53], [33, 53], [35, 45], [47, 49], [57, 55], [60, 64]], PAL.night3);
  p.poly([[20, 46], [27, 39], [32, 52], [24, 64], [12, 64]], PAL.steel0);
  p.poly([[44, 46], [37, 39], [32, 52], [40, 64], [52, 64]], PAL.steel0);
  p.rect(30, 53, 4, 11, PAL.verm2);
  p.rect(31, 55, 2, 2, PAL.amber3);
  // hood mass
  p.ellipse(32, 32, 20, 21, PAL.ink1);
  p.poly([[11, 32], [15, 15], [32, 8], [49, 15], [53, 32], [46, 44], [18, 44]], PAL.night2);
  p.poly([[16, 31], [20, 17], [32, 12], [44, 17], [48, 31], [42, 38], [22, 38]], PAL.night3);
  // porcelain mask
  p.ellipse(32, 33, 14, 15, PAL.ink1);
  p.ellipse(32, 32, 12, 13, PAL.paper);
  p.ellipse(37, 35, 8, 10, PAL.steel4);
  p.poly([[32, 45], [27, 40], [32, 38], [37, 40]], PAL.steel4);
  // mask cracks
  p.line(26, 21, 29, 28, 1, PAL.steel2); p.line(29, 28, 26, 32, 1, PAL.steel2);
  p.line(40, 22, 38, 29, 1, PAL.steel2);
  // slanted eyes
  p.poly([[18, 31], [29, 33], [27, 38], [20, 36]], PAL.ink1);
  p.poly([[46, 31], [35, 33], [37, 38], [44, 36]], PAL.ink1);
  p.poly([[20, 32], [27, 34], [26, 36], [21, 35]], PAL.fox3);
  p.poly([[44, 32], [37, 34], [38, 36], [43, 35]], PAL.fox3);
  p.rect(23, 34, 2, 3, PAL.ink1); p.rect(40, 34, 2, 3, PAL.ink1);
  p.px(22, 33, PAL.paper); p.px(41, 33, PAL.paper);
  // brow / mask mark + lips
  p.rect(31, 19, 2, 5, PAL.verm3);
  p.rect(25, 22, 5, 1, PAL.verm3); p.rect(34, 22, 5, 1, PAL.verm3);
  p.rect(29, 41, 6, 1, PAL.ink1); p.rect(31, 42, 2, 1, PAL.verm3);
  // blade glints in corners
  p.line(6, 54, 12, 48, 2, PAL.steel4); p.line(52, 48, 58, 54, 2, PAL.steel4);
  thiefCache = p.canvas;
  return thiefCache;
}
function hinaPortrait() {
  if (hinaCache) return hinaCache;
  const p = new Pen(64, 64);
  p.rect(0, 0, 64, 64, PAL.night1);
  p.ellipse(32, 30, 31, 31, PAL.night2);
  p.ellipse(32, 28, 25, 25, PAL.night3);
  p.ring(32, 28, 28, 28, 2, PAL.amber1);
  // moon and petals
  p.ellipse(49, 14, 8, 8, PAL.amber1);
  p.ellipse(50, 15, 6, 6, PAL.amber2);
  p.ellipse(52, 13, 3, 3, PAL.paper);
  p.px(10, 12, PAL.petal3); p.px(8, 18, PAL.petal2); p.px(55, 28, PAL.petal3);
  // haori shoulders
  p.poly([[2, 64], [9, 48], [23, 43], [32, 52], [41, 43], [55, 48], [62, 64]], PAL.ink1);
  p.poly([[5, 64], [12, 51], [24, 46], [31, 54], [33, 54], [35, 46], [47, 50], [57, 56], [60, 64]], PAL.verm1);
  p.poly([[8, 64], [15, 54], [24, 49], [22, 64]], PAL.verm2);
  p.poly([[56, 64], [49, 54], [40, 49], [42, 64]], PAL.verm2);
  p.poly([[24, 45], [32, 54], [40, 45], [37, 64], [27, 64]], PAL.paper);
  p.poly([[29, 52], [35, 52], [34, 64], [30, 64]], PAL.verm2);
  p.rect(30, 58, 4, 3, PAL.amber3);
  // back hair
  p.poly([[10, 62], [8, 26], [15, 11], [32, 5], [49, 11], [56, 26], [54, 62], [44, 62], [43, 34], [21, 34], [20, 62]], PAL.ink1);
  p.poly([[13, 58], [11, 27], [17, 14], [32, 9], [47, 14], [53, 27], [51, 58], [45, 58], [45, 30], [19, 30], [19, 58]], PAL.steel3);
  p.poly([[16, 46], [14, 26], [20, 15], [26, 17], [22, 28], [22, 48]], PAL.steel4);
  p.poly([[48, 48], [50, 26], [44, 15], [38, 17], [42, 28], [42, 48]], PAL.steel2);
  // face
  p.ellipse(32, 34, 13, 14, PAL.ink1);
  p.ellipse(32, 34, 11, 12, PAL.paper);
  p.ellipse(37, 37, 7, 9, PAL.steel4);
  p.poly([[21, 31], [25, 22], [32, 19], [39, 22], [43, 31], [40, 27], [32, 23], [24, 27]], PAL.steel3);
  // fringe
  p.poly([[19, 27], [24, 18], [31, 16], [29, 25], [25, 29]], PAL.steel4);
  p.poly([[33, 16], [40, 19], [45, 27], [39, 29], [35, 24]], PAL.steel3);
  p.poly([[29, 25], [33, 25], [32, 31], [30, 30]], PAL.steel4);
  // eyes (amber-gold, steady)
  p.poly([[21, 33], [29, 34], [27, 39], [22, 38]], PAL.ink1);
  p.poly([[43, 33], [35, 34], [37, 39], [42, 38]], PAL.ink1);
  p.poly([[23, 34], [28, 35], [27, 37], [23, 37]], PAL.amber3);
  p.poly([[41, 34], [36, 35], [37, 37], [41, 37]], PAL.amber3);
  p.rect(24, 35, 2, 3, PAL.ink1); p.rect(38, 35, 2, 3, PAL.ink1);
  p.px(23, 34, PAL.paper); p.px(40, 34, PAL.paper);
  p.rect(20, 33, 1, 3, PAL.ink1); p.rect(43, 33, 1, 3, PAL.ink1);
  // nose + mouth + blush
  p.rect(32, 39, 1, 3, PAL.steel2);
  p.rect(30, 43, 4, 1, PAL.verm3); p.px(34, 44, PAL.verm2);
  p.px(23, 41, PAL.petal2); p.px(41, 41, PAL.petal2);
  // red ribbon + gold bell pin
  p.poly([[11, 20], [4, 13], [8, 25]], PAL.verm2);
  p.poly([[11, 20], [18, 12], [16, 24]], PAL.verm3);
  p.ellipse(12, 21, 3, 3, PAL.amber3);
  p.px(11, 20, PAL.paper);
  hinaCache = p.canvas;
  return hinaCache;
}

// ---------------------------------------------------------------------------
// Small drawing utilities
// ---------------------------------------------------------------------------

function panel(ctx, x, y, w, h, opts = {}) {
  const { fill = 'rgba(11,19,34,0.94)', border = PAL.amber2, inner = PAL.steel0, accent = PAL.amber3 } = opts;
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = border;
  ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + h - 1, w, 1);
  ctx.fillRect(x, y, 1, h); ctx.fillRect(x + w - 1, y, 1, h);
  ctx.fillStyle = inner;
  ctx.fillRect(x + 2, y + 2, w - 4, 1); ctx.fillRect(x + 2, y + h - 3, w - 4, 1);
  ctx.fillStyle = accent;
  ctx.fillRect(x + 2, y + 2, 3, 3); ctx.fillRect(x + w - 5, y + 2, 3, 3);
  ctx.fillRect(x + 2, y + h - 5, 3, 3); ctx.fillRect(x + w - 5, y + h - 5, 3, 3);
}

// One-time high-quality down-bake for the actor scale ladder. Drawing the
// 224x144 source sheets at 0.62/0.72/0.84 with nearest-neighbour scales would
// drop/duplicate pixel rows every frame; instead each frame is resampled once
// with smoothing to its final size and then drawn 1:1 (flip is a whole-pixel
// mirror), so the silhouette stays stable.
let scaledCache = new WeakMap();
const palRGB = PAL_LIST.map((hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]);
const nearestPal = new Map();
function crispPalette(r, g, b) {
  const key = (r << 16) | (g << 8) | b;
  let hit = nearestPal.get(key);
  if (hit) return hit;
  let best = 0, bd = 1e9;
  for (let i = 0; i < palRGB.length; i++) {
    const p = palRGB[i];
    const dr = r - p[0], dg = g - p[1], db = b - p[2];
    const d = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
    if (d < bd) { bd = d; best = i; }
  }
  hit = palRGB[best];
  nearestPal.set(key, hit);
  return hit;
}
function scaledEntry(canvas, ax, ay, scale) {
  let byScale = scaledCache.get(canvas);
  if (!byScale) { byScale = new Map(); scaledCache.set(canvas, byScale); }
  const key = `${ax}|${ay}|${Math.round(scale * 1000)}`;
  let e = byScale.get(key);
  if (!e) {
    const srcW = canvas.width, srcH = canvas.height;
    const sw = Math.max(1, Math.round(srcW * scale));
    const sh = Math.max(1, Math.round(srcH * scale));
    const cv = document.createElement('canvas'); cv.width = sw; cv.height = sh;
    const g = cv.getContext('2d', { willReadFrequently: true });
    try {
      const sg = canvas.getContext('2d', { willReadFrequently: true });
      const src = sg.getImageData(0, 0, srcW, srcH).data;
      const out = g.createImageData(sw, sh);
      const od = out.data;
      // Area-coverage downsample: each destination pixel averages the source
      // rect it covers, then snaps to the 56-colour palette with a hard alpha
      // edge. No smoothing pass, no per-channel quantisation fringes.
      for (let y = 0; y < sh; y++) {
        const sy0 = y * srcH / sh, sy1 = (y + 1) * srcH / sh;
        for (let x = 0; x < sw; x++) {
          const sx0 = x * srcW / sw, sx1 = (x + 1) * srcW / sw;
          let r = 0, gg = 0, b = 0, a = 0, cov = 0;
          for (let sy = Math.floor(sy0); sy < Math.ceil(sy1); sy++) {
            if (sy < 0 || sy >= srcH) continue;
            const wy = Math.min(sy + 1, sy1) - Math.max(sy, sy0);
            if (wy <= 0) continue;
            for (let sx = Math.floor(sx0); sx < Math.ceil(sx1); sx++) {
              if (sx < 0 || sx >= srcW) continue;
              const wx = Math.min(sx + 1, sx1) - Math.max(sx, sx0);
              if (wx <= 0) continue;
              const area = wx * wy;
              const i = (sy * srcW + sx) * 4;
              const sa = src[i + 3] / 255;
              if (sa <= 0.02) continue;
              const w = area * sa;
              r += src[i] * w; gg += src[i + 1] * w; b += src[i + 2] * w; a += w; cov += area * sa;
            }
          }
          const o = (y * sw + x) * 4;
          if (cov / ((sx1 - sx0) * (sy1 - sy0)) < 0.42) { od[o + 3] = 0; continue; }
          const inv = 1 / Math.max(1e-6, a);
          const col = crispPalette(Math.round(r * inv), Math.round(gg * inv), Math.round(b * inv));
          od[o] = col[0]; od[o + 1] = col[1]; od[o + 2] = col[2]; od[o + 3] = 255;
        }
      }
      g.putImageData(out, 0, 0);
    } catch (err) {
      // Canvas readback blocked: nearest-neighbour fallback keeps pixels hard.
      g.imageSmoothingEnabled = false;
      g.drawImage(canvas, 0, 0, srcW, srcH, 0, 0, sw, sh);
    }
    e = { canvas: cv, ax: Math.round(ax * sw / srcW), ay: Math.round(ay * sh / srcH) };
    byScale.set(key, e);
  }
  return e;
}
function drawSprite(ctx, spr, x, y, opts = {}) {
  if (!spr) return;
  const { flip = false, alpha = 1, scale = 1, sx = 1, sy = 1, tint = null, tintAlpha = 0 } = opts;
  if (scale !== 1 && sx === 1 && sy === 1 && spr.canvas && spr.canvas.width) {
    const e = scaledEntry(spr.canvas, spr.ax, spr.ay, scale);
    ctx.save();
    if (alpha !== 1) ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.translate(Math.round(x), Math.round(y));
    if (flip) ctx.scale(-1, 1);
    ctx.drawImage(e.canvas, -e.ax, -e.ay);
    if (tint && tintAlpha > 0) {
      const te = scaledEntry(tint, spr.ax, spr.ay, scale);
      ctx.globalAlpha = Math.max(0, Math.min(1, tintAlpha));
      ctx.drawImage(te.canvas, -e.ax, -e.ay);
    }
    ctx.restore();
    return;
  }
  ctx.save();
  if (alpha !== 1) ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale((flip ? -scale : scale) * sx, scale * sy);
  ctx.drawImage(spr.canvas, -spr.ax, -spr.ay);
  if (tint && tintAlpha > 0) {
    ctx.globalAlpha = Math.max(0, Math.min(1, tintAlpha));
    ctx.drawImage(tint, -spr.ax, -spr.ay);
  }
  ctx.restore();
}

function drawShadow(ctx, x, y, rx, ry, alpha = 0.4) {
  // Three-band crisp pixel shadow: soft outer pool, mid body, and a dense
  // contact-occlusion core directly under the feet.
  fillEllipseCrisp(ctx, x + 2, y + 2, rx * 1.18, ry * 1.15, `rgba(6,9,20,${(alpha * 0.55).toFixed(3)})`);
  fillEllipseCrisp(ctx, x, y + 1, rx * 0.82, ry * 0.8, `rgba(6,9,20,${Math.min(0.8, alpha * 1.15).toFixed(3)})`);
  fillEllipseCrisp(ctx, x, y + 1, rx * 0.5, ry * 0.46, `rgba(4,7,14,${Math.min(0.9, alpha * 1.5).toFixed(3)})`);
}

function h2(x, y) {
  let n = (x * 374761393 + y * 668265263) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

// Solid pixel ring: consecutive 2px stamps so warnings and shockwaves read as
// crisp bands instead of dotted confetti.
function pixelRing(ctx, cx, cy, rx, ry, color, size = 2, alpha = 1, dashed = 0, phase = 0) {
  if (rx <= 0 || ry <= 0) return;
  const steps = Math.max(24, Math.ceil(TAU * Math.max(rx, ry) / 1.05));
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  const h = size / 2;
  for (let i = 0; i < steps; i++) {
    if (dashed && (i + phase) % dashed === 0) continue;
    const a = (i / steps) * TAU;
    ctx.fillRect(Math.round(cx + Math.cos(a) * rx - h), Math.round(cy + Math.sin(a) * ry - h), size, size);
  }
  ctx.restore();
}

// Crisp scanline-filled ellipse (no anti-aliased edge pixels).
function fillEllipseCrisp(ctx, cx, cy, rx, ry, color) {
  if (rx <= 0 || ry <= 0) return;
  ctx.fillStyle = color;
  const y0 = Math.ceil(cy - ry), y1 = Math.floor(cy + ry);
  for (let y = y0; y <= y1; y++) {
    const t = (y + 0.5 - cy) / ry;
    if (Math.abs(t) >= 1) continue;
    const hw = rx * Math.sqrt(1 - t * t);
    const xa = Math.round(cx - hw), xb = Math.round(cx + hw) - 1;
    if (xb >= xa) ctx.fillRect(xa, y, xb - xa + 1, 1);
  }
}

// Crisp scanline polygon fill for lanes, thrusts and tapered trails.
function fillPolyCrisp(ctx, pts, color) {
  let minY = Infinity, maxY = -Infinity;
  for (const p of pts) { if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1]; }
  ctx.fillStyle = color;
  const y0 = Math.ceil(minY - 0.5), y1 = Math.floor(maxY - 0.5);
  for (let y = y0; y <= y1; y++) {
    const sy = y + 0.5;
    const xs = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if ((a[1] <= sy && b[1] > sy) || (b[1] <= sy && a[1] > sy)) {
        xs.push(a[0] + ((sy - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
      }
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const xa = Math.round(xs[i]), xb = Math.round(xs[i + 1]) - 1;
      if (xb >= xa) ctx.fillRect(xa, y, xb - xa + 1, 1);
    }
  }
}

function drawCrispSegment(ctx, x0, y0, x1, y1, thick, color) {
  const dx = x1 - x0, dy = y1 - y0;
  const l = Math.hypot(dx, dy) || 1;
  const nx = -dy / l * thick / 2, ny = dx / l * thick / 2;
  fillPolyCrisp(ctx, [[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]], color);
}

function drawCrispArc(ctx, cx, cy, rx, ry, a0, a1, thick, color) {
  const steps = Math.max(4, Math.ceil((Math.abs(a1 - a0) * Math.max(rx, ry)) / 5));
  let px = cx + Math.cos(a0) * rx, py = cy + Math.sin(a0) * ry;
  for (let i = 1; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    const x = cx + Math.cos(a) * rx, y = cy + Math.sin(a) * ry;
    drawCrispSegment(ctx, px, py, x, y, thick, color);
    px = x; py = y;
  }
}

function pixelArc(ctx, cx, cy, r0, r1, a0, a1, color, size = 2, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  const span = a1 - a0;
  const steps = Math.max(8, Math.ceil((Math.abs(span) * ((r0 + r1) / 2)) / 2.2));
  const h = size / 2;
  for (let i = 0; i <= steps; i++) {
    const a = a0 + span * (i / steps);
    for (let r = r0; r <= r1; r += 2.2) {
      ctx.fillRect(Math.round(cx + Math.cos(a) * r - h), Math.round(cy + Math.sin(a) * r - h), size, size);
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Ambient life over the painted courts
// ---------------------------------------------------------------------------

const AMBIENT = {
  shrine: { count: 5, kind: 'petals', cols: [PAL.petal3, PAL.petal2] },
  bamboo: { count: 4, kind: 'leaves', cols: [PAL.fox2, PAL.moss2] },
  sanctum: { count: 5, kind: 'motes', cols: [PAL.steel2, PAL.petal2] },
};
const ambSeed = {};
function ambients(regionId) {
  if (ambSeed[regionId]) return ambSeed[regionId];
  const def = AMBIENT[regionId] || AMBIENT.shrine;
  const r = rng32(900 + regionId.length * 31);
  const list = [];
  for (let i = 0; i < def.count; i++) {
    list.push({ x: r() * W, y: r() * H, vy: 10 + r() * 26, vx: -10 - r() * 16, ph: r() * TAU, sp: 0.6 + r() * 1.2, col: def.cols[i % def.cols.length], s: 2 + (i % 2) });
  }
  ambSeed[regionId] = { list, kind: def.kind };
  return ambSeed[regionId];
}

function drawAmbient(ctx, regionId, time, still = false) {
  if (still) return;
  const { list, kind } = ambients(regionId);
  ctx.save();
  ctx.globalAlpha *= 0.55;
  for (const p of list) {
    let y, x;
    if (kind === 'motes') {
      x = p.x + Math.sin(time * 0.5 + p.ph) * 18;
      y = p.y + Math.cos(time * 0.4 + p.ph) * 10;
    } else {
      x = ((p.x + p.vx * time + Math.sin(time * p.sp + p.ph) * 22) % (W + 30) + (W + 30)) % (W + 30) - 15;
      y = ((p.y + p.vy * time) % (H + 20) + (H + 20)) % (H + 20) - 10;
    }
    const blink = kind === 'motes' ? (Math.sin(time * 2.2 + p.ph) > -0.3 ? 1 : 0) : 1;
    if (!blink) continue;
    ctx.fillStyle = p.col;
    if (kind === 'leaves') {
      ctx.fillRect(Math.round(x), Math.round(y), 3, 1);
      ctx.fillRect(Math.round(x) + 1, Math.round(y) + 1, 1, 1);
    } else if (kind === 'petals') {
      ctx.fillRect(Math.round(x), Math.round(y), p.s, 1);
      if (Math.sin(time * 3 + p.ph) > 0.2) ctx.fillRect(Math.round(x) + 1, Math.round(y) + 1, 1, 1);
    } else {
      ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Floor markers, zones, rings, projectiles, slashes, particles
// ---------------------------------------------------------------------------

const TELE_STYLE = {
  danger: { r: 232, g: 74, b: 60, c: PAL.verm3 },
  gold: { r: 255, g: 236, b: 150, c: PAL.amber4 },
  ink: { r: 127, g: 224, b: 184, c: PAL.fox3 },
  petal: { r: 245, g: 176, b: 195, c: PAL.petal3 },
  mirror: { r: 233, g: 245, b: 252, c: PAL.steel4 },
  aoe: { r: 232, g: 62, b: 82, c: PAL.verm4 },
};

function telegraphColor(style) { return TELE_STYLE[style] || TELE_STYLE.danger; }

function drawTelegraphs(ctx, game) {
  for (const t of game.telegraphs) {
    const st = telegraphColor(t.style);
    const k = clamp(t.t / t.dur, 0, 1);
    const still = Boolean(game.settings && game.settings.reduced);
    const urgent = !still && k > 0.72 && Math.floor(game.clock * 24) % 2 === 0;
    const fill = `rgba(${st.r},${st.g},${st.b},${still ? 0.14 : urgent ? 0.24 : 0.12})`;
    const fill2 = `rgba(${st.r},${st.g},${st.b},${still ? 0.22 : urgent ? 0.38 : 0.2})`;
    const edge = `rgba(${st.r},${st.g},${st.b},${still ? 0.92 : 0.84 + 0.14 * Math.sin(game.clock * 14)})`;
    if (t.shape === 'circle') {
      fillEllipseCrisp(ctx, t.x, t.y, t.r, t.r, fill);
      // The centre swells as the countdown runs out.
      fillEllipseCrisp(ctx, t.x, t.y, Math.max(1, t.r * k * 0.55), Math.max(1, t.r * k * 0.55), fill2);
      pixelRing(ctx, t.x, t.y, t.r, t.r, st.c, 2, 0.95, 0, 0);
      pixelRing(ctx, t.x, t.y, Math.max(1, t.r * k), Math.max(1, t.r * k), st.c, 1, 0.55, 0, 0);
      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = st.c;
      for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        ctx.fillRect(Math.round(t.x + ax * (t.r + 5) - 3), Math.round(t.y + ay * (t.r + 5) - 1), 6, 2);
      }
      // Ground-only / dodge-only hazards: orange broken ring + X marks on
      // the rim (visible around the actor) + inner X.
      if (t.style === 'aoe') {
        ctx.globalAlpha = (game.settings && game.settings.reduced) ? 0.68 : 0.55 + 0.2 * Math.sin(game.clock * 16);
        drawCrispSegment(ctx, t.x - 7, t.y - 7, t.x + 7, t.y + 7, 2, st.c);
        drawCrispSegment(ctx, t.x + 7, t.y - 7, t.x - 7, t.y + 7, 2, st.c);
        const rr = t.r + 5;
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * TAU;
          const mx = t.x + Math.cos(a) * rr, my = t.y + Math.sin(a) * rr * 0.72;
          drawCrispSegment(ctx, mx - 5, my - 5, mx + 5, my + 5, 2, st.c);
          drawCrispSegment(ctx, mx + 5, my - 5, mx - 5, my + 5, 2, st.c);
        }
        // diagonal hatch inside the fill
        ctx.globalAlpha = 0.42;
        for (let k = -3; k <= 3; k++) {
          const off = k * (t.r / 3.4);
          const hw = Math.sqrt(Math.max(0, t.r * t.r - off * off)) * 0.85;
          if (hw > 4) {
            drawCrispSegment(ctx, t.x - hw, t.y + off * 0.7 - hw * 0.45, t.x + hw, t.y + off * 0.7 + hw * 0.45, 2, st.c);
            drawCrispSegment(ctx, t.x - hw, t.y + off * 0.7 + hw * 0.45, t.x + hw, t.y + off * 0.7 - hw * 0.45, 1, st.c);
          }
        }
      }
      ctx.restore();
    } else if (t.shape === 'line') {
      const ang = Math.atan2(t.ay, t.ax);
      const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx;
      const hw = (t.width || 30) / 2;
      const p0 = [t.x + nx * hw, t.y + ny * hw];
      const p1 = [t.x + nx * hw + dx * t.len, t.y + ny * hw + dy * t.len];
      const p2 = [t.x - nx * hw + dx * t.len, t.y - ny * hw + dy * t.len];
      const p3 = [t.x - nx * hw, t.y - ny * hw];
      fillPolyCrisp(ctx, [p0, p1, p2, p3], fill);
      const pl = Math.max(2, t.len * k);
      fillPolyCrisp(ctx, [p0, [p0[0] + dx * pl, p0[1] + dy * pl], [p3[0] + dx * pl, p3[1] + dy * pl], p3], fill2);
      drawCrispSegment(ctx, p0[0], p0[1], p1[0], p1[1], 1.7, edge);
      drawCrispSegment(ctx, p3[0], p3[1], p2[0], p2[1], 1.7, edge);
      drawCrispSegment(ctx, p1[0], p1[1], p2[0], p2[1], 1.7, edge);
      // arrowhead at the far end
      const bx = t.x + dx * (t.len - 6), by = t.y + dy * (t.len - 6);
      fillPolyCrisp(ctx, [[bx + dx * 8, by + dy * 8], [bx + nx * hw * 0.62, by + ny * hw * 0.62], [bx - nx * hw * 0.62, by - ny * hw * 0.62]], edge);
    } else if (t.shape === 'arc') {
      const aim = Math.atan2(t.ay, t.ax);
      const R = t.range, half = t.arc / 2;
      const pts = [[t.x, t.y]];
      const steps = Math.max(8, Math.ceil((t.arc * R) / 6));
      for (let i = 0; i <= steps; i++) {
        const a = aim - half + (t.arc * i) / steps;
        pts.push([t.x + Math.cos(a) * R, t.y + Math.sin(a) * R]);
      }
      fillPolyCrisp(ctx, pts, fill);
      // swept progress wedge
      const kp = Math.max(0.01, k);
      const ppts = [[t.x, t.y]];
      const psteps = Math.max(4, Math.ceil((t.arc * kp * R) / 7));
      for (let i = 0; i <= psteps; i++) {
        const a = aim - half + (t.arc * kp * i) / psteps;
        ppts.push([t.x + Math.cos(a) * R, t.y + Math.sin(a) * R]);
      }
      fillPolyCrisp(ctx, ppts, fill2);
      drawCrispArc(ctx, t.x, t.y, R, R, aim - half, aim + half, 2.4, edge);
      drawCrispSegment(ctx, t.x, t.y, t.x + Math.cos(aim - half) * R, t.y + Math.sin(aim - half) * R, 2, edge);
      drawCrispSegment(ctx, t.x, t.y, t.x + Math.cos(aim + half) * R, t.y + Math.sin(aim + half) * R, 2, edge);
    }
  }
}

function vfxDraw(ctx, sheet, idx, x, y, opts = {}) {
  if (!sheet || !sheet.frames.length) return;
  const fr = sheet.frames[Math.max(0, Math.min(sheet.frames.length - 1, idx))];
  if (!fr) return;
  ctx.save();
  if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
  if (opts.additive) ctx.globalCompositeOperation = 'lighter';
  ctx.translate(Math.round(x), Math.round(y));
  if (opts.rot) ctx.rotate(opts.rot);
  if ((opts.sx ?? 1) !== 1 || (opts.sy ?? 1) !== 1) ctx.scale(opts.sx ?? 1, opts.sy ?? 1);
  ctx.drawImage(fr.canvas, -fr.ax, -fr.ay);
  ctx.restore();
}

function drawZones(ctx, game) {
  for (const z of game.zones) {
    if (z.kind === 'foxfire') {
      const sh = getVfx('foxfirePool');
      const fade = clamp((z.dur - z.t) / 0.5, 0, 1) * clamp(z.t / 0.1 + 0.3, 0, 1);
      if (sh) {
        const idx = Math.floor(game.clock * sh.fps + z.x * 0.01) % sh.frames.length;
        vfxDraw(ctx, sh, idx, z.x, z.y, { alpha: 0.95 * fade, sx: 0.8, sy: 0.8 });
      } else {
        pixelRing(ctx, z.x, z.y, z.r, z.r * 0.62, PAL.fox3, 2, 0.75 * fade, 4, Math.floor(game.clock * 12) % 4);
      }
    } else if (z.kind === 'inkpool') {
      const sh = getVfx('inkPool');
      const fade = clamp((z.dur - z.t) / 0.4, 0, 1) * clamp(z.t / 0.12 + 0.3, 0, 1);
      if (sh) {
        const idx = Math.floor(game.clock * sh.fps + z.x * 0.02) % sh.frames.length;
        const sc = clamp(z.r / 36, 0.75, 1.5);
        vfxDraw(ctx, sh, idx, z.x, z.y + 2, { alpha: 0.95 * fade, sx: sc, sy: sc });
      } else {
        pixelRing(ctx, z.x, z.y, z.r * 0.9, z.r * 0.5, PAL.fox2, 2, 0.7, 5, Math.floor(game.clock * 8) % 5);
      }
    } else if (z.kind === 'bell') {
      const k = clamp(z.t / Math.max(0.01, z.dur || 0.38), 0, 1);
      pixelRing(ctx, z.x, z.y, z.r * 0.96, z.r * 0.62, PAL.amber3, 2, 0.5 * (1 - k), 4, Math.floor(game.clock * 16) % 4);
    }
  }
}

function drawRings(ctx, game) {
  if (game.ringsV) {
    for (const f of game.ringsV) {
      const k = clamp(f.t / f.dur, 0, 1);
      const r = lerp(f.r0, f.r1, 1 - Math.pow(1 - k, 2));
      pixelRing(ctx, f.x, f.y - 12, r, r * (f.squash || 0.62), f.color, f.thick || 2, Math.max(0, 1 - k), 0);
    }
  }
  for (const r of game.rings) {
    if (r.t < 0) continue;
    const k = clamp(r.t / r.dur, 0, 1);
    pixelRing(ctx, r.x, r.y - 8, r.r, r.r * 0.62, r.color, 3, 0.85 * (1 - k * 0.5), 0);
    pixelRing(ctx, r.x, r.y - 8, r.r + 5, (r.r + 5) * 0.62, r.color, 2, 0.35 * (1 - k), 0);
    if (r.parryable === false) {
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + Math.PI / 4;
        const mx = r.x + Math.cos(a) * (r.r + 2), my = r.y - 8 + Math.sin(a) * (r.r + 2) * 0.62;
        drawCrispSegment(ctx, mx - 4, my - 4, mx + 4, my + 4, 2, PAL.verm4);
        drawCrispSegment(ctx, mx + 4, my - 4, mx - 4, my + 4, 2, PAL.verm4);
      }
    }
  }
}

function drawProjectiles(ctx, game) {
  for (const pr of game.projectiles) {
    const x = Math.round(pr.x), y = Math.round(pr.y);
    const ang = Math.atan2(pr.vy, pr.vx);
    const sheetName = pr.kind === 'blade' ? (pr.color === PAL.fox3 ? 'bladeInk' : 'blade') : pr.kind;
    const sh = getVfx(sheetName);
    if (sh) {
      const fr = sh.frames[Math.floor(pr.t * (sh.fps || 18)) % sh.frames.length];
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.drawImage(fr.canvas, -fr.ax, -fr.ay);
      ctx.restore();
      continue;
    }
    if (pr.kind === 'ember') {
      ctx.fillStyle = PAL.verm3; ctx.fillRect(x - 7, y - 5, 14, 10);
      ctx.fillStyle = PAL.amber4; ctx.fillRect(x - 2, y - 2, 4, 4);
    } else if (pr.kind === 'ink') {
      ctx.fillStyle = PAL.steel1; ctx.fillRect(x - 5, y - 5, 10, 10);
      ctx.fillStyle = PAL.fox3; ctx.fillRect(x - 2, y - 3, 4, 2);
    } else {
      ctx.fillStyle = teamColOf(pr); ctx.fillRect(x - 5, y - 5, 10, 10);
    }
  }
}

function teamColOf(pr) { return pr.team === 'player' ? PAL.steel4 : PAL.verm3; }

function drawFx(ctx, game, layer) {
  if (!game.fx) return;
  for (const f of game.fx) {
    if ((f.layer || 'over') !== layer) continue;
    if (f.name === 'chainBeam') {
      const sh = getVfx('chainLink'), hk = getVfx('hookHead');
      if (!sh || !hk) continue;
      const dx = f.x2 - f.x1, dy = f.y2 - f.y1, len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len, ang = Math.atan2(dy, dx);
      const ext = clamp(f.t / 0.14, 0, 1), extE = 1 - Math.pow(1 - ext, 2);
      const ret = clamp((f.t - 0.25) / 0.15, 0, 1);
      const reach = extE * (1 - ret * 0.8);
      const linkFrame = sh.frames[Math.floor(f.t * 22) % sh.frames.length];
      ctx.save();
      ctx.globalAlpha = 1 - ret * 0.45;
      const gap = 12;
      const maxD = len * reach;
      for (let d = (f.t * 140) % gap; d < maxD; d += gap) {
        ctx.save();
        ctx.translate(f.x1 + ux * d, f.y1 + uy * d + Math.sin(f.t * 22 + d * 0.2) * 1.2);
        ctx.rotate(ang + (Math.round(d / gap) % 2 ? 0.2 : -0.2));
        ctx.drawImage(linkFrame.canvas, -linkFrame.ax, -linkFrame.ay);
        ctx.restore();
      }
      const hf = hk.frames[Math.floor(f.t * 24) % hk.frames.length];
      ctx.save();
      ctx.translate(f.x1 + ux * maxD, f.y1 + uy * maxD);
      ctx.rotate(ang);
      ctx.drawImage(hf.canvas, -hf.ax, -hf.ay);
      ctx.restore();
      ctx.restore();
      continue;
    }
    if (f.name === 'mirrorDash') {
      const k = clamp(f.t / f.dur, 0, 1);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      const ss = sprites();
      const fr = (ss.anim.hina_sakura.atk1 && ss.anim.hina_sakura.atk1[2]) || ss.spr.hina_sakura_idle;
      if (fr) {
        const flip = f.x2 < f.x1;
        const env = Math.sin(Math.min(1, k * 1.05) * Math.PI);
        // Three cooling silver afterimages trailing the shade.
        for (let g = 2; g >= 0; g--) {
          const ee = clamp(e - g * 0.085, 0, 1);
          const gx = f.x1 + (f.x2 - f.x1) * ee, gy = f.y1 + (f.y2 - f.y1) * ee;
          const a = env * (g === 0 ? 0.42 : g === 1 ? 0.26 : 0.14);
          if (a <= 0.02) continue;
          drawSprite(ctx, fr, gx, gy, { flip, alpha: a, tint: g === 0 ? fr.cool : fr.jade, tintAlpha: a * 0.85 });
        }
        // Mirror ripple behind the dash start.
        const bs = getVfx('mirrorBurst');
        if (bs && k < 0.7) {
          const bi = Math.min(bs.frames.length - 1, Math.floor((k / 0.7) * bs.frames.length));
          vfxDraw(ctx, bs, bi, f.x1, f.y1 - 22, { sx: 0.62, sy: 0.62, alpha: 0.7 * env });
        }
      }
      continue;
    }
    const sh = getVfx(f.name);
    if (!sh) continue;
    const n = sh.frames.length;
    const idx = f.loop ? Math.floor(f.t * (f.fps || sh.fps) ) % n : Math.min(n - 1, Math.floor((f.t / Math.max(0.01, f.dur)) * n));
    const fade = f.loop ? 1 : clamp((f.dur - f.t) / 0.07, 0, 1);
    vfxDraw(ctx, sh, idx, f.x, f.y, { rot: f.rot, sx: f.sx * f.scale, sy: f.sy * f.scale, alpha: f.alpha * fade, additive: f.additive });
  }
}

function drawSlashes(ctx, game, layer = 'all') {
  for (const s of game.slashes) {
    const isTop = s.kind === 'hit' || s.kind === 'line' || s.top;
    if (layer === 'under' && isTop) continue;
    if (layer === 'over' && !isTop) continue;
    const k = clamp(s.t / s.dur, 0, 1);
    const alpha = 1 - k * k;
    if (s.kind === 'hit') {
      // Crisp four-point anime impact star with stair-step diagonal rays and orbiting grit.
      const fade = Math.max(0, 1 - k * k);
      const r = s.size * (0.55 + k * 1.1);
      const cx = Math.round(s.x), cy = Math.round(s.y);
      const wid = Math.max(1, Math.round(2.4 - k * 1.4));
      const len = Math.round(r * 1.7);
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.fillStyle = s.color;
      ctx.fillRect(cx - len, cy - Math.floor(wid / 2), len * 2, wid);
      ctx.fillRect(cx - Math.floor(wid / 2), cy - len, wid, len * 2);
      const dl = Math.round(r * 0.8);
      const s2 = Math.max(1, Math.round(wid * 0.7));
      for (let d = 1; d <= dl; d++) {
        ctx.fillRect(cx + d, cy + d, s2, s2); ctx.fillRect(cx - d, cy + d, s2, s2);
        ctx.fillRect(cx + d, cy - d, s2, s2); ctx.fillRect(cx - d, cy - d, s2, s2);
      }
      ctx.fillStyle = PAL.paper;
      const cr = Math.max(1, Math.round(r * 0.42));
      ctx.fillRect(cx - cr, cy - Math.floor(wid / 2), cr * 2, wid);
      ctx.fillRect(cx - Math.floor(wid / 2), cy - cr, wid, cr * 2);
      if (s.size >= 10) {
        ctx.fillStyle = s.c2 || PAL.petal3;
        const ar = Math.round(r * 1.15);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          ctx.fillRect(Math.round(cx + Math.cos(a) * ar), Math.round(cy + Math.sin(a) * ar * 0.85), 2, 2);
        }
      }
      ctx.restore();
      continue;
    }
    if (s.kind === 'line') {
      // Tapered stroke: wide at the caster, needle at the far end, white-hot core.
      const dx = s.x2 - s.x, dy = s.y2 - s.y;
      const l = Math.hypot(dx, dy) || 1;
      const ux = dx / l, uy = dy / l, nx = -uy, ny = ux;
      const w0 = Math.max(3, s.thick * 2.4) * (1 - k * 0.3);
      const w1 = 1.5;
      ctx.save();
      ctx.globalAlpha = alpha * 0.9;
      fillPolyCrisp(ctx, [[s.x + nx * w0, s.y + ny * w0], [s.x2 + nx * w1, s.y2 + ny * w1], [s.x2 - nx * w1, s.y2 - ny * w1], [s.x - nx * w0, s.y - ny * w0]], s.color);
      fillPolyCrisp(ctx, [[s.x + nx * w0 * 0.5, s.y + ny * w0 * 0.5], [s.x2 + nx * 0.6, s.y2 + ny * 0.6], [s.x2 - nx * 0.6, s.y2 - ny * 0.6], [s.x - nx * w0 * 0.5, s.y - ny * w0 * 0.5]], s.c2 || PAL.paper);
      // Impact diamond at the point.
      const ix = s.x2, iy = s.y2, sz = Math.max(3, 7 * (1 - k));
      fillPolyCrisp(ctx, [[ix + sz, iy], [ix, iy - sz * 0.8], [ix - sz, iy], [ix, iy + sz * 0.8]], s.c2 || PAL.paper);
      ctx.restore();
      continue;
    }
    const cx = s.x, cy = s.y - 24;
    const aim = Math.atan2(s.ay, s.ax);
    const full = s.arc >= TAU - 0.01;
    const outer = s.range * (0.8 + 0.2 * Math.min(1, k * 2.6));
    const thick = Math.max(3, s.thick * 2.8) * (1 - k * 0.4);
    const rMin = Math.max(0, outer - thick * 1.4 - 3);
    const rMax = outer + 3;
    const body = s.color;
    const core = s.c2 || PAL.paper;
    const breakK = Math.max(0, (k - 0.5) / 0.5);
    ctx.save();
    ctx.globalAlpha = Math.min(1, alpha * 1.8);
    const x0 = Math.max(0, Math.floor(cx - rMax)), x1 = Math.min(W - 1, Math.ceil(cx + rMax));
    const y0 = Math.max(0, Math.floor(cy - rMax)), y1 = Math.min(H - 1, Math.ceil(cy + rMax));
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx;
        const d = Math.hypot(dx, dy);
        if (d < rMin || d > rMax) continue;
        let taper = 1;
        if (!full) {
          let diff = Math.atan2(dy, dx) - aim;
          while (diff > Math.PI) diff -= TAU;
          while (diff < -Math.PI) diff += TAU;
          if (Math.abs(diff) > s.arc / 2) continue;
          const u = (diff + s.arc / 2) / s.arc;
          taper = Math.pow(Math.sin(Math.PI * u), 0.55);
        }
        const w = thick * (0.18 + 0.82 * taper);
        const frac = (d - (outer - w)) / w;
        if (frac < 0 || frac > 1) continue;
        if (breakK > 0 && h2(x >> 1, y >> 1) < breakK * 1.12) continue;
        ctx.fillStyle = frac > 0.58 ? core : body;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    // Speed streaks peeling off the back of the arc.
    if (!full && k < 0.62 && s.arc > 0.7) {
      ctx.globalAlpha = (1 - k) * 0.55;
      for (let i = 0; i < 3; i++) {
        const a = aim + (i - 1) * s.arc * 0.26;
        const rr = outer + 5 + i * 3.2;
        drawCrispArc(ctx, cx, cy, rr, rr, a - 0.24, a + 0.24, 1.7, body);
      }
    }
    ctx.restore();
  }
}

function drawParticles(ctx, game) {
  ctx.save();
  for (const q of game.particles) {
    const k = q.t / q.dur;
    const x = Math.round(q.x + 0), y = Math.round(q.y - q.z);
    const fade = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
    ctx.globalAlpha = clamp(fade, 0, 1);
    if (q.kind === 'spark') {
      ctx.fillStyle = q.col;
      ctx.fillRect(x, y, q.size, Math.max(1, q.size - 1));
      ctx.fillStyle = q.col2 || PAL.paper;
      ctx.fillRect(x, y, 1, 1);
    } else if (q.kind === 'petal') {
      ctx.fillStyle = q.col;
      const flip = Math.sin(q.rot) > 0;
      ctx.fillRect(x - (q.size >> 1), y - 1, flip ? q.size : q.size - 1, flip ? q.size - 1 : q.size);
      if (q.size > 1) ctx.fillRect(x, y - 1, 1, 1);
    } else if (q.kind === 'ink') {
      ctx.fillStyle = q.col;
      ctx.fillRect(x - 2, y - 2, 4, 4);
      ctx.fillStyle = PAL.fox2; ctx.fillRect(x - 1, y - 2, 1, 1);
    } else if (q.kind === 'dust') {
      const r = (0.5 + k) * q.size * 2.4;
      ctx.fillStyle = q.col;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + q.ph;
        ctx.fillRect(Math.round(x + Math.cos(a) * r) - 1, Math.round(y + Math.sin(a) * r * 0.5), 2, 2);
      }
    } else if (q.kind === 'puff') {
      const r = (0.4 + k) * q.size;
      ctx.fillStyle = q.col;
      ctx.fillRect(Math.round(x - r), Math.round(y - 2), Math.round(r * 2), 3);
      ctx.fillRect(Math.round(x - r * 0.5), Math.round(y - 3), Math.round(r), 2);
    } else {
      ctx.fillStyle = q.col;
      ctx.fillRect(x, y, q.size, q.size);
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Actors
// ---------------------------------------------------------------------------

function actorSortKey(o) { return o.y; }

// Top-down scale ladder: the hero is ~64 px tall on a 360 px stage so the court
// has room for movement, tells and VFX. Ratios stay consistent with hitboxes.
const ACTOR_SCALE = { hero: 0.62, sumi: 1.12, chochin: 0.82, kasa: 0.72, koi: 0.95, oni: 0.66, tengu: 0.78, nekomata: 0.7 };
const BOSS_SCALE = { bell_widow: 0.90, ink_crane: 0.86, mirror_thief: 1.02 };
function enemyScale(kind) { return ACTOR_SCALE[kind] || 0.62; }
function bossScale(id) { return BOSS_SCALE[id] || 0.64; }

// Post-contact carry: the hit body squashes and gives 2-4 px along the blow,
// settling through the hitstop. Heavy/crit blows push further than lights.
function recoilOf(o) {
  if (!o || !(o.recoilT > 0)) return null;
  const k = clamp(o.recoilT / (o.recoilDur || 0.08), 0, 1);
  const heavy = Boolean(o.recoilHeavy);
  return {
    x: (o.recoilDir || 1) * Math.round(k * (heavy ? 4 : 2)),
    sx: 1 + k * (heavy ? 0.055 : 0.035),
    sy: 1 - k * (heavy ? 0.04 : 0.025),
  };
}

function enemyFrame(e, time) {
  const A = sprites().anim[e.kind];
  if (!A) return sprites().spr[e.def.spr] || sprites().spr.chochin;
  const idle = A.idle;
  switch (e.state) {
    case 'windup': {
      const arr = A.windup && A.windup.length ? A.windup : idle;
      let k = clamp(e.t / Math.max(0.01, e.def.atk.windup), 0, 0.999);
      k = Math.pow(k, 1.3); // hold the coil, then accelerate into the smear
      return arr[Math.floor(k * arr.length)];
    }
    case 'strike': {
      const arr = A.strike && A.strike.length ? A.strike : idle;
      let k = clamp(e.t / Math.max(0.01, e.def.atk.strike), 0, 0.999);
      k = 1 - Math.pow(1 - k, 1.7); // snap out of contact, settle slowly
      return arr[Math.floor(k * arr.length)];
    }
    case 'stagger':
      return idle[Math.floor(time * 15 + e.x * 0.05) % idle.length];
    case 'chase': {
      if (e.kind === 'koi') { const arr = A.swim || idle; return arr[Math.floor(time * 8 + e.x * 0.04) % arr.length]; }
      if (e.def.shield && e.shieldDown > 0 && A.open) return A.open[Math.floor(time * 6) % A.open.length];
      if (e.kind === 'oni') return A.step[Math.floor(time * 4.6 + e.x * 0.01) % A.step.length];
      if (e.kind === 'sumi') return A.run[Math.floor(time * 17 + e.x * 0.02) % A.run.length];
      if (A.chase) return A.chase[Math.floor(time * 8 + e.x * 0.03) % A.chase.length];
      return idle[Math.floor(time * 5) % idle.length];
    }
    default: {
      if (e.kind === 'koi') return idle[Math.floor(time * 6 + e.x * 0.03) % idle.length];
      if (e.def.shield && e.shieldDown > 0 && A.open) return A.open[Math.floor(time * 4.5) % A.open.length];
      if (e.kind === 'sumi') return idle[Math.floor(time * 5 + e.x * 0.05) % idle.length];
      return idle[Math.floor(time * 4.6 + e.x * 0.02) % idle.length];
    }
  }
}

function drawEnemy(ctx, e, game, time) {
  const def = e.def;
  if (e.dead && e.deathT > 0.55) return;
  const frame = enemyFrame(e, time);
  if (!frame) return;
  const z = e.z || 0;
  const baseY = e.y - z;
  if (e.state === 'rise' && !e.dead) {
    const k = 1 - clamp(e.rise / Math.max(0.01, e.riseMax), 0, 1);
    const rf = sprites().anim[e.kind].idle[0];
    drawShadow(ctx, e.x, e.y, e.r * 1.25, e.r * 0.48, 0.38);
    const scRise = enemyScale(e.kind);
    ctx.save();
    ctx.beginPath(); ctx.rect(e.x - 70, 0, 140, Math.max(0, e.y)); ctx.clip();
    drawSprite(ctx, rf, e.x, e.y + (1 - k) * 26, { scale: scRise });
    ctx.restore();
    fillEllipseCrisp(ctx, e.x, e.y, 34 * (0.5 + k * 0.6), 13 * (0.5 + k * 0.6), e.kind === 'koi' || e.kind === 'chochin' ? 'rgba(246,196,83,0.22)' : 'rgba(123,163,191,0.22)');
    pixelRing(ctx, e.x, e.y, 20 + k * 16, (20 + k * 16) * 0.5, e.kind === 'koi' || e.kind === 'chochin' ? PAL.amber3 : PAL.steel2, 2, 0.65, 0, 0);
    return;
  }
  const sc = enemyScale(e.kind);
  if (e.dead) {
    const k = clamp(e.deathT / 0.55, 0, 1);
    const dis = getDissolve(frame);
    if (k < 0.12) {
      drawSprite(ctx, frame, e.x, baseY, { flip: (e.face || 1) < 0, tint: frame.warm, tintAlpha: 0.55, scale: sc });
    } else {
      const idx = Math.min(dis.length - 1, Math.floor(((k - 0.12) / 0.88) * dis.length));
      drawSprite(ctx, { canvas: dis[idx], ax: frame.ax, ay: frame.ay }, e.x, baseY - (k < 0.5 ? 2 : 0), { scale: sc });
    }
    return;
  }
  drawShadow(ctx, e.x, e.y, (def.shadow || e.r) * (e.kind === 'koi' ? 0.72 : 0.95), (def.shadow || e.r) * (e.kind === 'koi' ? 0.3 : 0.38), e.kind === 'koi' ? 0.26 : 0.46);
  if (e.elite) {
    pixelRing(ctx, e.x, e.y - 1, e.r + 9, (e.r + 9) * 0.5, PAL.amber3, 2, 0.55, 0, 0);
    pixelRing(ctx, e.x, e.y - 1, e.r + 13, (e.r + 13) * 0.5, PAL.amber4, 1, 0.28 + 0.12 * Math.sin(time * 5 + e.x), 0, 0);
  }

  // Wind-up: the body swells and a ring tightens around it.
  if (e.state === 'windup') {
    const k = clamp(e.t / Math.max(0.01, def.atk.windup), 0, 1);
    const rr = e.r + 12 + (1 - k) * 15;
    pixelRing(ctx, e.x, e.y - 2, rr, rr * 0.55, k > 0.7 && Math.floor(game.clock * 22) % 2 === 0 ? PAL.paper : PAL.amber3, 2, 0.35 + 0.4 * k, 0, 0);
  }
  const flip = (e.face || 1) < 0;
  const stagOff = e.state === 'stagger' && !(game.settings && game.settings.reduced) ? Math.round(Math.sin(time * 44 + e.x * 0.1) * 1.6) : 0;
  const tint = e.hitFlash > 0 ? frame.warm : (e.slowT > 0 || e.markT > 0) ? frame.jade : null;
  const tintA = e.hitFlash > 0 ? Math.min(0.26, e.hitFlash * 4.5) : Math.max(e.slowT > 0 ? 0.2 : 0, e.markT > 0 ? 0.15 : 0);
  const rc = recoilOf(e);
  drawSprite(ctx, frame, e.x + stagOff + (rc ? rc.x : 0), baseY, { flip, tint, tintAlpha: tintA, sx: rc ? rc.sx : 1, sy: rc ? rc.sy : 1, scale: sc });

  if (e.elite) {
    const ex = Math.round(e.x), ey = Math.round(baseY - frame.ay * sc - 8);
    ctx.fillStyle = PAL.amber4;
    ctx.fillRect(ex - 1, ey - 3, 2, 2); ctx.fillRect(ex - 3, ey - 1, 6, 2); ctx.fillRect(ex - 1, ey + 1, 2, 2);
  }
  // Hades-style enemy health pip: appears for a beat after a hit lands.
  if (!e.dead && e.hpShowT > 0 && e.maxHp > 1) {
    const fade = clamp(e.hpShowT / 0.35, 0, 1);
    const topOff = e.kind === 'oni' ? 60 : e.kind === 'kasa' ? 48 : e.kind === 'koi' ? 30 : e.kind === 'chochin' ? 40 : 26;
    const bw = 28, bx = Math.round(e.x - bw / 2), by = Math.round(baseY - topOff - 4 - z * 0.5);
    const frac = clamp(e.hp / e.maxHp, 0, 1);
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.fillStyle = 'rgba(8,13,26,0.86)'; ctx.fillRect(bx - 1, by - 1, bw + 2, 6);
    ctx.fillStyle = PAL.night3; ctx.fillRect(bx, by, bw, 4);
    ctx.fillStyle = e.elite ? PAL.amber3 : e.def.heavy ? PAL.verm3 : PAL.verm4; ctx.fillRect(bx, by, Math.round(bw * frac), 4);
    ctx.fillStyle = e.elite ? PAL.paper : PAL.paper; ctx.fillRect(bx, by, Math.round(bw * frac), 1);
    ctx.restore();
  }
  if (e.state === 'stagger') {
    for (let i = 0; i < 3; i++) {
      const a = time * 7 + (i / 3) * TAU;
      ctx.fillStyle = i === 0 ? PAL.paper : PAL.amber4;
      ctx.fillRect(Math.round(e.x + Math.cos(a) * 15) - 1, Math.round(baseY - frame.ay * sc - 8 + Math.sin(a) * 4) - 1, 3, 3);
    }
  }
  if (e.markT > 0) {
    const mx = Math.round(e.x), my = Math.round(baseY - frame.ay * sc - 10);
    ctx.fillStyle = PAL.amber3;
    ctx.fillRect(mx, my, 2, 2); ctx.fillRect(mx - 2, my + 2, 6, 1); ctx.fillRect(mx - 1, my + 3, 4, 1); ctx.fillRect(mx, my + 4, 2, 2);
  }
}

// Attack strips are cut into [pre-contact | active | post-contact] segments.
// The renderer walks each segment with the same clock the hit cone uses, so the
// contact pose lands on active[0], holds through active[1], then follows
// through over the recovery instead of snapping between three held poses.
export const HINA_ATTACK_ANIM = {
  light1: { key: 'atk1', pre: 3, active: 1 },
  light2: { key: 'atk2', pre: 3, active: 1 },
  light3: { key: 'atk3', pre: 3, active: 2 },
  heavy: { key: 'heavy', pre: 4, active: 2 },
  cleave: { key: 'cleave', pre: 3, active: 2 },
  dashatk: { key: 'dashatk', pre: 2, active: 1 },
};

// Hold sheets (seconds per drawing) for the generated strips: uneven timing
// written before the poses, so the anticipation holds, the frame before
// contact is a short smear, contact freezes the whole active window and the
// carry-through / settle holds breathe out. Sums equal each move's dur; the
// pre holds add up to active[0] and the active holds to active[1] - active[0].
export const HINA_HOLDS = {
  // Every hold is >= one 60 Hz tick so no authored pre-pose is dropped.
  light1: [0.018, 0.017, 0.017, 0.043, 0.028, 0.020, 0.017],
  light2: [0.018, 0.017, 0.017, 0.053, 0.026, 0.021, 0.018],
  light3: [0.024, 0.018, 0.018, 0.045, 0.045, 0.040, 0.032, 0.020, 0.018],
  heavy: [0.030, 0.045, 0.055, 0.050, 0.050, 0.050, 0.032, 0.028, 0.022, 0.018],
  cleave: [0.035, 0.050, 0.045, 0.050, 0.050, 0.043, 0.038, 0.030, 0.021, 0.019, 0.019],
  dashatk: [0.017, 0.017, 0.096, 0.045, 0.035, 0.030],
};

// Map an attack clock through its hold sheet. Exact boundaries keep the sync
// contract: contact starts on active[0], the last active drawing holds through
// active[1], and recovery starts at active[1].
export function pickAttackFrame(fr, a, def, meta) {
  if (!fr || !fr.length) return null;
  const n = fr.length;
  const holds = HINA_HOLDS[def.name];
  if (holds && holds.length === n) {
    let acc = 0;
    for (let i = 0; i < n; i++) {
      acc += holds[i];
      if (a.t < acc - 1e-6) return fr[i];
    }
    return fr[n - 1];
  }
  const preN = Math.min(Math.max(1, meta.pre), Math.max(1, n - 1));
  const actN = Math.min(Math.max(1, meta.active), Math.max(1, n - preN));
  const postStart = preN + actN;
  if (a.t < def.active[0]) {
    const k = clamp(a.t / Math.max(0.001, def.active[0]), 0, 0.999);
    return fr[Math.min(preN - 1, Math.floor(k * preN))];
  }
  if (a.t <= def.active[1]) {
    const k = clamp((a.t - def.active[0]) / Math.max(0.001, def.active[1] - def.active[0]), 0, 0.999);
    return fr[Math.min(n - 1, preN + Math.min(actN - 1, Math.floor(k * actN)))];
  }
  const postN = Math.max(1, n - postStart);
  const k = clamp((a.t - def.active[1]) / Math.max(0.001, def.dur - def.active[1]), 0, 0.999);
  return fr[Math.min(n - 1, postStart + Math.floor(k * postN))];
}

export function attackDirSuffix(axIn, ayIn) {
  const ax = Math.abs(axIn ?? 0), ay = ayIn ?? 0;
  if (Math.abs(ay) > ax * 0.6) return ay < 0 ? 'U' : 'D';
  return '';
}

export function pickPlayerFrame(p, time, game) {
  const set = p.form === 'ink' ? sprites().anim.hina_ink : sprites().anim.hina_sakura;
  if (!set) return sprites().spr.hina_sakura_idle;
  switch (p.state) {
    case 'attack': {
      const a = p.atk;
      if (!a) return set.idle[0];
      const meta = HINA_ATTACK_ANIM[a.def.name] || HINA_ATTACK_ANIM.light1;
      const key = meta.key + attackDirSuffix(p.aimX, p.aimY);
      const fr = set[key] || set[meta.key] || set.atk1;
      // Chain carry-over: the first beat of a buffered follow-up shows the
      // previous strip's post-contact drawing instead of popping to base.
      const holds = HINA_HOLDS[a.def.name];
      if (a.from && holds && a.t < holds[0] - 1e-6) {
        const pm = HINA_ATTACK_ANIM[a.from];
        if (pm) {
          const pk = pm.key + attackDirSuffix(a.fromAimX, a.fromAimY);
          const pfr = set[pk] || set[pm.key];
          if (pfr && pfr.length) {
            const idx = Math.min(pfr.length - 1, pm.pre + pm.active);
            return pfr[idx] || pickAttackFrame(fr, a, a.def, meta);
          }
        }
      }
      return pickAttackFrame(fr, a, a.def, meta);
    }
    case 'charge': return set.heavy[p.chargeT > 0.2 ? Math.min(1, set.heavy.length - 1) : 0];
    case 'cast': {
      const fr = set.cast;
      const k = clamp(p.stateT / 0.14, 0, 0.999);
      return fr[Math.min(fr.length - 1, Math.floor(k * fr.length))];
    }
    case 'parry': {
      const fr = set.parry;
      const n = fr.length;
      if (n <= 1) return fr[0];
      if (p.parryT < 0.02) return fr[0];
      const eye = clamp(Number(((game.progress && game.progress.meta && game.progress.meta.parry) || 0)), 0, 2);
      const parryHi = 0.14 + 0.02 * eye;
      if (p.parryT < parryHi || p.parrySuccessT > 0) {
        if (n === 3) return fr[1];
        const k = clamp((p.parryT - 0.05) / Math.max(0.05, parryHi - 0.05), 0, 0.999);
        return fr[1 + Math.min(n - 2, Math.floor(k * (n - 2)))];
      }
      return fr[n - 1];
    }
    case 'flip': {
      const fr = set.flip;
      const k = clamp(p.flipT / 0.18, 0, 0.999);
      return fr[Math.min(fr.length - 1, Math.floor(k * fr.length))];
    }
    case 'hurt': {
      const fr = set.hurt;
      const k = clamp(1 - p.hurtT / 0.14, 0, 0.999);
      return fr[Math.min(fr.length - 1, Math.floor(k * fr.length))];
    }
    case 'dash': {
      const fr = set.dash || set.run;
      return fr[Math.floor(time * 24) % fr.length];
    }
    default: {
      if (p.moving) return set.run[Math.floor(p.runT * 15) % set.run.length];
      if (game.settings.reduced) return set.idle[0];
      return set.idle[Math.floor(time * 6.2) % set.idle.length];
    }
  }
}

function drawPlayer(ctx, p, game, time) {
  if (!p) return;
  if (p.dead) {
    const set = p.form === 'ink' ? sprites().anim.hina_ink : sprites().anim.hina_sakura;
    const fr = set.hurt[0];
    const k = clamp(p.deadT / 0.8, 0, 1);
    drawShadow(ctx, p.x, p.y, 13, 5, 0.36 * (1 - k));
    if (k < 0.98) {
      if (k < 0.12) drawSprite(ctx, fr, p.x, p.y, { flip: p.face < 0, tint: fr.warm, tintAlpha: 0.55, scale: ACTOR_SCALE.hero });
      else {
        const dis = getDissolve(fr);
        const idx = Math.min(dis.length - 1, Math.floor(((k - 0.12) / 0.86) * dis.length));
        drawSprite(ctx, { canvas: dis[idx], ax: fr.ax, ay: fr.ay }, p.x, p.y - k * 8, { scale: ACTOR_SCALE.hero });
      }
    }
    return;
  }
  drawShadow(ctx, p.x, p.y + 1, 13, 5, 0.5);
  const fr = pickPlayerFrame(p, time, game);
  if (!fr) return;
  const flip = p.face < 0;
  const iFrameBlink = p.inv > 0 && p.state !== 'dash' && p.state !== 'flip' && p.state !== 'hurt' && !game.settings.reduced && Math.floor(time * 30) % 2 === 0;
  const alpha = iFrameBlink ? 0.62 : 1;
  let tint = null, tintA = 0;
  if (p.hitFlash > 0) { tint = fr.warm; tintA = Math.min(game.settings.reduced ? 0.28 : 0.58, p.hitFlash * 7); }
  else if (p.parrySuccessT > 0) { tint = fr.gold; tintA = 0.32; }
  else if (p.bloomT > 0) { tint = fr.pink; tintA = 0.1; }
  drawSprite(ctx, fr, p.x, p.y, { flip, alpha, tint, tintAlpha: tintA, scale: ACTOR_SCALE.hero });

  // Riposte window marker: a small gold glint on the blade hand.
  if (p.riposteT > 0) {
    const gx = Math.round(p.x + p.face * 17), gy = Math.round(p.y - 30);
    const pulse = Math.floor(time * 16) % 2 === 0;
    ctx.fillStyle = pulse ? PAL.paper : PAL.amber4;
    ctx.fillRect(gx - 1, gy - 3, 2, 6); ctx.fillRect(gx - 3, gy - 1, 6, 2);
  }

  // Bloom aura: petals orbit and a faint pink silhouette rim.
  if (p.bloomT > 0) {
    for (let i = 0; i < 6; i++) {
      const a = time * 3.4 + (i / 6) * TAU;
      ctx.fillStyle = i % 2 ? PAL.petal3 : PAL.petal4;
      ctx.fillRect(Math.round(p.x + Math.cos(a) * (20 + (i % 2) * 5)), Math.round(p.y - 24 + Math.sin(a) * 11), 2, 2);
      if (i % 2 === 0) ctx.fillRect(Math.round(p.x + Math.cos(a + 0.4) * 22), Math.round(p.y - 24 + Math.sin(a + 0.4) * 11), 1, 2);
    }
  }
  // Sakura Guard: looping petal ward sheet orbiting the keeper.
  if (p.shield > 0) {
    const gs = getVfx('petalGuard');
    if (gs) {
      const idx = Math.floor(time * gs.fps) % gs.frames.length;
      vfxDraw(ctx, gs, idx, p.x, p.y - 26, { alpha: 0.95, sx: 0.82, sy: 0.82 });
    } else {
      pixelRing(ctx, p.x, p.y - 32, 34, 24, PAL.petal3, 1, 0.3, 0, 0);
    }
  }
  // Parry stance: a crisp crescent in front of the keeper during the window.
  if (p.state === 'parry') {
    const a0 = Math.atan2(p.aimY, p.aimX);
    const eye = clamp(Number(((game.progress && game.progress.meta && game.progress.meta.parry) || 0)), 0, 2);
    const parryHi = 0.14 + 0.02 * eye;
    const inWindow = p.parryT >= 0 && p.parryT <= parryHi;
    if (inWindow) {
      const col = p.parrySuccessT > 0 ? PAL.amber4 : PAL.steel4;
      const span = 1.25 + Math.sin(time * 20) * 0.04 + 0.08 * eye;
      // Parry protects all around the keeper: show the full guard ring plus a
      // brighter facing crescent so the visual matches the 360-degree rule.
      drawCrispArc(ctx, p.x, p.y - 22, 24, 21, 0, TAU, 2, col);
      drawCrispArc(ctx, p.x, p.y - 22, 28, 28, a0 - span, a0 + span, 3, col);
      drawCrispArc(ctx, p.x, p.y - 22, 33, 33, a0 - 0.8, a0 + 0.8, 2, PAL.paper);
      drawCrispArc(ctx, p.x, p.y - 22, 22, 22, a0 - 0.9, a0 + 0.9, 1.6, PAL.steel3);
    } else if (p.parryT > parryHi) {
      ctx.save();
      ctx.globalAlpha = 0.35 * (1 - (p.parryT - parryHi) / Math.max(0.03, 0.3 - parryHi));
      drawCrispArc(ctx, p.x, p.y - 22, 28, 28, a0 - 1.0, a0 + 1.0, 2, PAL.steel2);
      ctx.restore();
    }
  }
  if (p.state === 'flip') {
    const k = clamp(p.flipT / 0.18, 0, 1);
    pixelRing(ctx, p.x, p.y - 20, 20 + k * 30, (20 + k * 30) * 0.72, p.form === 'ink' ? PAL.fox3 : PAL.petal3, 2, (1 - k) * 0.9, 0, 0);
  }
  if (p.state === 'charge' && p.chargeT > 0.12) {
    const k = clamp(p.chargeT / 0.44, 0, 1);
    pixelRing(ctx, p.x, p.y - 32, 20 + k * 16, (20 + k * 16) * 0.5, k >= 0.98 ? PAL.amber4 : PAL.steel3, 2, 0.4 + 0.5 * k, 0, 0);
    // sparks pulled inward
    for (let i = 0; i < 2; i++) {
      const a = time * 16 + i * 3.1;
      const d = 34 - k * 18;
      ctx.fillStyle = k > 0.7 ? PAL.amber4 : PAL.steel3;
      ctx.fillRect(Math.round(p.x + Math.cos(a) * d), Math.round(p.y - 32 + Math.sin(a) * d * 0.5), 2, 2);
    }
  }
  // Foot dust while running.
  if (p.moving && p.state === 'idle' && Math.floor(p.runT * 15) % 3 === 0) {
    ctx.fillStyle = 'rgba(123,163,191,0.42)';
    ctx.fillRect(Math.round(p.x - 8 - p.face * 3), Math.round(p.y - 1), 3, 1);
    ctx.fillRect(Math.round(p.x + 2 - p.face * 2), Math.round(p.y - 2), 2, 1);
  }
}

function pickBossFrame(b, time, A) {
  const idle = A.idle || A.fly;
  if (b.bossId === 'ink_crane') {
    const dive = A.dive || A.fly;
    if (b.dashT > 0) {
      const k = clamp(1 - b.dashT / 0.24, 0, 0.999);
      return dive[Math.min(dive.length - 1, Math.floor(k * dive.length))];
    }
    // During a dive wind-up the crane folds into the dive cutout, then dives.
    if (b.move === 'dive' && b.busy > 0.2) {
      const k = clamp(1 - b.busy / 1.4, 0, 0.999);
      return dive[Math.min(1, Math.floor(k * 2))];
    }
    const fly = A.fly;
    const fast = b.move === 'storm' || b.move === 'sweep' || b.move === 'feathers' || b.move === 'sweep2' || b.move === 'feathers2';
    return fly[Math.floor(time * (fast ? 17 : 12) + 1) % fly.length];
  }
  if (b.bossId === 'mirror_thief') {
    if (b.stance > 0 || b.move === 'stance') return (A.parry || A.cast || idle)[0];
    if (b.dashT > 0) return (A.dash && A.dash[1]) || A.atk1[1];
    if (b.move === 'rain' || b.move === 'rain2') return (A.cast && A.cast[3]) || idle[0];
    if (b.move === 'twin' || b.move === 'twin2') return (A.atk2 && A.atk2[2]) || A.atk1[2];
    if (b.move === 'burst') return (A.cast && A.cast[1]) || A.atk1[0];
    if (b.busy > 0.42 && b.state === 'idle') return A.atk1[0];
    if (b.busy > 0.06 && b.state === 'idle') return A.atk1[2];
    if (b.state === 'idle' && !b.stale) return A.run[Math.floor(time * 11) % A.run.length];
    return idle[Math.floor(time * 6.5) % idle.length];
  }
  // Bell Widow
  if (b.stunT > 0) return idle[0];
  if (b.busy > 0.42 && b.state === 'idle') {
    const w = A.windup;
    let k = clamp(1 - (b.busy - 0.42) / 0.55, 0, 0.999);
    k = Math.pow(k, 1.3);
    return w[Math.floor(k * w.length)];
  }
  if (b.busy > 0.06 && b.state === 'idle') {
    const st = A.strike;
    let k = clamp(1 - (b.busy - 0.06) / 0.4, 0, 0.999);
    k = 1 - Math.pow(1 - k, 1.7);
    return st[Math.floor(k * st.length)];
  }
  if (b.state === 'transition') return idle[Math.floor(time * 16) % idle.length];
  return idle[Math.floor(time * 4.4 + 0.5) % idle.length];
}

function drawBoss(ctx, b, game, time) {
  if (!b) return;
  const anim = sprites().anim;
  const def = b.def;
  const rage = b.phase === 1;
  const set = b.bossId === 'bell_widow' ? (rage ? anim.bell_widow_rage : anim.bell_widow)
    : b.bossId === 'ink_crane' ? (rage ? anim.ink_crane_rage : anim.ink_crane)
    : anim.thief;
  const frame = pickBossFrame(b, time, set);
  if (!frame) return;
  const bsc = bossScale(b.bossId);

  if (b.bossId === 'ink_crane') {
    const k = clamp(b.deathT / 1.8, 0, 1);
    drawShadow(ctx, b.x, b.y + 4, def.shadow * 1.1 * (1 - k * 0.6), def.shadow * 0.38, b.dead ? 0.22 : 0.46);
    if (b.dead) {
      const dis = getDissolve(frame);
      if (k > 0.08) {
        const idx = Math.min(dis.length - 1, Math.floor(((k - 0.08) / 0.9) * dis.length));
        drawSprite(ctx, { canvas: dis[idx], ax: frame.ax, ay: frame.ay }, b.x, b.y + 2 - k * 10, { scale: bsc });
      } else {
        drawSprite(ctx, frame, b.x, b.y + 2, { flip: b.face < 0, tint: frame.warm, tintAlpha: 0.6, scale: bsc });
      }
      return;
    }
    const tint = b.hitFlash > 0 ? frame.warm : rage ? frame.pink : (b.state === 'transition' && Math.floor(time * 22) % 2 === 0 ? frame.gold : null);
    const tintA = b.hitFlash > 0 ? Math.min(0.24, b.hitFlash * 4) : rage ? 0.12 : (b.state === 'transition' ? 0.35 : 0);
    const rcC = recoilOf(b);
    drawSprite(ctx, frame, b.x + (rcC ? rcC.x : 0), b.y + 2, { flip: b.face < 0, tint, tintAlpha: tintA, sx: rcC ? rcC.sx : 1, sy: rcC ? rcC.sy : 1, scale: bsc });
    if (b.state === 'transition') {
      const k2 = clamp(b.t / 1.35, 0, 1);
      pixelRing(ctx, b.x, b.y - 20, 44 + k2 * 120, (44 + k2 * 120) * 0.62, rage ? PAL.fox3 : PAL.verm4, 3, (1 - k2) * 0.9, 0, 0);
    }
    return;
  }

  if (b.bossId === 'mirror_thief') {
    const k = clamp(b.deathT / 1.8, 0, 1);
    if (b.dead) {
      drawShadow(ctx, b.x, b.y + 1, def.shadow * (1 - k * 0.6), def.shadow * 0.4 * (1 - k * 0.6), 0.3);
      const dis = getDissolve(set.idle[0]);
      if (k > 0.08) {
        const idx = Math.min(dis.length - 1, Math.floor(((k - 0.08) / 0.9) * dis.length));
        drawSprite(ctx, { canvas: dis[idx], ax: set.idle[0].ax, ay: set.idle[0].ay }, b.x, b.y - k * 12, { scale: bsc });
      } else drawSprite(ctx, set.idle[0], b.x, b.y, { flip: b.face < 0, tint: set.idle[0].warm, tintAlpha: 0.6, scale: bsc });
      return;
    }
    drawShadow(ctx, b.x, b.y + 1, def.shadow * 1.1, def.shadow * 0.42, 0.46);
    fillEllipseCrisp(ctx, b.x, b.y + 2, 46, 16, 'rgba(233,245,252,0.13)');
    fillEllipseCrisp(ctx, b.x, b.y + 2, 28, 10, 'rgba(233,245,252,0.12)');
    // Mirror halo behind the boss: a crisp broken ring with orbiting shards.
    const hk = time * 0.7;
    for (let i = 0; i < 8; i++) {
      const a = hk + (i / 8) * TAU;
      const rx = b.x + Math.cos(a) * 42, ry = b.y - 54 + Math.sin(a) * 15;
      ctx.fillStyle = i % 2 ? PAL.steel3 : PAL.steel2;
      ctx.fillRect(Math.round(rx) - 2, Math.round(ry) - 1, 4, 2);
      ctx.fillRect(Math.round(rx) - 1, Math.round(ry) - 3, 2, 6);
    }
    const blink = b.invuln > 0 && Math.floor(time * 24) % 2 === 0;
    const tint = b.hitFlash > 0 ? frame.warm : rage ? frame.pink : (b.state === 'transition' && Math.floor(time * 22) % 2 === 0 ? frame.gold : null);
    const tintA = b.hitFlash > 0 ? Math.min(0.24, b.hitFlash * 4) : rage ? 0.12 : (b.state === 'transition' ? 0.35 : 0);
    const rcT = recoilOf(b);
    drawSprite(ctx, frame, b.x + (rcT ? rcT.x : 0), b.y, { flip: b.face < 0, alpha: blink ? 0.6 : 1, tint, tintAlpha: tintA, sx: rcT ? rcT.sx : 1, sy: rcT ? rcT.sy : 1, scale: bsc });
    if (b.stance > 0) {
      const pulse = (game.settings && game.settings.reduced) ? 0.7 : 0.55 + 0.35 * Math.sin(time * 24);
      pixelRing(ctx, b.x, b.y - 36, 30, 36, PAL.steel4, 2, pulse, 0, 0);
      pixelRing(ctx, b.x, b.y - 36, 38, 44, PAL.petal3, 2, 0.3, 0, 0);
      for (let i = 0; i < 3; i++) {
        const a = time * 2.6 + (i / 3) * TAU;
        ctx.fillStyle = PAL.steel4;
        ctx.fillRect(Math.round(b.x + Math.cos(a) * 35) - 1, Math.round(b.y - 64 + Math.sin(a) * 8) - 1, 3, 3);
      }
    }
    if (rage) {
      for (let i = 0; i < 4; i++) {
        const a = time * 2.4 + i * 1.6;
        ctx.fillStyle = i % 2 ? PAL.petal3 : PAL.steel3;
        ctx.fillRect(Math.round(b.x + Math.cos(a) * 30), Math.round(b.y - 44 + Math.sin(a) * 12), 2, 2);
      }
    }
    if (b.state === 'transition') {
      const k2 = clamp(b.t / 1.35, 0, 1);
      pixelRing(ctx, b.x, b.y - 34, 36 + k2 * 110, (36 + k2 * 110) * 0.62, PAL.petal3, 3, (1 - k2) * 0.9, 0, 0);
    }
    return;
  }

  // Bell Widow
  const kd = clamp(b.deathT / 1.8, 0, 1);
  if (b.dead) {
    drawShadow(ctx, b.x, b.y + 2, def.shadow * (1 - kd * 0.5), def.shadow * 0.38 * (1 - kd * 0.5), 0.32);
    const dis = getDissolve(set.idle[0]);
    if (kd > 0.08) {
      const idx = Math.min(dis.length - 1, Math.floor(((kd - 0.08) / 0.9) * dis.length));
      drawSprite(ctx, { canvas: dis[idx], ax: set.idle[0].ax, ay: set.idle[0].ay }, b.x, b.y + 2 - kd * 8, { scale: bsc });
    } else drawSprite(ctx, set.idle[0], b.x, b.y + 2, { flip: b.face < 0, tint: set.idle[0].warm, tintAlpha: 0.6, scale: bsc });
    return;
  }
  drawShadow(ctx, b.x, b.y + 2, def.shadow, def.shadow * 0.38, 0.42);
  const transitionFlash = b.state === 'transition' && Math.floor(time * 26) % 2 === 0;
  const tint = b.hitFlash > 0 ? frame.warm : transitionFlash ? frame.gold : b.stunT > 0 ? frame.gold : rage ? frame.warm : null;
  const tintA = b.hitFlash > 0 ? Math.min(0.24, b.hitFlash * 4) : transitionFlash ? 0.45 : b.stunT > 0 ? 0.2 : rage ? 0.1 : 0;
  const rcW = recoilOf(b);
  drawSprite(ctx, frame, b.x + (rcW ? rcW.x : 0), b.y + 2, { flip: b.face < 0, tint, tintAlpha: tintA, sx: rcW ? rcW.sx : 1, sy: rcW ? rcW.sy : 1, scale: bsc });
  if (b.stunT > 0) {
    for (let i = 0; i < 4; i++) {
      const a = time * 7 + (i / 4) * TAU;
      ctx.fillStyle = i % 2 ? PAL.amber4 : PAL.paper;
      ctx.fillRect(Math.round(b.x + Math.cos(a) * 24) - 1, Math.round(b.y - 82 + Math.sin(a) * 6) - 1, 3, 3);
    }
  }
  if (b.state === 'transition') {
    const k = clamp(b.t / 1.35, 0, 1);
    pixelRing(ctx, b.x, b.y - 42, 40 + k * 124, (40 + k * 124) * 0.62, rage ? PAL.verm3 : PAL.amber3, 4, (1 - k), 0, 0);
    pixelRing(ctx, b.x, b.y - 42, 26 + k * 80, (26 + k * 80) * 0.62, PAL.paper, 2, (1 - k) * 0.7, 0, 0);
  }
}

// ---------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------

function drawPetalIcon(ctx, x, y, col, col2, empty = false) {
  const rows = [
    '..11..',
    '.1221.',
    '112211',
    '122221',
    '.1221.',
    '..11..',
  ];
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < 6; c++) {
      const ch = rows[r][c];
      if (ch === '.') continue;
      ctx.fillStyle = empty ? col : (ch === '1' ? col2 : col);
      ctx.fillRect(x + c * 2, y + r * 2, 2, 2);
    }
  }
}

function inkPlate(ctx, x, y, w, h, accent = PAL.amber3) {
  ctx.fillStyle = 'rgba(7,10,20,0.72)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = 'rgba(246,196,83,0.45)';
  ctx.fillRect(x, y + h - 1, w, 1);
  ctx.fillStyle = accent;
  ctx.fillRect(x, y, 2, h);
  ctx.fillStyle = 'rgba(255,240,184,0.75)';
  ctx.fillRect(x + 2, y, 2, 1);
}

function drawHud(ctx, game) {
  const p = game.player;
  if (!p) return;
  // Top-left: petals + Moonrise bar only. Above 8 petals the row wraps to a
  // second line inside a fixed 146px plate so it never touches the boss plate.
  const twoRow = p.maxHp > 8;
  const perRow = 8;
  const petalStep = 15;
  const hudW = 146;
  inkPlate(ctx, 6, 4, hudW, twoRow ? 58 : 38, PAL.verm3);
  for (let i = 0; i < p.maxHp; i++) {
    const filled = i < p.hp;
    const row = Math.floor(i / perRow), col = i % perRow;
    const px = 12 + col * petalStep, py = 6 + row * 15;
    drawPetalIcon(ctx, px, py, filled ? PAL.petal3 : PAL.steel1, filled ? PAL.petal2 : PAL.night3, !filled);
    if (filled) {
      ctx.fillStyle = PAL.petal4;
      ctx.fillRect(px + 4, py + 4, 2, 2);
    }
  }
  // Bloom / Moonrise gauge
  const bw = 86, bh = 4, bx = 13, by = twoRow ? 42 : 25;
  ctx.fillStyle = 'rgba(8,13,26,0.75)';
  ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
  ctx.fillStyle = PAL.night3;
  ctx.fillRect(bx, by, bw, bh);
  const frac = p.bloomT > 0 ? clamp(p.bloomT / 5.5, 0, 1) : clamp(p.bloom / 100, 0, 1);
  if (frac > 0) {
    ctx.fillStyle = p.bloomT > 0 ? PAL.amber3 : (p.bloom >= 100 ? PAL.petal4 : PAL.fox3);
    ctx.fillRect(bx, by, Math.round(bw * frac), bh);
    ctx.fillStyle = PAL.paper;
    ctx.fillRect(bx, by, Math.round(bw * frac), 1);
  }
  if (p.bloomT > 0) {
    drawText(ctx, `MOON ${p.bloomT.toFixed(1)}`, bx + bw + 8, by - 3, { size: 1, color: PAL.petal3, shadow: PAL.ink0 });
  } else if (p.bloom >= 100) {
    drawText(ctx, 'MOONRISE', bx + bw + 8, by - 3, { size: 1, color: PAL.petal4, shadow: PAL.ink0 });
  } else {
    drawText(ctx, 'MOONRISE', bx + bw + 8, by - 3, { size: 1, color: PAL.steel2, shadow: PAL.ink0 });
  }

  // Compact style chip (top-right): rank block + word + bar.
  {
    const score = p.style || 0;
    let ri = 0;
    for (let i = 0; i < STYLE_RANKS.length; i++) if (score >= STYLE_RANKS[i].min) ri = i;
    const cur = STYLE_RANKS[ri], next = STYLE_RANKS[ri + 1];
    const rcol = cur.color;
    const up = p.styleRankUp > 0;
    const px0 = W - 104, py0 = 4, pw0 = 98, ph0 = 38;
    inkPlate(ctx, px0, py0, pw0, ph0, PAL.amber3);
    ctx.fillStyle = 'rgba(8,13,26,0.78)';
    ctx.fillRect(px0 + 6, py0 + 5, 26, 24);
    if (up) {
      const fl = 0.55 + 0.45 * Math.sin(p.styleRankUp * 26);
      ctx.fillStyle = rcol;
      ctx.globalAlpha = fl; ctx.fillRect(px0 + 5, py0 + 4, 28, 26); ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(8,13,26,0.82)'; ctx.fillRect(px0 + 6, py0 + 5, 26, 24);
    }
    ctx.fillStyle = rcol;
    ctx.fillRect(px0 + 6, py0 + 28, 26, 2);
    drawText(ctx, cur.name, px0 + 19, py0 + 9, { size: 2, color: rcol, shadow: PAL.ink0, align: 'center' });
    drawText(ctx, cur.word, px0 + 38, py0 + 8, { size: 1, color: rcol, shadow: PAL.ink0 });
    // progress bar under word
    const bw2 = 52, bx0 = px0 + 38, by0 = py0 + 26;
    ctx.fillStyle = PAL.night3; ctx.fillRect(bx0, by0, bw2, 3);
    const frac = next ? clamp((score - cur.min) / (next.min - cur.min), 0, 1) : 1;
    ctx.fillStyle = rcol; ctx.fillRect(bx0, by0, Math.round(bw2 * frac), 3);
    ctx.fillStyle = 'rgba(255,248,236,0.75)'; ctx.fillRect(bx0, by0, Math.round(bw2 * frac), 1);
  }

  // Bottom-left: basic Cast + Form stance kit.
  {
    const castX = 12, castY = 298, cw = 30;
    ctx.fillStyle = 'rgba(8,13,26,0.82)';
    ctx.fillRect(castX - 2, castY - 2, cw + 4, cw + 4);
    ctx.fillStyle = p.castCd > 0 ? PAL.steel0 : PAL.amber2;
    ctx.fillRect(castX - 2, castY - 2, cw + 4, 1); ctx.fillRect(castX - 2, castY + cw + 1, cw + 4, 1);
    ctx.fillRect(castX - 2, castY - 2, 1, cw + 4); ctx.fillRect(castX + cw + 1, castY - 2, 1, cw + 4);
    // Crescent talisman glyph
    const gx = castX + 15, gy = castY + 15;
    const col = p.form === 'ink' ? PAL.fox3 : PAL.petal3;
    fillEllipseCrisp(ctx, gx, gy, 8, 8, col);
    fillEllipseCrisp(ctx, gx + 3, gy - 2, 7, 7, 'rgba(8,13,26,0.92)');
    ctx.fillStyle = PAL.paper;
    ctx.fillRect(gx - 5, gy - 1, 3, 2);
    // keycap
    ctx.fillStyle = PAL.ink0; ctx.fillRect(castX - 4, castY - 5, 11, 10);
    ctx.fillStyle = PAL.night3; ctx.fillRect(castX - 3, castY - 4, 9, 8);
    drawText(ctx, 'Q', castX + 1, castY - 3, { size: 1, color: PAL.amber3, align: 'center' });
    if (p.castCd > 0) {
      ctx.fillStyle = 'rgba(7,10,20,0.72)';
      const cMax = 1.0 * (1 - 0.15 * clamp(Number(((game.progress && game.progress.meta && game.progress.meta.castCd) || 0)), 0, 2));
      ctx.fillRect(castX, castY, cw, Math.round(cw * clamp(p.castCd / cMax, 0, 1)));
    }
    // Form stance pill
    const sx = 47, sy = 302, sw = 68, sh = 24;
    const ink = p.form === 'ink';
    ctx.fillStyle = 'rgba(8,13,26,0.82)';
    ctx.fillRect(sx - 2, sy - 2, sw + 4, sh + 4);
    ctx.fillStyle = ink ? PAL.fox1 : PAL.petal1;
    ctx.fillRect(sx - 2, sy - 2, sw + 4, 1); ctx.fillRect(sx - 2, sy + sh + 1, sw + 4, 1);
    ctx.fillRect(sx - 2, sy - 2, 1, sh + 4); ctx.fillRect(sx + sw + 1, sy - 2, 1, sh + 4);
    drawText(ctx, ink ? 'INK' : 'SAKURA', sx + 16, sy + 6, { size: 1, color: ink ? PAL.fox3 : PAL.petal3, shadow: PAL.ink0 });
    // keycap F
    ctx.fillStyle = PAL.ink0; ctx.fillRect(sx + 2, sy + 3, 10, 11);
    ctx.fillStyle = PAL.night3; ctx.fillRect(sx + 3, sy + 4, 8, 9);
    drawText(ctx, 'F', sx + 6, sy + 6, { size: 1, color: PAL.amber3, align: 'center' });
    drawText(ctx, ink ? '+DMG' : '+SPD', sx + 16, sy + 15, { size: 1, color: PAL.steel2 });
  }

  // Skills bottom-right
  const slots = game.progress.skills;
  if (slots.length) inkPlate(ctx, W - 20 - slots.length * 38, 311, slots.length * 38 + 8, 36, PAL.amber3);
  for (let i = 0; i < slots.length; i++) {
    const id = slots[i];
    const def = SKILLS[id];
    const icon = sprites().icons[id];
    if (!def || !icon) continue;
    const x = 640 - 16 - (slots.length - i) * 38, y = 317;
    ctx.fillStyle = 'rgba(8,13,26,0.8)';
    ctx.fillRect(x - 2, y - 2, 32, 32);
    ctx.drawImage(icon.small, x, y);
    const lvl = game.progress.lv[id] || 1;
    if (lvl > 1) {
      drawText(ctx, lvl === 2 ? 'II' : 'III', x + 26, y + 25, { size: 1, color: PAL.amber3, shadow: PAL.ink0, align: 'right' });
    }
    const maxCd = def.cd * (1 - 0.12 * (lvl - 1));
    const cd = p.cds[id] || 0;
    if (cd > 0) {
      const k = clamp(cd / maxCd, 0, 1);
      ctx.fillStyle = 'rgba(7,10,20,0.74)';
      ctx.fillRect(x, y, 28, Math.round(28 * k));
      drawText(ctx, String(Math.ceil(cd)), x + 14, y + 10, { size: 1, color: PAL.paper, shadow: PAL.ink0, align: 'center' });
    }
    // keycap
    ctx.fillStyle = PAL.ink0; ctx.fillRect(x - 3, y - 5, 11, 10);
    ctx.fillStyle = PAL.night3; ctx.fillRect(x - 2, y - 4, 9, 8);
    drawText(ctx, String(i + 1), x + 2, y - 3, { size: 1, color: PAL.amber3, align: 'center' });
  }

  // Clear banner (backed so it never floats over busy cobble)
  if (game.clearPhase === 'gates') {
    const pulse = game.settings.reduced ? 0.9 : 0.82 + 0.18 * Math.sin(game.clock * 4);
    inkPlate(ctx, W / 2 - 62, 200, 124, 20, PAL.amber3);
    drawText(ctx, 'CHOOSE A GATE', W / 2, 206, { size: 1, color: PAL.amber4, shadow: PAL.ink0, align: 'center', alpha: pulse });
  }

  // First-run onboarding prompts (small, floor-safe plate near bottom center)
  if (game.stageIndex === 0 && game.tutorialT > 0 && !game.stageIntro) {
    const msg = tutorialMessage(game);
    const tw = textWidth(msg, 1) + 20;
    inkPlate(ctx, Math.round(W / 2 - tw / 2), 284, tw, 18, PAL.steel2);
    drawText(ctx, msg, W / 2, 289, { size: 1, color: PAL.steel3, shadow: PAL.ink0, align: 'center' });
  }
  // Arena wave progress (top centre, clear of boss bar/HUD corners).
  if (game.kind === 'arena' && game.waves && game.waves.length && !game.boss) {
    const wv = clamp(Math.max(1, game.waveIndex), 1, game.waves.length);
    const wtxt = game.tutorialT > 0 ? 'TUTORIAL · READY' : game.awaitingClear || game.clearPhase === 'gates' ? 'ROOM CLEAR' : `WAVE ${wv} / ${game.waves.length}`;
    const ww = textWidth(wtxt, 1) + 20;
    inkPlate(ctx, Math.round(W / 2 - ww / 2), 6, ww, 17, PAL.amber3);
    drawText(ctx, wtxt, W / 2, 10, { size: 1, color: PAL.amber4, shadow: PAL.ink0, align: 'center' });
  }

  if (game.toast && game.toast.t > 0) {
    const a = clamp(game.toast.t / 0.4, 0, 1);
    const tw = textWidth(game.toast.text, 1) + 22;
    ctx.save(); ctx.globalAlpha = a;
    inkPlate(ctx, Math.round(W / 2 - tw / 2), 307, tw, 20, PAL.amber3);
    drawText(ctx, game.toast.text, W / 2, 313, { size: 1, color: game.toast.color || PAL.amber4, shadow: PAL.ink0, align: 'center' });
    ctx.restore();
  }

  // Boss bar
  const b = game.boss;
  if (b && game.clearPhase !== 'gates' && (!b.dead || b.deathT < 1.2) && !(game.stageIntro > 0.55 && game.kind === 'boss')) {
    const w = 228, x = (W - w) / 2 + 4, y = 15;
    inkPlate(ctx, (W - 332) / 2, 6, 332, 46, PAL.verm3);
    drawText(ctx, b.def.name, W / 2 + 4, y - 4, { size: 1, color: PAL.amber4, outline: PAL.ink0, align: 'center' });
    ctx.fillStyle = 'rgba(8,13,26,0.85)'; ctx.fillRect(x - 2, y + 10, w + 4, 10);
    ctx.fillStyle = PAL.night3; ctx.fillRect(x, y + 12, w, 6);
    const ratio = clamp(b.hp / b.maxHp, 0, 1);
    ctx.fillStyle = b.phase === 1 ? PAL.verm4 : PAL.verm3;
    ctx.fillRect(x, y + 12, Math.round(w * ratio), 6);
    ctx.fillStyle = b.phase === 1 ? PAL.amber4 : PAL.verm4;
    ctx.fillRect(x, y + 12, Math.round(w * ratio), 2);
    // 25% tick marks
    ctx.fillStyle = 'rgba(7,10,20,0.6)';
    for (let i = 1; i < 4; i++) ctx.fillRect(Math.round(x + (w * i) / 4), y + 12, 1, 6);
    // Guard/poise meter: label sits inside the plate, thicker bar.
    if (b.state !== 'transition' && !b.dead) {
      const gy = y + 20;
      drawText(ctx, 'GUARD', x - 38, gy + 1, { size: 1, color: b.stunT > 0 ? PAL.amber4 : PAL.steel2 });
      ctx.fillStyle = 'rgba(8,13,26,0.92)'; ctx.fillRect(x - 1, gy - 1, w + 2, 8);
      ctx.fillStyle = PAL.night3; ctx.fillRect(x, gy, w, 6);
      const pr = clamp((b.poise || 0) / (b.poiseMax || 170), 0, 1);
      ctx.fillStyle = b.stunT > 0 ? PAL.paper : PAL.amber3;
      ctx.fillRect(x, gy, Math.round(w * pr), 6);
      ctx.fillStyle = 'rgba(7,10,20,0.75)';
      for (let i = 1; i < 5; i++) ctx.fillRect(Math.round(x + (w * i) / 5), gy, 1, 6);
    }
    // Phase pips (2)
    for (let i = 0; i < 2; i++) {
      const px = x + w + 8 + i * 9, py = y + 13;
      ctx.fillStyle = i <= b.phase ? PAL.amber3 : PAL.night3;
      ctx.fillRect(px, py, 5, 6);
    }
    if (b.state === 'transition') {
      const a = (game.settings && game.settings.reduced) ? 0.8 : 0.6 + 0.4 * Math.sin(game.clock * 18);
      const tn = b.bossId === 'bell_widow' ? 'THE BELL RINGS DEEPER' : b.bossId === 'ink_crane' ? 'INK STORM' : 'THE MIRROR CRACKS';
      drawText(ctx, b.phase === 0 ? tn : 'ENRAGED', W / 2, y + 24, { size: 1, color: PAL.amber4, outline: PAL.ink0, align: 'center', alpha: a });
    }
  }
  if (b && game.bossCall && game.bossCall.t > 0 && !(game.breakT > 0) && game.clearPhase !== 'gates' && !(game.stageIntro > 0.55 && game.kind === 'boss')) {
    const a = Math.min(1, game.bossCall.t / 0.22);
    const cw2 = textWidth(game.bossCall.text, 1) + 26;
    ctx.save(); ctx.globalAlpha = a;
    inkPlate(ctx, Math.round(W / 2 - cw2 / 2), 54, cw2, 18, game.bossCall.color);
    drawText(ctx, game.bossCall.text, W / 2, 59, { size: 1, color: game.bossCall.color, outline: PAL.ink0, align: 'center' });
    ctx.restore();
  }
  if (game.breakT > 0 && b && !b.dead) {
    const a = Math.min(1, game.breakT / 0.2);
    const bw = 250, bx = (W - bw) / 2, by = 52;
    ctx.save(); ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(7,10,20,0.95)'; ctx.fillRect(bx, by, bw, 22);
    ctx.fillStyle = PAL.amber3; ctx.fillRect(bx, by, bw, 2); ctx.fillRect(bx, by + 20, bw, 2);
    drawDisplay(ctx, 'GUARD BROKEN', W / 2, by + 3, { scale: 2, color: PAL.amber4, outline: PAL.ink0, align: 'center' });
    ctx.restore();
  }

  // Stage intro banner
  if (game.stageIntro > 0) {
    const total = game.kind === 'boss' ? 2.4 : 1.8;
    const age = total - game.stageIntro;
    const alpha = age < 0.25 ? age / 0.25 : game.stageIntro < 0.45 ? game.stageIntro / 0.45 : 1;
    const region = game.region;
    const isBoss = game.kind === 'boss';
    const title = isBoss ? BOSSES[region.boss].name : region.arenaTitle;
    const sub = isBoss ? BOSSES[region.boss].sub : `${region.act} · ${region.name}`;
    if (alpha > 0) {
      ctx.save();
      ctx.globalAlpha = alpha;
      const w = Math.max(displayWidth(title, 2) + 56, textWidth(sub, 1) + 56);
      ctx.fillStyle = 'rgba(7,10,20,0.93)';
      ctx.fillRect(0, 50, W, 8);
      ctx.fillRect(Math.round(W / 2 - w / 2), 56, w, 54);
      ctx.fillStyle = isBoss ? PAL.verm3 : PAL.amber3;
      ctx.fillRect(Math.round(W / 2 - w / 2), 56, w, 2);
      ctx.fillStyle = PAL.amber1;
      ctx.fillRect(Math.round(W / 2 - w / 2), 109, w, 1);
      drawText(ctx, sub, W / 2, 62, { size: 1, color: isBoss ? PAL.verm4 : PAL.steel3, align: 'center' });
      drawDisplay(ctx, title, W / 2, 73, { scale: 2, color: PAL.paper, outline: PAL.ink0, align: 'center' });
      ctx.restore();
    }
  }


}

// ---------------------------------------------------------------------------
// Dialogue, draft, overlays, ending
// ---------------------------------------------------------------------------

function drawDialogue(ctx, game) {
  const d = game.dialogue;
  if (!d) return;
  const line = d.lines[d.i];
  ctx.fillStyle = 'rgba(7,10,20,0.45)';
  ctx.fillRect(0, 0, W, H);
  const x = 86, y = 248, w = 468, h = 84;
  panel(ctx, x, y, w, h, { fill: 'rgba(10,18,32,0.96)', border: PAL.amber2 });
  // Name plate tucked inside the panel
  const nw = textWidth(line.who, 1) + 14;
  ctx.fillStyle = PAL.verm2; ctx.fillRect(x + 10, y + 7, nw, 13);
  ctx.fillStyle = PAL.verm3; ctx.fillRect(x + 10, y + 7, nw, 1);
  ctx.fillStyle = PAL.verm0; ctx.fillRect(x + 10, y + 19, nw, 1);
  drawText(ctx, line.who, x + 18, y + 10, { size: 1, color: PAL.paper });

  // Portrait 64x64
  const px = x + 10, py = y + 24, pw = 60, ph = 54;
  ctx.fillStyle = PAL.ink0; ctx.fillRect(px, py, pw, ph);
  ctx.fillStyle = PAL.night2; ctx.fillRect(px + 2, py + 2, pw - 4, ph - 4);
  ctx.save();
  ctx.beginPath(); ctx.rect(px + 1, py + 1, pw - 2, ph - 2); ctx.clip();
  if (line.mark === 'fox') {
    ctx.drawImage(kikuPortrait(), px + 3, py + 1, 52, 52);
  } else if (line.mark === 'thief') {
    ctx.drawImage(thiefPortrait(), px + 3, py + 1, 52, 52);
  } else {
    ctx.drawImage(hinaPortrait(), px + 3, py + 1, 52, 52);
  }
  ctx.restore();
  ctx.fillStyle = PAL.amber1; ctx.fillRect(px, py, pw, 1); ctx.fillRect(px, py + ph - 1, pw, 1); ctx.fillRect(px, py, 1, ph); ctx.fillRect(px + pw - 1, py, 1, ph);

  // Text with typewriter
  const shown = line.text.slice(0, Math.floor(d.chars));
  const lines = wrapLines(line.text, w - 96, 1);
  const vis = wrapLines(shown, w - 96, 1);
  let ly = y + 28;
  const tx = x + 82;
  for (let i = 0; i < lines.length; i++) {
    if (i < vis.length) drawText(ctx, vis[i], tx, ly, { size: 1, color: PAL.paper, shadow: PAL.ink0 });
    ly += 12;
  }
  const done = d.chars >= line.text.length;
  ctx.fillStyle = PAL.night3; ctx.fillRect(x + 78, y + 24, 1, h - 34);
  if (done) {
    const blink = Math.floor(game.clock * 3) % 2 === 0;
    drawText(ctx, 'ENTER', x + w - 96, y + h - 13, { size: 1, color: blink ? PAL.amber3 : PAL.amber1 });
  }
  drawText(ctx, 'ESC SKIP', x + w - 12, y + h - 13, { size: 1, color: PAL.steel1, align: 'right' });
  // Progress dots
  for (let i = 0; i < d.lines.length; i++) {
    ctx.fillStyle = i === d.i ? PAL.amber3 : i < d.i ? PAL.steel1 : PAL.night3;
    ctx.fillRect(tx + i * 8, y + h - 10, 4, 4);
  }
}

function drawDraft(ctx, game) {
  const d = game.draft;
  if (!d) return;
  ctx.fillStyle = 'rgba(7,10,20,0.84)';
  ctx.fillRect(0, 0, W, H);
  // Faint glow behind the boon row (the court stays visible under it).
  ctx.fillStyle = 'rgba(246,196,83,0.05)';
  ctx.fillRect(0, 62, W, 232);
  const isBoss = game.kind === 'boss';
  drawDisplay(ctx, 'BOON OF THE MIRROR', W / 2, 20, { scale: 2, color: PAL.paper, outline: PAL.ink0, align: 'center' });
  drawText(ctx, isBoss ? 'THE GUARDIAN FALLS · ONE PICK STAYS WITH YOU' : 'CHOOSE A MEMORY · ONE PICK STAYS WITH YOU', W / 2, 48, { size: 1, color: PAL.amber3, align: 'center' });

  const cw = 160, ch = 204, gap = 18;
  const n = d.choices.length;
  const x0 = Math.round((W - (cw * n + gap * (n - 1))) / 2);
  for (let i = 0; i < n; i++) {
    const c = d.choices[i];
    const s = SKILLS[c.id];
    const icon = sprites().icons[c.id] || sprites().icons['fox-vigor'];
    const meta = SKILL_META[c.id] || ['KIKU', 'common'];
    const rarCol = meta[1] === 'duo' ? PAL.verm4 : meta[1] === 'epic' ? PAL.petal3 : meta[1] === 'rare' ? PAL.amber3 : PAL.steel3;
    const cur = game.progress.lv[c.id] || 0;
    const next = cur + 1;
    const selected = i === d.cursor;
    const cx = x0 + i * (cw + gap);
    const cy = 74 - (selected ? 6 : 0);
    // Card body: warm ink wash, lacquer frame and a lit emblem medallion.
    ctx.fillStyle = selected ? '#152742' : '#0d1930';
    ctx.fillRect(cx, cy, cw, ch);
    ctx.fillStyle = selected ? 'rgba(246,196,83,0.07)' : 'rgba(255,255,255,0.025)';
    ctx.fillRect(cx + 2, cy + 2, cw - 4, 86);
    ctx.fillStyle = 'rgba(7,10,20,0.62)';
    ctx.fillRect(cx, cy + ch - 26, cw, 26);
    // Tag band (rarity colour) + owner
    ctx.fillStyle = rarCol;
    ctx.fillRect(cx, cy, cw, 3);
    ctx.fillRect(cx + 10, cy + 11, 10, 10);
    drawText(ctx, s.tag, cx + 26, cy + 12, { size: 1, color: s.color });
    drawText(ctx, `${meta[1] === 'duo' ? 'DUO' : meta[0]}`, cx + cw - 10, cy + 12, { size: 1, color: rarCol, align: 'right' });
    // Emblem medallion (2x nearest pixel icon)
    ctx.fillStyle = 'rgba(5,8,18,0.72)';
    ctx.fillRect(cx + 15, cy + 26, cw - 30, 66);
    ctx.fillStyle = s.color;
    ctx.fillRect(cx + 15, cy + 26, cw - 30, 1); ctx.fillRect(cx + 15, cy + 91, cw - 30, 1);
    ctx.fillRect(cx + 15, cy + 26, 1, 66); ctx.fillRect(cx + cw - 16, cy + 26, 1, 66);
    ctx.fillStyle = 'rgba(255,240,184,0.12)';
    ctx.fillRect(cx + 17, cy + 28, cw - 34, 1);
    if (icon) ctx.drawImage(icon.small, Math.round(cx + cw / 2 - 28), cy + 34, 56, 56);
    // Name (auto-fit to card width)
    const nameSize = textWidth(s.name, 2) > cw - 8 ? 1 : 2;
    drawText(ctx, s.name, cx + cw / 2, nameSize === 2 ? cy + 96 : cy + 102, { size: nameSize, color: PAL.paper, outline: PAL.ink0, align: 'center' });
    // Divider
    ctx.fillStyle = PAL.steel0; ctx.fillRect(cx + 12, cy + 115, cw - 24, 1);
    ctx.fillStyle = s.color; ctx.fillRect(cx + 12, cy + 115, 22, 1);
    // Description + wrapped next-rank effect delta (fits inside the card)
    const lines = wrapLines(s.desc, cw - 24, 1);
    let ly = cy + 121;
    for (const ln of lines.slice(0, 3)) {
      drawText(ctx, ln, cx + 12, ly, { size: 1, color: PAL.steel3 });
      ly += 10;
    }
    for (const ln of wrapLines(draftRankEffect(c.id, next), cw - 24, 1).slice(0, 2)) {
      drawText(ctx, ln, cx + 12, ly + 1, { size: 1, color: s.color });
      ly += 10;
    }
    // Status (new / upgrade)
    const slotText = c.active ? `SLOT ${(game.progress.skills.indexOf(c.id) >= 0 ? game.progress.skills.indexOf(c.id) : game.progress.skills.length) + 1}` : '';
    const status = c.active ? (cur === 0 ? 'NEW · ' + slotText : `LEVEL ${cur} → ${next}`) : (cur === 0 ? 'NEW' : `LEVEL ${cur} → ${next}`);
    drawText(ctx, status, cx + 12, cy + ch - 19, { size: 1, color: c.active && cur === 0 ? PAL.amber3 : PAL.steel3 });
    // Level pips (next level count)
    for (let p = 0; p < 3; p++) {
      ctx.fillStyle = p < next ? s.color : PAL.night3;
      ctx.fillRect(cx + cw - 34 + p * 8, cy + ch - 17, 5, 5);
      if (p < next) { ctx.fillStyle = PAL.paper; ctx.fillRect(cx + cw - 34 + p * 8, cy + ch - 17, 5, 1); }
    }
    // Border
    ctx.fillStyle = selected ? PAL.amber3 : PAL.steel1;
    ctx.fillRect(cx, cy, cw, selected ? 2 : 1); ctx.fillRect(cx, cy + ch - 1, cw, selected ? 2 : 1);
    ctx.fillRect(cx, cy, selected ? 2 : 1, ch); ctx.fillRect(cx + cw - (selected ? 2 : 1), cy, selected ? 2 : 1, ch);
    if (selected) {
      ctx.fillStyle = PAL.amber4;
      ctx.fillRect(cx + 3, cy + 3, 3, 3); ctx.fillRect(cx + cw - 6, cy + 3, 3, 3);
      ctx.fillStyle = PAL.verm3;
      ctx.fillRect(cx + 4, cy + ch - 30, cw - 8, 1);
    }
    // Keycap
    ctx.fillStyle = 'rgba(8,13,26,0.85)'; ctx.fillRect(cx + 6, cy + 6, 14, 13);
    ctx.fillStyle = PAL.night3; ctx.fillRect(cx + 7, cy + 7, 12, 11);
    drawText(ctx, String(i + 1), cx + 13, cy + 9, { size: 1, color: selected ? PAL.amber3 : PAL.steel2, align: 'center' });
  }
  if (d.cursor < n) {
    // Cursor chevron under the chosen card.
    const cx = x0 + d.cursor * (cw + gap), my = 74 + ch + 3;
    ctx.fillStyle = PAL.amber3;
    ctx.fillRect(cx + cw / 2 - 6, my, 12, 2);
    ctx.fillRect(cx + cw / 2 - 4, my + 2, 8, 2);
    ctx.fillRect(cx + cw / 2 - 2, my + 4, 4, 2);
    ctx.fillStyle = PAL.paper;
    ctx.fillRect(cx + cw / 2 - 2, my, 4, 1);
  }
  drawText(ctx, '← → MOVE   ·   ENTER / 1-3 SELECT', W / 2, 318, { size: 1, color: PAL.paper, shadow: PAL.ink0, align: 'center' });
}

export function effectiveSkillCd(base, rank) {
  return (Number(base) || 0) * (1 - 0.12 * Math.max(0, (Number(rank) || 1) - 1));
}

export function buildArtEffect(id, n) {
  const rank = Math.max(1, n || 1), mul = 1 + 0.25 * (rank - 1);
  switch (id) {
    case 'petal-storm': return `DMG ${Math.round(24 * mul)} R${106 + 6 * (rank - 1)}`;
    case 'chain-draw': return `DMG ${Math.round(18 * mul)} RNG ${210 + 14 * (rank - 1)}`;
    case 'mirror-image': return `2x${Math.round(15 * mul)} DMG`;
    case 'glass-bell': return `STUN ${(1.5 + 0.15 * (rank - 1)).toFixed(2)}s R${108 + 5 * (rank - 1)}`;
    case 'foxfire-step': return `POOL ${4 + 2 * rank} DMG`;
    case 'ink-tide': return `DMG ${Math.round(22 * mul)} R${28 + 3 * (rank - 1)}`;
    case 'plum-rain': return `DMG ${Math.round(14 * mul)} R${40 + 3 * (rank - 1)}`;
    case 'sakura-guard': return `${2 + (rank - 1)} HIT${rank > 1 ? 'S' : ''} ${(4.1 + 0.1 * (rank - 1)).toFixed(1)}s`;
    case 'fox-swap': return `DMG ${Math.round(18 * mul)} RNG ${130 + 14 * (rank - 1)}`;
    case 'lotus-bloom': return `DMG ${Math.round(24 * mul)}`;
    case 'blade-flurry': return `${3 + (rank >= 3 ? 2 : 0)} BLADES ${Math.round(12 * mul)} DMG`;
    case 'thunder-seal': return `${2 + rank} TARGETS ${Math.round(18 * mul)} DMG`;
    case 'star-needle': return `3x${Math.round(13 * mul)} DMG · PIERCE 2`;
    case 'cinder-fan': return `5x${Math.round(11 * mul)} DMG · SLOW`;
    case 'mirror-bulwark': return `WARD ${1 + (rank >= 3 ? 1 : 0)} · ${Math.round(20 * mul)} DMG`;
    default: return `CD ${effectiveSkillCd(SKILLS[id] && SKILLS[id].cd, rank).toFixed(1)}s`;
  }
}

export function draftRankEffect(id, next) {
  const sk = SKILLS[id];
  if (!sk) return '';
  const n = Math.max(1, next || 1), mul = 1 + 0.25 * (n - 1);
  if (sk.kind === 'active') return `LV ${n}: ${buildArtEffect(id, n)} · CD ${effectiveSkillCd(sk.cd, n).toFixed(1)}s`;
  switch (id) {
    case 'twin-fang': return `LV ${n}: WAVE DMG ${10 + 5 * (n - 1)}`;
    case 'mirror-heart': return `LV ${n}: PARRY HEALS 1 · BLOOM +${22 + 8 * n}`;
    case 'long-reach': return `LV ${n}: REACH +${22 * n}%`;
    case 'wind-step': return `LV ${n}: +1 DASH · RECHARGE -${12 * n}%`;
    case 'fox-vigor': return `LV ${n}: +${n} MAX PETAL`;
    case 'moon-siphon': return `LV ${n}: MOON +${15 * n}% · +${(0.5 * n).toFixed(1)}s`;
    case 'quick-draw': return `LV ${n}: PARRY +${(0.02 * n).toFixed(2)}s`;
    case 'cleave-mastery': return `LV ${n}: CLEAVE +${15 * n}%`;
    case 'thorn-retaliate': return `LV ${n}: BURST ${12 + 6 * n} R${70 + 6 * n}`;
    case 'keen-edge': return `LV ${n}: ATTACK +${8 * n}% DMG`;
    case 'flow-state': return `LV ${n}: ART CD -${8 * n}%`;
    case 'moon-vow': return `LV ${n}: MOONRISE HEALS 1`;
    case 'dash-fang': return `LV ${n}: DASH ATK +${25 * n}%`;
    case 'parry-tempo': return `LV ${n}: PARRY -1s ART CD`;
    case 'tempest-bloom': return 'DUO: PETAL STORM HEALS 1';
    case 'mirror-barrage': return 'DUO: EACH ART +1 BLADE';
    case 'storm-seal': return 'DUO: THUNDER SEAL x2';
    default: return `LV ${n}`;
  }
}

export function tutorialMessage(game) {
  const step = game.tutorialStep || 0;
  if (step <= 0) return 'DOJO 1/6 · WASD MOVE · ENTER NEXT';
  if (step === 1) return 'DOJO 2/6 · J LIGHT CHAIN x3 · ENTER NEXT';
  if (step === 2) return 'DOJO 3/6 · K HEAVY TAP · HOLD K CLEAVE · ENTER NEXT';
  if (step === 3) return 'DOJO 4/6 · SPACE DASH · L PARRY · ENTER NEXT';
  if (step === 4) return 'DOJO 5/6 · Q CAST · F FORM · ENTER NEXT';
  return 'GOLD = PARRY · TEAL = DEFLECT · RED = DODGE ONLY · ENTER FINISH';
}

// Truthful build model shared by the pause inspector and the screen-reader
// live region: effective cooldowns, passive meanings, weapon and Mirror ranks.
export function buildModel(game) {
  const prog = game.progress || {};
  const slots = prog.skills || [];
  const lv = prog.lv || {};
  const meta = prog.meta || {};
  const arts = [0, 1, 2].map((i) => {
    const id = slots[i];
    if (!id || !SKILLS[id]) return { slot: i + 1, empty: true };
    const sk = SKILLS[id], rank = lv[id] || 1;
    return { slot: i + 1, id, name: sk.name, rank, cd: effectiveSkillCd(sk.cd, rank), desc: sk.desc, effect: buildArtEffect(id, rank) };
  });
  const passives = Object.keys(lv)
    .filter((id) => SKILLS[id] && SKILLS[id].kind === 'passive' && lv[id] > 0)
    .map((id) => ({ id, name: SKILLS[id].name, rank: lv[id], desc: SKILLS[id].desc, effect: draftRankEffect(id, lv[id]) }));
  const wid = meta.weapon || 'katana';
  const w = WEAPONS[wid] || WEAPONS.katana;
  const mirror = MIRROR_UPGRADES
    .filter((u) => Number(meta[u.id] || 0) > 0)
    .map((u) => ({ id: u.id, name: u.name, rank: Number(meta[u.id]), max: u.max, desc: u.desc }));
  const artsCount = slots.filter((id) => id && SKILLS[id]).length;
  const hp = game.player ? { hp: game.player.hp, max: game.player.maxHp } : null;
  return {
    arts, passives, weapon: { id: wid, name: w.name, desc: w.desc }, mirror, hp,
    artsCount, passiveCount: passives.length,
    footer: `ARTS ${artsCount}/3 · PASSIVES ${passives.length}`,
  };
}

function drawPause(ctx, game) {
  ctx.fillStyle = 'rgba(7,10,20,0.78)';
  ctx.fillRect(0, 0, W, H);
  const px = 30, py = 16, pw = 252, ph = 328;
  panel(ctx, px, py, pw, ph, { fill: 'rgba(11,19,34,0.97)' });
  drawDisplay(ctx, 'PAUSED', px + pw / 2, py + 12, { scale: 2, color: PAL.paper, outline: PAL.ink0, align: 'center' });
  ctx.fillStyle = PAL.verm3; ctx.fillRect(px + pw / 2 - 36, py + 34, 72, 2);
  const items = ['RESUME', 'RESTART FIGHT', 'SETTINGS', 'QUIT TO TITLE'];
  for (let i = 0; i < items.length; i++) {
    const y = py + 54 + i * 30;
    const on = i === game.overlayCursor;
    if (on) {
      ctx.fillStyle = 'rgba(122,26,42,0.55)'; ctx.fillRect(px + 18, y - 5, pw - 36, 24);
      ctx.fillStyle = PAL.verm3; ctx.fillRect(px + 18, y - 5, 3, 24);
      drawText(ctx, items[i], px + 34, y, { size: 2, color: PAL.paper, shadow: PAL.ink0 });
    } else {
      drawText(ctx, items[i], px + 34, y, { size: 2, color: PAL.steel2 });
    }
  }
  const hasArts = (game.progress.skills || []).length > 0;
  const lines = [
    'WASD MOVE · J ATTACK',
    'K HEAVY / HOLD CLEAVE',
    'Q CAST · L PARRY · SPACE DASH',
    hasArts ? 'F FORM · 1-3 ARTS · M MAP' : 'F FORM · M MAP',
    'ENTER SELECT · ESC RESUME',
  ];
  for (let i = 0; i < lines.length; i++) {
    drawText(ctx, lines[i], px + pw / 2, py + ph - 116 + i * 14, { size: 1, color: i === 4 ? PAL.steel2 : PAL.steel3, align: 'center' });
  }
  drawText(ctx, 'GOLD = PARRY · TEAL = DEFLECT · RED = DODGE', px + pw / 2, py + ph - 34, { size: 1, color: PAL.amber3, align: 'center' });
  // BUILD inspector (right): truthful per-skill rank effects + effective
  // cooldown, passive meanings (full, wrapped), weapon/Mirror/HP.
  const bx = 292, bw = 318, bottom = py + ph;
  panel(ctx, bx, py, bw, ph, { fill: 'rgba(11,19,34,0.97)', border: PAL.steel2 });
  drawDisplay(ctx, 'BUILD', bx + 14, py + 12, { scale: 2, color: PAL.paper, outline: PAL.ink0 });
  const model = buildModel(game);
  const hpTxt = model.hp ? `${model.hp.hp}/${model.hp.max}` : '-';
  const giltTxt = (game.progress.gilt || 0) > 0 ? ` · GILT ${game.progress.gilt}` : '';
  drawText(ctx, `HP ${hpTxt} · ${model.weapon.name}${giltTxt}`, bx + bw - 14, py + 17, { size: 1, color: PAL.steel2, align: 'right' });
  ctx.fillStyle = PAL.amber2; ctx.fillRect(bx + 14, py + 34, bw - 28, 1);
  let y = py + 40;
  const mirrorTxt = model.mirror.length
    ? 'MIRROR · ' + model.mirror.map((u) => `${u.name} ${u.rank}`).join(' · ')
    : 'MIRROR · NONE';
  for (const ln of wrapLines(mirrorTxt, bw - 28, 1).slice(0, 2)) { drawText(ctx, ln, bx + 14, y, { size: 1, color: PAL.steel1 }); y += 10; }
  y += 2;
  drawText(ctx, 'ARTS  (cooldown shown is effective)', bx + 14, y, { size: 1, color: PAL.amber3 }); y += 11;
  if (!model.artsCount) { drawText(ctx, 'NO ARTS YET · CLEAR A ROOM FOR A BOON', bx + 18, y, { size: 1, color: PAL.steel2 }); y += 13; }
  for (const a of model.arts) {
    if (a.empty) continue;
    const cdTxt = a.cd >= 10 ? a.cd.toFixed(0) : a.cd.toFixed(1).replace(/\.0$/, '');
    const eff = a.effect && a.effect.length > 24 ? buildArtEffect(a.id, a.rank) : a.effect;
    drawText(ctx, `${a.slot}. ${a.name.toUpperCase()} LV${a.rank} ${cdTxt}s · ${eff}`, bx + 18, y, { size: 1, color: PAL.paper }); y += 10;
    for (const ln of wrapLines(a.desc, bw - 46, 1).slice(0, 2)) { drawText(ctx, ln, bx + 26, y, { size: 1, color: PAL.steel2 }); y += 9; }
    y += 3;
  }
  drawText(ctx, 'PASSIVES', bx + 14, y, { size: 1, color: PAL.amber3 }); y += 11;
  if (!model.passives.length) { drawText(ctx, '— NONE YET —', bx + 18, y, { size: 1, color: PAL.steel1 }); y += 11; }
  else {
    const cols = model.passives.length >= 3 ? 2 : 1;
    const colW = cols === 2 ? (bw - 28 - 10) / 2 : bw - 30;
    const descLines = 2;
    const rowH = 10 + descLines * 9 + 2;
    for (let i = 0; i < model.passives.length; i++) {
      const half = Math.ceil(model.passives.length / 2);
      const col = cols === 2 ? (i < half ? 0 : 1) : 0;
      const row = cols === 2 && col === 1 ? i - half : i;
      const cx = bx + 14 + col * (colW + 10);
      const cy = y + row * rowH;
      const ps = model.passives[i];
      drawText(ctx, `${ps.name.toUpperCase()} LV${ps.rank}`, cx + 4, cy, { size: 1, color: PAL.steel3 });
      let py2 = cy + 10;
      for (const ln of wrapLines(ps.desc, colW - 4, 1).slice(0, descLines)) { drawText(ctx, ln, cx + 4, py2, { size: 1, color: PAL.steel2 }); py2 += 9; }
      if (cols === 1) y = py2 + 1;
    }
    if (cols === 2) y = y + Math.ceil(model.passives.length / 2) * rowH;
  }
  if (y < bottom - 22) {
    drawText(ctx, `PASSIVES STACK ALL RUN · ${model.footer}`, bx + bw / 2, bottom - 14, { size: 1, color: PAL.steel1, align: 'center' });
  }
}

function drawSettings(ctx, game) {
  ctx.fillStyle = 'rgba(7,10,20,0.78)';
  ctx.fillRect(0, 0, W, H);
  const px = 140, py = 66, pw = 360, ph = 224;
  panel(ctx, px, py, pw, ph, { fill: 'rgba(11,19,34,0.97)' });
  drawDisplay(ctx, 'SETTINGS', W / 2, py + 16, { scale: 2, color: PAL.paper, outline: PAL.ink0, align: 'center' });
  ctx.fillStyle = PAL.verm3; ctx.fillRect(px + pw / 2 - 36, py + 42, 72, 2);
  const s = game.settings;
  const rows = [
    ['SCREEN SHAKE', s.shake ? 'ON' : 'OFF', s.shake],
    ['REDUCED MOTION', s.reduced ? 'ON' : 'OFF', s.reduced],
    ['SOUND', s.sound ? 'ON' : 'OFF', s.sound],
    ['BACK', '', null],
  ];
  if (s.osReduced) drawText(ctx, 'SYSTEM REDUCED MOTION · SHAKE LOCKED OFF', W / 2, py + ph - 38, { size: 1, color: PAL.amber3, align: 'center' });
  for (let i = 0; i < rows.length; i++) {
    const y = py + 66 + i * 32;
    const on = i === game.overlayCursor;
    if (on) {
      ctx.fillStyle = 'rgba(122,26,42,0.55)'; ctx.fillRect(px + 24, y - 5, pw - 48, 24);
      ctx.fillStyle = PAL.verm3; ctx.fillRect(px + 24, y - 5, 3, 24);
    }
    drawText(ctx, rows[i][0], px + 42, y, { size: 2, color: on ? PAL.paper : PAL.steel2, shadow: on ? PAL.ink0 : null });
    if (rows[i][2] !== null) {
      ctx.fillStyle = rows[i][2] ? PAL.fox3 : PAL.steel0;
      ctx.fillRect(px + pw - 92, y + 2, 12, 12);
      drawText(ctx, rows[i][1], px + pw - 72, y, { size: 2, color: rows[i][2] ? PAL.fox3 : PAL.steel1 });
    }
  }
  drawText(ctx, '↑ ↓ MOVE  ·  ENTER TOGGLE  ·  ESC BACK', W / 2, py + ph - 20, { size: 1, color: PAL.steel1, align: 'center' });
}

function drawMirror(ctx, game) {
  const meta = (game.progress && game.progress.meta) || { moon: 0, vit: 0, parry: 0, hand: 0 };
  ctx.fillStyle = 'rgba(7,10,20,0.86)';
  ctx.fillRect(0, 0, W, H);
  const px = 116, py = 22, pw = 408, ph = 316;
  panel(ctx, px, py, pw, ph, { fill: 'rgba(11,19,34,0.97)', border: PAL.amber2 });
  drawDisplay(ctx, 'MIRROR OF NIGHT', W / 2, py + 8, { scale: 2, color: PAL.paper, outline: PAL.ink0, align: 'center' });
  drawText(ctx, `MOON SHARDS  ${meta.moon}`, W / 2, py + 32, { size: 1, color: PAL.amber4, align: 'center' });
  ctx.fillStyle = PAL.verm3; ctx.fillRect(px + pw / 2 - 54, py + 44, 108, 2);
  for (let i = 0; i < MIRROR_UPGRADES.length; i++) {
    const u = MIRROR_UPGRADES[i];
    const rank = Number(meta[u.id] || 0);
    const maxed = rank >= u.max;
    const cost = u.costs[rank];
    const can = !maxed && meta.moon >= cost;
    const y = py + 52 + i * 45;
    const on = i === game.overlayCursor;
    ctx.fillStyle = on ? 'rgba(42,64,96,0.72)' : 'rgba(8,13,26,0.62)';
    ctx.fillRect(px + 18, y, pw - 36, 40);
    ctx.fillStyle = on ? PAL.amber3 : PAL.steel1;
    ctx.fillRect(px + 18, y, 2, 40);
    drawText(ctx, u.name, px + 30, y + 5, { size: 1, color: on ? PAL.paper : PAL.steel3, shadow: PAL.ink0 });
    drawText(ctx, u.desc, px + 30, y + 16, { size: 1, color: PAL.steel2 });
    // rank pips
    for (let r = 0; r < u.max; r++) {
      ctx.fillStyle = PAL.ink0; ctx.fillRect(px + 29 + r * 10, y + 28, 8, 7);
      ctx.fillStyle = r < rank ? PAL.fox3 : PAL.steel1;
      ctx.fillRect(px + 30 + r * 10, y + 29, 6, 5);
      if (r < rank) { ctx.fillStyle = PAL.paper; ctx.fillRect(px + 30 + r * 10, y + 29, 6, 1); }
      else { ctx.fillStyle = PAL.steel3; ctx.fillRect(px + 30 + r * 10, y + 29, 6, 1); }
    }
    // cost / maxed
    if (maxed) drawText(ctx, 'MAX', px + pw - 30, y + 12, { size: 1, color: PAL.fox3, align: 'right' });
    else drawText(ctx, `${cost} MOON`, px + pw - 30, y + 12, { size: 1, color: can ? PAL.amber4 : PAL.verm3, align: 'right' });
  }
  drawText(ctx, '↑ ↓ MOVE  ·  ENTER BUY  ·  ESC BACK', W / 2, py + ph - 16, { size: 1, color: PAL.steel1, align: 'center' });
}

function drawConfirm(ctx, game) {
  const c = game.confirm || { title: 'ABANDON CURRENT RUN?', sub: '', cursor: 0 };
  ctx.fillStyle = 'rgba(7,10,20,0.82)';
  ctx.fillRect(0, 0, W, H);
  const pw = 360, ph = 132, px = (W - pw) / 2, py = 114;
  panel(ctx, px, py, pw, ph, { fill: 'rgba(11,19,34,0.98)', border: PAL.verm3 });
  drawText(ctx, c.title, W / 2, py + 16, { size: 2, color: PAL.paper, outline: PAL.ink0, align: 'center' });
  ctx.fillStyle = PAL.verm3; ctx.fillRect(W / 2 - 40, py + 38, 80, 2);
  drawText(ctx, c.sub, W / 2, py + 50, { size: 1, color: PAL.steel2, align: 'center' });
  const opts = ['NO · KEEP RUN', 'YES · ABANDON'];
  for (let i = 0; i < 2; i++) {
    const bw = 150, bx = W / 2 - bw - 6 + i * (bw + 12), by = py + 78;
    const on = (c.cursor || 0) === i;
    ctx.fillStyle = on ? (i === 1 ? 'rgba(122,26,42,0.92)' : 'rgba(42,64,96,0.92)') : 'rgba(8,13,26,0.9)';
    ctx.fillRect(bx, by, bw, 26);
    ctx.fillStyle = on ? (i === 1 ? PAL.verm4 : PAL.amber3) : PAL.steel1;
    ctx.fillRect(bx, by, bw, 2); ctx.fillRect(bx, by + 24, bw, 2); ctx.fillRect(bx, by, 2, 26); ctx.fillRect(bx + bw - 2, by, 2, 26);
    drawText(ctx, opts[i], bx + bw / 2, by + 9, { size: 1, color: on ? PAL.paper : PAL.steel2, align: 'center' });
  }
  drawText(ctx, '← → CHOOSE · ENTER CONFIRM · ESC CANCEL', W / 2, py + ph - 16, { size: 1, color: PAL.steel1, align: 'center' });
}

function drawDead(ctx, game) {
  ctx.fillStyle = 'rgba(7,10,20,0.86)';
  ctx.fillRect(0, 0, W, H);
  const px = 112, py = 80, pw = 416, ph = 204;
  // Broken mirror shards behind the card
  fillPolyCrisp(ctx, [[px - 26, py + 28], [px + 6, py + 8], [px + 10, py + 52], [px - 18, py + 84]], 'rgba(123,163,191,0.22)');
  fillPolyCrisp(ctx, [[px + pw + 24, py + 18], [px + pw - 4, py + 36], [px + pw + 4, py + 78], [px + pw + 34, py + 50]], 'rgba(169,205,230,0.18)');
  fillPolyCrisp(ctx, [[px - 34, py + 120], [px - 8, py + 104], [px - 2, py + 150], [px - 26, py + 168]], 'rgba(184,42,49,0.20)');
  // Lacquer card
  ctx.fillStyle = 'rgba(9,15,28,0.95)';
  ctx.fillRect(px, py, pw, ph);
  ctx.fillStyle = 'rgba(184,42,49,0.8)';
  ctx.fillRect(px, py, pw, 2); ctx.fillRect(px, py + ph - 2, pw, 2);
  ctx.fillRect(px, py, 2, ph); ctx.fillRect(px + pw - 2, py, 2, ph);
  ctx.fillStyle = PAL.amber2;
  ctx.fillRect(px + 4, py + 4, 12, 2); ctx.fillRect(px + pw - 16, py + 4, 12, 2);
  ctx.fillRect(px + 4, py + ph - 6, 12, 2); ctx.fillRect(px + pw - 16, py + ph - 6, 12, 2);
  // Red seal glyph + title
  fillPolyCrisp(ctx, [[px + 32, py + 20], [px + 46, py + 16], [px + 52, py + 34], [px + 40, py + 44], [px + 30, py + 34]], PAL.verm2);
  ctx.fillStyle = PAL.ink0; ctx.fillRect(px + 40, py + 22, 2, 14); ctx.fillRect(px + 36, py + 28, 10, 2);
  drawDisplay(ctx, 'YOU DIED', W / 2, py + 16, { scale: 3, color: PAL.verm4, outline: PAL.ink0, shadow: PAL.verm1 });
  ctx.fillStyle = PAL.verm3; ctx.fillRect(W / 2 - 72, py + 54, 144, 2);
  ctx.fillStyle = PAL.amber2; ctx.fillRect(W / 2 - 20, py + 56, 40, 1);
  drawText(ctx, 'THE RUN ENDS · THE MIRROR KEEPS WHAT YOU LEARNED', W / 2, py + 66, { size: 1, color: PAL.steel3, align: 'center' });
  // Stat boxes
  const tot = (game.progress && game.progress.meta && game.progress.meta.moon) || 0;
  const boxes = [
    ['MOON BANKED', `+${game.lastMoon || 0}`, PAL.amber4],
    ['MOON HELD', String(tot), PAL.amber3],
    ['DEPTH', `${Math.max(1, game.lastDepth || (game.progress.stage || 0) + 1)} / ${TOTAL_STAGES}`, PAL.steel3],
  ];
  for (let i = 0; i < 3; i++) {
    const bx = px + 26 + i * 122, by = py + 84, bw = 114, bh = 36;
    ctx.fillStyle = 'rgba(8,13,26,0.86)'; ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = PAL.steel0; ctx.fillRect(bx, by, bw, 1); ctx.fillRect(bx, by + bh - 1, bw, 1);
    ctx.fillRect(bx, by, 1, bh); ctx.fillRect(bx + bw - 1, by, 1, bh);
    drawText(ctx, boxes[i][0], bx + bw / 2, by + 6, { size: 1, color: PAL.steel2, align: 'center' });
    drawText(ctx, boxes[i][1], bx + bw / 2, by + 18, { size: 2, color: boxes[i][2], align: 'center' });
  }
  const a = (game.settings && game.settings.reduced) ? 0.94 : 0.88 + 0.12 * Math.sin(game.clock * 5);
  ctx.fillStyle = 'rgba(42,64,96,0.82)'; ctx.fillRect(W / 2 - 138, py + 132, 276, 28);
  ctx.fillStyle = PAL.amber3; ctx.fillRect(W / 2 - 138, py + 132, 276, 1); ctx.fillRect(W / 2 - 138, py + 159, 276, 1);
  drawText(ctx, 'ENTER · RETURN TO HALL', W / 2, py + 142, { size: 2, color: PAL.paper, outline: PAL.ink0, align: 'center', alpha: a });
  drawText(ctx, 'ESC · TITLE', W / 2, py + 174, { size: 1, color: PAL.steel3, align: 'center' });
}

// ---------------------------------------------------------------------------
// Scenes
// ---------------------------------------------------------------------------

function drawTitle(ctx, game) {
  ctx.drawImage(getBackground('title'), 0, 0);
  const t = game.clock;
  const still = Boolean(game.settings && game.settings.reduced);
  // Living light: slow lantern pulse + moon shimmer + drifting mist wisps.
  const pulse = still ? 0.5 : 0.5 + 0.5 * Math.sin(t * 1.6);
  ctx.save();
  ctx.globalAlpha = 0.10 + 0.08 * pulse;
  fillEllipseCrisp(ctx, 566, 46, 30, 24, '#ffe9a8');
  ctx.globalAlpha = 0.16 + 0.10 * pulse;
  fillEllipseCrisp(ctx, 566, 46, 14, 12, '#fff3c4');
  ctx.globalAlpha = 0.05 + 0.04 * pulse;
  fillEllipseCrisp(ctx, 302, 82, 112, 108, '#ffe9a8');
  ctx.restore();
  if (!still) {
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const mx = ((t * (6 + i * 3) + i * 240) % (W + 220)) - 110;
      ctx.globalAlpha = 0.06;
      fillEllipseCrisp(ctx, mx, 96 + i * 18, 70, 8, '#b4d3e6');
    }
    ctx.restore();
  }
  // The keeper on the crossbeam, breathing through her idle strip. Painted
  // key art already carries her, so the baked sprite only stands in on the
  // procedural fallback.
  if (!hasGeneratedBackground('title')) {
    drawShadow(ctx, 240, 314, 26, 7, 0.35);
    const idles = sprites().anim.hina_sakura.idle;
    const frame = idles[Math.floor(t * 5) % idles.length];
    drawSprite(ctx, frame, 240, 314);
  }
  // Falling petals (skipped under reduced motion).
  if (!still) for (const p of game.titlePetals) {
    const x = ((p.x + p.vx * t + Math.sin(t * p.sp + p.ph) * 18) % (W + 20) + (W + 20)) % (W + 20) - 10;
    const y = ((p.y + p.vy * t) % (H + 20) + (H + 20)) % (H + 20) - 10;
    ctx.fillStyle = p.col;
    ctx.fillRect(Math.round(x), Math.round(y), 3, 1);
    if (Math.sin(t * 2 + p.ph) > 0.3) ctx.fillRect(Math.round(x) + 1, Math.round(y) + 1, 1, 1);
  }
  // Logo panel: an ink wash with a cut corner and gold rule.
  ctx.fillStyle = 'rgba(6,9,20,0.88)';
  ctx.fillRect(18, 16, 250, 72);
  ctx.fillRect(268, 16, 10, 8);
  ctx.fillRect(14, 86, 254, 4);
  ctx.fillStyle = 'rgba(184,42,49,0.65)';
  ctx.fillRect(18, 16, 4, 74);
  ctx.fillStyle = PAL.amber1;
  ctx.fillRect(22, 86, 244, 1);
  // Big logotype with a vermilion drop shadow.
  drawDisplay(ctx, 'KAGAMI', 31, 21, { scale: 4, color: PAL.paper, outline: PAL.ink0, shadow: PAL.verm1 });
  // Vermilion hanko seal with a carved mirror mark.
  ctx.fillStyle = PAL.verm2; ctx.fillRect(230, 24, 32, 34);
  ctx.fillStyle = PAL.verm3; ctx.fillRect(230, 24, 32, 2);
  ctx.fillStyle = PAL.verm1; ctx.fillRect(230, 56, 32, 2);
  ctx.fillStyle = PAL.paper;
  ctx.fillRect(240, 32, 12, 2); ctx.fillRect(240, 40, 12, 2); ctx.fillRect(245, 30, 2, 22); ctx.fillRect(234, 37, 7, 2); ctx.fillRect(251, 45, 7, 2);
  ctx.fillStyle = PAL.paper; ctx.fillRect(234, 50, 2, 2); ctx.fillRect(255, 32, 2, 2);
  drawText(ctx, 'A MOON IN TWO WORLDS', 34, 60, { size: 1, color: PAL.steel3, shadow: PAL.ink0 });
  ctx.fillStyle = PAL.verm3; ctx.fillRect(34, 72, 58, 2);

  // Menu: rows compact to 28 px when 4 items exist; plate auto-sizes to the
  // longest label + sub-hint so CONTINUE never spills over the artwork.
  const items = game.titleItems;
  const stepY = items.length >= 4 ? 28 : 34;
  const startY = items.length >= 4 ? 164 : items.length > 2 ? 198 : 214;
  let y = startY;
  let maxRow = 0;
  for (const it of items) {
    const w = 64 - 26 + textWidth(it.label, 2) + (it.sub ? 12 + textWidth(it.sub, 1) : 0) + 14;
    if (w > maxRow) maxRow = w;
  }
  const plateW = Math.max(240, Math.ceil(maxRow));
  const plateH = items.length * stepY + 20;
  ctx.fillStyle = 'rgba(6,9,20,0.94)';
  ctx.fillRect(26, y - 18, plateW, plateH);
  ctx.fillRect(26 + plateW, y - 18, 8, 8);
  ctx.fillStyle = 'rgba(246,196,83,0.65)';
  ctx.fillRect(26, y - 18, 2, plateH);
  ctx.fillStyle = 'rgba(122,26,42,0.85)';
  ctx.fillRect(28, y - 18, plateW - 2, 2);
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const on = i === game.titleCursor;
    const rowH = stepY - 4;
    if (on) {
      // Selected row: ink plate, gold left rule and vermilion seal bullet.
      const selW = textWidth(it.label, 2) + (it.sub ? 12 + textWidth(it.sub, 1) : 0) + 56;
      ctx.fillStyle = 'rgba(42,20,32,0.92)'; ctx.fillRect(40, y - 5, Math.min(selW, plateW - 20), rowH);
      ctx.fillStyle = PAL.amber2; ctx.fillRect(40, y - 5, 2, rowH);
      ctx.fillStyle = PAL.verm2; ctx.fillRect(48, y + 3, 10, 10);
      ctx.fillStyle = PAL.amber3; ctx.fillRect(51, y + 6, 4, 4);
      ctx.fillStyle = PAL.paper; ctx.fillRect(52, y + 5, 2, 2);
    }
    drawText(ctx, it.label, 64, y, { size: 2, color: on ? PAL.paper : PAL.steel3, shadow: on ? PAL.ink0 : '#070a14' });
    if (on && it.sub) drawText(ctx, it.sub, 64 + textWidth(it.label, 2) + 12, y + 6, { size: 1, color: PAL.amber3, shadow: PAL.ink0 });
    y += stepY;
  }
  // Help footer scrim so artwork never cuts through the hint line.
  ctx.fillStyle = 'rgba(6,9,20,0.78)'; ctx.fillRect(24, 336, 220, 18);
  ctx.fillStyle = 'rgba(246,196,83,0.35)'; ctx.fillRect(24, 336, 220, 1);
  drawText(ctx, 'ENTER SELECT  ·  ↑↓ MOVE', 36, 341, { size: 1, color: PAL.steel2, shadow: PAL.ink0 });
  const tMeta = (game.save && game.save.meta) || (game.progress && game.progress.meta) || {};
  const tClears = (game.save && game.save.clears) || (game.progress && game.progress.clears) || 0;
  drawText(ctx, `MOON ${tMeta.moon || 0}  ·  CLEARS ${tClears}`, W - 30, 326, { size: 1, color: PAL.amber3, shadow: PAL.ink0, align: 'right' });
  drawText(ctx, 'v8.0  ·  MIRROR PACT', W - 30, 342, { size: 1, color: PAL.steel2, shadow: PAL.ink0, align: 'right' });

  if (game.overlay === 'settings') drawSettings(ctx, game);
  if (game.overlay === 'mirror') drawMirror(ctx, game);
  if (game.overlay === 'confirm') drawConfirm(ctx, game);
}



// ---------------------------------------------------------------------------
// Mirror Hall hub (6.7): walkable hub between runs with stations
// ---------------------------------------------------------------------------
function nearCol(id) { return id === 'gate' ? PAL.amber3 : id === 'mirror' ? PAL.steel3 : id === 'arsenal' ? PAL.verm4 : PAL.fox3; }
function drawHubStation(ctx, game, st, h, t) {
  const x = st.x, y = st.y;
  const near = h.near && h.near.id === st.id;
    // floor ring
    ctx.save();
    ctx.globalAlpha = near ? 0.95 : 0.5;
    pixelRing(ctx, x, y + 26, 40, 15, near ? PAL.paper : PAL.steel2, 2, near ? 1 : 0.7, 0, 0);
    ctx.restore();
    if (st.id === 'gate') {
      // Descent torii: full shrine gate with rope, lanterns and portal light.
      fillEllipseCrisp(ctx, x + 2, y + 31, 46, 13, 'rgba(4,7,14,0.7)');
      ctx.save();
      for (let i = 0; i < 4; i++) {
        ctx.globalAlpha = (near ? 0.2 : 0.12) + i * 0.045;
        ctx.fillStyle = i % 2 ? PAL.amber2 : PAL.amber3;
        ctx.fillRect(x - 24 + i * 4, y - 6 + i * 3, 48 - i * 8, 50 - i * 3);
      }
      ctx.restore();
      for (let i = 0; i < 4; i++) {
        const py = y + 12 - ((t * 16 + i * 13) % 40);
        ctx.globalAlpha = 0.6; ctx.fillStyle = i % 2 ? PAL.paper : PAL.amber4;
        ctx.fillRect(x - 10 + i * 7, Math.round(py), 2, 2); ctx.globalAlpha = 1;
      }
      // stone feet + steps
      ctx.fillStyle = PAL.ink0; ctx.fillRect(x - 36, y + 22, 14, 10); ctx.fillRect(x + 22, y + 22, 14, 10);
      ctx.fillStyle = PAL.steel1; ctx.fillRect(x - 34, y + 23, 10, 7); ctx.fillRect(x + 24, y + 23, 10, 7);
      ctx.fillStyle = PAL.steel3; ctx.fillRect(x - 34, y + 23, 10, 1); ctx.fillRect(x + 24, y + 23, 10, 1);
      // lacquer posts
      ctx.fillStyle = PAL.ink0; ctx.fillRect(x - 31, y - 32, 13, 58); ctx.fillRect(x + 18, y - 32, 13, 58);
      ctx.fillStyle = PAL.verm2; ctx.fillRect(x - 29, y - 30, 9, 54); ctx.fillRect(x + 20, y - 30, 9, 54);
      ctx.fillStyle = PAL.verm3; ctx.fillRect(x - 29, y - 30, 2, 52); ctx.fillRect(x + 20, y - 30, 2, 52);
      ctx.fillStyle = PAL.verm0; ctx.fillRect(x - 23, y - 30, 3, 52); ctx.fillRect(x + 26, y - 30, 3, 52);
      // lower tie beam
      ctx.fillStyle = PAL.ink0; ctx.fillRect(x - 36, y - 22, 72, 8);
      ctx.fillStyle = PAL.verm1; ctx.fillRect(x - 34, y - 21, 68, 6);
      ctx.fillStyle = PAL.amber3; ctx.fillRect(x - 34, y - 21, 68, 1);
      // upswept kasagi lintel
      ctx.fillStyle = PAL.ink0;
      ctx.fillRect(x - 42, y - 48, 84, 11);
      ctx.fillRect(x - 48, y - 52, 14, 6); ctx.fillRect(x + 34, y - 52, 14, 6);
      ctx.fillRect(x - 52, y - 55, 8, 5); ctx.fillRect(x + 44, y - 55, 8, 5);
      ctx.fillRect(x - 32, y - 36, 64, 4);
      ctx.fillStyle = PAL.verm2;
      ctx.fillRect(x - 40, y - 46, 80, 7);
      ctx.fillRect(x - 46, y - 50, 12, 4); ctx.fillRect(x + 34, y - 50, 12, 4);
      ctx.fillRect(x - 50, y - 53, 7, 3); ctx.fillRect(x + 43, y - 53, 7, 3);
      ctx.fillStyle = PAL.verm3; ctx.fillRect(x - 40, y - 46, 80, 2);
      ctx.fillRect(x - 30, y - 36, 60, 2);
      ctx.fillStyle = PAL.amber3;
      ctx.fillRect(x - 50, y - 53, 3, 2); ctx.fillRect(x + 47, y - 53, 3, 2);
      ctx.fillRect(x - 46, y - 50, 2, 2); ctx.fillRect(x + 44, y - 50, 2, 2);
      // shimenawa rope + shide
      for (let i = 0; i < 12; i++) {
        ctx.fillStyle = i % 2 ? PAL.amber2 : PAL.amber3;
        ctx.fillRect(x - 27 + i * 5, y - 31 + (i % 3 === 0 ? 1 : 0), 5, 3);
      }
      for (const sx of [-16, 6]) {
        ctx.fillStyle = PAL.paper;
        ctx.fillRect(x + sx, y - 29, 4, 3); ctx.fillRect(x + sx + 2, y - 26, 3, 3);
        ctx.fillRect(x + sx, y - 23, 4, 3); ctx.fillRect(x + sx + 2, y - 20, 3, 3);
      }
      // lanterns
      for (const lx of [-28, 27]) {
        ctx.fillStyle = PAL.ink0; ctx.fillRect(x + lx - 1, y - 31, 2, 7);
        ctx.fillStyle = PAL.verm3; ctx.fillRect(x + lx - 5, y - 25, 10, 11);
        ctx.fillStyle = PAL.amber4; ctx.fillRect(x + lx - 3, y - 22, 6, 5);
        ctx.fillStyle = PAL.verm4; ctx.fillRect(x + lx - 3, y - 15, 6, 2);
        fillEllipseCrisp(ctx, x + lx, y - 19, 9, 9, near ? 'rgba(255,233,168,0.24)' : 'rgba(255,233,168,0.13)');
      }
      // gold crest medallion on the lintel
      fillEllipseCrisp(ctx, x, y - 42, 7, 7, PAL.ink0);
      fillEllipseCrisp(ctx, x, y - 42, 5, 5, near ? PAL.paper : PAL.amber3);
      fillEllipseCrisp(ctx, x, y - 42, 2, 2, PAL.verm2);
      drawText(ctx, 'DESCENT', x, y - 68, { size: 1, color: near ? PAL.amber4 : PAL.paper, outline: PAL.ink0, align: 'center' });
    } else if (st.id === 'mirror') {
      // Ornate standing mirror on a shrine plinth.
      fillEllipseCrisp(ctx, x, y + 32, 34, 12, 'rgba(4,7,14,0.68)');
      ctx.save();
      ctx.globalAlpha = near ? 0.26 : 0.16;
      fillEllipseCrisp(ctx, x, y + 28, 26, 9, PAL.steel3);
      ctx.restore();
      // stepped plinth
      ctx.fillStyle = PAL.ink0; ctx.fillRect(x - 30, y + 16, 60, 16);
      ctx.fillStyle = PAL.amber1; ctx.fillRect(x - 28, y + 18, 56, 12);
      ctx.fillStyle = PAL.amber3; ctx.fillRect(x - 28, y + 18, 56, 2);
      ctx.fillStyle = PAL.verm1; ctx.fillRect(x - 28, y + 28, 56, 2);
      ctx.fillStyle = PAL.ink0; ctx.fillRect(x - 24, y + 10, 48, 8);
      ctx.fillStyle = PAL.steel1; ctx.fillRect(x - 22, y + 11, 44, 6);
      // side posts + crest
      ctx.fillStyle = PAL.ink0; ctx.fillRect(x - 22, y - 42, 6, 52); ctx.fillRect(x + 16, y - 42, 6, 52);
      ctx.fillStyle = PAL.amber2; ctx.fillRect(x - 20, y - 40, 3, 48); ctx.fillRect(x + 17, y - 40, 3, 48);
      fillPolyCrisp(ctx, [[x, y - 58], [x + 13, y - 46], [x, y - 40], [x - 13, y - 46]], PAL.ink0);
      fillPolyCrisp(ctx, [[x, y - 55], [x + 10, y - 46], [x, y - 42], [x - 10, y - 46]], PAL.amber2);
      fillPolyCrisp(ctx, [[x, y - 51], [x + 5, y - 46], [x, y - 44], [x - 5, y - 46]], PAL.verm2);
      // frame + glass
      ctx.fillStyle = PAL.ink0; ctx.fillRect(x - 17, y - 42, 34, 52);
      ctx.fillStyle = PAL.steel4; ctx.fillRect(x - 15, y - 40, 30, 48);
      ctx.fillStyle = PAL.steel1; ctx.fillRect(x - 15, y - 40, 30, 3);
      ctx.fillStyle = PAL.steel3; ctx.fillRect(x - 15, y - 40, 2, 46);
      ctx.fillStyle = PAL.night2; ctx.fillRect(x - 11, y - 36, 22, 40);
      ctx.fillStyle = PAL.night3; ctx.fillRect(x - 11, y - 36, 22, 16);
      // moon reflection in glass
      fillEllipseCrisp(ctx, x + 1, y - 22, 7, 7, 'rgba(255,233,168,0.82)');
      fillEllipseCrisp(ctx, x + 3, y - 24, 4, 4, PAL.paper);
      ctx.fillStyle = 'rgba(169,205,230,0.45)'; ctx.fillRect(x - 8, y - 12, 16, 2); ctx.fillRect(x - 5, y - 8, 10, 1);
      ctx.fillStyle = 'rgba(255,248,236,0.7)'; ctx.fillRect(x - 8, y - 28, 2, 12); ctx.fillRect(x + 7, y - 14, 1, 9);
      ctx.fillStyle = PAL.fox3; ctx.fillRect(x - 1, y - 2, 3, 3);
      // sparkles
      const tw = 0.5 + 0.5 * Math.sin(t * 2.4);
      ctx.fillStyle = tw > 0.5 ? PAL.paper : PAL.steel3;
      ctx.fillRect(x - 23, y - 36, 2, 2); ctx.fillRect(x + 23, y - 16, 2, 2); ctx.fillRect(x + 20, y - 46, 2, 2);
      drawText(ctx, 'MIRROR', x, y - 76, { size: 1, color: near ? PAL.amber4 : PAL.paper, outline: PAL.ink0, align: 'center' });
      if (near) drawText(ctx, 'SPEND MOON', x, y - 64, { size: 1, color: PAL.amber3, outline: PAL.ink0, align: 'center' });
    } else if (st.id === 'arsenal') {
      // Weapon rack with the three blades displayed.
      const wid = (game.progress && game.progress.meta && game.progress.meta.weapon) || 'katana';
      const wn = wid === 'fan' ? 'TESSEN FAN' : wid === 'odachi' ? 'ODACHI' : 'KATANA';
      fillEllipseCrisp(ctx, x, y + 30, 34, 11, 'rgba(4,7,14,0.68)');
      // back panel + posts
      ctx.fillStyle = PAL.ink0; ctx.fillRect(x - 32, y - 18, 64, 48);
      ctx.fillStyle = PAL.verm0; ctx.fillRect(x - 29, y - 15, 58, 42);
      ctx.fillStyle = PAL.verm1; ctx.fillRect(x - 29, y - 15, 58, 3);
      ctx.fillStyle = 'rgba(8,13,26,0.45)'; ctx.fillRect(x - 25, y - 10, 50, 32);
      ctx.fillStyle = PAL.ink0; ctx.fillRect(x - 35, y - 22, 10, 58); ctx.fillRect(x + 25, y - 22, 10, 58);
      ctx.fillStyle = PAL.amber1; ctx.fillRect(x - 33, y - 20, 6, 54); ctx.fillRect(x + 27, y - 20, 6, 54);
      ctx.fillStyle = PAL.amber3; ctx.fillRect(x - 33, y - 20, 2, 52); ctx.fillRect(x + 27, y - 20, 2, 52);
      ctx.fillStyle = PAL.ink0; ctx.fillRect(x - 38, y - 26, 76, 9);
      ctx.fillStyle = PAL.verm2; ctx.fillRect(x - 36, y - 24, 72, 6);
      ctx.fillStyle = PAL.amber3; ctx.fillRect(x - 36, y - 24, 72, 1);
      // three weapon silhouettes: katana left, fan centre, odachi right
      const glint = 0.6 + 0.4 * Math.sin(t * 3);
      // katana (left)
      ctx.fillStyle = wid === 'katana' ? PAL.paper : PAL.steel3;
      fillPolyCrisp(ctx, [[x - 19, y + 16], [x - 13, y - 32], [x - 10, y - 32], [x - 15, y + 16]], wid === 'katana' ? PAL.paper : PAL.steel3);
      ctx.fillStyle = PAL.amber3; ctx.fillRect(x - 22, y + 12, 11, 3);
      ctx.fillStyle = PAL.ink1; ctx.fillRect(x - 17, y + 15, 3, 10);
      if (wid === 'katana') fillEllipseCrisp(ctx, x - 15, y - 12, 12, 26, `rgba(255,248,236,${0.25 * glint})`);
      // tessen fan (centre)
      fillPolyCrisp(ctx, [[x, y - 2], [x - 13, y - 22], [x - 8, y - 30], [x, y - 33], [x + 8, y - 30], [x + 13, y - 22]], wid === 'fan' ? PAL.petal3 : PAL.petal2);
      fillPolyCrisp(ctx, [[x, y - 2], [x - 7, y - 21], [x, y - 26], [x + 7, y - 21]], wid === 'fan' ? PAL.paper : PAL.petal1);
      ctx.fillStyle = PAL.verm2;
      for (let i = -2; i <= 2; i++) { ctx.fillRect(x - 1, y - 9, 2, 1); ctx.fillRect(x + i * 5 - 1, y - 20, 2, 2); }
      ctx.fillStyle = PAL.amber3; ctx.fillRect(x - 1, y - 2, 3, 14);
      if (wid === 'fan') fillEllipseCrisp(ctx, x, y - 16, 15, 17, `rgba(255,201,214,${0.3 * glint})`);
      // odachi (right)
      ctx.fillStyle = PAL.ink0; fillPolyCrisp(ctx, [[x + 10, y + 16], [x + 19, y - 38], [x + 26, y - 38], [x + 18, y + 16]], PAL.ink0);
      fillPolyCrisp(ctx, [[x + 12, y + 15], [x + 21, y - 36], [x + 24, y - 36], [x + 16, y + 15]], wid === 'odachi' ? PAL.paper : PAL.steel3);
      ctx.fillStyle = PAL.verm3; ctx.fillRect(x + 9, y + 12, 13, 3);
      ctx.fillStyle = PAL.ink1; ctx.fillRect(x + 14, y + 15, 4, 11);
      if (wid === 'odachi') fillEllipseCrisp(ctx, x + 19, y - 14, 12, 28, `rgba(214,234,248,${0.28 * glint})`);
      // base board
      ctx.fillStyle = PAL.ink0; ctx.fillRect(x - 32, y + 28, 64, 6);
      ctx.fillStyle = PAL.amber1; ctx.fillRect(x - 30, y + 29, 60, 3);
      drawText(ctx, 'ARSENAL', x, y - 58, { size: 1, color: near ? PAL.amber4 : PAL.paper, outline: PAL.ink0, align: 'center' });
      drawText(ctx, wn, x, y - 45, { size: 1, color: near ? PAL.amber3 : PAL.steel3, outline: PAL.ink0, align: 'center' });
    } else if (st.id === 'kiku') {
      // Kiku: seated white fox spirit on a shrine cushion.
      fillEllipseCrisp(ctx, x, y + 32, 34, 11, 'rgba(4,7,14,0.68)');
      ctx.save();
      ctx.globalAlpha = near ? 0.24 : 0.14;
      fillEllipseCrisp(ctx, x, y + 26, 24, 9, PAL.fox3);
      ctx.restore();
      // pedestal + red cushion
      ctx.fillStyle = PAL.ink0; ctx.fillRect(x - 28, y + 20, 56, 13);
      ctx.fillStyle = PAL.steel1; ctx.fillRect(x - 26, y + 21, 52, 10);
      ctx.fillStyle = PAL.steel3; ctx.fillRect(x - 26, y + 21, 52, 2);
      ctx.fillStyle = PAL.verm1; ctx.fillRect(x - 23, y + 15, 46, 7);
      ctx.fillStyle = PAL.verm3; ctx.fillRect(x - 23, y + 15, 46, 2);
      // curling tail behind
      fillEllipseCrisp(ctx, x + 21, y - 2, 10, 18, PAL.paper);
      fillEllipseCrisp(ctx, x + 24, y - 12, 9, 9, PAL.paper);
      fillEllipseCrisp(ctx, x + 27, y - 16, 6, 6, PAL.petal2);
      fillEllipseCrisp(ctx, x + 21, y - 4, 5, 12, PAL.steel4);
      // robe/body
      fillEllipseCrisp(ctx, x, y + 6, 19, 17, PAL.paper);
      fillEllipseCrisp(ctx, x + 4, y + 8, 15, 14, PAL.steel4);
      // haori collar + red bib
      fillPolyCrisp(ctx, [[x - 16, y - 6], [x - 4, y + 12], [x, y + 8], [x - 9, y - 10]], PAL.verm2);
      fillPolyCrisp(ctx, [[x + 16, y - 6], [x + 4, y + 12], [x, y + 8], [x + 9, y - 10]], PAL.verm3);
      fillPolyCrisp(ctx, [[x - 7, y + 1], [x + 7, y + 1], [x + 4, y + 10], [x - 4, y + 10]], PAL.verm2);
      ctx.fillStyle = PAL.amber3; ctx.fillRect(x - 2, y + 3, 4, 4);
      ctx.fillStyle = PAL.amber4; ctx.fillRect(x - 1, y + 4, 2, 2);
      // fox head
      fillPolyCrisp(ctx, [[x - 16, y - 22], [x - 22, y - 50], [x - 4, y - 34]], PAL.ink0);
      fillPolyCrisp(ctx, [[x + 16, y - 22], [x + 22, y - 50], [x + 4, y - 34]], PAL.ink0);
      fillPolyCrisp(ctx, [[x - 15, y - 25], [x - 19, y - 45], [x - 6, y - 34]], PAL.paper);
      fillPolyCrisp(ctx, [[x + 15, y - 25], [x + 19, y - 45], [x + 6, y - 34]], PAL.paper);
      fillPolyCrisp(ctx, [[x - 14, y - 29], [x - 16, y - 40], [x - 9, y - 34]], PAL.petal2);
      fillPolyCrisp(ctx, [[x + 14, y - 29], [x + 16, y - 40], [x + 9, y - 34]], PAL.petal2);
      fillEllipseCrisp(ctx, x, y - 23, 18, 15, PAL.ink0);
      fillEllipseCrisp(ctx, x, y - 23, 16, 13, PAL.paper);
      fillEllipseCrisp(ctx, x + 5, y - 20, 11, 11, PAL.steel4);
      fillEllipseCrisp(ctx, x, y - 15, 7, 6, PAL.paper);
      // closed serene eyes + brows
      ctx.fillStyle = PAL.ink1;
      ctx.fillRect(x - 12, y - 25, 8, 2); ctx.fillRect(x + 5, y - 25, 8, 2);
      ctx.fillStyle = PAL.fox3;
      ctx.fillRect(x - 10, y - 23, 2, 2); ctx.fillRect(x + 9, y - 23, 2, 2);
      // vermilion markings + nose
      ctx.fillStyle = PAL.verm3; ctx.fillRect(x - 1, y - 35, 3, 6); ctx.fillRect(x - 9, y - 21, 4, 2); ctx.fillRect(x + 6, y - 21, 4, 2);
      ctx.fillStyle = PAL.ink1; ctx.fillRect(x - 2, y - 17, 4, 3);
      ctx.fillRect(x - 4, y - 13, 3, 1); ctx.fillRect(x + 1, y - 13, 3, 1);
      // floating ofuda charm
      const fy = y - 44 + Math.sin(t * 1.6) * 2;
      ctx.fillStyle = PAL.ink0; ctx.fillRect(x + 26, Math.round(fy), 10, 15);
      ctx.fillStyle = PAL.paper; ctx.fillRect(x + 27, Math.round(fy) + 1, 8, 13);
      ctx.fillStyle = PAL.verm3; ctx.fillRect(x + 30, Math.round(fy) + 3, 2, 7); ctx.fillRect(x + 29, Math.round(fy) + 5, 4, 1);
      drawText(ctx, 'KIKU', x, y - 58, { size: 1, color: near ? PAL.amber4 : PAL.paper, outline: PAL.ink0, align: 'center' });
    }
  }

function drawHub(ctx, game) {
  const h = game.hub || { x: 320, y: 300, face: 1, moving: false, runT: 0, near: null, msg: null };
  const t = game.clock;
  ctx.fillStyle = PAL.night0; ctx.fillRect(0, 0, W, H);
  paintBg(ctx, 'sanctumBoss');
  ctx.fillStyle = 'rgba(7,10,20,0.44)';
  ctx.fillRect(0, 0, W, H);
  // Soft stage vignette at the very edges
  ctx.fillStyle = 'rgba(7,10,20,0.35)';
  ctx.fillRect(0, 0, W, 8); ctx.fillRect(0, H - 8, W, 8); ctx.fillRect(0, 0, 8, H); ctx.fillRect(W - 8, 0, 8, H);
  // ambient dust (static/removed under reduced motion)
  const hubStill = Boolean(game.settings && game.settings.reduced);
  if (!hubStill) for (let i = 0; i < 12; i++) {
    const px = (i * 173 + t * (8 + i % 3 * 4)) % W;
    const py = 70 + ((i * 97) % 230) + Math.sin(t * 0.7 + i) * 6;
    ctx.fillStyle = i % 3 === 0 ? PAL.petal3 : PAL.steel2;
    ctx.globalAlpha = 0.45; ctx.fillRect(Math.round(px), Math.round(py), 1, 1); ctx.globalAlpha = 1;
  }
  const stations = game.HUB_STATIONS || [];
  // Keeper in the hall, depth-sorted with the station props.
  const setA = sprites().anim.hina_sakura;
  const fr = h.moving ? setA.run[Math.floor((h.runT || 0) * 11) % setA.run.length] : (hubStill ? setA.idle[0] : setA.idle[Math.floor(t * 5) % setA.idle.length]);
  const drawKeeper = () => {
    drawShadow(ctx, h.x, h.y + 1, 13, 5, 0.5);
    drawSprite(ctx, fr, h.x, h.y, { flip: h.face < 0, scale: ACTOR_SCALE.hero });
  };
  // Stations whose ground line is behind the keeper are painted first; the
  // remaining ones are painted after so she can walk behind them.
  for (const st of stations) if (st.y + 24 < h.y) drawHubStation(ctx, game, st, h, t);
  drawKeeper();
  for (const st of stations) if (st.y + 24 >= h.y) drawHubStation(ctx, game, st, h, t);
  // Opaque interact prompt plate, anchored above the help bar and never over the actor.
  if (!h.near && !h.msg) {
    const hint = 'WALK TO DESCENT · ENTER TO BEGIN';
    const hw2 = textWidth(hint, 1) + 30;
    const hx = Math.round(W / 2 - hw2 / 2), hy = H - 52;
    ctx.fillStyle = 'rgba(8,13,26,0.92)'; ctx.fillRect(hx - 2, hy - 2, hw2 + 4, 21);
    ctx.fillStyle = PAL.ink0; ctx.fillRect(hx, hy, hw2, 17);
    ctx.fillStyle = PAL.steel2; ctx.fillRect(hx, hy, hw2, 2); ctx.fillRect(hx, hy + 15, hw2, 2);
    drawText(ctx, hint, W / 2, hy + 5, { size: 1, color: PAL.steel3, align: 'center' });
  }
  if (h.near && !h.msg) {
    const pmap = { gate: 'BEGIN RUN', mirror: 'OPEN MIRROR', arsenal: 'CHANGE BLADE', kiku: 'TALK TO KIKU' };
    const ptxt = `ENTER  ·  ${pmap[h.near.id] || h.near.label}`;
    const pw = textWidth(ptxt, 1) + 30;
    const pxp = Math.round(W / 2 - pw / 2), pyp = H - 52;
    ctx.fillStyle = 'rgba(8,13,26,0.96)';
    ctx.fillRect(pxp - 2, pyp - 2, pw + 4, 21);
    ctx.fillStyle = PAL.ink0; ctx.fillRect(pxp, pyp, pw, 17);
    ctx.fillStyle = nearCol(h.near.id);
    ctx.fillRect(pxp, pyp, pw, 2); ctx.fillRect(pxp, pyp + 15, pw, 2);
    drawText(ctx, ptxt, W / 2, pyp + 5, { size: 1, color: PAL.paper, align: 'center' });
  }

  // header + status (plates sized to their text)
  const hsub = 'BETWEEN RUNS · SPEND MOON · CHOOSE A BLADE';
  const hw = Math.max(displayWidth('THE MIRROR HALL', 2) + 48, textWidth(hsub, 1) + 28, 196);
  inkPlate(ctx, Math.round(W / 2 - hw / 2), 8, hw, 46, PAL.amber3);
  drawDisplay(ctx, 'THE MIRROR HALL', W / 2, 12, { scale: 2, color: PAL.paper, outline: PAL.ink0, align: 'center' });
  drawText(ctx, hsub, W / 2, 37, { size: 1, color: PAL.amber3, align: 'center' });
  const meta = (game.progress && game.progress.meta) || { moon: 0 };
  const wid = meta.weapon || 'katana';
  const wn = wid === 'fan' ? 'TESSEN FAN' : wid === 'odachi' ? 'ODACHI' : 'KATANA';
  inkPlate(ctx, 8, 8, 148, 36, PAL.steel2);
  drawText(ctx, `MOON ${meta.moon || 0}  ·  CLEARS ${(game.progress && game.progress.clears) || 0}`, 16, 14, { size: 1, color: PAL.amber4, shadow: PAL.ink0 });
  drawText(ctx, `BLADE  ${wn}`, 16, 27, { size: 1, color: PAL.steel3, shadow: PAL.ink0 });
  const bhelp = 'WASD MOVE · ENTER INTERACT · ESC TITLE';
  const bw = textWidth(bhelp, 1) + 26;
  inkPlate(ctx, W - bw - 8, H - 28, bw, 20, PAL.steel2);
  drawText(ctx, bhelp, W - bw / 2 - 8, H - 23, { size: 1, color: PAL.steel3, shadow: PAL.ink0, align: 'center' });

  // Kiku / Arsenal message panel (Kiku gets her portrait in hub talk too)
  if (h.msg) {
    const isKiku = h.msg.who === 'KIKU';
    const pw = 360;
    const tx0 = isKiku ? 66 : 16;
    const lines = wrapLines(h.msg.text, pw - tx0 - 22, 1).slice(0, 4);
    const ph = Math.max(isKiku ? 60 : 44, 30 + lines.length * 12 + 18);
    const nearGate = h.x > 280 && h.x < 380;
    const px = nearGate ? Math.round(W / 2 - pw / 2) : (h.x > 320 ? 16 : W - pw - 16);
    const py = nearGate ? 250 : Math.max(120, 300 - ph);
    panel(ctx, px, py, pw, ph, { fill: 'rgba(10,18,32,0.98)', border: PAL.amber2 });
    ctx.fillStyle = PAL.verm2; ctx.fillRect(px + 10, py + 7, textWidth(h.msg.who, 1) + 14, 13);
    drawText(ctx, h.msg.who, px + 17, py + 10, { size: 1, color: PAL.paper });
    let tx = px + 16;
    if (isKiku) {
      const psz = 38;
      ctx.fillStyle = PAL.ink0; ctx.fillRect(px + 12, py + 24, psz + 2, psz + 2);
      ctx.drawImage(kikuPortrait(), px + 13, py + 25, psz, psz);
      ctx.fillStyle = PAL.amber1; ctx.fillRect(px + 12, py + 24, psz + 2, 1); ctx.fillRect(px + 12, py + 24 + psz + 1, psz + 2, 1);
      ctx.fillRect(px + 12, py + 24, 1, psz + 2); ctx.fillRect(px + 12 + psz + 1, py + 24, 1, psz + 2);
      tx = px + 12 + psz + 12;
    }
    let ly = py + 30;
    for (const ln of lines) { drawText(ctx, ln, tx, ly, { size: 1, color: PAL.steel3 }); ly += 12; }
    drawText(ctx, 'ENTER / ESC', px + pw - 12, py + ph - 14, { size: 1, color: PAL.steel1, align: 'right' });
  }
  // overlays handled by drawFrame hook
}

function drawEnding(ctx, game) {
  const t = game.endingT;
  const still = Boolean(game.settings && game.settings.reduced);
  // Bespoke dawn-after-the-mirror scene: night bands, returning moon disc made
  // of mended glass, mirrored water, and the keeper at rest.
  const sky = ['#080d1c', '#0a1022', '#101a32', '#172744', '#213658', '#2f496f'];
  ctx.fillStyle = '#0b1326'; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < sky.length; i++) {
    ctx.fillStyle = sky[i];
    ctx.fillRect(0, i * 38, W, 40);
  }
  // Stars
  for (let i = 0; i < 46; i++) {
    const sx = (i * 137 + 29) % W, sy = (i * 53 + 11) % 170;
    const tw = still ? 0.7 : 0.4 + 0.6 * Math.abs(Math.sin(game.clock * (0.7 + (i % 5) * 0.3) + i));
    ctx.globalAlpha = tw * 0.7; ctx.fillStyle = i % 4 === 0 ? PAL.amber4 : PAL.steel3;
    ctx.fillRect(sx, sy, i % 7 === 0 ? 2 : 1, i % 7 === 0 ? 2 : 1);
  }
  ctx.globalAlpha = 1;
  // Distant shrine ridge + torii silhouette on the horizon
  for (let i = 0; i < 7; i++) {
    const hx = 30 + i * 96, hh = 26 + ((i * 37) % 32);
    fillPolyCrisp(ctx, [[hx, 226], [hx + 48, 226 - hh], [hx + 104, 226]], 'rgba(12,20,38,0.85)');
  }
  ctx.fillStyle = '#0b1326'; ctx.fillRect(0, 212, W, 16);
  ctx.fillStyle = PAL.verm1; ctx.fillRect(64, 184, 4, 32); ctx.fillRect(112, 184, 4, 32);
  ctx.fillRect(56, 180, 68, 5); ctx.fillRect(52, 175, 10, 5); ctx.fillRect(118, 175, 10, 5);
  ctx.fillStyle = PAL.verm2; ctx.fillRect(56, 180, 68, 2);
  // Mirror water
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 ? '#101b32' : '#0c1528';
    ctx.fillRect(0, 228 + i * 22, W, 24);
  }
  // Mended mirror moon (right)
  const mc = { x: 476, y: 142, r: 104 };
  fillEllipseCrisp(ctx, mc.x, mc.y, mc.r + 28, mc.r + 28, 'rgba(246,196,83,0.07)');
  fillEllipseCrisp(ctx, mc.x, mc.y, mc.r + 12, mc.r + 12, 'rgba(246,196,83,0.12)');
  fillEllipseCrisp(ctx, mc.x, mc.y, mc.r + 4, mc.r + 4, PAL.ink0);
  fillEllipseCrisp(ctx, mc.x, mc.y, mc.r, mc.r, PAL.amber1);
  fillEllipseCrisp(ctx, mc.x, mc.y, mc.r - 8, mc.r - 8, PAL.amber2);
  fillEllipseCrisp(ctx, mc.x - 12, mc.y - 10, mc.r - 28, mc.r - 28, PAL.amber4);
  fillEllipseCrisp(ctx, mc.x - 22, mc.y - 16, mc.r - 50, mc.r - 50, PAL.paper);
  // Glass segments / seams (heal over the first seconds)
  const seamA = still ? 0 : Math.max(0, 1 - t / 4.5);
  const seams = [
    [[0, 0], [0.86, -0.28], [0.72, 0.42], [0.2, 0.86]],
    [[0.86, -0.28], [1, 0.1]], [[0.72, 0.42], [0.92, 0.48]], [[0.2, 0.86], [0.46, 1]],
    [[0, 0], [-0.8, -0.42], [-0.62, -0.82]], [[-0.8, -0.42], [-1, -0.18]], [[-0.62, -0.82], [-0.24, -1]],
  ];
  ctx.save();
  for (const [a2, b2] of seams) {
    const x0 = mc.x + a2[0] * mc.r, y0 = mc.y + a2[1] * mc.r;
    const x1 = mc.x + b2[0] * mc.r, y1 = mc.y + b2[1] * mc.r;
    ctx.strokeStyle = seamA > 0.05 ? `rgba(11,19,34,${0.35 + seamA * 0.5})` : PAL.amber3;
    ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,233,168,0.85)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x0 + 2, y0 + 2); ctx.lineTo(x1 + 2, y1 + 2); ctx.stroke();
  }
  ctx.restore();
  pixelRing(ctx, mc.x, mc.y, mc.r, mc.r, PAL.amber3, 3, 0.95, 0, 0);
  pixelRing(ctx, mc.x, mc.y, mc.r + 7, mc.r + 7, PAL.steel3, 1, 0.5, 0, 0);
  // Orbiting healed shards / sparkles
  if (!still) for (let i = 0; i < 10; i++) {
    const a2 = game.clock * 0.22 + (i / 10) * TAU;
    const rx = mc.x + Math.cos(a2) * (mc.r + 20), ry = mc.y + Math.sin(a2) * (mc.r + 20);
    ctx.fillStyle = i % 2 ? PAL.paper : PAL.amber4;
    const sz = i % 3 === 0 ? 3 : 2;
    ctx.fillRect(Math.round(rx) - 1, Math.round(ry) - 1, sz, sz);
  }
  // Reflection of the moon in the mirror water
  ctx.save();
  for (let i = 0; i < 7; i++) {
    const w = 76 - i * 9 + (still ? 0 : Math.sin(game.clock * 1.6 + i) * 6);
    ctx.globalAlpha = 0.16 - i * 0.015;
    fillEllipseCrisp(ctx, mc.x + (still ? 0 : Math.sin(game.clock * 1.2 + i) * 8), 246 + i * 14, w, 5, PAL.amber4);
  }
  ctx.restore();
  // Keeper kneeling at the shore, with a soft mirror reflection
  drawShadow(ctx, 288, 290, 20, 6, 0.45);
  const endIdles = sprites().anim.hina_sakura.idle;
  const endFr = still ? endIdles[0] : endIdles[Math.floor(game.clock * 5) % endIdles.length];
  ctx.save(); ctx.globalAlpha = 0.18;
  ctx.translate(288, 296); ctx.scale(1, -0.62); ctx.translate(-288, -296);
  drawSprite(ctx, endFr, 288, 288, { flip: false, scale: 0.78 });
  ctx.restore();
  drawSprite(ctx, endFr, 288, 288, { flip: false, scale: 0.78 });
  // Drifting petals (skipped under reduced motion)
  if (!still) for (const p of game.titlePetals) {
    const x = ((p.x + p.vx * t * 0.6 + Math.sin(t * p.sp + p.ph) * 16) % (W + 20) + (W + 20)) % (W + 20) - 10;
    const y = ((p.y + p.vy * t * 0.45) % (H + 20) + (H + 20)) % (H + 20) - 10;
    ctx.fillStyle = p.col; ctx.fillRect(Math.round(x), Math.round(y), 2, 1);
  }
  // Left ink title card (asymmetric composition)
  const px = 30, py = 28, pw = 332, ph = 138;
  ctx.fillStyle = 'rgba(8,13,26,0.9)';
  ctx.fillRect(px, py, pw, ph);
  ctx.fillStyle = PAL.amber2; ctx.fillRect(px, py, pw, 2); ctx.fillRect(px, py, 2, ph);
  ctx.fillStyle = PAL.verm2; ctx.fillRect(px, py + ph - 3, pw, 3);
  drawText(ctx, 'THE MOON RETURNS', px + 14, py + 12, { size: 1, color: PAL.amber3 });
  drawDisplay(ctx, ENDING.title, px + 14, py + 26, { scale: 2, color: PAL.paper, outline: PAL.ink0 });
  ctx.fillStyle = PAL.amber3; ctx.fillRect(px + 14, py + 52, 120, 2);
  drawText(ctx, ENDING.lines[0], px + 14, py + 64, { size: 1, color: PAL.steel3, shadow: PAL.ink0 });
  drawText(ctx, ENDING.lines[1], px + 14, py + 76, { size: 1, color: PAL.steel2, shadow: PAL.ink0 });
  const mins = Math.floor(game.time / 60), secs = Math.floor(game.time % 60);
  drawText(ctx, `TIME ${mins}:${String(secs).padStart(2, '0')}  ·  DEATHS ${game.progress.deaths || 0}`, px + 14, py + 96, { size: 1, color: PAL.amber3 });
  const moonTot = (game.progress && game.progress.meta && game.progress.meta.moon) || 0;
  drawText(ctx, `MOON SHARDS +${game.lastMoon || 0}  ·  MOON HELD ${moonTot}`, px + 14, py + 108, { size: 1, color: PAL.petal4 });
  drawText(ctx, `CLEARS ${game.progress.clears || 0}  ·  THE SKY REMEMBERS YOU`, px + 14, py + 120, { size: 1, color: PAL.steel3 });
  if (t > 1.4) {
    const a = still ? 0.86 : 0.72 + 0.28 * Math.sin(game.clock * 4);
    const tw = textWidth('ENTER  ·  RETURN TO MIRROR HALL', 1) + 32;
    const bx = Math.round(W / 2 - tw / 2), by = 328;
    ctx.fillStyle = 'rgba(8,13,26,0.94)'; ctx.fillRect(bx, by, tw, 20);
    ctx.fillStyle = PAL.amber3; ctx.fillRect(bx, by, tw, 2); ctx.fillRect(bx, by + 18, tw, 2);
    drawText(ctx, 'ENTER  ·  RETURN TO MIRROR HALL', W / 2, by + 6, { size: 1, color: PAL.paper, align: 'center', alpha: a });
  }
}


// ---------------------------------------------------------------------------
// 6.4 Navigation: walk-in reward gates, route strip and full-map overlay
// ---------------------------------------------------------------------------

function drawGateIcon(ctx, type, x, y, col) {
  if (type === 'boon') {
    // petal/card diamond
    fillPolyCrisp(ctx, [[x, y - 9], [x + 7, y - 2], [x, y + 9], [x - 7, y - 2]], col);
    fillPolyCrisp(ctx, [[x, y - 5], [x + 3, y - 2], [x, y + 4], [x - 3, y - 2]], PAL.paper);
  } else if (type === 'rest') {
    // heart petals
    fillEllipseCrisp(ctx, x - 4, y - 2, 5, 5, col);
    fillEllipseCrisp(ctx, x + 4, y - 2, 5, 5, col);
    fillPolyCrisp(ctx, [[x - 8, y + 1], [x + 8, y + 1], [x, y + 9]], col);
    ctx.fillStyle = PAL.paper; ctx.fillRect(x - 3, y - 4, 2, 2); ctx.fillRect(x + 1, y - 4, 2, 2);
  } else if (type === 'moon') {
    fillEllipseCrisp(ctx, x, y, 9, 9, col);
    fillEllipseCrisp(ctx, x + 4, y - 2, 8, 8, 'rgba(8,13,26,0.92)');
    ctx.fillStyle = PAL.paper; ctx.fillRect(x - 6, y - 1, 2, 2);
  } else {
    // spirit star
    ctx.fillStyle = col;
    ctx.fillRect(x - 1, y - 9, 2, 18); ctx.fillRect(x - 8, y - 1, 16, 2);
    fillPolyCrisp(ctx, [[x, y - 5], [x + 5, y], [x, y + 5], [x - 5, y]], col);
    ctx.fillStyle = PAL.paper; ctx.fillRect(x - 1, y - 1, 2, 2);
  }
}

function drawGates(ctx, game, time) {
  for (const g of game.gates) {
    const col = g.color;
    const near = game.gateNear === g;
    const x = Math.round(g.x), y = Math.round(g.y);
    const gry = g.r * 0.636;
    // Ground shadow + coloured light pool + matching trigger ring
    fillEllipseCrisp(ctx, x + 2, y + 3, 48, 18, 'rgba(4,7,14,0.68)');
    ctx.save();
    ctx.globalAlpha = near ? 0.34 : 0.2;
    ctx.fillStyle = col;
    fillEllipseCrisp(ctx, x, y, 42, 16, col);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = near ? 0.18 : 0.1;
    ctx.fillStyle = PAL.paper;
    fillEllipseCrisp(ctx, x, y, 24, 9, PAL.paper);
    ctx.restore();
    pixelRing(ctx, x, y, g.r, gry, near ? PAL.paper : col, 2, near ? 0.95 : 0.6, 0, 0);
    if (near) {
      const pr = clamp(game.gateOpen / 0.8, 0, 1);
      if (pr > 0) {
        const steps = Math.max(6, Math.ceil(28 * pr));
        for (let i = 0; i < steps; i++) {
          const a = -Math.PI / 2 + (TAU * pr * i) / Math.max(1, steps - 1);
          ctx.fillStyle = i === steps - 1 ? PAL.paper : col;
          ctx.fillRect(Math.round(x + Math.cos(a) * g.r) - 2, Math.round(y + Math.sin(a) * gry) - 2, 4, 4);
        }
      }
    }
    // Portal shaft: soft nested vertical glow with drifting motes
    ctx.save();
    for (let i = 0; i < 4; i++) {
      ctx.globalAlpha = near ? 0.13 + i * 0.05 : 0.08 + i * 0.035;
      ctx.fillStyle = col;
      ctx.fillRect(x - 22 + i * 4, y - 66 + i * 4, 44 - i * 8, 64 - i * 4);
    }
    ctx.restore();
    for (let i = 0; i < 3; i++) {
      const py = y - 12 - ((time * 16 + i * 17) % 46);
      ctx.globalAlpha = 0.55; ctx.fillStyle = i === 1 ? PAL.paper : col;
      ctx.fillRect(x - 12 + i * 11, Math.round(py), 2, 2); ctx.globalAlpha = 1;
    }
    // Stone plinths
    ctx.fillStyle = PAL.ink0;
    ctx.fillRect(x - 38, y + 8, 16, 8); ctx.fillRect(x + 22, y + 8, 16, 8);
    ctx.fillStyle = PAL.steel1;
    ctx.fillRect(x - 36, y + 9, 12, 5); ctx.fillRect(x + 24, y + 9, 12, 5);
    ctx.fillStyle = PAL.steel3;
    ctx.fillRect(x - 36, y + 9, 12, 1); ctx.fillRect(x + 24, y + 9, 12, 1);
    // Crimson lacquer posts (ink outline)
    ctx.fillStyle = PAL.ink0;
    ctx.fillRect(x - 33, y - 66, 14, 74); ctx.fillRect(x + 19, y - 66, 14, 74);
    ctx.fillStyle = PAL.verm2;
    ctx.fillRect(x - 31, y - 64, 10, 70); ctx.fillRect(x + 21, y - 64, 10, 70);
    ctx.fillStyle = PAL.verm3;
    ctx.fillRect(x - 31, y - 64, 3, 68); ctx.fillRect(x + 21, y - 64, 3, 68);
    ctx.fillStyle = PAL.ink1;
    ctx.fillRect(x - 28, y - 64, 4, 68); ctx.fillRect(x + 24, y - 64, 4, 68);
    // Lower tie beam with ink outline and accent
    ctx.fillStyle = PAL.ink0; ctx.fillRect(x - 40, y - 56, 80, 9);
    ctx.fillStyle = PAL.verm1; ctx.fillRect(x - 38, y - 55, 76, 7);
    ctx.fillStyle = col; ctx.fillRect(x - 38, y - 55, 76, 2);
    // Curved upper lintel (kasagi): stepped upswept ends
    ctx.fillStyle = PAL.ink0;
    ctx.fillRect(x - 46, y - 85, 92, 12);
    ctx.fillRect(x - 52, y - 91, 14, 8); ctx.fillRect(x + 38, y - 91, 14, 8);
    ctx.fillRect(x - 56, y - 95, 8, 6); ctx.fillRect(x + 48, y - 95, 8, 6);
    ctx.fillRect(x - 38, y - 74, 76, 5);
    ctx.fillStyle = PAL.verm2;
    ctx.fillRect(x - 44, y - 83, 88, 8);
    ctx.fillRect(x - 50, y - 89, 12, 5); ctx.fillRect(x + 38, y - 89, 12, 5);
    ctx.fillRect(x - 54, y - 93, 7, 4); ctx.fillRect(x + 47, y - 93, 7, 4);
    ctx.fillStyle = PAL.verm3;
    ctx.fillRect(x - 44, y - 83, 88, 2);
    ctx.fillRect(x - 36, y - 74, 72, 3);
    ctx.fillStyle = PAL.amber3;
    ctx.fillRect(x - 54, y - 93, 3, 2); ctx.fillRect(x + 51, y - 93, 3, 2);
    ctx.fillRect(x - 50, y - 89, 2, 3); ctx.fillRect(x + 48, y - 89, 2, 3);
    // Shimenawa rope + shide streamers across the lintel
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = i % 2 === 0 ? PAL.amber2 : PAL.amber3;
      ctx.fillRect(x - 30 + i * 4, y - 70 + (i % 3 === 0 ? 1 : 0), 4, 3);
    }
    for (const sx of [-18, 4]) {
      ctx.fillStyle = PAL.paper;
      ctx.fillRect(x + sx, y - 68, 4, 3); ctx.fillRect(x + sx + 2, y - 65, 3, 3);
      ctx.fillRect(x + sx, y - 62, 4, 3); ctx.fillRect(x + sx + 2, y - 59, 3, 3);
    }
    // Hanging lanterns
    for (const lx of [-30, 28]) {
      ctx.fillStyle = PAL.ink0; ctx.fillRect(x + lx - 1, y - 66, 2, 7);
      ctx.fillStyle = PAL.verm3; ctx.fillRect(x + lx - 5, y - 60, 10, 12);
      ctx.fillStyle = PAL.amber4; ctx.fillRect(x + lx - 3, y - 57, 6, 6);
      ctx.fillStyle = PAL.verm4; ctx.fillRect(x + lx - 3, y - 51, 6, 2);
      fillEllipseCrisp(ctx, x + lx, y - 54, 10, 10, near ? 'rgba(255,233,168,0.18)' : 'rgba(255,233,168,0.1)');
    }
    // Floating reward emblem medallion
    fillEllipseCrisp(ctx, x, y - 24, 15, 15, 'rgba(8,13,26,0.88)');
    pixelRing(ctx, x, y - 24, 15, 15, col, 2, near ? 1 : 0.8, 0, 0);
    pixelRing(ctx, x, y - 24, 18, 18, near ? PAL.paper : col, 1, near ? 0.6 : 0.25, 0, 0);
    drawGateIcon(ctx, g.type, x, y - 24, col);
    // Label plate above the gate, sized to the preview text
    const lw = Math.max(textWidth(g.label, 2) + 24, textWidth(g.sub, 1) + 18, 100);
    const lx = Math.round(x - lw / 2), ly = y - 128;
    ctx.fillStyle = 'rgba(8,13,26,0.94)';
    ctx.fillRect(lx - 2, ly - 2, lw + 4, 40);
    ctx.fillStyle = PAL.ink0; ctx.fillRect(lx, ly, lw, 36);
    ctx.fillStyle = near ? PAL.paper : col;
    ctx.fillRect(lx, ly, lw, 2); ctx.fillRect(lx, ly + 34, lw, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(lx + 2, ly + 2, lw - 4, 1);
    drawText(ctx, g.label, x, ly + 5, { size: 2, color: near ? PAL.amber4 : PAL.paper, outline: PAL.ink0, align: 'center' });
    drawText(ctx, g.sub, x, ly + 21, { size: 1, color: near ? PAL.paper : col, outline: PAL.ink0, align: 'center' });
    if (near) drawText(ctx, 'ENTER', x, y + 24, { size: 1, color: PAL.paper, outline: PAL.ink0, align: 'center' });
  }
}

function drawRouteStrip(ctx, game) {
  const y = 349;
  const total = TOTAL_STAGES;
  const curStage = game.stageIndex;
  const x0 = 14, step = 18;
  ctx.save();
  ctx.fillStyle = 'rgba(8,13,26,0.7)';
  ctx.fillRect(6, 338, 162, 18);
  ctx.fillStyle = 'rgba(246,196,83,0.35)';
  ctx.fillRect(6, 338, 162, 1);
  for (let i = 0; i < total; i++) {
    const x = x0 + i * step;
    if (i < total - 1) {
      ctx.fillStyle = i < curStage ? PAL.steel2 : PAL.night3;
      ctx.fillRect(x + 4, y, step - 8, 2);
    }
    const boss = i % 2 === 1;
    const cleared = i < curStage || (i === curStage && (game.clearPhase === 'gates' || game.awaitingClear));
    const cur = i === curStage && !cleared;
    const r = boss ? 6 : 5;
    ctx.fillStyle = cleared ? PAL.fox3 : cur ? PAL.amber3 : PAL.night2;
    fillPolyCrisp(ctx, [[x, y - r], [x + r, y], [x, y + r], [x - r, y]], ctx.fillStyle);
    if (boss) {
      ctx.fillStyle = cleared ? PAL.ink0 : PAL.amber4;
      ctx.fillRect(x - 1, y - 2, 2, 2); ctx.fillRect(x - 2, y + 2, 4, 1);
    }
    if (cur) {
      const pulse = game.settings.reduced ? 0.8 : 0.6 + 0.4 * Math.sin(game.clock * 5);
      ctx.globalAlpha = pulse;
      ctx.fillStyle = PAL.paper;
      ctx.fillRect(x - r - 3, y - 1, 2, 2); ctx.fillRect(x + r + 1, y - 1, 2, 2);
      ctx.globalAlpha = 1;
    }
  }
  drawText(ctx, 'M MAP', 124, 343, { size: 1, color: PAL.steel2, shadow: PAL.ink0 });
  ctx.restore();
}

function drawMapOverlay(ctx, game) {
  ctx.fillStyle = 'rgba(7,10,20,0.88)';
  ctx.fillRect(0, 0, W, H);
  const px = 32, py = 22, pw = 576, ph = 306;
  panel(ctx, px, py, pw, ph, { fill: 'rgba(11,19,34,0.98)', border: PAL.amber2 });
  drawDisplay(ctx, 'THE DESCENT', W / 2, py + 10, { scale: 2, color: PAL.paper, outline: PAL.ink0, align: 'center' });
  const region = game.region || REGIONS[0];
  drawText(ctx, `${region.act} · ${region.name}`, W / 2, py + 34, { size: 1, color: PAL.amber3, align: 'center' });
  ctx.fillStyle = PAL.verm3; ctx.fillRect(px + pw / 2 - 58, py + 46, 116, 2);

  const total = TOTAL_STAGES;
  const cur = game.stageIndex;
  const clearedNow = game.clearPhase === 'gates' || game.awaitingClear;
  const nodes = [];
  for (let i = 0; i < total; i++) {
    const nx = px + 68 + i * 88;
    const ny = py + 112 + (i % 2 === 0 ? 0 : 22);
    nodes.push([nx, ny]);
  }
  const bands = [
    { i0: 0, i1: 1, col: 'rgba(184,42,49,0.16)', line: PAL.verm3, name: 'ACT I · SHRINE', motif: 'torii' },
    { i0: 2, i1: 3, col: 'rgba(35,156,132,0.14)', line: PAL.fox3, name: 'ACT II · BAMBOO', motif: 'bamboo' },
    { i0: 4, i1: 5, col: 'rgba(123,163,191,0.15)', line: PAL.steel3, name: 'ACT III · SANCTUM', motif: 'mirror' },
  ];
  for (const b of bands) {
    const bx0 = nodes[b.i0][0] - 38, bx1 = nodes[b.i1][0] + 38;
    ctx.fillStyle = b.col; ctx.fillRect(bx0, py + 62, bx1 - bx0, 152);
    ctx.fillStyle = b.line; ctx.fillRect(bx0, py + 62, bx1 - bx0, 1);
    ctx.fillRect(bx0, py + 62, 1, 152); ctx.fillRect(bx1 - 1, py + 62, 1, 152);
    drawText(ctx, b.name, (bx0 + bx1) / 2, py + 67, { size: 1, color: b.line, align: 'center' });
    // Region silhouette motif.
    const mx = bx1 - 30, my = py + 94;
    if (b.motif === 'torii') {
      ctx.fillStyle = b.line;
      ctx.fillRect(mx - 12, my - 12, 24, 3); ctx.fillRect(mx - 15, my - 15, 6, 2); ctx.fillRect(mx + 9, my - 15, 6, 2);
      ctx.fillRect(mx - 8, my - 9, 3, 22); ctx.fillRect(mx + 5, my - 9, 3, 22);
      ctx.fillStyle = PAL.ink1; ctx.fillRect(mx - 4, my - 9, 8, 2);
    } else if (b.motif === 'bamboo') {
      ctx.fillStyle = b.line;
      ctx.fillRect(mx - 10, my - 20, 2, 30); ctx.fillRect(mx - 2, my - 24, 2, 34); ctx.fillRect(mx + 6, my - 18, 2, 28);
      ctx.fillStyle = PAL.ink1; ctx.fillRect(mx - 10, my - 10, 2, 1); ctx.fillRect(mx - 2, my - 14, 2, 1); ctx.fillRect(mx + 6, my - 7, 2, 1);
    } else {
      pixelRing(ctx, mx, my - 6, 11, 14, b.line, 2, 0.9, 0, 0);
      ctx.fillStyle = b.line; ctx.fillRect(mx - 3, my - 12, 2, 6); ctx.fillRect(mx + 2, my - 4, 2, 5);
    }
  }
  // Connectors (ink dots, gold once cleared)
  for (let i = 0; i < total - 1; i++) {
    const [ax, ay] = nodes[i], [bx, by] = nodes[i + 1];
    const done = i < cur || (i === cur && clearedNow);
    const steps = 24;
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      ctx.fillStyle = done ? PAL.fox2 : PAL.steel1;
      ctx.fillRect(Math.round(ax + (bx - ax) * t) - 1, Math.round(ay + (by - ay) * t) - 1, 3, 3);
    }
  }
  const names = ['SHRINE', 'WIDOW', 'BAMBOO', 'CRANE', 'SANCTUM', 'THIEF'];
  for (let i = 0; i < total; i++) {
    const [x, y] = nodes[i];
    const boss = i % 2 === 1;
    const done = i < cur || (i === cur && clearedNow);
    const here = i === cur;
    const r = boss ? 17 : 13;
    if (here) {
      const pulse = game.settings.reduced ? 0.75 : 0.55 + 0.45 * Math.sin(game.clock * 5);
      ctx.save(); ctx.globalAlpha = pulse;
      pixelRing(ctx, x, y, r + 9, r + 9, PAL.paper, 2, 0.9, 0, 0);
      ctx.restore();
    }
    if (done) pixelRing(ctx, x, y, r + 4, r + 4, PAL.fox2, 2, 0.8, 0, 0);
    ctx.fillStyle = PAL.ink0;
    fillPolyCrisp(ctx, [[x, y - r - 4], [x + r + 4, y], [x, y + r + 4], [x - r - 4, y]], PAL.ink0);
    ctx.fillStyle = done ? PAL.fox2 : here ? PAL.amber2 : boss ? PAL.verm1 : PAL.night3;
    fillPolyCrisp(ctx, [[x, y - r], [x + r, y], [x, y + r], [x - r, y]], ctx.fillStyle);
    ctx.fillStyle = done ? PAL.fox3 : here ? PAL.amber4 : PAL.steel1;
    fillPolyCrisp(ctx, [[x, y - r + 4], [x + r - 4, y], [x, y + r - 4], [x - r + 4, y]], ctx.fillStyle);
    if (boss) {
      ctx.fillStyle = here || done ? PAL.ink0 : PAL.amber4;
      ctx.fillRect(x - 5, y - 5, 10, 8);
      ctx.fillRect(x - 8, y - 8, 3, 4); ctx.fillRect(x + 5, y - 8, 3, 4);
      ctx.fillStyle = here || done ? PAL.amber4 : PAL.ink0;
      ctx.fillRect(x - 3, y - 2, 2, 2); ctx.fillRect(x + 1, y - 2, 2, 2);
      ctx.fillRect(x - 1, y + 1, 2, 1);
    } else {
      ctx.fillStyle = here || done ? PAL.paper : PAL.steel3;
      ctx.fillRect(x - 3, y - 3, 6, 6);
      ctx.fillStyle = PAL.ink0; ctx.fillRect(x - 1, y - 1, 2, 2);
    }
    drawText(ctx, names[i], x, y + r + 13, { size: 1, color: here ? PAL.paper : done ? PAL.steel3 : PAL.steel2, outline: PAL.ink0, align: 'center' });
    const tag = i === 0 ? 'START' : boss ? 'GUARDIAN' : 'COURT';
    if (here) {
      const tw2 = textWidth(tag, 1) + 12;
      ctx.fillStyle = 'rgba(8,13,26,0.94)'; ctx.fillRect(Math.round(x - tw2 / 2), y + r + 23, tw2, 12);
      ctx.fillStyle = PAL.amber3; ctx.fillRect(Math.round(x - tw2 / 2), y + r + 23, tw2, 1);
      drawText(ctx, tag, x, y + r + 26, { size: 1, color: PAL.amber4, align: 'center' });
    } else {
      drawText(ctx, tag, x, y + r + 26, { size: 1, color: PAL.steel1, align: 'center' });
    }
  }
  let info = '';
  if (game.clearPhase === 'gates' && game.gates.length) {
    info = `NEXT · ${game.gates[0].label}: ${game.gates[0].sub}   ·   ${game.gates[1].label}: ${game.gates[1].sub}`;
  } else if (cur >= total - 1) {
    info = 'FINAL GUARDIAN · THE MIRROR THIEF';
  } else {
    const si = stageInfo(cur);
    info = si.kind === 'boss' ? `GUARDIAN · ${BOSSES[si.region.boss].name}` : `COURT · ${si.region.name}`;
  }
  ctx.fillStyle = PAL.steel0; ctx.fillRect(px + 24, py + 224, pw - 48, 1);
  const infoLines = wrapLines(info, pw - 48, 1).slice(0, 2);
  for (let i = 0; i < infoLines.length; i++) drawText(ctx, infoLines[i], W / 2, py + 231 + i * 11, { size: 1, color: PAL.amber4, outline: PAL.ink0, align: 'center' });
  const ctlY = infoLines.length > 1 ? py + 258 : py + 248;
  drawText(ctx, 'WASD MOVE · J ATTACK · K HEAVY / HOLD CLEAVE · Q CAST', W / 2, ctlY, { size: 1, color: PAL.steel2, align: 'center' });
  const mapCtl = (game.progress.skills || []).length ? 'L PARRY · SPACE DASH · F FORM · 1-3 ARTS · M / ESC CLOSE' : 'L PARRY · SPACE DASH · F FORM · M / ESC CLOSE';
  drawText(ctx, mapCtl, W / 2, ctlY + 14, { size: 1, color: PAL.steel2, align: 'center' });
  drawText(ctx, 'GOLD = PARRY · TEAL = DEFLECT · RED x = DODGE ONLY · STAND IN GATE', W / 2, ctlY + 30, { size: 1, color: PAL.steel2, align: 'center' });
}

function drawShop(ctx, game) {
  const sh = game.shop;
  if (!sh) return;
  ctx.fillStyle = PAL.night0; ctx.fillRect(0, 0, W, H);
  paintBg(ctx, game.bgId || 'shrine');
  ctx.fillStyle = 'rgba(7,10,20,0.86)';
  ctx.fillRect(0, 0, W, H);
  const px = 74, py = 30, pw = 492, ph = 300;
  panel(ctx, px, py, pw, ph, { fill: 'rgba(11,19,34,0.98)', border: PAL.amber2 });
  drawDisplay(ctx, 'THE PEDDLER', W / 2, py + 10, { scale: 2, color: PAL.paper, outline: PAL.ink0, align: 'center' });
  drawText(ctx, `GILT ${game.progress.gilt || 0} · SPEND ON RELICS OR LEAVE`, W / 2, py + 34, { size: 1, color: PAL.amber3, align: 'center' });
  ctx.fillStyle = PAL.verm3; ctx.fillRect(W / 2 - 48, py + 46, 96, 2);
  const rows = sh.offers.map((o) => {
    if (o.kind === 'heal') return { name: 'PETAL TONIC', desc: '+3 PETALS NOW', cost: o.cost, sold: o.sold, col: PAL.petal3 };
    const sk = SKILLS[o.id];
    return { name: `${sk.name.toUpperCase()} · RANK UP`, desc: sk.desc, cost: o.cost, sold: o.sold, col: sk.color || PAL.steel3 };
  });
  rows.push({ name: 'LEAVE', desc: 'CONTINUE THE DESCENT', cost: 0, sold: false, col: PAL.steel2 });
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const y = py + 58 + i * 46;
    const on = i === sh.cursor;
    const afford = (game.progress.gilt || 0) >= r.cost;
    ctx.fillStyle = on ? 'rgba(42,64,96,0.72)' : 'rgba(8,13,26,0.62)';
    ctx.fillRect(px + 18, y, pw - 36, 40);
    ctx.fillStyle = on ? PAL.amber3 : r.col;
    ctx.fillRect(px + 18, y, 3, 40);
    drawText(ctx, r.name, px + 30, y + 6, { size: 1, color: r.sold ? PAL.steel1 : on ? PAL.paper : PAL.steel3 });
    drawText(ctx, wrapLines(r.desc, pw - 150, 1)[0] || '', px + 30, y + 20, { size: 1, color: PAL.steel2 });
    if (r.cost > 0) {
      const price = r.sold ? 'SOLD' : `${r.cost} GILT`;
      drawText(ctx, price, px + pw - 30, y + 13, { size: 1, color: r.sold ? PAL.steel1 : afford ? PAL.amber4 : PAL.verm3, align: 'right' });
    }
  }
  drawText(ctx, 'UP/DOWN SELECT · ENTER BUY · ESC LEAVE', W / 2, py + ph - 16, { size: 1, color: PAL.steel1, align: 'center' });
}

function drawEvent(ctx, game) {
  const ev = game.event;
  if (!ev) return;
  const e = EVENTS[ev.id] || Object.values(EVENTS)[0];
  ctx.fillStyle = PAL.night0; ctx.fillRect(0, 0, W, H);
  paintBg(ctx, game.bgId || 'shrine');
  ctx.fillStyle = 'rgba(7,10,20,0.88)';
  ctx.fillRect(0, 0, W, H);
  const px = 96, py = 54, pw = 448, ph = 250;
  panel(ctx, px, py, pw, ph, { fill: 'rgba(11,19,34,0.98)', border: PAL.fox3 });
  drawText(ctx, e.speaker, W / 2, py + 16, { size: 1, color: PAL.fox3, align: 'center' });
  drawDisplay(ctx, e.title, W / 2, py + 30, { scale: 2, color: PAL.paper, outline: PAL.ink0, align: 'center' });
  ctx.fillStyle = PAL.verm3; ctx.fillRect(W / 2 - 52, py + 54, 104, 2);
  let ty = py + 68;
  for (const ln of wrapLines(e.text, pw - 54, 1).slice(0, 3)) { drawText(ctx, ln, W / 2, ty, { size: 1, color: PAL.steel3, align: 'center' }); ty += 12; }
  for (let i = 0; i < e.options.length; i++) {
    const o = e.options[i];
    const y = py + 120 + i * 50;
    const on = i === ev.cursor;
    ctx.fillStyle = on ? 'rgba(42,64,96,0.76)' : 'rgba(8,13,26,0.62)';
    ctx.fillRect(px + 22, y, pw - 44, 40);
    ctx.fillStyle = on ? PAL.amber3 : PAL.steel1;
    ctx.fillRect(px + 22, y, 3, 40);
    drawText(ctx, o.label, px + 34, y + 7, { size: 1, color: on ? PAL.paper : PAL.steel3 });
    drawText(ctx, o.desc, px + 34, y + 22, { size: 1, color: on ? PAL.amber4 : PAL.steel2 });
  }
  drawText(ctx, 'LEFT/RIGHT SELECT · ENTER CONFIRM', W / 2, py + ph - 16, { size: 1, color: PAL.steel1, align: 'center' });
}

function drawPlay(ctx, game) {
  ctx.fillStyle = PAL.night0; ctx.fillRect(0, 0, W, H);
  const time = game.time;
  // Camera shake + impact zoom punch in whole pixels, deterministic from the clock.
  const sh = (game.settings.shake && !game.settings.reduced) ? game.shake : 0;
  const shakeX = sh > 0.2 ? Math.round(Math.sin(game.clock * 97.3) * sh) : 0;
  const shakeY = sh > 0.2 ? Math.round(Math.cos(game.clock * 83.1) * sh * 0.6) : 0;
  const cam = game.cam || { x: 0, y: 0 };
  // Pixel-perfect 1:1 world: a whole-pixel pan over 736x414 plates (48/27 px
  // bleed each side), never a fractional zoom. Impact zoom becomes a crisp
  // whole-pixel camera kick.
  const camX = Math.round(clamp(cam.x, -22, 22));
  const camY = Math.round(clamp(cam.y, -8, 8));
  const kick = (game.settings.reduced || !game.settings.shake) ? 0 : Math.round((game.zoom || 0) * 90);

  ctx.save();
  ctx.translate(shakeX - camX, shakeY - camY - kick);
  paintBg(ctx, game.bgId);
  const regionId = game.region.id;
  drawAmbient(ctx, regionId, game.clock * 0.6, game.settings.reduced);

  // Floor layer
  drawTelegraphs(ctx, game);
  drawFx(ctx, game, 'floor');
  drawZones(ctx, game);
  drawRings(ctx, game);
  if (game.boss && game.boss.phase === 1 && game.boss.bossId === 'mirror_thief' && !game.boss.dead) {
    ctx.fillStyle = 'rgba(8,13,26,0.14)';
    ctx.fillRect(-60, -40, W + 120, H + 80);
  }

  if (game.gates && game.gates.length) drawGates(ctx, game, time);

  // Afterimages under actors
  for (const a of game.afterimages) {
    let s = sprites().spr[a.spr];
    if (a.akey) {
      const setA = sprites().anim[a.form === 'ink' ? 'hina_ink' : 'hina_sakura'];
      const meta = HINA_ATTACK_ANIM[a.akey];
      if (setA && meta && setA[meta.key]) {
        const arrF = setA[meta.key];
        s = arrF[Math.min(arrF.length - 1, meta.pre + Math.max(0, meta.active - 1))] || s;
      }
    }
    if (!s) continue;
    const k = a.t / a.dur;
    const w = a.soft ? 0.55 : 1;
    const ga = (1 - k) * (a.soft ? 0.24 : 0.5);
    drawSprite(ctx, s, a.x, a.y, { flip: a.flip, alpha: ga * w, tint: a.akey ? s.warm : s.cool, tintAlpha: ga * (a.akey ? 0.7 : 1), scale: ACTOR_SCALE.hero });
  }

  drawSlashes(ctx, game, 'under');

  // Depth-sorted actors
  const actors = [];
  if (game.player) actors.push({ y: game.player.y, kind: 'player', o: game.player });
  for (const e of game.enemies) {
    if (e.dead && e.deathT > 0.55) continue;
    actors.push({ y: e.y, kind: 'enemy', o: e });
  }
  if (game.boss) actors.push({ y: game.boss.y, kind: 'boss', o: game.boss });
  actors.sort((a, b) => a.y - b.y);
  for (const a of actors) {
    if (a.kind === 'player') drawPlayer(ctx, a.o, game, time);
    else if (a.kind === 'boss') drawBoss(ctx, a.o, game, time);
    else drawEnemy(ctx, a.o, game, time);
  }

  drawSlashes(ctx, game, 'over');
  drawProjectiles(ctx, game);
  drawParticles(ctx, game);
  drawFx(ctx, game, 'over');

  // Floating damage / status text
  for (const t of game.texts) {
    const k = t.t / t.dur;
    const a = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
    drawText(ctx, t.text, t.x, t.y, { size: t.size || 1, color: t.color, outline: PAL.ink0, align: 'center', alpha: a });
  }
  ctx.restore();

  // Soft screen flash (warm, capped).
  if (game.flash > 0.01 && !game.settings.reduced) {
    const f = Math.min(0.055, game.flash * 0.18);
    ctx.fillStyle = game.flashCol || '#ffd9b0';
    ctx.globalAlpha = f;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
  }
  // Low-health warning: quiet edge vignette only.
  const p = game.player;
  if (p && !p.dead && p.hp <= 2) {
    const a = game.settings.reduced ? 0.08 : 0.06 + 0.04 * Math.sin(game.clock * 6);
    ctx.fillStyle = `rgba(184,42,49,${a})`;
    ctx.fillRect(0, 0, W, 10); ctx.fillRect(0, H - 10, W, 10); ctx.fillRect(0, 0, 10, H); ctx.fillRect(W - 10, 0, 10, H);
  }

  if (game.scene === 'play' && !game.overlay && !(game.dialogue && game.dialogue.id === 'cold_open')) {
    drawRouteStrip(ctx, game);
    drawHud(ctx, game);
  }

  if (game.scene === 'dialogue' || game.dialogue) drawDialogue(ctx, game);
  if (game.scene === 'draft') drawDraft(ctx, game);
  if (game.overlay === 'pause') drawPause(ctx, game);
  if (game.overlay === 'settings') drawSettings(ctx, game);
  if (game.overlay === 'mirror') drawMirror(ctx, game);
  if (game.overlay === 'dead') drawDead(ctx, game);
  if (game.overlay === 'map') drawMapOverlay(ctx, game);
}

export function refreshArtCaches() { SP = null; scaledCache = new WeakMap(); }

export function drawFrame(ctx, game) {
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = 1;
  if (game.scene === 'title') { drawTitle(ctx, game); return; }
  if (game.scene === 'hub') {
    drawHub(ctx, game);
    if (game.overlay === 'mirror') drawMirror(ctx, game);
    return;
  }
  if (game.scene === 'ending') { drawEnding(ctx, game); return; }
  if (game.scene === 'shop') { drawShop(ctx, game); return; }
  if (game.scene === 'event') { drawEvent(ctx, game); return; }
  if (game.scene === 'dialogue' && game.dialogue && game.dialogue.id === 'cold_open') {
    // Cold open plays over the first court before the world exists.
    ctx.fillStyle = PAL.night0; ctx.fillRect(0, 0, W, H);
    paintBg(ctx, 'shrine');
    drawAmbient(ctx, 'shrine', game.clock * 0.6, game.settings.reduced);
    ctx.fillStyle = 'rgba(7,10,20,0.35)';
    ctx.fillRect(0, 0, W, H);
    drawText(ctx, 'VERMILION SHRINE', 24, 22, { size: 1, color: PAL.steel3, shadow: PAL.ink0 });
    drawText(ctx, 'COURT OF BELLS', 24, 34, { size: 2, color: PAL.paper, shadow: PAL.ink0 });
    drawDialogue(ctx, game);
    return;
  }
  drawPlay(ctx, game);
}
