/**
 * fauna.js — ambient ground / river / sky animals for Lumen Drift (WS-6).
 *
 * Standalone ES module. Three.js and the shared world math are passed in by
 * app.js; nothing is imported except the world factory as a fallback.
 *
 * Public API
 * ----------
 *   import { createFauna } from "./fauna.js";
 *
 *   const fauna = createFauna(THREE, {
 *     world, terrainHeight, glowTexture,
 *     colors: { accent, secondary, orb, deep, horizon }, // live THREE.Color refs
 *   });
 *   scene.add(fauna.group);                 // the factory does NOT add it
 *   fauna.update(dt, time, shipX, shipY, shipZ, yaw, speed, started);
 *   fauna.reset();                          // on game start (applies next update)
 *   fauna.setPixelRatio(pixelRatio);        // on resize / adaptive quality
 *   fauna.setSunView(_sunView);             // every frame, after camera update
 *   fauna.stats();                          // debug counts
 *
 * What lives here (all deterministic from world.rngFor / hash01, no Math.random):
 *   - "moss grazers": small herd creatures grazing in valley glades. They snap
 *     to world.terrainHeight, drift slowly and hop/scatter away when the ship
 *     passes low overhead. Placement rejects river, steep slopes, peaks.
 *   - river fish schools: small fish circling along the river channel(s); the
 *     channel follows canyonCenter(z) and the world.js fork split, validated
 *     with world.riverDistance so they only swim where the river is painted.
 *   - leaping fish: periodic parabola jumps out of the channel with a burst of
 *     additive splash droplets.
 *   - "valley swifts": loose bird flocks wheeling above the corridor.
 *   - fireflies: tiny additive motes drifting around glade/moss spots.
 *
 * Streaming model
 * ---------------
 * World space is partitioned into 24x24 cells. Each cell's population comes
 * from a seeded rng (salts 201..205) and is cached; cells inside an 84-unit
 * radius of the ship are active, everything else is evicted. Returning to a
 * spot recreates the same herds/schools/flocks. reset() clears the cache so
 * the opening layout is rebuilt deterministically.
 *
 * Budget (worst case)
 * -------------------
 *   InstancedMesh: grazers (<=56), fish (<=132), birds (<=64)
 *   Points: one additive cloud (<=160) for eyes / fireflies / splash droplets
 *   Draw calls: 4. Triangles: ~7k worst case, typically ~4k.
 *   No per-frame allocations; all scratch objects are module-scoped.
 *
 * Palette / fog
 * -------------
 * Opaque animals use the same two-band gouache shader + ink rim as ecosystem.js
 * (sun uniform wired to setSunView). Vertex colours stay earthy; additive
 * glints read accent/secondary/orb live from the shared Color instances. Fog is
 * injected at 32..108 depth, mixing to mix(horizon, orb, 0.34) like the terrain.
 */
import { createWorld } from "./world.js";

