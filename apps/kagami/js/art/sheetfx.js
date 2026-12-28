// KAGAMI 9.0 pixel-art FX strips from the CC0 Sengoku Pixel Pack.
//
// vfx.js calls `packFx.handles(kind, layer)` before drawing its own procedural
// effect; when true, vfx.js skips the procedural pass and calls drawUnder /
// drawOver here instead. Strips are white->grey 256px cells, tinted per FX
// colour id and cached. Only a subset of FX kinds are overridden: the big
// flashy slashes, petal storm, parry dome, chain, thunder, foxfire, mirror
// burst, bell toll, death pop, blink and dash. Small sparks / ground cues keep
// the procedural pixel-crisp path.

import { SENGOKU_FX } from './sengoku-manifest.js';

const IMGS = {};
for (const [key, def] of Object.entries(SENGOKU_FX)) {
  const sh = { ...def, key, img: new Image(), ready: false };
  IMGS[key] = sh;
  sh.img.onload = () => { if (sh.img.naturalWidth > 0) sh.ready = true; };
  sh.img.src = def.src;
}

export function preloadFx(timeout = 9000) {
  return Promise.all(Object.values(IMGS).map((sh) => new Promise((resolve) => {
    if (sh.ready) return resolve();
    let done = false;
    const fin = () => { if (!done) { done = true; resolve(); } };
    const t = setTimeout(fin, timeout);
    sh.img.addEventListener('load', () => { clearTimeout(t); fin(); }, { once: true });
    sh.img.addEventListener('error', () => { clearTimeout(t); fin(); }, { once: true });
  })));
}

const COL = ['#f5b0c3', '#ff5a5f', '#f6c453', '#4bbd8c', '#b4d3e6', '#c9b8d8', '#fff3e0', '#b9a6ff', '#ff6b8a', '#6ff0f0', '#ff8f66', '#cfeaff'];
const KIND_COL = ['#ff8f66', '#ff6a4a', '#c98bff', '#6ff0f0', '#ff5a5f', '#ffb15c', '#b4d3e6'];

// Use plain <canvas> elements (not OffscreenCanvas): Chromium headless
// mis-renders rotated/scaled OffscreenCanvas sources.
function OFF(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}
const _tint = new Map();

function tinted(key, hex) {
  const sh = IMGS[key];
  if (!sh || !sh.ready) return null;
  const ck = key + ':' + hex;
  let c = _tint.get(ck);
  if (c) return c;
  const W = sh.img.naturalWidth, H = sh.img.naturalHeight;
  c = OFF(W, H);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = false;
  g.drawImage(sh.img, 0, 0);
  const cr = parseInt(hex.slice(1, 3), 16) / 255, cg = parseInt(hex.slice(3, 5), 16) / 255, cb = parseInt(hex.slice(5, 7), 16) / 255;
  try {
    const id = g.getImageData(0, 0, W, H); const d = id.data;
    // Pack sheet stray: jp_petal_storm frames 5..11 carry an opaque black bar
    // along the bottom of the frame (x≈50..204, y>=228). Mask it before tinting.
    if (key === 'petal_storm') {
      const fr = Math.max(0, Math.floor((W / 256) - 1));
      for (let y = 228; y < H; y++) {
        for (let x = 48; x <= 206; x++) {
          for (let f = 5; f <= fr; f++) {
            const i = (y * W + f * 256 + x) * 4;
            if (d[i + 3] > 0 && y >= 230) d[i + 3] = 0;
          }
        }
      }
    }
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      d[i] = d[i] * cr; d[i + 1] = d[i + 1] * cg; d[i + 2] = d[i + 2] * cb;
    }
    g.putImageData(id, 0, 0);
  } catch { /* keep untinted */ }
  _tint.set(ck, c);
  return c;
}

