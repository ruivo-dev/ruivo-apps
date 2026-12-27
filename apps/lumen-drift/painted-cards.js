/**
 * painted-cards.js — hand-painted botanical alpha cards for Lumen Drift.
 *
 * A single 1024x1024 atlas of gouache-painted fronds, ferns, reeds, moss and
 * canopy clusters, painted once at boot on a 2D canvas (no image assets) and
 * shared by every foliage material through one alpha-tested shader lookup.
 * Geometry helpers build curved, crossed ribbon cards whose UVs sit inside one
 * atlas cell and whose `aCard` attribute tells the flora shader to light them
 * with a softened, up-biased normal (so cards read as painted planes, not
 * flat cutouts facing the sun).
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
  var SIZE = o.size || 1024;
  var COLS = 4;
  var CELL = SIZE / COLS;
  var PAD = Math.round(CELL * 0.045);

  // Cell layout: [column, row] with row 0 at the top of the canvas.
  var CELLS = {
    blank: [0, 0],
    fanFrond: [1, 0],
    frond: [2, 0],
    fern: [3, 0],
    rosette: [0, 1],
    canopy: [1, 1],
    reedPlume: [2, 1],
    moss: [3, 1],
    copperFan: [0, 2],
    grass: [1, 2],
    lilyPad: [2, 2],
    lichen: [3, 2],
    vine: [0, 3],
    blossom: [1, 3],
    kelp: [2, 3],
    frondPale: [3, 3],
  };

  var rects = {};
  var names = [];
  for (var key in CELLS) {
    if (!Object.prototype.hasOwnProperty.call(CELLS, key)) continue;
    names.push(key);
    var c = CELLS[key][0];
    var r = CELLS[key][1];
    var x0 = c * CELL + PAD;
    var x1 = (c + 1) * CELL - PAD;
    var yTop = r * CELL + PAD;
    var yBot = (r + 1) * CELL - PAD;
    rects[key] = {
      u0: x0 / SIZE,
      u1: x1 / SIZE,
      v1: 1 - yTop / SIZE,
      v0: 1 - yBot / SIZE,
    };
  }
  rects.blank = { u0: 0.02, u1: 0.08, v0: 0.92, v1: 0.98 };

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

      // Colour canvas is filled with a neutral leaf green so mipmaps never
      // bleed black into card edges; the mask canvas starts fully transparent.
      ctx.fillStyle = "#6c8454";
      ctx.fillRect(0, 0, SIZE, SIZE);
      mctx.fillStyle = "#000000";
      mctx.fillRect(0, 0, SIZE, SIZE);

      var INK = "#2a211c";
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
      };

      // Each painter gets (ctx, mask, P) where P(hex) maps a colour to white on
      // the mask canvas so the final alpha is the union of every painted shape.
      // Coordinates are in a 256x256 cell space translated by (ox, oy).
      function cell(col, row, fn) {
        var ox = col * CELL;
        var oy = row * CELL;
        var s = CELL / 256;
        for (var pass = 0; pass < 2; pass++) {
          var g = pass === 0 ? ctx : mctx;
          var mask = pass === 1;
          g.save();
          g.translate(ox, oy);
          g.scale(s, s);
          g.lineJoin = "round";
          g.lineCap = "round";
          var P = mask ? function () { return "#ffffff"; } : function (c) { return c; };
          fn(g, P, mask);
          g.restore();
        }
      }

      // A pointed leaf between base (x0,y0) and tip (x1,y1) with belly width w.
      function leaf(g, P, x0, y0, x1, y1, w, fill, inkW) {
        var dx = x1 - x0;
        var dy = y1 - y0;
        var len = Math.sqrt(dx * dx + dy * dy) || 1;
        var nx = -dy / len;
        var ny = dx / len;
        g.beginPath();
        g.moveTo(x0, y0);
        g.quadraticCurveTo(x0 + dx * 0.45 + nx * w, y0 + dy * 0.45 + ny * w, x1, y1);
        g.quadraticCurveTo(x0 + dx * 0.45 - nx * w, y0 + dy * 0.45 - ny * w, x0, y0);
        g.closePath();
        g.fillStyle = P(fill);
        g.fill();
        if (inkW !== 0) {
          g.strokeStyle = P(INK);
          g.lineWidth = inkW || 5;
          g.stroke();
        }
      }

      // One curved underlined stroke.
      function stroke(g, P, colour, w, pts) {
        g.beginPath();
        g.moveTo(pts[0], pts[1]);
        for (var i = 2; i < pts.length; i += 6) {
          g.bezierCurveTo(pts[i], pts[i + 1], pts[i + 2], pts[i + 3], pts[i + 4], pts[i + 5]);
        }
        g.strokeStyle = P(colour);
        g.lineWidth = w;
        g.stroke();
      }

      function blob(g, P, x, y, rx, ry, fill, rot) {
        g.beginPath();
        g.ellipse(x, y, rx, ry, rot || 0, 0, Math.PI * 2);
        g.fillStyle = P(fill);
        g.fill();
      }

      // A leaf with a two-tone split (lit half / shaded half) and centre rib.
      function ribLeaf(g, P, x0, y0, x1, y1, w, dark, mid, light, inkW) {
        var dx = x1 - x0, dy = y1 - y0;
        var len = Math.sqrt(dx * dx + dy * dy) || 1;
        var nx = -dy / len, ny = dx / len;
        // body
        g.beginPath();
        g.moveTo(x0, y0);
        g.quadraticCurveTo(x0 + dx * 0.42 + nx * w, y0 + dy * 0.42 + ny * w, x1, y1);
        g.quadraticCurveTo(x0 + dx * 0.42 - nx * w, y0 + dy * 0.42 - ny * w, x0, y0);
        g.closePath();
        g.fillStyle = P(mid);
        g.fill();
        // lit half
        g.beginPath();
        g.moveTo(x0, y0);
        g.quadraticCurveTo(x0 + dx * 0.42 + nx * w, y0 + dy * 0.42 + ny * w, x1, y1);
        g.lineTo(x0 + dx * 0.5, y0 + dy * 0.5);
        g.closePath();
        g.fillStyle = P(light);
        g.fill();
        // shade along one edge
        g.beginPath();
        g.moveTo(x0, y0);
        g.quadraticCurveTo(x0 + dx * 0.42 - nx * w, y0 + dy * 0.42 - ny * w, x1, y1);
        g.quadraticCurveTo(x0 + dx * 0.45 - nx * w * 0.45, y0 + dy * 0.45 - ny * w * 0.45, x0, y0);
        g.closePath();
        g.fillStyle = P(dark);
        g.globalAlpha = 0.55;
        g.fill();
        g.globalAlpha = 1;
        // outline + rib
        g.beginPath();
        g.moveTo(x0, y0);
        g.quadraticCurveTo(x0 + dx * 0.42 + nx * w, y0 + dy * 0.42 + ny * w, x1, y1);
        g.quadraticCurveTo(x0 + dx * 0.42 - nx * w, y0 + dy * 0.42 - ny * w, x0, y0);
        g.closePath();
        g.strokeStyle = P(INK);
        g.lineWidth = inkW || 4.5;
        g.stroke();
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x1, y1);
        g.strokeStyle = P(dark);
        g.lineWidth = 2.5;
        g.stroke();
      }

      // ---- cell 0,0: opaque white ----
      cell(0, 0, function (g, P) {
        g.fillStyle = P("#ffffff");
        g.fillRect(0, 0, 256, 256);
      });

      // ---- fanFrond: broad ribbed fan, scalloped split outer edge ----
      cell(1, 0, function (g, P) {
        var cx = 128, by = 246;
        // base stalk
        g.beginPath();
        g.moveTo(cx - 9, by);
        g.quadraticCurveTo(cx - 8, by - 34, cx - 16, by - 58);
        g.lineTo(cx + 16, by - 58);
        g.quadraticCurveTo(cx + 8, by - 34, cx + 9, by);
        g.closePath();
        g.fillStyle = P(G.dark);
        g.fill();
        g.strokeStyle = P(INK);
        g.lineWidth = 5;
        g.stroke();
        // fan lobes as radial rib-leaves from (cx, by-50)
        var blades = [
          [-78, -118, 22, G.deep, G.dark, G.mid],
          [-46, -168, 24, G.deep, G.mid, G.light],
          [-14, -190, 25, G.dark, G.mid, G.light],
          [20, -188, 25, G.dark, G.mid, G.pale],
          [52, -166, 24, G.deep, G.mid, G.light],
          [82, -120, 22, G.deep, G.dark, G.ochre],
        ];
        for (var i = 0; i < blades.length; i++) {
          var b = blades[i];
          ribLeaf(g, P, cx, by - 54, cx + b[0], by - 54 + b[1] * 1.06, b[2], b[3], b[4], b[5], 5);
        }
        // centre ridge overlap
        ribLeaf(g, P, cx, by - 52, cx + 4, by - 244, 20, G.deep, G.mid, G.light, 5);
        // glowing spores / dots along rim
        blob(g, P, cx - 52, by - 196, 5, 5, G.cream);
        blob(g, P, cx + 28, by - 214, 4, 4, G.cream);
        blob(g, P, cx + 78, by - 150, 4, 4, G.coral);
      });

      // ---- frond: arching ribbed frond with paired leaflets ----
      cell(2, 0, function (g, P) {
        var x0 = 112, y0 = 246, x1 = 150, y1 = 20;
        // curved spine
        var spine = [x0, y0, x0 - 26, y0 - 84, x1 - 30, y1 + 82, x1, y1];
        // leaflets, drawn bottom-up on both sides
        var n = 8;
        for (var i = 0; i < n; i++) {
          var t = 0.12 + (i / (n - 1)) * 0.8;
          // approximate a point on the cubic spine
          var mt = 1 - t;
          var px = mt * mt * mt * x0 + 3 * mt * mt * t * (x0 - 26) + 3 * mt * t * t * (x1 - 30) + t * t * t * x1;
          var py = mt * mt * mt * y0 + 3 * mt * mt * t * (y0 - 84) + 3 * mt * t * t * (y1 + 82) + t * t * t * y1;
          var len = 74 * Math.sin(Math.PI * (0.18 + t * 0.78));
          var angL = -0.42 - t * 0.4;
          var angR = Math.PI + 0.4 + t * 0.36;
          ribLeaf(g, P, px, py, px + Math.cos(angL) * len, py + Math.sin(angL) * len * 0.72, 15,
            G.dark, i % 2 ? G.mid : G.light, i % 2 ? G.light : G.pale, 4);
          ribLeaf(g, P, px, py, px + Math.cos(angR) * len, py + Math.sin(angR) * len * 0.72, 15,
            G.deep, G.mid, G.light, 4);
        }
        stroke(g, P, INK, 8, spine);
        stroke(g, P, G.pale, 3.5, spine);
      });

      // ---- fern: delicate pinnae along a curling frond ----
      cell(3, 0, function (g, P) {
        var spine = [88, 248, 60, 190, 120, 128, 150, 74, 220, 96, 158, 26];
        var n = 15;
        for (var i = 0; i < n; i++) {
          var t = i / (n - 1);
          // points along two chained curves, approximated by sampling the bezier
          var px, py;
          if (t < 0.5) {
            var u = t * 2;
            var mu = 1 - u;
            px = mu * mu * mu * 88 + 3 * mu * mu * u * 60 + 3 * mu * u * u * 120 + u * u * u * 150;
            py = mu * mu * mu * 248 + 3 * mu * mu * u * 190 + 3 * mu * u * u * 128 + u * u * u * 74;
          } else {
            var u2 = (t - 0.5) * 2;
            var mu2 = 1 - u2;
            px = mu2 * mu2 * mu2 * 150 + 3 * mu2 * mu2 * u2 * 220 + 3 * mu2 * u2 * u2 * 96 + u2 * u2 * u2 * 158;
            py = mu2 * mu2 * mu2 * 74 + 3 * mu2 * mu2 * u2 * 96 + 3 * mu2 * u2 * u2 * 26 + u2 * u2 * u2 * 26;
          }
          var len = 46 * Math.sin(Math.PI * (0.14 + t * 0.8));
          var c1 = i % 2 ? G.mid : G.light;
          var c2 = i % 2 ? G.light : G.pale;
          leaf(g, P, px, py, px - len * 0.95, py + len * 0.18, 9, c1, 3.4);
          leaf(g, P, px, py, px + len * 0.9, py + len * 0.1, 9, c2, 3.4);
        }
        g.beginPath();
        g.moveTo(spine[0], spine[1]);
        g.bezierCurveTo(spine[2], spine[3], spine[4], spine[5], spine[6], spine[7]);
        g.bezierCurveTo(spine[8], spine[9], spine[10], spine[11], spine[12], spine[13]);
        g.strokeStyle = P(INK);
        g.lineWidth = 6.5;
        g.stroke();
        g.strokeStyle = P(G.deep);
        g.lineWidth = 2.8;
        g.stroke();
      });

      // ---- rosette: fan of pointed leaves radiating from a low crown ----
      cell(0, 1, function (g, P) {
        var cx = 128, cy = 244;
        var defs = [
          [-108, 0.94, G.dark, G.mid, G.light],
          [-76, 1.02, G.deep, G.mid, G.light],
          [-44, 1.08, G.dark, G.light, G.pale],
          [-12, 1.12, G.deep, G.mid, G.pale],
          [20, 1.08, G.dark, G.light, G.pale],
          [52, 1.0, G.deep, G.mid, G.light],
          [82, 0.92, G.dark, G.mid, G.ochre],
          [110, 0.84, G.dark, G.mid, G.light],
        ];
        for (var i = 0; i < defs.length; i++) {
          var d = defs[i];
          var a = -Math.PI / 2 + (d[0] * Math.PI) / 180;
          var len = 196 * d[1];
          var tx = cx + Math.cos(a) * len;
          var ty = cy + Math.sin(a) * len;
          ribLeaf(g, P, cx + Math.cos(a) * 10, cy, tx, ty, 19, d[2], d[3], d[4], 5);
        }
        blob(g, P, cx, cy - 4, 18, 11, G.deep);
      });

      // ---- canopy: dense clustered leaf mass with darker underside ----
      cell(1, 1, function (g, P) {
        // under-shadow mass
        blob(g, P, 128, 150, 104, 70, G.deep);
        // overlapping leaves in three rings
        var rings = [
          { n: 11, r: 86, y: 166, c: [G.dark, G.deep, G.mid], w: 26, l: 54 },
          { n: 10, r: 64, y: 134, c: [G.dark, G.mid, G.light], w: 27, l: 58 },
          { n: 8, r: 40, y: 100, c: [G.mid, G.light, G.pale], w: 25, l: 54 },
          { n: 4, r: 16, y: 72, c: [G.mid, G.light, G.pale], w: 22, l: 48 },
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
            ribLeaf(g, P, px, py, tx, ty, R.w, G.parent === undefined ? G.dark : G.dark, cc, cc === G.mid ? G.light : (cc === G.light ? G.pale : cc), 4.2);
          }
        }
        // hanging rim fringe
        for (var f = 0; f < 7; f++) {
          var fx = 44 + f * 28;
          var fy = 196 + 14 * Math.sin(f * 1.9 + 0.6);
          blob(g, P, fx, fy, 13, 8, f % 2 ? G.dark : G.deep, 0.4 * Math.sin(f));
        }
      });

      // ---- reedPlume: slim stems with feathery plumes + bladders ----
      cell(2, 1, function (g, P) {
        var stems = [
          { x: 96, top: 34, bx: 30, plume: G.amber },
          { x: 128, top: 52, bx: -18, plume: G.cream },
          { x: 160, top: 24, bx: -6, plume: G.coral },
          { x: 186, top: 78, bx: 10, plume: G.ochre },
        ];
        for (var i = 0; i < stems.length; i++) {
          var s = stems[i];
          var by = 248;
          var spine = [s.x, by, s.x + s.bx * 0.2, by - 70, s.x + s.bx * 0.7, s.top + 72, s.x + s.bx, s.top];
          stroke(g, P, INK, 7.5, spine);
          stroke(g, P, i % 2 ? G.mid : G.light, 3.2, spine);
          // long blade leaves
          leaf(g, P, s.x + s.bx * 0.2, by - 66, s.x + s.bx * 0.2 - 42, by - 150, 10, i % 2 ? G.dark : G.mid, 4);
          leaf(g, P, s.x + s.bx * 0.45, by - 120, s.x + s.bx * 0.5 + 34, by - 196, 9, i % 2 ? G.mid : G.light, 4);
          // feathery plume: many short tapered barbs
          var tx = s.x + s.bx, ty = s.top;
          for (var k = 0; k < 16; k++) {
            var u = k / 15;
            var py = ty + 6 + u * 62;
            var px = tx - s.bx * u * 0.9;
            var w = 26 * Math.sin(Math.PI * (0.12 + u * 0.82));
            leaf(g, P, px, py, px - w, py - 16 - u * 6, 7, k % 2 ? s.plume : G.cream, 3);
            leaf(g, P, px, py, px + w * 0.9, py - 14 - u * 6, 7, k % 2 ? G.ochre : s.plume, 3);
          }
        }
      });

      // ---- moss: drooping epiphyte clump hanging from the top edge ----
      cell(3, 1, function (g, P) {
        // crown mass at the top
        blob(g, P, 128, 34, 88, 30, G.dark);
        blob(g, P, 92, 40, 46, 26, G.mid);
        blob(g, P, 168, 36, 50, 24, G.deep);
        var strands = [
          [66, 52, 44, 170, G.dark], [86, 60, 78, 226, G.mid], [104, 62, 108, 178, G.light],
          [122, 64, 130, 238, G.mid], [140, 62, 152, 196, G.deep], [158, 60, 172, 228, G.mid],
          [176, 54, 196, 172, G.dark], [192, 46, 212, 130, G.deep],
        ];
        for (var i = 0; i < strands.length; i++) {
          var s = strands[i];
          // wavy ribbon strand
          g.beginPath();
          g.moveTo(s[0] - 9, s[1]);
          g.quadraticCurveTo(s[0] - 16 + (i % 3) * 6, (s[1] + s[3]) * 0.5, s[2] - 5, s[3]);
          g.quadraticCurveTo(s[0] + 12, (s[1] + s[3]) * 0.5 + 8, s[0] + 9, s[1]);
          g.closePath();
          g.fillStyle = P(s[4]);
          g.fill();
          g.strokeStyle = P(INK);
          g.lineWidth = 4.5;
          g.stroke();
          // little hanging beads at the tip
          blob(g, P, s[2], s[3] + 6, 7, 9, i % 3 === 0 ? G.cyan : s[4]);
        }
        // leaf tufts along the cascade
        for (var k = 0; k < 9; k++) {
          var lx = 58 + k * 16;
          leaf(g, P, lx, 54 + (k % 3) * 12, lx - 16, 96 + (k % 4) * 18, 9, k % 2 ? G.mid : G.light, 3.4);
          leaf(g, P, lx + 6, 58 + (k % 3) * 10, lx + 22, 100 + (k % 3) * 16, 9, k % 2 ? G.dark : G.mid, 3.4);
        }
      });

      // ---- copperFan: autumn grove copper/amber ribbed fan ----
      cell(0, 2, function (g, P) {
        var cx = 128, by = 246;
        g.beginPath();
        g.moveTo(cx - 10, by);
        g.quadraticCurveTo(cx - 7, by - 34, cx - 18, by - 60);
        g.lineTo(cx + 18, by - 60);
        g.quadraticCurveTo(cx + 7, by - 34, cx + 10, by);
        g.closePath();
        g.fillStyle = P(G.rust);
        g.fill();
        g.strokeStyle = P(INK);
        g.lineWidth = 5;
        g.stroke();
        var blades = [
          [-86, -112, 22, G.rust, G.copper, G.amber],
          [-56, -164, 25, G.rust, G.copper, G.amber],
          [-22, -196, 26, G.copper, G.amber, G.cream],
          [14, -198, 26, G.copper, G.amber, G.pale],
          [50, -170, 25, G.rust, G.copper, G.amber],
          [84, -118, 22, G.rust, G.copper, G.ochre],
        ];
        for (var i = 0; i < blades.length; i++) {
          var b = blades[i];
          ribLeaf(g, P, cx, by - 56, cx + b[0], by - 56 + b[1] * 1.05, b[2], b[3], b[4], b[5], 5);
        }
        ribLeaf(g, P, cx, by - 54, cx + 2, by - 244, 21, G.rust, G.amber, G.cream, 5);
        // warm speck spores
        blob(g, P, cx - 46, by - 202, 5, 5, G.cream);
        blob(g, P, cx + 34, by - 216, 4, 4, G.coral);
      });

      // ---- grass: fine blade tuft ----
      cell(1, 2, function (g, P) {
        var cx = 128, cy = 250;
        for (var i = 0; i < 15; i++) {
          var a = -Math.PI / 2 + (i - 7) * 0.155 + 0.06 * Math.sin(i * 2.3);
          var len = 150 + 74 * Math.cos((i - 7) * 0.32) + 18 * Math.sin(i * 1.7);
          var tx = cx + Math.cos(a) * len * 1.15;
          var ty = cy + Math.sin(a) * len;
          var cols = [G.deep, G.dark, G.mid, G.light, G.pale];
          leaf(g, P, cx + (i - 7) * 2.6, cy, tx, ty, 11, cols[i % cols.length], 4);
        }
      });

      // ---- lilyPad: floating pad cluster with a teal lantern bud ----
      cell(2, 2, function (g, P) {
        // pads drawn as wide ellipses with a wedge notch
        function pad(x, y, rx, ry, fill, notchAng) {
          g.beginPath();
          g.ellipse(x, y, rx, ry, -0.12, notchAng + 0.2, Math.PI * 2 + notchAng - 0.2);
          g.lineTo(x, y);
          g.closePath();
          g.fillStyle = P(fill);
          g.fill();
          g.strokeStyle = P(INK);
          g.lineWidth = 5.5;
          g.stroke();
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + rx * 0.9, y - ry * 0.1);
          g.strokeStyle = P(G.dark);
          g.lineWidth = 3;
          g.stroke();
        }
        pad(104, 156, 82, 58, G.mid, 0.5);
        pad(166, 108, 66, 46, G.light, 2.6);
        pad(150, 198, 54, 36, G.dark, 4.4);
        // rim highlight arcs
        g.beginPath();
        g.ellipse(104, 156, 68, 46, -0.12, 3.4, 5.4);
        g.strokeStyle = P(G.pale);
        g.lineWidth = 6;
        g.stroke();
        // teal lantern bud rising from the back pad
        stroke(g, P, INK, 8, [166, 112, 170, 84, 178, 72, 178, 58]);
        g.beginPath();
        g.moveTo(170, 62);
        g.quadraticCurveTo(150, 46, 178, 18);
        g.quadraticCurveTo(206, 46, 186, 62);
        g.closePath();
        g.fillStyle = P(G.teal);
        g.fill();
        g.strokeStyle = P(INK);
        g.lineWidth = 5.5;
        g.stroke();
        blob(g, P, 178, 46, 9, 13, G.cyan);
        blob(g, P, 104, 136, 8, 8, G.paleRose);
      });

      // ---- lichen: pale dry rosette/lichen tuft ----
      cell(3, 2, function (g, P) {
        var cx = 128, cy = 240;
        // crusty base
        blob(g, P, 128, 214, 84, 34, G.stone);
        blob(g, P, 98, 208, 52, 24, G.lilac);
        blob(g, P, 162, 216, 54, 24, G.paleRose);
        var defs = [-100, -72, -44, -18, 8, 34, 62, 90];
        for (var i = 0; i < defs.length; i++) {
          var a = -Math.PI / 2 + (defs[i] * Math.PI) / 180;
          var len = 164 + 26 * Math.cos((i - 3.5) * 0.5);
          var cols = [[G.lilac, G.paleRose, G.cream], [G.stone, G.lilac, G.paleRose], [G.paleRose, G.cream, "#ffffff"]];
          var c3 = cols[i % 3];
          ribLeaf(g, P, cx + Math.cos(a) * 8, cy + 6, cx + Math.cos(a) * len * 0.92, cy + Math.sin(a) * len, 13, c3[0], c3[1], c3[2], 4.5);
        }
        // tiny crystal glints
        blob(g, P, 76, 170, 5, 5, G.cyan);
        blob(g, P, 184, 150, 5, 5, G.cyan);
        blob(g, P, 130, 96, 4, 4, "#ffffff");
      });

      // ---- vine: hanging vine curtain with coral lantern buds ----
      cell(0, 3, function (g, P) {
        var vines = [
          { x: 58, sway: -14, len: 236 }, { x: 92, sway: 18, len: 196 },
          { x: 128, sway: -10, len: 240 }, { x: 164, sway: 16, len: 186 },
          { x: 200, sway: -12, len: 222 },
        ];
        for (var i = 0; i < vines.length; i++) {
          var v = vines[i];
          stroke(g, P, INK, 8, [v.x, 8, v.x + v.sway * 0.4, 70, v.x - v.sway * 0.5, v.len * 0.6, v.x + v.sway, v.len]);
          stroke(g, P, i % 2 ? G.mid : G.dark, 3.6, [v.x, 8, v.x + v.sway * 0.4, 70, v.x - v.sway * 0.5, v.len * 0.6, v.x + v.sway, v.len]);
          for (var k = 0; k < 6; k++) {
            var t = 0.14 + k * 0.15;
            var py = 8 + v.len * t;
            var px = v.x + Math.sin(t * 5 + i) * 8;
            var side = (k + i) % 2 ? 1 : -1;
            leaf(g, P, px, py, px + side * 34, py + 22, 10, k % 2 ? G.mid : G.light, 3.6);
            leaf(g, P, px, py + 6, px - side * 30, py + 28, 10, k % 2 ? G.dark : G.mid, 3.6);
          }
        }
        // glowing lantern buds
        var buds = [[92, 210], [128, 226], [200, 178], [164, 160]];
        for (var b = 0; b < buds.length; b++) {
          blob(g, P, buds[b][0], buds[b][1], 11, 15, b % 2 ? G.coral : G.cyan);
          blob(g, P, buds[b][0] - 2, buds[b][1] - 4, 4, 6, G.cream);
        }
      });

      // ---- blossom: sprig with cream/coral bell blossoms ----
      cell(1, 3, function (g, P) {
        stroke(g, P, INK, 8, [128, 248, 118, 190, 140, 128, 132, 40]);
        stroke(g, P, G.dark, 3.6, [128, 248, 118, 190, 140, 128, 132, 40]);
        var leaves = [
          [124, 206, 62, 162, G.mid, G.light, G.pale], [126, 190, 198, 156, G.dark, G.mid, G.light],
          [134, 142, 72, 96, G.dark, G.mid, G.light], [136, 130, 200, 88, G.mid, G.light, G.pale],
          [134, 84, 86, 44, G.dark, G.mid, G.light], [134, 76, 182, 40, G.mid, G.light, G.pale],
        ];
        for (var i = 0; i < leaves.length; i++) {
          var l = leaves[i];
          ribLeaf(g, P, l[0], l[1], l[2], l[3], 16, l[4], l[5], l[6], 4.5);
        }
        // bell blossoms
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
          g.fillStyle = P(b % 2 ? G.coral : G.cream);
          g.fill();
          g.strokeStyle = P(INK);
          g.lineWidth = 5;
          g.stroke();
          blob(g, P, x - 3 * s, y - 2 * s, 6 * s, 9 * s, b % 2 ? G.cream : G.light);
        }
      });

      // ---- kelp: broad wavy ribbon blades ----
      cell(2, 3, function (g, P) {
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
          g.fillStyle = P(b.c2);
          g.fill();
          // lit right half
          g.beginPath();
          for (var a2 = 0; a2 < ptsR.length; a2++) {
            if (a2 === 0) g.moveTo(b.x, 250 - (a2 / 10) * (250 - b.top));
            g.lineTo(ptsR[a2][0], ptsR[a2][1]);
          }
          g.lineTo(b.x + Math.sin(5.2 + b.ph) * 22, b.top);
          g.lineTo(b.x, 250);
          g.closePath();
          g.fillStyle = P(b.c3);
          g.globalAlpha = 0.5;
          g.fill();
          g.globalAlpha = 1;
          g.strokeStyle = P(INK);
          g.lineWidth = 5;
          g.stroke();
        }
      });

      // ---- frondPale: pale sunlit frond for wetland / highlights ----
      cell(3, 3, function (g, P) {
        var x0 = 120, y0 = 248, x1 = 138, y1 = 18;
        var spine = [x0, y0, x0 + 28, y0 - 86, x1 + 34, y1 + 86, x1, y1];
        var n = 8;
        for (var i = 0; i < n; i++) {
          var t = 0.12 + (i / (n - 1)) * 0.8;
          var mt = 1 - t;
          var px = mt * mt * mt * x0 + 3 * mt * mt * t * (x0 + 28) + 3 * mt * t * t * (x1 + 34) + t * t * t * x1;
          var py = mt * mt * mt * y0 + 3 * mt * mt * t * (y0 - 86) + 3 * mt * t * t * (y1 + 86) + t * t * t * y1;
          var len = 78 * Math.sin(Math.PI * (0.18 + t * 0.78));
          ribLeaf(g, P, px, py, px - Math.cos(0.36 + t * 0.3) * len, py - Math.sin(0.36 + t * 0.3) * len * 0.72, 15,
            G.dark, G.mid, G.light, 4);
          ribLeaf(g, P, px, py, px + Math.cos(0.4 + t * 0.3) * len, py - Math.sin(0.4 + t * 0.3) * len * 0.72, 15,
            G.deep, G.dark, G.mid, 4);
        }
        stroke(g, P, INK, 8, spine);
        stroke(g, P, G.pale, 3.5, spine);
      });

      // Composite: colour from ctx, alpha from mctx red channel.
      var colData = ctx.getImageData(0, 0, SIZE, SIZE).data;
      var mskData = mctx.getImageData(0, 0, SIZE, SIZE).data;
      var out = new Uint8Array(SIZE * SIZE * 4);
      // Row-flip into OpenGL order (v=0 at the bottom) instead of relying on
      // UNPACK_FLIP_Y_WEBGL, which is unreliable for typed-array textures.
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
        // yaw rotation around Y
        var wx = lx * cy + lz * sy;
        var wz = -lx * sy + lz * cy;
        pos.push(ox + wx, oy + ly, oz + wz);
        var u = flip ? (s === 0 ? r.u1 : r.u0) : (s === 0 ? r.u0 : r.u1);
        var v = r.v0 + (r.v1 - r.v0) * t;
        uv.push(u, v);
        var shade = shadeBase + (shadeTip - shadeBase) * t;
        // subtle side shading: edges slightly deeper than the hidden centre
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
