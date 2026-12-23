// WS-7 integration: the bridge between WS-3 art and the engine / combat.
//
// WS-3 authors art as palette-indexed row data ({ w, h, anchor, legend, frames }).
// The renderer and the combat entities want baked canvases, so this module is
// the one place that compiles rows -> canvases, and the one place that decides
// which sprite an entity state shows. Nothing here re-authors art.
//
// KAGAMI 3.0: the room is drawn as a painted arena plate (art/arena.js) instead
// of a field of floor stamps. Walls still go through the depth-sorted renderer
// so bodies can be occluded by them; props are clustered and capped so a room
// never repeats the same torii five times.

import { bayer, color, reflectName } from '../art/palette.js';
import { bakeFrame, compileSprite, drawSprite, precompile, reflectionOf } from '../art/sprite.js';
import { HINA } from '../art/hina.js';
import { BESTIARY, BESTIARY_REFLECTIONS } from '../art/bestiary.js';
import { PROPS, TILES, tileArt } from '../art/tiles.js';
import {
  drawArenaPlate, drawArenaPools, drawArenaLife, drawArenaForeground, clusterProps, themeFor, REGION_THEME,
} from '../art/arena.js';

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
// Only walls still go through the tile renderer: the court itself is painted
// into the arena plate. Each wall is a full 32x24 prism; the cache is filled
// up front so the depth sort only blits.
// ---------------------------------------------------------------------------

export const WALL_CHARS = { wall: 'W', gate: 'G', breakable: 'B', mirror: 'M', ward: 'V', screen: 'C' };
export const WALL_KIND_OF = Object.fromEntries(Object.entries(WALL_CHARS).map(([kind, ch]) => [ch, kind]));

function makeTileSet(layer, low = false) {
  const tiles = {};
  const cache = new Map();
  for (const [kind, ch] of Object.entries(WALL_CHARS)) {
    const art = low
      ? tileArt('wall_low', { layer })
      : tileArt(kind === 'breakable' ? 'wall_cracked' : 'wall', { layer });
    tiles[ch.charCodeAt(0)] = { height: low ? 1 : 2 };
    cache.set(ch.charCodeAt(0), bakeRows(art.rows, art.legend, art.w, art.h));
  }
  return { tiles, _cache: cache };
}

const TILESETS = new Map();
export function tilesetFor(layer, region = 'shrine', calm = false, low = false) {
  const key = layer + (calm ? ':calm' : '') + (low ? ':low' : '');
  let set = TILESETS.get(key);
  if (!set) {
    set = makeTileSet(layer, low);
    TILESETS.set(key, set);
  }
  return set;
}

// Wall tiles that belong to an interior cluster (a 2x2 pillar, a shrine base)
// are drawn as low obstacles. Anything connected to the room border is the
// boundary itself: it is painted, never extruded into a screen-filling prism.
const interiorWalls = new WeakMap();

function interiorWallSet(room, layer) {
  let byLayer = interiorWalls.get(room);
  if (!byLayer) { byLayer = {}; interiorWalls.set(room, byLayer); }
  if (byLayer[layer]) return byLayer[layer];
  const L = room.layer(layer);
  const w = room.w;
  const h = room.h;
  const seen = new Uint8Array(w * h);
  const keep = new Set();
  for (let ty = 0; ty < h; ty++) {
    for (let tx = 0; tx < w; tx++) {
      if (seen[ty * w + tx]) continue;
      const ch = L.walls[ty][tx];
      if (ch === '.') { seen[ty * w + tx] = 1; continue; }
      // Flood one wall component.
      const stack = [[tx, ty]];
      const cells = [];
      let touchesBorder = false;
      seen[ty * w + tx] = 1;
      while (stack.length) {
        const [x, y] = stack.pop();
        cells.push([x, y]);
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touchesBorder = true;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          if (seen[ny * w + nx]) continue;
          if (L.walls[ny][nx] === '.') { seen[ny * w + nx] = 1; continue; }
          seen[ny * w + nx] = 1;
          stack.push([nx, ny]);
        }
      }
      if (!touchesBorder) for (const [x, y] of cells) keep.add(x + ',' + y);
    }
  }
  byLayer[layer] = keep;
  return keep;
}

