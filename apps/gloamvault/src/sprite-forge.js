// Hero sprite forge.
//
// Characters are authored the way pixel art is actually made: part maps of
// tone indices over a 5-tone material ramp, stamped onto a small grid,
// shaded, outlined once on the silhouette, rim-lit from the torch side, then
// baked into Phaser textures. Animation frames are generated from the same
// parts (stance, bob, weapon pose) so every class stays coherent.

const GRID = 32;
const SCALE = 3; // 32px art grid -> 96px texture

// 5 tones per material: [outline, shadow, mid, light, highlight]
const RAMPS = {
  amber: ["#1a0f04", "#7c3d0a", "#d97706", "#fbbf24", "#fff3c4"],
  teal: ["#04140f", "#0f5c4e", "#14b8a6", "#5eead4", "#d9fff7"],
  rose: ["#1a0410", "#7a1d45", "#db2777", "#f472b6", "#ffe0ee"],
  steel: ["#060a12", "#334155", "#64748b", "#cbd5e1", "#ffffff"],
  leather: ["#0b0704", "#3f2a14", "#7c4a1e", "#b97a3c", "#f0c48a"],
  ember: ["#1a0600", "#7c2d12", "#ea580c", "#fdba74", "#fff7ed"],
};

const hexToRgb = (hex) => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

const COLOR_CACHE = new Map();
function rampColor(ramp, tone) {
  const key = `${ramp}:${tone}`;
  if (!COLOR_CACHE.has(key)) {
    COLOR_CACHE.set(key, hexToRgb(RAMPS[ramp][Math.max(0, Math.min(4, tone))]));
  }
  return COLOR_CACHE.get(key);
}

// ---------------------------------------------------------------------------
// Shared body parts. Rows use digits 0-4 as ramp tones, "." is transparent.
// ---------------------------------------------------------------------------
const HEAD = [
  "..11111..",
  ".1222221.",
  "122333221",
  "123404321",
  "123000321",
  "122333221",
  ".1222221.",
  "..11111..",
];

const TORSO = [
  ".1222221.",
  "123333321",
  "123333321",
  "123222321",
  "123333321",
  "122333221",
  ".1222221.",
];

const LEGS_A = [
  "..12..21..",
  "..12..21..",
  "..12..21..",
  ".112..211.",
  ".111..111.",
];

const LEGS_B = [
  "...1221...",
  "...1221...",
  "...1221...",
  "..112211..",
  "..111111..",
];

const ARM = [".13", "133", "133", "133", ".13", ".11"];

// ---------------------------------------------------------------------------
// Grid helpers
// ---------------------------------------------------------------------------
function makeGrid() {
  return Array.from({ length: GRID }, () => Array(GRID).fill(null));
}

function stamp(grid, rows, x, y, ramp) {
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < rows[r].length; c++) {
      const ch = rows[r][c];
      if (ch === ".") continue;
      const gx = Math.round(x + c);
      const gy = Math.round(y + r);
      if (gx < 0 || gy < 0 || gx >= GRID || gy >= GRID) continue;
      grid[gy][gx] = { ramp, tone: Number(ch) };
    }
  }
}

function plot(grid, x, y, ramp, tone) {
  const gx = Math.round(x);
  const gy = Math.round(y);
  if (gx < 0 || gy < 0 || gx >= GRID || gy >= GRID) return;
  grid[gy][gx] = { ramp, tone };
}

function line(grid, x0, y0, x1, y1, ramp, tone, width = 1) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.max(1, Math.hypot(dx, dy));
  const steps = Math.ceil(len * 2);
  const nx = -dy / len;
  const ny = dx / len;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = x0 + dx * t;
    const y = y0 + dy * t;
    for (let w = 0; w < width; w++) {
      const off = width === 1 ? 0 : w - (width - 1) / 2;
      plot(grid, x + nx * off, y + ny * off, ramp, tone);
    }
  }
}

function circle(grid, cx, cy, radius, ramp, tone) {
  for (let y = -radius; y <= radius; y++) {
    for (let x = -radius; x <= radius; x++) {
      if (x * x + y * y <= radius * radius + 0.4) {
        plot(grid, cx + x, cy + y, ramp, tone);
      }
    }
  }
}

// One selective outline around the whole silhouette, in the darkest tone of
// the material it touches.
function outline(grid) {
  const add = [];
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      if (grid[y][x]) continue;
      const near =
        grid[y - 1]?.[x] ?? grid[y + 1]?.[x] ?? grid[y][x - 1] ?? grid[y][x + 1];
      if (near) add.push([x, y, near.ramp]);
    }
  }
  for (const [x, y, ramp] of add) grid[y][x] = { ramp, tone: 0, isOutline: true };
}

