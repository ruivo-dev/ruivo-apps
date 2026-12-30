/**
 * painted-cards.js — hand-painted botanical alpha cards for Lumen Drift.
 *
 * A single 2048x2048 gouache atlas (4 columns x 5 rows, 512x410 px cells)
 * painted once at boot on a 2D canvas (no image assets) and shared by every
 * foliage material through one alpha-tested shader lookup. Every cell is
 * built in layers: base wash, dry-brush streaks, vein/midrib lines, rim light,
 * shadow glaze, speckle and a fine broken warm-ink contour (no thick uniform
 * vector outlines).
 *
 * Headless / Node use: `createPaintedCards(THREE)` never touches `document`
 * when it is missing; it returns a 1x1 white DataTexture with the same public
 * API and builds identical geometry, so budget probes and tests stay
 * deterministic.
 *
 * Public API
 * ----------
 *   const cards = createPaintedCards(THREE);
 *   cards.texture            // THREE.Texture (atlas, or white fallback)
 *   cards.hasCanvas          // true in a browser
 *   cards.rect(name)         // { u0, v0, u1, v1 } inside the atlas
 *   cards.blankUV()          // [u, v] centre of the opaque white cell
 *   cards.card(spec)         // BufferGeometry for one curved card quad strip
 *   cards.add(geos, spec)    // push cards.card(spec) onto geos (no-op if null)
 *   cards.names              // array of painted cell names
 */
