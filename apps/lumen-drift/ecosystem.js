/**
 * ecosystem.js — procedural bioluminescent alien flora & fauna for Lumen Drift.
 *
 * ES module; Three.js is passed in by the caller, world math comes from world.js.
 *
 * Public API
 * ----------
 *   import { createEcosystem } from "./ecosystem.js";
 *
 *   const ecosystem = createEcosystem(THREE, {
 *     scene: scene,                 // optional, informational only (not mutated)
 *     world: world,                 // optional createWorld() instance (preferred)
 *     canyonCenter: canyonCenter,   // function(worldZ) -> world x of canyon centre
 *     glowTexture: glowTexture,     // THREE.CanvasTexture soft radial white glow
 *     colors: { accent, secondary, orb, deep, horizon }, // live THREE.Color instances
 *     rand: rand,                   // optional function(a, b); Math.random fallback
 *   });
 *
 *   scene.add(ecosystem.group);     // <-- the factory does NOT add the group itself
 *
 *   // every frame, after scroll/speed/ship are updated and before render:
 *   ecosystem.update(dt, time, scroll, speed, shipX, shipY, started);
 *
 *   // on game start (recommended right after scroll is reset to 0):
 *   ecosystem.reset();
 *
 *   // optional: keep glow point sizes matched to the renderer pixel ratio
 *   ecosystem.setPixelRatio(renderer.getPixelRatio());
 *
 * The factory returns { group, update, reset }. reset() marks a deterministic
 * restore of the opening layout; it is applied on the next update() using that
 * frame's scroll value, so call reset() before (or on the same frame as) update.
 *
 * World model
 * -----------
 * Props store a fixed world z (`wz`) plus a small dx offset from canyonCenter(wz).
 * Each frame their local z is `wz + scroll`, so they flow toward the camera as the
 * app advances scroll, exactly like the app's terrain. A prop recycles when its
 * local z passes +16 (behind the camera) by moving its world z forward by 60-170
 * units, so the world continues forever.
 *
 * Set pieces (hero props + overhead spore blooms + pollen motes)
 * ---------------------------------------------------------------------------
 *   1. Giant ribbed fan / coral-frond plants  — 2 InstancedMesh groups (≤34 + ≤28)
 *   2. Bioluminescent mushroom clusters       — stems + additive caps (≤96 clusters)
 *   3. Giant ribbed root arches               — merged tubes, high overhead (≤16)
 *   4. Hanging vines / tendrils with glowing tips — tube strands (≤32)
 *   5. Floating jellyfish-like creatures      — pulsing bells + trailing tendrils (≤20)
 *   6. Spore blooms + drifting pollen         — one additive Points cloud of halo
 *                                               points (≤460) plus one pollen cloud (≤140)
 *
 * LD-019 trimmed every cap so the hero plants carry the silhouette: ambient
 * halo points and pollen are fewer, dimmer and fade out sooner with distance.
 *
 * Everything is procedural: geometries are built in-module, textures are only the
 * supplied glowTexture (with a small CanvasTexture fallback). No external assets.
 *
 * Budget (approx.)
 * ----------------
 *   Triangles : ~13-14k total
 *   Draw calls: 10  (8 InstancedMesh + 2 Points; materials: 1 foliage, 3 additive
 *                    mesh materials, 2 point ShaderMaterials)
 *
 * Palette reactivity
 * ------------------
 * Glow points read accent/secondary/orb directly from live uniforms. Additive caps,
 * jelly bells and tendrils copy from the palette into instanceColor every frame.
 * Opaque foliage is earthy teal/olive/mauve vertex colour, gently tinted toward
 * accent/secondary through the shared foliage material colour. Distance fog is
 * injected into the MeshBasicMaterials (mix to colors.horizon for foliage, fade to
 * black for additive glow) so props dissolve into the canyon haze at z ~ -60..-190.
 *
 * Coordinate safety
 * -----------------
 * Opaque props sit at |dx| >= 7.4 from the canyon centre (lane is |dx| <= 6) or
 * overhead at y >= 13.5 (lane ceiling is y = 11.4). Jellyfish are translucent
 * additive creatures hovering at the corridor edge; pollen motes are tiny additive
 * points. Nothing opaque enters the flight lane.
 */
import { createWorld } from "./world.js";
import { createFlora } from "./flora.js";
import { createHeroes } from "./heroes.js";

