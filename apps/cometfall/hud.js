/**
 * hud.js - the pixel-art cabinet HUD drawn on the game canvas.
 *
 * Everything here lives on the same low-res canvas as the world, snapped to
 * whole pixels, with a hand-built 5x7 bitmap font and hard-edged lacquer
 * panels (gold frame, red trim, dark face, tiny bulbs) so the readouts feel
 * bolted into the cabinet rather than floated over it in DOM glass.
 *
 * Two layouts are chosen from the logical screen size:
 *   side    - desktop and landscape: score/stage column left, markers right
 *   stacked - portrait phones: compact top bars and a bottom control deck
 * The playfield is never covered: panels sit in the letterbox margins.
 */

import { drawIcon } from "./icons.js";

const CHAR_W = 5;
const CHAR_H = 7;

// 5x7 bitmap font: uppercase, digits and the punctuation the HUD needs.
const FONT = {
  A: [".XXX.", "X...X", "X...X", "XXXXX", "X...X", "X...X", "X...X"],
  B: ["XXXX.", "X...X", "X...X", "XXXX.", "X...X", "X...X", "XXXX."],
  C: [".XXXX", "X....", "X....", "X....", "X....", "X....", ".XXXX"],
  D: ["XXXX.", "X...X", "X...X", "X...X", "X...X", "X...X", "XXXX."],
  E: ["XXXXX", "X....", "X....", "XXXX.", "X....", "X....", "XXXXX"],
  F: ["XXXXX", "X....", "X....", "XXXX.", "X....", "X....", "X...."],
  G: [".XXXX", "X....", "X....", "X..XX", "X...X", "X...X", ".XXXX"],
  H: ["X...X", "X...X", "X...X", "XXXXX", "X...X", "X...X", "X...X"],
  I: ["XXXXX", "..X..", "..X..", "..X..", "..X..", "..X..", "XXXXX"],
  J: ["..XXX", "...X.", "...X.", "...X.", "...X.", "X..X.", ".XX.."],
  K: ["X...X", "X..X.", "X.X..", "XX...", "X.X..", "X..X.", "X...X"],
  L: ["X....", "X....", "X....", "X....", "X....", "X....", "XXXXX"],
  M: ["X...X", "XX.XX", "X.X.X", "X.X.X", "X...X", "X...X", "X...X"],
  N: ["X...X", "XX..X", "X.X.X", "X.X.X", "X..XX", "X...X", "X...X"],
  O: [".XXX.", "X...X", "X...X", "X...X", "X...X", "X...X", ".XXX."],
  P: ["XXXX.", "X...X", "X...X", "XXXX.", "X....", "X....", "X...."],
  Q: [".XXX.", "X...X", "X...X", "X...X", "X.X.X", "X..X.", ".XX.X"],
  R: ["XXXX.", "X...X", "X...X", "XXXX.", "X.X..", "X..X.", "X...X"],
  S: [".XXXX", "X....", "X....", ".XXX.", "....X", "....X", "XXXX."],
  T: ["XXXXX", "..X..", "..X..", "..X..", "..X..", "..X..", "..X.."],
  U: ["X...X", "X...X", "X...X", "X...X", "X...X", "X...X", ".XXX."],
  V: ["X...X", "X...X", "X...X", "X...X", "X...X", ".X.X.", "..X.."],
  W: ["X...X", "X...X", "X...X", "X.X.X", "X.X.X", "XX.XX", "X...X"],
  X: ["X...X", "X...X", ".X.X.", "..X..", ".X.X.", "X...X", "X...X"],
  Y: ["X...X", "X...X", ".X.X.", "..X..", "..X..", "..X..", "..X.."],
  Z: ["XXXXX", "....X", "...X.", "..X..", ".X...", "X....", "XXXXX"],
  0: [".XXX.", "X...X", "X..XX", "X.X.X", "XX..X", "X...X", ".XXX."],
  1: ["..X..", ".XX..", "..X..", "..X..", "..X..", "..X..", ".XXX."],
  2: [".XXX.", "X...X", "....X", "...X.", "..X..", ".X...", "XXXXX"],
  3: ["XXXXX", "...X.", "..X..", "...X.", "....X", "X...X", ".XXX."],
  4: ["...X.", "..XX.", ".X.X.", "X..X.", "XXXXX", "...X.", "...X."],
  5: ["XXXXX", "X....", "XXXX.", "....X", "....X", "X...X", ".XXX."],
  6: ["..XX.", ".X...", "X....", "XXXX.", "X...X", "X...X", ".XXX."],
  7: ["XXXXX", "....X", "...X.", "..X..", ".X...", ".X...", ".X..."],
  8: [".XXX.", "X...X", "X...X", ".XXX.", "X...X", "X...X", ".XXX."],
  9: [".XXX.", "X...X", "X...X", ".XXXX", "....X", "...X.", ".XX.."],
  " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
  ".": [".....", ".....", ".....", ".....", ".....", ".XX..", ".XX.."],
  ",": [".....", ".....", ".....", ".....", ".XX..", ".XX..", "..X.."],
  ":": [".....", ".XX..", ".XX..", ".....", ".XX..", ".XX..", "....."],
  "-": [".....", ".....", ".....", "XXXXX", ".....", ".....", "....."],
  "+": [".....", "..X..", "..X..", "XXXXX", "..X..", "..X..", "....."],
  "/": ["....X", "....X", "...X.", "..X..", ".X...", "X....", "X...."],
  "%": ["XX..X", "XX.X.", "...X.", "..X..", ".X...", ".X.XX", "X..XX"],
  "!": ["..X..", "..X..", "..X..", "..X..", "..X..", ".....", "..X.."],
  "?": [".XXX.", "X...X", "....X", "...X.", "..X..", ".....", "..X.."],
  "#": [".X.X.", "XXXXX", ".X.X.", "XXXXX", ".X.X.", ".....", "....."],
  "*": [".....", "X.X.X", ".XXX.", "XXXXX", ".XXX.", "X.X.X", "....."],
  "'": ["..X..", "..X..", ".....", ".....", ".....", ".....", "....."],
};

