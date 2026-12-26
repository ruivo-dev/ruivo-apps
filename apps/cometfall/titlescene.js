/**
 * titlescene.js - the pixel-art casino stage drawn behind the title screen.
 *
 * Curtains, sweeping spotlights, a marquee bulb frame, a bobbing slot cabinet
 * with spinning reels, drifting card suits, coins and confetti twinkles. It
 * runs on the same low-res canvas as the game, so the first thing on load is
 * pixel art in the game's own palette instead of a blurred board.
 */

import { drawSlotArt } from "./slotart.js";

const GOLD = "#ffcf4a";
const GOLD_HI = "#ffe9a0";
const GOLD_DK = "#8a5000";
const RED = "#d81f33";
const RED_DK = "#7e0a1a";
const RED_TRIM = "#8a1424";

const SYMBOLS = ["cherry", "bell", "seven", "diamond", "clover", "lemon", "bar"];
const spriteCache = new Map();

function symbolSprite(art, size) {
  const key = `${art}|${size}`;
  let cv = spriteCache.get(key);
  if (cv) return cv;
  if (spriteCache.size > 120) spriteCache.clear();
  const base = document.createElement("canvas");
  base.width = 16;
  base.height = 16;
  drawSlotArt(base, art);
  cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  const g = cv.getContext("2d");
  g.imageSmoothingEnabled = false;
  g.drawImage(base, 0, 0, size, size);
  spriteCache.set(key, cv);
  return cv;
}

const HEART = [".XX.XX.", "XXXXXXX", "XXXXXXX", "XXXXXXX", ".XXXXX.", "..XXX..", "...X..."];
const DIAMOND = ["...X...", "..XXX..", ".XXXXX.", "XXXXXXX", ".XXXXX.", "..XXX..", "...X..."];
const CLUB = ["..XXX..", "..XXX..", "XX.X.XX", "XXXXXXX", "XXXXXXX", ".XX.XX.", "..XXX.."];
const SPADE = ["...X...", "..XXX..", ".XXXXX.", "XXXXXXX", "XXXXXXX", ".XXXXX.", "..X.X.."];
const COIN = [
  "..ooooo..",
  ".oyyyyyo.",
  "oyyYYyyyo",
  "oyyYwYyyo",
  "oyyYwYyyo",
  "oyyYwYyyo",
  "oyyYYyyyo",
  ".oyyyyyo.",
  "..ooooo..",
];
const COIN_PAL = { o: "#7a4200", y: "#ffb220", Y: "#ffd96a", w: "#fff7d6" };

const GLITTER_COLS = ["#ff5a6e", "#ffcf4a", "#62e6ff", "#6bff9e", "#c392ff", "#ffa53c"];
const GLITTER = Array.from({ length: 34 }, (_, i) => ({
  x: ((i * 131 + 17) % 997) / 997,
  y: ((i * 71 + 43) % 991) / 991,
  speed: 1.1 + (i % 5) * 0.3,
  phase: i * 2.17,
  big: i % 4 === 0,
  col: GLITTER_COLS[i % GLITTER_COLS.length],
}));
const SUITS = [
  { x: 0.12, y: 0.3, size: 3, suit: HEART, col: "#ff5a6e", phase: 0.4 },
  { x: 0.87, y: 0.48, size: 4, suit: DIAMOND, col: "#ffcf4a", phase: 1.7 },
  { x: 0.2, y: 0.74, size: 3, suit: CLUB, col: "#c9a0ff", phase: 3.1 },
  { x: 0.8, y: 0.22, size: 3, suit: SPADE, col: "#ffcf4a", phase: 4.4 },
];
const COINS = Array.from({ length: 8 }, (_, i) => ({
  x: i % 2 === 0 ? 0.045 + ((i * 37) % 11) / 100 : 0.84 + ((i * 29) % 10) / 100,
  y: ((i * 131 + 40) % 400) / 400,
  speed: 5 + (i % 3) * 3,
  phase: i * 1.3,
}));

function rgb(r, g, b) {
  return `rgb(${Math.max(0, Math.min(255, r | 0))},${Math.max(0, Math.min(255, g | 0))},${Math.max(0, Math.min(255, b | 0))})`;
}

function drawAscii(ctx, rows, x, y, scale, colors) {
  for (let r = 0; r < rows.length; r += 1) {
    const row = rows[r];
    for (let c = 0; c < row.length; c += 1) {
      const ch = row[c];
      const col = colors?.[ch];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(x + c * scale, y + r * scale, scale, scale);
    }
  }
}

