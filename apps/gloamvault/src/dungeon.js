// Procedural dungeon: a random walk over a small grid, BFS for depth.
// Room identities and their interior templates are decided here so a seed
// always produces the same floor.

import { PLAY, BALANCE, floorModifier } from "./config.js";

export const DIRS = [
  { id: "n", dx: 0, dy: -1 },
  { id: "s", dx: 0, dy: 1 },
  { id: "e", dx: 1, dy: 0 },
  { id: "w", dx: -1, dy: 0 },
];

export const OPPOSITE = { n: "s", s: "n", e: "w", w: "e" };

// Glyphs for every room identity. ui.js keeps its own TYPE_GLYPH table for
// the minimap; the new types there are a follow-up owned by the UI item.
export const ROOM_GLYPHS = {
  start: "⌂",
  combat: "·",
  treasure: "◈",
  elite: "✸",
  boss: "☠",
  fountain: "✚",
  shop: "¤",
  secret: "?",
  hazard: "⚠",
};

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function shuffled(list, rng) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function overlaps(a, b, pad = 0) {
  return (
    Math.abs(a.x - b.x) < (a.w + b.w) / 2 + pad &&
    Math.abs(a.y - b.y) < (a.h + b.h) / 2 + pad
  );
}

// Interior obstacle slots (world space). Every slot sits away from the room
// centre, where the player spawns, and off the four door corridors.
const OBSTACLE_SLOTS = [
  { x: PLAY.cx - 232, y: PLAY.cy - 112, w: 52, h: 52 },
  { x: PLAY.cx + 232, y: PLAY.cy - 112, w: 52, h: 52 },
  { x: PLAY.cx - 232, y: PLAY.cy + 112, w: 52, h: 52 },
  { x: PLAY.cx + 232, y: PLAY.cy + 112, w: 52, h: 52 },
  { x: PLAY.cx - 330, y: PLAY.cy - 165, w: 44, h: 44 },
  { x: PLAY.cx + 330, y: PLAY.cy - 165, w: 44, h: 44 },
  { x: PLAY.cx - 330, y: PLAY.cy + 165, w: 44, h: 44 },
  { x: PLAY.cx + 330, y: PLAY.cy + 165, w: 44, h: 44 },
];

// Hazard slots, likewise clear of spawn points and door lanes.
const HAZARD_SLOTS = [
  { x: PLAY.cx - 168, y: PLAY.cy - 92 },
  { x: PLAY.cx + 168, y: PLAY.cy - 92 },
  { x: PLAY.cx - 168, y: PLAY.cy + 92 },
  { x: PLAY.cx + 168, y: PLAY.cy + 92 },
];

const OBSTACLE_COUNT = {
  start: 0,
  boss: 0,
  combat: 2,
  elite: 2,
  treasure: 1,
  fountain: 0,
  shop: 0,
  secret: 1,
  hazard: 2,
};

const neighborsOf = (rooms, room) =>
  DIRS.map((d) => rooms.get(`${room.x + d.dx},${room.y + d.dy}`)).filter(
    Boolean,
  );

