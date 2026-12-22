// WS-7 integration: the bridge between WS-3 art and the engine / combat.
//
// WS-3 authors art as palette-indexed row data ({ w, h, anchor, legend, frames }).
// The renderer and the combat entities want baked canvases, so this module is
// the one place that compiles rows -> canvases, and the one place that decides
// which sprite an entity state shows. Nothing here re-authors art.

import { bayer, color } from '../art/palette.js';
import { bakeFrame, compileSprite, drawSprite, precompile, reflectionOf } from '../art/sprite.js';
import { HINA } from '../art/hina.js';
import { BESTIARY, BESTIARY_REFLECTIONS } from '../art/bestiary.js';
import { PROPS, TILES, tileArt } from '../art/tiles.js';

// ---------------------------------------------------------------------------
// Rows -> canvas
// ---------------------------------------------------------------------------

export function bakeRows(rows, legend, w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  g.imageSmoothingEnabled = false;
  for (let y = 0; y < h; y++) {
    const row = rows[y];
    if (!row) continue;
    for (let x = 0; x < w; x++) {
      const ch = row[x];
      if (ch === undefined || ch === '.' || ch === ' ') continue;
      g.fillStyle = color(legend[ch] ?? ch);
      g.fillRect(x, y, 1, 1);
    }
  }
  return canvas;
}

// A WS-3 spec (rows) -> a renderer sprite ({w,h,ax,ay,frames:[canvas]}).
export function toRendererSprite(art) {
  const frames = [];
  for (let i = 0; i < art.frames.length; i++) frames.push(bakeRows(art.frames[i], art.legend, art.w, art.h));
  const anchor = art.anchor ?? [Math.floor(art.w / 2), art.h - 1];
  return { w: art.w, h: art.h, ax: anchor[0], ay: anchor[1], frames, flipped: null, shadow: null };
}

// ---------------------------------------------------------------------------
// Tileset for the IsoRenderer.
//
// The renderer asks a tileset for `tiles[frame]` (wall height) and an image per
// frame. WS-3 tile art is already a full 32x16 diamond (or 32x24 wall), so we
// pre-fill the renderer's image cache and keep the defs minimal.
// ---------------------------------------------------------------------------

const GROUND_ART = {
  '.': 'ground_stone',
  ',': 'ground_grass',
  '=': 'bridge',
  's': 'ground_sakura',
  '~': 'ground_water',
  'w': 'ground_gravel',
  'i': 'ground_gravel',
  'p': 'ground_stone',
  '^': 'ground_gravel',
  ' ': 'cliff',
};

// Each region tints its two common floors: same tiles, different ground.
const REGION_GROUND = {
  shrine: { '.': 'ground_stone', ',': 'ground_sakura' },
  bamboo: { '.': 'ground_bamboo', ',': 'ground_grass' },
  inkwell: { '.': 'ground_ink', ',': 'ground_gravel' },
  sanctum: { '.': 'ground_sanctum', ',': 'ground_sakura' },
};

// Quiet floors for big open rooms: no per-tile rim, no salt-and-pepper.
const CALM_GROUND = { '.': 'ground_stone_calm', ',': 'ground_sakura_calm' };

export const WALL_CHARS = { wall: 'W', gate: 'G', breakable: 'B', mirror: 'M', ward: 'V', screen: 'C' };
export const WALL_KIND_OF = Object.fromEntries(Object.entries(WALL_CHARS).map(([kind, ch]) => [ch, kind]));

function makeTileSet(layer, region, calm = false) {
  const tiles = {};
  const cache = new Map();
  for (const ch of Object.keys(GROUND_ART)) {
    const name = (calm && CALM_GROUND[ch]) || (REGION_GROUND[region] && REGION_GROUND[region][ch]) || GROUND_ART[ch];
    // Every variant frame is baked once; the plate picks one per tile. This is
    // what keeps the floor from reading as one stamp repeated.
    const variants = [];
    const first = tileArt(name, { layer });
    for (let f = 0; f < first.frames; f++) {
      const art = tileArt(name, { layer, frame: f });
      variants.push(bakeRows(art.rows, art.legend, art.w, art.h));
    }
    tiles[ch.charCodeAt(0)] = { height: 0 };
    cache.set(ch.charCodeAt(0), variants);
  }
  for (const [kind, ch] of Object.entries(WALL_CHARS)) {
    // Walls are two 8px steps tall: the art includes the footprint at its base.
    // A breakable wall gets its own cracked art so the secret reads.
    const art = tileArt(kind === 'breakable' ? 'wall_cracked' : 'wall', { layer });
    tiles[ch.charCodeAt(0)] = { height: 2 };
    cache.set(ch.charCodeAt(0), bakeRows(art.rows, art.legend, art.w, art.h));
  }
  return { tiles, _cache: cache };
}

const TILESETS = new Map();
export function tilesetFor(layer, region = 'shrine', calm = false) {
  const key = layer + ':' + region + (calm ? ':calm' : '');
  let set = TILESETS.get(key);
  if (!set) {
    set = makeTileSet(layer, region, calm);
    TILESETS.set(key, set);
  }
  return set;
}

// ---------------------------------------------------------------------------
// Props: WS-3 has four authored props. Other content prop kinds borrow the one
// whose silhouette reads closest, so every prop still comes from WS-3 art.
// ---------------------------------------------------------------------------

