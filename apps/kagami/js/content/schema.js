// KAGAMI content schema (WS-4).
//
// Extends the ROOM_SCHEMA contract documented in docs/kagami/architecture.md §3.
// The contract is intentionally data-only: no imports from combat, art or ui,
// so every module here runs standalone in the content lab.
//
// Extension decisions (recorded in the backlog item Notes):
// - layers.<layer>.ground is an array of row strings, one character per tile.
// - layers.<layer>.walls is an array of { at: [x, y], kind } objects.
// - layers.<layer>.props is an array of { kind, at: [x, y] } objects.
// - Rooms may carry encounter, secret, checkpoint and boss metadata; the
//   validator treats those as optional extensions and enforces them when used.

export const LAYERS = ['living', 'reflection'];

// Ground alphabet. `walk` is per layer: the Flip changes what a tile means.
// hazard strings are consumed by the world/combat threads; content only names them.
export const GROUND = {
  '.': { id: 'stone', walk: { living: true, reflection: true } },
  ',': { id: 'petal-grass', walk: { living: true, reflection: true } },
  '=': { id: 'bridge', walk: { living: true, reflection: true } },
  '~': { id: 'water', walk: { living: false, reflection: true }, hazard: { living: 'drown', reflection: 'slick' } },
  i: { id: 'ink', walk: { living: true, reflection: true }, hazard: { living: 'ink-burn', reflection: 'ink-slow' } },
  w: { id: 'wind', walk: { living: true, reflection: true }, hazard: { living: 'push', reflection: 'lift' } },
  '^': { id: 'spikes', walk: { living: true, reflection: true }, hazard: { living: 'hurt', reflection: 'hurt' } },
  p: { id: 'paper-ward', walk: { living: true, reflection: true }, hazard: { living: 'seal', reflection: 'none' } },
  s: { id: 'secret', walk: { living: true, reflection: true } },
  ' ': { id: 'void', walk: { living: false, reflection: false } },
};

export const WALL_KINDS = ['wall', 'gate', 'breakable', 'mirror', 'ward', 'screen'];

// Blocks movement in a layer. Gates/wards can be opened by flags or talismans.
export const WALL_BLOCKS = {
  wall: { living: true, reflection: true },
  gate: { living: true, reflection: true },
  breakable: { living: true, reflection: true },
  mirror: { living: true, reflection: false },
  ward: { living: true, reflection: false },
  screen: { living: true, reflection: true },
};

export const PROP_KINDS = [
  'torii', 'lantern', 'sakura', 'bell', 'mirror', 'shrine', 'bamboo', 'koi',
  'scroll', 'inkpot', 'folding-screen', 'well', 'statue', 'ward-paper', 'moon',
  'bridge-rope', 'grass', 'lantern-post', 'empty-pedestal', 'forge', 'altar',
  'gallery', 'signpost',
];

// The documented ROOM_SCHEMA example (architecture.md §3), kept verbatim as the
// human-facing contract. validateRoom() enforces the fields used below.
export const ROOM_SCHEMA = {
  id: 'shrine_courtyard',
  size: [24, 24],
  layers: {
    living: { ground: ['.'], walls: [], props: [] },
    reflection: { ground: ['.'], walls: [], props: [] },
  },
  spawns: [{ type: 'chochin', at: [6, 9], layer: 'living' }],
  exits: { north: { to: 'shrine_hall', at: [12, 1] } },
  music: 'shrine',
  ambient: ['petals'],
};

export const REQUIRED_ROOM_FIELDS = ['id', 'size', 'layers', 'spawns', 'exits', 'music', 'ambient'];
export const EXIT_KEYS = ['north', 'south', 'east', 'west', 'up', 'down'];

const isInt = (n) => Number.isInteger(n);
const inBounds = ([x, y], [w, h]) => isInt(x) && isInt(y) && x >= 0 && y >= 0 && x < w && y < h;
const same = (a, b) => a[0] === b[0] && a[1] === b[1];

function normalizeRow(row) {
  return Array.isArray(row) ? row.join('') : String(row);
}

// ---------------------------------------------------------------------------
// Authoring helper: turns a readable room spec into plain ROOM_SCHEMA data.
// ---------------------------------------------------------------------------