const COL = {
  ink: "#fff3d6",
  gold: "#ffcf4a",
  goldHot: "#fff2a8",
  goldDim: "#c98a1e",
  muted: "#d6b48a",
  dim: "#8d6f5a",
  red: "#ff5a5a",
  redHot: "#ff8a93",
  cyan: "#6fe9ff",
  violet: "#c9a0ff",
  green: "#7cf0a0",
  face: "#1a0810",
  trim: "#8a1424",
  barDim: "#35101c",
  inkDark: "#210710",
};

const POPUP_COL = {
  "": COL.ink,
  crit: COL.goldHot,
  ward: COL.redHot,
  crystal: COL.cyan,
  jp: COL.cyan,
};

// ------------------------------------------------------------ little sprites

function makeSprite(rows, colors) {
  const cv = document.createElement("canvas");
  cv.width = rows[0].length;
  cv.height = rows.length;
  const g = cv.getContext("2d");
  for (let y = 0; y < rows.length; y += 1) {
    for (let x = 0; x < rows[y].length; x += 1) {
      const c = colors[rows[y][x]];
      if (!c) continue;
      g.fillStyle = c;
      g.fillRect(x, y, 1, 1);
    }
  }
  return cv;
}

let SPR = null;
function sprites() {
  if (SPR) return SPR;
  const pearl = makeSprite(
    [
      "..ooooo..",
      ".ollwllo.",
      "ollwwlllo",
      "olwlllllo",
      "olllllslo",
      "ollllsslo",
      "ollsssslo",
      ".olssslo.",
      "..ooooo..",
    ],
    { o: "#8a4f10", l: "#ffe7a8", w: "#fffbe8", s: "#e8b25a" },
  );
  const coin = makeSprite(
    [
      "..ooooo..",
      ".oyyyyyo.",
      "oyyYYyyyo",
      "oyyYwYyyo",
      "oyyYwYyyo",
      "oyyYwYyyo",
      "oyyYYyyyo",
      ".oyyyyyo.",
      "..ooooo..",
    ],
    { o: "#7a4200", y: "#ffb220", Y: "#ffd96a", w: "#fff7d6" },
  );
  const star = makeSprite(
    [
      "....s....",
      "...sss...",
      "...sss...",
      "sssWWssss",
      ".sWWWWs..",
      "..sssss..",
      ".sss.sss.",
      ".ss...ss.",
      ".........",
    ],
    { s: "#ffcf4a", W: "#fff2a8" },
  );
  const ward = makeSprite(
    [
      "....k....",
      "...krk...",
      "..krrrk..",
      ".krwrrrk.",
      "krrwwrrrk",
      ".krrwrrk.",
      "..krrrk..",
      "...krk...",
      "....k....",
    ],
    { k: "#7a0a14", r: "#ff4a58", w: "#fff3d6" },
  );
  SPR = { pearl, coin, star, ward };
  return SPR;
}

// ------------------------------------------------------------- text rendering

const glyphs = new Map();
const glyphCache = new Map();

function glyphRows(ch) {
  return FONT[ch] ?? FONT["?"];
}

function glyphSprite(ch, color, scale) {
  const key = `${ch}|${color}|${scale}`;
  let cv = glyphCache.get(key);
  if (cv) return cv;
  if (glyphCache.size > 1200) glyphCache.clear();
  cv = document.createElement("canvas");
  cv.width = CHAR_W * scale;
  cv.height = CHAR_H * scale;
  const g = cv.getContext("2d");
  g.fillStyle = color;
  const rows = glyphRows(ch);
  for (let y = 0; y < CHAR_H; y += 1) {
    const row = rows[y] ?? "";
    for (let x = 0; x < CHAR_W; x += 1) {
      if (row[x] === "X") g.fillRect(x * scale, y * scale, scale, scale);
    }
  }
  if (!glyphs.has(ch)) glyphs.set(ch, rows);
  glyphCache.set(key, cv);
  return cv;
}

