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

// Warm rim on the silhouette edge that faces the light (upper right) and a
// cool occlusion on the far edge. Runs after outline(), so an outline cell
// counts as empty air: the silhouette is what the eye sees, not the ink.
function rimLight(grid) {
  const n = grid.length;
  const solid = (x, y) => {
    const cell = grid[y]?.[x];
    return !!cell && !cell.isOutline;
  };
  const rims = [];
  const shades = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const cell = grid[y][x];
      if (!cell || cell.isOutline) continue;
      const openUp = !solid(x, y - 1);
      const openRight = !solid(x + 1, y);
      const openDown = !solid(x, y + 1);
      const openLeft = !solid(x - 1, y);
      if (openUp) rims.push([cell, 4]);
      else if (openRight) rims.push([cell, 3]);
      else if (openDown || openLeft) shades.push(cell);
    }
  }
  for (const [cell, tone] of rims) cell.tone = Math.max(cell.tone, tone);
  for (const cell of shades) cell.tone = Math.max(1, cell.tone - 1);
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

function drawWeapon(grid, weapon, pose, scale = 1, glint = 0) {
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
    // Glint: a spark travelling up the blade, flaring wider on the strike.
    const k = glint === 0 ? 0.3 : glint === 1 ? 0.62 : 0.85;
    const gx = hx + (ex - hx) * k;
    const gy = hy + (ey - hy) * k;
    plot(grid, gx, gy, "steel", 4);
    if (glint >= 1) {
      plot(grid, gx + px, gy + py, "steel", 4);
      plot(grid, gx - px, gy - py, "steel", 3);
    }
    if (glint >= 2) {
      plot(grid, gx + px * 2, gy + py * 2, "steel", 3);
      plot(grid, gx - px * 2, gy - py * 2, "steel", 3);
    }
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
    if (glint) {
      plot(grid, ex, ey, "steel", 4);
      plot(grid, ex + 1, ey - 1, "steel", 3);
    }
  } else {
    line(grid, hx, hy, ex, ey, "leather", 3, 1);
    line(grid, hx + 0.5, hy, ex + 0.5, ey, "leather", 2, 1);
    circle(grid, ex, ey, 2, "ember", 3);
    circle(grid, ex, ey, 1, "ember", 4);
    plot(grid, ex, ey - 3, "ember", 2);
    plot(grid, ex + 3, ey, "ember", 2);
    plot(grid, ex, ey + 3, "ember", 2);
    if (glint) {
      circle(grid, ex, ey, 1, "ember", 4);
      plot(grid, ex + 2, ey - 2, "ember", 4);
      if (glint >= 2) plot(grid, ex - 2, ey - 2, "ember", 3);
    }
  }
}

// ---------------------------------------------------------------------------
// Frame construction
// ---------------------------------------------------------------------------

// A cape/robe stamped row by row so its hem drifts with the sway pose while
// the shoulders stay put.
function stampDrift(grid, rows, x, y, ramp, drift = 0) {
  for (let r = 0; r < rows.length; r++) {
    const off = Math.round((drift * r) / Math.max(1, rows.length - 1));
    stamp(grid, [rows[r]], x + off, y + r, ramp);
  }
}

const WARDEN_CAPE = [
  "..1222221..",
  ".122332221.",
  "1223322221.",
  "1223322221.",
  "1222222221.",
  "1212222212.",
  "1211221121.",
  ".11.11.11..",
];

const EMBER_ROBE = [
  "122222221",
  "122322221",
  "122222221",
  "121212121",
  ".1.1.1.1.",
];

// Class-defining gear. At 1x the silhouette has to say who the hero is before
// the colour does, so each class gets one big readable shape: the warden a
// kite shield and a crest, the strider a hood and a quiver, the emberwright a
// wide-brim hat.
const WARDEN_SHIELD = [
  ".122221.",
  "12333321",
  "12344321",
  "12333321",
  "12222221",
  ".122221.",
  "..121...",
  "...1....",
];

const WARDEN_CREST = [
  "..1..",
  ".131.",
  "13331",
  "1331.",
  ".11..",
];

const EMBER_HAT = [
  "....1....",
  "...131...",
  "..13331..",
  ".1333331.",
  "133333331",
  "111111111",
];

function stampClassGear(grid, rig, lx, lift) {
  if (rig.id === "warden") {
    stamp(grid, WARDEN_CREST, 13 + lx, 1 + lift, "amber");
    stamp(grid, WARDEN_SHIELD, 3 + lx, 15 + lift, "steel");
    plot(grid, 7 + lx, 18 + lift, "amber", 4);
    plot(grid, 6 + lx, 18 + lift, "amber", 3);
    plot(grid, 8 + lx, 18 + lift, "amber", 3);
  } else if (rig.id === "strider") {
    // Hood pulled low, a quiver over one shoulder.
    line(grid, 11 + lx, 9 + lift, 12 + lx, 4 + lift, "teal", 2, 1);
    line(grid, 12 + lx, 4 + lift, 16 + lx, 3 + lift, "teal", 2, 1);
    line(grid, 16 + lx, 3 + lift, 19 + lx, 6 + lift, "teal", 2, 1);
    line(grid, 19 + lx, 6 + lift, 18 + lx, 10 + lift, "teal", 1, 1);
    stamp(grid, ["12", "12", "12", "11"], 7 + lx, 13 + lift, "leather");
    plot(grid, 7 + lx, 12 + lift, "bone", 4);
    plot(grid, 8 + lx, 12 + lift, "bone", 3);
  } else {
    stamp(grid, EMBER_HAT, 11 + lx, 0 + lift, "rose");
    // Stray cinders orbiting the staff hand.
    plot(grid, 7 + lx, 13 + lift, "ember", 3);
    plot(grid, 24 + lx, 9 + lift, "ember", 2);
    plot(grid, 5 + lx, 21 + lift, "ember", 2);
    plot(grid, 24 + lx, 20 + lift, "ember", 3);
  }
}

