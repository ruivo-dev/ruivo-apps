/**
 * slotart.js - 16x16 pixel-art slot symbols (cherry, bell, lemon, clover,
 * diamond, BAR, Lucky 7) shared by the stage slot cabinet and the title scene.
 */

// ------------------------------------------------------------ slot art
// 16x16 pixel-art slot symbols, classic machine colours on a cream reel.

const PAL = {
  ink: "#2a0c12",
  white: "#ffffff",
  cream: "#fff6dc",
  red: "#ff3545",
  redDark: "#a50f1c",
  redLight: "#ff8a93",
  green: "#31d96a",
  greenDark: "#0d7d35",
  greenLight: "#9bffb6",
  gold: "#ffb220",
  goldDark: "#b56b00",
  goldLight: "#ffe58a",
  yellow: "#ffe14a",
  yellowDark: "#c99a00",
  cyan: "#62e6ff",
  cyanDark: "#1487b0",
  cyanLight: "#c9f8ff",
  black: "#1a0a10",
};

function slotDisc(g, col, cx, cy, r) {
  g.fillStyle = col;
  for (let dy = -r; dy <= r; dy += 1) {
    for (let dx = -r; dx <= r; dx += 1) {
      if (dx * dx + dy * dy <= r * r + 0.6) g.fillRect(cx + dx, cy + dy, 1, 1);
    }
  }
}

function slotOval(g, col, cx, cy, rx, ry) {
  g.fillStyle = col;
  for (let dy = -ry; dy <= ry; dy += 1) {
    for (let dx = -rx; dx <= rx; dx += 1) {
      if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1.02) g.fillRect(cx + dx, cy + dy, 1, 1);
    }
  }
}

function slotPx(g, col, x, y, w = 1, h = 1) {
  g.fillStyle = col;
  g.fillRect(x, y, w, h);
}

function slotRows(g, col, rows) {
  g.fillStyle = col;
  for (const [y, x0, x1] of rows) g.fillRect(x0, y, x1 - x0 + 1, 1);
}

function slotLine(g, col, x0, y0, x1, y1, thick = 1) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  g.fillStyle = col;
  for (let i = 0; i <= steps; i += 1) {
    const x = Math.round(x0 + ((x1 - x0) * i) / steps);
    const y = Math.round(y0 + ((y1 - y0) * i) / steps);
    g.fillRect(x, y, thick, thick);
  }
}