// Draw one 256px cell of a strip with anchor offset (+ optional flip/rotation/scale).
function stamp(ctx, key, hex, frame, x, y, s, rot, anchor, alpha) {
  const sh = IMGS[key];
  if (!sh || !sh.ready) return;
  const cv = tinted(key, hex) || sh.img;
  const cell = sh.cell || 256;
  const f = Math.max(0, Math.min(sh.frames - 1, frame));
  let ax, ay;
  if (anchor === 'left') { ax = 0; ay = cell / 2; }
  else if (anchor === 'bottom') { ax = cell / 2; ay = cell; }
  else { ax = cell / 2; ay = cell / 2; }
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (alpha != null) ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.translate(Math.round(x), Math.round(y));
  if (rot) ctx.rotate(rot);
  if (s !== 1) ctx.scale(s, s);
  ctx.drawImage(cv, f * cell, 0, cell, cell, -ax, -ay, cell, cell);
  ctx.restore();
}

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const colOf = (c) => COL[Math.max(0, Math.min(COL.length - 1, Math.floor(c || 0)))];

// ---------------------------------------------------------------------------
// Per-kind paint routines
// ---------------------------------------------------------------------------
function paintSlashArc(ctx, f, k) {
  const range = f.a > 4 ? f.a : 64;
  const aux = f.aux | 0;
  const weapon = Math.floor(aux / 4) % 4; // 0 katana, 1 tessen, 2 odachi, 3 dash
  const heavy = (aux & 1) === 1;
  const finisher = (aux & 2) === 2;
  let dx = +f.ax || 0, dy = +f.ay || 0;
  if (!dx && !dy) dx = 1;
  const dir = Math.atan2(dy, dx);
  let hex = colOf(f.c);
  if (weapon === 1 && f.c === 0) hex = '#e8f6ff'; // tessen wind blades: pale steel
  if (weapon === 2 && f.c === 0) hex = '#ffd28a'; // odachi: warm gold slash
  const alpha = k > 0.8 ? (1 - k) / 0.2 : 1;
  if (weapon === 1) {
    // Tessen fan: sickle-wind crescent; finisher scatters shuriken blades.
    if (finisher) {
      const key2 = 'shuriken_scatter';
      const s2 = clamp(range / 150, 0.42, 1.05);
      const fr2 = Math.floor(clamp(k, 0, 0.999) * IMGS[key2].frames);
      stamp(ctx, key2, hex, fr2, f.x + Math.cos(dir) * 6, f.y - 10 + Math.sin(dir) * 6, s2, dir, 'center', alpha);
    } else {
      const s = clamp(range / (heavy ? 165 : 190), 0.42, 1.05);
      const fr = Math.floor(clamp(k, 0, 0.999) * IMGS.sickle_wind.frames);
      stamp(ctx, 'sickle_wind', hex, fr, f.x + Math.cos(dir) * 6, f.y - 10 + Math.sin(dir) * 6, s, dir, 'left', alpha);
    }
    return;
  }
  if (finisher) {
    const s = clamp(range / (weapon === 2 ? 120 : 145), 0.45, 1.25);
    const fr = Math.floor(clamp(k, 0, 0.999) * IMGS.cross_slash.frames);
    stamp(ctx, 'cross_slash', hex, fr, f.x + Math.cos(dir) * 6, f.y - 10 + Math.sin(dir) * 6, s, dir, 'center', alpha);
    return;
  }
  const s = clamp(range / (weapon === 2 ? (heavy ? 120 : 132) : (heavy ? 145 : 168)), 0.42, 1.35);
  const key = 'iai_slash';
  const fr = Math.floor(clamp(k, 0, 0.999) * IMGS[key].frames);
  const off = heavy ? 6 : 4;
  stamp(ctx, key, hex, fr, f.x + Math.cos(dir) * off, f.y - 10 + Math.sin(dir) * off, s, dir, 'left', alpha);
}

function paintSlashRing(ctx, f, k) {
  const range = f.a > 6 ? f.a : 70;
  const hex = colOf(f.c);
  const s = clamp(range / 172, 0.4, 1.0);
  const fr = Math.floor(clamp(k, 0, 0.999) * IMGS.spin_slash.frames);
  stamp(ctx, 'spin_slash', hex, fr, f.x, f.y - 8, s, 0, 'center', 1);
}