function stampCloak(grid, rig, lx, lift, sway) {
  if (rig.id === "warden") {
    stampDrift(grid, WARDEN_CAPE, 9 + lx, 14 + lift, "amber", sway);
  } else if (rig.id === "strider") {
    // A scarf tail whipping behind the shoulder.
    const sx = 10 + lx;
    const sy = 14 + lift;
    line(grid, sx, sy, sx - 4, sy + 2 + sway, "teal", 2, 1);
    line(grid, sx - 4, sy + 2 + sway, sx - 7, sy - 1 + sway, "teal", 2, 1);
    plot(grid, sx - 8, sy - 2 + sway, "teal", 3);
  } else {
    stampDrift(grid, EMBER_ROBE, 11 + lx, 19 + lift, "rose", sway);
  }
}

const POSES = {
  idle0: { legs: LEGS_A, bob: 0, lean: 0, weapon: "idle", sway: 0, glint: 0 },
  idle1: { legs: LEGS_A, bob: -1, lean: 0, weapon: "idle", sway: -1, glint: 1 },
  idle2: { legs: LEGS_A, bob: 0, lean: 0, weapon: "idle", sway: 1, glint: 0 },
  idle3: { legs: LEGS_A, bob: -1, lean: 0, weapon: "idle", sway: 0, glint: 1, blink: true },
  idle4: { legs: LEGS_A, bob: 0, lean: 0, weapon: "idle", sway: 1, glint: 0 },
  idle5: { legs: LEGS_A, bob: -1, lean: 0, weapon: "idle", sway: -1, glint: 1 },
  walk0: { legs: LEGS_A, bob: 0, lean: 1, weapon: "idle", sway: -1, glint: 0 },
  walk1: { legs: LEGS_B, bob: -1, lean: 1, weapon: "idle", sway: 1, glint: 1 },
  walk2: { legs: LEGS_B, bob: 0, lean: 1, weapon: "idle", sway: -1, glint: 0 },
  walk3: { legs: LEGS_A, bob: -1, lean: 1, weapon: "idle", sway: 1, glint: 1 },
  attack0: { legs: LEGS_A, bob: 0, lean: -1, weapon: "wind", sway: 1, glint: 0 },
  attack1: { legs: LEGS_B, bob: 0, lean: 2, weapon: "strike", sway: -1, glint: 2 },
  attack2: { legs: LEGS_A, bob: 0, lean: 1, weapon: "recover", sway: 0, glint: 1 },
};

function composeFrame(rig, pose) {
  const grid = makeGrid();
  const lift = pose.bob;
  const lx = pose.lean;

  stampCloak(grid, rig, lx, lift, pose.sway ?? 0);
  stamp(grid, pose.legs, 12, 22, "leather");
  stamp(grid, TORSO, 11 + lx, 13 + lift, rig.ramp);
  stamp(grid, HEAD, 12 + lx, 5 + lift, rig.ramp);

  // Blink: the idle's third frame drops the eyes to a shadowed lid.
  if (pose.blink) {
    plot(grid, 14 + lx, 8 + lift, rig.ramp, 1);
    plot(grid, 16 + lx, 8 + lift, rig.ramp, 1);
  }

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

  stampClassGear(grid, rig, lx, lift);

  drawWeapon(grid, WEAPONS[rig.id], pose.weapon, 1, pose.glint ?? 0);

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

// A bright, one-cell dilated silhouette baked next to every enemy frame. The
// high-contrast accessibility option draws this behind the sprite, so the
// outline follows the actual animation frame instead of a generic ring.
function bakeHcOutline(scene, key, grid, scale = SCALE) {
  const hcKey = `hc-${key}`;
  if (scene.textures.exists(hcKey)) scene.textures.remove(hcKey);
  const n = grid.length;
  const out = makeGrid(n);
  const solid = (x, y) =>
    x >= 0 && y >= 0 && x < n && y < n && !!grid[y][x];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let near = solid(x, y);
      for (let oy = -1; oy <= 1 && !near; oy++) {
        for (let ox = -1; ox <= 1 && !near; ox++) {
          // Orthogonal only: a tight, readable rim instead of a fat halo.
          if (Math.abs(ox) + Math.abs(oy) === 1) near = solid(x + ox, y + oy);
        }
      }
      if (near) out[y][x] = { ramp: "bone", tone: 4 };
    }
  }
  bakeFrame(scene, hcKey, out, scale);
}

