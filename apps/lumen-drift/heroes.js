/**
 * heroes.js - Lumen Drift hero flora family (LD-032, procedural v2).
 *
 * One shape language at three scales, registered through the same species
 * registry flora.js uses:
 *
 *   parasolTree   hero    ~7-11 units tall, ink-warm rim, 4 glow anchors
 *   parasolSapling mid    ~2-4 units, one canopy, 1 glow anchor
 *   lumenTuft     ambient ~0.4-0.8 units, no glow
 *
 * The family is a "painted parasol": an S-curve stem, a scalloped umbrella
 * canopy with an underside painted in warm shadow, visible rib lines, and
 * hanging lantern bells. See docs/art-direction.md for the rules this follows.
 *
 * Public API
 * ----------
 *   import { createHeroes } from "./heroes.js";
 *   const heroes = createHeroes(THREE, { mergeGeoms, paintGeometry });
 *   // heroes.species  registry entries (same shape as flora.js species)
 *   // heroes.batches  { parasolTree: {...}, ... } (same shape as flora batches)
 *
 * Ecosystem merges both into the flora registry; placement, instancing,
 * region tinting and halo anchors then work exactly like every other plant.
 *
 * Budget: 3 instanced batches (+3 draw calls), geometry is built once.
 *   parasolTree    ~1.15k tris x capacity 8
 *   parasolSapling ~260 tris x capacity 10
 *   lumenTuft      ~32 tris x capacity 30
 */