function petalGeometry(f) {
  return { a: f.a > 10 ? f.a : 100, fr: 0 };
}
function paintPetalUnder(ctx, f, k) {
  const a = f.a > 10 ? f.a : 100;
  const s = clamp(a / 205, 0.4, 1.2);
  const fr = Math.floor(clamp(k, 0, 0.999) * IMGS.seal_circle.frames);
  // pixel seal circle on the floor instead of the procedural glow vortex
  stamp(ctx, 'seal_circle', '#ffd9e4', fr, f.x, f.y - 4, s, 0, 'center', 0.85);
}
function paintPetalNova(ctx, f, k) {
  const a = f.a > 10 ? f.a : 100;
  const hex = '#ffd9e4';
  const key = 'petal_storm';
  const fr = Math.floor(clamp(k, 0, 0.999) * IMGS[key].frames);
  const s = clamp(a / 290, 0.36, 0.9);
  const R = a * 0.78;
  const n = 4;
  const base = (f.seed || 0) * 0.7;
  const fade = k > 0.78 ? (1 - k) / 0.22 : 1;
  // four petal drifts orbiting outside the clear eye around the keeper
  for (let i = 0; i < n; i++) {
    const ang = base + i * (Math.PI * 2 / n) + k * 1.1;
    const px = f.x + Math.cos(ang) * R, py = f.y - 8 + Math.sin(ang) * R * 0.72;
    stamp(ctx, key, hex, (fr + i * 3) % IMGS[key].frames, px, py, s, ang + Math.PI * 0.5, 'center', fade);
  }
}

function paintParry(ctx, f, k) {
  const a = f.a > 6 ? f.a : 46;
  const s = clamp(a / 95, 0.42, 0.85);
  const fr = Math.floor(clamp(k, 0, 0.999) * IMGS.ward_barrier.frames);
  stamp(ctx, 'ward_barrier', '#ffe9a8', fr, f.x, f.y - 10, s, 0, 'center', 1);
}

function paintChain(ctx, f, k) {
  const ex = f.ax, ey = f.ay;
  const fr = Math.floor(clamp(k, 0, 0.999) * IMGS.chain_bind.frames);
  // chains lock around the hooked target (endpoint)
  const s = 0.78;
  stamp(ctx, 'chain_bind', '#b4d3e6', fr, ex || f.x, (ey || f.y) - 10, s, 0, 'center', 1);
  // small echo at the caster's hand toward target
  const d = Math.hypot((ex || 0) - f.x, (ey || 0) - f.y);
  if (d > 40) {
    const mx = (f.x + ex) / 2, my = (f.y + ey) / 2 - 10;
    stamp(ctx, 'chain_bind', '#b4d3e6', fr, mx, my, clamp(d / 500, 0.35, 0.6), Math.atan2(ey - f.y, ex - f.x), 'center', 0.85);
  }
}

function paintThunder(ctx, f, k) {
  const a = f.a > 8 ? f.a : 40;
  const s = clamp(a / 55, 0.6, 1.45);
  const fr = Math.floor(clamp(k, 0, 0.999) * IMGS.raikiri.frames);
  stamp(ctx, 'raikiri', '#ffe08a', fr, f.x, f.y + 6, s, 0, 'bottom', 1);
}

function paintFoxfire(ctx, f, k) {
  const a = f.a > 8 ? f.a : 34;
  const s = clamp(a / 68, 0.45, 1.2);
  const fr = Math.floor(clamp(k, 0, 0.999) * IMGS.kitsunebi.frames);
  stamp(ctx, 'kitsunebi', '#7fe0b8', fr, f.x, f.y - 12, s, (f.seed || 0) * 0.3 + k * 1.6, 'center', 1);
}

function paintMirror(ctx, f, k) {
  const a = f.a > 8 ? f.a : 40;
  const s = clamp(a / 88, 0.45, 1.35);
  const fr = Math.floor(clamp(k, 0, 0.999) * IMGS.cross_slash.frames);
  stamp(ctx, 'cross_slash', '#cfe6ff', fr, f.x, f.y - 10, s, (f.seed || 0) * 0.5, 'center', 1);
}

function paintBell(ctx, f, k) {
  const a = f.a > 12 ? f.a : 80;
  const s = clamp(a / 150, 0.5, 1.4);
  const fr = Math.floor(clamp(k, 0, 0.999) * IMGS.drum_wave.frames);
  stamp(ctx, 'drum_wave', '#ffe08a', fr, f.x, f.y - 10, s, 0, 'center', 1);
}

