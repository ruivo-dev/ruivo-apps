// Procedural dungeon: a random walk over a small grid, BFS for depth.

export const DIRS = [
  { id: "n", dx: 0, dy: -1 },
  { id: "s", dx: 0, dy: 1 },
  { id: "e", dx: 1, dy: 0 },
  { id: "w", dx: -1, dy: 0 },
];

export const OPPOSITE = { n: "s", s: "n", e: "w", w: "e" };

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

export function generateDungeon(floor, seed = Date.now()) {
  const rng = mulberry32(seed);
  const cols = 7;
  const rows = 7;
  const sx = 3;
  const sy = 3;
  const target = Math.min(16, 10 + (floor - 1));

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

  // BFS depth from the entrance.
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

  const candidates = [...rooms.values()].filter(
    (r) => !["start", "boss"].includes(r.type) && r.depth >= 2,
  );
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  if (candidates[0]) candidates[0].type = "treasure";
  if (candidates[1]) candidates[1].type = "elite";
  if (floor >= 2 && candidates[2]) candidates[2].type = "elite";

  return {
    floor,
    cols,
    rows,
    rooms,
    start: rooms.get(startKey),
    boss: rooms.get(bossKey),
    seed,
  };
}

export function neighborOf(dungeon, room, dir) {
  const d = DIRS.find((x) => x.id === dir);
  if (!d) return null;
  return dungeon.rooms.get(`${room.x + d.dx},${room.y + d.dy}`) ?? null;
}

export function roomGlyph(room) {
  if (room.type === "boss") return "☠";
  if (room.type === "treasure") return "◈";
  if (room.type === "elite") return "✸";
  if (room.type === "start") return "⌂";
  return "";
}
