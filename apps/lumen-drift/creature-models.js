/**
 * creature-models.js — authored geometry for Lumen Drift fauna (v0.42.0).
 *
 * Pure geometry builders (no DOM, no WebGL): each returns a merged indexed
 * BufferGeometry with `position`, `normal`, `color`, `aPart`, `aFlex`.
 *   aPart — joint / deformation group id (interpreted by the creature vertex
 *           shaders in fauna.js).
 *   aFlex — per-vertex weight or parameter along the part (0..1).
 *
 * Species: mossback colossus, reed grazer, dust-drifter sky ray, river fish,
 * valley skimmer. All colours are vertex-painted gouache bands.
 */

export function createCreatureModels(THREE) {
  "use strict";

  var TAU = Math.PI * 2;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function smoothstep(a, b, x) {
    var t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function C(hex) { return new THREE.Color(hex); }

  // ---------- Palettes ----------
  var G_CREAM = C(0xead8b0), G_BACK = C(0x516f54), G_BODY = C(0xa58f6b), G_WARM = C(0xc9a678);
  var G_DARK = C(0x3b2f29), G_HORN = C(0xdccba4), G_THROAT = C(0xffb877), G_RUST = C(0xc86a44);
  var G_EYE = C(0xffcf76);
  var F_BACK = C(0x2f6f78), F_MID = C(0x6fae9e), F_BELLY = C(0xe8d8b4), F_TAIL = C(0xd9785a), F_INK = C(0x22303a);
  var B_BODY = C(0xd9c9a4), B_WING = C(0x3f7a78), B_TIP = C(0xd98a5c), B_DARK = C(0x2c3438);
  var R_BACK = C(0x1c4350), R_MID = C(0x2f7a7c), R_EDGE = C(0xecd9a2), R_BELLY = C(0xe6b48c), R_CORAL = C(0xf09a76);
  var R_SPOT = C(0xbff8ec), R_DARK = C(0x14262e), R_GILL = C(0x173038), R_EYE = C(0xffd27a);
  var K_BODY = C(0x7c7462), K_BELLY = C(0xbfa981), K_BACK = C(0x5d6a4b), K_SHELL = C(0x4a4238);
  var K_SHELL_L = C(0x8c7860), K_LIP = C(0xb09a76), K_MOSS = C(0x6b9a55), K_MOSS_D = C(0x47693f);
  var K_FUNGUS = C(0xe8894f), K_FUNGUS_L = C(0xf3b26e), K_HORN = C(0xd8c8a0), K_DARK = C(0x2a231e);
  var K_THROAT = C(0xffb26e), K_THROAT_L = C(0xffe6bc), K_EYE = C(0xffcf76);

  // ---------- Geometry primitives ----------
  function makeGeo(pos, idx) {
    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    if (idx && idx.length) g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  function tagGeo(g, colorFn, partId, flexFn) {
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    var pos = g.getAttribute("position");
    var n = pos.count;
    var col = new Float32Array(n * 3);
    var part = new Float32Array(n);
    var flex = new Float32Array(n);
    var c = new THREE.Color();
    for (var i = 0; i < n; i++) {
      var x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      colorFn(x, y, z, c, i);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      part[i] = typeof partId === "function" ? partId(x, y, z, i) : (partId || 0);
      var fv = typeof flexFn === "function" ? flexFn(x, y, z, i) : (flexFn || 0);
      flex[i] = Math.max(0, Math.min(1, Number.isFinite(fv) ? fv : 0));
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setAttribute("aPart", new THREE.BufferAttribute(part, 1));
    g.setAttribute("aFlex", new THREE.BufferAttribute(flex, 1));
    return g;
  }

  // Low-poly UV sphere with shared poles (2*ws*(hs-1) triangles).
  function blobGeo(rx, ry, rz, cx, cy, cz, ws, hs) {
    var pos = [cx, cy + ry, cz];
    var rings = hs - 1;
    for (var i = 1; i <= rings; i++) {
      var phi = (i / hs) * Math.PI;
      var sy = Math.cos(phi), sr = Math.sin(phi);
      for (var j = 0; j < ws; j++) {
        var th = (j / ws) * TAU;
        pos.push(cx + Math.cos(th) * sr * rx, cy + sy * ry, cz + Math.sin(th) * sr * rz);
      }
    }
    pos.push(cx, cy - ry, cz);
    var idx = [];
    for (var t = 0; t < ws; t++) idx.push(0, 1 + t, 1 + ((t + 1) % ws));
    for (var r = 0; r < rings - 1; r++) {
      var a = 1 + r * ws, b = a + ws;
      for (var k = 0; k < ws; k++) {
        var k2 = (k + 1) % ws;
        idx.push(a + k, b + k, a + k2, a + k2, b + k, b + k2);
      }
    }
    var last = pos.length / 3 - 1;
    var base = 1 + (rings - 1) * ws;
    for (var q = 0; q < ws; q++) idx.push(last, base + ((q + 1) % ws), base + q);
    return makeGeo(pos, idx);
  }

  // Loft along Z. stations: [{z, x?, y, rx, ry, belly?}] belly = fraction the
  // lower half is flattened (0 = round, 0.3 = 30% flatter underside).
  function loftZ(stations, sides, capA, capB) {
    var pos = [], idx = [];
    var n = stations.length;
    for (var i = 0; i < n; i++) {
      var s = stations[i];
      var flat = s.belly || 0;
      for (var j = 0; j < sides; j++) {
        var a = (j / sides) * TAU;
        var ca = Math.cos(a), sa = Math.sin(a);
        var yy = s.y + s.ry * ca * (ca < 0 ? (1 - flat) : 1);
        pos.push((s.x || 0) + s.rx * sa, yy, s.z);
      }
    }
    for (var si = 0; si < n - 1; si++) {
      for (var sj = 0; sj < sides; sj++) {
        var a0 = si * sides + sj, b0 = si * sides + ((sj + 1) % sides);
        var c0 = a0 + sides, d0 = b0 + sides;
        idx.push(a0, b0, c0, b0, d0, c0);
      }
    }
    if (capA) {
      var s0 = stations[0];
      var c0i = pos.length / 3;
      pos.push(s0.x || 0, s0.y, s0.z);
      for (var ca0 = 0; ca0 < sides; ca0++) idx.push(c0i, ca0, (ca0 + 1) % sides);
    }
    if (capB) {
      var s1 = stations[n - 1];
      var c1i = pos.length / 3;
      pos.push(s1.x || 0, s1.y, s1.z);
      var off = (n - 1) * sides;
      for (var cb0 = 0; cb0 < sides; cb0++) idx.push(c1i, off + ((cb0 + 1) % sides), off + cb0);
    }
    return makeGeo(pos, idx);
  }

  // Loft along an arbitrary path (planar YZ or 3D). radFn(t, i) -> number or
  // [rSide, rUp].
  function loftPath(pts, radFn, sides, opts) {
    opts = opts || {};
    var n = pts.length;
    var pos = [], idx = [];
    var ref = opts.ref || [0, 1, 0];
    for (var i = 0; i < n; i++) {
      var p = pts[i];
      var pA = pts[Math.max(0, i - 1)], pB = pts[Math.min(n - 1, i + 1)];
      var tx = pB[0] - pA[0], ty = pB[1] - pA[1], tz = pB[2] - pA[2];
      var tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
      tx /= tl; ty /= tl; tz /= tl;
      var rx = ref[0], ry = ref[1], rz = ref[2];
      if (opts.altRef && Math.abs(tx * rx + ty * ry + tz * rz) > 0.92) {
        rx = opts.altRef[0]; ry = opts.altRef[1]; rz = opts.altRef[2];
      }
      // e1 = tangent x ref
      var e1x = ty * rz - tz * ry, e1y = tz * rx - tx * rz, e1z = tx * ry - ty * rx;
      var e1l = Math.sqrt(e1x * e1x + e1y * e1y + e1z * e1z) || 1;
      e1x /= e1l; e1y /= e1l; e1z /= e1l;
      // e2 = tangent x e1
      var e2x = ty * e1z - tz * e1y, e2y = tz * e1x - tx * e1z, e2z = tx * e1y - ty * e1x;
      var r = radFn(i / (n - 1), i);
      var r1 = Array.isArray(r) ? r[0] : r, r2 = Array.isArray(r) ? r[1] : r;
      for (var j = 0; j < sides; j++) {
        var a = (j / sides) * TAU;
        var c = Math.cos(a), s = Math.sin(a);
        pos.push(
          p[0] + e1x * c * r1 + e2x * s * r2,
          p[1] + e1y * c * r1 + e2y * s * r2,
          p[2] + e1z * c * r1 + e2z * s * r2
        );
      }
    }
    for (var si = 0; si < n - 1; si++) {
      for (var sj = 0; sj < sides; sj++) {
        var a0 = si * sides + sj, b0 = si * sides + ((sj + 1) % sides);
        var c0 = a0 + sides, d0 = b0 + sides;
        idx.push(a0, b0, c0, b0, d0, c0);
      }
    }
    if (opts.capStart) {
      var csi = pos.length / 3;
      pos.push(pts[0][0], pts[0][1], pts[0][2]);
      for (var k0 = 0; k0 < sides; k0++) idx.push(csi, k0, (k0 + 1) % sides);
    }
    if (opts.capEnd) {
      var cei = pos.length / 3;
      pos.push(pts[n - 1][0], pts[n - 1][1], pts[n - 1][2]);
      var off = (n - 1) * sides;
      for (var k1 = 0; k1 < sides; k1++) idx.push(cei, off + ((k1 + 1) % sides), off + k1);
    }
    return makeGeo(pos, idx);
  }

  // Path helper: average point & normal of a smooth point list for spark math.
  function radList(radii) {
    return function (t) {
      var f = t * (radii.length - 1);
      var i = Math.min(radii.length - 2, Math.floor(f));
      return radii[i] + (radii[i + 1] - radii[i]) * (f - i);
    };
  }

  // Ribbon with 3 verts across (left, raised center, right). Used for tendrils,
  // moss strands and blades. Returns geometry with aPart/aFlex + colors via opt.
  function ribbon3(centerPts, widths, lifts, partId, opts) {
    opts = opts || {};
    var pos = [], idx = [];
    var n = centerPts.length;
    var up = opts.up || [0, 1, 0];
    for (var i = 0; i < n; i++) {
      var p = centerPts[i];
      var pA = centerPts[Math.max(0, i - 1)], pB = centerPts[Math.min(n - 1, i + 1)];
      var tx = pB[0] - pA[0], ty = pB[1] - pA[1], tz = pB[2] - pA[2];
      var tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
      tx /= tl; ty /= tl; tz /= tl;
      // side = tangent x up
      var sx = ty * up[2] - tz * up[1], sy = tz * up[0] - tx * up[2], sz = tx * up[1] - ty * up[0];
      var sl = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
      sx /= sl; sy /= sl; sz /= sl;
      // normal = side x tangent
      var nx = sy * tz - sz * ty, ny = sz * tx - sx * tz, nz = sx * ty - sy * tx;
      var w = widths[i], l = (lifts ? lifts[i] : 0);
      pos.push(p[0] - sx * w, p[1] - sy * w, p[2] - sz * w);
      pos.push(p[0] + nx * l, p[1] + ny * l, p[2] + nz * l);
      pos.push(p[0] + sx * w, p[1] + sy * w, p[2] + sz * w);
    }
    for (var si = 0; si < n - 1; si++) {
      var b = si * 3, c = b + 3;
      idx.push(b, b + 1, c, b + 1, c + 1, c);
      idx.push(b + 1, b + 2, c + 1, b + 2, c + 2, c + 1);
    }
    var rows = Math.max(1, n - 1);
    var g = makeGeo(pos, idx);
    // aFlex is the parameter along the ribbon (0 root .. 1 tip), not the raw
    // vertex index — the old index value (up to 23) blew up the ray flex
    // shader into giant polygons.
    return tagGeo(g, opts.colorFn, partId, function (x, y, z, i) {
      var row = Math.min(rows, Math.floor(i / 3));
      var k = row / rows;
      return opts.flexFn ? clamp(opts.flexFn(k), 0, 1) : 0;
    });
  }

  // Fan of leaf blades (2 tris per blade) for ears / fins.
  function leafBlades(root, dirs, len, wid, partId, colorFn, flexVal) {
    var pos = [], idx = [];
    for (var i = 0; i < dirs.length; i++) {
      var d = dirs[i];
      var dl = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) || 1;
      var dx = d[0] / dl, dy = d[1] / dl, dz = d[2] / dl;
      // side vector (roughly horizontal, perpendicular to dir)
      var sx = dz, sy = 0.15, sz = -dx;
      var sl = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
      sx /= sl; sy /= sl; sz /= sl;
      var L = len * (0.8 + 0.2 * (i % 2));
      var b = pos.length / 3;
      pos.push(root[0] - sx * wid * 0.5, root[1] - sy * wid * 0.5, root[2] - sz * wid * 0.5);
      pos.push(root[0] + sx * wid * 0.5, root[1] + sy * wid * 0.5, root[2] + sz * wid * 0.5);
      pos.push(root[0] + dx * L + sx * wid * 0.35, root[1] + dy * L + sy * wid * 0.35, root[2] + dz * L + sz * wid * 0.35);
      pos.push(root[0] + dx * L - sx * wid * 0.35, root[1] + dy * L - sy * wid * 0.35, root[2] + dz * L - sz * wid * 0.35);
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    var g = makeGeo(pos, idx);
    return tagGeo(g, colorFn, partId, flexVal || 0);
  }

  // ---------- Merge ----------
  function finalize(parts) {
    var totalVerts = 0, totalIdx = 0, i, g, p;
    for (i = 0; i < parts.length; i++) {
      g = parts[i];
      if (!g.getAttribute("normal")) g.computeVertexNormals();
      p = g.getAttribute("position");
      totalVerts += p.count;
      totalIdx += g.index ? g.index.count : p.count;
    }
    var pos = new Float32Array(totalVerts * 3);
    var nor = new Float32Array(totalVerts * 3);
    var col = new Float32Array(totalVerts * 3);
    var part = new Float32Array(totalVerts);
    var flex = new Float32Array(totalVerts);
    var idx = new Uint32Array(totalIdx);
    var vo = 0, io = 0;
    for (i = 0; i < parts.length; i++) {
      g = parts[i];
      p = g.getAttribute("position");
      var c = g.getAttribute("color");
      var gp = g.getAttribute("aPart");
      var gf = g.getAttribute("aFlex");
      pos.set(p.array, vo * 3);
      nor.set(g.getAttribute("normal").array, vo * 3);
      if (c) col.set(c.array, vo * 3);
      else for (var k = 0; k < p.count * 3; k++) col[vo * 3 + k] = 1;
      if (gp) part.set(gp.array, vo);
      if (gf) flex.set(gf.array, vo);
      if (g.index) {
        var ia = g.index.array;
        for (var j = 0; j < ia.length; j++) idx[io + j] = ia[j] + vo;
        io += ia.length;
      } else {
        for (var n = 0; n < p.count; n++) idx[io + n] = vo + n;
        io += p.count;
      }
      vo += p.count;
    }
    var out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    out.setAttribute("color", new THREE.BufferAttribute(col, 3));
    out.setAttribute("aPart", new THREE.BufferAttribute(part, 1));
    out.setAttribute("aFlex", new THREE.BufferAttribute(flex, 1));
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    out.computeBoundingSphere();
    return out;
  }

  // ======================================================================
  // MOSS BACK COLOSSUS — shell-backed long-neck megafauna (19-21u tall at
  // scale 1.3). Joint parts: 0 body/shell, 1 neck/head extra, 2 jaw,
  // 3-6 upper legs (FL,FR,BL,BR), 7 tail, 8 ears/frills, 10-13 lower legs.
  // ======================================================================
  function buildColossusGeo() {
    var parts = [];
    var c = new THREE.Color();

    // --- Body: 8-station loft, barrel + chest + rump ---
    var bodySt = [
      { z: 3.55, y: 3.25, rx: 1.15, ry: 0.95, belly: 0.18 },
      { z: 2.95, y: 3.18, rx: 2.05, ry: 1.55, belly: 0.24 },
      { z: 1.70, y: 3.10, rx: 2.72, ry: 1.88, belly: 0.28 },
      { z: 0.25, y: 3.06, rx: 2.94, ry: 1.96, belly: 0.30 },
      { z: -1.15, y: 3.05, rx: 2.82, ry: 1.90, belly: 0.30 },
      { z: -2.40, y: 3.05, rx: 2.42, ry: 1.74, belly: 0.28 },
      { z: -3.25, y: 2.94, rx: 1.82, ry: 1.42, belly: 0.22 },
      { z: -3.78, y: 2.74, rx: 1.05, ry: 0.90, belly: 0.18 }
    ];
    var body = loftZ(bodySt, 8, true, true);
    tagGeo(body, function (x, y, z, cc) {
      cc.copy(K_BODY);
      cc.lerp(K_BELLY, smoothstep(3.1, 1.95, y) * 0.92);
      cc.lerp(K_BACK, smoothstep(3.55, 4.85, y) * 0.72);
      if (y < 3.0 && y > 1.7) {
        var rib = Math.abs(Math.sin(z * 2.1 + 0.5));
        cc.multiplyScalar(0.86 + 0.14 * smoothstep(0.3, 0.62, rib));
      }
      // shadow under the shell lip / behind the forelegs
      cc.multiplyScalar(1 - 0.16 * smoothstep(2.2, 3.4, y) * smoothstep(2.5, 1.0, Math.abs(x)));
    }, 0, 0);
    parts.push(body);

    // shoulder hump + haunch + shoulder masses
    var hump = blobGeo(1.85, 1.42, 1.58, 0, 4.22, 2.28, 7, 4);
    tagGeo(hump, function (x, y, z, cc) {
      cc.copy(K_BODY).lerp(K_BACK, 0.45 + smoothstep(4.4, 5.4, y) * 0.4).lerp(K_BELLY, smoothstep(4.2, 3.2, y) * 0.5);
    }, 0, 0);
    parts.push(hump);
    for (var side = -1; side <= 1; side += 2) {
      var haunch = blobGeo(1.14, 1.36, 1.56, side * 1.60, 2.74, -2.32, 6, 4);
      tagGeo(haunch, function (x, y, z, cc) {
        cc.copy(K_BODY).lerp(K_BELLY, smoothstep(2.9, 1.5, y) * 0.55).lerp(K_BACK, smoothstep(3.3, 4.2, y) * 0.45);
        cc.multiplyScalar(0.92 + 0.08 * Math.sin(z * 2.6));
      }, 0, 0);
      parts.push(haunch);
      var shoulder = blobGeo(1.06, 1.30, 1.32, side * 1.66, 2.92, 2.14, 6, 4);
      tagGeo(shoulder, function (x, y, z, cc) {
        cc.copy(K_BODY).lerp(K_BELLY, smoothstep(2.9, 1.6, y) * 0.5).lerp(K_BACK, smoothstep(3.4, 4.3, y) * 0.5);
      }, 0, 0);
      parts.push(shoulder);
    }

    // --- Legs: jointed 3-segment with knee/hock, foot pads and toenails ---
    function buildLeg(sx, rear, upPart, loPart, hipPivot) {
      var pts, radii, flex;
      if (!rear) {
        pts = [
          [sx * 1.58, 3.12, 2.16], [sx * 1.64, 2.42, 2.30], [sx * 1.68, 1.70, 2.42],
          [sx * 1.67, 1.12, 2.34], [sx * 1.66, 0.62, 2.25], [sx * 1.64, 0.28, 2.20], [sx * 1.64, 0.05, 2.18]
        ];
        radii = [0.90, 0.80, 0.57, 0.48, 0.55, 0.68];
      } else {
        pts = [
          [sx * 1.52, 3.12, -2.36], [sx * 1.60, 2.44, -2.14], [sx * 1.64, 1.78, -1.96],
          [sx * 1.63, 1.32, -2.38], [sx * 1.62, 0.86, -2.86], [sx * 1.60, 0.42, -2.26], [sx * 1.56, 0.05, -2.20]
        ];
        radii = [0.92, 0.80, 0.58, 0.50, 0.42, 0.50, 0.68];
      }
      var upper = loftPath(pts.slice(0, 3), radList(radii.slice(0, 3)), 6, { altRef: [1, 0, 0], capStart: true });
      tagGeo(upper, function (x, y, z, cc) {
        cc.copy(K_BODY).lerp(K_BACK, smoothstep(2.4, 3.2, y) * 0.6).lerp(K_BELLY, smoothstep(2.1, 1.5, y) * 0.35);
        cc.multiplyScalar(0.9 + 0.1 * Math.sin(y * 5.0 + x * 2.0));
      }, upPart, 1);
      parts.push(upper);
      var lower = loftPath(pts.slice(2), radList(radii.slice(2)), 6, { altRef: [1, 0, 0], capEnd: true });
      tagGeo(lower, function (x, y, z, cc) {
        cc.copy(K_BODY).lerp(K_SHELL, smoothstep(1.6, 0.5, y) * 0.65).lerp(K_MOSS_D, smoothstep(0.75, 0.1, y) * 0.55);
        if (y < 0.3) cc.lerp(K_DARK, 0.45);
      }, loPart, 1);
      parts.push(lower);
      // three blunt toenails fanning from the foot pad
      var fz = pts[6][2], fx = pts[6][0];
      var nails = [];
      for (var n = -1; n <= 1; n++) {
        var ang = n * 0.52;
        var dx = Math.sin(ang), dz = Math.cos(ang);
        var bx = fx + dx * 0.44, bz = fz + dz * 0.50, by = 0.24;
        var w = 0.17, l = 0.40, h = 0.20;
        var px = Math.cos(ang), pz = -Math.sin(ang);
        nails.push(bx - px * w, by - 0.08, bz - pz * w);
        nails.push(bx + px * w, by - 0.08, bz + pz * w);
        nails.push(bx, by + 0.16, bz);
        nails.push(bx + dx * l, by - 0.16, bz + dz * l);
      }
      var npos = [], nidx = [];
      for (var ni = 0; ni < 3; ni++) {
        var o = ni * 4;
        npos.push(nails[o * 3], nails[o * 3 + 1], nails[o * 3 + 2],
          nails[o * 3 + 3], nails[o * 3 + 4], nails[o * 3 + 5],
          nails[o * 3 + 6], nails[o * 3 + 7], nails[o * 3 + 8],
          nails[o * 3 + 9], nails[o * 3 + 10], nails[o * 3 + 11]);
        nidx.push(o, o + 2, o + 1, o, o + 1, o + 3, o + 1, o + 2, o + 3, o, o + 3, o + 2);
      }
      var nailGeo = makeGeo(npos, nidx);
      tagGeo(nailGeo, function (x, y, z, cc) { cc.copy(K_HORN).lerp(K_DARK, 0.45); }, loPart, 1);
      parts.push(nailGeo);
    }
    buildLeg(-1, false, 3, 10); buildLeg(1, false, 4, 11);
    buildLeg(-1, true, 5, 12); buildLeg(1, true, 6, 13);

    // --- Shell: 6 overlapping scalloped carapace plates with thick rims ---
    var plates = [
      { z: 2.30, len: 1.15, rx: 2.26, ry: 1.42, yc: 3.42 },
      { z: 1.10, len: 1.42, rx: 3.02, ry: 2.34, yc: 3.42 },
      { z: -0.34, len: 1.52, rx: 3.40, ry: 2.70, yc: 3.38 },
      { z: -1.78, len: 1.44, rx: 3.28, ry: 2.54, yc: 3.32 },
      { z: -3.02, len: 1.22, rx: 2.82, ry: 2.08, yc: 3.22 },
      { z: -3.92, len: 0.92, rx: 2.02, ry: 1.42, yc: 3.12 }
    ];
    var pAngs = [-1.24, -0.64, 0, 0.64, 1.24];
    for (var pi = 0; pi < plates.length; pi++) {
      var pl = plates[pi];
      var ppos = [], pidx = [];
      for (var row = 0; row < 3; row++) {
        for (var ai = 0; ai < pAngs.length; ai++) {
          var a = pAngs[ai], ca = Math.cos(a), sa = Math.sin(a);
          var sc = 0.55 + 0.45 * ca;
          var zf = pl.z + pl.len * 0.55 * sc + 0.14 * ca;
          var zb = pl.z - pl.len * 0.55 * sc - 0.26 * ca;
          var zz = row === 0 ? zf : (row === 1 ? (zf + zb) * 0.5 : zb);
          var lift = row === 0 ? 0.17 : (row === 1 ? 0.06 : 0.015);
          var yy = pl.yc + pl.ry * ca - 0.10 * (1 - ca) + lift;
          ppos.push(pl.rx * sa, yy, zz);
        }
      }
      // front rim skirt (thick lip hanging down over the next plate)
      for (var ri = 0; ri < pAngs.length; ri++) {
        var a2 = pAngs[ri], ca2 = Math.cos(a2), sa2 = Math.sin(a2);
        var fx2 = pl.rx * sa2 * 1.01;
        var fy2 = pl.yc + pl.ry * ca2 - 0.10 * (1 - ca2) + 0.17 - 0.36;
        var fz2 = pl.z + pl.len * 0.55 * (0.55 + 0.45 * ca2) + 0.14 * ca2 + 0.05;
        ppos.push(fx2, fy2, fz2);
      }
      for (var r1 = 0; r1 < 2; r1++) {
        for (var q1 = 0; q1 < pAngs.length - 1; q1++) {
          var A = r1 * 5 + q1, B = A + 1, Cc = A + 5, D = B + 5;
          pidx.push(A, B, Cc, B, D, Cc);
        }
      }
      for (var q2 = 0; q2 < pAngs.length - 1; q2++) {
        var F0 = q2, F1 = q2 + 1, L0 = 15 + q2, L1 = 15 + q2 + 1;
        pidx.push(F0, L0, F1, F1, L0, L1);
      }
      var plate = makeGeo(ppos, pidx);
      (function (plIndex, plRef) {
        tagGeo(plate, function (x, y, z, cc) {
          var topness = clamp((y - plRef.yc) / (plRef.ry * 0.92), 0, 1);
          cc.copy(K_SHELL).lerp(K_SHELL_L, 0.25 + topness * 0.55);
          // plate-specific value offset so overlapping plates read as layers
          cc.multiplyScalar(0.9 + 0.1 * Math.sin(plIndex * 1.9 + z * 1.3));
          if (y < plRef.yc + plRef.ry * 0.34) cc.lerp(K_LIP, 0.35);
          // moss / lichen crown
          var ang = Math.atan2(x, Math.max(0.001, y - plRef.yc));
          var moss = smoothstep(0.12, 0.88, topness) * (0.62 + 0.38 * Math.sin(ang * 2.2 + plIndex * 1.3 + z * 1.1));
          cc.lerp(K_MOSS, clamp(moss, 0, 1) * 0.92);
          if (topness > 0.62 && Math.sin(x * 2.1 + z * 1.7 + plIndex) > 0.35) cc.lerp(K_FUNGUS_L, 0.28);
          if (topness < 0.25) cc.lerp(K_MOSS_D, 0.25);
        }, 0, 0);
      })(pi, pl);
      parts.push(plate);
    }

    // --- Shell growths: mushrooms, shelf fungi, hanging moss ---
    function addMushroom(x, y, z, r, h, tintHex, capHex) {
      var stem = loftPath([[x, y, z], [x + r * 0.12, y + h * 0.55, z + r * 0.06], [x + r * 0.18, y + h * 0.72, z + r * 0.08]],
        function (t) { return [r * (0.17 - 0.04 * t), r * (0.16 - 0.03 * t)]; }, 4, { altRef: [1, 0, 0] });
      tagGeo(stem, function (xx, yy, zz, cc) { cc.copy(K_BELLY).lerp(K_DARK, smoothstep(y + h * 0.3, y, yy) * 0.5); }, 0, 0);
      parts.push(stem);
      var capPts = [[x + r * 0.16, y + h * 0.66, z + r * 0.07], [x + r * 0.2, y + h * 0.88, z + r * 0.09], [x + r * 0.22, y + h * 1.04, z + r * 0.1]];
      var capGeo = loftPath(capPts, function (t) {
        var rr = t < 0.5 ? (0.62 + 0.76 * t) : (1.0 - 1.5 * (t - 0.5));
        return [r * rr, r * rr];
      }, 6, { altRef: [1, 0, 0] });
      tagGeo(capGeo, function (xx, yy, zz, cc) {
        cc.copy(tintHex);
        var t = clamp((yy - (y + h * 0.66)) / (h * 0.4), 0, 1);
        cc.lerp(capHex, 0.25 + 0.55 * (1 - Math.abs(t - 0.35)));
        var rad = Math.sqrt(xx * xx + zz * zz);
        cc.multiplyScalar(0.86 + 0.14 * Math.sin(rad * 9.0 + xx * 2.0));
      }, 0, 0);
      parts.push(capGeo);
    }
    addMushroom(-1.35, 5.36, 0.35, 0.62, 0.80, K_FUNGUS, K_FUNGUS_L);
    addMushroom(0.95, 5.86, -0.65, 0.78, 0.92, K_FUNGUS, K_FUNGUS_L);
    addMushroom(1.85, 5.34, -2.05, 0.50, 0.64, K_FUNGUS, K_FUNGUS_L);
    addMushroom(-0.45, 5.72, -2.65, 0.56, 0.70, K_FUNGUS, K_FUNGUS_L);

    function addShelf(x, y, z, dirX, dirZ, r, tint) {
      var pos = [], idx = [];
      var nx = dirX, nz = dirZ;
      var tx = -nz, tz = nx;
      pos.push(x, y, z);
      pos.push(x + nx * r * 0.9 - tx * r * 0.75, y - 0.06, z + nz * r * 0.9 - tz * r * 0.75);
      pos.push(x + nx * r * 1.15, y - 0.14, z + nz * r * 1.15);
      pos.push(x + nx * r * 0.9 + tx * r * 0.75, y - 0.06, z + nz * r * 0.9 + tz * r * 0.75);
      pos.push(x, y - 0.26, z);
      idx.push(0, 1, 2, 0, 2, 3, 0, 4, 1, 1, 4, 2, 2, 4, 3, 3, 4, 0);
      var g = makeGeo(pos, idx);
      tagGeo(g, function (xx, yy, zz, cc) {
        cc.copy(tint).lerp(K_BELLY, clamp((y - yy) * 2.2, 0, 1) * 0.55);
      }, 0, 0);
      parts.push(g);
    }
    addShelf(2.86, 4.42, 0.45, 0.85, 0.4, 0.78, K_FUNGUS_L);
    addShelf(-2.92, 4.22, -1.15, -0.9, -0.25, 0.7, K_FUNGUS_L);
    addShelf(1.64, 4.62, 2.08, 0.5, 0.8, 0.62, K_FUNGUS);

    // hanging moss strands under the shell rim
    var mossClumps = [
      [-2.95, 3.62, -0.75, 1.15], [2.85, 3.55, -1.95, 0.95], [2.25, 3.72, 1.32, 0.9]
    ];
    for (var mc = 0; mc < mossClumps.length; mc++) {
      var M = mossClumps[mc];
      for (var ms = -1; ms <= 1; ms++) {
        var mox = M[0] + ms * 0.22, moz = M[2] + ms * 0.12;
        var ml = M[3] * (0.78 + 0.22 * ((ms + 1) % 2));
        var pos2 = [mox - 0.07, M[1], moz, mox + 0.07, M[1], moz, mox + 0.03 + ms * 0.05, M[1] - ml, moz + 0.04];
        var mg = makeGeo(pos2, [0, 1, 2]);
        (function (row) { tagGeo(mg, function (xx, yy, zz, cc) { cc.copy(K_MOSS).lerp(K_MOSS_D, clamp((M[1] - yy) / ml, 0, 1) * 0.7); }, 0, 0); })(ms);
        parts.push(mg);
      }
    }

    // --- Neck: 9 segments, flared base, vertebra collars, dorsal ridge ---
    var neckPts = [
      [0, 4.42, 2.55], [0, 5.52, 3.55], [0, 6.68, 4.35], [0, 7.84, 4.95],
      [0, 8.98, 5.38], [0, 10.10, 5.72], [0, 11.20, 5.98], [0, 12.25, 6.20],
      [0, 13.12, 6.38], [0, 13.85, 6.52]
    ];
    var neckRad = [1.60, 1.34, 1.12, 0.95, 0.84, 0.75, 0.68, 0.63, 0.60, 0.58];
    function neckFlex(y) {
      var t = clamp((y - 4.42) / (13.85 - 4.42), 0, 1);
      return Math.pow(t, 1.15);
    }
    var neck = loftPath(neckPts, radList(neckRad), 7, { ref: [1, 0, 0] });
    tagGeo(neck, function (x, y, z, cc) {
      var front = clamp((z - (3.2 + (y - 4.4) * 0.58)) * 0.6 + 0.4, 0, 1);
      cc.copy(K_BODY).lerp(K_BELLY, front * 0.72);
      cc.lerp(K_BACK, smoothstep(0.3, -0.7, (z - (3.2 + (y - 4.4) * 0.58)) * 0.9) * 0.65);
      // throat fold bands
      cc.multiplyScalar(0.9 + 0.1 * Math.sin(y * 6.5));
      // mossy dorsal stripe
      var back = clamp(0.5 - (z - (3.0 + (y - 4.4) * 0.58)) * 0.7, 0, 1);
      cc.lerp(K_MOSS, back * 0.55);
    }, 1, function (x, y) { return neckFlex(y); });
    parts.push(neck);

    // vertebra collar rings at 5 stations
    var collarTs = [0.20, 0.38, 0.55, 0.72, 0.88];
    for (var ci = 0; ci < collarTs.length; ci++) {
      var ct = collarTs[ci];
      var f = ct * (neckPts.length - 1);
      var i0 = Math.floor(f), i1 = Math.min(neckPts.length - 1, i0 + 1), ft = f - i0;
      var np0 = neckPts[i0], np1 = neckPts[i1];
      var nx0 = np0[0] + (np1[0] - np0[0]) * ft, ny0 = np0[1] + (np1[1] - np0[1]) * ft, nz0 = np0[2] + (np1[2] - np0[2]) * ft;
      var nr = (neckRad[i0] + (neckRad[i1] - neckRad[i0]) * ft) * 1.07;
      var dirY = (np1[1] - np0[1]), dirZ = (np1[2] - np0[2]);
      var dl = Math.sqrt(dirY * dirY + dirZ * dirZ) || 1;
      var oy = -dirZ / dl * 0.17, oz = dirY / dl * 0.17;
      var collar = loftPath([[nx0 - 0, ny0 - oy, nz0 - oz], [nx0, ny0 + oy, nz0 + oz]],
        function () { return [nr, nr]; }, 7, { ref: [1, 0, 0] });
      tagGeo(collar, function (x, y, z, cc) { cc.copy(K_SHELL_L).lerp(K_HORN, 0.35); }, 1, function (x, y) { return neckFlex(y); });
      parts.push(collar);
    }

    // dorsal ridge crest along the back of the neck
    var rpos = [], ridx = [];
    for (var ri2 = 0; ri2 < neckPts.length; ri2++) {
      var np = neckPts[ri2];
      var nPrev = neckPts[Math.max(0, ri2 - 1)], nNext = neckPts[Math.min(neckPts.length - 1, ri2 + 1)];
      var tdy = nNext[1] - nPrev[1], tdz = nNext[2] - nPrev[2];
      var tdl = Math.sqrt(tdy * tdy + tdz * tdz) || 1;
      // back direction perpendicular to tangent (pointing up/backwards)
      var by = tdz / tdl, bz = -tdy / tdl;
      var br = neckRad[ri2] * 0.96;
      var baseX = 0, baseY = np[1] + by * br, baseZ = np[2] + bz * br;
      var tipY = np[1] + by * (br + 0.34), tipZ = np[2] + bz * (br + 0.34);
      rpos.push(baseX - 0.10, baseY, baseZ, baseX + 0.10, baseY, baseZ, baseX, tipY, tipZ);
    }
    for (var rs2 = 0; rs2 < neckPts.length - 1; rs2++) {
      var qa = rs2 * 3, qb = qa + 3;
      ridx.push(qa, qa + 2, qb, qa + 2, qb + 2, qb);
      ridx.push(qa + 1, qb + 1, qa + 2, qa + 2, qb + 1, qb + 2);
    }
    var ridge = makeGeo(rpos, ridx);
    tagGeo(ridge, function (x, y, z, cc) { cc.copy(K_MOSS_D).lerp(K_FUNGUS, clamp((y - 6) / 8, 0, 1) * 0.35); }, 1, function (x, y) { return neckFlex(y); });
    parts.push(ridge);

    // --- Head (neck part 1, flex 1) ---
    var cranium = blobGeo(0.86, 0.78, 1.00, 0, 14.32, 7.04, 7, 4);
    tagGeo(cranium, function (x, y, z, cc) {
      cc.copy(K_BODY).lerp(K_BACK, smoothstep(14.3, 15.0, y) * 0.65).lerp(K_BELLY, smoothstep(14.2, 13.7, y) * 0.55);
      cc.lerp(K_SHELL, smoothstep(7.3, 8.0, z) * 0.3);
    }, 1, 1);
    parts.push(cranium);

    // upper muzzle / beak wedge
    var muzzle = loftZ([
      { z: 7.42, y: 14.12, rx: 0.60, ry: 0.44 },
      { z: 8.02, y: 14.02, rx: 0.50, ry: 0.34 },
      { z: 8.62, y: 13.86, rx: 0.32, ry: 0.22 },
      { z: 8.98, y: 13.70, rx: 0.10, ry: 0.08 }
    ], 6, false, true);
    tagGeo(muzzle, function (x, y, z, cc) {
      cc.copy(K_BODY).lerp(K_BELLY, smoothstep(14.05, 13.75, y) * 0.6);
      cc.lerp(K_BACK, smoothstep(14.15, 14.38, y) * 0.65);
      cc.lerp(K_HORN, smoothstep(8.55, 8.98, z) * 0.72);
    }, 1, 1);
    parts.push(muzzle);
    // nostrils
    for (var ns = -1; ns <= 1; ns += 2) {
      var nost = blobGeo(0.07, 0.05, 0.11, ns * 0.28, 14.16, 8.38, 4, 2);
      tagGeo(nost, function (x, y, z, cc) { cc.copy(K_DARK); }, 1, 1);
      parts.push(nost);
    }
    // dark mouth interior wedge (attached to head, visible when jaw opens)
    var mouth = loftZ([
      { z: 7.05, y: 13.60, rx: 0.50, ry: 0.15 },
      { z: 8.15, y: 13.58, rx: 0.32, ry: 0.10 }
    ], 4, false, false);
    tagGeo(mouth, function (x, y, z, cc) { cc.copy(K_DARK).lerp(C(0x6e2f2a), 0.35); }, 1, 1);
    parts.push(mouth);

    // brow ridges + eyes + cheeks
    for (var es = -1; es <= 1; es += 2) {
      var brow = blobGeo(0.28, 0.12, 0.42, es * 0.56, 14.86, 7.44, 5, 3);
      tagGeo(brow, function (x, y, z, cc) { cc.copy(K_SHELL).lerp(K_BACK, 0.45); }, 1, 1);
      parts.push(brow);
      var eyeX = es * 0.68, eyeY = 14.46, eyeZ = 7.54;
      var eye = blobGeo(0.155, 0.155, 0.155, eyeX, eyeY, eyeZ, 5, 3);
      (function (ex, ey, ez, sgn) {
        tagGeo(eye, function (x, y, z, cc) {
          var dx = x - ex, dy = y - ey, dz = z - ez;
          var dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
          var d = (dx / dl) * sgn * 0.52 + (dy / dl) * 0.14 + (dz / dl) * 0.84;
          if (d > 0.62) cc.copy(K_DARK);
          else if (d > 0.30) cc.copy(K_EYE);
          else cc.copy(K_HORN).lerp(K_BACK, 0.25);
        }, 1, 1);
      })(eyeX, eyeY, eyeZ, es);
      parts.push(eye);
      var cheek = blobGeo(0.34, 0.44, 0.52, es * 0.60, 14.06, 7.10, 5, 3);
      tagGeo(cheek, function (x, y, z, cc) { cc.copy(K_BELLY).lerp(K_BODY, 0.45 + smoothstep(14.2, 14.5, y) * 0.3); }, 1, 1);
      parts.push(cheek);
    }

    // lower jaw (hinged, part 2)
    var jaw = loftZ([
      { z: 6.92, y: 13.30, rx: 0.52, ry: 0.20 },
      { z: 7.72, y: 13.32, rx: 0.42, ry: 0.16 },
      { z: 8.38, y: 13.40, rx: 0.14, ry: 0.08 }
    ], 6, false, true);
    tagGeo(jaw, function (x, y, z, cc) {
      cc.copy(K_BELLY).lerp(K_BACK, smoothstep(13.34, 13.48, y) * 0.5);
      cc.lerp(K_HORN, smoothstep(8.15, 8.42, z) * 0.5);
    }, 2, 1);
    parts.push(jaw);

    // ears / leaf frills (part 8)
    for (var fs = -1; fs <= 1; fs += 2) {
      var root = [fs * 0.76, 14.56, 6.74];
      var dirs = [
        [fs * 0.55, 0.45, -0.75], [fs * 0.85, 0.12, -0.55], [fs * 0.62, -0.28, -0.72]
      ];
      var ear = leafBlades(root, dirs, 0.95, 0.34, 8, function (x, y, z, cc) {
        cc.copy(K_MOSS).lerp(K_FUNGUS_L, smoothstep(0.55, 0.95, Math.sqrt((x - fs * 0.76) * (x - fs * 0.76) + (z - 6.74) * (z - 6.74))) * 0.55);
      }, 1);
      parts.push(ear);
    }

    // swept horns with growth rings (radius modulation baked in geometry)
    for (var hs = -1; hs <= 1; hs += 2) {
      var hpts = [
        [hs * 0.50, 15.02, 6.92], [hs * 0.78, 15.74, 6.42], [hs * 1.04, 16.28, 5.62],
        [hs * 1.12, 16.60, 4.72], [hs * 1.02, 16.68, 3.86]
      ];
      var horn = loftPath(hpts, function (t, i) {
        var base = 0.30 * (1 - t * 0.82) + 0.035;
        var ring = 1 + 0.15 * (i % 2 === 0 ? 1 : -0.55);
        return [base * ring, base * ring];
      }, 5, { ref: [1, 0, 0], altRef: [0, 0, 1], capEnd: true });
      tagGeo(horn, function (x, y, z, cc) {
        cc.copy(K_SHELL).lerp(K_HORN, 0.25 + smoothstep(15.0, 16.6, y) * 0.72);
        cc.multiplyScalar(0.92 + 0.08 * Math.sin(y * 16.0 + hs));
      }, 1, 1);
      parts.push(horn);
    }

    // glowing throat sac under the neck (part 1, flex 1)
    var sac = blobGeo(0.52, 0.96, 0.54, 0, 12.06, 6.78, 6, 4);
    tagGeo(sac, function (x, y, z, cc) {
      cc.copy(K_THROAT).lerp(K_THROAT_L, clamp((y - 11.2) / 1.6, 0, 1) * 0.6 + clamp(z - 6.6, 0, 1) * 0.4);
      cc.multiplyScalar(0.86 + 0.14 * Math.sin(y * 11.0));
    }, 1, 1);
    parts.push(sac);

    // --- Tail: 6-segment chain + mossy tuft (part 7) ---
    var tailPts = [
      [0, 3.05, -3.55], [0, 2.72, -4.70], [0, 2.30, -5.80], [0, 1.86, -6.80],
      [0, 1.45, -7.65], [0, 1.15, -8.35], [0, 0.95, -8.95]
    ];
    var tail = loftPath(tailPts, radList([0.95, 0.77, 0.61, 0.48, 0.37, 0.28, 0.20]), 6, { ref: [1, 0, 0] });
    tagGeo(tail, function (x, y, z, cc) {
      var t = clamp((-z - 3.55) / 5.4, 0, 1);
      cc.copy(K_BODY).lerp(K_BACK, 0.3 + t * 0.45).lerp(K_MOSS_D, smoothstep(0.5, 1, t) * 0.5);
      cc.lerp(K_BELLY, smoothstep(2.6, 1.6, y) * 0.25);
    }, 7, function (x, y, z) { return Math.pow(clamp((-z - 3.55) / 5.4, 0, 1), 1.15); });
    parts.push(tail);
    var tuft = blobGeo(0.30, 0.44, 0.52, 0, 0.84, -9.26, 5, 3);
    tagGeo(tuft, function (x, y, z, cc) { cc.copy(K_MOSS).lerp(K_FUNGUS, smoothstep(0.2, 0.8, -z - 9.2) * 0.35); }, 7, 1);
    parts.push(tuft);

    return finalize(parts);
  }

  // ======================================================================
  // REED GRAZER — jointed long-neck herd herbivore.
  // Parts: 0 body, 1 neck+head, 2 jaw, 3-6 upper legs (FL,FR,BL,BR),
  // 7 tail, 8-11 lower legs, 12 ears.
  // ======================================================================
  function buildGrazerGeo() {
    var parts = [];
    var c = new THREE.Color();

    // barrel torso: chest, barrel, haunch in one 8-station loft
    var body = loftZ([
      { z: 0.80, y: 1.04, rx: 0.20, ry: 0.24, belly: 0.25 },
      { z: 0.62, y: 1.02, rx: 0.34, ry: 0.42, belly: 0.25 },
      { z: 0.36, y: 1.00, rx: 0.40, ry: 0.47, belly: 0.28 },
      { z: 0.06, y: 0.98, rx: 0.42, ry: 0.45, belly: 0.30 },
      { z: -0.26, y: 0.99, rx: 0.44, ry: 0.49, belly: 0.30 },
      { z: -0.52, y: 1.01, rx: 0.40, ry: 0.45, belly: 0.28 },
      { z: -0.72, y: 1.03, rx: 0.28, ry: 0.33, belly: 0.22 },
      { z: -0.84, y: 1.05, rx: 0.12, ry: 0.16, belly: 0.18 }
    ], 6, true, true);
    tagGeo(body, function (x, y, z, cc) {
      var t = clamp((y - 0.58) / 0.9, 0, 1);
      cc.copy(G_CREAM).lerp(G_BODY, smoothstep(0.12, 0.5, t)).lerp(G_BACK, smoothstep(0.55, 0.95, t));
      // dappled cream spots on the back/flanks
      var spot = Math.sin(z * 9.0 + 0.5) * Math.sin(x * 6.0 + 1.2);
      if (t > 0.45 && spot > 0.32) cc.lerp(G_CREAM, 0.55);
      // shoulder and haunch shading
      cc.multiplyScalar(0.94 + 0.06 * Math.sin(z * 4.4));
      if (y < 0.78) cc.lerp(G_CREAM, 0.35);
    }, 0, 0);
    parts.push(body);

    // neck: S-curved with flared base, mane strip, tapering
    var neckPts = [
      [0, 1.06, 0.56], [0, 1.22, 0.76], [0, 1.40, 0.90], [0, 1.58, 0.99],
      [0, 1.76, 1.05], [0, 1.90, 1.10], [0, 2.02, 1.14]
    ];
    var neckRad = [0.27, 0.21, 0.175, 0.155, 0.14, 0.138, 0.15];
    function neckFlex(y) { return Math.pow(clamp((y - 1.06) / 0.96, 0, 1), 1.2); }
    var neck = loftPath(neckPts, radList(neckRad), 5, { ref: [1, 0, 0] });
    tagGeo(neck, function (x, y, z, cc) {
      cc.copy(G_WARM).lerp(G_CREAM, clamp((z - 0.75) * 2.4, 0, 1) * 0.72);
      cc.lerp(G_BACK, clamp(-x * 2.2, 0, 1) * 0.45 + clamp((y - 1.1) * 0.5, 0, 0.3));
      cc.multiplyScalar(0.92 + 0.08 * Math.sin(y * 18.0));
    }, 1, function (x, y) { return neckFlex(y); });
    parts.push(neck);

    // mane ridge along the back of the neck
    var mpos = [], midx = [];
    for (var mi = 0; mi < neckPts.length; mi++) {
      var np = neckPts[mi];
      var pv = neckPts[Math.max(0, mi - 1)], nx = neckPts[Math.min(neckPts.length - 1, mi + 1)];
      var dy = nx[1] - pv[1], dz = nx[2] - pv[2];
      var dl = Math.sqrt(dy * dy + dz * dz) || 1;
      var by = dz / dl, bz = -dy / dl;
      var br = neckRad[mi] * 0.94;
      var tip = 0.10 + 0.14 * Math.sin((mi / (neckPts.length - 1)) * Math.PI);
      mpos.push(np[0] - 0.045, np[1] + by * br, np[2] + bz * br);
      mpos.push(np[0] + 0.045, np[1] + by * br, np[2] + bz * br);
      mpos.push(np[0], np[1] + by * (br + tip), np[2] + bz * (br + tip));
    }
    for (var mq = 0; mq < neckPts.length - 1; mq++) {
      var ma = mq * 3, mb = ma + 3;
      midx.push(ma, ma + 2, mb, ma + 2, mb + 2, mb);
      midx.push(ma + 1, mb + 1, ma + 2, ma + 2, mb + 1, mb + 2);
    }
    var mane = makeGeo(mpos, midx);
    tagGeo(mane, function (x, y, z, cc) { cc.copy(G_RUST).lerp(G_BACK, 0.35); }, 1, function (x, y) { return neckFlex(y); });
    parts.push(mane);

    // head: cranium, tapered muzzle, cheeks, brow, eyes, nostrils, jaw, ears, horns, throat sac
    var cranium = blobGeo(0.17, 0.165, 0.23, 0, 2.05, 1.22, 5, 3);
    tagGeo(cranium, function (x, y, z, cc) {
      cc.copy(G_WARM).lerp(G_CREAM, smoothstep(2.08, 1.95, y) * 0.45).lerp(G_BACK, smoothstep(2.08, 2.2, y) * 0.55);
    }, 1, 1);
    parts.push(cranium);

    var muzzle = loftZ([
      { z: 1.12, y: 2.03, rx: 0.15, ry: 0.145 },
      { z: 1.30, y: 2.00, rx: 0.115, ry: 0.105 },
      { z: 1.45, y: 1.96, rx: 0.07, ry: 0.065 }
    ], 5, false, true);
    tagGeo(muzzle, function (x, y, z, cc) {
      cc.copy(G_WARM).lerp(G_CREAM, smoothstep(2.02, 1.9, y) * 0.5);
      cc.lerp(G_DARK, smoothstep(1.36, 1.46, z) * 0.72);
      if (z > 1.36 && y > 2.0 && Math.abs(Math.abs(x) - 0.04) < 0.035) cc.lerp(G_DARK, 0.85);
    }, 1, 1);
    parts.push(muzzle);
    for (var es = -1; es <= 1; es += 2) {
      var brow = blobGeo(0.075, 0.038, 0.115, es * 0.10, 2.145, 1.30, 4, 2);
      tagGeo(brow, function (x, y, z, cc) { cc.copy(G_BACK).lerp(G_WARM, 0.35); }, 1, 1);
      parts.push(brow);
      var eyeX = es * 0.135, eyeY = 2.072, eyeZ = 1.305;
      var eye = blobGeo(0.05, 0.05, 0.05, eyeX, eyeY, eyeZ, 4, 2);
      (function (ex, ey, ez, sgn) {
        tagGeo(eye, function (x, y, z, cc) {
          var dx = x - ex, dy = y - ey, dz = z - ez;
          var dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
          var d = (dx / dl) * sgn * 0.55 + (dy / dl) * 0.12 + (dz / dl) * 0.82;
          if (d > 0.58) cc.copy(G_DARK);
          else if (d > 0.2) cc.copy(G_EYE);
          else cc.copy(G_CREAM);
        }, 1, 1);
      })(eyeX, eyeY, eyeZ, es);
      parts.push(eye);
      // leaf-blade ears (part 12)
      var dirs = [[es * 0.85, 0.6, -0.25], [es * 0.7, 0.15, -0.6]];
      var ear = leafBlades([es * 0.15, 2.10, 1.12], dirs, 0.36, 0.19, 12, function (x, y, z, cc) {
        cc.copy(G_WARM).lerp(G_BACK, 0.45).lerp(G_RUST, clamp((y - 2.1) * 2.0, 0, 1) * 0.4);
      }, 1);
      parts.push(ear);
    }
    // lower jaw (part 2)
    var jaw = loftZ([
      { z: 1.08, y: 1.955, rx: 0.105, ry: 0.055 },
      { z: 1.28, y: 1.945, rx: 0.082, ry: 0.042 },
      { z: 1.42, y: 1.945, rx: 0.048, ry: 0.028 }
    ], 5, false, true);
    tagGeo(jaw, function (x, y, z, cc) {
      cc.copy(G_CREAM).lerp(G_WARM, 0.35).lerp(G_DARK, smoothstep(1.2, 1.42, z) * 0.35);
    }, 2, 1);
    parts.push(jaw);

    // ridged horns (growth rings baked into radii)
    for (var hs = -1; hs <= 1; hs += 2) {
      var hpts = [
        [hs * 0.085, 2.16, 1.20], [hs * 0.155, 2.29, 1.12], [hs * 0.23, 2.39, 0.98], [hs * 0.27, 2.46, 0.82]
      ];
      var horn = loftPath(hpts, function (t, i) {
        var base = 0.055 * (1 - t * 0.78) + 0.008;
        var ring = 1 + 0.20 * (i % 2 === 0 ? 1 : -0.5);
        return [base * ring, base * ring];
      }, 4, { ref: [0, 0, 1], altRef: [1, 0, 0], capEnd: true });
      tagGeo(horn, function (x, y, z, cc) {
        cc.copy(G_DARK).lerp(G_HORN, clamp((y - 2.16) / 0.30, 0, 1) * 0.95);
        cc.multiplyScalar(0.9 + 0.1 * Math.sin(y * 46.0));
      }, 1, 1);
      parts.push(horn);
    }

    // glowing throat lantern sac + root tendrils (part 1)
    var sac = blobGeo(0.085, 0.175, 0.10, 0, 1.36, 1.00, 5, 3);
    tagGeo(sac, function (x, y, z, cc) {
      var t = clamp((y - 1.22) / 0.32, 0, 1);
      cc.copy(G_THROAT).lerp(C(0xffe6bc), t * 0.72);
      cc.multiplyScalar(0.86 + 0.14 * Math.sin(y * 34.0));
    }, 1, 1);
    parts.push(sac);
    for (var rt = -1; rt <= 1; rt++) {
      var tp = [rt * 0.055, 1.47, 0.95, rt * 0.085, 1.32, 0.90, rt * 0.06, 1.20, 0.93];
      var tg = makeGeo(tp, [0, 1, 2]);
      tagGeo(tg, function (x, y, z, cc) { cc.copy(G_WARM).lerp(G_RUST, 0.4); }, 1, 1);
      parts.push(tg);
    }

    // --- Legs: 3-part articulated with hooves ---
    function buildLeg(sx, rear, upPart, loPart) {
      var upPts, upRad, loPts, loRad, hoofX, hoofZ;
      if (!rear) {
        upPts = [[sx * 0.235, 1.00, 0.40], [sx * 0.262, 0.78, 0.44], [sx * 0.262, 0.54, 0.47]];
        upRad = [0.125, 0.090, 0.062];
        loPts = [[sx * 0.262, 0.54, 0.47], [sx * 0.252, 0.34, 0.46], [sx * 0.248, 0.16, 0.47], [sx * 0.248, 0.09, 0.49]];
        loRad = [0.060, 0.048, 0.044, 0.066];
        hoofX = sx * 0.248; hoofZ = 0.495;
      } else {
        upPts = [[sx * 0.245, 1.00, -0.44], [sx * 0.272, 0.76, -0.35], [sx * 0.275, 0.54, -0.25]];
        upRad = [0.135, 0.105, 0.064];
        loPts = [[sx * 0.275, 0.54, -0.25], [sx * 0.275, 0.36, -0.38], [sx * 0.268, 0.20, -0.50], [sx * 0.262, 0.10, -0.42]];
        loRad = [0.060, 0.052, 0.044, 0.066];
        hoofX = sx * 0.262; hoofZ = -0.425;
      }
      var upper = loftPath(upPts, radList(upRad), 4, { ref: [1, 0, 0], altRef: [0, 0, 1] });
      tagGeo(upper, function (x, y, z, cc) {
        cc.copy(G_BODY).lerp(G_WARM, smoothstep(0.9, 0.6, y) * 0.6).lerp(G_BACK, smoothstep(0.8, 1.0, y) * 0.6);
      }, upPart, 1);
      parts.push(upper);
      var lower = loftPath(loPts, radList(loRad), 4, { ref: [1, 0, 0], altRef: [0, 0, 1] });
      tagGeo(lower, function (x, y, z, cc) {
        cc.copy(G_BODY).lerp(G_DARK, smoothstep(0.6, 0.16, y) * 0.85);
      }, loPart, 1);
      parts.push(lower);
      var hoof = loftPath([[hoofX, 0.12, hoofZ], [hoofX, 0.02, hoofZ + (rear ? -0.015 : 0.015)]], function (t) {
        return [0.070 + t * 0.022, 0.086 + t * 0.022];
      }, 4, { ref: [1, 0, 0], altRef: [0, 0, 1], capEnd: true });
      tagGeo(hoof, function (x, y, z, cc) { cc.copy(G_DARK).lerp(G_RUST, 0.18); }, loPart, 1);
      parts.push(hoof);
    }
    buildLeg(-1, false, 3, 8); buildLeg(1, false, 4, 9);
    buildLeg(-1, true, 5, 10); buildLeg(1, true, 6, 11);

    // --- Tail: 3-segment + tuft (part 7) ---
    var tailPts = [[0, 1.02, -0.78], [0, 0.90, -0.98], [0, 0.72, -1.12], [0, 0.56, -1.20]];
    var tail = loftPath(tailPts, radList([0.075, 0.055, 0.042, 0.032]), 4, { ref: [1, 0, 0], altRef: [0, 0, 1] });
    tagGeo(tail, function (x, y, z, cc) {
      cc.copy(G_BODY).lerp(G_DARK, clamp((1.0 - y) * 1.2, 0, 1) * 0.6);
    }, 7, function (x, y, z) { return Math.pow(clamp((-z - 0.78) / 0.42, 0, 1), 1.1); });
    parts.push(tail);
    var tuft = blobGeo(0.075, 0.15, 0.085, 0, 0.46, -1.23, 4, 3);
    tagGeo(tuft, function (x, y, z, cc) { cc.copy(G_RUST).lerp(G_BACK, 0.35).lerp(G_CREAM, clamp((y - 0.36) * 4, 0, 1) * 0.25); }, 7, 1);
    parts.push(tuft);

    return finalize(parts);
  }

  // ======================================================================
  // DUST DRIFTER SKY RAY — volumetric manta megafauna.
  // Parts: 0 body/face/gills, 1 wings, 2 tendrils/streamers, 3 tail, 4 lobes.
  // ======================================================================
  function buildRayGeo() {
    var parts = [];
    var c = new THREE.Color();

    // --- Body: 8-point elliptical rings, flattened belly, 9 stations ---
    var bst = [
      { z: 4.65, y: -0.04, w: 0.24, h: 0.18 },
      { z: 4.15, y: 0.00, w: 0.72, h: 0.42 },
      { z: 3.35, y: 0.03, w: 1.36, h: 0.58 },
      { z: 2.15, y: 0.05, w: 1.82, h: 0.66 },
      { z: 0.75, y: 0.05, w: 1.96, h: 0.68 },
      { z: -0.75, y: 0.03, w: 1.72, h: 0.58 },
      { z: -2.15, y: 0.00, w: 1.20, h: 0.42 },
      { z: -3.35, y: -0.02, w: 0.62, h: 0.24 },
      { z: -4.05, y: -0.04, w: 0.22, h: 0.12 }
    ];
    var bpos = [], bidx = [];
    for (var si = 0; si < bst.length; si++) {
      var s = bst[si];
      for (var k = 0; k < 8; k++) {
        var a = (k / 8) * TAU; // 0 = top, 2 = right equator, 4 = bottom
        var sa = Math.sin(a), ca = Math.cos(a);
        var yy = s.y + s.h * ca * (ca < 0 ? 0.58 : 1.0);
        var xx = s.w * sa * (ca < 0 ? 1.06 : 0.94);
        bpos.push(xx, yy, s.z);
      }
    }
    for (var bi = 0; bi < bst.length - 1; bi++) {
      for (var bk = 0; bk < 8; bk++) {
        var b0 = bi * 8 + bk, b1 = bi * 8 + ((bk + 1) % 8);
        var b2 = b0 + 8, b3 = b1 + 8;
        bidx.push(b0, b1, b2, b1, b3, b2);
      }
    }
    // nose + tail caps
    var noseI = bpos.length / 3; bpos.push(0, -0.04, 4.74);
    for (var nk = 0; nk < 8; nk++) bidx.push(noseI, (nk + 1) % 8, nk);
    var tailI = bpos.length / 3; bpos.push(0, -0.04, -4.12);
    var loff = (bst.length - 1) * 8;
    for (var tk = 0; tk < 8; tk++) bidx.push(tailI, loff + tk, loff + ((tk + 1) % 8));
    var body = makeGeo(bpos, bidx);
    tagGeo(body, function (x, y, z, cc) {
      // dorsal teal → flank → warm coral belly
      var up = clamp((y + 0.35) / 0.95, 0, 1);
      if (up > 0.55) { cc.copy(R_MID).lerp(R_BACK, smoothstep(0.55, 1.0, up) * 0.85); }
      else { cc.copy(R_BELLY).lerp(R_CORAL, smoothstep(0.5, 0.0, up) * 0.55).lerp(R_MID, smoothstep(0.15, 0.5, up) * 0.5); }
      // belly painted lantern rows
      if (y < -0.1) {
        var row = Math.abs(Math.sin(z * 1.7 + 0.4));
        if (row > 0.86) cc.lerp(R_SPOT, 0.42);
        else if (row < 0.25) cc.lerp(R_CORAL, 0.5);
      }
      // pale lateral edge stripe
      if (Math.abs(up - 0.42) < 0.08) cc.lerp(R_EDGE, 0.35);
      // nose warmer
      cc.lerp(R_MID, smoothstep(3.9, 4.6, z) * 0.25);
    }, 0, function (x, y, z) { return clamp((4.65 - z) / 8.7, 0, 1); });
    parts.push(body);

    // gill slits: 5 dark bands per flank
    for (var gs = -1; gs <= 1; gs += 2) {
      for (var gi = 0; gi < 5; gi++) {
        var gz = 2.60 - gi * 0.34;
        var gw = 1.36 + (2.15 - gz) * 0.36;
        gw = clamp(1.36 + (3.35 - gz) * 0.44, 1.2, 1.85);
        var gx = gs * (gw * 0.95 + 0.025);
        var gp = [gx, 0.02, gz + 0.05, gx - gs * 0.02, 0.24, gz - 0.03, gx - gs * 0.02, -0.16, gz - 0.06];
        var gg = makeGeo(gp, [0, 1, 2]);
        tagGeo(gg, function (x, y, z, cc) { cc.copy(R_GILL).lerp(R_MID, 0.15); }, 0, 0);
        parts.push(gg);
      }
    }

    // eyes: dark sclera + amber iris ring
    for (var es = -1; es <= 1; es += 2) {
      var ex = es * 0.74, ey = 0.14, ez = 3.84;
      var eye = blobGeo(0.105, 0.105, 0.105, ex, ey, ez, 5, 3);
      (function (exx, eyy, ezz, sgn) {
        tagGeo(eye, function (x, y, z, cc) {
          var dx = x - exx, dy = y - eyy, dz = z - ezz;
          var dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
          var d = (dx / dl) * sgn * 0.66 + (dy / dl) * 0.18 + (dz / dl) * 0.73;
          if (d > 0.55) cc.copy(R_DARK);
          else if (d > 0.12) cc.copy(R_EYE);
          else cc.copy(R_MID);
        }, 0, 0);
      })(ex, ey, ez, es);
      parts.push(eye);
    }

    // mouth scoop under the nose
    var mouth = loftZ([
      { z: 4.22, y: -0.24, rx: 0.46, ry: 0.07 },
      { z: 4.70, y: -0.20, rx: 0.28, ry: 0.055 }
    ], 4, false, false);
    tagGeo(mouth, function (x, y, z, cc) { cc.copy(R_DARK).lerp(C(0x6e3540), 0.35); }, 0, 0);
    parts.push(mouth);

    // dorsal ridge plates along the spine
    for (var di = 0; di < 5; di++) {
      var dz = 2.5 - di * 0.95;
      var dy = 0.62 - Math.abs(dz - 0.7) * 0.06;
      var dp = [0, dy + 0.02, dz - 0.24, 0, dy + 0.02, dz + 0.24, 0, dy + 0.26, dz - 0.08];
      var dg = makeGeo(dp, [0, 1, 2]);
      tagGeo(dg, function (x, y, z, cc) { cc.copy(R_EDGE).lerp(R_BACK, 0.35); }, 0, function (x, y, z) { return clamp((4.65 - z) / 8.7, 0, 1); });
      parts.push(dg);
    }

    // cephalic lobes: primary + secondary per side curling forward
    for (var ls = -1; ls <= 1; ls += 2) {
      var l1 = [
        [ls * 0.55, -0.04, 4.20], [ls * 0.96, -0.08, 4.86], [ls * 1.00, -0.16, 5.46], [ls * 0.74, -0.24, 5.88]
      ];
      var lobe1 = loftPath(l1, radList([0.24, 0.18, 0.12, 0.045]), 4, { ref: [0, 1, 0], capEnd: true });
      tagGeo(lobe1, function (x, y, z, cc) { cc.copy(R_MID).lerp(R_EDGE, clamp((z - 4.2) / 1.6, 0, 1) * 0.55).lerp(R_BELLY, clamp(-y * 2.2, 0, 1) * 0.5); }, 4, function (x, y, z) { return clamp((z - 4.2) / 1.7, 0, 1); });
      parts.push(lobe1);
      var l2 = [
        [ls * 0.26, -0.12, 4.42], [ls * 0.44, -0.16, 4.98], [ls * 0.42, -0.20, 5.38], [ls * 0.25, -0.22, 5.62]
      ];
      var lobe2 = loftPath(l2, radList([0.15, 0.11, 0.075, 0.035]), 3, { ref: [0, 1, 0], capEnd: true });
      tagGeo(lobe2, function (x, y, z, cc) { cc.copy(R_BELLY).lerp(R_EDGE, clamp((z - 4.4) / 1.2, 0, 1) * 0.5); }, 4, function (x, y, z) { return clamp((z - 4.4) / 1.25, 0, 1); });
      parts.push(lobe2);
    }

    // --- Wings: thick cambered airfoil with ribs, scalloped trailing lobes ---
    var span = [1.28, 2.6, 4.0, 5.4, 6.7, 7.9, 8.9, 9.65];
    var SN = span.length;
    function wingLead(t) { return 3.12 - 2.92 * t; }
    function wingTrail(t, i) {
      var base = -1.15 - 0.30 * t + 1.02 * t * t;
      var scallop = (i % 2 === 1 ? 0.55 : 0.0) * (t < 0.95 ? 1 : 0.35) * Math.sin(t * Math.PI * 0.5 + 0.25);
      return base - scallop - 0.08;
    }
    function wingThick(t) { return 0.24 * (1 - 0.68 * t) + 0.03; }
    function wingTop(t, c, side) {
      // c: 0 leading edge .. 1 trailing edge
      var lead = wingLead(t), trail = wingTrail(t, 0);
      var z = lead + (trail - lead) * c;
      var yMid = 0.10 - 0.12 * t - 0.28 * t * t * t;
      var camber = 0.30 * Math.sin(Math.PI * Math.pow(c, 0.85)) * (1 - 0.35 * t);
      return [side * (span[0] + (span[SN - 1] - span[0]) * Math.pow(t, 1.03) + (c - 0.5) * 0.22 * t), yMid + camber, z];
    }
    for (var ws = -1; ws <= 1; ws += 2) {
      var chordTop = [0, 0.32, 0.68, 1];
      var tpos = [], tcol = [], tidx = [], tpart = [], tflex = [];
      for (var ti = 0; ti < SN; ti++) {
        var t = ti / (SN - 1);
        var lead = wingLead(t), trail = wingTrail(t, ti);
        for (var ci = 0; ci < 4; ci++) {
          var cf = chordTop[ci];
          var z = lead + (trail - lead) * cf;
          var yMid = 0.10 - 0.12 * t - 0.28 * t * t * t;
          var camber = 0.34 * Math.sin(Math.PI * Math.pow(cf, 0.85)) * (1 - 0.35 * t);
          var x = ws * (span[ti] + (cf - 0.5) * 0.25 * t);
          tpos.push(x, yMid + camber, z);
          if (ci === 0) c.copy(R_EDGE).lerp(R_MID, 0.15 + t * 0.35);
          else if (ci === 1) c.copy(R_MID).lerp(R_EDGE, 0.22 + t * 0.28);
          else if (ci === 2) c.copy(R_MID).lerp(R_BACK, 0.35 + t * 0.45);
          else c.copy(R_BACK).lerp(R_MID, 0.25);
          // painted emissive spots along the mid rows
          if (((ti === 2 || ti === 4) && ci === 1) || (ti === 5 && ci === 2)) c.lerp(R_SPOT, 0.72);
          // marginal pale edge near the tip
          if (ti === SN - 1) c.lerp(R_EDGE, 0.35);
          tcol.push(c.r, c.g, c.b);
          tpart.push(1); tflex.push(t);
        }
      }
      for (var tq = 0; tq < SN - 1; tq++) {
        for (var tr = 0; tr < 3; tr++) {
          var i0 = tq * 4 + tr, i1 = i0 + 1, i2 = i0 + 4, i3 = i2 + 1;
          if (ws > 0) tidx.push(i0, i1, i2, i1, i3, i2);
          else tidx.push(i0, i2, i1, i1, i2, i3);
        }
      }
      var wingTopGeo = makeGeo(tpos, tidx);
      wingTopGeo.setAttribute("color", new THREE.Float32BufferAttribute(tcol, 3));
      wingTopGeo.setAttribute("aPart", new THREE.Float32BufferAttribute(tpart, 1));
      wingTopGeo.setAttribute("aFlex", new THREE.Float32BufferAttribute(tflex, 1));
      parts.push(wingTopGeo);

      // underside skin (3 rows) + trailing edge closure
      var upos = [], ucol = [], uidx = [], upart = [], uflex = [];
      var uc = [0.02, 0.42, 1.0];
      for (var ui = 0; ui < SN; ui++) {
        var ut = ui / (SN - 1);
        var ulead = wingLead(ut), utrail = wingTrail(ut, ui);
        var th = wingThick(ut);
        for (var uci = 0; uci < 3; uci++) {
          var uc0 = uc[uci];
          var uz = ulead + (utrail - ulead) * uc0;
          var uyMid = 0.10 - 0.12 * ut - 0.28 * ut * ut * ut;
          var uyTop = uyMid + 0.34 * Math.sin(Math.PI * Math.pow(uc0, 0.85)) * (1 - 0.35 * ut);
          var ux = ws * (span[ui] + (uc0 - 0.5) * 0.25 * ut);
          upos.push(ux, uyTop - th, uz);
          c.copy(R_BELLY).lerp(R_CORAL, 0.35 * (1 - ut));
          if (uci === 1 && (ui === 2 || ui === 4 || ui === 6)) c.lerp(R_SPOT, 0.55);
          if (uci === 2) c.lerp(R_EDGE, 0.3);
          if (uci === 0) c.lerp(R_MID, 0.45);
          c.multiplyScalar(0.94 + 0.06 * Math.sin(ui * 2.1));
          ucol.push(c.r, c.g, c.b);
          upart.push(1); uflex.push(ut);
        }
      }
      for (var uq = 0; uq < SN - 1; uq++) {
        for (var ur = 0; ur < 2; ur++) {
          var j0 = uq * 3 + ur, j1 = j0 + 1, j2 = j0 + 3, j3 = j2 + 1;
          if (ws > 0) uidx.push(j0, j1, j2, j1, j3, j2);
          else uidx.push(j0, j2, j1, j1, j2, j3);
        }
      }
      // trailing edge closure strip between top row 3 and underside row 2
      var closeBase = upos.length / 3;
      for (var qi = 0; qi < SN; qi++) {
        var qt = qi / (SN - 1);
        var qlead = wingLead(qt), qtrail = wingTrail(qt, qi);
        var qyMid = 0.10 - 0.12 * qt - 0.28 * qt * qt * qt;
        var qx = ws * (span[qi] + 0.5 * 0.25 * qt);
        upos.push(qx, qyMid + 0.022, qtrail);
        c.copy(R_BACK).lerp(R_EDGE, 0.4);
        ucol.push(c.r, c.g, c.b); upart.push(1); uflex.push(qt);
      }
      for (var qq = 0; qq < SN - 1; qq++) {
        var ta = qq * 4 + 3, tb = ta + 4;
        var ua = qq * 3 + 2, ub = ua + 3;
        var ca0 = closeBase + qq, cb0 = ca0 + 1;
        if (ws > 0) {
          uidx.push(ta, tb, ca0, tb, cb0, ca0);
          uidx.push(ua, ca0, ub, ca0, cb0, ub);
        } else {
          uidx.push(ta, ca0, tb, tb, ca0, cb0);
          uidx.push(ua, ub, ca0, ca0, ub, cb0);
        }
      }
      var wingUnder = makeGeo(upos, uidx);
      wingUnder.setAttribute("color", new THREE.Float32BufferAttribute(ucol, 3));
      wingUnder.setAttribute("aPart", new THREE.Float32BufferAttribute(upart, 1));
      wingUnder.setAttribute("aFlex", new THREE.Float32BufferAttribute(uflex, 1));
      parts.push(wingUnder);

      // leading-edge spar tube (thick wing root, tapering to tip)
      var sparPts = [];
      for (var si2 = 0; si2 < SN; si2++) {
        var st = si2 / (SN - 1);
        var sp = wingTop(st, 0, ws);
        sparPts.push([sp[0], sp[1] - 0.02, sp[2]]);
      }
      var spar = loftPath(sparPts, function (t) { return 0.135 * (1 - t * 0.74) + 0.025; }, 4, { ref: [0, 1, 0], capEnd: true });
      tagGeo(spar, function (x, y, z, cc) { cc.copy(R_EDGE).lerp(R_MID, 0.25 + smoothstep(-3, 3, z) * 0.2); }, 1, function (x, y, z) { return clamp(Math.abs(x) / 9.65, 0, 1); });
      parts.push(spar);

      // wing-finger ribs raised along the span
      var ribCs = [0.36, 0.64, 0.86];
      for (var rb = 0; rb < ribCs.length; rb++) {
        var rc = ribCs[rb];
        var rpos = [], ridx = [];
        for (var rsi = 1; rsi < SN - 1; rsi++) {
          var rt = rsi / (SN - 1);
          var rpT = wingTop(rt, rc, ws);
          var rLead = wingLead(rt), rTrail = wingTrail(rt, rsi);
          var rdz = (rTrail - rLead) * 0.035;
          rpos.push(rpT[0], rpT[1] + 0.015, rpT[2] - rdz * 0.6, rpT[0], rpT[1] + 0.095, rpT[2], rpT[0], rpT[1] + 0.015, rpT[2] + rdz * 0.6);
        }
        for (var rq = 0; rq < SN - 3; rq++) {
          var ra = rq * 3, rbI = ra + 3;
          ridx.push(ra, rbI, ra + 1, ra + 1, rbI, rbI + 1);
          ridx.push(ra + 1, rbI + 1, ra + 2, ra + 2, rbI + 1, rbI + 2);
        }
        var rib = makeGeo(rpos, ridx);
        tagGeo(rib, function (x, y, z, cc) { cc.copy(R_EDGE).lerp(R_MID, 0.35); }, 1, function (x, y, z) { return clamp(Math.abs(x) / 9.65, 0, 1); });
        parts.push(rib);
      }

      // hanging fringe streamers on the trailing edge
      for (var fi = 1; fi < SN - 1; fi += 2) {
        var ft = fi / (SN - 1);
        var fz = wingTrail(ft, fi);
        var fx = ws * span[fi];
        var fy = 0.10 - 0.12 * ft - 0.28 * ft * ft * ft;
        var fpts = [[fx, fy, fz + 0.05], [fx + 0.05 * ws, fy - 0.16, fz - 0.28], [fx + 0.14 * ws, fy - 0.20, fz - 0.62]];
        var frib = ribbon3(fpts, [0.11, 0.075, 0.02], [0.02, 0.02, 0.01], 2, {
          colorFn: function (x, y, z, cc) { cc.copy(R_EDGE).lerp(R_CORAL, 0.4); },
          flexFn: function (k) { return 0.35 + 0.25 * k; }
        });
        parts.push(frib);
      }
    }

    // --- 5 trailing tendrils: 3-vertex-wide, curled, phase-backed ---
    var tDefs = [
      { x: -1.55, len: 8.5, ph: 0.0, w: 0.17 },
      { x: -0.80, len: 11.0, ph: 0.6, w: 0.15 },
      { x: 0.0, len: 9.2, ph: 1.2, w: 0.19 },
      { x: 0.80, len: 11.5, ph: 1.9, w: 0.15 },
      { x: 1.55, len: 8.2, ph: 2.5, w: 0.17 }
    ];
    for (var td = 0; td < tDefs.length; td++) {
      var T = tDefs[td];
      var segs = 7;
      var cpts = [], wsArr = [], lifts = [];
      for (var q3 = 0; q3 <= segs; q3++) {
        var u = q3 / segs;
        var zz = -3.55 - u * T.len;
        var curlX = Math.sin(u * 3.2 + T.ph) * 0.55 * u + Math.sin(u * 6.0 + T.ph * 2.0) * 0.18 * u;
        var yy = 0.05 - u * 0.30 + Math.sin(u * 4.0 + T.ph) * 0.32 * u;
        var xx = T.x * (1 - 0.28 * u) + curlX;
        cpts.push([xx, yy, zz]);
        wsArr.push(T.w * (1 - 0.84 * u) + 0.012);
        lifts.push(T.w * 0.55 * (1 - 0.5 * u));
      }
      var tend = ribbon3(cpts, wsArr, lifts, 2, {
        colorFn: function (x, y, z, cc) {
          var uu = clamp((-z - 3.55) / 10.5, 0, 1);
          cc.copy(R_MID).lerp(R_SPOT, 0.25 + uu * 0.25).lerp(R_EDGE, uu * 0.45);
          if (x < 0) cc.multiplyScalar(0.92);
        },
        flexFn: function (k) { return k; }
      });
      parts.push(tend);
    }

    // 2 shorter pectoral streamers near the horn roots
    for (var ps = -1; ps <= 1; ps += 2) {
      var ppts = [], pws = [], plifts = [];
      var pSegs = 5;
      for (var pq = 0; pq <= pSegs; pq++) {
        var pu = pq / pSegs;
        ppts.push([
          ps * (0.95 + 0.25 * pu + 0.18 * Math.sin(pu * 4.0 + ps)),
          -0.12 - 0.25 * pu + 0.12 * Math.sin(pu * 3.2),
          3.05 - pu * 4.4
        ]);
        pws.push(0.15 * (1 - 0.82 * pu) + 0.014);
        plifts.push(0.07 * (1 - 0.5 * pu));
      }
      var streamer = ribbon3(ppts, pws, plifts, 2, {
        colorFn: function (x, y, z, cc) { cc.copy(R_BELLY).lerp(R_EDGE, clamp((3.05 - z) / 4.4, 0, 1) * 0.6); },
        flexFn: function (k) { return 0.25 + 0.5 * k; }
      });
      parts.push(streamer);
    }

    // --- Tail: 6-point whip with leaf tip (part 3) ---
    var tailPts = [
      [0, 0.0, -3.95], [0, -0.04, -4.85], [0, -0.08, -5.75],
      [0, -0.04, -6.65], [0, 0.05, -7.5], [0, 0.16, -8.3]
    ];
    var tail = loftPath(tailPts, radList([0.26, 0.19, 0.14, 0.10, 0.07, 0.04]), 4, { ref: [1, 0, 0], altRef: [0, 0, 1] });
    tagGeo(tail, function (x, y, z, cc) { cc.copy(R_BACK).lerp(R_MID, 0.25 + clamp((-z - 3.95) / 4.4, 0, 1) * 0.45); }, 3, function (x, y, z) { return clamp((-z - 3.95) / 4.35, 0, 1); });
    parts.push(tail);
    // leaf tip
    var lp = [
      0, 0.16, -8.2, 0.26, 0.20, -8.72, 0, 0.30, -9.22,
      0, 0.16, -8.2, 0, 0.30, -9.22, -0.26, 0.20, -8.72
    ];
    var leaf = makeGeo(lp, [0, 1, 2, 3, 4, 5]);
    tagGeo(leaf, function (x, y, z, cc) { cc.copy(R_EDGE).lerp(R_CORAL, 0.35); }, 3, 1);
    parts.push(leaf);

    return finalize(parts);
  }

  // ======================================================================
  // RIVER FISH — 6-sided lofted body, eye spots, tall dorsal, two-lobe tail.
  // ======================================================================
  function buildFishGeo() {
    var parts = [];
    var body = loftZ([
      { z: 0.64, y: 0.0, rx: 0.018, ry: 0.022 },
      { z: 0.48, y: 0.004, rx: 0.095, ry: 0.135 },
      { z: 0.22, y: 0.0, rx: 0.118, ry: 0.17 },
      { z: -0.06, y: 0.0, rx: 0.095, ry: 0.14 },
      { z: -0.30, y: 0.0, rx: 0.048, ry: 0.072 },
      { z: -0.46, y: 0.0, rx: 0.02, ry: 0.034 }
    ], 6, true, false);
    tagGeo(body, function (x, y, z, cc, i) {
      var yy = y / 0.17;
      cc.copy(F_MID).lerp(F_BACK, clamp(yy * 1.1 + 0.1, 0, 1)).lerp(F_BELLY, clamp(-yy * 1.2, 0, 1) * 0.92);
      if (z < -0.24) cc.lerp(F_TAIL, 0.42);
      // painted lateral line + eye spots at the head
      if (Math.abs(y - 0.01) < 0.025) cc.lerp(F_BELLY, 0.35);
      if (z > 0.38 && Math.abs(y) > 0.045 && Math.abs(y) < 0.10) cc.lerp(F_INK, 0.85);
      // gill band
      if (z > 0.24 && z < 0.31) cc.lerp(F_INK, 0.35);
    }, 0, 0);
    parts.push(body);

    // two-lobe forked tail (slightly thick, double sided)
    var tp = [
      0, 0.03, -0.42, 0.21, 0.25, -0.90, 0.0, 0.02, -0.64,
      0, -0.03, -0.42, 0.0, -0.02, -0.64, 0.20, -0.24, -0.88,
      0, 0.04, -0.42, 0.0, 0.02, -0.64, -0.21, 0.25, -0.90,
      0, -0.04, -0.42, -0.20, -0.24, -0.88, 0.0, -0.02, -0.64
    ];
    var tail = makeGeo(tp, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    tagGeo(tail, function (x, y, z, cc) {
      cc.copy(F_TAIL).lerp(F_BELLY, clamp(-z - 0.5, 0, 1) * 0.4).lerp(F_MID, clamp((y + 0.1) * 2.0, 0, 1) * 0.35);
    }, 0, 0);
    parts.push(tail);

    // tall sail dorsal fin (3 tris) + anal + 2 pectoral fins
    var dp = [0, 0.15, 0.22, 0, 0.16, -0.16, 0, 0.44, -0.09, 0, 0.15, 0.22, 0, 0.44, -0.09, 0, 0.34, 0.06];
    var dorsal = makeGeo(dp, [0, 1, 2, 3, 4, 5]);
    tagGeo(dorsal, function (x, y, z, cc) { cc.copy(F_TAIL).lerp(F_MID, 0.4).lerp(F_BELLY, clamp((y - 0.2) * 2.2, 0, 1) * 0.3); }, 0, 0);
    parts.push(dorsal);
    var ap = [0, -0.13, -0.12, 0, -0.12, -0.34, 0, -0.34, -0.26];
    var anal = makeGeo(ap, [0, 1, 2]);
    tagGeo(anal, function (x, y, z, cc) { cc.copy(F_TAIL).lerp(F_MID, 0.35); }, 0, 0);
    parts.push(anal);
    for (var side = -1; side <= 1; side += 2) {
      var pp = [
        side * 0.09, -0.04, 0.22, side * 0.30, -0.16, 0.02, side * 0.22, -0.13, -0.06,
        side * 0.09, -0.03, 0.14, side * 0.22, -0.13, -0.06, side * 0.26, -0.12, 0.0
      ];
      var pec = makeGeo(pp, [0, 1, 2, 3, 4, 5]);
      tagGeo(pec, function (x, y, z, cc) { cc.copy(F_BELLY).lerp(F_TAIL, 0.35).lerp(F_MID, 0.2); }, 0, 0);
      parts.push(pec);
    }
    return finalize(parts);
  }

  // ======================================================================
  // VALLEY SKIMMER — head + beak, cambered 3-row wings, tail fan.
  // Parts: 0 body/head/tail, 1 wings (flap via aFlex).
  // ======================================================================
  function buildBirdGeo() {
    var parts = [];
    var c = new THREE.Color();
    var body = loftZ([
      { z: 0.44, y: 0.02, rx: 0.035, ry: 0.035 },
      { z: 0.30, y: 0.02, rx: 0.085, ry: 0.08 },
      { z: 0.12, y: 0.0, rx: 0.115, ry: 0.105 },
      { z: -0.10, y: -0.01, rx: 0.095, ry: 0.085 },
      { z: -0.30, y: -0.01, rx: 0.055, ry: 0.05 },
      { z: -0.44, y: -0.01, rx: 0.03, ry: 0.028 }
    ], 4, true, false);
    tagGeo(body, function (x, y, z, cc) {
      cc.copy(B_BODY).lerp(B_WING, clamp(y * 4.0 + 0.25, 0, 1) * 0.8);
      if (z > 0.34) cc.lerp(B_TIP, 0.45);
      if (y < -0.02) cc.lerp(B_DARK, 0.35);
    }, 0, 0);
    parts.push(body);

    // head + beak
    var head = blobGeo(0.09, 0.085, 0.10, 0, 0.045, 0.42, 4, 3);
    tagGeo(head, function (x, y, z, cc) { cc.copy(B_BODY).lerp(B_WING, 0.45).lerp(B_TIP, 0.35); }, 0, 0);
    parts.push(head);
    var beakPts = [[0, 0.03, 0.48], [0, 0.015, 0.66]];
    var beak = loftPath(beakPts, function (t) { return [0.048 * (1 - t * 0.8), 0.036 * (1 - t * 0.8)]; }, 4, { ref: [0, 1, 0], capEnd: true });
    tagGeo(beak, function (x, y, z, cc) { cc.copy(B_TIP).lerp(B_DARK, smoothstep(0.5, 0.68, z) * 0.55); }, 0, 0);
    parts.push(beak);

    // cambered 3-row wings + feather-tip fingers
    var xs = [0.08, 0.26, 0.48, 0.70, 0.90];
    for (var side = -1; side <= 1; side += 2) {
      var wpos = [], wcol = [], widx = [], wpart = [], wflex = [];
      for (var si = 0; si < xs.length; si++) {
        var t = si / (xs.length - 1);
        var x = side * xs[si];
        var leadZ = 0.18 - t * 0.30;
        var trailZ = -0.24 - t * 0.34;
        var midZ = (leadZ + trailZ) * 0.5;
        var yBase = 0.03 + Math.sin(t * Math.PI) * 0.03 - t * t * 0.04;
        var camber = 0.055 * Math.sin(t * Math.PI * 0.85 + 0.35);
        var pts = [[x, yBase + 0.01, leadZ], [x, yBase + camber, midZ], [x, yBase - 0.03 * t, trailZ]];
        for (var r = 0; r < 3; r++) {
          wpos.push(pts[r][0], pts[r][1], pts[r][2]);
          if (r === 0) c.copy(B_BODY).lerp(B_WING, 0.25 + t * 0.45);
          else if (r === 1) c.copy(B_WING).lerp(B_TIP, smoothstep(0.45, 1, t) * 0.6);
          else c.copy(B_WING).lerp(B_DARK, 0.35 + t * 0.3);
          if (r === 0 && t > 0.55) c.lerp(B_BODY, 0.3);
          wcol.push(c.r, c.g, c.b);
          wpart.push(1); wflex.push(Math.pow(t, 1.15));
        }
      }
      for (var q = 0; q < xs.length - 1; q++) {
        for (var r2 = 0; r2 < 2; r2++) {
          var a0 = q * 3 + r2, a1 = a0 + 1, a2 = a0 + 3, a3 = a2 + 1;
          if (side > 0) widx.push(a0, a1, a2, a1, a3, a2);
          else widx.push(a0, a2, a1, a1, a2, a3);
        }
      }
      var wing = makeGeo(wpos, widx);
      wing.setAttribute("color", new THREE.Float32BufferAttribute(wcol, 3));
      wing.setAttribute("aPart", new THREE.Float32BufferAttribute(wpart, 1));
      wing.setAttribute("aFlex", new THREE.Float32BufferAttribute(wflex, 1));
      parts.push(wing);

      // 3 primary feather tips extending the trailing edge near the wrist
      for (var ft = 0; ft < 3; ft++) {
        var fxs = side * (0.50 + ft * 0.13);
        var fz0 = -0.30 - ft * 0.09;
        var fp = [fxs - side * 0.05, 0.0, fz0, fxs + side * 0.06, 0.0, fz0, fxs + side * 0.12, -0.03, fz0 - 0.24];
        var fg = makeGeo(fp, [0, 1, 2]);
        var fpart = new Float32Array([1, 1, 1]);
        var fflex = new Float32Array([0.72 + ft * 0.07, 0.78 + ft * 0.07, 0.92]);
        fg.setAttribute("aPart", new THREE.BufferAttribute(fpart, 1));
        fg.setAttribute("aFlex", new THREE.BufferAttribute(fflex, 1));
        fg.setAttribute("color", new THREE.BufferAttribute(new Float32Array([B_TIP.r, B_TIP.g, B_TIP.b, B_WING.r, B_WING.g, B_WING.b, B_TIP.r, B_TIP.g, B_TIP.b]), 3));
        parts.push(fg);
      }
    }

    // tail fan (two-triangle delta + notch)
    var tp = [0, 0, -0.40, 0.16, 0, -0.66, 0, 0, -0.58, 0, 0, -0.40, 0, 0, -0.58, -0.16, 0, -0.66];
    var tail = makeGeo(tp, [0, 1, 2, 3, 4, 5]);
    tagGeo(tail, function (x, y, z, cc) { cc.copy(B_WING).lerp(B_TIP, 0.45).lerp(B_DARK, 0.15); }, 0, 0);
    parts.push(tail);

    return finalize(parts);
  }

  return {
    buildColossusGeo: buildColossusGeo,
    buildGrazerGeo: buildGrazerGeo,
    buildRayGeo: buildRayGeo,
    buildFishGeo: buildFishGeo,
    buildBirdGeo: buildBirdGeo
  };
}
