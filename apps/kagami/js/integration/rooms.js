// WS-7 integration: WS-4 content rooms -> the runtime room the engine,
// collision and renderer consume.
//
// Content authors rows of ground characters and a list of wall objects with
// per-layer walk rules. The engine wants one full map per layer and a
// solidAt(tx, ty, layer). This adapter is the single translation point; it
// never edits the content data.

import { ROOMS, REGIONS, REGION_BY_ID } from '../content/index.js';
import { GROUND, WALL_BLOCKS } from '../content/schema.js';
import { WALL_CHARS, WALL_KIND_OF } from './art.js';

const OPPOSITE = { north: 'south', south: 'north', east: 'west', west: 'east', up: 'down', down: 'up' };
const EXIT_KEYS = ['north', 'south', 'east', 'west', 'up', 'down'];

function wallRows(room, layer, w, h) {
  const rows = Array.from({ length: h }, () => Array(w).fill('.'));
  const byTile = new Map();
  for (const wall of room.layers[layer].walls || []) {
    const [x, y] = wall.at;
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    const ch = WALL_CHARS[wall.kind] || WALL_CHARS.wall;
    rows[y][x] = ch;
    byTile.set(x + ',' + y, wall.kind);
  }
  return { rows: rows.map((r) => r.join('')), byTile };
}