const PROP_ART = {
  torii: 'torii', gate: 'torii', shrine: 'torii', 'folding-screen': 'banner', 'ward-paper': 'banner',
  lantern: 'lantern', 'lantern-post': 'lantern', 'empty-pedestal': 'lantern', altar: 'lantern',
  forge: 'lantern', gallery: 'lantern', well: 'lantern', moon: 'lantern', koi: 'lantern',
  bell: 'banner', mirror: 'banner', scroll: 'banner', inkpot: 'banner', signpost: 'banner',
  statue: 'torii', bamboo: 'bamboo', sakura: 'sakura_tree', grass: 'bamboo', 'bridge-rope': 'banner',
  frond: 'frond', fox_spirit: 'fox_spirit', shrine_keeper: 'shrine_keeper',
};

const propCache = new Map();

export function propSprite(kind, layer) {
  const key = kind + '|' + layer;
  const hit = propCache.get(key);
  if (hit) return hit;
  const name = PROP_ART[kind] || 'lantern';
  const art = tileArt(name, { layer });
  const sprite = toRendererSprite({ ...art, frames: [art.rows] });
  propCache.set(key, sprite);
  return sprite;
}

// ---------------------------------------------------------------------------
// Hina
// ---------------------------------------------------------------------------

const DIRS = ['down', 'up', 'left', 'right'];

function hinaSets(layer) {
  if (layer === 'reflection') {
    if (!hinaSets._ref) {
      const out = {};
      for (const d of DIRS) {
        const spec = reflectionOf(HINA[d]);
        // reflectionOf drops the bake cache; give it a fresh one.
        spec._cache = new Array(spec.frames.length).fill(null);
        out[d] = spec;
      }
      hinaSets._ref = out;
    }
    return hinaSets._ref;
  }
  return HINA;
}

// Ground facing -> one of the four authored directions, in iso screen space.
export function dirOf(e) {
  const dx = e.dirX - e.dirY;
  const dy = (e.dirX + e.dirY) * 0.5;
  if (Math.abs(dy) > Math.abs(dx) * 0.85) return dy < 0 ? 'up' : 'down';
  return dx < 0 ? 'left' : 'right';
}

function hinaState(o) {
  switch (o.state) {
    case 'run': return 'run';
    case 'dash': return 'dash';
    case 'attack': return o.attack === 'heavy' ? 'heavy' : 'light';
    case 'parry':
    case 'guard': return 'parry';
    case 'cast':
    case 'ultimate': return 'cast';
    case 'flip': return 'flip';
    case 'hurt':
    case 'dead': return 'hurt';
    default: return 'idle';
  }
}

function frameOf(sprite, state, t) {
  const st = sprite.states[state] || sprite.states.idle;
  const fps = st.fps || sprite.fps;
  let i = Math.floor(t * fps);
  if (st.loop === false) i = Math.min(st.frames.length - 1, i);
  else i %= st.frames.length;
  return st.frames[i];
}

function blit(ctx, sprite, frame, x, y, { flip = false, scale = 1, alpha = 1, flash = 0 } = {}) {
  const opts = { flip, scale, alpha };
  drawSprite(ctx, sprite, frame, x, y, opts);
  if (flash > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(0.7, flash);
    drawSprite(ctx, sprite, frame, x, y, opts);
    ctx.restore();
  }
}

// Luster lives on Hina, not in a corner gauge: a thin moon ring at her feet
// that fills clockwise, gold at the tip. Unfilled track is dim indigo.
function lusterRing(ctx, x, y, value, max, layer = 'living') {
  if (!max || value === undefined) return;
  const ratio = Math.max(0, Math.min(1, value / max));
  const rx = 10;
  const ry = 5;
  const N = 32;
  const hot = layer === 'reflection' ? '#c5ffe3' : '#f2c14e';
  const cool = layer === 'reflection' ? '#7fd6b2' : '#c9d8ee';
  for (let i = 0; i < N; i++) {
    const u = i / N;
    const a = -Math.PI / 2 + u * Math.PI * 2;
    const px = Math.round(x + Math.cos(a) * rx);
    const py = Math.round(y + Math.sin(a) * ry);
    if (u <= ratio) {
      ctx.fillStyle = u > ratio - 0.09 ? hot : cool;
      ctx.fillRect(px, py, 1, 1);
      if (u > ratio - 0.09) ctx.fillRect(px, py - 1, 1, 1);
    } else if (u < ratio + 0.4) {
      ctx.fillStyle = 'rgba(74,86,112,0.6)';
      ctx.fillRect(px, py, 1, 1);
    }
  }
}

function drawHina(ctx, sx, sy, e, o, layer) {
  const set = hinaSets(layer)[dirOf(e)];
  const state = hinaState(o);
  const frame = frameOf(set, state, o.t ?? 0);
  lusterRing(ctx, sx, sy, e.luster, e.maxLuster, layer);
  blit(ctx, set, frame, sx, sy, { alpha: o.alpha ?? 1, flash: o.flash ?? 0 });
}

// ---------------------------------------------------------------------------
// Yokai + bosses
// ---------------------------------------------------------------------------

const ENEMY_ART = {
  chochin: 'chochin', kasa: 'kasa', sumiNezumi: 'sumi',
  bellOni: 'kasa', koiSpirit: 'chochin', craneFledgling: 'chochin',
  paperWisp: 'chochin', inkBlot: 'sumi', wardKeeper: 'kasa', mirrorMoth: 'chochin',
  inkCrane: 'inkCrane', ink_crane: 'inkCrane',
  bell_widow: 'kasa', mirror_thief: 'hina', paper_moon: 'inkCrane',
  lantern_warden: 'kasa', koi_ascendant: 'chochin', blot_self: 'sumi',
};

