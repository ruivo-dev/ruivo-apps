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

// Floor modifiers. One per floor, cycling every five floors. They change how
// a floor plays, not just how hard it hits: room dressing, extra elites and
// how many enemies spawn. dungeon.js reads these when building the floor and
// BALANCE.roomEnemies folds in `enemyBonus`.
export const FLOOR_MODIFIERS = [
  {
    id: "steady",
    name: "Steady Vault",
    desc: "The vault holds its shape.",
  },
  {
    id: "ember-tide",
    name: "Ember Tide",
    desc: "Combat rooms smoulder: every fight has an ember hazard.",
    combatEmber: true,
  },
  {
    id: "frozen-archive",
    name: "Frozen Archive",
    desc: "More ruin blocks and an extra hazard room.",
    obstacleBonus: 1,
    hazardRooms: 1,
  },
  {
    id: "restless-choir",
    name: "Restless Choir",
    desc: "An extra elite stalks the floor.",
    extraElite: true,
  },
  {
    id: "gilded-dark",
    name: "Gilded Dark",
    desc: "An extra treasure room, but every room sends one more foe.",
    extraTreasure: true,
    enemyBonus: 1,
  },
];

export const floorModifier = (floor) =>
  FLOOR_MODIFIERS[
    ((Math.max(1, floor) - 1) % FLOOR_MODIFIERS.length + FLOOR_MODIFIERS.length) %
      FLOOR_MODIFIERS.length
  ];

// Difficulty curve. Every floor is a fresh dungeon; the player keeps
// their build, so scaling has to outpace upgrade greed.
//
// Sawtooth: each floor opens at depth 0 (a dip - you just descended and
// healed 25%), climbs with room depth through the combat rooms, dips again at
// the safe treasure/shop/fountain rooms, and peaks at the boss in the deepest
// room. Reward rooms are placed among the deeper rooms on purpose: the map
// reads as climb -> reward dip -> climb higher -> boss.
//
// GV-021 tuned this against a post-nerf no-relic DPS of roughly 24 for
// Warden/Strider and ~20 + burn for Emberwright (see balance.md). The HP
// floor term was trimmed slightly so slower attacks do not turn trash into
// sponges; the threat comes from damage, speed and spawn density instead.
export const BALANCE = {
  roomsPerFloor: (floor) =>
    Math.min(16, 10 + (floor - 1) + (floorModifier(floor).extraRoom ?? 0)),
  enemyHealth: (floor, depth) => 1 + 0.3 * (floor - 1) + 0.055 * depth,
  enemyDamage: (floor, depth) => 1 + 0.22 * (floor - 1) + 0.035 * depth,
  enemySpeed: (floor) => 1 + 0.05 * (floor - 1),
  roomEnemies: (floor, depth) =>
    Math.min(
      9,
      Math.round(
        2.5 +
          depth * 0.72 +
          (floor - 1) * 1.25 +
          (floorModifier(floor).enemyBonus ?? 0),
      ),
    ),
  bossHealth: (floor) => 620 * (1 + 0.5 * (floor - 1)),
  bossDamage: (floor) => 0.9 + 0.22 * (floor - 1),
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

// Accessibility settings. They live in the save file so a player's choices
// survive a run, a reload and a vault reset (resetSave keeps them by design
// unless the whole save is wiped).
export const DEFAULT_SETTINGS = {
  shake: "full", // "full" | "reduced" | "off"
  reduceFlash: false,
  enemyOutline: false,
};

export const SHAKE_SCALE = { full: 1, reduced: 0.35, off: 0 };

// Anything unknown or malformed falls back to the default, so an old or
// hand-edited save can never break the scene.
export function normalizeSettings(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    shake: Object.prototype.hasOwnProperty.call(SHAKE_SCALE, src.shake)
      ? src.shake
      : DEFAULT_SETTINGS.shake,
    reduceFlash: src.reduceFlash === true,
    enemyOutline: src.enemyOutline === true,
  };
}

// Particle / effect budgets. Every effect that spawns a variable number of
// objects clamps against these so a busy room cannot spiral.
export const FX_BUDGET = {
  particles: 240, // live spark particles
  burst: 36, // one burst call
  trails: 64, // live projectile ghosts
  dissolvers: 10, // concurrent death dissolves
};
