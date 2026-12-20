// Sprite compiler: palette-indexed string rows -> cached offscreen canvases.
// Rows are authored once; every frame is baked exactly once at boot (or on
// first use) and then only blitted. No per-frame string work at runtime.

import { color, reflectLegend } from './palette.js';
import { width, padRows, recolor, isOpaque } from './kit.js';

const TRANSPARENT = new Set(['.', ' ']);

function makeCanvas(w, h) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/**
 * Compile one sprite spec.
 * spec: { w, h, anchor:[x,y], legend:{char:paletteName|hex}, frames:[rows,...],
 *         fps, states:{name:{frames:[i,...], loop, fps}} }
 */
export function compileSprite(spec) {
  if (!spec || !Array.isArray(spec.frames) || spec.frames.length === 0) {
    throw new Error('compileSprite: spec needs at least one frame');
  }
  const w = spec.w ?? width(spec.frames[0]);
  const h = spec.h ?? spec.frames[0].length;
  const legend = spec.legend ?? {};
  const sprite = {
    ...spec,
    w,
    h,
    anchor: spec.anchor ?? [Math.floor(w / 2), h - 1],
    legend,
    fps: spec.fps ?? 10,
    states: spec.states ?? { idle: { frames: spec.frames.map((_, i) => i), loop: true } },
    _cache: new Array(spec.frames.length).fill(null),
  };
  return sprite;
}

/** Bake a frame into an offscreen canvas (idempotent). */
export function bakeFrame(sprite, frame = 0) {
  const i = ((frame % sprite.frames.length) + sprite.frames.length) % sprite.frames.length;
  if (sprite._cache[i]) return sprite._cache[i];
  const canvas = makeCanvas(sprite.w, sprite.h);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  const rows = padRows(sprite.frames[i], sprite.w, sprite.h);
  for (let y = 0; y < sprite.h; y++) {
    const row = rows[y];
    for (let x = 0; x < sprite.w; x++) {
      const ch = row[x];
      if (ch === undefined || TRANSPARENT.has(ch)) continue;
      const named = sprite.legend[ch] ?? ch;
      ctx.fillStyle = color(named);
      ctx.fillRect(x, y, 1, 1);
    }
  }
  sprite._cache[i] = canvas;
  return canvas;
}

/** Bake every frame; call at boot so play never pays for it. */
export function precompile(sprite) {
  for (let i = 0; i < sprite.frames.length; i++) bakeFrame(sprite, i);
  return sprite;
}

export function frameCount(sprite) {
  return sprite.frames.length;
}

/**
 * Draw one frame. (x, y) is the sprite's anchor (feet by default), snapped to
 * whole pixels. scale is an integer; flip mirrors around the anchor.
 */
export function drawSprite(ctx, sprite, frame = 0, x = 0, y = 0, opts = {}) {
  const { flip = false, alpha = 1, scale = 1 } = opts;
  const canvas = bakeFrame(sprite, frame);
  if (!canvas) return;
  const ax = Math.round(x);
  const ay = Math.round(y);
  const s = Math.max(1, Math.round(scale));
  ctx.save();
  if (alpha !== 1) ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.imageSmoothingEnabled = false;
  if (flip) {
    ctx.translate(ax, ay);
    ctx.scale(-1, 1);
    ctx.drawImage(canvas, -sprite.anchor[0] * s, -sprite.anchor[1] * s, sprite.w * s, sprite.h * s);
  } else {
    ctx.drawImage(
      canvas,
      ax - sprite.anchor[0] * s,
      ay - sprite.anchor[1] * s,
      sprite.w * s,
      sprite.h * s,
    );
  }
  ctx.restore();
}

/** Frames for a named state, resolved through the state table. */
export function stateFrames(sprite, state) {
  const st = sprite.states[state] ?? sprite.states.idle;
  return st.frames;
}

/** Which frame a state shows at time t (seconds). */
export function frameAt(sprite, state, t) {
  const st = sprite.states[state] ?? sprite.states.idle;
  const list = st.frames;
  const fps = st.fps ?? sprite.fps;
  const i = Math.floor(t * fps);
  if (st.loop === false) return list[Math.min(list.length - 1, i)];
  return list[i % list.length];
}

/** Recolour a whole spec through a char map (living -> reflection, tints). */
export function recolorSprite(spec, map, overrides = {}) {
  return {
    ...spec,
    ...overrides,
    frames: spec.frames.map((rows) => recolor(rows, map)),
    _cache: undefined,
  };
}

/** Reflection variant: same drawing, foxfire key and indigo shadows. */
export function reflectionOf(spec, overrides = {}) {
  const legend = reflectLegend(spec.legend);
  return {
    ...spec,
    ...overrides,
    legend,
    frames: spec.frames.slice(),
    _cache: undefined,
  };
}

/** Build a spec from rows with sane defaults. */
export function specFromRows(rows, legend, opts = {}) {
  const w = opts.w ?? width(rows);
  const h = opts.h ?? rows.length;
  return compileSprite({
    w,
    h,
    anchor: opts.anchor ?? [Math.floor(w / 2), h - 1],
    legend,
    frames: [padRows(rows, w, h)],
    fps: opts.fps,
    states: opts.states,
    name: opts.name,
  });
}

// Shared registry. Modules register their sprites here so the art lab and the
// renderer can look them up by name without importing each art module.
export const SPRITES = {};

export function registerSprite(name, spec) {
  SPRITES[name] = spec;
  return spec;
}

export function getSprite(name) {
  const s = SPRITES[name];
  if (!s) throw new Error(`unknown sprite: ${name}`);
  return s;
}

/** Count of opaque pixels in a frame, for the art lab's sanity checks. */
export function frameInk(sprite, frame = 0) {
  let n = 0;
  for (const row of sprite.frames[frame]) for (const ch of row) if (isOpaque(ch)) n++;
  return n;
}