// ---------------------------------------------------------------------------
// Props: authored silhouettes, clustered and capped per room. A prop kind may
// appear once or twice; the torii is the painted landmark and never repeats.
// ---------------------------------------------------------------------------

const propCache = new Map();

// Content prop kinds borrow the authored silhouette that reads closest.
const PROP_ART = {
  torii: 'torii', gate: 'torii', shrine: 'torii', 'folding-screen': 'banner', 'ward-paper': 'banner',
  lantern: 'lantern', 'lantern-post': 'lantern', 'empty-pedestal': 'lantern', altar: 'lantern',
  forge: 'lantern', gallery: 'lantern', well: 'lantern', moon: 'lantern', koi: 'lantern',
  bell: 'banner', mirror: 'banner', scroll: 'banner', inkpot: 'banner', signpost: 'banner',
  statue: 'torii', bamboo: 'bamboo', sakura: 'sakura_tree', grass: 'bamboo', 'bridge-rope': 'banner',
  frond: 'frond', fox_spirit: 'fox_spirit', shrine_keeper: 'shrine_keeper',
};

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
  const rx = 11;
  const ry = 5;
  const N = 36;
  const hot = layer === 'reflection' ? '#d2fff0' : '#f6c453';
  const cool = layer === 'reflection' ? '#7fe0b8' : '#b4d3e6';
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
      ctx.fillStyle = 'rgba(123,163,191,0.55)';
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
  ctx.fillStyle = '#ffe9a8';
  ctx.fillRect(x, y - 4, 1, 9);
  ctx.fillRect(x - 4, y, 9, 1);
  ctx.fillRect(x - 1, y - 1, 3, 3);
  ctx.fillStyle = '#fff8ec';
  ctx.fillRect(x, y - 1, 1, 1);
  ctx.fillStyle = '#e84a3c';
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
  ctx.fillStyle = 'rgba(7,10,20,0.55)';
  for (let dy = -ry; dy <= ry; dy++) {
    const span = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry + 0.5))));
    if (span > 0) ctx.fillRect(Math.round(x) - span, Math.round(y) + dy, span * 2 + 1, 1);
  }
}

