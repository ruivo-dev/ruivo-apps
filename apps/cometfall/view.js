/**
 * view.js - the 2D pixel renderer.
 *
 * One canvas at low ("art") resolution, scaled up by CSS with nearest
 * neighbour. The world is drawn with integer pixels, a limited palette and
 * ordered dithering, so it reads as hand-made pixel art rather than a
 * downscaled render. The DOM above it stays crisp.
 *
 * The simulation is untouched: this module only reads peg/ball state and
 * turns it into pixels. Layers, in draw order: sea backdrop, vault window,
 * porthole frame, pegs, drain mouth, gate, launcher, aim arc, comet, particles,
 * impact rings, flash.
 */

import { BOARD, PEG_COLORS, GRAVITY } from "./constants.js";
import { createHud, hudMetrics, drawText } from "./hud.js";
import { drawTitleScene } from "./titlescene.js";

// World box the camera fits: the board plus the frame, launcher and drain.
const VIEW = { minX: -5.6, maxX: 5.6, minY: -8.6, maxY: 8.2 };

const MAX_PARTICLES = 900;
const MAX_RINGS = 24;

const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];
const bayer = (x, y) => BAYER[y & 3][x & 3] / 16 - 0.5;

// Each stage theme owns a room ramp, a peg tint and two drape depths. The
// rooms cycle classic slot-machine colours: red carpet, green baize, royal
// blue, golden amber, ruby floor, violet pit.
const THEMES = [
  { water: [[186, 30, 48], [124, 18, 36], [64, 10, 24], [20, 6, 12]], peg: 0xf4e8cf, far: "#8a1828", near: "#420b16" },
  { water: [[30, 142, 84], [20, 96, 60], [12, 52, 38], [8, 20, 16]], peg: 0xd8f5c8, far: "#146b3c", near: "#0a3820" },
  { water: [[44, 78, 190], [28, 48, 132], [18, 28, 80], [10, 10, 28]], peg: 0xc9d4ff, far: "#21368c", near: "#101c4c" },
  { water: [[196, 116, 28], [126, 70, 20], [66, 34, 14], [18, 8, 8]], peg: 0xffe2b4, far: "#84460f", near: "#43210a" },
  { water: [[170, 36, 116], [106, 22, 74], [54, 12, 38], [16, 6, 14]], peg: 0xffb6d8, far: "#6a1c46", near: "#340e22" },
  { water: [[76, 54, 186], [48, 32, 128], [28, 18, 72], [12, 8, 24]], peg: 0xb4c4ff, far: "#33227c", near: "#1a1040" },
];