const RIGS = {
  warden: { id: "warden", ramp: "amber" },
  strider: { id: "strider", ramp: "teal" },
  emberwright: { id: "emberwright", ramp: "rose" },
};

const CLIPS = {
  idle: {
    poses: ["idle0", "idle1", "idle2", "idle3", "idle4", "idle5"],
    frameRate: 2.4,
    repeat: -1,
  },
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
// Monsters: silhouette first. Each type speaks its own limb language - jointed
// spider legs, hunched plate armor, floating tendrils, lanky charge legs - so
// the cast reads apart at a glance even in a single colour.
// ---------------------------------------------------------------------------
const MONSTERS = {
  crawler: { ramp: "violet", kind: "crawler" },
  spitter: { ramp: "emerald", kind: "spitter" },
  bomber: { ramp: "orange", kind: "bomber" },
  brute: { ramp: "crimson", kind: "brute" },
  shade: { ramp: "slate", kind: "shade" },
  charger: { ramp: "crimson", kind: "charger" },
  wisp: { ramp: "cyan", kind: "wisp" },
  splitter: { ramp: "violet", kind: "splitter" },
  splitling: { ramp: "violet", kind: "splitling" },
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

// Vertical light on a rounded body: bright crown, mid flank, shadowed belly.
function litBody(cx, cy, top = 4, mid = 3) {
  return (x, y) => {
    if (y < cy - top) return 4;
    if (y < cy - 1) return mid;
    if (y < cy + 3) return 2;
    return 1;
  };
}

// A bent limb through joint points: mid-tone bone, bright joints, dark foot.
function jointedLimb(grid, pts, ramp, tone = 2) {
  for (let i = 0; i < pts.length - 1; i++) {
    line(grid, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], ramp, tone, 1);
  }
  for (let i = 1; i < pts.length - 1; i++) {
    plot(grid, pts[i][0], pts[i][1], ramp, 3);
  }
  const tip = pts[pts.length - 1];
  plot(grid, tip[0], tip[1], ramp, 1);
}

// Symmetric pair of 2x2 eyes.
function twoEyes(grid, cx, cy, spread, pupil = "slate") {
  for (const dx of [-spread - 1, spread]) {
    plot(grid, cx + dx, cy, "bone", 4);
    plot(grid, cx + dx + 1, cy, "bone", 4);
    plot(grid, cx + dx, cy + 1, "bone", 3);
    plot(grid, cx + dx + 1, cy + 1, pupil, 0);
  }
}

// Crawler: low and wide, carried by eight jointed spider legs. The legs are
// the silhouette; the body is only the hub.
function drawCrawler(grid, cfg, frame) {
  const R = cfg.ramp;
  const cx = 16;
  const cy = 17 + (frame ? 1 : 0);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const step = frame && i % 2 ? 1 : 0;
      jointedLimb(
        grid,
        [
          [cx + side * (2 + i * 0.4), cy - 2 + i * 1.2],
          [cx + side * (7 + i * 1.1), cy - 8 + i * 3 + step],
          [cx + side * (9.5 + i * 1.4), cy + 3 + i * 1.9 - step],
        ],
        R,
        2,
      );
    }
  }
  // Abdomen behind, thorax forward.
  fillEllipse(grid, cx, cy + 3, 5.6, 4.8, R, litBody(cx, cy + 3, 5, 3));
  fillEllipse(grid, cx, cy - 3, 4.4, 3.6, R, litBody(cx, cy - 3, 4, 3));
  // Mandibles.
  line(grid, cx - 2, cy, cx - 3, cy + 4, "bone", 3, 1);
  line(grid, cx + 2, cy, cx + 3, cy + 4, "bone", 3, 1);
  // Eye cluster: two big, two small.
  twoEyes(grid, cx, cy - 4, 2);
  plot(grid, cx - 4, cy - 6, "bone", 3);
  plot(grid, cx + 4, cy - 6, "bone", 3);
}

