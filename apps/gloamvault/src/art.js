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

  g.destroy();
}