const BOSS_SCALE = { bell_widow: 2, mirror_thief: 2, paper_moon: 1, ink_crane: 1, inkCrane: 1 };

function enemyState(o) {
  switch (o.state) {
    case 'chase': return 'move';
    case 'wind': return 'windup';
    case 'strike': return 'strike';
    case 'recover': return 'recover';
    case 'stagger': return 'stagger';
    case 'dead': return 'death';
    default: return 'idle';
  }
}

function enemySet(kind, layer) {
  if (kind === 'hina') return null;
  const art = ENEMY_ART[kind] || 'chochin';
  const table = layer === 'reflection' ? BESTIARY_REFLECTIONS : BESTIARY;
  return table[art] || table.chochin;
}

// The tell: the brightest thing on screen, two-frame, above the enemy's head.
// Gold-white core, vermilion tips, no soft glow.
function telegraph(ctx, x, y, t) {
  const pulse = Math.floor(t * 12) % 2;
  ctx.fillStyle = '#ffe6a1';
  ctx.fillRect(x, y - 4, 1, 9);
  ctx.fillRect(x - 4, y, 9, 1);
  ctx.fillRect(x - 1, y - 1, 3, 3);
  ctx.fillStyle = '#f2f7ff';
  ctx.fillRect(x, y - 1, 1, 1);
  ctx.fillStyle = '#e8503a';
  ctx.fillRect(x - 1, y - 5 - pulse, 1, 1);
  ctx.fillRect(x + 2, y + 4 + pulse, 1, 1);
  ctx.fillRect(x - 5 - pulse, y + 1, 1, 1);
  ctx.fillRect(x - 3, y - 3, 1, 1);
  ctx.fillRect(x + 3, y + 3, 1, 1);
  ctx.fillRect(x + 3, y - 3, 1, 1);
  ctx.fillRect(x - 3, y + 3, 1, 1);
}

function drawEnemy(ctx, sx, sy, e, o, layer) {
  if (o.dead && (o.alpha ?? 1) <= 0) return;
  const kind = e.def?.id ?? 'chochin';
  const set = enemySet(kind, layer);
  if (!set) {
    drawHina(ctx, sx, sy, e, o, layer);
    return;
  }
  let state = enemyState(o);
  if (o.dead) state = 'death';
  const frame = frameOf(set, state, o.t ?? 0);
  const scale = BOSS_SCALE[kind] ?? (e.boss ? 1 : 1);
  if (!o.dead && state === 'windup') telegraph(ctx, sx, sy - set.h * scale, o.t ?? 0);
  blit(ctx, set, frame, sx, sy, { scale, alpha: o.alpha ?? 1, flip: o.flip === -1, flash: o.flash ?? 0 });
}

// ---------------------------------------------------------------------------
// Public adapter: the `art` object combat entities call.
// ---------------------------------------------------------------------------

// Contact shadow under a drawn body: one hard 2:1 ellipse, no blur. It seats
// the character on the floor instead of floating over it.
function bodyShadow(ctx, x, y, rx = 6, ry = 2) {
  ctx.fillStyle = 'rgba(11,10,18,0.5)';
  for (let dy = -ry; dy <= ry; dy++) {
    const span = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry + 0.5))));
    if (span > 0) ctx.fillRect(Math.round(x) - span, Math.round(y) + dy, span * 2 + 1, 1);
  }
}

export const ART = {
  draw(kind, ctx, sx, sy, e, o = {}) {
    const layer = o.layer || (e && e.world && e.world.layer) || 'living';
    bodyShadow(ctx, sx, sy, kind === 'hina' ? 7 : 6, 2);
    if (kind === 'hina') return drawHina(ctx, sx, sy, e, o, layer);
    return drawEnemy(ctx, sx, sy, e, o, layer);
  },
};

// Bake every frame we will actually show, once, at boot. After this the hot
// path only blits.
export function prewarmArt() {
  for (const d of DIRS) precompile(HINA[d]);
  for (const s of Object.values(BESTIARY)) precompile(s);
  for (const s of Object.values(BESTIARY_REFLECTIONS)) precompile(s);
  for (const region of ['shrine', 'bamboo', 'inkwell', 'sanctum']) {
    tilesetFor('living', region);
    tilesetFor('reflection', region);
  }
  tilesetFor('living', 'shrine', true);
  tilesetFor('reflection', 'shrine', true);
  for (const kind of Object.keys(PROP_ART)) {
    propSprite(kind, 'living');
    propSprite(kind, 'reflection');
  }
}

// ---------------------------------------------------------------------------
// Room drawing: ground, walls and props through the depth-sorting renderer.
// ---------------------------------------------------------------------------

const HALF_W = 16;
const HALF_H = 8;