function clean(text) {
  return String(text ?? "")
    .toUpperCase()
    .replace(/×/g, "X")
    .replace(/★/g, "*")
    .replace(/[·•]/g, ".")
    .replace(/[—–]/g, "-")
    .replace(/[^A-Z0-9 .,:;!?%+\-/*#']/g, "");
}

function measure(text, scale = 1, tracking = 1) {
  const s = clean(text);
  if (!s.length) return 0;
  return s.length * (CHAR_W * scale) + (s.length - 1) * tracking * scale;
}

function drawText(ctx, text, x, y, opts = {}) {
  const { color = COL.ink, scale = 1, tracking = 1, align = "left", shadow = null, maxWidth = 0 } = opts;
  const s = clean(text);
  if (!s.length) return 0;
  let sc = scale;
  let tr = tracking;
  if (maxWidth > 0) {
    while (sc > 1 && measure(s, sc, tr) > maxWidth) sc -= 1;
    if (measure(s, sc, tr) > maxWidth && tr > 0) tr = 0;
  }
  const w = measure(s, sc, tr);
  let xx = Math.round(x);
  if (align === "center") xx = Math.round(x - w / 2);
  else if (align === "right") xx = Math.round(x - w);
  const yy = Math.round(y);
  const paint = (col, ox, oy) => {
    let cx = xx + ox;
    for (const ch of s) {
      if (ch !== " ") ctx.drawImage(glyphSprite(ch, col, sc), cx, yy + oy);
      cx += CHAR_W * sc + tr * sc;
    }
  };
  if (shadow) paint(shadow, sc, sc);
  paint(color, 0, 0);
  return w;
}

function drawNumber(ctx, value, x, y, maxWidth, { color = COL.gold, scale = 3, align = "left", shadow = null } = {}) {
  const n = Math.max(0, Math.round(value));
  let str = n.toLocaleString("en-US");
  let sc = scale;
  while (sc > 1 && measure(str, sc, 1) > maxWidth) sc -= 1;
  if (measure(str, sc, 1) > maxWidth) {
    if (n >= 1000000) str = `${(n / 1000000).toFixed(1)}M`;
    else if (n >= 10000) str = `${(n / 1000).toFixed(1)}K`;
    else if (n >= 1000) str = `${(n / 1000).toFixed(1)}K`;
    while (sc > 1 && measure(str, sc, 1) > maxWidth) sc -= 1;
  }
  drawText(ctx, str, x, y, { color, scale: sc, align, maxWidth, shadow });
  return sc;
}

// --------------------------------------------------------------- drawing bits

let clock = 0;

function frame(ctx, x, y, w, h, opts = {}) {
  const { border = COL.gold, trim = COL.trim, fill = COL.face, shadow = true } = opts;
  x = Math.round(x);
  y = Math.round(y);
  w = Math.round(w);
  h = Math.round(h);
  if (shadow) {
    ctx.fillStyle = "rgba(5, 1, 6, 0.5)";
    ctx.fillRect(x + 2, y + 3, w, h);
  }
  ctx.fillStyle = border;
  ctx.fillRect(x + 1, y, w - 2, h);
  ctx.fillRect(x, y + 1, w, h - 2);
  ctx.fillStyle = trim;
  ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
  ctx.fillStyle = fill;
  ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
  // Lacquer texture: one slightly lighter scanline every four pixels.
  ctx.fillStyle = "rgba(255, 240, 200, 0.03)";
  for (let yy = y + 5; yy < y + h - 4; yy += 4) ctx.fillRect(x + 3, yy, w - 6, 1);
  // Corner bulbs that twinkle like a cabinet marquee.
  const corners = [
    [x + 3, y + 3],
    [x + w - 4, y + 3],
    [x + 3, y + h - 4],
    [x + w - 4, y + h - 4],
  ];
  corners.forEach(([bx, by], i) => {
    const k = 0.5 + 0.5 * Math.sin(clock * 3.1 + i * 1.9 + x * 0.11 + y * 0.07);
    ctx.fillStyle = k > 0.78 ? "#fff6cf" : border;
    ctx.fillRect(bx, by, 1, 1);
  });
}

function gauge(ctx, x, y, w, h, frac, segments, lit, { dim = COL.barDim, flash = 0 } = {}) {
  x = Math.round(x);
  y = Math.round(y);
  w = Math.round(w);
  ctx.fillStyle = "#0b0307";
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = dim;
  ctx.fillRect(x, y, w, h);
  const f = Math.max(0, Math.min(1, frac));
  const fw = Math.round(f * w);
  if (fw > 0) {
    ctx.fillStyle = flash > 0.25 ? COL.goldHot : lit;
    ctx.fillRect(x, y, fw, h);
    ctx.fillStyle = "rgba(255,255,255,0.3)";
    ctx.fillRect(x, y, fw, 1);
  }
  ctx.fillStyle = "#0b0307";
  for (let i = 1; i < segments; i += 1) ctx.fillRect(x + Math.round((w * i) / segments), y, 1, h);
}

function pip(ctx, x, y, filled, color = COL.gold) {
  const rows = [".XXX.", "XXXXX", "XXXXX", "XXXXX", ".XXX."];
  for (let r = 0; r < rows.length; r += 1) {
    for (let c = 0; c < 5; c += 1) {
      if (rows[r][c] !== "X") continue;
      ctx.fillStyle = filled ? color : "#3a1820";
      ctx.fillRect(x + c, y + r, 1, 1);
    }
  }
}

// -------------------------------------------------------------------- HUD state

let hud = null;
let shownScore = 0;
let jpPrev = 0;
let jpFlash = 0;
let multPrev = 1;
let multPop = 0;
let hotFlash = 0;
let popups = [];
const buildIcons = new Map();

function buildIcon(id) {
  let cv = buildIcons.get(id);
  if (cv) return cv;
  if (buildIcons.size > 120) buildIcons.clear();
  cv = document.createElement("canvas");
  cv.width = 16;
  cv.height = 16;
  try {
    drawIcon(cv, id);
  } catch {
    /* unknown icon: leave empty canvas */
  }
  buildIcons.set(id, cv);
  return cv;
}

function setHUD(s) {
  if (!s) return;
  if (hud && s.score < hud.score) shownScore = s.score;
  if (hud) {
    if (s.jackpot > hud.jackpot + 0.01) jpFlash = 1;
    if (s.mult > hud.mult + 0.01) multPop = 1;
    if (s.hot > 0 && hud.hot <= 0) hotFlash = 1;
  } else {
    shownScore = s.score;
  }
  hud = s;
}

function popup(x, y, text, cls = "") {
  const scale = cls === "crit" ? 2 : 1;
  popups.push({ x: Math.round(x), y: Math.round(y), text, cls, life: 0, max: 0.95, scale });
  if (popups.length > 40) popups.shift();
}

// ------------------------------------------------------------------- side rows

function drawPopups(ctx, dt) {
  for (let i = popups.length - 1; i >= 0; i -= 1) {
    const p = popups[i];
    p.life += dt;
    if (p.life >= p.max) {
      popups.splice(i, 1);
      continue;
    }
    const t = p.life / p.max;
    const rise = Math.round(t * 18);
    const alpha = t > 0.72 ? Math.max(0, 1 - (t - 0.72) / 0.28) : 1;
    ctx.globalAlpha = alpha;
    drawText(ctx, p.text, p.x, p.y - rise, {
      color: POPUP_COL[p.cls] ?? COL.ink,
      scale: p.scale,
      align: "center",
      shadow: COL.inkDark,
    });
    ctx.globalAlpha = 1;
  }
}

// ------------------------------------------------------------- panel contents

function drawScorePanel(ctx, x, y, w, h, compact) {
  frame(ctx, x, y, w, h);
  const cx = x + 6;
  const cw = w - 12;
  const labelY = y + (compact ? 3 : 7);
  drawText(ctx, "SCORE", cx, labelY, { color: COL.gold, scale: 1 });
  const valueY = y + (compact ? 10 : 20);
  const sc = drawNumber(ctx, shownScore, cx, valueY, cw, {
    color: COL.ink,
    scale: compact ? 2 : 3,
    shadow: COL.inkDark,
  });
  void sc;
  const bestY = y + h - (compact ? 10 : 16);
  drawText(ctx, `BEST ${Math.round(hud.best ?? 0).toLocaleString("en-US")}`, cx, bestY, {
    color: hud.bestBeat ? COL.gold : COL.muted,
    scale: 1,
    maxWidth: cw,
  });
  if (hud.bestBeat) {
    const bw = measure("NEW BEST", 1, 1);
    drawText(ctx, "NEW BEST", x + w - 6, bestY, { color: COL.goldHot, scale: 1, align: "right" });
    void bw;
  }
}

function drawWardsPanel(ctx, x, y, w, h, compact) {
  frame(ctx, x, y, w, h);
  const cx = x + 6;
  const icon = sprites().ward;
  const iconY = compact ? y + 9 : y + 13;
  ctx.drawImage(icon, cx, iconY);
  const tx = cx + 13;
  drawText(ctx, "WARDS", tx, y + (compact ? 5 : 7), { color: COL.red, scale: 1 });
  drawText(ctx, String(hud.wards ?? 0), tx, y + (compact ? 14 : 21), {
    color: COL.redHot,
    scale: 2,
    shadow: COL.inkDark,
  });
}

function drawStagePanel(ctx, x, y, w, h, compact) {
  frame(ctx, x, y, w, h);
  const cx = x + 6;
  const cw = w - 12;
  const world = hud.world ?? 1;
  const step = hud.stage ?? 1;
  const boss = (hud.boss ?? 0) > 0 || Boolean(hud.bossName && hud.bossName.length && hud.boss > 0);
  const isBossTable = step === 5;
  const top = compact
    ? `W${world} T${step}/5${isBossTable ? " BOSS" : ""}`
    : `WORLD ${world} . TABLE ${step}/5${isBossTable ? " BOSS" : ""}`;
  drawText(ctx, top, cx, y + (compact ? 3 : 6), { color: COL.gold, scale: 1, maxWidth: cw });
  const name = hud.bossName && (hud.boss > 0 || isBossTable) ? hud.bossName : hud.stageName || "";
  if (compact) {
    drawText(ctx, name, cx, y + 11, { color: COL.ink, scale: 1, maxWidth: cw });
    if (hud.boss > 0) gauge(ctx, cx, y + 20, cw, 2, hud.boss, 10, COL.redHot);
  } else {
    drawText(ctx, name, cx, y + 18, { color: COL.ink, scale: 2, maxWidth: cw, shadow: COL.inkDark });
    if (hud.boss > 0) gauge(ctx, cx, y + 42, cw, 4, hud.boss, 12, COL.redHot);
  }
  void boss;
}

function drawAnomalyPanel(ctx, x, y, w, h) {
  frame(ctx, x, y, w, h, { border: COL.violet, trim: "#3a1a5c" });
  const cx = x + 6;
  drawText(ctx, "TWIST", cx, y + 5, { color: COL.violet, scale: 1 });
  drawText(ctx, hud.anomaly ?? "", cx, y + 15, { color: COL.ink, scale: 1, maxWidth: w - 12 });
}

function drawHintsPanel(ctx, x, y, w, h) {
  frame(ctx, x, y, w, h);
  const cx = x + 6;
  drawText(ctx, "AIM", cx, y + 6, { color: COL.gold });
  drawText(ctx, "DRAG / A-D", cx + 27, y + 6, { color: COL.muted, maxWidth: w - 37 });
  drawText(ctx, "DROP", cx, y + 18, { color: COL.gold });
  drawText(ctx, "CLICK / SPACE", cx + 33, y + 18, { color: COL.muted, maxWidth: w - 43 });
  drawText(ctx, "UPDRAFT", cx, y + 30, { color: COL.gold });
  drawText(ctx, "N", cx + 51, y + 30, { color: COL.muted });
}

function drawMarqueePanel(ctx, x, y, w, h) {
  const sp = sprites();
  if (h < 70) {
    frame(ctx, x, y, w, h, { border: jpFlash > 0.2 || (hud.jackpot ?? 0) >= 100 ? COL.cyan : COL.gold });
    const cx = x + 6;
    const cw = w - 12;
    const rx = x + w - 6;
    ctx.drawImage(sp.pearl, cx, y + 4);
    drawText(ctx, "PEARLS", cx + 12, y + 5, { color: COL.cyan });
    drawText(ctx, `X${hud.comets ?? 0}`, rx, y + 5, { color: hud.comets > 0 ? COL.ink : COL.red, align: "right" });
    ctx.fillStyle = "rgba(255, 207, 74, 0.22)";
    ctx.fillRect(cx, y + 16, cw, 1);
    ctx.drawImage(sp.star, cx, y + 19);
    drawText(ctx, "JACKPOT", cx + 12, y + 20, { color: COL.gold });
    drawText(ctx, `${Math.round(hud.jackpot ?? 0)}%`, rx, y + 20, { color: (hud.jackpot ?? 0) >= 100 ? COL.goldHot : COL.cyan, align: "right" });
    gauge(ctx, cx, y + 31, cw, 4, (hud.jackpot ?? 0) / 100, 10, COL.cyan, { flash: jpFlash });
    ctx.fillStyle = "rgba(255, 207, 74, 0.22)";
    ctx.fillRect(cx, y + 38, cw, 1);
    ctx.drawImage(sp.coin, cx, y + 41);
    drawText(ctx, "POT", cx + 12, y + 42, { color: COL.gold });
    drawNumber(ctx, hud.pot ?? 0, rx, y + 42, cw - 30, { color: COL.gold, scale: 1, align: "right" });
    return;
  }
  frame(ctx, x, y, w, h, { border: jpFlash > 0.2 || (hud.jackpot ?? 0) >= 100 ? COL.cyan : COL.gold });
  const cx = x + 6;
  const cw = w - 12;
  const rx = x + w - 6;
  // Pearls.
  ctx.drawImage(sp.pearl, cx, y + 5);
  drawText(ctx, "PEARLS", cx + 13, y + 6, { color: COL.cyan });
  drawText(ctx, `X${hud.comets ?? 0}`, rx, y + 5, {
    color: hud.comets > 0 ? COL.ink : COL.red,
    scale: 2,
    align: "right",
    shadow: COL.inkDark,
    maxWidth: cw - 44,
  });
  ctx.fillStyle = "rgba(255, 207, 74, 0.22)";
  ctx.fillRect(cx, y + 19, cw, 1);
  // Jackpot.
  ctx.drawImage(sp.star, cx, y + 26);
  drawText(ctx, "JACKPOT", cx + 13, y + 27, { color: COL.gold });
  drawText(ctx, `${Math.round(hud.jackpot ?? 0)}%`, rx, y + 25, {
    color: (hud.jackpot ?? 0) >= 100 ? COL.goldHot : COL.cyan,
    scale: 2,
    align: "right",
    shadow: COL.inkDark,
  });
  gauge(ctx, cx, y + 41, cw, 6, (hud.jackpot ?? 0) / 100, 10, COL.cyan, { flash: jpFlash });
  ctx.fillStyle = "rgba(255, 207, 74, 0.22)";
  ctx.fillRect(cx, y + 53, cw, 1);
  // Pot.
  ctx.drawImage(sp.coin, cx, y + 58);
  drawText(ctx, "POT", cx + 13, y + 60, { color: COL.gold });
  drawNumber(ctx, hud.pot ?? 0, rx, y + 56, cw - 36, { color: COL.gold, scale: 2, align: "right", shadow: COL.inkDark });
  void h;
}

function drawComboPanel(ctx, x, y, w, h) {
  const hot = (hud.hot ?? 0) > 0;
  const border = hot ? COL.goldHot : COL.gold;
  frame(ctx, x, y, w, h, { border });
  const cx = x + 6;
  const cw = w - 12;
  const rx = x + w - 6;
  const mult = hud.mult ?? 1;
  if (h < 70) {
    drawText(ctx, `X${Number(mult.toFixed(1))}`, cx, y + 4, {
      color: hot || multPop > 0.35 ? COL.goldHot : COL.ink,
      scale: 2,
      shadow: COL.inkDark,
      maxWidth: cw * 0.64,
    });
    const tierC = hot ? `HOT ${Math.ceil(hud.hot)}S` : hud.tier || "COMBO";
    drawText(ctx, tierC, rx, y + 6, { color: hot ? COL.goldHot : COL.gold, align: "right", maxWidth: cw * 0.36 });
    drawText(ctx, "COMBO", cx, y + 21, { color: COL.muted });
    gauge(ctx, cx + 38, y + 22, cw - 38, 4, hud.comboFill ?? 0, 4, COL.gold);
    drawText(ctx, hot ? "HOT" : "HEAT", cx, y + 30, { color: hot ? COL.goldHot : COL.muted });
    gauge(ctx, cx + 38, y + 31, cw - 38, 4, hot ? 1 : (hud.heat ?? 0) / 100, 10, hot ? COL.goldHot : COL.gold, {
      flash: hot ? 0.5 + 0.5 * Math.sin(clock * 8) : hotFlash,
    });
    return;
  }
  const flashing = multPop > 0.35;
  drawText(ctx, `X${Number(mult.toFixed(1))}`, cx, y + 7, {
    color: hot ? COL.goldHot : flashing ? COL.goldHot : COL.ink,
    scale: 3,
    shadow: COL.inkDark,
    maxWidth: cw * 0.58,
  });
  const tier = hot ? `HOT X2 ${Math.ceil(hud.hot)}S` : hud.tier || "COMBO";
  drawText(ctx, tier, rx, y + 9, {
    color: hot ? COL.goldHot : COL.gold,
    align: "right",
    maxWidth: cw * 0.42,
  });
  drawText(ctx, "COMBO", cx, y + 34, { color: COL.muted });
  gauge(ctx, cx, y + 45, cw, 5, hud.comboFill ?? 0, 4, COL.gold);
  drawText(ctx, hot ? "HOT STREAK" : "HEAT", cx, y + 56, { color: hot ? COL.goldHot : COL.muted });
  const heatFrac = hot ? 1 : (hud.heat ?? 0) / 100;
  gauge(ctx, cx, y + 67, cw, 5, heatFrac, 10, hot ? COL.goldHot : COL.gold, {
    flash: hot ? 0.5 + 0.5 * Math.sin(clock * 8) : hotFlash,
  });
  void h;
}

function drawPowerupsPanel(ctx, x, y, w, h) {
  frame(ctx, x, y, w, h);
  const cx = x + 6;
  const cw = w - 12;
  drawText(ctx, "POWER-UPS", cx, y + 6, { color: COL.gold });
  ctx.fillStyle = "rgba(255, 207, 74, 0.2)";
  ctx.fillRect(cx, y + 16, cw, 1);
  const build = hud.build ?? [];
  if (!build.length) {
    drawText(ctx, "NONE YET", cx, y + 26, { color: COL.dim });
    return;
  }
  const cellW = 38;
  const cols = Math.max(1, Math.floor(cw / cellW));
  const rows = Math.floor((h - 24) / 20);
  const maxItems = Math.max(0, cols * rows);
  build.slice(0, maxItems).forEach((item, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const ix = cx + col * cellW;
    const iy = y + 22 + row * 20;
    ctx.drawImage(buildIcon(item.id), ix, iy);
    drawText(ctx, `X${item.count}`, ix + 18, iy + 5, { color: COL.ink, scale: 1 });
  });
  if (build.length > maxItems) {
    drawText(ctx, `+${build.length - maxItems} MORE`, cx, y + h - 12, { color: COL.muted });
  }
}

function drawUpdraftPanel(ctx, x, y, w, h) {
  frame(ctx, x, y, w, h);
  const cx = x + 6;
  const n = Math.min(6, hud.nudges ?? 0);
  if (w < 100) {
    // Compact: charge pips only, sitting beside the DOM updraft button.
    for (let i = 0; i < 6; i += 1) pip(ctx, cx + i * 7, y + Math.round((h - 5) / 2), i < n, COL.gold);
    return;
  }
  drawText(ctx, "UPDRAFT", cx, y + 6, { color: COL.gold });
  const pipsX = cx + 46;
  for (let i = 0; i < 6; i += 1) pip(ctx, pipsX + i * 8, y + 8, i < n, COL.gold);
  drawText(ctx, (hud.canNudge ?? false) && n > 0 ? "N" : "", cx, y + 18, { color: COL.muted });
  void h;
}

// ---------------------------------------------------------------- side layout

function drawSide(ctx, Lw, Lh, board) {
  const marginL = board.x0;
  const marginR = Lw - board.x1;
  const compact = Lh < 320;
  const leftW = Math.round(Math.min(166, Math.max(120, marginL - 24)));
  const rightW = Math.round(Math.min(166, Math.max(120, marginR - 24)));
  const leftX = Math.round(Math.max(6, (marginL - leftW) / 2));
  const rightX = Math.round(Math.min(Lw - rightW - 6, board.x1 + (marginR - rightW) / 2));
  const gap = compact ? 4 : 8;

  // Left column: score, wards, stage, twist, controls hint.
  let ly = compact ? 6 : 14;
  const scoreH = compact ? 46 : 72;
  drawScorePanel(ctx, leftX, ly, leftW, scoreH, compact);
  ly += scoreH + gap;
  const wardH = compact ? 30 : 44;
  drawWardsPanel(ctx, leftX, ly, leftW, wardH, compact);
  ly += wardH + gap;
  const stageH = compact ? 46 : 62;
  drawStagePanel(ctx, leftX, ly, leftW, stageH, compact);
  ly += stageH + gap;
  if (hud.anomaly) {
    const aH = compact ? 24 : 28;
    if (ly + aH < Lh - (compact ? 4 : 56)) {
      drawAnomalyPanel(ctx, leftX, ly, leftW, aH);
      ly += aH + gap;
    }
  }
  if (!compact) {
    const hintH = 40;
    drawHintsPanel(ctx, leftX, Lh - hintH - 12, leftW, hintH);
  }

  // Right column: markers, combo, power-ups, updraft pips.
  let ry = compact ? 30 : 36;
  const marqueeH = compact ? 58 : 80;
  drawMarqueePanel(ctx, rightX, ry, rightW, marqueeH);
  ry += marqueeH + gap;
  const comboH = compact ? 40 : 80;
  drawComboPanel(ctx, rightX, ry, rightW, comboH);
  ry += comboH + gap;
  const upH = compact ? 30 : 34;
  const upY = Lh - upH - (compact ? 6 : 12);
  const upW = Math.min(compact ? 64 : 110, rightW);
  const availH = Math.max(0, upY - gap - ry);
  const buildN = (hud.build ?? []).length;
  const cols = Math.max(1, Math.floor((rightW - 12) / 38));
  const wantH = 24 + Math.max(1, Math.ceil(buildN / cols)) * 20 + 4;
  const powerH = Math.min(availH, Math.max(44, wantH));
  if (powerH >= 44) drawPowerupsPanel(ctx, rightX, ry, rightW, powerH);
  drawUpdraftPanel(ctx, rightX, upY, upW, upH);
}

// ------------------------------------------------------------- stacked layout

function drawStacked(ctx, Lw, Lh, board) {
  const sp = sprites();
  const P = 3;
  const topY = 3;
  const topH = 34;
  const wA = Math.round(Math.min(84, Math.max(62, Lw * 0.37)));
  const xA = P;
  const xB = xA + wA + 3;
  const wB = Lw - xB - P;
  drawScorePanel(ctx, xA, topY, wA, topH, true);

  // Panel B: pearls, pot, jackpot. The top two rows stop short of the DOM
  // mute/pause buttons in the top-right corner; the bottom row can use full width.
  frame(ctx, xB, topY, wB, topH);
  const cxB = xB + 4;
  const cwB = wB - 8;
  const safe = Math.max(30, Math.round(Lw * 0.76) - (xB + 4)); // room left of the buttons
  ctx.drawImage(sp.pearl, cxB, topY + 3);
  drawText(ctx, `PEARLS X${hud.comets ?? 0}`, cxB + 11, topY + 4, {
    color: hud.comets > 0 ? COL.ink : COL.red,
    maxWidth: safe - 11,
  });
  ctx.drawImage(sp.coin, cxB, topY + 11);
  drawText(ctx, `POT ${Math.round(hud.pot ?? 0).toLocaleString("en-US")}`, cxB + 11, topY + 12, {
    color: COL.gold,
    maxWidth: safe - 11,
  });
  ctx.drawImage(sp.star, cxB, topY + 19);
  drawText(ctx, `${Math.round(hud.jackpot ?? 0)}%`, cxB + 11, topY + 20, { color: COL.cyan });
  drawText(ctx, "JACKPOT", xB + wB - 5, topY + 20, { color: COL.gold, align: "right" });
  gauge(ctx, cxB, topY + 28, cwB, 3, (hud.jackpot ?? 0) / 100, 10, COL.cyan, { flash: jpFlash });

  // Strip 2: stage (left) and combo (right).
  const y2 = topY + topH + 3;
  const h2 = 25;
  const wC = Math.round(Lw * 0.49);
  const xC = P;
  const xD = xC + wC + 3;
  const wD = Lw - xD - P;
  drawStagePanel(ctx, xC, y2, wC, h2, true);

  const hot = (hud.hot ?? 0) > 0;
  frame(ctx, xD, y2, wD, h2, { border: hot ? COL.goldHot : COL.gold });
  const cxD = xD + 5;
  const cwD = wD - 10;
  const mult = hud.mult ?? 1;
  drawText(ctx, `X${Number(mult.toFixed(1))}`, cxD, y2 + 2, {
    color: hot || multPop > 0.35 ? COL.goldHot : COL.ink,
    scale: 2,
    shadow: COL.inkDark,
    maxWidth: cwD * 0.64,
  });
  const tier = hot ? `HOT ${Math.ceil(hud.hot)}S` : hud.tier || "COMBO";
  drawText(ctx, tier, xD + wD - 5, y2 + 4, { color: hot ? COL.goldHot : COL.gold, align: "right", maxWidth: cwD * 0.38 });
  gauge(ctx, cxD, y2 + 16, cwD, 2, hud.comboFill ?? 0, 4, COL.gold);
  gauge(ctx, cxD, y2 + 19, cwD, 2, hot ? 1 : (hud.heat ?? 0) / 100, 10, hot ? COL.goldHot : COL.gold, {
    flash: hot ? 0.5 + 0.5 * Math.sin(clock * 8) : hotFlash,
  });

  // Twist row: its own reserved band between the HUD and the board, so it can
  // never sit on top of the launcher or the top pegs.
  if (hud.anomaly) {
    const label = "TWIST";
    const value = clean(hud.anomaly);
    const ay = 68;
    frame(ctx, P, ay, Lw - P * 2, 11, { border: COL.violet, trim: "#3a1a5c", shadow: false });
    const lw = measure(label, 1, 1);
    const vw = measure(value, 1, 1);
    const total = lw + 5 + vw;
    const tx = Math.round((Lw - total) / 2);
    drawText(ctx, label, tx, ay + 2, { color: COL.violet });
    drawText(ctx, value, tx + lw + 5, ay + 2, { color: COL.ink, maxWidth: Lw - P * 2 - 12 - lw - 5 });
  }

  // Bottom control deck: sits in the reserved bottom band, clear of the DOM
  // updraft button in the bottom-right corner.
  const deckY = Math.min(Math.round(board.y1) + 4, Lh - 46);
  const deckH = Math.max(46, Lh - deckY - 3);
  frame(ctx, P, deckY, Lw - P * 2, deckH);
  const dcx = P + 5;
  const maxW = Lw - P * 2 - 10;
  drawText(ctx, "AIM DRAG/A-D  DROP SPACE", dcx, deckY + 5, { color: COL.muted, maxWidth: maxW });
  drawText(ctx, "UPDRAFT", dcx, deckY + 15, { color: COL.gold });
  const n = Math.min(6, hud.nudges ?? 0);
  for (let i = 0; i < 6; i += 1) pip(ctx, dcx + 46 + i * 8, deckY + 16, i < n, COL.gold);

  // Owned power-up icons, kept left of the DOM updraft button column.
  const build = hud.build ?? [];
  if (build.length) {
    const btnLeft = Lw - 62;
    const avail = Math.max(18, btnLeft - dcx);
    const cell = 18;
    const maxIcons = Math.max(1, Math.floor(avail / cell));
    const iconsY = deckY + 25;
    build.slice(0, maxIcons).forEach((item, i) => {
      const ix = dcx + i * cell;
      ctx.drawImage(buildIcon(item.id), ix, iconsY);
      drawText(ctx, `X${item.count}`, ix + 8, iconsY + 17, { color: COL.ink, scale: 1, align: "center", tracking: 0 });
    });
    if (build.length > maxIcons) {
      drawText(ctx, `+${build.length - maxIcons}`, dcx + maxIcons * cell, iconsY + 5, { color: COL.muted });
    }
  }
  void sp;
}

// ---------------------------------------------------------------------- entry

function draw(ctx, env) {
  if (!hud) return;
  const { w, h, u, dt = 0.016, time = 0, board } = env;
  clock = time;

  // Ease the score and decay the little feedback timers.
  if (hud.score < shownScore) shownScore = hud.score;
  else if (shownScore < hud.score) {
    const diff = hud.score - shownScore;
    shownScore = Math.min(hud.score, shownScore + Math.max(1, diff * 0.22 + diff * dt * 6));
  }
  jpFlash = Math.max(0, jpFlash - dt * 3.2);
  multPop = Math.max(0, multPop - dt * 5);
  hotFlash = Math.max(0, hotFlash - dt * 1.6);
  jpPrev = hud.jackpot ?? 0;
  multPrev = hud.mult ?? 1;

  const { Lw, Lh, side } = hudMetrics(w, h, u);

  ctx.save();
  ctx.scale(u, u);
  ctx.imageSmoothingEnabled = false;
  if (side) drawSide(ctx, Lw, Lh, board);
  else drawStacked(ctx, Lw, Lh, board);
  drawPopups(ctx, dt);
  ctx.restore();
}

/**
 * Where the HUD lives and how much of the viewport the playfield may use.
 * Paddings are in HUD logical units: the view fits the board inside them, so
 * panels never sit on top of the board, the launcher or the pegs.
 */
export function hudMetrics(w, h, u) {
  const Lw = Math.floor(w / u);
  const Lh = Math.floor(h / u);
  const side = Lw >= 300 && Lw >= Lh * 1.15;
  if (side) {
    const margin = Math.min(196, Math.max(112, Math.round(Lw * 0.30)));
    return { Lw, Lh, side: true, pad: { top: 0, bottom: 0, left: margin, right: margin } };
  }
  return { Lw, Lh, side: false, pad: { top: 82, bottom: 58, left: 2, right: 2 } };
}

export function createHud() {
  return { setHUD, popup, draw };
}