const hexToRgb = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
const rgba = (hex, a = 1) => {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
};
const mix = (hex, target, k) => {
  const a = hexToRgb(hex);
  const b = hexToRgb(target);
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * k));
  return (c[0] << 16) | (c[1] << 8) | c[2];
};
const rgbHex = ([r, g, b]) => (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
const FEVER = [[1, 0.3, 0.4], [1, 0.7, 0.2], [0.4, 1, 0.5], [0.3, 0.8, 1], [0.8, 0.4, 1]];
const feverHex = (time) => rgbHex(FEVER[Math.floor(time * 6) % FEVER.length]);

// Regular pegs get one chip colour each (Puzzle-Bobble gloss, poker-chip
// hues), so the board reads as a bowl of bright chips instead of dots.
const JEWELS = [0xf0e4cc, 0xe2d2b4, 0xf7ecd8, 0xcfc0a6, 0xe8dcc4, 0xd8c8ac];
const RAINBOW = [0xff5a5a, 0xff9840, 0xffe047, 0x6bff9e, 0x35d6ff, 0xa77bff];

// 7x7 pixel glyphs stamped on special bubbles so each role reads at a glance.
const GLYPHS = {
  heart: [
    ".XX.XX.",
    "XXXXXXX",
    "XXXXXXX",
    "XXXXXXX",
    ".XXXXX.",
    "..XXX..",
    "...X...",
  ],
  gem: [
    "...X...",
    "..XXX..",
    ".XXXXX.",
    "XXXXXXX",
    ".XXXXX.",
    "..XXX..",
    "...X...",
  ],
  star: [
    "...X...",
    "..XXX..",
    "...X...",
    "XXXXXXX",
    "...X...",
    "..XXX..",
    "...X...",
  ],
  seven: [
    "XXXXXXX",
    ".....XX",
    "....XX.",
    "...XX..",
    "..XX...",
    ".XX....",
    "XX.....",
  ],
  shield: [
    ".XXXXX.",
    "XXXXXXX",
    "XXXXXXX",
    "XXXXXXX",
    ".XXXXX.",
    "..XXX..",
    "...X...",
  ],
  burst: [
    "...X...",
    ".X.X.X.",
    "..XXX..",
    "XXXXXXX",
    "..XXX..",
    ".X.X.X.",
    "...X...",
  ],
};

export function createView(canvas, { bloom = true } = {}) {
  const ctx = canvas.getContext("2d", { alpha: false });
  ctx.imageSmoothingEnabled = false;
  const sprites = new Map();
  const hud = createHud();
  let hudVisible = false;
  let hudU = 1; // canvas pixels per HUD pixel (1 on desktop, 2 on small screens)

  let w = 1;      // art width
  let h = 1;      // art height
  let px = 2;     // art pixel size in CSS px (always an integer)
  let offX = 0;   // canvas offset inside the viewport
  let offY = 0;
  let scale = 1;  // world units -> art pixels
  let cx = 0;
  let cy = 0;

  let bloomEnabled = bloom;
  let titleMode = false;
  function setTitleMode(on) { titleMode = Boolean(on); }
  let fever = false;
  function setFever(on) { fever = Boolean(on); }
  let pixelated = true;
  let reduceMotion = typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  let trajectory = false;
  let skin = 0xffcf8a;

  // ------------------------------------------------------------ projection

  const artX = (x) => cx + x * scale;
  const artY = (y) => cy - y * scale;
  const project = (x, y) => ({ x: artX(x) * px + offX, y: artY(y) * px + offY });

  function aimFromScreen(clientX) {
    const x = ((clientX - offX) / px - cx) / Math.max(1, scale);
    return Math.max(BOARD.minX + 0.45, Math.min(BOARD.maxX - 0.45, x));
  }

  // ------------------------------------------------------------ background

  let backdrop = null;
  let themeIndex = 0;
  let theme = THEMES[0];

  function buildBackdrop() {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");

    // Water column as a handful of flat bands with a narrow dithered seam
    // between them (wide dither reads as a screen door). The ramp shifts hue
    // as it darkens: warm parlor light up top, ink floor at the bottom.
    const stops = theme.water;
    const grad = (t) => {
      const x = Math.max(0, Math.min(1, t)) * (stops.length - 1);
      const i = Math.min(stops.length - 2, Math.floor(x));
      const k = x - i;
      return stops[i].map((v, j) => v + (stops[i + 1][j] - v) * k);
    };

    const BANDS = 9;
    for (let y = 0; y < h; y += 1) {
      const pos = (y / h) * BANDS;
      const i = Math.floor(pos);
      const u = pos - i;
      const a = grad((i + 0.5) / BANDS);
      const b = grad((i + 1.5) / BANDS);
      // Flat for most of the band; hand over in the last 31%.
      const k = u < 0.69 ? 0 : (u - 0.69) / 0.31;
      for (let x = 0; x < w; x += 1) {
        const threshold = (BAYER[y & 3][x & 3] + 0.5) / 16;
        const col = k > threshold ? b : a;
        g.fillStyle = `rgb(${col[0] | 0},${col[1] | 0},${col[2] | 0})`;
        g.fillRect(x, y, 1, 1);
      }
    }

    // Spotlight cones from the ceiling, dithered at the edges.
    g.save();
    g.globalCompositeOperation = "lighter";
    for (let i = 0; i < 4; i += 1) {
      const x = w * (0.2 + i * 0.22) + Math.sin(i * 2.1) * w * 0.05;
      const width = 10 + i * 6;
      const grad2 = g.createLinearGradient(0, 0, 0, h * 0.8);
      grad2.addColorStop(0, "rgba(255, 226, 140, 0.16)");
      grad2.addColorStop(1, "rgba(255, 226, 140, 0)");
      g.fillStyle = grad2;
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + width, 0);
      g.lineTo(x + width * 2.6, h * 0.8);
      g.lineTo(x - width * 0.6, h * 0.8);
      g.closePath();
      g.fill();
    }
    g.restore();

    backdrop = c;
  }

  // ------------------------------------------------------------ resize

  function resize() {
    const cssW = window.innerWidth;
    const cssH = window.innerHeight;
    // Largest whole-number scale: one art pixel is always exactly S CSS px,
    // so nothing shimmers. The leftover is a letterbox of at most S-1 px.
    const target = pixelated ? Math.max(1, Math.round(cssW / 680)) : 1;
    px = target;
    w = Math.max(1, Math.floor(cssW / px));
    h = Math.max(1, Math.floor(cssH / px));
    const dispW = w * px;
    const dispH = h * px;
    offX = Math.floor((cssW - dispW) / 2);
    offY = Math.floor((cssH - dispH) / 2);
    canvas.width = w;
    canvas.height = h;
    canvas.style.width = `${dispW}px`;
    canvas.style.height = `${dispH}px`;
    canvas.style.left = `${offX}px`;
    canvas.style.top = `${offY}px`;
    canvas.style.imageRendering = "pixelated";
    ctx.imageSmoothingEnabled = false;
    sprites.clear();

    hudU = px >= 2 ? 1 : 2;
    // Fit the board inside the space the cabinet HUD leaves free, so panels
    // never sit on the launcher, the pegs or the drain.
    const metrics = hudMetrics(w, h, hudU);
    const padL = metrics.pad.left * hudU;
    const padR = metrics.pad.right * hudU;
    const padT = metrics.pad.top * hudU;
    const padB = metrics.pad.bottom * hudU;
    const availW = Math.max(48, w - padL - padR);
    const availH = Math.max(48, h - padT - padB);
    scale = Math.min(availW / (VIEW.maxX - VIEW.minX), availH / (VIEW.maxY - VIEW.minY));
    cx = padL + availW / 2;
    cy = padT + availH / 2 - ((VIEW.minY + VIEW.maxY) / 2) * scale;

    buildBackdrop();
  }

  // ------------------------------------------------------------ pegs

  let pegList = [];
  let clock = 0;

  const colorOf = (peg) => {
    if (peg.type !== "peg") return PEG_COLORS[peg.type] ?? PEG_COLORS.peg;
    const hash = ((((peg.id ?? 0) + 1) * 2654435761) >>> 0);
    return JEWELS[hash % JEWELS.length];
  };

  function setStage(pegs, themeId) {
    pegList = pegs;
    themeIndex = themeId ?? 0;
    theme = THEMES[themeIndex % THEMES.length];
    for (const peg of pegs) {
      peg.baseColor = colorOf(peg);
      peg.glow = 0;
      peg.popT = 0;
      peg.appear = -((BOARD.maxY - peg.y) / (BOARD.maxY - BOARD.minY)) * 0.22;
    }
    buildBackdrop();
  }

  function syncPegs(dt) {
    const step = Math.max(0, dt);
    for (const peg of pegList) {
      if (peg.glow > 0) peg.glow = Math.max(0, peg.glow - step * 5.5);
      if (!peg.alive && peg.popT < 1) peg.popT = Math.min(1, peg.popT + step * 4.2);
      if ((peg.appear ?? 1) < 1) peg.appear = Math.min(1, (peg.appear ?? 1) + step * 6);
    }
  }

  function makeBubbleSprite(r, color, glyphKey) {
    const size = r * 2 + 3;
    const cv = document.createElement("canvas");
    cv.width = size;
    cv.height = size;
    const g = cv.getContext("2d");
    const cx = r + 1;
    const cy = r + 1;
    const deep = mix(color, 0x170a16, 0.76);
    const shade = mix(color, 0x1c0c18, 0.42);
    const light = mix(color, 0xffffff, 0.44);
    const rim = mix(color, 0xffffff, 0.68);
    const glyph = glyphKey ? GLYPHS[glyphKey] : null;
    const gs = glyph ? glyph.length : 0;
    const gx0 = cx - (gs >> 1);
    const gy0 = cy - (gs >> 1);
    const isGlyph = (i, j) => Boolean(glyph) && i >= 0 && j >= 0 && i < gs && j < gs && glyph[j][i] === "X";
    const iconShade = mix(color, 0x12060f, 0.7);

    for (let py = 0; py < size; py += 1) {
      for (let px = 0; px < size; px += 1) {
        const dx = px - cx;
        const dy = py - cy;
        const d = Math.hypot(dx, dy);
        if (d > r + 0.55) continue;
        let col;
        if (d > r - 0.55) {
          col = deep;
        } else {
          const nx = dx / r;
          const ny = dy / r;
          const dark = nx * 0.58 + ny * 0.81;
          col = color;
          if (d >= r - 1.7 && nx + ny > 0.62) col = rim;
          else if (dark > 0.34 + bayer(px, py) * 0.24) col = shade;
          else if (-dark > 0.48) col = light;
          // Candy gloss: a fat top-left highlight and a tiny satellite glint.
          // Glyph bubbles keep a smaller glint so the symbol stays crisp.
          const hl = glyph ? 0.17 : 0.24;
          if ((nx + 0.43) ** 2 + (ny + 0.45) ** 2 < hl ** 2) col = 0xffffff;
          else if (!glyph && (nx - 0.04) ** 2 + (ny + 0.58) ** 2 < 0.1 ** 2) col = 0xffffff;
          // Stamped symbol with a hard ink edge so it reads on any hue.
          const gi = px - gx0;
          const gj = py - gy0;
          if (isGlyph(gi, gj)) col = 0xfffaea;
          else if (isGlyph(gi - 1, gj) || isGlyph(gi + 1, gj) || isGlyph(gi, gj - 1) || isGlyph(gi, gj + 1)) col = iconShade;
        }
        g.fillStyle = rgba(col);
        g.fillRect(px, py, 1, 1);
      }
    }

    // White silhouette used for the hit flash.
    const flash = document.createElement("canvas");
    flash.width = size;
    flash.height = size;
    const fg = flash.getContext("2d");
    fg.drawImage(cv, 0, 0);
    fg.globalCompositeOperation = "source-in";
    fg.fillStyle = "#ffffff";
    fg.fillRect(0, 0, size, size);

    return { canvas: cv, flash };
  }

  function bubbleSprite(r, color, glyphKey = null) {
    const key = `${r}|${color}|${glyphKey ?? ""}`;
    let sp = sprites.get(key);
    if (!sp) {
      if (sprites.size > 600) sprites.clear();
      sp = makeBubbleSprite(r, color, glyphKey);
      sprites.set(key, sp);
    }
    return sp;
  }

  const GLYPH_OF = {
    guard: "shield",
    crystal: "gem",
    bomb: "burst",
    prism: "star",
    lucky: "seven",
    heart: "heart",
  };

  function drawPeg(peg) {
    const appear = Math.max(0, Math.min(1, peg.appear ?? 1));
    const pop = peg.popT ?? 0;
    const k = peg.alive ? 1 : 1 - pop;
    if (k <= 0.02) return;
    const x = Math.round(artX(peg.x));
    const y = Math.round(artY(peg.y));
    const r = Math.max(2, Math.round(peg.r * scale * k));
    const glow = peg.glow ?? 0;
    const hit = peg.alive ? Math.max(0, Math.min(1, glow)) : 0;
    const bump = 1 + hit * 0.18;
    const base = peg.baseColor ?? PEG_COLORS[peg.type] ?? PEG_COLORS.peg;
    const alpha = appear * (peg.alive ? 1 : 1 - pop);
    if (alpha <= 0.02) return;
    ctx.globalAlpha = alpha;

    if (peg.type === "warden") {
      drawLeviathan(x, y, r, mix(base, 0xffffff, Math.min(0.7, glow * 0.5)), glow, peg);
      ctx.globalAlpha = 1;
      return;
    }

    // Ground shadow: one pixel down, the way pixel art grounds a sprite.
    ctx.fillStyle = rgba(0x030107, 0.42);
    ctx.beginPath();
    ctx.arc(x + 1, y + Math.max(1, Math.round(r * 0.3)), Math.round(r * 0.95), 0, Math.PI * 2);
    ctx.fill();

    const special = peg.type !== "peg";
    if (special || hit > 0) {
      const pulse = special ? 0.34 + 0.14 * Math.sin(clock * 2.6 + (peg.id ?? 0) * 1.4) : 0;
      halo(x, y, Math.round(r * bump), base, Math.max(hit * 1.2, pulse));
    }
    if (peg.type === "ward") drawWardTendrils(x, y, Math.round(r * bump), base, peg);
    if (peg.type === "bomb") drawSpikes(x, y, Math.round(r * bump), base);
    if (peg.type === "prism") drawPrismRays(x, y, Math.round(r * bump), peg);

    const sp = bubbleSprite(r, base, GLYPH_OF[peg.type] ?? null);
    const x0 = x - (r + 1);
    const y0 = y - (r + 1);
    ctx.save();
    if (hit > 0.01) {
      ctx.translate(x, y);
      ctx.scale(bump, bump);
      ctx.translate(-x, -y);
    }
    ctx.drawImage(sp.canvas, x0, y0);
    if (hit > 0) {
      ctx.globalAlpha = alpha * Math.min(1, hit * 1.15);
      ctx.drawImage(sp.flash, x0, y0);
      ctx.globalAlpha = alpha;
    }
    ctx.restore();
    // A crisp four-point impact star makes every hit punch through the board.
    if (hit > 0.5) {
      const a = (hit - 0.5) * 2;
      const inner = Math.round(r * bump) + 1;
      const outer = inner + 2 + Math.round(r * 0.35 * hit);
      ctx.fillStyle = rgba(0xfff3d0, a * 0.9);
      ctx.fillRect(x - outer, y, outer - inner, 1);
      ctx.fillRect(x + inner, y, outer - inner, 1);
      ctx.fillRect(x, y - outer, 1, outer - inner);
      ctx.fillRect(x, y + inner, 1, outer - inner);
    }
    if (peg.type === "ward") drawWardEye(x, y, Math.round(r * bump), base, peg);
    drawTwinkle(x, y, r, peg, base, special ? 0.8 : 0.965);
    ctx.globalAlpha = 1;
  }

  function drawWardTendrils(x, y, r, color, peg) {
    const hp = peg.maxHp > 1 ? Math.max(0, peg.hp) / peg.maxHp : 1;
    const n = 8;
    const phase = clock * 0.9 + (peg.id ?? 0);
    ctx.lineWidth = 1;
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2 + phase * 0.25;
      const len = Math.max(2, Math.round(r * (0.22 + 0.36 * hp) * (0.8 + 0.2 * Math.sin(phase + i))));
      const x0 = Math.round(x + Math.cos(a) * r * 0.85);
      const y0 = Math.round(y + Math.sin(a) * r * 0.85);
      const x1 = Math.round(x + Math.cos(a) * (r + len));
      const y1 = Math.round(y + Math.sin(a) * (r + len));
      ctx.strokeStyle = rgba(mix(color, 0xffffff, 0.2), 0.75);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      ctx.fillStyle = rgba(mix(color, 0xffffff, 0.62), 0.95);
      ctx.fillRect(x1, y1, 1, 1);
    }
  }

  function drawWardEye(x, y, r, color, peg) {
    const ew = Math.max(2, Math.round(r * 0.5));
    const eh = Math.max(2, Math.round(r * 0.42));
    const ey = y + Math.max(0, Math.round(r * 0.05));
    const disc = (rx, ry, col) => {
      ctx.fillStyle = rgba(col);
      for (let py = -ry; py <= ry; py += 1) {
        for (let px = -rx; px <= rx; px += 1) {
          if ((px * px) / (rx * rx + 0.25) + (py * py) / (ry * ry + 0.25) <= 1) ctx.fillRect(x + px, ey + py, 1, 1);
        }
      }
    };
    disc(ew + 1, eh + 1, mix(color, 0x170a16, 0.72));
    disc(ew, eh, 0xfff6e6);

    // The pupil follows the nearest live pearl.
    let ox = 0;
    let oy = 0;
    let best = 48;
    for (const ball of liveBalls) {
      if (!ball?.alive) continue;
      const ddx = artX(ball.x) - x;
      const ddy = artY(ball.y) - ey;
      const d = Math.hypot(ddx, ddy);
      if (d < best) {
        best = d;
        ox = Math.max(-2, Math.min(2, Math.round(ddx / 12)));
        oy = Math.max(-2, Math.min(2, Math.round(ddy / 12)));
      }
    }
    const pr = Math.max(1, Math.round(r * 0.24));
    ctx.fillStyle = rgba(0x180912);
    for (let py = -pr; py <= pr; py += 1) {
      for (let px = -pr; px <= pr; px += 1) {
        if (px * px + py * py <= pr * pr + 0.5) ctx.fillRect(x + ox + px, ey + oy + py, 1, 1);
      }
    }
    const gl = Math.max(1, Math.round(pr * 0.6));
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x + ox - pr, ey + oy - pr, gl, gl);

    // A gloss spot over the rim keeps the ward reading as a wet bubble.
    const gs = Math.max(1, Math.round(r * 0.16));
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x - Math.round(r * 0.66), y - Math.round(r * 0.56), gs, gs);

    // Extra hp pips under the orb.
    if (peg.maxHp > 1) {
      const py = y + r + 4;
      const x0 = x - (peg.maxHp - 1);
      for (let i = 0; i < peg.maxHp; i += 1) {
        const px = x0 + i * 2;
        ctx.fillStyle = rgba(0x12060f, 0.9);
        ctx.fillRect(px - 1, py - 1, 3, 3);
        ctx.fillStyle = rgba(i < peg.hp ? 0xfff0c8 : 0x643040);
        ctx.fillRect(px, py, 1, 1);
      }
    }
  }

  function drawTwinkle(x, y, r, peg, color, threshold = 0.8) {
    const k = Math.sin(clock * 2.4 + (peg.id ?? 0) * 1.7);
    if (k < threshold) return;
    const a = (k - threshold) / (1 - threshold);
    const sx = x + Math.round(r * 0.58);
    const sy = y - Math.round(r * 0.68);
    ctx.fillStyle = rgba(0xffffff, a);
    ctx.fillRect(sx, sy - 1, 1, 3);
    ctx.fillRect(sx - 1, sy, 3, 1);
    ctx.fillStyle = rgba(mix(color, 0xffffff, 0.5), a * 0.85);
    ctx.fillRect(sx, sy, 1, 1);
  }

  function drawSpikes(x, y, r, color) {
    const n = 8;
    const drift = clock * 0.7;
    ctx.lineWidth = 1;
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2 + drift * 0.18;
      const len = r + Math.max(2, Math.round(r * (0.34 + 0.08 * Math.sin(clock * 5 + i * 1.3))));
      const x0 = Math.round(x + Math.cos(a) * r * 0.82);
      const y0 = Math.round(y + Math.sin(a) * r * 0.82);
      const x1 = Math.round(x + Math.cos(a) * len);
      const y1 = Math.round(y + Math.sin(a) * len);
      ctx.strokeStyle = rgba(mix(color, 0xffffff, 0.25), 0.9);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      ctx.fillStyle = rgba(0xfff0b8, 0.9);
      ctx.fillRect(x1, y1, 1, 1);
    }
  }

  function drawPrismRays(x, y, r, peg) {
    const baseA = clock * 0.9 + (peg.id ?? 0);
    const R = r + 2;
    ctx.lineWidth = Math.max(1, Math.round(r * 0.16));
    for (let i = 0; i < RAINBOW.length; i += 1) {
      const a0 = baseA + (i / RAINBOW.length) * Math.PI * 2;
      const a1 = a0 + ((Math.PI * 2) / RAINBOW.length) * 0.82;
      ctx.strokeStyle = rgba(RAINBOW[i], 0.8);
      ctx.beginPath();
      ctx.arc(x, y, R, a0, a1);
      ctx.stroke();
    }
  }

  function drawLeviathan(x, y, r, color, glow, peg) {
    const variant = peg.variant ?? "eye";
    const pulse = 1 + Math.sin(clock * 3.2) * 0.05;
    const rr = Math.round(r * pulse);
    halo(x, y, rr * 1.7, color, 0.4 + glow);

    if (variant === "shark") {
      // The Shark: a golden dorsal fin over a jaw of teeth.
      ctx.fillStyle = rgba(mix(color, 0x3a2410, 0.55));
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgba(0x1a0f18);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = rgba(0xffcf4a);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(2, rr - 2), 0, Math.PI * 2);
      ctx.stroke();
      // Dorsal fin (jagged gold triangle).
      const fin = Math.max(6, Math.round(rr * 0.55));
      ctx.fillStyle = rgba(0xffcf4a);
      ctx.beginPath();
      ctx.moveTo(x - fin, y - Math.round(rr * 0.72));
      ctx.lineTo(x - Math.round(fin * 0.1), y - rr - fin);
      ctx.lineTo(x + Math.round(fin * 0.75), y - Math.round(rr * 0.66));
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = rgba(0x1a0f18);
      ctx.lineWidth = 1;
      ctx.stroke();
      // Teeth along the lower jaw.
      const teeth = 5;
      for (let i = 0; i < teeth; i += 1) {
        const tx = x - Math.round(rr * 0.68) + Math.round((i * rr * 1.36) / (teeth - 1));
        const ty = y + Math.round(rr * 0.42);
        ctx.fillStyle = rgba(0xfff3d6);
        ctx.beginPath();
        ctx.moveTo(tx - 2, ty);
        ctx.lineTo(tx, ty + Math.max(3, Math.round(rr * 0.32)));
        ctx.lineTo(tx + 2, ty);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = rgba(0xffcf4a);
      ctx.fillRect(x - Math.round(rr * 0.22), y - Math.round(rr * 0.15), Math.max(2, Math.round(rr * 0.44)), 2);
      const hp = peg.maxHp > 0 ? Math.max(0, peg.hp) / peg.maxHp : 1;
      ctx.strokeStyle = rgba(mix(color, 0xffffff, 0.3), 0.9);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, rr + 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hp);
      ctx.stroke();
      return;
    }

    if (variant === "vault") {
      // The Vault: a steel safe door with a ruby dial and a shield while guarded.
      ctx.fillStyle = rgba(0x241a2a);
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgba(mix(color, 0xffcf4a, 0.55));
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = rgba(0xd9c6a8, 0.8);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(2, rr - 4), 0, Math.PI * 2);
      ctx.stroke();
      // Dial spokes.
      for (let i = 0; i < 4; i += 1) {
        const a = (i / 4) * Math.PI * 2 + clock * 0.6;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * Math.max(2, rr * 0.3), y + Math.sin(a) * Math.max(2, rr * 0.3));
        ctx.lineTo(x + Math.cos(a) * Math.max(2, rr * 0.72), y + Math.sin(a) * Math.max(2, rr * 0.72));
        ctx.stroke();
      }
      ctx.fillStyle = rgba(0xff5a6e);
      ctx.beginPath();
      ctx.arc(x, y, Math.max(2, Math.round(rr * 0.27)), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgba(0xfff3d6);
      ctx.fillRect(x - 1, y - 1, 2, 2);
      if (peg.shielded) {
        const pulse = 0.55 + 0.35 * Math.sin(clock * 4.2);
        ctx.strokeStyle = rgba(0x6fe7ff, pulse);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, rr + 6 + Math.round(Math.sin(clock * 3) * 1), 0, Math.PI * 2);
        ctx.stroke();
      }
      const hp = peg.maxHp > 0 ? Math.max(0, peg.hp) / peg.maxHp : 1;
      ctx.strokeStyle = rgba(mix(color, 0xffffff, 0.3), 0.9);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, rr + 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hp);
      ctx.stroke();
      return;
    }

    if (variant === "collector") {
      // The Collector: a gold coin with a stamped mark.
      ctx.fillStyle = rgba(mix(color, 0x4a2c10, 0.45));
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgba(0x1a0f18);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = rgba(0xffcf4a);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(2, rr - 3), 0, Math.PI * 2);
      ctx.stroke();
      const w = Math.max(2, Math.round(rr * 0.16));
      const bar = Math.max(6, Math.round(rr * 0.88));
      ctx.fillStyle = rgba(0x1a0f18);
      ctx.fillRect(x - Math.round(bar * 0.26), y - Math.round(bar * 0.44), Math.round(bar * 0.52), w);
      ctx.fillRect(x - Math.round(bar * 0.26), y - Math.round(bar * 0.26), w, Math.round(bar * 0.28));
      ctx.fillRect(x - Math.round(bar * 0.26), y - Math.round(bar * 0.02), Math.round(bar * 0.52), w);
      ctx.fillRect(x + Math.round(bar * 0.26) - w, y - Math.round(bar * 0.02), w, Math.round(bar * 0.26));
      ctx.fillRect(x - Math.round(bar * 0.26), y + Math.round(bar * 0.24), Math.round(bar * 0.52), w);
      ctx.fillRect(x - Math.round(w / 2), y - Math.round(bar * 0.58), w, Math.round(bar * 1.16));
      ctx.fillStyle = rgba(0xfff3d6, 0.8);
      ctx.fillRect(x - Math.round(rr * 0.4), y - Math.round(rr * 0.5), 2, 2);
      const hp = peg.maxHp > 0 ? Math.max(0, peg.hp) / peg.maxHp : 1;
      ctx.strokeStyle = rgba(mix(color, 0xffffff, 0.3), 0.9);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, rr + 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hp);
      ctx.stroke();
      return;
    }

    if (variant === "maw") {
      // The Dealer: a fanned hand of cards with a glowing chip at the base.
      const cards = 5;
      for (let i = 0; i < cards; i += 1) {
        const a = (i - (cards - 1) / 2) * 0.45 + Math.sin(clock * 1.4) * 0.04;
        const cw = Math.max(6, Math.round(rr * 0.68));
        const ch = Math.max(10, Math.round(rr * 1.05));
        ctx.save();
        ctx.translate(x, y + Math.round(rr * 0.55));
        ctx.rotate(a);
        ctx.fillStyle = rgba(i % 2 ? 0xf3e2c2 : 0xfff1d6);
        ctx.fillRect(-cw / 2, -ch, cw, ch);
        ctx.strokeStyle = rgba(0x1a0f18, 0.85);
        ctx.lineWidth = 1;
        ctx.strokeRect(-cw / 2 + 0.5, -ch + 0.5, cw - 1, ch - 1);
        ctx.fillStyle = rgba(i % 2 ? 0xff5a6e : 0x1a0f18);
        const ps = Math.max(1, Math.round(cw * 0.34));
        ctx.fillRect(-Math.floor(ps / 2), -ch + Math.round(ch * 0.32), ps, ps);
        ctx.restore();
      }
      // The ante chip, pulsing with the boss glow.
      const chipY = y + Math.round(rr * 0.82);
      const chipR = Math.max(3, Math.round(rr * 0.28));
      ctx.fillStyle = rgba(mix(0xffcf4a, 0xffffff, glow * 0.5));
      ctx.beginPath();
      ctx.arc(x, chipY, chipR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgba(0x1a0f18);
      ctx.beginPath();
      ctx.arc(x, chipY, Math.max(1, chipR - 3), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgba(0xfff1d6);
      ctx.fillRect(x - 1, chipY - 1, 2, 2);
      const hp = peg.maxHp > 0 ? Math.max(0, peg.hp) / peg.maxHp : 1;
      ctx.strokeStyle = rgba(mix(color, 0xffffff, 0.3), 0.9);
      ctx.beginPath();
      ctx.arc(x, y, rr + 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hp);
      ctx.stroke();
      return;
    }

    if (variant === "angler") {
      // The Pit Boss: a roulette wheel with a hopping silver ball.
      const wedges = 12;
      for (let i = 0; i < wedges; i += 1) {
        const a0 = (i / wedges) * Math.PI * 2 + clock * 0.25;
        const a1 = ((i + 1) / wedges) * Math.PI * 2 + clock * 0.25;
        ctx.fillStyle = rgba(i % 2 ? 0x2a0f18 : 0xb32636, 0.95);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.arc(x, y, rr, a0, a1);
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = rgba(mix(color, 0xffcf4a, 0.55));
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(2, rr - 3), 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2 + clock * 0.25;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        ctx.stroke();
      }
      ctx.fillStyle = rgba(0xffcf4a);
      ctx.beginPath();
      ctx.arc(x, y, Math.max(2, Math.round(rr * 0.16)), 0, Math.PI * 2);
      ctx.fill();
      // The ball, hopping pocket to pocket.
      const ba = clock * 2.2;
      const br = rr * (0.62 + 0.1 * Math.sin(clock * 1.7));
      ctx.fillStyle = rgba(0xffffff);
      ctx.beginPath();
      ctx.arc(x + Math.cos(ba) * br, y + Math.sin(ba) * br, Math.max(1, Math.round(rr * 0.1)), 0, Math.PI * 2);
      ctx.fill();
      if (peg.magnet) {
        const rings = 1 + peg.magnet;
        for (let i = 0; i < rings; i += 1) {
          const mr = rr + 8 + i * 7 + Math.round(Math.sin(clock * 3 + i) * 1.5);
          ctx.strokeStyle = rgba(0x6fe7ff, (0.5 - i * 0.12) + 0.18 * Math.sin(clock * 5 + i));
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(x, y, mr, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      const hp = peg.maxHp > 0 ? Math.max(0, peg.hp) / peg.maxHp : 1;
      ctx.strokeStyle = rgba(mix(color, 0xffffff, 0.3), 0.9);
      ctx.beginPath();
      ctx.arc(x, y, rr + 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hp);
      ctx.stroke();
      return;
    }

    ctx.fillStyle = rgba(mix(color, 0x14060f, 0.6));
    ctx.beginPath();
    ctx.arc(x, y, rr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = rgba(color);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, rr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = rgba(mix(color, 0xffffff, 0.45));
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(2, rr - 4), 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = rgba(mix(color, 0xffffff, 0.55), 0.8);
    ctx.beginPath();
    ctx.arc(x - Math.round(rr * 0.34), y - Math.round(rr * 0.42), Math.max(2, Math.round(rr * 0.2)), 0, Math.PI * 2);
    ctx.fill();
    // A slit pupil, opening and closing.
    const open = 0.55 + 0.45 * Math.sin(clock * 2.2);
    const ph = Math.max(2, Math.round(rr * 0.62 * open));
    const pw = Math.max(1, Math.round(rr * 0.2));
    ctx.fillStyle = rgba(0x12060f);
    ctx.beginPath();
    ctx.ellipse(x, y, pw, ph, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rgba(0xffffff);
    ctx.fillRect(x - 1, y - ph + 2, 1, 1);
    const hp = peg.maxHp > 0 ? Math.max(0, peg.hp) / peg.maxHp : 1;
    ctx.strokeStyle = rgba(mix(color, 0xffffff, 0.3), 0.9);
    ctx.beginPath();
    ctx.arc(x, y, rr + 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hp);
    ctx.stroke();

    // The House dresses for the occasion: a top hat and a bow tie.
    const hatW = Math.round(rr * 1.3);
    const hatH = Math.round(rr * 0.95);
    const hatY = y - rr - hatH + Math.round(rr * 0.2);
    ctx.fillStyle = rgba(0x1c1220);
    ctx.fillRect(x - Math.round(hatW * 0.7), hatY + hatH - 3, Math.round(hatW * 1.4), 4);
    ctx.fillRect(x - Math.round(hatW * 0.4), hatY, Math.round(hatW * 0.8), hatH);
    ctx.fillStyle = rgba(0x3a2440);
    ctx.fillRect(x - Math.round(hatW * 0.4), hatY, Math.round(hatW * 0.8), 2);
    ctx.fillStyle = rgba(0xffcf4a);
    ctx.fillRect(x - Math.round(hatW * 0.4), hatY + hatH - 7, Math.round(hatW * 0.8), 2);
    const bowY = y + rr + 1;
    ctx.fillStyle = rgba(0xff5a6e);
    ctx.beginPath();
    ctx.moveTo(x, bowY + 1);
    ctx.lineTo(x - 7, bowY - 3);
    ctx.lineTo(x - 7, bowY + 5);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x, bowY + 1);
    ctx.lineTo(x + 7, bowY - 3);
    ctx.lineTo(x + 7, bowY + 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = rgba(0xffcf4a);
    ctx.fillRect(x - 1, bowY, 2, 2);
  }

  function halo(x, y, r, color, strength) {
    if (!bloomEnabled) return;
    const rings = reduceMotion ? 1 : 3;
    for (let i = rings; i >= 1; i -= 1) {
      ctx.fillStyle = rgba(color, (0.07 + strength * 0.08) / i);
      ctx.beginPath();
      ctx.arc(x, y, Math.round(r * (1 + i * 0.55)), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ------------------------------------------------------------ comet

  const ballGlow = (x, y, r, strength = 1) => {
    if (!bloomEnabled) return;
    const color = fever ? feverHex(clock) : skin;
    for (let i = 5; i >= 1; i -= 1) {
      ctx.fillStyle = rgba(color, (0.09 * strength) / i);
      ctx.beginPath();
      ctx.arc(x, y, Math.round(r * (1 + i * 0.9)), 0, Math.PI * 2);
      ctx.fill();
    }
  };

  function setBalls(balls) {
    for (const ball of balls ?? []) {
      if (!ball.alive) continue;
      const x = Math.round(artX(ball.x));
      const y = Math.round(artY(ball.y));
      const r = Math.max(2, Math.round(ball.r * scale));
      ballGlow(x, y, r, 1.5);
      const color = fever ? feverHex(clock) : mix(skin, 0xffffff, 0.26);
      const sp = bubbleSprite(r, color, null);
      ctx.drawImage(sp.canvas, x - r - 1, y - r - 1);
    }
  }

  // ------------------------------------------------------------ particles

  const parts = Array.from({ length: MAX_PARTICLES }, () => ({
    x: 0, y: 0, vx: 0, vy: 0, life: 1, max: 1, size: 1, gravity: 0, drag: 0.96, color: 0xffffff,
  }));
  let cursor = 0;

  function spawnParticle(o) {
    const p = parts[cursor];
    cursor = (cursor + 1) % MAX_PARTICLES;
    p.x = o.x; p.y = o.y;
    p.vx = o.vx; p.vy = o.vy;
    p.life = 0; p.max = o.life ?? 0.6;
    p.size = o.size ?? 0.12;
    p.gravity = o.gravity ?? 0;
    p.drag = o.drag ?? 0.94;
    p.color = o.color ?? 0xffffff;
  }

  function burst(x, y, color, { count = 14, speed = 5, life = 0.7, size = 0.14, gravity = -4, spread = Math.PI * 2 } = {}) {
    const total = reduceMotion ? Math.ceil(count * 0.4) : count;
    for (let i = 0; i < total; i += 1) {
      const a = Math.random() * spread;
      const v = speed * (0.35 + Math.random() * 0.9);
      spawnParticle({
        x, y,
        vx: Math.cos(a) * v + (Math.random() - 0.5) * 1.4,
        vy: Math.sin(a) * v + (Math.random() - 0.5) * 1.4,
        life: life * (0.5 + Math.random() * 0.8),
        size: size * (0.5 + Math.random()),
        gravity,
        color,
      });
    }
  }

  function trail(ball) {
    if (!ball?.alive) return;
    const motes = reduceMotion ? 1 : 3;
    for (let i = 0; i < motes; i += 1) {
      spawnParticle({
        x: ball.x + (Math.random() - 0.5) * ball.r * 1.6,
        y: ball.y + (Math.random() - 0.5) * ball.r * 1.6,
        vx: -ball.vx * 0.12 + (Math.random() - 0.5) * 0.8,
        vy: -ball.vy * 0.12 + (Math.random() - 0.5) * 0.8,
        life: 0.45 + Math.random() * 0.4,
        size: 0.1 + Math.random() * 0.08,
        gravity: 0,
        drag: 0.9,
        color: fever ? feverHex(clock) : mix(skin, 0xffffff, Math.random() * 0.3),
      });
    }
  }

  function updateParticles(dt) {
    for (const p of parts) {
      if (p.life >= p.max) continue;
      p.life += dt;
      p.vy += p.gravity * dt;
      const drag = Math.pow(p.drag, dt * 60);
      p.vx *= drag;
      p.vy *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  /** A casino coin shower falling over the board. */
  function coinShower(count = 26) {
    const total = reduceMotion ? Math.ceil(count * 0.4) : count;
    for (let i = 0; i < total; i += 1) {
      spawnParticle({
        x: (Math.random() - 0.5) * 9,
        y: BOARD.maxY + 0.2,
        vx: (Math.random() - 0.5) * 1.5,
        vy: -Math.random() * 1.5,
        life: 1.4 + Math.random() * 0.8,
        size: 0.16 + Math.random() * 0.1,
        gravity: -9,
        drag: 0.99,
        color: Math.random() < 0.5 ? 0xffe066 : 0xffcf8a,
      });
    }
  }

  function drawParticles() {
    for (const p of parts) {
      if (p.life >= p.max) continue;
      const k = 1 - p.life / p.max;
      const x = Math.round(artX(p.x));
      const y = Math.round(artY(p.y));
      const s = Math.max(1, Math.round(p.size * scale * 0.55));
      ctx.fillStyle = rgba(p.color, k);
      ctx.fillRect(x, y, s, s);
    }
  }

  // ------------------------------------------------------------ rings

  const rings = Array.from({ length: MAX_RINGS }, () => ({ x: 0, y: 0, life: 1, max: 1, size: 0.4, color: 0xffffff }));
  let ringCursor = 0;

  function ring(x, y, color, { size = 0.5, life = 0.35 } = {}) {
    const slot = rings[ringCursor];
    ringCursor = (ringCursor + 1) % MAX_RINGS;
    slot.x = x; slot.y = y; slot.life = 0; slot.max = life; slot.size = size; slot.color = color;
  }

  function updateRings(dt) {
    for (const slot of rings) if (slot.life < slot.max) slot.life = Math.min(slot.max, slot.life + dt);
  }

  function drawRings() {
    for (const slot of rings) {
      if (slot.life >= slot.max) continue;
      const k = slot.life / slot.max;
      const r = Math.round(slot.size * scale * (0.35 + k * 1.5));
      ctx.strokeStyle = rgba(slot.color, (1 - k) * 0.9);
      ctx.lineWidth = k < 0.4 ? 1 : 1;
      ctx.beginPath();
      ctx.arc(Math.round(artX(slot.x)), Math.round(artY(slot.y)), Math.max(1, r), 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // ------------------------------------------------------------ world chrome

  let gateX = 0;
  let gateActive = true;
  function setGate(x, active) {
    gateX = x;
    gateActive = active;
  }

  function drawVaultWindow() {
    const x0 = Math.round(artX(BOARD.minX - 0.55));
    const x1 = Math.round(artX(BOARD.maxX + 0.55));
    const y0 = Math.round(artY(BOARD.maxY + 0.55));
    const y1 = Math.round(artY(BOARD.minY - 0.9));

    ctx.fillStyle = "rgba(18, 9, 14, 0.80)";
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);

    // Inner depth: chandelier light above, the floor falling dark below.
    const shade = ctx.createLinearGradient(0, y0, 0, y1);
    shade.addColorStop(0, fever ? "rgba(255, 170, 70, 0.22)" : "rgba(255, 196, 110, 0.12)");
    shade.addColorStop(0.45, "rgba(0, 0, 0, 0)");
    shade.addColorStop(1, "rgba(0, 0, 0, 0.34)");
    ctx.fillStyle = shade;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);

    // Table weave: a faint baize grid under the action.
    ctx.strokeStyle = "rgba(255, 200, 120, 0.06)";
    ctx.lineWidth = 1;
    for (let y = y0 + 6; y < y1; y += 14) {
      ctx.beginPath();
      ctx.moveTo(x0 + 1, y + 0.5);
      ctx.lineTo(x1 - 1, y + 0.5);
      ctx.stroke();
    }
    // Faint chip rings around the middle.
    ctx.strokeStyle = "rgba(255, 207, 74, 0.09)";
    for (let i = 1; i <= 3; i += 1) {
      ctx.beginPath();
      ctx.arc(Math.round(cx), Math.round(cy - 0.4 * scale), Math.round(i * 2.1 * scale), 0, Math.PI * 2);
      ctx.stroke();
    }

    // Marquee light bands drifting down the table.
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, x1 - x0, y1 - y0);
    ctx.clip();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 4; i += 1) {
      const yy = y0 + ((clock * 7 + i * 80) % (y1 - y0 + 100)) - 50;
      ctx.fillStyle = rgba(0xffd27a, 0.025 + 0.012 * Math.sin(clock * 0.8 + i));
      ctx.beginPath();
      for (let x = x0; x <= x1; x += 8) {
        const py = yy + Math.sin(x * 0.045 + clock * 0.7 + i) * 5;
        if (x === x0) ctx.moveTo(x, py);
        else ctx.lineTo(x, py);
      }
      for (let x = x1; x >= x0; x -= 8) {
        const py = yy + 7 + Math.sin(x * 0.045 + clock * 0.7 + i) * 5;
        ctx.lineTo(x, py);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Table rail: gold rim with rivets and corner studs.
    const bone = 0xffcf4a;
    ctx.strokeStyle = rgba(bone);
    ctx.lineWidth = 2;
    ctx.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1);
    ctx.strokeStyle = rgba(mix(bone, 0x0a0710, 0.55));
    ctx.lineWidth = 1;
    ctx.strokeRect(x0 + 3.5, y0 + 3.5, x1 - x0 - 7, y1 - y0 - 7);

    ctx.fillStyle = rgba(mix(bone, 0x0a0710, 0.25));
    for (let x = x0 + 8; x < x1 - 4; x += 12) {
      ctx.fillRect(x, y0 + 2, 1, 1);
      ctx.fillRect(x, y1 - 3, 1, 1);
    }
    for (let y = y0 + 8; y < y1 - 4; y += 12) {
      ctx.fillRect(x0 + 2, y, 1, 1);
      ctx.fillRect(x1 - 3, y, 1, 1);
    }
    for (const [sx, sy] of [[x0 + 2, y0 + 2], [x1 - 4, y0 + 2], [x0 + 2, y1 - 4], [x1 - 4, y1 - 4]]) {
      ctx.fillRect(sx, sy, 3, 3);
    }

    // Marquee bulbs: the casino border. Warm dots chase around the rim; in a
    // hot streak they speed up and cycle the full rainbow.
    const bulbs = [];
    for (let x = x0 + 8; x < x1 - 6; x += 8) { bulbs.push([x, y0 + 2]); bulbs.push([x, y1 - 3]); }
    for (let y = y0 + 10; y < y1 - 8; y += 8) { bulbs.push([x0 + 2, y]); bulbs.push([x1 - 3, y]); }
    const chase = fever ? 8.5 : 3.2;
    bulbs.forEach(([bx, by], i) => {
      const k = 0.35 + 0.65 * Math.max(0, Math.sin(clock * chase - i * 0.45));
      const bulbCol = fever ? mix(RAINBOW[(i + Math.floor(clock * 8)) % RAINBOW.length], 0xfff3d0, 0.35) : 0xffe9a8;
      ctx.fillStyle = fever ? rgba(mix(0x6a4a1e, bulbCol, k), 0.95) : rgba(mix(0x6a4a1e, 0xffe9a8, k), 0.85);
      ctx.fillRect(bx, by, 1, 1);
      if (k > 0.8 || fever) {
        ctx.fillStyle = rgba(fever ? bulbCol : 0xffe9a8, fever ? 0.36 : 0.25);
        ctx.fillRect(bx - 1, by - 1, 3, 3);
      }
    });
  }

  function drawDrain() {
    const y = Math.round(artY(BOARD.minY - 0.55));
    const x0 = Math.round(artX(BOARD.minX - 0.55));
    const x1 = Math.round(artX(BOARD.maxX + 0.55));

    // The cash tray: a black drop with a gold lip and a coin slot.
    ctx.fillStyle = "#06030a";
    ctx.fillRect(x0, y + 3, x1 - x0, h - y);
    ctx.fillStyle = rgba(0x1a0d16);
    ctx.beginPath();
    ctx.moveTo(x0, y + 6);
    for (let x = x0; x <= x1; x += 5) {
      ctx.lineTo(x, y + 3 + ((x / 5) % 2 ? 3 : 0));
    }
    ctx.lineTo(x1, y + 8);
    ctx.lineTo(x0, y + 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = rgba(0xffcf4a, 0.5);
    ctx.fillRect(x0 + 2, y + 3, x1 - x0 - 4, 1);

    // Coins glinting in the tray.
    for (let i = 0; i < 10; i += 1) {
      const bx = x0 + ((i * 37 + clock * 9) % (x1 - x0));
      const by = y + 4 + ((i * 13 + clock * 14) % 26);
      ctx.fillStyle = rgba(0xffcf4a, 0.2);
      ctx.fillRect(Math.round(bx), Math.round(by), 1, 1);
      if (i % 3 === 0) ctx.fillRect(Math.round(bx) + 1, Math.round(by), 1, 1);
    }

    // The gate: a sliding coin return that catches falling pearls.
    const gx = Math.round(artX(gateX));
    const gy = y + 1;
    const glowK = gateActive ? 0.7 + Math.sin(clock * 4) * 0.2 : 0.15;
    ctx.strokeStyle = rgba(gateActive ? 0xffcf4a : 0x5c4a3a, glowK);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(gx, gy, Math.max(3, Math.round(0.42 * scale)), 0, Math.PI);
    ctx.stroke();
    ctx.strokeStyle = rgba(gateActive ? 0xfff0b8 : 0x5c4a3a, glowK * 0.8);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(gx, gy, Math.max(2, Math.round(0.26 * scale)), 0, Math.PI);
    ctx.stroke();
  }

  let aim = 0;
  let aiming = true;
  let dropLanes = [{ dx: 0, vx: 0, vy: -1.6 }];
  function setTrajectory(on) { trajectory = Boolean(on); }
  function setAim(x) { aim = x; }
  function setAiming(on) { aiming = on; }
  function setDropPlan(lanes) {
    dropLanes = Array.isArray(lanes) && lanes.length
      ? lanes.map((l) => ({ dx: l.dx ?? 0, vx: l.vx ?? 0, vy: l.vy ?? -1.6 }))
      : [{ dx: 0, vx: 0, vy: -1.6 }];
  }

  function drawLauncher() {
    const x = Math.round(artX(aim));
    const bob = Math.round(Math.sin(clock * 2.2) * 1.2);
    const y = Math.round(artY(BOARD.spawnY + 0.42)) + bob;
    const ring = Math.max(4, Math.round(0.34 * scale));
    // Warm halo so the dropper reads on every room colour.
    halo(x, y, ring * 2.2, 0xffcf4a, 0.55);
    // Dark backing ring and gold cradle ring.
    ctx.lineWidth = Math.max(1, Math.round(scale * 0.09));
    ctx.strokeStyle = rgba(0x1d0a10, 0.9);
    ctx.beginPath();
    ctx.arc(x, y, ring + 1, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = rgba(0xffcf4a, 0.98);
    ctx.beginPath();
    ctx.arc(x, y, ring, 0, Math.PI * 2);
    ctx.stroke();
    // Four gold clamps around the cradle.
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      ctx.fillStyle = rgba(0xfff0b0, 0.95);
      ctx.fillRect(x + Math.round(dx * (ring + 2)) - 1, y + Math.round(dy * (ring + 2)) - 1, 3, 3);
    }
    // The next pearl(s), waiting in the cradle: one, a pair, or a fan of three.
    const pr = Math.max(3, Math.round(0.27 * scale));
    const count = dropLanes.length;
    const ps = count > 1 ? Math.max(3, Math.round(pr * 0.62)) : pr;
    const sp = bubbleSprite(ps, mix(skin, 0xffffff, 0.25), null);
    const offs = count === 3
      ? [-Math.round(pr * 0.9), 0, Math.round(pr * 0.9)]
      : count === 2 ? [-Math.round(pr * 0.55), Math.round(pr * 0.55)] : [0];
    for (const dx of offs) ctx.drawImage(sp.canvas, x + dx - ps - 1, y - ps - 1);
    // A bold chevron pointing down into the table.
    const cy2 = y + ring + 4;
    ctx.fillStyle = rgba(0xffe28a, 0.92);
    ctx.fillRect(x - 4, cy2, 9, 1);
    ctx.fillRect(x - 3, cy2 + 1, 7, 1);
    ctx.fillRect(x - 2, cy2 + 2, 5, 1);
    ctx.fillRect(x - 1, cy2 + 3, 3, 1);
    ctx.fillRect(x, cy2 + 4, 1, 1);
  }

  /** Trace one lane's ballistic path to its first peg and a reflected bounce hint. */
  function traceLane(lane) {
    const R = 0.27;
    const dt = 1 / 60;
    let x = aim + lane.dx;
    let y = BOARD.spawnY;
    let vx = lane.vx;
    let vy = lane.vy;
    const points = [];
    let hit = null;
    const pegs = pegList.filter((p) => p.alive && p.y <= BOARD.spawnY - 0.3);
    for (let i = 0; i < 220; i += 1) {
      vy += GRAVITY * dt;
      x += vx * dt;
      y += vy * dt;
      if (x < BOARD.minX + R) { x = BOARD.minX + R; vx = -vx * 0.56; }
      else if (x > BOARD.maxX - R) { x = BOARD.maxX - R; vx = -vx * 0.56; }
      let found = null;
      for (const peg of pegs) {
        const dx = x - peg.x;
        const dy = y - peg.y;
        const rr = peg.r + R;
        if (dx * dx + dy * dy < rr * rr) { found = { peg, dx, dy, rr }; break; }
      }
      if (found) {
        const d = Math.hypot(found.dx, found.dy) || 0.0001;
        const nx = found.dx / d;
        const ny = found.dy / d;
        const hx = found.peg.x + nx * found.rr;
        const hy = found.peg.y + ny * found.rr;
        const vn = vx * nx + vy * ny;
        const e = 0.88;
        let bvx = vx - (1 + e) * vn * nx + nx * 0.85;
        let bvy = vy - (1 + e) * vn * ny + ny * 0.85;
        let bx = hx + nx * 0.02;
        let by = hy + ny * 0.02;
        const bounce = [];
        for (let j = 0; j < 24; j += 1) {
          bvy += GRAVITY * dt;
          bx += bvx * dt;
          by += bvy * dt;
          if (bx < BOARD.minX + R || bx > BOARD.maxX - R || by < BOARD.minY + 0.1) break;
          if (j % 2 === 0) bounce.push({ x: bx, y: by });
        }
        hit = { x: hx, y: hy, bounce };
        break;
      }
      if (i % 2 === 0) points.push({ x, y });
      if (y < BOARD.minY + 0.1) break;
    }
    return { points, hit };
  }

  function drawTrajectory() {
    if (!trajectory || !aiming) return;
    const lanes = dropLanes;
    const multi = lanes.length > 1;
    const colors = [0x8ff5ff, 0xffcf4a, 0xff7ab0];
    ctx.save();
    lanes.forEach((lane, i) => {
      const color = multi ? colors[i % colors.length] : 0x8ff5ff;
      const { points, hit } = traceLane(lane);
      ctx.fillStyle = rgba(color, multi ? 0.78 : 0.55);
      for (const p of points) {
        ctx.fillRect(Math.round(artX(p.x)), Math.round(artY(p.y)), multi ? 2 : 1, 2);
      }
      if (hit) {
        const hx = Math.round(artX(hit.x));
        const hy = Math.round(artY(hit.y));
        ctx.fillStyle = rgba(0x1d0a10, 0.7);
        ctx.fillRect(hx - 3, hy - 1, 7, 3);
        ctx.fillRect(hx - 1, hy - 3, 3, 7);
        ctx.fillStyle = rgba(color, 0.95);
        ctx.fillRect(hx - 2, hy, 5, 1);
        ctx.fillRect(hx, hy - 2, 1, 5);
        ctx.fillStyle = rgba(color, 0.36);
        for (const p of hit.bounce) {
          ctx.fillRect(Math.round(artX(p.x)), Math.round(artY(p.y)), 1, 1);
        }
      }
    });
    ctx.restore();
  }

  /** X2 / X3 badge beside the launcher so the next drop count is unmissable. */
  function drawDropBadge() {
    const count = dropLanes.length;
    if (count < 2 || !aiming) return;
    const sx = Math.round(artX(aim));
    const sy = Math.round(artY(BOARD.spawnY + 0.42));
    const ring = Math.max(4, Math.round(0.34 * scale));
    const bw = 19;
    const bh = 13;
    const bx = Math.round(aim >= 0 ? sx - ring - 4 - bw : sx + ring + 4);
    const by = sy - Math.round(bh / 2);
    ctx.save();
    ctx.fillStyle = rgba(0x140810, 0.92);
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = rgba(0xffcf4a, 0.95);
    ctx.fillRect(bx, by, bw, 1);
    ctx.fillRect(bx, by + bh - 1, bw, 1);
    ctx.fillRect(bx, by, 1, bh);
    ctx.fillRect(bx + bw - 1, by, 1, bh);
    drawText(ctx, `X${count}`, bx + 4, by + 3, { color: "#ffe9a8", shadow: "#5a1c28" });
    ctx.restore();
  }

  function drawNpcs() {
    const bobA = Math.round(Math.sin(clock * 2.6) * 1);
    const pxp = Math.round(artX(BOARD.maxX - 0.55));
    const pyp = Math.round(artY(BOARD.minY + 0.55)) + bobA;
    ctx.save();
    // Pip the Croupier (bottom right): a tiny violet imp in a red bow tie.
    ctx.fillStyle = rgba(0x030107, 0.4);
    ctx.fillRect(pxp - 4, pyp + 7, 9, 2);
    ctx.fillStyle = rgba(0x9b5cff, 0.96);
    ctx.fillRect(pxp - 3, pyp - 2, 7, 8);
    ctx.fillRect(pxp - 4, pyp - 4, 9, 4);
    ctx.fillStyle = rgba(0xffcf4a);
    ctx.fillRect(pxp - 5, pyp - 7, 2, 3);
    ctx.fillRect(pxp + 4, pyp - 7, 2, 3);
    ctx.fillStyle = rgba(0x6fe7ff);
    ctx.fillRect(pxp - 2, pyp - 2, 2, 1);
    ctx.fillRect(pxp + 1, pyp - 2, 2, 1);
    ctx.fillStyle = rgba(0xff5a6e);
    ctx.fillRect(pxp - 2, pyp + 3, 2, 2);
    ctx.fillRect(pxp + 1, pyp + 3, 2, 2);
    ctx.fillStyle = rgba(0xffe066);
    ctx.fillRect(pxp, pyp + 3, 1, 1);

    // Mab the Railrunner (bottom left): a ginger imp with a cyan racket.
    const bobB = Math.round(Math.sin(clock * 3.1 + 1) * 1);
    const mx = Math.round(artX(BOARD.minX + 0.62));
    const my = Math.round(artY(BOARD.minY + 0.55)) + bobB;
    ctx.fillStyle = rgba(0x030107, 0.4);
    ctx.fillRect(mx - 4, my + 7, 10, 2);
    ctx.fillStyle = rgba(0xffb347, 0.96);
    ctx.fillRect(mx - 4, my - 1, 8, 6);
    ctx.fillRect(mx - 4, my - 4, 7, 4);
    ctx.fillStyle = rgba(0xffcf4a);
    ctx.fillRect(mx - 5, my - 6, 2, 3);
    ctx.fillRect(mx + 1, my - 6, 2, 3);
    ctx.fillStyle = rgba(0x1a0f18);
    ctx.fillRect(mx - 2, my - 2, 1, 1);
    ctx.fillRect(mx + 1, my - 2, 1, 1);
    ctx.strokeStyle = rgba(0x6fe7ff, 0.95);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(mx + 6, my - 1, 2.4, 4.2, -0.3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mx + 4, my + 2);
    ctx.lineTo(mx + 2, my + 5);
    ctx.stroke();
    ctx.restore();
  }

  function drawAimArc() {
    const x = Math.round(artX(aim));
    if (aiming) {
      for (let i = 1; i <= 20; i += 1) {
        const t = i * 0.042;
        const y = Math.round(artY(BOARD.spawnY - 0.35 - 1.6 * t - 8.75 * t * t));
        if (y > h) break;
        const s = i < 6 ? 3 : i < 12 ? 2 : 1;
        const off = s >> 1;
        ctx.fillStyle = rgba(0x1d0a10, 0.5);
        ctx.fillRect(x - off + 1, y + 1, s, s);
        ctx.fillStyle = rgba(mix(skin, 0xffffff, i < 10 ? 0.55 : 0.3), i < 15 ? 0.95 : 0.55);
        ctx.fillRect(x - off, y, s, s);
      }
      return;
    }
    // Mid-drop the aim line still steers the updraft: keep a column of marks
    // so the direction you are steering toward stays readable.
    if (!liveBalls.some((b) => b?.alive)) return;
    const top = Math.round(artY(BOARD.spawnY - 0.4));
    const bottom = Math.round(artY(0.4));
    ctx.fillStyle = rgba(0x1d0a10, 0.45);
    for (let y = top; y < bottom; y += 7) ctx.fillRect(x + 1, y + 1, 2, 3);
    ctx.fillStyle = rgba(mix(skin, 0xffffff, 0.6), 0.6);
    for (let y = top; y < bottom; y += 7) ctx.fillRect(x, y, 1, 3);
  }

  let liveBalls = [];

  /** Repel a background element from the nearest live pearl, in art px. */
  function ballPush(x, y) {
    let dx = 0;
    let dy = 0;
    let near = 0;
    for (const ball of liveBalls) {
      if (!ball?.alive) continue;
      const bx = artX(ball.x);
      const by = artY(ball.y);
      const d = Math.hypot(x - bx, y - by);
      if (d < 56 && d > 0.01) {
        const k = (1 - d / 56) * 13;
        dx += ((x - bx) / d) * k;
        dy += ((y - by) / d) * k;
        near = Math.max(near, 1 - d / 56);
      }
    }
    return { dx, dy, near };
  }

  function drawChips() {
    // Loose chips and cards drifting across the hall, fleeing the pearl.
    for (let i = 0; i < 4; i += 1) {
      const depth = i % 2;
      const dir = i % 2 ? 1 : -1;
      const speed = (2.5 + depth * 3) * (reduceMotion ? 0.3 : 1);
      const x = ((i * 157 + clock * speed * dir) % (w + 40) + w + 40) % (w + 40) - 20;
      const y = h * (0.3 + 0.13 * i) + Math.sin(clock * 0.7 + i) * 6;
      const push = ballPush(x, y);
      const fx = Math.round(x + push.dx * 2.5);
      const fy = Math.round(y + push.dy * 2.5);
      const card = Math.floor(clock * 0.6 + i) % 2 === 0;
      ctx.fillStyle = rgba([0xff5a6e, 0xffcf4a, 0x5ce1e6, 0xa77bff][i % 4], 0.2 + depth * 0.1 + push.near * 0.3);
      if (card) ctx.fillRect(fx, fy, 4, 3);
      else ctx.fillRect(fx, fy, 3, 4);
      ctx.fillStyle = rgba(0xffffff, 0.35);
      ctx.fillRect(fx + 1, fy + 1, 1, 1);
    }
  }

  function drawPlankton() {
    for (let i = 0; i < 26; i += 1) {
      const x = ((i * 97 + clock * 3 + Math.sin(clock * 0.5 + i) * 6) % w + w) % w;
      const y = ((i * 53 + clock * 1.4) % h + h) % h;
      const push = ballPush(x, y);
      ctx.fillStyle = rgba(0xffd9a0, (fever ? 0.2 : 0.12) + 0.08 * Math.sin(clock + i) + push.near * 0.35);
      ctx.fillRect(Math.round(x + push.dx), Math.round(y + push.dy), 1, 1);
    }
  }

  function drawCurtains() {
    // Velvet drapes hugging the edges, two depths. Behind the table.
    const calm = reduceMotion ? 0.25 : 1;
    const drapes = [
      { x: w * 0.03, width: 10, len: h * 0.85, speed: 0.55, amp: 5, color: theme.near },
      { x: w * 0.1, width: 6, len: h * 0.6, speed: 0.85, amp: 3, color: theme.far },
      { x: w * 0.97, width: 10, len: h * 0.9, speed: 0.5, amp: 6, color: theme.near },
      { x: w * 0.9, width: 6, len: h * 0.62, speed: 0.8, amp: 4, color: theme.far },
    ];
    const segs = 18;
    for (const s of drapes) {
      ctx.fillStyle = s.color;
      for (let i = 0; i < segs; i += 1) {
        const u = i / segs;
        const y = u * s.len;
        const x = s.x + Math.sin(clock * s.speed * calm + u * 2.2) * s.amp * u;
        const segH = Math.ceil(s.len / segs) + 1;
        ctx.fillRect(Math.round(x), Math.round(y), s.width, segH);
        // A gold fold highlight every few segments.
        if (i % 3 === 0) {
          ctx.fillStyle = rgba(0xffcf4a, 0.05);
          ctx.fillRect(Math.round(x) + 1, Math.round(y), 1, segH);
          ctx.fillStyle = s.color;
        }
      }
    }
  }

  function drawSparks() {
    // Golden motes rising off the floor lights.
    for (let i = 0; i < 16; i += 1) {
      const depth = (i % 3) + 1;
      const speed = (6 + depth * 5) * (reduceMotion ? 0.3 : 1);
      const x = ((i * 73 + Math.sin(clock * 0.4 + i) * 10) % w + w) % w;
      const y = h - ((i * 61 + clock * speed) % (h + 30));
      const push = ballPush(x, y);
      if (push.near > 0.55) continue; // the pearl pops it
      const size = depth;
      ctx.fillStyle = rgba(0xffcf4a, 0.10 + depth * 0.04);
      ctx.fillRect(Math.round(x + push.dx), Math.round(y + push.dy), size, size);
      ctx.fillStyle = rgba(0xfff3d0, 0.28);
      ctx.fillRect(Math.round(x + push.dx), Math.round(y + push.dy), 1, 1);
    }
  }

  function drawShimmer() {
    // Marquee light sweeps across the ceiling, three slow waves.
    ctx.lineWidth = 1;
    for (let i = 0; i < 3; i += 1) {
      const y = 18 + i * 16 + Math.sin(clock * 0.5 + i) * 4;
      ctx.strokeStyle = rgba(0xffcf4a, 0.05 + i * 0.012);
      ctx.beginPath();
      for (let x = 0; x <= w; x += 4) {
        const yy = y + Math.sin(x * 0.05 + clock * (0.6 + i * 0.2)) * 2;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
  }

  // Big faint card suits drifting behind the table.
  const SUITS = [
    ["...X...", "..XXX..", ".XXXXX.", "XXXXXXX", "XXXXXXX", ".XXXXX.", "...X..."], // spade body
    GLYPHS.heart,
    ["...X...", "..XXX..", ".XXXXX.", "XXXXXXX", ".XXXXX.", "..XXX..", "...X..."], // diamond
    ["...X...", "..XXX..", "...X...", ".XX.XX.", "XXXXXXX", "XXXXXXX", "...X..."], // club
  ];

  function drawSuits() {
    const props = [
      { x: w * 0.16, y: h * 0.22, size: 4, suit: 0, speed: 0.35 },
      { x: w * 0.78, y: h * 0.42, size: 5, suit: 1, speed: 0.22 },
      { x: w * 0.32, y: h * 0.72, size: 3, suit: 2, speed: 0.28 },
      { x: w * 0.68, y: h * 0.85, size: 4, suit: 3, speed: 0.18 },
    ];
    for (const prop of props) {
      const pattern = SUITS[prop.suit];
      const size = prop.size;
      const span = h + 7 * size + 80;
      const y = ((prop.y + clock * prop.speed) % span) - 40;
      const x = prop.x + Math.sin(clock * 0.2 + prop.suit) * 8;
      const suitCol = fever ? RAINBOW[(prop.suit + Math.floor(clock * 5)) % RAINBOW.length] : 0xffcf4a;
      ctx.fillStyle = fever ? rgba(suitCol, 0.16) : rgba(0xffcf4a, 0.1);
      for (let row = 0; row < pattern.length; row += 1) {
        for (let col = 0; col < pattern[row].length; col += 1) {
          if (pattern[row][col] === "X") ctx.fillRect(Math.round(x + col * size), Math.round(y + row * size), size, size);
        }
      }
    }
  }

  // Twinkling confetti stars scattered through the room: the vibrant layer.
  function drawGlitter() {
    const colors = [0xff5a6e, 0xffcf4a, 0x62e6ff, 0x6bff9e, 0xc392ff, 0xffa53c];
    const count = reduceMotion ? 10 : 30;
    for (let i = 0; i < count; i += 1) {
      const tw = Math.sin(clock * (1.6 + (i % 5) * 0.35) + i * 2.17);
      if (tw <= 0.1) continue;
      const a = 0.12 + tw * (fever ? 0.5 : 0.3);
      const x = ((i * 131 + clock * (2 + (i % 4)) + Math.sin(clock * 0.4 + i) * 16) % w + w) % w;
      const y = ((i * 71 + Math.sin(clock * 0.5 + i * 1.3) * 10) % h + h) % h;
      const col = colors[i % colors.length];
      const fx = Math.round(x);
      const fy = Math.round(y);
      if (tw > 0.75) {
        ctx.fillStyle = rgba(col, a);
        ctx.fillRect(fx - 1, fy, 3, 1);
        ctx.fillRect(fx, fy - 1, 1, 3);
        ctx.fillStyle = rgba(0xffffff, a);
        ctx.fillRect(fx, fy, 1, 1);
      } else {
        ctx.fillStyle = rgba(col, a);
        ctx.fillRect(fx, fy, 1, 1);
      }
    }
  }

  // ------------------------------------------------------------ shake / flash

  let shakeAmt = 0;
  let flashAmt = 0;
  let flashDecay = 4;
  let punchAmt = 0;

  let shakeScale = 1;
  function setShakeScale(on) { shakeScale = on ? 1 : 0; }
  const shake = (amount) => { shakeAmt = Math.max(shakeAmt, reduceMotion ? amount * 0.15 : amount * shakeScale); };
  const punch = (amount) => { punchAmt = Math.max(punchAmt, reduceMotion ? amount * 0.25 : amount * shakeScale); };
  const flash = (amount, decay = 4) => {
    flashAmt = Math.max(flashAmt, reduceMotion ? amount * 0.5 : amount);
    flashDecay = decay;
  };

  // ------------------------------------------------------------ frame

  let time = 0;

  function render(dt, balls) {
    time += dt;
    clock = time;
    if (titleMode) {
      drawTitleScene(ctx, { w, h, time, px, calm: reduceMotion });
      return;
    }
    liveBalls = balls ?? [];
    syncPegs(dt);
    for (const ball of balls ?? []) trail(ball);
    updateParticles(dt);
    updateRings(dt);

    shakeAmt *= Math.exp(-dt * 8);
    punchAmt *= Math.exp(-dt * 9);
    flashAmt *= Math.exp(-dt * flashDecay);
    const sx = Math.round((Math.random() - 0.5) * shakeAmt * 18);
    const sy = Math.round((Math.random() - 0.5) * shakeAmt * 11);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (backdrop) ctx.drawImage(backdrop, 0, 0);
    else { ctx.fillStyle = "#03060c"; ctx.fillRect(0, 0, w, h); }
    drawCurtains();
    drawSuits();
    drawSparks();
    drawChips();
    drawPlankton();
    drawGlitter();
    drawShimmer();

    ctx.save();
    // Punch: a quick zoom toward the middle on big events.
    const zoom = 1 + punchAmt;
    if (punchAmt > 0.001) {
      ctx.translate(w / 2, h / 2);
      ctx.scale(zoom, zoom);
      ctx.translate(-w / 2, -h / 2);
    }
    ctx.translate(sx, sy);
    drawVaultWindow();
    for (const peg of pegList) drawPeg(peg);
    drawDrain();
    drawLauncher();
    drawAimArc();
    drawTrajectory();
    drawDropBadge();
    drawNpcs();
    setBalls(balls ?? []);
    drawParticles();
    drawRings();
    ctx.restore();

    // Hot streak: a warm neon wash pulses around the whole room.
    if (fever) {
      const pulse = 0.5 + 0.5 * Math.sin(clock * 7);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const glow = ctx.createRadialGradient(w / 2, h / 2, h * 0.25, w / 2, h / 2, h * 0.85);
      glow.addColorStop(0, "rgba(255, 150, 60, 0)");
      glow.addColorStop(1, `rgba(255, 96, 40, ${0.10 + pulse * 0.06})`);
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    if (flashAmt > 0.003) {
      ctx.fillStyle = rgba(0xfff3dd, Math.min(0.6, flashAmt));
      ctx.fillRect(0, 0, w, h);
    }

    // Cabinet HUD: unlit pixel panels drawn last, so flashes and shake never
    // smear the readouts.
    if (hudVisible) {
      const bx0 = artX(BOARD.minX - 0.55) / hudU;
      const bx1 = artX(BOARD.maxX + 0.55) / hudU;
      const by0 = artY(BOARD.maxY + 0.55) / hudU;
      const by1 = artY(BOARD.minY - 0.9) / hudU;
      hud.draw(ctx, { w, h, u: hudU, dt, time, board: { x0: bx0, x1: bx1, y0: by0, y1: by1 } });
    }
  }

  // ------------------------------------------------------------ settings

  function setBloom(on) { bloomEnabled = on; }
  function setPixel(on) { pixelated = on; resize(); }
  function setReducedMotion(on) {
    reduceMotion = Boolean(on) || (typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches));
  }
  function setSkin(hex) { skin = hex; }
  function setHUD(s) { hud.setHUD(s); }
  function setHudVisible(on) { hudVisible = Boolean(on); }
  function popup(text, cssX, cssY, cls = "") {
    const lx = ((cssX - offX) / px) / hudU;
    const ly = ((cssY - offY) / px) / hudU;
    hud.popup(lx, ly, text, cls);
  }

  function dispose() {
    window.removeEventListener("resize", resize);
  }

  window.addEventListener("resize", resize);
  resize();

  return {
    setStage, syncPegs, setBalls, trail, burst, ring, coinShower, shake, punch, flash,
    setAim, setAiming, setDropPlan, setGate, aimFromScreen, project, resize, render, dispose,
    setBloom, setPixel, setReducedMotion, setShakeScale, setTrajectory, setSkin, setFever,
    setHUD, popup, setHudVisible, setTitleMode,
  };
}
