/**
 * icons.js - 16x16 pixel art for the upgrade sigils.
 *
 * Each icon is authored from a few hand-placed primitives on a 16x16 grid
 * (discs, lines, rings, sparks) and gets one automatic selective outline, the
 * same way a pixel artist would ink a sprite. The grid is cached and painted
 * onto a canvas with image-rendering: pixelated, so one icon serves the draft
 * cards and the tiny build chips.
 */

export const SIZE = 16;

export const PALETTE = {
  o: "#0a0710", // ink outline
  s: "#301826", // deep shadow
  t: "#5c2a3a", // muted plum
  a: "#5ce1e6", // teal accent
  b: "#c9f7f4", // pale teal
  w: "#ffcf4a", // warm gold
  W: "#fff2d4", // warm highlight
  p: "#ff5a5a", // vivid red
  P: "#ffb4b4", // pale red
  v: "#b06bff", // violet
  g: "#ffd23f", // gold
  G: "#fff6c2", // pale gold
  e: "#6bff9e", // green
};

function line(api, x0, y0, x1, y1, c) {
  let dx = Math.abs(x1 - x0);
  let dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    api.set(x0, y0, c);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

export const ICONS = {
  comet: (api) => {
    // Twin pearl: a bright pearl with a long tail.
    line(api, 13, 2, 7, 8, "t");
    line(api, 12, 3, 6, 9, "a");
    line(api, 11, 4, 7, 8, "b");
    api.disc(5, 11, 3, "w");
    api.set(4, 10, "W");
    api.set(4, 11, "W");
    api.set(3, 11, "W");
  },
  nudge: (api) => {
    // A current pushing right.
    for (const y of [5, 11]) {
      api.set(2, y, "a");
      api.set(3, y - 1, "b");
      api.set(4, y, "a");
      api.set(5, y - 1, "b");
      api.set(6, y, "a");
    }
    line(api, 8, 8, 13, 8, "g");
    api.set(12, 6, "g");
    api.set(13, 7, "g");
    api.set(13, 8, "g");
    api.set(13, 9, "g");
    api.set(12, 10, "g");
  },
  bounce: (api) => {
    // A pearl about to bounce off a springy reef shelf.
    api.arc(8, 8, 5, "a", 0, Math.PI);
    api.arc(8, 8, 3, "t", 0, Math.PI);
    api.disc(8, 2, 2, "w");
    api.set(7, 1, "W");
  },
  radius: (api) => {
    // One pearl grown heavy beside a small one.
    api.disc(6, 6, 4, "a");
    api.set(4, 4, "b");
    api.set(5, 4, "b");
    api.set(4, 5, "b");
    api.disc(12, 12, 2, "t");
    api.set(11, 11, "b");
  },
  score: (api) => {
    api.diamond(8, 8, 6, "a");
    api.diamond(8, 8, 4, "b");
    api.diamond(8, 8, 2, "W");
    api.set(8, 2, "W");
  },
  keep: (api) => {
    // A pearl draining, its light staying behind as a dome.
    api.disc(8, 11, 2, "w");
    api.set(7, 10, "W");
    api.arc(8, 11, 4, "a", Math.PI, Math.PI * 2);
    api.arc(8, 11, 6, "t", Math.PI, Math.PI * 2);
    api.set(8, 4, "g");
    api.set(8, 3, "G");
  },
  magnet: (api) => {
    // Horseshoe magnet.
    api.rect(3, 3, 3, 9, "p");
    api.rect(10, 3, 3, 9, "p");
    api.rect(3, 10, 10, 3, "p");
    api.rect(3, 3, 3, 3, "a");
    api.rect(10, 3, 3, 3, "a");
    api.rect(3, 12, 3, 2, "b");
    api.rect(10, 12, 3, 2, "b");
    api.set(5, 5, "P");
    api.set(12, 5, "P");
  },
  chain: (api) => {
    // Lightning bolt.
    const bolt = [[10, 1], [5, 8], [8, 8], [6, 14], [12, 6], [9, 6], [12, 1]];
    for (let i = 0; i < bolt.length - 1; i += 1) {
      line(api, bolt[i][0], bolt[i][1], bolt[i + 1][0], bolt[i + 1][1], "g");
    }
    api.set(8, 4, "G");
    api.set(7, 10, "G");
  },
  multiball: (api) => {
    api.disc(8, 3, 2, "w");
    api.set(7, 2, "W");
    line(api, 7, 5, 4, 10, "a");
    line(api, 9, 5, 12, 10, "a");
    api.disc(4, 12, 2, "b");
    api.disc(12, 12, 2, "b");
  },
  ward: (api) => {
    api.ring(8, 8, 3, "p");
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      const x = Math.round(8 + Math.cos(a) * 5);
      const y = Math.round(8 + Math.sin(a) * 5);
      api.set(x, y, "P");
      const x2 = Math.round(8 + Math.cos(a) * 6.5);
      const y2 = Math.round(8 + Math.sin(a) * 6.5);
      api.set(x2, y2, "p");
    }
    api.disc(8, 8, 1, "P");
    // A crack through it: the ward is breakable.
    line(api, 10, 5, 7, 9, "o");
    line(api, 7, 9, 9, 12, "o");
  },
  crit: (api) => {
    api.spark(8, 8, 6, "g");
    api.spark(8, 8, 3, "G");
    api.set(8, 8, "W");
    api.set(3, 3, "a");
    api.set(13, 3, "a");
    api.set(3, 13, "a");
    api.set(13, 13, "a");
  },
  slow: (api) => {
    api.rect(4, 2, 8, 1, "a");
    api.rect(4, 13, 8, 1, "a");
    line(api, 4, 3, 11, 12, "t");
    line(api, 11, 3, 4, 12, "t");
    api.disc(8, 11, 2, "g");
    api.set(7, 10, "G");
  },
  prism: (api) => {
    line(api, 7, 2, 3, 12, "b");
    line(api, 9, 2, 13, 12, "b");
    line(api, 3, 12, 13, 12, "b");
    line(api, 8, 1, 8, 5, "W");
    line(api, 13, 9, 15, 6, "p");
    line(api, 13, 10, 15, 10, "g");
    line(api, 13, 11, 15, 14, "a");
  },
  jackpot: (api) => {
    api.ring(8, 8, 6, "a");
    api.ring(8, 8, 5, "t");
    api.star(8, 8, 5, "g");
    api.set(8, 8, "G");
  },
  echo: (api) => {
    api.arc(3, 8, 3, "b", -0.9, 0.9);
    api.arc(3, 8, 6, "a", -0.9, 0.9);
    api.arc(3, 8, 9, "t", -0.9, 0.9);
    api.set(3, 8, "W");
  },
  luck: (api) => {
    api.disc(8, 8, 6, "g");
    api.disc(11, 5, 6, ".");
    api.spark(12, 12, 3, "G");
    api.set(12, 12, "W");
  },
  bombard: (api) => {
    // A bomb with a lit fuse.
    api.disc(7, 10, 4, "t");
    api.disc(7, 10, 3, "p");
    api.rect(8, 3, 2, 4, "s");
    api.spark(12, 3, 3, "w");
    api.set(12, 3, "W");
    api.set(6, 9, "P");
    api.spark(13, 11, 2, "a");
  },
  secondwind: (api) => {
    // A looping return arrow.
    api.arc(8, 8, 6, "a", -2.4, 1.1);
    api.arc(8, 8, 4, "t", -2.4, 1.1);
    api.set(4, 4, "b");
    api.set(3, 5, "b");
    api.set(4, 5, "b");
    api.set(12, 12, "b");
  },
  slots: (api) => {
    // Three slot reels with a golden middle line.
    api.rect(2, 3, 3, 10, "t");
    api.rect(6, 3, 4, 10, "v");
    api.rect(11, 3, 3, 10, "t");
    api.rect(2, 7, 12, 2, "w");
    api.set(7, 5, "W");
    api.set(9, 5, "G");
    api.set(7, 11, "b");
    api.set(9, 11, "b");
  },
  triple: (api) => {
    // Three pearls spreading in a fan.
    api.disc(8, 3, 2, "w");
    api.set(7, 2, "W");
    line(api, 7, 6, 4, 10, "a");
    line(api, 9, 6, 12, 10, "a");
    api.disc(3, 12, 2, "b");
    api.disc(8, 12, 2, "g");
    api.disc(13, 12, 2, "b");
    api.set(3, 11, "W");
    api.set(8, 11, "G");
    api.set(13, 11, "W");
  },
  blast: (api) => {
    // Rising shock rings from an updraft.
    api.arc(8, 11, 5, "a", Math.PI * 1.08, Math.PI * 1.92);
    api.arc(8, 11, 3, "b", Math.PI * 1.1, Math.PI * 1.9);
    api.spark(8, 3, 4, "w");
    api.set(8, 11, "W");
    api.set(4, 5, "b");
    api.set(12, 5, "b");
  },
  wardchain: (api) => {
    // Two linked ward rings, cracked at the join.
    api.ring(5, 8, 3, "p");
    api.ring(11, 8, 3, "a");
    line(api, 7, 8, 9, 8, "g");
    api.set(8, 8, "W");
    api.set(4, 5, "P");
    api.set(12, 11, "b");
  },
  pairup: (api) => {
    // A pair of matching slot gems.
    api.diamond(6, 8, 4, "a");
    api.diamond(10, 8, 4, "b");
    api.diamond(8, 8, 1, "W");
    api.spark(13, 3, 2, "g");
  },
  heal: (api) => {
    api.disc(5, 5, 3, "p");
    api.disc(11, 5, 3, "p");
    api.triangle(8, 13, 2, 6, 14, 6, "p");
    api.set(4, 4, "P");
    api.set(3, 5, "P");
    api.set(5, 3, "P");
    api.set(8, 7, "P");
  },
};