export function createEcosystem(THREE, config) {
  "use strict";

  var cfg = config || {};
  var rand = typeof cfg.rand === "function"
    ? cfg.rand
    : function (a, b) { return a + Math.random() * (b - a); };

  var world = cfg.world || createWorld();
  // Optional rule mask from other world systems (e.g. structures.js) so props
  // never grow inside buildings, bridges or ruins.
  var exclude = typeof cfg.exclude === "function" ? cfg.exclude : null;
  var canyonCenter = typeof cfg.canyonCenter === "function"
    ? cfg.canyonCenter
    : world.canyonCenter;
  var corridorHalf = typeof cfg.corridorHalf === "function"
    ? cfg.corridorHalf
    : world.corridorHalf;
  function forkZone(z) {
    return world.forkZone(z);
  }

  // Keep live references to the app's Color instances; only fill in missing fields.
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

  // CPU terrain height comes from world.js; placement/recycle uses the same
  // queries as the terrain renderer.
  var terrainHeight = typeof cfg.terrainHeight === "function" ? cfg.terrainHeight : world.terrainHeight;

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
    // Headless / no-canvas fallback: tiny white texture.
    var data = new Uint8Array([255, 255, 255, 255]);
    var tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  }

  var dpr = (typeof window !== "undefined" && window.devicePixelRatio)
    ? Math.min(window.devicePixelRatio, 1.75)
    : 1;

  // ---------- Earthy constants (kept muted so any palette can sit on top) ----------
  var EARTH_DARK = new THREE.Color(0x44583d);
  var EARTH_MID = new THREE.Color(0x7a8f5a);
  var EARTH_LIGHT = new THREE.Color(0xb6be86);
  var EARTH_OLIVE = new THREE.Color(0xc9b36f);
  var EARTH_MAUVE = new THREE.Color(0xb9838b);
  var ROOT_DARK = new THREE.Color(0x6a4535);
  var ROOT_LIGHT = new THREE.Color(0xb98a67);
  var STEM_DARK = new THREE.Color(0xb9997a);
  var STEM_LIGHT = new THREE.Color(0xf3e5c8);
  var GILL_CREAM = new THREE.Color(0xf6e9d2);
  var SPOT_CREAM = new THREE.Color(0xfff6e2);
  var GLOW_LOW = new THREE.Color(0x8f8f8f);
  var GLOW_HIGH = new THREE.Color(0xffffff);
  var FERN_TIP = new THREE.Color(0xa9d3a2);
  var ROCK_DARK = new THREE.Color(0x8f6a55);
  var ROCK_LIGHT = new THREE.Color(0xc9a58a);
  var MOSS_TOP = new THREE.Color(0x8fa06b);

  var group = new THREE.Group();
  group.name = "ecosystem";

  var dummy = new THREE.Object3D();
  dummy.matrixAutoUpdate = false;
  var _v = new THREE.Vector3();
  var _c = new THREE.Color();
  var _cReg = new THREE.Color();
  var _regAccent = new THREE.Color();
  var _regSecondary = new THREE.Color();
  var _regOrb = new THREE.Color();
  var _regionTint = [1, 1, 1];

  // ---------- Shared distance fog (injected into MeshBasicMaterial) ----------
  // LD-019: ambient props fade earlier so near and far don't merge into mud.
  var FOG_NEAR_BASE = 30;
  var FOG_FAR_BASE = 104;
  var fogNear = { value: FOG_NEAR_BASE };
  var fogFar = { value: FOG_FAR_BASE };
  var fogColor = { value: colors.horizon.clone() };

  // ---------- Quality tier (LD-033) ----------
  // Optional { radiusScale, capScale, fogScale } from app.js: phones stream a
  // shorter ring, keep fewer instances alive and fade out sooner. Defaults
  // are the desktop baseline (1, 1, 1), so behavior is unchanged without it.
  var qualityCfg = cfg.quality || {};
  var _radiusScale = typeof qualityCfg.radiusScale === "number" ? clamp(qualityCfg.radiusScale, 0.25, 1) : 1;
  var capScale = typeof qualityCfg.capScale === "number" ? clamp(qualityCfg.capScale, 0.15, 1) : 1;
  if (typeof qualityCfg.fogScale === "number") {
    var _fogScale = clamp(qualityCfg.fogScale, 0.3, 1);
    fogNear.value = FOG_NEAR_BASE * _fogScale;
    fogFar.value = FOG_FAR_BASE * _fogScale;
  }

  // Instance / point limits stay below the capacity the buffers were built
  // with, so a tier can always raise them back to the baseline later.
  function capLimit(n) {
    return Math.max(1, Math.round(n * capScale));
  }

  function applyFog(material, mode) {
    material.onBeforeCompile = function (shader) {
      shader.uniforms.uEcoFogNear = fogNear;
      shader.uniforms.uEcoFogFar = fogFar;
      if (mode === "mix") {
        shader.uniforms.uEcoFogColor = fogColor;
      }
      shader.vertexShader = "varying float vEcoFog;\nuniform float uEcoFogNear;\nuniform float uEcoFogFar;\n" + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        "#include <project_vertex>",
        "#include <project_vertex>\n  vEcoFog = smoothstep(uEcoFogNear, uEcoFogFar, -mvPosition.z);"
      );
      if (mode === "mix") {
        shader.fragmentShader = "varying float vEcoFog;\nuniform vec3 uEcoFogColor;\n" + shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <dithering_fragment>",
          "#include <dithering_fragment>\n  gl_FragColor.rgb = mix(gl_FragColor.rgb, uEcoFogColor, vEcoFog);"
        );
      } else {
        shader.fragmentShader = "varying float vEcoFog;\n" + shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <dithering_fragment>",
          "#include <dithering_fragment>\n  gl_FragColor.rgb *= (1.0 - vEcoFog * 0.92);"
        );
      }
    };
    material.customProgramCacheKey = function () { return "ecosystem-fog-" + mode; };
    material.fog = false;
  }

  // ---------- Materials ----------
  // Gouache ecosystem shading: same two-band toon light + warm ink rim as the
  // Kite scout so flora reads as part of the same painting.
  var gouacheSun = { value: new THREE.Vector3(-0.38, 0.82, 0.42).normalize() };
  var gouacheShade = { value: new THREE.Vector3(0.68, 0.60, 0.58) };
  var gouacheInk = { value: new THREE.Color(0x4a332b) };

  var ECO_VERT = [
    "attribute vec3 color;",
    "uniform vec3 uTint;",
    "uniform float uFogNear;",
    "uniform float uFogFar;",
    "uniform float uTime;",
    "uniform float uSway;",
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
    "  // Wind sway for reeds and canopies: taller vertices move more, phased",
    "  // by world position so neighbouring plants are not in lockstep.",
    "  float swayH = max(position.y, 0.0);",
    "  float swayPh = uTime * 1.6 + p.x * 0.37 + p.z * 0.23;",
    "  p.x += sin(swayPh) * uSway * swayH * swayH;",
    "  p.z += cos(swayPh * 0.83 + 1.7) * uSway * 0.55 * swayH * swayH;",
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
    "  // Same soft two-step gouache light as the Kite scout hull.",
    "  float lit = smoothstep(-0.30, 0.50, ndl);",
    "  vec3 col = mix(vCol * uShade, vCol, lit);",
    "  col = mix(col, vCol * 1.08 + vec3(0.035, 0.03, 0.02), smoothstep(0.45, 0.90, ndl) * 0.5);",
    "  // Thin warm ink edge at grazing angles for painted silhouettes.",
    "  float rim = pow(1.0 - clamp(abs(dot(n, normalize(-vView))), 0.0, 1.0), 2.0);",
    "  col = mix(col, uInk, smoothstep(0.5, 0.92, rim) * uRimInk);",
    "  col += vCol * uGlow * 0.16;",
    "  // Faint paper grain keeps large painted petals from looking vector-clean.",
    "  float grain = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);",
    "  col *= 0.972 + grain * 0.056;",
    "  col = mix(col, uFogColor, vFog);",
    "  gl_FragColor = vec4(col, 1.0);",
    "}",
  ].join("\n");

  // Shared clock for vertex wind sway (updated from update()).
  var ecoTime = { value: 0 };

  function makeGouacheMaterial(opts) {
    var o = opts || {};
    return new THREE.ShaderMaterial({
      uniforms: {
        uSun: gouacheSun,
        uShade: gouacheShade,
        uInk: gouacheInk,
        uTint: { value: new THREE.Color(o.tint || 0xffffff) },
        uFogNear: fogNear,
        uFogFar: fogFar,
        uFogColor: fogColor,
        uRimInk: { value: o.rimInk === undefined ? 0.3 : o.rimInk },
        uGlow: { value: o.glow || 0 },
        uTime: ecoTime,
        uSway: { value: o.sway || 0 },
      },
      vertexShader: ECO_VERT,
      fragmentShader: ECO_FRAG,
      side: THREE.DoubleSide,
      fog: false,
    });
  }

  var foliageMat = makeGouacheMaterial({ rimInk: 0.34 });

  // Same gouache, with wind sway in the vertex shader (reeds, canopies).
  var foliageSwayMat = makeGouacheMaterial({ rimInk: 0.34, sway: 0.035 });

  // Caps are matte gouache solid paint; halos come from the glow point cloud.
  var glowCapMat = makeGouacheMaterial({ rimInk: 0.26 });

  // Inverted-hull ink shells for solid props (stems, caps, roots, rocks).
  function makeInkMaterial(thick) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uInk: gouacheInk,
        uThick: { value: thick },
      },
      vertexShader: [
        "uniform float uThick;",
        "void main() {",
        "  vec3 p = position;",
        "  vec3 n = normal;",
        "  #ifdef USE_INSTANCING",
        "    p = (instanceMatrix * vec4(p, 1.0)).xyz;",
        "    n = mat3(instanceMatrix) * n;",
        "  #endif",
        "  vec4 mv = modelViewMatrix * vec4(p, 1.0);",
        "  mv.xyz += normalize(normalMatrix * n) * uThick;",
        "  gl_Position = projectionMatrix * mv;",
        "}",
      ].join("\n"),
      fragmentShader: [
        "uniform vec3 uInk;",
        "void main() { gl_FragColor = vec4(uInk, 1.0); }",
      ].join("\n"),
      side: THREE.BackSide,
      fog: false,
    });
  }
  var inkThinMat = makeInkMaterial(0.022);
  var inkRootMat = makeInkMaterial(0.034);
  var inkRockMat = makeInkMaterial(0.03);

  // Soft-bodied sky jellies: painted translucent color instead of neon additive.
  var jellyMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  applyFog(jellyMat, "mix");

  var tendrilMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.66,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  applyFog(tendrilMat, "mix");

  // Points shader: soft additive halo sprites driven by live palette uniforms.
  var POINT_VERT = [
    "attribute float aSize;",
    "attribute float aRole;",
    "attribute float aPhase;",
    "uniform float uTime;",
    "uniform float uPixelRatio;",
    "uniform float uSizeScale;",
    "uniform vec3 uAccent;",
    "uniform vec3 uSecondary;",
    "uniform vec3 uOrb;",
    "varying vec3 vColor;",
    "varying float vFade;",
    "void main() {",
    "  vec3 tint = uAccent;",
    "  if (aRole > 0.5) tint = uSecondary;",
    "  if (aRole > 1.5) tint = uOrb;",
    "  if (aRole > 2.5) tint = mix(uAccent, uSecondary, 0.5);",
    "  float pulse = 0.86 + 0.14 * sin(uTime * 1.5 + aPhase);",
    "  vColor = tint * pulse;",
    "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
    "  float dist = max(1.0, -mv.z);",
    "  gl_PointSize = aSize * pulse * uSizeScale * uPixelRatio * (240.0 / dist);",
    "  gl_PointSize = min(gl_PointSize, 64.0 * uPixelRatio);",
    "  vFade = 1.0 - smoothstep(30.0, 96.0, dist);",
    "  gl_Position = projectionMatrix * mv;",
    "}",
  ].join("\n");

  var POINT_FRAG = [
    "uniform sampler2D uMap;",
    "uniform float uOpacity;",
    "varying vec3 vColor;",
    "varying float vFade;",
    "void main() {",
    "  vec4 tex = texture2D(uMap, gl_PointCoord);",
    "  gl_FragColor = vec4(vColor * tex.rgb, tex.a * vFade * uOpacity);",
    "}",
  ].join("\n");

  var pointTime = { value: 0 };
  var pointPixelRatio = { value: dpr };
  var pointAccent = { value: colors.accent };
  var pointSecondary = { value: colors.secondary };
  var pointOrb = { value: colors.orb };
  var pointMap = { value: glowTexture };

  function makePointMaterial(opacity, sizeScale) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uMap: pointMap,
        uTime: pointTime,
        uPixelRatio: pointPixelRatio,
        uAccent: pointAccent,
        uSecondary: pointSecondary,
        uOrb: pointOrb,
        uOpacity: { value: opacity },
        uSizeScale: { value: sizeScale },
      },
      vertexShader: POINT_VERT,
      fragmentShader: POINT_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
  }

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

  /**
   * Geometry merge (position + normal + color + index). Normals are needed for
   * the gouache toon and ink-shell passes; sources without normals fall back to
   * computed face-weighted normals.
   */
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
      if (c) {
        if (c.itemSize === 4) {
          for (var q = 0; q < p.count; q++) {
            col[(vo + q) * 3] = c.getX(q);
            col[(vo + q) * 3 + 1] = c.getY(q);
            col[(vo + q) * 3 + 2] = c.getZ(q);
          }
        } else {
          col.set(c.array, vo * 3);
        }
      } else {
        for (var k = 0; k < p.count * 3; k++) col[vo * 3 + k] = 1;
      }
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

  // ---------- Flora species registry (flora.js) ----------
  // Species metadata, biome weights and low-poly geometry builders live in
  // flora.js. Placement in generateCell() is generic: it only reads the
  // registry metadata, so new plants never require changes here.
  var flora = createFlora(THREE, {
    mergeGeoms: mergeGeoms,
    paintGeometry: paintGeometry,
  });

  // LD-032 hero family: the parasol tree at three scales. Same registry shape,
  // so placement, instancing, region tint and halo anchors come for free.
  var heroes = createHeroes(THREE, {
    mergeGeoms: mergeGeoms,
    paintGeometry: paintGeometry,
  });
  for (var heroBatch in heroes.batches) {
    if (!Object.prototype.hasOwnProperty.call(heroes.batches, heroBatch)) continue;
    if (!flora.batches[heroBatch]) flora.batches[heroBatch] = heroes.batches[heroBatch];
  }
  for (var heroSp = 0; heroSp < heroes.species.length; heroSp++) {
    flora.species.push(heroes.species[heroSp]);
  }

  // ---------- Set piece 1: giant ribbed fan / coral frond ----------
  function buildFanGeometry(bladeCount, height, spread, tipColor, seed) {
    var positions = [];
    var cols = [];
    var indices = [];
    var rows = 5;
    var colsPerBlade = 3;
    var c = new THREE.Color();
    var b, r, col;

    function bladeShape(t) {
      var angle = (t - 0.5) * spread;
      return {
        angle: angle,
        len: height * (0.72 + 0.34 * Math.sin(t * Math.PI)),
        width: 0.22 + 0.12 * Math.sin(t * Math.PI),
        dirX: Math.sin(angle),
        dirY: Math.cos(angle),
        perpX: Math.cos(angle),
        perpY: -Math.sin(angle),
      };
    }

    for (b = 0; b < bladeCount; b++) {
      var t = bladeCount === 1 ? 0.5 : b / (bladeCount - 1);
      var sh = bladeShape(t);
      var bladeBase = positions.length / 3;
      for (r = 0; r < rows; r++) {
        var u = r / (rows - 1);
        var along = sh.len * u;
        var taper = Math.sin(u * Math.PI * 0.9) * (1 - u * 0.25) + 0.06;
        var w = sh.width * taper;
        var bend = Math.sin(u * Math.PI * 0.5) * 0.18 + Math.sin(u * 7.0 + b * 1.7 + seed) * 0.03;
        for (col = 0; col < colsPerBlade; col++) {
          var v = col - 1;
          positions.push(
            sh.dirX * along + sh.perpX * w * v,
            sh.dirY * along + sh.perpY * w * v,
            bend * (1 - Math.abs(v) * 0.35)
          );
          c.copy(EARTH_DARK).lerp(EARTH_MID, u * 0.9).lerp(tipColor, u * u * 0.85);
          if (col === 1) c.lerp(EARTH_LIGHT, 0.25); // light central rib
          if (col !== 1) c.multiplyScalar(0.86);   // darker edges
          c.offsetHSL((b % 3 - 1) * 0.012, 0.015, 0.015 * Math.sin(b * 2.1 + seed));
          cols.push(c.r, c.g, c.b);
        }
      }
      for (r = 0; r < rows - 1; r++) {
        for (col = 0; col < colsPerBlade - 1; col++) {
          var a = bladeBase + r * colsPerBlade + col;
          var d = a + colsPerBlade;
          indices.push(a, a + 1, d, a + 1, d + 1, d);
        }
      }
    }

    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    // Glow anchors along the central rib (used by the halo Points cloud).
    var midT = bladeCount === 1 ? 0.5 : ((bladeCount - 1) / 2) / (bladeCount - 1);
    var mid = bladeShape(midT);
    var anchors = [];
    var us = [0.5, 0.76, 1.0];
    for (var q = 0; q < us.length; q++) {
      var uu = us[q];
      var bendMid = Math.sin(uu * Math.PI * 0.5) * 0.18 + Math.sin(uu * 7.0 + ((bladeCount - 1) / 2) * 1.7 + seed) * 0.03;
      anchors.push(new THREE.Vector3(mid.dirX * mid.len * uu, mid.dirY * mid.len * uu, bendMid));
    }
    return { geo: geo, anchors: anchors };
  }

  // ---------- Set piece 2: mushroom clusters ----------
  var MUSHROOM_SPOTS = [
    { x: 0.0, z: 0.0, h: 1.25, s: 1.0, tilt: 0.05 },
    { x: 0.42, z: 0.18, h: 0.95, s: 0.78, tilt: -0.16 },
    { x: -0.32, z: 0.28, h: 1.05, s: 0.84, tilt: 0.14 },
    { x: 0.12, z: -0.4, h: 0.82, s: 0.7, tilt: -0.08 },
  ];

  function buildMushroomStems() {
    var geos = [];
    var prof = [
      [0.0, 0.0], [0.25, 0.0], [0.2, 0.1], [0.12, 0.32],
      [0.08, 0.62], [0.075, 0.9], [0.105, 1.08], [0.15, 1.16], [0.0, 1.16],
    ];
    for (var i = 0; i < MUSHROOM_SPOTS.length; i++) {
      var s = MUSHROOM_SPOTS[i];
      var hr = s.h / 1.16;
      var vecs = [];
      for (var k = 0; k < prof.length; k++) vecs.push(new THREE.Vector2(prof[k][0] * s.s, prof[k][1] * hr));
      var g = new THREE.LatheGeometry(vecs, 7);
      g.rotateZ(s.tilt);
      g.rotateX(s.tilt * 0.55);
      g.translate(s.x, 0, s.z);
      (function (h, seed) {
        paintGeometry(g, function (x, y, z, c) {
          var t = clamp(y / h, 0, 1);
          c.copy(STEM_DARK).lerp(STEM_LIGHT, 0.35 + t * 0.65);
          c.offsetHSL(0, 0, 0.012 * Math.sin(seed * 2.3));
        });
      })(s.h, i);
      geos.push(g);
    }
    return mergeGeoms(geos);
  }

  function buildMushroomCaps() {
    var geos = [];
    var profile = [
      [0.0, 0.46], [0.16, 0.44], [0.36, 0.36], [0.55, 0.22],
      [0.67, 0.07], [0.7, -0.01], [0.62, -0.06], [0.44, -0.09],
      [0.2, -0.06], [0.0, -0.02],
    ];
    var gillProf = [
      [0.66, 0.0], [0.5, -0.05], [0.28, -0.1], [0.0, -0.12],
    ];
    var spotGeo = new THREE.SphereGeometry(0.085, 5, 4);
    spotGeo.scale(1, 0.3, 1);
    var spotRings = [[0.3, 0.3, 0.6], [1.6, 0.45, 0.85], [3.1, 0.32, 0.7], [4.6, 0.4, 0.75]];
    for (var i = 0; i < MUSHROOM_SPOTS.length; i++) {
      var s = MUSHROOM_SPOTS[i];
      var capY = s.h * 0.98;
      // domed cap
      var vecs = [];
      for (var k = 0; k < profile.length; k++) vecs.push(new THREE.Vector2(profile[k][0], profile[k][1]));
      var capG = new THREE.LatheGeometry(vecs, 9);
      capG.scale(s.s, s.s * 0.92, s.s);
      (function (spot, seed) {
        paintGeometry(capG, function (x, y, z, c) {
          var ry = clamp((y / 0.46) * 0.7 + 0.3, 0, 1);
          c.copy(GLOW_LOW).lerp(GLOW_HIGH, clamp(0.6 + ry * 0.4, 0, 1));
        });
      })(s, i);
      capG.rotateZ(s.tilt);
      capG.rotateX(s.tilt * 0.55);
      capG.translate(s.x, capY, s.z);
      geos.push(capG);
      // gill skirt under the cap
      var gvecs = [];
      for (var gk = 0; gk < gillProf.length; gk++) gvecs.push(new THREE.Vector2(gillProf[gk][0], gillProf[gk][1]));
      var gillG = new THREE.LatheGeometry(gvecs, 9);
      gillG.scale(s.s * 0.97, s.s * 0.92, s.s * 0.97);
      paintGeometry(gillG, function (x, y, z, c) { c.copy(GILL_CREAM); });
      gillG.rotateZ(s.tilt);
      gillG.rotateX(s.tilt * 0.55);
      gillG.translate(s.x, capY - 0.015 * s.s, s.z);
      geos.push(gillG);
      // painted spots on larger caps
      if (s.s > 0.58) {
        for (var si = 0; si < spotRings.length; si++) {
          var ring = spotRings[si];
          var rr = ring[1] * s.s;
          var hy = capY + (0.46 - rr * 0.62) * s.s * 0.92 + 0.012;
          var sp = spotGeo.clone();
          sp.scale(ring[2] * s.s, ring[2] * s.s, ring[2] * s.s);
          sp.translate(s.x + Math.cos(ring[0]) * rr, hy, s.z + Math.sin(ring[0]) * rr);
          paintGeometry(sp, function (x, y, z, c) { c.copy(SPOT_CREAM); });
          geos.push(sp);
        }
      }
    }
    return mergeGeoms(geos);
  }

  var mushroomAnchors = [];
  for (var ma = 0; ma < MUSHROOM_SPOTS.length; ma++) {
    mushroomAnchors.push(new THREE.Vector3(
      MUSHROOM_SPOTS[ma].x,
      MUSHROOM_SPOTS[ma].h * 0.98 + 0.16 * MUSHROOM_SPOTS[ma].s,
      MUSHROOM_SPOTS[ma].z
    ));
  }

  // ---------- Set piece 3: giant ribbed root arches ----------
  function buildArchGeometry() {
    var geos = [];
    var mainPts = [
      new THREE.Vector3(-11.0, 1.0, 0.2),
      new THREE.Vector3(-10.4, 7.6, 0.6),
      new THREE.Vector3(-7.2, 13.4, -0.4),
      new THREE.Vector3(-3.6, 15.6, 0.3),
      new THREE.Vector3(0.0, 16.2, 0.0),
      new THREE.Vector3(3.6, 15.6, -0.3),
      new THREE.Vector3(7.2, 13.4, 0.4),
      new THREE.Vector3(10.4, 7.6, -0.6),
      new THREE.Vector3(11.0, 1.0, -0.2),
    ];
    var mainCurve = new THREE.CatmullRomCurve3(mainPts);
    var mainGeo = new THREE.TubeGeometry(mainCurve, 26, 0.36, 5, false);
    paintGeometry(mainGeo, function (x, y, z, c) {
      var t = clamp(y / 16.5, 0, 1);
      c.copy(ROOT_DARK).lerp(ROOT_LIGHT, t * 0.85).lerp(EARTH_MAUVE, 0.16 + 0.08 * Math.sin(y * 0.9 + z * 2.0));
      c.multiplyScalar(0.88 + 0.12 * Math.sin(y * 2.2 + x * 0.7));
    });
    geos.push(mainGeo);

    var branchDefs = [
      [new THREE.Vector3(-7.2, 13.4, -0.4), new THREE.Vector3(-8.6, 10.8, 0.5), new THREE.Vector3(-8.0, 6.4, 0.2), new THREE.Vector3(-9.6, 2.0, -0.3)],
      [new THREE.Vector3(7.2, 13.4, 0.4), new THREE.Vector3(8.8, 11.0, -0.5), new THREE.Vector3(8.2, 6.8, -0.2), new THREE.Vector3(9.4, 2.4, 0.3)],
    ];
    for (var i = 0; i < branchDefs.length; i++) {
      var curve = new THREE.CatmullRomCurve3(branchDefs[i]);
      var tube = new THREE.TubeGeometry(curve, 14, 0.2, 4, false);
      paintGeometry(tube, function (x, y, z, c) {
        var t = clamp(y / 14.0, 0, 1);
        c.copy(ROOT_DARK).lerp(ROOT_LIGHT, t * 0.7).lerp(EARTH_MAUVE, 0.12);
        c.multiplyScalar(0.9 + 0.1 * Math.sin(y * 2.6 + x));
      });
      geos.push(tube);
    }

    var anchors = [];
    var ts = [0.2, 0.38, 0.55, 0.72, 0.85];
    for (var k = 0; k < ts.length; k++) anchors.push(mainCurve.getPoint(ts[k]));
    return { geo: mergeGeoms(geos), anchors: anchors };
  }

  // ---------- Set piece 4: hanging vines / tendrils ----------
  function buildVineGeometry() {
    var geos = [];
    var tips = [];
    var strands = [
      { x: 0.0, z: 0.0, len: 5.4, sway: 0.45, r: 0.085 },
      { x: 0.38, z: 0.2, len: 4.3, sway: -0.55, r: 0.07 },
      { x: -0.34, z: -0.24, len: 6.2, sway: 0.35, r: 0.075 },
    ];
    for (var i = 0; i < strands.length; i++) {
      var s = strands[i];
      var curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(s.sway * 0.35, -s.len * 0.32, s.z * 0.4),
        new THREE.Vector3(s.sway * 0.95, -s.len * 0.64, s.z * 0.9),
        new THREE.Vector3(s.sway * 0.65, -s.len, s.z * 1.3),
      ]);
      var tube = new THREE.TubeGeometry(curve, 8, s.r, 3, false);
      (function (len) {
        paintGeometry(tube, function (x, y, z, c) {
          var t = clamp((y + len) / len, 0, 1); // 0 tip, 1 top
          c.copy(EARTH_LIGHT).lerp(EARTH_MID, t * 0.8).lerp(EARTH_DARK, t * t * 0.5);
          c.lerp(EARTH_MAUVE, 0.12);
          c.multiplyScalar(0.9 + 0.1 * Math.sin(y * 3 + x));
        });
      })(s.len);
      geos.push(tube);
      tips.push(new THREE.Vector3(s.sway * 0.65, -s.len, s.z * 1.3));
    }
    return { geo: mergeGeoms(geos), anchors: [tips[0], tips[2]] };
  }

  // ---------- Set piece 5: floating jellyfish-like creatures ----------
  function buildJellyBell() {
    var profile = [
      new THREE.Vector2(0.0, 0.62),
      new THREE.Vector2(0.16, 0.58),
      new THREE.Vector2(0.36, 0.38),
      new THREE.Vector2(0.5, 0.1),
      new THREE.Vector2(0.46, -0.06),
      new THREE.Vector2(0.24, -0.16),
    ];
    var geo = new THREE.LatheGeometry(profile, 10);
    paintGeometry(geo, function (x, y, z, c) {
      var t = clamp((y + 0.16) / 0.78, 0, 1);
      var stripes = 0.85 + 0.15 * Math.sin(Math.atan2(z, x) * 7.0);
      c.copy(GLOW_LOW).lerp(GLOW_HIGH, t * 0.92);
      c.multiplyScalar(stripes);
    });
    return geo;
  }

  function buildJellyTendrils() {
    var geos = [];
    var tips = [];
    for (var i = 0; i < 5; i++) {
      var a = (i / 5) * Math.PI * 2 + 0.4;
      var r = 0.28 + 0.08 * Math.sin(i * 2.3);
      var x = Math.cos(a) * r;
      var z = Math.sin(a) * r;
      var len = 1.35 + 0.65 * Math.sin(i * 1.7 + 1.0);
      var curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(x, -0.1, z),
        new THREE.Vector3(x * 1.25, -len * 0.35, z * 1.25),
        new THREE.Vector3(x * 1.1 + 0.08 * Math.sin(i), -len * 0.7, z * 1.1),
        new THREE.Vector3(x * 1.5, -len, z * 1.5),
      ]);
      var tube = new THREE.TubeGeometry(curve, 6, 0.025, 3, false);
      (function (l, seed) {
        paintGeometry(tube, function (px, py, pz, c) {
          var t = clamp((py + l) / (l - 0.1), 0, 1); // 0 tip, 1 top
          c.copy(GLOW_HIGH).lerp(GLOW_LOW, t * 0.9);
          c.multiplyScalar(0.85 + 0.15 * Math.sin(py * 4 + seed));
        });
      })(len, i);
      geos.push(tube);
      tips.push(new THREE.Vector3(x * 1.5, -len, z * 1.5));
    }
    return { geo: mergeGeoms(geos), anchors: [tips[0], tips[2]] };
  }

  // ---------- Ground cover: grass tufts, fern rosettes, mossy boulders ----------
  function buildTuftGeometry() {
    var blades = [];
    var specs = [
      [-0.08, 0, 0.44, 0.26], [0.07, 0.04, 0.58, -0.22],
      [0.0, -0.07, 0.38, -0.05], [0.15, -0.02, 0.3, 0.36],
    ];
    for (var i = 0; i < specs.length; i++) {
      var sp = specs[i];
      var g = new THREE.ConeGeometry(0.062, sp[2], 4);
      g.translate(sp[0], sp[2] * 0.5, sp[1]);
      g.rotateZ(sp[3]);
      (function (h, seed) {
        paintGeometry(g, function (x, y, z, c) {
          var t = clamp(y / h, 0, 1);
          c.copy(EARTH_DARK).lerp(EARTH_MID, t * 0.8).lerp(FERN_TIP, t * t * 0.3);
          c.offsetHSL(0, 0, 0.02 * Math.sin(seed * 3.1));
        });
      })(sp[2], i);
      blades.push(g);
    }
    return mergeGeoms(blades);
  }

  function buildFernGeometry() {
    var positions = [], cols = [], indices = [];
    var c = new THREE.Color();
    var fronds = 6, rows = 6, across = 3;
    for (var f = 0; f < fronds; f++) {
      var a = (f / fronds) * Math.PI * 2 + 0.35;
      var dx = Math.cos(a), dz = Math.sin(a);
      var px = -dz, pz = dx;
      var base = positions.length / 3;
      for (var r = 0; r < rows; r++) {
        var t = r / (rows - 1);
        var rad = 0.86 * t;
        var h = 0.16 + 0.7 * Math.sin(t * Math.PI * 0.9) - 0.28 * t * t;
        var w = 0.25 * Math.sin(Math.PI * Math.min(1, t * 1.12)) + 0.02;
        for (var k = 0; k < across; k++) {
          var v = k - 1;
          positions.push(
            dx * rad + px * w * v,
            h + 0.05 * (1 - Math.abs(v)) * Math.sin(t * Math.PI),
            dz * rad + pz * w * v
          );
          c.copy(EARTH_DARK).lerp(EARTH_MID, 0.25 + t * 0.55).lerp(FERN_TIP, t * t * 0.7);
          if (k === 1) c.lerp(GILL_CREAM, 0.18);
          else c.multiplyScalar(0.84);
          cols.push(c.r, c.g, c.b);
        }
      }
      for (var rr = 0; rr < rows - 1; rr++) {
        for (var cc = 0; cc < across - 1; cc++) {
          var q = base + rr * across + cc;
          var d = q + across;
          indices.push(q, q + 1, d, q + 1, d + 1, d);
        }
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function buildRockGeometry() {
    var g = new THREE.DodecahedronGeometry(0.62, 0);
    var pos = g.getAttribute("position");
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      var j = 1 + 0.13 * Math.sin(x * 5.1 + z * 3.7) + 0.09 * Math.sin(y * 6.3 + x * 2.1);
      pos.setXYZ(i, x * j, y * j * 0.68 + 0.2, z * j);
    }
    paintGeometry(g, function (x, y, z, c) {
      var m = clamp((y - 0.18) / 0.5, 0, 1);
      var rock = clamp((y + 0.25) / 0.8, 0, 1);
      c.copy(ROCK_DARK).lerp(ROCK_LIGHT, rock);
      c.lerp(MOSS_TOP, m * m * 0.85);
    });
    g.computeVertexNormals();
    return g;
  }

  // ---------- Build shared geometries once ----------
  var fanAData = buildFanGeometry(7, 4.4, 1.35, EARTH_OLIVE, 0.0);
  var fanBData = buildFanGeometry(5, 3.4, 1.9, EARTH_MAUVE, 2.7);
  var stemGeo = buildMushroomStems();
  var capGeo = buildMushroomCaps();
  var archData = buildArchGeometry();
  var vineData = buildVineGeometry();
  // Registry augments: wisteria/moss strands hang from the existing vine
  // geometry and shelf fungi grow on the existing rock geometry, so neither
  // costs an extra draw call.
  if (flora.augments.vine.length) {
    vineData.geo = mergeGeoms([vineData.geo].concat(flora.augments.vine));
  }
  var bellGeo = buildJellyBell();
  var jellyTendrilData = buildJellyTendrils();
  var tuftGeo = buildTuftGeometry();
  var fernGeo = buildFernGeometry();
  var rockBaseGeo = buildRockGeometry();
  var rockGeo = flora.augments.rock.length
    ? mergeGeoms([rockBaseGeo].concat(flora.augments.rock))
    : rockBaseGeo;

  var TAU = Math.PI * 2;
  var CELL_SIZE = 32;
  var ACTIVE_RADIUS = 210;   // > eco fog far, so nothing pops inside the haze
  var FAR_LOD = 165;        // cells beyond this stream only halo/spore points
  var activeRadius = ACTIVE_RADIUS * _radiusScale;
  var farLod = FAR_LOD * _radiusScale;

  // LD-017 regional species mix: multipliers per region (moss / crystal /
  // autumn / wetland), blended smoothly by world.regionSpeciesWeight().
  var REGION_W = {
    fan: { moss: 1.1, crystal: 0.5, autumn: 1.35, wetland: 0.9 },
    mushroom: { moss: 1.1, crystal: 0.5, autumn: 0.9, wetland: 1.5 },
    jelly: { moss: 0.8, crystal: 1.1, autumn: 0.7, wetland: 1.4 },
    glow: { moss: 0.9, crystal: 1.0, autumn: 0.8, wetland: 1.5 },
    tuft: { moss: 1.35, crystal: 0.6, autumn: 1.0, wetland: 1.0 },
    fern: { moss: 1.4, crystal: 0.4, autumn: 1.2, wetland: 0.9 },
    rock: { moss: 0.8, crystal: 1.5, autumn: 0.7, wetland: 0.7 },
  };

  function regionMul(z, table) {
    return world.regionSpeciesWeight ? world.regionSpeciesWeight(z, table) : 1;
  }
  var SPAWN_X = canyonCenter(0);
  var SPAWN_Z = 0;

  var jellyAnchors = [
    new THREE.Vector3(0, 0.22, 0),
    jellyTendrilData.anchors[0],
    jellyTendrilData.anchors[1],
  ];

  // ---------- Deterministic cell streaming (no random teleporting) ----------
  // Every 32x32 world cell owns its contents from a seeded hash. Cells are
  // loaded around the ship and evicted when far away; returning to a place
  // recreates the same grove, and reset() restores the opening layout.
  // LD-019 density budget: fewer simultaneous instances, hero props carry the
  // silhouette and small ground cover is thinned out.
  var FAN_A_CAP = 34;
  var FAN_B_CAP = 28;
  var MUSHROOM_CAP = 96;
  var ROOT_CAP = 16;
  var VINE_CAP = 32;
  var TUFT_CAP = 150;
  var FERN_CAP = 64;
  var ROCK_CAP = 96;
  var JELLY_CAP = 20;
  var GLOW_CAP = 460;
  var SPORE_CAP = 140;

  var cells = new Map();
  var activeCells = [];
  var lastCellCx = null;
  var lastCellCz = null;

  // Free-flight world state (updated from the app every frame).
  var ship = { x: canyonCenter(0), y: 5, z: 0, yaw: 0 };

  var fanAProps = [];
  var fanBProps = [];
  var mushroomProps = [];
  var rootProps = [];
  var vineProps = [];
  var jellyProps = [];
  var freeGlows = [];
  var tuftProps = [];
  var fernProps = [];
  var rockProps = [];
  var sporeProps = [];

  // One prop list per flora batch declared by the registry.
  var floraBatchNames = [];
  var floraMeshes = {};
  var floraProps = {};
  (function () {
    for (var b in flora.batches) {
      if (!Object.prototype.hasOwnProperty.call(flora.batches, b)) continue;
      floraBatchNames.push(b);
      floraProps[b] = [];
    }
  })();

  function cellKey(cx, cz) {
    return cx + "," + cz;
  }

  function clearOfSpawn(x, z) {
    var dx = x - SPAWN_X, dz = z - SPAWN_Z;
    return dx * dx + dz * dz > 8 * 8;
  }

  function makeFanDesc(pos, rng, scaleMul, data) {
    return {
      x: pos.x,
      y: terrainHeight(pos.x, pos.z) - 0.3,
      wz: pos.z,
      scale: (1.35 + rng() * 2.05) * scaleMul,
      rotY: rng() * TAU,
      rotZ: (rng() - 0.5) * 0.2,
      phase: rng() * TAU,
      role: rng() < 0.55 ? 0 : 1,
      biome: world.biomeAt(pos.x, pos.z),
      anchors: data.anchors,
    };
  }

  function makeMushroomDesc(pos, rng) {
    return {
      x: pos.x,
      y: terrainHeight(pos.x, pos.z) - 0.25,
      wz: pos.z,
      scale: 1.0 + rng() * 1.35,
      rotY: rng() * TAU,
      phase: rng() * TAU,
      role: rng() < 0.6 ? 0 : 1,
      biome: world.biomeAt(pos.x, pos.z),
      anchors: mushroomAnchors,
    };
  }

  function makeGroundDesc(pos, kind, rng) {
    var scale = kind === 2 ? 0.55 + rng() * 0.8 : (kind === 1 ? 0.62 + rng() * 0.6 : 0.58 + rng() * 0.6);
    return {
      kind: kind,
      x: pos.x,
      wz: pos.z,
      y: terrainHeight(pos.x, pos.z) - (kind === 2 ? 0.2 * scale : 0.02),
      scale: scale,
      rotY: rng() * TAU,
      phase: rng() * TAU,
      biome: world.biomeAt(pos.x, pos.z),
    };
  }

  // Registry-driven flora placement: species metadata decides the rule, the
  // geometry stays in flora.js.
  function floraRule(sp, rng) {
    var rule = sp.rule || {};
    var weights = sp.biomeWeights || {};
    return function (x, z) {
      var biome = world.biomeAt(x, z);
      var weight = weights[biome] === undefined ? 0 : weights[biome];
      var affinity = sp.regionWeights && world.regionSpeciesWeight
        ? world.regionSpeciesWeight(z, sp.regionWeights)
        : 1;
      if (weight <= 0 || rng() > weight * affinity) return false;
      var slope = world.terrainSlope(x, z);
      if (rule.minSlope !== undefined && slope < rule.minSlope) return false;
      if (sp.kind === "waterEdge") {
        var rd = world.riverDistance(x, z);
        if (rd < rule.riverMin || rd > rule.riverMax) return false;
        if (rule.maxSlope !== undefined && slope > rule.maxSlope) return false;
        if (rule.maxHeight !== undefined && terrainHeight(x, z) > rule.maxHeight) return false;
        return true;
      }
      if (!world.canPlaceGround(x, z, {
        riverMargin: rule.riverMargin,
        maxSlope: rule.maxSlope,
        maxHeight: rule.maxHeight,
      })) return false;
      if (rule.valleyOnly && !world.isValleyFloor(x, z)) return false;
      return true;
    };
  }

  function makeFloraDesc(pos, sp, rng) {
    var batch = flora.batches[sp.batch];
    var biome = world.biomeAt(pos.x, pos.z);
    return {
      species: sp.name,
      batch: sp.batch,
      x: pos.x,
      wz: pos.z,
      y: terrainHeight(pos.x, pos.z) - (sp.sink === undefined ? 0.06 : sp.sink),
      scale: sp.scale[0] + rng() * (sp.scale[1] - sp.scale[0]),
      rotY: rng() * TAU,
      rotZ: (rng() - 0.5) * 0.08,
      phase: rng() * TAU,
      biome: biome,
      role: rng() < 0.65 ? 0 : 1,
      glowRoles: sp.glow ? sp.glow.roles : null,
      glowSizes: sp.glow ? sp.glow.sizes : null,
      anchors: batch ? batch.anchors : [],
    };
  }

  function generateCell(cx, cz) {
    var cell = {
      cx: cx,
      cz: cz,
      key: cellKey(cx, cz),
      fanA: [],
      fanB: [],
      mushrooms: [],
      roots: [],
      vines: [],
      jellies: [],
      freeGlows: [],
      tufts: [],
      ferns: [],
      rocks: [],
      spores: [],
      flora: (function () {
        var buckets = {};
        for (var i = 0; i < floraBatchNames.length; i++) buckets[floraBatchNames[i]] = [];
        return buckets;
      })(),
    };
    var placed = [];
    var rng;
    var midZ = (cz + 0.5) * CELL_SIZE;   // region weights vary slowly, cell centre is enough

    function sample(r) {
      return { x: (cx + r()) * CELL_SIZE, z: (cz + r()) * CELL_SIZE };
    }

    function tooClose(x, z, spacing) {
      for (var i = 0; i < placed.length; i++) {
        var o = placed[i];
        var dx = x - o.x, dz = z - o.z;
        var r = spacing + o.r;
        if (dx * dx + dz * dz < r * r) return true;
      }
      return false;
    }

    function tryPlace(r, rule, spacing, attempts) {
      for (var i = 0; i < attempts; i++) {
        var p = sample(r);
        if (!clearOfSpawn(p.x, p.z)) continue;
        if (!rule(p.x, p.z)) continue;
        if (tooClose(p.x, p.z, spacing)) continue;
        placed.push({ x: p.x, z: p.z, r: spacing });
        return p;
      }
      return null;
    }

    function plantRule(riverMargin, maxSlope, maxHeight, minCenterDist) {
      return function (x, z) {
        if (exclude && exclude(x, z)) return false;
        if (!world.canPlaceGround(x, z, {
          riverMargin: riverMargin,
          maxSlope: maxSlope,
          maxHeight: maxHeight,
        })) return false;
        if (world.biomeAt(x, z) === "peak") return false;
        if (minCenterDist && Math.abs(x - canyonCenter(z)) < minCenterDist) return false;
        return true;
      };
    }

    // Giant fans: sheltered glade edges and ridge foots, off the flight lane.
    // Fewer, bigger hero plants (LD-019).
    rng = world.rngFor(cx, cz, 101);
    if (rng() < 0.6 * regionMul(midZ, REGION_W.fan)) {
      var pos = tryPlace(rng, plantRule(2.2, 0.5, 11.0, 3.5), 2.6, 10);
      if (pos) cell.fanA.push(makeFanDesc(pos, rng, 1.0, fanAData));
    }
    rng = world.rngFor(cx, cz, 102);
    if (rng() < 0.45 * regionMul(midZ, REGION_W.fan)) {
      pos = tryPlace(rng, plantRule(2.2, 0.5, 11.0, 3.5), 2.6, 10);
      if (pos) cell.fanB.push(makeFanDesc(pos, rng, 1.12, fanBData));
    }

    // Mushroom clusters grow in small glades near the river.
    rng = world.rngFor(cx, cz, 103);
    for (var mi = 0; mi < 2; mi++) {
      if (rng() < 0.55 * regionMul(midZ, REGION_W.mushroom)) {
        pos = tryPlace(rng, plantRule(1.8, 0.5, 8.5, 2.6), 1.6, 4);
        if (pos) cell.mushrooms.push(makeMushroomDesc(pos, rng));
      }
    }

    // Ribbed root arches span the valley at deterministic z cells; vines hang
    // from the arch itself so nothing floats in mid-air.
    rng = world.rngFor(cx, cz, 104);
    var centerAtMid = canyonCenter(midZ);
    var holdsCenter = centerAtMid >= cx * CELL_SIZE && centerAtMid < (cx + 1) * CELL_SIZE;
    if (holdsCenter && rng() < 0.62) {
      var az = (cz + 0.15 + rng() * 0.7) * CELL_SIZE;
      var ax0 = canyonCenter(az) + (rng() - 0.5) * 1.6;
      if (clearOfSpawn(ax0, az) && Math.abs(az - SPAWN_Z) > 34 && !tooClose(ax0, az, 3.5)) {
        placed.push({ x: ax0, z: az, r: 3.5 });
        var arot = Math.atan((canyonCenter(az + 1) - canyonCenter(az - 1)) * 0.5);
        var ascale = 0.95 + rng() * 0.3;
        var ar = {
          x: ax0,
          y: terrainHeight(ax0, az),
          wz: az,
          scale: ascale,
          rotY: arot,
          phase: rng() * TAU,
          role: rng() < 0.5 ? 0 : 1,
          biome: world.biomeAt(ax0, az),
          anchors: archData.anchors,
        };
        cell.roots.push(ar);
        var vineIdx = [1, 3];
        for (var vi = 0; vi < vineIdx.length; vi++) {
          var anchor = archData.anchors[vineIdx[vi]];
          if (!anchor) continue;
          var vs = 0.75 + rng() * 0.35;
          var lax = anchor.x * ascale, lay = anchor.y * ascale, laz = anchor.z * ascale;
          var cosA = Math.cos(arot), sinA = Math.sin(arot);
          cell.vines.push({
            x: ax0 + cosA * lax + sinA * laz,
            y: ar.y + lay,
            wz: az - sinA * lax + cosA * laz,
            scale: vs,
            rotY: arot + (rng() - 0.5) * 0.3,
            rotZ: (rng() - 0.5) * 0.16,
            phase: rng() * TAU,
            role: rng() < 0.6 ? 0 : 1,
            biome: world.biomeAt(ax0, az),
            anchors: vineData.anchors,
          });
        }
      }
    }

    // Floating sky jellies over the corridor.
    rng = world.rngFor(cx, cz, 105);
    for (var ji = 0; ji < 2; ji++) {
      if (rng() < 0.18 * regionMul(midZ, REGION_W.jelly)) {
        var jp = sample(rng);
        var jdx = Math.abs(jp.x - canyonCenter(jp.z));
        if (jdx <= corridorHalf(jp.z) + 4 && clearOfSpawn(jp.x, jp.z)) {
          var jy = terrainHeight(jp.x, jp.z) + 4.5 + rng() * 6.0;
          cell.jellies.push({
            x: jp.x,
            wz: jp.z,
            baseY: jy,
            y: jy,
            scale: 0.8 + rng() * 0.6,
            phase: rng() * TAU,
            role: rng() < 0.6 ? 0 : 1,
            biome: world.biomeAt(jp.x, jp.z),
            anchors: jellyAnchors,
          });
        }
      }
    }

    // Overhead drifting glow blooms.
    rng = world.rngFor(cx, cz, 106);
    for (var gi = 0; gi < 2; gi++) {
      if (rng() < 0.35 * regionMul(midZ, REGION_W.glow)) {
        var gp = sample(rng);
        var gdx = Math.abs(gp.x - canyonCenter(gp.z));
        if (gdx <= corridorHalf(gp.z) + 6 && clearOfSpawn(gp.x, gp.z)) {
          var gy = terrainHeight(gp.x, gp.z) + 5.0 + rng() * 7.0;
          cell.freeGlows.push({
            x: gp.x,
            wz: gp.z,
            y: gy,
            amp: 0.4 + rng() * 0.8,
            phase: rng() * TAU,
            role: rng() < 0.6 ? 0 : 1,
          });
        }
      }
    }

    // Ground cover: tufts, ferns and rocks, embedded into the actual terrain.
    // Thinner and dimmer than the hero flora (LD-019 size hierarchy).
    rng = world.rngFor(cx, cz, 107);
    for (var ti = 0; ti < 7; ti++) {
      if (rng() < 0.7 * regionMul(midZ, REGION_W.tuft)) {
        pos = tryPlace(rng, plantRule(0.6, 0.9, 14.0, 0), 0.55, 3);
        if (pos) cell.tufts.push(makeGroundDesc(pos, 0, rng));
      }
    }
    rng = world.rngFor(cx, cz, 108);
    for (var fi = 0; fi < 2; fi++) {
      if (rng() < 0.6 * regionMul(midZ, REGION_W.fern)) {
        pos = tryPlace(rng, plantRule(1.3, 0.6, 10.0, 0), 0.95, 3);
        if (pos) cell.ferns.push(makeGroundDesc(pos, 1, rng));
      }
    }
    rng = world.rngFor(cx, cz, 109);
    for (var ri = 0; ri < 3; ri++) {
      if (rng() < 0.55 * regionMul(midZ, REGION_W.rock)) {
        pos = tryPlace(rng, function (x, z) {
          if (exclude && exclude(x, z)) return false;
          if (!world.canPlaceGround(x, z, { riverMargin: 0.6, maxSlope: 1.3, maxHeight: 15.0 })) return false;
          return world.biomeAt(x, z) !== "peak";
        }, 1.0, 3);
        if (pos) cell.rocks.push(makeGroundDesc(pos, 2, rng));
      }
    }

    // Registry-driven flora: reeds on the banks, trees and lanterns in glades,
    // crystal rosettes on dry slopes. Placement reads species metadata only.
    for (var fsi = 0; fsi < flora.species.length; fsi++) {
      var fsp = flora.species[fsi];
      if (!fsp.batch || fsp.kind === "drift" || fsp.kind === "epiphyte" || fsp.kind === "overhead") continue;
      if (!cell.flora[fsp.batch]) continue;
      rng = world.rngFor(cx, cz, fsp.salt);
      for (var fn = 0; fn < (fsp.count || 1); fn++) {
        if (rng() > fsp.chance) continue;
        var fp = tryPlace(rng, floraRule(fsp, rng), fsp.spacing || 0.8, fsp.attempts || 6);
        if (fp) cell.flora[fsp.batch].push(makeFloraDesc(fp, fsp, rng));
      }
    }

    // Pollen / spores drift everywhere around the valley.
    rng = world.rngFor(cx, cz, 110);
    for (var spi = 0; spi < 1; spi++) {
      var sp = sample(rng);
      cell.spores.push({
        x: sp.x,
        wz: sp.z,
        y: terrainHeight(sp.x, sp.z) + 0.8 + rng() * 9.0,
        amp: 0.3 + rng() * 0.8,
        phase: rng() * TAU,
        size: 0.22 + rng() * 0.34,
        role: rng() < 0.7 ? 0 : 1,
      });
    }

    // Drifting seed puffs from the registry reuse the spore point cloud, so
    // they add silhouettes without adding a draw call.
    var puffSp = flora.speciesByName("seedPuff");
    if (puffSp && puffSp.kind === "drift") {
      rng = world.rngFor(cx, cz, puffSp.salt);
      for (var pi = 0; pi < puffSp.count; pi++) {
        if (rng() > puffSp.chance) continue;
        var pp = sample(rng);
        if (!clearOfSpawn(pp.x, pp.z)) continue;
        cell.spores.push({
          x: pp.x,
          wz: pp.z,
          y: terrainHeight(pp.x, pp.z) + puffSp.drift.lift[0] + rng() * (puffSp.drift.lift[1] - puffSp.drift.lift[0]),
          amp: puffSp.drift.amp[0] + rng() * (puffSp.drift.amp[1] - puffSp.drift.amp[0]),
          phase: rng() * TAU,
          size: puffSp.size[0] + rng() * (puffSp.size[1] - puffSp.size[0]),
          role: puffSp.drift.role,
        });
      }
    }

    return cell;
  }

  // ---------- Instanced meshes (capacity-sized; .count is set per rebuild) ----------
  function makeInstanced(geo, mat, count) {
    var mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  }

  var fanAMesh = makeInstanced(fanAData.geo, foliageMat, FAN_A_CAP);
  var fanBMesh = makeInstanced(fanBData.geo, foliageMat, FAN_B_CAP);
  var stemMesh = makeInstanced(stemGeo, foliageMat, MUSHROOM_CAP);
  var capMesh = makeInstanced(capGeo, glowCapMat, MUSHROOM_CAP);
  var rootMesh = makeInstanced(archData.geo, foliageMat, ROOT_CAP);
  var vineMesh = makeInstanced(vineData.geo, foliageMat, VINE_CAP);
  var bellMesh = makeInstanced(bellGeo, jellyMat, JELLY_CAP);
  var tendrilMesh = makeInstanced(jellyTendrilData.geo, tendrilMat, JELLY_CAP);
  var tuftMesh = makeInstanced(tuftGeo, foliageMat, TUFT_CAP);
  var fernMesh = makeInstanced(fernGeo, foliageSwayMat, FERN_CAP);
  var rockMesh = makeInstanced(rockGeo, foliageMat, ROCK_CAP);

  // Ink hull companions (same matrices, written in the update loops).
  var stemInk = makeInstanced(stemGeo, inkThinMat, MUSHROOM_CAP);
  var capInk = makeInstanced(capGeo, inkThinMat, MUSHROOM_CAP);
  var rootInk = makeInstanced(archData.geo, inkRootMat, ROOT_CAP);
  // Base rock geometry for the ink shell: shelf fungi are painted detail, not
  // a silhouette that needs an inked hull.
  var rockInk = makeInstanced(rockBaseGeo, inkRockMat, ROCK_CAP);

  // Registry flora batches (4 added draw calls: reeds, trees, lanterns, rosettes).
  for (var fb = 0; fb < floraBatchNames.length; fb++) {
    var fbName = floraBatchNames[fb];
    var fbBatch = flora.batches[fbName];
    var fbMat = fbBatch.material === "glow"
      ? glowCapMat
      : (fbBatch.sway ? foliageSwayMat : foliageMat);
    floraMeshes[fbName] = makeInstanced(fbBatch.geometry, fbMat, fbBatch.capacity);
    floraMeshes[fbName].name = "flora:" + fbName;
  }

  function initShades(mesh, count, salt) {
    for (var i = 0; i < count; i++) {
      var shade = 0.78 + 0.30 * world.hash01(i, count, salt || 0);
      _c.setRGB(shade, shade, shade);
      mesh.setColorAt(i, _c);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  function initWhite(mesh, count) {
    for (var i = 0; i < count; i++) {
      _c.setRGB(1, 1, 1);
      mesh.setColorAt(i, _c);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  initShades(fanAMesh, FAN_A_CAP, 1);
  initShades(fanBMesh, FAN_B_CAP, 2);
  initShades(stemMesh, MUSHROOM_CAP, 3);
  initShades(rootMesh, ROOT_CAP, 4);
  initShades(vineMesh, VINE_CAP, 5);
  initShades(tuftMesh, TUFT_CAP, 6);
  initShades(fernMesh, FERN_CAP, 7);
  initShades(rockMesh, ROCK_CAP, 8);
  initWhite(capMesh, MUSHROOM_CAP);
  initWhite(bellMesh, JELLY_CAP);
  initWhite(tendrilMesh, JELLY_CAP);
  for (var fis = 0; fis < floraBatchNames.length; fis++) {
    var fisName = floraBatchNames[fis];
    if (flora.batches[fisName].material === "glow") initWhite(floraMeshes[fisName], flora.batches[fisName].capacity);
    else initShades(floraMeshes[fisName], flora.batches[fisName].capacity, 30 + fis);
  }

  // Per-instance hue variation by biome: the same species reads cooler in the
  // river haze, warmer on dry ridges and a little mauve near peaks.
  var BIOME_TINTS = {
    river: new THREE.Color(0.84, 1.0, 0.96),
    glade: new THREE.Color(1.0, 0.99, 0.84),
    ridge: new THREE.Color(1.0, 0.92, 0.82),
    peak: new THREE.Color(0.96, 0.87, 0.93),
  };

  function tintProps(mesh, props, salt) {
    if (!props.length) return;
    for (var i = 0; i < props.length; i++) {
      var p = props[i];
      var tint = BIOME_TINTS[p.biome] || BIOME_TINTS.glade;
      var shade = 0.8 + 0.26 * world.hash01(i, props.length, salt);
      // Region hue (LD-017): same species reads greener in the moss valley,
      // warmer in the autumn grove, cooler in the crystal highlands.
      var rt = world.regionTintAt ? world.regionTintAt(p.wz, _regionTint) : null;
      var rr = rt ? 1 + (rt[0] - 1) * 0.9 : 1;
      var rg = rt ? 1 + (rt[1] - 1) * 0.9 : 1;
      var rb = rt ? 1 + (rt[2] - 1) * 0.9 : 1;
      _c.setRGB(tint.r * shade * rr, tint.g * shade * rg, tint.b * shade * rb);
      _c.offsetHSL((p.phase % 1) * 0.02 - 0.01, 0.015, 0);
      mesh.setColorAt(i, _c);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  // ---------- Halo / glow point cloud (capacity-sized, draw range per rebuild) ----------
  var glowRoles = new Float32Array(GLOW_CAP);
  var glowSizes = new Float32Array(GLOW_CAP);
  var glowPhases = new Float32Array(GLOW_CAP);
  var glowPositions = new Float32Array(GLOW_CAP * 3);
  var glowGeo = new THREE.BufferGeometry();
  var glowPosAttr = new THREE.BufferAttribute(glowPositions, 3);
  glowPosAttr.setUsage(THREE.DynamicDrawUsage);
  var glowSizeAttr = new THREE.BufferAttribute(glowSizes, 1);
  var glowRoleAttr = new THREE.BufferAttribute(glowRoles, 1);
  var glowPhaseAttr = new THREE.BufferAttribute(glowPhases, 1);
  glowGeo.setAttribute("position", glowPosAttr);
  glowGeo.setAttribute("aSize", glowSizeAttr);
  glowGeo.setAttribute("aRole", glowRoleAttr);
  glowGeo.setAttribute("aPhase", glowPhaseAttr);

  var glowMat = makePointMaterial(0.6, 0.82);
  var glowPoints = new THREE.Points(glowGeo, glowMat);
  glowPoints.frustumCulled = false;
  glowPoints.renderOrder = 3;
  group.add(glowPoints);

  // ---------- Drifting pollen / spore motes ----------
  var sporePositions = new Float32Array(SPORE_CAP * 3);
  var sporeSizes = new Float32Array(SPORE_CAP);
  var sporeRoles = new Float32Array(SPORE_CAP);
  var sporePhases = new Float32Array(SPORE_CAP);
  var sporeGeo = new THREE.BufferGeometry();
  var sporePosAttr = new THREE.BufferAttribute(sporePositions, 3);
  sporePosAttr.setUsage(THREE.DynamicDrawUsage);
  var sporeSizeAttr = new THREE.BufferAttribute(sporeSizes, 1);
  var sporeRoleAttr = new THREE.BufferAttribute(sporeRoles, 1);
  var sporePhaseAttr = new THREE.BufferAttribute(sporePhases, 1);
  sporeGeo.setAttribute("position", sporePosAttr);
  sporeGeo.setAttribute("aSize", sporeSizeAttr);
  sporeGeo.setAttribute("aRole", sporeRoleAttr);
  sporeGeo.setAttribute("aPhase", sporePhaseAttr);

  var sporeMat = makePointMaterial(0.28, 0.6);
  var sporePoints = new THREE.Points(sporeGeo, sporeMat);
  sporePoints.frustumCulled = false;
  sporePoints.renderOrder = 2;
  group.add(sporePoints);

  // ---------- Glow slot assignment (deterministic per rebuild) ----------
  var glowCursor = 0;

  function allocGlowSlots(p, roles, sizes) {
    var n = p.anchors.length;
    p.glowStart = glowCursor;
    p.glowCount = 0;
    if (glowCursor >= capLimit(GLOW_CAP)) return;
    // Only the anchors that have a role and a size get a halo point; this is
    // how LD-019 keeps a plant's silhouette while trimming its sparkle.
    var roleN = Array.isArray(roles) ? roles.length : n;
    var sizeN = Array.isArray(sizes) ? sizes.length : n;
    var limit = Math.min(n, roleN, sizeN);
    for (var k = 0; k < limit && glowCursor < GLOW_CAP; k++) {
      var idx = glowCursor++;
      glowRoles[idx] = Array.isArray(roles) ? roles[k] : roles;
      glowSizes[idx] = Array.isArray(sizes) ? sizes[k] : sizes;
      if (glowSizes[idx] === undefined) glowSizes[idx] = 1.4;
      glowPhases[idx] = p.phase + k * 1.37;
      p.glowCount++;
    }
  }

  function rebuildActiveProps() {
    fanAProps = [];
    fanBProps = [];
    mushroomProps = [];
    rootProps = [];
    vineProps = [];
    jellyProps = [];
    freeGlows = [];
    tuftProps = [];
    fernProps = [];
    rockProps = [];
    sporeProps = [];
    for (var fr = 0; fr < floraBatchNames.length; fr++) floraProps[floraBatchNames[fr]] = [];
    glowCursor = 0;

    for (var c = 0; c < activeCells.length; c++) {
      var cell = activeCells[c];
      var i, p;

      // Far cells only contribute halo/spore points: geometry there is fully
      // inside the fog, so skipping it keeps the triangle budget flat.
      if (!cell.far) {
      for (i = 0; i < cell.fanA.length; i++) {
        if (fanAProps.length >= capLimit(FAN_A_CAP)) break;
        p = cell.fanA[i];
        allocGlowSlots(p, p.role, [0.9, 1.4, 1.9]);
        fanAProps.push(p);
      }
      for (i = 0; i < cell.fanB.length; i++) {
        if (fanBProps.length >= capLimit(FAN_B_CAP)) break;
        p = cell.fanB[i];
        allocGlowSlots(p, p.role, [1.1, 1.6, 2.1]);
        fanBProps.push(p);
      }
      for (i = 0; i < cell.mushrooms.length; i++) {
        if (mushroomProps.length >= capLimit(MUSHROOM_CAP)) break;
        p = cell.mushrooms[i];
        allocGlowSlots(p, p.role, [1.0, 1.2, 1.4]);
        mushroomProps.push(p);
      }
      for (i = 0; i < cell.roots.length; i++) {
        if (rootProps.length >= capLimit(ROOT_CAP)) break;
        p = cell.roots[i];
        allocGlowSlots(p, [p.role, 1, p.role, 1], [1.6, 1.9, 2.2, 2.5]);
        rootProps.push(p);
      }
      for (i = 0; i < cell.vines.length; i++) {
        if (vineProps.length >= capLimit(VINE_CAP)) break;
        p = cell.vines[i];
        allocGlowSlots(p, p.role, [1.2, 1.6]);
        vineProps.push(p);
      }
      for (i = 0; i < cell.jellies.length; i++) {
        if (jellyProps.length >= capLimit(JELLY_CAP)) break;
        p = cell.jellies[i];
        allocGlowSlots(p, [1, p.role], [1.8, 0.9]);
        jellyProps.push(p);
      }
      }
      for (i = 0; i < cell.freeGlows.length; i++) {
        p = cell.freeGlows[i];
        if (glowCursor >= capLimit(GLOW_CAP)) break;
        p.glowIndex = glowCursor;
        glowRoles[glowCursor] = p.role;
        glowSizes[glowCursor] = 2.6 + 0.8 * Math.sin(p.phase * 1.7);
        glowPhases[glowCursor] = p.phase;
        glowCursor++;
        freeGlows.push(p);
      }
      if (!cell.far) {
      for (i = 0; i < cell.tufts.length; i++) {
        if (tuftProps.length >= capLimit(TUFT_CAP)) break;
        tuftProps.push(cell.tufts[i]);
      }
      for (i = 0; i < cell.ferns.length; i++) {
        if (fernProps.length >= capLimit(FERN_CAP)) break;
        fernProps.push(cell.ferns[i]);
      }
      for (i = 0; i < cell.rocks.length; i++) {
        if (rockProps.length >= capLimit(ROCK_CAP)) break;
        rockProps.push(cell.rocks[i]);
      }
      for (i = 0; i < cell.spores.length; i++) {
        if (sporeProps.length >= capLimit(SPORE_CAP)) break;
        sporeProps.push(cell.spores[i]);
      }
      for (var fc = 0; fc < floraBatchNames.length; fc++) {
        var fcellName = floraBatchNames[fc];
        var fcellArr = cell.flora[fcellName];
        if (!fcellArr) continue;
        var fcellProps = floraProps[fcellName];
        var fcellCap = flora.batches[fcellName].capacity;
        for (i = 0; i < fcellArr.length; i++) {
          if (fcellProps.length >= capLimit(fcellCap)) break;
          p = fcellArr[i];
          if (p.glowRoles) allocGlowSlots(p, p.glowRoles, p.glowSizes);
          fcellProps.push(p);
        }
      }
      }
    }

    // Biome hue variation per instance (palette-driven glow meshes are tinted
    // every frame instead, in updateGlowColors).
    tintProps(fanAMesh, fanAProps, 11);
    tintProps(fanBMesh, fanBProps, 12);
    tintProps(stemMesh, mushroomProps, 13);
    tintProps(rootMesh, rootProps, 14);
    tintProps(vineMesh, vineProps, 15);
    tintProps(tuftMesh, tuftProps, 16);
    tintProps(fernMesh, fernProps, 17);
    tintProps(rockMesh, rockProps, 18);
    for (var ft = 0; ft < floraBatchNames.length; ft++) {
      var ftName = floraBatchNames[ft];
      if (flora.batches[ftName].material !== "glow") tintProps(floraMeshes[ftName], floraProps[ftName], 40 + ft);
    }

    for (var s = 0; s < sporeProps.length; s++) {
      var sp = sporeProps[s];
      sporeSizes[s] = sp.size;
      sporeRoles[s] = sp.role;
      sporePhases[s] = sp.phase;
    }

    glowGeo.setDrawRange(0, glowCursor);
    glowPosAttr.needsUpdate = true;
    glowSizeAttr.needsUpdate = true;
    glowRoleAttr.needsUpdate = true;
    glowPhaseAttr.needsUpdate = true;

    sporeGeo.setDrawRange(0, sporeProps.length);
    sporeSizeAttr.needsUpdate = true;
    sporeRoleAttr.needsUpdate = true;
    sporePhaseAttr.needsUpdate = true;
  }

  // New cells are generated a few per frame instead of a whole ring at once,
  // so crossing a cell boundary never spikes a frame on mobile. Nothing new is
  // visible until the rebuild anyway: new cells sit on the fogged outer ring.
  var CELL_BUDGET = 4;      // cells generated per frame during streaming
  var pendingCells = [];    // [{ cx, cz, key }] waiting for generation
  var pendingActive = [];   // desired active set, installed when the queue drains
  var streamPending = false;

  function updateCellStream() {
    var scx = Math.floor(ship.x / CELL_SIZE);
    var scz = Math.floor(ship.z / CELL_SIZE);
    if (scx === lastCellCx && scz === lastCellCz && activeCells.length) return;
    lastCellCx = scx;
    lastCellCz = scz;

    var range = Math.ceil(activeRadius / CELL_SIZE) + 1;
    pendingActive = [];
    pendingCells = [];
    var seen = new Set();
    for (var dz = -range; dz <= range; dz++) {
      for (var dx = -range; dx <= range; dx++) {
        var cx = scx + dx;
        var cz = scz + dz;
        var minX = cx * CELL_SIZE;
        var minZ = cz * CELL_SIZE;
        var nx = clamp(ship.x, minX, minX + CELL_SIZE);
        var nz = clamp(ship.z, minZ, minZ + CELL_SIZE);
        var ddx = ship.x - nx, ddz = ship.z - nz;
        var d2 = ddx * ddx + ddz * ddz;
        if (d2 > activeRadius * activeRadius) continue;
        var key = cellKey(cx, cz);
        var cell = cells.get(key);
        if (!cell) pendingCells.push({ cx: cx, cz: cz, key: key });
        pendingActive.push({ key: key, cell: cell || null, far: d2 > farLod * farLod });
        seen.add(key);
      }
    }
    cells.forEach(function (cell, key) {
      if (!seen.has(key)) cells.delete(key);
    });
    streamPending = true;
  }

  function pumpStream() {
    if (!streamPending) return;
    // First fill / reset fills synchronously: the opening view must be complete.
    var budget = activeCells.length ? CELL_BUDGET : Infinity;
    while (budget-- > 0 && pendingCells.length) {
      var q = pendingCells.shift();
      cells.set(q.key, generateCell(q.cx, q.cz));
    }
    if (pendingCells.length) return;
    var nextActive = [];
    for (var i = 0; i < pendingActive.length; i++) {
      var e = pendingActive[i];
      var c = e.cell || cells.get(e.key);
      if (!c) continue;
      c.far = e.far;
      nextActive.push(c);
    }
    nextActive.sort(function (a, b) {
      return a.cz - b.cz || a.cx - b.cx;
    });
    activeCells = nextActive;
    pendingActive = [];
    streamPending = false;
    rebuildActiveProps();
  }

  // ---------- Per-frame update ----------
  var resetPending = false;
  var activity = 0.8;

  function writeGlow(p, matrix) {
    for (var k = 0; k < p.glowCount; k++) {
      _v.copy(p.anchors[k]).applyMatrix4(matrix);
      var o = (p.glowStart + k) * 3;
      glowPositions[o] = _v.x;
      glowPositions[o + 1] = _v.y;
      glowPositions[o + 2] = _v.z;
    }
  }

  function updateFanGroup(mesh, props, time) {
    mesh.count = props.length;
    for (var i = 0; i < props.length; i++) {
      var p = props[i];
      dummy.position.set(p.x, p.y, p.wz);
      dummy.rotation.set(
        Math.sin(time * 0.45 + p.phase) * 0.025,
        p.rotY,
        p.rotZ + Math.sin(time * 0.65 + p.phase) * 0.045
      );
      dummy.scale.set(p.scale, p.scale, p.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      writeGlow(p, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  function updateMushrooms(stem, cap, stemInkM, capInkM, props, time) {
    stem.count = props.length;
    cap.count = props.length;
    stemInkM.count = props.length;
    capInkM.count = props.length;
    for (var i = 0; i < props.length; i++) {
      var p = props[i];
      var s = p.scale * (1 + 0.012 * Math.sin(time * 1.1 + p.phase));
      dummy.position.set(p.x, p.y, p.wz);
      dummy.rotation.set(
        0,
        p.rotY + Math.sin(time * 0.3 + p.phase) * 0.04,
        Math.sin(time * 0.45 + p.phase) * 0.025
      );
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      stem.setMatrixAt(i, dummy.matrix);
      cap.setMatrixAt(i, dummy.matrix);
      stemInkM.setMatrixAt(i, dummy.matrix);
      capInkM.setMatrixAt(i, dummy.matrix);
      writeGlow(p, dummy.matrix);
    }
    stem.instanceMatrix.needsUpdate = true;
    cap.instanceMatrix.needsUpdate = true;
    stemInkM.instanceMatrix.needsUpdate = true;
    capInkM.instanceMatrix.needsUpdate = true;
  }

  function updateRoots(mesh, inkMesh, props, time) {
    mesh.count = props.length;
    inkMesh.count = props.length;
    for (var i = 0; i < props.length; i++) {
      var p = props[i];
      dummy.position.set(p.x, p.y, p.wz);
      dummy.rotation.set(0, p.rotY + Math.sin(time * 0.2 + p.phase) * 0.012, 0);
      dummy.scale.set(p.scale, p.scale, p.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      inkMesh.setMatrixAt(i, dummy.matrix);
      writeGlow(p, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    inkMesh.instanceMatrix.needsUpdate = true;
  }

  function updateVines(mesh, props, time) {
    mesh.count = props.length;
    for (var i = 0; i < props.length; i++) {
      var p = props[i];
      dummy.position.set(p.x, p.y, p.wz);
      dummy.rotation.set(
        Math.sin(time * 0.4 + p.phase) * 0.03,
        p.rotY,
        p.rotZ + Math.sin(time * 0.55 + p.phase) * 0.06
      );
      dummy.scale.set(p.scale, p.scale, p.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      writeGlow(p, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  function updateJellies(bell, tendril, props, time, started, flow) {
    bell.count = props.length;
    tendril.count = props.length;
    for (var i = 0; i < props.length; i++) {
      var p = props[i];
      var bobAmp = started ? 0.55 : 0.35;
      var bob = Math.sin(time * 0.9 + p.phase) * bobAmp;
      var sway = Math.sin(time * 0.5 + p.phase * 1.3) * 0.35;
      var pulse = 1 + Math.sin(time * 1.6 + p.phase) * 0.08;
      var px = p.x + sway;
      var py = p.baseY + bob;
      var pz = p.wz;
      if (started) {
        var ddx = p.x - ship.x;
        var ddy = p.baseY - ship.y;
        var ddz = p.wz - ship.z;
        var d2 = ddx * ddx + ddy * ddy + ddz * ddz;
        var near = d2 < 64 ? 1 - d2 / 64 : 0;
        var push = near * near;
        var hl = Math.sqrt(ddx * ddx + ddz * ddz) || 1;
        px += (ddx / hl) * push * 0.8;
        pz += (ddz / hl) * push * 0.8;
        py += push * 0.55;
      }
      dummy.position.set(px, py, pz);
      dummy.rotation.set(
        Math.sin(time * 0.4 + p.phase) * 0.08 + flow * 0.08,
        0,
        Math.sin(time * 0.55 + p.phase) * 0.1
      );
      dummy.scale.set(p.scale * pulse, p.scale * (1 - (pulse - 1) * 0.5), p.scale * pulse);
      dummy.updateMatrix();
      bell.setMatrixAt(i, dummy.matrix);
      tendril.setMatrixAt(i, dummy.matrix);
      writeGlow(p, dummy.matrix);
    }
    bell.instanceMatrix.needsUpdate = true;
    tendril.instanceMatrix.needsUpdate = true;
  }

  function updateGround(mesh, inkMesh, props, time) {
    mesh.count = props.length;
    if (inkMesh) inkMesh.count = props.length;
    for (var i = 0; i < props.length; i++) {
      var p = props[i];
      var s = p.scale;
      var sway = p.kind === 2 ? 0 : Math.sin(time * 0.8 + p.phase) * 0.045;
      dummy.position.set(p.x, p.y, p.wz);
      dummy.rotation.set(sway * 0.6, p.rotY + Math.sin(time * 0.3 + p.phase) * 0.035, sway);
      if (p.kind === 2) dummy.scale.set(s, s * (0.82 + 0.12 * Math.sin(p.phase * 3.0)), s);
      else dummy.scale.set(s, s * (0.9 + 0.12 * Math.sin(p.phase * 2.0)), s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (inkMesh) inkMesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (inkMesh) inkMesh.instanceMatrix.needsUpdate = true;
  }

  function updateFloraBatch(mesh, props, time) {
    mesh.count = props.length;
    for (var i = 0; i < props.length; i++) {
      var p = props[i];
      var sway = Math.sin(time * 0.5 + p.phase);
      dummy.position.set(p.x, p.y + sway * 0.015, p.wz);
      dummy.rotation.set(
        Math.sin(time * 0.4 + p.phase) * 0.02,
        p.rotY + Math.sin(time * 0.22 + p.phase) * 0.03,
        p.rotZ + sway * 0.03
      );
      dummy.scale.set(p.scale, p.scale, p.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (p.glowRoles) writeGlow(p, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  function updateGlowColors(mesh, props, time) {
    if (!mesh.instanceColor) return;
    var arr = mesh.instanceColor.array;
    for (var i = 0; i < props.length; i++) {
      var p = props[i];
      var col = p.role === 0 ? colors.accent : (p.role === 1 ? colors.secondary : colors.orb);
      var pulse = 0.82 + 0.18 * Math.sin(time * 1.2 + p.phase);
      // Regional hue on glowing flora too (LD-017).
      var rt = world.regionTintAt ? world.regionTintAt(p.wz, _regionTint) : null;
      var rr = rt ? 1 + (rt[0] - 1) * 0.7 : 1;
      var rg = rt ? 1 + (rt[1] - 1) * 0.7 : 1;
      var rb = rt ? 1 + (rt[2] - 1) * 0.7 : 1;
      arr[i * 3] = col.r * pulse * rr;
      arr[i * 3 + 1] = col.g * pulse * rg;
      arr[i * 3 + 2] = col.b * pulse * rb;
    }
    mesh.instanceColor.needsUpdate = true;
  }

  function applyReset() {
    cells.clear();
    activeCells = [];
    lastCellCx = null;
    lastCellCz = null;
    resetPending = false;
    updateCellStream();
  }

  function update(dt, time, shipX, shipY, shipZ, yaw, speed, started) {
    ship.x = shipX;
    ship.y = shipY;
    ship.z = shipZ;
    ship.yaw = yaw;
    if (resetPending) applyReset();
    updateCellStream();
    pumpStream();

    var safeDt = dt > 0.1 ? 0.1 : (dt > 0 ? dt : 0);
    var targetActivity = started ? 1 : 0.72;
    activity += (targetActivity - activity) * (1 - Math.exp(-2.2 * safeDt));
    var flow = clamp(speed / 36, 0, 1);

    // Live palette plumbing. The Color instances are owned by the app and are
    // mutated every frame, so uniform values stay in sync without allocations.
    pointTime.value = time;
    pointAccent.value = colors.accent;
    pointSecondary.value = colors.secondary;
    pointOrb.value = colors.orb;
    // LD-017 particle accent: pollen and halo points take the local region's
    // hue, blended over the live season palette.
    var reg = world.regionTintAt ? world.regionTintAt(ship.z, _regionTint) : null;
    if (reg) {
      _cReg.setRGB(reg[0], reg[1], reg[2]);
      _regAccent.copy(colors.accent).multiply(_cReg);
      _regSecondary.copy(colors.secondary).multiply(_cReg);
      _regOrb.copy(colors.orb).multiply(_cReg);
      pointAccent.value = _regAccent;
      pointSecondary.value = _regSecondary;
      pointOrb.value = _regOrb;
    }
    pointPixelRatio.value = dpr;
    fogColor.value.copy(colors.horizon).lerp(colors.orb, 0.34);

    _c.setRGB(1, 1, 1).lerp(colors.accent, 0.045).lerp(colors.secondary, 0.025);
    foliageMat.uniforms.uTint.value.copy(_c);

    // Palette plumbing for the wind-sway clock as well.
    ecoTime.value = time;

    glowMat.uniforms.uOpacity.value = 0.52 + activity * 0.1;
    glowMat.uniforms.uSizeScale.value = 0.76 + activity * 0.08;
    sporeMat.uniforms.uOpacity.value = 0.2 + activity * 0.12;
    sporeMat.uniforms.uSizeScale.value = 0.6 + activity * 0.15;

    updateFanGroup(fanAMesh, fanAProps, time);
    updateFanGroup(fanBMesh, fanBProps, time);
    updateMushrooms(stemMesh, capMesh, stemInk, capInk, mushroomProps, time);
    updateRoots(rootMesh, rootInk, rootProps, time);
    updateVines(vineMesh, vineProps, time);
    updateJellies(bellMesh, tendrilMesh, jellyProps, time, started, flow);
    updateGround(tuftMesh, null, tuftProps, time);
    updateGround(fernMesh, null, fernProps, time);
    updateGround(rockMesh, rockInk, rockProps, time);
    for (var fu = 0; fu < floraBatchNames.length; fu++) {
      var fuName = floraBatchNames[fu];
      updateFloraBatch(floraMeshes[fuName], floraProps[fuName], time);
      if (flora.batches[fuName].material === "glow") updateGlowColors(floraMeshes[fuName], floraProps[fuName], time);
    }

    // Overhead drifting spore blooms (free halo points).
    for (var i = 0; i < freeGlows.length; i++) {
      var f = freeGlows[i];
      var fx = f.x + Math.sin(time * 0.25 + f.phase) * f.amp;
      var fy = f.y + Math.sin(time * 0.5 + f.phase * 1.3) * f.amp * 0.6;
      var fo = f.glowIndex * 3;
      glowPositions[fo] = fx;
      glowPositions[fo + 1] = fy;
      glowPositions[fo + 2] = f.wz;
    }

    // Pollen / spore motes.
    for (var s = 0; s < sporeProps.length; s++) {
      var sp = sporeProps[s];
      var sx = sp.x + Math.sin(time * 0.35 + sp.phase) * sp.amp;
      var sy = sp.y + Math.sin(time * 0.5 + sp.phase * 1.7) * sp.amp * 0.6;
      sporePositions[s * 3] = sx;
      sporePositions[s * 3 + 1] = sy;
      sporePositions[s * 3 + 2] = sp.wz;
    }

    glowPosAttr.needsUpdate = true;
    sporePosAttr.needsUpdate = true;

    updateGlowColors(capMesh, mushroomProps, time);
    updateGlowColors(bellMesh, jellyProps, time);
    updateGlowColors(tendrilMesh, jellyProps, time);
  }

  function reset() {
    resetPending = true;
  }

  function stats() {
    var out = {
      cells: activeCells.length,
      fanA: fanAProps.length,
      fanB: fanBProps.length,
      mushrooms: mushroomProps.length,
      roots: rootProps.length,
      vines: vineProps.length,
      jellies: jellyProps.length,
      tufts: tuftProps.length,
      ferns: fernProps.length,
      rocks: rockProps.length,
      freeGlows: freeGlows.length,
      spores: sporeProps.length,
      glows: glowCursor,
      flora: {},
    };
    for (var i = 0; i < floraBatchNames.length; i++) {
      out.flora[floraBatchNames[i]] = floraProps[floraBatchNames[i]].length;
    }
    return out;
  }

  // Keep particle point sizes in step with the renderer's adaptive pixel ratio.
  function setPixelRatio(r) {
    if (typeof r === "number" && r > 0) dpr = Math.min(r, 2);
  }

  // Mobile quality tier (LD-033): shrink the stream ring, the instance caps
  // and/or the fog distance at runtime. Idempotent; the buffers keep their
  // original capacity so raising a cap back to the baseline is safe.
  function setQuality(opts) {
    var q = opts || {};
    var streamChanged = false;
    var capsChanged = false;
    if (typeof q.radiusScale === "number") {
      var r = clamp(q.radiusScale, 0.25, 1);
      var nextRadius = ACTIVE_RADIUS * r;
      var nextFar = FAR_LOD * r;
      if (nextRadius !== activeRadius || nextFar !== farLod) {
        activeRadius = nextRadius;
        farLod = nextFar;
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
      // Force the next update to re-stream with the new radius.
      lastCellCx = null;
      lastCellCz = null;
    }
    if (capsChanged && activeCells.length) rebuildActiveProps();
  }

  // Key light in view space so shading stays fixed to the world in turns.
  function setSunView(v) {
    gouacheSun.value.copy(v).normalize();
  }

  // Initialise cells, instance matrices and point positions before the first render.
  update(0, 0, canyonCenter(0), 5.0, 0, 0, 12, false);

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