export function createHeroes(THREE, deps) {
  "use strict";

  var d = deps || {};
  var paint = typeof d.paintGeometry === "function" ? d.paintGeometry : function (g) { return g; };
  var merge = typeof d.mergeGeoms === "function" ? d.mergeGeoms : function (list) { return list[0]; };

  var TAU = Math.PI * 2;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  // ---------- Gouache palette (3 value bands, warm shadow, cream light) ----------
  var CANOPY_DEEP = new THREE.Color(0x53623f);
  var CANOPY_MID = new THREE.Color(0x8b9c5c);
  var CANOPY_LIGHT = new THREE.Color(0xd8d49a);
  var CANOPY_RIM = new THREE.Color(0xf2e6bc);
  var UNDER_DARK = new THREE.Color(0x6e5a4c);
  var UNDER_WARM = new THREE.Color(0xa8866c);

  var BARK_DARK = new THREE.Color(0x4c3829);
  var BARK_MID = new THREE.Color(0x9a7050);
  var BARK_LIGHT = new THREE.Color(0xd8b586);

  var BELL_DEEP = new THREE.Color(0xd98d72);
  var BELL_LIGHT = new THREE.Color(0xffe2a8);
  var BULB_LOW = new THREE.Color(0xc8a292);
  var BULB_HIGH = new THREE.Color(0xfff6dc);

  var TUFT_DARK = new THREE.Color(0x5c7444);
  var TUFT_MID = new THREE.Color(0xa2b46c);
  var TUFT_TIP = new THREE.Color(0xe8e0a4);

  var _c = new THREE.Color();

  // Small deterministic wobble so repeated geometry never looks stamped.
  function wobble(seed, x) {
    return Math.sin(seed * 12.9898 + x * 78.233) * 0.5 + 0.5;
  }

  // ---------- Canvas: a parasol canopy with painted top and underside ----------
  // Rings run centre -> rim on top, rim -> centre underneath, so the silhouette
  // has a real scalloped edge and the underside reads as warm shadow.
  function parasolGeometry(spec) {
    var seg = spec.segments || 12;
    var rings = spec.rings || 5;
    var R = spec.radius;
    var H = spec.height;
    var droop = spec.droop === undefined ? R * 0.34 : spec.droop;
    var lobes = spec.lobes || 5;
    var notch = spec.notch === undefined ? 0.14 : spec.notch;
    var thickness = spec.thickness === undefined ? 0.09 : spec.thickness;
    var tilt = spec.tilt === undefined ? 0.16 : spec.tilt;
    var seed = spec.seed || 0;

    var pos = [];
    var col = [];
    var idx = [];
    var c = new THREE.Color();

    function ringPoint(t, a) {
      // Scalloped rim plus a one-sided lean: the umbrella is never symmetric.
      var lob = 1 + notch * Math.cos(lobes * a + seed) * t * t;
      var rad = R * t * lob;
      var y = H * (1 - t * t) - droop * t * t * t + tilt * Math.cos(a + seed * 1.7) * t * t;
      return { x: Math.cos(a) * rad, y: y, z: Math.sin(a) * rad, t: t, a: a };
    }

    var r, s;
    for (r = 0; r < rings; r++) {
      var t = r / (rings - 1);
      for (s = 0; s <= seg; s++) {
        var a = (s / seg) * TAU;
        var p = ringPoint(t, a);
        pos.push(p.x, p.y, p.z);
        // Three painted bands: deep centre, sage body, cream sunlit rim.
        c.copy(CANOPY_DEEP).lerp(CANOPY_MID, 0.2 + t * 0.8);
        c.lerp(CANOPY_RIM, Math.pow(t, 4) * 0.9);
        c.lerp(CANOPY_LIGHT, (1 - t) * 0.22);
        c.offsetHSL(0.006 * Math.sin(a * 3 + seed), 0.02, 0.026 * Math.sin(a * 5 + t * 6 + seed));
        col.push(c.r, c.g, c.b);
      }
    }
    for (r = 0; r < rings - 1; r++) {
      for (s = 0; s < seg; s++) {
        var q0 = r * (seg + 1) + s;
        var q1 = q0 + 1;
        var q2 = q0 + seg + 1;
        var q3 = q2 + 1;
        idx.push(q0, q1, q2, q1, q3, q2);
      }
    }

    var topCount = rings * (seg + 1);
    for (r = 0; r < rings; r++) {
      var tu = 1 - r / (rings - 1);
      for (s = 0; s <= seg; s++) {
        var au = (s / seg) * TAU;
        var pu = ringPoint(tu, au);
        // Rolled lip at the rim, then a warm shadow shell that thins inward.
        var under = 0.07 + thickness * Math.pow(tu, 1.6);
        pos.push(pu.x * (1 - 0.02 * tu), pu.y - under, pu.z * (1 - 0.02 * tu));
        c.copy(UNDER_WARM).lerp(UNDER_DARK, 0.25 + tu * 0.6);
        c.offsetHSL(0.004 * Math.sin(au * 4 + seed), 0.01, 0.02 * Math.sin(au * 3 + tu * 5));
        col.push(c.r, c.g, c.b);
      }
    }
    // Seal the rim so the eye can never slip between top and underside.
    var topRim = (rings - 1) * (seg + 1);
    for (s = 0; s < seg; s++) {
      var ra0 = topRim + s;
      var ra1 = ra0 + 1;
      var rb0 = topCount + s;
      var rb1 = rb0 + 1;
      idx.push(ra0, rb0, ra1, ra1, rb0, rb1);
    }
    for (r = 0; r < rings - 1; r++) {
      for (s = 0; s < seg; s++) {
        var u0 = topCount + r * (seg + 1) + s;
        var u1 = u0 + 1;
        var u2 = u0 + seg + 1;
        var u3 = u2 + 1;
        idx.push(u0, u2, u1, u1, u2, u3);
      }
    }

    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // Painted rib line under a canopy: a tapered ribbon from near the centre to
  // the rim, following the canopy's own surface so it never pokes through.
  function ribGeometry(spec) {
    var pos = [];
    var col = [];
    var idx = [];
    var rows = spec.rows || 4;
    var cx = spec.cx;
    var cz = spec.cz;
    var dx = spec.rimX - cx;
    var dz = spec.rimZ - cz;
    var len = Math.sqrt(dx * dx + dz * dz) || 1;
    var px = -dz / len;
    var pz = dx / len;
    var r, k;
    var t0 = spec.t0 || 0;
    for (r = 0; r < rows; r++) {
      var t = t0 + (1 - t0) * (r / (rows - 1));
      var x = cx + dx * t;
      var z = cz + dz * t;
      var y = spec.yAt(t) - 0.035;
      var w = spec.width * (1 - t * 0.7);
      for (k = 0; k < 2; k++) {
        var sgn = k === 0 ? -1 : 1;
        pos.push(x + px * w * sgn, y, z + pz * w * sgn);
        _c.copy(UNDER_WARM).lerp(UNDER_DARK, 0.35 + t * 0.45).lerp(CANOPY_MID, t * 0.2);
        _c.offsetHSL(0, 0.01, 0.02 * wobble(spec.seed, t));
        col.push(_c.r, _c.g, _c.b);
      }
    }
    for (r = 0; r < rows - 1; r++) {
      var a = r * 2;
      var b = a + 2;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // A tapered blade leaf: rows along a leaning spine, 3 vertices across so the
  // middle ridge catches light like a brush stroke.
  function bladeGeometry(spec) {
    var rows = spec.rows || 4;
    var across = 3;
    var pos = [];
    var col = [];
    var idx = [];
    var leanX = spec.leanX || 0;
    var leanZ = spec.leanZ || 0;
    var len = Math.sqrt(leanX * leanX + leanZ * leanZ) || 1;
    var perpX = -leanZ / len;
    var perpZ = leanX / len;
    var r, k;
    for (r = 0; r < rows; r++) {
      var t = r / (rows - 1);
      var bend = t * t;
      var cx = (spec.baseX || 0) + leanX * bend;
      var cz = (spec.baseZ || 0) + leanZ * bend;
      var w = spec.width * (1 - t * 0.85) + 0.012;
      var y = (spec.baseY || 0) + spec.height * t;
      for (k = 0; k < across; k++) {
        var v = k / (across - 1) - 0.5;
        pos.push(
          cx + perpX * w * v,
          y + (1 - Math.abs(v * 2)) * 0.05 * Math.sin(t * Math.PI),
          cz + perpZ * w * v
        );
        _c.copy(spec.dark).lerp(spec.mid, 0.3 + t * 0.55).lerp(spec.tip, t * t * 0.7);
        if (k !== 1) _c.multiplyScalar(0.86);
        col.push(_c.r, _c.g, _c.b);
      }
    }
    for (r = 0; r < rows - 1; r++) {
      for (k = 0; k < across - 1; k++) {
        var q = r * across + k;
        var e = q + across;
        idx.push(q, q + 1, e, q + 1, e + 1, e);
      }
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  function bulbGeometry(radius, height, segments) {
    var profile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(radius * 0.7, height * 0.22),
      new THREE.Vector2(radius, height * 0.55),
      new THREE.Vector2(radius * 0.5, height * 0.86),
      new THREE.Vector2(0.0, height),
    ];
    var g = new THREE.LatheGeometry(profile, segments || 6);
    paint(g, function (x, y, z, c) {
      var t = clamp(y / height, 0, 1);
      c.copy(BULB_LOW).lerp(BULB_HIGH, t * 0.95);
      c.multiplyScalar(0.9 + 0.1 * Math.sin(Math.atan2(z, x) * 5.0));
    });
    return g;
  }

  function barkPaint(g, height) {
    paint(g, function (x, y, z, c) {
      var t = clamp(y / height, 0, 1);
      c.copy(BARK_DARK).lerp(BARK_MID, 0.15 + t * 0.7).lerp(BARK_LIGHT, t * t * 0.55);
      c.multiplyScalar(0.9 + 0.1 * Math.sin(y * 3.1 + x * 4.2));
    });
    return g;
  }

  // ---------- Hero: parasol lantern tree ----------
  function buildParasolTree() {
    var geos = [];
    var anchors = [];

    var trunkPts = [
      new THREE.Vector3(0.0, -0.2, 0.0),
      new THREE.Vector3(0.22, 1.0, 0.06),
      new THREE.Vector3(-0.12, 2.2, 0.02),
      new THREE.Vector3(0.26, 3.4, 0.1),
      new THREE.Vector3(0.02, 4.6, 0.0),
      new THREE.Vector3(0.3, 5.6, 0.06),
    ];
    var trunk = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(trunkPts), 10, 0.32, 6, false);
    geos.push(barkPaint(trunk, 5.8));

    // Knee roots: short splayed buttresses give the base a planted silhouette.
    var knees = [
      [new THREE.Vector3(0.05, 0.35, 0.1), new THREE.Vector3(0.6, 0.08, 0.32), new THREE.Vector3(1.05, -0.12, 0.42)],
      [new THREE.Vector3(-0.05, 0.3, -0.08), new THREE.Vector3(-0.52, 0.05, -0.3), new THREE.Vector3(-0.9, -0.15, -0.32)],
    ];
    for (var kn = 0; kn < knees.length; kn++) {
      var kt = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(knees[kn]), 4, 0.11, 4, false);
      geos.push(barkPaint(kt, 0.6));
    }

    // Three canopy tiers: wide low umbrella, two smaller ones stacked above.
    // Different lobe counts and rotations keep the stack from reading as a
    // symmetrical pagoda.
    var tiers = [
      { y: 5.35, R: 3.55, H: 1.32, lobes: 5, seed: 0.6, seg: 16, rings: 5, rot: 0.4 },
      { y: 6.72, R: 1.95, H: 0.92, lobes: 6, seed: 2.3, seg: 13, rings: 4, rot: 2.0 },
      { y: 7.75, R: 1.05, H: 0.66, lobes: 4, seed: 4.1, seg: 10, rings: 4, rot: 4.4 },
    ];
    for (var ti = 0; ti < tiers.length; ti++) {
      var T = tiers[ti];
      var canopy = parasolGeometry({
        radius: T.R, height: T.H, segments: T.seg, rings: T.rings,
        lobes: T.lobes, seed: T.seed, notch: 0.13, droop: T.R * 0.2, tilt: 0.14,
      });
      canopy.rotateY(T.rot);
      canopy.translate(0.18 * Math.sin(T.seed), T.y, 0.1 * Math.cos(T.seed));
      geos.push(canopy);

      // Ribs read the umbrella from below. Each rib ends exactly on the
      // scalloped rim (same phase as the painted surface), never past it.
      var ribs = Math.min(6, T.lobes + 1);
      for (var ri = 0; ri < ribs; ri++) {
        var ra = (ri / ribs) * TAU + T.seed + T.rot;
        var rimR = T.R * (1 + 0.13 * Math.cos(T.lobes * (ra - T.rot) + T.seed));
        var rib = ribGeometry({
          cx: 0.18 * Math.sin(T.seed),
          cz: 0.1 * Math.cos(T.seed),
          rimX: Math.cos(ra) * rimR,
          rimZ: Math.sin(ra) * rimR,
          t0: 0.12,
          width: 0.032 * (1 + ti * 0.1),
          seed: T.seed + ri,
          yAt: function (t) {
            return T.y + T.H * (1 - t * t) - T.R * 0.2 * t * t * t
              + 0.14 * Math.cos(ra + T.seed * 1.7) * t * t;
          },
        });
        geos.push(rib);
      }
    }

    // Hanging lantern bells under the widest tier: strand + bell + tip.
    var bellAngles = [0.5, 2.1, 3.6, 5.2];
    for (var bi = 0; bi < bellAngles.length; bi++) {
      var ba = bellAngles[bi];
      var br = 2.75;
      var bx = Math.cos(ba) * br;
      var bz = Math.sin(ba) * br;
      var drop = 1.0 + 0.45 * wobble(bi, 1.3);
      var topY = 4.6 - 0.22 * Math.sin(bi * 1.7);
      var strand = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
        new THREE.Vector3(bx * 0.66, topY + 0.15, bz * 0.66),
        new THREE.Vector3(bx * 0.95, topY - drop * 0.55, bz * 0.95),
        new THREE.Vector3(bx, topY - drop, bz),
      ]), 4, 0.02, 3, false);
      paint(strand, function (x, y, z, c) {
        c.copy(BARK_MID).lerp(BELL_DEEP, clamp((4.6 - y) / 1.6, 0, 1) * 0.7);
      });
      geos.push(strand);

      var bell = new THREE.ConeGeometry(0.14, 0.34, 5);
      bell.rotateX(Math.PI);
      paint(bell, function (x, y, z, c) {
        // Local y: +0.17 at the bell mouth, -0.17 at the tip.
        c.copy(BELL_DEEP).lerp(BELL_LIGHT, clamp(0.5 - y / 0.34, 0, 1));
      });
      bell.translate(bx, topY - drop - 0.12, bz);
      geos.push(bell);
      anchors.push(new THREE.Vector3(bx, topY - drop - 0.3, bz));
    }

    // Crown lantern: the tallest point, always a halo.
    var crownStem = new THREE.CylinderGeometry(0.03, 0.05, 0.5, 4);
    crownStem.translate(0.05, 8.75, 0.02);
    paint(crownStem, function (x, y, z, c) { c.copy(BARK_MID).lerp(CANOPY_MID, 0.3); });
    geos.push(crownStem);
    var crown = bulbGeometry(0.16, 0.34, 7);
    crown.translate(0.05, 8.72, 0.02);
    geos.push(crown);
    anchors.push(new THREE.Vector3(0.05, 9.1, 0.02));

    // Two painted fronds on the trunk: silhouette break between the tiers.
    for (var fi = 0; fi < 2; fi++) {
      geos.push(bladeGeometry({
        baseX: 0.05 + fi * 0.1, baseZ: 0.05 - fi * 0.12, baseY: 2.1 + fi * 0.8,
        height: 1.15 + fi * 0.3, width: 0.34,
        leanX: fi === 0 ? -0.65 : 0.7, leanZ: 0.2,
        rows: 4,
        dark: CANOPY_DEEP, mid: CANOPY_MID, tip: CANOPY_LIGHT,
      }));
    }

    return { geo: merge(geos), anchors: anchors };
  }

  // ---------- Mid: parasol sapling ----------
  function buildParasolSapling() {
    var geos = [];
    var stem = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.05, 0),
      new THREE.Vector3(0.1, 0.7, 0.05),
      new THREE.Vector3(-0.05, 1.35, 0.02),
      new THREE.Vector3(0.12, 1.9, 0.04),
    ]), 6, 0.09, 5, false);
    geos.push(barkPaint(stem, 2.0));

    var canopy = parasolGeometry({
      radius: 1.15, height: 0.62, segments: 10, rings: 4,
      lobes: 5, seed: 1.7, notch: 0.12, droop: 0.3,
    });
    canopy.translate(0.08, 1.75, 0.02);
    geos.push(canopy);

    for (var ri = 0; ri < 4; ri++) {
      var ra = (ri / 4) * TAU + 1.7;
      geos.push(ribGeometry({
        cx: 0.08,
        cz: 0.02,
        rimX: Math.cos(ra) * 1.15 * (1 + 0.14 * Math.cos(5 * ra + 1.7)),
        rimZ: Math.sin(ra) * 1.15 * (1 + 0.14 * Math.cos(5 * ra + 1.7)),
        t0: 0.1,
        width: 0.024,
        seed: 1.7 + ri,
        yAt: function (t) {
          return 1.75 + 0.62 * (1 - t * t) - 0.3 * t * t * t
            + 0.16 * Math.cos(ra + 1.7 * 1.7) * t * t;
        },
      }));
    }

    var bell = new THREE.ConeGeometry(0.07, 0.18, 5);
    bell.rotateX(Math.PI);
    bell.translate(0.55, 1.18, 0.35);
    paint(bell, function (x, y, z, c) { c.copy(BELL_DEEP).lerp(BELL_LIGHT, 0.55); });
    geos.push(bell);

    var strand = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.42, 1.55, 0.28),
      new THREE.Vector3(0.5, 1.4, 0.31),
      new THREE.Vector3(0.55, 1.3, 0.35),
    ]), 3, 0.012, 3, false);
    paint(strand, function (x, y, z, c) { c.copy(BARK_MID); });
    geos.push(strand);

    return { geo: merge(geos), anchors: [new THREE.Vector3(0.55, 1.06, 0.35)] };
  }

  // ---------- Ambient: lumen tuft ----------
  function buildLumenTuft() {
    var geos = [];
    var specs = [
      { ang: 0.3, h: 0.52, lean: 0.28 },
      { ang: 1.7, h: 0.38, lean: 0.34 },
      { ang: 3.1, h: 0.46, lean: 0.25 },
      { ang: 4.6, h: 0.3, lean: 0.3 },
    ];
    for (var i = 0; i < specs.length; i++) {
      var s = specs[i];
      geos.push(bladeGeometry({
        baseX: 0, baseZ: 0,
        height: s.h, width: 0.09,
        leanX: Math.cos(s.ang) * s.lean, leanZ: Math.sin(s.ang) * s.lean,
        rows: 3,
        dark: TUFT_DARK, mid: TUFT_MID, tip: TUFT_TIP,
      }));
    }
    return { geo: merge(geos), anchors: [] };
  }

  // ---------- Registry ----------
  var species = [];
  var batches = {};

  function addSpecies(spec, batchName, builder, batchOpts) {
    var built = builder();
    batches[batchName] = {
      name: batchName,
      geometry: built.geo,
      anchors: built.anchors || [],
      material: batchOpts.material || "foliage",
      sway: !!batchOpts.sway,
      capacity: batchOpts.capacity || 8,
      species: [spec.name],
    };
    spec.batch = batchName;
    species.push(spec);
  }

  addSpecies({
    name: "parasolTree",
    kind: "ground",
    biomeWeights: { glade: 1.0, river: 0.7, ridge: 0.45 },
    regionWeights: { moss: 1.2, crystal: 0.55, autumn: 1.3, wetland: 0.9 },
    scale: [0.85, 1.25],
    spacing: 2.8,
    chance: 0.9,
    count: 1,
    attempts: 8,
    salt: 301,
    sink: 0.18,
    rule: { riverMargin: 1.6, maxSlope: 0.62, maxHeight: 12.0 },
    sway: true,
    glow: { roles: [0, 1, 0, 1], sizes: [1.3, 1.0, 1.1, 1.6] },
  }, "parasolTree", buildParasolTree, { material: "foliage", sway: true, capacity: 8 });

  addSpecies({
    name: "parasolSapling",
    kind: "ground",
    biomeWeights: { glade: 1.0, river: 0.55, ridge: 0.3 },
    regionWeights: { moss: 1.1, crystal: 0.6, autumn: 1.2, wetland: 1.1 },
    scale: [0.7, 1.1],
    spacing: 1.5,
    chance: 0.2,
    count: 2,
    attempts: 6,
    salt: 302,
    sink: 0.08,
    rule: { riverMargin: 1.2, maxSlope: 0.7, maxHeight: 10.0 },
    sway: true,
    glow: { roles: [1], sizes: [0.9] },
  }, "parasolSapling", buildParasolSapling, { material: "foliage", sway: true, capacity: 10 });

  addSpecies({
    name: "lumenTuft",
    kind: "ground",
    biomeWeights: { glade: 1.0, river: 0.8, ridge: 0.6 },
    regionWeights: { moss: 1.3, crystal: 0.7, autumn: 1.0, wetland: 1.2 },
    scale: [0.8, 1.4],
    spacing: 0.45,
    chance: 0.15,
    count: 3,
    attempts: 5,
    salt: 303,
    sink: 0.04,
    rule: { riverMargin: 0.8, maxSlope: 0.9, maxHeight: 14.0 },
    sway: false,
  }, "lumenTuft", buildLumenTuft, { material: "foliage", capacity: 30 });

  return { species: species, batches: batches };
}
