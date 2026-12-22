// street.js — SKYBOUND 2.0 comic-ink street background (SB-059).
// 1280x720 logical canvas, world x 0..6760 (rendered strip extends to 7600
// so camX up to ~6300 still shows street). Static layers are pre-rendered
// to offscreen canvases in the constructor; draw() only blits strips plus a
// few cheap animated accents (clouds, birds, neon glow, water shimmer,
// City Hall flag). No external assets/fonts; no DOM access at module load.

const VIEW_W = 1280;
const VIEW_H = 720;
const INK = "#171310";
const PAPER = "#f7efdc";

const NEON_SIGNS = [
  { x: 2052, y: 196, w: 44, h: 212, color: "#ff5d8a", phase: 0.0 },
  { x: 2628, y: 168, w: 150, h: 40, color: "#38e1d4", phase: 2.1 },
  { x: 2968, y: 250, w: 44, h: 150, color: "#ffb02e", phase: 4.0 },
];

function mulberry32(seed) {
  let a = seed >>> 0 || 1;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w, h) {
  if (typeof document === "undefined" || !document.createElement) return null;
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return c;
}

function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function lerp(a, b, t) { return a + (b - a) * t; }

// Chunky comic lettering on a filled board with hard offset shadow.
function board(ctx, x, y, w, h, text, bg, fg, size, opts = {}) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(opts.rot || 0);
  ctx.translate(-w / 2, -h / 2);
  ctx.fillStyle = "rgba(23,19,16,0.85)";
  rr(ctx, 5, 6, w, h, 7); ctx.fill();
  ctx.fillStyle = bg;
  rr(ctx, 0, 0, w, h, 7); ctx.fill();
  ctx.lineWidth = opts.lw || 4.5;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.font = `900 ${size}px "Arial Black", Arial, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, w / 2, h / 2 + size * 0.06, w - 14);
  ctx.restore();
}

function winRect(ctx, x, y, w, h, lit, tone) {
  ctx.save();
  ctx.fillStyle = INK;
  ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
  ctx.fillStyle = lit ? "#ffd76e" : (tone || "#5d6f7d");
  ctx.fillRect(x, y, w, h);
  if (!lit) {
    ctx.fillStyle = "rgba(247,239,220,0.35)";
    ctx.beginPath();
    ctx.moveTo(x + w * 0.12, y + h);
    ctx.lineTo(x + w * 0.5, y);
    ctx.lineTo(x + w * 0.78, y);
    ctx.lineTo(x + w * 0.4, y + h);
    ctx.closePath(); ctx.fill();
  } else {
    ctx.fillStyle = "rgba(158,27,30,0.55)";
    ctx.fillRect(x + w * 0.55, y + h * 0.5, w * 0.35, h * 0.3);
  }
  ctx.strokeStyle = "rgba(23,19,16,0.8)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w / 2, y + h);
  ctx.moveTo(x, y + h / 2); ctx.lineTo(x + w, y + h / 2);
  ctx.stroke();
  ctx.restore();
}

function brickWall(ctx, x, y, w, h, rng, alpha) {
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.strokeStyle = `rgba(23,19,16,${alpha})`;
  ctx.lineWidth = 1.6;
  const bh = 15, bw = 34;
  for (let row = y, r = 0; row < y + h; row += bh, r++) {
    ctx.beginPath(); ctx.moveTo(x, row); ctx.lineTo(x + w, row); ctx.stroke();
    const off = (r % 2) * (bw / 2);
    for (let bx = x + off; bx < x + w; bx += bw) {
      ctx.beginPath(); ctx.moveTo(bx, row); ctx.lineTo(bx, row + bh); ctx.stroke();
    }
  }
  ctx.restore();
}

function halftone(ctx, x, y, w, h, color, spacing, radius, alpha) {
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  for (let yy = y + spacing / 2; yy < y + h; yy += spacing) {
    for (let xx = x + spacing / 2; xx < x + w; xx += spacing) {
      ctx.beginPath(); ctx.arc(xx, yy, radius, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

function corrugated(ctx, x, y, w, h, base, dark, light) {
  ctx.fillStyle = base; ctx.fillRect(x, y, w, h);
  for (let xx = x + 6; xx < x + w; xx += 22) {
    ctx.fillStyle = dark; ctx.fillRect(xx, y, 6, h);
    ctx.fillStyle = light; ctx.fillRect(xx + 7, y, 4, h);
  }
}

function cloudShape(ctx, x, y, s, fill, stroke) {
  // Union of billow circles + a flat-bottomed base bar: a clean comic cloud.
  ctx.save();
  ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = fill;
  const bumps = [[0, 0, 27], [30, -17, 31], [62, -10, 25], [86, 2, 18], [16, 6, 24], [52, 5, 22]];
  for (const [bx, by, br] of bumps) {
    ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
  }
  rr(ctx, -24, 2, 132, 22, 11); ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke; ctx.lineWidth = 3.5 / s;
    ctx.beginPath();
    ctx.arc(0, 0, 27, Math.PI * 0.55, Math.PI * 1.45);
    ctx.arc(30, -17, 31, Math.PI * 1.15, Math.PI * 1.9);
    ctx.arc(62, -10, 25, Math.PI * 1.4, Math.PI * 0.1, true);
    ctx.arc(86, 2, 18, Math.PI * 1.45, Math.PI * 0.5, true);
    ctx.lineTo(102, 22); ctx.lineTo(-22, 22);
    ctx.closePath(); ctx.stroke();
  }
  ctx.restore();
}

// Pointed comic star (posters, seal).
function starPath(ctx, cx, cy, rOut, rIn, points, rot) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? rOut : rIn;
    const a = rot + (i * Math.PI) / points;
    const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export class Street {
  constructor(seed = 1) {
    this.seed = seed | 0 || 1;
    this._mainHCCache = null;
    this.sky = this._buildSky();
    this.far = this._buildFar();
    this.mid = this._buildMid();
    this.main = this._buildMain(false);
    this.cloudSprite = this._buildCloudSprite();
    this.fg = this._buildForeground();
    this.vignette = this._buildVignette();
  }

  // ---------- static layer builders ----------

  _buildSky() {
    const c = makeCanvas(2048, VIEW_H);
    if (!c) return null;
    const ctx = c.getContext("2d");
    const rng = mulberry32(this.seed ^ 0x51ab);
    ctx.lineJoin = "round";
    // Sunset bands with wavy ink-free edges.
    const bands = [
      ["#f8dc9f", 0, 150],
      ["#ffc27f", 118, 246],
      ["#ff9a5e", 216, 348],
      ["#f07a52", 318, 470],
      ["#d96a58", 438, 720],
    ];
    for (const [col, y0, y1] of bands) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, y0 - 24);
      for (let x = 0; x <= 2048; x += 128) {
        ctx.lineTo(x, y0 + Math.sin(x * 0.01 + y0) * 8);
      }
      ctx.lineTo(2048, y1); ctx.lineTo(0, y1);
      ctx.closePath(); ctx.fill();
    }
    // Sun: big pale disc low over downtown, with halftone rays.
    const sx = 1050, sy = 196, sr = 60;
    ctx.save();
    ctx.beginPath(); ctx.arc(sx, sy, sr + 34, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = "rgba(255,207,31,0.5)";
    for (let yy = sy - sr - 34; yy < sy + sr + 34; yy += 13) {
      for (let xx = sx - sr - 34; xx < sx + sr + 34; xx += 13) {
        ctx.beginPath(); ctx.arc(xx, yy, 2.6, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
    ctx.fillStyle = "#ffe9a8";
    ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 5; ctx.strokeStyle = INK; ctx.stroke();
    ctx.fillStyle = "rgba(245,120,70,0.55)";
    ctx.beginPath(); ctx.arc(sx, sy + 26, sr - 6, 0.15 * Math.PI, 0.85 * Math.PI); ctx.fill();
    // Static billow clouds in the sunset.
    const cloudCols = ["#fff3d6", "#ffe3ba", "#f7b98a"];
    for (let i = 0; i < 9; i++) {
      const cx = rng() * 2000, cy = 36 + rng() * 190, s = 0.8 + rng() * 1.5;
      cloudShape(ctx, cx, cy, s, cloudCols[i % 3]);
    }
    // Storm gathering over the right (City Hall) side of the strip.
    const grad = ctx.createLinearGradient(1350, 0, 1960, 0);
    grad.addColorStop(0, "rgba(70,76,105,0)");
    grad.addColorStop(0.5, "rgba(70,76,105,0.55)");
    grad.addColorStop(1, "rgba(52,58,86,0.92)");
    ctx.fillStyle = grad;
    ctx.fillRect(1350, 0, 698, 470);
    ctx.fillStyle = "rgba(52,58,86,0.9)";
    for (let i = 0; i < 6; i++) {
      const cx = 1560 + i * 95 + rng() * 30, cy = 26 + rng() * 64, s = 1.4 + rng() * 1.3;
      cloudShape(ctx, cx, cy, s, "rgba(66,72,102,0.95)");
    }
    // Rain streak hints far right (still air, graphic only).
    ctx.strokeStyle = "rgba(247,239,220,0.35)";
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 26; i++) {
      const x = 1780 + rng() * 260, y = 60 + rng() * 260;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 9, y + 30); ctx.stroke();
    }
    // Distant birds (static in strip).
    ctx.strokeStyle = "rgba(23,19,16,0.75)";
    ctx.lineWidth = 2.6;
    for (let i = 0; i < 7; i++) {
      const x = 240 + rng() * 900, y = 90 + rng() * 130, s = 6 + rng() * 5;
      ctx.beginPath();
      ctx.moveTo(x - s, y); ctx.quadraticCurveTo(x - s / 2, y - s * 0.7, x, y);
      ctx.quadraticCurveTo(x + s / 2, y - s * 0.7, x + s, y);
      ctx.stroke();
    }
    return c;
  }

  _buildFar() {
    const c = makeCanvas(2840, VIEW_H);
    if (!c) return null;
    const ctx = c.getContext("2d");
    const rng = mulberry32(this.seed ^ 0xf42);
    ctx.lineJoin = "round";
    let x = -30;
    let i = 0;
    while (x < 2840) {
      const w = 90 + rng() * 150;
      const top = 195 + rng() * 135;
      const storm = clamp((x - 1500) / 900, 0, 1);
      const base = storm > 0.5 ? "#7d7392" : "#b98d76";
      ctx.fillStyle = base;
      ctx.fillRect(x, top, w, 445 - top);
      ctx.fillStyle = "rgba(23,19,16,0.22)";
      ctx.fillRect(x + w - 10, top, 10, 445 - top);
      // lit windows
      for (let wy = top + 16; wy < 420; wy += 26) {
        for (let wx = x + 12; wx < x + w - 14; wx += 24) {
          if (rng() < 0.32) {
            ctx.fillStyle = rng() < 0.7 ? "rgba(255,215,110,0.85)" : "rgba(247,239,220,0.5)";
            ctx.fillRect(wx, wy, 9, 13);
          }
        }
      }
      // rooftop furniture
      const kind = rng();
      ctx.strokeStyle = "rgba(23,19,16,0.55)";
      ctx.lineWidth = 3;
      if (kind < 0.3) { // water tower
        ctx.fillStyle = "rgba(23,19,16,0.5)";
        ctx.fillRect(x + w * 0.3, top - 34, 26, 30);
        ctx.beginPath();
        ctx.moveTo(x + w * 0.3 - 4, top - 34); ctx.lineTo(x + w * 0.3 + 13, top - 50);
        ctx.lineTo(x + w * 0.3 + 30, top - 34); ctx.closePath(); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x + w * 0.3 + 4, top - 4); ctx.lineTo(x + w * 0.3 + 8, top);
        ctx.moveTo(x + w * 0.3 + 22, top - 4); ctx.lineTo(x + w * 0.3 + 20, top);
        ctx.stroke();
      } else if (kind < 0.55) { // antenna
        ctx.beginPath();
        ctx.moveTo(x + w * 0.5, top); ctx.lineTo(x + w * 0.5, top - 44);
        ctx.moveTo(x + w * 0.5 - 16, top - 34); ctx.lineTo(x + w * 0.5 + 16, top - 34);
        ctx.moveTo(x + w * 0.5 - 12, top - 18); ctx.lineTo(x + w * 0.5 + 12, top - 18);
        ctx.stroke();
      } else if (kind < 0.75) { // setback block
        ctx.fillStyle = base;
        ctx.fillRect(x + w * 0.22, top - 26, w * 0.5, 26);
      }
      x += w + 6 + rng() * 26;
      i++;
    }
    // haze at base
    const hz = ctx.createLinearGradient(0, 360, 0, 445);
    hz.addColorStop(0, "rgba(247,190,130,0)");
    hz.addColorStop(1, "rgba(247,190,130,0.35)");
    ctx.fillStyle = hz;
    ctx.fillRect(0, 360, 2840, 85);
    return c;
  }

  _buildMid() {
    const c = makeCanvas(5040, VIEW_H);
    if (!c) return null;
    const ctx = c.getContext("2d");
    const rng = mulberry32(this.seed ^ 0xb1d1);
    ctx.lineJoin = "round";
    let x = -40;
    while (x < 5040) {
      const w = 130 + rng() * 190;
      const top = 150 + rng() * 130;
      const storm = clamp((x - 2900) / 1400, 0, 1);
      const tones = storm > 0.45
        ? ["#8a7f9c", "#7c7192", "#96889e"]
        : ["#a5796b", "#96736a", "#7e8b96"];
      const col = tones[Math.floor(rng() * tones.length)];
      // hard offset shadow (comic)
      ctx.fillStyle = "rgba(40,36,60,0.35)";
      ctx.fillRect(x + 8, top + 8, w, 438 - top);
      ctx.fillStyle = col;
      ctx.fillRect(x, top, w, 438 - top);
      ctx.lineWidth = 4; ctx.strokeStyle = "rgba(23,19,16,0.55)";
      ctx.strokeRect(x, top, w, 438 - top);
      // cornice
      ctx.fillStyle = "rgba(247,239,220,0.28)";
      ctx.fillRect(x, top, w, 10);
      ctx.fillStyle = "rgba(23,19,16,0.35)";
      ctx.fillRect(x, top + 10, w, 4);
      // windows
      const cols = Math.max(2, Math.floor(w / 46));
      const rows = Math.max(2, Math.floor((438 - top - 40) / 52));
      for (let rI = 0; rI < rows; rI++) {
        for (let cI = 0; cI < cols; cI++) {
          const wx = x + 18 + cI * ((w - 40) / Math.max(1, cols));
          const wy = top + 26 + rI * 52;
          const lit = rng() < 0.3;
          ctx.fillStyle = lit ? "#ffcf6e" : "rgba(38,44,62,0.75)";
          ctx.fillRect(wx, wy, 24, 34);
          ctx.strokeStyle = "rgba(23,19,16,0.5)";
          ctx.lineWidth = 2;
          ctx.strokeRect(wx, wy, 24, 34);
        }
      }
      // pigeon ledge dots
      ctx.fillStyle = "rgba(23,19,16,0.5)";
      for (let i = 0; i < 4; i++) {
        if (rng() < 0.5) ctx.fillRect(x + 14 + rng() * (w - 30), top - 6, 7, 6);
      }
      x += w + 10 + rng() * 40;
    }
    return c;
  }

  _buildCloudSprite() {
    const c = makeCanvas(220, 110);
    if (!c) return null;
    const ctx = c.getContext("2d");
    cloudShape(ctx, 38, 62, 1.35, "#fff6e0", null);
    // warm under-shade clipped to the cloud's own silhouette
    ctx.save();
    cloudShape(ctx, 38, 62, 1.35, "rgba(180,120,80,0.18)", null);
    ctx.restore();
    return c;
  }

  _buildVignette() {
    const c = makeCanvas(VIEW_W, VIEW_H);
    if (!c) return null;
    const ctx = c.getContext("2d");
    const g = ctx.createLinearGradient(0, 560, 0, 720);
    g.addColorStop(0, "rgba(20,14,10,0)");
    g.addColorStop(1, "rgba(20,14,10,0.42)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 560, VIEW_W, 160);
    const side = ctx.createLinearGradient(0, 0, VIEW_W, 0);
    side.addColorStop(0, "rgba(20,14,10,0.20)");
    side.addColorStop(0.07, "rgba(20,14,10,0)");
    side.addColorStop(0.93, "rgba(20,14,10,0)");
    side.addColorStop(1, "rgba(20,14,10,0.20)");
    ctx.fillStyle = side;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    return c;
  }

  _buildForeground() {
    // Close, dark silhouettes along the bottom edge, parallax 1.15.
    // Canvas is only the bottom band of the view (drawn at y=500).
    const c = makeCanvas(8400, 220);
    if (!c) return null;
    const ctx = c.getContext("2d");
    const rng = mulberry32(this.seed ^ 0x9e99);
    ctx.lineJoin = "round";
    const items = [300, 1150, 2050, 2950, 3900, 4800, 5750, 6650, 7500];
    for (let i = 0; i < items.length; i++) {
      const x = items[i];
      const type = i % 3;
      ctx.fillStyle = "#2b2530";
      ctx.strokeStyle = "#171310";
      ctx.lineWidth = 4;
      // All silhouettes stay in the bottom ~70px of the view (strip y>=150)
      // so they read as near-curb foreground, never mid-band clutter.
      if (type === 0) { // bollard row
        for (let b = 0; b < 3; b++) {
          rr(ctx, x + b * 46, 172, 27, 48, 9); ctx.fill(); ctx.stroke();
          ctx.fillStyle = "#a8842c";
          ctx.fillRect(x + b * 46, 188, 27, 9);
          ctx.fillStyle = "#2b2530";
        }
      } else if (type === 1) { // trash bin + crate, low cluster
        rr(ctx, x, 160, 54, 60, 6); ctx.fill(); ctx.stroke();
        rr(ctx, x - 6, 150, 66, 16, 5); ctx.fill(); ctx.stroke();
        ctx.fillRect(x + 64, 184, 44, 36);
        ctx.strokeRect(x + 64, 184, 44, 36);
        ctx.beginPath();
        ctx.moveTo(x + 64, 184); ctx.lineTo(x + 108, 220);
        ctx.moveTo(x + 108, 184); ctx.lineTo(x + 64, 220);
        ctx.lineWidth = 3; ctx.stroke();
      } else { // low railing
        ctx.fillRect(x, 152, 150, 10);
        ctx.fillRect(x, 186, 150, 8);
        for (let rx = x + 8; rx < x + 150; rx += 26) ctx.fillRect(rx, 152, 7, 68);
      }
      // soft dust speckle so silhouettes sit in the scene
      ctx.fillStyle = "rgba(43,37,48,0.5)";
      for (let d = 0; d < 8; d++) {
        ctx.fillRect(x - 30 + rng() * 220, 196 + rng() * 20, 5, 3);
      }
    }
    return c;
  }

  // ---------- main world-anchored layer ----------

  _mainHC() {
    if (!this._mainHCCache) this._mainHCCache = this._buildMain(true);
    return this._mainHCCache;
  }

  _buildMain(hc) {
    const W = 7600;
    const c = makeCanvas(W, VIEW_H);
    if (!c) return null;
    const ctx = c.getContext("2d");
    const rng = mulberry32(this.seed ^ 0x5eed);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    const LW = hc ? 6 : 4.5; // ink weight
    const BASE = 442;

    // ---- helpers bound to this layer ----
    const inkRect = (x, y, w, h, fill) => {
      if (fill) { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); }
      ctx.strokeStyle = INK; ctx.lineWidth = LW; ctx.strokeRect(x, y, w, h);
    };
    const building = (x, w, top, fill, opts = {}) => {
      ctx.fillStyle = "rgba(23,19,16,0.28)";
      ctx.fillRect(x + 9, top + 9, w, BASE - top);
      ctx.fillStyle = fill;
      ctx.fillRect(x, top, w, BASE - top);
      ctx.strokeStyle = INK; ctx.lineWidth = LW + 1;
      ctx.strokeRect(x, top, w, BASE - top);
      if (opts.brick) brickWall(ctx, x, top, w, BASE - top, rng, hc ? 0.22 : 0.16);
      // cornice + parapet
      ctx.fillStyle = opts.trim || "#f2e3c2";
      ctx.fillRect(x - 4, top - 8, w + 8, 16);
      ctx.strokeStyle = INK; ctx.lineWidth = 3.5;
      ctx.strokeRect(x - 4, top - 8, w + 8, 16);
      ctx.fillStyle = "rgba(23,19,16,0.3)";
      ctx.fillRect(x, top + 8, w, 5);
      // side shade hatch
      ctx.fillStyle = "rgba(23,19,16,0.13)";
      ctx.fillRect(x + w - 22, top, 22, BASE - top);
      if (opts.windows !== false) {
        const cols = opts.cols || Math.max(2, Math.floor(w / 72));
        const rows = opts.rows || Math.max(2, Math.floor((BASE - top - 150) / 62));
        for (let rI = 0; rI < rows; rI++) {
          for (let cI = 0; cI < cols; cI++) {
            const wx = x + 20 + cI * ((w - 52) / Math.max(1, cols));
            const wy = top + 26 + rI * 62;
            winRect(ctx, wx + 4, wy, 30, 42, rng() < 0.34, opts.glass || "#5d6f7d");
          }
        }
      }
      halftone(ctx, x, BASE - 46, w, 46, "#1d3a3a", 11, 2.2, hc ? 0.3 : 0.2);
      return { x, w, top };
    };
    const shopfront = (x, w, opts = {}) => {
      const top = opts.top || 318;
      const h = BASE - top;
      ctx.fillStyle = opts.frame || "#2f63c8";
      ctx.fillRect(x, top, w, 30); // fascia band
      ctx.strokeStyle = INK; ctx.lineWidth = LW; ctx.strokeRect(x, top, w, 30);
      if (opts.sign) {
        board(ctx, x + 6, top - 4, w - 12, 38, opts.sign, opts.signBg || "#e5383b", opts.signFg || PAPER, opts.signSize || 24, { rot: opts.rot || 0 });
      }
      // glass front
      ctx.fillStyle = opts.glass || "#8fb8ad";
      ctx.fillRect(x + 8, top + 38, w - 16, h - 46);
      ctx.fillStyle = "rgba(247,239,220,0.4)";
      ctx.beginPath();
      ctx.moveTo(x + w * 0.15, top + h - 8);
      ctx.lineTo(x + w * 0.45, top + 38);
      ctx.lineTo(x + w * 0.62, top + 38);
      ctx.lineTo(x + w * 0.32, top + h - 8);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 4;
      ctx.strokeRect(x + 8, top + 38, w - 16, h - 46);
      const mull = Math.max(2, Math.floor(w / 90));
      for (let i = 1; i < mull; i++) {
        const mx = x + 8 + (i * (w - 16)) / mull;
        ctx.beginPath(); ctx.moveTo(mx, top + 38); ctx.lineTo(mx, top + h - 8); ctx.stroke();
      }
      // door
      const dx = opts.doorX !== undefined ? x + opts.doorX : x + w - 56;
      ctx.fillStyle = opts.door || "#9e1b1e";
      ctx.fillRect(dx, top + 52, 44, h - 60);
      ctx.strokeRect(dx, top + 52, 44, h - 60);
      ctx.fillStyle = "#ffcf1f";
      ctx.beginPath(); ctx.arc(dx + 36, top + h / 2 + 18, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(247,239,220,0.55)";
      ctx.fillRect(dx + 7, top + 62, 30, 42);
      ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.strokeRect(dx + 7, top + 62, 30, 42);
      // kick plate + step
      ctx.fillStyle = INK;
      ctx.fillRect(x + 8, BASE - 14, w - 16, 6);
      ctx.fillStyle = "#cbb894";
      ctx.fillRect(dx - 6, BASE - 6, 56, 7);
      ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.strokeRect(dx - 6, BASE - 6, 56, 7);
    };
    const awning = (x, y, w, colA, colB) => {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w, y);
      ctx.lineTo(x + w + 14, y + 34);
      for (let i = 0; i <= 6; i++) {
        const px = x + w + 14 - (i * (w + 28)) / 6;
        ctx.arc(px - (w + 28) / 12, y + 34, (w + 28) / 12, 0, Math.PI, true);
      }
      ctx.lineTo(x, y);
      ctx.closePath();
      ctx.clip();
      const sw = w / 7;
      for (let i = -1; i < 8; i++) {
        ctx.fillStyle = i % 2 === 0 ? colA : colB;
        ctx.fillRect(x + i * sw, y - 4, sw, 52);
      }
      ctx.restore();
      ctx.beginPath();
      ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w + 14, y + 34); ctx.lineTo(x - 14, y + 34);
      ctx.closePath();
      ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke();
    };
    const lamp = (x, ornate) => {
      const baseY = 478;
      ctx.fillStyle = INK;
      ctx.fillRect(x - 9, baseY - 14, 18, 14);
      ctx.fillRect(x - 4, 268, 8, baseY - 268);
      ctx.strokeStyle = INK; ctx.lineWidth = 3;
      ctx.beginPath();
      if (ornate) {
        ctx.arc(x, 252, 16, Math.PI, 0);
        ctx.moveTo(x - 22, 252); ctx.lineTo(x + 22, 252);
      } else {
        ctx.moveTo(x, 272);
        ctx.quadraticCurveTo(x + 34, 258, x + 40, 282);
      }
      ctx.stroke();
      const hx = ornate ? x : x + 42, hy = ornate ? 238 : 284;
      ctx.fillStyle = "#ffdf8a";
      ctx.beginPath(); ctx.arc(hx, hy, ornate ? 10 : 9, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 3.5; ctx.stroke();
      ctx.fillStyle = "rgba(255,207,31,0.16)";
      ctx.beginPath(); ctx.arc(hx, hy, ornate ? 18 : 15, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.moveTo(hx - 13, hy - 9); ctx.lineTo(hx + 13, hy - 9);
      ctx.lineTo(hx + 8, hy - 17); ctx.lineTo(hx - 8, hy - 17);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = INK;
      ctx.fillRect(hx - 3, hy - (ornate ? 20 : 17), 6, 8);
    };
    const hydrant = (x) => {
      const y = 476;
      ctx.fillStyle = "#e5383b";
      rr(ctx, x - 11, y - 30, 22, 30, 7); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 3.5; ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y - 32, 9, Math.PI, 0); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#ffcf1f";
      ctx.fillRect(x - 16, y - 22, 8, 10); ctx.fillRect(x + 8, y - 22, 8, 10);
      ctx.strokeRect(x - 16, y - 22, 8, 10); ctx.strokeRect(x + 8, y - 22, 8, 10);
      ctx.fillStyle = INK; ctx.fillRect(x - 14, y - 4, 28, 5);
    };
    const trashCan = (x) => {
      ctx.fillStyle = "#5d6f7d";
      rr(ctx, x - 14, 442, 28, 34, 4); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 3.5; ctx.stroke();
      ctx.fillStyle = "#3d4a55";
      rr(ctx, x - 17, 436, 34, 9, 4); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = "rgba(23,19,16,0.5)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x - 6, 450); ctx.lineTo(x - 6, 470);
      ctx.moveTo(x + 6, 450); ctx.lineTo(x + 6, 470); ctx.stroke();
    };
    const crates = (x, cols) => {
      const colsArr = ["#c98a4b", "#a86f38", "#8a5a33"];
      const one = (cx, cy, ci) => {
        ctx.fillStyle = colsArr[ci % 3];
        ctx.fillRect(cx, cy, 38, 34);
        ctx.strokeStyle = INK; ctx.lineWidth = 3.5; ctx.strokeRect(cx, cy, 38, 34);
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(cx, cy); ctx.lineTo(cx + 38, cy + 34);
        ctx.moveTo(cx + 38, cy); ctx.lineTo(cx, cy + 34);
        ctx.stroke();
      };
      for (let i = 0; i < cols; i++) one(x + i * 40, 442, i);
      if (cols >= 2) one(x, 408, 2); // stacked on the first crate
      if (cols >= 3) one(x + 40, 408, 0);
    };
    const barrels = (x, n) => {
      for (let i = 0; i < n; i++) {
        const bx = x + i * 34;
        ctx.fillStyle = i % 2 ? "#1fb5ad" : "#b45a3a";
        rr(ctx, bx, 442 - 36, 30, 36, 6); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 3.5; ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(bx + 2, 442 - 24); ctx.lineTo(bx + 28, 442 - 24);
        ctx.moveTo(bx + 2, 442 - 14); ctx.lineTo(bx + 28, 442 - 14);
        ctx.stroke();
      }
    };
    const parkedCar = (x, col, flip) => {
      ctx.save();
      ctx.translate(x + 108, 488); ctx.scale(flip ? -1 : 1, 1); ctx.translate(-108, 0);
      ctx.fillStyle = "rgba(23,19,16,0.35)";
      ctx.beginPath(); ctx.ellipse(108, 8, 112, 10, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = col;
      rr(ctx, 6, -34, 204, 34, 14); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 4.5; ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(48, -32); ctx.lineTo(70, -62); ctx.lineTo(142, -62); ctx.lineTo(168, -32);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#bfe0d8";
      ctx.fillRect(78, -56, 30, 20); ctx.fillRect(116, -56, 30, 20);
      ctx.strokeStyle = INK; ctx.lineWidth = 3;
      ctx.strokeRect(78, -56, 30, 20); ctx.strokeRect(116, -56, 30, 20);
      ctx.fillStyle = "#ffcf1f";
      ctx.beginPath(); ctx.arc(198, -20, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#e5383b";
      ctx.fillRect(8, -26, 12, 10); ctx.strokeRect(8, -26, 12, 10);
      ctx.fillStyle = INK;
      for (const wx of [48, 168]) {
        ctx.beginPath(); ctx.arc(wx, 0, 17, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#f7efdc";
        ctx.beginPath(); ctx.arc(wx, 0, 8, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = INK;
        ctx.beginPath(); ctx.arc(wx, 0, 3.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = "rgba(247,239,220,0.65)";
      ctx.fillRect(96, -30, 26, 7);
      ctx.restore();
    };
    const tree = (x, s) => {
      ctx.save();
      ctx.translate(x, 476); ctx.scale(s, s);
      ctx.strokeStyle = INK; ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(4, -92);
      ctx.moveTo(3, -70); ctx.quadraticCurveTo(-34, -96, -46, -124);
      ctx.moveTo(4, -80); ctx.quadraticCurveTo(36, -104, 48, -128);
      ctx.stroke();
      const blobs = [[-52, -138, 44], [0, -162, 56], [54, -140, 44], [-16, -122, 40], [26, -118, 38]];
      for (const [bx, by, br] of blobs) {
        ctx.fillStyle = "rgba(23,19,16,0.3)";
        ctx.beginPath(); ctx.arc(bx + 6, by + 7, br, 0, Math.PI * 2); ctx.fill();
      }
      for (const [bx, by, br] of blobs) {
        ctx.fillStyle = "#2e7d6b";
        ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke();
      }
      ctx.fillStyle = "#3fae8a";
      for (const [bx, by, br] of blobs) {
        ctx.beginPath(); ctx.arc(bx - 10, by - 12, br * 0.42, 0, Math.PI * 2); ctx.fill();
      }
      halftone(ctx, -70, -190, 140, 60, "#171310", 12, 2.4, 0.22);
      ctx.restore();
    };
    const poster = (x, y, w, h, col, word, rot) => {
      ctx.save();
      ctx.translate(x + w / 2, y + h / 2); ctx.rotate(rot);
      ctx.fillStyle = "rgba(23,19,16,0.8)";
      ctx.fillRect(-w / 2 + 4, -h / 2 + 5, w, h);
      ctx.fillStyle = col;
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.strokeRect(-w / 2, -h / 2, w, h);
      starPath(ctx, 0, -4, w * 0.4, w * 0.26, 10, 0.2);
      ctx.fillStyle = "#ffcf1f"; ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.fillStyle = INK;
      ctx.font = `900 ${Math.round(w * 0.24)}px "Arial Black", Arial, sans-serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(word, 0, -2, w * 0.72);
      ctx.fillStyle = "rgba(23,19,16,0.7)";
      ctx.fillRect(-w / 2 + 8, h / 2 - 12, w - 16, 4);
      ctx.fillRect(-w / 2 + 8, h / 2 - 20, w - 30, 4);
      ctx.restore();
    };
    const stringLights = (x1, y1, x2, y2, sag) => {
      ctx.strokeStyle = Ink2();
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo((x1 + x2) / 2, Math.max(y1, y2) + sag, x2, y2);
      ctx.stroke();
      const cols = ["#ffcf1f", "#ff5d8a", "#38e1d4", "#ffb02e"];
      for (let i = 1; i <= 14; i++) {
        const t = i / 15;
        const px = lerp(lerp(x1, (x1 + x2) / 2, t), lerp((x1 + x2) / 2, x2, t), t);
        const py = lerp(lerp(y1, Math.max(y1, y2) + sag, t), lerp(Math.max(y1, y2) + sag, y2, t), t);
        ctx.fillStyle = cols[i % 4];
        ctx.beginPath(); ctx.arc(px, py + 7, 5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 1.8; ctx.stroke();
      }
      function Ink2() { return "rgba(23,19,16,0.85)"; }
    };

    // ================= DOWNTOWN: 5TH & HERO (0..1450) =================
    building(-24, 300, 118, "#b45a4a", { brick: true, cols: 3, rows: 4, trim: "#e8c9a0" });
    // water tower on roof 1
    ctx.fillStyle = "#6e4636";
    ctx.fillRect(58, 58, 46, 52);
    ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.strokeRect(58, 58, 46, 52);
    ctx.beginPath();
    ctx.moveTo(52, 58); ctx.lineTo(81, 34); ctx.lineTo(110, 58); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(64, 110); ctx.lineTo(60, 128); ctx.moveTo(98, 110); ctx.lineTo(102, 128); ctx.stroke();
    building(276, 264, 168, "#d9b075", { brick: true, cols: 3, rows: 3, trim: "#f2e3c2" });
    // fire escape on building 2
    ctx.strokeStyle = "rgba(23,19,16,0.85)"; ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(452, 212); ctx.lineTo(526, 212);
    ctx.moveTo(452, 292); ctx.lineTo(526, 292);
    ctx.moveTo(452, 372); ctx.lineTo(526, 372);
    ctx.moveTo(460, 212); ctx.lineTo(492, 292);
    ctx.moveTo(492, 292); ctx.lineTo(460, 372);
    ctx.moveTo(516, 292); ctx.lineTo(484, 372);
    ctx.stroke();
    ctx.lineWidth = 2.5;
    for (let fx = 456; fx <= 522; fx += 11) {
      ctx.beginPath(); ctx.moveTo(fx, 200); ctx.lineTo(fx, 212);
      ctx.moveTo(fx, 280); ctx.lineTo(fx, 292);
      ctx.moveTo(fx, 360); ctx.lineTo(fx, 372); ctx.stroke();
    }

    // Comic shop building (hero landmark of arena 0)
    building(540, 360, 138, "#e3d3ac", { brick: false, cols: 4, rows: 2, trim: "#1fb5ad", glass: "#7fb3d8" });
    // big comic burst painted on upper wall
    starPath(ctx, 720, 224, 72, 49, 12, 0.12);
    ctx.fillStyle = "#ffcf1f"; ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 4.5; ctx.stroke();
    ctx.fillStyle = "#e5383b";
    ctx.font = '900 30px "Arial Black", Arial, sans-serif';
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("POW!", 720, 226);
    shopfront(556, 328, { sign: "NOVA COMICS", signBg: "#1fb5ad", signFg: PAPER, signSize: 27, frame: "#147d78", doorX: 262 });
    // posters in comic window
    poster(574, 368, 62, 78, "#ff8f5a", "ZAP!", -0.05);
    poster(646, 368, 62, 78, "#2f63c8", "BAM!", 0.04);
    poster(718, 368, 62, 78, "#ffcf1f", "WHAM!", -0.03);

    building(900, 244, 92, "#7a5a72", { brick: true, cols: 3, rows: 4, trim: "#d9c2d4" });
    // rooftop billboard
    board(ctx, 878, 18, 288, 66, "HERO COLA", "#e5383b", "#ffcf1f", 34, { rot: -0.02 });
    ctx.fillStyle = INK;
    ctx.fillRect(960, 84, 12, 34); ctx.fillRect(1070, 84, 12, 34);
    building(1144, 300, 184, "#e8dcc0", { brick: true, cols: 3, rows: 2, trim: "#2f63c8" });
    shopfront(1160, 268, { sign: "DINER", signBg: "#2f63c8", signFg: PAPER, signSize: 26, frame: "#2f63c8" });
    awning(1168, 352, 200, "#e5383b", PAPER);

    // ================= GAP 1 (1444..1800) =================
    building(1444, 240, 214, "#c9a06a", { brick: true, cols: 3, rows: 2, trim: "#8a5a33" });
    shopfront(1460, 208, { sign: "PAWN", signBg: "#171310", signFg: "#ffcf1f", signSize: 24, frame: "#6e4636", glass: "#6b7a8a" });
    building(1684, 150, 232, "#9db3a4", { brick: false, cols: 2, rows: 2, trim: "#e8dcc0" });
    poster(1706, 300, 56, 72, "#1fb5ad", "KRAK!", 0.06);

    // ================= MARKET STREET (1834..3200) =================
    building(1834, 252, 196, "#d9a44b", { brick: true, cols: 3, rows: 3, trim: "#9e1b1e" });
    shopfront(1850, 220, { sign: "BAKERY", signBg: "#9e1b1e", signFg: "#ffd76e", signSize: 25, frame: "#9e1b1e" });
    awning(1858, 352, 196, "#e5383b", PAPER);

    building(2086, 272, 148, "#4f8a8b", { brick: true, cols: 3, rows: 3, trim: "#f2e3c2", glass: "#3d5a6e" });
    shopfront(2102, 240, { sign: "FRESH!", signBg: "#ffcf1f", signFg: INK, signSize: 26, frame: "#147d78" });
    // vertical neon sign (glow animated in draw)
    ctx.fillStyle = "#171310";
    rr(ctx, 2052, 196, 44, 212, 8); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke();
    ctx.font = '900 25px "Arial Black", Arial, sans-serif';
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const neonWord = "MARKET";
    for (let i = 0; i < neonWord.length; i++) {
      ctx.fillStyle = "#ff5d8a";
      ctx.fillText(neonWord[i], 2074, 220 + i * 26);
    }

    building(2358, 248, 216, "#8a6a9e", { brick: false, cols: 3, rows: 2, trim: "#ffcf1f" });
    shopfront(2374, 216, { sign: "FLOWERS", signBg: "#7a3a9e", signFg: PAPER, signSize: 24, frame: "#7a3a9e", doorX: 158 });
    awning(2382, 352, 150, "#7a3a9e", PAPER);

    building(2606, 300, 128, "#b45a4a", { brick: true, cols: 4, rows: 3, trim: "#f2e3c2" });
    // rooftop letters board
    board(ctx, 2620, 66, 272, 52, "MARKET ST.", "#ffcf1f", INK, 30, { rot: 0.015 });
    ctx.fillStyle = INK;
    ctx.fillRect(2680, 118, 10, 16); ctx.fillRect(2800, 118, 10, 16);
    shopfront(2622, 268, { sign: "NOODLES", signBg: "#e5383b", signFg: PAPER, signSize: 26, frame: "#9e1b1e", doorX: 214 });
    awning(2632, 348, 240, "#e5383b", PAPER);
    // paper lanterns hanging from the noodle-shop awning
    ctx.strokeStyle = INK; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(2646, 382); ctx.lineTo(2858, 382); ctx.stroke();
    for (let i = 0; i < 5; i++) {
      const lx = 2668 + i * 50;
      ctx.beginPath(); ctx.moveTo(lx, 382); ctx.lineTo(lx, 394); ctx.stroke();
      ctx.fillStyle = i % 2 ? "#ff9e3d" : "#e5383b";
      ctx.beginPath(); ctx.ellipse(lx, 408, 13, 15, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(lx - 13, 404); ctx.quadraticCurveTo(lx, 410, lx + 13, 404);
      ctx.moveTo(lx - 13, 414); ctx.quadraticCurveTo(lx, 420, lx + 13, 414);
      ctx.stroke();
    }

    building(2906, 272, 202, "#6f8a8b", { brick: true, cols: 3, rows: 2, trim: "#e8dcc0" });
    // shutter + graffiti
    ctx.fillStyle = "#8fa3a8";
    ctx.fillRect(2938, 348, 200, 86);
    ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.strokeRect(2938, 348, 200, 86);
    ctx.lineWidth = 2;
    for (let sy = 358; sy < 434; sy += 9) {
      ctx.beginPath(); ctx.moveTo(2938, sy); ctx.lineTo(3138, sy); ctx.stroke();
    }
    // painted mural star with a shout on the shutter
    starPath(ctx, 3038, 390, 40, 27, 10, 0.3);
    ctx.fillStyle = "#ffcf1f"; ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke();
    ctx.fillStyle = "#e5383b";
    ctx.font = '900 21px "Arial Black", Arial, sans-serif';
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("POP!", 3038, 392);
    ctx.fillStyle = "rgba(247,239,220,0.8)";
    ctx.fillRect(2960, 356, 90, 6);
    ctx.fillRect(2960, 422, 130, 6);

    // string lights over Market Street
    stringLights(1900, 196, 2200, 176, 36);
    stringLights(2200, 176, 2500, 200, 36);
    stringLights(2500, 200, 2820, 172, 38);

    // market stalls (in front of shops, back edge of walk band)
    const stall = (x, w, canopyA, canopyB, goods) => {
      // canopy (low enough to clear the shop fascia signs behind)
      ctx.beginPath();
      ctx.moveTo(x - 12, 350);
      ctx.lineTo(x + w + 12, 350);
      ctx.lineTo(x + w + 22, 384);
      for (let i = 0; i <= 6; i++) {
        const px = x + w + 22 - (i * (w + 44)) / 6;
        ctx.arc(px - (w + 44) / 12, 384, (w + 44) / 12, 0, Math.PI, true);
      }
      ctx.closePath();
      ctx.save(); ctx.clip();
      const sw = (w + 44) / 8;
      for (let i = -1; i < 9; i++) {
        ctx.fillStyle = i % 2 === 0 ? canopyA : canopyB;
        ctx.fillRect(x - 12 + i * sw, 346, sw, 48);
      }
      ctx.restore();
      ctx.strokeStyle = INK; ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x - 12, 350); ctx.lineTo(x + w + 12, 350);
      ctx.lineTo(x + w + 22, 384); ctx.lineTo(x - 22, 384);
      ctx.closePath(); ctx.stroke();
      // posts
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(x + 4, 384); ctx.lineTo(x + 4, 470);
      ctx.moveTo(x + w - 4, 384); ctx.lineTo(x + w - 4, 470);
      ctx.stroke();
      // counter
      ctx.fillStyle = "#8a5a33";
      ctx.fillRect(x - 4, 424, w + 8, 48);
      ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.strokeRect(x - 4, 424, w + 8, 48);
      ctx.fillStyle = "#c98a4b";
      ctx.fillRect(x - 4, 424, w + 8, 12);
      ctx.strokeRect(x - 4, 424, w + 8, 12);
      // goods: crates of round fruit / flower pots
      for (let i = 0; i < goods.n; i++) {
        const gx = x + 16 + i * ((w - 32) / Math.max(1, goods.n - 1));
        if (goods.type === "fruit") {
          ctx.fillStyle = "#8a5a33";
          ctx.fillRect(gx - 17, 402, 34, 22);
          ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.strokeRect(gx - 17, 402, 34, 22);
          const cols = ["#e5383b", "#ff9e3d", "#ffcf1f", "#7ac74f"];
          for (let f = 0; f < 5; f++) {
            ctx.fillStyle = cols[(i + f) % 4];
            ctx.beginPath();
            ctx.arc(gx - 11 + (f % 3) * 11, 400 - Math.floor(f / 3) * 9, 6.5, 0, Math.PI * 2);
            ctx.fill(); ctx.stroke();
          }
        } else {
          ctx.fillStyle = "#b45a3a";
          ctx.beginPath();
          ctx.moveTo(gx - 11, 406); ctx.lineTo(gx + 11, 406);
          ctx.lineTo(gx + 8, 424); ctx.lineTo(gx - 8, 424);
          ctx.closePath(); ctx.fill();
          ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.stroke();
          const cols = ["#ff5d8a", "#ffcf1f", "#ff8f5a", "#c77dff"];
          for (let f = 0; f < 4; f++) {
            ctx.fillStyle = cols[(i + f) % 4];
            ctx.beginPath();
            ctx.arc(gx - 8 + f * 6, 396 - (f % 2) * 7, 5.5, 0, Math.PI * 2);
            ctx.fill(); ctx.stroke();
          }
          ctx.strokeStyle = "#2e7d6b"; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(gx, 406); ctx.lineTo(gx, 392); ctx.stroke();
        }
      }
    };
    stall(2112, 238, "#e5383b", PAPER, { type: "fruit", n: 4 });
    stall(2436, 216, "#7a3a9e", "#bfe3d8", { type: "flower", n: 4 });
    board(ctx, 2186, 356, 92, 26, "FRUIT!", "#ffcf1f", INK, 17, { rot: -0.03 });
    board(ctx, 2526, 356, 92, 26, "POSIES", "#f7efdc", "#7a3a9e", 16, { rot: 0.03 });

    // ================= GAP 2 (3178..3600) =================
    building(3178, 220, 236, "#7d8b96", { brick: false, cols: 3, rows: 2, trim: "#e8dcc0" });
    // container stacks
    const container = (x, y, w, h, col) => {
      corrugated(ctx, x, y, w, h, col, "rgba(23,19,16,0.35)", "rgba(247,239,220,0.28)");
      ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.strokeRect(x, y, w, h);
    };
    container(3410, 396, 150, 46, "#1f7a74");
    container(3410, 350, 150, 46, "#b45a3a");
    container(3560, 396, 130, 46, "#c9892e");
    crates(3220, 2);
    barrels(3306, 2);

    // ================= THE DOCKS (3600..4980) =================
    // water backdrop strips (drawn before warehouses so gaps show water)
    const waterGap = (x, w2) => {
      ctx.fillStyle = "#24707c";
      ctx.fillRect(x, 340, w2, BASE - 340);
      ctx.fillStyle = "#3599a4";
      ctx.fillRect(x, 340, w2, 14);
      // quay wall at the water's near edge
      ctx.fillStyle = "#3a4a55";
      ctx.fillRect(x, 412, w2, BASE - 412);
      ctx.strokeStyle = "rgba(247,239,220,0.25)";
      ctx.lineWidth = 2;
      for (let px = x + 10; px < x + w2; px += 26) {
        ctx.beginPath(); ctx.moveTo(px, 414); ctx.lineTo(px, 438); ctx.stroke();
      }
      ctx.strokeStyle = "rgba(247,239,220,0.75)";
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 4; i++) {
        const wy = 362 + i * 14;
        const off = (i % 2) * 22;
        ctx.beginPath();
        for (let wx = x + 8 + off; wx < x + w2 - 20; wx += 44) {
          ctx.moveTo(wx, wy); ctx.lineTo(wx + 20, wy);
        }
        ctx.stroke();
      }
      // distant hull sitting on the waterline + mast
      ctx.fillStyle = "#31435c";
      ctx.beginPath();
      ctx.moveTo(x + 10, 356); ctx.lineTo(x + w2 - 16, 356);
      ctx.lineTo(x + w2 - 32, 338); ctx.lineTo(x + 26, 338);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + w2 / 2, 338); ctx.lineTo(x + w2 / 2, 276);
      ctx.moveTo(x + w2 / 2 - 22, 296); ctx.lineTo(x + w2 / 2 + 22, 296);
      ctx.stroke();
      ctx.fillStyle = "#ffcf1f";
      ctx.fillRect(x + w2 / 2 - 3, 272, 6, 8);
    };
    waterGap(3902, 150);
    waterGap(4348, 212);

    const warehouse = (x, w, top, col, dark, light, word) => {
      ctx.fillStyle = "rgba(23,19,16,0.28)";
      ctx.fillRect(x + 9, top + 9, w, BASE - top);
      corrugated(ctx, x, top, w, BASE - top, col, dark, light);
      ctx.strokeStyle = INK; ctx.lineWidth = LW + 1;
      ctx.strokeRect(x, top, w, BASE - top);
      // sawtooth roof
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.moveTo(x - 4, top);
      const teeth = Math.floor(w / 64);
      for (let i = 0; i < teeth; i++) {
        const tx = x + (i * w) / teeth;
        ctx.lineTo(tx + w / teeth / 2, top - 20);
        ctx.lineTo(tx + w / teeth, top);
      }
      ctx.lineTo(x + w + 4, top);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      // big sliding door with X brace
      const dw = Math.min(150, w * 0.44), dh = 122;
      const dx = x + w / 2 - dw / 2, dy = BASE - dh;
      ctx.fillStyle = "rgba(23,19,16,0.45)";
      ctx.fillRect(dx, dy, dw, dh);
      ctx.strokeStyle = INK; ctx.lineWidth = 4.5; ctx.strokeRect(dx, dy, dw, dh);
      ctx.beginPath();
      ctx.moveTo(dx, dy); ctx.lineTo(dx + dw, dy + dh);
      ctx.moveTo(dx + dw, dy); ctx.lineTo(dx, dy + dh);
      ctx.moveTo(dx, dy + dh / 2); ctx.lineTo(dx + dw, dy + dh / 2);
      ctx.stroke();
      // faded painted word
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = PAPER;
      ctx.font = `900 ${Math.round(w * 0.17)}px "Arial Black", Arial, sans-serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(word, x + w / 2, top + 52);
      ctx.restore();
      // small windows row
      for (let wx = x + 22; wx < x + w - 30; wx += 56) {
        if (Math.abs(wx + 13 - (x + w / 2)) < dw / 2 + 12) continue;
        winRect(ctx, wx, top + 86, 24, 30, rng() < 0.25, "#33505e");
      }
      halftone(ctx, x, BASE - 40, w, 40, "#14323a", 11, 2.2, 0.28);
    };
    warehouse(3564, 338, 182, "#3d7a84", "rgba(20,50,56,0.55)", "rgba(180,225,215,0.35)", "WHARF 9");
    warehouse(4052, 296, 212, "#a8503c", "rgba(70,28,18,0.55)", "rgba(255,190,150,0.35)", "FISH CO.");
    warehouse(4560, 240, 198, "#4a6472", "rgba(24,38,46,0.55)", "rgba(180,210,220,0.32)", "PIER 9");
    board(ctx, 4608, 282, 140, 34, "DOCKSIDE", "#171310", "#38e1d4", 21, { rot: -0.02 });
    crates(3800, 2);
    barrels(4080, 2);
    barrels(4720, 2);
    container(4820, 396, 140, 46, "#7a3a9e");
    container(4820, 350, 140, 46, "#2f63c8");

    // Harbour crane on the quay between the water gap and PIER 9.
    // Clean two-chord jib reaching right over the PIER 9 warehouse.
    {
      const cx = 4452;
      ctx.strokeStyle = INK; ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(cx - 16, BASE); ctx.lineTo(cx - 6, 158);
      ctx.moveTo(cx + 16, BASE); ctx.lineTo(cx + 6, 158);
      ctx.stroke();
      ctx.lineWidth = 3.5;
      for (let yy = 408; yy > 170; yy -= 34) {
        const inset = (BASE - yy) * 0.04;
        ctx.beginPath();
        ctx.moveTo(cx - 16 + inset, yy); ctx.lineTo(cx + 16 - inset, yy - 34);
        ctx.moveTo(cx + 16 - inset, yy); ctx.lineTo(cx - 16 + inset, yy - 34);
        ctx.stroke();
      }
      // jib: two parallel chords + vertical struts, tip at (4632,120)
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(cx, 162); ctx.lineTo(4632, 124);
      ctx.moveTo(cx, 146); ctx.lineTo(4632, 110);
      ctx.stroke();
      ctx.lineWidth = 3;
      for (let i = 1; i <= 3; i++) {
        const jx = cx + i * 60;
        const topY = 146 - i * 9, botY = 162 - i * 9.5;
        ctx.beginPath(); ctx.moveTo(jx, topY); ctx.lineTo(jx, botY); ctx.stroke();
      }
      // tie bar from tower top to jib tip, counter-jib + weight to the left
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(cx + 2, 150); ctx.lineTo(4632, 110);
      ctx.moveTo(cx, 154); ctx.lineTo(4352, 142);
      ctx.stroke();
      ctx.fillStyle = "#31435c";
      ctx.fillRect(4336, 142, 30, 34);
      ctx.strokeStyle = INK; ctx.lineWidth = 3.5; ctx.strokeRect(4336, 142, 30, 34);
      // cable + hanging crate in front of PIER 9's upper wall
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(4632, 118); ctx.lineTo(4632, 196); ctx.stroke();
      ctx.fillStyle = "#c98a4b";
      ctx.fillRect(4602, 196, 60, 44);
      ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.strokeRect(4602, 196, 60, 44);
      ctx.beginPath();
      ctx.moveTo(4602, 196); ctx.lineTo(4662, 240);
      ctx.moveTo(4662, 196); ctx.lineTo(4602, 240);
      ctx.lineWidth = 2.5; ctx.stroke();
      // cab + machinery house
      ctx.fillStyle = "#ffcf1f";
      ctx.fillRect(cx + 14, 176, 40, 36);
      ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.strokeRect(cx + 14, 176, 40, 36);
      ctx.fillStyle = "#7fb3d8";
      ctx.fillRect(cx + 20, 182, 28, 18);
      ctx.strokeRect(cx + 20, 182, 28, 18);
      ctx.fillStyle = "#31435c";
      ctx.fillRect(cx - 34, 392, 78, 50);
      ctx.strokeRect(cx - 34, 392, 78, 50);
      ctx.fillStyle = "#ffcf1f";
      ctx.fillRect(cx - 34, 392, 78, 10);
    }

    // ================= GAP 3 (4960..5400) =================
    building(4960, 230, 176, "#7d8496", { brick: true, cols: 3, rows: 3, trim: "#cfd6de", glass: "#2c3a4a" });
    shopfront(4978, 194, { sign: "HALL TAVERN", signBg: "#31435c", signFg: PAPER, signSize: 19, frame: "#31435c", glass: "#46586e" });
    building(5190, 180, 226, "#8d8fa3", { brick: false, cols: 2, rows: 2, trim: "#e8dcc0", glass: "#2c3a4a" });

    // ================= CITY HALL (5370..6680) =================
    building(5370, 250, 152, "#8d8fa3", { brick: false, cols: 3, rows: 3, trim: "#e8d9b8", glass: "#2c3a4a" });
    building(6500, 280, 176, "#84869c", { brick: true, cols: 3, rows: 3, trim: "#e8d9b8", glass: "#2c3a4a" });
    shopfront(6530, 220, { sign: "RECORDS", signBg: "#171310", signFg: "#38e1d4", signSize: 22, frame: "#31435c", glass: "#46586e" });
    // civic hall, bespoke
    {
      const hx = 5620, hw = 880;
      // side shadow mass
      ctx.fillStyle = "rgba(30,28,44,0.3)";
      ctx.fillRect(hx + 10, 196 + 10, hw, BASE - 196);
      // main block behind columns
      ctx.fillStyle = "#c9c2b2";
      ctx.fillRect(hx + 40, 232, hw - 80, BASE - 232);
      ctx.strokeStyle = INK; ctx.lineWidth = LW + 1;
      ctx.strokeRect(hx + 40, 232, hw - 80, BASE - 232);
      brickWall(ctx, hx + 40, 232, hw - 80, BASE - 232, rng, 0.1);
      // dark hall doorway center
      ctx.fillStyle = "#23202e";
      ctx.fillRect(hx + 392, 320, 96, BASE - 320);
      ctx.strokeStyle = INK; ctx.lineWidth = 4;
      ctx.strokeRect(hx + 392, 320, 96, BASE - 320);
      ctx.beginPath(); ctx.arc(hx + 440, 320, 48, Math.PI, 0); ctx.stroke();
      ctx.fillStyle = "#ffcf1f";
      ctx.beginPath(); ctx.arc(hx + 440, 322, 10, 0, Math.PI * 2); ctx.fill();
      // windows between columns
      for (const wx of [hx + 108, hx + 252, hx + 540, hx + 684]) {
        winRect(ctx, wx, 278, 30, 52, false, "#2c3a4a");
      }
      // columns
      const colXs = [hx + 56, hx + 196, hx + 336, hx + 500, hx + 640, hx + 780];
      for (const cxp of colXs) {
        ctx.fillStyle = "#f2e8d0";
        ctx.fillRect(cxp, 246, 38, 158);
        ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.strokeRect(cxp, 246, 38, 158);
        ctx.fillStyle = "rgba(23,19,16,0.16)";
        ctx.fillRect(cxp + 26, 246, 12, 158);
        ctx.fillStyle = "#d9c9a3";
        ctx.fillRect(cxp - 6, 236, 50, 14);
        ctx.strokeRect(cxp - 6, 236, 50, 14);
        ctx.fillRect(cxp - 6, 398, 50, 14);
        ctx.strokeRect(cxp - 6, 398, 50, 14);
        ctx.strokeStyle = "rgba(23,19,16,0.3)"; ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cxp + 13, 252); ctx.lineTo(cxp + 13, 398);
        ctx.moveTo(cxp + 25, 252); ctx.lineTo(cxp + 25, 398);
        ctx.stroke();
      }
      // hanging red banners between columns
      const banner = (bx, word) => {
        ctx.fillStyle = "#9e1b1e";
        ctx.beginPath();
        ctx.moveTo(bx, 252); ctx.lineTo(bx + 56, 252);
        ctx.lineTo(bx + 56, 386); ctx.lineTo(bx + 28, 366); ctx.lineTo(bx, 386);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke();
        ctx.fillStyle = "#ffcf1f";
        starPath(ctx, bx + 28, 286, 17, 11, 5, -Math.PI / 2);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = PAPER;
        ctx.font = '900 15px "Arial Black", Arial, sans-serif';
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(word, bx + 28, 330);
        ctx.fillStyle = "rgba(23,19,16,0.25)";
        ctx.fillRect(bx + 40, 252, 16, 134);
      };
      banner(hx + 110, "LAW");
      banner(hx + 668, "ORDER");
      // entablature + pediment
      ctx.fillStyle = "#e6dcc2";
      ctx.fillRect(hx + 24, 206, hw - 48, 34);
      ctx.strokeStyle = INK; ctx.lineWidth = LW + 1;
      ctx.strokeRect(hx + 24, 206, hw - 48, 34);
      ctx.fillStyle = INK;
      ctx.font = '900 27px "Arial Black", Arial, sans-serif';
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("C I T Y   H A L L", hx + hw / 2, 224);
      ctx.beginPath();
      ctx.moveTo(hx + 24, 206); ctx.lineTo(hx + hw / 2, 146); ctx.lineTo(hx + hw - 24, 206);
      ctx.closePath();
      ctx.fillStyle = "#ded2b2"; ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffcf1f";
      ctx.beginPath(); ctx.arc(hx + hw / 2, 188, 15, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke();
      starPath(ctx, hx + hw / 2, 188, 10, 6, 5, -Math.PI / 2);
      ctx.fillStyle = "#9e1b1e"; ctx.fill();
      // steps down to pavement, each tread wider than the one above
      const stepCols = ["#bfb49a", "#cbbc9e", "#d6c8a8"];
      for (let i = 0; i < 3; i++) {
        const sy = 412 + i * 10;
        const sx2 = hx + 8 - i * 22;
        const sw2 = hw - 16 + i * 44;
        ctx.fillStyle = stepCols[i];
        ctx.fillRect(sx2, sy, sw2, 12);
        ctx.strokeStyle = INK; ctx.lineWidth = 3.5;
        ctx.strokeRect(sx2, sy, sw2, 12);
      }
      // flag pole on the pediment apex (flag itself animated in draw)
      ctx.fillStyle = "#31435c";
      ctx.fillRect(hx + hw / 2 - 5, 66, 10, 84);
      ctx.strokeStyle = INK; ctx.lineWidth = 3;
      ctx.strokeRect(hx + hw / 2 - 5, 66, 10, 84);
      ctx.fillStyle = "#ffcf1f";
      ctx.beginPath(); ctx.arc(hx + hw / 2, 60, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    lamp(5520, true);
    lamp(6520, true);

    // continuation beyond City Hall (for camX > 5400 views)
    building(6780, 300, 190, "#84869c", { brick: true, cols: 3, rows: 2, trim: "#e8d9b8", glass: "#2c3a4a" });
    shopfront(6800, 260, { sign: "HOTEL", signBg: "#31435c", signFg: "#ffcf1f", signSize: 24, frame: "#31435c", glass: "#46586e" });
    tree(7120, 1.05);
    building(7160, 300, 210, "#7d8496", { brick: false, cols: 3, rows: 2, trim: "#e8dcc0", glass: "#2c3a4a" });

    // ================= GROUND: pavement / curb / road =================
    // back pavement strip behind fighters' far lane
    ctx.fillStyle = hc ? "#dcc9a0" : "#d8c49c";
    ctx.fillRect(0, BASE, W, 36);
    ctx.fillStyle = "rgba(23,19,16,0.18)";
    ctx.fillRect(0, BASE, W, 5);
    // main walk band: calm warm concrete with slab seams
    ctx.fillStyle = hc ? "#f2e7c8" : "#ead9b4";
    ctx.fillRect(0, 478, W, 146);
    // soft building shadow spilling over the back of the walk band
    const walkShade = ctx.createLinearGradient(0, 478, 0, 536);
    walkShade.addColorStop(0, "rgba(110,76,38,0.16)");
    walkShade.addColorStop(1, "rgba(110,76,38,0)");
    ctx.fillStyle = walkShade;
    ctx.fillRect(0, 478, W, 58);
    // per-slab tint variation (very subtle)
    const slabRng = mulberry32(this.seed ^ 0x51ab2);
    for (let x = 0; x < W; x += 118) {
      ctx.fillStyle = slabRng() < 0.5 ? "rgba(255,255,255,0.07)" : "rgba(120,90,40,0.06)";
      ctx.fillRect(x, 478, 118, 146);
    }
    // slab seams
    ctx.strokeStyle = "rgba(90,66,34,0.4)";
    ctx.lineWidth = 3;
    for (let x = 40; x < W; x += 118) {
      ctx.beginPath(); ctx.moveTo(x + ((x / 118) % 2) * 14, 478); ctx.lineTo(x + ((x / 118) % 2) * 14, 624); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(0, 551); ctx.lineTo(W, 551); ctx.stroke();
    // sparse speckle (kept tiny/subtle so feet stay readable)
    ctx.fillStyle = "rgba(90,66,34,0.16)";
    for (let i = 0; i < (hc ? 60 : 260); i++) {
      const px = slabRng() * W, py = 482 + slabRng() * 138;
      ctx.fillRect(px, py, 3, 2);
    }
    if (!hc) {
      // a few cracks, back half of band only
      ctx.strokeStyle = "rgba(90,66,34,0.35)";
      ctx.lineWidth = 2;
      for (const cx0 of [640, 1990, 3340, 4690, 6040]) {
        ctx.beginPath();
        ctx.moveTo(cx0, 486);
        ctx.lineTo(cx0 + 16, 500); ctx.lineTo(cx0 + 6, 514); ctx.lineTo(cx0 + 22, 526);
        ctx.stroke();
      }
    }
    // curb
    ctx.fillStyle = "#cbb894";
    ctx.fillRect(0, 624, W, 24);
    ctx.fillStyle = "rgba(247,239,220,0.5)";
    ctx.fillRect(0, 624, W, 5);
    ctx.strokeStyle = INK; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, 624); ctx.lineTo(W, 624); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, 648); ctx.lineTo(W, 648); ctx.stroke();
    ctx.strokeStyle = "rgba(90,66,34,0.5)"; ctx.lineWidth = 2.5;
    for (let x = 40; x < W; x += 118) {
      ctx.beginPath(); ctx.moveTo(x, 629); ctx.lineTo(x, 648); ctx.stroke();
    }
    // road
    ctx.fillStyle = "#4e4a57";
    ctx.fillRect(0, 648, W, 72);
    ctx.fillStyle = "rgba(255,220,160,0.10)";
    ctx.fillRect(0, 648, W, 10);
    // worn centre dashes
    ctx.fillStyle = "rgba(232,217,168,0.85)";
    for (let x = 30; x < W; x += 128) {
      ctx.fillRect(x, 686, 52, 9);
    }
    ctx.fillStyle = "rgba(23,19,16,0.3)";
    for (let x = 30; x < W; x += 128) ctx.fillRect(x + 34, 686, 18, 9);
    // manholes
    for (const mx of [920, 2480, 4120, 5860, 7120]) {
      ctx.fillStyle = "#3a3742";
      ctx.beginPath(); ctx.ellipse(mx, 682, 34, 12, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(247,239,220,0.35)"; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.strokeStyle = "rgba(247,239,220,0.2)";
      ctx.beginPath(); ctx.ellipse(mx, 682, 20, 7, 0, 0, Math.PI * 2); ctx.stroke();
    }
    // drain grates at curb
    for (const gx of [300, 1760, 3220, 4680, 6140]) {
      ctx.fillStyle = "#33303b";
      ctx.fillRect(gx, 652, 56, 16);
      ctx.strokeStyle = "rgba(247,239,220,0.3)"; ctx.lineWidth = 2;
      for (let i = 0; i < 5; i++) {
        ctx.beginPath(); ctx.moveTo(gx + 8 + i * 10, 654); ctx.lineTo(gx + 8 + i * 10, 666); ctx.stroke();
      }
    }

    // ================= STREET PROPS (back edge, behind fighters) =================
    // street signs
    const streetSign = (x, lines) => {
      ctx.fillStyle = "#31435c";
      ctx.fillRect(x - 4, 252, 8, 226);
      ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.strokeRect(x - 4, 252, 8, 226);
      ctx.fillStyle = "#ffcf1f";
      ctx.beginPath(); ctx.arc(x, 246, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      board(ctx, x - 118, 218, 236, 34, lines[0], "#1f7a5c", PAPER, 21);
      if (lines[1]) board(ctx, x - 96, 256, 192, 30, lines[1], "#1f7a5c", PAPER, 18);
    };
    // parked cars sit on the back strip, in front of the shopfronts
    parkedCar(1470, "#2f63c8", false);
    parkedCar(5020, "#9e1b1e", true);
    streetSign(210, ["5TH & HERO", "HERO AVE"]);
    streetSign(3980, ["THE DOCKS", "PIER 9 →"]);
    streetSign(5535, ["CITY HALL", "← CIVIC WAY"]);
    // bus stop (gap 1)
    ctx.fillStyle = "#31435c";
    ctx.fillRect(1620, 300, 7, 178);
    ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.strokeRect(1620, 300, 7, 178);
    board(ctx, 1572, 264, 110, 36, "BUS", "#2f63c8", PAPER, 24);
    // lamps (world anchored)
    for (const lx of [470, 960, 1444, 1840, 2600, 3060, 3480, 3920, 4280, 4860, 5220, 5520, 6520, 7000]) {
      const ornate = lx >= 5360;
      const dup = lx === 5520 || lx === 6520;
      if (!dup) lamp(lx, ornate);
    }
    // trees in gaps / edges (placed clear of shop signs)
    tree(64, 0.8);
    tree(1740, 0.85);
    tree(3300, 1.0);
    tree(5270, 0.82);
    // hydrants, cans, crates at building bases
    hydrant(430);
    hydrant(1980);
    hydrant(3680);
    hydrant(6120);
    hydrant(6680);
    trashCan(880);
    trashCan(2280);
    trashCan(4180);
    trashCan(5600);
    crates(1080, 2);
    crates(2880, 3);
    poster(300, 306, 58, 74, "#ff8f5a", "ZOWIE!", 0.07);
    poster(460, 380, 52, 66, "#38e1d4", "SOCK!", -0.06);
    if (!hc) {
      poster(6620, 198, 54, 70, "#ff8f5a", "VOTE!", -0.05);
    }
    // AC units on a couple of facades
    const acUnit = (x, y) => {
      // louvered wall AC box with a drain pipe (reads as a box, not a target)
      ctx.fillStyle = "#aebbc0";
      rr(ctx, x, y, 56, 38, 5); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 3.5; ctx.stroke();
      ctx.strokeStyle = "rgba(23,19,16,0.65)"; ctx.lineWidth = 2.5;
      for (let ly = y + 8; ly < y + 34; ly += 7) {
        ctx.beginPath(); ctx.moveTo(x + 6, ly); ctx.lineTo(x + 50, ly); ctx.stroke();
      }
      ctx.strokeStyle = INK; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x + 50, y + 38); ctx.lineTo(x + 50, y + 58);
      ctx.lineTo(x + 42, y + 58);
      ctx.stroke();
      ctx.fillStyle = "rgba(23,19,16,0.35)";
      ctx.fillRect(x, y + 38, 56, 4);
    };
    acUnit(330, 258);
    acUnit(2410, 268);
    acUnit(6860, 256);
    return c;
  }

  // ---------- runtime drawing ----------

  _blit(ctx, strip, factor, camX) {
    if (!strip) return;
    const maxSrc = Math.max(0, strip.width - VIEW_W);
    const srcX = clamp(camX * factor, 0, maxSrc);
    ctx.drawImage(strip, srcX, 0, VIEW_W, VIEW_H, 0, 0, VIEW_W, VIEW_H);
  }

  draw(ctx, camX, t, opts) {
    const o = opts || {};
    const reduced = !!o.reducedMotion;
    const tt = reduced ? 0 : (t || 0);
    const cam = clamp(+camX || 0, 0, 6320);

    ctx.save();
    this._blit(ctx, this.sky, 0.1, cam);

    // drifting clouds (sprites, parallax 0.12) — behind all buildings
    if (this.cloudSprite) {
      ctx.globalAlpha = 0.9;
      for (let i = 0; i < 4; i++) {
        const speed = 9 + i * 4;
        let sx = (i * 470 + tt * speed - cam * 0.12) % 1560;
        if (sx < -240) sx += 1560;
        const sy = 34 + (i % 3) * 52 + Math.sin(i * 7.3) * 8;
        const stormy = i === 3;
        if (stormy) ctx.globalAlpha = 0.55;
        ctx.drawImage(this.cloudSprite, sx, sy, 220, 110);
        ctx.globalAlpha = 0.9;
      }
      ctx.globalAlpha = 1;
    }

    // flying birds (skip when reduced motion: static strip birds remain)
    if (!reduced) {
      const bx = (((tt * 46 - cam * 0.08) % 1700) + 1700) % 1700 - 200;
      ctx.strokeStyle = "rgba(23,19,16,0.8)";
      ctx.lineWidth = 2.6;
      ctx.lineCap = "round";
      for (let i = 0; i < 3; i++) {
        const px = bx - i * 46, py = 96 + i * 26 + Math.sin(tt * 3 + i * 2) * 5;
        const flap = Math.sin(tt * 9 + i * 1.7) * 5;
        ctx.beginPath();
        ctx.moveTo(px - 13, py + flap);
        ctx.quadraticCurveTo(px - 5, py - 6, px, py);
        ctx.quadraticCurveTo(px + 5, py - 6, px + 13, py + flap);
        ctx.stroke();
      }
    }

    this._blit(ctx, this.far, 0.2, cam);
    this._blit(ctx, this.mid, 0.6, cam);
    this._blit(ctx, o.highContrast ? (this._mainHC() || this.main) : this.main, 1.0, cam);

    // neon glow over Market signs
    for (const s of NEON_SIGNS) {
      const sx = s.x - cam;
      if (sx < -s.w - 40 || sx > VIEW_W + 40) continue;
      const flicker = reduced ? 0.3 : 0.24 + 0.13 * Math.sin(tt * 7 + s.phase * 3) + (Math.sin(tt * 23 + s.phase) > 0.92 ? -0.12 : 0);
      ctx.save();
      ctx.globalAlpha = clamp(flicker, 0.08, 0.45);
      ctx.fillStyle = s.color;
      rr(ctx, sx, s.y, s.w, s.h, 10); ctx.fill();
      ctx.restore();
    }

    // water shimmer in the dock gaps
    const waters = [[3902, 150], [4348, 212]];
    for (const [wx, ww] of waters) {
      const sx0 = wx - cam;
      if (sx0 < -ww || sx0 > VIEW_W) continue;
      ctx.save();
      ctx.strokeStyle = "rgba(247,239,220,0.85)";
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";
      for (let i = 0; i < 10; i++) {
        const phase = reduced ? i * 0.7 : tt * 1.6 + i * 0.9;
        const lx = sx0 + 12 + ((i * 53 + Math.floor(phase) * 17) % Math.max(20, ww - 30));
        const ly = 362 + (i % 4) * 14;
        const len = 12 + (Math.sin(phase) * 0.5 + 0.5) * 16;
        ctx.globalAlpha = 0.35 + (Math.sin(phase) * 0.5 + 0.5) * 0.45;
        ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx + len, ly); ctx.stroke();
      }
      ctx.restore();
    }

    // City Hall flag (waving) on the pediment pole, world x=6066, top y=68
    {
      const fx = 6066 - cam;
      if (fx > -140 && fx < VIEW_W + 40) {
        const wob = reduced ? 0 : Math.sin(tt * 6) * 5;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(fx, 70);
        ctx.quadraticCurveTo(fx + 42, 64 + wob, fx + 84, 76 + wob * 1.4);
        ctx.quadraticCurveTo(fx + 42, 100 + wob, fx, 106);
        ctx.closePath();
        ctx.fillStyle = "#e5383b"; ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 3.5; ctx.stroke();
        ctx.fillStyle = "#ffcf1f";
        ctx.beginPath(); ctx.arc(fx + 24, 88 + wob * 0.4, 10, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.stroke();
        starPath(ctx, fx + 24, 88 + wob * 0.4, 6.5, 4, 5, -Math.PI / 2);
        ctx.fillStyle = "#171310"; ctx.fill();
        ctx.restore();
      }
    }

    if (o.highContrast) {
      // calm wash over the walk band so fighters pop even harder
      ctx.fillStyle = "rgba(247,239,220,0.16)";
      ctx.fillRect(0, 478, VIEW_W, 146);
    }
    ctx.restore();
  }

  drawForeground(ctx, camX, t, opts) {
    ctx.save();
    if (this.fg) {
      const maxSrc = Math.max(0, this.fg.width - VIEW_W);
      const srcX = clamp((+camX || 0) * 1.15, 0, maxSrc);
      ctx.drawImage(this.fg, srcX, 0, VIEW_W, 220, 0, VIEW_H - 220, VIEW_W, 220);
    }
    if (this.vignette) ctx.drawImage(this.vignette, 0, 0);
    ctx.restore();
  }
}