function suitMask(ctx, rows, x, y, scale, col) {
  ctx.fillStyle = col;
  for (let r = 0; r < rows.length; r += 1) {
    for (let c = 0; c < rows[r].length; c += 1) {
      if (rows[r][c] === "X") ctx.fillRect(x + c * scale, y + r * scale, scale, scale);
    }
  }
}

function background(ctx, w, h) {
  const stops = [
    [0.0, [84, 14, 32]],
    [0.35, [48, 9, 22]],
    [0.7, [24, 6, 14]],
    [1.0, [9, 3, 7]],
  ];
  const grad = (t) => {
    for (let i = 0; i < stops.length - 1; i += 1) {
      const [a, ca] = stops[i];
      const [b, cb] = stops[i + 1];
      if (t <= b) {
        const k = (t - a) / (b - a || 1);
        return ca.map((v, j) => v + (cb[j] - v) * k);
      }
    }
    return stops[stops.length - 1][1];
  };
  for (let y = 0; y < h; y += 1) {
    const c = grad(y / h);
    ctx.fillStyle = rgb(c[0], c[1], c[2]);
    ctx.fillRect(0, y, w, 1);
  }
}

function spotlights(ctx, w, h, t) {
  ctx.save();
  for (let i = 0; i < 3; i += 1) {
    const xTop = w * (0.24 + i * 0.26) + Math.sin(t * 0.3 + i * 2.1) * w * 0.04;
    const xBot = w * (0.32 + i * 0.18) + Math.sin(t * 0.22 + i * 1.4) * w * 0.1;
    const spread = w * (0.1 + i * 0.03);
    ctx.fillStyle = i % 2 ? "rgba(255, 206, 110, 0.055)" : "rgba(255, 160, 90, 0.05)";
    ctx.beginPath();
    ctx.moveTo(xTop - 4, 0);
    ctx.lineTo(xTop + 4, 0);
    ctx.lineTo(xBot + spread, h);
    ctx.lineTo(xBot - spread, h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function curtains(ctx, w, h) {
  const bandW = Math.max(24, Math.round(w * 0.11));
  const tieY = Math.round(h * 0.74);
  const folds = [RED_TRIM, "#a1142a", "#4c0714", "#6c0c1c"];
  const drawSide = (x0, dir) => {
    for (let x = 0; x < bandW; x += 1) {
      const strip = Math.floor((dir > 0 ? x : bandW - 1 - x) / 4) % folds.length;
      ctx.fillStyle = folds[strip];
      ctx.fillRect(x0 + dir * x, 0, 1, tieY + (x > bandW - 6 ? 10 : 0));
    }
    // Gold inner edge and a tie-back.
    ctx.fillStyle = GOLD;
    ctx.fillRect(dir > 0 ? x0 + bandW - 2 : x0 - bandW + 1, 0, 2, tieY);
    ctx.fillStyle = GOLD_HI;
    ctx.fillRect(dir > 0 ? x0 + bandW - 2 : x0 - bandW + 1, Math.round(tieY * 0.64), 2, 4);
    ctx.fillStyle = "#3a0610";
    ctx.fillRect(dir > 0 ? x0 + bandW - 4 : x0 - bandW + 2, tieY - 4, 2, 8);
    ctx.fillStyle = GOLD;
    ctx.fillRect(dir > 0 ? x0 + bandW - 8 : x0 - bandW + 4, tieY + 4, 8, 2);
  };
  drawSide(0, 1);
  drawSide(w - 1, -1);

  // Scalloped valance across the top.
  const valH = Math.max(12, Math.round(h * 0.038));
  for (let x = 0; x < w; x += 1) {
    const scallop = Math.round((Math.cos((x / 22) * Math.PI * 2) + 1) * 2);
    const hh = valH - 2 + scallop;
    const strip = Math.floor(x / 4) % folds.length;
    ctx.fillStyle = folds[strip];
    ctx.fillRect(x, 0, 1, hh);
    ctx.fillStyle = GOLD;
    ctx.fillRect(x, hh - 1, 1, 1);
    if (x % 22 === 11) {
      ctx.fillStyle = GOLD_HI;
      ctx.fillRect(x, hh, 2, 3);
    }
  }
}

function floorBand(ctx, w, h) {
  const floorY = Math.round(h * 0.87);
  ctx.fillStyle = "rgba(8, 2, 5, 0.5)";
  ctx.fillRect(0, floorY, w, h - floorY);
  ctx.fillStyle = "rgba(255, 207, 74, 0.28)";
  ctx.fillRect(0, floorY, w, 1);
  // Little gold diamonds along the stage lip.
  for (let x = 8; x < w; x += 18) {
    ctx.fillStyle = "rgba(255, 207, 74, 0.22)";
    ctx.fillRect(x, floorY + 4, 1, 3);
    ctx.fillRect(x - 1, floorY + 5, 3, 1);
  }
}

function marqueeFrame(ctx, w, h, t) {
  const i = 3;
  // Gold outer rail, red inner trim.
  ctx.fillStyle = GOLD;
  ctx.fillRect(i, i, w - i * 2, 2);
  ctx.fillRect(i, h - i - 2, w - i * 2, 2);
  ctx.fillRect(i, i, 2, h - i * 2);
  ctx.fillRect(w - i - 2, i, 2, h - i * 2);
  ctx.fillStyle = RED_TRIM;
  ctx.fillRect(i + 2, i + 2, w - (i + 2) * 2, 1);
  ctx.fillRect(i + 2, h - i - 3, w - (i + 2) * 2, 1);

  const bulbs = [];
  for (let x = i + 8; x < w - i - 8; x += 12) {
    bulbs.push([x, i + 1]);
    bulbs.push([x, h - i - 3]);
  }
  for (let y = i + 8; y < h - i - 8; y += 12) {
    bulbs.push([i + 1, y]);
    bulbs.push([w - i - 3, y]);
  }
  bulbs.forEach(([bx, by], n) => {
    const k = 0.4 + 0.6 * Math.max(0, Math.sin(t * 4.2 - n * 0.55));
    ctx.fillStyle = rgb(92 + k * 160, 52 + k * 190, 18 + k * 120);
    ctx.fillRect(bx, by, 2, 2);
    if (k > 0.85) {
      ctx.fillStyle = "rgba(255, 241, 176, 0.3)";
      ctx.fillRect(bx - 1, by - 1, 4, 4);
    }
  });
}

function drifters(ctx, w, h, t, px) {
  // Card suits floating up the side bands.
  for (const prop of SUITS) {
    const span = h + 90;
    const y = (((prop.y * h - t * 5.5) % span) + span) % span - 45;
    const x = Math.round(prop.x * w + Math.sin(t * 0.35 + prop.phase) * 7);
    ctx.globalAlpha = 0.16;
    suitMask(ctx, prop.suit, x, Math.round(y), prop.size, prop.col);
    ctx.globalAlpha = 1;
  }
  // Gold coins drifting up the outer margins.
  const coinScale = px >= 2 ? 1 : 2;
  for (const c of COINS) {
    const span = h + 30;
    const y = (((c.y * h - t * c.speed) % span) + span) % span - 15;
    const x = Math.round(c.x * w + Math.sin(t * 0.9 + c.phase) * 3);
    ctx.globalAlpha = 0.7;
    drawAscii(ctx, COIN, x, Math.round(y), coinScale, COIN_PAL);
    ctx.globalAlpha = 1;
  }
  // Confetti twinkles across the whole room.
  for (const g of GLITTER) {
    const tw = Math.sin(t * g.speed + g.phase);
    if (tw < 0.35) continue;
    const a = ((tw - 0.35) / 0.65) * 0.55;
    const y = ((g.y * h + t * 2.4) % h + h) % h;
    const x = Math.round(g.x * w + Math.sin(t * 0.5 + g.phase) * 4);
    const yy = Math.round(y);
    ctx.globalAlpha = a;
    ctx.fillStyle = g.col;
    if (g.big) {
      ctx.fillRect(x - 1, yy, 3, 1);
      ctx.fillRect(x, yy - 1, 1, 3);
    } else {
      ctx.fillRect(x, yy, 1, 1);
    }
    ctx.globalAlpha = 1;
  }
}

function slotCabinet(ctx, w, t) {
  const symScale = w >= 500 ? 2 : 3;
  const U = 16 * symScale;
  const winW = U + 6;
  const gap = 4;
  const pad = 8;
  const cabW = winW * 3 + gap * 2 + pad * 2;
  const padTop = 10;
  const padBottom = 8;
  const cabH = winW + padTop + padBottom;
  const cabX = Math.round((w - cabW) / 2);
  const cabY = w >= 500 ? 14 : 34;

  // Drop shadow.
  ctx.fillStyle = "rgba(4, 1, 6, 0.45)";
  ctx.fillRect(cabX + 3, cabY + 4, cabW, cabH);
  // Gold outer frame with clipped pixel corners, red trim, red lacquer face.
  ctx.fillStyle = GOLD;
  ctx.fillRect(cabX + 1, cabY, cabW - 2, cabH);
  ctx.fillRect(cabX, cabY + 1, cabW, cabH - 2);
  ctx.fillStyle = RED_TRIM;
  ctx.fillRect(cabX + 1, cabY + 1, cabW - 2, cabH - 2);
  for (let y = 0; y < cabH - 4; y += 1) {
    const k = y / Math.max(1, cabH - 4);
    const r = 224 - k * 72;
    const g = 36 - k * 22;
    const b = 60 - k * 34;
    ctx.fillStyle = rgb(r, g, b);
    ctx.fillRect(cabX + 2, cabY + 2 + y, cabW - 4, 1);
  }
  ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
  ctx.fillRect(cabX + 3, cabY + 3, cabW - 6, 1);

  // Cabinet marquee lights around the top edge.
  for (let x = cabX + 6, n = 0; x < cabX + cabW - 4; x += 8, n += 1) {
    const k = 0.45 + 0.55 * Math.max(0, Math.sin(t * 5 - n * 0.7));
    ctx.fillStyle = rgb(120 + k * 135, 70 + k * 160, 30 + k * 150);
    ctx.fillRect(x, cabY + 2, 2, 2);
  }

  // Three cream reels with spinning pixel symbols.
  const locking = (t % 9) > 7.2;
  for (let i = 0; i < 3; i += 1) {
    const rx = cabX + pad + i * (winW + gap);
    const ry = cabY + padTop;
    // Reel well.
    ctx.fillStyle = "#1d0a10";
    ctx.fillRect(rx - 1, ry - 1, winW + 2, winW + 2);
    // Cream strip with curved-looking shade bands.
    ctx.fillStyle = "#fff6dc";
    ctx.fillRect(rx, ry, winW, winW);
    ctx.fillStyle = "#d9c59c";
    ctx.fillRect(rx, ry, winW, 4);
    ctx.fillRect(rx, ry + winW - 4, winW, 4);
    ctx.fillStyle = "#eeddba";
    ctx.fillRect(rx, ry + 4, winW, 2);
    ctx.fillRect(rx, ry + winW - 6, winW, 2);
    // Symbol.
    const art = locking ? "seven" : SYMBOLS[Math.floor(t * 7 + i * 2.1) % SYMBOLS.length];
    const bob = locking ? 0 : Math.round(Math.sin(t * 20 + i * 1.7));
    const sprite = symbolSprite(art, U);
    ctx.drawImage(sprite, rx + (winW - U) / 2, ry + (winW - U) / 2 + bob);
    // Gold lock glow when the sevens land.
    if (locking) {
      ctx.strokeStyle = "rgba(255, 207, 74, 0.85)";
      ctx.lineWidth = 1;
      ctx.strokeRect(rx - 0.5, ry - 0.5, winW + 1, winW + 1);
    }
    // Shared red payline.
    ctx.fillStyle = "rgba(255, 60, 70, 0.55)";
    ctx.fillRect(rx, ry + Math.floor(winW / 2), winW, 1);
  }

  // Chrome lever with a red ball on the right side.
  const lx = cabX + cabW + 2;
  const ly = cabY + Math.round(cabH * 0.42);
  ctx.fillStyle = "#aab3c2";
  ctx.fillRect(lx, ly, 2, Math.round(cabH * 0.48));
  ctx.fillStyle = "#eef2fb";
  ctx.fillRect(lx, ly, 1, Math.round(cabH * 0.48));
  const ballX = lx - 1 + Math.round(Math.sin(t * 1.6));
  const ballY = ly - 6;
  ctx.fillStyle = "#a50f1c";
  ctx.fillRect(ballX, ballY + 1, 6, 5);
  ctx.fillRect(ballX + 1, ballY, 4, 7);
  ctx.fillStyle = "#ff3545";
  ctx.fillRect(ballX + 1, ballY + 1, 3, 3);
  ctx.fillStyle = "#ffb4b4";
  ctx.fillRect(ballX + 1, ballY + 1, 1, 1);
}

/**
 * Paint the full title stage onto the low-res game canvas.
 * `px` is the art pixel size in CSS px (used to pick sprite block sizes).
 */
export function drawTitleScene(ctx, { w, h, time, px = 2, calm = false }) {
  const t = calm ? 0 : time;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.imageSmoothingEnabled = false;
  background(ctx, w, h);
  spotlights(ctx, w, h, t);
  floorBand(ctx, w, h);
  curtains(ctx, w, h);
  drifters(ctx, w, h, t, px);
  slotCabinet(ctx, w, t);
  marqueeFrame(ctx, w, h, t);
}
