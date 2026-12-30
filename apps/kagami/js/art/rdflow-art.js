// Patron portraits + key art generated locally with RD Flow 64 (free,
// non-commercial weights; outputs are ours). See docs/kagami/art/hf-animation-models-2026.md.
import { UI_IMG } from './sengoku-ui.js';

export const RDFLOW_SRC = {
  kiku: './assets/rdflow/patron_kiku.png',
  mirror: './assets/rdflow/patron_mirror.png',
  widow: './assets/rdflow/patron_widow.png',
  hina: './assets/rdflow/hina_keyart.png',
  lantern_fox: './assets/rdflow/event_lantern_fox.png',
  moon_forge: './assets/rdflow/event_moon_forge.png',
  mirror_bargain: './assets/rdflow/event_mirror_bargain.png',
};
export const RDFLOW_IMG = {};
for (const [k, src] of Object.entries(RDFLOW_SRC)) {
  const img = new Image();
  img.onload = () => { if (img.naturalWidth > 0) img.ready = true; };
  img.onerror = () => { img.failed = true; };
  img.src = src;
  RDFLOW_IMG[k] = img;
}

export function preloadRdflow(timeout = 9000) {
  return Promise.all(Object.values(RDFLOW_IMG).map((img) => new Promise((resolve) => {
    if (img.ready || img.failed || img.complete && img.naturalWidth > 0) return resolve();
    let done = false;
    const fin = () => { if (!done) { done = true; resolve(); } };
    const t = setTimeout(fin, timeout);
    img.addEventListener('load', () => { clearTimeout(t); fin(); }, { once: true });
    img.addEventListener('error', () => { clearTimeout(t); fin(); }, { once: true });
  })));
}

export function rdflowReady(key) {
  const img = RDFLOW_IMG[key];
  return Boolean(img && img.ready);
}

// Draw a 64x64 RD Flow image at an integer scale (or into a given box).
export function drawRdflow(ctx, key, x, y, scale = 1, opts = {}) {
  const img = RDFLOW_IMG[key];
  if (!img || !img.ready) return false;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (opts.alpha != null) ctx.globalAlpha *= opts.alpha;
  const s = opts.size ? opts.size / img.naturalWidth : scale;
  const w = 64 * s, h = 64 * s;
  if (opts.flip) {
    ctx.translate(Math.round(x + w), Math.round(y));
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 0, 64, 64, 0, 0, Math.round(w), Math.round(h));
  } else {
    ctx.drawImage(img, 0, 0, 64, 64, Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }
  ctx.restore();
  return true;
}

export const PATRON_TITLE = {
  KIKU: 'PATRON OF BLOOM',
  MIRROR: 'PATRON OF REFLECTION',
  WIDOW: 'PATRON OF BELLS',
};
export const PATRON_KEY = { KIKU: 'kiku', MIRROR: 'mirror', WIDOW: 'widow' };
export { UI_IMG };