// Decision density: arrange the floor so at least one junction offers a real
// either/or - an elite door next to a treasure door, a hazard next to a
// fountain. Types are swapped between existing rooms, never added, so room
// counts, the boss and the difficulty budget stay exactly as generated. The
// player sees both room glyphs on the map before choosing a door.
function arrangeForks(rooms, rng) {
  const all = [...rooms.values()];
  const locked = new Set(["start", "boss", "secret"]);
  const parents = shuffled(
    all.filter(
      (r) => !locked.has(r.type) && Object.keys(r.doors).length >= 2,
    ),
    rng,
  );
  const used = new Set();
  const pairs = [
    ["elite", "treasure"],
    ["hazard", "fountain"],
    ["elite", "shop"],
  ];
  let placed = 0;
  for (const [riskType, rewardType] of pairs) {
    for (const parent of parents) {
      if (used.has(parent.key)) continue;
      const nbrs = neighborsOf(rooms, parent).filter(
        (r) => !used.has(r.key) && !locked.has(r.type),
      );
      if (nbrs.length < 2) continue;
      const [a, b] = shuffled(nbrs, rng);
      const risk = all.find(
        (r) => r.type === riskType && r !== a && r !== b && !used.has(r.key),
      );
      const reward = all.find(
        (r) =>
          r.type === rewardType &&
          r !== a &&
          r !== b &&
          r !== risk &&
          !used.has(r.key),
      );
      if (!risk || !reward) continue;
      const typeA = a.type;
      const typeB = b.type;
      a.type = riskType;
      risk.type = typeA;
      b.type = rewardType;
      reward.type = typeB;
      for (const r of [parent, a, b, risk, reward]) used.add(r.key);
      placed++;
      break;
    }
  }
  return placed;
}

// Fill a room with its template pieces. Hazards are picked first so
// obstacles can dodge them. The floor modifier can force embers into fights
// and thicken the ruin.
function decorateRoom(room, floor, rng, mod = floorModifier(floor)) {
  room.obstacles = [];
  room.hazards = [];

  let hazardCount = 0;
  if (room.type === "hazard") hazardCount = 2;
  else if (room.type === "combat" && floor >= 2 && rng() < 0.35) hazardCount = 1;
  else if (room.type === "elite" && floor >= 3 && rng() < 0.5) hazardCount = 1;
  // Ember Tide: every fight gets an ember, even if it already rolled a hazard.
  const forceEmber =
    !!mod.combatEmber &&
    (room.type === "combat" || room.type === "elite");
  if (forceEmber && hazardCount === 0) hazardCount = 1;

  const slots = shuffled(HAZARD_SLOTS, rng);
  const kinds =
    hazardCount >= 2 ? ["spike", "ember"] : [rng() < 0.5 ? "spike" : "ember"];
  if (forceEmber) kinds[0] = "ember";
  for (let i = 0; i < hazardCount && i < slots.length; i++) {
    const kind = kinds[i % kinds.length];
    const s = slots[i];
    if (kind === "spike") {
      room.hazards.push({ kind, x: s.x, y: s.y, w: 92, h: 68 });
    } else {
      room.hazards.push({ kind, x: s.x, y: s.y, r: 58, w: 116, h: 116 });
    }
  }

  let count = (OBSTACLE_COUNT[room.type] ?? 0) + (mod.obstacleBonus ?? 0);
  if (count > 0 && rng() < 0.3) count -= 1;
  const taken = [...room.hazards];
  for (const slot of shuffled(OBSTACLE_SLOTS, rng)) {
    if (count <= 0) break;
    if (taken.some((t) => overlaps(slot, t, 14))) continue;
    room.obstacles.push({ ...slot });
    taken.push(slot);
    count--;
  }
}