export const ART = {
  draw(kind, ctx, sx, sy, e, o = {}) {
    const layer = o.layer || (e && e.world && e.world.layer) || 'living';
    bodyShadow(ctx, sx, sy, kind === 'hina' ? 8 : 6, 2);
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
  tilesetFor('living');
  tilesetFor('reflection');
  tilesetFor('living', 'shrine', false, true);
  tilesetFor('reflection', 'shrine', false, true);
  for (const kind of Object.keys(PROPS)) {
    propSprite(kind, 'living');
    propSprite(kind, 'reflection');
  }
}

// ---------------------------------------------------------------------------
// Sky: one painted night per region, a moon with a dithered halo, slow cloud
// bars and a far shrine ridge. Cached per (region, layer); only the parallax
// offset and the drifting bands are per-frame.
// ---------------------------------------------------------------------------

function hash(x, y, seed = 0) {
  let n = (x * 374761393 + y * 668265263 + seed * 2246822519) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

const skyCache = new Map();

function skyCanvas(region, layer) {
  const key = region + '|' + layer;
  if (skyCache.has(key)) return skyCache.get(key);
  const theme = REGION_THEME[region] || REGION_THEME.shrine;
  const stops = theme.sky;
  const c = document.createElement('canvas');
  c.width = 480;
  c.height = 270;
  const g = c.getContext('2d');
  const reflection = layer === 'reflection';
  const n = stops.length - 1;
  for (let y = 0; y < 270; y++) {
    const u = (y / 269) * n;
    const i = Math.min(n - 1, Math.floor(u));
    const t = u - i;
    const a = stops[i];
    const b = stops[i + 1];
    // Solid most of the way; ordered Bayer only across the middle ~31% of a
    // transition, in 4 px blocks - never a 1 px screen-door over the sky.
    if (t < 0.345 || t > 0.655) {
      g.fillStyle = color(reflection ? reflectName(t < 0.5 ? a : b) : (t < 0.5 ? a : b));
      g.fillRect(0, y, 480, 1);
    } else {
      g.fillStyle = color(reflection ? reflectName(a) : a);
      g.fillRect(0, y, 480, 1);
      g.fillStyle = color(reflection ? reflectName(b) : b);
      const k = (t - 0.345) / 0.31;
      for (let x = 0; x < 480; x += 4) {
        if (bayer((x >> 2) & 3, y & 3) < k) g.fillRect(x, y, 4, 1);
      }
    }
  }
  // Stars: sparse, thicker near the top, never over the horizon.
  for (let i = 0; i < 150; i++) {
    const x = Math.floor(hash(i, 1, 3) * 480);
    const y = Math.floor(hash(i, 2, 3) * 150);
    if (y > 130 && hash(i, 3, 3) < 0.6) continue;
    const v = hash(i, 4, 3);
    g.fillStyle = color(reflection ? (v > 0.6 ? 'fox4' : 'fox2') : v > 0.78 ? 'steel4' : v > 0.4 ? 'steel2' : 'steel1');
    g.fillRect(x, y, 1, 1);
    if (v > 0.92) {
      g.fillStyle = color(reflection ? 'fox3' : 'steel2');
      g.fillRect(x - 1, y, 1, 1);
      g.fillRect(x + 1, y, 1, 1);
      g.fillRect(x, y - 1, 1, 1);
    }
  }
  skyCache.set(key, c);
  return c;
}

const moonCache = new Map();

function moonCanvas(layer) {
  const key = layer;
  if (moonCache.has(key)) return moonCache.get(key);
  const S = 120;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  const cx = S / 2;
  const cy = S / 2;
  const reflection = layer === 'reflection';
  const core = reflection ? 'fox4' : 'steel4';
  const lit = reflection ? 'fox3' : 'steel3';
  const rim = reflection ? 'fox2' : 'steel2';
  const shade = reflection ? 'fox1' : 'steel1';
  const halo = reflection ? 'fox2' : 'amber2';
  // Halo: four dithered rings, densest closest to the disc.
  for (let ring = 5; ring >= 1; ring--) {
    const rr = 30 + ring * 6;
    for (let y = -rr; y <= rr; y++) {
      for (let x = -rr; x <= rr; x++) {
        const d = Math.sqrt(x * x + y * y);
        if (d > rr || d < 30) continue;
        const t = 1 - (d - 30) / (rr - 30);
        if (bayer(cx + x, cy + y) < t * 0.16 * (6 - ring)) {
          g.fillStyle = color(ring < 3 ? halo : rim);
          g.fillRect(cx + x, cy + y, 1, 1);
        }
      }
    }
  }
  // Disc, lit upper-left.
  const R = 27;
  for (let y = -R; y <= R; y++) {
    for (let x = -R; x <= R; x++) {
      const d = x * x + y * y;
      if (d > R * R) continue;
      const edge = Math.sqrt(d) / R;
      let col = core;
      if (edge > 0.94) col = rim;
      const sh = (x / R) * 0.5 + (y / R) * 0.8;
      if (sh > 0.5) col = lit;
      if (sh > 0.85) col = shade;
      g.fillStyle = color(col);
      g.fillRect(cx + x, cy + y, 1, 1);
    }
  }
  // Mare: three big soft shapes, hard edges, no crater rectangles.
  g.fillStyle = color(lit);
  for (const [ox, oy, rr] of [[-9, -7, 6], [7, -3, 4], [-3, 8, 5]]) {
    for (let y = -rr; y <= rr; y++) {
      for (let x = -rr; x <= rr; x++) {
        if (x * x + y * y > rr * rr) continue;
        if (bayer(cx + ox + x, cy + oy + y) < 0.18) continue;
        g.fillRect(cx + ox + x, cy + oy + y, 1, 1);
      }
    }
  }
  g.fillStyle = color(rim);
  g.fillRect(cx - 18, cy - 14, 5, 1);
  g.fillRect(cx + 10, cy + 6, 3, 1);
  moonCache.set(key, c);
  return c;
}

const ridgeCache = new Map();

function ridgeCanvas(region, layer) {
  const key = region + '|' + layer;
  if (ridgeCache.has(key)) return ridgeCache.get(key);
  const reflection = layer === 'reflection';
  const C = (n) => color(reflection ? reflectName(n) : n);
  const c = document.createElement('canvas');
  c.width = 480;
  c.height = 90;
  const g = c.getContext('2d');
  // Hill
  g.fillStyle = C('night1');
  for (let x = 0; x < 480; x++) {
    const h = 46 + Math.round(Math.sin(x * 0.013) * 8 + Math.sin(x * 0.031 + 1) * 4);
    g.fillRect(x, h, 1, 90 - h);
  }
  // A quieter second ridge step: long sparse ledges, never a hatch pattern.
  g.fillStyle = C('night2');
  for (let i = 0; i < 22; i++) {
    const x = Math.floor(hash(i, 31, 9) * 470);
    const w = 8 + Math.floor(hash(i, 32, 9) * 26);
    const h = 49 + Math.round(Math.sin(x * 0.013) * 8 + Math.sin(x * 0.031 + 1) * 4);
    g.fillRect(x, h, w, 3);
  }
  if (region === 'shrine') {
    // Pagoda, hall, torii along the ridge.
    const pag = 128;
    g.fillStyle = C('night1');
    for (let tier = 0; tier < 3; tier++) {
      const tw = 30 - tier * 7;
      const ty = 34 - tier * 12;
      g.fillRect(pag - tw / 2, ty, tw, 4);
      g.fillRect(pag - tw / 2 + 4, ty + 4, tw - 8, 8);
      g.fillStyle = C('amber1');
      g.fillRect(pag - 1, ty + 6, 2, 2);
      g.fillStyle = C('night1');
    }
    g.fillRect(pag - 2, 8, 4, 14);
    g.fillRect(212, 38, 96, 20);
    g.fillRect(204, 31, 112, 7);
    for (let i = 0; i < 3; i++) {
      g.fillStyle = C('amber1');
      g.fillRect(224 + i * 24, 42, 4, 4);
      g.fillStyle = C('night1');
    }
    g.fillStyle = C('vermilion1');
    g.fillRect(340, 40, 3, 22);
    g.fillRect(368, 40, 3, 22);
    g.fillRect(336, 35, 39, 4);
    g.fillRect(338, 42, 35, 2);
    g.fillStyle = C('vermilion2');
    g.fillRect(340, 40, 1, 22);
  } else if (region === 'bamboo') {
    g.fillStyle = C('night1');
    for (let i = 0; i < 18; i++) {
      const bx = 8 + i * 26;
      const h = 20 + Math.floor(hash(i, 3, 9) * 34);
      g.fillRect(bx, 64 - h, 2, h);
      g.fillRect(bx - 2, 64 - h + 8, 5, 1);
      g.fillStyle = C('fox0');
      g.fillRect(bx, 64 - h, 1, h);
      g.fillStyle = C('night1');
    }
  } else if (region === 'inkwell') {
    g.fillStyle = C('night1');
    for (let i = 0; i < 8; i++) {
      const bx = i * 64 + 12;
      const h = 18 + Math.floor(hash(i, 4, 9) * 28);
      g.fillRect(bx, 64 - h, 34, h);
      g.fillRect(bx + 8, 64 - h - 8, 18, 8);
    }
    g.fillStyle = C('steel0');
    g.fillRect(180, 52, 120, 4);
  } else {
    g.fillStyle = C('night1');
    g.fillRect(150, 24, 180, 34);
    g.fillRect(140, 18, 200, 8);
    g.fillStyle = C('steel0');
    g.fillRect(150, 24, 180, 1);
    g.fillStyle = C('petal1');
    g.fillRect(196, 30, 3, 20);
    g.fillRect(280, 30, 3, 20);
  }
  ridgeCache.set(key, c);
  return c;
}

export function drawBackdrop(r, layer, time = 0, region = 'shrine') {
  const c = r.ctx;
  const reflection = layer === 'reflection';
  c.drawImage(skyCanvas(region, layer), 0, 0);

  // Moon at 0.06x parallax: a key, not wallpaper.
  const mx = Math.round(356 - r.camera.x * 0.06);
  const my = Math.round(64 - r.camera.y * 0.06);
  c.drawImage(moonCanvas(layer), mx - 60, my - 60);
  r.lightAdd(mx + r.camera.x, my + r.camera.y, 240, reflection ? '#7fe0b8' : '#b4d3e6', 0.15);

  // Cloud bars, slow and layered. Muted navy only: warm light belongs to the
  // pools and the moon, never to a full-width band.
  const cloudCols = reflection ? ['night2', 'fox0'] : ['night2', 'steel0'];
  for (let i = 0; i < 5; i++) {
    const cy = 58 + i * 19;
    const off = ((r.camera.x * 0.1 + i * 61 + time * (2 + (i % 3) * 0.6)) % 260) - 100;
    c.fillStyle = color(reflection ? reflectName(cloudCols[i % 2]) : cloudCols[i % 2]);
    c.fillRect(Math.round(off), cy, 180, 2);
    c.fillRect(Math.round(off + 46), cy + 3, 100, 1);
    c.fillRect(Math.round(off + 128), cy + 4, 44, 1);
  }

  // Ridge at 0.25x parallax.
  const ox = Math.round(-r.camera.x * 0.25);
  const oy = Math.round(-r.camera.y * 0.25);
  c.drawImage(ridgeCanvas(region, layer), ox - 120, 150 + oy);

  // Distant dust, 0.25x, never reaching the floor.
  for (let i = 0; i < 10; i++) {
    const x = ((hash(i, 21, 8) * 480 + time * (2 + (i % 3))) % 480);
    const y = 110 + hash(i, 22, 8) * 100 + Math.round(Math.sin(time * 0.5 + i) * 3);
    c.fillStyle = color(reflection ? 'fox1' : i % 3 ? 'night3' : 'steel0');
    c.fillRect(Math.round(x), Math.round(y), 1, 1);
  }
}

// ---------------------------------------------------------------------------
// Room drawing
// ---------------------------------------------------------------------------

const HALF_W = 16;
const HALF_H = 8;

function inView(r, wx, wy, wz = 0, margin = 32) {
  const x = (wx - wy) * HALF_W - r.camera.x;
  const y = (wx + wy) * HALF_H - wz * 8 - r.camera.y;
  return x > -margin - HALF_W && x < 480 + margin + HALF_W && y > -margin - HALF_H && y < 270 + margin + HALF_H;
}

// Contact shadow under a prop, drawn before the depth-sorted props so it sits
// on the floor. One 2:1 ellipse, hard edge, no blur.
function propShadow(r, wx, wy, rx = 12, ry = 5) {
  const cx = Math.round((wx - wy) * HALF_W);
  const cy = Math.round((wx + wy) * HALF_H);
  const g = r.ctx;
  g.fillStyle = 'rgba(7,10,20,0.45)';
  for (let y = -ry; y <= ry; y++) {
    const span = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry + 0.5))));
    if (span > 0) g.fillRect(cx - span, cy + y, span * 2 + 1, 1);
  }
}