// Brute: hunched plate armor. Wide shoulders, a head sunk between them, long
// arms ending in fists, squat legs.
function drawBrute(grid, cfg, frame) {
  const R = cfg.ramp;
  const cx = 16;
  const cy = 18 + (frame ? 1 : 0);
  // Squat legs.
  fillEllipse(grid, cx - 5, cy + 11, 3.6, 2.8, R, () => 1);
  fillEllipse(grid, cx + 5, cy + 11, 3.6, 2.8, R, () => 1);
  plot(grid, cx - 6, cy + 12, R, 2);
  plot(grid, cx + 6, cy + 12, R, 2);
  // Long arms ending in heavy fists, behind the torso.
  for (const side of [-1, 1]) {
    jointedLimb(
      grid,
      [
        [cx + side * 7, cy - 6],
        [cx + side * 12, cy + 1],
        [cx + side * 11, cy + 8],
      ],
      R,
      2,
    );
    fillEllipse(grid, cx + side * 11, cy + 10, 3.4, 3, R, (x, y) =>
      y < cy + 10 ? 3 : 1,
    );
    plot(grid, cx + side * 12, cy + 9, R, 4);
  }
  // Hunched torso: wide shoulders, pinched waist.
  fillPolygon(
    grid,
    [
      [cx - 9, cy - 7],
      [cx + 9, cy - 7],
      [cx + 8, cy + 1],
      [cx + 5, cy + 8],
      [cx - 5, cy + 8],
      [cx - 8, cy + 1],
    ],
    R,
    litBody(cx, cy, 6, 3),
  );
  // Plate bands and rivets.
  for (let i = 0; i < 3; i++) {
    line(grid, cx - 7 + i, cy - 4 + i * 3, cx + 7 - i, cy - 4 + i * 3, R, 4, 1);
    plot(grid, cx - 6 + i, cy - 3 + i * 3, "steel", 3);
    plot(grid, cx + 6 - i, cy - 3 + i * 3, "steel", 3);
  }
  // Pauldrons.
  fillEllipse(grid, cx - 8, cy - 6, 4, 2.8, "steel", (x, y) => (y < cy - 6 ? 3 : 2));
  fillEllipse(grid, cx + 8, cy - 6, 4, 2.8, "steel", (x, y) => (y < cy - 6 ? 3 : 2));
  // Head sunk between the shoulders, visor glowing.
  fillEllipse(grid, cx, cy - 2, 3.8, 3.2, R, (x, y) => (y < cy - 2 ? 3 : 2));
  line(grid, cx - 2, cy - 2, cx + 2, cy - 2, "amber", 4, 1);
  // Stub horns.
  line(grid, cx - 4, cy - 4, cx - 6, cy - 8, "bone", 2, 1);
  line(grid, cx + 4, cy - 4, cx + 6, cy - 8, "bone", 2, 1);
  plot(grid, cx - 6, cy - 8, "bone", 4);
  plot(grid, cx + 6, cy - 8, "bone", 4);
}

// Shade: a hooded shroud, no legs, a void where the face should be.
function drawShade(grid, cfg, frame) {
  const R = cfg.ramp;
  const cx = 16;
  const cy = 15 + (frame ? 1 : 0);
  fillPolygon(
    grid,
    [
      [cx, cy - 9],
      [cx + 6, cy - 4],
      [cx + 8, cy + 4],
      [cx + 3, cy + 2],
      [cx + 2, cy + 9],
      [cx - 1, cy + 4],
      [cx - 5, cy + 10],
      [cx - 8, cy + 3],
      [cx - 6, cy - 4],
    ],
    R,
    litBody(cx, cy, 6, 2),
  );
  // Hood opening.
  fillEllipse(grid, cx, cy - 2, 4.4, 4.6, "slate", () => 0);
  // Pale eyes in the dark.
  plot(grid, cx - 2, cy - 2, "bone", 4);
  plot(grid, cx - 2, cy - 1, "bone", 3);
  plot(grid, cx + 2, cy - 2, "bone", 4);
  plot(grid, cx + 2, cy - 1, "bone", 3);
  // Wisps of hem.
  line(grid, cx - 6, cy + 4, cx - 9, cy + 8, R, 1, 1);
  line(grid, cx + 6, cy + 4, cx + 9, cy + 7, R, 1, 1);
}

// Wisp: a hollow lantern core trailing long tendrils.
function drawWisp(grid, cfg, frame) {
  const R = cfg.ramp;
  const cx = 16;
  const cy = 12 + (frame ? 1 : 0);
  const sway = frame ? 1 : -1;
  // Thick primary tendrils trailing from the lower rim.
  for (let i = -1; i <= 1; i++) {
    let x = cx + i * 4;
    let y = cy + 5;
    for (let s = 0; s < 6; s++) {
      x += Math.sin(i * 1.4 + s * 0.8 + (frame ? 0.9 : 0)) * 1.1 + sway * 0.3;
      y += 1.8;
      const tone = Math.max(1, 3 - Math.floor(s / 2));
      plot(grid, x, y, R, tone);
      if (s < 4) plot(grid, x + (i >= 0 ? 1 : -1), y, R, Math.max(1, tone - 1));
    }
    plot(grid, x, y + 1, R, 3);
  }
  // Faint outer wisps.
  for (const side of [-1, 1]) {
    let x = cx + side * 7;
    let y = cy + 2;
    for (let s = 0; s < 4; s++) {
      x += side * 0.6 + sway * 0.3;
      y += 1.6;
      plot(grid, x, y, R, Math.max(1, 2 - Math.floor(s / 2)));
    }
  }
  // Hollow lantern core.
  circle(grid, cx, cy, 7, R, 2);
  circle(grid, cx - 0.5, cy - 1, 6, R, 3);
  circle(grid, cx, cy + 0.5, 3.2, "slate", 0);
  // A single watching eye and a faint mouth.
  circle(grid, cx, cy - 1, 1.6, "bone", 4);
  plot(grid, cx, cy - 1, "slate", 0);
  line(grid, cx - 1, cy + 2, cx + 1, cy + 2, R, 1, 1);
  // Veil flecks.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    plot(grid, cx + Math.cos(a) * 8.4, cy + Math.sin(a) * 8.4, R, 2);
  }
}

