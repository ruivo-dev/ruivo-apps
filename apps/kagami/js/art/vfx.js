// Pixel VFX library.
// Effects are pure functions of (seed, time): nothing is allocated per frame,
// every dot is snapped to whole pixels and fading is done with a 4x4 ordered
// dither instead of soft alpha. Hot cores are additive; halos are dithered
// rings of the element colour. Screen flashes are capped at three per second.

import { color, bayer } from './palette.js';
import { drawText, drawBrushText } from './font.js';
import { drawSprite } from './sprite.js';
import { HINA_PORTRAIT } from './hina.js';

export const POOL_MAX = 512;
export const FLASH_MAX = 0.05;
export const FLASHES_PER_SECOND = 3;

const TINTS = {
  moon: ['moon3', 'moon2', 'moon1', 'gold3'],
  gold: ['gold3', 'gold2', 'gold1', 'moon2'],
  verm: ['verm3', 'verm2', 'verm1', 'gold2'],
  sakura: ['sak2', 'sak1', 'sak0', 'moon3'],
  jade: ['jade3', 'jade2', 'jade1', 'moon3'],
  ink: ['ink1', 'ink2', 'plum0', 'moon1'],
  mirror: ['moon3', 'moon2', 'moon1', 'jade3'],
};

function tintOf(name) {
  return TINTS[name] ?? TINTS.moon;
}

// Deterministic per-effect noise: no state, no allocation.
function rnd(seed, i) {
  let n = (seed * 374761393 + i * 668265263) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function px(ctx, x, y, fill) {
  // Palette names resolve here; raw hex passes through.
  ctx.fillStyle = color(fill);
  ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
}

function dpx(ctx, x, y, fill, alpha) {
  if (alpha <= 0) return;
  if (alpha >= 1 || bayer(Math.round(x), Math.round(y)) < alpha) px(ctx, x, y, fill);
}

function circle(ctx, cx, cy, r, fill, alpha = 1) {
  // Midpoint circle, one pixel.
  let x = Math.ceil(r);
  let y = 0;
  let err = 0;
  while (x >= y) {
    for (const [ox, oy] of [[x, y], [y, x], [-y, x], [-x, y], [-x, -y], [-y, -x], [y, -x], [x, -y]]) {
      dpx(ctx, cx + ox, cy + oy, fill, alpha);
    }
    y++;
    if (err <= 0) err += 2 * y + 1;
    if (err > 0) { x--; err -= 2 * x + 1; }
  }
}

function disc(ctx, cx, cy, r, fill) {
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      if (x * x + y * y <= r * r + r * 0.6) px(ctx, cx + x, cy + y, fill);
    }
  }
}

function streak(ctx, x0, y0, x1, y1, fill) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const n = Math.max(Math.abs(dx), Math.abs(dy));
  if (n === 0) return px(ctx, x0, y0, fill);
  for (let i = 0; i <= n; i++) px(ctx, x0 + (dx * i) / n, y0 + (dy * i) / n, fill);
}

function taperedLine(ctx, x0, y0, x1, y1, fill) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const n = Math.max(Math.abs(dx), Math.abs(dy));
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const x = x0 + dx * u;
    const y = y0 + dy * u;
    const t = Math.round((1 - u) * 1.5);
    px(ctx, x, y, fill);
    if (t > 0) px(ctx, x, y + 1, fill);
    if (t > 1) px(ctx, x, y + 2, fill);
  }
}

// ---------------------------------------------------------------------------
// Effect table. draw(ctx, e, k) with k = 0..1 lifetime.
// ---------------------------------------------------------------------------

