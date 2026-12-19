// Hero sprite forge.
//
// Characters are authored the way pixel art is actually made: part maps of
// tone indices over a 5-tone material ramp, stamped onto a small grid,
// shaded, outlined once on the silhouette, rim-lit from the torch side, then
// baked into Phaser textures. Animation frames are generated from the same
// parts (stance, bob, weapon pose) so every class stays coherent.

const GRID = 32;
const SCALE = 2; // 32px art grid -> 64px texture

// 5 tones per material: [outline, shadow, mid, light, highlight]
const RAMPS = {
  amber: ["#1a0f04", "#7c3d0a", "#d97706", "#fbbf24", "#fff3c4"],
  teal: ["#04140f", "#0f5c4e", "#14b8a6", "#5eead4", "#d9fff7"],
  rose: ["#1a0410", "#7a1d45", "#db2777", "#f472b6", "#ffe0ee"],
  steel: ["#060a12", "#334155", "#64748b", "#cbd5e1", "#ffffff"],
  leather: ["#0b0704", "#3f2a14", "#7c4a1e", "#b97a3c", "#f0c48a"],
  ember: ["#1a0600", "#7c2d12", "#ea580c", "#fdba74", "#fff7ed"],
  bone: ["#0c0a06", "#5c5340", "#a8a090", "#e2ddd0", "#fffdf5"],
  violet: ["#0d0618", "#3b1d63", "#7c3aed", "#a78bfa", "#e9d5ff"],
  emerald: ["#03150f", "#065f46", "#059669", "#34d399", "#d1fae5"],
  orange: ["#1a0800", "#7c2d12", "#ea580c", "#fb923c", "#ffedd5"],
  crimson: ["#180205", "#7f1d1d", "#dc2626", "#f87171", "#fee2e2"],
  slate: ["#050810", "#1e293b", "#475569", "#94a3b8", "#e2e8f0"],
  cyan: ["#031018", "#155e75", "#0891b2", "#22d3ee", "#cffafe"],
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
  "..111..",
  ".12221.",
  "1223221",
  "1240421",
  "1230321",
  "1223221",
  ".12221.",
  "..111..",
];

const TORSO = [
  ".1333331.",
  "134333431",
  "133333331",
  "133333331",
  "132222331",
  "133333331",
  "122333221",
  "122222221",
];

const LEGS_A = [
  ".12.21.",
  ".12.21.",
  ".12.21.",
  ".11.11.",
];

const LEGS_B = [
  "..1221.",
  "..1221.",
  "..1221.",
  "..1111.",
];

const ARM = ["13", "13", "13", "13", "11"];

// ---------------------------------------------------------------------------
// Grid helpers
// ---------------------------------------------------------------------------
function makeGrid(size = GRID) {
  return Array.from({ length: size }, () => Array(size).fill(null));
}

function stamp(grid, rows, x, y, ramp) {
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < rows[r].length; c++) {
      const ch = rows[r][c];
      if (ch === ".") continue;
      const gx = Math.round(x + c);
      const gy = Math.round(y + r);
      if (gx < 0 || gy < 0 || gx >= grid.length || gy >= grid.length) continue;
      grid[gy][gx] = { ramp, tone: Number(ch) };
    }
  }
}

function plot(grid, x, y, ramp, tone) {
  const gx = Math.round(x);
  const gy = Math.round(y);
  if (gx < 0 || gy < 0 || gx >= grid.length || gy >= grid.length) return;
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
  const n = grid.length;
  const add = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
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
  const n = grid.length;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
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
    hand: [19, 18],
    tips: { idle: [21, 7], wind: [12, 10], strike: [30, 21], recover: [26, 14] },
  },
  strider: {
    kind: "bow",
    hand: [18, 17],
    tips: { idle: [23, 17], wind: [15, 17], strike: [24, 17], recover: [21, 17] },
  },
  emberwright: {
    kind: "staff",
    hand: [19, 18],
    tips: { idle: [22, 7], wind: [14, 9], strike: [28, 14], recover: [25, 10] },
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
  const lx = pose.lean;

  stamp(grid, pose.legs, 12, 22, "leather");
  stamp(grid, TORSO, 11 + lx, 13 + lift, rig.ramp);
  stamp(grid, HEAD, 12 + lx, 5 + lift, rig.ramp);
  stamp(grid, ARM, 18 + lx, 14 + lift, rig.ramp);

  // Class accessories: a different material at the shoulders keeps the
  // silhouettes distinct even in one colour.
  if (rig.id === "warden") {
    stamp(grid, ["13", "11"], 10 + lx, 14 + lift, "steel");
    stamp(grid, ["31", "11"], 19 + lx, 14 + lift, "steel");
  } else if (rig.id === "strider") {
    line(grid, 10 + lx, 13 + lift, 5 + lx, 16 + lift, "teal", 3, 2);
    line(grid, 5 + lx, 16 + lift, 3 + lx, 15 + lift, "teal", 2, 1);
  } else {
    plot(grid, 9 + lx, 15 + lift, "ember", 4);
    plot(grid, 10 + lx, 17 + lift, "ember", 2);
  }

  // Belt buckle.
  plot(grid, 15 + lx, 17 + lift, "bone", 4);

  drawWeapon(grid, WEAPONS[rig.id], pose.weapon);

  outline(grid);
  rimLight(grid);
  return grid;
}

