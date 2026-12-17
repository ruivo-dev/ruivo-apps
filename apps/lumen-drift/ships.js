/**
 * ships.js — ambient traffic for Lumen Drift (WS-6).
 *
 * Standalone ES module. Three.js and the shared world math are passed in by
 * app.js; the world factory is only imported as a fallback.
 *
 * Public API
 * ----------
 *   import { createShips } from "./ships.js";
 *
 *   const ships = createShips(THREE, {
 *     world, terrainHeight, glowTexture, colors,   // colors: { accent, secondary, orb, deep, horizon }
 *     onPass: function (headOn, cls) {},            // optional: "whoosh" audio hook
 *   });
 *   scene.add(ships.group);                         // factory does NOT add it
 *   ships.update(dt, time, shipX, shipY, shipZ, yaw, speed, started);
 *   ships.reset();                                  // on game start
 *   ships.setPixelRatio(pixelRatio);                // on resize / adaptive quality
 *   ships.setSunView(_sunView);                     // every frame, after camera update
 *   ships.stats();
 *
 * Traffic classes (three distinct low-poly silhouettes, forward = +Z):
 *   0  trader barge  — long flat hull, three cargo pods, twin pontoons + engines
 *   1  patrol skiff  — narrow dart, twin wing outriggers, pulsing wing beacons
 *   2  racer         — slim needle with swept wings and a two-tone ribbon trail
 *
 * Routes
 * ------
 * The corridor is cut into 64-unit z sectors. Each sector deterministically
 * seeds 0-2 routes from world.rngFor(sector, ..., salts 411/412): a route
 * ping-pongs smoothly along z around a sector anchor (zc +- amp, eased turn
 * points, so nothing teleports), follows canyonCenter(z) with a seeded lateral
 * lane, weaves gently, and holds 5..12.5 above world.terrainHeight. Up to 4
 * routes whose path comes within range of the player are active; routes are
 * cached per sector and re-selected only when the player crosses a 16-unit
 * z bucket, so the same sector always produces the same traffic. Return later
 * and the same ships are still shuttling the same stretch (positions depend
 * deterministically on `time` + sector seed).
 *
 * Safety
 * ------
 * Every ship samples terrainHeight under its own x/z, is clamped to stay
 * inside the corridor walls (corridorHalf - 1.3) and never drops below
 * ground + 4.4. A soft avoidance offset nudges a ship sideways/up when the
 * player is within ~4 units, so it passes instead of ramming. Head-on passes
 * (traffic moving against the player's heading) fire the optional onPass hook.
 *
 * Perf
 * ----
 *   Draw calls: 3 InstancedMesh (barge / skiff / racer, capacity 4 each) + 1
 *   additive Points cloud (64 slots: engines, beacons, 12-point trails).
 *   ~150 tris per ship, <= 4 ships, no per-frame allocations, no particles.
 *   Fog matches the terrain haze (42..132 depth, mix to mix(horizon, orb, .34)).
 */
import { createWorld } from "./world.js";