const EFFECTS = {
  slash: {
    dur: 0.2,
    draw(ctx, e, k) {
      const t = tintOf(e.tint);
      const a = e.dir - 1.1 + k * 2.2;
      const r = 18 + k * 14;
      const fade = 1 - k;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i <= 48; i++) {
        const u = i / 48;
        const ang = a - 1.05 + u * 2.1;
        const rr = r + Math.sin(u * Math.PI) * 4;
        const x = e.x + Math.cos(ang) * rr;
        const y = e.y + Math.sin(ang) * rr * 0.62;
        // 3-4 px white core, 8-12 px coloured body, tapering at both ends.
        const thick = 1 + Math.round(Math.sin(u * Math.PI) * 9);
        for (let d = -thick; d <= thick; d++) {
          const xx = x + Math.cos(ang) * d;
          const yy = y + Math.sin(ang) * d * 0.62;
          if (Math.abs(d) <= 2) px(ctx, xx, yy, 'moon3');
          else dpx(ctx, xx, yy, Math.abs(d) < thick * 0.55 ? t[1] : t[2], fade * (1 - Math.abs(d) / thick));
        }
        // Ink-and-petal trail off the back of the arc.
        if (i % 8 === 0 && k > 0.12) {
          const tx = e.x + Math.cos(ang - 0.5) * (rr - 8);
          const ty = e.y + Math.sin(ang - 0.5) * (rr - 8) * 0.62;
          dpx(ctx, tx, ty + 2, i % 16 ? t[3] : 'petal2', fade * 0.8);
          dpx(ctx, tx + 1, ty + 3, 'petal1', fade * 0.6);
        }
      }
      // Leading white flash, one frame at 12 fps.
      if (k < 0.25) {
        for (let i = 0; i < 20; i++) {
          const u = i / 20;
          const ang = a - 0.7 + u * 1.4;
          px(ctx, e.x + Math.cos(ang) * (r + 2), e.y + Math.sin(ang) * (r + 2) * 0.62, t[0]);
          px(ctx, e.x + Math.cos(ang) * (r + 4), e.y + Math.sin(ang) * (r + 4) * 0.62, t[1]);
        }
      }
      ctx.restore();
    },
  },

  // Two-frame impact glint: a white core with eight gold rays, no full-screen
  // flash. The warm hit flash belongs to the feel layer.
  glint: {
    dur: 0.1,
    draw(ctx, e, k) {
      const fade = 1 - k;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const rays = 8;
      for (let i = 0; i < rays; i++) {
        const ang = (i / rays) * Math.PI * 2 + 0.2;
        const len = (i % 2 ? 8 : 14) * (0.6 + k);
        for (let d = 2; d < len; d++) {
          if (i % 2 && d > len * 0.6) continue;
          px(ctx, e.x + Math.cos(ang) * d, e.y + Math.sin(ang) * d * 0.8, d < len * 0.5 ? 'moon3' : 'gold3');
        }
      }
      disc(ctx, e.x, e.y, 2, 'moon3');
      ctx.restore();
    },
  },

  parry: {
    dur: 0.26,
    flash: true,
    draw(ctx, e, k) {
      const t = tintOf(e.tint === 'moon' ? 'gold' : e.tint);
      const fade = 1 - k;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // 8-ray star, 3 px wide at the root, tapering.
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + 0.2;
        const len = (i % 2 ? 16 : 26) * (0.7 + k * 0.9);
        const px0 = Math.cos(ang);
        const py0 = Math.sin(ang) * 0.8;
        for (let d = 2; d < len; d++) {
          const wide = d < len * 0.55 ? 1 : 0;
          for (let o = -wide; o <= wide; o++) {
            const x = e.x + px0 * d - py0 * o;
            const y = e.y + py0 * d + px0 * o;
            if (d < len * 0.5) px(ctx, x, y, t[0]);
            else dpx(ctx, x, y, t[1], fade);
          }
        }
      }
      // Two-frame ring, then a thinning halo.
      if (k < 0.5) circle(ctx, e.x, e.y, 11 + k * 18, t[1], 1);
      circle(ctx, e.x, e.y, 14 + k * 26, t[2], fade * 0.6);
      // Core.
      if (k < 0.45) {
        disc(ctx, e.x, e.y, 4, t[0]);
        px(ctx, e.x, e.y - 1, 'moon3');
      }
      ctx.restore();
    },
  },

  spark: {
    dur: 0.32,
    draw(ctx, e, k) {
      const t = tintOf(e.tint);
      const ang = e.dir + (rnd(e.seed, 1) - 0.5) * 1.6;
      const speed = 50 + rnd(e.seed, 2) * 60;
      const x = e.x + Math.cos(ang) * speed * k;
      const y = e.y + Math.sin(ang) * speed * k + 22 * k * k;
      const fade = 1 - k;
      for (let i = 0; i < 5; i++) {
        dpx(ctx, x - Math.cos(ang) * i, y - Math.sin(ang) * i, i === 0 ? t[0] : t[1], fade);
      }
    },
  },

  chip: {
    dur: 0.45,
    draw(ctx, e, k) {
      const t = tintOf(e.tint);
      const ang = e.dir + (rnd(e.seed, 3) - 0.5) * 1.2;
      const v = 26 + rnd(e.seed, 4) * 22;
      const x = e.x + Math.cos(ang) * v * k;
      let y = e.y + Math.sin(ang) * v * k + 90 * k * k;
      const floor = e.y + 6 + rnd(e.seed, 5) * 4;
      if (y > floor) y = floor;
      const sz = k < 0.6 ? 2 : 1;
      ctx.fillStyle = color(t[k < 0.4 ? 0 : 1]);
      ctx.fillRect(Math.round(x), Math.round(y), sz, sz);
    },
  },

  ink: {
    dur: 0.4,
    draw(ctx, e, k) {
      const t = tintOf('ink');
      const fade = 1 - k;
      for (let i = 0; i < 14; i++) {
        const ang = rnd(e.seed, i) * Math.PI * 2;
        const r = (4 + rnd(e.seed, i + 20) * 16) * Math.min(1, k * 2.4);
        const sz = rnd(e.seed, i + 40) > 0.6 ? 2 : 1;
        if (bayer(Math.round(e.x + Math.cos(ang) * r), Math.round(e.y + Math.sin(ang) * r)) > fade) continue;
        ctx.fillStyle = color(i % 3 === 0 ? t[1] : t[0]);
        ctx.fillRect(Math.round(e.x + Math.cos(ang) * r), Math.round(e.y + Math.sin(ang) * r * 0.7), sz, sz);
      }
      if (k < 0.3) disc(ctx, e.x, e.y, 2, t[0]);
    },
  },

  petal: {
    dur: 1.4,
    draw(ctx, e, k) {
      const t = tintOf('sakura');
      const sway = Math.sin(k * 7 + e.seed) * 4;
      const x = e.x + sway + (rnd(e.seed, 6) - 0.5) * 12 * k;
      const y = e.y + k * (10 + rnd(e.seed, 7) * 14);
      const fade = 1 - k * 0.9;
      const shape = k < 0.5 ? [[0, 0], [1, 0], [0, 1]] : [[0, 0], [1, 0]];
      for (const [ox, oy] of shape) dpx(ctx, x + ox, y + oy, oy ? t[2] : t[1], fade);
      if (k < 0.4) dpx(ctx, x + 1, y + 1, t[0], fade);
    },
  },

  shard: {
    dur: 0.5,
    draw(ctx, e, k) {
      const t = tintOf('mirror');
      const ang = e.dir + (rnd(e.seed, 8) - 0.5) * 0.8;
      const v = 18 + rnd(e.seed, 9) * 26;
      const x = e.x + Math.cos(ang) * v * k;
      const y = e.y + Math.sin(ang) * v * k * 0.7 + 30 * k * k;
      const fade = 1 - k;
      const big = k < 0.5;
      const shape = big
        ? [[0, 0, 0], [0, 0, 0], [1, 0, 0], [1, 1, 0]]
        : [[0, 0], [1, 0]];
      for (let i = 0; i < shape.length; i++) {
        const [dx, dy] = big ? shape[i].slice(0, 2) : shape[i];
        dpx(ctx, x + dx, y + dy, i === 0 ? t[0] : t[1], fade);
      }
    },
  },

  flip_ring: {
    dur: 0.45,
    flash: true,
    draw(ctx, e, k) {
      const t = tintOf('mirror');
      const fade = 1 - k;
      circle(ctx, e.x, e.y, 10 + k * 46, t[2], fade * 0.7);
      circle(ctx, e.x, e.y, 7 + k * 36, t[1], fade);
      for (let i = 0; i < 14; i++) {
        const ang = (i / 14) * Math.PI * 2 + e.seed;
        const r = 6 + k * (22 + rnd(e.seed, i) * 18);
        const x = e.x + Math.cos(ang) * r;
        const y = e.y + Math.sin(ang) * r * 0.7;
        if (!bigDither(x, y, fade)) continue;
        ctx.fillStyle = color(i % 3 === 0 ? t[0] : t[1]);
        ctx.fillRect(Math.round(x), Math.round(y), k < 0.4 ? 2 : 1, 1);
      }
    },
  },

  talisman_blossom: {
    dur: 0.6,
    draw(ctx, e, k) {
      const t = tintOf('sakura');
      const fade = 1 - k;
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2;
        const r = 6 + k * 34;
        const x = e.x + Math.cos(ang) * r;
        const y = e.y + Math.sin(ang) * r * 0.65;
        if (!bigDither(x, y, fade)) continue;
        ctx.fillStyle = color(i % 2 ? t[0] : t[1]);
        ctx.fillRect(Math.round(x), Math.round(y), 2, 1);
      }
      if (k < 0.35) disc(ctx, e.x, e.y, 2, t[0]);
    },
  },

  talisman_chain: {
    dur: 0.5,
    draw(ctx, e, k) {
      const t = tintOf('ink');
      const fade = 1 - k;
      const len = 56 * Math.min(1, k * 1.6);
      for (let i = 0; i < len; i += 5) {
        const x = e.x + Math.cos(e.dir) * i;
        const y = e.y + Math.sin(e.dir) * i * 0.5;
        if (!bigDither(x, y, fade)) continue;
        ctx.fillStyle = color(i % 10 ? t[0] : t[1]);
        ctx.fillRect(Math.round(x), Math.round(y), 3, 2);
        ctx.fillStyle = color(t[3]);
        ctx.fillRect(Math.round(x) + 1, Math.round(y) - 1, 1, 1);
      }
    },
  },

  talisman_ward: {
    dur: 0.7,
    draw(ctx, e, k) {
      const t = tintOf('gold');
      const fade = 1 - k;
      const r = 12 + k * 26;
      circle(ctx, e.x, e.y, r, t[1], fade);
      if (k > 0.2) circle(ctx, e.x, e.y, r - 2, t[2], fade * 0.6);
      // Bell glyph at the centre.
      if (k < 0.6) {
        px(ctx, e.x, e.y - 3, t[0]);
        px(ctx, e.x - 1, e.y - 2, t[0]);
        px(ctx, e.x + 1, e.y - 2, t[0]);
        px(ctx, e.x - 2, e.y - 1, t[1]);
        px(ctx, e.x + 2, e.y - 1, t[1]);
        px(ctx, e.x - 2, e.y, t[1]);
        px(ctx, e.x + 2, e.y, t[1]);
        px(ctx, e.x, e.y + 1, t[0]);
      }
    },
  },

  bloom: {
    dur: 0.9,
    flash: true,
    draw(ctx, e, k) {
      const t = tintOf('mirror');
      const fade = 1 - k;
      // 6-frame strip, then the bloom.
      if (k < 0.5) {
        const frame = Math.min(5, Math.floor(k * 12));
        drawBloomCutin(ctx, frame, e.x - 80, e.y - 45);
      }
      if (k > 0.42) {
        const u = (k - 0.42) / 0.58;
        const fade2 = 1 - u;
        for (let i = 0; i < 28; i++) {
          const ang = (i / 28) * Math.PI * 2;
          const r = 6 + u * (26 + rnd(e.seed, i) * 34);
          const x = e.x + Math.cos(ang) * r;
          const y = e.y + Math.sin(ang) * r * 0.7;
          if (!bigDither(x, y, fade2)) continue;
          ctx.fillStyle = color(i % 4 === 0 ? t[0] : i % 3 === 0 ? t[2] : t[1]);
          ctx.fillRect(Math.round(x), Math.round(y), u < 0.5 ? 2 : 1, 1);
        }
        circle(ctx, e.x, e.y, 10 + u * 40, t[1], fade2 * 0.8);
      }
    },
  },

  impact: {
    dur: 0.12,
    flash: true,
    draw(ctx, e, k) {
      const x = Math.round(e.x);
      const y = Math.round(e.y);
      const w = e.w ?? 160;
      const h = e.h ?? 90;
      if (e.snapshot) {
        ctx.drawImage(e.snapshot, x, y, w, h);
        ctx.save();
        ctx.globalCompositeOperation = 'difference';
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x, y, w, h);
        ctx.restore();
      } else {
        // Two-tone impact frame: paper field, ink burst, tapered speed lines.
        ctx.fillStyle = color('moon3');
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = color('ink1');
        ctx.fillRect(x, y, w, 2);
        ctx.fillRect(x, y + h - 2, w, 2);
        ctx.fillRect(x, y, 2, h);
        ctx.fillRect(x + w - 2, y, 2, h);
        const cx = x + w / 2;
        const cy = y + h / 2;
        const spikes = 14;
        for (let i = 0; i < spikes; i++) {
          const ang = (i / spikes) * Math.PI * 2;
          const r0 = 4;
          const r1 = (i % 2 ? 0.24 : 0.4) * Math.min(w, h);
          for (let d = r0; d < r1; d++) {
            px(ctx, cx + Math.cos(ang) * d, cy + Math.sin(ang) * d * 0.8, i % 2 ? 'ink1' : 'ink2');
          }
        }
        ctx.fillStyle = color('moon3');
        ctx.fillRect(cx - 3, cy - 3, 6, 6);
        ctx.fillStyle = color('verm1');
        ctx.fillRect(cx - 1, cy - 1, 2, 2);
      }
      // Tapered speed lines, ink, both frames.
      ctx.save();
      ctx.globalCompositeOperation = 'difference';
      for (let i = 0; i < 18; i++) {
        const side = i % 2 ? 1 : -1;
        const yy = y + 4 + ((i * 13) % (h - 8));
        const len = 14 + ((i * 7) % 30);
        const x0 = side > 0 ? x + w - 4 : x + 4;
        taperedLine(ctx, x0, yy, x0 - side * len, yy + side * 2, '#ffffff');
      }
      ctx.restore();
      if (k < 0.5) {
        ctx.fillStyle = color('moon3');
        ctx.fillRect(x + w / 2 - 2, y + h / 2 - 2, 4, 4);
      }
    },
  },

  flash: {
    dur: 0.08,
    draw(ctx, e, k) {
      const a = Math.min(FLASH_MAX, (e.strength ?? FLASH_MAX) * (1 - k));
      if (a <= 0) return;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = color(e.tint === 'ink' ? 'ink0' : 'moon3');
      ctx.fillRect(e.x, e.y, e.w ?? ctx.canvas?.width ?? 480, e.h ?? ctx.canvas?.height ?? 270);
      ctx.restore();
    },
  },
};

