// Gloamvault - shared constants and tunables.

export const VIEW = { width: 960, height: 540 };
export const WALL = 26;
export const DOOR_GAP = 108;

export const PLAY = {
  left: WALL,
  top: WALL,
  right: VIEW.width - WALL,
  bottom: VIEW.height - WALL,
  width: VIEW.width - WALL * 2,
  height: VIEW.height - WALL * 2,
  cx: VIEW.width / 2,
  cy: VIEW.height / 2,
};

export const COLORS = {
  bg: 0x070b12,
  floor: 0x0e1622,
  wall: 0x1a2436,
  wallEdge: 0x2b3a52,
  amber: 0xffb454,
  teal: 0x5eead4,
  rose: 0xf472b6,
  violet: 0xa78bfa,
  danger: 0xef4444,
  ink: "#e8eef9",
  dim: "#8fa0b8",
};

export const FONT =
  '"Avenir Next", "Segoe UI", system-ui, -apple-system, sans-serif';

// Difficulty curve. Every floor is a fresh dungeon; the player keeps
// their build, so scaling has to outpace upgrade greed.
export const BALANCE = {
  roomsPerFloor: (floor) => Math.min(16, 10 + Math.floor((floor - 1) * 1.5)),
  enemyHealth: (floor, depth) => 1 + 0.34 * (floor - 1) + 0.05 * depth,
  enemyDamage: (floor, depth) => 1 + 0.22 * (floor - 1) + 0.03 * depth,
  enemySpeed: (floor) => 1 + 0.04 * (floor - 1),
  roomEnemies: (floor, depth) =>
    Math.min(10, Math.round(2.5 + depth * 0.7 + (floor - 1) * 1.2)),
  bossHealth: (floor) => 620 * (1 + 0.55 * (floor - 1)),
  bossDamage: (floor) => 1 + 0.3 * (floor - 1),
};

export const FLOOR_THEMES = [
  { name: "The Gloamvault", wall: 0x1a2436, floor: 0x0e1622, accent: 0x5eead4 },
  { name: "Cinder Deep", wall: 0x2a1c1c, floor: 0x160e12, accent: 0xffb454 },
  { name: "Frost Archive", wall: 0x182430, floor: 0x0b1420, accent: 0x7dd3fc },
  { name: "Hollow Choir", wall: 0x241c30, floor: 0x120e1c, accent: 0xf472b6 },
  { name: "The Last Vault", wall: 0x2c2618, floor: 0x161208, accent: 0xffe08a },
];

export const themeFor = (floor) =>
  FLOOR_THEMES[(floor - 1) % FLOOR_THEMES.length];
