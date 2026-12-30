/**
 * flora.js — Lumen Drift flora species registry + procedural plant builders
 * (judge overhaul: painted alpha-card botany, region signatures, dense cover).
 *
 * Pure ES module (Three.js is passed in). Placement code (ecosystem.js) never
 * needs to know how a plant is built: it iterates `flora.species`, checks the
 * placement metadata (kind, biome weights, scale range, spacing) and asks the
 * matching instanced batch to draw an instance.
 *
 * Public API
 * ----------
 *   import { createFlora } from "./flora.js";
 *   const flora = createFlora(THREE, { mergeGeoms, paintGeometry, cards });
 *   flora.species        // registry entries
 *   flora.batches        // { reeds: { geometry, anchors, material, sway, capacity }, ... }
 *   flora.augments       // { rock: [geometry...], vine: [geometry...] }
 *   flora.speciesByName(name)
 *
 * Every species merges a few low-poly 3D forms (trunks, stems, shards, caps)
 * with hand-painted alpha cards sampled from the shared `painted-cards.js`
 * atlas. The cards carry the botanical detail (fronds, leaflets, ferns, moss,
 * plumes) at 2-6 triangles each; the 3D forms carry the silhouette and
 * parallax. Region signatures:
 *
 *   Mossy Valley        fiddlehead ferns, parasols, broadleaf glades, lanterns
 *   Crystal Highlands   geode spires, crystal rosettes, pale lichen
 *   Autumn Grove        copper/amber fungal canopies, riff fans, leaf flurry
 *   Luminous Wetlands   reeds, lilies, teal bulb stalks, hanging moss/vines
 */