export function createShips(THREE, config) {
  "use strict";

  var cfg = config || {};
  var world = cfg.world || createWorld();
  var canyonCenter = world.canyonCenter;
  var corridorHalf = world.corridorHalf;
  var terrainHeight = typeof cfg.terrainHeight === "function"
    ? cfg.terrainHeight
    : world.terrainHeight;

  var srcColors = cfg.colors || {};
  var colors = {
    accent: srcColors.accent || new THREE.Color(0x5eead4),
    secondary: srcColors.secondary || new THREE.Color(0x8b5cf6),
    orb: srcColors.orb || new THREE.Color(0x9cfff0),
    deep: srcColors.deep || new THREE.Color(0x050a14),
    horizon: srcColors.horizon || new THREE.Color(0x18285e),
  };

  var glowTexture = cfg.glowTexture || makeFallbackGlowTexture();

  // ---------- Small math helpers ----------
  function clamp(v, a, b) {
    return v < a ? a : (v > b ? b : v);
  }
  function smoothstep(a, b, x) {
    var t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function damp(cur, target, lambda, dt) {
    return cur + (target - cur) * (1 - Math.exp(-lambda * dt));
  }
  function shortestAngle(from, to) {
    var d = (to - from) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function makeFallbackGlowTexture() {
    if (typeof document !== "undefined" && document.createElement) {
      var size = 64;
      var canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      var ctx = canvas.getContext("2d");
      if (ctx) {
        var g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
        g.addColorStop(0, "rgba(255,255,255,1)");
        g.addColorStop(0.28, "rgba(255,255,255,0.62)");
        g.addColorStop(0.62, "rgba(255,255,255,0.14)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, size, size);
        return new THREE.CanvasTexture(canvas);
      }
    }
    var data = new Uint8Array([255, 255, 255, 255]);
    var tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  }

  var dpr = (typeof window !== "undefined" && window.devicePixelRatio)
    ? Math.min(window.devicePixelRatio, 1.75)
    : 1;

  var TAU = Math.PI * 2;
  var SECTOR_Z = 64;
  var MAX_SHIPS = 4;
  var TRAIL_LEN = 12;
  var STRIDE = 16; // 2 engines + 2 beacon/pod points + 12 trail points
  var POINT_CAP = MAX_SHIPS * STRIDE;
  var SPAWN_X = canyonCenter(0);
  var SPAWN_Z = 0;

  var group = new THREE.Group();
  group.name = "ships";

  var dummy = new THREE.Object3D();
  dummy.matrixAutoUpdate = false;
  var _c = new THREE.Color();
  var _white = new THREE.Color(0xffffff);
  var _cachedTint = new THREE.Color();

  // ---------- Fog + gouache material (same look as ecosystem.js / fauna.js) ----------
  var fogNear = { value: 42 };
  var fogFar = { value: 132 };
  var fogColor = { value: colors.horizon.clone() };

  var gouacheSun = { value: new THREE.Vector3(-0.38, 0.82, 0.42).normalize() };
  var gouacheShade = { value: new THREE.Vector3(0.68, 0.60, 0.58) };
  var gouacheInk = { value: new THREE.Color(0x4a332b) };

  var SHIP_VERT = [
    "attribute vec3 color;",
    "uniform vec3 uTint;",
    "uniform float uFogNear;",
    "uniform float uFogFar;",
    "varying vec3 vCol;",
    "varying vec3 vN;",
    "varying vec3 vView;",
    "varying float vFog;",
    "void main() {",
    "  vec3 p = position;",
    "  vec3 n = normal;",
    "  #ifdef USE_INSTANCING",
    "    p = (instanceMatrix * vec4(p, 1.0)).xyz;",
    "    n = mat3(instanceMatrix) * n;",
    "  #endif",
    "  vec3 col = color * uTint;",
    "  #ifdef USE_INSTANCING_COLOR",
    "    col *= instanceColor;",
    "  #endif",
    "  vec4 mv = modelViewMatrix * vec4(p, 1.0);",
    "  vN = normalize(normalMatrix * n);",
    "  vView = mv.xyz;",
    "  vCol = col;",
    "  vFog = smoothstep(uFogNear, uFogFar, -mv.z);",
    "  gl_Position = projectionMatrix * mv;",
    "}",
  ].join("\n");

  var SHIP_FRAG = [
    "uniform vec3 uSun;",
    "uniform vec3 uShade;",
    "uniform vec3 uInk;",
    "uniform vec3 uFogColor;",
    "uniform float uRimInk;",
    "uniform float uGlow;",
    "varying vec3 vCol;",
    "varying vec3 vN;",
    "varying vec3 vView;",
    "varying float vFog;",
    "void main() {",
    "  vec3 n = normalize(vN);",
    "  if (!gl_FrontFacing) n = -n;",
    "  vec3 sun = normalize(uSun);",
    "  float ndl = dot(n, sun);",
    "  float lit = smoothstep(-0.30, 0.50, ndl);",
    "  vec3 col = mix(vCol * uShade, vCol, lit);",
    "  col = mix(col, vCol * 1.08 + vec3(0.035, 0.03, 0.02), smoothstep(0.45, 0.90, ndl) * 0.5);",
    "  float rim = pow(1.0 - clamp(abs(dot(n, normalize(-vView))), 0.0, 1.0), 2.0);",
    "  col = mix(col, uInk, smoothstep(0.5, 0.92, rim) * uRimInk);",
    "  col += vCol * uGlow * 0.16;",
    "  col = mix(col, uFogColor, vFog);",
    "  gl_FragColor = vec4(col, 1.0);",
    "}",
  ].join("\n");

  var shipMat = new THREE.ShaderMaterial({
    uniforms: {
      uSun: gouacheSun,
      uShade: gouacheShade,
      uInk: gouacheInk,
      uTint: { value: new THREE.Color(0xffffff) },
      uFogNear: fogNear,
      uFogFar: fogFar,
      uFogColor: fogColor,
      uRimInk: { value: 0.34 },
      uGlow: { value: 0 },
    },
    vertexShader: SHIP_VERT,
    fragmentShader: SHIP_FRAG,
    side: THREE.DoubleSide,
    fog: false,
  });

  // ---------- Additive point material (engines, beacons, trails) ----------
  var POINT_VERT = [
    "attribute float aSize;",
    "attribute float aRole;",
    "attribute float aPhase;",
    "attribute float aAlpha;",
    "uniform float uTime;",
    "uniform float uPixelRatio;",
    "uniform float uSizeScale;",
    "uniform vec3 uAccent;",
    "uniform vec3 uSecondary;",
    "uniform vec3 uOrb;",
    "varying vec3 vColor;",
    "varying float vAlpha;",
    "void main() {",
    "  vec3 tint = uAccent;",
    "  if (aRole > 0.5) tint = uSecondary;",
    "  if (aRole > 1.5) tint = uOrb;",
    "  float pulse = 0.86 + 0.14 * sin(uTime * 1.8 + aPhase);",
    "  vColor = tint * pulse;",
    "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
    "  float dist = max(1.0, -mv.z);",
    "  gl_PointSize = aSize * uSizeScale * uPixelRatio * (240.0 / dist);",
    "  gl_PointSize = min(gl_PointSize, 88.0 * uPixelRatio);",
    "  float fade = 1.0 - smoothstep(42.0, 122.0, dist);",
    "  vAlpha = aAlpha * fade;",
    "  gl_Position = projectionMatrix * mv;",
    "}",
  ].join("\n");

  var POINT_FRAG = [
    "uniform sampler2D uMap;",
    "uniform float uOpacity;",
    "varying vec3 vColor;",
    "varying float vAlpha;",
    "void main() {",
    "  vec4 tex = texture2D(uMap, gl_PointCoord);",
    "  gl_FragColor = vec4(vColor * tex.rgb, tex.a * vAlpha * uOpacity);",
    "}",
  ].join("\n");

  var pointTime = { value: 0 };
  var pointPixelRatio = { value: dpr };
  var pointAccent = { value: colors.accent };
  var pointSecondary = { value: colors.secondary };
  var pointOrb = { value: colors.orb };
  var pointMap = { value: glowTexture };
  var pointOpacity = { value: 0.9 };
  var pointSizeScale = { value: 1 };

  var trafficPointMat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: pointMap,
      uTime: pointTime,
      uPixelRatio: pointPixelRatio,
      uAccent: pointAccent,
      uSecondary: pointSecondary,
      uOrb: pointOrb,
      uOpacity: pointOpacity,
      uSizeScale: pointSizeScale,
    },
    vertexShader: POINT_VERT,
    fragmentShader: POINT_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // ---------- Geometry helpers ----------
  function paintGeometry(geo, colorFn) {
    var pos = geo.getAttribute("position");
    var arr = new Float32Array(pos.count * 3);
    var c = new THREE.Color();
    for (var i = 0; i < pos.count; i++) {
      colorFn(pos.getX(i), pos.getY(i), pos.getZ(i), c);
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    return geo;
  }

  function mergeGeoms(list) {
    var totalVerts = 0;
    var totalIdx = 0;
    var i, g, p, c;
    for (i = 0; i < list.length; i++) {
      g = list[i];
      if (!g.getAttribute("normal")) g.computeVertexNormals();
      p = g.getAttribute("position");
      totalVerts += p.count;
      totalIdx += g.index ? g.index.count : p.count;
    }
    var pos = new Float32Array(totalVerts * 3);
    var nor = new Float32Array(totalVerts * 3);
    var col = new Float32Array(totalVerts * 3);
    var idx = new Uint32Array(totalIdx);
    var vo = 0;
    var io = 0;
    for (i = 0; i < list.length; i++) {
      g = list[i];
      p = g.getAttribute("position");
      c = g.getAttribute("color");
      pos.set(p.array, vo * 3);
      nor.set(g.getAttribute("normal").array, vo * 3);
      if (c) col.set(c.array, vo * 3);
      else for (var k = 0; k < p.count * 3; k++) col[vo * 3 + k] = 1;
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
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    out.computeBoundingSphere();
    return out;
  }

  // Tapered box along +Z (back at -len/2, front at +len/2), non-indexed.
  function taperBoxGeo(len, wBack, hBack, wFront, hFront, yBack, yFront) {
    var zb = -len / 2, zf = len / 2;
    var v = [
      [-wBack / 2, yBack - hBack / 2, zb],
      [wBack / 2, yBack - hBack / 2, zb],
      [wBack / 2, yBack + hBack / 2, zb],
      [-wBack / 2, yBack + hBack / 2, zb],
      [-wFront / 2, yFront - hFront / 2, zf],
      [wFront / 2, yFront - hFront / 2, zf],
      [wFront / 2, yFront + hFront / 2, zf],
      [-wFront / 2, yFront + hFront / 2, zf],
    ];
    var quads = [
      [4, 5, 6, 7],
      [1, 0, 3, 2],
      [0, 4, 7, 3],
      [5, 1, 2, 6],
      [3, 7, 6, 2],
      [0, 1, 5, 4],
    ];
    var out = [];
    for (var q = 0; q < quads.length; q++) {
      var a = v[quads[q][0]], b = v[quads[q][1]], c = v[quads[q][2]], d = v[quads[q][3]];
      out.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      out.push(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]);
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(out), 3));
    geo.computeVertexNormals();
    return geo;
  }

  // Paints: warm gouache hull set, kept neutral so the palette tint can ride.
  var C_HULL = new THREE.Color(0xefdcbb);
  var C_HULL_TOP = new THREE.Color(0xfff0d2);
  var C_HULL_LOW = new THREE.Color(0x8d7a69);
  var C_TRIM = new THREE.Color(0xecc08d);
  var C_TEAL = new THREE.Color(0x7d9c88);
  var C_INK = new THREE.Color(0x4a332b);
  var C_GLASS = new THREE.Color(0xb8ecdf);
  var C_POD = new THREE.Color(0xd9b98c);

  function hullPaint(x, y, z, c) {
    if (y > 0.05) c.copy(C_HULL).lerp(C_HULL_TOP, clamp((y - 0.05) * 2.2, 0, 1) * 0.55);
    else c.copy(C_HULL_LOW).lerp(C_HULL, clamp((y + 0.42) * 2.2, 0, 1));
    var stripe = 1 - clamp(Math.abs(y - 0.03) / 0.055, 0, 1);
    c.lerp(C_TRIM, stripe * 0.5);
    return c;
  }
  function trimPaint(x, y, z, c) {
    c.copy(C_TRIM);
    return c;
  }
  function tealPaint(x, y, z, c) {
    c.copy(C_TEAL).lerp(C_HULL, clamp((y + 0.3) * 0.8, 0, 1) * 0.25);
    return c;
  }
  function darkPaint(x, y, z, c) {
    c.copy(C_INK).lerp(C_TRIM, 0.12);
    return c;
  }
  function glassPaint(x, y, z, c) {
    c.copy(C_GLASS).lerp(C_HULL_TOP, 0.3);
    return c;
  }
  function podPaint(x, y, z, c) {
    c.copy(C_POD).lerp(C_TEAL, clamp(0.5 - y * 0.8, 0, 1) * 0.35);
    return c;
  }

  // ---------- Ship classes (forward = +Z) ----------
  function buildBargeGeo() {
    var parts = [];
    var hull = taperBoxGeo(3.4, 1.15, 0.72, 0.9, 0.56, 0, 0);
    paintGeometry(hull, hullPaint);
    parts.push(hull);
    var nose = taperBoxGeo(0.95, 0.9, 0.56, 0.16, 0.16, 0.04, 0.06);
    nose.translate(0, 0, 2.17);
    paintGeometry(nose, hullPaint);
    parts.push(nose);
    var keel = new THREE.BoxGeometry(0.78, 0.3, 2.3);
    keel.translate(0, -0.44, -0.15);
    paintGeometry(keel, darkPaint);
    parts.push(keel);
    var deck = new THREE.BoxGeometry(0.95, 0.12, 1.7);
    deck.translate(0, 0.4, -0.35);
    paintGeometry(deck, tealPaint);
    parts.push(deck);
    for (var p = 0; p < 3; p++) {
      var pod = new THREE.IcosahedronGeometry(0.34, 0);
      pod.scale(1.0, 0.88, 1.08);
      pod.translate(0, 0.86, -0.85 + p * 0.62);
      paintGeometry(pod, podPaint);
      parts.push(pod);
    }
    for (var s = -1; s <= 1; s += 2) {
      var pont = new THREE.BoxGeometry(0.32, 0.28, 2.2);
      pont.translate(s * 0.86, -0.16, -0.1);
      paintGeometry(pont, tealPaint);
      parts.push(pont);
      var eng = new THREE.CylinderGeometry(0.16, 0.2, 0.46, 6, 1, true);
      eng.rotateX(Math.PI / 2);
      eng.translate(s * 0.42, 0.04, -1.98);
      paintGeometry(eng, darkPaint);
      parts.push(eng);
      var sideFin = taperBoxGeo(0.9, 0.58, 0.1, 0.18, 0.06, 0.02, 0.06);
      sideFin.rotateY(Math.PI / 2);
      sideFin.translate(s * 1.02, -0.02, -1.3);
      paintGeometry(sideFin, trimPaint);
      parts.push(sideFin);
    }
    var tailFin = taperBoxGeo(0.85, 0.16, 0.5, 0.06, 0.2, 0.58, 0.86);
    tailFin.translate(0, 0, -1.62);
    paintGeometry(tailFin, trimPaint);
    parts.push(tailFin);
    return mergeGeoms(parts);
  }

  function buildSkiffGeo() {
    var parts = [];
    var hull = taperBoxGeo(2.6, 0.62, 0.44, 0.34, 0.22, 0, 0);
    paintGeometry(hull, hullPaint);
    parts.push(hull);
    var nose = taperBoxGeo(1.05, 0.34, 0.22, 0.06, 0.05, 0, 0.03);
    nose.translate(0, 0, 1.82);
    paintGeometry(nose, hullPaint);
    parts.push(nose);
    var canopy = new THREE.IcosahedronGeometry(0.24, 0);
    canopy.scale(0.85, 0.72, 1.7);
    canopy.translate(0, 0.28, 0.52);
    paintGeometry(canopy, glassPaint);
    parts.push(canopy);
    var bar = new THREE.BoxGeometry(0.52, 0.07, 0.2);
    bar.translate(0, 0.32, -0.2);
    paintGeometry(bar, glassPaint);
    parts.push(bar);
    for (var s = -1; s <= 1; s += 2) {
      var wing = taperBoxGeo(1.1, 0.46, 0.14, 0.16, 0.06, 0, 0);
      wing.rotateY(s * Math.PI * 0.5);
      wing.translate(s * 0.92, -0.03, 0.14);
      paintGeometry(wing, trimPaint);
      parts.push(wing);
      var pod = new THREE.IcosahedronGeometry(0.17, 0);
      pod.scale(0.8, 0.8, 1.5);
      pod.translate(s * 1.48, 0.0, 0.12);
      paintGeometry(pod, tealPaint);
      parts.push(pod);
    }
    var tailFin = taperBoxGeo(0.62, 0.1, 0.36, 0.04, 0.12, 0.44, 0.62);
    tailFin.translate(0, 0, -1.28);
    paintGeometry(tailFin, trimPaint);
    parts.push(tailFin);
    var ring = new THREE.CylinderGeometry(0.17, 0.19, 0.26, 6, 1, true);
    ring.rotateX(Math.PI / 2);
    ring.translate(0, 0.02, -1.46);
    paintGeometry(ring, darkPaint);
    parts.push(ring);
    return mergeGeoms(parts);
  }

  function buildRacerGeo() {
    var parts = [];
    var hull = taperBoxGeo(2.9, 0.44, 0.32, 0.09, 0.07, 0, 0);
    paintGeometry(hull, hullPaint);
    parts.push(hull);
    var nose = taperBoxGeo(1.05, 0.09, 0.07, 0.02, 0.03, 0, 0);
    nose.translate(0, 0, 1.95);
    paintGeometry(nose, hullPaint);
    parts.push(nose);
    var canopy = new THREE.IcosahedronGeometry(0.2, 0);
    canopy.scale(0.85, 0.7, 1.7);
    canopy.translate(0, 0.22, 0.5);
    paintGeometry(canopy, glassPaint);
    parts.push(canopy);
    for (var s = -1; s <= 1; s += 2) {
      var wing = taperBoxGeo(1.35, 0.5, 0.1, 0.14, 0.05, 0, 0);
      wing.rotateY(s * 2.02); // swept back from mid-fuselage
      wing.translate(s * 0.82, -0.02, -0.3);
      paintGeometry(wing, trimPaint);
      parts.push(wing);
      var fin = taperBoxGeo(0.5, 0.08, 0.3, 0.03, 0.06, 0.3, 0.42);
      fin.translate(s * 0.5, 0, -0.92);
      paintGeometry(fin, tealPaint);
      parts.push(fin);
    }
    var boom = new THREE.BoxGeometry(0.14, 0.16, 0.7);
    boom.translate(0, 0.04, -1.25);
    paintGeometry(boom, tealPaint);
    parts.push(boom);
    var eng = new THREE.CylinderGeometry(0.14, 0.17, 0.34, 6, 1, true);
    eng.rotateX(Math.PI / 2);
    eng.translate(0, 0.02, -1.56);
    paintGeometry(eng, darkPaint);
    parts.push(eng);
    return mergeGeoms(parts);
  }

  function makeInstanced(geo, count) {
    var mesh = new THREE.InstancedMesh(geo, shipMat, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    for (var i = 0; i < count; i++) mesh.setColorAt(i, _white);
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.count = 0;
    group.add(mesh);
    return mesh;
  }

  var bargeMesh = makeInstanced(buildBargeGeo(), MAX_SHIPS);
  var skiffMesh = makeInstanced(buildSkiffGeo(), MAX_SHIPS);
  var racerMesh = makeInstanced(buildRacerGeo(), MAX_SHIPS);

  // ---------- Additive glow / trail point cloud ----------
  var glowPos = new Float32Array(POINT_CAP * 3);
  var glowSize = new Float32Array(POINT_CAP);
  var glowRole = new Float32Array(POINT_CAP);
  var glowPhase = new Float32Array(POINT_CAP);
  var glowAlpha = new Float32Array(POINT_CAP);
  for (var gi = 0; gi < POINT_CAP; gi++) glowPos[gi * 3 + 1] = -999;

  var glowGeo = new THREE.BufferGeometry();
  var glowPosAttr = new THREE.BufferAttribute(glowPos, 3);
  glowPosAttr.setUsage(THREE.DynamicDrawUsage);
  var glowSizeAttr = new THREE.BufferAttribute(glowSize, 1);
  var glowRoleAttr = new THREE.BufferAttribute(glowRole, 1);
  var glowPhaseAttr = new THREE.BufferAttribute(glowPhase, 1);
  var glowAlphaAttr = new THREE.BufferAttribute(glowAlpha, 1);
  glowAlphaAttr.setUsage(THREE.DynamicDrawUsage);
  glowGeo.setAttribute("position", glowPosAttr);
  glowGeo.setAttribute("aSize", glowSizeAttr);
  glowGeo.setAttribute("aRole", glowRoleAttr);
  glowGeo.setAttribute("aPhase", glowPhaseAttr);
  glowGeo.setAttribute("aAlpha", glowAlphaAttr);
  glowGeo.setDrawRange(0, POINT_CAP);

  var glowPoints = new THREE.Points(glowGeo, trafficPointMat);
  glowPoints.frustumCulled = false;
  glowPoints.renderOrder = 3;
  group.add(glowPoints);

  // ---------- Deterministic per-sector routes ----------
  var sectorRoutes = new Map();

  function getSectorRoutes(s) {
    var list = sectorRoutes.get(s);
    if (list) return list;
    list = [];
    var rng = world.rngFor(s, 911, 411);
    var count = 0;
    if (rng() < 0.72) count++;
    if (rng() < 0.32) count++;
    for (var i = 0; i < count; i++) {
      var r2 = world.rngFor(s, 917 + i, 412);
      var zc = (s + 0.5) * SECTOR_Z + (r2() - 0.5) * SECTOR_Z * 0.25;
      var amp = 16 + r2() * 12;
      var clsRoll = r2();
      var cls = clsRoll < 0.34 ? 0 : (clsRoll < 0.68 ? 1 : 2);
      var speedMul = cls === 2 ? 1.28 : (cls === 0 ? 0.8 : 1.0);
      var freq = (0.09 + r2() * 0.05) * speedMul;
      var r = {
        key: s + ":" + i,
        zc: zc,
        amp: amp,
        freq: freq,
        phase: r2() * 2,
        side: r2() < 0.5 ? -1 : 1,
        lane: 1.4 + r2() * 2.2,
        cls: cls,
        alt: 5.0 + r2() * 7.5,
        weaveAmp: 0.4 + r2() * 0.6,
        weaveFreq: 0.05 + r2() * 0.05,
        phase2: r2() * TAU,
      };
      list.push(r);
    }
    sectorRoutes.set(s, list);
    return list;
  }

  function routeSample(r, t, out) {
    var u = (t * r.freq + r.phase) % 2;
    if (u < 0) u += 2;
    var tri = u < 1 ? (u * 2 - 1) : (3 - u * 2);
    var z = r.zc + r.amp * Math.sin(tri * Math.PI * 0.5);
    out.z = z;
    out.x = canyonCenter(z) + r.side * r.lane + Math.sin(z * r.weaveFreq + r.phase2) * r.weaveAmp;
  }

  function routeDistanceTo(r, z) {
    var d = Math.abs(z - r.zc) - r.amp;
    return d > 0 ? d : 0;
  }

  var tmpA = { x: 0, z: 0 };
  var tmpB = { x: 0, z: 0 };
  var tmpC = { x: 0, z: 0 };

  // ---------- Slots ----------
  function makeSlot(index) {
    return {
      index: index,
      route: null,
      yaw: 0,
      yawPrev: 0,
      dirX: 0,
      dirZ: 1,
      bank: 0,
      pitch: 0,
      yPrev: 0,
      avoidX: 0,
      avoidY: 0,
      acc: 0,
      head: 0,
      filled: 0,
      passed: false,
      // Stable minimap blip (mutated in place; consumed by the WS-5 HUD).
      blip: { active: false, wx: 0, wz: 0, group: null },
      trailX: new Float32Array(TRAIL_LEN),
      trailY: new Float32Array(TRAIL_LEN),
      trailZ: new Float32Array(TRAIL_LEN),
    };
  }

  var slots = [];
  for (var sl = 0; sl < MAX_SHIPS; sl++) slots.push(makeSlot(sl));

  var blipList = slots.map(function (s) { return s.blip; });

  var shipped = { x: SPAWN_X, y: 5, z: SPAWN_Z, fwdX: 0, fwdZ: -1 };
  var lastBucket = null;
  var resetPending = false;
  var activity = 0.8;

  function roleOf(cls) {
    return cls === 0 ? colors.orb : (cls === 1 ? colors.accent : colors.secondary);
  }

  function clearSlotPointAttrs(base) {
    for (var k = 0; k < STRIDE; k++) glowAlpha[base + k] = 0;
  }

  function setupSlotPointAttrs(slot, r) {
    var base = slot.index * STRIDE;
    var cls = r.cls;
    var role = cls === 0 ? 2 : (cls === 1 ? 0 : 1);
    var i, k;
    // engine points
    glowRole[base] = role;
    glowSize[base] = cls === 0 ? 2.6 : (cls === 1 ? 2.1 : 2.3);
    glowPhase[base] = r.phase2;
    glowRole[base + 1] = role;
    glowSize[base + 1] = cls === 0 ? 2.6 : 2.0;
    glowPhase[base + 1] = r.phase2 + 0.9;
    // beacon / cargo-pod points
    glowRole[base + 2] = 2;
    glowRole[base + 3] = 2;
    glowSize[base + 2] = cls === 0 ? 1.25 : 0.9;
    glowSize[base + 3] = cls === 0 ? 1.25 : 0.9;
    glowPhase[base + 2] = r.phase2 + 1.4;
    glowPhase[base + 3] = r.phase2 + 2.3;
    // trail points
    var trailLen = cls === 0 ? 6 : (cls === 1 ? 8 : TRAIL_LEN);
    var trailSize = cls === 0 ? 0.95 : (cls === 1 ? 0.8 : 1.05);
    for (k = 0; k < TRAIL_LEN; k++) {
      i = base + 4 + k;
      glowRole[i] = cls === 2 ? (k % 2 ? 1 : 0) : role;
      glowSize[i] = Math.max(0.3, trailSize * (1 - (k / trailLen) * 0.62));
      glowPhase[i] = r.phase2 + k * 0.7;
    }
    glowSizeAttr.needsUpdate = true;
    glowRoleAttr.needsUpdate = true;
    glowPhaseAttr.needsUpdate = true;
    clearSlotPointAttrs(base);
  }

  function releaseSlot(slot) {
    slot.route = null;
    slot.passed = false;
    slot.blip.active = false;
    clearSlotPointAttrs(slot.index * STRIDE);
  }

  function assignSlot(slot, r, time) {
    slot.route = r;
    routeSample(r, time, tmpA);
    routeSample(r, time - 0.12, tmpB);
    routeSample(r, time + 0.12, tmpC);
    var dx = tmpC.x - tmpB.x;
    var dz = tmpC.z - tmpB.z;
    var dl = Math.sqrt(dx * dx + dz * dz);
    if (dl > 0.02) {
      slot.dirX = dx / dl;
      slot.dirZ = dz / dl;
    } else {
      slot.dirX = 0;
      slot.dirZ = 1;
    }
    slot.yaw = Math.atan2(slot.dirX, slot.dirZ);
    slot.yawPrev = slot.yaw;
    slot.bank = 0;
    slot.pitch = 0;
    slot.avoidX = 0;
    slot.avoidY = 0;
    slot.acc = 0;
    slot.head = 0;
    slot.filled = 1;
    slot.passed = false;
    var gy = terrainHeight(tmpA.x, tmpA.z) + r.alt;
    slot.yPrev = gy;
    for (var k = 0; k < TRAIL_LEN; k++) {
      slot.trailX[k] = tmpA.x;
      slot.trailY[k] = gy;
      slot.trailZ[k] = tmpA.z;
    }
    setupSlotPointAttrs(slot, r);
  }

  function updateRouteSelection(time) {
    var candidates = [];
    var sMin = Math.floor((shipped.z - 130) / SECTOR_Z);
    var sMax = Math.floor((shipped.z + 160) / SECTOR_Z);
    var centerSector = Math.floor(shipped.z / SECTOR_Z);
    for (var s = sMin; s <= sMax; s++) {
      var list = getSectorRoutes(s);
      for (var i = 0; i < list.length; i++) {
        if (routeDistanceTo(list[i], shipped.z) <= 112) candidates.push(list[i]);
      }
    }
    candidates.sort(function (a, b) {
      return routeDistanceTo(a, shipped.z) - routeDistanceTo(b, shipped.z) || a.zc - b.zc;
    });
    if (candidates.length > MAX_SHIPS) candidates.length = MAX_SHIPS;

    var chosen = {};
    var k;
    for (k = 0; k < candidates.length; k++) chosen[candidates[k].key] = true;

    for (var si = 0; si < MAX_SHIPS; si++) {
      var slot = slots[si];
      if (slot.route && !chosen[slot.route.key]) releaseSlot(slot);
    }
    for (k = 0; k < candidates.length; k++) {
      var r = candidates[k];
      var holder = null;
      for (si = 0; si < MAX_SHIPS; si++) {
        if (slots[si].route === r) { holder = slots[si]; break; }
      }
      if (holder) continue;
      for (si = 0; si < MAX_SHIPS; si++) {
        if (slots[si].route === null) {
          assignSlot(slots[si], r, time);
          break;
        }
      }
    }

    // Prune far-away cached sectors so the map stays small.
    sectorRoutes.forEach(function (_list, key) {
      if (Math.abs(key - centerSector) > 10) sectorRoutes.delete(key);
    });
  }

  function writePoint(idx, px, py, pz, cyw, syw, lx, ly, lz, alpha) {
    var o = idx * 3;
    glowPos[o] = px + cyw * lx + syw * lz;
    glowPos[o + 1] = py + ly;
    glowPos[o + 2] = pz - syw * lx + cyw * lz;
    glowAlpha[idx] = alpha;
  }

  function update(dt, time, shipX, shipY, shipZ, yaw, speed, started) {
    shipped.x = shipX;
    shipped.y = shipY;
    shipped.z = shipZ;
    shipped.fwdX = -Math.sin(yaw);
    shipped.fwdZ = -Math.cos(yaw);

    var safeDt = dt > 0.1 ? 0.1 : (dt > 0 ? dt : 0);

    if (resetPending) {
      for (var rs = 0; rs < MAX_SHIPS; rs++) releaseSlot(slots[rs]);
      sectorRoutes.clear();
      lastBucket = null;
      resetPending = false;
    }

    var bucket = Math.floor((shipped.z + 40) / 16);
    if (bucket !== lastBucket) {
      lastBucket = bucket;
      updateRouteSelection(time);
    }

    var targetActivity = started ? 1 : 0.72;
    activity += (targetActivity - activity) * (1 - Math.exp(-2.2 * safeDt));

    // Live palette / fog plumbing (no allocations)
    pointTime.value = time;
    pointAccent.value = colors.accent;
    pointSecondary.value = colors.secondary;
    pointOrb.value = colors.orb;
    pointPixelRatio.value = dpr;
    pointOpacity.value = 0.72 + 0.24 * activity;
    pointSizeScale.value = 0.92 + 0.12 * activity;
    fogColor.value.copy(colors.horizon).lerp(colors.orb, 0.34);
    _c.setRGB(1, 1, 1).lerp(colors.accent, 0.04).lerp(colors.secondary, 0.025);
    shipMat.uniforms.uTint.value.copy(_c);

    var bargeCount = 0;
    var skiffCount = 0;
    var racerCount = 0;

    for (var si = 0; si < MAX_SHIPS; si++) {
      var slot = slots[si];
      var base = si * STRIDE;
      var r = slot.route;
      if (!r) {
        slot.blip.active = false;
        clearSlotPointAttrs(base);
        continue;
      }

      routeSample(r, time, tmpA);
      routeSample(r, time - 0.12, tmpB);
      routeSample(r, time + 0.12, tmpC);

      var dirX0 = tmpC.x - tmpB.x;
      var dirZ0 = tmpC.z - tmpB.z;
      var dl = Math.sqrt(dirX0 * dirX0 + dirZ0 * dirZ0);
      if (dl > 0.05) {
        slot.dirX = dirX0 / dl;
        slot.dirZ = dirZ0 / dl;
      }

      var cls = r.cls;
      var baseX = tmpA.x;
      var baseZ = tmpA.z;
      var ground0 = terrainHeight(baseX, baseZ);
      var baseY = ground0 + r.alt + Math.sin(time * 0.55 + r.phase2) * 0.45;

      // Soft avoidance so traffic passes the player instead of ramming.
      var avoidTX = 0;
      var avoidTY = 0;
      var relX = baseX - shipped.x;
      var relZ = baseZ - shipped.z;
      var hd2 = relX * relX + relZ * relZ;
      if (started && hd2 < 20.25) {
        var hd = Math.sqrt(hd2) || 0.001;
        var lat = baseX - shipped.x;
        var sgn = lat >= 0 ? 1 : -1;
        if (Math.abs(lat) < 3.2) avoidTX = sgn * (3.2 - Math.abs(lat)) * 0.95;
        var dyShip = baseY - shipped.y;
        if (Math.abs(dyShip) < 2.4 && hd < 4.2) avoidTY = (2.4 - Math.abs(dyShip)) * 0.8;
      }
      slot.avoidX = damp(slot.avoidX, avoidTX, 5, safeDt);
      slot.avoidY = damp(slot.avoidY, avoidTY, 5, safeDt);

      var cxAt = canyonCenter(baseZ);
      var lim = corridorHalf(baseZ) - 1.3;
      var px = clamp(baseX + slot.avoidX, cxAt - lim, cxAt + lim);
      var ground = terrainHeight(px, baseZ);
      var py = ground + r.alt + Math.sin(time * 0.55 + r.phase2) * 0.45 + slot.avoidY;
      if (py < ground + 4.4) py = ground + 4.4;
      var pz = baseZ;

      // Heading: smoothly turns around at the eased route ends.
      var targetYaw = Math.atan2(slot.dirX, slot.dirZ);
      var dYaw = shortestAngle(slot.yaw, targetYaw);
      slot.yaw += dYaw * (1 - Math.exp(-4.5 * safeDt));
      var yawRate = safeDt > 1e-4 ? shortestAngle(slot.yawPrev, slot.yaw) / safeDt : 0;
      slot.yawPrev = slot.yaw;
      slot.bank = damp(slot.bank, clamp(-yawRate * 0.32, -0.55, 0.55), 3.5, safeDt);
      var moveVy = safeDt > 1e-4 ? (py - slot.yPrev) / safeDt : 0;
      slot.yPrev = py;
      slot.pitch = damp(slot.pitch, clamp(-moveVy / 12, -0.28, 0.28), 4, safeDt);

      // Trail ring buffer (pushed in world space)
      slot.acc += safeDt;
      var interval = cls === 2 ? 0.045 : 0.06;
      while (slot.acc >= interval) {
        slot.acc -= interval;
        slot.trailX[slot.head] = px;
        slot.trailY[slot.head] = py;
        slot.trailZ[slot.head] = pz;
        slot.head = (slot.head + 1) % TRAIL_LEN;
        if (slot.filled < TRAIL_LEN) slot.filled++;
      }

      var dist = Math.sqrt(
        (px - shipped.x) * (px - shipped.x) +
        (py - shipped.y) * (py - shipped.y) +
        (pz - shipped.z) * (pz - shipped.z)
      );
      var fade = 1 - smoothstep(100, 132, dist);

      // Optional whoosh hook on close passes (once per pass).
      if (started) {
        var pd2 = (px - shipped.x) * (px - shipped.x) + (pz - shipped.z) * (pz - shipped.z);
        if (!slot.passed && pd2 < 36 && Math.abs(py - shipped.y) < 4.5) {
          slot.passed = true;
          if (typeof cfg.onPass === "function") {
            var headOn = slot.dirX * shipped.fwdX + slot.dirZ * shipped.fwdZ < -0.25;
            cfg.onPass(headOn, cls);
          }
        } else if (slot.passed && pd2 > 144) {
          slot.passed = false;
        }
      }

      if (fade <= 0.02) {
        slot.blip.active = false;
        clearSlotPointAttrs(base);
        continue;
      }
      slot.blip.active = true;
      slot.blip.wx = px;
      slot.blip.wz = pz;

      // Write instanced hull.
      var clsScale = cls === 0 ? 1.0 : (cls === 1 ? 0.92 : 0.86);
      var sc = fade * clsScale;
      dummy.position.set(px, py, pz);
      dummy.rotation.set(
        slot.pitch + Math.sin(time * 0.9 + r.phase2) * 0.02,
        slot.yaw,
        slot.bank + Math.sin(time * 1.3 + r.phase2) * 0.025
      );
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      _cachedTint.copy(roleOf(cls)).lerp(_white, 0.68);
      if (cls === 0) {
        bargeMesh.setMatrixAt(bargeCount, dummy.matrix);
        bargeMesh.setColorAt(bargeCount, _cachedTint);
        bargeCount++;
      } else if (cls === 1) {
        skiffMesh.setMatrixAt(skiffCount, dummy.matrix);
        skiffMesh.setColorAt(skiffCount, _cachedTint);
        skiffCount++;
      } else {
        racerMesh.setMatrixAt(racerCount, dummy.matrix);
        racerMesh.setColorAt(racerCount, _cachedTint);
        racerCount++;
      }

      // Write additive points: engines, beacons/pods, trail ribbon.
      var cyw = Math.cos(slot.yaw);
      var syw = Math.sin(slot.yaw);
      var tailZ = cls === 0 ? -2.15 : (cls === 1 ? -1.62 : -1.74);
      var engPulse = (0.72 + 0.28 * Math.sin(time * 8.5 + r.phase2)) * fade;

      if (cls === 0) {
        writePoint(base, px, py, pz, cyw, syw, 0.42, 0.04, tailZ, engPulse);
        writePoint(base + 1, px, py, pz, cyw, syw, -0.42, 0.04, tailZ, engPulse);
        var podA = (0.5 + 0.16 * Math.sin(time * 1.7 + r.phase2)) * fade;
        var podB = (0.5 + 0.16 * Math.sin(time * 1.7 + r.phase2 + 1.4)) * fade;
        writePoint(base + 2, px, py, pz, cyw, syw, 0, 0.92, -0.5, podA);
        writePoint(base + 3, px, py, pz, cyw, syw, 0, 0.92, 0.42, podB);
      } else if (cls === 1) {
        writePoint(base, px, py, pz, cyw, syw, 0, 0.04, tailZ, engPulse);
        glowAlpha[base + 1] = 0;
        var beacon = (0.32 + 0.68 * Math.pow(0.5 + 0.5 * Math.sin(time * 3.4 + r.phase2), 2)) * fade;
        writePoint(base + 2, px, py, pz, cyw, syw, 1.5, 0.1, 0.14, beacon);
        writePoint(base + 3, px, py, pz, cyw, syw, -1.5, 0.1, 0.14, beacon);
      } else {
        writePoint(base, px, py, pz, cyw, syw, 0, 0.03, tailZ, engPulse);
        glowAlpha[base + 1] = 0;
        var tipPulse = (0.5 + 0.25 * Math.sin(time * 4.1 + r.phase2)) * fade;
        writePoint(base + 2, px, py, pz, cyw, syw, 1.35, 0.06, -0.55, tipPulse);
        writePoint(base + 3, px, py, pz, cyw, syw, -1.35, 0.06, -0.55, tipPulse);
      }

      var trailLen = cls === 0 ? 6 : (cls === 1 ? 8 : TRAIL_LEN);
      var trailAlpha = (cls === 0 ? 0.5 : (cls === 1 ? 0.42 : 0.85)) * fade;
      for (var k = 0; k < TRAIL_LEN; k++) {
        var idx = base + 4 + k;
        if (k < trailLen && k < slot.filled) {
          var ti = (slot.head - 1 - k + TRAIL_LEN * 2) % TRAIL_LEN;
          var o = idx * 3;
          glowPos[o] = slot.trailX[ti];
          glowPos[o + 1] = slot.trailY[ti];
          glowPos[o + 2] = slot.trailZ[ti];
          var age = k / trailLen;
          glowAlpha[idx] = Math.pow(1 - age, 1.35) * trailAlpha;
        } else {
          glowAlpha[idx] = 0;
        }
      }
    }

    bargeMesh.count = bargeCount;
    skiffMesh.count = skiffCount;
    racerMesh.count = racerCount;
    if (bargeCount) {
      bargeMesh.instanceMatrix.needsUpdate = true;
      if (bargeMesh.instanceColor) bargeMesh.instanceColor.needsUpdate = true;
    }
    if (skiffCount) {
      skiffMesh.instanceMatrix.needsUpdate = true;
      if (skiffMesh.instanceColor) skiffMesh.instanceColor.needsUpdate = true;
    }
    if (racerCount) {
      racerMesh.instanceMatrix.needsUpdate = true;
      if (racerMesh.instanceColor) racerMesh.instanceColor.needsUpdate = true;
    }

    glowPosAttr.needsUpdate = true;
    glowAlphaAttr.needsUpdate = true;
  }

  function reset() {
    resetPending = true;
  }

  function stats() {
    var active = 0;
    var b = 0, s = 0, r = 0;
    for (var i = 0; i < MAX_SHIPS; i++) {
      var route = slots[i].route;
      if (!route) continue;
      active++;
      if (route.cls === 0) b++;
      else if (route.cls === 1) s++;
      else r++;
    }
    return {
      active: active,
      barges: b,
      skiffs: s,
      racers: r,
      cachedSectors: sectorRoutes.size,
      trailPoints: POINT_CAP,
      drawCalls: 4,
    };
  }

  function setPixelRatio(r) {
    if (typeof r === "number" && r > 0) dpr = Math.min(r, 2);
  }

  function setSunView(v) {
    gouacheSun.value.copy(v).normalize();
  }

  // Prime traffic selection / instance buffers before the first render.
  update(0, 0, SPAWN_X, 5.0, SPAWN_Z, 0, 12, false);

  return {
    group: group,
    update: update,
    reset: reset,
    setPixelRatio: setPixelRatio,
    setSunView: setSunView,
    stats: stats,
    blips: function () { return blipList; },
  };
}