// Spitter: a rooted sac with a toothed maw and a seed pod on a stalk.
function drawSpitter(grid, cfg, frame) {
  const R = cfg.ramp;
  const cx = 16;
  const cy = 15 + (frame ? 1 : 0);
  // Root legs.
  for (let i = -1; i <= 1; i++) {
    jointedLimb(
      grid,
      [
        [cx + i * 3, cy + 6],
        [cx + i * 5, cy + 10],
        [cx + i * 7, cy + 13],
      ],
      R,
      1,
    );
  }
  // Bulbous sac.
  fillEllipse(grid, cx, cy + 2, 8, 7, R, litBody(cx, cy + 2, 6, 3));
  // Spitting maw.
  circle(grid, cx - 1, cy - 1, 3.6, "slate", 0);
  circle(grid, cx - 1, cy - 1, 2.2, R, 1);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    plot(grid, cx - 1 + Math.cos(a) * 3.4, cy - 1 + Math.sin(a) * 3.4, "bone", 4);
  }
  // Dripping glob.
  plot(grid, cx - 1, cy + 4, R, 4);
  // Stalk and seed pod.
  line(grid, cx + 3, cy - 5, cx + 4, cy - 9, R, 1, 1);
  fillEllipse(grid, cx + 5, cy - 11, 2, 3, R, (x, y) => (y < cy - 12 ? 4 : 3));
  plot(grid, cx + 5, cy - 13, "bone", 4);
  // One hooded eye above the maw.
  circle(grid, cx + 3, cy - 4, 1.4, "bone", 4);
  plot(grid, cx + 3, cy - 4, "slate", 0);
}

// Bomber: a round iron shell on stub legs, cracked and lit from inside.
function drawBomber(grid, cfg, frame) {
  const R = cfg.ramp;
  const cx = 16;
  const cy = 17 + (frame ? 1 : 0);
  // Stub legs.
  fillEllipse(grid, cx - 4, cy + 10, 3, 2.4, R, () => 1);
  fillEllipse(grid, cx + 4, cy + 10, 3, 2.4, R, () => 1);
  // Round iron shell.
  fillEllipse(grid, cx, cy, 9, 8.4, R, litBody(cx, cy, 7, 3));
  // Charred belly band.
  fillEllipse(grid, cx, cy + 5, 6.6, 3.4, "slate", () => 1);
  // Cracks leaking light.
  line(grid, cx - 4, cy - 2, cx - 1, cy + 2, "amber", 4, 1);
  line(grid, cx - 1, cy + 2, cx - 3, cy + 5, "amber", 3, 1);
  line(grid, cx + 3, cy - 1, cx + 5, cy + 3, "amber", 4, 1);
  // Worried eyes.
  twoEyes(grid, cx, cy - 3, 2, "slate");
  // Fuse.
  line(grid, cx + 3, cy - 8, cx + 6, cy - 12, "leather", 2, 1);
  circle(grid, cx + 6, cy - 13, 1.6, "ember", 4);
  plot(grid, cx + 7, cy - 14, "amber", 4);
  plot(grid, cx + 5, cy - 14, "amber", 3);
}

// Charger: lanky. Long thin legs, a lean body and a forward horn.
function drawCharger(grid, cfg, frame) {
  const R = cfg.ramp;
  const cx = 16;
  const cy = 14 + (frame ? 1 : 0);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 2; i++) {
      const step = frame && i % 2 ? 1 : 0;
      jointedLimb(
        grid,
        [
          [cx + side * (2 + i * 3), cy + 2],
          [cx + side * (6 + i * 2), cy + 7 + i * 2 + step],
          [cx + side * (7 + i * 2), cy + 12 + i * 2 - step],
        ],
        R,
        1,
      );
    }
  }
  // Lean body.
  fillEllipse(grid, cx, cy, 5.4, 4.4, R, litBody(cx, cy, 5, 3));
  // Tail.
  line(grid, cx - 5, cy, cx - 9, cy - 4, R, 1, 1);
  plot(grid, cx - 10, cy - 5, R, 2);
  // Neck and head thrust forward.
  line(grid, cx + 1, cy - 3, cx + 4, cy - 8, R, 2, 2);
  fillEllipse(grid, cx + 5, cy - 9, 3.2, 2.8, R, litBody(cx + 5, cy - 9, 4, 3));
  // Long bone horn.
  line(grid, cx + 6, cy - 10, cx + 11, cy - 13, "bone", 3, 1);
  plot(grid, cx + 11, cy - 13, "bone", 4);
  // Eyes.
  plot(grid, cx + 4, cy - 9, "bone", 4);
  plot(grid, cx + 5, cy - 9, "bone", 4);
  plot(grid, cx + 5, cy - 8, "slate", 0);
}