// ---------------------------------------------------------------------------
// Baking
// ---------------------------------------------------------------------------
function bakeFrame(scene, key, grid, scale = SCALE) {
  const n = grid.length;
  const size = n * scale;
  const tex = scene.textures.createCanvas(key, size, size);
  if (!tex) return;
  const ctx = tex.context;
  const off = document.createElement("canvas");
  off.width = n;
  off.height = n;
  const octx = off.getContext("2d");
  const img = octx.createImageData(n, n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const cell = grid[y][x];
      if (!cell) continue;
      const [r, g, b] = rampColor(cell.ramp, cell.tone);
      const i = (y * n + x) * 4;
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
  idle: { poses: ["idle0", "idle1"], frameRate: 2.8, repeat: -1 },
  walk: { poses: ["walk0", "walk1", "walk2", "walk3"], frameRate: 11, repeat: -1 },
  attack: { poses: ["attack0", "attack1", "attack2"], frameRate: 15, repeat: 0 },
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

// ---------------------------------------------------------------------------
// Monsters: one kit, per-type silhouettes. Overrides the hand-drawn enemy
// textures from art.js under the same texture keys, so enemy data never has
// to change.
// ---------------------------------------------------------------------------
const MONSTERS = {
  crawler: { ramp: "violet", body: "blob", rx: 9, ry: 8, spikes: 7, eyes: 2, legs: 4, legLen: 4 },
  spitter: { ramp: "emerald", body: "blob", rx: 10, ry: 9, eyes: 1, tentacles: 3 },
  bomber: { ramp: "orange", body: "blob", rx: 9, ry: 9, eyes: 2, fuse: true, cracks: true },
  brute: { ramp: "crimson", body: "hex", r: 12, eyes: 2, horns: 2, legs: 2, legLen: 3 },
  shade: { ramp: "slate", body: "wisp", rx: 8, ry: 8, eyes: 2 },
  charger: { ramp: "crimson", body: "blob", rx: 10, ry: 7, eyes: 2, horns: 2, legs: 4, legLen: 4 },
  wisp: { ramp: "cyan", body: "orb", r: 7, eyes: 1, orbit: 3 },
  splitter: { ramp: "violet", body: "blob", rx: 10, ry: 9, spikes: 4, eyes: 3, legs: 4, legLen: 3 },
  splitling: { ramp: "violet", body: "blob", rx: 6, ry: 6, spikes: 3, eyes: 1, legs: 2, legLen: 3, small: true },
};

function fillEllipse(grid, cx, cy, rx, ry, ramp, toneFn) {
  for (let y = -ry; y <= ry; y++) {
    for (let x = -rx; x <= rx; x++) {
      if ((x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1.02) {
        plot(grid, cx + x, cy + y, ramp, toneFn(cx + x, cy + y));
      }
    }
  }
}

function fillPolygon(grid, points, ramp, toneFn) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const minX = Math.floor(Math.min(...xs));
  const maxX = Math.ceil(Math.max(...xs));
  const minY = Math.floor(Math.min(...ys));
  const maxY = Math.ceil(Math.max(...ys));
  const inside = (x, y) => {
    let hit = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [xi, yi] = points[i];
      const [xj, yj] = points[j];
      if (
        yi > y !== yj > y &&
        x < ((xj - xi) * (y - yi)) / (yj - yi) + xi
      ) {
        hit = !hit;
      }
    }
    return hit;
  };
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (inside(x + 0.5, y + 0.5)) plot(grid, x, y, ramp, toneFn(x, y));
    }
  }
}