// Deterministic 0..1 noise for ambient placement; no allocation, no RNG state.
function hash(x, y, seed = 0) {
  let n = (x * 374761393 + y * 668265263 + seed * 2246822519) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

// One flat floor plate per room/layer, baked on first draw. Ground never
// occludes anything, so it does not need to go through the depth sort.
const groundPlates = new WeakMap();

function groundPlate(room, layer) {
  const key = layer;
  let byLayer = groundPlates.get(room);
  if (!byLayer) { byLayer = {}; groundPlates.set(room, byLayer); }
  if (byLayer[key]) return byLayer[key];
  const ts = tilesetFor(layer, room.region || 'shrine', room.kind === 'hub');
  const L = room.layer(layer);
  const w = (room.w + room.h) * 16;
  const h = (room.w + room.h) * 8;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  g.imageSmoothingEnabled = false;
  const ox = room.h * 16;
  for (let ty = 0; ty < room.h; ty++) {
    const row = L.ground[ty] || '';
    for (let tx = 0; tx < room.w; tx++) {
      const entry = ts._cache.get(row.charCodeAt(tx));
      if (!entry) continue;
      const img = Array.isArray(entry)
        ? entry[Math.min(entry.length - 1, Math.floor(hash(tx, ty, 7) * entry.length))]
        : entry;
      g.drawImage(img, ox + (tx - ty) * 16 - 16, (tx + ty) * 8);
    }
  }
  const plate = { canvas, ox };
  byLayer[key] = plate;
  return plate;
}

function inView(r, wx, wy, wz = 0, margin = 32) {
  const x = (wx - wy) * HALF_W - r.camera.x;
  const y = (wx + wy) * HALF_H - wz * 8 - r.camera.y;
  return x > -margin - HALF_W && x < 480 + margin + HALF_W && y > -margin - HALF_H && y < 270 + margin + HALF_H;
}

// ---------------------------------------------------------------------------
// Backdrop: a painted night sky with real depth.
//
// Baked once per layer (the gradient is the expensive part), then the moon,
// clouds and shrine ridge are drawn at their own parallax each frame. Living is
// warm vermilion horizon under a moon-silver moon; the reflection inverts the
// key to foxfire and keeps the silhouette.
// ---------------------------------------------------------------------------

const SKY_STOPS = [
  [0, 'ink0'], [24, 'ink2'], [60, 'ind1'], [96, 'ind2'],
  [128, 'ind1'], [150, 'plum0'], [176, 'ind1'], [210, 'ink2'], [269, 'ink0'],
];
const SEP_STOPS = [
  [0, 'ind0'], [24, 'ind1'], [60, 'ind2'], [92, 'jade0'],
  [120, 'ind2'], [150, 'jade0'], [176, 'ind1'], [210, 'ind0'], [269, 'ind0'],
];

const skyCache = {};
function skyCanvas(layer) {
  const key = layer || 'living';
  if (skyCache[key]) return skyCache[key];
  const c = document.createElement('canvas');
  c.width = 480;
  c.height = 270;
  const g = c.getContext('2d');
  const stops = key === 'reflection' ? SEP_STOPS : SKY_STOPS;
  for (let y = 0; y < 270; y++) {
    let i = 0;
    while (i < stops.length - 2 && y > stops[i + 1][0]) i++;
    const a = stops[i];
    const b = stops[i + 1];
    const t = Math.max(0, Math.min(1, (y - a[0]) / Math.max(1, b[0] - a[0])));
    // Solid most of the way; ordered Bayer only across the middle ~31% of a
    // transition, in 4 px blocks - never a 1 px screen-door over the sky.
    if (t < 0.345 || t > 0.655) {
      g.fillStyle = color(t < 0.5 ? a[1] : b[1]);
      g.fillRect(0, y, 480, 1);
    } else {
      g.fillStyle = color(a[1]);
      g.fillRect(0, y, 480, 1);
      g.fillStyle = color(b[1]);
      const k = (t - 0.345) / 0.31;
      for (let x = 0; x < 480; x += 4) {
        if (bayer((x >> 2) & 3, y & 3) < k) g.fillRect(x, y, 4, 1);
      }
    }
  }
  // Stars: sparse, thicker near the top, never over the horizon.
  for (let i = 0; i < 160; i++) {
    const x = Math.floor(hash(i, 1, 3) * 480);
    const y = Math.floor(hash(i, 2, 3) * 150);
    if (y > 130 && hash(i, 3, 3) < 0.6) continue;
    const v = hash(i, 4, 3);
    g.fillStyle = color(v > 0.78 ? 'moon3' : v > 0.4 ? 'moon1' : 'moon0');
    g.fillRect(x, y, 1, 1);
    if (v > 0.92) {
      g.fillStyle = color('moon1');
      g.fillRect(x - 1, y, 1, 1);
      g.fillRect(x + 1, y, 1, 1);
      g.fillRect(x, y - 1, 1, 1);
    }
  }
  skyCache[key] = c;
  return c;
}

// Moon disc with dithered halo, baked per layer.
const moonCache = {};
function moonCanvas(layer) {
  const key = layer || 'living';
  if (moonCache[key]) return moonCache[key];
  const S = 96;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  const cx = S / 2;
  const cy = S / 2;
  const reflection = key === 'reflection';
  const core = reflection ? 'jade3' : 'moon3';
  const rim = reflection ? 'jade2' : 'moon2';
  const shade = reflection ? 'jade1' : 'moon1';
  const halo = reflection ? 'jade2' : 'gold2';
  // Halo: four dithered rings, densest closest to the disc.
  for (let ring = 5; ring >= 1; ring--) {
    const rr = 26 + ring * 5;
    for (let y = -rr; y <= rr; y++) {
      for (let x = -rr; x <= rr; x++) {
        const d = Math.sqrt(x * x + y * y);
        if (d > rr || d < 26) continue;
        const t = 1 - (d - 26) / (rr - 26);
        if (bayer(cx + x, cy + y, 0) < t * 0.2 * (6 - ring) * 0.4) {
          g.fillStyle = color(ring < 3 ? halo : rim);
          g.fillRect(cx + x, cy + y, 1, 1);
        }
      }
    }
  }
  // Disc, lit upper-left.
  for (let y = -24; y <= 24; y++) {
    for (let x = -24; x <= 24; x++) {
      const d = x * x + y * y;
      if (d > 576) continue;
      const edge = Math.sqrt(d) / 24;
      let col = core;
      if (edge > 0.94) col = rim;
      const sh = (x / 24) * 0.5 + (y / 24) * 0.8;
      if (sh > 0.5) col = rim;
      if (sh > 0.85) col = shade;
      g.fillStyle = color(col);
      g.fillRect(cx + x, cy + y, 1, 1);
    }
  }
  // Craters on the lit half.
  const craters = [[-9, -6, 5], [5, -10, 3], [-3, 2, 3], [9, 3, 4], [-12, 8, 2]];
  for (const [ox, oy, rr] of craters) {
    for (let y = -rr; y <= rr; y++) {
      for (let x = -rr; x <= rr; x++) {
        const d = Math.sqrt(x * x + y * y);
        if (d > rr) continue;
        if (d > rr - 1) g.fillStyle = color(rim);
        else if (bayer(cx + ox + x, cy + oy + y) < 0.22) g.fillStyle = color(rim);
        else continue;
        g.fillRect(cx + ox + x, cy + oy + y, 1, 1);
      }
    }
  }
  moonCache[key] = c;
  return c;
}

export function drawBackdrop(r, layer, time = 0) {
  const c = r.ctx;
  const reflection = layer === 'reflection';
  c.drawImage(skyCanvas(layer), 0, 0);

  const mx = Math.round(360 - r.camera.x * 0.05);
  const my = Math.round(58 - r.camera.y * 0.05);
  const moon = moonCanvas(layer);
  c.drawImage(moon, mx - 48, my - 48);
  // Moonlight is the cold key: a shaped pool on the floor, and a small halo
  // (r <= 20) rather than an additive wash.
  r.lightAdd(mx + r.camera.x, my + r.camera.y, 230, reflection ? '#7fd6b2' : '#c9d8ee', 0.16);
  r.glowDot(mx + r.camera.x, my + r.camera.y, 20, reflection ? '#7fd6b2' : '#c9d8ee', 0.18);

  // Ambient event every 7 s: one shooting star, deterministic from the clock.
  const cycle = time % 7;
  if (cycle < 0.8) {
    const n = Math.floor(time / 7);
    // Upper-right sky by default, nudged per event, so it never hides behind
    // the objective banner.
    const x0 = 250 + (hash(n, 1, 31) * 90 | 0);
    const y0 = 24 + (hash(n, 2, 31) * 40 | 0);
    const k = cycle / 0.8;
    for (let i = 0; i < 26; i++) {
      const u = i / 26;
      const x = Math.round(x0 + k * 110 - u * 30);
      const y = Math.round(y0 + k * 40 - u * 11);
      // Solid head, ordered-dither tail: a streak, not a dotted line.
      if (u > 0.35 && ((x + y) & 1)) continue;
      c.fillStyle = color(u < 0.18 ? 'moon3' : u < 0.5 ? 'moon2' : u < 0.8 ? 'moon1' : 'moon0');
      c.fillRect(x, y, 1, 1);
      if (u < 0.12) c.fillRect(x, y + 1, 1, 1);
    }
  }

  // Endings change the hub's sky: the moon restored, or the reflection kept.
  if (r.endingSky === 'restore') {
    for (let a = 0; a < 360; a += 3) {
      const rad = (a * Math.PI) / 180;
      c.fillStyle = color(a % 9 === 0 ? 'gold3' : 'gold1');
      c.fillRect(Math.round(mx + Math.cos(rad) * 40), Math.round(my + Math.sin(rad) * 40), 1, 1);
    }
  } else if (r.endingSky === 'reflection') {
    for (let y = -22; y <= 22; y++) {
      for (let x = -22; x <= 22; x++) {
        const d = x * x + y * y;
        if (d > 484 || d < 300) continue;
        if (((x + y) & 1) && d > 420) continue;
        c.fillStyle = color('jade2');
        c.fillRect(mx + x, my + 138 + y, 1, 1);
      }
    }
  }

  // Cloud bars: warm plum low, cool indigo high, slow drift.
  const cloudCols = reflection ? ['ind2', 'jade0'] : ['ind1', 'plum0'];
  for (let i = 0; i < 6; i++) {
    const cy = 66 + i * 17;
    const off = ((r.camera.x * 0.12 + i * 53 + time * (2 + (i % 3))) % 240) - 90;
    c.fillStyle = color(i % 2 ? cloudCols[0] : cloudCols[1]);
    c.fillRect(Math.round(off), cy, 170, 2);
    c.fillRect(Math.round(off + 46), cy + 3, 96, 1);
    c.fillRect(Math.round(off + 120), cy + 4, 40, 1);
    if (i === 2) {
      c.fillStyle = color(reflection ? 'jade1' : 'gold0');
      c.fillRect(Math.round(off + 60), cy + 2, 50, 1);
    }
  }

  // Shrine ridge, 0.25x: pagoda, hall, torii, bamboo.
  const ox = -r.camera.x * 0.25;
  const oy = -r.camera.y * 0.25;
  const X = (n) => Math.round(n + ox);
  const Y = (n) => Math.round(n + oy);
  c.fillStyle = color('ink1');
  // hill
  for (let x = 0; x < 480; x++) {
    const h = 152 + Math.round(Math.sin((x + ox) * 0.01) * 8 + Math.sin((x + ox) * 0.027 + 1) * 4);
    c.fillRect(x, Y(h), 1, 270);
  }
  c.fillStyle = color('ink2');
  for (let x = 0; x < 480; x++) {
    const h = 154 + Math.round(Math.sin((x + ox) * 0.01) * 8 + Math.sin((x + ox) * 0.027 + 1) * 4);
    if ((x + Math.floor(ox)) % 3 === 0) c.fillRect(x, Y(h), 1, 270);
  }
  // pagoda
  c.fillStyle = color('ink1');
  for (let tier = 0; tier < 3; tier++) {
    const tw = 26 - tier * 6;
    const ty = Y(128 - tier * 11);
    c.fillRect(X(120 - tw / 2), ty, tw, 5);
    c.fillRect(X(123 - tw / 2), ty + 5, tw - 6, 6);
    c.fillStyle = color('gold1');
    c.fillRect(X(126), ty + 3, 1, 1);
    c.fillStyle = color('ink1');
  }
  // hall
  c.fillStyle = color('ink1');
  c.fillRect(X(196), Y(132), 92, 22);
  c.fillRect(X(190), Y(126), 104, 6);
  c.fillStyle = color('verm0');
  c.fillRect(X(198), Y(136), 3, 18);
  c.fillRect(X(238), Y(136), 3, 18);
  c.fillRect(X(280), Y(136), 3, 18);
  // lit windows
  c.fillStyle = color('gold2');
  c.fillRect(X(208), Y(138), 3, 3);
  c.fillRect(X(230), Y(138), 3, 3);
  c.fillRect(X(252), Y(138), 3, 3);
  c.fillStyle = color('gold1');
  c.fillRect(X(208), Y(141), 3, 1);
  c.fillRect(X(230), Y(141), 3, 1);
  c.fillRect(X(252), Y(141), 3, 1);
  // torii
  c.fillStyle = color('verm0');
  c.fillRect(X(318), Y(134), 3, 24);
  c.fillRect(X(348), Y(134), 3, 24);
  c.fillRect(X(314), Y(130), 40, 3);
  c.fillRect(X(316), Y(136), 36, 2);
  c.fillStyle = color('verm1');
  c.fillRect(X(318), Y(134), 1, 24);
  c.fillRect(X(348), Y(134), 1, 24);
  // bamboo
  for (let i = 0; i < 9; i++) {
    const bx = X(12 + i * 9);
    const bh = 20 + Math.floor(hash(i, 3, 9) * 26);
    c.fillStyle = color(i % 2 ? 'ink1' : 'jade0');
    c.fillRect(bx, Y(150 - bh), 1, bh);
  }

  // Far weather, 0.25x: slow dust that never touches the floor.
  for (let i = 0; i < 12; i++) {
    const x = ((hash(i, 21, 8) * 480 + time * (2 + (i % 3))) % 480);
    const y = 108 + hash(i, 22, 8) * 110 + Math.round(Math.sin(time * 0.5 + i) * 3);
    c.fillStyle = color(i % 3 ? 'ind2' : 'moon0');
    c.fillRect(Math.round(x), Math.round(y), 1, 1);
  }
}

// Warm lantern key over the whole room, cool moon fill from the sky. The
// reflection swaps the two. Strength stays low: it warms the multiply, it does
// not wash the art out.
function ambientLight(r, layer) {
  const warm = layer === 'reflection' ? '#7fd6b2' : '#ffb45a';
  const cool = layer === 'reflection' ? '#8fa3c8' : '#4a5670';
  const cx = 240 + r.camera.x;
  const cy = 150 + r.camera.y;
  // A broad, low warm pool plus a cool moon fill. Kept weak: the practicals
  // (lanterns, checkpoint, moon) are what should read as light.
  r.lightAdd(cx, cy, 430, warm, 0.18);
  r.lightAdd(cx - 120, cy - 90, 300, cool, 0.1);
}

const PROP_LIGHT = {
  lantern: { radius: 52, color: '#ffb45a', strength: 0.72 },
  'lantern-post': { radius: 58, color: '#ffb45a', strength: 0.78 },
  bell: { radius: 58, color: '#ffd890', strength: 0.66 },
  moon: { radius: 70, color: '#c9d8ee', strength: 0.55 },
  forge: { radius: 56, color: '#ff8a5c', strength: 0.8 },
  altar: { radius: 52, color: '#ffd890', strength: 0.62 },
  gallery: { radius: 46, color: '#c9d8ee', strength: 0.5 },
  mirror: { radius: 46, color: '#c9d8ee', strength: 0.5 },
  shrine: { radius: 60, color: '#ffd890', strength: 0.55 },
  torii: { radius: 48, color: '#ff8a5c', strength: 0.4 },
};

// Contact shadow under a prop, drawn before the depth-sorted props so it sits
// on the floor. One 2:1 ellipse, hard edge, no blur.
function propShadow(r, wx, wy, rx = 12, ry = 5) {
  const cx = Math.round((wx - wy) * HALF_W);
  const cy = Math.round((wx + wy) * HALF_H);
  const g = r.ctx;
  g.fillStyle = 'rgba(11,10,18,0.42)';
  for (let y = -ry; y <= ry; y++) {
    const span = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry + 0.5))));
    if (span > 0) g.fillRect(cx - span, cy + y, span * 2 + 1, 1);
  }
}