// Splitter: two lobes about to part, joined by a cleft, on pseudopod legs.
function drawSplitter(grid, cfg, frame) {
  const R = cfg.ramp;
  const cx = 16;
  const cy = 16 + (frame ? 1 : 0);
  // Pseudopod legs.
  for (let i = 0; i < 4; i++) {
    const side = i % 2 ? 1 : -1;
    const y = cy + 2 + Math.floor(i / 2) * 3;
    jointedLimb(
      grid,
      [
        [cx + side * 5, y],
        [cx + side * 9, y + 2],
        [cx + side * 10, y + 5],
      ],
      R,
      1,
    );
  }
  // Two lobes about to part.
  fillEllipse(grid, cx - 5, cy - 1, 6.6, 7, R, litBody(cx - 5, cy - 1, 5, 3));
  fillEllipse(grid, cx + 5, cy, 6.6, 7, R, litBody(cx + 5, cy, 5, 3));
  fillEllipse(grid, cx, cy + 6, 6, 4.4, R, litBody(cx, cy + 6, 4, 2));
  // Cleavage.
  line(grid, cx, cy - 8, cx - 1, cy - 2, "violet", 0, 1);
  line(grid, cx - 1, cy - 2, cx + 1, cy + 4, "violet", 0, 1);
  line(grid, cx + 1, cy + 4, cx, cy + 10, "violet", 0, 1);
  // Nuclei.
  circle(grid, cx - 6, cy - 2, 2, R, 4);
  circle(grid, cx + 6, cy - 1, 2, R, 4);
  plot(grid, cx - 6, cy - 2, "slate", 0);
  plot(grid, cx + 6, cy - 1, "slate", 0);
}

// Splitling: a small bud of the splitter, one nucleus and two legs.
function drawSplitling(grid, cfg, frame) {
  const R = cfg.ramp;
  const cx = 16;
  const cy = 18 + (frame ? 1 : 0);
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1;
    jointedLimb(
      grid,
      [
        [cx + side * 3, cy + 4],
        [cx + side * 6, cy + 7],
        [cx + side * 6, cy + 10],
      ],
      R,
      1,
    );
  }
  fillEllipse(grid, cx, cy, 6, 5.6, R, litBody(cx, cy, 4, 3));
  circle(grid, cx, cy - 1, 2.2, R, 4);
  plot(grid, cx, cy - 1, "slate", 0);
}

const MONSTER_SHAPES = {
  crawler: drawCrawler,
  spitter: drawSpitter,
  bomber: drawBomber,
  brute: drawBrute,
  shade: drawShade,
  charger: drawCharger,
  wisp: drawWisp,
  splitter: drawSplitter,
  splitling: drawSplitling,
};

function drawMonster(grid, cfg, frame = 0) {
  MONSTER_SHAPES[cfg.kind](grid, cfg, frame);
}