function bigDither(x, y, alpha) {
  return alpha >= 1 || bayer(Math.round(x), Math.round(y)) < alpha;
}

/** Six-frame Mirror Bloom cut-in strip (160x90), drawn in art pixels. */
export function drawBloomCutin(ctx, frame, x, y) {
  const t = tintOf('mirror');
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  // Speed lines behind the strip.
  for (let i = 0; i < 12; i++) {
    const yy = 8 + i * 6;
    ctx.fillStyle = color(i % 3 ? 'ind1' : 'ind2');
    ctx.fillRect(i % 2 ? 0 : 24, yy, 160 - (i % 2 ? 24 : 0), 1);
  }
  // Ink band.
  ctx.fillStyle = color('ink1');
  ctx.fillRect(18, 10, 124, 70);
  ctx.fillStyle = color('plum0');
  ctx.fillRect(19, 11, 122, 1);
  ctx.fillStyle = color('gold1');
  ctx.fillRect(18, 79, 124, 1);

  const slide = frame <= 0 ? -60 : frame === 1 ? -20 : 0;
  // Portrait disc, 48x48 at 1x, moon-round.
  ctx.save();
  ctx.beginPath();
  ctx.arc(52 + slide, 45, 23, 0, Math.PI * 2);
  ctx.clip();
  drawSprite(ctx, HINA_PORTRAIT, frame >= 3 ? 2 : 0, 52 + slide, 45);
  ctx.restore();
  circle(ctx, 52 + slide, 45, 24, color(t[1]));
  circle(ctx, 52 + slide, 45, 23, color(t[2]));

  // Brush kanji: moon.
  if (frame >= 2) drawBrushText(ctx, 'moon', 92, 20, { color: 'moon3', scale: 2 });
  if (frame >= 4) {
    drawText(ctx, 'MIRROR BLOOM', 92, 56, { color: 'gold2' });
    drawText(ctx, 'THE MOON ANSWERS', 92, 66, { color: 'moon1' });
  }
  // Bloom core on the last frames.
  if (frame >= 4) {
    const r = frame >= 5 ? 7 : 4;
    disc(ctx, 52, 45, r, color(t[0]));
    circle(ctx, 52, 45, r + 2, color(t[1]));
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Pool
// ---------------------------------------------------------------------------

function makeSlot() {
  return { active: false, kind: '', t: 0, dur: 0, x: 0, y: 0, dir: 0, tint: 'moon', seed: 0, w: 0, h: 0, snapshot: null, strength: 0 };
}

const pool = Array.from({ length: POOL_MAX }, makeSlot);
let cursor = 0;
let time = 0;
let spawned = 0;
let dropped = 0;
const flashTimes = new Float64Array(16);
let flashCursor = 0;
let flashCount = 0;

function flashAllowed() {
  // Count entries within the last second.
  let n = 0;
  for (let i = 0; i < flashTimes.length; i++) {
    if (time - flashTimes[i] < 1) n++;
  }
  return n < FLASHES_PER_SECOND;
}

function recordFlash() {
  flashTimes[flashCursor] = time;
  flashCursor = (flashCursor + 1) % flashTimes.length;
  flashCount++;
}

function push(kind, opts = {}) {
  const def = EFFECTS[kind];
  if (!def) throw new Error(`unknown vfx: ${kind}`);
  let slot = null;
  for (let n = 0; n < POOL_MAX; n++) {
    const s = pool[(cursor + n) % POOL_MAX];
    if (!s.active) { slot = s; cursor = (cursor + n + 1) % POOL_MAX; break; }
  }
  if (!slot) { dropped++; return null; }
  slot.active = true;
  slot.kind = kind;
  slot.t = 0;
  slot.dur = opts.duration ?? def.dur;
  slot.x = opts.x ?? 0;
  slot.y = opts.y ?? 0;
  slot.dir = opts.dir ?? 0;
  slot.tint = opts.tint ?? 'moon';
  slot.seed = (opts.seed ?? Math.floor(rnd(spawned + 1, 1) * 1e6)) | 0;
  slot.w = opts.w ?? 0;
  slot.h = opts.h ?? 0;
  slot.snapshot = opts.snapshot ?? null;
  slot.strength = opts.strength ?? FLASH_MAX;
  spawned++;
  if (def.flash && flashAllowed()) recordFlash();
  return slot;
}

export const vfx = {
  /**
   * spawn('parry', {x, y, tint}) etc. Composite names fan out into several
   * pooled effects. Returns the number of effects spawned.
   */
  spawn(name, opts = {}) {
    const { x = 0, y = 0, dir = 0, tint = 'moon' } = opts;
    const base = { x, y, dir, tint, seed: opts.seed };
    switch (name) {
      case 'hit':
        push('spark', { ...base, seed: (base.seed ?? 7) + 1 });
        push('spark', { ...base, dir: dir + 1.4, seed: (base.seed ?? 7) + 2 });
        push('spark', { ...base, dir: dir - 1.2, seed: (base.seed ?? 7) + 3 });
        push('chip', { ...base, seed: (base.seed ?? 7) + 4 });
        push('chip', { ...base, dir: dir + 0.8, tint: 'verm', seed: (base.seed ?? 7) + 5 });
        push('glint', base);
        push('flash', { ...base, strength: 0.03 });
        return 7;
      case 'crit':
        for (let i = 0; i < 6; i++) push('spark', { ...base, dir: dir + i, tint: 'gold', seed: (base.seed ?? 11) + i });
        push('parry', { ...base, tint: 'gold' });
        push('impact', { ...base, w: opts.w, h: opts.h, snapshot: opts.snapshot });
        return 8;
      case 'kill':
        for (let i = 0; i < 8; i++) push('shard', { ...base, dir: (i / 8) * Math.PI * 2, seed: (base.seed ?? 3) + i });
        for (let i = 0; i < 6; i++) push('petal', { ...base, seed: (base.seed ?? 3) + 20 + i });
        push('ink', base);
        push('flash', { ...base, strength: 0.05 });
        return 16;
      case 'flip':
        push('flip_ring', base);
        for (let i = 0; i < 10; i++) push('shard', { ...base, dir: (i / 10) * Math.PI * 2, seed: (base.seed ?? 5) + i });
        push('flash', { ...base, strength: 0.03 });
        return 12;
      case 'blossom':
      case 'chain':
      case 'ward':
        push(`talisman_${name}`, base);
        return 1;
      case 'bloom':
        push('bloom', { ...base, x: opts.x ?? 240, y: opts.y ?? 135 });
        push('flash', { ...base, strength: 0.05 });
        return 2;
      case 'slash':
      case 'parry':
      case 'spark':
      case 'chip':
      case 'ink':
      case 'petal':
      case 'shard':
      case 'flip_ring':
      case 'glint':
      case 'impact':
      case 'flash':
        push(name, opts);
        return 1;
      default:
        throw new Error(`unknown vfx: ${name}`);
    }
  },

  update(dt) {
    if (dt <= 0) return;
    time += dt;
    for (let i = 0; i < POOL_MAX; i++) {
      const s = pool[i];
      if (!s.active) continue;
      s.t += dt;
      if (s.t >= s.dur) {
        s.active = false;
        s.snapshot = null;
      }
    }
  },

  /** Draw on a Canvas 2D context, or on a renderer that exposes .ctx. */
  draw(target) {
    const ctx = target?.ctx ?? target;
    if (!ctx) return;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    for (let i = 0; i < POOL_MAX; i++) {
      const s = pool[i];
      if (!s.active) continue;
      const def = EFFECTS[s.kind];
      const k = Math.min(1, s.t / s.dur);
      def.draw(ctx, s, k);
    }
    ctx.restore();
  },

  reset() {
    for (const s of pool) { s.active = false; s.snapshot = null; }
    time = 0;
    spawned = 0;
    dropped = 0;
    flashCount = 0;
    flashTimes.fill(-1e9);
  },

  stats() {
    let active = 0;
    for (const s of pool) if (s.active) active++;
    return { active, spawned, dropped, flashes: flashCount, time };
  },

  get time() { return time; },
};

flashTimes.fill(-1e9);
