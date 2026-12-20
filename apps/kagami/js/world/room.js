// Rooms: the ROOM_SCHEMA contract, validation, and the runtime room instance.
//
// A room is plain data with two complete layers (living / reflection). Each layer
// has ASCII ground and wall maps plus props. Solidity is per layer, which is what
// makes the Mirror Flip a traversal mechanic: a tile that blocks in one layer can
// be open floor in the other.
//
// Tile characters are shared with the placeholder tileset (world/mock-art.js) and
// with WS-4's content modules later. Ground rows and wall rows must both be
// exactly `size[1]` rows of `size[0]` characters.

import { VIEW_W, VIEW_H } from '../core/constants.js';

export const LAYERS = ['living', 'reflection'];

// Ground characters and whether they block movement.
export const GROUND_SOLID = Object.freeze({
  32: true,   // ' '  void
  126: true,  // '~'  water
});

// Wall layer: '.' is empty, everything else is solid.
export const WALL_EMPTY = 46; // '.'

export const ROOM_SCHEMA = Object.freeze({
  id: 'shrine_courtyard',
  name: 'Moonmirror Courtyard',
  size: [24, 24],
  layers: {
    living: { ground: ['...'], walls: ['...'], props: [{ type: 'torii', at: [12, 4] }] },
    reflection: { ground: ['...'], walls: ['...'], props: [] },
  },
  spawns: [{ type: 'player', at: [12, 20], layer: 'living' }],
  exits: { north: { to: 'shrine_hall', at: [12, 1] } },
  checkpoints: [{ id: 'gate', name: 'Torii Gate', at: [12, 17] }],
  music: 'shrine',
  ambient: ['petals'],
});

function rowsOf(rows) {
  return Array.isArray(rows) ? rows : [];
}

export function validateRoom(def) {
  const errors = [];
  if (!def || typeof def !== 'object') return { ok: false, errors: ['room is not an object'] };
  if (typeof def.id !== 'string' || !def.id) errors.push('id must be a non-empty string');
  const [w, h] = def.size || [];
  if (!Number.isInteger(w) || !Number.isInteger(h) || w <= 0 || h <= 0) errors.push('size must be [w, h] positive integers');
  if (!def.layers) errors.push('layers missing');
  else {
    for (const name of LAYERS) {
      const L = def.layers[name];
      if (!L) { errors.push(`layer ${name} missing`); continue; }
      for (const field of ['ground', 'walls']) {
        const rows = rowsOf(L[field]);
        if (rows.length !== h) errors.push(`${name}.${field}: ${rows.length} rows, expected ${h}`);
        rows.forEach((row, i) => {
          if (typeof row !== 'string') errors.push(`${name}.${field}[${i}] is not a string`);
          else if (row.length !== w) errors.push(`${name}.${field}[${i}] is ${row.length} wide, expected ${w}`);
        });
      }
      if (L.props && !Array.isArray(L.props)) errors.push(`${name}.props must be an array`);
    }
  }
  if (Number.isInteger(w) && Number.isInteger(h)) {
    const inside = (at) => Array.isArray(at) && at.length >= 2 && at[0] >= 0 && at[1] >= 0 && at[0] < w && at[1] < h;
    for (const s of def.spawns || []) if (!inside(s.at)) errors.push(`spawn ${s.type} outside room`);
    for (const [dir, ex] of Object.entries(def.exits || {})) {
      if (!inside(ex.at)) errors.push(`exit ${dir} outside room`);
      if (typeof ex.to !== 'string' || !ex.to) errors.push(`exit ${dir} has no target room`);
    }
    for (const cp of def.checkpoints || []) if (!inside(cp.at)) errors.push(`checkpoint ${cp.id} outside room`);
  }
  return { ok: errors.length === 0, errors };
}

export function makeRoom(def) {
  const v = validateRoom(def);
  if (!v.ok) throw new Error(`invalid room ${def && def.id}: ${v.errors.join('; ')}`);
  const [w, h] = def.size;
  const layers = {};
  for (const name of LAYERS) {
    const src = def.layers[name];
    const parse = (rows) => {
      const arr = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) {
        const row = rows[y];
        for (let x = 0; x < w; x++) arr[y * w + x] = row.charCodeAt(x);
      }
      return arr;
    };
    layers[name] = {
      ground: parse(src.ground),
      walls: parse(src.walls),
      props: src.props ? src.props.map((p) => ({ ...p })) : [],
    };
  }

  const spawn = (def.spawns || []).find((s) => s.type === 'player') || { at: [w >> 1, h >> 1], layer: 'living' };

  const room = {
    id: def.id,
    name: def.name || def.id,
    w, h,
    def,
    layers,
    spawn,
    exits: def.exits || {},
    checkpoints: def.checkpoints || [],
    music: def.music || null,
    ambient: def.ambient || [],

    layer(name) { return layers[name] || layers.living; },

    solidAt(tx, ty, layer = 'living') {
      if (tx < 0 || ty < 0 || tx >= w || ty >= h) return true;
      const L = layers[layer] || layers.living;
      const i = ty * w + tx;
      if (L.walls[i] !== WALL_EMPTY) return true;
      return GROUND_SOLID[L.ground[i]] === true;
    },

    groundAt(tx, ty, layer = 'living') {
      if (tx < 0 || ty < 0 || tx >= w || ty >= h) return 32;
      return (layers[layer] || layers.living).ground[ty * w + tx];
    },

    wallAt(tx, ty, layer = 'living') {
      if (tx < 0 || ty < 0 || tx >= w || ty >= h) return 35;
      return (layers[layer] || layers.living).walls[ty * w + tx];
    },

    // An exit is a tile (or rectangle) that starts a room transition.
    exitAt(tx, ty) {
      for (const dir in room.exits) {
        const ex = room.exits[dir];
        const [x, y] = ex.at;
        const ew = ex.w || 1, eh = ex.h || 1;
        if (tx >= x && ty >= y && tx < x + ew && ty < y + eh) return ex;
      }
      return null;
    },

    checkpointAt(tx, ty, slack = 1) {
      for (const cp of room.checkpoints) {
        if (Math.abs(tx - cp.at[0]) <= slack && Math.abs(ty - cp.at[1]) <= slack) return cp;
      }
      return null;
    },

    // Projected extents of the room in view pixels, for the camera bounds.
    bounds() {
      const halfW = 16, halfH = 8;
      return {
        minX: -h * halfW,
        maxX: w * halfW,
        minY: -halfH * 4,
        maxY: (w + h) * halfH + halfH * 2,
      };
    },
  };
  return room;
}

// Load by id from a registry of room definitions (world/rooms.js in the shell,
// mock data in the lab, WS-4 content later).
export function loadRoom(id, registry) {
  const def = registry && registry[id];
  if (!def) throw new Error(`unknown room: ${id}`);
  return makeRoom(def);
}

// The tile under a continuous world position.
export const tileOf = (v) => Math.floor(v);

// Handy for HUD/debug text: is a tile walkable in a layer?
export function walkable(room, tx, ty, layer) {
  return !room.solidAt(tx, ty, layer);
}

// Contract-shaped alias (architecture §3): isSolid(tx, ty, layer) on a room.
export function isSolid(room, tx, ty, layer = 'living') {
  return room.solidAt(tx, ty, layer);
}

export { VIEW_W, VIEW_H };