function paintDeath(ctx, f, k) {
  const a = f.a > 6 ? f.a : 30;
  const ci = Math.max(0, Math.min(KIND_COL.length - 1, Math.floor(f.c || 0) % 10 % KIND_COL.length));
  const hex = f.c >= 10 ? '#ff5a5f' : KIND_COL[ci];
  // smaller ink pop drawn UNDER the actors (floor splat, never covers Hina)
  const s = clamp(a / 105, 0.26, 0.78);
  const fr = Math.floor(clamp(k, 0, 0.999) * IMGS.ink_splatter.frames);
  stamp(ctx, 'ink_splatter', hex, fr, f.x, f.y - 6, s, (f.seed || 0) * 0.4, 'center', (k > 0.75 ? (1 - k) / 0.25 : 1) * 0.92);
}

function paintBlink(ctx, f, k) {
  const fr = Math.floor(clamp(k, 0, 0.999) * IMGS.smoke_escape.frames);
  stamp(ctx, 'smoke_escape', '#b9a6ff', fr, f.x, f.y - 10, 0.72, (f.seed || 0) * 0.3, 'center', 1);
}

function paintDashPuff(ctx, f, k) {
  const dx = -(f.ax || -1), dy = -(f.ay || 0); // ax,ay point back along the dash
  const ang = Math.atan2(dy, dx);
  const fr = Math.floor(clamp(k, 0, 0.999) * IMGS.afterimage_dash.frames);
  const hex = f.c === 4 ? '#cfeaff' : colOf(f.c);
  stamp(ctx, 'afterimage_dash', hex, fr, f.x - Math.cos(ang) * 8, f.y - 10 - Math.sin(ang) * 8, 0.5, ang, 'left', 1);
}

const RULES = {
  1: { layers: ['over'], over: paintSlashArc, need: 'iai_slash' },
  2: { layers: ['over'], over: paintSlashRing, need: 'spin_slash' },
  4: { layers: ['under', 'over'], over: paintParry, need: 'ward_barrier' },
  7: { layers: ['under', 'over'], under: paintPetalUnder, over: paintPetalNova, need: 'petal_storm' },
  8: { layers: ['over'], over: paintChain, need: 'chain_bind' },
  9: { layers: ['under', 'over'], over: paintThunder, need: 'raikiri' },
  12: { layers: ['under', 'over'], over: paintBlink, need: 'smoke_escape' },
  13: { layers: ['under', 'over'], over: paintFoxfire, need: 'kitsunebi' },
  14: { layers: ['under', 'over'], over: paintMirror, need: 'cross_slash' },
  17: { layers: ['under', 'over'], over: paintBell, need: 'drum_wave' },
  20: { layers: ['under', 'over'], under: paintDeath, need: 'ink_splatter' },
};

function readyFor(rule) {
  if (!rule) return false;
  if (rule.need === 'petal_storm') {
    return [IMGS.petal_storm, IMGS.seal_circle].every((s) => s && s.ready);
  }
  if (rule.need === 'iai_slash') {
    return [IMGS.iai_slash, IMGS.spin_slash, IMGS.cross_slash, IMGS.sickle_wind, IMGS.shuriken_scatter].every((s) => s && s.ready);
  }
  const a = IMGS[rule.need];
  return Boolean(a && a.ready);
}

export function createSheetFx() {
  return {
    handles(kind, layer) {
      const rule = RULES[kind];
      if (!rule || !rule.layers.includes(layer)) return false;
      return readyFor(rule);
    },
    drawUnder(ctx, f, k, time) {
      const rule = RULES[f.kind];
      if (!rule || !rule.under) return;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = 1;
      try { rule.under(ctx, f, k, time); } catch { /* ignore draw errors */ }
      ctx.restore();
    },
    drawOver(ctx, f, k, time) {
      const rule = RULES[f.kind];
      if (!rule) return;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = 1;
      try { rule.over(ctx, f, k, time); } catch { /* ignore draw errors */ }
      ctx.restore();
    },
    stats() {
      const out = {};
      for (const [k, sh] of Object.entries(IMGS)) out[k] = sh.ready;
      return out;
    },
  };
}