function drawMonster(grid, cfg, frame = 0) {
  const cx = 16;
  const bob = frame ? 1 : 0;
  const cy = (cfg.small ? 19 : 17) + bob;
  const ramp = cfg.ramp;
  const rx = (cfg.rx ?? 9) + (frame ? 1 : 0);
  const ry = (cfg.ry ?? 8) - (frame ? 1 : 0);

  const shade = (x, y) => {
    let t = 2;
    if (y > cy + 3) t = 1;
    else if (y < cy - 4) t = 3;
    if (y < cy - 6 && x < cx) t = 4;
    return t;
  };

  if (cfg.body === "hex") {
    const r = cfg.r ?? 11;
    const pts = [];
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + (i / 6) * Math.PI * 2;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    fillPolygon(grid, pts, ramp, shade);
  } else if (cfg.body === "orb") {
    const r = cfg.r ?? 7;
    circle(grid, cx, cy, r, ramp, 3);
    circle(grid, cx - 1, cy - 1, Math.max(1, r - 3), ramp, 4);
  } else {
    fillEllipse(grid, cx, cy, rx, ry, ramp, shade);
    if (cfg.body === "wisp") {
      for (let i = 0; i < 6; i++) {
        line(
          grid,
          cx - 2 + i,
          cy + ry - 2 + i,
          cx - 4 + i,
          cy + ry + 2 + i,
          ramp,
          Math.max(0, 2 - Math.floor(i / 3)),
          1,
        );
      }
    }
  }

  if (cfg.spikes) {
    const r = Math.max(cfg.rx ?? 9, cfg.ry ?? 8) - 1;
    for (let i = 0; i < cfg.spikes; i++) {
      const a = (i / cfg.spikes) * Math.PI * 2 + 0.3;
      line(
        grid,
        cx + Math.cos(a) * (r - 1),
        cy + Math.sin(a) * (r - 1),
        cx + Math.cos(a) * (r + 4),
        cy + Math.sin(a) * (r + 4),
        ramp,
        2,
        1,
      );
      plot(grid, cx + Math.cos(a) * (r + 4), cy + Math.sin(a) * (r + 4), ramp, 3);
    }
  }

  for (let i = 0; i < (cfg.horns ?? 0); i++) {
    const side = i % 2 === 0 ? -1 : 1;
    line(grid, cx + side * 4, cy - 6, cx + side * 8, cy - 13, "bone", 3, 1);
    plot(grid, cx + side * 8, cy - 13, "bone", 4);
  }

  if (cfg.legs) {
    for (let i = 0; i < cfg.legs; i++) {
      const x = cx - cfg.legs + 1 + i * 2 + (frame && i % 2 ? 1 : 0);
      const dir = (i % 2 ? 1 : -1) * (frame ? -1 : 1);
      line(
        grid,
        x,
        cy + (ry ?? 8) - 2,
        x + dir,
        cy + (ry ?? 8) + (cfg.legLen ?? 4),
        ramp,
        1,
        1,
      );
    }
  }

  if (cfg.tentacles) {
    for (let i = 0; i < cfg.tentacles; i++) {
      const x0 = cx - 5 + i * 5;
      line(grid, x0, cy + 7, x0 - 1, cy + 11, ramp, 2, 1);
      line(grid, x0 - 1, cy + 11, x0 + 1, cy + 15, ramp, 1, 1);
    }
  }

  const eyeY = cy - 2;
  if (cfg.eyes === 1) {
    circle(grid, cx, eyeY, 3, "bone", 4);
    plot(grid, cx, eyeY, "slate", 0);
    plot(grid, cx, eyeY + 1, "slate", 0);
    plot(grid, cx + 1, eyeY, "slate", 0);
  } else if (cfg.eyes >= 2) {
    const spread = cfg.eyes > 2 ? 4 : 3;
    const spots =
      cfg.eyes > 2
        ? [[-spread, 0], [spread, 0], [0, -3]]
        : [[-spread, 0], [spread, 0]];
    for (const [dx, dy] of spots) {
      plot(grid, cx + dx, eyeY + dy, "bone", 4);
      plot(grid, cx + dx + 1, eyeY + dy, "bone", 4);
      plot(grid, cx + dx, eyeY + dy + 1, "bone", 3);
      plot(grid, cx + dx + 1, eyeY + dy + 1, "slate", 0);
    }
  }

  if (cfg.fuse) {
    line(grid, cx + 3, cy - 8, cx + 6, cy - 12, "leather", 2, 1);
    circle(grid, cx + 6, cy - 13, 1, "ember", 4);
    plot(grid, cx + 6, cy - 14, "ember", 3);
  }
  if (cfg.cracks) {
    line(grid, cx - 4, cy - 2, cx - 1, cy + 2, "orange", 0, 1);
    line(grid, cx - 1, cy + 2, cx - 3, cy + 5, "orange", 0, 1);
    line(grid, cx + 3, cy - 1, cx + 5, cy + 3, "orange", 0, 1);
  }

  if (cfg.orbit) {
    for (let i = 0; i < cfg.orbit; i++) {
      const a = (i / cfg.orbit) * Math.PI * 2;
      plot(grid, cx + Math.cos(a) * 10, cy + Math.sin(a) * 7, ramp, 4);
      plot(grid, cx + Math.cos(a) * 9, cy + Math.sin(a) * 6, ramp, 2);
    }
  }
}