// Ambient life: petals, motes and fireflies drawn unlit on the fx layer so they
// keep their full colour over the lit world.
function drawMotes(r, layer, time, seed = 0, count = 26) {
  const g = r.fxCtx;
  const reflection = layer === 'reflection';
  for (let i = 0; i < count; i++) {
    const speed = 3 + hash(i, 1, seed) * 7;
    const x = (hash(i, 2, seed) * 500 - 10 + Math.sin(time * 0.4 + i) * 8 + time * speed * 0.4) % 490;
    const y = (hash(i, 3, seed) * 280 - time * speed) % 280;
    const yy = y < 0 ? y + 280 : y;
    const tw = Math.sin(time * 2.2 + i * 1.7);
    if (tw < -0.3) continue;
    const petal = i % 4 === 0;
    g.fillStyle = color(petal ? (reflection ? 'jade2' : 'sak1') : (reflection ? 'jade3' : i % 3 ? 'gold2' : 'moon2'));
    g.fillRect(Math.round(x), Math.round(yy), petal ? 2 : 1, 1);
    if (petal) g.fillRect(Math.round(x) + 1, Math.round(yy) + 1, 1, 1);
  }
}

// Hub life: the NPCs the room data places, drawn through the depth sort with a
// warm pool under each, plus a fox and drifting lanterns.
function drawHubLife(r, room, layer, time) {
  const npcs = room.npcs || [];
  for (let i = 0; i < npcs.length; i++) {
    const npc = npcs[i];
    if ((npc.layer || 'living') !== layer) continue;
    const wx = npc.at[0] + 0.5;
    const wy = npc.at[1] + 0.5;
    if (!inView(r, wx, wy, 0, 64)) continue;
    const kind = npc.id === 'kiku' ? 'fox_spirit' : 'shrine_keeper';
    propShadow(r, wx, wy, 7, 3);
    const bob = kind === 'fox_spirit' ? Math.round(Math.sin(time * 2 + i) * 1) : 0;
    r.drawSprite(propSprite(kind, layer), wx, wy, 0, { frame: 0 });
    const px = (wx - wy) * HALF_W;
    const py = (wx + wy) * HALF_H - 14 + bob;
    r.lightAdd(px, py, 30, layer === 'reflection' ? '#7fd6b2' : '#ffd890', 0.35);
    r.glowDot(px, py, 10, layer === 'reflection' ? '#7fd6b2' : '#ffd890', 0.3);
  }
  // Drifting lanterns over the courtyard, 6 fps steps.
  const g = r.fxCtx;
  const frame = Math.floor(time * 6);
  for (let i = 0; i < 4; i++) {
    const x = (hash(i, 7, 5) * 480 + frame * (1 + i * 0.3)) % 480;
    const y = 92 + hash(i, 8, 5) * 90 + Math.round(Math.sin(frame * 0.3 + i) * 2);
    g.fillStyle = color(layer === 'reflection' ? 'jade1' : 'verm1');
    g.fillRect(Math.round(x) - 2, Math.round(y), 4, 5);
    g.fillStyle = color(layer === 'reflection' ? 'jade3' : 'gold2');
    g.fillRect(Math.round(x) - 1, Math.round(y) + 1, 2, 3);
    g.fillStyle = color('ink1');
    g.fillRect(Math.round(x) - 2, Math.round(y) - 1, 5, 1);
    g.fillRect(Math.round(x) - 2, Math.round(y) + 5, 5, 1);
  }
  // Ambient event every 6 s: a firefly ring blooms out of the sakura and dies.
  const pulse = time % 6;
  if (pulse < 1.8) {
    const k = pulse / 1.8;
    for (let i = 0; i < 8; i++) {
      const ang = i * 0.9 + time * 0.6;
      const rad = 6 + k * 30;
      const fx = 210 + Math.cos(ang) * rad;
      const fy = 148 + Math.sin(ang) * rad * 0.5;
      g.fillStyle = color(k < 0.75 ? 'gold3' : 'gold1');
      g.fillRect(Math.round(fx), Math.round(fy), 1, 1);
    }
  }
  // The four gates glow, so the hub's next objective reads from across the room.
  if (room.exits) {
    for (const dir of Object.keys(room.exits)) {
      const exit = room.exits[dir];
      if (!exit || !exit.at) continue;
      const wx = exit.at[0] + 0.5;
      const wy = exit.at[1] + 0.5;
      const px = (wx - wy) * HALF_W;
      const py = (wx + wy) * HALF_H;
      const flick = 0.9 + 0.1 * Math.sin(time * 3 + exit.at[0]);
      r.lightAdd(px, py, 46 * flick, layer === 'reflection' ? '#7fd6b2' : '#ffd890', 0.4);
      r.glowDot(px, py, 14, layer === 'reflection' ? '#7fd6b2' : '#ffd890', 0.25);
    }
  }
}

