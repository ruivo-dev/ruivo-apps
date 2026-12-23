// KAGAMI 3.0 · Moonlit Lacquer arena painter.
//
// A room is not a field of tiles. It is one composed illustration, painted
// once per (room, layer) from the room's real collision grid:
//
//   1. landmark   one big, off-centre silhouette (torii, shrine roof, grove,
//                 inkfall, mirror disc) behind everything, 3 tones max
//   2. court      the walkable floor as one continuous surface: calm centre,
//                 a single moon sheen, sparse clusters, a curb from the real
//                 collision shape, a dark under-mass on the near edges
//   3. pools      warm lantern ellipses dithered with 4x4 Bayer
//
// The living plate is warm lacquer under a cold moon; the reflection plate is
// the same painting re-lit through REFLECTION_MAP (amber pools become foxfire,
// vermilion goes jade, stone highlights turn bright). Same drawing, two lights.
//
// The plate is cached on the room object. Per-frame work is only the moving
// overlays: ambient life, foreground frame and the flicker of the practicals.

import { color, reflectName, bayer, PALETTE } from './palette.js';

// ---------------------------------------------------------------------------
// Small deterministic helpers
// ---------------------------------------------------------------------------

function hash(x, y, seed = 0) {
  let n = (x * 374761393 + y * 668265263 + seed * 2246822519) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

// One pixel pen over a canvas context, resolving palette names per layer.
function pen(g, layer) {
  return (x, y, w, h, name) => {
    if (name == null) return;
    g.fillStyle = color(layer === 'reflection' ? reflectName(name) : name);
    g.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  };
}

// A shaped light pool: four stepped warm tones, solid only at the core, Bayer
// confined to the outermost ring so it reads as light on stone, not a disc.
// `allow` keeps the pool on the real floor instead of spilling over walls.
function lightPool(p, cx, cy, rx, ry, rim, mid, core, allow) {
  for (let dy = -ry; dy <= ry; dy++) {
    for (let dx = -rx; dx <= rx; dx++) {
      const d = (dx * dx) / (rx * rx + 0.001) + (dy * dy) / (ry * ry + 0.001);
      if (d > 1) continue;
      if (allow && !allow(cx + dx, cy + dy)) continue;
      if (d < 0.1) p(cx + dx, cy + dy, 1, 1, core);
      else if (d < 0.42) { if (((dx + dy) & 1) === 0) p(cx + dx, cy + dy, 1, 1, mid); }
      else if (d < 0.7) { if (bayer(cx + dx, cy + dy) < 0.25) p(cx + dx, cy + dy, 1, 1, mid); }
      else if (bayer(cx + dx, cy + dy) < (1 - d) * 2.2) p(cx + dx, cy + dy, 1, 1, rim);
    }
  }
}

// Ordered dither of `name` inside an ellipse; solid core, Bayer rim.
function ditherEllipse(p, cx, cy, rx, ry, name, { inner = 0.55, alpha = 1 } = {}) {
  for (let dy = -ry; dy <= ry; dy++) {
    for (let dx = -rx; dx <= rx; dx++) {
      const d = (dx * dx) / (rx * rx + 0.001) + (dy * dy) / (ry * ry + 0.001);
      if (d > 1) continue;
      if (d > inner) {
        const edge = (d - inner) / (1 - inner);
        if (bayer(cx + dx, cy + dy) < edge * 0.85) continue;
      }
      if (alpha < 1 && bayer(cx + dx + 7, cy + dy + 3) > alpha) continue;
      p(cx + dx, cy + dy, 1, 1, name);
    }
  }
}

// ---------------------------------------------------------------------------
// Region themes. One art direction, four keys.
// ---------------------------------------------------------------------------

export const REGION_THEME = {
  shrine: {
    name: 'Vermilion Shrine',
    court: { base: 'night3', alt: 'steel1', seam: 'steel0', rim: 'steel3', curb: 'night1', under: 'night0' },
    water: { base: 'steel0', deep: 'night2', glint: 'steel3', foam: 'steel2' },
    landmark: 'grand_torii',
    fg: 'sakura_branch',
    pool: ['amber0', 'amber1', 'amber2'],
    sky: ['night0', 'night1', 'night2', 'steel0', 'steel1', 'night2', 'night0'],
    petals: ['petal3', 'petal2', 'petal4'],
    motes: ['amber3', 'amber2', 'steel2'],
    ambient: 'petals',
  },
  bamboo: {
    name: 'Bamboo Sea of Clouds',
    court: { base: 'fox0', alt: 'fox1', seam: 'fox1', rim: 'fox3', curb: 'night1', under: 'night0' },
    water: { base: 'fox1', deep: 'night2', glint: 'fox4', foam: 'fox2' },
    landmark: 'bamboo_grove',
    fg: 'bamboo_frame',
    pool: ['fox0', 'amber1', 'amber2'],
    sky: ['night0', 'night1', 'night2', 'fox0', 'fox1', 'night2', 'night0'],
    petals: ['fox3', 'fox2', 'petal3'],
    motes: ['fox3', 'amber3', 'fox4'],
    ambient: 'leaves',
  },
  inkwell: {
    name: 'Inkwell Depths',
    court: { base: 'night2', alt: 'steel0', seam: 'steel0', rim: 'steel1', curb: 'night1', under: 'night0' },
    water: { base: 'night1', deep: 'night0', glint: 'steel2', foam: 'steel1' },
    landmark: 'inkfall',
    fg: 'ink_reeds',
    pool: ['steel0', 'amber1', 'amber2'],
    sky: ['night0', 'night1', 'night2', 'steel0', 'fox0', 'night2', 'night0'],
    petals: ['steel2', 'steel3', 'fox3'],
    motes: ['steel2', 'fox2', 'steel1'],
    ambient: 'mist',
  },
  sanctum: {
    name: 'Moonmirror Sanctum',
    court: { base: 'night3', alt: 'steel1', seam: 'steel0', rim: 'steel3', curb: 'night2', under: 'night0' },
    water: { base: 'steel1', deep: 'night2', glint: 'steel4', foam: 'steel2' },
    landmark: 'mirror_disc',
    fg: 'mirror_drape',
    pool: ['petal0', 'petal2', 'petal3'],
    sky: ['night0', 'night1', 'night2', 'steel0', 'steel1', 'night2', 'night0'],
    petals: ['petal4', 'petal3', 'steel3'],
    motes: ['petal3', 'steel3', 'amber3'],
    ambient: 'sakura_drift',
  },
};

export function themeFor(room) {
  return REGION_THEME[room && room.region] || REGION_THEME.shrine;
}

// ---------------------------------------------------------------------------
// Props: one authored silhouette per kind, clustered and capped per room. A
// prop kind may appear once or twice; the torii is the painted landmark and
// never repeats. Shared with the integration layer so lights and props agree.
// ---------------------------------------------------------------------------

const PROP_CAP = {
  torii: 0, gate: 0, shrine: 1, moon: 1, bell: 1, mirror: 1, well: 1, koi: 1,
  lantern: 3, 'lantern-post': 3, altar: 1, forge: 1, gallery: 1,
  banner: 2, 'folding-screen': 1, 'ward-paper': 1, scroll: 1, signpost: 1,
  bamboo: 3, sakura: 2, grass: 3, frond: 1,
};

export function clusterProps(room, layer) {
  const L = room.layer(layer);
  const counts = {};
  const out = [];
  const list = L.props.slice().sort((a, b) => {
    const ha = hash(a.at[0], a.at[1], 41);
    const hb = hash(b.at[0], b.at[1], 41);
    return ha - hb;
  });
  for (const prop of list) {
    const cap = PROP_CAP[prop.kind] ?? 1;
    const n = counts[prop.kind] || 0;
    if (n >= cap) continue;
    counts[prop.kind] = n + 1;
    out.push(prop);
  }
  return out;
}

// ---------------------------------------------------------------------------
// The plate
// ---------------------------------------------------------------------------

const HEAD = 128; // headroom above the room's top vertex for landmarks
const plates = new WeakMap();

const FLOOR_CHARS = /[^ ]/; // every ground char except space is walkable-ish

function isFloorChar(ch) {
  return ch !== undefined && FLOOR_CHARS.test(ch);
}

function groundAt(room, layer, tx, ty) {
  if (tx < 0 || ty < 0 || tx >= room.w || ty >= room.h) return ' ';
  const row = room.layer(layer).ground[ty];
  return row ? row[tx] ?? ' ' : ' ';
}

function plateFor(room, layer) {
  let byLayer = plates.get(room);
  if (!byLayer) {
    byLayer = {};
    plates.set(room, byLayer);
  }
  if (byLayer[layer]) return byLayer[layer];
  const plate = paintArena(room, layer);
  byLayer[layer] = plate;
  return plate;
}

function paintArena(room, layer) {
  const theme = themeFor(room);
  const W = (room.w + room.h) * 16;
  const H = (room.w + room.h) * 8 + HEAD;
  const ox = room.h * 16;
  const oy = HEAD; // world y 0 lives here
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  g.imageSmoothingEnabled = false;
  const p = pen(g, layer);

  const centre = stageCentre(room, layer);
  paintCourt(p, g, room, layer, theme, centre, ox, oy);
  paintLandmark(p, g, room, layer, theme, centre, ox, oy);
  paintClusters(p, g, room, layer, theme, centre, ox, oy);
  paintCrest(p, room, layer, theme, centre, ox, oy);
  const pools = paintPools(p, g, room, layer, theme, centre, ox, oy);
  return { canvas, ox, oy, theme, pools };
}

// The staging point: where the fight actually happens. Spawn positions are
// the honest anchor; arenas whose waves omit positions use the court centroid.
function stageCentre(room, layer) {
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (const enc of room.encounters || []) {
    for (const spawn of enc.spawns || []) {
      if (!spawn.at) continue;
      sx += spawn.at[0];
      sy += spawn.at[1];
      n++;
    }
  }
  if (n) return { x: sx / n, y: sy / n };
  return floorCentre(room, layer);
}

function floorCentre(room, layer) {
  let sx = 0;
  let sy = 0;
  let n = 0;
  const L = room.layer(layer);
  for (let ty = 0; ty < room.h; ty++) {
    const row = L.ground[ty] || '';
    for (let tx = 0; tx < room.w; tx++) {
      if (!isFloorChar(row[tx])) continue;
      sx += tx;
      sy += ty;
      n++;
    }
  }
  if (!n) return { x: room.w / 2, y: room.h / 2 };
  return { x: sx / n, y: sy / n };
}

// World tile -> plate pixel (diamond centre).
function plateXY(ox, oy, tx, ty) {
  return { x: ox + (tx - ty) * 16, y: oy + (tx + ty) * 8 + 8 };
}

// ---------------------------------------------------------------------------
// Landmark: one big silhouette, 3 tones + one accent, no interior noise.
// ---------------------------------------------------------------------------

const LANDMARKS = {
  grand_torii(p, x, y, scale = 1) {
    const s = scale;
    // Shrine roof behind the gate: a stepped eave silhouette with a moonlit
    // ridge, never a flat black slab.
    for (let i = 0; i < 5; i++) {
      const rw = (140 - i * 16) * s;
      const ry = y - (66 + i * 6) * s;
      p(x - rw / 2, ry, rw, 7 * s, i < 2 ? 'night2' : 'night1');
      p(x - rw / 2, ry, rw, 1, i < 3 ? 'steel0' : 'steel1');
      // Upturned eave tips.
      if (i < 2) {
        p(x - rw / 2 - 5 * s, ry + 2 * s, 6 * s, 2 * s, 'night1');
        p(x + rw / 2 - 1, ry + 2 * s, 6 * s, 2 * s, 'night1');
        p(x - rw / 2 - 5 * s, ry + 2 * s, 3 * s, 1, 'steel0');
      }
    }
    // Warm windows under the eaves.
    for (let i = 0; i < 5; i++) p(x - 34 * s + i * 16 * s, y - 58 * s, 5 * s, 5 * s, i % 2 ? 'amber1' : 'amber0');
    p(x - 30 * s, y - 44 * s, 60 * s, 3 * s, 'night0');
    // The gate: two posts, two beams, a plaque.
    for (const px of [-30, 26]) {
      p(x + px * s, y - 54 * s, 4 * s, 54 * s, 'vermilion1');
      p(x + px * s, y - 54 * s, 1 * s, 54 * s, 'vermilion2');
      p(x + (px + 3) * s, y - 54 * s, 1 * s, 54 * s, 'night1');
      p(x + (px - 1) * s, y - 2 * s, 6 * s, 3 * s, 'night1');
    }
    p(x - 40 * s, y - 44 * s, 80 * s, 3 * s, 'vermilion1');
    p(x - 40 * s, y - 44 * s, 80 * s, 1 * s, 'vermilion2');
    p(x - 44 * s, y - 58 * s, 88 * s, 5 * s, 'vermilion1');
    p(x - 44 * s, y - 58 * s, 88 * s, 1 * s, 'vermilion2');
    p(x - 50 * s, y - 62 * s, 100 * s, 2 * s, 'night1');
    p(x - 8 * s, y - 53 * s, 16 * s, 10 * s, 'night0');
    p(x - 7 * s, y - 52 * s, 14 * s, 8 * s, 'amber0');
    p(x - 5 * s, y - 50 * s, 10 * s, 4 * s, 'amber1');
  },
  bamboo_grove(p, x, y, s = 1) {
    // A moon disc behind the grove, cut by stalks.
    for (let dy = -70; dy <= 10; dy++) {
      const hw = Math.floor(Math.sqrt(Math.max(0, 46 * 46 - dy * dy)));
      if (hw <= 0) continue;
      p(x - 20 - hw, y - 52 + dy, hw * 2, 1, dy < -20 ? 'steel2' : 'steel1');
    }
    for (let i = 0; i < 9; i++) {
      const bx = x - 78 + i * 19 + Math.round(hash(i, 1, 4) * 8);
      const h = 60 + Math.floor(hash(i, 2, 4) * 54);
      p(bx, y - h, 3, h, i % 2 ? 'fox1' : 'night1');
      p(bx, y - h, 1, h, 'fox2');
      for (let k = 6; k < h; k += 11) {
        p(bx - 2, y - h + k, 5, 1, 'fox1');
        const dir = hash(i, k, 5) > 0.5 ? 1 : -1;
        p(bx + (dir > 0 ? 3 : -4), y - h + k - 2, 4, 1, 'fox2');
        p(bx + (dir > 0 ? 6 : -6), y - h + k - 3, 2, 1, 'fox3');
      }
    }
    p(x - 90, y, 180, 5, 'night1');
    p(x - 84, y - 1, 168, 1, 'fox1');
  },
  inkfall(p, x, y, s = 1) {
    // Cliff face with a falling ink column and a pool.
    p(x - 84 * s, y - 118 * s, 168 * s, 118 * s, 'night1');
    p(x - 70 * s, y - 112 * s, 140 * s, 112 * s, 'night2');
    // Rock strata, only horizontal, clustered.
    for (let i = 0; i < 5; i++) {
      const yy = y - 100 + i * 21;
      p(x - 64 * s + (i % 2) * 12, yy, 40 + (i % 3) * 18, 2, 'night1');
      p(x + 12 * s - (i % 2) * 10, yy + 8, 30 + (i % 2) * 22, 1, 'steel0');
    }
    // Inkfall: a vertical ribbon with streaks.
    for (let yy = -110; yy < 2; yy++) {
      const wide = 8 + Math.round(Math.sin(yy * 0.09) * 4);
      p(x - wide + Math.round(Math.sin(yy * 0.13) * 2), y + yy * s, wide * 2, 1, yy % 7 === 0 ? 'steel1' : 'night0');
      if (yy % 5 === 0) p(x + Math.round(Math.sin(yy * 0.2) * 12), y + yy * s, 2, 2, 'steel2');
    }
    // Pool.
    ditherEllipse(p, x, y + 2, 52, 10, 'night0', { inner: 0.7 });
    ditherEllipse(p, x - 6, y + 1, 30, 5, 'steel0', { inner: 0.2 });
    p(x - 10, y, 8, 1, 'steel2');
    // A broken lantern post at the edge, warm.
    p(x + 60, y - 34, 3, 34, 'night1');
    p(x + 57, y - 42, 9, 9, 'amber0');
    p(x + 59, y - 40, 5, 5, 'amber1');
  },
  mirror_disc(p, x, y, s = 1) {
    // A shrine wall, then the giant mirror.
    p(x - 90 * s, y - 96 * s, 180 * s, 96 * s, 'night1');
    p(x - 82 * s, y - 90 * s, 164 * s, 90 * s, 'night2');
    for (let i = 0; i < 8; i++) p(x - 82 * s + i * 21 * s, y - 90 * s, 1, 90 * s, 'night1');
    p(x - 82 * s, y - 92 * s, 164 * s, 2, 'steel0');
    // Mirror disc.
    for (let dy = -46; dy <= 46; dy++) {
      const hw = Math.floor(Math.sqrt(Math.max(0, 46 * 46 - dy * dy)));
      p(x - hw, y - 58 + dy, hw * 2, 1, dy < -10 ? 'steel3' : dy < 20 ? 'steel2' : 'steel1');
    }
    for (let dy = -44; dy <= 44; dy++) {
      const hw = Math.floor(Math.sqrt(Math.max(0, 44 * 44 - dy * dy)));
      if (hw > 2) p(x - hw + 2, y - 60 + dy, hw * 2 - 4, 1, dy < -14 ? 'steel2' : 'steel1');
    }
    // Cracks.
    p(x - 20, y - 88, 1, 18, 'night1');
    p(x - 19, y - 70, 12, 1, 'night1');
    p(x + 8, y - 74, 1, 22, 'night1');
    p(x + 8, y - 52, 14, 1, 'night1');
    p(x - 30, y - 52, 14, 1, 'night1');
    p(x - 16, y - 52, 1, 14, 'night1');
    // Gold frame ring.
    for (let a = 0; a < 360; a += 2) {
      const rad = (a * Math.PI) / 180;
      p(x + Math.cos(rad) * 49, y - 58 + Math.sin(rad) * 49, 1, 1, a % 6 === 0 ? 'amber3' : 'amber1');
    }
    p(x - 90, y - 4, 180, 4, 'night0');
  },
};

function paintLandmark(p, g, room, layer, theme, centre, ox, oy) {
  const fn = LANDMARKS[theme.landmark];
  if (!fn) return;
  // Set back from the stage and off-centre: it frames the fight, never sits
  // under the hero. The nudge is deterministic per room.
  const nudge = Math.round(hash(room.w, room.h, 9) * 6) - 3;
  const at = plateXY(ox, oy, centre.x + nudge - 2, centre.y - 3);
  const scale = theme.landmark === 'grand_torii' ? 1.35 : 1;
  fn(p, at.x, at.y + 18, scale);
}

// ---------------------------------------------------------------------------
// Court: one continuous surface, not a field of stamps.
// ---------------------------------------------------------------------------

function paintCourt(p, g, room, layer, theme, centre, ox, oy) {
  const st = theme.court;
  const W = (room.w + room.h) * 16;
  const Hh = (room.w + room.h) * 8;
  const Ph = Hh + oy; // full plate height (HEAD headroom + floor)
  // Tile-space radius of the duelling ground. Rooms are read at a glance, so
  // the stage is one clear oval, not a gradient of noise.
  const R = 6.5;

  // Pass 1: fill the union of floor diamonds + a dark under-mass.
  for (let Y = 0; Y < Ph; Y++) {
    for (let X = 0; X < W; X++) {
      const a = (X - ox) / 16;
      const b = (Y - oy - 8) / 8;
      const tx = Math.round((a + b) / 2);
      const ty = Math.round((b - a) / 2);
      const ch = groundAt(room, layer, tx, ty);
      const floor = isFloorChar(ch);
      if (!floor) {
        // Outside the court stays open night sky: the floor edge reads as one
        // clean mounted terrace (curb + drop shadow in Pass 4), not a dark
        // hatched pit band around the playfield.
        continue;
      }
      let name = st.base;
      // Water and bridges keep their own surface.
      if (ch === '~') name = theme.water.base;
      else if (ch === '=') name = 'amber1';
      p(X, Y, 1, 1, name);
    }
  }

  // Pass 2: the duelling ground, one oval, one ramp step lighter, dithered rim.
  for (let Y = 0; Y < Ph; Y++) {
    for (let X = 0; X < W; X++) {
      const a = (X - ox) / 16;
      const b = (Y - oy - 8) / 8;
      const tx = Math.round((a + b) / 2);
      const ty = Math.round((b - a) / 2);
      if (!isFloorChar(groundAt(room, layer, tx, ty))) continue;
      const d = Math.hypot(tx - centre.x, (ty - centre.y) * 1.15);
      if (d > R) continue;
      if (d > R - 1.6 && bayer(X, Y) < (d - (R - 1.6)) / 1.6) continue;
      p(X, Y, 1, 1, st.alt);
    }
  }

  // Pass 2b: the court falls away outside the stage, so the lit oval is the
  // subject and the rim is quiet.
  for (let Y = 0; Y < Ph; Y++) {
    for (let X = 0; X < W; X++) {
      const a = (X - ox) / 16;
      const b = (Y - oy - 8) / 8;
      const tx = Math.round((a + b) / 2);
      const ty = Math.round((b - a) / 2);
      if (!isFloorChar(groundAt(room, layer, tx, ty))) continue;
      const d = Math.hypot(tx - centre.x, (ty - centre.y) * 1.15);
      if (d <= R + 0.5) continue;
      const t = Math.min(1, (d - (R + 0.5)) / 2.5);
      if (bayer(X, Y) < t) p(X, Y, 1, 1, 'night2');
    }
  }

  // Pass 3: one narrow moon sheen over the upper-left rim of the stage only.
  for (let Y = 0; Y < Ph; Y++) {
    for (let X = 0; X < W; X++) {
      const a = (X - ox) / 16;
      const b = (Y - oy - 8) / 8;
      const tx = Math.round((a + b) / 2);
      const ty = Math.round((b - a) / 2);
      if (!isFloorChar(groundAt(room, layer, tx, ty))) continue;
      const dx = tx - centre.x;
      const dy = (ty - centre.y) * 1.15;
      const d = Math.hypot(dx, dy);
      if (d > R || d < R - 4.5) continue;
      if (dx + dy > -0.5) continue; // upper-left half only
      const k = (R - d) / 4.5;
      if (bayer(X, Y) > 0.85 - k * 0.5) continue;
      p(X, Y, 1, 1, k > 0.55 ? st.rim : 'steel1');
    }
  }

  // Pass 4: curb from the real collision shape. Upper edges catch the moon,
  // lower edges go dark, then a hard drop shadow.
  for (let Y = 0; Y < Ph; Y++) {
    for (let X = 0; X < W; X++) {
      const a = (X - ox) / 16;
      const b = (Y - oy - 8) / 8;
      const tx = Math.round((a + b) / 2);
      const ty = Math.round((b - a) / 2);
      if (!isFloorChar(groundAt(room, layer, tx, ty))) continue;
      const up = isFloorChar(groundAt(room, layer, tx - 1, ty)) && isFloorChar(groundAt(room, layer, tx, ty - 1));
      const down = isFloorChar(groundAt(room, layer, tx + 1, ty)) && isFloorChar(groundAt(room, layer, tx, ty + 1));
      if (!up) p(X, Y, 1, 1, st.rim);
      if (!down) {
        p(X, Y, 1, 1, st.curb);
        p(X, Y + 1, 1, 2, st.under);
        if (hash(X, Y, 3) > 0.8) p(X, Y + 3, 1, 1, 'night1');
      }
    }
  }

  // Pass 5: long flagstone joints around the stage, never a grid, and a few
  // weather flecks only in the outer ring.
  const Wt = room.w;
  const Ht = room.h;
  for (let i = 0; i < 16; i++) {
    const tx = 1 + Math.floor(hash(i, 1, 51) * (Wt - 2));
    const ty = 1 + Math.floor(hash(i, 2, 51) * (Ht - 2));
    if (Math.hypot(tx - centre.x, ty - centre.y) < 2.5) continue;
    const q = plateXY(ox, oy, tx, ty);
    const len = 10 + Math.floor(hash(i, 3, 51) * 22);
    const slope = hash(i, 4, 51) > 0.5 ? 0 : 1;
    for (let k = 0; k < len; k++) {
      if (k % 9 === 5) continue; // broken joint
      p(q.x - len / 2 + k, q.y + Math.round(k * (slope ? 0.5 : 0)), 3, 1, st.seam);
    }
    p(q.x - len / 2, q.y + 1, 2, 1, st.rim);
  }
  for (let i = 0; i < 60; i++) {
    const tx = Math.floor(hash(i, 13, 55) * Wt);
    const ty = Math.floor(hash(i, 14, 55) * Ht);
    if (!isFloorChar(groundAt(room, layer, tx, ty))) continue;
    if (Math.hypot(tx - centre.x, ty - centre.y) < R) continue;
    const q = plateXY(ox, oy, tx, ty);
    p(q.x - 4 + Math.floor(hash(i, 15, 55) * 8), q.y - 1 + Math.floor(hash(i, 16, 55) * 4), 1, 1, i % 3 ? st.seam : st.rim);
  }

  // Water gets ripples and a moon glint, packed in long horizontal strokes.
  if (theme.water) {
    for (let i = 0; i < 60; i++) {
      const tx = Math.floor(hash(i, 5, 61) * Wt);
      const ty = Math.floor(hash(i, 6, 61) * Ht);
      if (groundAt(room, layer, tx, ty) !== '~') continue;
      const q = plateXY(ox, oy, tx, ty);
      const w = 3 + Math.floor(hash(i, 7, 61) * 8);
      p(q.x - w, q.y - 2 + Math.floor(hash(i, 8, 61) * 5), w, 1, i % 3 ? theme.water.deep : theme.water.glint);
    }
  }
}

// ---------------------------------------------------------------------------
// Sparse court detail: 4-6 clusters, only away from the calm centre.
// ---------------------------------------------------------------------------

function paintClusters(p, g, room, layer, theme, centre, ox, oy) {
  const st = theme.court;
  for (let i = 0; i < 6; i++) {
    const tx = Math.floor(hash(i, 11, 71) * room.w);
    const ty = Math.floor(hash(i, 12, 71) * room.h);
    if (!isFloorChar(groundAt(room, layer, tx, ty))) continue;
    if (Math.hypot(tx - centre.x, ty - centre.y) < 4.5) continue;
    const q = plateXY(ox, oy, tx, ty);
    const kind = i % 4;
    if (kind === 0) {
      // Moss tuft.
      p(q.x - 5, q.y + 1, 5, 2, 'fox0');
      p(q.x - 4, q.y, 3, 1, 'fox1');
      p(q.x - 2, q.y - 1, 1, 1, 'fox2');
      p(q.x + 2, q.y + 2, 2, 1, 'fox1');
    } else if (kind === 1) {
      // Crack.
      let x = q.x - 8;
      let y = q.y;
      for (let k = 0; k < 9; k++) {
        p(x, y, 2, 1, st.seam);
        if (hash(k, i, 3) > 0.5) y += 1;
        x += 2;
      }
    } else if (kind === 2) {
      // Fallen petals.
      for (let k = 0; k < 5; k++) {
        p(q.x - 6 + Math.floor(hash(k, i, 21) * 12), q.y + Math.floor(hash(k, i, 22) * 5) - 1, 2, 1, k % 2 ? 'petal2' : 'petal3');
      }
    } else {
      // Puddle with a hard moon glint.
      ditherEllipse(p, q.x, q.y + 1, 9, 3, 'steel0', { inner: 0.2 });
      p(q.x - 4, q.y, 6, 1, 'steel2');
      p(q.x + 2, q.y + 1, 2, 1, 'steel3');
    }
  }
}

// One inlaid crest at a focal spot: a moon-phase ring, low contrast, never
// competing with the fighters.
function paintCrest(p, room, layer, theme, centre, ox, oy) {
  const tx = Math.round(centre.x + 3);
  const ty = Math.round(centre.y + 2);
  if (!isFloorChar(groundAt(room, layer, tx, ty))) return;
  const q = plateXY(ox, oy, tx, ty);
  const R = 17;
  for (let a = 0; a < 360; a += 1) {
    const rad = (a * Math.PI) / 180;
    const x = Math.round(q.x + Math.cos(rad) * R);
    const y = Math.round(q.y + Math.sin(rad) * R * 0.5);
    if (a % 5 < 3) p(x, y, 1, 1, a % 45 < 6 ? 'amber2' : theme.court.seam);
  }
  // Crescent inside, cut by the floor.
  for (let dy = -6; dy <= 6; dy++) {
    for (let dx = -6; dx <= 6; dx++) {
      const d = dx * dx + dy * dy;
      if (d > 36) continue;
      const inner = (dx - 3) * (dx - 3) + dy * dy;
      if (inner < 20) continue;
      p(q.x + dx, q.y + Math.round(dy * 0.5), 1, 1, 'steel1');
    }
  }
  p(q.x - 1, q.y - 1, 2, 1, 'amber3');
}

// ---------------------------------------------------------------------------
// Warm pools, painted into the plate with Bayer only in the transition band.
// ---------------------------------------------------------------------------

function paintPools(p, g, room, layer, theme, centre, ox, oy) {
  const anchors = [];
  // Pools belong to lights: the clustered props that glow, the checkpoint and
  // one broad wash at the landmark. A pool with no source reads as a stain.
  const LIGHTY = /lantern|shrine|bell|forge|altar|moon|gallery|mirror|gate/;
  for (const prop of clusterProps(room, layer)) {
    if (!LIGHTY.test(prop.kind)) continue;
    anchors.push([prop.at[0] + 0.5, prop.at[1] + 0.5, 20, 8]);
    if (anchors.length >= 3) break;
  }
  if (room.checkpoint) anchors.push([room.checkpoint.at[0] + 0.5, room.checkpoint.at[1] + 0.5, 18, 7]);
  if (!anchors.length) anchors.push([centre.x, centre.y + 2, 20, 8]);
  const pools = [];
  const allow = (X, Y) => {
    const tx = Math.round(((X - ox) / 16 + (Y - oy - 8) / 8) / 2);
    const ty = Math.round(((Y - oy - 8) / 8 - (X - ox) / 16) / 2);
    return isFloorChar(groundAt(room, layer, tx, ty));
  };
  for (let i = 0; i < anchors.length; i++) {
    const [tx, ty, rx, ry] = anchors[i];
    if (!isFloorChar(groundAt(room, layer, Math.round(tx), Math.round(ty)))) continue;
    const q = plateXY(ox, oy, tx, ty);
    lightPool(p, q.x, q.y, rx + 6, ry + 4, theme.pool[0], theme.pool[1], theme.pool[2], allow);
    pools.push({ x: q.x, y: q.y, rx, ry, i });
  }
  return pools;
}

// ---------------------------------------------------------------------------
// Public: draw the plate + per-frame overlays through the renderer.
// ---------------------------------------------------------------------------

export function drawArenaPlate(r, room, layer) {
  const plate = plateFor(room, layer);
  r.ctx.drawImage(plate.canvas, Math.round(-plate.ox - r.camera.x), Math.round(-plate.oy - r.camera.y));
  return plate;
}

// Practicals: the baked pools get a live flicker on the light map so the
// lanterns feel lit rather than painted on.
export function drawArenaPools(r, room, layer, time) {
  const plate = plateFor(room, layer);
  const reflection = layer === 'reflection';
  for (const pool of plate.pools) {
    const flick = 0.88 + 0.08 * Math.sin(time * 7 + pool.i * 2.1) + 0.04 * Math.sin(time * 19 + pool.i);
    const x = pool.x + r.camera.x;
    const y = pool.y + r.camera.y;
    r.lightAdd(x, y, pool.rx * 1.8 * flick, reflection ? '#7fe0b8' : '#ffb45a', 0.26 * flick);
    r.glowDot(x, y, 6 * flick, reflection ? '#7fe0b8' : '#f6c453', 0.12 * flick);
  }
}

// ---------------------------------------------------------------------------
// Ambient life: at least two motions per room, deterministic, cheap.
// ---------------------------------------------------------------------------

export function drawArenaLife(r, room, layer, time, seed = 1) {
  const g = r.fxCtx;
  const theme = themeFor(room);
  const reflection = layer === 'reflection';
  const motes = reflection ? ['fox3', 'fox4', 'steel3'] : theme.motes;
  const petals = reflection ? ['fox3', 'fox4', 'steel3'] : theme.petals;

  // 1. Drifting petals / leaves / paper, in two depths.
  for (let i = 0; i < 22; i++) {
    const speed = 4 + hash(i, 1, seed) * 8;
    const sway = Math.sin(time * 0.9 + i * 1.7) * (2 + (i % 3));
    const x = ((hash(i, 2, seed) * 520 - 20 + time * speed * 0.7 + sway) % 520 + 520) % 520 - 20;
    const y = ((hash(i, 3, seed) * 290 + time * speed) % 290 + 290) % 290;
    const tw = Math.sin(time * 2.1 + i * 2.3);
    if (tw < -0.55) continue;
    const petal = i % 3 === 0;
    g.fillStyle = color(petal ? petals[i % petals.length] : motes[i % motes.length]);
    if (petal) {
      g.fillRect(Math.round(x), Math.round(y), 2, 1);
      g.fillRect(Math.round(x) + 1, Math.round(y) + 1, 1, 1);
    } else {
      g.fillRect(Math.round(x), Math.round(y), 1, 1);
    }
  }

  // 2. Region-specific second motion.
  if (theme.ambient === 'leaves') {
    // Bamboo leaves scything down, 6 fps steps.
    const frame = Math.floor(time * 6);
    for (let i = 0; i < 9; i++) {
      const x = ((hash(i, 4, seed) * 500 + frame * (3 + i % 4)) % 500);
      const y = ((hash(i, 5, seed) * 280 + frame * (2 + i % 3)) % 280);
      g.fillStyle = color(reflection ? 'fox4' : i % 2 ? 'fox2' : 'fox3');
      g.fillRect(Math.round(x), Math.round(y), 3, 1);
      g.fillRect(Math.round(x) + 1, Math.round(y) + 1, 1, 1);
    }
  } else if (theme.ambient === 'mist') {
    // Long horizontal mist bands, slow.
    for (let i = 0; i < 4; i++) {
      const y = 120 + i * 26 + Math.round(Math.sin(time * 0.4 + i) * 3);
      const off = Math.round((time * (4 + i) + i * 90) % 480);
      g.fillStyle = color(i % 2 ? 'steel0' : 'fox0');
      for (let k = 0; k < 6; k++) {
        const w = 20 + Math.floor(hash(i, k, 5) * 40);
        g.fillRect((off + k * 70) % 500 - 20, y + (k % 2), w, 1);
      }
    }
  } else if (theme.ambient === 'sakura_drift') {
    const pulse = time % 5;
    if (pulse < 2) {
      const k = pulse / 2;
      for (let i = 0; i < 7; i++) {
        const a = i * 0.9 + time * 0.5;
        g.fillStyle = color(k < 0.7 ? 'petal4' : 'petal2');
        g.fillRect(Math.round(340 + Math.cos(a) * (8 + k * 26)), Math.round(70 + Math.sin(a) * (5 + k * 14)), 1, 1);
      }
    }
  }

  // 3. Fireflies / embers near the warm pools, blinking.
  for (let i = 0; i < 8; i++) {
    const phase = Math.sin(time * 1.7 + i * 2.4);
    if (phase < 0.2) continue;
    const x = 80 + hash(i, 8, seed) * 340 + Math.sin(time * 0.6 + i) * 6;
    const y = 130 + hash(i, 9, seed) * 90 + Math.cos(time * 0.5 + i) * 4;
    g.fillStyle = color(reflection ? 'fox4' : i % 2 ? 'amber3' : 'amber4');
    g.fillRect(Math.round(x), Math.round(y), 1, 1);
    if (phase > 0.8) g.fillRect(Math.round(x) - 1, Math.round(y), 1, 1);
  }
}

// ---------------------------------------------------------------------------
// Foreground frame: dark silhouettes touching 1-2 corners, drawn after bodies
// on the fx layer at 1.05x parallax.
// ---------------------------------------------------------------------------

function frameShape(g, layer, kind) {
  const C = (n) => color(layer === 'reflection' ? reflectName(n) : n);
  const silhouette = C('night0');
  const body = C('night1');
  const rim = C(layer === 'reflection' ? 'fox2' : 'steel1');
  if (kind === 'sakura_branch') {
    // Top-left branch with blossom clusters.
    g.fillStyle = body;
    for (let i = 0; i < 60; i++) g.fillRect(0 + i, 18 + Math.round(Math.sin(i * 0.06) * 10 + i * 0.35), 2, 2);
    g.fillStyle = silhouette;
    for (let i = 0; i < 60; i++) g.fillRect(0 + i, 20 + Math.round(Math.sin(i * 0.06) * 10 + i * 0.35), 2, 1);
    for (let i = 0; i < 14; i++) {
      const x = 8 + hash(i, 1, 3) * 78;
      const y = 14 + hash(i, 2, 3) * 30 + x * 0.35;
      const big = hash(i, 3, 3) > 0.5;
      g.fillStyle = C(big ? 'petal1' : 'petal0');
      g.fillRect(Math.round(x), Math.round(y), big ? 3 : 2, 2);
      g.fillStyle = rim;
      g.fillRect(Math.round(x), Math.round(y), 1, 1);
    }
    // Bottom corner grass tufts, clustered at the frame edges only.
    for (const [x0, x1] of [[0, 78], [402, 480]]) {
      g.fillStyle = silhouette;
      for (let x = x0; x < x1; x++) {
        const edge = 1 - Math.abs((x - (x0 + x1) / 2) / ((x1 - x0) / 2));
        const h = Math.floor(2 + edge * edge * 14 * hash(x, 1, 4));
        if (h > 1) g.fillRect(x, 270 - h, 1, h);
      }
      g.fillStyle = rim;
      for (let i = 0; i < 6; i++) {
        const x = x0 + 8 + Math.floor(hash(i, 7, 4) * (x1 - x0 - 16));
        const h = 4 + Math.floor(hash(i, 8, 4) * 9);
        g.fillRect(x, 270 - h, 1, h);
      }
    }
  } else if (kind === 'bamboo_frame') {
    // Stalks both sides, leaves at the top corners.
    for (const side of [0, 1]) {
      const bx = side ? 468 : 4;
      for (let s = 0; s < 3; s++) {
        const x = bx + (side ? 1 : -1) * s * 5;
        g.fillStyle = s % 2 ? body : silhouette;
        g.fillRect(x, 0, 3, 270);
        g.fillStyle = rim;
        g.fillRect(side ? x : x + 2, 0, 1, 270);
        for (let y = 14; y < 260; y += 22) {
          g.fillStyle = body;
          const dir = side ? -1 : 1;
          g.fillRect(x + dir * 2, y, 5, 1);
          g.fillRect(x + dir * 5, y - 1, 3, 1);
        }
      }
    }
    // Hanging leaf clusters at the top.
    for (let i = 0; i < 30; i++) {
      const x = hash(i, 2, 5) * 480;
      const y = hash(i, 3, 5) * 26;
      g.fillStyle = i % 2 ? silhouette : body;
      g.fillRect(Math.round(x), Math.round(y), 4, 1);
      g.fillRect(Math.round(x) + 1, Math.round(y) + 1, 2, 1);
    }
  } else if (kind === 'ink_reeds') {
    // Hanging ink drips from the top and reeds from the bottom.
    for (let i = 0; i < 12; i++) {
      const x = hash(i, 4, 6) * 480;
      const h = 4 + hash(i, 5, 6) * 22;
      g.fillStyle = i % 2 ? silhouette : body;
      g.fillRect(Math.round(x), 0, 2, Math.round(h));
      g.fillRect(Math.round(x), Math.round(h), 1, 1);
    }
    for (let x = 0; x < 480; x += 5) {
      const h = 4 + hash(x, 6, 6) * 14;
      g.fillStyle = silhouette;
      g.fillRect(x, 270 - h, 1, h);
      g.fillStyle = rim;
      g.fillRect(x, 270 - h, 1, 1);
    }
  } else {
    // Mirror sanctum: drapery in the corners + a shard.
    g.fillStyle = body;
    for (let i = 0; i < 6; i++) {
      const x = i * 18;
      g.fillRect(x, 0, 12 - i, 18 + i * 5);
      g.fillRect(480 - x - 12, 0, 12 - i, 14 + i * 6);
    }
    g.fillStyle = rim;
    for (let i = 0; i < 6; i++) g.fillRect(i * 18, 17 + i * 5, 12 - i, 1);
    // A mirror shard catching light in the lower-left.
    g.fillStyle = C('steel1');
    g.fillRect(10, 232, 3, 26);
    g.fillRect(13, 240, 2, 16);
    g.fillStyle = C('steel3');
    g.fillRect(10, 232, 1, 26);
    g.fillStyle = silhouette;
    g.fillRect(0, 260, 480, 10);
  }
}

export function drawArenaForeground(r, room, layer, time) {
  const theme = themeFor(room);
  const g = r.fxCtx;
  const sway = Math.round(Math.sin(time * 0.6) * 2);
  g.save();
  g.translate(sway, 0);
  frameShape(g, layer, theme.fg);
  g.restore();
}

export { PALETTE };