const PROP_LIGHT = {
  lantern: { radius: 44, color: '#ffb45a', strength: 0.62 },
  'lantern-post': { radius: 48, color: '#ffb45a', strength: 0.66 },
  bell: { radius: 50, color: '#ffd890', strength: 0.55 },
  moon: { radius: 60, color: '#b4d3e6', strength: 0.45 },
  forge: { radius: 48, color: '#ff8f66', strength: 0.7 },
  altar: { radius: 44, color: '#ffd890', strength: 0.52 },
  gallery: { radius: 40, color: '#b4d3e6', strength: 0.4 },
  mirror: { radius: 40, color: '#b4d3e6', strength: 0.4 },
  shrine: { radius: 54, color: '#ffd890', strength: 0.48 },
};

function drawProps(r, room, layer, time) {
  const props = clusterProps(room, layer);
  for (const p of props) {
    const wx = p.at[0] + 0.5;
    const wy = p.at[1] + 0.5;
    if (!inView(r, wx, wy, 0, 72)) continue;
    const big = p.kind === 'shrine' || p.kind === 'bell';
    propShadow(r, wx, wy, big ? 16 : 8, big ? 6 : 3);
  }
  for (const p of props) {
    const wx = p.at[0] + 0.5;
    const wy = p.at[1] + 0.5;
    if (!inView(r, wx, wy, 0, 72)) continue;
    r.drawSprite(propSprite(p.kind, layer), wx, wy, 0);
    const light = PROP_LIGHT[p.kind];
    if (light) {
      const px = (wx - wy) * HALF_W;
      const py = (wx + wy) * HALF_H - 12;
      const flick = 0.88 + 0.08 * Math.sin(time * 8 + p.at[0]) + 0.04 * Math.sin(time * 21 + p.at[1]);
      r.lightAdd(px, py, light.radius * flick, light.color, light.strength * flick);
      r.glowDot(px, py, 9, light.color, 0.2 * flick);
    }
  }
}

