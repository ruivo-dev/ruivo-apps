// Procedural pixel art: every texture is drawn at boot with Phaser Graphics.
// No image files, no external assets, consistent palette.

const mix = (a, b, t) => {
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  return (
    (Math.round(ar + (br - ar) * t) << 16) |
    (Math.round(ag + (bg - ag) * t) << 8) |
    Math.round(ab + (bb - ab) * t)
  );
};
const lighten = (c, t) => mix(c, 0xffffff, t);
const darken = (c, t) => mix(c, 0x000000, t);

// Deterministic little PRNG so a texture looks the same every boot.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function radialGlow(g, cx, cy, radius, color, alpha = 0.16, steps = 20) {
  for (let i = steps; i >= 1; i--) {
    const t = i / steps;
    g.fillStyle(color, alpha * (1 - t) ** 1.5 + 0.008);
    g.fillCircle(cx, cy, radius * t);
  }
}

function polygon(g, points) {
  g.beginPath();
  g.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) g.lineTo(points[i][0], points[i][1]);
  g.closePath();
  g.fillPath();
}

function star(g, cx, cy, spikes, outer, inner, rotation = 0) {
  const pts = [];
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = rotation + (i / (spikes * 2)) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  polygon(g, pts);
}

export function buildTextures(scene) {
  if (scene.textures.exists("floor")) return;
  const g = scene.add.graphics();

  const bake = (key, w, h) => {
    g.generateTexture(key, w, h);
    g.clear();
  };

  // ---- Floor tile (64x64, repeated with TileSprite) -------------------
  const rand = rng(1337);
  g.fillStyle(0x0e1622, 1);
  g.fillRect(0, 0, 64, 64);
  for (let ty = 0; ty < 2; ty++) {
    for (let tx = 0; tx < 2; tx++) {
      g.fillStyle(rand() > 0.5 ? 0x101a28 : 0x0c1420, 0.9);
      g.fillRect(tx * 32 + 1, ty * 32 + 1, 30, 30);
      g.lineStyle(1, 0x18243a, 0.8);
      g.strokeRect(tx * 32 + 0.5, ty * 32 + 0.5, 31, 31);
    }
  }
  for (let i = 0; i < 26; i++) {
    const x = 3 + rand() * 58;
    const y = 3 + rand() * 58;
    g.fillStyle(rand() > 0.5 ? 0x1c2a40 : 0x0a101a, 0.6);
    g.fillRect(x, y, 1 + rand() * 2, 1 + rand() * 2);
  }
  bake("floor", 64, 64);

  // ---- Soft white radial glow (tinted everywhere) --------------------
  radialGlow(g, 64, 64, 62, 0xffffff, 0.2, 24);
  bake("glow", 128, 128);

  // ---- Tiny spark for particles -------------------------------------
  g.fillStyle(0xffffff, 1);
  g.fillCircle(4, 4, 4);
  g.fillStyle(0xffffff, 0.5);
  g.fillCircle(4, 4, 3);
  bake("spark", 8, 8);

  // ---- Generic projectile: white so it can be tinted -----------------
  radialGlow(g, 7, 7, 7, 0xffffff, 0.5, 10);
  g.fillStyle(0xffffff, 1);
  g.fillCircle(7, 7, 2.6);
  bake("bolt", 14, 14);

  // ---- Projectile trail: a tapered streak, head to the right ---------
  for (let x = 0; x < 28; x++) {
    const t = x / 27;
    const half = t * t * 6 + 0.5;
    g.fillStyle(0xffffff, t * 0.5);
    g.fillRect(x, 8 - half, 1, half * 2);
  }
  bake("trail", 28, 16);

  // ---- Ground shadow ------------------------------------------------
  g.fillStyle(0x000000, 0.35);
  g.fillEllipse(24, 10, 40, 14);
  g.fillStyle(0x000000, 0.18);
  g.fillEllipse(24, 10, 46, 18);
  bake("shadow", 48, 20);

  // ---- Elite affix shield ring (white, tinted per affix) ------------
  {
    const c = 32;
    g.lineStyle(2, 0xffffff, 0.9);
    g.strokeCircle(c, c, 25);
    g.lineStyle(1, 0xffffff, 0.45);
    g.strokeCircle(c, c, 20);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const px = c + Math.cos(a) * 25;
      const py = c + Math.sin(a) * 25;
      g.fillStyle(0xffffff, 0.95);
      polygon(g, [
        [px + Math.cos(a) * 3.4, py + Math.sin(a) * 3.4],
        [px - Math.sin(a) * 2.6, py + Math.cos(a) * 2.6],
        [px + Math.sin(a) * 2.6, py - Math.cos(a) * 2.6],
      ]);
    }
  }
  bake("affix-shield", 64, 64);

  // ---- Floor rune ring ----------------------------------------------
  g.lineStyle(2, 0xffffff, 0.5);
  g.strokeCircle(128, 128, 96);
  g.lineStyle(1, 0xffffff, 0.35);
  g.strokeCircle(128, 128, 72);
  g.strokeCircle(128, 128, 34);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.lineStyle(1, 0xffffff, 0.4);
    g.lineBetween(
      128 + Math.cos(a) * 74,
      128 + Math.sin(a) * 74,
      128 + Math.cos(a) * 94,
      128 + Math.sin(a) * 94,
    );
    g.fillStyle(0xffffff, 0.3);
    g.fillCircle(128 + Math.cos(a) * 52, 128 + Math.sin(a) * 52, 2);
  }
  bake("rune", 256, 256);

  // ---- Pickups ------------------------------------------------------
  g.fillStyle(0xffffff, 1);
  polygon(g, [
    [6, 0],
    [12, 6],
    [6, 12],
    [0, 6],
  ]);
  g.fillStyle(0xffffff, 0.5);
  polygon(g, [
    [6, 2],
    [10, 6],
    [6, 10],
    [2, 6],
  ]);
  bake("shard", 12, 12);

  g.fillStyle(0xffffff, 1);
  g.fillCircle(5, 5, 5);
  g.fillCircle(13, 5, 5);
  polygon(g, [
    [0.5, 6],
    [17.5, 6],
    [9, 16],
  ]);
  bake("heart", 18, 18);

  // ---- Heroes -------------------------------------------------------
  const hero = (key, color, kind) => {
    radialGlow(g, 22, 22, 21, color, 0.22, 18);
    g.fillStyle(darken(color, 0.55), 1);
    g.fillCircle(22, 22, 12);
    g.lineStyle(2, color, 0.95);
    g.strokeCircle(22, 22, 12);
    if (kind === "warden") {
      g.fillStyle(color, 1);
      polygon(g, [
        [22, 12],
        [31, 17],
        [31, 26],
        [22, 33],
        [13, 26],
        [13, 17],
      ]);
      g.fillStyle(lighten(color, 0.55), 1);
      polygon(g, [
        [22, 16],
        [27, 19],
        [27, 24],
        [22, 29],
        [17, 24],
        [17, 19],
      ]);
    } else if (kind === "strider") {
      g.fillStyle(color, 1);
      polygon(g, [
        [30, 22],
        [14, 14],
        [18, 22],
        [14, 30],
      ]);
      g.fillStyle(lighten(color, 0.6), 1);
      g.fillCircle(25, 22, 3);
    } else {
      g.fillStyle(color, 1);
      g.fillCircle(22, 23, 7);
      g.fillStyle(lighten(color, 0.6), 1);
      g.fillCircle(22, 23, 4);
      g.fillStyle(0xffffff, 0.9);
      g.fillCircle(22, 21, 2);
      g.lineStyle(2, lighten(color, 0.3), 0.9);
      g.beginPath();
      g.arc(22, 22, 9, -2.4, -0.6, false);
      g.strokePath();
    }
    g.fillStyle(0xffffff, 0.85);
    g.fillCircle(20, 19, 1.6);
    bake(key, 44, 44);
  };
  hero("hero-warden", 0xffb454, "warden");
  hero("hero-strider", 0x5eead4, "strider");
  hero("hero-emberwright", 0xf472b6, "emberwright");

  // ---- Enemies ------------------------------------------------------
  const monster = (key, color, size, draw) => {
    radialGlow(g, size / 2, size / 2, size / 2 - 1, color, 0.2, 16);
    draw(size / 2);
    bake(key, size, size);
  };

  monster("crawler", 0xa78bfa, 38, (c) => {
    g.fillStyle(darken(0xa78bfa, 0.55), 1);
    star(g, c, c, 7, 13, 8, 0.3);
    g.fillStyle(0xa78bfa, 1);
    star(g, c, c, 7, 10, 6.4, 0.3);
    g.fillStyle(0xe9d5ff, 0.95);
    g.fillCircle(c - 3, c - 2, 2.4);
    g.fillCircle(c + 3, c - 2, 2.4);
    g.fillStyle(0x1e1033, 1);
    g.fillCircle(c - 3, c - 1.6, 1.2);
    g.fillCircle(c + 3, c - 1.6, 1.2);
  });

  monster("spitter", 0x34d399, 38, (c) => {
    g.fillStyle(darken(0x34d399, 0.6), 1);
    g.fillCircle(c, c, 13);
    g.fillStyle(0x34d399, 1);
    g.fillCircle(c, c, 10);
    g.fillStyle(0xd1fae5, 1);
    g.fillCircle(c, c - 1, 6.4);
    g.fillStyle(0x052e22, 1);
    g.fillCircle(c, c - 1, 3.2);
    g.fillStyle(0xffffff, 0.9);
    g.fillCircle(c - 1.5, c - 3, 1.2);
    for (let i = -1; i <= 1; i++) {
      g.lineStyle(2, 0x34d399, 0.8);
      g.lineBetween(c + i * 5, c + 9, c + i * 8, c + 16);
    }
  });

  monster("bomber", 0xfb923c, 36, (c) => {
    g.fillStyle(darken(0xfb923c, 0.5), 1);
    g.fillCircle(c, c + 1, 13);
    g.fillStyle(0xfb923c, 1);
    g.fillCircle(c, c + 1, 10);
    g.fillStyle(0x7c2d12, 1);
    g.fillCircle(c - 3, c - 2, 2);
    g.fillCircle(c + 3, c + 3, 2.4);
    g.lineStyle(2, 0xfde68a, 0.9);
    g.lineBetween(c, c - 10, c + 5, c - 16);
    g.fillStyle(0xfde68a, 1);
    g.fillCircle(c + 5, c - 17, 2.4);
  });

  monster("brute", 0xef4444, 52, (c) => {
    g.fillStyle(darken(0xef4444, 0.6), 1);
    polygon(g, [
      [c, c - 21],
      [c + 19, c - 10],
      [c + 19, c + 10],
      [c, c + 21],
      [c - 19, c + 10],
      [c - 19, c - 10],
    ]);
    g.fillStyle(0xef4444, 1);
    polygon(g, [
      [c, c - 16],
      [c + 14, c - 7],
      [c + 14, c + 7],
      [c, c + 16],
      [c - 14, c + 7],
      [c - 14, c - 7],
    ]);
    g.fillStyle(0x450a0a, 1);
    polygon(g, [
      [c, c - 9],
      [c + 8, c - 3],
      [c + 8, c + 3],
      [c, c + 9],
      [c - 8, c + 3],
      [c - 8, c - 3],
    ]);
    g.fillStyle(0xfecaca, 1);
    g.fillCircle(c - 4, c - 1, 2);
    g.fillCircle(c + 4, c - 1, 2);
  });

  monster("shade", 0x94a3b8, 30, (c) => {
    g.fillStyle(0x1e293b, 0.9);
    g.fillCircle(c, c - 2, 9);
    g.fillStyle(0x94a3b8, 0.9);
    g.fillCircle(c, c - 2, 7);
    g.fillStyle(0xe2e8f0, 0.95);
    g.fillCircle(c - 2.4, c - 2, 1.8);
    g.fillCircle(c + 2.4, c - 2, 1.8);
    g.fillStyle(0x0f172a, 1);
    g.fillCircle(c - 2.4, c - 2, 0.8);
    g.fillCircle(c + 2.4, c - 2, 0.8);
  });

  // Charger: an angular, horned battering ram - reads as a threat from afar.
  monster("charger", 0xf43f5e, 44, (c) => {
    g.fillStyle(darken(0xf43f5e, 0.55), 1);
    polygon(g, [
      [c, c - 17],
      [c + 17, c - 8],
      [c + 13, c + 12],
      [c, c + 16],
      [c - 13, c + 12],
      [c - 17, c - 8],
    ]);
    g.fillStyle(0xf43f5e, 1);
    polygon(g, [
      [c, c - 11],
      [c + 11, c - 5],
      [c + 8, c + 9],
      [c, c + 12],
      [c - 8, c + 9],
      [c - 11, c - 5],
    ]);
    // forward horn
    g.fillStyle(lighten(0xf43f5e, 0.35), 1);
    polygon(g, [
      [c - 4, c - 8],
      [c, c - 21],
      [c + 4, c - 8],
    ]);
    // side spikes
    g.fillStyle(lighten(0xf43f5e, 0.2), 0.9);
    polygon(g, [
      [c - 16, c - 2],
      [c - 22, c + 2],
      [c - 13, c + 6],
    ]);
    polygon(g, [
      [c + 16, c - 2],
      [c + 22, c + 2],
      [c + 13, c + 6],
    ]);
    g.fillStyle(0xfff1f2, 1);
    g.fillCircle(c - 4, c, 2);
    g.fillCircle(c + 4, c, 2);
    g.fillStyle(0x4c0519, 1);
    g.fillCircle(c - 4, c + 0.5, 1);
    g.fillCircle(c + 4, c + 0.5, 1);
  });

  // Wisp: a floating lantern-ghost with a hollow core and a wispy tail.
  monster("wisp", 0x818cf8, 36, (c) => {
    g.fillStyle(darken(0x818cf8, 0.6), 0.95);
    g.fillCircle(c, c - 3, 11);
    polygon(g, [
      [c - 8, c + 2],
      [c + 8, c + 2],
      [c + 2, c + 16],
      [c - 2, c + 16],
    ]);
    g.fillStyle(0x818cf8, 0.95);
    g.fillCircle(c, c - 3, 8);
    g.fillStyle(0x0b1020, 1);
    g.fillCircle(c, c - 3, 4.6);
    g.fillStyle(0xe0e7ff, 1);
    g.fillCircle(c, c - 3, 2.2);
    g.fillStyle(0x818cf8, 0.6);
    g.fillCircle(c - 10, c + 1, 3);
    g.fillCircle(c + 10, c + 1, 3);
    g.fillCircle(c - 6, c + 9, 2);
    g.fillCircle(c + 6, c + 9, 2);
  });

  // Splitter: a lobed cell with two nuclei and a crack down the middle.
  monster("splitter", 0x84cc16, 46, (c) => {
    g.fillStyle(darken(0x84cc16, 0.55), 1);
    g.fillCircle(c - 6, c - 2, 11);
    g.fillCircle(c + 6, c - 1, 11);
    g.fillCircle(c, c + 7, 10);
    g.fillStyle(0x84cc16, 1);
    g.fillCircle(c - 6, c - 2, 8);
    g.fillCircle(c + 6, c - 1, 8);
    g.fillCircle(c, c + 7, 7);
    g.lineStyle(1.5, 0x1a2e05, 0.9);
    g.lineBetween(c, c - 12, c - 1, c - 4);
    g.lineBetween(c - 1, c - 4, c + 2, c + 2);
    g.lineBetween(c + 2, c + 2, c - 1, c + 11);
    g.fillStyle(0xd9f99d, 1);
    g.fillCircle(c - 7, c - 3, 2.6);
    g.fillCircle(c + 7, c - 2, 2.6);
    g.fillStyle(0x1a2e05, 1);
    g.fillCircle(c - 7, c - 3, 1.2);
    g.fillCircle(c + 7, c - 2, 1.2);
  });

  monster("splitling", 0xa3e635, 24, (c) => {
    g.fillStyle(darken(0xa3e635, 0.55), 1);
    g.fillCircle(c, c, 8);
    g.fillStyle(0xa3e635, 1);
    g.fillCircle(c, c, 6);
    g.fillStyle(0xecfccb, 1);
    g.fillCircle(c, c, 2.6);
    g.fillStyle(0x1a2e05, 1);
    g.fillCircle(c, c, 1.2);
  });

  // ---- Boss: Vault Sentinel -----------------------------------------
  {
    const c = 48;
    radialGlow(g, c, c, 46, 0xa78bfa, 0.26, 22);
    g.fillStyle(0x120a24, 1);
    polygon(g, [
      [c, 8],
      [c + 27, 22],
      [c + 33, c],
      [c + 21, c + 34],
      [c, c + 40],
      [c - 21, c + 34],
      [c - 33, c],
      [c - 27, 22],
    ]);
    g.lineStyle(2.5, 0xa78bfa, 0.95);
    polygon(g, [
      [c, 12],
      [c + 24, 24],
      [c + 29, c],
      [c + 18, c + 30],
      [c, c + 35],
      [c - 18, c + 30],
      [c - 29, c],
      [c - 24, 24],
    ]);
    g.fillStyle(0x2e1065, 1);
    g.fillCircle(c, c + 4, 16);
    g.fillStyle(0xa78bfa, 1);
    g.fillCircle(c - 7, c + 2, 4);
    g.fillCircle(c + 7, c + 2, 4);
    g.fillStyle(0xf5f3ff, 1);
    g.fillCircle(c - 7, c + 1, 2);
    g.fillCircle(c + 7, c + 1, 2);
    g.lineStyle(2, 0xc4b5fd, 0.8);
    for (let i = -2; i <= 2; i++) {
      g.lineBetween(c + i * 6, c - 14, c + i * 8, c - 24);
    }
    g.fillStyle(0xc4b5fd, 1);
    for (let i = -2; i <= 2; i++) g.fillCircle(c + i * 8, c - 25, 2);
  }
  bake("sentinel", 96, 96);

  // ---- Boss: Emberbound Colossus ------------------------------------
  {
    const c = 56;
    radialGlow(g, c, c, 54, 0xfb923c, 0.24, 22);
    g.fillStyle(0x2a0a0d, 1);
    polygon(g, [
      [c, c - 50],
      [c + 26, c - 34],
      [c + 46, c - 4],
      [c + 34, c + 30],
      [c + 12, c + 46],
      [c - 16, c + 46],
      [c - 38, c + 26],
      [c - 46, c - 6],
      [c - 26, c - 34],
    ]);
    g.fillStyle(0x7f1d1d, 1);
    polygon(g, [
      [c, c - 40],
      [c + 22, c - 27],
      [c + 36, c - 2],
      [c + 26, c + 24],
      [c + 9, c + 38],
      [c - 13, c + 37],
      [c - 31, c + 20],
      [c - 36, c - 5],
      [c - 20, c - 28],
    ]);
    g.fillStyle(0x991b1b, 1);
    polygon(g, [
      [c - 18, c - 16],
      [c - 2, c - 24],
      [c + 14, c - 16],
      [c + 6, c - 2],
      [c - 10, c - 2],
    ]);
    polygon(g, [
      [c - 24, c + 8],
      [c - 8, c + 2],
      [c + 2, c + 12],
      [c - 6, c + 26],
      [c - 20, c + 22],
    ]);
    polygon(g, [
      [c + 8, c + 4],
      [c + 24, c + 6],
      [c + 26, c + 20],
      [c + 10, c + 24],
    ]);
    g.lineStyle(2, 0xfb923c, 0.95);
    g.lineBetween(c - 2, c - 22, c + 4, c - 8);
    g.lineBetween(c + 4, c - 8, c - 4, c + 4);
    g.lineBetween(c - 4, c + 4, c + 6, c + 16);
    g.lineBetween(c - 14, c + 16, c - 4, c + 4);
    g.lineBetween(c + 18, c - 2, c + 6, c + 6);
    g.fillStyle(0xfb923c, 1);
    g.fillCircle(c, c + 2, 11);
    g.fillStyle(0xfde68a, 1);
    g.fillCircle(c, c + 2, 5.5);
    g.fillStyle(0xfef3c7, 1);
    g.fillCircle(c - 9, c - 12, 3);
    g.fillCircle(c + 9, c - 12, 3);
    g.fillStyle(0x450a0a, 1);
    g.fillCircle(c - 9, c - 11.5, 1.4);
    g.fillCircle(c + 9, c - 11.5, 1.4);
    g.fillStyle(0x450a0a, 1);
    g.fillCircle(c - 40, c + 24, 13);
    g.fillCircle(c + 40, c + 24, 13);
    g.fillStyle(0x991b1b, 1);
    g.fillCircle(c - 40, c + 24, 9);
    g.fillCircle(c + 40, c + 24, 9);
    g.lineStyle(2, 0xfb923c, 0.8);
    g.lineBetween(c - 46, c + 18, c - 34, c + 30);
    g.lineBetween(c + 34, c + 30, c + 46, c + 18);
  }
  bake("colossus", 112, 112);

  // ---- Boss: Hollow Choir -------------------------------------------
  {
    const c = 52;
    radialGlow(g, c, c, 50, 0xc084fc, 0.26, 22);
    g.fillStyle(0x140a24, 1);
    polygon(g, [
      [c, c - 46],
      [c + 18, c - 30],
      [c + 24, c - 2],
      [c + 30, c + 30],
      [c + 18, c + 46],
      [c - 18, c + 46],
      [c - 30, c + 30],
      [c - 24, c - 2],
      [c - 18, c - 30],
    ]);
    g.fillStyle(0x2e1065, 1);
    polygon(g, [
      [c, c - 38],
      [c + 12, c - 24],
      [c + 16, c + 2],
      [c + 22, c + 28],
      [c + 12, c + 38],
      [c - 12, c + 38],
      [c - 22, c + 28],
      [c - 16, c + 2],
      [c - 12, c - 24],
    ]);
    g.lineStyle(1, 0xc084fc, 0.5);
    for (let i = -2; i <= 2; i++) {
      g.lineBetween(c + i * 6, c - 18, c + i * 9, c + 34);
    }
    for (let i = -1; i <= 1; i++) {
      const mx = c + i * 14;
      const my = c - 8 + Math.abs(i) * 7;
      g.fillStyle(0xe9d5ff, 0.95);
      g.fillCircle(mx, my, 5.5 - Math.abs(i));
      g.fillStyle(0x2e1065, 1);
      g.fillCircle(mx - 1.6, my - 0.5, 1.1);
      g.fillCircle(mx + 1.6, my - 0.5, 1.1);
      g.fillRect(mx - 1.6, my + 2.2, 3.2, 1.1);
    }
    g.fillStyle(0xc084fc, 0.9);
    for (let i = -3; i <= 3; i++) {
      polygon(g, [
        [c + i * 5 - 1.6, c - 40],
        [c + i * 5 + 1.6, c - 40],
        [c + i * 5, c - 50 + Math.abs(i) * 2],
      ]);
    }
    g.fillStyle(0xe9d5ff, 0.8);
    g.fillCircle(c - 30, c - 16, 1.6);
    g.fillCircle(c + 28, c - 22, 1.4);
    g.fillCircle(c + 32, c + 12, 1.8);
    g.fillCircle(c - 32, c + 14, 1.4);
  }
  bake("choir", 104, 104);

  // ---- Portal telegraph --------------------------------------------
  g.lineStyle(2, 0xffffff, 0.9);
  g.strokeCircle(32, 32, 18);
  g.lineStyle(1, 0xffffff, 0.5);
  g.strokeCircle(32, 32, 26);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    g.fillStyle(0xffffff, 0.8);
    g.fillCircle(32 + Math.cos(a) * 22, 32 + Math.sin(a) * 22, 2);
  }
  bake("portal", 64, 64);

  // ---- Environment dressing -----------------------------------------
  // Warm light pool (tinted at use).
  radialGlow(g, 128, 128, 124, 0xffffff, 0.5, 26);
  bake("light-pool", 256, 256);

  // Large-scale grime / cracks overlay (white so it can be tinted).
  {
    const r = rng(9001);
    for (let i = 0; i < 22; i++) {
      const x = r() * 256;
      const y = r() * 256;
      const rad = 8 + r() * 34;
      g.fillStyle(0xffffff, 0.05 + r() * 0.06);
      g.fillEllipse(x, y, rad * 1.7, rad);
    }
    g.lineStyle(1, 0xffffff, 0.16);
    for (let i = 0; i < 10; i++) {
      let x = r() * 256;
      let y = r() * 256;
      g.beginPath();
      g.moveTo(x, y);
      for (let s = 0; s < 5; s++) {
        x += r() * 18 - 9;
        y += r() * 18 - 9;
        g.lineTo(x, y);
      }
      g.strokePath();
    }
  }
  bake("grime", 256, 256);

  // Broken pillar.
  g.fillStyle(0x000000, 0.35);
  g.fillEllipse(22, 68, 40, 10);
  g.fillStyle(0x1a2232, 1);
  g.fillRect(8, 10, 28, 56);
  g.fillStyle(0x2a3448, 1);
  g.fillRect(8, 12, 26, 54);
  g.fillStyle(0x3d4a63, 1);
  g.fillRect(8, 12, 5, 54);
  g.fillStyle(0x0b0f18, 1);
  for (let x = 15; x < 32; x += 6) g.fillRect(x, 16, 1, 48);
  g.fillStyle(0x33405a, 1);
  g.fillRect(4, 4, 36, 10);
  g.fillStyle(0x4a5a78, 1);
  g.fillRect(4, 4, 36, 3);
  g.fillStyle(0x2a3448, 1);
  g.fillRect(2, 64, 40, 7);
  g.fillStyle(0x3d4a63, 1);
  g.fillRect(2, 64, 40, 2);
  g.fillStyle(0x2f4a3a, 0.8);
  g.fillEllipse(12, 64, 10, 4);
  g.fillEllipse(30, 66, 8, 3);
  bake("pillar", 44, 72);

  // Brazier.
  g.fillStyle(0x000000, 0.35);
  g.fillEllipse(15, 32, 26, 6);
  g.fillStyle(0x2a3448, 1);
  g.fillRect(12, 18, 6, 12);
  g.fillStyle(0x3d4a63, 1);
  g.fillRect(12, 18, 2, 12);
  g.fillStyle(0x1a2232, 1);
  g.fillEllipse(15, 18, 26, 8);
  g.fillStyle(0x33405a, 1);
  g.fillEllipse(15, 16, 24, 7);
  g.fillStyle(0x0b0f18, 1);
  g.fillEllipse(15, 15, 16, 4);
  g.fillStyle(0xff7a1a, 1);
  g.fillEllipse(15, 14, 12, 4);
  g.fillStyle(0xffc46b, 1);
  g.fillEllipse(15, 13, 7, 3);
  bake("brazier", 30, 36);

  // Tattered banner.
  g.fillStyle(0x2a2118, 1);
  g.fillRect(2, 2, 22, 3);
  g.fillStyle(0xffffff, 1);
  g.beginPath();
  g.moveTo(4, 5);
  g.lineTo(22, 5);
  g.lineTo(22, 46);
  g.lineTo(17, 40);
  g.lineTo(13, 48);
  g.lineTo(9, 41);
  g.lineTo(4, 46);
  g.closePath();
  g.fillPath();
  g.fillStyle(0x000000, 0.28);
  g.fillRect(4, 5, 5, 41);
  g.fillStyle(0x000000, 0.18);
  g.fillRect(16, 5, 6, 41);
  bake("banner", 26, 52);

  // Rubble.
  g.fillStyle(0x000000, 0.3);
  g.fillEllipse(19, 18, 34, 6);
  g.fillStyle(0x232c3f, 1);
  g.fillEllipse(12, 14, 16, 10);
  g.fillStyle(0x33405a, 1);
  g.fillEllipse(24, 15, 14, 9);
  g.fillStyle(0x1a2232, 1);
  g.fillEllipse(31, 16, 9, 6);
  g.fillStyle(0x3d4a63, 1);
  g.fillEllipse(11, 12, 6, 4);
  bake("rubble", 38, 22);

  // Bones.
  g.fillStyle(0x000000, 0.28);
  g.fillEllipse(16, 16, 30, 5);
  g.fillStyle(0xcfd6c4, 1);
  g.fillCircle(10, 10, 5);
  g.fillRect(7, 12, 7, 4);
  g.fillStyle(0x8f978a, 1);
  g.fillCircle(10, 10, 2);
  g.fillStyle(0x070b12, 1);
  g.fillCircle(9, 9, 1);
  g.fillCircle(12, 9, 1);
  g.lineStyle(2, 0xcfd6c4, 1);
  g.lineBetween(16, 13, 29, 7);
  g.lineBetween(16, 8, 29, 14);
  bake("bones", 34, 20);

  // Chain.
  g.lineStyle(1, 0x3d4a63, 1);
  for (let y = 0; y < 58; y += 6) {
    g.strokeEllipse(5, y + 3, 4, 6);
  }
  bake("chain", 10, 60);

  // Floor crack decal.
  {
    const r = rng(77);
    g.lineStyle(1, 0x05080e, 0.9);
    let x = 2;
    g.beginPath();
    g.moveTo(x, 6);
    for (let i = 0; i < 7; i++) {
      x += 6;
      g.lineTo(x, 4 + r() * 6);
    }
    g.strokePath();
    g.lineStyle(1, 0x2b3a52, 0.5);
    g.lineBetween(6, 5, 44, 8);
  }
  bake("crack", 50, 12);

  // Coin pile.
  g.fillStyle(0x000000, 0.3);
  g.fillEllipse(15, 14, 28, 5);
  for (const [x, y, c] of [
    [8, 11, 0xffb454], [14, 12, 0xd97706], [20, 11, 0xffb454],
    [11, 8, 0xfbbf24], [17, 8, 0xffb454], [24, 9, 0xd97706],
    [14, 6, 0xffe08a],
  ]) {
    g.fillStyle(c, 1);
    g.fillEllipse(x, y, 7, 4);
    g.fillStyle(0xfff3c4, 0.7);
    g.fillEllipse(x - 1, y - 1, 3, 1.5);
  }
  bake("coins", 30, 16);

  // ---- Theme dressing sets ------------------------------------------
  // Each vault theme gets its own props and floor wear. They share the dark
  // outline and upper-left light of the rest of the set, but no theme is a
  // recolour of another.

  // Cinder Deep: soot, obsidian and molten seams.
  {
    const r = rng(4242);
    for (let i = 0; i < 42; i++) {
      g.fillStyle(r() > 0.5 ? 0x1a0f0c : 0x120b0a, 0.35 + r() * 0.3);
      g.fillEllipse(r() * 192, r() * 192, 14 + r() * 40, 8 + r() * 22);
    }
    for (let i = 0; i < 30; i++) {
      g.fillStyle(r() > 0.5 ? 0x7c2d12 : 0xea580c, 0.2 + r() * 0.4);
      g.fillRect(r() * 192, r() * 192, 1 + r() * 2, 1 + r() * 2);
    }
    g.lineStyle(1, 0x0a0605, 0.6);
    for (let i = 0; i < 7; i++) {
      let x = r() * 192;
      let y = r() * 192;
      g.beginPath();
      g.moveTo(x, y);
      for (let s = 0; s < 4; s++) {
        x += r() * 26 - 13;
        y += r() * 26 - 13;
        g.lineTo(x, y);
      }
      g.strokePath();
    }
    bake("floor-ash", 192, 192);
  }

  // Molten vent.
  g.fillStyle(0x000000, 0.35);
  g.fillEllipse(17, 29, 28, 6);
  g.fillStyle(0x1a1210, 1);
  g.fillEllipse(17, 24, 27, 11);
  g.fillStyle(0x2b1d18, 1);
  g.fillEllipse(17, 22, 24, 9);
  g.fillStyle(0x0b0706, 1);
  g.fillEllipse(17, 21, 17, 6);
  g.fillStyle(0x7c2d12, 1);
  g.fillEllipse(17, 20, 13, 4.6);
  g.fillStyle(0xea580c, 1);
  g.fillEllipse(17, 19, 9, 3.4);
  g.fillStyle(0xfdba74, 1);
  g.fillEllipse(17, 19, 4, 1.6);
  g.fillStyle(0xea580c, 0.85);
  polygon(g, [[17, 18], [13, 12], [18, 14]]);
  g.fillStyle(0xfb923c, 0.85);
  polygon(g, [[18, 17], [20, 10], [21, 15]]);
  bake("cinder-vent", 34, 32);

  // Obsidian spike cluster.
  g.fillStyle(0x000000, 0.3);
  g.fillEllipse(16, 47, 26, 6);
  g.fillStyle(0x1c1626, 1);
  polygon(g, [[15, 3], [22, 30], [15, 46], [9, 30]]);
  g.fillStyle(0x2c2440, 1);
  polygon(g, [[15, 3], [15, 46], [9, 30]]);
  g.fillStyle(0x120e1a, 1);
  polygon(g, [[24, 16], [29, 36], [24, 47], [19, 36]]);
  g.fillStyle(0x2c2440, 1);
  polygon(g, [[8, 22], [12, 40], [7, 46], [3, 36]]);
  g.lineStyle(1, 0xfb923c, 0.5);
  g.lineBetween(10, 40, 15, 44);
  g.lineBetween(20, 38, 23, 43);
  bake("cinder-spike", 32, 50);

  // Ash mound.
  g.fillStyle(0x000000, 0.3);
  g.fillEllipse(20, 15, 36, 5);
  g.fillStyle(0x1a1512, 1);
  g.fillEllipse(20, 12, 34, 9);
  g.fillStyle(0x2a221d, 1);
  g.fillEllipse(16, 10, 22, 7);
  g.fillStyle(0x3a302a, 1);
  g.fillEllipse(12, 9, 12, 4);
  g.fillStyle(0xfb923c, 0.5);
  g.fillRect(22, 10, 2, 1);
  g.fillRect(9, 11, 1, 1);
  bake("cinder-ash", 40, 18);

  // Charred skull.
  g.fillStyle(0x000000, 0.28);
  g.fillEllipse(13, 17, 24, 4);
  g.fillStyle(0x241a16, 1);
  g.fillEllipse(13, 9, 18, 12);
  g.fillStyle(0x352621, 1);
  g.fillEllipse(11, 7, 12, 7);
  g.fillStyle(0x0b0706, 1);
  g.fillEllipse(8, 9, 4, 4);
  g.fillEllipse(15, 9, 4, 4);
  g.fillStyle(0xfb923c, 0.9);
  g.fillRect(8, 9, 2, 2);
  g.fillRect(15, 9, 2, 2);
  g.fillStyle(0x241a16, 1);
  g.fillRect(9, 13, 8, 4);
  g.fillStyle(0x0b0706, 1);
  for (let x = 10; x < 17; x += 2) g.fillRect(x, 13, 1, 4);
  bake("cinder-skull", 26, 20);

  // Glowing floor crack.
  {
    const r = rng(909);
    const pts = [];
    let x = 2;
    let y = 7;
    for (let i = 0; i < 7; i++) {
      x += 7;
      y = 4 + r() * 7;
      pts.push([x, y]);
    }
    g.lineStyle(2, 0x1a0a05, 0.95);
    g.beginPath();
    g.moveTo(2, 7);
    for (const p of pts) g.lineTo(p[0], p[1]);
    g.strokePath();
    g.lineStyle(1, 0xea580c, 0.9);
    g.beginPath();
    g.moveTo(2, 7);
    for (const p of pts) g.lineTo(p[0], p[1]);
    g.strokePath();
    g.fillStyle(0xfdba74, 0.9);
    for (const p of pts) g.fillRect(p[0] - 1, p[1], 2, 1);
    bake("crack-ember", 54, 14);
  }

  // Frost Archive: rime, ice and pale light.
  {
    const r = rng(5150);
    for (let i = 0; i < 34; i++) {
      g.fillStyle(r() > 0.5 ? 0x7dd3fc : 0xbae6fd, 0.05 + r() * 0.11);
      g.fillEllipse(r() * 192, r() * 192, 12 + r() * 34, 8 + r() * 22);
    }
    g.lineStyle(1, 0xbae6fd, 0.22);
    for (let i = 0; i < 9; i++) {
      let x = r() * 192;
      let y = r() * 192;
      g.beginPath();
      g.moveTo(x, y);
      for (let s = 0; s < 4; s++) {
        x += r() * 22 - 11;
        y += r() * 22 - 11;
        g.lineTo(x, y);
      }
      g.strokePath();
    }
    g.fillStyle(0xe0f2fe, 0.5);
    for (let i = 0; i < 20; i++) {
      const x = r() * 192;
      const y = r() * 192;
      g.fillRect(x, y, 1, 1);
      g.fillRect(x - 1, y, 3, 1);
      g.fillRect(x, y - 1, 1, 3);
    }
    bake("floor-frost", 192, 192);
  }

  // Frozen pillar.
  g.fillStyle(0x000000, 0.32);
  g.fillEllipse(22, 74, 38, 8);
  g.fillStyle(0x0b1420, 1);
  g.fillRect(10, 12, 24, 60);
  g.fillStyle(0x123047, 1);
  g.fillRect(9, 10, 24, 60);
  g.fillStyle(0x1e4a63, 1);
  g.fillRect(9, 10, 5, 60);
  g.fillStyle(0x7dd3fc, 0.85);
  g.fillRect(9, 10, 2, 60);
  g.fillStyle(0x0b1420, 1);
  for (let x = 16; x < 32; x += 6) g.fillRect(x, 14, 1, 54);
  g.lineStyle(1, 0xbae6fd, 0.6);
  g.lineBetween(14, 22, 20, 34);
  g.lineBetween(20, 34, 17, 48);
  g.lineBetween(27, 18, 24, 30);
  g.fillStyle(0xdbeafe, 1);
  g.fillEllipse(20, 9, 30, 8);
  g.fillStyle(0x93c5fd, 1);
  g.fillEllipse(20, 12, 30, 4);
  g.fillStyle(0xbae6fd, 1);
  polygon(g, [[12, 68], [16, 68], [14, 76]]);
  polygon(g, [[20, 70], [24, 70], [22, 77]]);
  polygon(g, [[27, 67], [31, 67], [29, 74]]);
  bake("frost-pillar", 44, 78);

  // Ice shard cluster.
  g.fillStyle(0x000000, 0.28);
  g.fillEllipse(14, 39, 24, 4);
  g.fillStyle(0x155e75, 1);
  polygon(g, [[14, 2], [22, 24], [14, 40], [8, 24]]);
  g.fillStyle(0x22d3ee, 1);
  polygon(g, [[14, 2], [14, 40], [8, 24]]);
  g.fillStyle(0xcffafe, 0.9);
  polygon(g, [[14, 4], [11, 24], [14, 34]]);
  g.fillStyle(0x0e7490, 1);
  polygon(g, [[21, 18], [26, 32], [21, 40], [17, 32]]);
  g.fillStyle(0x67e8f9, 0.9);
  polygon(g, [[6, 16], [10, 32], [6, 40], [3, 30]]);
  g.fillStyle(0xffffff, 0.8);
  g.fillRect(13, 6, 1, 5);
  bake("frost-shard", 28, 42);

  // Snow drift.
  g.fillStyle(0x000000, 0.25);
  g.fillEllipse(21, 13, 38, 4);
  g.fillStyle(0x93c5fd, 0.9);
  g.fillEllipse(21, 11, 36, 8);
  g.fillStyle(0xdbeafe, 1);
  g.fillEllipse(18, 9, 28, 7);
  g.fillStyle(0xf0f9ff, 1);
  g.fillEllipse(13, 8, 14, 4);
  bake("frost-drift", 42, 16);

  // Ceiling icicles.
  g.fillStyle(0x0b1420, 1);
  g.fillRect(0, 0, 26, 4);
  g.fillStyle(0x1e4a63, 1);
  g.fillRect(0, 2, 26, 2);
  g.fillStyle(0xbae6fd, 1);
  polygon(g, [[4, 4], [10, 4], [7, 26]]);
  polygon(g, [[12, 4], [18, 4], [14, 32]]);
  polygon(g, [[20, 4], [25, 4], [22, 20]]);
  g.fillStyle(0x7dd3fc, 1);
  polygon(g, [[7, 4], [10, 4], [7, 26]]);
  g.fillStyle(0xeff6ff, 0.7);
  g.fillRect(13, 6, 1, 10);
  bake("frost-icicle", 26, 32);

  // Frozen brazier.
  g.fillStyle(0x000000, 0.35);
  g.fillEllipse(15, 32, 26, 6);
  g.fillStyle(0x0b1420, 1);
  g.fillRect(12, 18, 6, 12);
  g.fillStyle(0x1e4a63, 1);
  g.fillRect(12, 18, 2, 12);
  g.fillStyle(0x123047, 1);
  g.fillEllipse(15, 18, 26, 8);
  g.fillStyle(0x1e4a63, 1);
  g.fillEllipse(15, 16, 24, 7);
  g.fillStyle(0x0b1420, 1);
  g.fillEllipse(15, 15, 16, 4);
  g.fillStyle(0x0891b2, 1);
  g.fillEllipse(15, 14, 12, 4);
  g.fillStyle(0x67e8f9, 1);
  g.fillEllipse(15, 13, 7, 3);
  g.fillStyle(0xcffafe, 0.9);
  polygon(g, [[15, 3], [12, 12], [18, 12]]);
  g.fillStyle(0xe0f2fe, 1);
  polygon(g, [[15, 5], [14, 12], [17, 12]]);
  bake("frost-brazier", 30, 36);

  // Frozen crack.
  {
    const r = rng(311);
    g.lineStyle(1, 0x93c5fd, 0.8);
    g.beginPath();
    g.moveTo(2, 6);
    let x = 2;
    for (let i = 0; i < 7; i++) {
      x += 6;
      g.lineTo(x, 3 + r() * 6);
    }
    g.strokePath();
    g.lineStyle(1, 0xe0f2fe, 0.6);
    g.lineBetween(6, 7, 44, 6);
    g.fillStyle(0xe0f2fe, 0.8);
    for (let i = 0; i < 6; i++) g.fillRect(r() * 46, r() * 10, 1, 1);
    bake("crack-frost", 50, 12);
  }

  // Hollow Choir: wax, porcelain and organ pipes.
  {
    const r = rng(2027);
    for (let i = 0; i < 26; i++) {
      g.fillStyle(r() > 0.5 ? 0xf9a8d4 : 0xfbcfe8, 0.08 + r() * 0.14);
      g.fillEllipse(r() * 192, r() * 192, 10 + r() * 30, 5 + r() * 16);
    }
    for (let i = 0; i < 8; i++) {
      const x = r() * 192;
      const y = r() * 192;
      g.fillStyle(0xfbcfe8, 0.35);
      g.fillEllipse(x, y, 4, 10);
      g.fillStyle(0xf9a8d4, 0.3);
      g.fillEllipse(x, y + 8, 6, 4);
    }
    g.fillStyle(0x2a1020, 0.5);
    for (let i = 0; i < 10; i++) g.fillRect(r() * 192, r() * 192, 1 + r() * 3, 1 + r() * 2);
    bake("floor-wax", 192, 192);
  }

  // Pipe organ.
  g.fillStyle(0x000000, 0.3);
  g.fillEllipse(20, 63, 36, 5);
  g.fillStyle(0x1c0f18, 1);
  g.fillRect(3, 8, 34, 52);
  g.fillStyle(0x2e1727, 1);
  g.fillRect(3, 8, 31, 50);
  g.fillStyle(0x45223a, 1);
  g.fillRect(3, 8, 6, 50);
  [26, 36, 44, 34, 24].forEach((h, i) => {
    const x = 7 + i * 6;
    g.fillStyle(0x1c0f18, 1);
    g.fillRect(x, 56 - h, 6, h + 2);
    g.fillStyle(i % 2 ? 0xf472b6 : 0xc084fc, 1);
    g.fillRect(x + 1, 56 - h, 4, h);
    g.fillStyle(0xfbcfe8, 0.85);
    g.fillRect(x + 1, 56 - h, 1, h - 4);
    g.fillStyle(0x1c0f18, 1);
    g.fillRect(x + 1, 56 - h, 4, 3);
  });
  g.fillStyle(0x1c0f18, 1);
  g.fillRect(1, 56, 38, 8);
  g.fillStyle(0x45223a, 1);
  g.fillRect(1, 56, 38, 2);
  g.fillStyle(0xf472b6, 0.5);
  g.fillRect(3, 61, 34, 1);
  bake("choir-organ", 40, 66);

  // Porcelain mask.
  g.fillStyle(0x000000, 0.25);
  g.fillEllipse(12, 26, 18, 3);
  g.fillStyle(0xf9a8d4, 1);
  g.fillEllipse(12, 13, 18, 20);
  g.fillStyle(0xfbcfe8, 1);
  g.fillEllipse(11, 11, 14, 16);
  g.fillStyle(0x1c0f18, 1);
  g.fillEllipse(7, 12, 5, 7);
  g.fillEllipse(17, 12, 5, 7);
  g.fillStyle(0xc084fc, 1);
  g.fillEllipse(7, 13, 2, 3);
  g.fillEllipse(17, 13, 2, 3);
  g.fillStyle(0x1c0f18, 1);
  g.fillEllipse(12, 20, 4, 3);
  g.fillStyle(0xf472b6, 0.8);
  g.fillEllipse(5, 18, 3, 2);
  g.fillEllipse(19, 18, 3, 2);
  g.lineStyle(1, 0x9d174d, 0.7);
  g.lineBetween(12, 4, 10, 9);
  g.lineBetween(10, 9, 13, 13);
  bake("choir-mask", 24, 28);

  // Candle cluster.
  g.fillStyle(0x000000, 0.3);
  g.fillEllipse(12, 31, 22, 4);
  for (const [x, y, h] of [[6, 26, 10], [12, 24, 14], [18, 27, 8]]) {
    g.fillStyle(0x3b1d33, 1);
    g.fillRect(x - 2, y - h, 5, h);
    g.fillStyle(0xe9d5ff, 1);
    g.fillRect(x - 1, y - h, 3, h);
    g.fillStyle(0xfbcfe8, 1);
    g.fillRect(x - 1, y - h, 1, h);
    g.fillStyle(0x1c0f18, 1);
    g.fillRect(x - 2, y - 2, 5, 3);
    g.fillStyle(0xf472b6, 0.95);
    g.fillEllipse(x, y - h - 3, 4, 6);
    g.fillStyle(0xffe4f1, 1);
    g.fillEllipse(x, y - h - 3, 2, 4);
  }
  g.fillStyle(0xf9a8d4, 0.8);
  g.fillEllipse(8, 30, 8, 3);
  g.fillEllipse(16, 31, 6, 2);
  bake("choir-candles", 24, 34);

  // Open hymnal.
  g.fillStyle(0x000000, 0.25);
  g.fillEllipse(14, 16, 24, 3);
  g.fillStyle(0x2e1727, 1);
  polygon(g, [[2, 8], [14, 5], [26, 8], [26, 16], [14, 13], [2, 16]]);
  g.fillStyle(0xf5e6d3, 1);
  polygon(g, [[4, 7], [14, 4.5], [14, 12], [4, 15]]);
  g.fillStyle(0xfdf6ec, 1);
  polygon(g, [[14, 4.5], [24, 7], [24, 15], [14, 12]]);
  g.lineStyle(1, 0x9d174d, 0.6);
  for (let i = 0; i < 3; i++) {
    g.lineBetween(6, 8 + i * 2, 12, 7 + i * 2);
    g.lineBetween(16, 7 + i * 2, 22, 8 + i * 2);
  }
  g.fillStyle(0xf472b6, 0.8);
  g.fillRect(13, 4, 2, 9);
  bake("choir-hymnal", 28, 18);

  // Wax dribble.
  g.fillStyle(0xf9a8d4, 0.55);
  g.fillEllipse(24, 6, 44, 5);
  g.fillStyle(0xfbcfe8, 0.7);
  g.fillEllipse(14, 6, 10, 3);
  g.fillStyle(0xf472b6, 0.5);
  g.fillEllipse(34, 7, 8, 3);
  g.lineStyle(2, 0xf9a8d4, 0.5);
  g.lineBetween(4, 5, 44, 7);
  bake("crack-wax", 50, 12);

  // The Last Vault: gilding, coin light and idol gold.
  {
    const r = rng(881);
    for (let i = 0; i < 18; i++) {
      g.fillStyle(r() > 0.5 ? 0xffe08a : 0xd4a017, 0.05 + r() * 0.1);
      g.fillEllipse(r() * 192, r() * 192, 10 + r() * 26, 6 + r() * 16);
    }
    g.lineStyle(1, 0xffe08a, 0.18);
    for (let i = 0; i < 8; i++) {
      let x = r() * 192;
      let y = r() * 192;
      g.beginPath();
      g.moveTo(x, y);
      for (let s = 0; s < 4; s++) {
        x += r() * 22 - 11;
        y += r() * 22 - 11;
        g.lineTo(x, y);
      }
      g.strokePath();
    }
    g.fillStyle(0xffe08a, 0.45);
    for (let i = 0; i < 18; i++) g.fillRect(r() * 192, r() * 192, 1 + r() * 2, 1);
    bake("floor-gilt", 192, 192);
  }

  // Golden idol.
  g.fillStyle(0x000000, 0.3);
  g.fillEllipse(17, 58, 30, 6);
  g.fillStyle(0x3a2c10, 1);
  g.fillRect(4, 48, 26, 10);
  g.fillStyle(0x6b5218, 1);
  g.fillRect(4, 48, 26, 3);
  g.fillStyle(0x8a6a1e, 1);
  g.fillRect(2, 52, 30, 3);
  g.fillStyle(0x6b5218, 1);
  polygon(g, [[17, 14], [24, 30], [26, 50], [8, 50], [10, 30]]);
  g.fillStyle(0xd4a017, 1);
  polygon(g, [[17, 15], [22, 30], [23, 49], [11, 49], [12, 30]]);
  g.fillStyle(0xffe08a, 1);
  polygon(g, [[17, 15], [17, 48], [11, 48], [12, 30]]);
  g.fillStyle(0xd4a017, 1);
  g.fillRect(6, 22, 4, 18);
  g.fillRect(24, 22, 4, 18);
  g.fillStyle(0x8a6a1e, 1);
  g.fillRect(27, 10, 2, 42);
  g.fillEllipse(28, 9, 5, 5);
  g.fillStyle(0xd4a017, 1);
  g.fillEllipse(17, 11, 10, 11);
  g.fillStyle(0xffe08a, 1);
  g.fillEllipse(16, 10, 6, 7);
  g.fillStyle(0x6b5218, 1);
  g.fillEllipse(15, 11, 2, 2);
  g.fillEllipse(19, 11, 2, 2);
  g.fillStyle(0xffe08a, 1);
  polygon(g, [[11, 6], [23, 6], [21, 2], [17, 4], [13, 2]]);
  g.fillStyle(0xd4a017, 1);
  g.fillRect(12, 6, 10, 2);
  bake("vault-statue", 34, 62);

  // Gilded urn.
  g.fillStyle(0x000000, 0.28);
  g.fillEllipse(12, 29, 20, 4);
  g.fillStyle(0x6b5218, 1);
  g.fillEllipse(12, 20, 16, 18);
  g.fillStyle(0xd4a017, 1);
  g.fillEllipse(12, 20, 13, 16);
  g.fillStyle(0xffe08a, 1);
  g.fillEllipse(9, 18, 5, 11);
  g.fillStyle(0x8a6a1e, 1);
  g.fillRect(7, 6, 10, 4);
  g.fillStyle(0xd4a017, 1);
  g.fillRect(6, 4, 12, 3);
  g.fillStyle(0xffe08a, 1);
  g.fillRect(6, 4, 12, 1);
  g.fillStyle(0x8a6a1e, 1);
  g.fillRect(4, 12, 16, 2);
  g.fillRect(5, 26, 14, 2);
  g.fillStyle(0xffe08a, 0.9);
  g.fillRect(10, 12, 2, 16);
  bake("vault-urn", 24, 32);

  // Candelabra.
  g.fillStyle(0x000000, 0.3);
  g.fillEllipse(14, 43, 22, 4);
  g.fillStyle(0x6b5218, 1);
  g.fillRect(12, 28, 4, 14);
  g.fillStyle(0xd4a017, 1);
  g.fillRect(13, 26, 2, 16);
  g.fillStyle(0xd4a017, 1);
  g.fillEllipse(14, 40, 14, 5);
  g.fillStyle(0xffe08a, 1);
  g.fillEllipse(14, 39, 10, 3);
  g.lineStyle(2, 0xd4a017, 1);
  g.lineBetween(4, 30, 14, 26);
  g.lineBetween(24, 30, 14, 26);
  g.lineStyle(2, 0x8a6a1e, 1);
  g.lineBetween(4, 30, 4, 24);
  g.lineBetween(24, 30, 24, 24);
  for (const [x, y] of [[4, 22], [14, 18], [24, 22]]) {
    g.fillStyle(0xf5e6d3, 1);
    g.fillRect(x - 1, y, 3, 6);
    g.fillStyle(0xffe08a, 0.95);
    g.fillEllipse(x, y - 2, 3, 5);
    g.fillStyle(0xffffff, 1);
    g.fillEllipse(x, y - 2, 1, 3);
  }
  bake("vault-candelabra", 28, 46);

  // Gilded crack.
  {
    const r = rng(611);
    g.lineStyle(1, 0xffe08a, 0.7);
    g.beginPath();
    g.moveTo(2, 6);
    let x = 2;
    for (let i = 0; i < 7; i++) {
      x += 6;
      g.lineTo(x, 3 + r() * 6);
    }
    g.strokePath();
    g.fillStyle(0xffffff, 0.6);
    for (let i = 0; i < 5; i++) g.fillRect(r() * 46, r() * 10, 1, 1);
    bake("crack-gilt", 50, 12);
  }

  g.destroy();
}
