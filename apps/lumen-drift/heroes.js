/**
 * heroes.js - Lumen Drift hero flora family (v0.42 model overhaul).
 *
 * One shape language at three scales, registered through the same species
 * registry flora.js uses:
 *
 *   parasolTree   hero    ~8-11 units tall, ink-warm rim, 4 glow anchors
 *   parasolSapling mid    ~2-4 units, one canopy, 1 glow anchor
 *   lumenTuft     ambient ~0.4-0.8 units, no glow
 *
 * The hero parasol is no longer a solid faceted umbrella: a real branch
 * scaffold (5 curved limbs + twigs + branch collars) carries 15-17 separate
 * drooping, scalloped canopy pads per tree, each with a dark warm underside,
 * radial rib strips, a rolled rim and painted leaf-fringe cards. Gaps between
 * pads show sky and branches; upper tiers are open fans. The S-curve trunk has
 * buttress roots, bark ridges and painted moss/bark patch cards. Lantern bells
 * are lathed 3D teardrops with an inner glow core and hanging threads.
 *
 * Public API
 * ----------
 *   import { createHeroes } from "./heroes.js";
 *   const heroes = createHeroes(THREE, { mergeGeoms, paintGeometry, cards });
 *   // heroes.species  registry entries (same shape as flora.js species)
 *   // heroes.batches  { parasolTree: {...}, ... } (same shape as flora batches)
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
  function wobble(seed, x) {
    return Math.sin(seed * 12.9898 + x * 78.233) * 0.5 + 0.5;
  }

  // ---------- Gouache palette ----------
  var CANOPY_DEEP = new THREE.Color(0x1f4233);
  var CANOPY_MID = new THREE.Color(0x437347);
  var CANOPY_LIGHT = new THREE.Color(0x7fa357);
  var CANOPY_RIM = new THREE.Color(0xd6cd88);
  var CANOPY_OCHRE = new THREE.Color(0xb8843f);
  var UNDER_DARK = new THREE.Color(0x2a2422);
  var UNDER_WARM = new THREE.Color(0x6b4c3a);
  var UNDER_GLOW = new THREE.Color(0x9b6a4c);

  var BARK_DARK = new THREE.Color(0x33271f);
  var BARK_MID = new THREE.Color(0x6f4f38);
  var BARK_LIGHT = new THREE.Color(0xb98d62);
  var BARK_MOSS = new THREE.Color(0x4f6a45);

  var BELL_DEEP = new THREE.Color(0xc2674f);
  var BELL_LIGHT = new THREE.Color(0xf6c98a);
  var BULB_LOW = new THREE.Color(0xb57a62);
  var BULB_HIGH = new THREE.Color(0xffe9bf);

  var TUFT_DARK = new THREE.Color(0x3d5a3a);
  var TUFT_MID = new THREE.Color(0x7e9a54);
  var TUFT_TIP = new THREE.Color(0xd6cf90);

  // Extra hero palette entries used by the pad/rib builders.
  var COLLAR_SHADE = new THREE.Color(0x4a3a30);
  var _c = new THREE.Color();

  // ---------- Tapered swept tube (limbs, roots, ribs, threads) ----------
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

  function barkPaint(g, height) {
    paint(g, function (x, y, z, c) {
      var t = clamp((y + 0.4) / (height + 0.4), 0, 1);
      var ang = Math.atan2(z, x);
      c.copy(BARK_DARK).lerp(BARK_MID, 0.12 + t * 0.78).lerp(BARK_LIGHT, t * t * 0.5);
      c.lerp(CANOPY_DEEP, (1 - t) * 0.28);
      // warm/cool bark ridge stripes + moss flecks low on the trunk
      c.multiplyScalar(0.86 + 0.16 * Math.sin(y * 2.6 + ang * 5.0));
      c.lerp(BARK_MOSS, smoothstep(0.35, 1, Math.sin(y * 3.1 + ang * 2.0) * 0.5 + 0.5) * (1 - t) * 0.45);
    });
    return g;
  }

  // ---------- Canopy pad: a drooping scalloped sector of one tier ----------
  // Each pad is its own curved mesh with top wash, warm dark underside, rolled
  // rim and baked radial gill shading. Several pads overlap around a tier hub.
  var PAD_T = [0.03, 0.42, 0.76, 1.0, 1.05];
  var PAD_NA = 7;

  function padPoint(P, t, f, forRib) {
    var th = P.a0 + P.arc * f;
    var edgeK = smoothstep(0.25, 1, t) * smoothstep(0.25, 1, t);
    var lob = 1 + P.scallop * Math.cos(P.lobes * f * TAU + P.phase) * edgeK;
    var r = P.R * t * lob;
    var droopK = 1 + 0.26 * Math.cos(P.lobes * f * TAU + P.phase + 0.5) * edgeK;
    var y = P.H * (1 - t * t) - P.droop * Math.pow(t, 2.6) * droopK;
    y += P.tiltX * Math.cos(th) * t * P.R * 0.17 + P.tiltZ * Math.sin(th) * t * P.R * 0.17;
    if (t > 1) y -= (t - 1) * P.droop * 1.45;
    var thick = 0.04 + P.thickness * Math.pow(Math.min(t, 1), 1.35) + (t > 1 ? (t - 1) * P.thickness * 1.8 : 0);
    var off = forRib ? -(thick + 0.03 + 0.035 * Math.sin(f * Math.PI)) : 0;
    return {
      x: P.cx + Math.cos(th) * r,
      y: P.cy + y + off,
      z: P.cz + Math.sin(th) * r,
      th: th,
      f: f,
      t: t,
      thick: thick,
      lob: lob,
    };
  }

  function padGeometry(P) {
    var pos = [], col = [], idx = [];
    var c = new THREE.Color();
    var rings = PAD_T.length;
    var na = PAD_NA;
    var r, s, side;
    // pass 0 = top, pass 1 = underside
    for (side = 0; side < 2; side++) {
      var base = pos.length / 3;
      for (r = 0; r < rings; r++) {
        var t = PAD_T[r];
        for (s = 0; s <= na; s++) {
          var f = s / na;
          var p = padPoint(P, t, f, false);
          var y = p.y - (side === 0 ? 0 : p.thick);
          pos.push(p.x, y, p.z);
          var lobeWave = 0.5 + 0.5 * Math.cos(P.lobes * f * TAU + P.phase);
          if (side === 0) {
            // Top: deep hub -> sage body -> sunlit ochre rim, with a dark
            // radial rib shadow between lobes for a hand-painted fan read.
            c.copy(CANOPY_DEEP).lerp(CANOPY_MID, 0.1 + 0.7 * smoothstep(0.08, 0.8, t));
            c.lerp(CANOPY_LIGHT, smoothstep(0.55, 1.0, t) * 0.5 * (0.5 + 0.5 * lobeWave));
            c.lerp(CANOPY_OCHRE, smoothstep(0.78, 1.02, t) * 0.26 * lobeWave);
            c.lerp(CANOPY_RIM, smoothstep(0.94, 1.07, t) * 0.32 * lobeWave);
            // dark radial rib shadows fanning from the hub
            c.multiplyScalar(0.72 + 0.3 * Math.abs(Math.cos(P.lobes * f * TAU * 0.5 + P.phase * 0.5)));
            c.multiplyScalar(0.86 + 0.14 * Math.sin(f * P.lobes * TAU * 2 + P.phase));
            c.lerp(P.tint || CANOPY_MID, P.tintAmt || 0);
          } else {
            // Underside: warm bounce near the rim, deep teal-umber at the hub
            c.copy(UNDER_WARM).lerp(UNDER_GLOW, 0.22 + 0.5 * smoothstep(0.2, 1, t));
            c.lerp(UNDER_DARK, smoothstep(0.75, 0.05, t) * 0.72);
            // gill stripes fanning from the hub
            c.multiplyScalar(0.8 + 0.2 * Math.cos(P.lobes * f * TAU * 3.0 + P.phase));
            c.offsetHSL(0.006 * Math.sin(p.th * 3 + P.phase), 0.01, 0.03 * Math.sin(p.th * 5 + t * 6));
          }
          c.offsetHSL(0.008 * Math.sin(p.th * 3 + P.phase), 0.015, 0.025 * Math.sin(p.th * 5 + t * 7 + P.phase));
          col.push(c.r, c.g, c.b);
        }
      }
      for (r = 0; r < rings - 1; r++) {
        for (s = 0; s < na; s++) {
          var a = base + r * (na + 1) + s;
          var b = a + 1;
          var e = a + na + 1;
          var f2 = e + 1;
          if (side === 0) idx.push(a, b, e, b, f2, e);
          else idx.push(a, e, b, b, e, f2);
        }
      }
    }
    // rolled rim seal between top outer ring and underside outer ring
    var topRim = (rings - 1) * (na + 1);
    var underBase = rings * (na + 1);
    var underRim = underBase + (rings - 1) * (na + 1);
    for (s = 0; s < na; s++) {
      var t0 = topRim + s, t1 = t0 + 1;
      var u0 = underRim + s, u1 = u0 + 1;
      idx.push(t0, u0, t1, t1, u0, u1);
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // Raised rib strip under a pad following its own droop curve.
  function padRibGeometry(P, fCenter, widthF) {
    var rows = 5;
    var pos = [], col = [], idx = [];
    var r, k;
    for (r = 0; r < rows; r++) {
      var t = 0.06 + (0.97 - 0.06) * (r / (rows - 1));
      for (k = 0; k < 2; k++) {
        var f = clamp(fCenter + (k === 0 ? -widthF : widthF) * (1 - 0.55 * t), 0.02, 0.98);
        var p = padPoint(P, t, f, true);
        var lip = k === 1 ? -0.045 * (1 - 0.5 * t) : 0;
        pos.push(p.x, p.y + lip, p.z);
        _c.copy(UNDER_WARM).lerp(UNDER_DARK, 0.35 + t * 0.3).lerp(CANOPY_MID, t * 0.18);
        _c.offsetHSL(0, 0.02, (k === 0 ? -0.06 : 0.05) + 0.025 * wobble(P.phase, t));
        col.push(_c.r, _c.g, _c.b);
      }
    }
    for (r = 0; r < rows - 1; r++) {
      var a = r * 2, b = a + 2;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // Build a full tier of pads + ribs for one canopy tier spec.
  function addTier(geos, T, tierIndex) {
    var n = T.pads;
    var arc = T.arc || (TAU / n) * 1.08;
    var rot = T.rot || 0;
    for (var i = 0; i < n; i++) {
      if (T.skip !== undefined && i === T.skip) continue;
      var seed = T.seed + i * 2.37;
      var wob = wobble(seed, 0.37);
      // upper tiers open up: every pad is its own fan lobe with gaps
      var spread = T.open ? 1.14 : 1.0;
      var a0 = rot + (i / n) * TAU - (arc * spread) * 0.5 + (wob - 0.5) * 0.18;
      var P = {
        cx: T.cx + Math.cos(a0 + arc * 0.5) * (T.R * 0.1) + (wob - 0.5) * 0.24,
        cy: T.y + (wobble(seed, 1.7) - 0.5) * 0.32 + (T.open ? (i % 2 ? 0.16 : -0.1) : 0),
        cz: T.cz + Math.sin(a0 + arc * 0.5) * (T.R * 0.1) + (wobble(seed, 2.9) - 0.5) * 0.24,
        R: T.R * (0.64 + 0.26 * wobble(seed, 4.1)),
        H: T.H * (0.82 + 0.3 * wobble(seed, 5.3)),
        droop: T.droop * (0.8 + 0.35 * wobble(seed, 6.1)),
        arc: arc * spread,
        a0: a0,
        lobes: 3,
        scallop: 0.14 + 0.05 * wobble(seed, 7.3),
        phase: seed * 1.9,
        thickness: T.thickness || 0.11,
        tiltX: (wobble(seed, 8.7) - 0.5) * 1.4,
        tiltZ: (wobble(seed, 9.9) - 0.5) * 1.4,
        tint: tierIndex === 2 ? CANOPY_LIGHT : (i % 3 === 0 ? CANOPY_OCHRE : CANOPY_MID),
        tintAmt: i % 3 === 0 ? 0.1 : 0.04,
      };
      geos.push(padGeometry(P));
      // two raised underside rib strips per pad
      geos.push(padRibGeometry(P, 0.3, 0.055));
      geos.push(padRibGeometry(P, 0.72, 0.05));
      // painted leaf cluster fanning off the pad crown for a leafy, authored
      // top surface (breaks up the sculpted pad sheet).
      var midA = a0 + arc * 0.5;
      addCard(geos, {
        name: (i + tierIndex) % 3 === 0 ? "canopy" : "leafCluster",
        x: P.cx + Math.cos(midA) * P.R * 0.34,
        y: P.cy + P.H * 0.16,
        z: P.cz + Math.sin(midA) * P.R * 0.34,
        w: P.R * 1.15, h: P.R * 0.82,
        yaw: Math.PI * 0.5 - midA + (wob - 0.5) * 0.5,
        lean: 0.36, bend: 0.16, rows: 3, twist: (wob - 0.5) * 0.4,
        shadeBase: 0.58, shadeTip: 0.96,
      });
    }
  }

  // A tapered blade leaf (rows along a leaning spine, 3 across for a ridge).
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

  // 3D teardrop lantern bell with scalloped lip and warm inner glow core.
  function lanternBell(geos, r, h, x, y, z) {
    var profile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(r * 0.3, h * 0.08),
      new THREE.Vector2(r * 0.78, h * 0.3),
      new THREE.Vector2(r, h * 0.56),
      new THREE.Vector2(r * 0.86, h * 0.76),
      new THREE.Vector2(r * 0.5, h * 0.93),
      new THREE.Vector2(0.0, h),
    ];
    var bell = new THREE.LatheGeometry(profile, 9);
    paint(bell, function (px, py, pz, c) {
      var t = clamp(py / h, 0, 1);
      var ang = Math.atan2(pz, px);
      // warm glowing belly fading to deeper copper hood and a scalloped lip
      c.copy(BELL_DEEP).lerp(BELL_LIGHT, smoothstep(0.06, 0.72, 1 - Math.abs(t - 0.42) * 1.8));
      c.lerp(BULB_HIGH, smoothstep(0.25, 0.55, t) * 0.35);
      // petal ribs at the lip
      c.multiplyScalar(0.84 + 0.16 * Math.cos(ang * 7.0));
      c.offsetHSL(0, 0, 0.04 * Math.sin(ang * 3 + t * 5));
    });
    bell.translate(x, y, z);
    geos.push(bell);
    // inner glow core (visible through the open lip from below)
    var core = new THREE.SphereGeometry(r * 0.42, 6, 4);
    paint(core, function (px, py, pz, c) { c.copy(BULB_HIGH); });
    core.translate(x, y + h * 0.5, z);
    geos.push(core);
    // top cap / calyx
    var cap = new THREE.SphereGeometry(r * 0.62, 6, 4);
    paint(cap, function (px, py, pz, c) { c.copy(COLLAR_SHADE).lerp(BARK_MID, 0.4); });
    cap.scale(1, 0.55, 1);
    cap.translate(x, y + h * 0.98, z);
    geos.push(cap);
  }

  function addCard(geos, spec) {
    if (cards && typeof cards.add === "function") cards.add(geos, spec);
  }

  // ---------- Hero: parasol lantern tree ----------
  function buildParasolTree() {
    var geos = [];
    var anchors = [];

    // S-curve trunk: flared buttress foot, leaning belly, crown rising.
    var trunkPts = [
      new THREE.Vector3(0.0, -0.55, 0.0),
      new THREE.Vector3(-0.14, 0.45, 0.05),
      new THREE.Vector3(0.24, 1.45, 0.09),
      new THREE.Vector3(-0.18, 2.55, 0.0),
      new THREE.Vector3(0.2, 3.6, 0.07),
      new THREE.Vector3(0.05, 4.55, 0.0),
      new THREE.Vector3(0.24, 5.45, 0.05),
    ];
    var trunkCurve = new THREE.CatmullRomCurve3(trunkPts);
    var trunk = sweepGeometry(trunkCurve, 14, 8, function (t) {
      return 0.5 * Math.pow(1 - t, 2.4) * 0.75 + 0.2 - 0.07 * t;
    });
    geos.push(barkPaint(trunk, 6.0));

    // Spiral bark ridge strips climbing the trunk (visible ridges in close-up).
    for (var br = 0; br < 3; br++) {
      var ridgePts = [];
      for (var rp = 0; rp <= 8; rp++) {
        var rt = 0.06 + (rp / 8) * 0.82;
        var baseP = trunkCurve.getPointAt(rt);
        var ra = rt * 9.0 + br * (TAU / 3) + 0.4;
        var rr = 0.42 * Math.pow(1 - rt, 2.4) * 0.75 + 0.2 - 0.07 * rt + 0.015;
        ridgePts.push(new THREE.Vector3(baseP.x + Math.cos(ra) * rr, baseP.y, baseP.z + Math.sin(ra) * rr));
      }
      var ridge = sweepGeometry(new THREE.CatmullRomCurve3(ridgePts), 8, 3, function (t) {
        return 0.055 * Math.sin(Math.PI * clamp(t, 0.04, 0.96)) + 0.012;
      });
      paint(ridge, function (x, y, z, c) {
        var t = clamp((y + 0.4) / 6.2, 0, 1);
        c.copy(BARK_DARK).lerp(BARK_MID, 0.25 + t * 0.65).lerp(BARK_LIGHT, t * t * 0.35);
      });
      geos.push(ridge);
    }

    // Buttress roots: six splayed tapering knees with elbow bends.
    var rootAngles = [0.25, 1.35, 2.5, 3.55, 4.65, 5.6];
    for (var ri = 0; ri < rootAngles.length; ri++) {
      var ra2 = rootAngles[ri];
      var reach = 1.45 + 0.65 * wobble(ri + 2, 0.7);
      var rootCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(ra2) * 0.16, 1.05 + 0.12 * (ri % 2), Math.sin(ra2) * 0.16),
        new THREE.Vector3(Math.cos(ra2) * 0.56, 0.5, Math.sin(ra2) * 0.56),
        new THREE.Vector3(Math.cos(ra2 + 0.2) * reach * 0.74, 0.12, Math.sin(ra2 + 0.2) * reach * 0.74),
        new THREE.Vector3(Math.cos(ra2 + 0.38) * reach, -0.42, Math.sin(ra2 + 0.38) * reach),
      ]);
      var root = sweepGeometry(rootCurve, 7, 5, function (t) {
        return 0.26 * (1 - t) * (1 - t) + 0.04;
      });
      geos.push(barkPaint(root, 0.9));
    }

    // Branch scaffold: 5 curved limbs from the trunk top carrying the tiers.
    var tierDefs = [
      { y: 5.05, R: 3.7, H: 1.42, droop: 1.12, pads: 8, arc: TAU / 8 * 0.78, rot: 0.4, seed: 0.6, cx: 0.12, cz: 0.04, open: false },
      { y: 6.45, R: 2.5, H: 1.0, droop: 0.8, pads: 6, arc: TAU / 6 * 0.76, rot: 1.9, seed: 2.3, cx: -0.16, cz: 0.12, open: false },
      { y: 7.55, R: 1.6, H: 0.8, droop: 0.52, pads: 5, arc: TAU / 5 * 0.7, rot: 4.3, seed: 4.1, cx: 0.14, cz: -0.08, open: true },
    ];
    var limbDefs = [
      { k: 0, tier: 0, a: 0.55, startY: 3.75 },
      { k: 1, tier: 0, a: 2.75, startY: 4.05 },
      { k: 2, tier: 1, a: 2.1, startY: 4.35 },
      { k: 3, tier: 1, a: 5.0, startY: 4.55 },
      { k: 4, tier: 2, a: 1.1, startY: 4.85 },
    ];
    var limbEnds = [];
    for (var li = 0; li < limbDefs.length; li++) {
      var LD = limbDefs[li];
      var TT = tierDefs[LD.tier];
      var sx = trunkCurve.getPointAt(clamp((LD.startY + 0.55) / 6.0, 0, 1));
      var tx = TT.cx + Math.cos(LD.a) * TT.R * 0.46;
      var tz = TT.cz + Math.sin(LD.a) * TT.R * 0.46;
      var ty = TT.y + TT.H * 0.22;
      var start = new THREE.Vector3(sx.x, LD.startY, sx.z);
      var end = new THREE.Vector3(tx, ty, tz);
      var mid = new THREE.Vector3(
        (start.x + end.x) * 0.5 + Math.cos(LD.a) * 0.35,
        (start.y + end.y) * 0.5 + 0.55,
        (start.z + end.z) * 0.5 + Math.sin(LD.a) * 0.35
      );
      var limbCurve = new THREE.CatmullRomCurve3([start, mid, end]);
      var limb = sweepGeometry(limbCurve, 8, 5, function (t) {
        return 0.18 * (1 - t) * (1 - t) + 0.055;
      });
      geos.push(barkPaint(limb, 1.0));
      limbEnds.push({ curve: limbCurve, tier: LD.tier, a: LD.a });
      // branch collar: swollen ring where the limb meets the trunk
      var collarCurve = new THREE.CatmullRomCurve3([
        start.clone().add(new THREE.Vector3(-Math.cos(LD.a) * 0.08, -0.1, -Math.sin(LD.a) * 0.08)),
        start.clone().lerp(mid, 0.14),
      ]);
      var collar = sweepGeometry(collarCurve, 3, 6, function (t) { return 0.25 - 0.08 * t; });
      paint(collar, function (x, y, z, c) {
        c.copy(BARK_DARK).lerp(BARK_MID, 0.4).lerp(CANOPY_DEEP, 0.2);
      });
      geos.push(collar);
    }

    // Secondary twigs branching from the limbs into each tier's pads.
    for (var tw = 0; tw < limbEnds.length; tw++) {
      var LE = limbEnds[tw];
      var T2 = tierDefs[LE.tier];
      for (var w = 0; w < 2; w++) {
        var wa = LE.a + (w === 0 ? 0.72 : -0.68);
        var origin = LE.curve.getPointAt(0.72);
        var tip = new THREE.Vector3(
          T2.cx + Math.cos(wa) * T2.R * 0.72,
          T2.y + T2.H * 0.06 - 0.12,
          T2.cz + Math.sin(wa) * T2.R * 0.72
        );
        var bow = origin.clone().lerp(tip, 0.5);
        bow.y += 0.28;
        var twig = sweepGeometry(new THREE.CatmullRomCurve3([origin, bow, tip]), 5, 4, function (t) {
          return 0.075 * (1 - t) + 0.02;
        });
        geos.push(barkPaint(twig, 0.7));
      }
    }

    // Tiers of overlapping pads + undersides + rib strips.
    for (var ti = 0; ti < tierDefs.length; ti++) addTier(geos, tierDefs[ti], ti);

    // Painted leaf-fringe cards under and around each tier's rim: lobes that
    // hang below the pads, break the outline and hide pad seams.
    var fringe = [
      { tier: 0, a: 0.8, r: 0.9, w: 1.65, h: 1.25, lean: -0.3 },
      { tier: 0, a: 1.72, r: 0.86, w: 1.5, h: 1.15, lean: -0.28 },
      { tier: 0, a: 2.62, r: 0.94, w: 1.7, h: 1.3, lean: -0.32 },
      { tier: 0, a: 3.52, r: 0.88, w: 1.5, h: 1.1, lean: -0.28 },
      { tier: 0, a: 4.42, r: 0.92, w: 1.62, h: 1.2, lean: -0.3 },
      { tier: 0, a: 5.35, r: 0.86, w: 1.55, h: 1.15, lean: -0.28 },
      { tier: 1, a: 1.05, r: 0.9, w: 1.3, h: 0.98, lean: -0.26 },
      { tier: 1, a: 2.32, r: 0.9, w: 1.25, h: 0.92, lean: -0.24 },
      { tier: 1, a: 3.55, r: 0.92, w: 1.3, h: 0.96, lean: -0.26 },
      { tier: 1, a: 4.82, r: 0.88, w: 1.2, h: 0.88, lean: -0.24 },
      { tier: 2, a: 0.55, r: 0.9, w: 0.98, h: 0.78, lean: -0.2 },
      { tier: 2, a: 2.2, r: 0.9, w: 0.92, h: 0.74, lean: -0.2 },
      { tier: 2, a: 3.85, r: 0.9, w: 0.98, h: 0.78, lean: -0.2 },
      { tier: 2, a: 5.4, r: 0.88, w: 0.92, h: 0.74, lean: -0.2 },
    ];
    for (var fi = 0; fi < fringe.length; fi++) {
      var F = fringe[fi];
      var FT = tierDefs[F.tier];
      var ca = F.a;
      addCard(geos, {
        name: fi % 3 === 1 ? "leafCluster" : (fi % 4 === 0 ? "frondPale" : "leafCluster"),
        x: FT.cx + Math.cos(ca) * FT.R * F.r,
        y: FT.y - FT.H * 0.35 - FT.droop * 0.55,
        z: FT.cz + Math.sin(ca) * FT.R * F.r,
        w: F.w, h: F.h, yaw: ca + Math.PI * 0.5, lean: F.lean, bend: 0.45,
        rows: 3, twist: 0.22, shadeBase: 0.58, shadeTip: 0.98,
      });
    }

    // Hanging lantern bells under the widest tier: cord + teardrop + core.
    // Three bells + crown keep the four glow anchors (roles [0,1,0,1]).
    var bellAngles = [0.55, 2.15, 3.65];
    for (var bi = 0; bi < bellAngles.length; bi++) {
      var ba = bellAngles[bi];
      var br2 = 2.55 + 0.35 * (bi % 2);
      var bx = Math.cos(ba) * br2;
      var bz = Math.sin(ba) * br2;
      var drop = 1.0 + 0.55 * wobble(bi, 1.3);
      var topY = 4.48 - 0.18 * Math.sin(bi * 1.7);
      var cord = sweepGeometry(new THREE.CatmullRomCurve3([
        new THREE.Vector3(bx * 0.62, topY + 0.34, bz * 0.62),
        new THREE.Vector3(bx * 0.88, topY - drop * 0.45, bz * 0.88),
        new THREE.Vector3(bx, topY - drop, bz),
      ]), 4, 4, 0.024);
      paint(cord, function (x, y, z, c) {
        c.copy(BARK_MID).lerp(BELL_DEEP, clamp((4.6 - y) / 1.6, 0, 1) * 0.7);
      });
      geos.push(cord);
      lanternBell(geos, 0.2, 0.52, bx, topY - drop - 0.5, bz);
      anchors.push(new THREE.Vector3(bx, topY - drop - 0.3, bz));
    }

    // Crown lantern: the tallest point, always a halo.
    var crownStem = sweepGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.18, 7.75, 0.04),
      new THREE.Vector3(0.28, 8.3, 0.02),
      new THREE.Vector3(0.22, 8.78, 0.02),
    ]), 4, 5, function (t) { return 0.08 * (1 - t) + 0.032; });
    paint(crownStem, function (x, y, z, c) { c.copy(COLLAR_SHADE).lerp(CANOPY_MID, 0.35); });
    geos.push(crownStem);
    lanternBell(geos, 0.22, 0.55, 0.22, 8.68, 0.02);
    anchors.push(new THREE.Vector3(0.22, 9.23, 0.02));

    // Painted moss/bark patches hugging the trunk (silhouette + material break).
    var mossPatches = [
      { y: 0.9, yaw: 0.6, h: 1.5, w: 0.62 },
      { y: 2.1, yaw: 2.7, h: 1.35, w: 0.55 },
      { y: 3.1, yaw: 4.4, h: 1.2, w: 0.5 },
    ];
    for (var mp = 0; mp < mossPatches.length; mp++) {
      var MP = mossPatches[mp];
      var tr = 0.43 * Math.pow(1 - 0.82 * (MP.y / 6), 2.4) * 0.75 + 0.2 - 0.07 * (MP.y / 6);
      var ang = MP.yaw;
      addCard(geos, {
        name: "barkMoss",
        x: Math.cos(ang) * (tr - 0.06), y: MP.y, z: Math.sin(ang) * (tr - 0.06),
        w: MP.w, h: MP.h,
        yaw: ang + Math.PI * 0.5, lean: -0.05, bend: 0.16, rows: 3,
        shadeBase: 0.7, shadeTip: 0.96,
      });
    }

    // Small high epiphyte fronds tucked between the tiers.
    addCard(geos, {
      name: "frond", x: 0.15, y: 4.1, z: 0.05, w: 1.1, h: 1.25,
      yaw: 1.9, lean: 0.5, bend: 0.4, rows: 3, twist: 0.25, shadeBase: 0.58, shadeTip: 0.95,
    });
    addCard(geos, {
      name: "frondPale", x: 0.2, y: 5.2, z: 0.0, w: 1.0, h: 1.1,
      yaw: 4.6, lean: 0.45, bend: 0.35, rows: 3, twist: 0.2, shadeBase: 0.62, shadeTip: 0.98,
    });

    return { geo: merge(geos), anchors: anchors };
  }

  // ---------- Mid: parasol sapling (mini scaffold, 4 pads) ----------
  function buildParasolSapling() {
    var geos = [];
    var stemCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.25, 0),
      new THREE.Vector3(0.12, 0.55, 0.05),
      new THREE.Vector3(-0.08, 1.2, 0.02),
      new THREE.Vector3(0.1, 1.72, 0.04),
      new THREE.Vector3(0.06, 2.05, 0.02),
    ]);
    var stem = sweepGeometry(stemCurve, 7, 6, function (t) {
      return 0.13 * Math.pow(1 - t, 2.0) + 0.07 + 0.07 * (1 - t) * (1 - t);
    });
    geos.push(barkPaint(stem, 2.0));

    // Three knee roots.
    for (var r = 0; r < 3; r++) {
      var a = r * 2.1 + 0.5;
      var knee = sweepGeometry(new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * 0.05, 0.42, Math.sin(a) * 0.05),
        new THREE.Vector3(Math.cos(a) * 0.36, 0.12, Math.sin(a) * 0.36),
        new THREE.Vector3(Math.cos(a + 0.2) * 0.64, -0.14, Math.sin(a + 0.2) * 0.64),
      ]), 4, 4, function (t) { return 0.08 * (1 - t) + 0.015; });
      geos.push(barkPaint(knee, 0.5));
    }

    // Three short limbs fanning from the stem top into the pads.
    var saplingTier = {
      y: 1.78, R: 1.28, H: 0.72, droop: 0.42, pads: 4, arc: TAU / 4 * 1.12, rot: 1.7,
      seed: 1.7, cx: 0.08, cz: 0.02, skip: 0, thickness: 0.08,
    };
    for (var li = 0; li < 3; li++) {
      var la = li * 2.1 + 0.4;
      var limb = sweepGeometry(new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.04, 1.55 + li * 0.06, 0.02),
        new THREE.Vector3(Math.cos(la) * 0.36, 1.78 + li * 0.05, Math.sin(la) * 0.36),
        new THREE.Vector3(Math.cos(la) * 0.66, 1.86 + li * 0.04, Math.sin(la) * 0.66),
      ]), 5, 4, function (t) { return 0.06 * (1 - t) + 0.022; });
      geos.push(barkPaint(limb, 0.6));
    }
    addTier(geos, saplingTier, 1);
    // lone top pad / crown tuft
    var topPad = {
      cx: 0.04, cy: 2.02, cz: 0.02, R: 0.62, H: 0.4, droop: 0.24,
      arc: TAU * 0.82, a0: 0.4, lobes: 3, scallop: 0.14, phase: 1.3,
      thickness: 0.07, tiltX: 0.7, tiltZ: -0.4, tint: CANOPY_LIGHT, tintAmt: 0.08,
    };
    geos.push(padGeometry(topPad));
    geos.push(padRibGeometry(topPad, 0.3, 0.06));
    geos.push(padRibGeometry(topPad, 0.72, 0.055));

    // Hanging lantern bell.
    var cord = sweepGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.5, 1.58, 0.32),
      new THREE.Vector3(0.58, 1.4, 0.37),
      new THREE.Vector3(0.64, 1.28, 0.4),
    ]), 3, 3, 0.016);
    paint(cord, function (x, y, z, c) { c.copy(BARK_MID); });
    geos.push(cord);
    lanternBell(geos, 0.1, 0.27, 0.64, 1.0, 0.4);

    // Leafy fringe cards around the crown.
    for (var ci = 0; ci < 4; ci++) {
      var ca2 = ci * 1.6 + 0.5;
      addCard(geos, {
        name: ci % 2 ? "leafCluster" : "frond",
        x: 0.08 + Math.cos(ca2) * 0.72, y: 1.24, z: 0.02 + Math.sin(ca2) * 0.72,
        w: 0.95, h: 0.85, yaw: ca2 + Math.PI * 0.5, lean: -0.24, bend: 0.5,
        rows: 3, twist: 0.25, shadeBase: 0.6, shadeTip: 0.96,
      });
    }
    addCard(geos, {
      name: "frond", x: 0.05, y: 0.35, z: 0.06, w: 0.8, h: 0.95,
      yaw: 2.3, lean: 0.45, bend: 0.4, rows: 3, shadeBase: 0.58, shadeTip: 0.94,
    });
    addCard(geos, {
      name: "barkMoss", x: 0.08, y: 0.95, z: 0.0, w: 0.3, h: 0.8,
      yaw: 0.9, lean: -0.04, bend: 0.12, rows: 2, shadeBase: 0.74, shadeTip: 0.96,
    });

    return { geo: merge(geos), anchors: [new THREE.Vector3(0.64, 0.74, 0.4)] };
  }

  // ---------- Ambient: lumen tuft (3D curved blades + grass fringe) ----------
  function buildLumenTuft() {
    var geos = [];
    var specs = [
      { ang: 0.3, h: 0.62, lean: 0.3, w: 0.11 },
      { ang: 1.4, h: 0.48, lean: 0.34, w: 0.1 },
      { ang: 2.6, h: 0.56, lean: 0.28, w: 0.11 },
      { ang: 3.8, h: 0.4, lean: 0.32, w: 0.095 },
      { ang: 4.9, h: 0.52, lean: 0.26, w: 0.1 },
      { ang: 5.8, h: 0.36, lean: 0.3, w: 0.09 },
    ];
    for (var i = 0; i < specs.length; i++) {
      var s = specs[i];
      geos.push(bladeGeometry({
        baseX: Math.cos(s.ang) * 0.06, baseZ: Math.sin(s.ang) * 0.06,
        height: s.h, width: s.w,
        leanX: Math.cos(s.ang) * s.lean, leanZ: Math.sin(s.ang) * s.lean,
        rows: 3,
        dark: TUFT_DARK, mid: TUFT_MID, tip: TUFT_TIP,
      }));
    }
    addCard(geos, {
      name: "grass", x: 0, y: -0.02, z: 0, w: 0.82, h: 0.62,
      yaw: 0.3, lean: 0.05, bend: 0.08, rows: 2, shadeBase: 0.66, shadeTip: 0.98,
    });
    addCard(geos, {
      name: "grass", x: 0, y: -0.02, z: 0, w: 0.72, h: 0.54,
      yaw: 0.3 + Math.PI * 0.5, lean: -0.04, bend: 0.06, rows: 2, shadeBase: 0.6, shadeTip: 0.94,
    });
    return { geo: merge(geos), anchors: [] };
  }

  // ---------- Registry (unchanged metadata / placement) ----------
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