// Near foreground at 1.2x: a sakura frond hanging into frame and grass along
// the bottom edge. Unlit silhouette (fx layer), so it never fights the floor.
// Anchored to the frame with a slow drift - a foreground plate that slides with
// the whole camera would leave the screen in big rooms.
function drawForeground(r, layer, time) {
  const g = r.fxCtx;
  const frond = propSprite('frond', layer);
  const sway = Math.round(Math.sin(time * 0.7) * 2);
  const drift = Math.round(Math.sin(time * 0.31) * 3);
  // Left frond, hanging in from the lower-left corner.
  g.globalAlpha = 0.92;
  g.drawImage(frond.frames[0], -18 + drift + sway, 186 + Math.round(Math.cos(time * 0.47) * 2));
  // Right frond, one step lower, so the frame is framed both ways.
  g.drawImage(frond.frames[0], 402 - drift - sway, 204 + Math.round(Math.sin(time * 0.53) * 2));
  g.globalAlpha = 1;
  // Bottom grass line, sparse, from the room's own jade.
  const edge = Math.round(Math.sin(time * 0.4) * 3);
  for (let i = 0; i < 9; i++) {
    const gx = (i * 61 + edge + 496) % 496;
    const h = 4 + Math.floor(hash(i, 2, 77) * 7);
    g.fillStyle = color('jade0');
    for (let k = 0; k < h; k++) {
      g.fillRect(gx + (k % 2), 270 - k, 1, 1);
    }
    g.fillStyle = color(layer === 'reflection' ? 'jade2' : 'jade1');
    g.fillRect(gx + (h % 2), 270 - h, 1, 1);
  }
  // Near weather: bigger, faster, brighter than the mid motes.
  for (let i = 0; i < 10; i++) {
    const x = (hash(i, 31, 6) * 480 + time * (14 + i)) % 480;
    const y = (hash(i, 32, 6) * 270 + Math.sin(time * 1.2 + i) * 6 + time * 3) % 270;
    g.fillStyle = color(i % 3 === 0 ? 'sak1' : i % 3 === 1 ? 'gold2' : 'moon2');
    g.fillRect(Math.round(x), Math.round(y), 2, 1);
  }
}

