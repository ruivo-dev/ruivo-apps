/**
 * flora.js — Lumen Drift flora species registry + procedural plant builders.
 *
 * Pure ES module (Three.js is passed in). Placement code (ecosystem.js) never
 * needs to know how a plant is built: it iterates `flora.species`, checks the
 * placement metadata (kind, biome weights, scale range, spacing) and asks the
 * matching instanced batch to draw an instance.
 *
 * Public API
 * ----------
 *   import { createFlora } from "./flora.js";
 *
 *   const flora = createFlora(THREE, { mergeGeoms, paintGeometry });
 *
 *   flora.species        // registry entries, see SPECIES SHAPE below
 *   flora.batches        // { reeds: { geometry, anchors, material, sway, capacity }, ... }
 *   flora.augments       // { rock: [geometry...], vine: [geometry...] }
 *   flora.speciesByName(name)
 *
 * SPECIES SHAPE
 * -------------
 *   {
 *     name: "reedPlume",          // unique id
 *     kind: "waterEdge",          // placement kind: waterEdge | ground | drySlope | drift | epiphyte | overhead
 *     batch: "reeds",             // instanced batch key (or null for augments / drift)
 *     build: fn,                  // geometry builder (null for particle-only species)
 *     biomeWeights: { river: 1, glade: 0.45 },  // rejection weight per world biome
 *     regionWeights: { moss: 1.2, wetland: 0.6 }, // optional z-region affinity
 *     scale: [min, max],          // per-instance scale range
 *     spacing: 0.65,              // minimum distance to other props in the cell
 *     chance: 0.9, count: 2,      // per-cell placement rolls
 *     salt: 201,                  // deterministic RNG stream salt
 *     sink: 0.1,                  // how far the base is embedded into terrain
 *     rule: { riverMin, riverMax, riverMargin, maxSlope, maxHeight, valleyOnly },
 *     glow: { roles: [2, 0], sizes: [1.8, 1.3] },  // optional halo anchors
 *     sway: true,                 // wind sway in the vertex shader
 *   }
 *
 * Budget: 4 new instanced batches (reeds, trees, lanterns, rosettes) plus
 * geometry merged into the existing rock and vine batches, so the added draw
 * calls are +4. New geometry is intentionally low-poly (a handful of strips
 * and cones per plant).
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

  var TAU = Math.PI * 2;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  // ---------- Flora palette (earthy gouache; the live palette tints it) ----------
  var REED_DARK = new THREE.Color(0x4a5c40);
  var REED_MID = new THREE.Color(0x9aa862);
  var REED_TIP = new THREE.Color(0xe8dfa4);
  var CATTAIL = new THREE.Color(0x8a5a3c);
  var CATTAIL_TIP = new THREE.Color(0xd8a06a);

  var LEAF_DARK = new THREE.Color(0x3f5a44);
  var LEAF_MID = new THREE.Color(0x7fa05e);
  var LEAF_LIGHT = new THREE.Color(0xc8d68a);
  var BARK_DARK = new THREE.Color(0x5c4030);
  var BARK_LIGHT = new THREE.Color(0xb98a67);
  var MOSS_PALE = new THREE.Color(0x9fb48a);

  var BULB_LOW = new THREE.Color(0x9c8f8f);
  var BULB_HIGH = new THREE.Color(0xffffff);

  var CRYSTAL_LOW = new THREE.Color(0x8a7a9a);
  var CRYSTAL_HIGH = new THREE.Color(0xf2dce0);
  var DRY = new THREE.Color(0xb59a6a);

  var FUNGUS_CREAM = new THREE.Color(0xf0dfb8);
  var FUNGUS_SHADE = new THREE.Color(0xc0a070);

  var WISTERIA = new THREE.Color(0xc8a8d8);
  var WISTERIA_TIP = new THREE.Color(0xf2e6ff);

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
          y + (1 - Math.abs(v * 2)) * 0.045 * Math.sin(t * Math.PI),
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

  // Irregular leaf disc (canvas for layered canopies).
  function leafDisc(radius, seed) {
    var g = new THREE.CircleGeometry(radius, 6);
    var pos = g.getAttribute("position");
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i);
      var y = pos.getY(i);
      var j = 1 + 0.24 * Math.sin(x * 7.1 + y * 5.3 + seed) + 0.12 * Math.sin(y * 9.7 - seed);
      pos.setXY(i, x * j, y * j * 0.7);
    }
    paint(g, function (x, y, z, c) {
      var t = clamp(Math.sqrt(x * x + y * y) / radius, 0, 1);
      c.copy(LEAF_DARK).lerp(LEAF_MID, 0.35 + t * 0.5).lerp(LEAF_LIGHT, (1 - t) * 0.4);
      c.offsetHSL(0.012 * Math.sin(seed), 0.02, 0.035 * Math.sin(seed * 2.1));
    });
    return g;
  }

  function bulbGeometry(radius, height) {
    var profile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(radius * 0.72, height * 0.18),
      new THREE.Vector2(radius, height * 0.52),
      new THREE.Vector2(radius * 0.55, height * 0.86),
      new THREE.Vector2(0.0, height),
    ];
    var g = new THREE.LatheGeometry(profile, 5);
    paint(g, function (x, y, z, c) {
      var t = clamp(y / height, 0, 1);
      c.copy(BULB_LOW).lerp(BULB_HIGH, t * 0.9);
      c.multiplyScalar(0.9 + 0.1 * Math.sin(Math.atan2(z, x) * 6.0));
    });
    return g;
  }

  // ---------- Species builders ----------
  function buildReedClump() {
    var geos = [];
    var blades = [
      { baseX: 0.0, baseZ: 0.0, height: 2.1, width: 0.16, leanX: -0.16, leanZ: 0.1 },
      { baseX: 0.1, baseZ: 0.06, height: 1.55, width: 0.13, leanX: 0.2, leanZ: 0.14 },
      { baseX: -0.09, baseZ: 0.05, height: 1.8, width: 0.14, leanX: 0.1, leanZ: -0.18 },
      { baseX: 0.05, baseZ: -0.09, height: 1.25, width: 0.11, leanX: -0.12, leanZ: -0.1 },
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
            if (k !== 1) c.multiplyScalar(0.85);
            c.offsetHSL(0, 0.02, 0.02 * Math.sin(seed * 3.1));
          },
        }));
      })(blades[i], i);
    }

    // Cattail: one stalk with a warm brown plume.
    var stalk = new THREE.CylinderGeometry(0.018, 0.032, 1.85, 4);
    stalk.translate(0.02, 0.925, 0.02);
    paint(stalk, function (x, y, z, c) {
      c.copy(REED_DARK).lerp(REED_MID, clamp(y / 1.85, 0, 1) * 0.7);
    });
    geos.push(stalk);

    var plume = new THREE.CylinderGeometry(0.075, 0.095, 0.42, 6);
    plume.translate(0.02, 1.85, 0.02);
    paint(plume, function (x, y, z, c) {
      var t = clamp((y - 1.64) / 0.42, 0, 1);
      c.copy(CATTAIL).lerp(CATTAIL_TIP, t * 0.6);
    });
    geos.push(plume);

    var tip = new THREE.ConeGeometry(0.028, 0.18, 4);
    tip.translate(0.02, 2.14, 0.02);
    paint(tip, function (x, y, z, c) { c.copy(REED_TIP); });
    geos.push(tip);

    return { geo: merge(geos), anchors: [] };
  }

  function buildBroadleafTree() {
    var geos = [];

    var trunkPts = [
      new THREE.Vector3(0.0, -0.1, 0.0),
      new THREE.Vector3(0.09, 0.62, 0.03),
      new THREE.Vector3(0.22, 1.35, 0.06),
      new THREE.Vector3(0.38, 2.0, 0.05),
      new THREE.Vector3(0.46, 2.45, 0.0),
    ];
    var trunk = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(trunkPts), 6, 0.105, 5, false);
    paint(trunk, function (x, y, z, c) {
      var t = clamp((y + 0.1) / 2.55, 0, 1);
      c.copy(BARK_DARK).lerp(BARK_LIGHT, t * 0.85);
      c.multiplyScalar(0.86 + 0.14 * Math.sin(y * 8.0 + x * 5.0));
    });
    geos.push(trunk);

    var branchPts = [
      new THREE.Vector3(0.2, 1.3, 0.05),
      new THREE.Vector3(-0.28, 1.7, 0.1),
      new THREE.Vector3(-0.52, 2.05, 0.04),
    ];
    var branch = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(branchPts), 4, 0.045, 4, false);
    paint(branch, function (x, y, z, c) {
      c.copy(BARK_DARK).lerp(BARK_LIGHT, clamp(y / 2.2, 0, 1));
    });
    geos.push(branch);

    // Layered wind-bent canopy: crossed leaf discs at three heights.
    var layers = [
      { y: 1.85, r: 1.05, tilt: 0.28, rot: 0.3, seed: 1.3 },
      { y: 2.35, r: 0.78, tilt: -0.16, rot: 1.2, seed: 2.7 },
      { y: 2.78, r: 0.5, tilt: 0.12, rot: 2.1, seed: 4.1 },
    ];
    for (var i = 0; i < layers.length; i++) {
      var L = layers[i];
      for (var k = 0; k < 2; k++) {
        var disc = leafDisc(L.r, L.seed + k * 1.7);
        disc.rotateX(-Math.PI / 2 + L.tilt * (k === 0 ? 1 : -0.6));
        disc.rotateY(L.rot + k * Math.PI / 2);
        disc.translate(0.3 + Math.sin(L.seed) * 0.1, L.y, 0.04);
        geos.push(disc);
      }
    }

    // Hanging moss curtain under the canopy.
    for (var m = 0; m < 2; m++) {
      geos.push(bladeGeometry({
        baseX: 0.1 + m * 0.28, baseZ: 0.1 - m * 0.16,
        height: 0.85 + m * 0.35, width: 0.1,
        leanX: 0.06, leanZ: -0.04,
        rows: 3, across: 2,
        colorFn: function (t, k, c) {
          c.copy(MOSS_PALE).lerp(LEAF_MID, t * 0.5);
          c.lerp(LEAF_LIGHT, (1 - t) * 0.25);
          if (k !== 1) c.multiplyScalar(0.9);
        },
      }));
    }

    return { geo: merge(geos), anchors: [] };
  }

  function buildLanternCluster() {
    var geos = [];
    var bulbs = [
      { x: 0.0, z: 0.0, h: 1.15, s: 1.0 },
      { x: 0.3, z: 0.12, h: 0.82, s: 0.8 },
      { x: -0.24, z: -0.1, h: 0.62, s: 0.66 },
    ];
    var anchors = [];
    for (var i = 0; i < bulbs.length; i++) {
      var b = bulbs[i];
      var stem = new THREE.CylinderGeometry(0.014, 0.024, b.h, 3);
      stem.translate(b.x, b.h * 0.5, b.z);
      paint(stem, function (x, y, z, c) {
        c.copy(REED_DARK).lerp(LEAF_MID, clamp(y / 1.2, 0, 1) * 0.6);
      });
      geos.push(stem);

      var bulb = bulbGeometry(0.115 * b.s, 0.24 * b.s);
      bulb.translate(b.x, b.h, b.z);
      geos.push(bulb);
      anchors.push(new THREE.Vector3(b.x, b.h + 0.16 * b.s, b.z));

      var bract = bladeGeometry({
        baseX: b.x, baseZ: b.z,
        height: 0.3, width: 0.09,
        leanX: 0.12 * (i === 1 ? -1 : 1), leanZ: 0.08,
        rows: 2, across: 2,
        colorFn: function (t, k, c) {
          c.copy(LEAF_DARK).lerp(LEAF_MID, 0.4 + t * 0.5);
        },
      });
      bract.translate(0, b.h * 0.42, 0);
      geos.push(bract);
    }
    return { geo: merge(geos), anchors: anchors };
  }

  function buildDryRosette() {
    var geos = [];

    // Crystal-like succulent: faceted cones fanning out of a common base.
    for (var i = 0; i < 5; i++) {
      var a = (i / 5) * TAU + 0.35;
      var h = 0.5 + 0.24 * Math.sin(i * 2.1 + 0.7);
      var cone = new THREE.ConeGeometry(0.07, h, 4);
      cone.translate(0, h * 0.5, 0);
      cone.rotateZ(0.5 + 0.16 * Math.sin(i));
      cone.rotateY(a);
      cone.translate(Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05);
      (function (seed, height) {
        paint(cone, function (x, y, z, c) {
          var t = clamp(y / height, 0, 1);
          c.copy(CRYSTAL_LOW).lerp(CRYSTAL_HIGH, t * 0.9);
          c.lerp(DRY, (1 - t) * 0.35);
          c.offsetHSL(0.01 * Math.sin(seed), 0.03, 0.02 * Math.sin(seed * 3.0));
        });
      })(i, h);
      geos.push(cone);
    }

    // Spiky dry rosette blades.
    for (var k = 0; k < 6; k++) {
      var ang = (k / 6) * TAU + 0.2;
      geos.push(bladeGeometry({
        baseX: 0, baseZ: 0,
        height: 0.34 + 0.12 * Math.sin(k * 1.7),
        width: 0.07,
        leanX: Math.cos(ang) * 0.28, leanZ: Math.sin(ang) * 0.28,
        rows: 2, across: 2,
        colorFn: function (t, idx, c) {
          c.copy(LEAF_DARK).lerp(DRY, 0.35 + t * 0.45).lerp(LEAF_LIGHT, t * 0.25);
        },
      }));
    }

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
      var positions = [];
      var cols = [];
      var c = new THREE.Color();
      var ox = Math.cos(f.a) * 0.34;
      var oz = Math.sin(f.a) * 0.34;
      // Fan of 4 triangles sweeping outward from the rock surface.
      for (var t = 0; t < 4; t++) {
        var a0 = f.a - 0.55 + (t / 4) * 1.1;
        var a1 = f.a - 0.55 + ((t + 1) / 4) * 1.1;
        positions.push(ox * 0.5, f.y, oz * 0.5);
        positions.push(ox + Math.cos(a0) * f.r * f.s, f.y + 0.05 * Math.sin(t), oz + Math.sin(a0) * f.r * f.s);
        positions.push(ox + Math.cos(a1) * f.r * f.s, f.y + 0.05 * Math.sin(t + 1), oz + Math.sin(a1) * f.r * f.s);
        for (var v = 0; v < 3; v++) {
          c.copy(FUNGUS_SHADE).lerp(FUNGUS_CREAM, v === 0 ? 0.25 : 0.85);
          c.offsetHSL(0, 0.02, 0.03 * Math.sin(i * 2.3 + v));
          cols.push(c.r, c.g, c.b);
        }
      }
      var g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
      g.computeVertexNormals();
      geos.push(g);
    }
    return { geo: merge(geos), anchors: [] };
  }

  // Hanging moss + bioluminescent wisteria merged into the existing vine batch.
  function buildWisteriaCurtain() {
    var geos = [];

    var strand = bladeGeometry({
      baseX: 0.22, baseZ: -0.12,
      height: 2.3, width: 0.09,
      leanX: 0.18, leanZ: 0.1,
      rows: 5, across: 2,
      colorFn: function (t, k, c) {
        c.copy(WISTERIA).lerp(WISTERIA_TIP, (1 - t) * 0.55).lerp(LEAF_DARK, t * 0.35);
        if (k !== 1) c.multiplyScalar(0.88);
      },
    });
    // Hang downward from the anchor instead of growing up.
    strand.rotateX(Math.PI);
    strand.translate(0, -0.2, 0);
    geos.push(strand);

    for (var i = 0; i < 2; i++) {
      var bell = new THREE.ConeGeometry(0.045, 0.11, 3);
      bell.rotateX(Math.PI);
      bell.translate(0.24 + i * 0.06, -1.2 - i * 0.55, -0.1 + i * 0.05);
      paint(bell, function (x, y, z, c) {
        c.copy(WISTERIA).lerp(WISTERIA_TIP, 0.7);
        c.offsetHSL(0, 0.04, 0.04 * Math.sin(y * 5.0));
      });
      geos.push(bell);
    }

    for (var m = 0; m < 2; m++) {
      var moss = bladeGeometry({
        baseX: -0.18 + m * 0.12, baseZ: 0.14 - m * 0.1,
        height: 1.1 + m * 0.5, width: 0.08,
        leanX: -0.06, leanZ: 0.05,
        rows: 3, across: 2,
        colorFn: function (t, k, c) {
          c.copy(MOSS_PALE).lerp(LEAF_MID, t * 0.55);
          if (k !== 1) c.multiplyScalar(0.9);
        },
      });
      moss.rotateX(Math.PI);
      moss.translate(0, -0.15, 0);
      geos.push(moss);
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
    regionWeights: { moss: 0.9, crystal: 0.5, autumn: 0.8, wetland: 1.5 },
    scale: [0.8, 1.45],
    spacing: 0.65,
    chance: 0.85,
    count: 2,
    attempts: 8,
    salt: 201,
    sink: 0.1,
    rule: { riverMin: 1.1, riverMax: 4.3, maxSlope: 0.5, maxHeight: 5.0 },
    sway: true,
  }, buildReedClump, { material: "foliage", sway: true, capacity: 36 });

  // Broadleaf wind-bent trees with layered canopies (glade edges).
  registerBatch({
    name: "broadleafTree",
    kind: "ground",
    batch: "trees",
    biomeWeights: { glade: 1.0, ridge: 0.3 },
    regionWeights: { moss: 1.2, crystal: 0.35, autumn: 1.5, wetland: 0.7 },
    scale: [0.9, 1.45],
    spacing: 2.1,
    chance: 0.6,
    count: 2,
    attempts: 10,
    salt: 202,
    sink: 0.14,
    rule: { riverMargin: 2.4, maxSlope: 0.52, maxHeight: 8.5 },
    sway: true,
  }, buildBroadleafTree, { material: "foliage", sway: true, capacity: 18 });

  // Pulsing bulb-lantern glow flowers (palette-tinted, halo anchors).
  registerBatch({
    name: "lanternBulb",
    kind: "ground",
    batch: "lanterns",
    biomeWeights: { glade: 1.0, river: 0.4, ridge: 0.25 },
    regionWeights: { moss: 1.0, crystal: 0.5, autumn: 1.0, wetland: 1.5 },
    scale: [0.8, 1.35],
    spacing: 0.85,
    chance: 0.65,
    count: 2,
    attempts: 8,
    salt: 203,
    sink: 0.05,
    rule: { riverMargin: 1.2, maxSlope: 0.6, maxHeight: 9.0 },
    glow: { roles: [2, 0, 1], sizes: [1.9, 1.4, 1.1] },
  }, buildLanternCluster, { material: "glow", capacity: 28 });

  // Dry-slope guild: crystal succulents + spiky rosettes.
  registerBatch({
    name: "crystalRosette",
    kind: "drySlope",
    batch: "rosettes",
    biomeWeights: { ridge: 1.0, peak: 0.5, glade: 0.25 },
    regionWeights: { moss: 0.5, crystal: 1.6, autumn: 0.7, wetland: 0.6 },
    scale: [0.7, 1.3],
    spacing: 0.75,
    chance: 0.7,
    count: 2,
    attempts: 8,
    salt: 204,
    sink: 0.16,
    rule: { riverMargin: 2.6, maxSlope: 1.1, maxHeight: 16.0, minSlope: 0.18 },
  }, buildDryRosette, { material: "foliage", capacity: 36 });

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
    size: [1.5, 3.0],
    chance: 0.55,
    count: 2,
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
