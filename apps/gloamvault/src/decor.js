// Room dressing: deterministic props, light pools and grime so every vault
// room reads as a place instead of an empty grid. Each theme has its own set -
// different fixtures, props, floor wear and palette - rather than one set
// recoloured. Purely visual: nothing here has a physics body.

import { VIEW, WALL } from "./config.js";

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ADD = () => Phaser.BlendModes.ADD;

// tint: null, "accent" (the theme's accent colour) or an explicit 0xrrggbb.
const SETS = {
  gloam: {
    overlay: [{ tex: "grime", tint: "accent", alpha: 0.09 }],
    pool: { tint: "accent", alpha: 0.05 },
    cracks: { tex: "crack", count: [2, 4], alpha: [0.3, 0.55], blend: false },
    fixture: {
      tex: "brazier",
      lightTint: 0xffb454,
      flameTint: 0xffc46b,
      lightAlpha: 0.22,
      flameY: -15,
      scale: 1.15,
    },
    topProps: [{ tex: "pillar", scale: [0.9, 1], alpha: [0.85, 0.95] }],
    sideProps: [],
    ceiling: ["chain"],
    banners: ["banner"],
    clutter: ["rubble", "bones"],
    hoard: "coins",
  },
  cinder: {
    overlay: [
      { tex: "floor-ash", tint: null, alpha: 0.55 },
      { tex: "grime", tint: 0x7c2d12, alpha: 0.08 },
    ],
    pool: { tint: 0xea580c, alpha: 0.07 },
    cracks: { tex: "crack-ember", count: [3, 5], alpha: [0.45, 0.8], blend: true },
    fixture: {
      tex: "cinder-vent",
      lightTint: 0xfb923c,
      flameTint: 0xfdba74,
      lightAlpha: 0.26,
      flameY: -12,
      scale: 1.05,
    },
    topProps: [{ tex: "cinder-spike", scale: [0.8, 1.15], alpha: [0.8, 1] }],
    sideProps: [{ tex: "cinder-spike", scale: [0.7, 1], alpha: [0.7, 0.9] }],
    ceiling: [],
    banners: [],
    clutter: ["cinder-ash", "cinder-skull"],
    hoard: "coins",
  },
  frost: {
    overlay: [
      { tex: "floor-frost", tint: null, alpha: 0.6 },
      { tex: "grime", tint: 0x7dd3fc, alpha: 0.06 },
    ],
    pool: { tint: 0xbfe8ff, alpha: 0.07 },
    cracks: { tex: "crack-frost", count: [3, 5], alpha: [0.3, 0.55], blend: false },
    fixture: {
      tex: "frost-brazier",
      lightTint: 0xbfe8ff,
      flameTint: 0xe0f2fe,
      lightAlpha: 0.2,
      flameY: -15,
      scale: 1.1,
    },
    topProps: [{ tex: "frost-pillar", scale: [0.85, 1], alpha: [0.85, 0.95] }],
    sideProps: [{ tex: "frost-shard", scale: [0.8, 1.1], alpha: [0.7, 0.95] }],
    ceiling: ["frost-icicle"],
    banners: ["banner"],
    clutter: ["frost-drift", "frost-shard"],
    hoard: "coins",
  },
  choir: {
    overlay: [
      { tex: "floor-wax", tint: null, alpha: 0.55 },
      { tex: "grime", tint: 0xf472b6, alpha: 0.07 },
    ],
    pool: { tint: 0xf472b6, alpha: 0.07 },
    cracks: { tex: "crack-wax", count: [2, 4], alpha: [0.35, 0.6], blend: false },
    fixture: {
      tex: "choir-candles",
      lightTint: 0xf9a8d4,
      flameTint: 0xfbcfe8,
      lightAlpha: 0.24,
      flameY: -18,
      scale: 1.2,
    },
    topProps: [{ tex: "choir-organ", scale: [0.9, 1.1], alpha: [0.8, 1] }],
    sideProps: [{ tex: "choir-mask", scale: [0.8, 1.1], alpha: [0.5, 0.8] }],
    ceiling: ["chain"],
    banners: ["banner"],
    clutter: ["choir-hymnal", "choir-candles"],
    hoard: "coins",
  },
  vault: {
    overlay: [
      { tex: "floor-gilt", tint: null, alpha: 0.55 },
      { tex: "grime", tint: 0xffe08a, alpha: 0.06 },
    ],
    pool: { tint: 0xffe08a, alpha: 0.06 },
    cracks: { tex: "crack-gilt", count: [2, 4], alpha: [0.35, 0.6], blend: false },
    fixture: {
      tex: "vault-candelabra",
      lightTint: 0xffe08a,
      flameTint: 0xfff3c4,
      lightAlpha: 0.24,
      flameY: -20,
      scale: 1.1,
    },
    topProps: [{ tex: "vault-statue", scale: [0.9, 1.05], alpha: [0.85, 1] }],
    sideProps: [{ tex: "vault-candelabra", scale: [0.8, 1], alpha: [0.7, 0.9] }],
    ceiling: ["chain"],
    banners: ["banner"],
    clutter: ["vault-urn", "coins"],
    hoard: "coins",
  },
};

