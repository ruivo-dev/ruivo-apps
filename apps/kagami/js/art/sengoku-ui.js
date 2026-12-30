// Loaded pack UI icons (32×32) and dialogue / shop portraits (128×128).
import { SENGOKU_UI, SENGOKU_PORTRAITS } from './sengoku-manifest.js';

export const UI_IMG = {};
for (const [k, src] of Object.entries(SENGOKU_UI)) {
  const img = new Image(); img.onload = () => { img.ready = true; }; img.src = src; UI_IMG[k] = img;
}
export const PORTRAIT_IMG = {};
for (const [k, src] of Object.entries(SENGOKU_PORTRAITS)) {
  const img = new Image(); img.onload = () => { img.ready = true; }; img.src = src; PORTRAIT_IMG[k] = img;
}

export function preloadUi(timeout = 9000) {
  const all = [...Object.values(UI_IMG), ...Object.values(PORTRAIT_IMG)];
  return Promise.all(all.map((img) => new Promise((resolve) => {
    if (img.ready || img.complete) return resolve();
    let done = false;
    const fin = () => { if (!done) { done = true; resolve(); } };
    const t = setTimeout(fin, timeout);
    img.addEventListener('load', () => { clearTimeout(t); fin(); }, { once: true });
    img.addEventListener('error', () => { clearTimeout(t); fin(); }, { once: true });
  })));
}

export function drawUiIcon(ctx, key, x, y, size, alpha = 1) {
  const img = UI_IMG[key];
  if (!img || !img.ready) return false;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha *= alpha;
  ctx.drawImage(img, 0, 0, 32, 32, Math.round(x), Math.round(y), size, size);
  ctx.restore();
  return true;
}

export function drawPortrait(ctx, key, x, y, size, opts = {}) {
  const img = PORTRAIT_IMG[key];
  if (!img || !img.ready) return false;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (opts.alpha != null) ctx.globalAlpha *= opts.alpha;
  if (opts.flip) {
    ctx.translate(Math.round(x + size), Math.round(y));
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 0, 128, 128, 0, 0, size, size);
  } else {
    ctx.drawImage(img, 0, 0, 128, 128, Math.round(x), Math.round(y), size, size);
  }
  ctx.restore();
  return true;
}

export function portraitReady(key) { const i = PORTRAIT_IMG[key]; return Boolean(i && i.ready); }