export function createFauna(THREE, config) {
  "use strict";

  var cfg = config || {};
  var world = cfg.world || createWorld();
  var canyonCenter = world.canyonCenter;
  var corridorHalf = world.corridorHalf;
  function forkZone(z) {
    return typeof world.forkZone === "function" ? world.forkZone(z) : 0;
  }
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
  var CELL = 24;
  var ACTIVE_RADIUS = 104;
  var GRAZER_CAP = 56;
  var FISH_CAP = 132;
  var BIRD_CAP = 64;
  var SPARK_CAP = 160;
  var LEAP_FRAC = 0.17;
  var SPAWN_X = canyonCenter(0);
  var SPAWN_Z = 0;

  var group = new THREE.Group();
  group.name = "fauna";

  var dummy = new THREE.Object3D();
  dummy.matrixAutoUpdate = false;
  var _c = new THREE.Color();
  var _white = new THREE.Color(0xffffff);

  // ---------- Shared distance fog (same numbers as ecosystem.js / terrain haze) ----------
  var FOG_NEAR_BASE = 32;
  var FOG_FAR_BASE = 108;
  var fogNear = { value: FOG_NEAR_BASE };
  var fogFar = { value: FOG_FAR_BASE };
  var fogColor = { value: colors.horizon.clone() };

  // ---------- Quality tier (LD-033) ----------
  // Optional { radiusScale, capScale, fogScale } from app.js. Defaults are the
  // desktop baseline, so behavior is unchanged when it is not passed.
  var qualityCfg = cfg.quality || {};
  var _radiusScale = typeof qualityCfg.radiusScale === "number" ? clamp(qualityCfg.radiusScale, 0.25, 1) : 1;
  var capScale = typeof qualityCfg.capScale === "number" ? clamp(qualityCfg.capScale, 0.15, 1) : 1;
  var activeRadius = ACTIVE_RADIUS * _radiusScale;
  if (typeof qualityCfg.fogScale === "number") {
    var _fogScale = clamp(qualityCfg.fogScale, 0.3, 1);
    fogNear.value = FOG_NEAR_BASE * _fogScale;
    fogFar.value = FOG_FAR_BASE * _fogScale;
  }

  function capLimit(n) {
    return Math.max(1, Math.round(n * capScale));
  }

  // ---------- Gouache material (two-band light + warm ink rim + fog mix) ----------
  var gouacheSun = { value: new THREE.Vector3(-0.38, 0.82, 0.42).normalize() };
  var gouacheShade = { value: new THREE.Vector3(0.68, 0.60, 0.58) };
  var gouacheInk = { value: new THREE.Color(0x4a332b) };

  var ECO_VERT = [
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

  var ECO_FRAG = [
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

  var faunaMat = new THREE.ShaderMaterial({
    uniforms: {
      uSun: gouacheSun,
      uShade: gouacheShade,
      uInk: gouacheInk,
      uTint: { value: new THREE.Color(0xffffff) },
      uFogNear: fogNear,
      uFogFar: fogFar,
      uFogColor: fogColor,
      uRimInk: { value: 0.3 },
      uGlow: { value: 0 },
    },
    vertexShader: ECO_VERT,
    fragmentShader: ECO_FRAG,
    side: THREE.DoubleSide,
    fog: false,
  });

  // ---------- Additive point material (eyes, fireflies, splash droplets) ----------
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
    "  float pulse = 0.84 + 0.16 * sin(uTime * 1.8 + aPhase);",
    "  vColor = tint * pulse;",
    "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
    "  float dist = max(1.0, -mv.z);",
    "  gl_PointSize = aSize * uSizeScale * uPixelRatio * (240.0 / dist);",
    "  gl_PointSize = min(gl_PointSize, 64.0 * uPixelRatio);",
    "  float fade = 1.0 - smoothstep(30.0, 96.0, dist);",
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
  var pointOpacity = { value: 0.85 };
  var pointSizeScale = { value: 1 };

  var sparkMat = new THREE.ShaderMaterial({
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

  // ---------- Geometry helpers (same approach as ecosystem.js) ----------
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

  // Earthy paints (muted, so any palette sits on top)
  var C_GRAZER_CREAM = new THREE.Color(0xf0e2c2);
  var C_GRAZER_BACK = new THREE.Color(0x7f9a66);
  var C_GRAZER_WARM = new THREE.Color(0xd8bd94);
  var C_GRAZER_DARK = new THREE.Color(0x5b4a3c);
  var C_GRAZER_STRIPE = new THREE.Color(0xb9c79a);
  var C_FISH_BACK = new THREE.Color(0x9ed6c8);
  var C_FISH_MID = new THREE.Color(0xd9ecdc);
  var C_FISH_BELLY = new THREE.Color(0xf4e8cc);
  var C_FISH_TAIL = new THREE.Color(0x3f6f6a);
  var C_BIRD_BODY = new THREE.Color(0xf3e6c8);
  var C_BIRD_WING = new THREE.Color(0xd89a78);
  var C_BIRD_TIP = new THREE.Color(0x4a332b);

  // ---------- Grazer geometry (low-poly quadruped, forward = +Z) ----------
  function buildGrazerGeo() {
    var parts = [];
    var body = new THREE.IcosahedronGeometry(0.7, 0);
    body.scale(0.74, 0.56, 0.96);
    body.translate(0, 0.56, 0);
    paintGeometry(body, function (x, y, z, c) {
      var t = clamp((y - 0.12) / 0.62, 0, 1);
      c.copy(C_GRAZER_CREAM).lerp(C_GRAZER_BACK, smoothstep(0.15, 0.85, t));
      var stripe = 0.5 + 0.5 * Math.sin(z * 3.1 + 0.6);
      c.lerp(C_GRAZER_STRIPE, stripe * 0.28 * t);
      if (y < 0.2) c.lerp(C_GRAZER_WARM, 0.32);
      return c;
    });
    parts.push(body);

    var head = new THREE.IcosahedronGeometry(0.7, 0);
    head.scale(0.34, 0.3, 0.36);
    head.translate(0, 0.74, 0.66);
    paintGeometry(head, function (x, y, z, c) {
      c.copy(C_GRAZER_WARM).lerp(C_GRAZER_CREAM, clamp((y - 0.5) / 0.45, 0, 1) * 0.6);
      if (z > 0.92) c.lerp(C_GRAZER_DARK, 0.5);
      return c;
    });
    parts.push(head);

    for (var e = -1; e <= 1; e += 2) {
      var ear = new THREE.CylinderGeometry(0.015, 0.085, 0.26, 4, 1, true);
      ear.translate(0, 0.13, 0);
      ear.rotateZ(e * 0.38);
      ear.translate(e * 0.16, 0.94, 0.62);
      paintGeometry(ear, function (x, y, z, c) { c.copy(C_GRAZER_WARM); return c; });
      parts.push(ear);
    }

    for (var l = 0; l < 4; l++) {
      var lx = (l % 2 ? 1 : -1) * 0.3;
      var lz = ((l >> 1) ? 1 : -1) * 0.38;
      var leg = new THREE.CylinderGeometry(0.06, 0.045, 0.44, 3, 1, true);
      leg.translate(lx, 0.22, lz);
      paintGeometry(leg, function (x, y, z, c) {
        c.copy(C_GRAZER_DARK).lerp(C_GRAZER_WARM, clamp(y * 2.0, 0, 0.6));
        return c;
      });
      parts.push(leg);
    }

    var tail = new THREE.CylinderGeometry(0.02, 0.07, 0.5, 3, 1, true);
    tail.rotateX(-1.05);
    tail.translate(0, 0.52, -0.74);
    paintGeometry(tail, function (x, y, z, c) {
      c.copy(C_GRAZER_WARM).lerp(C_GRAZER_DARK, 0.3);
      return c;
    });
    parts.push(tail);

    return mergeGeoms(parts);
  }

  // ---------- Fish geometry (10 triangles, forward = +Z) ----------
  function buildFishGeo() {
    var verts = [
      // body
      0, 0, 0.46, 0, 0.14, -0.05, -0.09, 0, -0.05,
      0, 0, 0.46, 0.09, 0, -0.05, 0, 0.14, -0.05,
      0, 0, 0.46, -0.09, 0, -0.05, 0, -0.14, -0.05,
      0, 0, 0.46, 0, -0.14, -0.05, 0.09, 0, -0.05,
      0, 0, -0.3, -0.09, 0, -0.05, 0, 0.14, -0.05,
      0, 0, -0.3, 0, 0.14, -0.05, 0.09, 0, -0.05,
      0, 0, -0.3, 0, -0.14, -0.05, -0.09, 0, -0.05,
      0, 0, -0.3, 0.09, 0, -0.05, 0, -0.14, -0.05,
      // tail fin
      0, 0, -0.3, 0, 0.22, -0.64, 0, 0, -0.7,
      0, 0, -0.3, 0, 0, -0.7, 0, -0.22, -0.64,
    ];
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(verts), 3));
    geo.computeVertexNormals();
    paintGeometry(geo, function (x, y, z, c) {
      if (z < -0.34 && Math.abs(y) > 0.1) { c.copy(C_FISH_TAIL); return c; }
      if (y > 0.04) c.copy(C_FISH_BACK);
      else if (y < -0.04) c.copy(C_FISH_BELLY);
      else c.copy(C_FISH_MID);
      if (z < -0.2) c.lerp(C_FISH_TAIL, 0.35);
      return c;
    });
    return geo;
  }

  // ---------- Bird geometry (V wings, forward = +Z, flap = Y scale) ----------
  function buildBirdGeo() {
    var verts = [
      0, 0.02, 0.2, -0.62, 0.2, -0.14, 0, 0, -0.16,
      0, 0.02, 0.2, 0, 0, -0.16, 0.62, 0.2, -0.14,
      0, 0.02, 0.2, 0, 0, -0.16, 0, 0.01, -0.46,
    ];
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(verts), 3));
    geo.computeVertexNormals();
    paintGeometry(geo, function (x, y, z, c) {
      var ax = Math.abs(x);
      if (ax > 0.4) c.copy(C_BIRD_WING);
      else if (ax > 0.16) c.copy(C_BIRD_BODY).lerp(C_BIRD_WING, 0.55);
      else c.copy(C_BIRD_BODY);
      if (z < -0.3) c.lerp(C_BIRD_TIP, 0.55);
      return c;
    });
    return geo;
  }

  // ---------- Instanced meshes ----------
  function makeInstanced(geo, mat, count) {
    var mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    group.add(mesh);
    return mesh;
  }

  var grazerMesh = makeInstanced(buildGrazerGeo(), faunaMat, GRAZER_CAP);
  var fishMesh = makeInstanced(buildFishGeo(), faunaMat, FISH_CAP);
  var birdMesh = makeInstanced(buildBirdGeo(), faunaMat, BIRD_CAP);

  // ---------- Spark point cloud (capacity-sized, draw range per rebuild) ----------
  var sparkPos = new Float32Array(SPARK_CAP * 3);
  var sparkSize = new Float32Array(SPARK_CAP);
  var sparkRole = new Float32Array(SPARK_CAP);
  var sparkPhase = new Float32Array(SPARK_CAP);
  var sparkAlpha = new Float32Array(SPARK_CAP);
  for (var si = 0; si < SPARK_CAP; si++) sparkPos[si * 3 + 1] = -999;

  var sparkGeo = new THREE.BufferGeometry();
  var sparkPosAttr = new THREE.BufferAttribute(sparkPos, 3);
  sparkPosAttr.setUsage(THREE.DynamicDrawUsage);
  var sparkSizeAttr = new THREE.BufferAttribute(sparkSize, 1);
  var sparkRoleAttr = new THREE.BufferAttribute(sparkRole, 1);
  var sparkPhaseAttr = new THREE.BufferAttribute(sparkPhase, 1);
  var sparkAlphaAttr = new THREE.BufferAttribute(sparkAlpha, 1);
  sparkAlphaAttr.setUsage(THREE.DynamicDrawUsage);
  sparkGeo.setAttribute("position", sparkPosAttr);
  sparkGeo.setAttribute("aSize", sparkSizeAttr);
  sparkGeo.setAttribute("aRole", sparkRoleAttr);
  sparkGeo.setAttribute("aPhase", sparkPhaseAttr);
  sparkGeo.setAttribute("aAlpha", sparkAlphaAttr);
  sparkGeo.setDrawRange(0, 0);

  var sparkPoints = new THREE.Points(sparkGeo, sparkMat);
  sparkPoints.frustumCulled = false;
  sparkPoints.renderOrder = 3;
  group.add(sparkPoints);

  // ---------- Deterministic cell streaming ----------
  var cells = new Map();
  var activeCells = [];
  var lastCx = null;
  var lastCz = null;
  var resetPending = false;
  var activity = 0.8;

  var shipped = { x: SPAWN_X, y: 5, z: SPAWN_Z };

  var grazerProps = [];
  var fishProps = [];
  var birdProps = [];
  var fireflyProps = [];
  var sparkCursor = 0;

  function cellKey(cx, cz) {
    return cx + "," + cz;
  }

  function clearOfSpawn(x, z, radius) {
    var dx = x - SPAWN_X, dz = z - SPAWN_Z;
    return dx * dx + dz * dz > radius * radius;
  }

  // River channel helper: side 0 = main channel, +/-1 = fork channels.
  // Matches the world/river shader separation (4.4 * forkZone(z)).
  function riverXAt(z, side) {
    var c = canyonCenter(z);
    if (!side) return c;
    return c + side * 4.4 * forkZone(z);
  }

  // True when the given channel line stays in painted river water over +-range.
  function waterOK(z0, side, range) {
    for (var k = -2; k <= 2; k++) {
      var z = z0 + (k / 2) * range;
      var x = riverXAt(z, side);
      if (world.riverDistance(x, z) > 0.9) return false;
    }
    return true;
  }

  function gladeOK(x, z, riverMargin) {
    if (!world.canPlaceGround(x, z, {
      riverMargin: riverMargin,
      maxSlope: 0.42,
      maxHeight: 3.2,
      valleyOnly: true,
    })) return false;
    return world.biomeAt(x, z) === "glade";
  }

  function generateCell(cx, cz) {
    var cell = {
      cx: cx,
      cz: cz,
      grazers: [],
      fish: [],
      jumpers: [],
      birds: [],
      fireflies: [],
    };
    var rng, i, a;

    // --- Herds of moss grazers in glades (salt 201) ---
    rng = world.rngFor(cx, cz, 201);
    if (rng() < 0.5) {
      for (a = 0; a < 7; a++) {
        var hx = (cx + 0.06 + 0.88 * rng()) * CELL;
        var hz = (cz + 0.06 + 0.88 * rng()) * CELL;
        if (!clearOfSpawn(hx, hz, 7)) continue;
        if (!gladeOK(hx, hz, 1.3)) continue;
        var herdCount = 2 + Math.floor(rng() * 3);
        var herdRole = rng() < 0.5 ? 2 : 0;
        for (i = 0; i < herdCount; i++) {
          var ang = rng() * TAU;
          var rad = 0.8 + rng() * 1.7;
          var gx = hx + Math.cos(ang) * rad;
          var gz = hz + Math.sin(ang) * rad;
          if (!clearOfSpawn(gx, gz, 6)) continue;
          if (!gladeOK(gx, gz, 1.2)) continue;
          cell.grazers.push({
            x: gx,
            z: gz,
            baseY: terrainHeight(gx, gz),
            scale: 1.0 + rng() * 0.55,
            phase: rng() * TAU,
            yaw: rng() * TAU,
            px: gx,
            pz: gz,
            spook: 0,
            role: herdRole,
            spark: -1,
          });
        }
        break;
      }
    }

    // --- River fish schools (salt 202) ---
    rng = world.rngFor(cx, cz, 202);
    if (rng() < 0.5) {
      for (a = 0; a < 6; a++) {
        var fz = (cz + 0.1 + 0.8 * rng()) * CELL;
        var fork = forkZone(fz);
        var side = 0;
        if (fork > 0.5 && rng() < 0.8) side = rng() < 0.5 ? -1 : 1;
        var amp = 0.9 + rng() * 1.3;
        if (!waterOK(fz, side, amp * 1.6 + 1.4)) continue;
        var schoolCount = 4 + Math.floor(rng() * 3);
        var schoolRole = rng() < 0.6 ? 0 : 1;
        for (i = 0; i < schoolCount; i++) {
          cell.fish.push({
            kind: 0,
            z0: fz + (rng() - 0.5) * 1.6,
            side: side,
            amp: amp * (0.75 + rng() * 0.5),
            speed: 1.0 + rng() * 0.8,
            phase: rng() * TAU,
            lane: (rng() - 0.5) * 0.9,
            wig: 0.18 + rng() * 0.22,
            size: 0.75 + rng() * 0.4,
            role: schoolRole,
          });
        }
        break;
      }
    }

    // --- Leaping fish (salt 203) ---
    rng = world.rngFor(cx, cz, 203);
    if (rng() < 0.3) {
      for (a = 0; a < 5; a++) {
        var jz = (cz + 0.15 + 0.7 * rng()) * CELL;
        var jfork = forkZone(jz);
        var jside = 0;
        if (jfork > 0.5 && rng() < 0.8) jside = rng() < 0.5 ? -1 : 1;
        var jlen = 1.1 + rng() * 0.8;
        if (!waterOK(jz, jside, jlen * 0.5 + 0.2)) continue;
        cell.jumpers.push({
          kind: 1,
          z0: jz,
          side: jside,
          len: jlen,
          dir: rng() < 0.5 ? -1 : 1,
          h: 1.2 + rng() * 1.1,
          period: 7 + rng() * 5,
          phase: rng() * 7,
          size: 0.95 + rng() * 0.35,
          role: rng() < 0.5 ? 2 : 1,
          sparkBase: -1,
        });
        break;
      }
    }

    // --- Valley swift flocks (salt 204) ---
    rng = world.rngFor(cx, cz, 204);
    if (rng() < 0.26) {
      for (a = 0; a < 4; a++) {
        var bz = (cz + 0.1 + 0.8 * rng()) * CELL;
        var cbx = canyonCenter(bz);
        var hw = corridorHalf(bz);
        var bx = cbx + (rng() * 2 - 1) * (hw + 0.5);
        if (!clearOfSpawn(bx, bz, 9)) continue;
        var baseY = Math.max(terrainHeight(bx, bz) + 8.5, 9.5) + rng() * 6.0;
        if (baseY > 26) baseY = 26;
        var birdCount = 3 + Math.floor(rng() * 4);
        var orbDir = rng() < 0.5 ? 1 : -1;
        var rx = 2.3 + rng() * 2.7;
        var rz = 1.8 + rng() * 2.2;
        var orbW = (0.32 + rng() * 0.3) * orbDir;
        var orbPhase = rng() * TAU;
        var flapW = 6.5 + rng() * 2.5;
        for (i = 0; i < birdCount; i++) {
          cell.birds.push({
            cx: bx,
            cz: bz,
            baseY: baseY,
            rx: rx,
            rz: rz,
            orbW: orbW,
            phase: orbPhase + i * 0.32,
            fx: (i % 2 ? 1 : -1) * (0.35 + i * 0.26) + (rng() - 0.5) * 0.4,
            fz: -i * 0.72 + (rng() - 0.5) * 0.3,
            bobPhase: rng() * TAU,
            flapPhase: rng() * TAU,
            flapW: flapW,
            size: 0.8 + rng() * 0.36,
            bankBase: clamp(-orbW * 1.9, -0.5, 0.5),
          });
        }
        break;
      }
    }

    // --- Fireflies over glade / moss spots (salt 205) ---
    rng = world.rngFor(cx, cz, 205);
    if (rng() < 0.3) {
      for (a = 0; a < 3; a++) {
        var fx0 = (cx + 0.1 + 0.8 * rng()) * CELL;
        var fz0 = (cz + 0.1 + 0.8 * rng()) * CELL;
        if (!clearOfSpawn(fx0, fz0, 5)) continue;
        if (!world.canPlaceGround(fx0, fz0, {
          riverMargin: 0.9,
          maxSlope: 0.5,
          maxHeight: 4.0,
          valleyOnly: true,
        })) continue;
        if (world.biomeAt(fx0, fz0) === "peak") continue;
        var fyCount = 2 + Math.floor(rng() * 2);
        for (i = 0; i < fyCount; i++) {
          var fa = rng() * TAU;
          var fr = 0.4 + rng() * 1.8;
          var mxx = fx0 + Math.cos(fa) * fr;
          var mzz = fz0 + Math.sin(fa) * fr;
          cell.fireflies.push({
            x: mxx,
            y: terrainHeight(mxx, mzz) + 0.7 + rng() * 2.0,
            z: mzz,
            amp: 0.35 + rng() * 0.65,
            amp2: 0.25 + rng() * 0.5,
            phase: rng() * TAU,
            speed: 0.5 + rng() * 0.5,
            role: rng() < 0.7 ? 0 : 1,
            spark: -1,
          });
        }
        break;
      }
    }

    return cell;
  }

  // ---------- Spark slot allocation (deterministic per rebuild) ----------
  function allocSpark(role, size, phase) {
    if (sparkCursor >= capLimit(SPARK_CAP)) return -1;
    var idx = sparkCursor++;
    sparkRole[idx] = role;
    sparkSize[idx] = size;
    sparkPhase[idx] = phase;
    sparkAlpha[idx] = 0;
    sparkPos[idx * 3] = 0;
    sparkPos[idx * 3 + 1] = -999;
    sparkPos[idx * 3 + 2] = 0;
    return idx;
  }

  function allocSparkBlock(n, role, size, phase) {
    if (sparkCursor + n > capLimit(SPARK_CAP)) return -1;
    var base = sparkCursor;
    for (var k = 0; k < n; k++) {
      sparkRole[sparkCursor] = role;
      sparkSize[sparkCursor] = size;
      sparkPhase[sparkCursor] = phase + k * 1.37;
      sparkAlpha[sparkCursor] = 0;
      sparkPos[sparkCursor * 3] = 0;
      sparkPos[sparkCursor * 3 + 1] = -999;
      sparkPos[sparkCursor * 3 + 2] = 0;
      sparkCursor++;
    }
    return base;
  }

  function rebuildActiveProps() {
    grazerProps = [];
    fishProps = [];
    birdProps = [];
    fireflyProps = [];
    sparkCursor = 0;

    for (var c = 0; c < activeCells.length; c++) {
      var cell = activeCells[c];
      var i, p;

      for (i = 0; i < cell.grazers.length; i++) {
        if (grazerProps.length >= capLimit(GRAZER_CAP)) break;
        p = cell.grazers[i];
        p.spark = allocSpark(p.role, 0.5 + p.scale * 0.22, p.phase);
        grazerProps.push(p);
      }
      for (i = 0; i < cell.fish.length; i++) {
        if (fishProps.length >= capLimit(FISH_CAP)) break;
        fishProps.push(cell.fish[i]);
      }
      for (i = 0; i < cell.jumpers.length; i++) {
        if (fishProps.length >= capLimit(FISH_CAP)) break;
        p = cell.jumpers[i];
        p.sparkBase = allocSparkBlock(6, 2, 0.52, p.phase);
        fishProps.push(p);
      }
      for (i = 0; i < cell.birds.length; i++) {
        if (birdProps.length >= capLimit(BIRD_CAP)) break;
        birdProps.push(cell.birds[i]);
      }
      for (i = 0; i < cell.fireflies.length; i++) {
        p = cell.fireflies[i];
        p.spark = allocSpark(p.role, 0.55 + p.amp * 0.35, p.phase);
        fireflyProps.push(p);
      }
    }

    sparkGeo.setDrawRange(0, sparkCursor);
    sparkPosAttr.needsUpdate = true;
    sparkSizeAttr.needsUpdate = true;
    sparkRoleAttr.needsUpdate = true;
    sparkPhaseAttr.needsUpdate = true;
    sparkAlphaAttr.needsUpdate = true;
  }

  function updateCellStream() {
    var scx = Math.floor(shipped.x / CELL);
    var scz = Math.floor(shipped.z / CELL);
    if (scx === lastCx && scz === lastCz && activeCells.length) return;
    lastCx = scx;
    lastCz = scz;

    var range = Math.ceil(activeRadius / CELL) + 1;
    var nextActive = [];
    var seen = new Set();
    for (var dz = -range; dz <= range; dz++) {
      for (var dx = -range; dx <= range; dx++) {
        var cx = scx + dx;
        var cz = scz + dz;
        var minX = cx * CELL;
        var minZ = cz * CELL;
        var nx = clamp(shipped.x, minX, minX + CELL);
        var nz = clamp(shipped.z, minZ, minZ + CELL);
        var ddx = shipped.x - nx, ddz = shipped.z - nz;
        if (ddx * ddx + ddz * ddz > activeRadius * activeRadius) continue;
        var key = cellKey(cx, cz);
        var cell = cells.get(key);
        if (!cell) {
          cell = generateCell(cx, cz);
          cells.set(key, cell);
        }
        nextActive.push(cell);
        seen.add(key);
      }
    }
    cells.forEach(function (cell, key) {
      if (!seen.has(key)) cells.delete(key);
    });
    nextActive.sort(function (a, b) {
      return a.cz - b.cz || a.cx - b.cx;
    });
    activeCells = nextActive;
    rebuildActiveProps();
  }

  function applyReset() {
    cells.clear();
    activeCells = [];
    lastCx = null;
    lastCz = null;
    grazerProps = [];
    fishProps = [];
    birdProps = [];
    fireflyProps = [];
    sparkCursor = 0;
    resetPending = false;
    maybeUpdateStream();
  }

  function maybeUpdateStream() {
    updateCellStream();
  }

  // ---------- Per-frame updates ----------
  function updateGrazers(time, safeDt, started, shipY) {
    var count = 0;
    var mesh = grazerMesh;
    for (var i = 0; i < grazerProps.length; i++) {
      var g = grazerProps[i];
      var phase = g.phase;
      var s = g.scale;
      var wx = g.x + Math.sin(time * 0.27 + phase) * 0.55 + Math.sin(time * 0.63 + phase * 1.7) * 0.24;
      var wz = g.z + Math.cos(time * 0.23 + phase * 0.8) * 0.55;
      var gy = terrainHeight(wx, wz) + 0.02;
      var dx = wx - shipped.x;
      var dz = wz - shipped.z;
      var d2 = dx * dx + dz * dz;
      var alt = shipY - gy;
      var want = 0;
      if (started && d2 < 144 && alt < 7.5) {
        var d = Math.sqrt(d2) || 0.001;
        want = (1 - d / 12) * (1 - clamp(alt / 7.5, 0, 0.8));
        if (want < 0) want = 0;
      }
      g.spook = damp(g.spook, want, 5.5, safeDt);
      var push = g.spook * 1.35;
      if (push > 0.002) {
        var dd = Math.sqrt(d2) || 0.001;
        wx += (dx / dd) * push;
        wz += (dz / dd) * push;
        gy = terrainHeight(wx, wz) + 0.02;
      }
      gy += Math.abs(Math.sin(time * 8.5 + phase * 2.0)) * 0.24 * g.spook;

      var mx = wx - g.px;
      var mz = wz - g.pz;
      if (mx * mx + mz * mz > 0.00002) {
        var targetYaw = Math.atan2(mx, mz);
        g.yaw += shortestAngle(g.yaw, targetYaw) * Math.min(1, safeDt * 6);
      }
      g.px = wx;
      g.pz = wz;

      var graze = 1 - g.spook;
      var pitch = Math.sin(time * 1.6 + phase) * 0.13 * graze - 0.1 * g.spook;
      var breathe = 1 + 0.03 * Math.sin(time * 1.5 + phase);
      dummy.position.set(wx, gy, wz);
      dummy.rotation.set(pitch, g.yaw, Math.sin(time * 0.9 + phase) * 0.03);
      dummy.scale.set(s, s * breathe, s);
      dummy.updateMatrix();
      mesh.setMatrixAt(count, dummy.matrix);
      count++;

      if (g.spark >= 0) {
        var o = g.spark * 3;
        var sy = Math.sin(g.yaw), cy = Math.cos(g.yaw);
        sparkPos[o] = wx + sy * 0.66 * s;
        sparkPos[o + 1] = gy + 0.74 * s;
        sparkPos[o + 2] = wz + cy * 0.66 * s;
        sparkAlpha[g.spark] = 0.4 + 0.22 * Math.sin(time * 2.2 + phase) + 0.35 * g.spook;
      }
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
  }

  function updateFish(time) {
    var count = 0;
    var mesh = fishMesh;
    for (var i = 0; i < fishProps.length; i++) {
      var f = fishProps[i];
      var sx, sy, sz, yaw = 0, pitch = 0, scale;

      if (f.kind === 0) {
        // School fish circling in an ellipse inside the river channel
        var a = time * f.speed + f.phase;
        var zt = f.z0 + Math.sin(a) * f.amp;
        var xt = riverXAt(zt, f.side) + f.lane + Math.cos(a) * f.wig;
        var gy = terrainHeight(xt, zt);
        var dzdt = Math.cos(a) * f.amp * f.speed;
        var dc = canyonCenter(zt + 0.5) - canyonCenter(zt - 0.5);
        var dxdt = dc * dzdt - Math.sin(a) * f.wig * f.speed;
        sx = xt;
        sy = gy + 0.13 + Math.sin(a * 2 + 0.6) * 0.04;
        sz = zt;
        yaw = Math.atan2(dxdt, dzdt);
        pitch = Math.sin(a * 2 + 0.6) * 0.12;
        scale = f.size;
      } else {
        // Leaping fish: parabolic arc during the first LEAP_FRAC of its period
        var p = (time + f.phase) % f.period;
        if (p < 0) p += f.period;
        p /= f.period;
        if (p < LEAP_FRAC) {
          var t = p / LEAP_FRAC;
          var jz = f.z0 + (t - 0.5) * f.len * f.dir;
          var jx = riverXAt(jz, f.side);
          var base = terrainHeight(jx, jz) + 0.1;
          sx = jx;
          sy = base + 4 * f.h * t * (1 - t);
          sz = jz;
          var jdc = canyonCenter(jz + 0.5) - canyonCenter(jz - 0.5);
          yaw = Math.atan2(jdc * f.dir, f.dir);
          pitch = -Math.atan2(4 * f.h * (1 - 2 * t) * f.dir, f.len * f.dir);
          scale = f.size * 1.25;
        } else {
          sx = 0; sy = -999; sz = 0; scale = 0; yaw = 0; pitch = 0;
        }
        // Splash droplets at the landing point (strictly after the arc)
        if (f.sparkBase >= 0) {
          if (p >= LEAP_FRAC && p < LEAP_FRAC + 0.1) {
            var u = (p - LEAP_FRAC) / 0.1;
            var zEnd = f.z0 + 0.5 * f.len * f.dir;
            var xEnd = riverXAt(zEnd, f.side);
            var gyE = terrainHeight(xEnd, zEnd) + 0.12;
            for (var k = 0; k < 6; k++) {
              var ang = (k / 6) * TAU + f.phase * 1.3;
              var rad = 0.12 + u * 0.72;
              var idx = f.sparkBase + k;
              var o = idx * 3;
              sparkPos[o] = xEnd + Math.cos(ang) * rad;
              sparkPos[o + 1] = gyE + Math.sin(u * Math.PI) * (0.32 + 0.34 * ((k % 3) / 2));
              sparkPos[o + 2] = zEnd + Math.sin(ang) * rad;
              sparkAlpha[idx] = (1 - u) * 0.85;
            }
          } else {
            for (var k2 = 0; k2 < 6; k2++) sparkAlpha[f.sparkBase + k2] = 0;
          }
        }
      }

      dummy.position.set(sx, sy, sz);
      dummy.rotation.set(pitch, yaw, 0);
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(count, dummy.matrix);
      count++;
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
  }

  function updateBirds(time) {
    var count = 0;
    var mesh = birdMesh;
    for (var i = 0; i < birdProps.length; i++) {
      var b = birdProps[i];
      var a = time * b.orbW + b.phase;
      var px = b.cx + Math.cos(a) * b.rx + b.fx;
      var pz = b.cz + Math.sin(a) * b.rz + b.fz;
      var py = b.baseY + Math.sin(time * 0.9 + b.bobPhase) * 0.55 + Math.sin(a * 2.0) * 0.35;
      var dvx = -Math.sin(a) * b.rx * b.orbW;
      var dvz = Math.cos(a) * b.rz * b.orbW;
      var yaw = Math.atan2(dvx, dvz);
      var flap = Math.sin(time * b.flapW + b.flapPhase);
      var s = b.size;
      dummy.position.set(px, py, pz);
      dummy.rotation.set(Math.sin(time * 1.2 + b.bobPhase) * 0.1, yaw, b.bankBase + Math.sin(time * 2.3 + b.flapPhase) * 0.08);
      dummy.scale.set(s, s * (0.55 + 0.45 * flap), s);
      dummy.updateMatrix();
      mesh.setMatrixAt(count, dummy.matrix);
      count++;
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
  }

  function updateFireflies(time) {
    for (var i = 0; i < fireflyProps.length; i++) {
      var f = fireflyProps[i];
      if (f.spark < 0) continue;
      var t = time * f.speed + f.phase;
      var o = f.spark * 3;
      sparkPos[o] = f.x + Math.sin(t) * f.amp + Math.sin(t * 2.3 + 1.1) * f.amp2 * 0.4;
      sparkPos[o + 1] = f.y + Math.sin(t * 1.7 + 0.6) * f.amp2;
      sparkPos[o + 2] = f.z + Math.cos(t * 0.8 + 0.4) * f.amp;
      var tw = 0.5 + 0.5 * Math.sin(time * 1.7 + f.phase * 2.3);
      sparkAlpha[f.spark] = 0.12 + 0.4 * tw;
    }
  }

  function update(dt, time, shipX, shipY, shipZ, yaw, speed, started) {
    shipped.x = shipX;
    shipped.y = shipY;
    shipped.z = shipZ;
    if (resetPending) applyReset();
    updateCellStream();

    var safeDt = dt > 0.1 ? 0.1 : (dt > 0 ? dt : 0);
    var targetActivity = started ? 1 : 0.72;
    activity += (targetActivity - activity) * (1 - Math.exp(-2.2 * safeDt));

    // Live palette / fog plumbing (shared Color instances; no allocations)
    pointTime.value = time;
    pointAccent.value = colors.accent;
    pointSecondary.value = colors.secondary;
    pointOrb.value = colors.orb;
    pointPixelRatio.value = dpr;
    pointOpacity.value = 0.5 + 0.2 * activity;
    pointSizeScale.value = 0.8 + 0.1 * activity;
    fogColor.value.copy(colors.horizon).lerp(colors.orb, 0.34);
    _c.setRGB(1, 1, 1).lerp(colors.accent, 0.05).lerp(colors.secondary, 0.03);
    faunaMat.uniforms.uTint.value.copy(_c);

    updateGrazers(time, safeDt, started, shipY);
    updateFish(time);
    updateBirds(time);
    updateFireflies(time);

    sparkPosAttr.needsUpdate = true;
    sparkAlphaAttr.needsUpdate = true;
  }

  function reset() {
    resetPending = true;
  }

  function stats() {
    return {
      cells: activeCells.length,
      grazers: grazerProps.length,
      fish: fishProps.length,
      birds: birdProps.length,
      fireflies: fireflyProps.length,
      sparks: sparkCursor,
      drawCalls: 4,
    };
  }

  function setPixelRatio(r) {
    if (typeof r === "number" && r > 0) dpr = Math.min(r, 2);
  }

  // Mobile quality tier (LD-033): shrink the active ring, the instance caps
  // and/or the fog distance. Idempotent; buffers keep their full capacity.
  function setQuality(opts) {
    var q = opts || {};
    var streamChanged = false;
    var capsChanged = false;
    if (typeof q.radiusScale === "number") {
      var r = clamp(q.radiusScale, 0.25, 1);
      var nextRadius = ACTIVE_RADIUS * r;
      if (nextRadius !== activeRadius) {
        activeRadius = nextRadius;
        streamChanged = true;
      }
    }
    if (typeof q.capScale === "number") {
      var nextCap = clamp(q.capScale, 0.15, 1);
      if (nextCap !== capScale) {
        capScale = nextCap;
        capsChanged = true;
      }
    }
    if (typeof q.fogScale === "number") {
      var s = clamp(q.fogScale, 0.3, 1);
      fogNear.value = FOG_NEAR_BASE * s;
      fogFar.value = FOG_FAR_BASE * s;
    }
    if (streamChanged) {
      lastCx = null;
      lastCz = null;
    }
    if (capsChanged && activeCells.length) rebuildActiveProps();
  }

  function setSunView(v) {
    gouacheSun.value.copy(v).normalize();
  }

  // Prime cells / instance matrices before the first render.
  update(0, 0, SPAWN_X, 5.0, SPAWN_Z, 0, 12, false);

  return {
    group: group,
    update: update,
    reset: reset,
    setPixelRatio: setPixelRatio,
    setQuality: setQuality,
    setSunView: setSunView,
    stats: stats,
  };
}