export function makeRuntimeRoom(def) {
  if (!def) throw new Error('makeRuntimeRoom: no room');
  const [w, h] = def.size;
  const layers = {};
  const wallKinds = {};
  for (const layer of ['living', 'reflection']) {
    const src = def.layers[layer];
    const walls = wallRows(def, layer, w, h);
    layers[layer] = {
      ground: src.ground.slice(),
      walls: walls.rows,
      props: (src.props || []).map((p) => ({ kind: p.kind, at: [...p.at] })),
    };
    wallKinds[layer] = walls.byTile;
  }

  const exits = {};
  for (const [dir, ex] of Object.entries(def.exits || {})) {
    exits[dir] = { ...ex, at: [...ex.at] };
  }

  const checkpoint = def.checkpoint ? { ...def.checkpoint, at: [...def.checkpoint.at] } : null;

  const room = {
    def,
    id: def.id,
    name: def.name || def.id,
    region: def.region || null,
    kind: def.kind || 'dungeon',
    w, h,
    layers,
    exits,
    checkpoint,
    encounters: def.encounters || [],
    secrets: def.secrets || [],
    boss: def.boss || null,
    miniBoss: def.miniBoss || null,
    story: def.story || null,
    tutorial: def.tutorial || null,
    notes: def.notes || '',
    music: def.music || null,
    ambient: def.ambient || [],
    npcs: def.id === 'shrine_hub' ? (ROOMS.shrine_hub.npcs || []) : [],

    layer(name) { return layers[name] || layers.living; },

    // Walkability comes from the content tables, per layer; walls gate on top.
    solidAt(tx, ty, layer = 'living') {
      if (tx < 0 || ty < 0 || tx >= w || ty >= h) return true;
      const L = layers[layer] || layers.living;
      const g = L.ground[ty]?.[tx];
      const info = GROUND[g];
      if (!info || !info.walk[layer]) return true;
      const kind = wallKinds[layer].get(tx + ',' + ty);
      if (kind) {
        const blocks = WALL_BLOCKS[kind];
        if (!blocks || blocks[layer]) return true;
      }
      return false;
    },

    groundAt(tx, ty, layer = 'living') {
      if (tx < 0 || ty < 0 || tx >= w || ty >= h) return ' ';
      return (layers[layer] || layers.living).ground[ty]?.[tx] ?? ' ';
    },

    wallAt(tx, ty, layer = 'living') {
      if (tx < 0 || ty < 0 || tx >= w || ty >= h) return 'W';
      return (layers[layer] || layers.living).walls[ty]?.[tx] ?? '.';
    },

    wallKindAt(tx, ty, layer = 'living') {
      const ch = room.wallAt(tx, ty, layer);
      return WALL_KIND_OF[ch] || null;
    },

    // A cracked wall can be struck open: drop it from collision and from the
    // drawn rows in every layer that had it. Returns true if something broke.
    breakWall(tx, ty) {
      let broke = false;
      for (const l of Object.keys(layers)) {
        if (wallKinds[l].get(tx + ',' + ty) !== 'breakable') continue;
        wallKinds[l].delete(tx + ',' + ty);
        const row = layers[l].walls[ty] || '';
        layers[l].walls[ty] = row.slice(0, tx) + '.' + row.slice(tx + 1);
        broke = true;
      }
      return broke;
    },

    exitAt(tx, ty) {
      for (const dir of EXIT_KEYS) {
        const ex = exits[dir];
        if (!ex) continue;
        const [x, y] = ex.at;
        const ew = ex.w || 1;
        const eh = ex.h || 1;
        if (tx >= x && ty >= y && tx < x + ew && ty < y + eh) return ex;
      }
      return null;
    },

    checkpointAt(tx, ty, slack = 2) {
      const cp = checkpoint;
      if (!cp) return null;
      if (Math.abs(tx - cp.at[0]) <= slack && Math.abs(ty - cp.at[1]) <= slack) return cp;
      return null;
    },

    // Where a body appears when it enters through `dir` (the exit it used).
    // Backtracking re-enters through the same door, so use the reciprocal one.
    // Step inward until there is real floor: the tile behind an exit can be a
    // void moat (boss arenas) or a wall, and landing there traps the body.
    spawnFor(dir, fallback = null, layer = 'living') {
      const back = exits[OPPOSITE[dir]] || exits[dir];
      if (back) {
        const [x, y] = back.at;
        let ox = 0;
        let oy = 0;
        if (y <= 0) oy = 1;
        else if (y >= h - 1) oy = -1;
        else if (x <= 0) ox = 1;
        else if (x >= w - 1) ox = -1;
        else oy = 1; // interior door: step off it
        const onExit = (tx, ty) => Object.values(exits).some((ex) => {
          const ew = ex.w || 1;
          const eh = ex.h || 1;
          return tx >= ex.at[0] && ty >= ex.at[1] && tx < ex.at[0] + ew && ty < ex.at[1] + eh;
        });
        // Breadth-first from the door for the nearest real floor that is not
        // another exit tile. Straight-line stepping fails when the whole
        // column behind a door is void (the mirror seam), and landing on the
        // exit itself would bounce the player straight back out.
        const layers = layer === 'living' ? ['living'] : [layer, 'living'];
        for (const l of layers) {
          const seen = new Set([x + ',' + y]);
          const queue = [[x, y]];
          while (queue.length) {
            const [cx, cy] = queue.shift();
            if (!(cx === x && cy === y) && !room.solidAt(cx, cy, l) && !onExit(cx, cy)) {
              return { x: cx + 0.5, y: cy + 0.5, layer: l };
            }
            for (const [dx, dy] of [[ox, oy], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
              const nx = cx + dx;
              const ny = cy + dy;
              if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
              const k = nx + ',' + ny;
              if (seen.has(k)) continue;
              seen.add(k);
              queue.push([nx, ny]);
            }
          }
        }
        return { x: x + ox + 0.5, y: y + oy + 0.5, layer: 'living' };
      }
      if (checkpoint) return { x: checkpoint.at[0] + 0.5, y: checkpoint.at[1] + 0.5, layer: checkpoint.layer || 'living' };
      if (fallback) return { x: fallback[0] + 0.5, y: fallback[1] + 0.5, layer: 'living' };
      return { x: w / 2, y: h / 2, layer: 'living' };
    },

    bounds() {
      return {
        minX: -h * 16,
        maxX: w * 16,
        minY: -32,
        maxY: (w + h) * 8 + 16,
      };
    },
  };
  return room;
}

// The region a room belongs to, in story order.
export function regionOf(roomId) {
  const def = ROOMS[roomId];
  if (!def || !def.region) return null;
  return REGION_BY_ID[def.region] || null;
}

export function stageIndex(roomId) {
  const region = regionOf(roomId);
  return region ? region.order - 1 : 0;
}

// One-line stage label for the HUD and the map menu.
export function stageName(roomId) {
  const region = regionOf(roomId);
  return region ? region.name : 'Moonmirror Shrine';
}

// Story order: the four regions, each with its rooms in content order.
export function buildMapStages(currentRoomId, visited) {
  const stages = [];
  for (const region of REGIONS) {
    const rooms = region.rooms.map((r) => ({
      id: r.id,
      name: r.name,
      kind: r.kind,
      current: r.id === currentRoomId,
      visited: !visited || visited.has(r.id),
      boss: r.boss || null,
    }));
    stages.push({
      id: region.id,
      name: region.name,
      order: region.order,
      boss: region.boss,
      current: regionOf(currentRoomId)?.id === region.id,
      rooms,
    });
  }
  return stages;
}

export { ROOMS, REGIONS, REGION_BY_ID };

// ---------------------------------------------------------------------------
// The 3.0 gauntlet: 4 regions x 5 fights, read straight off the region room
// order. Regions are played in order, arenas in content order:
//   arena, arena, arena, mini-boss, boss
// The list is the single source of fight order for the flow, the Shrine's
// replay/duel lists and the save's checkpoint.
// ---------------------------------------------------------------------------

export const GAUNTLET = [];
for (const region of REGIONS) {
  for (const room of region.rooms) {
    GAUNTLET.push({
      index: GAUNTLET.length,
      regionId: region.id,
      regionName: region.name,
      regionOrder: region.order,
      roomId: room.id,
      name: room.name,
      kind: room.kind, // 'arena' | 'mini-boss' | 'boss'
      bossId: room.boss || null,
      miniBossId: room.miniBoss || null,
    });
  }
}

export const GAUNTLET_BY_ROOM = Object.fromEntries(GAUNTLET.map((f) => [f.roomId, f]));

export function fightIndexForRoom(roomId) {
  const fight = GAUNTLET_BY_ROOM[roomId];
  return fight ? fight.index : -1;
}

export function fightAt(index) {
  if (!Number.isFinite(index) || index < 0) return null;
  return GAUNTLET[Math.min(GAUNTLET.length - 1, Math.floor(index))] || null;
}

export function nextFight(index) {
  return fightAt(index + 1);
}

export function isGauntletRoom(roomId) {
  return Boolean(GAUNTLET_BY_ROOM[roomId]);
}

// All five fights of one region, in order.
export function regionFights(regionId) {
  return GAUNTLET.filter((f) => f.regionId === regionId);
}

// The boss/mini-boss entries a Duel list can offer once beaten.
export function duelEntries() {
  return GAUNTLET.filter((f) => f.kind === 'boss' || f.kind === 'mini-boss');
}