export function makeRoom(spec) {
  const [w, h] = spec.size;
  const base = spec.ground ?? '.';
  const layer = () => ({
    rows: Array.from({ length: h }, () => Array(w).fill(base)),
    walls: [],
    props: [],
  });
  const L = { living: layer(), reflection: layer() };

  const targets = (f) => (f.layer && f.layer !== 'both' ? [f.layer] : LAYERS);
  const rects = (f) => {
    const out = [];
    if (f.rect) out.push(f.rect);
    if (f.at) out.push([f.at[0], f.at[1], f.w ?? 1, f.h ?? 1]);
    return out;
  };

  for (const f of spec.features ?? []) {
    for (const t of targets(f)) {
      for (const [x0, y0, fw, fh] of rects(f)) {
        for (let y = y0; y < y0 + fh; y++) {
          for (let x = x0; x < x0 + fw; x++) {
            if (!inBounds([x, y], [w, h])) continue;
            if (f.ground != null) L[t].rows[y][x] = f.ground;
            if (f.clearWall) L[t].walls = L[t].walls.filter((wl) => !same(wl.at, [x, y]));
            if (f.wall) L[t].walls.push({ at: [x, y], kind: f.wall });
          }
        }
      }
    }
  }

  const exits = {};
  for (const [dir, exit] of Object.entries(spec.exits ?? {})) {
    exits[dir] = { ...exit, at: [...exit.at] };
  }

  // Enclose the room with walls, leaving door tiles and explicit openings.
  const openings = new Set();
  for (const exit of Object.values(exits)) openings.add(exit.at.join(','));
  for (const o of spec.openings ?? []) openings.add(o.join(','));

  if (spec.border !== false) {
    for (const t of LAYERS) {
      const edge = [];
      for (let x = 0; x < w; x++) edge.push([x, 0], [x, h - 1]);
      for (let y = 1; y < h - 1; y++) edge.push([0, y], [w - 1, y]);
      for (const at of edge) {
        if (!openings.has(at.join(','))) L[t].walls.push({ at, kind: 'wall' });
      }
    }
  }

  for (const p of spec.props ?? []) {
    for (const t of targets(p)) L[t].props.push({ kind: p.kind, at: [...p.at] });
  }

  // Derive the ROOM_SCHEMA spawn list from every authored encounter wave.
  const encounterSpawns = (spec.encounters ?? []).flatMap((e) => e.spawns ?? []);
  const spawns = [...(spec.spawns ?? []), ...encounterSpawns].map((s) => ({
    type: s.type,
    at: [...s.at],
    layer: s.layer ?? 'living',
    ...(s.elite ? { elite: true } : {}),
  }));

  const room = {
    id: spec.id,
    name: spec.name ?? spec.id,
    region: spec.region ?? null,
    kind: spec.kind ?? 'dungeon',
    size: [w, h],
    layers: {
      living: {
        ground: L.living.rows.map((r) => r.join('')),
        walls: L.living.walls,
        props: L.living.props,
      },
      reflection: {
        ground: L.reflection.rows.map((r) => r.join('')),
        walls: L.reflection.walls,
        props: L.reflection.props,
      },
    },
    spawns,
    exits,
    music: spec.music ?? 'shrine',
    ambient: spec.ambient ?? [],
  };

  if (spec.checkpoint) room.checkpoint = { ...spec.checkpoint, at: [...spec.checkpoint.at] };
  if (spec.encounters) room.encounters = spec.encounters;
  if (spec.secrets) room.secrets = spec.secrets;
  if (spec.boss) room.boss = spec.boss;
  if (spec.miniBoss) room.miniBoss = spec.miniBoss;
  if (spec.tutorial) room.tutorial = spec.tutorial;
  if (spec.story) room.story = spec.story;
  if (spec.requires) room.requires = spec.requires;
  if (spec.notes) room.notes = spec.notes;
  return room;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

export function walkable(room, layer, [x, y]) {
  const ground = normalizeRow(room.layers[layer].ground[y] ?? '')[x];
  if (!GROUND[ground] || !GROUND[ground].walk[layer]) return false;
  const wall = room.layers[layer].walls.find((w) => same(w.at, [x, y]));
  if (wall && WALL_BLOCKS[wall.kind]?.[layer]) return false;
  return true;
}

export function validateRoom(room, opts = {}) {
  const errors = [];
  const warnings = [];
  const push = (m) => errors.push(`${room?.id ?? '(no id)'}: ${m}`);
  const warn = (m) => warnings.push(`${room?.id ?? '(no id)'}: ${m}`);

  if (!room || typeof room !== 'object') return { ok: false, errors: ['room is not an object'], warnings };
  for (const f of REQUIRED_ROOM_FIELDS) if (room[f] == null) push(`missing required field "${f}"`);
  if (room.id != null && !/^[a-z0-9_]+$/.test(room.id)) push('id must be lower_snake_case');
  if (!Array.isArray(room.size) || room.size.length !== 2 || !room.size.every(isInt) || room.size[0] < 8 || room.size[1] < 8) {
    return { ok: false, errors: [...errors, `${room.id}: size must be [w, h] integers >= 8`], warnings };
  }
  const [w, h] = room.size;

  for (const layer of LAYERS) {
    const L = room.layers?.[layer];
    if (!L) { push(`layers.${layer} missing`); continue; }
    if (!Array.isArray(L.ground) || L.ground.length !== h) {
      push(`layers.${layer}.ground must have ${h} rows`);
    } else {
      L.ground.forEach((row, y) => {
        const r = normalizeRow(row);
        if (r.length !== w) push(`layers.${layer}.ground row ${y} is ${r.length} tiles, expected ${w}`);
        [...r].forEach((ch, x) => {
          if (!GROUND[ch]) push(`layers.${layer}.ground [${x},${y}] unknown glyph "${ch}"`);
        });
      });
    }
    if (!Array.isArray(L.walls)) push(`layers.${layer}.walls must be an array`);
    else for (const wall of L.walls) {
      if (!Array.isArray(wall?.at) || !inBounds(wall.at, [w, h])) push(`layers.${layer}.walls entry has invalid at`);
      else if (!WALL_KINDS.includes(wall.kind)) push(`layers.${layer}.walls [${wall.at}] unknown kind "${wall.kind}"`);
    }
    if (!Array.isArray(L.props)) push(`layers.${layer}.props must be an array`);
    else for (const p of L.props) {
      if (!PROP_KINDS.includes(p.kind)) push(`layers.${layer}.props unknown kind "${p.kind}"`);
      if (!Array.isArray(p.at) || !inBounds(p.at, [w, h])) push(`layers.${layer}.props invalid at`);
    }
  }

  if (!Array.isArray(room.spawns)) push('spawns must be an array');
  else for (const s of room.spawns) {
    if (!LAYERS.includes(s.layer)) push(`spawn ${s.type}: invalid layer ${s.layer}`);
    else if (!inBounds(s.at ?? [-1, -1], [w, h])) push(`spawn ${s.type}: at out of bounds`);
    else if (!walkable(room, s.layer, s.at)) warn(`spawn ${s.type} at ${s.at} is not walkable on ${s.layer}`);
    if (opts.enemyTypes && !opts.enemyTypes.includes(s.type)) push(`spawn ${s.type}: unknown enemy type`);
  }

  if (!room.exits || typeof room.exits !== 'object' || !Object.keys(room.exits).length) push('exits must be a non-empty object');
  else for (const [key, exit] of Object.entries(room.exits)) {
    if (!EXIT_KEYS.includes(key)) warn(`exit key "${key}" is not a compass direction`);
    if (typeof exit.to !== 'string' || !exit.to) push(`exit ${key}: missing to`);
    if (!Array.isArray(exit.at) || !inBounds(exit.at, [w, h])) push(`exit ${key}: invalid at`);
    else {
      const [x, y] = exit.at;
      const onEdge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
      if (!onEdge) warn(`exit ${key} at ${exit.at} is not on a room edge`);
      for (const layer of LAYERS) if (!walkable(room, layer, exit.at)) warn(`exit ${key} at ${exit.at} is not walkable on ${layer}`);
    }
  }

  if (room.checkpoint) {
    if (typeof room.checkpoint.id !== 'string') push('checkpoint.id must be a string');
    if (!inBounds(room.checkpoint.at ?? [-1, -1], [w, h])) push('checkpoint.at out of bounds');
    else if (!walkable(room, room.checkpoint.layer ?? 'living', room.checkpoint.at)) warn('checkpoint is not walkable');
  }

  const encIds = new Set();
  for (const e of room.encounters ?? []) {
    if (encIds.has(e.id)) push(`duplicate encounter id "${e.id}"`);
    encIds.add(e.id);
    for (const s of e.spawns ?? []) {
      if (!LAYERS.includes(s.layer ?? 'living')) push(`encounter ${e.id}: invalid spawn layer`);
      else if (!inBounds(s.at ?? [-1, -1], [w, h])) push(`encounter ${e.id}: spawn out of bounds`);
      if (opts.enemyTypes && !opts.enemyTypes.includes(s.type)) push(`encounter ${e.id}: unknown enemy "${s.type}"`);
    }
  }

  for (const s of room.secrets ?? []) {
    if (!s.id) push('secret missing id');
    if (!s.reward) push(`secret ${s.id}: missing reward`);
    if (s.at && !inBounds(s.at, [w, h])) push(`secret ${s.id}: at out of bounds`);
    if (!LAYERS.includes(s.layer ?? 'living')) push(`secret ${s.id}: invalid layer`);
  }

  if (room.boss && typeof room.boss !== 'string') push('boss must be a boss id');
  return { ok: errors.length === 0, errors, warnings };
}

export function validateRegion(region, opts = {}) {
  const errors = [];
  const warnings = [];
  const rooms = region.rooms ?? [];
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const allRooms = opts.allRooms ?? byId;
  const external = new Set(region.external ?? []);
  if (region.hub) external.add(region.hub);

  for (const room of rooms) {
    const res = validateRoom(room, opts);
    errors.push(...res.errors);
    warnings.push(...res.warnings);
    if (room.region && room.region !== region.id) errors.push(`${room.id}: region "${room.region}" != "${region.id}"`);
  }

  for (const room of rooms) {
    for (const [dir, exit] of Object.entries(room.exits ?? {})) {
      if (!allRooms.has(exit.to) && !external.has(exit.to)) {
        errors.push(`${room.id}: exit ${dir} points at unknown room "${exit.to}"`);
      }
    }
  }

  // Reachability from the region start (hub exits count as reachable ends).
  const seen = new Set();
  const queue = region.start && byId.has(region.start) ? [region.start] : [];
  while (queue.length) {
    const id = queue.shift();
    if (seen.has(id)) continue;
    seen.add(id);
    for (const exit of Object.values(byId.get(id)?.exits ?? {})) {
      if (byId.has(exit.to)) queue.push(exit.to);
    }
  }
  for (const room of rooms) if (!seen.has(room.id)) errors.push(`${room.id}: unreachable from region start "${region.start}"`);

  const needed = region.requirePath ?? [];
  for (const id of needed) if (!seen.has(id)) errors.push(`required room "${id}" not reachable`);

  const [lo, hi] = region.expectRooms ?? [0, Infinity];
  if (rooms.length < lo || rooms.length > hi) warnings.push(`${region.id}: ${rooms.length} rooms outside expected ${lo}-${hi}`);

  return { ok: errors.length === 0, errors, warnings };
}

export function validateRegions(regions, opts = {}) {
  const allRooms = new Map();
  for (const region of regions) for (const room of region.rooms ?? []) {
    if (allRooms.has(room.id)) allRooms.set(room.id, 'duplicate');
    else allRooms.set(room.id, room);
  }
  const errors = [];
  const warnings = [];
  for (const [id, room] of allRooms) if (room === 'duplicate') errors.push(`duplicate room id "${id}"`);
  for (const region of regions) {
    const res = validateRegion(region, { ...opts, allRooms });
    errors.push(...res.errors);
    warnings.push(...res.warnings);
  }
  return { ok: errors.length === 0, errors, warnings, roomCount: allRooms.size };
}