// Warm rim on the silhouette edge that faces the light (upper right).
function rimLight(grid) {
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const cell = grid[y][x];
      if (!cell || cell.isOutline) continue;
      const openUp = !grid[y - 1]?.[x];
      const openRight = !grid[y]?.[x + 1];
      if (openUp || openRight) {
        cell.tone = Math.min(4, cell.tone + 1);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Weapons: drawn as lines so poses can interpolate smoothly.
// ---------------------------------------------------------------------------
const WEAPONS = {
  warden: {
    kind: "sword",
    hand: [19, 19],
    tips: { idle: [21, 5], wind: [11, 8], strike: [30, 21], recover: [26, 13] },
  },
  strider: {
    kind: "bow",
    hand: [18, 18],
    tips: { idle: [23, 18], wind: [15, 18], strike: [24, 18], recover: [21, 18] },
  },
  emberwright: {
    kind: "staff",
    hand: [19, 19],
    tips: { idle: [23, 6], wind: [14, 8], strike: [28, 13], recover: [25, 9] },
  },
};

function drawWeapon(grid, weapon, pose, scale = 1) {
  const [hx, hy] = weapon.hand;
  const [tx, ty] = weapon.tips[pose] ?? weapon.tips.idle;
  const ex = hx + (tx - hx) * scale;
  const ey = hy + (ty - hy) * scale;

  if (weapon.kind === "sword") {
    const ang = Math.atan2(ey - hy, ex - hx);
    const px = Math.cos(ang + Math.PI / 2);
    const py = Math.sin(ang + Math.PI / 2);
    line(grid, hx - Math.cos(ang) * 2, hy - Math.sin(ang) * 2, hx, hy, "leather", 2, 1);
    line(grid, hx - px * 2, hy - py * 2, hx + px * 2, hy + py * 2, "steel", 2, 1);
    line(grid, hx, hy, ex, ey, "steel", 3, 2);
    line(grid, hx + px * 0.5, hy + py * 0.5, ex + px * 0.5, ey + py * 0.5, "steel", 4, 1);
    plot(grid, ex, ey, "steel", 4);
  } else if (weapon.kind === "bow") {
    const top = [hx, hy - 8];
    const bottom = [hx, hy + 8];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const x = hx + Math.sin(t * Math.PI) * 5;
      const y = top[1] + (bottom[1] - top[1]) * t;
      plot(grid, x, y, "leather", 3);
      if (i % 3 === 0) plot(grid, x - 1, y, "leather", 2);
    }
    line(grid, top[0], top[1], ex, ey, "steel", 2, 1);
    line(grid, ex, ey, bottom[0], bottom[1], "steel", 2, 1);
  } else {
    line(grid, hx, hy, ex, ey, "leather", 3, 1);
    line(grid, hx + 0.5, hy, ex + 0.5, ey, "leather", 2, 1);
    circle(grid, ex, ey, 2, "ember", 3);
    circle(grid, ex, ey, 1, "ember", 4);
    plot(grid, ex, ey - 3, "ember", 2);
    plot(grid, ex + 3, ey, "ember", 2);
    plot(grid, ex, ey + 3, "ember", 2);
  }
}

// ---------------------------------------------------------------------------
// Frame construction
// ---------------------------------------------------------------------------
const POSES = {
  idle0: { legs: LEGS_A, bob: 0, lean: 0, weapon: "idle" },
  idle1: { legs: LEGS_A, bob: -1, lean: 0, weapon: "idle" },
  walk0: { legs: LEGS_A, bob: 0, lean: 1, weapon: "idle" },
  walk1: { legs: LEGS_B, bob: -1, lean: 1, weapon: "idle" },
  walk2: { legs: LEGS_B, bob: 0, lean: 1, weapon: "idle" },
  walk3: { legs: LEGS_A, bob: -1, lean: 1, weapon: "idle" },
  attack0: { legs: LEGS_A, bob: 0, lean: -1, weapon: "wind" },
  attack1: { legs: LEGS_B, bob: 0, lean: 2, weapon: "strike" },
  attack2: { legs: LEGS_A, bob: 0, lean: 1, weapon: "recover" },
};

function composeFrame(rig, pose) {
  const grid = makeGrid();
  const lift = pose.bob;

  stamp(grid, pose.legs, 11, 21, "leather");
  stamp(grid, TORSO, 11 + pose.lean, 14 + lift, rig.ramp);
  stamp(grid, HEAD, 11 + pose.lean, 6 + lift, rig.ramp);
  stamp(grid, ARM, 18 + pose.lean, 15 + lift, rig.ramp);
  drawWeapon(grid, WEAPONS[rig.id], pose.weapon);

  outline(grid);
  rimLight(grid);
  return grid;
}

// ---------------------------------------------------------------------------
// Baking
// ---------------------------------------------------------------------------
function bakeFrame(scene, key, grid) {
  const size = GRID * SCALE;
  const tex = scene.textures.createCanvas(key, size, size);
  if (!tex) return;
  const ctx = tex.context;
  const off = document.createElement("canvas");
  off.width = GRID;
  off.height = GRID;
  const octx = off.getContext("2d");
  const img = octx.createImageData(GRID, GRID);
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const cell = grid[y][x];
      if (!cell) continue;
      const [r, g, b] = rampColor(cell.ramp, cell.tone);
      const i = (y * GRID + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(off, 0, 0, size, size);
  tex.refresh();
}

const RIGS = {
  warden: { id: "warden", ramp: "amber" },
  strider: { id: "strider", ramp: "teal" },
  emberwright: { id: "emberwright", ramp: "rose" },
};

const CLIPS = {
  idle: { poses: ["idle0", "idle1"], frameRate: 2.4, repeat: -1 },
  walk: { poses: ["walk0", "walk1", "walk2", "walk3"], frameRate: 9, repeat: -1 },
  attack: { poses: ["attack0", "attack1", "attack2"], frameRate: 14, repeat: 0 },
};

export function buildHeroSprites(scene) {
  for (const rig of Object.values(RIGS)) {
    for (const [clip, def] of Object.entries(CLIPS)) {
      const frames = def.poses.map((poseName, i) => {
        const key = `hero-${rig.id}-${clip}-${i}`;
        if (!scene.textures.exists(key)) {
          bakeFrame(scene, key, composeFrame(rig, POSES[poseName]));
        }
        return { key };
      });
      const animKey = `hero-${rig.id}-${clip}`;
      if (!scene.anims.exists(animKey)) {
        scene.anims.create({
          key: animKey,
          frames,
          frameRate: def.frameRate,
          repeat: def.repeat,
        });
      }
    }
  }
}