export function drawRoomArt(r, room, layer, time) {
  ambientLight(r, layer);
  drawBackdrop(r, layer, time);
  const ts = tilesetFor(layer, room.region || 'shrine', room.kind === 'hub');
  const L = room.layer(layer);

  // Ground is flat: bake the whole floor once per room and blit it as one
  // image under the depth-sorted walls, props and bodies.
  const plate = groundPlate(room, layer);
  r.ctx.drawImage(plate.canvas, Math.round(-plate.ox - r.camera.x), Math.round(-r.camera.y));

  for (let ty = 0; ty < room.h; ty++) {
    const row = L.walls[ty] || '';
    for (let tx = 0; tx < room.w; tx++) {
      const ch = row.charCodeAt(tx);
      if (ch === 46) continue;
      if (!inView(r, tx + 0.5, ty + 0.5, 1, 24)) continue;
      r.drawTile(ts, tx, ty, 1, ch);
    }
  }
  // Shadows first: they sit on the floor under everything queued after.
  for (const p of L.props) {
    const wx = p.at[0] + 0.5;
    const wy = p.at[1] + 0.5;
    if (!inView(r, wx, wy, 0, 72)) continue;
    const big = p.kind === 'torii' || p.kind === 'shrine';
    propShadow(r, wx, wy, big ? 20 : 10, big ? 7 : 4);
  }
  // One focal shape per room: the shrine, torii, bell or mirror gets the
  // strongest warm pool; every other practical steps back so the eye lands.
  const FOCAL = { shrine: 7, torii: 6, bell: 5, mirror: 5, moon: 4, forge: 3, altar: 3, gallery: 2, well: 2 };
  let focal = null;
  for (const p of L.props) {
    if ((FOCAL[p.kind] || 0) > (FOCAL[focal && focal.kind] || 0)) focal = p;
  }
  for (const p of L.props) {
    const wx = p.at[0] + 0.5;
    const wy = p.at[1] + 0.5;
    if (!inView(r, wx, wy, 0, 72)) continue;
    r.drawSprite(propSprite(p.kind, layer), wx, wy, 0);
    const light = PROP_LIGHT[p.kind];
    if (light) {
      const px = (wx - wy) * HALF_W;
      const py = (wx + wy) * HALF_H - 12;
      const flick = 0.88 + 0.08 * Math.sin(time * 8 + p.at[0]) + 0.04 * Math.sin(time * 21 + p.at[1]);
      const isFocal = p === focal;
      r.lightAdd(px, py, light.radius * flick * (isFocal ? 1.3 : 0.8), light.color, light.strength * flick * (isFocal ? 1.35 : 0.65));
      r.glowDot(px, py, isFocal ? 20 : 12, light.color, isFocal ? 0.45 : 0.28);
    }
  }
  if (room.checkpoint) {
    const [cx, cy] = room.checkpoint.at;
    const wx = cx + 0.5;
    const wy = cy + 0.5;
    if (inView(r, wx, wy, 0, 72)) {
      propShadow(r, wx, wy, 10, 4);
      r.drawSprite(propSprite('lantern', layer), wx, wy, 0);
      const px = (wx - wy) * HALF_W;
      const py = (wx + wy) * HALF_H - 12;
      r.lightAdd(px, py, 58, layer === 'reflection' ? '#7fd6b2' : '#ffd890', 0.62);
      r.glowDot(px, py, 18, layer === 'reflection' ? '#7fd6b2' : '#ffd890', 0.5);
    }
  }
  if (room.kind === 'hub') drawHubLife(r, room, layer, time);
  drawMotes(r, layer, time, room.w || 1, room.kind === 'hub' ? 40 : 26);
  drawForeground(r, layer, time);
}

export { TILES, PROPS };
