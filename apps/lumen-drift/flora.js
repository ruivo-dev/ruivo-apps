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

  // Broadleaf wind-bent tree: curved trunk, forked branches, painted canopy
  // cards layered over two sculpted crown lobes, hanging moss.
  function buildBroadleafTree() {
    var geos = [];

    var trunk = sweepGeometry([
      new THREE.Vector3(0.0, -0.4, 0.0),
      new THREE.Vector3(0.1, 0.6, 0.03),
      new THREE.Vector3(0.28, 1.35, 0.06),
      new THREE.Vector3(0.4, 2.0, 0.05),
      new THREE.Vector3(0.5, 2.5, 0.0),
    ], 7, 6, function (t) { return 0.2 * (1 - t) * (1 - t) + 0.09 + 0.06 * (1 - t); });
    geos.push(stalkPaint(trunk, 2.8, BARK_DARK, BARK_MID, BARK_LIGHT));

    // Two forked branches reaching into the crown.
    var forkA = sweepGeometry([
      new THREE.Vector3(0.26, 1.45, 0.05),
      new THREE.Vector3(-0.2, 1.85, 0.1),
      new THREE.Vector3(-0.62, 2.25, 0.04),
    ], 4, 5, function (t) { return 0.075 * (1 - t) + 0.025; });
    geos.push(stalkPaint(forkA, 2.3, BARK_DARK, BARK_MID, BARK_LIGHT));
    var forkB = sweepGeometry([
      new THREE.Vector3(0.36, 1.7, 0.04),
      new THREE.Vector3(0.66, 2.1, -0.06),
      new THREE.Vector3(0.84, 2.55, -0.02),
    ], 4, 5, function (t) { return 0.065 * (1 - t) + 0.022; });
    geos.push(stalkPaint(forkB, 2.6, BARK_DARK, BARK_MID, BARK_LIGHT));

    // Three painted canopy clusters at different heights and tilts.
    var crown = [
      { x: 0.28, y: 1.62, z: 0.04, w: 2.5, h: 1.7, yaw: 0.3, tilt: 0.2, name: "canopy", base: 0.58 },
      { x: 0.02, y: 2.22, z: 0.0, w: 2.2, h: 1.5, yaw: 1.85, tilt: -0.1, name: "canopy", base: 0.66 },
      { x: 0.52, y: 2.72, z: 0.02, w: 1.7, h: 1.15, yaw: 2.9, tilt: 0.14, name: "canopy", base: 0.74 },
      { x: 0.3, y: 2.0, z: 0.06, w: 2.3, h: 1.55, yaw: 4.1, tilt: -0.16, name: "frondPale", base: 0.6 },
    ];
    for (var i = 0; i < crown.length; i++) {
      var C = crown[i];
      addCard(geos, {
        name: C.name, x: C.x, y: C.y, z: C.z, w: C.w, h: C.h,
        yaw: C.yaw, lean: 0.12 + C.tilt, bend: 0.38, rows: 3,
        shadeBase: C.base, shadeTip: 0.98,
      });
    }

    // Hanging moss curtain under the canopy.
    addCard(geos, {
      name: "moss", x: 0.1, y: 0.28, z: 0.08, w: 1.5, h: 1.35,
      yaw: 0.6, lean: 0.0, bend: 0.12, rows: 3, shadeBase: 0.6, shadeTip: 0.9,
    });
    // Side sprig cards for a broken, natural outline.
    addCard(geos, {
      name: "blossom", x: 0.62, y: 1.2, z: 0.1, w: 1.0, h: 1.3,
      yaw: 0.9, lean: 0.35, bend: 0.35, rows: 3, shadeBase: 0.62, shadeTip: 0.96,
    });
    addCard(geos, {
      name: "frond", x: -0.4, y: 1.45, z: 0.0, w: 1.15, h: 1.25,
      yaw: 3.5, lean: 0.45, bend: 0.3, rows: 3, shadeBase: 0.58, shadeTip: 0.95,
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

  // Giant ribbed riff fan / coral-frond tree. Trunk + ribbed 3D ribs wrapped
  // in painted fan cards (no banana tubes). Reads as a fan at 64 px.
  function buildRiffFan() {
    var geos = [];
    var trunk = sweepGeometry([
      new THREE.Vector3(0, -0.35, 0),
      new THREE.Vector3(0.16, 0.6, 0.04),
      new THREE.Vector3(0.04, 1.4, 0.0),
      new THREE.Vector3(0.22, 2.0, 0.02),
    ], 5, 6, function (t) { return 0.2 * (1 - t) + 0.085; });
    geos.push(stalkPaint(trunk, 2.2, BARK_DARK, BARK_MID, BARK_LIGHT));

    // Two knee roots.
    for (var k = 0; k < 2; k++) {
      var ka = k * 2.8 + 0.6;
      var knee = sweepGeometry([
        new THREE.Vector3(Math.cos(ka) * 0.08, 0.42, Math.sin(ka) * 0.08),
        new THREE.Vector3(Math.cos(ka) * 0.42, 0.1, Math.sin(ka) * 0.42),
        new THREE.Vector3(Math.cos(ka + 0.25) * 0.72, -0.2, Math.sin(ka + 0.25) * 0.72),
      ], 4, 4, function (t) { return 0.09 * (1 - t) + 0.02; });
      geos.push(stalkPaint(knee, 0.5, BARK_DARK, BARK_MID, BARK_LIGHT));
    }

    // Ribbed fan: 5 painted fan cards sweeping through a 130 degree arc from
    // the crown, alternating heights and one copper accent frond.
    var fans = [
      { yaw: -1.05, w: 2.1, h: 2.5, lean: 0.32, bend: 0.5, name: "fanFrond" },
      { yaw: -0.5, w: 2.35, h: 3.15, lean: 0.26, bend: 0.55, name: "fanFrond" },
      { yaw: 0.05, w: 2.6, h: 3.6, lean: 0.2, bend: 0.6, name: "frondPale" },
      { yaw: 0.58, w: 2.3, h: 3.0, lean: 0.26, bend: 0.55, name: "fanFrond" },
      { yaw: 1.12, w: 2.0, h: 2.4, lean: 0.32, bend: 0.5, name: "frond" },
    ];
    for (var i = 0; i < fans.length; i++) {
      var F = fans[i];
      addCard(geos, {
        name: F.name, x: 0.2, y: 1.82, z: 0.02, w: F.w, h: F.h,
        yaw: F.yaw, lean: F.lean, bend: F.bend, rows: 4,
        shadeBase: 0.6, shadeTip: 1.0,
      });
    }
    // Back-facing fan cards so the fan reads from both directions.
    addCard(geos, {
      name: "fanFrond", x: 0.2, y: 1.82, z: 0.02, w: 2.5, h: 3.2,
      yaw: 0.05 + Math.PI, lean: 0.24, bend: 0.55, rows: 4, shadeBase: 0.52, shadeTip: 0.9, flip: true,
    });
    addCard(geos, {
      name: "fanFrond", x: 0.2, y: 1.82, z: 0.02, w: 2.0, h: 2.6,
      yaw: 0.75 + Math.PI, lean: 0.3, bend: 0.5, rows: 3, shadeBase: 0.5, shadeTip: 0.88, flip: true,
    });
    // Base rosette cards + a moss card at the foot.
    addCard(geos, {
      name: "rosette", x: 0, y: -0.04, z: 0, w: 1.5, h: 0.9,
      yaw: 1.0, lean: 0.04, bend: 0.1, rows: 2, shadeBase: 0.56, shadeTip: 0.92,
    });
    return { geo: merge(geos), anchors: [] };
  }

  // Mid: fiddlehead fern cluster — two spiral croziers + arching fern cards.
  function buildFiddleFern() {
    var geos = [];
    // Spiral fiddlehead coil: r shrinks and winding angle increases with t.
    function coil(ox, oz, height, turns, dir, seed) {
      var pts = [];
      var n = 8;
      for (var i = 0; i <= n; i++) {
        var t = i / n;
        var ang = t * Math.PI * 2 * turns;
        var rad = 0.3 * (1 - t) * (1 - t);
        pts.push(new THREE.Vector3(
          ox + dir * rad * Math.cos(ang) * 0.9,
          0.12 + t * height + rad * Math.sin(ang) * 0.9,
          oz + 0.05 * Math.sin(t * 5 + seed)
        ));
      }
      var g = sweepGeometry(pts, 14, 4, function (t) { return 0.085 * (1 - t * 0.82) + 0.014; });
      paint(g, function (x, y, z, c) {
        var t = clamp((y - 0.1) / height, 0, 1);
        c.copy(LEAF_DARK).lerp(LEAF_MID, 0.3 + t * 0.55).lerp(LEAF_LIGHT, t * t * 0.5);
        c.multiplyScalar(0.86 + 0.14 * Math.sin(y * 9.0 + x * 4.0));
      });
      return g;
    }
    geos.push(coil(0.0, 0.0, 1.35, 1.15, 1, 0.3));
    geos.push(coil(0.22, 0.12, 0.86, 0.95, -1, 1.7));

    // Arching painted fern fronds radiating around the crown.
    for (var i = 0; i < 5; i++) {
      var yaw = (i / 5) * TAU + 0.4;
      addCard(geos, {
        name: i % 2 ? "fern" : "frond", x: 0, y: -0.02, z: 0,
        w: 1.25 + 0.25 * (i % 2), h: 1.55 + 0.4 * wobble(i, 0.3),
        yaw: yaw, lean: 0.42, bend: 0.62, rows: 4, twist: 0.2,
        shadeBase: 0.6, shadeTip: 0.98,
      });
    }
    // Central pale frond for the 64 px silhouette accent.
    addCard(geos, {
      name: "frondPale", x: 0.02, y: 0.0, z: 0.0, w: 1.1, h: 2.0,
      yaw: 0.9, lean: 0.16, bend: 0.3, rows: 4, shadeBase: 0.66, shadeTip: 1.0,
    });
    // Base rosette card.
    addCard(geos, {
      name: "rosette", x: 0, y: -0.04, z: 0, w: 1.3, h: 0.8,
      yaw: 0.7, lean: 0.04, bend: 0.08, rows: 2, shadeBase: 0.56, shadeTip: 0.94,
    });
    return { geo: merge(geos), anchors: [] };
  }

  // Ambient: low groundcover mat — crossed painted rosette + grass cards.
  function buildGroundCover() {
    var geos = [];
    addCard(geos, {
      name: "rosette", x: 0, y: -0.02, z: 0, w: 1.15, h: 0.66,
      yaw: 0.2, lean: 0.03, bend: 0.08, rows: 2, shadeBase: 0.58, shadeTip: 0.94,
    });
    addCard(geos, {
      name: "rosette", x: 0, y: -0.02, z: 0, w: 1.05, h: 0.6,
      yaw: 0.2 + Math.PI * 0.5, lean: -0.03, bend: 0.08, rows: 2, shadeBase: 0.52, shadeTip: 0.9, flip: true,
    });
    addCard(geos, {
      name: "grass", x: 0.1, y: -0.02, z: -0.06, w: 0.9, h: 0.62,
      yaw: 1.25, lean: 0.05, bend: 0.14, rows: 2, shadeBase: 0.6, shadeTip: 0.95,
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