export function generateDungeon(floor, seed = Date.now()) {
  const rng = mulberry32(seed);
  const mod = floorModifier(floor);
  const cols = 7;
  const rows = 7;
  const sx = 3;
  const sy = 3;
  const target = BALANCE.roomsPerFloor(floor);

  const cells = new Map();
  cells.set(`${sx},${sy}`, { x: sx, y: sy });
  let x = sx;
  let y = sy;
  let guard = 0;
  while (cells.size < target && guard++ < 20000) {
    const dir = DIRS[Math.floor(rng() * 4)];
    x = clamp(x + dir.dx, 0, cols - 1);
    y = clamp(y + dir.dy, 0, rows - 1);
    cells.set(`${x},${y}`, { x, y });
  }

  // BFS depth from the entrance. The walk is contiguous, so every room is
  // reachable; depth also doubles as a safety check.
  const startKey = `${sx},${sy}`;
  const depth = new Map([[startKey, 0]]);
  const queue = [startKey];
  while (queue.length) {
    const k = queue.shift();
    const [cx, cy] = k.split(",").map(Number);
    for (const d of DIRS) {
      const nk = `${cx + d.dx},${cy + d.dy}`;
      if (cells.has(nk) && !depth.has(nk)) {
        depth.set(nk, depth.get(k) + 1);
        queue.push(nk);
      }
    }
  }

  const rooms = new Map();
  for (const [k, c] of cells) {
    rooms.set(k, {
      key: k,
      x: c.x,
      y: c.y,
      depth: depth.get(k) ?? 0,
      doors: {},
      type: "combat",
      cleared: false,
      visited: false,
      hidden: false,
      discovered: false,
      obstacles: [],
      hazards: [],
    });
  }
  for (const r of rooms.values()) {
    for (const d of DIRS) {
      if (rooms.has(`${r.x + d.dx},${r.y + d.dy}`)) r.doors[d.id] = true;
    }
  }

  let bossKey = startKey;
  let maxDepth = -1;
  for (const [k, d] of depth) {
    if (d > maxDepth) {
      maxDepth = d;
      bossKey = k;
    }
  }
  rooms.get(bossKey).type = "boss";
  rooms.get(startKey).type = "start";
  rooms.get(startKey).cleared = true;

  // Assign special rooms. The start stays safe and the boss keeps the
  // deepest room; everything else is drawn from the shuffled pool.
  const pool = [...rooms.values()].filter(
    (r) => !["start", "boss"].includes(r.type),
  );
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const doorsOf = (r) => Object.keys(r.doors).length;
  const take = (pred) => {
    const i = pool.findIndex(pred);
    return i < 0 ? null : pool.splice(i, 1)[0];
  };

  // Secret: a hidden dead-end cache, never right next to the entrance.
  const secret =
    take((r) => r.depth >= 2 && doorsOf(r) === 1) ??
    take((r) => r.depth >= 2) ??
    take((r) => r.depth >= 1);
  if (secret) {
    secret.type = "secret";
    secret.hidden = true;
  }

  const fountain = take((r) => r.depth >= 1);
  if (fountain) fountain.type = "fountain";
  const shop = take((r) => r.depth >= 1);
  if (shop) shop.type = "shop";

  const treasure = take((r) => r.depth >= 2) ?? take(() => true);
  if (treasure) treasure.type = "treasure";
  if (mod.extraTreasure) {
    const treasure2 = take((r) => r.depth >= 2) ?? take(() => true);
    if (treasure2) treasure2.type = "treasure";
  }
  const elite = take((r) => r.depth >= 2) ?? take(() => true);
  if (elite) elite.type = "elite";
  if (floor >= 2) {
    const elite2 = take((r) => r.depth >= 2) ?? take(() => true);
    if (elite2) elite2.type = "elite";
  }
  if (mod.extraElite) {
    const elite3 = take((r) => r.depth >= 2) ?? take(() => true);
    if (elite3) elite3.type = "elite";
  }

  const hazardCount = (floor >= 3 ? 2 : 1) + (mod.hazardRooms ?? 0);
  for (let i = 0; i < hazardCount; i++) {
    const hazard = take((r) => r.depth >= 1) ?? take(() => true);
    if (hazard) hazard.type = "hazard";
  }

  const forks = arrangeForks(rooms, rng);

  for (const r of rooms.values()) {
    r.modifier = mod.id;
    decorateRoom(r, floor, rng, mod);
  }

  return {
    floor,
    cols,
    rows,
    rooms,
    start: rooms.get(startKey),
    boss: rooms.get(bossKey),
    seed,
    forks,
  };
}

export function neighborOf(dungeon, room, dir) {
  const d = DIRS.find((x) => x.id === dir);
  if (!d) return null;
  return dungeon.rooms.get(`${room.x + d.dx},${room.y + d.dy}`) ?? null;
}

export function roomGlyph(room) {
  if (room.hidden && !room.discovered) return "";
  return ROOM_GLYPHS[room.type] ?? "";
}
