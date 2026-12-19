// Room dressing: deterministic props, light pools and grime so every vault
// room reads as a place instead of an empty grid. Purely visual - nothing
// here has a physics body.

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

export function decorateRoom(scene, room, theme, floor) {
  const rng = mulberry32(hash(room.key) ^ Math.imul(floor, 2654435761));
  const rand = (a, b) => a + rng() * (b - a);
  const objects = [];
  const add = (obj) => {
    objects.push(obj);
    return obj;
  };

  // Large-scale grime and wear over the tile floor.
  add(
    scene.add
      .tileSprite(VIEW.width / 2, VIEW.height / 2, VIEW.width, VIEW.height, "grime")
      .setDepth(1)
      .setTint(theme.accent)
      .setAlpha(0.09),
  );

  // Soft pool of light over the room's heart.
  add(
    scene.add
      .image(VIEW.width / 2, VIEW.height / 2, "light-pool")
      .setDepth(1)
      .setTint(theme.accent)
      .setAlpha(0.05)
      .setScale(4.2)
      .setBlendMode(ADD()),
  );

  // Floor cracks.
  const cracks = 2 + Math.floor(rng() * 3);
  for (let i = 0; i < cracks; i++) {
    add(
      scene.add
        .image(
          rand(WALL + 60, VIEW.width - WALL - 60),
          rand(WALL + 60, VIEW.height - WALL - 60),
          "crack",
        )
        .setDepth(1)
        .setAngle(rand(0, 360))
        .setAlpha(rand(0.3, 0.55)),
    );
  }

  // Corner braziers: light pool + bowl + flame.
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
        .setTint(0xffb454)
        .setAlpha(0.22)
        .setScale(1.5)
        .setBlendMode(ADD()),
    );
    scene.tweens.add({
      targets: light,
      alpha: 0.13,
      scale: 1.3,
      duration: 900 + rng() * 700,
      yoyo: true,
      repeat: -1,
      delay: i * 130,
    });
    add(scene.add.image(x, y, "brazier").setDepth(3).setScale(1.15));
    const flame = add(
      scene.add
        .image(x, y - 15, "spark")
        .setDepth(4)
        .setTint(0xffc46b)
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
  });

  // Pillars along the top wall.
  const pillars = rng() < 0.55 ? 2 : 1;
  for (let i = 0; i < pillars; i++) {
    add(
      scene.add
        .image(rand(130, VIEW.width - 130), WALL + 38, "pillar")
        .setDepth(2)
        .setAlpha(0.92),
    );
  }

  // A banner on one side wall.
  const side = rng() < 0.5 ? "left" : "right";
  add(
    scene.add
      .image(
        side === "left" ? WALL + 16 : VIEW.width - WALL - 16,
        rand(150, VIEW.height - 150),
        "banner",
      )
      .setDepth(2)
      .setTint(theme.accent)
      .setAlpha(0.6)
      .setFlipX(side === "right")
      .setScale(0.9),
  );

  // Hanging chains from the ceiling edge.
  const chains = 1 + Math.floor(rng() * 3);
  for (let i = 0; i < chains; i++) {
    add(
      scene.add
        .image(rand(WALL + 40, VIEW.width - WALL - 40), WALL + 26, "chain")
        .setDepth(2)
        .setAlpha(0.5)
        .setScale(1, rand(0.5, 1.1)),
    );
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
        .image(x, y, rng() < 0.5 ? "rubble" : "bones")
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
            "coins",
          )
          .setDepth(2)
          .setAngle(rand(-12, 12))
          .setAlpha(0.9),
      );
    }
  }

  return objects;
}