export const SLOT_ART = {
  cherry(g) {
    slotLine(g, PAL.greenDark, 8, 1, 4, 6, 2);
    slotLine(g, PAL.green, 8, 1, 11, 6, 1);
    slotPx(g, PAL.green, 9, 1, 3, 2);
    slotPx(g, PAL.greenLight, 9, 1, 2, 1);
    slotDisc(g, PAL.redDark, 4, 10, 4);
    slotDisc(g, PAL.redDark, 11, 10, 4);
    slotDisc(g, PAL.red, 4, 10, 3);
    slotDisc(g, PAL.red, 11, 10, 3);
    slotPx(g, PAL.redLight, 2, 8, 2, 2);
    slotPx(g, PAL.redLight, 9, 8, 2, 2);
    slotPx(g, PAL.white, 2, 8, 1, 1);
    slotPx(g, PAL.white, 9, 8, 1, 1);
  },
  bell(g) {
    slotRows(g, PAL.goldDark, [
      [2, 7, 8], [3, 6, 9], [4, 6, 9], [5, 5, 10], [6, 5, 10], [7, 4, 11],
      [8, 4, 11], [9, 3, 12], [10, 3, 12], [11, 2, 13], [12, 1, 14], [13, 1, 14],
    ]);
    slotRows(g, PAL.gold, [
      [3, 7, 8], [4, 7, 8], [5, 6, 9], [6, 6, 9], [7, 5, 10], [8, 5, 10],
      [9, 4, 11], [10, 4, 11], [11, 3, 12], [12, 2, 13],
    ]);
    slotRows(g, PAL.goldLight, [[12, 2, 13], [5, 6, 7], [6, 6, 7], [7, 5, 6]]);
    slotPx(g, PAL.white, 6, 5, 1, 1);
    slotDisc(g, PAL.goldDark, 8, 14, 1);
    slotPx(g, PAL.gold, 8, 14, 1, 1);
  },
  lemon(g) {
    slotPx(g, PAL.greenDark, 10, 2, 3, 1);
    slotPx(g, PAL.green, 10, 2, 2, 1);
    slotPx(g, PAL.greenDark, 12, 3, 1, 2);
    slotOval(g, PAL.yellowDark, 8, 9, 6, 4);
    slotPx(g, PAL.yellowDark, 1, 8, 1, 2);
    slotPx(g, PAL.yellowDark, 14, 8, 1, 2);
    slotOval(g, PAL.yellow, 8, 9, 5, 3);
    slotPx(g, PAL.yellow, 1, 9, 2, 1);
    slotPx(g, PAL.yellow, 13, 9, 2, 1);
    slotPx(g, PAL.white, 5, 7, 2, 1);
    slotPx(g, PAL.white, 5, 8, 1, 1);
  },
  clover(g) {
    slotLine(g, PAL.greenDark, 8, 9, 8, 14, 2);
    slotPx(g, PAL.green, 8, 9, 1, 5);
    for (const [cx, cy] of [[5, 5], [11, 5], [5, 9], [11, 9]]) slotDisc(g, PAL.greenDark, cx, cy, 3);
    for (const [cx, cy] of [[5, 5], [11, 5], [5, 9], [11, 9]]) slotDisc(g, PAL.green, cx, cy, 2);
    slotPx(g, PAL.greenLight, 4, 4, 1, 1);
    slotPx(g, PAL.greenLight, 10, 4, 1, 1);
    slotPx(g, PAL.greenLight, 4, 8, 1, 1);
    slotPx(g, PAL.greenLight, 10, 8, 1, 1);
    slotPx(g, PAL.goldLight, 7, 11, 2, 2);
  },
  diamond(g) {
    slotRows(g, PAL.cyanDark, [
      [2, 5, 10], [3, 4, 11], [4, 3, 12], [5, 2, 13], [6, 3, 12], [7, 4, 11],
      [8, 5, 10], [9, 6, 9], [10, 7, 8],
    ]);
    slotRows(g, PAL.cyan, [
      [3, 5, 10], [4, 4, 11], [5, 3, 12], [6, 4, 11], [7, 5, 10], [8, 6, 9],
    ]);
    slotRows(g, PAL.cyanLight, [[3, 5, 8], [4, 4, 7], [5, 3, 5]]);
    slotPx(g, PAL.white, 5, 3, 2, 1);
    slotPx(g, PAL.white, 4, 4, 1, 1);
    slotPx(g, PAL.cyanDark, 9, 6, 2, 1);
    slotPx(g, PAL.cyanDark, 7, 7, 2, 1);
  },
  bar(g) {
    slotPx(g, PAL.gold, 0, 3, 16, 10);
    slotPx(g, PAL.goldLight, 1, 4, 14, 1);
    slotPx(g, PAL.goldDark, 1, 12, 14, 1);
    slotPx(g, PAL.black, 1, 5, 14, 7);
    const glyphs = {
      B: ["11.", "1.1", "11.", "1.1", "11."],
      A: [".1.", "1.1", "111", "1.1", "1.1"],
      R: ["11.", "1.1", "11.", "1.1", "1.1"],
    };
    const letters = ["B", "A", "R"];
    letters.forEach((letter, li) => {
      const rows = glyphs[letter];
      for (let y = 0; y < rows.length; y += 1) {
        for (let x = 0; x < 3; x += 1) {
          if (rows[y][x] === "1") slotPx(g, PAL.goldLight, 2 + li * 4 + x, 6 + y, 1, 1);
        }
      }
    });
  },
  seven(g) {
    const outer = [
      [1, 3, 12],
      [2, 2, 13], [3, 2, 13], [4, 2, 13],
      [5, 10, 13], [6, 9, 12], [7, 9, 12], [8, 8, 11],
      [9, 8, 11], [10, 7, 10], [11, 6, 9], [12, 6, 9],
      [13, 5, 8], [14, 5, 8],
    ];
    slotRows(g, PAL.gold, outer);
    const inner = [
      [2, 4, 11], [3, 3, 12], [4, 3, 12],
      [5, 11, 12], [6, 10, 11], [7, 10, 11], [8, 9, 10],
      [9, 9, 10], [10, 8, 9], [11, 7, 8], [12, 7, 8],
      [13, 6, 7],
    ];
    slotRows(g, PAL.red, inner);
    slotRows(g, PAL.redLight, [[2, 4, 6], [3, 3, 4]]);
    slotPx(g, PAL.white, 4, 2, 1, 1);
  },
};

export function drawSlotArt(cv, art) {
  if (!cv) return;
  const g = cv.getContext("2d");
  g.clearRect(0, 0, 16, 16);
  SLOT_ART[art]?.(g);
}