export function buildEnemySprites(scene) {
  for (const [key, cfg] of Object.entries(MONSTERS)) {
    const frames = [0, 1].map((frame) => {
      const frameKey = `${key}-${frame}`;
      if (scene.textures.exists(frameKey)) scene.textures.remove(frameKey);
      const grid = composeMonsterGrid(cfg, frame);
      bakeFrame(scene, frameKey, grid, 2);
      bakeHcOutline(scene, frameKey, grid, 2);
      return { key: frameKey };
    });

    // Keep the base key for anything that references the texture directly.
    if (scene.textures.exists(key)) scene.textures.remove(key);
    const baseGrid = composeMonsterGrid(cfg, 0);
    bakeFrame(scene, key, baseGrid, 2);
    bakeHcOutline(scene, key, baseGrid, 2);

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
  const cy = 24;

  // Phase halo: a broken rose ring and floating key-shards.
  for (let i = 0; i < 30; i++) {
    if (i % 3 === 0) continue;
    const a = (i / 30) * Math.PI * 2;
    plot(grid, cx + Math.cos(a) * 20, cy - 2 + Math.sin(a) * 19, "rose", i % 2 ? 1 : 2);
  }
  for (const [dx, dy] of [[-17, -16], [17, -14], [-19, 10], [19, 12]]) {
    line(grid, cx + dx, cy + dy, cx + dx + Math.sign(dx) * 2, cy + dy + 4, "rose", 2, 1);
    plot(grid, cx + dx, cy + dy, "rose", 4);
  }

  // Outer cloak, dark violet with a lit left edge.
  fillPolygon(
    grid,
    [
      [cx - 4, cy - 14], [cx + 5, cy - 13], [cx + 13, cy - 4],
      [cx + 11, cy + 10], [cx + 7, cy + 20], [cx + 2, cy + 16],
      [cx - 2, cy + 22], [cx - 7, cy + 17], [cx - 11, cy + 21],
      [cx - 12, cy + 8], [cx - 12, cy - 4],
    ],
    "violet",
    (x, y) => (y < cy - 8 ? 3 : y < cy + 6 ? 2 : 1),
  );

  // Shoulder mantle.
  fillPolygon(grid, [[cx - 18, cy - 8], [cx - 8, cy - 13], [cx - 3, cy - 3], [cx - 12, cy + 1]], "slate", (x, y) => (y < cy - 8 ? 3 : 2));
  fillPolygon(grid, [[cx + 18, cy - 8], [cx + 8, cy - 13], [cx + 3, cy - 3], [cx + 12, cy + 1]], "slate", (x, y) => (y < cy - 8 ? 3 : 2));
  line(grid, cx - 17, cy - 6, cx - 10, cy - 10, "violet", 4, 1);
  line(grid, cx + 17, cy - 6, cx + 10, cy - 10, "violet", 4, 1);

  // Arms and claws.
  line(grid, cx - 15, cy - 1, cx - 18, cy + 8, "violet", 2, 2);
  line(grid, cx + 15, cy - 1, cx + 18, cy + 8, "violet", 2, 2);
  for (let i = -1; i <= 1; i++) {
    line(grid, cx - 18, cy + 8, cx - 19 + i * 2, cy + 12, "bone", 3, 1);
    line(grid, cx + 18, cy + 8, cx + 19 + i * 2, cy + 12, "bone", 3, 1);
  }

  // Armored chest.
  fillPolygon(
    grid,
    [
      [cx, cy - 16], [cx + 10, cy - 8], [cx + 8, cy + 6],
      [cx, cy + 13], [cx - 8, cy + 6], [cx - 10, cy - 8],
    ],
    "violet",
    (x, y) => (y < cy - 10 ? 4 : y < cy - 2 ? 3 : 2),
  );
  // Rib plates.
  for (let i = 0; i < 3; i++) line(grid, cx - 6 + i, cy - 4 + i * 3, cx + 6 - i, cy - 4 + i * 3, "slate", 2, 1);
  // Chest sigil.
  circle(grid, cx, cy + 3, 3, "rose", 3);
  circle(grid, cx, cy + 3, 1, "rose", 4);

  // Masked head.
  fillEllipse(grid, cx, cy - 10, 6, 5, "slate", (x, y) => (y < cy - 12 ? 3 : 1));
  circle(grid, cx - 2, cy - 10, 1, "rose", 4);
  circle(grid, cx + 2, cy - 10, 1, "rose", 4);
  line(grid, cx - 2, cy - 6, cx + 2, cy - 6, "rose", 3, 1);
  // Crown of bone shards.
  for (let i = -2; i <= 2; i++) {
    line(grid, cx + i * 3, cy - 14, cx + i * 4, cy - 22 - Math.abs(i), "bone", 3, 1);
    plot(grid, cx + i * 4, cy - 22 - Math.abs(i), "bone", 4);
  }
}

function drawColossus(grid) {
  const cx = 24;
  const cy = 25;

  // Phase accent: an amber heat ring and rising cinders.
  for (let i = 0; i < 24; i++) {
    if (i % 4 === 0) continue;
    const a = (i / 24) * Math.PI * 2;
    plot(grid, cx + Math.cos(a) * 19, cy + Math.sin(a) * 17, "amber", i % 2 ? 1 : 2);
  }
  for (const [dx, dy] of [[-14, -18], [0, -20], [14, -17], [-18, -6], [18, -4]]) {
    plot(grid, cx + dx, cy + dy, "amber", 3);
    plot(grid, cx + dx + 1, cy + dy - 1, "ember", 4);
  }

  // Legs: layered stone, clawed.
  for (const side of [-1, 1]) {
    fillPolygon(
      grid,
      [
        [cx + side * 4, cy + 6], [cx + side * 12, cy + 6],
        [cx + side * 13, cy + 20], [cx + side * 5, cy + 20],
      ],
      "ember",
      (x, y) => (y > cy + 15 ? 1 : y > cy + 10 ? 2 : 3),
    );
    for (let i = -1; i <= 1; i++) {
      line(grid, cx + side * (9 + i * 3), cy + 20, cx + side * (10 + i * 3), cy + 22, "bone", 2, 1);
    }
  }

  // Torso: broad chest tapering to a molten core.
  fillEllipse(grid, cx, cy, 15, 13, "ember", (x, y) =>
    y < cy - 8 ? 4 : y < cy - 2 ? 3 : y < cy + 5 ? 2 : 1,
  );
  // Stone plates over the chest.
  fillPolygon(grid, [[cx - 12, cy - 8], [cx - 2, cy - 11], [cx + 4, cy - 3], [cx - 6, cy + 2]], "crimson", (x, y) => (y < cy - 6 ? 3 : 2));
  fillPolygon(grid, [[cx + 12, cy - 8], [cx + 2, cy - 11], [cx - 3, cy - 2], [cx + 7, cy + 3]], "crimson", (x, y) => (y < cy - 6 ? 3 : 2));
  fillPolygon(grid, [[cx - 6, cy + 3], [cx + 6, cy + 3], [cx + 4, cy + 10], [cx - 4, cy + 10]], "crimson", () => 2);

  // Molten cracks.
  line(grid, cx - 9, cy - 4, cx - 3, cy + 1, "amber", 4, 1);
  line(grid, cx - 3, cy + 1, cx - 5, cy + 7, "amber", 3, 1);
  line(grid, cx + 8, cy - 2, cx + 4, cy + 4, "amber", 4, 1);
  line(grid, cx + 2, cy - 9, cx + 5, cy - 4, "amber", 4, 1);
  // Core.
  circle(grid, cx, cy + 2, 5, "ember", 4);
  circle(grid, cx, cy + 2, 3, "amber", 4);
  circle(grid, cx, cy + 2, 1, "bone", 4);

  // Arms: massive, hanging.
  for (const side of [-1, 1]) {
    fillPolygon(
      grid,
      [
        [cx + side * 13, cy - 9], [cx + side * 19, cy - 5],
        [cx + side * 20, cy + 9], [cx + side * 15, cy + 12],
        [cx + side * 12, cy + 2],
      ],
      "ember",
      (x, y) => (y < cy ? 3 : 2),
    );
    fillEllipse(grid, cx + side * 17, cy + 13, 4, 3.4, "ember", (x, y) => (y < cy + 13 ? 3 : 1));
    line(grid, cx + side * 15, cy + 11, cx + side * 19, cy + 14, "amber", 4, 1);
  }

  // Shoulder vents with embers.
  for (const side of [-1, 1]) {
    circle(grid, cx + side * 12, cy - 9, 2.4, "crimson", 2);
    plot(grid, cx + side * 12, cy - 10, "amber", 4);
    line(grid, cx + side * 12, cy - 12, cx + side * 14, cy - 16, "ember", 2, 1);
  }

  // Small head, wide burning eyes.
  fillEllipse(grid, cx, cy - 12, 4.4, 3.6, "ember", (x, y) => (y < cy - 12 ? 3 : 2));
  circle(grid, cx - 2, cy - 12, 1, "amber", 4);
  circle(grid, cx + 2, cy - 12, 1, "amber", 4);
  line(grid, cx - 2, cy - 9, cx + 2, cy - 9, "crimson", 1, 1);

  // Crown of broken horns.
  line(grid, cx - 4, cy - 14, cx - 8, cy - 20, "bone", 2, 1);
  line(grid, cx + 4, cy - 14, cx + 8, cy - 20, "bone", 2, 1);
  plot(grid, cx - 8, cy - 20, "bone", 4);
  plot(grid, cx + 8, cy - 20, "bone", 4);
}

function drawChoir(grid) {
  const cx = 24;
  const cy = 23;

  // Phase accent: a cyan halo of hanging notes.
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    plot(grid, cx + Math.cos(a) * 17, cy - 17 + Math.sin(a) * 6, "cyan", i % 2 ? 2 : 3);
  }
  for (const dx of [-13, -4, 5, 13]) {
    line(grid, cx + dx, cy - 22, cx + dx, cy - 18, "cyan", 2, 1);
    plot(grid, cx + dx, cy - 18, "cyan", 3);
  }

  // Robe: layered, ragged, many folds.
  fillPolygon(
    grid,
    [
      [cx - 9, cy - 6], [cx + 9, cy - 6], [cx + 15, cy + 16],
      [cx + 10, cy + 22], [cx + 5, cy + 18], [cx + 1, cy + 23],
      [cx - 4, cy + 18], [cx - 9, cy + 22], [cx - 15, cy + 15],
    ],
    "rose",
    (x, y) => (y > cy + 12 ? 1 : y > cy + 4 ? 2 : 3),
  );
  for (let i = -2; i <= 2; i++) line(grid, cx + i * 4, cy + 2, cx + i * 5, cy + 20, "rose", 1, 1);
  line(grid, cx - 14, cy + 16, cx - 9, cy + 21, "violet", 3, 1);
  line(grid, cx + 14, cy + 16, cx + 9, cy + 21, "violet", 3, 1);

  // Organ pipes rising behind the shoulders.
  for (let i = -3; i <= 3; i++) {
    const h = 8 + (3 - Math.abs(i)) * 2;
    line(grid, cx + i * 4, cy - 6, cx + i * 4, cy - 6 - h, i % 2 ? "violet" : "rose", 2, 2);
    plot(grid, cx + i * 4, cy - 7 - h, "bone", 3);
  }

  // Tendril arms.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      line(grid, cx + side * 12, cy + 2 + i * 3, cx + side * (17 + i), cy + 8 + i * 3, "rose", 2, 1);
      plot(grid, cx + side * (17 + i), cy + 8 + i * 3, "rose", 3);
    }
  }

  // Central mask.
  fillEllipse(grid, cx, cy - 9, 8, 7, "rose", (x, y) => (y < cy - 12 ? 4 : 3));
  circle(grid, cx, cy - 10, 5, "slate", 0);
  circle(grid, cx - 2.5, cy - 11, 1, "cyan", 4);
  circle(grid, cx + 2.5, cy - 11, 1, "cyan", 4);
  circle(grid, cx, cy - 8, 1, "cyan", 4);
  line(grid, cx - 3, cy - 6, cx + 3, cy - 6, "slate", 0, 1);

  // Two lesser masks flanking.
  for (const side of [-1, 1]) {
    fillEllipse(grid, cx + side * 12, cy - 4, 4, 5, "rose", (x, y) => (y < cy - 5 ? 3 : 2));
    circle(grid, cx + side * 12, cy - 5, 1.4, "slate", 0);
    circle(grid, cx + side * 12, cy - 5, 0.6, "cyan", 4);
  }

  // Bone hands.
  circle(grid, cx - 13, cy + 4, 2, "bone", 3);
  circle(grid, cx + 13, cy + 4, 2, "bone", 3);

  // Motes around the halo.
  for (const [dx, dy] of [[-18, -10], [18, -8], [-16, 2], [17, 4]]) {
    plot(grid, cx + dx, cy + dy, "cyan", 3);
    plot(grid, cx + dx + 1, cy + dy - 1, "cyan", 2);
  }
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
    bakeHcOutline(scene, key, grid, 2);
  }
}