/** Selective outline: transparent pixels next to art get the ink colour. */
function outline(grid) {
  const out = grid.map((row) => [...row]);
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      if (grid[y][x] !== ".") continue;
      let touching = false;
      for (let dy = -1; dy <= 1 && !touching; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) continue;
          if (grid[ny][nx] !== ".") { touching = true; break; }
        }
      }
      if (touching) out[y][x] = "o";
    }
  }
  return out;
}

const cache = new Map();

/** The 16x16 grid for an icon, as an array of 16 strings. */
export function iconGrid(id) {
  if (cache.has(id)) return cache.get(id);
  const draw = ICONS[id] ?? ICONS.comet;
  const grid = Array.from({ length: SIZE }, () => Array(SIZE).fill("."));
  const api = {
    set(x, y, c) {
      if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
      grid[y][x] = c;
    },
    disc(cx, cy, r, c) {
      for (let y = -r; y <= r; y += 1) {
        for (let x = -r; x <= r; x += 1) {
          if (x * x + y * y <= r * r + r * 0.4) api.set(cx + x, cy + y, c);
        }
      }
    },
    ring(cx, cy, r, c) {
      for (let i = 0; i < 64; i += 1) {
        const a = (i / 64) * Math.PI * 2;
        api.set(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), c);
      }
    },
    rect(x, y, w, h, c) {
      for (let j = 0; j < h; j += 1) for (let i = 0; i < w; i += 1) api.set(x + i, y + j, c);
    },
    line(x0, y0, x1, y1, c) {
      line(api, x0, y0, x1, y1, c);
    },
    diamond(cx, cy, r, c) {
      for (let y = -r; y <= r; y += 1) {
        for (let x = -r; x <= r; x += 1) if (Math.abs(x) + Math.abs(y) <= r) api.set(cx + x, cy + y, c);
      }
    },
    spark(cx, cy, r, c) {
      line(api, cx, cy - r, cx, cy + r, c);
      line(api, cx - r, cy, cx + r, cy, c);
    },
    star(cx, cy, r, c) {
      line(api, cx, cy - r, cx, cy + r, c);
      line(api, cx - r, cy, cx + r, cy, c);
      const d = Math.round(r * 0.6);
      line(api, cx - d, cy - d, cx + d, cy + d, c);
      line(api, cx + d, cy - d, cx - d, cy + d, c);
    },
    arc(cx, cy, r, c, a0, a1) {
      const steps = 40;
      for (let i = 0; i <= steps; i += 1) {
        const a = a0 + (a1 - a0) * (i / steps);
        api.set(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), c);
      }
    },
    triangle(x0, y0, x1, y1, x2, y2, c) {
      const minY = Math.min(y0, y1, y2);
      const maxY = Math.max(y0, y1, y2);
      for (let y = minY; y <= maxY; y += 1) {
        const hits = [];
        const edges = [[x0, y0, x1, y1], [x1, y1, x2, y2], [x2, y2, x0, y0]];
        for (const [ax, ay, bx, by] of edges) {
          if ((ay <= y && by > y) || (by <= y && ay > y)) hits.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
        }
        if (hits.length >= 2) {
          const from = Math.round(Math.min(...hits));
          const to = Math.round(Math.max(...hits));
          for (let x = from; x <= to; x += 1) api.set(x, y, c);
        }
      }
    },
  };
  draw(api);
  const rows = outline(grid).map((row) => row.join(""));
  cache.set(id, rows);
  return rows;
}

/** Paint an icon onto a canvas (the canvas keeps its 16x16 backing store). */
export function drawIcon(canvas, id) {
  const ctx = canvas.getContext("2d");
  const rows = iconGrid(id);
  ctx.clearRect(0, 0, SIZE, SIZE);
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const ch = rows[y][x];
      if (ch === ".") continue;
      ctx.fillStyle = PALETTE[ch];
      ctx.fillRect(x, y, 1, 1);
    }
  }
}