// Hub company, kept for the current flow: Kiku and the keeper are silhouettes
// with one warm pool each, not tile stamps.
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
    r.lightAdd(px, py, 30, layer === 'reflection' ? '#7fe0b8' : '#ffd890', 0.3);
    r.glowDot(px, py, 8, layer === 'reflection' ? '#7fe0b8' : '#ffd890', 0.2);
  }
}

export function drawRoomArt(r, room, layer, time) {
  const region = room.region || 'shrine';
  // The reflection runs on the game's darker ambient map; lift it with a broad
  // foxfire key so the mirror world reads as re-lit, not merely dimmed.
  if (layer === 'reflection') {
    const cx = 240 + r.camera.x;
    const cy = 140 + r.camera.y;
    r.lightAdd(cx, cy, 640, '#7fe0b8', 0.2);
    r.lightAdd(cx - 80, cy + 60, 420, '#b4d3e6', 0.13);
  }
  drawBackdrop(r, layer, time, region);
  drawArenaPlate(r, room, layer);

  // Interior wall clusters only, as low obstacles. Boundary walls are part of
  // the painting: extruding them as full prisms buried the fight in black bands.
  const ts = tilesetFor(layer, region, false, true);
  const interior = interiorWallSet(room, layer);
  const L = room.layer(layer);
  for (let ty = 0; ty < room.h; ty++) {
    const row = L.walls[ty] || '';
    for (let tx = 0; tx < room.w; tx++) {
      const ch = row.charCodeAt(tx);
      if (ch === 46) continue;
      if (!interior.has(tx + ',' + ty)) continue;
      if (!inView(r, tx + 0.5, ty + 0.5, 0, 24)) continue;
      r.drawTile(ts, tx, ty, 0, ch);
    }
  }

  drawProps(r, room, layer, time);

  if (room.checkpoint) {
    const [cx, cy] = room.checkpoint.at;
    const wx = cx + 0.5;
    const wy = cy + 0.5;
    if (inView(r, wx, wy, 0, 72)) {
      propShadow(r, wx, wy, 10, 4);
      r.drawSprite(propSprite('lantern', layer), wx, wy, 0);
      const px = (wx - wy) * HALF_W;
      const py = (wx + wy) * HALF_H - 12;
      r.lightAdd(px, py, 54, layer === 'reflection' ? '#7fe0b8' : '#ffd890', 0.58);
      r.glowDot(px, py, 14, layer === 'reflection' ? '#7fe0b8' : '#ffd890', 0.4);
    }
  }
  if (room.kind === 'hub') drawHubLife(r, room, layer, time);
  drawArenaPools(r, room, layer, time);
  drawArenaLife(r, room, layer, time, room.w || 1);
  drawArenaForeground(r, room, layer, time);
}

export { TILES, PROPS, themeFor, REGION_THEME };
