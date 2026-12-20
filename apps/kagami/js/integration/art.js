// WS-7 integration: the bridge between WS-3 art and the engine / combat.
//
// WS-3 authors art as palette-indexed row data ({ w, h, anchor, legend, frames }).
// The renderer and the combat entities want baked canvases, so this module is
// the one place that compiles rows -> canvases, and the one place that decides
// which sprite an entity state shows. Nothing here re-authors art.

import { color } from '../art/palette.js';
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
  bamboo: { '.': 'ground_grass', ',': 'ground_grass' },
  inkwell: { '.': 'ground_gravel', ',': 'ground_gravel' },
  sanctum: { '.': 'ground_stone', ',': 'ground_sakura' },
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
    const art = tileArt(name, { layer });
    tiles[ch.charCodeAt(0)] = { height: 0 };
    cache.set(ch.charCodeAt(0), bakeRows(art.rows, art.legend, art.w, art.h));
  }
  for (const [kind, ch] of Object.entries(WALL_CHARS)) {
    // Walls are one 8px step tall; the art includes the footprint at its base.
    // A breakable wall gets its own cracked art so the secret reads.
    const art = tileArt(kind === 'breakable' ? 'wall_cracked' : 'wall', { layer });
    tiles[ch.charCodeAt(0)] = { height: 1 };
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
  statue: 'torii', bamboo: 'bamboo', sakura: 'bamboo', grass: 'bamboo', 'bridge-rope': 'banner',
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

function drawHina(ctx, sx, sy, e, o, layer) {
  const set = hinaSets(layer)[dirOf(e)];
  const state = hinaState(o);
  const frame = frameOf(set, state, o.t ?? 0);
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
  blit(ctx, set, frame, sx, sy, { scale, alpha: o.alpha ?? 1, flip: o.flip === -1, flash: o.flash ?? 0 });
}

// ---------------------------------------------------------------------------
// Public adapter: the `art` object combat entities call.
// ---------------------------------------------------------------------------

export const ART = {
  draw(kind, ctx, sx, sy, e, o = {}) {
    const layer = o.layer || (e && e.world && e.world.layer) || 'living';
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
      const img = ts._cache.get(row.charCodeAt(tx));
      if (img) g.drawImage(img, ox + (tx - ty) * 16 - 16, (tx + ty) * 8);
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

// Parallax night plate: banded sky, the moon, cloud bars and a shrine
// silhouette. Drawn behind the room so the void past the floor reads as sky.
const SKY_BANDS = ['ink0', 'ink0', 'indigo0', 'indigo0', 'indigo1', 'ink0', 'ink0'];
const SEP_BANDS = ['ink0', 'ink0', 'indigo1', 'indigo1', 'indigo0', 'ink0', 'ink0'];

export function drawBackdrop(r, layer, time = 0) {
  const c = r.ctx;
  const bands = layer === 'reflection' ? SEP_BANDS : SKY_BANDS;
  for (let i = 0; i < bands.length; i++) {
    c.fillStyle = color(bands[i]);
    c.fillRect(0, i * 45, 480, 45);
  }
  const moonCol = layer === 'reflection' ? 'jade3' : 'moon3';
  const moonRim = layer === 'reflection' ? 'jade2' : 'moon2';
  const mx = Math.round(372 - r.camera.x * 0.05);
  const my = Math.round(56 - r.camera.y * 0.05);
  for (let y = -30; y <= 30; y++) {
    for (let x = -30; x <= 30; x++) {
      const d = x * x + y * y;
      if (d > 900) continue;
      if (d > 780 && ((x + y) & 1)) continue;
      c.fillStyle = color(d > 600 ? moonRim : moonCol);
      c.fillRect(mx + x, my + y, 1, 1);
    }
  }
  c.fillStyle = color(moonRim);
  c.fillRect(mx - 9, my - 7, 7, 4);
  c.fillRect(mx + 6, my + 3, 5, 5);
  c.fillRect(mx - 3, my + 11, 4, 3);

  // Endings change the hub's sky: the moon restored, or the reflection kept.
  if (r.endingSky === 'restore') {
    for (let a = 0; a < 360; a += 3) {
      const rad = (a * Math.PI) / 180;
      c.fillStyle = color(a % 9 === 0 ? 'gold3' : 'gold1');
      c.fillRect(Math.round(mx + Math.cos(rad) * 36), Math.round(my + Math.sin(rad) * 36), 1, 1);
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

  const cloudCols = layer === 'reflection' ? ['indigo2', 'jade0'] : ['indigo1', 'plum0'];
  for (let i = 0; i < 5; i++) {
    const cy = 74 + i * 18;
    const off = ((r.camera.x * 0.12 + i * 53 + time * 2) % 220) - 80;
    c.fillStyle = color(i % 2 ? cloudCols[0] : cloudCols[1]);
    c.fillRect(Math.round(off), cy, 170, 2);
    c.fillRect(Math.round(off + 46), cy + 3, 96, 1);
  }

  const ox = -r.camera.x * 0.25;
  const oy = -r.camera.y * 0.25;
  c.fillStyle = color('ink1');
  c.fillRect(Math.round(60 + ox), Math.round(150 + oy), 3, 44);
  c.fillRect(Math.round(122 + ox), Math.round(150 + oy), 3, 44);
  c.fillRect(Math.round(48 + ox), Math.round(146 + oy), 90, 4);
  c.fillStyle = color('ink2');
  c.fillRect(Math.round(56 + ox), Math.round(140 + oy), 74, 3);
  c.fillRect(Math.round(74 + ox), Math.round(128 + oy), 38, 12);
}


const PROP_LIGHT = {
  lantern: { radius: 34, color: '#ffb45a', strength: 0.5 },
  'lantern-post': { radius: 40, color: '#ffb45a', strength: 0.55 },
  bell: { radius: 42, color: '#ffd890', strength: 0.5 },
  moon: { radius: 52, color: '#c9d8ee', strength: 0.45 },
  forge: { radius: 38, color: '#ff8a5c', strength: 0.55 },
  mirror: { radius: 34, color: '#c9d8ee', strength: 0.4 },
};

export function drawRoomArt(r, room, layer, time) {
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
      r.lightAdd(px, py, light.radius * flick, light.color, light.strength * flick);
      r.glowDot(px, py, light.radius * 0.5, light.color, 0.4);
    }
  }
  if (room.checkpoint) {
    const [cx, cy] = room.checkpoint.at;
    const wx = cx + 0.5;
    const wy = cy + 0.5;
    if (inView(r, wx, wy, 0, 72)) {
      r.drawSprite(propSprite('lantern', layer), wx, wy, 0);
      const px = (wx - wy) * HALF_W;
      const py = (wx + wy) * HALF_H - 12;
      r.lightAdd(px, py, 44, layer === 'reflection' ? '#7fd6b2' : '#ffd890', 0.5);
      r.glowDot(px, py, 20, layer === 'reflection' ? '#7fd6b2' : '#ffd890', 0.5);
    }
  }
}

export { TILES, PROPS };