export function buildEnemySprites(scene) {
  for (const [key, cfg] of Object.entries(MONSTERS)) {
    const frames = [0, 1].map((frame) => {
      const grid = makeGrid();
      drawMonster(grid, cfg, frame);
      outline(grid);
      rimLight(grid);
      const frameKey = `${key}-${frame}`;
      if (scene.textures.exists(frameKey)) scene.textures.remove(frameKey);
      bakeFrame(scene, frameKey, grid, 2);
      return { key: frameKey };
    });

    // Keep the base key for anything that references the texture directly.
    if (scene.textures.exists(key)) scene.textures.remove(key);
    bakeFrame(scene, key, composeMonsterGrid(cfg, 0), 2);

    const animKey = `mon-${key}`;
    if (!scene.anims.exists(animKey)) {
      scene.anims.create({
        key: animKey,
        frames,
        frameRate: 2.6,
        repeat: -1,
      });
    }
  }
}

function composeMonsterGrid(cfg, frame) {
  const grid = makeGrid();
  drawMonster(grid, cfg, frame);
  outline(grid);
  rimLight(grid);
  return grid;
}

// ---------------------------------------------------------------------------
// Bosses: bespoke 48-grid compositions, baked at the same 96px as before.
// ---------------------------------------------------------------------------
function drawSentinel(grid) {
  const cx = 24;
  const cy = 25;
  fillPolygon(
    grid,
    [[cx - 11, cy + 2], [cx + 11, cy + 2], [cx + 7, cy + 19], [cx, cy + 22], [cx - 7, cy + 19]],
    "violet",
    (x, y) => (y > cy + 12 ? 1 : y > cy + 6 ? 2 : 3),
  );
  for (let i = -2; i <= 2; i++) line(grid, cx + i * 4, cy + 18, cx + i * 5, cy + 23, "violet", 1, 1);
  fillPolygon(grid, [[cx - 20, cy - 6], [cx - 10, cy - 10], [cx - 6, cy + 2], [cx - 16, cy + 4]], "violet", () => 3);
  fillPolygon(grid, [[cx + 20, cy - 6], [cx + 10, cy - 10], [cx + 6, cy + 2], [cx + 16, cy + 4]], "violet", () => 3);
  fillPolygon(
    grid,
    [[cx, cy - 18], [cx + 12, cy - 10], [cx + 10, cy + 2], [cx, cy + 8], [cx - 10, cy + 2], [cx - 12, cy - 10]],
    "violet",
    (x, y) => (y < cy - 10 ? 4 : y < cy - 2 ? 3 : 2),
  );
  for (let i = -2; i <= 2; i++) {
    line(grid, cx + i * 5, cy - 16, cx + i * 7, cy - 26, "bone", 3, 1);
    plot(grid, cx + i * 7, cy - 26, "bone", 4);
  }
  circle(grid, cx, cy - 6, 8, "slate", 0);
  circle(grid, cx, cy - 6, 7, "violet", 1);
  circle(grid, cx - 4, cy - 7, 2, "rose", 4);
  circle(grid, cx + 4, cy - 7, 2, "rose", 4);
  plot(grid, cx - 4, cy - 7, "bone", 4);
  plot(grid, cx + 4, cy - 7, "bone", 4);
  line(grid, cx - 3, cy + 1, cx + 3, cy + 1, "rose", 3, 1);
  circle(grid, cx, cy + 8, 3, "rose", 3);
  circle(grid, cx, cy + 8, 1, "rose", 4);
}

