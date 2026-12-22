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

import { BOARD, PEG_COLORS } from "./constants.js";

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

// Each stage theme owns a water ramp, a peg tint and two kelp depths, so the
// reef changes mood as you sink: sunlit shelf, kelp cathedral, lantern
// garden, trench, bone reef, long sink.
const THEMES = [
  { water: [[52, 132, 162], [32, 88, 126], [22, 48, 92], [16, 24, 58]], peg: 0x9ff2ff, far: "#17475c", near: "#0a2430" },
  { water: [[38, 124, 138], [24, 80, 106], [18, 44, 82], [16, 24, 58]], peg: 0x9cffcf, far: "#175a4c", near: "#0a2a26" },
  { water: [[64, 114, 156], [38, 74, 116], [22, 42, 84], [16, 24, 58]], peg: 0xd7b4ff, far: "#3c2a66", near: "#1a1230" },
  { water: [[32, 140, 130], [22, 90, 98], [18, 46, 82], [16, 24, 58]], peg: 0x8fc4ff, far: "#163a60", near: "#081a2e" },
  { water: [[74, 112, 136], [46, 76, 102], [22, 44, 78], [16, 24, 58]], peg: 0xffc2cf, far: "#5a2f3c", near: "#2a121c" },
  { water: [[38, 124, 152], [24, 78, 112], [18, 42, 84], [16, 24, 58]], peg: 0xa8b4ff, far: "#1c2a5e", near: "#0c1230" },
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

export function createView(canvas, { bloom = true } = {}) {
  const ctx = canvas.getContext("2d", { alpha: false });
  ctx.imageSmoothingEnabled = false;

  let w = 1;      // art width
  let h = 1;      // art height
  let px = 2;     // art pixel size in CSS px (always an integer)
  let offX = 0;   // canvas offset inside the viewport
  let offY = 0;
  let scale = 1;  // world units -> art pixels
  let cx = 0;
  let cy = 0;

  let bloomEnabled = bloom;
  let fever = false;
  function setFever(on) { fever = Boolean(on); }
  let pixelated = true;
  let reduceMotion = typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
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
    // as it darkens: teal near the surface, indigo, then a violet ink floor.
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

    // Sun shafts from the surface, dithered at the edges.
    g.save();
    g.globalCompositeOperation = "lighter";
    for (let i = 0; i < 4; i += 1) {
      const x = w * (0.2 + i * 0.22) + Math.sin(i * 2.1) * w * 0.05;
      const width = 10 + i * 6;
      const grad2 = g.createLinearGradient(0, 0, 0, h * 0.8);
      grad2.addColorStop(0, "rgba(90, 160, 180, 0.14)");
      grad2.addColorStop(1, "rgba(90, 160, 180, 0)");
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

    scale = Math.min(w / (VIEW.maxX - VIEW.minX), h / (VIEW.maxY - VIEW.minY));
    cx = w / 2;
    // Centre the world box vertically.
    cy = h / 2 - ((VIEW.minY + VIEW.maxY) / 2) * scale;

    buildBackdrop();
  }

  // ------------------------------------------------------------ pegs

  let pegList = [];
  let clock = 0;

  const colorOf = (peg) => {
    const base = mix(PEG_COLORS[peg.type] ?? PEG_COLORS.peg, theme.peg, 0.22);
    const jitter = (((peg.id ?? 0) * 2654435761) >>> 0) % 24 - 12;
    return mix(base, jitter > 0 ? 0xffffff : 0x081426, Math.abs(jitter) / 90);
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

  function drawPeg(peg) {
    const appear = Math.max(0, Math.min(1, peg.appear ?? 1));
    const pop = peg.popT ?? 0;
    const k = peg.alive ? 1 : 1 - pop;
    if (k <= 0.02) return;
    const x = Math.round(artX(peg.x));
    const y = Math.round(artY(peg.y));
    const r = Math.max(2, Math.round(peg.r * scale * k));
    const glow = peg.glow ?? 0;
    const base = peg.baseColor;
    const lit = mix(base, 0xffffff, Math.min(0.85, glow * 0.6));
    const alpha = appear * (peg.alive ? 1 : 1 - pop);
    if (alpha <= 0.02) return;
    ctx.globalAlpha = alpha;

    // Contact shadow: one pixel down-right, the way a pixel artist grounds
    // a sprite. Drawn under every peg type.
    if (peg.type === "peg") {
      ctx.fillStyle = rgba(0x01050b, 0.55);
      ctx.beginPath();
      ctx.arc(x + 1, y + 1, r, 0, Math.PI * 2);
      ctx.fill();
    }

    switch (peg.type) {
      case "ward": {
        drawAnemone(x, y, r, lit, glow, peg);
        break;
      }
      case "warden": {
        drawLeviathan(x, y, r, lit, glow, peg);
        break;
      }
      case "guard": {
        drawGuard(x, y, r, lit, glow, peg);
        break;
      }
      case "crystal": {
        drawDiamond(x, y, r, lit, glow);
        break;
      }
      case "bomb": {
        drawUrchin(x, y, r, lit, glow);
        break;
      }
      case "prism": {
        drawPrism(x, y, r, lit, glow);
        break;
      }
      case "lucky": {
        drawClover(x, y, r, lit, glow);
        break;
      }
      case "heart": {
        drawShell(x, y, r, lit, glow);
        break;
      }
      default: {
        drawBubble(x, y, r, lit, glow, peg);
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawBubble(x, y, r, color, glow, peg) {
    if (glow > 0) halo(x, y, r, color, glow);
    const variant = (peg.id ?? 0) % 3;
    if (variant === 1) {
      // A denser bead rather than a hollow bubble.
      ctx.fillStyle = rgba(mix(color, 0x07202e, 0.35));
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgba(mix(color, 0xffffff, 0.45), 0.8);
      ctx.beginPath();
      ctx.arc(x - 1, y - 1, Math.max(1, r - 2), 0, Math.PI * 2);
      ctx.fill();
    } else if (variant === 2) {
      // A barnacle: a lower crescent with two ridges.
      ctx.strokeStyle = rgba(color);
      ctx.lineWidth = Math.max(1, Math.round(r * 0.4));
      ctx.beginPath();
      ctx.arc(x, y, r - 1, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
      ctx.fillStyle = rgba(mix(color, 0xffffff, 0.35));
      ctx.fillRect(x - 1, y - 1, 1, 1);
      ctx.fillRect(x + 1, y, 1, 1);
    } else {
      ctx.fillStyle = rgba(color);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgba(0x07202e);
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1, r - Math.max(1, Math.round(r * 0.32))), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = rgba(mix(color, 0xffffff, 0.75));
    ctx.fillRect(x - Math.round(r * 0.4), y - Math.round(r * 0.4), 1, 1);
  }

  function drawAnemone(x, y, r, color, glow, peg) {
    if (glow > 0) halo(x, y, r * 1.4, color, glow);
    const hp = peg.maxHp > 1 ? Math.max(0, peg.hp) / peg.maxHp : 1;
    const ring = Math.max(1, Math.round(r * 0.34));
    ctx.strokeStyle = rgba(color);
    ctx.lineWidth = ring;
    ctx.beginPath();
    ctx.arc(x, y, r - ring / 2, 0, Math.PI * 2);
    ctx.stroke();
    // Tendrils: length and count carry the ward's remaining hp.
    const n = 8;
    const phase = clock * 0.9 + (peg.id ?? 0);
    ctx.fillStyle = rgba(mix(color, 0xffffff, 0.25));
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2 + phase * 0.25;
      const len = Math.round(r * (0.35 + 0.55 * hp) * (0.8 + 0.2 * Math.sin(phase + i)));
      const tx = x + Math.round(Math.cos(a) * (r + len));
      const ty = y + Math.round(Math.sin(a) * (r + len));
      ctx.strokeStyle = rgba(mix(color, 0xffffff, 0.2), 0.8);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }
    // The eye follows the nearest pearl.
    let ox = 0;
    let oy = 0;
    let best = 40;
    for (const ball of liveBalls) {
      if (!ball?.alive) continue;
      const ddx = artX(ball.x) - x;
      const ddy = artY(ball.y) - y;
      const d = Math.hypot(ddx, ddy);
      if (d < best) {
        best = d;
        ox = Math.max(-2, Math.min(2, Math.round(ddx / 10)));
        oy = Math.max(-2, Math.min(2, Math.round(ddy / 10)));
      }
    }
    ctx.fillStyle = rgba(mix(color, 0xffffff, 0.5));
    const blink = Math.sin(clock * 1.4 + (peg.id ?? 0) * 1.9) > 0.985;
    if (blink) {
      ctx.fillRect(x + ox - 1, y + oy, 3, 1);
    } else {
      ctx.beginPath();
      ctx.arc(x + ox, y + oy, Math.max(1, Math.round(r * 0.22)), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawLeviathan(x, y, r, color, glow, peg) {
    const variant = peg.variant ?? "eye";
    const pulse = 1 + Math.sin(clock * 3.2) * 0.05;
    const rr = Math.round(r * pulse);
    halo(x, y, rr * 1.7, color, 0.4 + glow);

    if (variant === "maw") {
      // A clam: two thick shell arcs, teeth and a bright pearl inside.
      ctx.strokeStyle = rgba(color);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, rr, Math.PI * 0.05, Math.PI * 0.95);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, rr, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
      ctx.fillStyle = rgba(mix(color, 0xffffff, 0.35));
      for (let i = 0; i < 7; i += 1) {
        const a = Math.PI * (0.12 + i * 0.12);
        ctx.fillRect(Math.round(x + Math.cos(a) * (rr - 3)), Math.round(y + Math.sin(a) * (rr - 3)), 1, 2);
        ctx.fillRect(Math.round(x - Math.cos(a) * (rr - 3)), Math.round(y + Math.sin(a) * (rr - 3)), 1, 2);
      }
      const open = 0.5 + 0.5 * Math.sin(clock * 2.4);
      ctx.fillStyle = rgba(mix(0xffe97a, 0xffffff, open * 0.6));
      ctx.beginPath();
      ctx.arc(x, y, Math.max(2, Math.round(rr * (0.22 + open * 0.14))), 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    if (variant === "angler") {
      // A round body with a single eye, teeth and a glowing lure.
      ctx.fillStyle = rgba(mix(color, 0x07202e, 0.65));
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgba(color);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = rgba(0xffffff);
      ctx.beginPath();
      ctx.arc(x + 2, y - 2, Math.max(2, Math.round(rr * 0.28)), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgba(0x04101c);
      ctx.beginPath();
      ctx.arc(x + 2, y - 1, Math.max(1, Math.round(rr * 0.14)), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgba(mix(color, 0xffffff, 0.5));
      for (let i = -2; i <= 2; i += 1) {
        ctx.beginPath();
        ctx.moveTo(x + i * 4 - 1, y + rr - 1);
        ctx.lineTo(x + i * 4 + 1, y + rr - 1);
        ctx.lineTo(x + i * 4, y + rr - 4);
        ctx.fill();
      }
      const sway = Math.sin(clock * 1.8) * 2;
      ctx.strokeStyle = rgba(mix(color, 0xffffff, 0.4));
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y - rr);
      ctx.lineTo(x + sway, y - rr - 7);
      ctx.stroke();
      halo(x + sway, y - rr - 8, 2, 0xffe97a, 0.5);
      ctx.fillStyle = rgba(0xffe97a);
      ctx.beginPath();
      ctx.arc(x + sway, y - rr - 8, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgba(0xffffff);
      ctx.fillRect(x + sway, y - rr - 9, 1, 1);
      return;
    }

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
    // A slit pupil, opening and closing.
    const open = 0.55 + 0.45 * Math.sin(clock * 2.2);
    const ph = Math.max(2, Math.round(rr * 0.62 * open));
    const pw = Math.max(1, Math.round(rr * 0.2));
    ctx.fillStyle = rgba(0x040a12);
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
  }

  function drawGuard(x, y, r, color, glow, peg) {
    if (glow > 0) halo(x, y, r, color, glow);
    ctx.strokeStyle = rgba(color);
    ctx.lineWidth = Math.max(1, Math.round(r * 0.3));
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    const a = clock * 1.6 + (peg.id ?? 0);
    ctx.fillStyle = rgba(mix(color, 0xffffff, 0.4));
    for (let i = 0; i < 3; i += 1) {
      const ta = a + (i / 3) * Math.PI * 2;
      ctx.fillRect(Math.round(x + Math.cos(ta) * r), Math.round(y + Math.sin(ta) * r), 1, 1);
    }
  }

  function drawDiamond(x, y, r, color, glow) {
    if (glow > 0) halo(x, y, r * 1.3, color, glow);
    const s = Math.max(2, Math.round(r * 0.9));
    ctx.fillStyle = rgba(color);
    ctx.beginPath();
    ctx.moveTo(x, y - s);
    ctx.lineTo(x + s, y);
    ctx.lineTo(x, y + s);
    ctx.lineTo(x - s, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = rgba(mix(color, 0xffffff, 0.7));
    ctx.beginPath();
    ctx.moveTo(x, y - Math.round(s * 0.55));
    ctx.lineTo(x + Math.round(s * 0.55), y);
    ctx.lineTo(x, y + Math.round(s * 0.55));
    ctx.lineTo(x - Math.round(s * 0.55), y);
    ctx.closePath();
    ctx.fill();
  }

  function drawUrchin(x, y, r, color, glow) {
    if (glow > 0) halo(x, y, r, color, glow);
    ctx.strokeStyle = rgba(color);
    ctx.lineWidth = 1;
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * (r * 0.5), y + Math.sin(a) * (r * 0.5));
      ctx.lineTo(x + Math.cos(a) * r * 1.25, y + Math.sin(a) * r * 1.25);
      ctx.stroke();
    }
    ctx.fillStyle = rgba(color);
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1, Math.round(r * 0.55)), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rgba(mix(color, 0xffffff, 0.6));
    ctx.fillRect(x - 1, y - 1, 1, 1);
  }

  function drawPrism(x, y, r, color, glow) {    if (glow > 0) halo(x, y, r, color, glow);
    for (let i = 3; i >= 1; i -= 1) {
      ctx.strokeStyle = rgba(i === 1 ? mix(color, 0xffffff, 0.5) : color, 0.9);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1, Math.round((r * i) / 3)), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = rgba(0xffffff);
    ctx.fillRect(x, y, 1, 1);
  }

  function drawClover(x, y, r, color, glow) {
    if (glow > 0) halo(x, y, r, color, glow);
    const leaf = Math.max(1, Math.round(r * 0.42));
    const off = Math.max(1, Math.round(r * 0.5));
    ctx.fillStyle = rgba(mix(color, 0xe8c37a, 0.25));
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      ctx.beginPath();
      ctx.arc(x + dx * off, y + dy * off, leaf, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = rgba(mix(color, 0xffffff, 0.7));
    ctx.fillRect(x - 1, y - 1, 2, 2);
    ctx.strokeStyle = rgba(mix(color, 0xe8c37a, 0.3));
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y + off);
    ctx.lineTo(x + 1, y + r + 1);
    ctx.stroke();
  }

  function drawShell(x, y, r, color, glow) {
    if (glow > 0) halo(x, y, r, color, glow);
    ctx.fillStyle = rgba(color);
    ctx.beginPath();
    ctx.arc(x, y, r * 0.85, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = rgba(mix(color, 0x04101c, 0.45));
    ctx.lineWidth = 1;
    for (let i = -2; i <= 2; i += 1) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + i * r * 0.32, y - r * 0.8);
      ctx.stroke();
    }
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
      ballGlow(x, y, r, 1.4);
      // Dark rim first so the pearl pops against the reef, then the body
      // and a hard highlight - the pixel-art read of a wet sphere.
      ctx.fillStyle = rgba(0x04101c, 0.9);
      ctx.beginPath();
      ctx.arc(x, y, r + 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgba(mix(skin, 0xffffff, 0.55));
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x - Math.max(1, r - 2), y - Math.max(1, r - 2), 2, 2);
      ctx.fillStyle = rgba(skin, 0.9);
      ctx.fillRect(x - Math.max(1, r - 3), y + Math.max(1, r - 3), 1, 1);
    }
  }

  // ------------------------------------------------------------ particles

  const parts = Array.from({ length: MAX_PARTICLES }, () => ({
    x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 1, gravity: 0, drag: 0.96, color: 0xffffff,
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

    ctx.fillStyle = "rgba(6, 18, 32, 0.78)";
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);

    // Inner depth: light from the surface above, the abyss falling dark below.
    const shade = ctx.createLinearGradient(0, y0, 0, y1);
    shade.addColorStop(0, "rgba(120, 210, 225, 0.12)");
    shade.addColorStop(0.45, "rgba(0, 0, 0, 0)");
    shade.addColorStop(1, "rgba(0, 0, 0, 0.32)");
    ctx.fillStyle = shade;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);

    // Depth lines: the vault is a water column with strata.
    ctx.strokeStyle = "rgba(80, 150, 170, 0.12)";
    ctx.lineWidth = 1;
    for (let y = y0 + 6; y < y1; y += 14) {
      ctx.beginPath();
      ctx.moveTo(x0 + 1, y + 0.5);
      ctx.lineTo(x1 - 1, y + 0.5);
      ctx.stroke();
    }
    // Faint sonar rings around the middle.
    ctx.strokeStyle = "rgba(120, 250, 235, 0.09)";
    for (let i = 1; i <= 3; i += 1) {
      ctx.beginPath();
      ctx.arc(Math.round(cx), Math.round(cy - 0.4 * scale), Math.round(i * 2.1 * scale), 0, Math.PI * 2);
      ctx.stroke();
    }

    // Caustic bands drifting down the water column.
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, x1 - x0, y1 - y0);
    ctx.clip();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 4; i += 1) {
      const yy = y0 + ((clock * 7 + i * 80) % (y1 - y0 + 100)) - 50;
      ctx.fillStyle = rgba(0x7fe8ff, 0.03 + 0.014 * Math.sin(clock * 0.8 + i));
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

    // Porthole frame: bone rim with rivets and corner studs.
    const bone = 0xc9b18c;
    ctx.strokeStyle = rgba(bone);
    ctx.lineWidth = 2;
    ctx.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1);
    ctx.strokeStyle = rgba(mix(bone, 0x04101c, 0.55));
    ctx.lineWidth = 1;
    ctx.strokeRect(x0 + 3.5, y0 + 3.5, x1 - x0 - 7, y1 - y0 - 7);

    ctx.fillStyle = rgba(mix(bone, 0x04101c, 0.25));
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

    // Marquee bulbs: the casino border. Warm dots chase around the rim.
    const bulbs = [];
    for (let x = x0 + 8; x < x1 - 6; x += 8) { bulbs.push([x, y0 + 2]); bulbs.push([x, y1 - 3]); }
    for (let y = y0 + 10; y < y1 - 8; y += 8) { bulbs.push([x0 + 2, y]); bulbs.push([x1 - 3, y]); }
    bulbs.forEach(([bx, by], i) => {
      const k = 0.35 + 0.65 * Math.max(0, Math.sin(clock * 3.2 - i * 0.45));
      ctx.fillStyle = rgba(mix(0x6a4a1e, 0xffe9a8, k), 0.85);
      ctx.fillRect(bx, by, 1, 1);
      if (k > 0.8) {
        ctx.fillStyle = rgba(0xffe9a8, 0.25);
        ctx.fillRect(bx - 1, by - 1, 3, 3);
      }
    });
  }

  function drawDrain() {
    const y = Math.round(artY(BOARD.minY - 0.55));
    const x0 = Math.round(artX(BOARD.minX - 0.55));
    const x1 = Math.round(artX(BOARD.maxX + 0.55));

    // The abyss mouth: a black band with a jagged jaw.
    ctx.fillStyle = "#01040a";
    ctx.fillRect(x0, y + 3, x1 - x0, h - y);
    ctx.fillStyle = rgba(0x0b1a28);
    ctx.beginPath();
    ctx.moveTo(x0, y + 6);
    for (let x = x0; x <= x1; x += 5) {
      ctx.lineTo(x, y + 3 + ((x / 5) % 2 ? 3 : 0));
    }
    ctx.lineTo(x1, y + 8);
    ctx.lineTo(x0, y + 8);
    ctx.closePath();
    ctx.fill();

    // Rising bubbles in the mouth.
    for (let i = 0; i < 10; i += 1) {
      const bx = x0 + ((i * 37 + clock * 9) % (x1 - x0));
      const by = y + 4 + ((i * 13 + clock * 14) % 26);
      ctx.fillStyle = rgba(0x57e6d8, 0.18);
      ctx.fillRect(Math.round(bx), Math.round(by), 1, 1);
    }

    // The gate: a sliding aperture that catches falling pearls.
    const gx = Math.round(artX(gateX));
    const gy = y + 1;
    const glowK = gateActive ? 0.7 + Math.sin(clock * 4) * 0.2 : 0.15;
    ctx.strokeStyle = rgba(gateActive ? 0x57e6d8 : 0x3a4d5c, glowK);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(gx, gy, Math.max(3, Math.round(0.42 * scale)), 0, Math.PI);
    ctx.stroke();
    ctx.strokeStyle = rgba(gateActive ? 0x9ff2e4 : 0x3a4d5c, glowK * 0.8);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(gx, gy, Math.max(2, Math.round(0.26 * scale)), 0, Math.PI);
    ctx.stroke();
  }

  let aim = 0;
  let aiming = true;
  function setAim(x) { aim = x; }
  function setAiming(on) { aiming = on; }

  function drawLauncher() {
    const x = Math.round(artX(aim));
    const y = Math.round(artY(BOARD.spawnY + 0.45));
    const sway = Math.round(Math.sin(clock * 1.6) * 1);
    ctx.strokeStyle = rgba(0xc9b18c, 0.9);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x + sway, y, Math.max(3, Math.round(0.3 * scale)), 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = rgba(mix(skin, 0xffffff, 0.6));
    ctx.fillRect(x + sway - 1, y - 1, 2, 2);
    // Two trailing tentacles, so the launcher reads as a living lure.
    ctx.strokeStyle = rgba(0xc9b18c, 0.55);
    for (let i = 1; i <= 4; i += 1) {
      ctx.fillRect(x + sway + Math.round(Math.sin(clock * 2 + i) * i * 0.3), y - i * 2, 1, 1);
    }
  }

  function drawAimArc() {
    if (!aiming) return;
    ctx.fillStyle = rgba(mix(skin, 0xffffff, 0.25), 0.85);
    for (let i = 1; i <= 14; i += 1) {
      const t = i * 0.045;
      const x = Math.round(artX(aim));
      const y = Math.round(artY(BOARD.spawnY - 0.35 - 1.6 * t - 8.75 * t * t));
      const s = i < 5 ? 2 : 1;
      ctx.fillRect(x, y, s, s);
    }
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

  function drawFish() {
    // Small silhouettes crossing the water column, fleeing the pearl.
    for (let i = 0; i < 4; i += 1) {
      const depth = i % 2;
      const dir = i % 2 ? 1 : -1;
      const speed = (2.5 + depth * 3) * (reduceMotion ? 0.3 : 1);
      const x = ((i * 157 + clock * speed * dir) % (w + 40) + w + 40) % (w + 40) - 20;
      const y = h * (0.3 + 0.13 * i) + Math.sin(clock * 0.7 + i) * 6;
      const push = ballPush(x, y);
      const fx = Math.round(x + push.dx * 2.5);
      const fy = Math.round(y + push.dy * 2.5);
      ctx.fillStyle = rgba(0x7fe8ff, 0.16 + depth * 0.08 + push.near * 0.2);
      ctx.fillRect(fx, fy, 3, 1);
      ctx.fillRect(fx - dir, fy - 1, 1, 3);
    }
  }

  function drawPlankton() {
    for (let i = 0; i < 26; i += 1) {
      const x = ((i * 97 + clock * 3 + Math.sin(clock * 0.5 + i) * 6) % w + w) % w;
      const y = ((i * 53 + clock * 1.4) % h + h) % h;
      const push = ballPush(x, y);
      ctx.fillStyle = rgba(0x6fe7ff, 0.10 + 0.08 * Math.sin(clock + i) + push.near * 0.35);
      ctx.fillRect(Math.round(x + push.dx), Math.round(y + push.dy), 1, 1);
    }
  }

  function drawKelp() {
    // Swaying silhouettes hugging the edges, two depths. Behind the porthole.
    const calm = reduceMotion ? 0.25 : 1;
    const strands = [
      { x: w * 0.05, len: h * 0.72, speed: 0.9, amp: 7, color: theme.near },
      { x: w * 0.12, len: h * 0.5, speed: 1.3, amp: 4, color: theme.far },
      { x: w * 0.95, len: h * 0.78, speed: 0.8, amp: 8, color: theme.near },
      { x: w * 0.88, len: h * 0.55, speed: 1.2, amp: 5, color: theme.far },
    ];
    const segs = 18;
    for (const s of strands) {
      ctx.fillStyle = s.color;
      for (let i = 0; i < segs; i += 1) {
        const u = i / segs;
        const y = h - u * s.len;
        const x = s.x + Math.sin(clock * s.speed * calm + u * 2.6) * s.amp * u;
        ctx.fillRect(Math.round(x), Math.round(y), 3, Math.ceil(s.len / segs) + 1);
        if (i % 4 === 1) {
          const dir = i % 8 === 1 ? 1 : -1;
          ctx.fillRect(Math.round(x + dir * 3), Math.round(y), 4, 1);
          ctx.fillRect(Math.round(x + dir * 6), Math.round(y - 1), 2, 1);
        }
      }
    }
  }

  function drawBubbles() {
    for (let i = 0; i < 16; i += 1) {
      const depth = (i % 3) + 1;
      const speed = (6 + depth * 5) * (reduceMotion ? 0.3 : 1);
      const x = ((i * 73 + Math.sin(clock * 0.4 + i) * 10) % w + w) % w;
      const y = h - ((i * 61 + clock * speed) % (h + 30));
      const push = ballPush(x, y);
      if (push.near > 0.55) continue; // the pearl pops it
      const size = depth;
      ctx.fillStyle = rgba(0x9ff2e4, 0.12 + depth * 0.05);
      ctx.fillRect(Math.round(x + push.dx), Math.round(y + push.dy), size, size);
      ctx.fillStyle = rgba(0xbff8f0, 0.3);
      ctx.fillRect(Math.round(x + push.dx), Math.round(y + push.dy), 1, 1);
    }
  }

  function drawShimmer() {
    // Caustic lines near the surface, three slow waves.
    ctx.lineWidth = 1;
    for (let i = 0; i < 3; i += 1) {
      const y = 18 + i * 16 + Math.sin(clock * 0.5 + i) * 4;
      ctx.strokeStyle = rgba(0x9ff2e4, 0.045 + i * 0.01);
      ctx.beginPath();
      for (let x = 0; x <= w; x += 4) {
        const yy = y + Math.sin(x * 0.05 + clock * (0.6 + i * 0.2)) * 2;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
  }

  // ------------------------------------------------------------ shake / flash

  let shakeAmt = 0;
  let flashAmt = 0;
  let flashDecay = 4;
  let punchAmt = 0;

  const shake = (amount) => { shakeAmt = Math.max(shakeAmt, reduceMotion ? amount * 0.15 : amount); };
  const punch = (amount) => { punchAmt = Math.max(punchAmt, reduceMotion ? amount * 0.25 : amount); };
  const flash = (amount, decay = 4) => {
    flashAmt = Math.max(flashAmt, reduceMotion ? amount * 0.5 : amount);
    flashDecay = decay;
  };

  // ------------------------------------------------------------ frame

  let time = 0;

  function render(dt, balls) {
    time += dt;
    clock = time;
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
    drawKelp();
    drawBubbles();
    drawFish();
    drawPlankton();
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
    setBalls(balls ?? []);
    drawParticles();
    drawRings();
    ctx.restore();

    if (flashAmt > 0.003) {
      ctx.fillStyle = rgba(0xfff3dd, Math.min(0.6, flashAmt));
      ctx.fillRect(0, 0, w, h);
    }
  }

  // ------------------------------------------------------------ settings

  function setBloom(on) { bloomEnabled = on; }
  function setPixel(on) { pixelated = on; resize(); }
  function setReducedMotion(on) {
    reduceMotion = Boolean(on) || (typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches));
  }
  function setSkin(hex) { skin = hex; }

  function dispose() {
    window.removeEventListener("resize", resize);
  }

  window.addEventListener("resize", resize);
  resize();

  return {
    setStage, syncPegs, setBalls, trail, burst, ring, coinShower, shake, punch, flash,
    setAim, setAiming, setGate, aimFromScreen, project, resize, render, dispose,
    setBloom, setPixel, setReducedMotion, setSkin, setFever,
  };
}
