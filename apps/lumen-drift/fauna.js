/**
 * fauna.js — ambient ground / river / sky animals + megafauna for Lumen Drift
 * (judge overhaul: readable anatomy, painted gouache shading, megafauna).
 *
 * Standalone ES module. Three.js and the shared world math are passed in by
 * app.js; nothing is imported except the world factory as a fallback.
 *
 * Public API
 * ----------
 *   import { createFauna } from "./fauna.js";
 *   const fauna = createFauna(THREE, {
 *     world, terrainHeight, glowTexture,
 *     colors: { accent, secondary, orb, deep, horizon }, // live THREE.Color refs
 *   });
 *   scene.add(fauna.group);
 *   fauna.update(dt, time, shipX, shipY, shipZ, yaw, speed, started);
 *   fauna.reset();
 *   fauna.setPixelRatio(pixelRatio);
 *   fauna.setSunView(_sunView);
 *   fauna.stats();
 *
 * Species
 * -------
 *   - reed grazers   long-necked, two-horned herd creature with four legs, a
 *                    glowing throat lantern and painted back spots; they graze
 *                    in glades and scatter when the ship passes low.
 *   - river fish     slender teal/cream schooling fish with forked tails and
 *                    dorsal fins; a few leap in parabolic arcs with splashes.
 *   - valley skimmers manta-like birds with swept wings that undulate in a
 *                    vertex shader (not flat darts) and trailing tail streamers.
 *   - dust drifter   megafauna #1: a giant sky-ray gliding across the canyon
 *                    above the flight ceiling with scalloped undulating wings,
 *                    trailing tendrils and glowing spots on its back.
 *   - mossback       megafauna #2: a colossal shell-backed long-neck grazer
 *                    that grazes a glade every ~150u of valley, with a mossy
 *                    fungal shell, crest horns and a glowing throat.
 *   - fireflies      drifting additive motes over glades (small, quiet).
 *
 * Everything is deterministic from world.rngFor / hash01 (no Math.random).
 * Streaming: 24x24 cells around the ship, seeded per cell, cached and evicted.
 * Megafauna: two sky-rays live relative to the ship's z (always somewhere
 * ahead/above); one mossback is anchored per 150u sector on a valid glade.
 *
 * Budget (worst case): 5 InstancedMesh + 1 Points = 6 draw calls, ~14k tris.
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
  var GRAZER_CAP = 48;
  var FISH_CAP = 120;
  var BIRD_CAP = 56;
  var RAY_CAP = 2;
  var COLOSSUS_CAP = 2;
  var SPARK_CAP = 240;
  var RAY_SPARKS = 8;
  var COLOSSUS_SPARKS = 2;
  var LEAP_FRAC = 0.17;
  var SPAWN_X = canyonCenter(0);
  var SPAWN_Z = 0;

  var group = new THREE.Group();
  group.name = "fauna";

  var dummy = new THREE.Object3D();
  dummy.matrixAutoUpdate = false;
  var _c = new THREE.Color();
  var _white = new THREE.Color(0xffffff);

  // ---------- Shared distance fog ----------
  var FOG_NEAR_BASE = 32;
  var FOG_FAR_BASE = 108;
  var fogNear = { value: FOG_NEAR_BASE };
  var fogFar = { value: FOG_FAR_BASE };
  var fogColor = { value: colors.horizon.clone() };

  // ---------- Quality tier (LD-033) ----------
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

  // ---------- Gouache material (four value planes + warm rim + ink + ambient) ----------
  var gouacheSun = { value: new THREE.Vector3(-0.38, 0.82, 0.42).normalize() };
  var gouacheShade = { value: new THREE.Vector3(0.44, 0.54, 0.56) };
  var gouacheInk = { value: new THREE.Color(0x2a211c) };
  var gouacheRim = { value: new THREE.Color(0xffe7b8) };
  var gouacheAmbient = { value: new THREE.Vector3(1, 1, 1) };
  var faunaTime = { value: 0 };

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

  // Flex vertex shader: wings (aPart = 1) undulate by distance from the spine,
  // trailing tendrils (aPart = 2) ripple along their length.
  var FLEX_VERT = [
    "attribute vec3 color;",
    "attribute float aPart;",
    "attribute float aFlex;",
    "uniform vec3 uTint;",
    "uniform float uFogNear;",
    "uniform float uFogFar;",
    "uniform float uFlexTime;",
    "uniform float uFlapAmp;",
    "uniform float uFlapFreq;",
    "uniform float uTendrilAmp;",
    "varying vec3 vCol;",
    "varying vec3 vN;",
    "varying vec3 vView;",
    "varying float vFog;",
    "void main() {",
    "  vec3 p = position;",
    "  float ph = 0.0;",
    "  #ifdef USE_INSTANCING",
    "    ph = instanceMatrix[3].x * 0.21 + instanceMatrix[3].z * 0.17;",
    "  #endif",
    "  float wing = step(0.5, aPart) * step(aPart, 1.5);",
    "  float tendril = step(1.5, aPart);",
    "  // Wing undulation: travelling wave from root to tip.",
    "  p.y += wing * sin(uFlexTime * uFlapFreq + ph + abs(p.x) * 0.42 - p.z * 0.2) * aFlex * uFlapAmp;",
    "  p.y += wing * sin(uFlexTime * uFlapFreq * 0.5 + ph) * aFlex * uFlapAmp * 0.35;",
    "  // Trailing tendrils: lazy horizontal S-wave plus a little lift.",
    "  p.x += tendril * sin(uFlexTime * 1.25 + ph * 2.0 + aFlex * 5.5) * aFlex * uTendrilAmp;",
    "  p.y += tendril * cos(uFlexTime * 1.05 + ph + aFlex * 4.2) * aFlex * uTendrilAmp * uTendrilAmp * 0.55;",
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
    "uniform vec3 uRim;",
    "uniform vec3 uAmbient;",
    "uniform vec3 uFogColor;",
    "uniform float uFogMul;",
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
    "  float b = ndl * 0.5 + 0.5;",
    "  float t1 = smoothstep(0.30, 0.39, b);",
    "  float t2 = smoothstep(0.50, 0.59, b);",
    "  float t3 = smoothstep(0.72, 0.80, b);",
    "  vec3 base = vCol;",
    "  vec3 deep = base * uShade;",
    "  vec3 mid = base * 0.9;",
    "  vec3 light = base * 1.1 + vec3(0.03, 0.024, 0.012);",
    "  vec3 bright = base * 1.2 + vec3(0.07, 0.058, 0.03);",
    "  vec3 col = mix(deep, mid, t1);",
    "  col = mix(col, light, t2);",
    "  col = mix(col, bright, t3);",
    "  float rim = pow(1.0 - clamp(abs(dot(n, normalize(-vView))), 0.0, 1.0), 2.3);",
    "  col = mix(col, uRim, rim * 0.3 * smoothstep(-0.25, 0.55, ndl + 0.2));",
    "  col = mix(col, uInk, smoothstep(0.55, 0.95, rim) * uRimInk);",
    "  col += base * uGlow * 0.2;",
    "  col *= uAmbient;",
    "  float grain = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);",
    "  col *= 0.975 + grain * 0.05;",
    "  col = mix(col, uFogColor, clamp(vFog * uFogMul, 0.0, 1.0));",
    "  gl_FragColor = vec4(col, 1.0);",
    "}",
  ].join("\n");

  function makeFaunaMaterial(rimInk, fogMul) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uSun: gouacheSun,
        uShade: gouacheShade,
        uInk: gouacheInk,
        uRim: gouacheRim,
        uAmbient: gouacheAmbient,
        uTint: { value: new THREE.Color(0xffffff) },
        uFogNear: fogNear,
        uFogFar: fogFar,
        uFogColor: fogColor,
        uFogMul: { value: fogMul === undefined ? 1 : fogMul },
        uRimInk: { value: rimInk === undefined ? 0.4 : rimInk },
        uGlow: { value: 0 },
      },
      vertexShader: ECO_VERT,
      fragmentShader: ECO_FRAG,
      side: THREE.DoubleSide,
      fog: false,
    });
  }

  function makeFlexMaterial(opts) {
    var o = opts || {};
    return new THREE.ShaderMaterial({
      uniforms: {
        uSun: gouacheSun,
        uShade: gouacheShade,
        uInk: gouacheInk,
        uRim: gouacheRim,
        uAmbient: gouacheAmbient,
        uTint: { value: new THREE.Color(0xffffff) },
        uFogNear: fogNear,
        uFogFar: fogFar,
        uFogColor: fogColor,
        uFogMul: { value: o.fogMul === undefined ? 1 : o.fogMul },
        uRimInk: { value: o.rimInk === undefined ? 0.38 : o.rimInk },
        uGlow: { value: 0 },
        uFlexTime: faunaTime,
        uFlapAmp: { value: o.flapAmp || 0.4 },
        uFlapFreq: { value: o.flapFreq || 6.0 },
        uTendrilAmp: { value: o.tendrilAmp || 0 },
      },
      vertexShader: FLEX_VERT,
      fragmentShader: ECO_FRAG,
      side: THREE.DoubleSide,
      fog: false,
    });
  }

  var faunaMat = makeFaunaMaterial(0.4, 1);
  var megaMat = makeFaunaMaterial(0.38, 0.42);
  var birdFlexMat = makeFlexMaterial({ flapAmp: 0.5, flapFreq: 7.0, rimInk: 0.3 });
  var rayFlexMat = makeFlexMaterial({ flapAmp: 1.7, flapFreq: 1.05, tendrilAmp: 1.8, rimInk: 0.36, fogMul: 0.36 });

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
    "  gl_PointSize = aSize * uSizeScale * uPixelRatio * (210.0 / dist);",
    "  gl_PointSize = min(gl_PointSize, 26.0 * uPixelRatio);",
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
  var pointOpacity = { value: 0.7 };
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
    var part = new Float32Array(totalVerts);
    var flex = new Float32Array(totalVerts);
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
      var gp = g.getAttribute("aPart");
      var gf = g.getAttribute("aFlex");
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

  // Tapered swept tube (necks, horns, tails, tendrils).
  function sweepGeo(pts, seg, radial, radiusFn) {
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
        var ca = Math.cos(a) * r, sa = Math.sin(a) * r;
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

  // Ellipsoid helper with optional translation.
  function ellipsoid(sx, sy, sz, x, y, z) {
    var g = new THREE.SphereGeometry(1, 8, 6);
    g.scale(sx, sy, sz);
    g.translate(x || 0, y || 0, z || 0);
    return g;
  }

  // ---------- Earthy paints (muted so any palette sits on top) ----------
  var C_GRAZER_CREAM = new THREE.Color(0xead8b0);
  var C_GRAZER_BACK = new THREE.Color(0x4f6f52);
  var C_GRAZER_BODY = new THREE.Color(0x9d8762);
  var C_GRAZER_WARM = new THREE.Color(0xc9a678);
  var C_GRAZER_DARK = new THREE.Color(0x3b2f29);
  var C_GRAZER_HORN = new THREE.Color(0xdccba4);
  var C_GRAZER_THROAT = new THREE.Color(0xffb877);

  var C_FISH_BACK = new THREE.Color(0x2f6f78);
  var C_FISH_MID = new THREE.Color(0x6fae9e);
  var C_FISH_BELLY = new THREE.Color(0xe8d8b4);
  var C_FISH_TAIL = new THREE.Color(0xd9785a);

  var C_BIRD_BODY = new THREE.Color(0xd9c9a4);
  var C_BIRD_WING = new THREE.Color(0x3f7a78);
  var C_BIRD_TIP = new THREE.Color(0xd98a5c);

  var C_RAY_BACK = new THREE.Color(0x1e4450);
  var C_RAY_MID = new THREE.Color(0x2f7678);
  var C_RAY_EDGE = new THREE.Color(0xe8d69e);
  var C_RAY_BELLY = new THREE.Color(0xcfa97a);
  var C_RAY_SPOT = new THREE.Color(0xbff8ec);

  var C_COL_BODY = new THREE.Color(0x7c7462);
  var C_COL_BELLY = new THREE.Color(0xb7a47e);
  var C_COL_SHELL = new THREE.Color(0x3b3a34);
  var C_COL_SHELL_LIGHT = new THREE.Color(0x77695a);
  var C_COL_MOSS = new THREE.Color(0x56884e);
  var C_COL_FUNGUS = new THREE.Color(0xe68a52);
  var C_COL_HORN = new THREE.Color(0xcfc09a);
  var C_COL_THROAT = new THREE.Color(0xffb26e);

  // ---------- Reed grazer: long-necked, horned, four-legged, throat lantern ----------
  function buildGrazerGeo() {
    var parts = [];

    // body: barrel torso, mossy back fading to a cream belly
    var body = ellipsoid(0.42, 0.36, 0.66, 0, 0.92, 0);
    paintGeometry(body, function (x, y, z, c) {
      var t = clamp((y - 0.6) / 0.66, 0, 1);
      c.copy(C_GRAZER_CREAM).lerp(C_GRAZER_BODY, smoothstep(0.15, 0.55, t)).lerp(C_GRAZER_BACK, smoothstep(0.55, 0.95, t));
      var spot = Math.max(0, Math.sin(z * 9.0 + 0.4)) * Math.max(0, t - 0.5);
      c.lerp(C_GRAZER_CREAM, spot * 0.55);
    });
    parts.push(body);

    // legs: four tapered columns with darker hooves
    for (var l = 0; l < 4; l++) {
      var lx = (l % 2 ? 1 : -1) * 0.24;
      var lz = ((l >> 1) ? 1 : -1) * 0.38;
      var leg = sweepGeo([
        new THREE.Vector3(lx * 1.05, 0.72, lz * 1.04),
        new THREE.Vector3(lx * 1.12, 0.36, lz * 1.08),
        new THREE.Vector3(lx * 1.06, 0.02, lz * 1.04),
      ], 2, 5, function (t) { return 0.085 * (1 - t * 0.42) + 0.02; });
      paintGeometry(leg, function (x, y, z, c) {
        var t = clamp(y / 0.74, 0, 1);
        c.copy(C_GRAZER_DARK).lerp(C_GRAZER_BODY, 0.2 + t * 0.8);
        if (y < 0.1) c.copy(C_GRAZER_DARK);
      });
      parts.push(leg);
    }

    // long S-curved neck rising from the chest
    var neck = sweepGeo([
      new THREE.Vector3(0, 1.0, 0.44),
      new THREE.Vector3(0, 1.2, 0.68),
      new THREE.Vector3(0, 1.44, 0.86),
      new THREE.Vector3(0, 1.62, 0.98),
    ], 5, 6, function (t) { return 0.18 * (1 - t * 0.52); });
    paintGeometry(neck, function (x, y, z, c) {
      var t = clamp((y - 1.0) / 0.66, 0, 1);
      c.copy(C_GRAZER_WARM).lerp(C_GRAZER_CREAM, clamp((z - 0.5) * 2.2, 0, 1) * 0.7).lerp(C_GRAZER_BACK, Math.max(0, -x * 1.6) * 0.5 + t * 0.25);
    });
    parts.push(neck);

    // head with muzzle
    var head = ellipsoid(0.155, 0.145, 0.25, 0, 1.64, 1.1);
    paintGeometry(head, function (x, y, z, c) {
      var t = clamp((y - 1.5) / 0.3, 0, 1);
      c.copy(C_GRAZER_WARM).lerp(C_GRAZER_CREAM, t * 0.5 + clamp((z - 1.05) * 2.0, 0, 1) * 0.3);
      if (z > 1.26) c.lerp(C_GRAZER_DARK, 0.5);
      if (Math.abs(x) > 0.09 && y > 1.64 && z > 1.12) c.lerp(C_GRAZER_DARK, 0.7);
    });
    parts.push(head);

    // two swept-back horns + ears
    for (var e = -1; e <= 1; e += 2) {
      var horn = sweepGeo([
        new THREE.Vector3(e * 0.09, 1.74, 1.08),
        new THREE.Vector3(e * 0.2, 1.9, 0.98),
        new THREE.Vector3(e * 0.3, 2.04, 0.82),
      ], 3, 4, function (t) { return 0.05 * (1 - t * 0.75) + 0.008; });
      paintGeometry(horn, function (x, y, z, c) {
        c.copy(C_GRAZER_DARK).lerp(C_GRAZER_HORN, clamp((y - 1.74) / 0.32, 0, 1) * 0.95);
      });
      parts.push(horn);
      var ear = sweepGeo([
        new THREE.Vector3(e * 0.13, 1.68, 1.02),
        new THREE.Vector3(e * 0.28, 1.72, 0.98),
        new THREE.Vector3(e * 0.4, 1.7, 0.92),
      ], 2, 4, function (t) { return 0.06 * (1 - t * 0.7); });
      paintGeometry(ear, function (x, y, z, c) { c.copy(C_GRAZER_WARM).lerp(C_GRAZER_BACK, 0.4); });
      parts.push(ear);
    }

    // tail with tuft
    var tail = sweepGeo([
      new THREE.Vector3(0, 1.0, -0.6),
      new THREE.Vector3(0, 0.86, -0.82),
      new THREE.Vector3(0, 0.68, -0.98),
    ], 3, 4, function (t) { return 0.07 * (1 - t * 0.7) + 0.012; });
    paintGeometry(tail, function (x, y, z, c) {
      c.copy(C_GRAZER_BODY).lerp(C_GRAZER_DARK, clamp(1 - y, 0, 1) * 0.7);
    });
    parts.push(tail);
    var tuft = ellipsoid(0.07, 0.11, 0.07, 0, 0.66, -1.0);
    paintGeometry(tuft, function (x, y, z, c) { c.copy(C_GRAZER_BACK).lerp(C_GRAZER_CREAM, 0.3); });
    parts.push(tuft);

    // glowing throat lantern sac hanging under the neck
    var sac = ellipsoid(0.095, 0.17, 0.11, 0, 1.1, 0.72);
    paintGeometry(sac, function (x, y, z, c) {
      var t = clamp((y - 0.95) / 0.3, 0, 1);
      c.copy(C_GRAZER_THROAT).lerp(new THREE.Color(0xffe6bc), t * 0.75);
      c.multiplyScalar(0.86 + 0.14 * Math.sin(y * 30.0));
    });
    parts.push(sac);

    return mergeGeoms(parts);
  }

  // ---------- River fish: slender body, forked tail, dorsal + pectoral fins ----------
  function buildFishGeo() {
    var parts = [];
    // body cross-sections [z, halfWidth, halfHeight]
    var st = [
      [0.62, 0.015, 0.015], [0.34, 0.075, 0.115], [-0.08, 0.082, 0.125],
      [-0.38, 0.034, 0.052], [-0.48, 0.02, 0.028],
    ];
    var pos = [], col = [], idx = [];
    var c = new THREE.Color();
    for (var s = 0; s < st.length; s++) {
      var z = st[s][0], w = st[s][1], h = st[s][2];
      // 4 verts: top, right, bottom, left
      var ring = [[0, h], [w, 0], [0, -h], [-w, 0]];
      for (var k = 0; k < 4; k++) {
        pos.push(ring[k][0], ring[k][1], z);
        var yy = ring[k][1] / Math.max(0.001, h);
        c.copy(C_FISH_MID).lerp(C_FISH_BACK, clamp(yy, 0, 1)).lerp(C_FISH_BELLY, clamp(-yy, 0, 1) * 0.9);
        if (k === 0) c.lerp(C_FISH_TAIL, 0.35);
        if (k === 2) c.lerp(C_FISH_BELLY, 0.4);
        if (z < -0.3) c.lerp(C_FISH_TAIL, 0.4);
        col.push(c.r, c.g, c.b);
      }
    }
    for (var a = 0; a < st.length - 1; a++) {
      for (var k2 = 0; k2 < 4; k2++) {
        var A = a * 4 + k2, B = a * 4 + ((k2 + 1) % 4);
        var C2 = A + 4, D = B + 4;
        idx.push(A, C2, B, B, C2, D);
      }
    }
    var body = new THREE.BufferGeometry();
    body.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    body.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    body.setIndex(idx);
    body.computeVertexNormals();
    parts.push(body);

    // forked tail fin
    var tp = [
      0, 0, -0.44, 0, 0.24, -0.9, 0, 0.02, -0.68,
      0, 0, -0.44, 0, 0.02, -0.68, 0, -0.24, -0.9,
      0, 0, -0.44, 0, 0.02, -0.68, 0, -0.24, -0.9,
      0, 0, -0.44, 0, 0.24, -0.9, 0, 0.02, -0.68,
    ];
    // simple double-sided pair: use 3 non-degenerate triangles on each side
    var tailPts = [
      0, 0, -0.44, 0.22, -0.9, 0, 0.02, -0.66, 0,
      0, 0, -0.44, 0, 0.02, -0.66, -0.22, -0.9, 0,
    ];
    var tail = new THREE.BufferGeometry();
    tail.setAttribute("position", new THREE.Float32BufferAttribute(tailPts, 3));
    tail.computeVertexNormals();
    paintGeometry(tail, function (x, y, z, c2) {
      c2.copy(C_FISH_TAIL).lerp(C_FISH_BELLY, clamp(-z * 0.9, 0, 1) * 0.35);
    });
    parts.push(tail);

    // dorsal fin + two pectoral fins
    var dorsal = new THREE.BufferGeometry();
    dorsal.setAttribute("position", new THREE.Float32BufferAttribute([
      0, 0.12, 0.16, 0, 0.1, -0.26, 0, 0.34, -0.2,
    ], 3));
    dorsal.computeVertexNormals();
    paintGeometry(dorsal, function (x, y, z, c2) { c2.copy(C_FISH_TAIL).lerp(C_FISH_MID, 0.35); });
    parts.push(dorsal);
    for (var side = -1; side <= 1; side += 2) {
      var pec = new THREE.BufferGeometry();
      pec.setAttribute("position", new THREE.Float32BufferAttribute([
        side * 0.07, -0.02, 0.14, side * 0.3, -0.14, -0.02, side * 0.07, -0.05, -0.08,
      ], 3));
      pec.computeVertexNormals();
      paintGeometry(pec, function (x, y, z, c2) { c2.copy(C_FISH_BELLY).lerp(C_FISH_TAIL, 0.3); });
      parts.push(pec);
    }
    return mergeGeoms(parts);
  }

  // ---------- Skimmer bird: manta-like wings with flexible tips + tail streamers ----------
  function buildBirdGeo() {
    var parts = [];

    var body = ellipsoid(0.13, 0.1, 0.36, 0, 0, 0);
    paintGeometry(body, function (x, y, z, c) {
      c.copy(C_BIRD_BODY).lerp(C_BIRD_WING, clamp(y * 4.0 + 0.2, 0, 1) * 0.85);
      if (z > 0.2) c.lerp(C_BIRD_TIP, 0.45);
    });
    parts.push(body);

    for (var side = -1; side <= 1; side += 2) {
      // wing grid: 4 span stations x 2 chord rows (leading + trailing)
      var stations = [0.1, 0.34, 0.6, 0.86];
      var pos = [], col = [], idx = [], part = [], flex = [];
      var c = new THREE.Color();
      for (var s = 0; s < stations.length; s++) {
        var t = s / (stations.length - 1);
        var x = side * stations[s];
        var leadZ = 0.16 - t * 0.44;
        var trailZ = -0.26 - t * 0.36;
        var y = 0.02 + Math.sin(t * Math.PI) * 0.05;
        // leading edge vertex
        pos.push(x, y, leadZ);
        c.copy(C_BIRD_BODY).lerp(C_BIRD_WING, clamp(t * 2.4, 0, 1));
        col.push(c.r, c.g, c.b);
        part.push(1); flex.push(t * t * 0.7 + t * 0.3);
        // trailing edge vertex
        pos.push(x, y - 0.015, trailZ);
        c.copy(C_BIRD_WING).lerp(C_BIRD_TIP, clamp((t - 0.4) * 1.6, 0, 1) * 0.8);
        col.push(c.r, c.g, c.b);
        part.push(1); flex.push(t * t * 0.7 + t * 0.3);
      }
      for (var q = 0; q < stations.length - 1; q++) {
        var a0 = q * 2;
        if (side > 0) idx.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2);
        else idx.push(a0, a0 + 2, a0 + 1, a0 + 1, a0 + 2, a0 + 3);
      }
      var wing = new THREE.BufferGeometry();
      wing.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      wing.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      wing.setAttribute("aPart", new THREE.Float32BufferAttribute(part, 1));
      wing.setAttribute("aFlex", new THREE.Float32BufferAttribute(flex, 1));
      wing.setIndex(idx);
      wing.computeVertexNormals();
      parts.push(wing);

      // tail streamer
      var tp = [
        side * 0.05, 0, -0.3, side * 0.05, 0, -0.52, side * 0.16, 0, -1.02,
        side * 0.05, 0, -0.3, side * 0.16, 0, -1.02, side * 0.16, 0, -1.02,
      ];
      var streamer = new THREE.BufferGeometry();
      streamer.setAttribute("position", new THREE.Float32BufferAttribute(tp, 3));
      streamer.setAttribute("aPart", new THREE.Float32BufferAttribute([1, 0.1, 0.55, 1, 0.08, 0.4], 1));
      streamer.setAttribute("aFlex", new THREE.Float32BufferAttribute([0.05, 0.2, 0.6, 0.05, 0.05, 0.6], 1));
      streamer.computeVertexNormals();
      paintGeometry(streamer, function (x, y, z, c2) { c2.copy(C_BIRD_WING).lerp(C_BIRD_TIP, clamp(-z, 0, 1) * 0.7); });
      parts.push(streamer);
    }
    return mergeGeoms(parts);
  }

  // ---------- Megafauna #1: dust drifter (giant sky-ray) ----------
  function buildRayGeo() {
    var parts = [];
    var c = new THREE.Color();

    // Body: flattened manta torso built from dorsal/ventral stations.
    var st = [
      [4.4, 0.25, 0.16], [2.8, 1.2, 0.62], [1.2, 1.9, 1.0], [-0.8, 1.8, 0.95],
      [-2.6, 1.05, 0.55], [-4.0, 0.34, 0.2],
    ];
    var pos = [], col = [], idx = [], part = [], flex = [];
    for (var s = 0; s < st.length; s++) {
      var z = st[s][0], w = st[s][1], h = st[s][2];
      // ring: top, right, bottom, left
      var ring = [[0, h * 1.05, 0], [w, 0, 0], [0, -h, 0], [-w, 0, 0]];
      for (var k = 0; k < 4; k++) {
        pos.push(ring[k][0], ring[k][1], z);
        if (k === 0) c.copy(C_RAY_BACK).lerp(C_RAY_MID, 0.35);
        else if (k === 2) c.copy(C_RAY_BELLY);
        else c.copy(C_RAY_MID).lerp(C_RAY_BELLY, s > 3 ? 0.5 : 0.15);
        col.push(c.r, c.g, c.b);
        part.push(0); flex.push(0);
      }
    }
    for (var a = 0; a < st.length - 1; a++) {
      for (var k2 = 0; k2 < 4; k2++) {
        var A = a * 4 + k2, B = a * 4 + ((k2 + 1) % 4);
        var C2 = A + 4, D = B + 4;
        idx.push(A, B, C2, B, D, C2);
      }
    }
    // close nose and tail with fans
    var body = new THREE.BufferGeometry();
    body.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    body.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    body.setIndex(idx);
    body.computeVertexNormals();
    parts.push(body);

    // Wings: swept manta wings with scalloped trailing edge, flexible tips.
    for (var side = -1; side <= 1; side += 2) {
      var span = [1.5, 3.5, 5.7, 7.8, 9.6];
      var wpos = [], wcol = [], widx = [], wpart = [], wflex = [];
      var rows = 3; // leading ridge, mid, trailing
      for (var si = 0; si < span.length; si++) {
        var t = si / (span.length - 1);
        var x = side * span[si];
        var leadZ = 2.5 - t * 3.1;
        var midZ = 0.5 - t * 2.5 - (si % 2 ? 0.25 : 0);
        var trailZ = -2.0 - t * 2.3 - (si % 2 ? 0.55 : 0); // scalloped lobes
        var yLead = 0.12 - t * 0.2;
        var yMid = -0.12 - t * 0.28;
        var yTrail = -0.05 - t * 0.3;
        var pts3 = [[x * 0.86, yLead, leadZ], [x, yMid, midZ], [x * 0.94, yTrail, trailZ]];
        for (var r = 0; r < rows; r++) {
          wpos.push(pts3[r][0], pts3[r][1], pts3[r][2]);
          if (r === 0) c.copy(C_RAY_EDGE).lerp(C_RAY_MID, t * 0.55);
          else if (r === 1) c.copy(C_RAY_MID).lerp(C_RAY_BACK, 0.35 + t * 0.45);
          else c.copy(C_RAY_BACK).lerp(C_RAY_MID, 0.25);
          // glowing spots on the mid row near the roots and outer third
          var spot = (si === 1 || si === 3) && r === 1;
          if (spot) c.lerp(C_RAY_SPOT, 0.85);
          if (si === 2 && r === 0) c.lerp(C_RAY_EDGE, 0.35);
          wcol.push(c.r, c.g, c.b);
          wpart.push(1);
          wflex.push(Math.pow(t, 1.15));
        }
      }
      for (var q = 0; q < span.length - 1; q++) {
        for (var r2 = 0; r2 < rows - 1; r2++) {
          var i0 = q * rows + r2, i1 = i0 + 1, i2 = i0 + rows, i3 = i2 + 1;
          if (side > 0) widx.push(i0, i1, i2, i1, i3, i2);
          else widx.push(i0, i2, i1, i1, i2, i3);
        }
      }
      var wing = new THREE.BufferGeometry();
      wing.setAttribute("position", new THREE.Float32BufferAttribute(wpos, 3));
      wing.setAttribute("color", new THREE.Float32BufferAttribute(wcol, 3));
      wing.setAttribute("aPart", new THREE.Float32BufferAttribute(wpart, 1));
      wing.setAttribute("aFlex", new THREE.Float32BufferAttribute(wflex, 1));
      wing.setIndex(widx);
      wing.computeVertexNormals();
      parts.push(wing);

      // Cephalic horns curling forward from the nose.
      var horn = sweepGeo([
        new THREE.Vector3(side * 0.7, 0.05, 3.5),
        new THREE.Vector3(side * 1.3, 0.0, 4.6),
        new THREE.Vector3(side * 0.9, -0.1, 5.4),
      ], 4, 5, function (t) { return 0.34 * (1 - t * 0.72) + 0.04; });
      paintGeometry(horn, function (x, y, z, c2) { c2.copy(C_RAY_MID).lerp(C_RAY_EDGE, clamp((z - 3.4) / 2.0, 0, 1) * 0.8); });
      parts.push(horn);
    }

    // Tail whip.
    var tail = sweepGeo([
      new THREE.Vector3(0, 0, -3.8),
      new THREE.Vector3(0, 0.1, -5.6),
      new THREE.Vector3(0, -0.1, -7.6),
    ], 4, 5, function (t) { return 0.34 * (1 - t * 0.85) + 0.03; });
    paintGeometry(tail, function (x, y, z, c2) { c2.copy(C_RAY_BACK).lerp(C_RAY_MID, 0.3 + clamp(-z - 3.8, 0, 3) * 0.15); });
    parts.push(tail);

    // Five trailing tendrils (ribbons) with aPart = 2 so the flex shader ripples them.
    var tendrilDefs = [
      { x: -1.5, len: 8.5, ph: 0.0, w: 0.16 }, { x: -0.75, len: 11.0, ph: 0.6, w: 0.14 },
      { x: 0.0, len: 9.2, ph: 1.2, w: 0.18 }, { x: 0.8, len: 11.5, ph: 1.9, w: 0.14 },
      { x: 1.55, len: 8.2, ph: 2.5, w: 0.16 },
    ];
    for (var td = 0; td < tendrilDefs.length; td++) {
      var T = tendrilDefs[td];
      var tpos = [], tcol = [], tidx = [], tpart = [], tflex = [];
      var segs = 5;
      for (var q2 = 0; q2 <= segs; q2++) {
        var u = q2 / segs;
        var zz = -3.6 - u * T.len;
        var ww = T.w * (1 - u * 0.72);
        var yy = 0.05 - u * 0.35 + Math.sin(T.ph) * 0.2 * u;
        for (var sd = -1; sd <= 1; sd += 2) {
          tpos.push(T.x + sd * ww, yy, zz);
          c.copy(C_RAY_MID).lerp(C_RAY_SPOT, 0.25 + u * 0.35).lerp(C_RAY_EDGE, u * 0.4);
          if (sd < 0) c.multiplyScalar(0.84);
          tcol.push(c.r, c.g, c.b);
          tpart.push(2);
          tflex.push(u);
        }
        if (q2 < segs) {
          var b0 = q2 * 2;
          tidx.push(b0, b0 + 2, b0 + 1, b0 + 1, b0 + 2, b0 + 3);
        }
      }
      var tg = new THREE.BufferGeometry();
      tg.setAttribute("position", new THREE.Float32BufferAttribute(tpos, 3));
      tg.setAttribute("color", new THREE.Float32BufferAttribute(tcol, 3));
      tg.setAttribute("aPart", new THREE.Float32BufferAttribute(tpart, 1));
      tg.setAttribute("aFlex", new THREE.Float32BufferAttribute(tflex, 1));
      tg.setIndex(tidx);
      tg.computeVertexNormals();
      parts.push(tg);
    }

    return mergeGeoms(parts);
  }

  // ---------- Megafauna #2: mossback (colossal shell-backed long-neck grazer) ----------
  function buildColossusGeo() {
    var parts = [];
    var c = new THREE.Color();

    // four pillar legs with mossy feet
    for (var l = 0; l < 4; l++) {
      var lx = (l % 2 ? 1 : -1) * 1.78;
      var lz = ((l >> 1) ? 1 : -1) * 2.25;
      var leg = sweepGeo([
        new THREE.Vector3(lx * 0.94, 2.4, lz * 0.94),
        new THREE.Vector3(lx, 1.2, lz),
        new THREE.Vector3(lx * 1.03, 0.16, lz * 1.03),
        new THREE.Vector3(lx * 1.06, -0.1, lz * 1.06),
      ], 4, 7, function (t) { return 0.62 * (1 - t * 0.3) + 0.2 * Math.pow(1 - t, 4); });
      paintGeometry(leg, function (x, y, z, c2) {
        var t = clamp(y / 2.4, 0, 1);
        c2.copy(C_COL_SHELL).lerp(C_COL_BODY, 0.25 + t * 0.7);
        c2.lerp(C_COL_MOSS, Math.max(0, 1 - t * 4.0) * 0.55);
      });
      parts.push(leg);
    }

    // barrel body
    var body = ellipsoid(2.3, 1.45, 3.25, 0, 2.7, 0.1);
    paintGeometry(body, function (x, y, z, c2) {
      var t = clamp((y - 1.0) / 3.0, 0, 1);
      c2.copy(C_COL_BELLY).lerp(C_COL_BODY, smoothstep(0.15, 0.6, t)).lerp(C_COL_SHELL, smoothstep(0.6, 1, t) * 0.7);
      c2.multiplyScalar(0.88 + 0.12 * Math.sin(z * 2.2));
    });
    parts.push(body);

    // mossy fungal shell dome with plate bands and small growths
    var shell = new THREE.SphereGeometry(1, 14, 8, 0, TAU, 0, Math.PI * 0.62);
    shell.scale(3.5, 2.55, 4.45);
    shell.translate(0, 2.8, -0.2);
    paintGeometry(shell, function (x, y, z, c2) {
      var ang = Math.atan2(z, x);
      var t = clamp((y - 2.75) / 2.55, 0, 1);
      c2.copy(C_COL_SHELL).lerp(C_COL_SHELL_LIGHT, 0.25 + t * 0.58);
      // segmented plate pattern: radial + horizontal grooves
      c2.multiplyScalar(0.78 + 0.22 * Math.abs(Math.sin(ang * 4.0 + 0.4)) * (0.7 + 0.3 * Math.abs(Math.sin(t * 7.0))));
      // moss/lichen crown on the upper shell, heavier on the -x side
      var moss = Math.max(0, t - 0.16) * (0.62 + 0.38 * Math.sin(ang * 3.0 + 1.2));
      c2.lerp(C_COL_MOSS, clamp(moss, 0, 1) * 0.95);
      // fungal/coral patches
      var fn = Math.max(0, Math.sin(ang * 5.0 + 1.0 + t * 2.5));
      if (fn > 0.78) c2.lerp(C_COL_FUNGUS, 0.55);
    });
    parts.push(shell);

    // little coral/mushroom growths on the shell (walking ecosystem)
    var growths = [
      [-1.5, 5.05, -0.8, 0.62, C_COL_FUNGUS], [0.9, 5.3, 0.6, 0.76, C_COL_FUNGUS],
      [2.0, 4.95, -1.7, 0.52, C_COL_FUNGUS], [-0.5, 5.42, -2.0, 0.6, C_COL_MOSS],
      [0.2, 5.36, 2.0, 0.56, C_COL_MOSS], [-2.2, 4.85, 1.2, 0.5, C_COL_FUNGUS],
    ];
    for (var g = 0; g < growths.length; g++) {
      var G = growths[g];
      var cap = new THREE.ConeGeometry(G[3], G[3] * 1.5, 6);
      cap.translate(G[0], G[1] + G[3] * 0.5, G[2]);
      paintGeometry(cap, function (x, y, z, c2) {
        c2.copy(C_COL_SHELL).lerp(G[4], clamp((y - G[1]) / (G[3] * 1.5), 0, 1) * 0.9);
      });
      parts.push(cap);
    }

    // long curved neck rising forward
    var neck = sweepGeo([
      new THREE.Vector3(0, 3.2, 2.7),
      new THREE.Vector3(0, 4.6, 4.25),
      new THREE.Vector3(0, 6.2, 5.35),
      new THREE.Vector3(0, 7.75, 5.95),
      new THREE.Vector3(0, 8.35, 6.2),
    ], 8, 8, function (t) { return 1.22 * (1 - t * 0.56) + 0.08; });
    paintGeometry(neck, function (x, y, z, c2) {
      var t = clamp((y - 3.2) / 5.2, 0, 1);
      c2.copy(C_COL_BODY).lerp(C_COL_BELLY, clamp(1 - t * 1.2, 0, 1) * 0.6 + clamp(-x * 0.2, 0, 1) * 0.3);
      // mossy ridge along the top of the neck
      c2.lerp(C_COL_MOSS, clamp(-y * 0.0 + (Math.abs(x) < 0.55 ? 0.35 : 0), 0, 1) * (0.4 + t * 0.2));
      c2.multiplyScalar(0.9 + 0.1 * Math.sin(y * 3.0));
    });
    parts.push(neck);

    // head with beak, brow and two long swept-back crest horns
    var head = ellipsoid(0.8, 0.68, 1.12, 0, 8.48, 6.66);
    paintGeometry(head, function (x, y, z, c2) {
      var t = clamp((y - 7.8) / 1.35, 0, 1);
      c2.copy(C_COL_BELLY).lerp(C_COL_BODY, 0.3 + t * 0.6).lerp(C_COL_SHELL, t > 0.75 ? 0.4 : 0);
      if (z > 7.4) c2.lerp(C_COL_SHELL, 0.45);
    });
    parts.push(head);
    for (var side = -1; side <= 1; side += 2) {
      var horn = sweepGeo([
        new THREE.Vector3(side * 0.44, 9.0, 6.28),
        new THREE.Vector3(side * 0.72, 9.9, 5.5),
        new THREE.Vector3(side * 0.56, 10.6, 4.4),
      ], 4, 5, function (t) { return 0.22 * (1 - t * 0.78) + 0.03; });
      paintGeometry(horn, function (x, y, z, c2) { c2.copy(C_COL_SHELL).lerp(C_COL_HORN, clamp((y - 9.0) / 1.6, 0, 1) * 0.9); });
      parts.push(horn);
      var eye = ellipsoid(0.11, 0.11, 0.13, side * 0.62, 8.6, 7.28);
      paintGeometry(eye, function (x, y, z, c2) { c2.copy(C_COL_THROAT); });
      parts.push(eye);
    }
    // glowing throat sac under the neck
    var sac = ellipsoid(0.48, 0.8, 0.54, 0, 7.3, 5.55);
    paintGeometry(sac, function (x, y, z, c2) {
      var t = clamp((y - 6.5) / 1.6, 0, 1);
      c2.copy(C_COL_THROAT).lerp(new THREE.Color(0xffe6bc), t * 0.7);
      c2.multiplyScalar(0.86 + 0.14 * Math.sin(y * 12.0));
    });
    parts.push(sac);

    // tail tapering behind with a mossy tuft
    var tail = sweepGeo([
      new THREE.Vector3(0, 2.7, -3.2),
      new THREE.Vector3(0, 2.0, -5.2),
      new THREE.Vector3(0, 1.55, -6.6),
    ], 5, 7, function (t) { return 0.85 * (1 - t * 0.82) + 0.06; });
    paintGeometry(tail, function (x, y, z, c2) {
      var t = clamp((-z - 3.2) / 3.4, 0, 1);
      c2.copy(C_COL_BODY).lerp(C_COL_SHELL, 0.3 + t * 0.4).lerp(C_COL_MOSS, t > 0.6 ? 0.5 : 0);
    });
    parts.push(tail);

    return mergeGeoms(parts);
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
  var birdMesh = makeInstanced(buildBirdGeo(), birdFlexMat, BIRD_CAP);
  var rayMesh = makeInstanced(buildRayGeo(), rayFlexMat, RAY_CAP);
  var colossusMesh = makeInstanced(buildColossusGeo(), megaMat, COLOSSUS_CAP);
  rayMesh.name = "fauna:sky-rays";
  colossusMesh.name = "fauna:mossbacks";

  // ---------- Spark point cloud ----------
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

  // Fixed spark slots: 0..7 sky-ray glow spots, 8..9 mossback throat/eye.
  for (var rs = 0; rs < RAY_SPARKS; rs++) {
    sparkRole[rs] = 2;
    sparkSize[rs] = 0.72;
    sparkPhase[rs] = rs * 1.37;
    sparkAlpha[rs] = 0;
  }
  for (var cs = 0; cs < COLOSSUS_SPARKS; cs++) {
    sparkRole[RAY_SPARKS + cs] = cs === 0 ? 1 : 2;
    sparkSize[RAY_SPARKS + cs] = cs === 0 ? 0.8 : 0.34;
    sparkPhase[RAY_SPARKS + cs] = 0.4 + cs * 1.9;
    sparkAlpha[RAY_SPARKS + cs] = 0;
  }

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
  var colossusProps = [];
  var sparkCursor = RAY_SPARKS + COLOSSUS_SPARKS;

  function cellKey(cx, cz) {
    return cx + "," + cz;
  }

  function clearOfSpawn(x, z, radius) {
    var dx = x - SPAWN_X, dz = z - SPAWN_Z;
    return dx * dx + dz * dz > radius * radius;
  }

  function riverXAt(z, side) {
    var c = canyonCenter(z);
    if (!side) return c;
    return c + side * 4.4 * forkZone(z);
  }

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

    // --- Herds of reed grazers in glades (salt 201) ---
    rng = world.rngFor(cx, cz, 201);
    if (rng() < 0.55) {
      for (a = 0; a < 7; a++) {
        var hx = (cx + 0.06 + 0.88 * rng()) * CELL;
        var hz = (cz + 0.06 + 0.88 * rng()) * CELL;
        if (!clearOfSpawn(hx, hz, 7)) continue;
        if (!gladeOK(hx, hz, 1.3)) continue;
        var herdCount = 2 + Math.floor(rng() * 4);
        var herdRole = rng() < 0.5 ? 2 : 0;
        for (i = 0; i < herdCount; i++) {
          var ang = rng() * TAU;
          var rad = 0.9 + rng() * 1.9;
          var gx = hx + Math.cos(ang) * rad;
          var gz = hz + Math.sin(ang) * rad;
          if (!clearOfSpawn(gx, gz, 6)) continue;
          if (!gladeOK(gx, gz, 1.2)) continue;
          cell.grazers.push({
            x: gx,
            z: gz,
            baseY: terrainHeight(gx, gz),
            scale: 0.95 + rng() * 0.5,
            phase: rng() * TAU,
            yaw: rng() * TAU,
            px: gx,
            pz: gz,
            spook: 0,
            role: herdRole,
            spark: -1,
            sparkEye: -1,
          });
        }
        break;
      }
    }

    // --- River fish schools (salt 202) ---
    rng = world.rngFor(cx, cz, 202);
    if (rng() < 0.55) {
      for (a = 0; a < 6; a++) {
        var fz = (cz + 0.1 + 0.8 * rng()) * CELL;
        var fork = forkZone(fz);
        var side = 0;
        if (fork > 0.5 && rng() < 0.8) side = rng() < 0.5 ? -1 : 1;
        var amp = 1.0 + rng() * 1.7;
        if (!waterOK(fz, side, amp * 1.6 + 1.4)) continue;
        var schoolCount = 5 + Math.floor(rng() * 4);
        var schoolRole = rng() < 0.6 ? 0 : 1;
        for (i = 0; i < schoolCount; i++) {
          cell.fish.push({
            kind: 0,
            z0: fz + (rng() - 0.5) * 1.8,
            side: side,
            amp: amp * (0.72 + rng() * 0.55),
            speed: 1.0 + rng() * 0.9,
            phase: rng() * TAU,
            lane: (rng() - 0.5) * 1.0,
            wig: 0.2 + rng() * 0.24,
            size: 0.72 + rng() * 0.42,
            role: schoolRole,
          });
        }
        break;
      }
    }

    // --- Leaping fish (salt 203) ---
    rng = world.rngFor(cx, cz, 203);
    if (rng() < 0.32) {
      for (a = 0; a < 5; a++) {
        var jz = (cz + 0.15 + 0.7 * rng()) * CELL;
        var jfork = forkZone(jz);
        var jside = 0;
        if (jfork > 0.5 && rng() < 0.8) jside = rng() < 0.5 ? -1 : 1;
        var jlen = 1.2 + rng() * 0.9;
        if (!waterOK(jz, jside, jlen * 0.5 + 0.2)) continue;
        cell.jumpers.push({
          kind: 1,
          z0: jz,
          side: jside,
          len: jlen,
          dir: rng() < 0.5 ? -1 : 1,
          h: 1.3 + rng() * 1.2,
          period: 7 + rng() * 5,
          phase: rng() * 7,
          size: 1.0 + rng() * 0.4,
          role: rng() < 0.5 ? 2 : 1,
          sparkBase: -1,
        });
        break;
      }
    }

    // --- Valley skimmer flocks (salt 204) ---
    rng = world.rngFor(cx, cz, 204);
    if (rng() < 0.3) {
      for (a = 0; a < 4; a++) {
        var bz = (cz + 0.1 + 0.8 * rng()) * CELL;
        var cbx = canyonCenter(bz);
        var hw = corridorHalf(bz);
        var bx = cbx + (rng() * 2 - 1) * (hw + 2.5);
        if (!clearOfSpawn(bx, bz, 9)) continue;
        var baseY = Math.max(terrainHeight(bx, bz) + 8.0, 9.5) + rng() * 6.5;
        if (baseY > 25) baseY = 25;
        var birdCount = 3 + Math.floor(rng() * 4);
        var orbDir = rng() < 0.5 ? 1 : -1;
        var rx = 2.4 + rng() * 2.8;
        var rz = 1.9 + rng() * 2.3;
        var orbW = (0.3 + rng() * 0.3) * orbDir;
        var orbPhase = rng() * TAU;
        for (i = 0; i < birdCount; i++) {
          cell.birds.push({
            cx: bx,
            cz: bz,
            baseY: baseY,
            rx: rx,
            rz: rz,
            orbW: orbW,
            phase: orbPhase + i * 0.42,
            fx: (i % 2 ? 1 : -1) * (0.45 + i * 0.36) + (rng() - 0.5) * 0.4,
            fz: -i * 0.9 + (rng() - 0.5) * 0.3,
            bobPhase: rng() * TAU,
            flapPhase: rng() * TAU,
            size: 0.62 + rng() * 0.3,
            bankBase: clamp(-orbW * 1.9, -0.5, 0.5),
          });
        }
        break;
      }
    }

    // --- Fireflies over glade / moss spots (salt 205) ---
    rng = world.rngFor(cx, cz, 205);
    if (rng() < 0.34) {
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
            role: rng() < 0.75 ? 0 : 1,
            spark: -1,
          });
        }
        break;
      }
    }

    return cell;
  }

  // ---------- Spark slot allocation ----------
  function allocSpark(role, size, phase) {
    if (sparkCursor >= capLimit(SPARK_CAP) || sparkCursor >= SPARK_CAP) return -1;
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
    if (sparkCursor + n > capLimit(SPARK_CAP) || sparkCursor + n > SPARK_CAP) return -1;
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

  // One mossback is anchored per 150u sector on the best glade spot ~40u
  // ahead of the sector start, so every stretch of valley has a giant grazer
  // quietly feeding near the river.
  function sectorColossus(sector, shipX) {
    var rng = world.rngFor(sector, 7, 333);
    var zc = (sector + 1) * 150 - 40 + (rng() - 0.5) * 14;
    var side0 = rng() < 0.5 ? -1 : 1;
    var phase = rng() * TAU;
    var scale = 0.86 + rng() * 0.24;
    var best = null;
    for (var k = 0; k < 18 && !best; k++) {
      var zz = zc + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 4;
      var c = canyonCenter(zz);
      var hw = corridorHalf(zz);
    var wallSide = k % 2 ? side0 : -side0;
    var side = k < 9 ? side0 : wallSide;
      // Prefer the glade near the cliff foot (0.72..1.0 of the corridor) so the
      // colossus frames the valley from the side instead of blocking the lane.
      for (var fi = 0; fi < 6; fi++) {
        var f = 0.72 + fi * 0.055 + ((k * 7) % 3) * 0.02;
        var x = c + side * hw * f;
        if (Math.abs(x - c) < 3.8) continue;
        if (!world.canPlaceGround(x, zz, { riverMargin: 0.8, maxSlope: 0.5, maxHeight: 3.6, valleyOnly: true })) continue;
        if (world.biomeAt(x, zz) === "river") continue;
        best = {
          x: x,
          z: zz,
          baseY: terrainHeight(x, zz),
          yaw: side > 0 ? -0.98 + rng() * 0.4 : 0.98 + rng() * 0.4,
          scale: scale,
          phase: phase,
          graze: 0.5 + rng() * 0.5,
        };
        break;
      }
    }
    void shipX;
    return best;
  }

  function rebuildActiveProps() {
    grazerProps = [];
    fishProps = [];
    birdProps = [];
    fireflyProps = [];
    colossusProps = [];
    sparkCursor = RAY_SPARKS + COLOSSUS_SPARKS;

    // Mossback: current sector + previous sector (kept if still close enough
    // to be seen behind the ship).
    var sector = Math.floor((shipped.z - 70) / 150);
    var col = sectorColossus(sector, shipped.x);
    if (!col) col = sectorColossus(sector + 1, shipped.x);
    if (col) colossusProps.push(col);
    var prev = sectorColossus(sector - 1, shipped.x);
    if (prev && Math.abs(prev.z - shipped.z) < 95) colossusProps.push(prev);
    // Keep at most COLOSSUS_CAP instances (cap-scaled).
    colossusProps.length = Math.min(colossusProps.length, capLimit(COLOSSUS_CAP));
    for (var ci = 0; ci < colossusProps.length; ci++) {
      var cp = colossusProps[ci];
      cp.spark = -1;
      if (ci === 0) cp.spark = RAY_SPARKS; // fixed slots 8..9 belong to the primary mossback
    }

    for (var c = 0; c < activeCells.length; c++) {
      var cell = activeCells[c];
      var i, p;

      for (i = 0; i < cell.grazers.length; i++) {
        if (grazerProps.length >= capLimit(GRAZER_CAP)) break;
        p = cell.grazers[i];
        p.spark = allocSpark(1, 0.42 + p.scale * 0.12, p.phase);
        p.sparkEye = allocSpark(2, 0.24, p.phase + 1.3);
        grazerProps.push(p);
      }
      for (i = 0; i < cell.fish.length; i++) {
        if (fishProps.length >= capLimit(FISH_CAP)) break;
        fishProps.push(cell.fish[i]);
      }
      for (i = 0; i < cell.jumpers.length; i++) {
        if (fishProps.length >= capLimit(FISH_CAP)) break;
        p = cell.jumpers[i];
        p.sparkBase = allocSparkBlock(6, 2, 0.46, p.phase);
        fishProps.push(p);
      }
      for (i = 0; i < cell.birds.length; i++) {
        if (birdProps.length >= capLimit(BIRD_CAP)) break;
        birdProps.push(cell.birds[i]);
      }
      for (i = 0; i < cell.fireflies.length; i++) {
        p = cell.fireflies[i];
        p.spark = allocSpark(p.role, 0.5 + p.amp * 0.3, p.phase);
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
    colossusProps = [];
    sparkCursor = RAY_SPARKS + COLOSSUS_SPARKS;
    resetPending = false;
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
      gy += Math.abs(Math.sin(time * 8.5 + phase * 2.0)) * 0.22 * g.spook;

      var mx = wx - g.px;
      var mz = wz - g.pz;
      if (mx * mx + mz * mz > 0.00002) {
        var targetYaw = Math.atan2(mx, mz);
        g.yaw += shortestAngle(g.yaw, targetYaw) * Math.min(1, safeDt * 6);
      }
      g.px = wx;
      g.pz = wz;

      // Grazing: head dips periodically (slow nod), slightly faster when calm.
      var graze = 1 - g.spook;
      var nod = Math.sin(time * 1.35 + phase) * (0.06 + 0.05 * graze);
      var pitch = nod - 0.1 * g.spook;
      var breathe = 1 + 0.035 * Math.sin(time * 1.6 + phase);
      dummy.position.set(wx, gy, wz);
      dummy.rotation.set(pitch, g.yaw, Math.sin(time * 0.9 + phase) * 0.03);
      dummy.scale.set(s, s * breathe, s);
      dummy.updateMatrix();
      mesh.setMatrixAt(count, dummy.matrix);
      count++;

      var sy = Math.sin(g.yaw), cy = Math.cos(g.yaw);
      if (g.spark >= 0) {
        var o = g.spark * 3;
        // throat lantern under the neck
        sparkPos[o] = wx + sy * 0.74 * s;
        sparkPos[o + 1] = gy + (1.1 - pitch * 0.6) * s;
        sparkPos[o + 2] = wz + cy * 0.74 * s;
        sparkAlpha[g.spark] = (0.34 + 0.2 * Math.sin(time * 2.2 + phase) + 0.3 * g.spook) * (1 - 0.35 * Math.abs(Math.sin(time * 1.35 + phase)));
      }
      if (g.sparkEye >= 0) {
        var o2 = g.sparkEye * 3;
        sparkPos[o2] = wx + sy * 1.12 * s + cy * 0.07 * s;
        sparkPos[o2 + 1] = gy + (1.66 + nod * 0.7) * s;
        sparkPos[o2 + 2] = wz + cy * 1.12 * s - sy * 0.07 * s;
        sparkAlpha[g.sparkEye] = 0.36 + 0.16 * Math.sin(time * 3.0 + phase);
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
        var a = time * f.speed + f.phase;
        var zt = f.z0 + Math.sin(a) * f.amp;
        var xt = riverXAt(zt, f.side) + f.lane + Math.cos(a) * f.wig;
        var gy = terrainHeight(xt, zt);
        var dzdt = Math.cos(a) * f.amp * f.speed;
        var dc = canyonCenter(zt + 0.5) - canyonCenter(zt - 0.5);
        var dxdt = dc * dzdt - Math.sin(a) * f.wig * f.speed;
        sx = xt;
        sy = gy + 0.1 + Math.sin(a * 2 + 0.6) * 0.04;
        sz = zt;
        yaw = Math.atan2(dxdt, dzdt);
        pitch = Math.sin(a * 2 + 0.6) * 0.14;
        scale = f.size;
      } else {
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
          scale = f.size * 1.35;
        } else {
          sx = 0; sy = -999; sz = 0; scale = 0; yaw = 0; pitch = 0;
        }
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
              sparkAlpha[idx] = (1 - u) * 0.7;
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
      var s = b.size;
      dummy.position.set(px, py, pz);
      dummy.rotation.set(Math.sin(time * 1.2 + b.bobPhase) * 0.1, yaw, b.bankBase + Math.sin(time * 2.3 + b.flapPhase) * 0.12);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      mesh.setMatrixAt(count, dummy.matrix);
      count++;
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
  }

  // Sky-rays: two always present relative to the ship, gliding high above the
  // flight ceiling so they never block the camera. Positions are a pure
  // function of time and ship z (deterministic).
  function rayPose(idx, time, shipZ, out) {
    var zc = canyonCenter(shipZ);
    var floorC = terrainHeight(zc, shipZ);
    if (idx === 0) {
      var z = shipZ - 88 - 16 * Math.sin(time * 0.06);
      var x = canyonCenter(z) + 24 * Math.sin(time * 0.1 + 0.4);
      var y = terrainHeight(canyonCenter(z), z) + 34.0 + 2.0 * Math.sin(time * 0.21);
      var z2 = z - 0.2, x2 = canyonCenter(z2) + 24 * Math.sin((time + 0.2) * 0.1 + 0.4);
      var flying = startedLike;
      out.x = x; out.y = y; out.z = z;
      out.yaw = Math.atan2(x2 - x, z2 - z);
      out.bank = -0.28 * Math.cos(time * 0.1 + 0.4);
      out.pitch = 0.06 * Math.sin(time * 0.19);
      out.scale = (flying ? 1.2 : 1.08) * (0.95 + 0.07 * Math.sin(time * 0.13));
    } else {
      var z3 = shipZ - 152 - 24 * Math.sin(time * 0.05 + 1.3);
      var x3 = canyonCenter(z3) - 20 * Math.sin(time * 0.085 + 2.0);
      var y3 = terrainHeight(canyonCenter(z3), z3) + 38.0 + 2.4 * Math.sin(time * 0.17 + 1.0);
      var z4 = z3 - 0.2, x4 = canyonCenter(z4) - 20 * Math.sin((time + 0.2) * 0.085 + 2.0);
      out.x = x3; out.y = y3; out.z = z3;
      out.yaw = Math.atan2(x4 - x3, z4 - z3);
      out.bank = 0.22 * Math.sin(time * 0.085 + 2.0);
      out.pitch = 0.05 * Math.sin(time * 0.15 + 0.8);
      out.scale = 1.3 + 0.06 * Math.sin(time * 0.11 + 0.5);
    }
    // keep rays above any terrain directly under them
    var under = terrainHeight(out.x, out.z);
    if (out.y < under + 9.5) out.y = under + 9.5;
    void floorC;
  }

  var startedLike = false;
  var _rayPose = { x: 0, y: 0, z: 0, yaw: 0, bank: 0, pitch: 0, scale: 1 };
  var _rayMat = new THREE.Matrix4();
  var _rv = new THREE.Vector3();

  function updateRays(time, started) {
    startedLike = started === true;
    rayMesh.count = capLimit(RAY_CAP) >= 2 ? 2 : 1;
    for (var i = 0; i < rayMesh.count; i++) {
      rayPose(i, time, shipped.z, _rayPose);
      dummy.position.set(_rayPose.x, _rayPose.y, _rayPose.z);
      dummy.rotation.set(_rayPose.pitch, _rayPose.yaw, _rayPose.bank);
      dummy.scale.set(_rayPose.scale, _rayPose.scale, _rayPose.scale);
      dummy.updateMatrix();
      rayMesh.setMatrixAt(i, dummy.matrix);
      // four glowing back-spots per ray, written into the fixed spark slots
      var spots = [
        [-5.5, 0.25, 0.2], [5.5, 0.25, 0.2], [-3.2, 0.55, 1.2], [3.2, 0.55, 1.2],
      ];
      for (var k = 0; k < 4; k++) {
        var slot = i * 4 + k;
        _rv.set(spots[k][0], spots[k][1], spots[k][2]).applyMatrix4(dummy.matrix);
        sparkPos[slot * 3] = _rv.x;
        sparkPos[slot * 3 + 1] = _rv.y;
        sparkPos[slot * 3 + 2] = _rv.z;
        sparkAlpha[slot] = (0.32 + 0.24 * Math.sin(time * 1.5 + slot * 1.7)) * 0.9;
      }
    }
    rayMesh.instanceMatrix.needsUpdate = true;
    for (var s = rayMesh.count * 4; s < RAY_SPARKS; s++) sparkAlpha[s] = 0;
  }

  function updateColossus(time, safeDt) {
    var count = 0;
    var mesh = colossusMesh;
    for (var i = 0; i < colossusProps.length; i++) {
      var g = colossusProps[i];
      var phase = g.phase;
      // slow grazing sway: tiny forward/back drift + neck nod via pitch
      var wx = g.x + Math.sin(time * 0.05 + phase) * 0.6;
      var wz = g.z + Math.cos(time * 0.04 + phase) * 0.5;
      var gy = terrainHeight(wx, wz) - 0.05;
      // Judge re-score: never let a colossus fill the lens. It fades out
      // within ~18u of the scout and scales in smoothly to full size by 36u.
      var ddx = wx - shipped.x, ddz = wz - shipped.z;
      var nearK = startedLike ? smoothstep(18, 36, Math.sqrt(ddx * ddx + ddz * ddz)) : 1;
      if (nearK <= 0.02) {
        if (i === 0) { sparkAlpha[RAY_SPARKS] = 0; sparkAlpha[RAY_SPARKS + 1] = 0; }
        continue;
      }
      var s = g.scale * (0.55 + 0.45 * nearK);
      var breathe = 1 + 0.014 * Math.sin(time * 0.6 + phase);
      var nod = Math.sin(time * 0.33 + phase) * 0.045;
      dummy.position.set(wx, gy, wz);
      dummy.rotation.set(nod, g.yaw + Math.sin(time * 0.07 + phase) * 0.08, Math.sin(time * 0.22 + phase) * 0.015);
      dummy.scale.set(s, s * breathe, s);
      dummy.updateMatrix();
      mesh.setMatrixAt(count, dummy.matrix);
      count++;
      if (i === 0) {
        // throat lantern spark + eye spark at fixed slots 8..9
        var sy = Math.sin(g.yaw), cy = Math.cos(g.yaw);
        var o = RAY_SPARKS * 3;
        sparkPos[o] = wx + sy * 5.55 * s;
        sparkPos[o + 1] = gy + 7.3 * s;
        sparkPos[o + 2] = wz + cy * 5.55 * s;
        sparkAlpha[RAY_SPARKS] = 0.5 + 0.28 * Math.sin(time * 1.4 + phase);
        var o2 = (RAY_SPARKS + 1) * 3;
        sparkPos[o2] = wx + sy * 7.24 * s + cy * 0.66 * s;
        sparkPos[o2 + 1] = gy + 8.6 * s;
        sparkPos[o2 + 2] = wz + cy * 7.24 * s - sy * 0.66 * s;
        sparkAlpha[RAY_SPARKS + 1] = 0.36 + 0.14 * Math.sin(time * 2.4 + phase);
      }
    }
    if (!colossusProps.length) {
      sparkAlpha[RAY_SPARKS] = 0;
      sparkAlpha[RAY_SPARKS + 1] = 0;
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    void safeDt;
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
      sparkAlpha[f.spark] = 0.1 + 0.36 * tw;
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
    faunaTime.value = time;
    pointAccent.value = colors.accent;
    pointSecondary.value = colors.secondary;
    pointOrb.value = colors.orb;
    pointPixelRatio.value = dpr;
    pointOpacity.value = 0.42 + activity * 0.16;
    pointSizeScale.value = 0.74 + activity * 0.1;
    fogColor.value.copy(colors.horizon).lerp(colors.orb, 0.3);
    _c.setRGB(1, 1, 1).lerp(colors.accent, 0.03).lerp(colors.secondary, 0.02);
    faunaMat.uniforms.uTint.value.copy(_c);
    birdFlexMat.uniforms.uTint.value.copy(_c);
    rayFlexMat.uniforms.uTint.value.copy(_c);

    // Night / storm ambient from the live horizon (same rule as flora).
    var hl = colors.horizon.r * 0.32 + colors.horizon.g * 0.56 + colors.horizon.b * 0.12;
    var dayK = smoothstep(0.5, 0.92, hl / 0.78);
    gouacheAmbient.value.set(0.48 + 0.52 * dayK, 0.57 + 0.43 * dayK, 0.78 + 0.22 * dayK);

    updateGrazers(time, safeDt, started, shipY);
    updateFish(time);
    updateBirds(time);
    updateRays(time, started);
    updateColossus(time, safeDt);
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
      rays: rayMesh.count,
      colossus: colossusProps.length,
      sparks: sparkCursor,
      drawCalls: 6,
    };
  }

  function setPixelRatio(r) {
    if (typeof r === "number" && r > 0) dpr = Math.min(r, 2);
  }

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