function drawColossus(grid) {
  const cx = 24;
  const cy = 27;
  fillPolygon(grid, [[cx - 14, cy + 2], [cx - 4, cy + 2], [cx - 6, cy + 16], [cx - 13, cy + 16]], "ember", () => 2);
  fillPolygon(grid, [[cx + 14, cy + 2], [cx + 4, cy + 2], [cx + 6, cy + 16], [cx + 13, cy + 16]], "ember", () => 2);
  fillEllipse(grid, cx, cy - 2, 16, 14, "ember", (x, y) =>
    y < cy - 10 ? 4 : y < cy - 4 ? 3 : y < cy + 5 ? 2 : 1,
  );
  line(grid, cx - 15, cy - 8, cx - 21, cy + 6, "ember", 2, 3);
  line(grid, cx + 15, cy - 8, cx + 21, cy + 6, "ember", 2, 3);
  circle(grid, cx - 21, cy + 7, 3, "ember", 3);
  circle(grid, cx + 21, cy + 7, 3, "ember", 3);
  line(grid, cx - 8, cy - 14, cx - 14, cy - 22, "bone", 3, 2);
  line(grid, cx + 8, cy - 14, cx + 14, cy - 22, "bone", 3, 2);
  plot(grid, cx - 14, cy - 22, "bone", 4);
  plot(grid, cx + 14, cy - 22, "bone", 4);
  circle(grid, cx - 5, cy - 8, 2, "amber", 4);
  circle(grid, cx + 5, cy - 8, 2, "amber", 4);
  plot(grid, cx - 5, cy - 8, "bone", 4);
  plot(grid, cx + 5, cy - 8, "bone", 4);
  line(grid, cx - 3, cy - 2, cx + 2, cy + 3, "amber", 4, 1);
  line(grid, cx + 2, cy + 3, cx - 1, cy + 8, "amber", 4, 1);
  line(grid, cx + 6, cy - 1, cx + 9, cy + 4, "amber", 3, 1);
  circle(grid, cx, cy + 1, 4, "ember", 4);
  circle(grid, cx, cy + 1, 2, "amber", 4);
}

function drawChoir(grid) {
  const cx = 24;
  const cy = 24;
  fillPolygon(
    grid,
    [[cx - 8, cy - 6], [cx + 8, cy - 6], [cx + 14, cy + 20], [cx, cy + 23], [cx - 14, cy + 20]],
    "rose",
    (x, y) => (y > cy + 10 ? 1 : y > cy + 2 ? 2 : 3),
  );
  for (let i = -2; i <= 2; i++) line(grid, cx + i * 4, cy + 2, cx + i * 5, cy + 20, "rose", 1, 1);
  line(grid, cx - 14, cy + 18, cx - 18, cy + 23, "rose", 2, 1);
  line(grid, cx + 14, cy + 18, cx + 18, cy + 23, "rose", 2, 1);
  fillEllipse(grid, cx, cy - 4, 11, 7, "rose", (x, y) => (y < cy - 7 ? 4 : 3));
  fillEllipse(grid, cx, cy - 12, 8, 8, "rose", (x, y) =>
    y < cy - 15 ? 4 : y < cy - 10 ? 3 : 2,
  );
  circle(grid, cx, cy - 11, 5, "slate", 0);
  circle(grid, cx - 3, cy - 12, 1, "cyan", 4);
  circle(grid, cx + 3, cy - 12, 1, "cyan", 4);
  circle(grid, cx, cy - 9, 1, "cyan", 4);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    plot(grid, cx + Math.cos(a) * 11, cy - 20 + Math.sin(a) * 3, "cyan", 3);
  }
  circle(grid, cx - 13, cy - 2, 2, "bone", 3);
  circle(grid, cx + 13, cy - 2, 2, "bone", 3);
}

const BOSSES = {
  sentinel: drawSentinel,
  colossus: drawColossus,
  choir: drawChoir,
};

export function buildBossSprites(scene) {
  for (const [key, draw] of Object.entries(BOSSES)) {
    const grid = makeGrid(48);
    draw(grid);
    outline(grid);
    rimLight(grid);
    if (scene.textures.exists(key)) scene.textures.remove(key);
    bakeFrame(scene, key, grid, 2);
  }
}