export function createPaintedCards(THREE, opts) {
  "use strict";
  var o = opts || {};
  var SIZE = o.size || 2048;
  var COLS = 4;
  var ROWS = 5;
  var CELL_W = SIZE / COLS;
  var CELL_H = SIZE / ROWS;
  var PAD = Math.round(Math.min(CELL_W, CELL_H) * 0.032);

  // Cell layout: [column, row] with row 0 at the top of the canvas.
  var CELLS = {
    blank: [0, 0],
    fanFrond: [1, 0],
    fanLobe: [2, 0],
    frond: [3, 0],
    fern: [0, 1],
    crozier: [1, 1],
    rosette: [2, 1],
    canopy: [3, 1],
    leafCluster: [0, 2],
    reedPlume: [1, 2],
    moss: [2, 2],
    barkMoss: [3, 2],
    copperFan: [0, 3],
    grass: [1, 3],
    lilyPad: [2, 3],
    lichen: [3, 3],
    vine: [0, 4],
    blossom: [1, 4],
    kelp: [2, 4],
    frondPale: [3, 4],
  };

  var rects = {};
  var names = [];
  for (var key in CELLS) {
    if (!Object.prototype.hasOwnProperty.call(CELLS, key)) continue;
    names.push(key);
    var c = CELLS[key][0];
    var r = CELLS[key][1];
    var x0 = c * CELL_W + PAD;
    var x1 = (c + 1) * CELL_W - PAD;
    var yTop = r * CELL_H + PAD;
    var yBot = (r + 1) * CELL_H - PAD;
    rects[key] = {
      u0: x0 / SIZE,
      u1: x1 / SIZE,
      v1: 1 - yTop / SIZE,
      v0: 1 - yBot / SIZE,
    };
  }
  // Keep the opaque swatch inside the blank cell's painted area.
  rects.blank = {
    u0: (2 * PAD + 8) / SIZE,
    u1: (CELL_W - 2 * PAD - 8) / SIZE,
    v1: 1 - (2 * PAD + 8) / SIZE,
    v0: 1 - (CELL_H - 2 * PAD - 8) / SIZE,
  };

  function blankUV() {
    return [(rects.blank.u0 + rects.blank.u1) * 0.5, (rects.blank.v0 + rects.blank.v1) * 0.5];
  }

  // -------------------------------------------------------------------------
  // Canvas atlas painting
  // -------------------------------------------------------------------------
  var texture = null;
  var hasCanvas = typeof document !== "undefined" && !!document.createElement;

  if (hasCanvas) {
    try {
      var canvas = document.createElement("canvas");
      canvas.width = SIZE;
      canvas.height = SIZE;
      var ctx = canvas.getContext("2d");
      var mcanvas = document.createElement("canvas");
      mcanvas.width = SIZE;
      mcanvas.height = SIZE;
      var mctx = mcanvas.getContext("2d");

      var INK = "42,31,25"; // warm dark ink tone (used as rgba with alpha)
      var G = {
        deep: "#2b5440",
        dark: "#3f7048",
        mid: "#629652",
        light: "#94bd60",
        pale: "#cbdc8c",
        tip: "#eae2a8",
        ochre: "#d8a04a",
        amber: "#eab258",
        copper: "#cc7034",
        rust: "#9a4c2a",
        coral: "#f28a62",
        coralDeep: "#c25a42",
        cream: "#f6e8c0",
        teal: "#2f8178",
        cyan: "#90e8d6",
        lilac: "#c2aed2",
        paleRose: "#edcdd2",
        stone: "#948a80",
        mossPale: "#b0c28c",
        bark: "#6f4f38",
        barkDark: "#3a2a21",
        barkLight: "#b98d62",
      };

      function rngFor(seed) {
        var s = (seed * 2654435761 + 1013904223) >>> 0;
        return function () {
          s = (s + 0x6d2b79f5) >>> 0;
          var t = s;
          t = Math.imul(t ^ (t >>> 15), t | 1);
          t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
      }
      function rgba(hex, a) {
        var h = hex.charAt(0) === "#" ? hex.slice(1) : hex;
        if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
        var n = parseInt(h, 16);
        return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")";
      }
      function ink(a) { return "rgba(" + INK + "," + a + ")"; }

      // Each painter gets (g, P, mask, rng) where P maps a colour to white on
      // the mask canvas so alpha is the union of every painted shape.
      function cell(col, row, fn) {
        var ox = col * CELL_W;
        var oy = row * CELL_H;
        var sx = CELL_W / 256;
        var sy = CELL_H / 256;
        for (var pass = 0; pass < 2; pass++) {
          var g = pass === 0 ? ctx : mctx;
          var mask = pass === 1;
          g.save();
          g.translate(ox, oy);
          g.scale(sx, sy);
          g.beginPath();
          g.rect(5, 5, 246, 246);
          g.clip();
          g.lineJoin = "round";
          g.lineCap = "round";
          g.setLineDash([]);
          var P = mask ? function () { return "#ffffff"; } : function (c) { return c; };
          fn(g, P, mask, rngFor(col * 31 + row * 97 + 7));
          g.restore();
        }
      }

      function smoothPath(g, pts) {
        g.beginPath();
        var n = pts.length;
        var mx0 = (pts[n - 1][0] + pts[0][0]) * 0.5;
        var my0 = (pts[n - 1][1] + pts[0][1]) * 0.5;
        g.moveTo(mx0, my0);
        for (var i = 0; i < n; i++) {
          var p = pts[i];
          var q = pts[(i + 1) % n];
          g.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) * 0.5, (p[1] + q[1]) * 0.5);
        }
        g.closePath();
      }
      function polyPath(g, pts) {
        g.beginPath();
        g.moveTo(pts[0][0], pts[0][1]);
        for (var i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
        g.closePath();
      }
      function linGrad(g, x0, y0, x1, y1, stops) {
        var gr = g.createLinearGradient(x0, y0, x1, y1);
        for (var i = 0; i < stops.length; i++) gr.addColorStop(stops[i][0], stops[i][1]);
        return gr;
      }
      // Fine, broken warm-ink contour. width is in 256-space (1.2-2.2).
      function brokenInk(g, rng, width, alpha, closePath) {
        g.save();
        g.strokeStyle = ink(alpha === undefined ? 0.72 : alpha);
        g.lineCap = "round";
        g.lineJoin = "round";
        var dash = [];
        for (var i = 0; i < 5; i++) {
          dash.push(8 + rng() * 26, 3 + rng() * 8);
        }
        g.setLineDash(dash);
        g.lineWidth = width || 1.7;
        if (closePath) g.closePath();
        g.stroke();
        // faint dry-brush second pass slightly offset for a drawn edge
        g.setLineDash([4 + rng() * 10, 10 + rng() * 16]);
        g.lineWidth = (width || 1.7) * 0.55;
        g.strokeStyle = ink(0.34);
        g.translate(0.5, 0.4);
        g.stroke();
        g.restore();
      }

      // Leaf outline path between (x0,y0) base and (x1,y1) tip, belly width w.
      function leafPath(g, x0, y0, x1, y1, w, bend) {
        var dx = x1 - x0, dy = y1 - y0;
        var len = Math.sqrt(dx * dx + dy * dy) || 1;
        var nx = -dy / len, ny = dx / len;
        var b = bend || 0;
        var mx = x0 + dx * 0.47 + nx * b;
        var my = y0 + dy * 0.47 + ny * b;
        g.beginPath();
        g.moveTo(x0, y0);
        g.quadraticCurveTo(mx + nx * w, my + ny * w, x1, y1);
        g.quadraticCurveTo(mx - nx * w * 0.92, my - ny * w * 0.92, x0, y0);
        g.closePath();
      }

      /**
       * Layered gouache leaf: wash + dry brush + midrib + veins + rim light +
       * shade glaze + speckle + fine broken ink outline.
       */
      function ribLeaf(g, P, mask, rng, x0, y0, x1, y1, w, dark, mid, light, inkW, opts) {
        var op = opts || {};
        var dx = x1 - x0, dy = y1 - y0;
        var len = Math.sqrt(dx * dx + dy * dy) || 1;
        var nx = -dy / len, ny = dx / len;
        var bend = op.bend || 0;
        leafPath(g, x0, y0, x1, y1, w, bend);
        if (mask) {
          g.fillStyle = P(mid);
          g.fill();
          return;
        }
        // 1. base wash with diagonal light gradient
        g.save();
        g.fillStyle = linGrad(g, x0 + nx * w, y0 + ny * w, x0 - nx * w, y0 - ny * w, [
          [0, dark], [0.42, mid], [0.78, light], [1, op.tip || G.pale],
        ]);
        g.fill();
        g.clip();
        // 2. dry-brush streaks following the leaf axis
        var streaks = 4 + Math.floor(rng() * 4);
        for (var s = 0; s < streaks; s++) {
          var off = (rng() * 2 - 1) * w * 0.72;
          var bx = x0 + nx * off, by = y0 + ny * off;
          var tx = x1 + nx * off * 0.45, ty = y1 + ny * off * 0.45;
          g.beginPath();
          g.moveTo(bx, by);
          g.quadraticCurveTo((bx + tx) * 0.5 + nx * bend, (by + ty) * 0.5 + ny * bend, tx, ty);
          g.strokeStyle = rgba(off > 0 ? light : dark, 0.16 + rng() * 0.16);
          g.lineWidth = 1.2 + rng() * 3.4;
          g.setLineDash([10 + rng() * 22, 6 + rng() * 12]);
          g.stroke();
        }
        g.setLineDash([]);
        // 3. shadow glaze at the base
        g.fillStyle = linGrad(g, x0, y0, x0 + dx * 0.55, y0 + dy * 0.55, [
          [0, rgba(dark, 0.5)], [1, rgba(dark, 0)],
        ]);
        g.fillRect(Math.min(x0, x1) - w - 8, Math.min(y0, y1) - w - 8, Math.abs(dx) + w * 2 + 16, Math.abs(dy) + w * 2 + 16);
        // 4. rim light along the lit edge
        g.beginPath();
        g.moveTo(x0 + dx * 0.12 + nx * w * 0.6, y0 + dy * 0.12 + ny * w * 0.6);
        g.quadraticCurveTo(x0 + dx * 0.47 + nx * (w + bend), y0 + dy * 0.47 + ny * (w + bend), x1, y1);
        g.strokeStyle = rgba(op.rim || G.tip, 0.55);
        g.lineWidth = 1.5 + rng();
        g.setLineDash([12 + rng() * 22, 8 + rng() * 14]);
        g.stroke();
        g.setLineDash([]);
        // 5. midrib
        g.beginPath();
        g.moveTo(x0, y0);
        g.quadraticCurveTo(x0 + dx * 0.47 + nx * bend, y0 + dy * 0.47 + ny * bend, x1, y1);
        g.strokeStyle = rgba(light, 0.72);
        g.lineWidth = 1.5;
        g.stroke();
        g.beginPath();
        g.moveTo(x0 + 1.2, y0 + 1);
        g.quadraticCurveTo(x0 + dx * 0.47 + nx * (bend + 1.2), y0 + dy * 0.47 + ny * (bend + 1.2), x1, y1);
        g.strokeStyle = rgba(dark, 0.5);
        g.lineWidth = 1;
        g.stroke();
        // 6. side veins
        var nv = op.veins === undefined ? 4 : op.veins;
        for (var v = 0; v < nv; v++) {
          var t = 0.18 + (v / Math.max(1, nv - 1)) * 0.62;
          var vx = x0 + dx * t + nx * (bend * 2 * t * (1 - t));
          var vy = y0 + dy * t + ny * (bend * 2 * t * (1 - t));
          for (var side = -1; side <= 1; side += 2) {
            g.beginPath();
            g.moveTo(vx, vy);
            g.quadraticCurveTo(
              vx + dx * 0.1 + nx * side * w * 0.5, vy + dy * 0.1 + ny * side * w * 0.5,
              vx + dx * 0.16 + nx * side * w * 0.86, vy + dy * 0.16 + ny * side * w * 0.86
            );
            g.strokeStyle = rgba(side > 0 ? light : dark, 0.36);
            g.lineWidth = 0.9 + rng() * 0.6;
            g.stroke();
          }
        }
        // 7. speckle / spore dots
        var dots = 2 + Math.floor(rng() * 4);
        for (var d = 0; d < dots; d++) {
          var tt = 0.15 + rng() * 0.75;
          var off2 = (rng() * 2 - 1) * w * 0.6;
          g.beginPath();
          g.arc(x0 + dx * tt + nx * (off2 + bend * 2 * tt * (1 - tt)), y0 + dy * tt + ny * (off2 + bend * 2 * tt * (1 - tt)), 0.8 + rng() * 1.6, 0, Math.PI * 2);
          g.fillStyle = rgba(d % 2 ? G.cream : dark, 0.3 + rng() * 0.22);
          g.fill();
        }
        g.restore();
        // 8. fine broken ink contour
        leafPath(g, x0, y0, x1, y1, w, bend);
        brokenInk(g, rng, inkW || 1.7, 0.7, true);
      }

      function softBlob(g, P, mask, rng, x, y, rx, ry, fill, inkW) {
        g.beginPath();
        g.ellipse(x, y, rx, ry, (rng() - 0.5) * 0.5, 0, Math.PI * 2);
        g.fillStyle = P(fill);
        g.fill();
        if (!mask && inkW) brokenInk(g, rng, inkW, 0.62, true);
      }

      // ---- cell 0,0: opaque white ----
      cell(0, 0, function (g, P) {
        g.fillStyle = P("#ffffff");
        g.fillRect(0, 0, 256, 256);
      });

      // ---- fanFrond: broad multi-blade fan (legacy / card fans) ----
      cell(1, 0, function (g, P, mask, rng) {
        var cx = 128, by = 246;
        ribLeaf(g, P, mask, rng, cx, by, cx, by - 58, 13, G.rust, G.dark, G.mid, 1.6, { veins: 1 });
        var blades = [
          [-78, -118, 21, G.deep, G.dark, G.mid],
          [-46, -168, 23, G.deep, G.mid, G.light],
          [-13, -190, 24, G.dark, G.mid, G.light],
          [20, -188, 24, G.dark, G.mid, G.pale],
          [52, -166, 23, G.deep, G.mid, G.light],
          [82, -120, 21, G.deep, G.dark, G.ochre],
        ];
        for (var i = 0; i < blades.length; i++) {
          var b = blades[i];
          ribLeaf(g, P, mask, rng, cx, by - 54, cx + b[0], by - 54 + b[1] * 1.06, b[2], b[3], b[4], b[5], 1.6, { veins: 3 });
        }
        ribLeaf(g, P, mask, rng, cx, by - 52, cx + 4, by - 242, 20, G.deep, G.mid, G.light, 1.7, { veins: 4 });
        if (!mask) {
          softBlob(g, P, mask, rng, cx - 52, by - 196, 4.5, 4.5, G.cream);
          softBlob(g, P, mask, rng, cx + 28, by - 214, 3.6, 3.6, G.cream);
          softBlob(g, P, mask, rng, cx + 78, by - 150, 4, 4, G.coral);
        }
      });

      // ---- fanLobe: single wedge-shaped riff-fan frond lobe ----
      // Pivot at bottom-centre, widens to a scalloped three-lobe tip. The
      // coral/green gradient + radial veins read at 8u and 2u alike.
      cell(2, 0, function (g, P, mask, rng) {
        var px = 128, py = 250;
        var R = 232;
        var pts = [];
        var i, a;
        var half = 0.92;
        // right edge rising from the pivot
        pts.push([px + 13, py]);
        pts.push([px + 63, py - 58]);
        pts.push([px + 104, py - 128]);
        // scalloped outer rim: 3 rounded bulges
        for (i = 0; i <= 26; i++) {
          a = half - (i / 26) * half * 2;
          var scallop = 0.90 + 0.075 * Math.cos(a * 10.6) + 0.035 * Math.cos(a * 21.0 + 0.7);
          var rr = R * scallop * (1 - 0.1 * a * a / (half * half));
          pts.push([px + Math.sin(a) * rr, py - 22 - Math.cos(a) * rr]);
        }
        pts.push([px - 104, py - 128]);
        pts.push([px - 63, py - 58]);
        pts.push([px - 13, py]);
        smoothPath(g, pts);
        if (mask) {
          g.fillStyle = P(G.mid);
          g.fill();
          return;
        }
        // base gradient wash (deep green base -> mid -> pale tips, copper edge)
        g.fillStyle = linGrad(g, px, py, px, py - R, [
          [0, G.deep],
          [0.3, G.deep],
          [0.58, G.mid],
          [0.82, G.light],
          [1, "#d9d489"],
        ]);
        g.fill();
        g.save();
        g.clip();
        // warm sunlight wedge on the upper right
        g.fillStyle = linGrad(g, px + 20, py - 30, px + 150, py - 230, [
          [0, rgba(G.cream, 0)], [0.6, rgba(G.amber, 0.22)], [1, rgba(G.coral, 0.36)],
        ]);
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px + 140, py - 240);
        g.lineTo(px + 12, py - 250);
        g.closePath();
        g.fill();
        // dry-brush radial streaks
        for (i = 0; i < 26; i++) {
          a = (rng() * 2 - 1) * half * 0.9;
          var r0 = 24 + rng() * 60, r1 = 110 + rng() * 115;
          g.beginPath();
          g.moveTo(px + Math.sin(a) * r0, py - 6 - Math.cos(a) * r0);
          g.lineTo(px + Math.sin(a + 0.03) * r1, py - 6 - Math.cos(a + 0.03) * r1);
          g.strokeStyle = rgba(i % 3 === 0 ? G.cream : (i % 3 === 1 ? G.deep : G.pale), 0.12 + rng() * 0.16);
          g.lineWidth = 1.8 + rng() * 4.2;
          g.setLineDash([8 + rng() * 18, 5 + rng() * 9]);
          g.stroke();
        }
        g.setLineDash([]);
        // radial veins: 3D rib suggestion fanning from the pivot
        for (i = -4; i <= 4; i++) {
          a = (i / 4) * half * 0.92;
          var vr = R * (0.88 + 0.04 * Math.abs(i));
          var ex = px + Math.sin(a) * vr;
          var ey = py - 8 - Math.cos(a) * vr;
          g.beginPath();
          g.moveTo(px + Math.sin(a) * 12, py - 8 - Math.cos(a) * 12);
          g.quadraticCurveTo(px + Math.sin(a * 0.9) * vr * 0.5, py - 8 - Math.cos(a * 0.9) * vr * 0.5, ex, ey);
          g.strokeStyle = rgba(i % 2 === 0 ? G.bark : G.deep, 0.42);
          g.lineWidth = 1.7 - Math.abs(i) * 0.15;
          g.stroke();
          g.beginPath();
          g.moveTo(px + Math.sin(a + 0.035) * 12 + 2, py - 8 - Math.cos(a + 0.035) * 12);
          g.quadraticCurveTo(px + Math.sin(a * 0.9 + 0.05) * vr * 0.5 + 2, py - 8 - Math.cos(a * 0.9) * vr * 0.5, ex + 3, ey + 1);
          g.strokeStyle = rgba(G.deep, 0.42);
          g.lineWidth = 1.6;
          g.stroke();
        }
        // shadow glaze at the pivot and along the left edge
        g.fillStyle = linGrad(g, px - 90, py - 40, px + 20, py - 10, [
          [0, rgba(G.deep, 0.42)], [1, rgba(G.deep, 0)],
        ]);
        g.fillRect(0, 100, 256, 160);
        // rim light along the scalloped edge (broken)
        g.strokeStyle = rgba(G.pale, 0.34);
        g.lineWidth = 1.4;
        g.setLineDash([16, 10, 6, 14]);
        g.stroke();
        g.setLineDash([]);
        // coral spore speckles near the tips
        for (i = 0; i < 12; i++) {
          a = (rng() * 2 - 1) * half * 0.8;
          var sr = 150 + rng() * 70;
          g.beginPath();
          g.arc(px + Math.sin(a) * sr, py - 8 - Math.cos(a) * sr, 1 + rng() * 2, 0, Math.PI * 2);
          g.fillStyle = rgba(i % 3 === 0 ? G.coral : (i % 3 === 1 ? G.cream : G.ochre), 0.5);
          g.fill();
        }
        g.restore();
        smoothPath(g, pts);
        brokenInk(g, rng, 1.9, 0.72, true);
      });

      // ---- frond: arching ribbed frond with paired leaflets ----
      cell(3, 0, function (g, P, mask, rng) {
        var x0 = 112, y0 = 246, x1 = 150, y1 = 20;
        var n = 8;
        for (var i = 0; i < n; i++) {
          var t = 0.12 + (i / (n - 1)) * 0.8;
          var mt = 1 - t;
          var px = mt * mt * mt * x0 + 3 * mt * mt * t * (x0 - 26) + 3 * mt * t * t * (x1 - 30) + t * t * t * x1;
          var py = mt * mt * mt * y0 + 3 * mt * mt * t * (y0 - 84) + 3 * mt * t * t * (y1 + 82) + t * t * t * y1;
          var len = 74 * Math.sin(Math.PI * (0.18 + t * 0.78));
          var angL = -0.42 - t * 0.4;
          var angR = Math.PI + 0.4 + t * 0.36;
          ribLeaf(g, P, mask, rng, px, py, px + Math.cos(angL) * len, py + Math.sin(angL) * len * 0.72, 14,
            G.dark, i % 2 ? G.mid : G.light, i % 2 ? G.light : G.pale, 1.5, { veins: 2 });
          ribLeaf(g, P, mask, rng, px, py, px + Math.cos(angR) * len, py + Math.sin(angR) * len * 0.72, 14,
            G.deep, G.mid, G.light, 1.5, { veins: 2 });
        }
        g.beginPath();
        g.moveTo(x0, y0);
        g.bezierCurveTo(x0 - 26, y0 - 84, x1 - 30, y1 + 82, x1, y1);
        if (mask) { g.strokeStyle = P(G.mid); g.lineWidth = 9; g.stroke(); }
        else {
          g.strokeStyle = ink(0.65); g.lineWidth = 4.2; g.stroke();
          g.strokeStyle = G.pale; g.lineWidth = 2.0; g.stroke();
        }
      });

      // ---- fern: delicate pinnae along a curling frond ----
      cell(0, 1, function (g, P, mask, rng) {
        var n = 15;
        for (var i = 0; i < n; i++) {
          var t = i / (n - 1);
          var px, py;
          if (t < 0.5) {
            var u = t * 2, mu = 1 - u;
            px = mu * mu * mu * 88 + 3 * mu * mu * u * 60 + 3 * mu * u * u * 120 + u * u * u * 150;
            py = mu * mu * mu * 248 + 3 * mu * mu * u * 190 + 3 * mu * u * u * 128 + u * u * u * 74;
          } else {
            var u2 = (t - 0.5) * 2, mu2 = 1 - u2;
            px = mu2 * mu2 * mu2 * 150 + 3 * mu2 * mu2 * u2 * 220 + 3 * mu2 * u2 * u2 * 96 + u2 * u2 * u2 * 158;
            py = mu2 * mu2 * mu2 * 74 + 3 * mu2 * mu2 * u2 * 96 + 3 * mu2 * u2 * u2 * 26 + u2 * u2 * u2 * 26;
          }
          var len = 46 * Math.sin(Math.PI * (0.14 + t * 0.8));
          var c1 = i % 2 ? G.mid : G.light;
          var c2 = i % 2 ? G.light : G.pale;
          ribLeaf(g, P, mask, rng, px, py, px - len * 0.95, py + len * 0.18, 7.5, G.dark, c1, c2, 1.2, { veins: 1 });
          ribLeaf(g, P, mask, rng, px, py, px + len * 0.9, py + len * 0.1, 7.5, G.dark, c2, G.tip, 1.2, { veins: 1 });
        }
        g.beginPath();
        g.moveTo(88, 248);
        g.bezierCurveTo(60, 190, 120, 128, 150, 74);
        g.bezierCurveTo(220, 96, 96, 26, 158, 26);
        if (mask) { g.strokeStyle = P(G.mid); g.lineWidth = 8; g.stroke(); }
        else {
          g.strokeStyle = ink(0.62); g.lineWidth = 3.4; g.stroke();
          g.strokeStyle = G.pale; g.lineWidth = 1.5; g.stroke();
        }
      });

      // ---- crozier: painted fiddlehead spiral with leaflet fringe ----
      cell(1, 1, function (g, P, mask, rng) {
        var cx = 128, cy = 78, R0 = 52;
        var pts = [];
        var i;
        // stem rising from base into a 1.5-turn spiral
        pts.push([116, 250]);
        pts.push([112, 210]);
        pts.push([118, 168]);
        for (i = 0; i <= 34; i++) {
          var u = i / 34;
          var a = -Math.PI * 0.5 + u * Math.PI * 2 * 1.35;
          var rr = R0 * (1 - 0.82 * u);
          pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
        }
        // stem body
        g.beginPath();
        g.moveTo(pts[0][0], pts[0][1]);
        for (i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
        if (mask) { g.strokeStyle = "#fff"; g.lineWidth = 15; g.lineCap = "round"; g.stroke(); }
        else {
          g.strokeStyle = ink(0.68); g.lineWidth = 13; g.lineCap = "round"; g.stroke();
          g.strokeStyle = linGrad(g, 100, 250, 150, 20, [[0, G.deep], [0.55, G.mid], [0.85, G.light], [1, G.pale]]);
          g.lineWidth = 9.5; g.stroke();
          g.strokeStyle = rgba(G.cream, 0.5); g.lineWidth = 2.2; g.setLineDash([14, 12]); g.stroke(); g.setLineDash([]);
        }
        // small curled leaflets along the outer spiral
        for (i = 4; i < pts.length - 3; i += 3) {
          var p = pts[i], q = pts[i + 1];
          var dx = q[0] - p[0], dy = q[1] - p[1];
          var l = Math.sqrt(dx * dx + dy * dy) || 1;
          var ox = -dy / l, oy = dx / l;
          var side = (i / 3) % 2 ? 1 : -1;
          ribLeaf(g, P, mask, rng, p[0], p[1], p[0] + ox * side * 34 + dx * 2.4, p[1] + oy * side * 34 + dy * 2.4, 8,
            G.deep, i % 2 ? G.mid : G.dark, G.light, 1.2, { veins: 1 });
        }
        // warm highlight bud at the spiral eye
        if (!mask) {
          g.beginPath();
          g.arc(cx + 8, cy - 4, 6, 0, Math.PI * 2);
          g.fillStyle = rgba(G.amber, 0.85);
          g.fill();
          g.strokeStyle = ink(0.5); g.lineWidth = 1.2; g.stroke();
        }
      });

      // ---- rosette: fan of pointed leaves radiating from a low crown ----
      cell(2, 1, function (g, P, mask, rng) {
        var cx = 128, cy = 244;
        var defs = [
          [-108, 0.9, G.dark, G.mid, G.light], [-76, 1.0, G.deep, G.mid, G.light],
          [-44, 1.06, G.dark, G.light, G.pale], [-12, 1.1, G.deep, G.mid, G.pale],
          [20, 1.06, G.dark, G.light, G.pale], [52, 0.98, G.deep, G.mid, G.light],
          [82, 0.9, G.dark, G.mid, G.ochre], [110, 0.82, G.dark, G.mid, G.light],
        ];
        for (var i = 0; i < defs.length; i++) {
          var d = defs[i];
          var a = -Math.PI / 2 + (d[0] * Math.PI) / 180;
          var len = 192 * d[1];
          ribLeaf(g, P, mask, rng, cx + Math.cos(a) * 10, cy, cx + Math.cos(a) * len, cy + Math.sin(a) * len, 17, d[2], d[3], d[4], 1.5, { veins: 3 });
        }
        softBlob(g, P, mask, rng, cx, cy - 4, 18, 11, G.deep);
        if (!mask) {
          g.beginPath(); g.arc(cx, cy - 4, 16, Math.PI, 0); g.closePath();
          g.fillStyle = rgba(G.dark, 0.75); g.fill();
        }
      });

      // ---- canopy: dense clustered leaf mass with darker underside ----
      cell(3, 1, function (g, P, mask, rng) {
        softBlob(g, P, mask, rng, 128, 156, 104, 62, G.deep);
        var rings = [
          { n: 10, r: 84, y: 168, c: [G.dark, G.deep, G.mid], w: 24, l: 56 },
          { n: 9, r: 62, y: 136, c: [G.dark, G.mid, G.light], w: 25, l: 58 },
          { n: 7, r: 38, y: 102, c: [G.mid, G.light, G.pale], w: 23, l: 52 },
          { n: 4, r: 16, y: 74, c: [G.mid, G.light, G.pale], w: 20, l: 46 },
        ];
        for (var ri = 0; ri < rings.length; ri++) {
          var R = rings[ri];
          for (var i = 0; i < R.n; i++) {
            var a = (i / R.n) * Math.PI * 2 + ri * 0.5;
            var px = 128 + Math.cos(a) * R.r * (0.86 + 0.14 * Math.sin(i * 2.7 + ri));
            var py = R.y + Math.sin(a) * R.r * 0.4;
            var dir = a * 0.55 - Math.PI / 2 + Math.sin(i * 1.9 + ri) * 0.5;
            var tx = px + Math.cos(dir) * R.l;
            var ty = py + Math.sin(dir) * R.l * 0.78;
            var cc = R.c[i % 3];
            ribLeaf(g, P, mask, rng, px, py, tx, ty, R.w, G.dark, cc,
              cc === G.mid ? G.light : (cc === G.light ? G.pale : cc), 1.4, { veins: 2 });
          }
        }
        for (var f = 0; f < 7; f++) {
          softBlob(g, P, mask, rng, 44 + f * 28, 196 + 14 * Math.sin(f * 1.9 + 0.6), 13, 8, f % 2 ? G.dark : G.deep);
        }
      });

      // ---- leafCluster: overlapping broad leaf lobe cluster (canopy pad rim) ----
      cell(0, 2, function (g, P, mask, rng) {
        // warm underside shadow fan
        softBlob(g, P, mask, rng, 128, 172, 96, 54, G.deep);
        var leaves = [
          [128, 184, 58, 74, 30, G.deep, G.dark, G.mid],
          [128, 182, 86, 110, 32, G.dark, G.mid, G.light],
          [126, 180, 126, 128, 30, G.deep, G.dark, G.mid],
          [130, 182, 168, 116, 31, G.dark, G.mid, G.light],
          [130, 184, 198, 78, 29, G.deep, G.dark, G.mid],
          [128, 176, 108, 40, 26, G.dark, G.mid, G.light],
          [130, 174, 150, 34, 26, G.dark, G.light, G.pale],
          [128, 170, 128, 16, 24, G.deep, G.mid, G.light],
        ];
        for (var i = 0; i < leaves.length; i++) {
          var l = leaves[i];
          ribLeaf(g, P, mask, rng, l[0], l[1], l[2], l[3], l[4], l[5], l[6], l[7], 1.6, { veins: 3, bend: (i % 2 ? 1 : -1) * 8 });
        }
        if (!mask) {
          for (var k = 0; k < 8; k++) {
            g.beginPath();
            g.arc(58 + rng() * 140, 60 + rng() * 120, 1 + rng() * 1.8, 0, Math.PI * 2);
            g.fillStyle = rgba(k % 2 ? G.cream : G.ochre, 0.42);
            g.fill();
          }
        }
      });

      // ---- reedPlume: slim stems with feathery plumes + bladders ----
      cell(1, 2, function (g, P, mask, rng) {
        var stems = [
          { x: 96, top: 34, bx: 30, plume: G.amber },
          { x: 128, top: 52, bx: -18, plume: G.cream },
          { x: 160, top: 24, bx: -6, plume: G.coral },
          { x: 186, top: 78, bx: 10, plume: G.ochre },
        ];
        for (var i = 0; i < stems.length; i++) {
          var s = stems[i];
          var by = 248;
          g.beginPath();
          g.moveTo(s.x, by);
          g.bezierCurveTo(s.x + s.bx * 0.2, by - 70, s.x + s.bx * 0.7, s.top + 72, s.x + s.bx, s.top);
          if (mask) { g.strokeStyle = "#fff"; g.lineWidth = 8; g.stroke(); }
          else {
            g.strokeStyle = ink(0.6); g.lineWidth = 3.6; g.stroke();
            g.strokeStyle = i % 2 ? G.mid : G.light; g.lineWidth = 2.1; g.stroke();
          }
          ribLeaf(g, P, mask, rng, s.x + s.bx * 0.2, by - 66, s.x + s.bx * 0.2 - 42, by - 150, 9, G.dark, G.dark, G.mid, 1.2, { veins: 1 });
          ribLeaf(g, P, mask, rng, s.x + s.bx * 0.45, by - 120, s.x + s.bx * 0.5 + 34, by - 196, 8, G.dark, G.mid, G.light, 1.2, { veins: 1 });
          var tx = s.x + s.bx, ty = s.top;
          for (var k = 0; k < 14; k++) {
            var u = k / 13;
            var py = ty + 6 + u * 62;
            var px = tx - s.bx * u * 0.9;
            var w = 25 * Math.sin(Math.PI * (0.12 + u * 0.82));
            ribLeaf(g, P, mask, rng, px, py, px - w, py - 16 - u * 6, 6, G.ochre, k % 2 ? s.plume : G.cream, G.tip, 1.0, { veins: 0 });
            ribLeaf(g, P, mask, rng, px, py, px + w * 0.9, py - 14 - u * 6, 6, G.copper, k % 2 ? G.ochre : s.plume, G.cream, 1.0, { veins: 0 });
          }
        }
      });

      // ---- moss: drooping epiphyte clump hanging from the top edge ----
      cell(2, 2, function (g, P, mask, rng) {
        softBlob(g, P, mask, rng, 128, 34, 88, 30, G.dark);
        softBlob(g, P, mask, rng, 92, 40, 46, 26, G.mid);
        softBlob(g, P, mask, rng, 168, 36, 50, 24, G.deep);
        var strands = [
          [66, 52, 44, 170, G.dark], [86, 60, 78, 226, G.mid], [104, 62, 108, 178, G.light],
          [122, 64, 130, 238, G.mid], [140, 62, 152, 196, G.deep], [158, 60, 172, 228, G.mid],
          [176, 54, 196, 172, G.dark], [192, 46, 212, 130, G.deep],
        ];
        for (var i = 0; i < strands.length; i++) {
          var s = strands[i];
          g.beginPath();
          g.moveTo(s[0] - 8, s[1]);
          g.quadraticCurveTo(s[0] - 14 + (i % 3) * 6, (s[1] + s[3]) * 0.5, s[2] - 4, s[3]);
          g.quadraticCurveTo(s[0] + 11, (s[1] + s[3]) * 0.5 + 8, s[0] + 8, s[1]);
          g.closePath();
          g.fillStyle = P(s[4]);
          g.fill();
          if (!mask) {
            g.strokeStyle = linGrad(g, s[0], s[1], s[2], s[3], [[0, rgba(s[4], 0.9)], [1, rgba(G.pale, 0.55)]]);
            g.lineWidth = 4.5; g.stroke();
            brokenInk(g, rng, 1.4, 0.58, true);
            softBlob(g, P, mask, rng, s[2], s[3] + 6, 6, 8, i % 3 === 0 ? G.cyan : s[4]);
          }
        }
        for (var k = 0; k < 9; k++) {
          var lx = 58 + k * 16;
          ribLeaf(g, P, mask, rng, lx, 54 + (k % 3) * 12, lx - 16, 96 + (k % 4) * 18, 8, G.deep, k % 2 ? G.mid : G.light, G.pale, 1.2, { veins: 1 });
          ribLeaf(g, P, mask, rng, lx + 6, 58 + (k % 3) * 10, lx + 22, 100 + (k % 3) * 16, 8, G.deep, k % 2 ? G.dark : G.mid, G.light, 1.2, { veins: 1 });
        }
      });

      // ---- barkMoss: woody trunk plate with lichen/moss patches ----
      cell(3, 2, function (g, P, mask, rng) {
        var pts = [[84, 246], [76, 190], [86, 130], [78, 66], [94, 16], [150, 12], [170, 62], [180, 122], [172, 184], [178, 244], [150, 250], [132, 218], [112, 250]];
        smoothPath(g, pts);
        if (mask) { g.fillStyle = "#fff"; g.fill(); return; }
        g.fillStyle = linGrad(g, 76, 0, 180, 0, [[0, G.barkDark], [0.3, G.bark], [0.62, G.barkLight], [0.85, G.bark], [1, G.barkDark]]);
        g.fill();
        g.save();
        g.clip();
        // bark ridges
        for (var i = 0; i < 16; i++) {
          var x = 86 + rng() * 84;
          g.beginPath();
          g.moveTo(x, 12 + rng() * 20);
          g.bezierCurveTo(x + (rng() - 0.5) * 16, 90, x + (rng() - 0.5) * 18, 170, x + (rng() - 0.5) * 12, 250);
          g.strokeStyle = rgba(i % 3 === 0 ? G.barkLight : G.barkDark, 0.22 + rng() * 0.3);
          g.lineWidth = 1.4 + rng() * 4;
          g.setLineDash([12 + rng() * 26, 5 + rng() * 10]);
          g.stroke();
        }
        g.setLineDash([]);
        // moss / lichen patches
        softBlob(g, P, mask, rng, 104, 78, 26, 34, G.mossPale);
        softBlob(g, P, mask, rng, 148, 168, 28, 40, G.mid);
        softBlob(g, P, mask, rng, 162, 72, 16, 22, G.light);
        softBlob(g, P, mask, rng, 96, 196, 18, 24, G.dark);
        for (var d = 0; d < 22; d++) {
          g.beginPath();
          g.arc(84 + rng() * 90, 20 + rng() * 220, 0.8 + rng() * 1.8, 0, Math.PI * 2);
          g.fillStyle = rgba(d % 3 === 0 ? G.cream : G.mossPale, 0.25 + rng() * 0.3);
          g.fill();
        }
        g.restore();
        smoothPath(g, pts);
        brokenInk(g, rng, 1.8, 0.68, true);
      });

      // ---- copperFan: autumn grove copper/amber ribbed fan ----
      cell(0, 3, function (g, P, mask, rng) {
        var cx = 128, by = 246;
        ribLeaf(g, P, mask, rng, cx, by, cx, by - 58, 14, G.rust, G.rust, G.copper, 1.6, { veins: 1 });
        var blades = [
          [-86, -112, 21, G.rust, G.copper, G.amber], [-56, -164, 23, G.rust, G.copper, G.amber],
          [-22, -196, 24, G.copper, G.amber, G.cream], [14, -198, 24, G.copper, G.amber, G.pale],
          [50, -170, 23, G.rust, G.copper, G.amber], [84, -118, 21, G.rust, G.copper, G.ochre],
        ];
        for (var i = 0; i < blades.length; i++) {
          var b = blades[i];
          ribLeaf(g, P, mask, rng, cx, by - 56, cx + b[0], by - 56 + b[1] * 1.05, b[2], b[3], b[4], b[5], 1.6, { veins: 3, rim: G.cream });
        }
        ribLeaf(g, P, mask, rng, cx, by - 54, cx + 2, by - 242, 20, G.rust, G.amber, G.cream, 1.7, { veins: 4, rim: G.cream });
        if (!mask) {
          softBlob(g, P, mask, rng, cx - 46, by - 202, 4.5, 4.5, G.cream);
          softBlob(g, P, mask, rng, cx + 34, by - 216, 3.6, 3.6, G.coral);
        }
      });

      // ---- grass: fine blade tuft ----
      cell(1, 3, function (g, P, mask, rng) {
        var cx = 128, cy = 250;
        var cols = [G.deep, G.dark, G.mid, G.light, G.pale];
        for (var i = 0; i < 15; i++) {
          var a = -Math.PI / 2 + (i - 7) * 0.155 + 0.06 * Math.sin(i * 2.3);
          var len = 150 + 74 * Math.cos((i - 7) * 0.32) + 18 * Math.sin(i * 1.7);
          var tx = cx + Math.cos(a) * len * 1.15;
          var ty = cy + Math.sin(a) * len;
          ribLeaf(g, P, mask, rng, cx + (i - 7) * 2.6, cy, tx, ty, 7.5, G.deep, cols[i % cols.length], cols[(i + 1) % cols.length], 1.1, { veins: 0, bend: (i - 7) * 1.1 });
        }
      });

      // ---- lilyPad: floating pad cluster with a teal lantern bud ----
      cell(2, 3, function (g, P, mask, rng) {
        function pad(x, y, rx, ry, fill, notchAng) {
          g.beginPath();
          g.ellipse(x, y, rx, ry, -0.12, notchAng + 0.2, Math.PI * 2 + notchAng - 0.2);
          g.lineTo(x, y);
          g.closePath();
          if (mask) { g.fillStyle = "#fff"; g.fill(); return; }
          g.fillStyle = linGrad(g, x - rx, y - ry, x + rx, y + ry, [[0, G.dark], [0.5, fill], [1, G.pale]]);
          g.fill();
          g.strokeStyle = rgba(G.deep, 0.7);
          g.lineWidth = 1.6;
          g.beginPath();
          g.moveTo(x, y);
          for (var k = 0; k < 7; k++) {
            var a = k / 7 * Math.PI * 2 + 0.3;
            g.moveTo(x, y);
            g.lineTo(x + Math.cos(a) * rx * 0.82, y + Math.sin(a) * ry * 0.82);
          }
          g.stroke();
          g.beginPath();
          g.ellipse(x, y, rx, ry, -0.12, notchAng + 0.2, Math.PI * 2 + notchAng - 0.2);
          g.lineTo(x, y);
          g.closePath();
          brokenInk(g, rng, 2.0, 0.68, true);
        }
        pad(104, 156, 82, 58, G.mid, 0.5);
        pad(166, 108, 66, 46, G.light, 2.6);
        pad(150, 198, 54, 36, G.dark, 4.4);
        if (!mask) {
          g.beginPath();
          g.ellipse(104, 156, 68, 46, -0.12, 3.4, 5.4);
          g.strokeStyle = rgba(G.pale, 0.65);
          g.lineWidth = 5;
          g.setLineDash([20, 12, 8, 16]);
          g.stroke();
          g.setLineDash([]);
          g.beginPath();
          g.moveTo(166, 112);
          g.quadraticCurveTo(170, 84, 178, 58);
          g.strokeStyle = ink(0.62); g.lineWidth = 4.4; g.stroke();
          g.strokeStyle = G.mid; g.lineWidth = 2.2; g.stroke();
          ribLeaf(g, P, mask, rng, 170, 62, 178, 20, 15, G.teal, G.teal, G.cyan, 1.6, { veins: 2, rim: G.cyan });
          softBlob(g, P, mask, rng, 104, 136, 7, 7, G.paleRose);
        }
      });

      // ---- lichen: pale dry rosette/lichen tuft ----
      cell(3, 3, function (g, P, mask, rng) {
        var cx = 128, cy = 240;
        softBlob(g, P, mask, rng, 128, 214, 84, 34, G.stone);
        softBlob(g, P, mask, rng, 98, 208, 52, 24, G.lilac);
        softBlob(g, P, mask, rng, 162, 216, 54, 24, G.paleRose);
        var defs = [-100, -72, -44, -18, 8, 34, 62, 90];
        for (var i = 0; i < defs.length; i++) {
          var a = -Math.PI / 2 + (defs[i] * Math.PI) / 180;
          var len = 164 + 26 * Math.cos((i - 3.5) * 0.5);
          var cols = [[G.lilac, G.paleRose, G.cream], [G.stone, G.lilac, G.paleRose], [G.paleRose, G.cream, "#ffffff"]];
          var c3 = cols[i % 3];
          ribLeaf(g, P, mask, rng, cx + Math.cos(a) * 8, cy + 6, cx + Math.cos(a) * len * 0.92, cy + Math.sin(a) * len, 12, c3[0], c3[1], c3[2], 1.4, { veins: 2 });
        }
        if (!mask) {
          softBlob(g, P, mask, rng, 76, 170, 4.5, 4.5, G.cyan);
          softBlob(g, P, mask, rng, 184, 150, 4.5, 4.5, G.cyan);
          softBlob(g, P, mask, rng, 130, 96, 3.5, 3.5, "#ffffff");
        }
      });

      // ---- vine: hanging vine curtain with coral lantern buds ----
      cell(0, 4, function (g, P, mask, rng) {
        var vines = [
          { x: 58, sway: -14, len: 236 }, { x: 92, sway: 18, len: 196 },
          { x: 128, sway: -10, len: 240 }, { x: 164, sway: 16, len: 186 },
          { x: 200, sway: -12, len: 222 },
        ];
        for (var i = 0; i < vines.length; i++) {
          var v = vines[i];
          g.beginPath();
          g.moveTo(v.x, 8);
          g.bezierCurveTo(v.x + v.sway * 0.4, 70, v.x - v.sway * 0.5, v.len * 0.6, v.x + v.sway, v.len);
          if (mask) { g.strokeStyle = "#fff"; g.lineWidth = 7; g.stroke(); }
          else {
            g.strokeStyle = ink(0.6); g.lineWidth = 3.8; g.stroke();
            g.strokeStyle = i % 2 ? G.mid : G.dark; g.lineWidth = 2.0; g.stroke();
          }
          for (var k = 0; k < 6; k++) {
            var t = 0.14 + k * 0.15;
            var py = 8 + v.len * t;
            var px = v.x + Math.sin(t * 5 + i) * 8;
            var side = (k + i) % 2 ? 1 : -1;
            ribLeaf(g, P, mask, rng, px, py, px + side * 34, py + 22, 9, G.dark, k % 2 ? G.mid : G.light, G.pale, 1.1, { veins: 1 });
            ribLeaf(g, P, mask, rng, px, py + 6, px - side * 30, py + 28, 9, G.deep, k % 2 ? G.dark : G.mid, G.light, 1.1, { veins: 1 });
          }
        }
        var buds = [[92, 210], [128, 226], [200, 178], [164, 160]];
        for (var b = 0; b < buds.length; b++) {
          softBlob(g, P, mask, rng, buds[b][0], buds[b][1], 10, 14, b % 2 ? G.coral : G.cyan, 1.6);
          if (!mask) softBlob(g, P, mask, rng, buds[b][0] - 2, buds[b][1] - 4, 4, 6, G.cream);
        }
      });

      // ---- blossom: sprig with cream/coral bell blossoms ----
      cell(1, 4, function (g, P, mask, rng) {
        g.beginPath();
        g.moveTo(128, 248);
        g.bezierCurveTo(118, 190, 140, 128, 132, 40);
        if (mask) { g.strokeStyle = "#fff"; g.lineWidth = 9; g.stroke(); }
        else {
          g.strokeStyle = ink(0.6); g.lineWidth = 4; g.stroke();
          g.strokeStyle = G.dark; g.lineWidth = 2.1; g.stroke();
        }
        var leaves = [
          [124, 206, 62, 162, G.mid, G.light, G.pale], [126, 190, 198, 156, G.dark, G.mid, G.light],
          [134, 142, 72, 96, G.dark, G.mid, G.light], [136, 130, 200, 88, G.mid, G.light, G.pale],
          [134, 84, 86, 44, G.dark, G.mid, G.light], [134, 76, 182, 40, G.mid, G.light, G.pale],
        ];
        for (var i = 0; i < leaves.length; i++) {
          var l = leaves[i];
          ribLeaf(g, P, mask, rng, l[0], l[1], l[2], l[3], 15, l[4], l[5], l[6], 1.4, { veins: 3 });
        }
        var bells = [[132, 34, 1.0], [106, 112, 0.8], [168, 104, 0.86], [120, 176, 0.72]];
        for (var b = 0; b < bells.length; b++) {
          var x = bells[b][0], y = bells[b][1], s = bells[b][2];
          g.beginPath();
          g.moveTo(x - 17 * s, y + 22 * s);
          g.quadraticCurveTo(x - 24 * s, y - 20 * s, x, y - 34 * s);
          g.quadraticCurveTo(x + 24 * s, y - 20 * s, x + 17 * s, y + 22 * s);
          g.quadraticCurveTo(x + 8 * s, y + 30 * s, x, y + 16 * s);
          g.quadraticCurveTo(x - 8 * s, y + 30 * s, x - 17 * s, y + 22 * s);
          g.closePath();
          if (mask) { g.fillStyle = "#fff"; g.fill(); continue; }
          g.fillStyle = linGrad(g, x - 20 * s, y - 30 * s, x + 18 * s, y + 24 * s, [
            [0, b % 2 ? G.coral : G.cream], [0.6, b % 2 ? G.coralDeep : G.paleRose], [1, G.ochre],
          ]);
          g.fill();
          softBlob(g, P, mask, rng, x - 3 * s, y - 2 * s, 6 * s, 9 * s, b % 2 ? G.cream : G.light);
          brokenInk(g, rng, 1.6, 0.66, true);
        }
      });

      // ---- kelp: broad wavy ribbon blades ----
      cell(2, 4, function (g, P, mask, rng) {
        var blades = [
          { x: 76, w: 30, top: 18, ph: 0.4, c1: G.deep, c2: G.teal, c3: G.cyan },
          { x: 126, w: 34, top: 30, ph: 1.9, c1: G.dark, c2: G.mid, c3: G.pale },
          { x: 178, w: 30, top: 12, ph: 3.2, c1: G.deep, c2: G.teal, c3: G.cyan },
        ];
        for (var i = 0; i < blades.length; i++) {
          var b = blades[i];
          var ptsL = [], ptsR = [];
          for (var k = 0; k <= 10; k++) {
            var u = k / 10;
            var y = 250 - u * (250 - b.top);
            var cx = b.x + Math.sin(u * 5.2 + b.ph) * 22;
            var w = b.w * Math.sin(Math.PI * (0.14 + u * 0.8)) + 3;
            ptsL.push([cx - w, y]);
            ptsR.push([cx + w, y]);
          }
          g.beginPath();
          g.moveTo(ptsL[0][0], ptsL[0][1]);
          for (var a = 1; a < ptsL.length; a++) g.lineTo(ptsL[a][0], ptsL[a][1]);
          for (var c = ptsR.length - 1; c >= 0; c--) g.lineTo(ptsR[c][0], ptsR[c][1]);
          g.closePath();
          if (mask) { g.fillStyle = "#fff"; g.fill(); continue; }
          g.fillStyle = linGrad(g, b.x - b.w, 250, b.x + b.w, b.top, [[0, b.c1], [0.55, b.c2], [1, b.c3]]);
          g.fill();
          g.save();
          g.clip();
          for (var s = 0; s < 10; s++) {
            g.beginPath();
            var yy = 250 - rng() * 232;
            g.moveTo(b.x - 40, yy);
            g.quadraticCurveTo(b.x, yy + Math.sin(yy * 0.05 + b.ph) * 26, b.x + 40, yy);
            g.strokeStyle = rgba(s % 2 ? b.c3 : b.c1, 0.24);
            g.lineWidth = 1.5 + rng() * 3;
            g.setLineDash([12 + rng() * 18, 8 + rng() * 10]);
            g.stroke();
          }
          g.setLineDash([]);
          g.restore();
          brokenInk(g, rng, 1.7, 0.66, true);
        }
      });

      // ---- frondPale: pale sunlit frond for wetland / highlights ----
      cell(3, 4, function (g, P, mask, rng) {
        var x0 = 120, y0 = 248, x1 = 138, y1 = 18;
        var n = 8;
        for (var i = 0; i < n; i++) {
          var t = 0.12 + (i / (n - 1)) * 0.8;
          var mt = 1 - t;
          var px = mt * mt * mt * x0 + 3 * mt * mt * t * (x0 + 28) + 3 * mt * t * t * (x1 + 34) + t * t * t * x1;
          var py = mt * mt * mt * y0 + 3 * mt * mt * t * (y0 - 86) + 3 * mt * t * t * (y1 + 86) + t * t * t * y1;
          var len = 78 * Math.sin(Math.PI * (0.18 + t * 0.78));
          ribLeaf(g, P, mask, rng, px, py, px - Math.cos(0.36 + t * 0.3) * len, py - Math.sin(0.36 + t * 0.3) * len * 0.72, 14,
            G.dark, G.mid, G.pale, 1.4, { veins: 2, rim: G.tip });
          ribLeaf(g, P, mask, rng, px, py, px + Math.cos(0.4 + t * 0.3) * len, py - Math.sin(0.4 + t * 0.3) * len * 0.72, 14,
            G.deep, G.light, G.pale, 1.4, { veins: 2, rim: G.tip });
        }
        g.beginPath();
        g.moveTo(x0, y0);
        g.bezierCurveTo(x0 + 28, y0 - 86, x1 + 34, y1 + 86, x1, y1);
        if (mask) { g.strokeStyle = "#fff"; g.lineWidth = 9; g.stroke(); }
        else {
          g.strokeStyle = ink(0.62); g.lineWidth = 4; g.stroke();
          g.strokeStyle = G.pale; g.lineWidth = 2.0; g.stroke();
        }
      });

      // Composite: colour from ctx, alpha from mctx red channel.
      var colData = ctx.getImageData(0, 0, SIZE, SIZE).data;
      var mskData = mctx.getImageData(0, 0, SIZE, SIZE).data;
      var out = new Uint8Array(SIZE * SIZE * 4);
      // Row-flip into OpenGL order (v=0 at the bottom).
      for (var y = 0; y < SIZE; y++) {
        var srcRow = y * SIZE;
        var dstRow = (SIZE - 1 - y) * SIZE;
        for (var x = 0; x < SIZE; x++) {
          var si = (srcRow + x) * 4;
          var di = (dstRow + x) * 4;
          out[di] = colData[si];
          out[di + 1] = colData[si + 1];
          out[di + 2] = colData[si + 2];
          out[di + 3] = mskData[si];
        }
      }
      var dataTex = new THREE.DataTexture(out, SIZE, SIZE, THREE.RGBAFormat);
      dataTex.flipY = false;
      dataTex.magFilter = THREE.LinearFilter;
      dataTex.minFilter = THREE.LinearMipmapLinearFilter;
      dataTex.generateMipmaps = true;
      dataTex.wrapS = THREE.ClampToEdgeWrapping;
      dataTex.wrapT = THREE.ClampToEdgeWrapping;
      dataTex.anisotropy = 4;
      dataTex.needsUpdate = true;
      texture = dataTex;
    } catch (err) {
      texture = null;
    }
  }

  if (!texture) {
    // Headless fallback: 1x1 opaque white texture so UV maths stays valid.
    var data = new Uint8Array([255, 255, 255, 255]);
    texture = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    texture.needsUpdate = true;
  }

  // -------------------------------------------------------------------------
  // Card geometry
  // -------------------------------------------------------------------------
  var _c = new THREE.Color();

  /**
   * Build one curved ribbon card whose UVs fill an atlas cell.
   * spec: { name, x, y, z, w, h, yaw, lean, bend, rows, taper, flat,
   *         twist, shadeBase, shadeTip, flip }
   *  - upright card: grows along +Y, width along local X, bend/lean along +Z.
   *  - flat card: lies in XZ (width X, length Z), lifted along +Y by lean/bend.
   */
  function card(spec) {
    var r = rects[spec.name] || rects.blank;
    var rows = spec.rows || 3;
    var w = spec.w === undefined ? 1 : spec.w;
    var h = spec.h === undefined ? 1 : spec.h;
    var yaw = spec.yaw || 0;
    var lean = spec.lean || 0;
    var bend = spec.bend || 0;
    var taper = spec.taper === undefined ? 0 : spec.taper;
    var twist = spec.twist || 0;
    var shadeBase = spec.shadeBase === undefined ? 0.72 : spec.shadeBase;
    var shadeTip = spec.shadeTip === undefined ? 1.0 : spec.shadeTip;
    var flat = !!spec.flat;
    var flip = !!spec.flip;

    var cy = Math.cos(yaw);
    var sy = Math.sin(yaw);
    var ox = spec.x || 0;
    var oy = spec.y || 0;
    var oz = spec.z || 0;

    var pos = [];
    var uv = [];
    var col = [];
    var idx = [];
    var rr, s;
    for (rr = 0; rr < rows; rr++) {
      var t = rr / (rows - 1);
      var lx, ly, lz;
      var halfW = w * 0.5 * (1 - taper * t);
      var tw = twist * t;
      for (s = 0; s < 2; s++) {
        var side = s === 0 ? -1 : 1;
        var ax = side * halfW;
        var across = ax * Math.cos(tw);
        var acrossZ = ax * Math.sin(tw);
        if (flat) {
          lx = across;
          lz = t * h;
          ly = lean * t + bend * t * t + acrossZ;
        } else {
          lx = across;
          ly = t * h;
          lz = lean * t + bend * t * t + acrossZ;
        }
        var wx = lx * cy + lz * sy;
        var wz = -lx * sy + lz * cy;
        pos.push(ox + wx, oy + ly, oz + wz);
        var u = flip ? (s === 0 ? r.u1 : r.u0) : (s === 0 ? r.u0 : r.u1);
        var v = r.v0 + (r.v1 - r.v0) * t;
        uv.push(u, v);
        var shade = shadeBase + (shadeTip - shadeBase) * t;
        _c.setRGB(shade, shade, shade);
        col.push(_c.r, _c.g, _c.b);
      }
    }
    for (rr = 0; rr < rows - 1; rr++) {
      var a = rr * 2;
      var b = a + 2;
      if (flat) idx.push(a, a + 1, b, a + 1, b + 1, b);
      else idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  function add(geos, spec) {
    if (!geos) return null;
    var g = card(spec);
    geos.push(g);
    return g;
  }

  return {
    texture: texture,
    hasCanvas: hasCanvas,
    size: SIZE,
    names: names,
    rect: function (name) { return rects[name] || rects.blank; },
    blankUV: blankUV,
    card: card,
    add: add,
  };
}
