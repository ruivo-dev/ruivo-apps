/**
 * heroes.js - Lumen Drift hero flora family (judge overhaul, painted v3).
 *
 * One shape language at three scales, registered through the same species
 * registry flora.js uses:
 *
 *   parasolTree   hero    ~8-11 units tall, ink-warm rim, 4 glow anchors
 *   parasolSapling mid    ~2-4 units, one canopy, 1 glow anchor
 *   lumenTuft     ambient ~0.4-0.8 units, no glow
 *
 * The family is a "painted parasol": an S-curve trunk with buttress roots, a
 * thick scalloped canopy shell with drooping lobes and a warm painted
 * underside, raised ribs, hanging lantern bells and painted alpha-card fronds
 * layered around the spine. See docs/art-direction.md for the rules this
 * follows.
 *
 * Public API
 * ----------
 *   import { createHeroes } from "./heroes.js";
 *   const heroes = createHeroes(THREE, { mergeGeoms, paintGeometry, cards });
 *   // heroes.species  registry entries (same shape as flora.js species)
 *   // heroes.batches  { parasolTree: {...}, ... } (same shape as flora batches)
 *
 * `cards` is the painted-cards atlas helper (optional; headless builds still
 * produce identical geometry with a fallback texture).
 */
export function createHeroes(THREE, deps) {
  "use strict";

  var d = deps || {};
  var paint = typeof d.paintGeometry === "function" ? d.paintGeometry : function (g) { return g; };
  var merge = typeof d.mergeGeoms === "function" ? d.mergeGeoms : function (list) { return list[0]; };
  var cards = d.cards || null;

  var TAU = Math.PI * 2;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function smoothstep(a, b, x) {
    var t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }

  // ---------- Gouache palette (deep natural base, warm rim, teal-umber shade) ----------
  var CANOPY_DEEP = new THREE.Color(0x214434);
  var CANOPY_MID = new THREE.Color(0x437347);
  var CANOPY_LIGHT = new THREE.Color(0x7c9e54);
  var CANOPY_RIM = new THREE.Color(0xc9c27c);
  var CANOPY_OCHRE = new THREE.Color(0xb08443);
  var UNDER_DARK = new THREE.Color(0x382f2c);
  var UNDER_WARM = new THREE.Color(0x7c5b45);
  var UNDER_GLOW = new THREE.Color(0x9b6a4c);

  var BARK_DARK = new THREE.Color(0x33271f);
  var BARK_MID = new THREE.Color(0x6f4f38);
  var BARK_LIGHT = new THREE.Color(0xb98d62);

  var BELL_DEEP = new THREE.Color(0xc2674f);
  var BELL_LIGHT = new THREE.Color(0xf6c98a);
  var BULB_LOW = new THREE.Color(0xb57a62);
  var BULB_HIGH = new THREE.Color(0xffe9bf);

  var TUFT_DARK = new THREE.Color(0x3d5a3a);
  var TUFT_MID = new THREE.Color(0x7e9a54);
  var TUFT_TIP = new THREE.Color(0xd6cf90);

  var _c = new THREE.Color();

  // Small deterministic wobble so repeated geometry never looks stamped.
  function wobble(seed, x) {
    return Math.sin(seed * 12.9898 + x * 78.233) * 0.5 + 0.5;
  }

  // ---------- Tapered swept tube (organic limbs, roots, ribs, braces) ----------
  function sweepGeometry(curve, seg, radial, radiusFn) {
    var frames = curve.computeFrenetFrames(seg, false);
    var pos = [];
    var idx = [];
    var i, j;
    for (i = 0; i <= seg; i++) {
      var t = i / seg;
      var p = curve.getPointAt(t);
      var N = frames.normals[i];
      var B = frames.binormals[i];
      var r = typeof radiusFn === "function" ? radiusFn(t) : radiusFn;
      for (j = 0; j < radial; j++) {
        var a = (j / radial) * TAU;
        var ca = Math.cos(a) * r;
        var sa = Math.sin(a) * r;
        pos.push(p.x + N.x * ca + B.x * sa, p.y + N.y * ca + B.y * sa, p.z + N.z * ca + B.z * sa);
      }
    }
    for (i = 0; i < seg; i++) {
      for (j = 0; j < radial; j++) {
        var a0 = i * radial + j;
        var a1 = i * radial + ((j + 1) % radial);
        var b0 = a0 + radial;
        var b1 = a1 + radial;
        idx.push(a0, a1, b0, a1, b1, b0);
      }
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // ---------- Canvas: a parasol canopy with painted top and underside ----------
  // Rings run centre -> rim on top, rim -> centre underneath, so the silhouette
  // has a real scalloped, drooping edge and the underside reads as warm shadow.
  function parasolGeometry(spec) {
    var seg = spec.segments || 14;
    var rings = spec.rings || 5;
    var R = spec.radius;
    var H = spec.height;
    var droop = spec.droop === undefined ? R * 0.36 : spec.droop;
    var lobes = spec.lobes || 5;
    var notch = spec.notch === undefined ? 0.17 : spec.notch;
    var thickness = spec.thickness === undefined ? 0.13 : spec.thickness;
    var tilt = spec.tilt === undefined ? 0.18 : spec.tilt;
    var seed = spec.seed || 0;

    var pos = [];
    var col = [];
    var idx = [];
    var c = new THREE.Color();

    function ringPoint(t, a) {
      // Scalloped rim plus a one-sided lean: the umbrella is never symmetric.
      var lob = 1 + notch * Math.cos(lobes * a + seed) * t * t;
      var rad = R * t * lob;
      // Lobe tips droop a little further than the notches between them.
      var lobeDroop = 1 + 0.32 * Math.cos(lobes * a + seed + 0.35) * t * t;
      var y = H * (1 - t * t) - droop * t * t * t * lobeDroop + tilt * Math.cos(a + seed * 1.7) * t * t;
      return { x: Math.cos(a) * rad, y: y, z: Math.sin(a) * rad, t: t, a: a };
    }

    var r, s;
    for (r = 0; r < rings; r++) {
      var t = r / (rings - 1);
      for (s = 0; s <= seg; s++) {
        var a = (s / seg) * TAU;
        var p = ringPoint(t, a);
        pos.push(p.x, p.y, p.z);
        // Painted bands: deep crown, saturated sage body, ochre sunlit rim
        // and a cream highlight on the sunward lobe tips.
        c.copy(CANOPY_DEEP).lerp(CANOPY_MID, 0.15 + t * 0.85);
        c.lerp(CANOPY_LIGHT, smoothstep(0.5, 0.95, t) * 0.5);
        c.lerp(CANOPY_OCHRE, Math.pow(t, 3) * 0.26 * (0.5 + 0.5 * Math.cos(lobes * a + seed)));
        c.lerp(CANOPY_RIM, Math.pow(t, 5) * 0.42);
        c.offsetHSL(0.008 * Math.sin(a * 3 + seed), 0.02, 0.03 * Math.sin(a * 5 + t * 6 + seed));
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
        var under = 0.05 + thickness * Math.pow(tu, 1.35);
        pos.push(pu.x * (1 - 0.025 * tu), pu.y - under, pu.z * (1 - 0.025 * tu));
        // Painted underside: warm ochre near the rim (bounce light from the
        // valley), deep teal-umber toward the crown.
        c.copy(UNDER_WARM).lerp(UNDER_GLOW, 0.25 + 0.45 * tu);
        c.lerp(UNDER_DARK, smoothstep(0.2, 0.9, 1 - tu) * 0.72);
        // Dark gill-like rib shadow stripes between the ribs.
        c.multiplyScalar(0.84 + 0.16 * Math.cos(lobes * au + seed));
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

  // Painted rib line under a canopy: a tapered strip from near the centre to
  // the rim, following the canopy's own surface so it never pokes through.
  function ribGeometry(spec) {
    var pos = [];
    var col = [];
    var idx = [];
    var rows = spec.rows || 5;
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
      // Raised ridge: the centre dips lower than the edges so it reads as a
      // rib from below and catches a different value band.
      var y = spec.yAt(t) - 0.05;
      var w = spec.width * (1 - t * 0.72);
      for (k = 0; k < 2; k++) {
        var sgn = k === 0 ? -1 : 1;
        pos.push(x + px * w * sgn, y + (k === 1 ? 0 : -0.035), z + pz * w * sgn);
        _c.copy(UNDER_WARM).lerp(UNDER_DARK, 0.3 + t * 0.4).lerp(CANOPY_MID, t * 0.22);
        _c.offsetHSL(0, 0.01, (k === 0 ? -0.05 : 0.05) + 0.03 * wobble(spec.seed, t));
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
        if (k !== 1) _c.multiplyScalar(0.8);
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
      new THREE.Vector2(radius * 0.45, height * 0.12),
      new THREE.Vector2(radius * 0.95, height * 0.42),
      new THREE.Vector2(radius, height * 0.62),
      new THREE.Vector2(radius * 0.5, height * 0.88),
      new THREE.Vector2(0.0, height),
    ];
    var g = new THREE.LatheGeometry(profile, segments || 7);
    paint(g, function (x, y, z, c) {
      var t = clamp(y / height, 0, 1);
      c.copy(BULB_LOW).lerp(BULB_HIGH, smoothstep(0.15, 0.92, t) * 0.95);
      c.offsetHSL(0, 0, 0.05 * Math.sin(Math.atan2(z, x) * 5.0));
    });
    return g;
  }

  function barkPaint(g, height) {
    paint(g, function (x, y, z, c) {
      var t = clamp((y + 0.4) / (height + 0.4), 0, 1);
      // Dark buttressed foot, warm mid-trunk, lichen-pale upper limb.
      c.copy(BARK_DARK).lerp(BARK_MID, 0.12 + t * 0.78).lerp(BARK_LIGHT, t * t * 0.5);
      c.lerp(CANOPY_DEEP, (1 - t) * 0.28);
      // Bark grooves read as vertical painted stripes.
      c.multiplyScalar(0.88 + 0.14 * Math.sin(y * 2.3 + Math.atan2(z, x) * 5.0));
    });
    return g;
  }

  function addCard(geos, spec) {
    if (cards && typeof cards.add === "function") cards.add(geos, spec);
  }

  // ---------- Hero: parasol lantern tree ----------
  function buildParasolTree() {
    var geos = [];
    var anchors = [];

    // S-curve trunk: wide flared foot, leaning belly, crown rising toward the
    // tallest lantern. Swept rings taper from 0.46 at the root to 0.2.
    var trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.0, -0.5, 0.0),
      new THREE.Vector3(-0.12, 0.5, 0.04),
      new THREE.Vector3(0.26, 1.6, 0.08),
      new THREE.Vector3(-0.16, 2.8, 0.0),
      new THREE.Vector3(0.2, 3.9, 0.07),
      new THREE.Vector3(0.02, 4.8, 0.0),
      new THREE.Vector3(0.22, 5.55, 0.05),
    ]);
    var trunk = sweepGeometry(trunkCurve, 11, 7, function (t) {
      return 0.46 * (1 - t) * (1 - t) * 0.72 + 0.21 + 0.2 * Math.pow(1 - t, 3);
    });
    geos.push(barkPaint(trunk, 6.0));

    // Buttress roots: five splayed, tapering knees that grip the slope.
    var rootAngles = [0.35, 1.55, 2.75, 4.0, 5.25];
    for (var ri = 0; ri < rootAngles.length; ri++) {
      var ra = rootAngles[ri];
      var reach = 1.55 + 0.55 * wobble(ri + 2, 0.7);
      var rootCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(ra) * 0.14, 1.15 + 0.1 * (ri % 2), Math.sin(ra) * 0.14),
        new THREE.Vector3(Math.cos(ra) * 0.62, 0.55, Math.sin(ra) * 0.62),
        new THREE.Vector3(Math.cos(ra + 0.18) * reach * 0.78, 0.08, Math.sin(ra + 0.18) * reach * 0.78),
        new THREE.Vector3(Math.cos(ra + 0.34) * reach, -0.32, Math.sin(ra + 0.34) * reach),
      ]);
      var root = sweepGeometry(rootCurve, 6, 5, function (t) {
        return 0.24 * (1 - t) + 0.045;
      });
      geos.push(barkPaint(root, 0.9));
    }

    // Three canopy tiers: wide low umbrella, two smaller ones stacked above.
    // Different lobe counts and rotations keep the stack from reading as a
    // symmetrical pagoda.
    var tiers = [
      { y: 5.25, R: 3.65, H: 1.42, lobes: 5, seed: 0.6, seg: 18, rings: 5, rot: 0.4, ribs: 6 },
      { y: 6.65, R: 2.2, H: 1.0, lobes: 6, seed: 2.3, seg: 15, rings: 4, rot: 2.0, ribs: 5 },
      { y: 7.75, R: 1.2, H: 0.72, lobes: 4, seed: 4.1, seg: 11, rings: 4, rot: 4.4, ribs: 4 },
    ];
    for (var ti = 0; ti < tiers.length; ti++) {
      var T = tiers[ti];
      var ox = 0.16 * Math.sin(T.seed);
      var oz = 0.1 * Math.cos(T.seed);
      var canopy = parasolGeometry({
        radius: T.R, height: T.H, segments: T.seg, rings: T.rings,
        lobes: T.lobes, seed: T.seed, notch: 0.17, droop: T.R * 0.27, tilt: 0.16,
      });
      canopy.rotateY(T.rot);
      canopy.translate(ox, T.y, oz);
      geos.push(canopy);

      // Ribs read the umbrella from below. Each rib ends exactly on the
      // scalloped rim (same phase as the painted surface), never past it.
      for (var rib = 0; rib < T.ribs; rib++) {
        var rAng = (rib / T.ribs) * TAU + T.seed + T.rot;
        var rimR = T.R * (1 + 0.17 * Math.cos(T.lobes * (rAng - T.rot) + T.seed));
        (function (ang) {
          geos.push(ribGeometry({
            cx: ox,
            cz: oz,
            rimX: ox + Math.cos(ang) * rimR,
            rimZ: oz + Math.sin(ang) * rimR,
            t0: 0.1,
            width: 0.05 * (1 + ti * 0.12),
            rows: 5,
            seed: T.seed + rib,
            yAt: function (t) {
              var lobeDroop = 1 + 0.32 * Math.cos(T.lobes * (ang - T.rot) + T.seed + 0.35) * t * t;
              return T.y + T.H * (1 - t * t) - T.R * 0.27 * t * t * t * lobeDroop
                + 0.16 * Math.cos(ang + T.seed * 1.7) * t * t;
            },
          }));
        })(rAng);
      }

      // Painted alpha-card fronds peeking from under each tier rim give the
      // canopy a leafy, scalloped fringe without extra canopy triangles.
      var cardCount = ti === 0 ? 5 : (ti === 1 ? 3 : 2);
      for (var ci = 0; ci < cardCount; ci++) {
        var ca = (ci / cardCount) * TAU + T.seed * 1.3 + T.rot;
        var cr = T.R * (0.72 + 0.16 * wobble(ti * 3 + ci, 1.1));
        addCard(geos, {
          name: (ci + ti) % 3 === 0 ? "frondPale" : "frond",
          x: ox + Math.cos(ca) * cr,
          y: T.y - T.H * 0.34 - 0.28,
          z: oz + Math.sin(ca) * cr,
          w: T.R * 0.72,
          h: T.R * 0.62,
          yaw: ca + Math.PI * 0.5,
          lean: -0.25,
          bend: 0.55,
          rows: 3,
          twist: 0.25,
          shadeBase: 0.62,
          shadeTip: 0.98,
        });
      }
    }

    // Hanging lantern bells under the widest tier: cord + scalloped bell + tip.
    var bellAngles = [0.55, 2.15, 3.65, 5.1];
    for (var bi = 0; bi < bellAngles.length; bi++) {
      if (bi === 3) continue; // three hanging bells + crown = four anchors
      var ba = bellAngles[bi];
      var br = 2.55 + 0.35 * (bi % 2);
      var bx = Math.cos(ba) * br;
      var bz = Math.sin(ba) * br;
      var drop = 0.95 + 0.5 * wobble(bi, 1.3);
      var topY = 4.55 - 0.2 * Math.sin(bi * 1.7);
      var cord = sweepGeometry(new THREE.CatmullRomCurve3([
        new THREE.Vector3(bx * 0.62, topY + 0.3, bz * 0.62),
        new THREE.Vector3(bx * 0.9, topY - drop * 0.45, bz * 0.9),
        new THREE.Vector3(bx, topY - drop, bz),
      ]), 4, 4, 0.022);
      paint(cord, function (x, y, z, c) {
        c.copy(BARK_MID).lerp(BELL_DEEP, clamp((4.6 - y) / 1.6, 0, 1) * 0.7);
      });
      geos.push(cord);

      // Bell: lathed teardrop, glowing warm core, petals at the lip.
      var bell = bulbGeometry(0.17, 0.42, 7);
      bell.rotateX(Math.PI);
      paint(bell, function (x, y, z, c) {
        var t = clamp(0.5 - y / 0.42, 0, 1);
        c.copy(BELL_DEEP).lerp(BELL_LIGHT, smoothstep(0.1, 0.9, t));
      });
      bell.translate(bx, topY - drop - 0.14, bz);
      geos.push(bell);
      try { bell.computeBoundingSphere(); } catch (e) {}
      anchors.push(new THREE.Vector3(bx, topY - drop - 0.32, bz));
    }

    // Crown lantern: the tallest point, always a halo.
    var crownStem = sweepGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.18, 7.85, 0.04),
      new THREE.Vector3(0.26, 8.35, 0.02),
      new THREE.Vector3(0.2, 8.8, 0.02),
    ]), 4, 5, function (t) { return 0.075 * (1 - t) + 0.03; });
    paint(crownStem, function (x, y, z, c) { c.copy(COLLAR_SHADE).lerp(CANOPY_MID, 0.35); });
    geos.push(crownStem);
    var crown = bulbGeometry(0.2, 0.46, 8);
    crown.translate(0.2, 8.74, 0.02);
    geos.push(crown);
    anchors.push(new THREE.Vector3(0.2, 9.24, 0.02));

    // Painted frond cards on the trunk: silhouette break between the tiers.
    var trunkCards = [
      { y: 1.9, yaw: 0.4, h: 1.7, w: 1.35, lean: 0.55, bend: 0.6 },
      { y: 2.7, yaw: 2.4, h: 1.9, w: 1.45, lean: 0.6, bend: 0.55 },
      { y: 3.5, yaw: 4.1, h: 1.75, w: 1.3, lean: 0.5, bend: 0.6 },
      { y: 4.2, yaw: 5.4, h: 1.5, w: 1.2, lean: 0.45, bend: 0.5 },
    ];
    for (var tc = 0; tc < trunkCards.length; tc++) {
      var TCD = trunkCards[tc];
      addCard(geos, {
        name: tc % 2 ? "frondPale" : "frond",
        x: 0.08, y: TCD.y, z: 0.04,
        w: TCD.w, h: TCD.h,
        yaw: TCD.yaw, lean: TCD.lean, bend: TCD.bend,
        rows: 3, twist: 0.3, shadeBase: 0.62, shadeTip: 0.95,
      });
    }

    // Two painted blade leaves high on the trunk.
    for (var fi = 0; fi < 2; fi++) {
      geos.push(bladeGeometry({
        baseX: 0.1 + fi * 0.1, baseZ: 0.05 - fi * 0.1, baseY: 3.0 + fi * 0.7,
        height: 1.35 + fi * 0.3, width: 0.4,
        leanX: fi === 0 ? -0.85 : 0.9, leanZ: 0.2,
        rows: 4,
        dark: CANOPY_DEEP, mid: CANOPY_MID, tip: CANOPY_LIGHT,
      }));
    }

    return { geo: merge(geos), anchors: anchors };
  }

  var COLLAR_SHADE = new THREE.Color(0x4a3a30);

  // ---------- Mid: parasol sapling ----------
  function buildParasolSapling() {
    var geos = [];
    var stemCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.25, 0),
      new THREE.Vector3(0.12, 0.55, 0.05),
      new THREE.Vector3(-0.08, 1.2, 0.02),
      new THREE.Vector3(0.1, 1.72, 0.04),
    ]);
    var stem = sweepGeometry(stemCurve, 6, 6, function (t) { return 0.115 * (1 - t) + 0.07 + 0.07 * (1 - t) * (1 - t); });
    geos.push(barkPaint(stem, 1.9));

    // Two knee roots.
    for (var r = 0; r < 2; r++) {
      var a = r * 2.6 + 0.5;
      var knee = sweepGeometry(new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * 0.05, 0.42, Math.sin(a) * 0.05),
        new THREE.Vector3(Math.cos(a) * 0.36, 0.12, Math.sin(a) * 0.36),
        new THREE.Vector3(Math.cos(a + 0.2) * 0.62, -0.12, Math.sin(a + 0.2) * 0.62),
      ]), 4, 4, function (t) { return 0.075 * (1 - t) + 0.015; });
      geos.push(barkPaint(knee, 0.5));
    }

    var canopy = parasolGeometry({
      radius: 1.2, height: 0.68, segments: 12, rings: 4,
      lobes: 5, seed: 1.7, notch: 0.17, droop: 0.36, tilt: 0.18,
    });
    canopy.translate(0.08, 1.72, 0.02);
    geos.push(canopy);

    for (var ri = 0; ri < 5; ri++) {
      var ra = (ri / 5) * TAU + 1.7;
      (function (ang) {
        var rimR = 1.2 * (1 + 0.17 * Math.cos(5 * ang + 1.7));
        geos.push(ribGeometry({
          cx: 0.08,
          cz: 0.02,
          rimX: 0.08 + Math.cos(ang) * rimR,
          rimZ: 0.02 + Math.sin(ang) * rimR,
          t0: 0.08,
          width: 0.032,
          rows: 4,
          seed: 1.7 + ri,
          yAt: function (t) {
            var lobeDroop = 1 + 0.32 * Math.cos(5 * ang + 1.7 + 0.35) * t * t;
            return 1.72 + 0.68 * (1 - t * t) - 0.36 * t * t * t * lobeDroop
              + 0.18 * Math.cos(ang + 1.7 * 1.7) * t * t;
          },
        }));
      })(ra);
    }

    // Hanging lantern bell.
    var cord = sweepGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.5, 1.58, 0.32),
      new THREE.Vector3(0.58, 1.4, 0.37),
      new THREE.Vector3(0.62, 1.3, 0.4),
    ]), 3, 3, 0.014);
    paint(cord, function (x, y, z, c) { c.copy(BARK_MID); });
    geos.push(cord);
    var bell = bulbGeometry(0.09, 0.24, 6);
    bell.rotateX(Math.PI);
    paint(bell, function (x, y, z, c) {
      var t = clamp(0.5 - y / 0.24, 0, 1);
      c.copy(BELL_DEEP).lerp(BELL_LIGHT, 0.35 + t * 0.6);
    });
    bell.translate(0.62, 1.24, 0.4);
    geos.push(bell);

    // Leafy alpha-card fringe under the rim + one trunk frond.
    for (var ci = 0; ci < 3; ci++) {
      var ca = ci * 2.1 + 0.5;
      addCard(geos, {
        name: ci % 2 ? "frondPale" : "frond",
        x: 0.08 + Math.cos(ca) * 0.72, y: 1.22, z: 0.02 + Math.sin(ca) * 0.72,
        w: 1.0, h: 0.86, yaw: ca + Math.PI * 0.5, lean: -0.2, bend: 0.5,
        rows: 3, twist: 0.25, shadeBase: 0.62, shadeTip: 0.95,
      });
    }
    addCard(geos, {
      name: "frond", x: 0.05, y: 0.35, z: 0.06, w: 0.82, h: 0.95,
      yaw: 2.3, lean: 0.45, bend: 0.4, rows: 3, shadeBase: 0.6, shadeTip: 0.95,
    });

    return { geo: merge(geos), anchors: [new THREE.Vector3(0.62, 1.0, 0.4)] };
  }

  // ---------- Ambient: lumen tuft (painted blade cards + 3D blades) ----------
  function buildLumenTuft() {
    var geos = [];
    // Two crossed painted grass cards carry most of the silhouette.
    addCard(geos, {
      name: "grass", x: 0, y: 0, z: 0, w: 0.9, h: 0.72,
      yaw: 0.3, lean: 0.06, bend: 0.08, rows: 2, shadeBase: 0.66, shadeTip: 0.98,
    });
    addCard(geos, {
      name: "grass", x: 0, y: 0, z: 0, w: 0.78, h: 0.6,
      yaw: 0.3 + Math.PI * 0.5, lean: -0.05, bend: 0.06, rows: 2, shadeBase: 0.6, shadeTip: 0.95,
    });
    // A few 3D blades give parallax up close.
    var specs = [
      { ang: 0.3, h: 0.5, lean: 0.26 },
      { ang: 1.9, h: 0.38, lean: 0.3 },
      { ang: 3.7, h: 0.44, lean: 0.24 },
    ];
    for (var i = 0; i < specs.length; i++) {
      var s = specs[i];
      geos.push(bladeGeometry({
        baseX: 0, baseZ: 0,
        height: s.h, width: 0.085,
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
    biomeWeights: { glade: 1.0, river: 0.7, ridge: 0.5 },
    regionWeights: { moss: 1.35, crystal: 0.35, autumn: 1.05, wetland: 0.8 },
    scale: [0.85, 1.25],
    spacing: 2.9,
    chance: 0.9,
    count: 1,
    attempts: 8,
    salt: 301,
    sink: 0.2,
    rule: { riverMargin: 1.8, maxSlope: 0.62, maxHeight: 12.0 },
    sway: true,
    glow: { roles: [0, 1, 0, 1], sizes: [0.95, 0.7, 0.8, 1.05] },
  }, "parasolTree", buildParasolTree, { material: "foliage", sway: true, capacity: 10 });

  addSpecies({
    name: "parasolSapling",
    kind: "ground",
    biomeWeights: { glade: 1.0, river: 0.55, ridge: 0.35 },
    regionWeights: { moss: 1.25, crystal: 0.45, autumn: 1.05, wetland: 1.05 },
    scale: [0.7, 1.12],
    spacing: 1.5,
    chance: 0.26,
    count: 2,
    attempts: 6,
    salt: 302,
    sink: 0.08,
    rule: { riverMargin: 1.2, maxSlope: 0.7, maxHeight: 10.0 },
    sway: true,
    glow: { roles: [1], sizes: [0.62] },
  }, "parasolSapling", buildParasolSapling, { material: "foliage", sway: true, capacity: 12 });

  addSpecies({
    name: "lumenTuft",
    kind: "ground",
    biomeWeights: { glade: 1.0, river: 0.8, ridge: 0.75 },
    regionWeights: { moss: 1.35, crystal: 0.65, autumn: 1.0, wetland: 1.15 },
    scale: [1.1, 1.85],
    spacing: 0.42,
    chance: 0.24,
    count: 4,
    attempts: 5,
    salt: 303,
    sink: 0.04,
    rule: { riverMargin: 0.7, maxSlope: 0.95, maxHeight: 14.0 },
    sway: false,
  }, "lumenTuft", buildLumenTuft, { material: "foliage", capacity: 64 });

  return { species: species, batches: batches };
}