function setFor(theme) {
  switch (theme.name) {
    case "Cinder Deep":
      return SETS.cinder;
    case "Frost Archive":
      return SETS.frost;
    case "Hollow Choir":
      return SETS.choir;
    case "The Last Vault":
      return SETS.vault;
    default:
      return SETS.gloam;
  }
}

export function decorateRoom(scene, room, theme, floor) {
  const rng = mulberry32(hash(room.key) ^ Math.imul(floor, 2654435761));
  const rand = (a, b) => a + rng() * (b - a);
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const objects = [];
  const add = (obj) => {
    objects.push(obj);
    return obj;
  };
  const set = setFor(theme);
  const tintOf = (tint) => (tint === "accent" ? theme.accent : tint);

  // Floor treatment: theme-specific wear laid over the shared tile.
  for (const layer of set.overlay) {
    const obj = add(
      scene.add
        .tileSprite(VIEW.width / 2, VIEW.height / 2, VIEW.width, VIEW.height, layer.tex)
        .setDepth(1)
        .setAlpha(layer.alpha),
    );
    if (layer.tint) obj.setTint(tintOf(layer.tint));
  }

  // Soft pool of light over the room's heart.
  add(
    scene.add
      .image(VIEW.width / 2, VIEW.height / 2, "light-pool")
      .setDepth(1)
      .setTint(tintOf(set.pool.tint))
      .setAlpha(set.pool.alpha)
      .setScale(4.2)
      .setBlendMode(ADD()),
  );

  // Floor wear: cracks, embers or wax depending on the vault.
  const crackCount = Math.round(rand(set.cracks.count[0], set.cracks.count[1]));
  for (let i = 0; i < crackCount; i++) {
    const obj = add(
      scene.add
        .image(
          rand(WALL + 60, VIEW.width - WALL - 60),
          rand(WALL + 60, VIEW.height - WALL - 60),
          set.cracks.tex,
        )
        .setDepth(1)
        .setAngle(rand(0, 360))
        .setAlpha(rand(set.cracks.alpha[0], set.cracks.alpha[1])),
    );
    if (set.cracks.blend) obj.setBlendMode(ADD());
  }

  // Corner fixtures: light pool + fixture + flame.
  const corners = [
    [WALL + 30, WALL + 24],
    [VIEW.width - WALL - 30, WALL + 24],
    [WALL + 30, VIEW.height - WALL - 26],
    [VIEW.width - WALL - 30, VIEW.height - WALL - 26],
  ];
  corners.forEach(([x, y], i) => {
    const light = add(
      scene.add
        .image(x, y + 12, "light-pool")
        .setDepth(2)
        .setTint(set.fixture.lightTint)
        .setAlpha(set.fixture.lightAlpha)
        .setScale(1.5)
        .setBlendMode(ADD()),
    );
    scene.tweens.add({
      targets: light,
      alpha: set.fixture.lightAlpha * 0.58,
      scale: 1.3,
      duration: 900 + rng() * 700,
      yoyo: true,
      repeat: -1,
      delay: i * 130,
    });
    add(scene.add.image(x, y, set.fixture.tex).setDepth(3).setScale(set.fixture.scale));
    const flame = add(
      scene.add
        .image(x, y + set.fixture.flameY, "spark")
        .setDepth(4)
        .setTint(set.fixture.flameTint)
        .setScale(2.6)
        .setBlendMode(ADD()),
    );
    scene.tweens.add({
      targets: flame,
      scale: 1.7,
      alpha: 0.5,
      duration: 280 + rng() * 220,
      yoyo: true,
      repeat: -1,
    });

    // Something alive: a moth fluttering around the flame.
    const moth = add(
      scene.add
        .image(x + 10, y - 20, "spark")
        .setTint(0xfff3c4)
        .setScale(0.8)
        .setAlpha(0.85)
        .setDepth(5)
        .setBlendMode(ADD()),
    );
    scene.tweens.add({
      targets: moth,
      x: x + (rng() < 0.5 ? 22 : -22),
      y: y - 30,
      duration: 1000 + rng() * 600,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
    scene.tweens.add({
      targets: moth,
      alpha: 0.3,
      duration: 160,
      yoyo: true,
      repeat: -1,
    });
  });

  // Wall props along the top wall.
  const topCount = 1 + Math.floor(rng() * 2);
  for (let i = 0; i < topCount; i++) {
    const prop = pick(set.topProps);
    add(
      scene.add
        .image(rand(130, VIEW.width - 130), WALL + rand(30, 52), prop.tex)
        .setDepth(2)
        .setAlpha(rand(prop.alpha[0], prop.alpha[1]))
        .setScale(rand(prop.scale[0], prop.scale[1]))
        .setFlipX(rng() < 0.5),
    );
  }

  // Props against the side walls.
  for (const prop of set.sideProps) {
    if (rng() < 0.35) continue;
    const side = rng() < 0.5 ? "left" : "right";
    add(
      scene.add
        .image(
          side === "left" ? WALL + 22 : VIEW.width - WALL - 22,
          rand(150, VIEW.height - 150),
          prop.tex,
        )
        .setDepth(2)
        .setAlpha(rand(prop.alpha[0], prop.alpha[1]))
        .setScale(rand(prop.scale[0], prop.scale[1]))
        .setFlipX(side === "right"),
    );
  }

  // A banner on one side wall.
  if (set.banners.length) {
    const side = rng() < 0.5 ? "left" : "right";
    add(
      scene.add
        .image(
          side === "left" ? WALL + 16 : VIEW.width - WALL - 16,
          rand(150, VIEW.height - 150),
          pick(set.banners),
        )
        .setDepth(2)
        .setTint(theme.accent)
        .setAlpha(0.6)
        .setFlipX(side === "right")
        .setScale(0.9),
    );
  }

  // Hanging things from the ceiling edge.
  if (set.ceiling.length) {
    const hangs = 1 + Math.floor(rng() * 3);
    for (let i = 0; i < hangs; i++) {
      add(
        scene.add
          .image(rand(WALL + 40, VIEW.width - WALL - 40), WALL + 26, pick(set.ceiling))
          .setDepth(2)
          .setAlpha(0.5)
          .setScale(1, rand(0.5, 1.1)),
      );
    }
  }

  // Ground clutter near the edges.
  const clutter = 2 + Math.floor(rng() * 3);
  for (let i = 0; i < clutter; i++) {
    const nearTop = rng() < 0.5;
    const x = rand(WALL + 50, VIEW.width - WALL - 50);
    const y = nearTop
      ? rand(WALL + 40, WALL + 110)
      : rand(VIEW.height - WALL - 110, VIEW.height - WALL - 40);
    add(
      scene.add
        .image(x, y, pick(set.clutter))
        .setDepth(2)
        .setAlpha(rand(0.5, 0.8))
        .setFlipX(rng() < 0.5)
        .setAngle(rand(-8, 8)),
    );
  }

  // Treasure rooms get a little hoard in the middle.
  if (room.type === "treasure") {
    for (let i = 0; i < 4; i++) {
      add(
        scene.add
          .image(
            VIEW.width / 2 + rand(-70, 70),
            VIEW.height / 2 + rand(-40, 40),
            set.hoard,
          )
          .setDepth(2)
          .setAngle(rand(-12, 12))
          .setAlpha(0.9),
      );
    }
  }

  return objects;
}