export function createFlora(THREE, deps) {
  "use strict";

  var d = deps || {};
  var paint = typeof d.paintGeometry === "function" ? d.paintGeometry : function (g, fn) {
    var pos = g.getAttribute("position");
    var arr = new Float32Array(pos.count * 3);
    var c = new THREE.Color(0.8, 0.8, 0.8);
    for (var i = 0; i < pos.count; i++) {
      if (fn) fn(pos.getX(i), pos.getY(i), pos.getZ(i), c);
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    return g;
  };
  var merge = typeof d.mergeGeoms === "function" ? d.mergeGeoms : function (list) { return list[0]; };
  var cards = d.cards || null;

  var TAU = Math.PI * 2;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function smoothstep(a, b, x) {
    var t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function wobble(seed, x) {
    return Math.sin(seed * 12.9898 + x * 78.233) * 0.5 + 0.5;
  }

  // ---------- Flora palette (deep natural gouache; live palette tints it) ----------
  var REED_DARK = new THREE.Color(0x2f4a3a);
  var REED_MID = new THREE.Color(0x6d8c4e);
  var REED_TIP = new THREE.Color(0xd8c98c);
  var CATTAIL = new THREE.Color(0x7a4a30);
  var CATTAIL_TIP = new THREE.Color(0xd0965c);

  var LEAF_DARK = new THREE.Color(0x284233);
  var LEAF_MID = new THREE.Color(0x5c8048);
  var LEAF_LIGHT = new THREE.Color(0xa4b666);
  var BARK_DARK = new THREE.Color(0x3a2a21);
  var BARK_MID = new THREE.Color(0x6f4f38);
  var BARK_LIGHT = new THREE.Color(0xb4885f);
  var MOSS_PALE = new THREE.Color(0x9fb48a);

  var BULB_LOW = new THREE.Color(0x9c6a55);
  var BULB_HIGH = new THREE.Color(0xffe6b4);

  var CRYSTAL_LOW = new THREE.Color(0x5a4a6c);
  var CRYSTAL_MID = new THREE.Color(0x9a7fa8);
  var CRYSTAL_HIGH = new THREE.Color(0xf0d4dc);
  var CRYSTAL_GLINT = new THREE.Color(0x9fe8e0);
  var DRY = new THREE.Color(0xb59a6a);

  var COPPER_DARK = new THREE.Color(0x4e2c20);
  var COPPER_MID = new THREE.Color(0x9a4f2c);
  var COPPER_LIGHT = new THREE.Color(0xdd9646);
  var AMBER_TIP = new THREE.Color(0xf6d48e);
  var FAN_TIP = new THREE.Color(0xe6d99a);
  var FAN_TIP_COOL = new THREE.Color(0xbcd29a);

  var WISTERIA = new THREE.Color(0xb98fd0);
  var WISTERIA_TIP = new THREE.Color(0xf2e6ff);

  var _c = new THREE.Color();

  function addCard(geos, spec) {
    if (cards && typeof cards.add === "function") cards.add(geos, spec);
  }

  // ---------- Small geometry helpers ----------
  // Tapered ribbon blade: rows of vertices along a leaning stem, 2+ across.
  function bladeGeometry(spec) {
    var rows = spec.rows || 4;
    var across = spec.across || 3;
    var positions = [];
    var cols = [];
    var indices = [];
    var c = new THREE.Color();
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
      var w = spec.width * (1 - t * 0.82) + 0.012;
      var y = spec.height * t;
      for (k = 0; k < across; k++) {
        var v = across === 1 ? 0 : k / (across - 1) - 0.5;
        positions.push(
          cx + perpX * w * v,
          y + (1 - Math.abs(v * 2)) * 0.05 * Math.sin(t * Math.PI),
          cz + perpZ * w * v
        );
        spec.colorFn(t, k, c);
        cols.push(c.r, c.g, c.b);
      }
    }
    for (r = 0; r < rows - 1; r++) {
      for (k = 0; k < across - 1; k++) {
        var a = r * across + k;
        var e = a + across;
        indices.push(a, a + 1, e, a + 1, e + 1, e);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  // Tapered swept tube: curved trunks, stems, fiddlehead coils and roots.
  function sweepGeometry(pts, seg, radial, radiusFn) {
    var curve = new THREE.CatmullRomCurve3(pts);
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

  function bulbGeometry(radius, height, segments) {
    var profile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(radius * 0.5, height * 0.12),
      new THREE.Vector2(radius * 0.96, height * 0.42),
      new THREE.Vector2(radius, height * 0.6),
      new THREE.Vector2(radius * 0.55, height * 0.86),
      new THREE.Vector2(0.0, height),
    ];
    var g = new THREE.LatheGeometry(profile, segments || 6);
    paint(g, function (x, y, z, c) {
      var t = clamp(y / height, 0, 1);
      c.copy(BULB_LOW).lerp(BULB_HIGH, smoothstep(0.12, 0.9, t) * 0.92);
      c.offsetHSL(0, 0, 0.04 * Math.sin(Math.atan2(z, x) * 6.0));
    });
    return g;
  }

  function stalkPaint(g, height, dark, mid, light) {
    paint(g, function (x, y, z, c) {
      var t = clamp(y / height, 0, 1);
      c.copy(dark).lerp(mid, 0.15 + t * 0.75).lerp(light, t * t * 0.45);
      c.multiplyScalar(0.88 + 0.12 * Math.sin(y * 4.1 + Math.atan2(z, x) * 4.0));
    });
    return g;
  }

  // A crystal shard: faceted hex prism tapering to a point.
  function shardGeometry(radius, height, sides) {
    var g = new THREE.ConeGeometry(radius, height, sides || 5, 2);
    g.translate(0, height * 0.5, 0);
    return g;
  }

  // ---------- Species builders ----------

  // Water-edge guild: reed plumes + cattails + bladders (3D blades + cards).
  function buildReedClump() {
    var geos = [];
    var blades = [
      { baseX: 0.0, baseZ: 0.0, height: 2.0, width: 0.15, leanX: -0.2, leanZ: 0.1 },
      { baseX: 0.1, baseZ: 0.06, height: 1.5, width: 0.12, leanX: 0.24, leanZ: 0.14 },
      { baseX: -0.09, baseZ: 0.05, height: 1.75, width: 0.13, leanX: 0.12, leanZ: -0.2 },
      { baseX: 0.05, baseZ: -0.09, height: 1.2, width: 0.1, leanX: -0.14, leanZ: -0.1 },
    ];
    for (var i = 0; i < blades.length; i++) {
      (function (spec, seed) {
        geos.push(bladeGeometry({
          baseX: spec.baseX, baseZ: spec.baseZ,
          height: spec.height, width: spec.width,
          leanX: spec.leanX, leanZ: spec.leanZ,
          rows: 4, across: 3,
          colorFn: function (t, k, c) {
            c.copy(REED_DARK).lerp(REED_MID, 0.25 + t * 0.6).lerp(REED_TIP, t * t * 0.6);
            if (k !== 1) c.multiplyScalar(0.8);
            c.offsetHSL(0, 0.02, 0.02 * Math.sin(seed * 3.1));
          },
        }));
      })(blades[i], i);
    }

    // Cattail: one curved stalk with a warm brown velvet plume.
    var stalk = sweepGeometry([
      new THREE.Vector3(0.02, -0.1, 0.02),
      new THREE.Vector3(0.06, 0.9, 0.0),
      new THREE.Vector3(0.0, 1.85, 0.02),
      new THREE.Vector3(0.06, 2.14, 0.02),
    ], 5, 4, function (t) { return 0.03 * (1 - t) + 0.014; });
    paint(stalk, function (x, y, z, c) {
      c.copy(REED_DARK).lerp(REED_MID, clamp(y / 1.9, 0, 1) * 0.7);
    });
    geos.push(stalk);

    var plume = new THREE.CylinderGeometry(0.062, 0.085, 0.44, 6);
    plume.translate(0.02, 1.82, 0.02);
    paint(plume, function (x, y, z, c) {
      var t = clamp((y - 1.6) / 0.44, 0, 1);
      c.copy(CATTAIL).lerp(CATTAIL_TIP, t * 0.65);
    });
    geos.push(plume);

    // Painted reed plumes + a pale frond break up the silhouette.
    addCard(geos, {
      name: "reedPlume", x: -0.05, y: -0.05, z: 0.04, w: 1.5, h: 2.3,
      yaw: 0.4, lean: 0.08, bend: 0.22, rows: 3, twist: 0.1, shadeBase: 0.66, shadeTip: 1.0,
    });
    addCard(geos, {
      name: "reedPlume", x: 0.08, y: -0.05, z: -0.05, w: 1.25, h: 1.85,
      yaw: 2.2, lean: 0.06, bend: 0.26, rows: 3, twist: -0.12, shadeBase: 0.6, shadeTip: 0.96,
    });
    addCard(geos, {
      name: "frondPale", x: 0.02, y: -0.04, z: 0, w: 1.05, h: 1.5,
      yaw: 4.0, lean: 0.2, bend: 0.32, rows: 3, shadeBase: 0.62, shadeTip: 0.98,
    });

    // Bladder lantern pod tucked low in the clump.
    var podStem = sweepGeometry([
      new THREE.Vector3(0.22, -0.05, -0.06),
      new THREE.Vector3(0.34, 0.42, -0.1),
      new THREE.Vector3(0.42, 0.78, -0.08),
    ], 3, 4, 0.018);
    paint(podStem, function (x, y, z, c) { c.copy(REED_DARK).lerp(REED_MID, 0.5); });
    geos.push(podStem);
    var pod = bulbGeometry(0.085, 0.2, 6);
    pod.translate(0.42, 0.72, -0.08);
    geos.push(pod);

    return { geo: merge(geos), anchors: [] };
  }

  // Broadleaf wind-bent tree: flared root stool, forked branch sweeps,
  // sculpted canopy lobes + painted leaf clusters, curling ribbon vines.
  function buildBroadleafTree() {
    var geos = [];

    // Root flare + curved trunk.
    var trunk = sweepGeometry([
      new THREE.Vector3(0.0, -0.5, 0.0),
      new THREE.Vector3(0.1, 0.55, 0.03),
      new THREE.Vector3(0.28, 1.35, 0.06),
      new THREE.Vector3(0.4, 2.0, 0.05),
      new THREE.Vector3(0.5, 2.6, 0.0),
    ], 8, 6, function (t) {
      return 0.34 * Math.pow(1 - t, 2.6) + 0.09 + 0.05 * (1 - t);
    });
    geos.push(stalkPaint(trunk, 2.8, BARK_DARK, BARK_MID, BARK_LIGHT));

    // Four flared roots gripping the slope.
    for (var r = 0; r < 4; r++) {
      var ra = r * 1.58 + 0.4;
      var root = sweepGeometry([
        new THREE.Vector3(Math.cos(ra) * 0.12, 0.45, Math.sin(ra) * 0.12),
        new THREE.Vector3(Math.cos(ra) * 0.46, 0.14, Math.sin(ra) * 0.46),
        new THREE.Vector3(Math.cos(ra + 0.15) * 0.88, -0.12, Math.sin(ra + 0.15) * 0.88),
      ], 4, 4, function (t) { return 0.15 * (1 - t) + 0.025; });
      geos.push(stalkPaint(root, 0.6, BARK_DARK, BARK_MID, BARK_LIGHT));
    }

    // Three forked branch sweeps reaching into the crown.
    var forkA = sweepGeometry([
      new THREE.Vector3(0.24, 1.4, 0.05),
      new THREE.Vector3(-0.22, 1.86, 0.12),
      new THREE.Vector3(-0.72, 2.3, 0.06),
    ], 5, 5, function (t) { return 0.1 * (1 - t) + 0.025; });
    geos.push(stalkPaint(forkA, 2.3, BARK_DARK, BARK_MID, BARK_LIGHT));
    var forkB = sweepGeometry([
      new THREE.Vector3(0.34, 1.62, 0.04),
      new THREE.Vector3(0.68, 2.02, -0.08),
      new THREE.Vector3(0.9, 2.5, -0.04),
    ], 5, 5, function (t) { return 0.09 * (1 - t) + 0.022; });
    geos.push(stalkPaint(forkB, 2.6, BARK_DARK, BARK_MID, BARK_LIGHT));
    var forkC = sweepGeometry([
      new THREE.Vector3(0.4, 1.82, 0.02),
      new THREE.Vector3(0.22, 2.35, -0.2),
      new THREE.Vector3(0.3, 2.85, -0.12),
    ], 5, 5, function (t) { return 0.08 * (1 - t) + 0.02; });
    geos.push(stalkPaint(forkC, 2.8, BARK_DARK, BARK_MID, BARK_LIGHT));

    // Sculpted canopy lobes: irregular faceted leaf masses with gouache
    // vertex bands (deep underside -> sage mid -> sunlit crown).
    var lobes = [
      { x: -0.42, y: 2.42, z: 0.06, sx: 0.86, sy: 0.58, sz: 0.78, seed: 1.2 },
      { x: 0.52, y: 2.6, z: -0.04, sx: 0.82, sy: 0.56, sz: 0.74, seed: 2.7 },
      { x: 0.18, y: 2.96, z: -0.1, sx: 0.72, sy: 0.52, sz: 0.68, seed: 4.1 },
      { x: 0.05, y: 2.32, z: -0.42, sx: 0.68, sy: 0.46, sz: 0.62, seed: 5.3 },
      { x: 0.15, y: 2.45, z: 0.46, sx: 0.68, sy: 0.46, sz: 0.6, seed: 6.6 },
    ];
    for (var li = 0; li < lobes.length; li++) {
      var L = lobes[li];
      var g = new THREE.SphereGeometry(1.0, 9, 6);
      var pos = g.getAttribute("position");
      for (var pi = 0; pi < pos.count; pi++) {
        var px = pos.getX(pi), py = pos.getY(pi), pz = pos.getZ(pi);
        var ang0 = Math.atan2(pz, px);
        var jitter = 1 + 0.14 * Math.sin(px * 4.1 + L.seed) + 0.1 * Math.sin(py * 5.3 + pz * 3.1 + L.seed)
          + 0.08 * Math.cos(ang0 * 3 + py * 4 + L.seed);
        var yy = py > 0 ? Math.pow(py, 0.8) : py * 0.7;
        pos.setXYZ(pi, px * jitter * L.sx + L.x, yy * jitter * L.sy + L.y, pz * jitter * L.sz + L.z);
      }
      (function (seed) {
        paint(g, function (x, y, z, c) {
          var top = clamp((y - 2.15) / 1.15, 0, 1);
          var ang = Math.atan2(z, x);
          c.copy(LEAF_DARK).lerp(LEAF_MID, 0.25 + top * 0.85);
          c.lerp(LEAF_LIGHT, smoothstep(0.55, 1, top) * 0.8);
          c.lerp(COPPER_LIGHT, smoothstep(0.82, 1, top) * 0.18 * (0.5 + 0.5 * Math.sin(ang * 3 + seed)));
          c.multiplyScalar(0.84 + 0.16 * Math.sin(ang * 6 + y * 5 + seed));
          c.lerp(LEAF_DARK, smoothstep(0.35, 0, top) * 0.4);
        });
      })(L.seed);
      g.computeVertexNormals();
      geos.push(g);
    }

    // Painted leaf clusters layered over / around the lobes for a broken
    // leafy outline (not big rectangular slabs).
    var fringe = [
      { x: -0.52, y: 2.02, z: 0.18, w: 1.65, h: 1.25, yaw: 0.35, name: "canopy" },
      { x: 0.55, y: 2.2, z: -0.12, w: 1.55, h: 1.15, yaw: 1.95, name: "leafCluster" },
      { x: 0.2, y: 2.72, z: -0.2, w: 1.4, h: 1.05, yaw: 3.1, name: "canopy" },
      { x: 0.05, y: 2.1, z: 0.55, w: 1.35, h: 1.0, yaw: 4.5, name: "leafCluster" },
      { x: 0.0, y: 1.9, z: -0.45, w: 1.3, h: 0.98, yaw: 5.5, name: "leafCluster" },
    ];
    for (var fi = 0; fi < fringe.length; fi++) {
      var F = fringe[fi];
      addCard(geos, {
        name: F.name, x: F.x, y: F.y, z: F.z, w: F.w, h: F.h,
        yaw: F.yaw, lean: 0.1, bend: 0.36, rows: 3,
        shadeBase: 0.58, shadeTip: 0.98,
      });
    }

    // Curling ribbon vines instead of rectangular moss slabs: two tapering
    // tendrils spiralling down from the forks.
    for (var v = 0; v < 2; v++) {
      var vx = v === 0 ? -0.4 : 0.52;
      var vz = v === 0 ? 0.18 : -0.05;
      var pts = [];
      for (var s = 0; s <= 8; s++) {
        var t = s / 8;
        var curl = Math.pow(Math.max(0, t - 0.55) / 0.45, 2) * 5.2;
        pts.push(new THREE.Vector3(
          vx + Math.sin(t * 4.0 + v * 2) * 0.16 + Math.cos(curl + v) * 0.16 * (t > 0.55 ? 1 : 0),
          1.98 - t * 1.45 + (t > 0.55 ? Math.sin(curl + v) * 0.16 : 0),
          vz + Math.cos(t * 3.2 + v) * 0.14 + Math.sin(curl + v) * 0.12 * (t > 0.55 ? 1 : 0)
        ));
      }
      var vine = sweepGeometry(pts, 8, 3, function (t) { return 0.05 * (1 - t) + 0.012; });
      paint(vine, function (x, y, z, c) {
        c.copy(LEAF_DARK).lerp(LEAF_MID, 0.4 + 0.3 * Math.sin(y * 5 + x * 3));
        c.lerp(AMBER_TIP, clamp((1.9 - y) / 1.5, 0, 1) * 0.3);
      });
      geos.push(vine);
    }

    // A blossom sprig on the windward side + bark/moss patch at the base.
    addCard(geos, {
      name: "blossom", x: 0.68, y: 1.25, z: 0.12, w: 0.8, h: 1.05,
      yaw: 1.1, lean: 0.35, bend: 0.32, rows: 3, shadeBase: 0.62, shadeTip: 0.96,
    });
    addCard(geos, {
      name: "barkMoss", x: 0.12, y: 0.35, z: 0.14, w: 0.42, h: 0.95,
      yaw: 0.85, lean: 0.02, bend: 0.14, rows: 2, shadeBase: 0.72, shadeTip: 0.96,
    });

    return { geo: merge(geos), anchors: [] };
  }

  // Lantern bulb clusters: curved stems, glowing teardrop bells, bracts.
  function buildLanternCluster() {
    var geos = [];
    var bulbs = [
      { x: 0.0, z: 0.0, h: 1.2, s: 1.0 },
      { x: 0.3, z: 0.14, h: 0.86, s: 0.82 },
      { x: -0.26, z: -0.1, h: 0.64, s: 0.68 },
    ];
    var anchors = [];
    for (var i = 0; i < bulbs.length; i++) {
      var b = bulbs[i];
      var stem = sweepGeometry([
        new THREE.Vector3(b.x * 0.3, -0.05, b.z * 0.3),
        new THREE.Vector3(b.x * 0.7 + 0.04 * Math.sin(i * 2), b.h * 0.45, b.z * 0.6),
        new THREE.Vector3(b.x, b.h, b.z),
      ], 4, 4, function (t) { return 0.03 * (1 - t) + 0.016; });
      paint(stem, function (x, y, z, c) {
        c.copy(REED_DARK).lerp(REED_MID, clamp(y / 1.3, 0, 1) * 0.65);
      });
      geos.push(stem);

      // Painted calyx cup under the glowing bulb.
      var calyx = new THREE.ConeGeometry(0.115 * b.s, 0.16 * b.s, 5);
      calyx.rotateX(Math.PI);
      calyx.translate(b.x, b.h - 0.01, b.z);
      paint(calyx, function (x, y, z, c) { c.copy(LEAF_DARK).lerp(LEAF_MID, 0.45); });
      geos.push(calyx);

      var bulb = bulbGeometry(0.105 * b.s, 0.27 * b.s, 7);
      bulb.translate(b.x, b.h + 0.05, b.z);
      geos.push(bulb);
      anchors.push(new THREE.Vector3(b.x, b.h + 0.18 * b.s, b.z));
    }
    // Leafy rosette cards at the base + one blossom sprig.
    addCard(geos, {
      name: "rosette", x: 0, y: -0.04, z: 0, w: 1.2, h: 0.78,
      yaw: 0.4, lean: 0.04, bend: 0.1, rows: 2, shadeBase: 0.6, shadeTip: 0.95,
    });
    addCard(geos, {
      name: "rosette", x: 0, y: -0.04, z: 0, w: 1.15, h: 0.74,
      yaw: 0.4 + Math.PI * 0.5, lean: -0.04, bend: 0.1, rows: 2, shadeBase: 0.55, shadeTip: 0.92,
    });
    addCard(geos, {
      name: "blossom", x: 0.12, y: 0.42, z: -0.08, w: 0.72, h: 0.9,
      yaw: 2.1, lean: 0.2, bend: 0.24, rows: 3, shadeBase: 0.62, shadeTip: 0.98,
    });
    return { geo: merge(geos), anchors: anchors };
  }

  // Dry-slope guild: crystal succulents + spiky rosettes + lichen cards.
  function buildDryRosette() {
    var geos = [];

    for (var i = 0; i < 5; i++) {
      var a = (i / 5) * TAU + 0.35;
      var h = 0.52 + 0.26 * Math.sin(i * 2.1 + 0.7);
      var cone = new THREE.ConeGeometry(0.07, h, 4);
      cone.translate(0, h * 0.5, 0);
      cone.rotateZ(0.5 + 0.16 * Math.sin(i));
      cone.rotateY(a);
      cone.translate(Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05);
      (function (seed, height) {
        paint(cone, function (x, y, z, c) {
          var t = clamp(y / height, 0, 1);
          c.copy(CRYSTAL_LOW).lerp(CRYSTAL_MID, 0.3 + t * 0.5).lerp(CRYSTAL_HIGH, t * t * 0.85);
          c.lerp(DRY, (1 - t) * 0.28);
          c.offsetHSL(0.01 * Math.sin(seed), 0.03, 0.02 * Math.sin(seed * 3.0));
        });
      })(i, h);
      geos.push(cone);
    }

    // Painted pale lichen rosette + a few dry spiky blades.
    addCard(geos, {
      name: "lichen", x: 0, y: -0.03, z: 0, w: 1.25, h: 0.82,
      yaw: 0.2, lean: 0.05, bend: 0.1, rows: 2, shadeBase: 0.64, shadeTip: 0.98,
    });
    addCard(geos, {
      name: "lichen", x: 0, y: -0.03, z: 0, w: 1.15, h: 0.76,
      yaw: 0.2 + Math.PI * 0.5, lean: -0.05, bend: 0.1, rows: 2, shadeBase: 0.58, shadeTip: 0.94, flip: true,
    });
    for (var k = 0; k < 4; k++) {
      var ang = (k / 4) * TAU + 0.6;
      geos.push(bladeGeometry({
        baseX: 0, baseZ: 0,
        height: 0.36 + 0.12 * Math.sin(k * 1.7),
        width: 0.07,
        leanX: Math.cos(ang) * 0.3, leanZ: Math.sin(ang) * 0.3,
        rows: 2, across: 2,
        colorFn: function (t, idx, c) {
          c.copy(LEAF_DARK).lerp(DRY, 0.35 + t * 0.45).lerp(LEAF_LIGHT, t * 0.25);
        },
      }));
    }
    return { geo: merge(geos), anchors: [] };
  }

  // Giant ribbed riff fan tree: a true wide planar fan (pivot fan angled ~25
  // degrees from vertical, 8 wedge lobes over a ~130 degree arc, 3D tapered
  // fan ribs behind them, a secondary smaller fan offset behind for volume,
  // forked stems, and a 3D base rosette). ~7.5-8u wide, ~8u tall.
  function buildRiffFan() {
    var geos = [];

    // Trunk with flared base.
    var trunk = sweepGeometry([
      new THREE.Vector3(0, -0.45, 0),
      new THREE.Vector3(0.14, 0.55, 0.04),
      new THREE.Vector3(0.02, 1.35, 0.0),
      new THREE.Vector3(0.12, 2.1, 0.02),
      new THREE.Vector3(0.04, 2.75, 0.0),
    ], 7, 6, function (t) { return 0.36 * Math.pow(1 - t, 2.4) + 0.14 - 0.04 * t; });
    geos.push(stalkPaint(trunk, 2.9, BARK_DARK, BARK_MID, BARK_LIGHT));

    // Four flared roots.
    for (var k = 0; k < 4; k++) {
      var ka = k * 1.62 + 0.5;
      var knee = sweepGeometry([
        new THREE.Vector3(Math.cos(ka) * 0.1, 0.5, Math.sin(ka) * 0.1),
        new THREE.Vector3(Math.cos(ka) * 0.48, 0.12, Math.sin(ka) * 0.48),
        new THREE.Vector3(Math.cos(ka + 0.22) * 0.9, -0.32, Math.sin(ka + 0.22) * 0.9),
      ], 4, 4, function (t) { return 0.14 * (1 - t) + 0.022; });
      geos.push(stalkPaint(knee, 0.7, BARK_DARK, BARK_MID, BARK_LIGHT));
    }

    // Trunk forks into three stems under the fan.
    var stemTips = [
      new THREE.Vector3(-0.62, 3.08, 0.02),
      new THREE.Vector3(0.16, 3.3, -0.16),
      new THREE.Vector3(0.78, 3.0, 0.1),
    ];
    for (var st = 0; st < stemTips.length; st++) {
      var tip = stemTips[st];
      var stem = sweepGeometry([
        new THREE.Vector3(0.04, 2.05 + st * 0.06, 0.0),
        new THREE.Vector3(tip.x * 0.45, 2.62 + st * 0.04, tip.z * 0.5 - 0.02),
        tip,
      ], 5, 5, function (t) { return 0.15 * (1 - t) + 0.05; });
      geos.push(stalkPaint(stem, 1.2, BARK_DARK, BARK_MID, BARK_LIGHT));
    }

    // ---- Fan construction helpers (fan-local: X side, Y up, Z normal) ----
    function placeFan(px, py, pz, cx, cy, cz, tilt, yaw) {
      var ct = Math.cos(tilt), stt = Math.sin(tilt);
      var y1 = py * ct - pz * stt;
      var z1 = py * stt + pz * ct;
      var cyw = Math.cos(yaw), syw = Math.sin(yaw);
      return [px * cyw + z1 * syw + cx, y1 + cy, -px * syw + z1 * cyw + cz];
    }

    // One wedge-shaped frond lobe with scalloped rounded tip + atlas UVs.
    function addLobe(opt) {
      var rows = 5, cols = 5;
      var pos = [], uv = [], col = [], idx = [];
      var c = new THREE.Color();
      var rect = cards && typeof cards.rect === "function" ? cards.rect("fanLobe") : null;
      var uMin = 0.3, uMax = 0.7;
      var dirX = Math.sin(opt.ang), dirY = Math.cos(opt.ang);
      var perpX = Math.cos(opt.ang), perpY = -Math.sin(opt.ang);
      var r, j;
      for (r = 0; r < rows; r++) {
        var t = r / (rows - 1);
        for (j = 0; j < cols; j++) {
          var v = (j / (cols - 1)) * 2 - 1;
          var tt = t;
          if (r === rows - 1) {
            // rounded + scalloped tip edge
            tt = t * (1 - 0.1 * v * v) * (1 + 0.075 * Math.cos(v * Math.PI * 3.0));
          }
          var rad = tt * opt.len;
          var half = opt.len * Math.sin(opt.halfAng) * (0.1 + 0.9 * Math.pow(t, 0.72));
          var lx = dirX * rad + perpX * v * half;
          var ly = dirY * rad + perpY * v * half;
          var wave = Math.sin(t * Math.PI) * (0.28 + 0.12 * Math.sin(opt.seed));
          var cup = (Math.abs(v) - 0.35) * 0.55 * t;
          var lz = opt.zOff - opt.curve * Math.sin(t * Math.PI * 0.9) + cup;
          lz += Math.sin(v * 4 + opt.seed) * 0.07 * t;
          var w3 = placeFan(lx, ly, lz + (opt.roll || 0) * rad * 0.16, opt.cx, opt.cy, opt.cz, opt.tilt, opt.yaw);
          pos.push(w3[0], w3[1], w3[2]);
          // UV: central strip of the painted fanLobe cell (keeps texel detail)
          var uu = uMin + (uMax - uMin) * ((v + 1) * 0.5);
          var vv = t;
          if (rect) uv.push(rect.u0 + (rect.u1 - rect.u0) * uu, rect.v0 + (rect.v1 - rect.v0) * vv);
          else uv.push(uu, vv);
          // Gouache vertex bands: deep base -> mid -> light -> warm tip
          var tipT = Math.pow(t, 2.2);
          c.copy(opt.deep).lerp(opt.mid, 0.15 + t * 0.8);
          c.lerp(opt.light, smoothstep(0.45, 0.95, t) * 0.85);
          c.lerp(opt.tip, tipT * 0.5 * (0.5 + 0.5 * Math.cos(v * 2.2 + opt.seed)));
          if (j === 0 || j === cols - 1) c.multiplyScalar(0.82);
          if (j === 2) c.offsetHSL(0, 0, 0.035);
          c.offsetHSL(0.006 * Math.sin(opt.ang * 3 + opt.seed), 0.01, 0.03 * Math.sin(t * 5 + v * 2 + opt.seed));
          col.push(c.r, c.g, c.b);
        }
      }
      for (r = 0; r < rows - 1; r++) {
        for (j = 0; j < cols - 1; j++) {
          var a = r * cols + j;
          var b = a + 1;
          var e = a + cols;
          var f = e + 1;
          idx.push(a, b, e, b, f, e);
        }
      }
      var g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      geos.push(g);

      // 3D tapered fan rib running just behind the lobe.
      var rp = [];
      for (var s = 0; s <= 4; s++) {
        var rt = s / 4;
        var rr = rt * opt.len * 0.97;
        var lx2 = dirX * rr;
        var ly2 = dirY * rr;
        var lz2 = opt.zOff - 0.17 - opt.curve * Math.sin(rt * Math.PI * 0.9) * 0.9;
        var w4 = placeFan(lx2, ly2, lz2, opt.cx, opt.cy, opt.cz, opt.tilt, opt.yaw);
        rp.push(new THREE.Vector3(w4[0], w4[1], w4[2]));
      }
      var rib = sweepGeometry(rp, 5, 4, function (t) { return 0.07 * (1 - t) * (1 - t) + 0.016; });
      paint(rib, function (x, y, z, cc) {
        cc.copy(opt.ribDark).lerp(opt.ribLight, 0.15 + 0.35 * Math.sin((y - opt.cy) * 1.7 + 0.6));
        cc.multiplyScalar(0.82);
      });
      geos.push(rib);
    }

    // ---- Primary fan: 8 lobes over a 128 degree arc ----
    var pivotY = 3.02, tilt = 0.44, yaw = 0.2;
    var mainAngles = [-1.12, -0.8, -0.48, -0.16, 0.16, 0.48, 0.8, 1.12];
    var mainLens  = [4.45, 4.95, 5.35, 5.55, 5.45, 5.15, 4.8, 4.35];
    var accentIdx = 2;
    for (var mi = 0; mi < mainAngles.length; mi++) {
      var ang = mainAngles[mi] + 0.035 * Math.sin(mi * 2.3);
      var isAccent = mi === accentIdx;
      addLobe({
        ang: ang, len: mainLens[mi] * (1 + 0.05 * Math.sin(mi * 1.7 + 0.4)),
        halfAng: 0.2, curve: 0.42, zOff: 0, seed: mi * 1.7 + 0.6,
        cx: 0.06 + 0.06 * Math.sin(mi * 1.3), cy: pivotY, cz: 0.0,
        tilt: tilt, yaw: yaw, roll: (mi - 3.5) * 0.035,
        deep: isAccent ? COPPER_DARK : LEAF_DARK,
        mid: isAccent ? COPPER_MID : LEAF_MID,
        light: isAccent ? COPPER_LIGHT : LEAF_LIGHT,
        tip: isAccent ? AMBER_TIP : FAN_TIP,
        ribDark: isAccent ? COPPER_DARK : BARK_DARK,
        ribLight: isAccent ? COPPER_LIGHT : "#94805a",
      });
    }

    // ---- Secondary fan: 6 shorter lobes offset behind, angled for volume ----
    var sAngles = [-1.0, -0.6, -0.2, 0.2, 0.6, 1.0];
    var sLens = [2.55, 3.0, 3.35, 3.3, 2.95, 2.5];
    for (var si = 0; si < sAngles.length; si++) {
      addLobe({
        ang: sAngles[si] + 0.05, len: sLens[si],
        halfAng: 0.23, curve: 0.32, zOff: 0.0, seed: si * 2.1 + 4.0,
        cx: 0.34, cy: 2.86, cz: -0.58,
        tilt: 0.3, yaw: yaw + 0.62, roll: (si - 2.5) * 0.05,
        deep: LEAF_DARK, mid: REED_MID, light: LEAF_MID, tip: FAN_TIP_COOL,
        ribDark: BARK_DARK, ribLight: "#7d6a4a",
      });
    }

    // ---- Side paddle fronds for side-view width (2 broad painted lobes) ----
    if (cards && typeof cards.add === "function") {
      var sidePiv = placeFan(0, 0.2, -0.1, 0.06, pivotY, 0.0, tilt, yaw);
      addCard(geos, {
        name: "fanLobe", x: sidePiv[0] - 0.2, y: sidePiv[1], z: sidePiv[2] - 0.15,
        w: 1.7, h: 2.6, yaw: 1.35, lean: 0.35, bend: 0.5, rows: 4, twist: 0.25,
        shadeBase: 0.58, shadeTip: 0.98,
      });
      addCard(geos, {
        name: "fanLobe", x: sidePiv[0] + 0.2, y: sidePiv[1], z: sidePiv[2] + 0.05,
        w: 1.6, h: 2.45, yaw: 1.85, lean: 0.35, bend: 0.5, rows: 4, twist: -0.2,
        shadeBase: 0.55, shadeTip: 0.95, flip: true,
      });
    }

    // ---- Base rosette: geometry-led curved blades + one low fringe card ----
    for (var rb = 0; rb < 8; rb++) {
      var rba = (rb / 8) * TAU + 0.3;
      var rh = 0.85 + 0.45 * Math.abs(Math.sin(rb * 1.9 + 0.4));
      geos.push(bladeGeometry({
        baseX: Math.cos(rba) * 0.18, baseZ: Math.sin(rba) * 0.18, baseY: -0.04,
        height: rh, width: 0.3,
        leanX: Math.cos(rba) * (0.85 + 0.25 * Math.sin(rb * 1.3)),
        leanZ: Math.sin(rba) * (0.85 + 0.25 * Math.sin(rb * 1.3)),
        rows: 4, across: 3,
        colorFn: function (t, k, c) {
          c.copy(LEAF_DARK).lerp(LEAF_MID, 0.25 + t * 0.6).lerp(LEAF_LIGHT, t * t * 0.6);
          if (k !== 1) c.multiplyScalar(0.84);
        },
      }));
    }
    addCard(geos, {
      name: "rosette", x: 0, y: 0.0, z: 0.0, w: 1.5, h: 0.8,
      yaw: 0.8, lean: 0.05, bend: 0.1, rows: 2, shadeBase: 0.56, shadeTip: 0.92,
    });

    return { geo: merge(geos), anchors: [] };
  }

  // Mid: fiddlehead fern cluster — prominent 3D spiral croziers (1.5 turns,
  // tapered tips, warm glyph highlight) plus three arching fronds built on a
  // real tapered rachis with branching leaflet cards in 2 rows per side.
  function buildFiddleFern() {
    var geos = [];

    function coil(ox, oz, height, R, turns, dir, seed, yaw) {
      var Hc = height - R;
      var pts = [];
      var i;
      // rising stem with a gentle S-bend
      for (i = 0; i <= 5; i++) {
        var t = i / 5;
        var sy = t * Hc;
        var bend = Math.sin(t * Math.PI * 0.9) * 0.1 * dir;
        pts.push(new THREE.Vector3(ox + Math.cos(yaw) * bend, sy, oz + Math.sin(yaw) * bend));
      }
      // planar spiral: 1.5 turns shrinking toward the eye
      var steps = 15;
      var cyc = Math.cos(yaw), syw = Math.sin(yaw);
      for (i = 1; i <= steps; i++) {
        var u = i / steps;
        var a = -Math.PI * 0.5 + u * TAU * turns;
        var rad = R * (1 - 0.84 * u);
        var lx = Math.cos(a) * rad * dir;
        var ly = Math.sin(a) * rad;
        pts.push(new THREE.Vector3(
          ox + cyc * lx - Math.sin(yaw) * 0.06 * Math.sin(u * 5 + seed),
          Hc + ly,
          oz + syw * lx + Math.cos(yaw) * 0.06 * Math.sin(u * 5 + seed)
        ));
      }
      var g = sweepGeometry(pts, 18, 4, function (t) {
        return 0.135 * (1 - t * 0.86) * (1 - t * 0.86) + 0.018;
      });
      paint(g, function (x, y, z, c) {
        var ddx = x - ox, ddy = y - Hc;
        var radial = Math.sqrt(ddx * ddx + ddy * ddy);
        var inner = (y > Hc - R * 1.05) ? smoothstep(R * 0.9, R * 0.1, radial) : 0;
        c.copy(LEAF_DARK).lerp(LEAF_MID, 0.22 + inner * 0.55);
        c.lerp(LEAF_LIGHT, inner * inner * 0.7);
        c.lerp(AMBER_TIP, inner * inner * inner * 0.45);
        // spiral stripe shading along the coil
        c.multiplyScalar(0.84 + 0.16 * Math.sin(y * 5.5 + Math.atan2(ddy, ddx) * 3.0 + seed));
        // warm lit highlight band on the upper-facing curl
        c.offsetHSL(0.01, 0.02, 0.05 * Math.pow(inner, 2));
      });
      return g;
    }
    // three croziers of differing radius/height/yaw (R 0.26-0.4)
    geos.push(coil(0.0, 0.0, 2.45, 0.36, 1.5, 1, 0.3, 0.15));
    geos.push(coil(0.3, 0.16, 1.95, 0.42, 1.35, -1, 1.7, 0.9));
    geos.push(coil(-0.24, 0.2, 1.6, 0.28, 1.45, 1, 2.9, -0.7));

    // Three arching fronds on real 3D rachis + branching leaflet cards.
    for (var f = 0; f < 3; f++) {
      var fa = (f / 3) * TAU + 0.55;
      var dx = Math.cos(fa), dz = Math.sin(fa);
      var reach = 1.62 + 0.16 * Math.sin(f * 1.9);
      var rachisPts = [
        new THREE.Vector3(dx * 0.1, 0.02, dz * 0.1),
        new THREE.Vector3(dx * reach * 0.34, 0.74 + 0.08 * f, dz * reach * 0.34),
        new THREE.Vector3(dx * reach * 0.72, 1.1 + 0.05 * f, dz * reach * 0.72),
        new THREE.Vector3(dx * reach, 0.76 + 0.04 * f, dz * reach),
      ];
      var curve = new THREE.CatmullRomCurve3(rachisPts);
      var rachis = sweepGeometry(rachisPts, 6, 3, function (t) { return 0.05 * (1 - t) + 0.012; });
      paint(rachis, function (x, y, z, c) {
        var t = clamp(y / 1.1, 0, 1);
        c.copy(LEAF_DARK).lerp(LEAF_MID, 0.3 + t * 0.55).lerp(LEAF_LIGHT, t * t * 0.4);
      });
      geos.push(rachis);
      // leaflet rows along the rachis: 2 cards per side per station
      for (var st = 0; st < 4; st++) {
        var tt = 0.26 + st * 0.19;
        var p = curve.getPointAt(tt);
        var tangent = curve.getTangentAt(tt);
        var tangYaw = Math.atan2(tangent.x, tangent.z);
        var perp = Math.atan2(-tangent.z, tangent.x);
        for (var side = 0; side < 2; side++) {
          var sideSign = side === 0 ? 1 : -1;
          for (var row = 0; row < 2; row++) {
            var rowT = row === 0 ? 1.0 : 0.72;
            var yawL = perp + (sideSign > 0 ? 0 : Math.PI) + (row === 0 ? -0.45 : -0.9) * sideSign * 0.4;
            var lw = (1.05 - st * 0.1) * rowT;
            var lh = (0.66 - st * 0.055) * rowT;
            var dist = 0.26 * rowT + 0.12;
            addCard(geos, {
              name: (f + st + row) % 4 === 0 ? "frondPale" : "fern",
              x: p.x + Math.cos(perp) * sideSign * dist * 0.72 + dx * row * 0.12,
              y: p.y - 0.16 - row * 0.08,
              z: p.z + Math.sin(perp) * sideSign * dist * 0.72 + dz * row * 0.12,
              w: lw, h: lh,
              yaw: yawL + tangYaw * 0.25, lean: 0.34 + row * 0.2, bend: 0.4,
              rows: 2, twist: sideSign * 0.22, shadeBase: 0.56 + row * 0.06, shadeTip: 0.96,
            });
          }
        }
      }
    }

    // One soft backdrop frond for mass (not the dominant silhouette).
    addCard(geos, {
      name: "frondPale", x: 0.02, y: 0.05, z: 0.0, w: 0.9, h: 1.25,
      yaw: 1.1, lean: 0.24, bend: 0.36, rows: 2, shadeBase: 0.46, shadeTip: 0.82,
    });

    // Geometry-led base rosette (curved blades) instead of a flat sticker.
    for (var rb = 0; rb < 5; rb++) {
      var rba = (rb / 5) * TAU + 0.2;
      geos.push(bladeGeometry({
        baseX: Math.cos(rba) * 0.1, baseZ: Math.sin(rba) * 0.1, baseY: -0.03,
        height: 0.42 + 0.12 * (rb % 2), width: 0.2,
        leanX: Math.cos(rba) * 0.62, leanZ: Math.sin(rba) * 0.62,
        rows: 3, across: 3,
        colorFn: function (t, k, c) {
          c.copy(LEAF_DARK).lerp(LEAF_MID, 0.3 + t * 0.55).lerp(LEAF_LIGHT, t * t * 0.6);
          if (k !== 1) c.multiplyScalar(0.84);
        },
      }));
    }
    return { geo: merge(geos), anchors: [] };
  }

  // Ambient: geometry-led groundcover patch with four archetypes (grass tuft,
  // clover/moss mat, broadleaf rosette, spore stalks) rooted in 3D blades;
  // painted cards are only a small low fringe (no rectangular slabs).
  function buildGroundCover() {
    var geos = [];
    var blade = bladeGeometry;

    // 1. Grass tuft (tall fine blades) at (+0.5, -0.3)
    for (var g = 0; g < 5; g++) {
      var ga = (g / 5) * TAU + 0.3;
      var gh = 0.42 + 0.28 * Math.abs(Math.sin(g * 1.7 + 0.5));
      geos.push(blade({
        baseX: 0.5 + Math.cos(ga) * 0.06, baseZ: -0.3 + Math.sin(ga) * 0.06, baseY: -0.04,
        height: gh, width: 0.085,
        leanX: Math.cos(ga) * (0.2 + 0.1 * Math.sin(g * 2.1)),
        leanZ: Math.sin(ga) * (0.22 + 0.1 * Math.cos(g * 1.3)),
        rows: 3, across: 3,
        colorFn: function (t, k, c) {
          c.copy(REED_DARK).lerp(REED_MID, 0.25 + t * 0.6).lerp(REED_TIP, t * t * 0.65);
          if (k !== 1) c.multiplyScalar(0.84);
        },
      }));
    }

    // 2. Clover / moss mat (broad low rounded leaflets) at (-0.48, +0.32)
    for (var cl = 0; cl < 5; cl++) {
      var ca = (cl / 5) * TAU + 0.9;
      var cr = 0.08 + 0.16 * (cl % 2);
      geos.push(blade({
        baseX: -0.48 + Math.cos(ca) * cr, baseZ: 0.32 + Math.sin(ca) * cr, baseY: -0.02,
        height: 0.16 + 0.05 * (cl % 3), width: 0.17,
        leanX: Math.cos(ca) * 0.24, leanZ: Math.sin(ca) * 0.24,
        rows: 2, across: 3,
        colorFn: function (t, k, c) {
          c.copy(LEAF_DARK).lerp(LEAF_MID, 0.35 + t * 0.45).lerp(LEAF_LIGHT, t * 0.55);
          if (k !== 1) c.multiplyScalar(0.82);
        },
      }));
    }

    // 3. Broadleaf rosette (fewer, wider curved blades) at (-0.42, -0.5)
    for (var br = 0; br < 4; br++) {
      var ba = (br / 4) * TAU + 0.45;
      geos.push(blade({
        baseX: -0.42 + Math.cos(ba) * 0.05, baseZ: -0.5 + Math.sin(ba) * 0.05, baseY: -0.04,
        height: 0.38 + 0.12 * (br % 2), width: 0.19,
        leanX: Math.cos(ba) * 0.36, leanZ: Math.sin(ba) * 0.36,
        rows: 3, across: 3,
        colorFn: function (t, k, c) {
          c.copy(LEAF_DARK).lerp(LEAF_MID, 0.2 + t * 0.55).lerp(LEAF_LIGHT, t * t * 0.72);
          if (k !== 1) c.multiplyScalar(0.82);
        },
      }));
    }

    // 4. Spore stalks (thin stems + pale amber bead heads) at (+0.48, +0.42)
    for (var sp = 0; sp < 3; sp++) {
      var sa = sp * 2.1 + 0.4;
      var sh = 0.44 + 0.16 * (sp % 2);
      var sx = 0.48 + Math.cos(sa) * 0.1, sz = 0.42 + Math.sin(sa) * 0.1;
      var lx = Math.cos(sa) * 0.1, lz = Math.sin(sa) * 0.1;
      geos.push(blade({
        baseX: sx, baseZ: sz, baseY: -0.04, height: sh, width: 0.035,
        leanX: lx, leanZ: lz, rows: 3, across: 2,
        colorFn: function (t, k, c) {
          c.copy(REED_DARK).lerp(CATTAIL, 0.25 + t * 0.5).lerp(CATTAIL_TIP, t * t * 0.4);
        },
      }));
      var bead = new THREE.OctahedronGeometry(0.075, 0);
      bead.scale(1, 1.35, 1);
      paint(bead, function (x, y, z, c) {
        c.copy(BULB_LOW).lerp(BULB_HIGH, clamp((y + 0.08) / 0.18, 0, 0.55) + 0.35);
      });
      bead.translate(sx + lx, sh - 0.03, sz + lz);
      geos.push(bead);
    }

    // Painted fringe cards only: small, low, tucked inside the 3D clumps.
    addCard(geos, {
      name: "grass", x: 0.46, y: -0.03, z: -0.28, w: 0.62, h: 0.42,
      yaw: 0.6, lean: 0.06, bend: 0.16, rows: 2, shadeBase: 0.6, shadeTip: 0.95,
    });
    addCard(geos, {
      name: "grass", x: -0.44, y: -0.03, z: 0.3, w: 0.46, h: 0.3,
      yaw: 1.4, lean: 0.05, bend: 0.1, rows: 2, shadeBase: 0.58, shadeTip: 0.92,
    });
    addCard(geos, {
      name: "grass", x: -0.4, y: -0.03, z: -0.46, w: 0.48, h: 0.36,
      yaw: 2.2, lean: 0.05, bend: 0.12, rows: 2, shadeBase: 0.5, shadeTip: 0.88,
    });
    addCard(geos, {
      name: "grass", x: 0.46, y: -0.03, z: 0.4, w: 0.4, h: 0.3,
      yaw: 3.4, lean: 0.04, bend: 0.1, rows: 2, shadeBase: 0.46, shadeTip: 0.84, flip: true,
    });
    return { geo: merge(geos), anchors: [] };
  }

  // Autumn Grove signature: copper/amber fungal canopy on a leaning snag with
  // bracket shelves climbing the trunk and a copper fan crown.
  function buildAmberFungus() {
    var geos = [];
    var trunk = sweepGeometry([
      new THREE.Vector3(0, -0.3, 0),
      new THREE.Vector3(-0.18, 0.8, 0.04),
      new THREE.Vector3(0.1, 1.7, 0.02),
      new THREE.Vector3(-0.06, 2.5, 0.0),
      new THREE.Vector3(0.08, 3.1, 0.0),
    ], 7, 6, function (t) { return 0.26 * (1 - t) + 0.075; });
    paint(trunk, function (x, y, z, c) {
      var t = clamp(y / 3.1, 0, 1);
      c.copy(BARK_DARK).lerp(COPPER_DARK, 0.35).lerp(BARK_MID, t * 0.55).lerp(COPPER_MID, t * t * 0.4);
      c.multiplyScalar(0.86 + 0.14 * Math.sin(y * 5.0 + Math.atan2(z, x) * 3.0));
    });
    geos.push(trunk);

    // Bracket shelves: half-disc caps fanning out from the trunk.
    var shelves = [
      { y: 0.72, a: 0.5, r: 0.62, tilt: 0.16 }, { y: 1.12, a: 2.3, r: 0.52, tilt: 0.12 },
      { y: 1.55, a: 3.8, r: 0.66, tilt: 0.14 }, { y: 1.98, a: 5.2, r: 0.5, tilt: 0.1 },
      { y: 2.42, a: 1.2, r: 0.56, tilt: 0.12 },
    ];
    for (var i = 0; i < shelves.length; i++) {
      var S = shelves[i];
      var g = new THREE.SphereGeometry(S.r, 7, 3, 0, Math.PI, 0, Math.PI * 0.55);
      g.scale(1, 0.3, 1.1);
      g.rotateZ(-S.tilt);
      g.rotateY(S.a);
      g.translate(Math.cos(S.a) * (S.r * 0.72), S.y, Math.sin(S.a) * (S.r * 0.72));
      (function (seed) {
        paint(g, function (x, y, z, c) {
          c.copy(COPPER_DARK).lerp(COPPER_MID, 0.5 + 0.35 * Math.sin(seed * 2.1)).lerp(COPPER_LIGHT, wobble(seed, y * 2.0) * 0.5);
        });
      })(i);
      geos.push(g);
    }

    // Copper fan crown + hanging copper cards + pale amber frond.
    addCard(geos, {
      name: "copperFan", x: 0.06, y: 2.5, z: 0.0, w: 2.7, h: 2.5,
      yaw: 0.5, lean: 0.3, bend: 0.5, rows: 4, shadeBase: 0.62, shadeTip: 1.0,
    });
    addCard(geos, {
      name: "copperFan", x: 0.06, y: 2.5, z: 0.0, w: 2.4, h: 2.2,
      yaw: 2.2, lean: 0.34, bend: 0.5, rows: 3, shadeBase: 0.56, shadeTip: 0.96,
    });
    addCard(geos, {
      name: "copperFan", x: 0.06, y: 2.45, z: 0.0, w: 2.2, h: 2.1,
      yaw: 4.1, lean: 0.36, bend: 0.5, rows: 3, shadeBase: 0.52, shadeTip: 0.92, flip: true,
    });
    addCard(geos, {
      name: "rosette", x: 0, y: -0.03, z: 0, w: 1.5, h: 0.9,
      yaw: 1.3, lean: 0.05, bend: 0.1, rows: 2, shadeBase: 0.56, shadeTip: 0.92,
    });
    addCard(geos, {
      name: "blossom", x: 0.34, y: 0.3, z: 0.16, w: 0.85, h: 1.0,
      yaw: 0.7, lean: 0.3, bend: 0.2, rows: 3, shadeBase: 0.6, shadeTip: 0.95,
    });
    return { geo: merge(geos), anchors: [] };
  }

  // Luminous Wetlands: floating pad cluster, flat cards on the shallows plus a
  // teal bulb stalk.
  function buildLilyCluster() {
    var geos = [];
    addCard(geos, {
      name: "lilyPad", x: 0, y: 0.02, z: 0, w: 1.5, h: 1.5,
      yaw: 0.3, flat: true, lean: 0.02, bend: 0.04, rows: 2, shadeBase: 0.7, shadeTip: 1.0,
    });
    addCard(geos, {
      name: "lilyPad", x: 0.42, y: 0.02, z: 0.34, w: 1.05, h: 1.05,
      yaw: 2.4, flat: true, lean: 0.03, bend: 0.05, rows: 2, shadeBase: 0.62, shadeTip: 0.96, flip: true,
    });
    // Teal bulb stalk.
    var stem = sweepGeometry([
      new THREE.Vector3(-0.22, 0.02, -0.1),
      new THREE.Vector3(-0.3, 0.34, -0.16),
      new THREE.Vector3(-0.32, 0.62, -0.14),
    ], 3, 4, function (t) { return 0.03 * (1 - t) + 0.014; });
    paint(stem, function (x, y, z, c) { c.copy(REED_DARK).lerp(REED_MID, 0.5); });
    geos.push(stem);
    var bud = bulbGeometry(0.1, 0.26, 6);
    bud.translate(-0.32, 0.6, -0.14);
    paint(bud, function (x, y, z, c) {
      var t = clamp(y / 0.26, 0, 1);
      c.copy(REED_DARK).lerp(new THREE.Color(0x3f9a8c), 0.4 + t * 0.5).lerp(new THREE.Color(0xbdf2e2), t * t * 0.6);
    });
    geos.push(bud);
    return { geo: merge(geos), anchors: [] };
  }

  // Crystal Highlands signature: geode spire cluster — faceted shards with a
  // pale glow gradient and lichen card base.
  function buildGeodeSpire() {
    var geos = [];
    var shards = [
      { x: 0.0, z: 0.0, h: 2.5, r: 0.34, lean: 0.05, a: 0.3, sides: 6 },
      { x: 0.34, z: 0.12, h: 1.75, r: 0.24, lean: 0.34, a: 1.2, sides: 5 },
      { x: -0.32, z: 0.16, h: 1.45, r: 0.22, lean: -0.38, a: 2.6, sides: 5 },
      { x: 0.1, z: -0.34, h: 1.25, r: 0.2, lean: 0.28, a: 4.0, sides: 5 },
      { x: -0.14, z: -0.22, h: 0.9, r: 0.17, lean: -0.3, a: 5.0, sides: 4 },
    ];
    for (var i = 0; i < shards.length; i++) {
      var S = shards[i];
      var g = shardGeometry(S.r, S.h, S.sides);
      g.rotateZ(S.lean);
      g.rotateX(S.lean * 0.5);
      g.rotateY(S.a);
      g.translate(S.x, -0.12, S.z);
      (function (seed, h) {
        paint(g, function (x, y, z, c) {
          var t = clamp((y + 0.12) / h, 0, 1);
          c.copy(CRYSTAL_LOW).lerp(CRYSTAL_MID, 0.25 + t * 0.6).lerp(CRYSTAL_HIGH, smoothstep(0.35, 0.95, t) * 0.85);
          // painted facet bands
          c.multiplyScalar(0.86 + 0.14 * Math.sin((x + z) * 9.0 + seed));
          if (t > 0.6 && seed % 2 === 0) c.lerp(CRYSTAL_GLINT, 0.3);
        });
      })(i, S.h);
      geos.push(g);
    }
    addCard(geos, {
      name: "lichen", x: 0, y: -0.05, z: 0, w: 1.5, h: 0.9,
      yaw: 0.4, lean: 0.04, bend: 0.1, rows: 2, shadeBase: 0.62, shadeTip: 0.96,
    });
    addCard(geos, {
      name: "lichen", x: 0, y: -0.05, z: 0, w: 1.4, h: 0.84,
      yaw: 0.4 + Math.PI * 0.5, lean: -0.04, bend: 0.1, rows: 2, shadeBase: 0.56, shadeTip: 0.92, flip: true,
    });
    return { geo: merge(geos), anchors: [] };
  }

  // Epiphyte merged into the existing rock batch (no extra draw call).
  function buildShelfFungus() {
    var geos = [];
    var defs = [
      { a: 0.4, y: 0.24, r: 0.34, s: 0.9 },
      { a: 1.4, y: 0.42, r: 0.28, s: 0.72 },
      { a: 0.9, y: 0.13, r: 0.3, s: 0.6 },
    ];
    for (var i = 0; i < defs.length; i++) {
      var f = defs[i];
      var g = new THREE.SphereGeometry(f.r * f.s, 6, 3, 0, Math.PI, 0, Math.PI * 0.55);
      g.scale(1, 0.34, 1.15);
      g.rotateY(f.a + Math.PI * 0.5);
      g.translate(Math.cos(f.a) * 0.42, f.y, Math.sin(f.a) * 0.42);
      (function (seed) {
        paint(g, function (x, y, z, c) {
          c.copy(COPPER_DARK).lerp(COPPER_LIGHT, 0.35 + 0.4 * wobble(seed, y * 3.0));
          c.lerp(new THREE.Color(0xf0dcb4), clamp(y * 2.2, 0, 1) * 0.3);
        });
      })(i);
      geos.push(g);
    }
    return { geo: merge(geos), anchors: [] };
  }

  // Hanging moss + bioluminescent wisteria merged into the existing vine batch.
  function buildWisteriaCurtain() {
    var geos = [];
    // Painted hanging vine/moss cards (top-anchored, hanging downward).
    addCard(geos, {
      name: "vine", x: 0.05, y: 0.1 - 2.8, z: 0, w: 1.8, h: 2.8,
      yaw: 0.3, lean: 0.0, bend: 0.16, rows: 3, shadeBase: 0.62, shadeTip: 0.96,
    });
    addCard(geos, {
      name: "moss", x: -0.1, y: 0.08 - 2.4, z: 0.1, w: 1.6, h: 2.4,
      yaw: 1.75, lean: 0.0, bend: 0.2, rows: 3, shadeBase: 0.56, shadeTip: 0.92,
    });

    // Hanging wisteria strand with bells, flipped to hang downward.
    var strand = bladeGeometry({
      baseX: 0.0, baseZ: 0.0,
      height: 2.3, width: 0.11,
      leanX: 0.22, leanZ: 0.1,
      rows: 5, across: 2,
      colorFn: function (t, k, c) {
        c.copy(WISTERIA).lerp(WISTERIA_TIP, (1 - t) * 0.55).lerp(LEAF_DARK, t * 0.45);
        if (k !== 1) c.multiplyScalar(0.82);
      },
    });
    strand.rotateX(Math.PI);
    strand.translate(0, -0.2, 0);
    geos.push(strand);

    for (var i = 0; i < 3; i++) {
      var bell = bulbGeometry(0.07, 0.2, 5);
      bell.rotateX(Math.PI);
      bell.translate(0.16 + i * 0.07, -1.15 - i * 0.48, -0.06 + i * 0.05);
      paint(bell, function (x, y, z, c) {
        c.copy(WISTERIA).lerp(WISTERIA_TIP, 0.6);
        c.offsetHSL(0, 0.04, 0.04 * Math.sin(y * 5.0));
      });
      geos.push(bell);
    }
    return { geo: merge(geos), anchors: [] };
  }

  // ---------- Registry ----------
  var species = [];
  var batches = {};
  var augments = { rock: [], vine: [] };

  function register(spec) {
    species.push(spec);
    return spec;
  }

  function registerBatch(spec, builder, batchOpts) {
    var built = builder();
    var batch = batches[spec.batch];
    if (!batch) {
      batch = batches[spec.batch] = {
        name: spec.batch,
        geometry: null,
        anchors: built.anchors || [],
        material: batchOpts.material || "foliage",
        sway: !!batchOpts.sway,
        capacity: batchOpts.capacity || 24,
        geos: [],
        species: [],
      };
    }
    batch.geos.push(built.geo);
    batch.species.push(spec.name);
    spec.build = builder;
    register(spec);
  }

  function registerAugment(spec, builder, host) {
    var built = builder();
    augments[host].push(built.geo);
    spec.build = builder;
    register(spec);
  }

  // Water-edge guild: reed plumes + cattails along both river banks.
  registerBatch({
    name: "reedPlume",
    kind: "waterEdge",
    batch: "reeds",
    biomeWeights: { river: 1.0, glade: 0.45, ridge: 0.1 },
    regionWeights: { moss: 0.9, crystal: 0.45, autumn: 0.8, wetland: 1.75 },
    scale: [0.9, 1.55],
    spacing: 0.62,
    chance: 0.9,
    count: 3,
    attempts: 8,
    salt: 201,
    sink: 0.1,
    rule: { riverMin: 1.1, riverMax: 4.4, maxSlope: 0.55, maxHeight: 5.0 },
    sway: true,
  }, buildReedClump, { material: "foliage", sway: true, capacity: 64 });

  // Broadleaf wind-bent trees with painted layered canopies (glade edges).
  registerBatch({
    name: "broadleafTree",
    kind: "ground",
    batch: "trees",
    biomeWeights: { glade: 1.0, ridge: 0.35 },
    regionWeights: { moss: 1.4, crystal: 0.25, autumn: 1.55, wetland: 0.7 },
    scale: [1.1, 1.75],
    spacing: 2.1,
    chance: 0.62,
    count: 2,
    attempts: 10,
    salt: 202,
    sink: 0.14,
    rule: { riverMargin: 2.0, maxSlope: 0.55, maxHeight: 8.5 },
    sway: true,
  }, buildBroadleafTree, { material: "foliage", sway: true, capacity: 22 });

  // Pulsing bulb-lantern glow flowers (palette-tinted, halo anchors).
  registerBatch({
    name: "lanternBulb",
    kind: "ground",
    batch: "lanterns",
    biomeWeights: { glade: 1.0, river: 0.4, ridge: 0.3 },
    regionWeights: { moss: 1.05, crystal: 0.4, autumn: 0.95, wetland: 1.65 },
    scale: [0.95, 1.5],
    spacing: 0.85,
    chance: 0.68,
    count: 2,
    attempts: 8,
    salt: 203,
    sink: 0.05,
    rule: { riverMargin: 1.2, maxSlope: 0.65, maxHeight: 9.0 },
    glow: { roles: [0, 1], sizes: [0.62, 0.44] },
  }, buildLanternCluster, { material: "glow", capacity: 32 });

  // Dry-slope guild: crystal succulents + pale lichen (Crystal Highlands).
  registerBatch({
    name: "crystalRosette",
    kind: "drySlope",
    batch: "rosettes",
    biomeWeights: { ridge: 1.0, peak: 0.5, glade: 0.25 },
    regionWeights: { moss: 0.35, crystal: 1.9, autumn: 0.55, wetland: 0.45 },
    scale: [0.8, 1.4],
    spacing: 0.72,
    chance: 0.78,
    count: 3,
    attempts: 8,
    salt: 204,
    sink: 0.16,
    rule: { riverMargin: 2.4, maxSlope: 1.1, maxHeight: 16.0, minSlope: 0.12 },
  }, buildDryRosette, { material: "foliage", capacity: 56 });

  // Giant ribbed riff fans / coral-frond trees.
  registerBatch({
    name: "riffFan",
    kind: "ground",
    batch: "riffFans",
    biomeWeights: { glade: 1.0, ridge: 0.55, river: 0.4 },
    regionWeights: { moss: 1.2, crystal: 0.3, autumn: 1.15, wetland: 0.95 },
    scale: [0.85, 1.35],
    spacing: 2.3,
    chance: 0.58,
    count: 1,
    attempts: 9,
    salt: 206,
    sink: 0.16,
    rule: { riverMargin: 2.2, maxSlope: 0.55, maxHeight: 11.0 },
    sway: true,
  }, buildRiffFan, { material: "foliage", sway: true, capacity: 18 });

  // Mossy Valley / wetland mid layer: fiddlehead ferns.
  registerBatch({
    name: "fiddleFern",
    kind: "ground",
    batch: "fiddleFerns",
    biomeWeights: { glade: 1.0, river: 0.6, ridge: 0.55 },
    regionWeights: { moss: 1.65, crystal: 0.3, autumn: 1.15, wetland: 1.3 },
    scale: [0.95, 1.6],
    spacing: 0.95,
    chance: 0.82,
    count: 4,
    attempts: 8,
    salt: 207,
    sink: 0.12,
    rule: { riverMargin: 1.3, maxSlope: 0.7, maxHeight: 10.5 },
    sway: true,
  }, buildFiddleFern, { material: "foliage", sway: true, capacity: 84 });

  // Ambient carpet: rosette/grass mats everywhere (dense groundcover).
  registerBatch({
    name: "groundCover",
    kind: "ground",
    batch: "groundCover",
    biomeWeights: { glade: 1.0, ridge: 0.9, river: 0.55 },
    regionWeights: { moss: 1.35, crystal: 0.9, autumn: 1.15, wetland: 1.15 },
    scale: [0.9, 1.65],
    spacing: 0.3,
    chance: 0.95,
    count: 18,
    attempts: 8,
    salt: 208,
    sink: 0.03,
    rule: { riverMargin: 0.45, maxSlope: 1.25, maxHeight: 18.0 },
    sway: true,
  }, buildGroundCover, { material: "foliage", sway: true, capacity: 820 });

  // Autumn Grove signature: copper/amber fungal canopy tree.
  registerBatch({
    name: "amberFungus",
    kind: "ground",
    batch: "amberFungus",
    biomeWeights: { glade: 1.0, ridge: 0.6, river: 0.45 },
    regionWeights: { moss: 0.3, crystal: 0.15, autumn: 2.1, wetland: 0.35 },
    scale: [0.8, 1.3],
    spacing: 2.0,
    chance: 0.72,
    count: 2,
    attempts: 9,
    salt: 209,
    sink: 0.14,
    rule: { riverMargin: 1.8, maxSlope: 0.6, maxHeight: 10.5 },
  }, buildAmberFungus, { material: "foliage", capacity: 22 });

  // Luminous Wetlands signature: floating lily pads + teal bulbs.
  registerBatch({
    name: "lilyCluster",
    kind: "waterEdge",
    batch: "lilies",
    biomeWeights: { river: 1.0, glade: 0.25, ridge: 0.0 },
    regionWeights: { moss: 0.25, crystal: 0.15, autumn: 0.25, wetland: 2.2 },
    scale: [0.9, 1.5],
    spacing: 0.9,
    chance: 0.78,
    count: 3,
    attempts: 8,
    salt: 210,
    sink: 0.04,
    rule: { riverMin: 0.4, riverMax: 3.4, maxSlope: 0.8, maxHeight: 1.2 },
  }, buildLilyCluster, { material: "foliage", capacity: 56 });

  // Crystal Highlands signature: geode spire clusters.
  registerBatch({
    name: "geodeSpire",
    kind: "ground",
    batch: "geodes",
    biomeWeights: { glade: 0.7, ridge: 1.0, peak: 0.5 },
    regionWeights: { moss: 0.15, crystal: 2.2, autumn: 0.2, wetland: 0.2 },
    scale: [0.75, 1.3],
    spacing: 1.7,
    chance: 0.7,
    count: 2,
    attempts: 8,
    salt: 211,
    sink: 0.14,
    rule: { riverMargin: 2.2, maxSlope: 0.95, maxHeight: 14.0 },
    glow: { roles: [0], sizes: [0.5] },
  }, buildGeodeSpire, { material: "foliage", capacity: 22 });

  // Epiphytes merged into existing batches.
  registerAugment({
    name: "shelfFungus",
    kind: "epiphyte",
    host: "rock",
    biomeWeights: { glade: 0.6, ridge: 1.0, peak: 0.6, river: 0.3 },
    scale: [0.8, 1.2],
  }, buildShelfFungus, "rock");

  registerAugment({
    name: "wisteriaCurtain",
    kind: "overhead",
    host: "vine",
    biomeWeights: { glade: 1.0, ridge: 0.5 },
    scale: [0.8, 1.2],
  }, buildWisteriaCurtain, "vine");

  // Drifting seed puffs reuse the existing spore point cloud (no draw call).
  register({
    name: "seedPuff",
    kind: "drift",
    batch: null,
    build: null,
    biomeWeights: { glade: 1.0, river: 0.8, ridge: 0.4 },
    scale: [1.0, 1.0],
    size: [1.2, 2.4],
    chance: 0.4,
    count: 1,
    salt: 205,
    drift: { amp: [0.8, 1.6], lift: [1.4, 6.5], role: 3 },
  });

  for (var b in batches) {
    if (Object.prototype.hasOwnProperty.call(batches, b)) {
      batches[b].geometry = merge(batches[b].geos);
      delete batches[b].geos;
    }
  }

  function speciesByName(name) {
    for (var i = 0; i < species.length; i++) {
      if (species[i].name === name) return species[i];
    }
    return null;
  }

  return {
    species: species,
    batches: batches,
    augments: augments,
    speciesByName: speciesByName,
  };
}
