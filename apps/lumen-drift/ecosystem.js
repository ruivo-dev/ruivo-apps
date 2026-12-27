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
import { createPaintedCards } from "./painted-cards.js";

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

  // Painted botanical alpha-card atlas (one 1024x1024 canvas, painted at boot).
  // Shared by every foliage material and both flora registries below.
  var cards = createPaintedCards(THREE);
  var blankUV = cards.blankUV();
  var TAU = Math.PI * 2;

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
  var STEM_DARK = new THREE.Color(0xc9a886);
  var STEM_LIGHT = new THREE.Color(0xfaf0d8);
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
  // Gouache ecosystem shading (judge overhaul):
  //  - four quantized value planes (deep teal-umber shadow -> local -> light -> cream),
  //  - warm sunlit rim on the upper silhouette, thin warm ink contour at grazing angles,
  //  - painted alpha cards from the shared atlas (alpha-tested, up-biased lighting),
  //  - one shared sun direction (setSunView), live palette tint, distance fog,
  //  - a cool night/storm ambient tint derived from the live palette.
  var gouacheSun = { value: new THREE.Vector3(-0.38, 0.82, 0.42).normalize() };
  var gouacheShade = { value: new THREE.Vector3(0.46, 0.56, 0.58) };
  var gouacheInk = { value: new THREE.Color(0x2a211c) };
  var gouacheRim = { value: new THREE.Color(0xffe7b8) };
  var gouacheAmbient = { value: new THREE.Vector3(1, 1, 1) };

  var ECO_VERT = [
    "attribute vec3 color;",
    "attribute float aCard;",
    "uniform vec3 uTint;",
    "uniform float uFogNear;",
    "uniform float uFogFar;",
    "uniform float uTime;",
    "uniform float uSway;",
    "varying vec3 vCol;",
    "varying vec3 vN;",
    "varying vec3 vView;",
    "varying float vFog;",
    "varying float vCard;",
    "varying vec2 vCardUv;",
    "void main() {",
    "  vec3 p = position;",
    "  vec3 n = normal;",
    "  #ifdef USE_INSTANCING",
    "    p = (instanceMatrix * vec4(p, 1.0)).xyz;",
    "    n = mat3(instanceMatrix) * n;",
    "  #endif",
    "  // Three-phase wind sway: taller vertices move more, phased by world",
    "  // position, with a slow gust envelope so neighbouring plants breathe together.",
    "  float swayH = max(position.y, 0.0);",
    "  float gust = 0.62 + 0.38 * sin(uTime * 0.37 + p.x * 0.045 - p.z * 0.03);",
    "  float swayPh = uTime * 1.6 + p.x * 0.37 + p.z * 0.23;",
    "  p.x += sin(swayPh) * uSway * gust * swayH * swayH;",
    "  p.z += cos(swayPh * 0.83 + 1.7) * uSway * 0.55 * gust * swayH * swayH;",
    "  p.x += sin(uTime * 2.9 + p.y * 1.3 + p.z * 0.6) * uSway * 0.12 * swayH;",
    "  vec3 col = color * uTint;",
    "  #ifdef USE_INSTANCING_COLOR",
    "    col *= instanceColor;",
    "  #endif",
    "  vec4 mv = modelViewMatrix * vec4(p, 1.0);",
    "  vec3 nv = normalize(normalMatrix * n);",
    "  // Painted cards are lit as up-facing painted planes (mostly sun/up light",
    "  // plus a little of their own orientation) so quads never read as flat cutouts.",
    "  if (aCard > 0.5) {",
    "    vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);",
    "    nv = normalize(mix(nv, upV, 0.74));",
    "  }",
    "  vN = nv;",
    "  vView = mv.xyz;",
    "  vCol = col;",
    "  vCard = aCard;",
    "  vCardUv = uv;",
    "  vFog = smoothstep(uFogNear, uFogFar, -mv.z);",
    "  gl_Position = projectionMatrix * mv;",
    "}",
  ].join("\n");

  var ECO_FRAG = [
    "uniform sampler2D uMap;",
    "uniform vec3 uSun;",
    "uniform vec3 uShade;",
    "uniform vec3 uInk;",
    "uniform vec3 uRim;",
    "uniform vec3 uAmbient;",
    "uniform vec3 uFogColor;",
    "uniform float uRimInk;",
    "uniform float uGlow;",
    "varying vec3 vCol;",
    "varying vec3 vN;",
    "varying vec3 vView;",
    "varying float vFog;",
    "varying float vCard;",
    "varying vec2 vCardUv;",
    "void main() {",
    "  // Only alpha-card geometry samples the botanical atlas. Solid gouache",
    "  // meshes (roots, trunks, rocks, ribs) use their full painted vertex colour;",
    "  // sampling the atlas on them produced dotted, semi-discarded arches.",
    "  vec4 tex = vec4(1.0);",
    "  if (vCard > 0.5) {",
    "    tex = texture2D(uMap, vCardUv);",
    "    if (tex.a < 0.42) discard;",
    "  }",
    "  vec3 base = vCol * tex.rgb * 1.14;",
    "  vec3 n = normalize(vN);",
    "  if (!gl_FrontFacing && vCard < 0.5) n = -n;",
    "  vec3 sun = normalize(uSun);",
    "  float ndl = dot(n, sun);",
    "  float b = ndl * 0.5 + 0.5;",
    "  // Four soft-edged gouache planes: deep shadow, local colour, light, cream.",
    "  float t1 = smoothstep(0.30, 0.39, b);",
    "  float t2 = smoothstep(0.50, 0.59, b);",
    "  float t3 = smoothstep(0.72, 0.80, b);",
    "  vec3 deep = base * uShade * vec3(0.92, 0.98, 1.0);",
    "  vec3 mid = base * 0.9;",
    "  vec3 light = base * 1.12 + vec3(0.03, 0.024, 0.012);",
    "  vec3 bright = base * 1.24 + vec3(0.075, 0.062, 0.03);",
    "  vec3 col = mix(deep, mid, t1);",
    "  col = mix(col, light, t2);",
    "  col = mix(col, bright, t3);",
    "  // Warm sunlit rim on the upper silhouette.",
    "  float face = clamp(abs(dot(n, normalize(-vView))), 0.0, 1.0);",
    "  float rim = pow(1.0 - face, 2.3);",
    "  col = mix(col, uRim, rim * 0.34 * smoothstep(-0.25, 0.55, ndl + 0.2));",
    "  // Thin warm ink contour at grazing angles (hero silhouettes).",
    "  col = mix(col, uInk, smoothstep(0.52, 0.94, rim) * uRimInk);",
    "  // Small biological glow accents glow a little in shade.",
    "  col += base * uGlow * 0.2;",
    "  // Night / storm ambient (live palette driven).",
    "  col *= uAmbient;",
    "  // Faint paper grain keeps large painted petals from looking vector-clean.",
    "  float grain = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);",
    "  col *= 0.972 + grain * 0.056;",
    "  col = mix(col, uFogColor, vFog);",
    "  gl_FragColor = vec4(col, 1.0);",
    "}",
  ].join("\n");

  // Solid gouache variant for geometry-led props (root arches, rocks, stems):
  // never samples the alpha-card atlas and never discards.
  var ECO_FRAG_SOLID = ECO_FRAG.replace("if (vCard > 0.5) {", "if (false) {");

  // Shared clock for vertex wind sway (updated from update()).
  var ecoTime = { value: 0 };

  function makeGouacheMaterial(opts) {
    var o = opts || {};
    return new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: cards.texture },
        uSun: gouacheSun,
        uShade: gouacheShade,
        uInk: gouacheInk,
        uRim: gouacheRim,
        uAmbient: gouacheAmbient,
        uTint: { value: new THREE.Color(o.tint || 0xffffff) },
        uFogNear: fogNear,
        uFogFar: fogFar,
        uFogColor: fogColor,
        uRimInk: { value: o.rimInk === undefined ? 0.34 : o.rimInk },
        uGlow: { value: o.glow || 0 },
        uTime: ecoTime,
        uSway: { value: o.sway || 0 },
      },
      vertexShader: ECO_VERT,
      fragmentShader: o.solid ? ECO_FRAG_SOLID : ECO_FRAG,
      side: THREE.DoubleSide,
      fog: false,
    });
  }

  var foliageMat = makeGouacheMaterial({ rimInk: 0.42 });
  var foliageSolidMat = makeGouacheMaterial({ rimInk: 0.42, solid: true });

  // Same gouache, with wind sway in the vertex shader (reeds, canopies).
  var foliageSwayMat = makeGouacheMaterial({ rimInk: 0.42, sway: 0.028 });

  // Caps are matte gouache solid paint; halos come from the glow point cloud.
  var glowCapMat = makeGouacheMaterial({ rimInk: 0.34 });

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
    "  gl_PointSize = aSize * pulse * uSizeScale * uPixelRatio * (220.0 / dist);",
    "  gl_PointSize = min(gl_PointSize, 26.0 * uPixelRatio);",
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
    var uv = new Float32Array(totalVerts * 2);
    var card = new Float32Array(totalVerts);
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
      // Painted alpha cards carry atlas UVs and an aCard flag; solid geometry
      // samples the opaque white atlas cell so it stays untouched.
      var guv = g.getAttribute("uv");
      if (guv) {
        for (var u = 0; u < p.count; u++) {
          uv[(vo + u) * 2] = guv.getX(u);
          uv[(vo + u) * 2 + 1] = guv.getY(u);
          card[vo + u] = 1;
        }
      } else {
        for (var v = 0; v < p.count; v++) {
          uv[(vo + v) * 2] = blankUV[0];
          uv[(vo + v) * 2 + 1] = blankUV[1];
        }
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
    out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    out.setAttribute("aCard", new THREE.BufferAttribute(card, 1));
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
    cards: cards,
  });

  // LD-032 hero family: the parasol tree at three scales. Same registry shape,
  // so placement, instancing, region tint and halo anchors come for free.
  var heroes = createHeroes(THREE, {
    mergeGeoms: mergeGeoms,
    paintGeometry: paintGeometry,
    cards: cards,
  });
  for (var heroBatch in heroes.batches) {
    if (!Object.prototype.hasOwnProperty.call(heroes.batches, heroBatch)) continue;
    if (!flora.batches[heroBatch]) flora.batches[heroBatch] = heroes.batches[heroBatch];
  }
  for (var heroSp = 0; heroSp < heroes.species.length; heroSp++) {
    flora.species.push(heroes.species[heroSp]);
  }

  // ---------- Tapered swept tube helper (trunks, ribs, tendrils, stems) ----------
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

  function ecoTimeUnused() {}

  // ---------- Set piece 1: giant ribbed fan / coral-frond tree ----------
  // A curved stalk carrying a fan of hand-painted ribbed frond cards, backed
  // by three sculpted 3D rib ridges that catch the sun. Replaces the old
  // banana-tube blades.
  function buildFanGeometry(bladeCount, height, spread, tipColor, seed) {
    var geos = [];
    var H = height;
    var ox = 0.16 * Math.sin(seed + 1.0);
    var crownY = H * 0.3;

    // Leaning stalk with a flared, rooted foot.
    var stalk = sweepGeo([
      new THREE.Vector3(0, -0.9, 0),
      new THREE.Vector3(0.2 * Math.cos(seed), H * 0.1, 0.12 * Math.sin(seed)),
      new THREE.Vector3(-0.14 * Math.cos(seed + 1), H * 0.2, 0.08),
      new THREE.Vector3(ox, crownY, 0.04),
    ], 5, 6, function (t) {
      return 0.14 * H * 0.12 * (1 - t) * (1 - t) + 0.26 * (1 - t * 0.55);
    });
    paintGeometry(stalk, function (x, y, z, c) {
      var t = clamp(y / crownY, 0, 1);
      c.copy(ROOT_DARK).lerp(ROOT_LIGHT, 0.15 + t * 0.75).lerp(EARTH_DARK, (1 - t) * 0.3);
      c.multiplyScalar(0.86 + 0.14 * Math.sin(y * 2.6 + Math.atan2(z, x) * 4.0));
    });
    geos.push(stalk);

    // Two root knees gripping the slope.
    for (var k = 0; k < 2; k++) {
      var ka = k * 2.9 + seed * 0.7 + 0.5;
      var rr = H * 0.22;
      var knee = sweepGeo([
        new THREE.Vector3(Math.cos(ka) * 0.12, H * 0.06, Math.sin(ka) * 0.12),
        new THREE.Vector3(Math.cos(ka) * rr * 0.6, 0.16, Math.sin(ka) * rr * 0.6),
        new THREE.Vector3(Math.cos(ka + 0.3) * rr, -0.5, Math.sin(ka + 0.3) * rr),
      ], 4, 4, function (t) { return 0.2 * (1 - t) + 0.045; });
      paintGeometry(knee, function (x, y, z, c) { c.copy(ROOT_DARK).lerp(ROOT_LIGHT, 0.35); });
      geos.push(knee);
    }

    // Front fan of painted ribbed fronds: the main silhouette.
    var names = ["fanFrond", "frondPale", "fanFrond", "frond", "fanFrond", "frondPale", "frond"];
    var mid = 0;
    for (var i = 0; i < bladeCount; i++) {
      var t = bladeCount === 1 ? 0.5 : i / (bladeCount - 1);
      var ang = (t - 0.5) * spread * 1.95;
      var len = H * (0.74 + 0.3 * Math.sin(t * Math.PI));
      var w = H * (0.78 + 0.18 * Math.sin(t * Math.PI)) * 0.86;
      if (Math.abs(t - 0.5) < 0.13) mid = i;
      cards.add(geos, {
        name: names[(i + Math.round(seed)) % names.length],
        x: ox, y: crownY - H * 0.05, z: 0.04,
        w: w, h: len,
        yaw: ang, lean: 0.1 + 0.06 * Math.cos(t * 3.1 + seed), bend: 0.34 + 0.1 * Math.abs(t - 0.5),
        rows: 4, twist: (t - 0.5) * 0.3,
        shadeBase: 0.58, shadeTip: 1.0,
      });
    }
    // Back fan (flipped, slightly shorter, darker) gives the plant volume from
    // behind and a layered double-fan silhouette from the side.
    var backN = Math.max(3, bladeCount - 3);
    for (var b = 0; b < backN; b++) {
      var tb = backN === 1 ? 0.5 : b / (backN - 1);
      var bang = (tb - 0.5) * spread * 1.7;
      var blen = H * (0.62 + 0.26 * Math.sin(tb * Math.PI));
      cards.add(geos, {
        name: names[(b + 3 + Math.round(seed)) % names.length],
        x: ox, y: crownY - H * 0.06, z: -0.04,
        w: H * 0.66, h: blen,
        yaw: bang + Math.PI, lean: 0.12, bend: 0.32,
        rows: 3, twist: (tb - 0.5) * 0.25, flip: true,
        shadeBase: 0.48, shadeTip: 0.88,
      });
    }

    // Sculpted 3D rib ridges: three curved amber ribs fanning out in front of
    // the cards so the fan catches a highlight and reads at close range.
    var ribDefs = [-0.46, 0.0, 0.46];
    for (var r = 0; r < ribDefs.length; r++) {
      var ra = ribDefs[r] * spread * 1.8;
      var rlen = H * (0.78 + 0.16 * (r === 1 ? 1 : 0));
      var px = Math.sin(ra) * rlen;
      var py = Math.cos(ra) * rlen;
      var rib = sweepGeo([
        new THREE.Vector3(ox, crownY, 0.22),
        new THREE.Vector3(ox + px * 0.38, crownY + py * 0.42, 0.55 + 0.12 * Math.sin(r)),
        new THREE.Vector3(ox + px * 0.74, crownY + py * 0.8, 0.86 + 0.1 * Math.cos(r)),
        new THREE.Vector3(ox + px * 0.96, crownY + py * 1.02, 0.96),
      ], 4, 4, function (t) { return H * 0.05 * (1 - t) + 0.03; });
      paintGeometry(rib, function (x, y, z, c) {
        var tt = clamp((y - crownY) / (rlen + 0.1), 0, 1);
        c.copy(EARTH_DARK).lerp(EARTH_OLIVE, 0.3 + tt * 0.5).lerp(tipColor, tt * tt * 0.55);
      });
      geos.push(rib);
    }

    // Rosette card at the foot.
    cards.add(geos, {
      name: "rosette", x: 0, y: -0.06, z: 0, w: H * 0.72, h: H * 0.38,
      yaw: seed + 0.4, lean: 0.04, bend: 0.08, rows: 2, shadeBase: 0.55, shadeTip: 0.92,
    });

    // Glow anchors along the central rib (used by the halo Points cloud).
    var anchors = [];
    var us = [0.45, 0.64, 0.82, 0.98];
    for (var q = 0; q < us.length; q++) {
      anchors.push(new THREE.Vector3(
        ox + Math.sin((mid / Math.max(1, bladeCount - 1) - 0.5) * spread * 1.95) * H * 0.8 * us[q],
        crownY + Math.cos(0.0) * H * 0.8 * us[q],
        0.6
      ));
    }
    return { geo: mergeGeoms(geos), anchors: anchors };
  }

  // ---------- Set piece 2: mushroom clusters ----------
  var MUSHROOM_SPOTS = [
    { x: 0.0, z: 0.0, h: 1.18, s: 1.0, tilt: 0.06 },
    { x: 0.42, z: 0.16, h: 0.88, s: 0.78, tilt: -0.18 },
    { x: -0.34, z: 0.24, h: 0.72, s: 0.66, tilt: 0.16 },
    { x: 0.08, z: -0.36, h: 0.56, s: 0.54, tilt: -0.1 },
  ];

  function buildMushroomStems() {
    var geos = [];
    for (var i = 0; i < MUSHROOM_SPOTS.length; i++) {
      var s = MUSHROOM_SPOTS[i];
      var bx = s.x;
      var bz = s.z;
      var tx = -s.tilt * s.h * 0.9;
      var tz = s.tilt * s.h * 0.4;
      var g = sweepGeo([
        new THREE.Vector3(bx, -0.12, bz),
        new THREE.Vector3(bx + tx * 0.3, s.h * 0.36, bz + tz * 0.3),
        new THREE.Vector3(bx + tx * 0.8, s.h * 0.7, bz + tz * 0.8),
        new THREE.Vector3(bx + tx, s.h * 0.94, bz + tz),
      ], 5, 5, function (t) { return s.s * (0.15 * Math.pow(1 - t, 2.4) + 0.062 * (1 - t) + 0.05); });
      (function (h, seed) {
        paintGeometry(g, function (x, y, z, c) {
          var t = clamp(y / h, 0, 1);
          c.copy(STEM_DARK).lerp(STEM_LIGHT, 0.25 + t * 0.72);
          c.offsetHSL(0, 0, 0.015 * Math.sin(seed * 2.3 + t * 6.0));
        });
      })(s.h, i);
      geos.push(g);
    }
    return mergeGeoms(geos);
  }

  function buildMushroomCaps() {
    var geos = [];
    // Domed cap with a thick rolled rim and a painted gill underside.
    var profile = [
      [0.0, 0.46], [0.2, 0.45], [0.42, 0.38], [0.6, 0.25],
      [0.72, 0.1], [0.775, -0.03], [0.75, -0.13], [0.58, -0.11],
      [0.32, -0.06], [0.0, 0.0],
    ];
    var spotGeo = new THREE.SphereGeometry(0.075, 5, 3);
    spotGeo.scale(1, 0.32, 1);
    var capCream = new THREE.Color(0xf4e2b8);
    var capTan = new THREE.Color(0xd3a672);
    var capDeep = new THREE.Color(0x94694a);
    var capRim = new THREE.Color(0xfff2d4);
    var gill = new THREE.Color(0x8a6a4c);
    for (var i = 0; i < MUSHROOM_SPOTS.length; i++) {
      var s = MUSHROOM_SPOTS[i];
      var capY = s.h * 0.96;
      var vecs = [];
      for (var k = 0; k < profile.length; k++) vecs.push(new THREE.Vector2(profile[k][0], profile[k][1]));
      var capG = new THREE.LatheGeometry(vecs, 8);
      capG.scale(s.s, s.s * 0.92, s.s);
      (function (seed) {
        paintGeometry(capG, function (x, y, z, c) {
          var ang = Math.atan2(z, x);
          var rad = Math.sqrt(x * x + z * z);
          if (y < 0.015) {
            // Painted gills: dark warm stripes under the cap.
            c.copy(capDeep).lerp(gill, 0.5 + 0.5 * Math.sin(ang * 8.0 + seed));
            c.lerp(capRim, clamp((rad - 0.5) * 1.4, 0, 1) * 0.35);
          } else {
            var ry = clamp(y / 0.46, 0, 1);
            c.copy(capDeep).lerp(capTan, smoothstep(0.25, 0.9, ry) * 0.85 + 0.1);
            c.lerp(capCream, smoothstep(0.55, 1.0, ry) * 0.6);
            // warm sunlit lobes around the crown
            c.lerp(capRim, Math.pow(clamp(rad / 0.78, 0, 1), 3) * 0.45);
            c.multiplyScalar(0.9 + 0.1 * Math.cos(ang * 4.0 + seed * 1.7));
          }
          c.offsetHSL(0, 0.015 * Math.sin(seed * 2.1), 0.02 * Math.sin(seed * 1.3 + ang * 2.0));
        });
      })(i);
      capG.rotateZ(s.tilt);
      capG.rotateX(s.tilt * 0.55);
      capG.translate(s.x + (-s.tilt * s.h * 0.9), capY, s.z + (s.tilt * s.h * 0.4));
      geos.push(capG);
      // Painted cream warts on the two largest caps.
      if (s.s > 0.7) {
        var spots = [[0.3, 0.34, 0.7], [1.7, 0.42, 0.9], [3.4, 0.3, 0.65]];
        for (var si = 0; si < spots.length; si++) {
          var ring = spots[si];
          var rr = ring[1] * s.s;
          var sp = spotGeo.clone();
          sp.scale(s.s, s.s, s.s);
          sp.translate(s.x + Math.cos(ring[0]) * rr, capY + (0.46 - rr * 0.55) * s.s * 0.92 + 0.01, s.z + Math.sin(ring[0]) * rr);
          paintGeometry(sp, function (x, y, z, c) { c.copy(capRim); });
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
      MUSHROOM_SPOTS[ma].h * 0.96 + 0.2 * MUSHROOM_SPOTS[ma].s,
      MUSHROOM_SPOTS[ma].z
    ));
  }

  // ---------- Set piece 3: high twin-rib root gate ----------
  // Two great ribbed roots spring from the canyon shoulders and meet high
  // above the flight lane (apex ~26u), so the gate frames the sky and the
  // river without ever crossing the camera lane. A slimmer inner rib follows
  // each main rib for a ribcage/root-frame read.
  var ARCH_SHOULDER = 15.5;
  function buildArchGeometry() {
    var geos = [];
    var half = 15.2;
    var mainPts = [
      new THREE.Vector3(-half, -2.6, 0.5),
      new THREE.Vector3(-half + 0.4, 3.6, 0.6),
      new THREE.Vector3(-13.2, 11.4, 0.1),
      new THREE.Vector3(-9.2, 18.2, -0.4),
      new THREE.Vector3(-4.6, 23.4, 0.3),
      new THREE.Vector3(0.0, 26.0, 0.0),
      new THREE.Vector3(4.6, 23.4, -0.3),
      new THREE.Vector3(9.2, 18.2, 0.4),
      new THREE.Vector3(13.2, 11.4, -0.1),
      new THREE.Vector3(half - 0.4, 3.6, -0.6),
      new THREE.Vector3(half, -2.6, -0.5),
    ];
    var main = sweepGeo(mainPts, 18, 6, function (t) {
      // Thick buttressed feet, slim waist, knotted apex.
      var mid = Math.sin(t * Math.PI);
      return 0.52 * (1 - mid * 0.58) + 0.22 * (1 - Math.abs(t * 2 - 1)) * 0.0;
    });
    paintGeometry(main, function (x, y, z, c) {
      var t = clamp((y + 2.6) / 28.6, 0, 1);
      c.copy(ROOT_DARK).lerp(ROOT_LIGHT, 0.2 + t * 0.72).lerp(EARTH_MAUVE, 0.12 + 0.06 * Math.sin(y * 0.9 + z * 2.0));
      // Ringed bark bands along the limbs.
      c.multiplyScalar(0.8 + 0.2 * Math.abs(Math.sin(y * 1.35 + x * 0.3)));
      c.lerp(MOSS_TOP, smoothstep(0.55, 0.9, clamp((-x * 0.04 + 0.5), 0, 1)) * (1 - t) * 0.25);
    });
    geos.push(main);
    var mainCurve = new THREE.CatmullRomCurve3(mainPts);

    // Inner secondary ribs (slimmer, offset in z, a little lower), like the
    // paired ribs of an ancient root frame.
    for (var s = -1; s <= 1; s += 2) {
      var innerPts = [];
      for (var i = 0; i <= 10; i++) {
        var p = mainCurve.getPoint(i / 10);
        var shrink = 0.82 + 0.12 * Math.sin(i * 0.9);
        innerPts.push(new THREE.Vector3(p.x * 0.96 + s * 0.2, p.y * shrink + 1.6, p.z + s * 1.15));
      }
      innerPts[0].y = -2.2;
      innerPts[10].y = -2.2;
      var rib = sweepGeo(innerPts, 12, 4, function (t) {
        return 0.3 * (1 - Math.sin(t * Math.PI) * 0.5) * (0.75 + 0.25 * s);
      });
      paintGeometry(rib, function (x, y, z, c) {
        var t = clamp((y + 2.2) / 25.5, 0, 1);
        c.copy(ROOT_DARK).lerp(ROOT_LIGHT, 0.16 + t * 0.62).lerp(EARTH_OLIVE, 0.1 + 0.08 * Math.sin(y * 1.8 + z));
        c.multiplyScalar(0.84 + 0.16 * Math.sin(y * 1.9 + x * 0.8));
      });
      geos.push(rib);
    }

    // Splayed toe roots at both shoulders to hug the canyon wall.
    for (var f = -1; f <= 1; f += 2) {
      for (var r = 0; r < 2; r++) {
        var dir = r === 0 ? 1 : -1;
        var toe = sweepGeo([
          new THREE.Vector3(f * (half - 0.8), 1.6, dir * 0.4),
          new THREE.Vector3(f * (half + 0.9), -0.2, dir * 1.6),
          new THREE.Vector3(f * (half + 2.6), -2.6, dir * 2.2),
        ], 4, 4, function (t) { return 0.36 * (1 - t) + 0.1; });
        paintGeometry(toe, function (x, y, z, c) {
          c.copy(ROOT_DARK).lerp(ROOT_LIGHT, 0.3 + 0.2 * Math.sin(y * 1.6));
        });
        geos.push(toe);
      }
    }

    var anchors = [];
    var ts = [0.24, 0.4, 0.5, 0.6, 0.76];
    for (var k = 0; k < ts.length; k++) anchors.push(mainCurve.getPoint(ts[k]));
    return { geo: mergeGeoms(geos), anchors: anchors };
  }

  // ---------- Set piece 4: hanging vine curtains (cards + tendrils) ----------
  function buildVineGeometry() {
    var geos = [];
    var h1 = 4.7;
    cards.add(geos, {
      name: "vine", x: 0, y: 0.2 - h1, z: 0, w: 2.7, h: h1,
      yaw: 0.2, lean: 0.0, bend: 0.24, rows: 3, shadeBase: 0.6, shadeTip: 0.95,
    });
    var h2 = 3.9;
    cards.add(geos, {
      name: "moss", x: 0.1, y: 0.18 - h2, z: -0.1, w: 2.2, h: h2,
      yaw: 1.7, lean: 0.0, bend: 0.28, rows: 3, shadeBase: 0.52, shadeTip: 0.9,
    });
    var tips = [];
    var strands = [
      { x: 0.0, z: 0.0, len: 5.6, sway: 0.45, r: 0.075 },
      { x: 0.4, z: 0.2, len: 4.3, sway: -0.5, r: 0.062 },
      { x: -0.36, z: -0.22, len: 6.3, sway: 0.36, r: 0.066 },
    ];
    for (var i = 0; i < strands.length; i++) {
      var s = strands[i];
      var tube = sweepGeo([
        new THREE.Vector3(s.x, 0.1, s.z),
        new THREE.Vector3(s.x + s.sway * 0.3, -s.len * 0.34, s.z * 0.5),
        new THREE.Vector3(s.x + s.sway * 0.85, -s.len * 0.68, s.z),
        new THREE.Vector3(s.x + s.sway * 0.6, -s.len, s.z * 0.7),
      ], 6, 4, function (t) { return s.r * (1 - t * 0.6); });
      (function (len) {
        paintGeometry(tube, function (x, y, z, c) {
          var t = clamp((y + len) / len, 0, 1); // 0 tip, 1 top
          c.copy(EARTH_LIGHT).lerp(EARTH_MID, t * 0.75).lerp(EARTH_DARK, t * t * 0.55);
          c.lerp(EARTH_MAUVE, 0.1);
          c.multiplyScalar(0.88 + 0.12 * Math.sin(y * 3 + x));
        });
      })(s.len);
      geos.push(tube);
      // small lantern bulb at each tendril tip
      var bulb = new THREE.SphereGeometry(0.11, 6, 5);
      bulb.scale(1, 1.5, 1);
      bulb.translate(s.x + s.sway * 0.6, -s.len - 0.1, s.z * 0.7);
      paintGeometry(bulb, function (x, y, z, c) { c.copy(EARTH_LIGHT).lerp(EARTH_OLIVE, 0.4); });
      geos.push(bulb);
      tips.push(new THREE.Vector3(s.x + s.sway * 0.6, -s.len - 0.2, s.z * 0.7));
    }
    return { geo: mergeGeoms(geos), anchors: [tips[0], tips[2]] };
  }

  // ---------- Set piece 5: lantern jellies (ribbed bell + inner organ) ----------
  function buildJellyBell() {
    var geos = [];
    // Bell: domed lantern silhouette with scalloped lobes, painted warm crown
    // and deep teal rim stripes.
    var profile = [
      new THREE.Vector2(0.0, 0.66),
      new THREE.Vector2(0.15, 0.63),
      new THREE.Vector2(0.34, 0.5),
      new THREE.Vector2(0.5, 0.28),
      new THREE.Vector2(0.56, 0.08),
      new THREE.Vector2(0.52, -0.06),
      new THREE.Vector2(0.34, -0.13),
      new THREE.Vector2(0.12, -0.12),
    ];
    var bell = new THREE.LatheGeometry(profile, 12);
    var bp = bell.getAttribute("position");
    for (var i = 0; i < bp.count; i++) {
      var x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i);
      var ang = Math.atan2(z, x);
      var rad = Math.sqrt(x * x + z * z);
      var lob = 1 + 0.14 * Math.cos(ang * 6.0) * clamp((0.4 - y) * 2.0, 0, 1);
      bp.setXYZ(i, x * lob, y + 0.04 * Math.cos(ang * 6.0) * clamp((0.4 - y) * 2.0, 0, 1), z * lob);
    }
    bell.computeVertexNormals();
    var crownCol = new THREE.Color(0xd9a17c);
    var midCol = new THREE.Color(0x2f7a74);
    var rimCol = new THREE.Color(0xbfe8da);
    paintGeometry(bell, function (x, y, z, c) {
      var ang = Math.atan2(z, x);
      var t = clamp((y + 0.13) / 0.79, 0, 1);
      c.copy(rimCol).lerp(midCol, smoothstep(0.05, 0.5, t)).lerp(crownCol, smoothstep(0.55, 0.95, t) * 0.9);
      c.multiplyScalar(0.82 + 0.18 * Math.cos(ang * 6.0) * 0.5 + 0.09);
    });
    geos.push(bell);
    // Inner organ: a bright teardrop visible through the translucent bell.
    var organ = new THREE.LatheGeometry([
      new THREE.Vector2(0.0, 0.44),
      new THREE.Vector2(0.1, 0.38),
      new THREE.Vector2(0.19, 0.2),
      new THREE.Vector2(0.16, 0.02),
      new THREE.Vector2(0.07, -0.08),
      new THREE.Vector2(0.0, -0.1),
    ], 7);
    paintGeometry(organ, function (x, y, z, c) {
      var t = clamp((y + 0.1) / 0.56, 0, 1);
      c.copy(new THREE.Color(0xf2c08e)).lerp(new THREE.Color(0xfff1cf), t * 0.7);
    });
    geos.push(organ);
    return mergeGeoms(geos);
  }

  function buildJellyTendrils() {
    var geos = [];
    var tips = [];
    // Four ribbon tentacles + three shorter frilly oral arms.
    var strands = [
      { a: 0.4, r: 0.3, len: 1.7, w: 0.07 },
      { a: 1.5, r: 0.34, len: 2.1, w: 0.075 },
      { a: 2.6, r: 0.3, len: 1.55, w: 0.065 },
      { a: 3.7, r: 0.33, len: 2.0, w: 0.075 },
      { a: 4.8, r: 0.28, len: 1.6, w: 0.065 },
      { a: 5.8, r: 0.32, len: 1.85, w: 0.07 },
    ];
    var topCol = new THREE.Color(0x3f8074);
    var tipCol = new THREE.Color(0xe9d6a8);
    for (var i = 0; i < strands.length; i++) {
      var s = strands[i];
      var x = Math.cos(s.a) * s.r;
      var z = Math.sin(s.a) * s.r;
      var rows = 5;
      var pos = [];
      var col = [];
      var idx = [];
      var c = new THREE.Color();
      var px = -Math.sin(s.a), pz = Math.cos(s.a);
      for (var r = 0; r < rows; r++) {
        var t = r / (rows - 1);
        var y = -0.08 - t * s.len;
        var wave = Math.sin(t * 5.2 + s.a * 2.0) * 0.18 * t;
        var cx = x + Math.cos(s.a) * t * 0.22 + px * wave;
        var cz = z + Math.sin(s.a) * t * 0.22 + pz * wave;
        var w = s.w * (1 - t * 0.72) * (0.8 + 0.25 * Math.sin(t * 9 + i));
        for (var k = 0; k < 2; k++) {
          var sg = k === 0 ? -1 : 1;
          pos.push(cx + px * w * sg, y, cz + pz * w * sg);
          c.copy(topCol).lerp(tipCol, t * 0.9);
          if (k === 0) c.multiplyScalar(0.84);
          col.push(c.r, c.g, c.b);
        }
      }
      for (var rr = 0; rr < rows - 1; rr++) {
        var a0 = rr * 2;
        idx.push(a0, a0 + 2, a0 + 1, a0 + 1, a0 + 2, a0 + 3);
      }
      var g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      geos.push(g);
      if (i === 1 || i === 3) tips.push(new THREE.Vector3(x + Math.cos(s.a) * 0.3, -0.1 - s.len, z + Math.sin(s.a) * 0.3));
    }
    return { geo: mergeGeoms(geos), anchors: tips };
  }

  // ---------- Ground cover: 3D tufts, 3D ferns, sculpted rock families ----------
  // Shared tapered blade with a raised centre ridge (geometry-led clumps).
  function ecoBlade(spec) {
    var rows = spec.rows || 3;
    var across = spec.across || 3;
    var positions = [], cols = [], indices = [];
    var c = new THREE.Color();
    var leanX = spec.leanX || 0, leanZ = spec.leanZ || 0;
    var len = Math.sqrt(leanX * leanX + leanZ * leanZ) || 1;
    var perpX = -leanZ / len, perpZ = leanX / len;
    var r, k;
    for (r = 0; r < rows; r++) {
      var t = r / (rows - 1);
      var bend = t * t;
      var cx = (spec.baseX || 0) + leanX * bend;
      var cz = (spec.baseZ || 0) + leanZ * bend;
      var w = spec.width * (0.35 + 0.65 * Math.sin(Math.PI * (0.18 + t * 0.72))) * (1 - t * 0.35);
      if (spec.roundTip) w = spec.width * (1 - t * 0.55) * (0.4 + 0.6 * Math.sin(Math.PI * (0.2 + t * 0.7)));
      var y = (spec.baseY || 0) + (spec.height || 0.4) * t;
      for (k = 0; k < across; k++) {
        var v = across === 1 ? 0 : k / (across - 1) - 0.5;
        positions.push(
          cx + perpX * w * v,
          y + (1 - Math.abs(v * 2)) * 0.05 * Math.sin(t * Math.PI) * (spec.ridge === undefined ? 1 : spec.ridge),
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

  function buildTuftGeometry() {
    var geos = [];
    // Geometry-led grass clump: 6 curved tapered blades, dark inner base.
    for (var i = 0; i < 5; i++) {
      var a = (i / 5) * TAU + 0.3;
      var h = 0.44 + 0.26 * Math.abs(Math.sin(i * 1.9 + 0.4));
      var lean = 0.2 + 0.12 * Math.sin(i * 2.3);
      geos.push(ecoBlade({
        baseX: Math.cos(a) * 0.07, baseZ: Math.sin(a) * 0.07, baseY: -0.04,
        height: h, width: 0.1,
        leanX: Math.cos(a) * lean, leanZ: Math.sin(a) * lean,
        rows: 3, across: 3,
        colorFn: function (t, k, c) {
          c.copy(EARTH_DARK).lerp(EARTH_MID, 0.12 + t * 0.55).lerp(EARTH_LIGHT, t * t * 0.5);
          if (k !== 1) c.multiplyScalar(0.82);
        },
      }));
    }
    // Low broadleaf tuft blades (second archetype in the clump).
    for (var j = 0; j < 2; j++) {
      var b = j * 2.6 + 0.9;
      geos.push(ecoBlade({
        baseX: Math.cos(b) * 0.14, baseZ: Math.sin(b) * 0.14, baseY: -0.03,
        height: 0.2 + 0.05 * (j % 2), width: 0.17,
        leanX: Math.cos(b) * 0.3, leanZ: Math.sin(b) * 0.3,
        rows: 2, across: 3, roundTip: true,
        colorFn: function (t, k, c) {
          c.copy(EARTH_DARK).lerp(EARTH_MID, 0.28 + t * 0.42).lerp(FERN_TIP, t * t * 0.4);
          if (k !== 1) c.multiplyScalar(0.84);
        },
      }));
    }
    // Painted grass cards only as a small soft fringe (not a rectangular slab).
    cards.add(geos, {
      name: "grass", x: 0, y: -0.04, z: 0, w: 0.66, h: 0.46,
      yaw: 0.3, lean: 0.04, bend: 0.1, rows: 2, shadeBase: 0.6, shadeTip: 0.96,
    });
    cards.add(geos, {
      name: "grass", x: 0, y: -0.04, z: 0, w: 0.54, h: 0.38,
      yaw: 0.3 + Math.PI * 0.5, lean: -0.03, bend: 0.08, rows: 2, shadeBase: 0.54, shadeTip: 0.92, flip: true,
    });
    return mergeGeoms(geos);
  }

  function buildFernGeometry() {
    var geos = [];
    // Four arching 3D fronds with serrated width + a central ridge.
    var fronds = 3, rows = 4, across = 3;
    for (var f = 0; f < fronds; f++) {
      var a = (f / fronds) * TAU + 0.35;
      var dx = Math.cos(a), dz = Math.sin(a);
      var px = -dz, pz = dx;
      var spread = 0.86 + 0.16 * Math.sin(f * 1.9);
      var positions = [], cols = [], indices = [];
      var c = new THREE.Color();
      for (var r = 0; r < rows; r++) {
        var t = r / (rows - 1);
        var rad = spread * t;
        var h = 0.16 + 0.74 * Math.sin(t * Math.PI * 0.86) - 0.26 * t * t;
        var w = (0.3 * Math.sin(Math.PI * Math.min(1, t * 1.1)) + 0.02) * (0.68 + 0.32 * Math.abs(Math.sin(t * 11 + f)));
        for (var k = 0; k < across; k++) {
          var v = k - 1;
          positions.push(
            dx * rad + px * w * v,
            h + 0.07 * (1 - Math.abs(v)) * Math.sin(t * Math.PI),
            dz * rad + pz * w * v
          );
          c.copy(EARTH_DARK).lerp(EARTH_MID, 0.22 + t * 0.55).lerp(FERN_TIP, t * t * 0.72);
          if (k === 1) c.lerp(GILL_CREAM, 0.2);
          else c.multiplyScalar(0.8);
          cols.push(c.r, c.g, c.b);
        }
      }
      for (var rr = 0; rr < rows - 1; rr++) {
        for (var cc = 0; cc < across - 1; cc++) {
          var q = rr * across + cc;
          var d = q + across;
          indices.push(q, q + 1, d, q + 1, d + 1, d);
        }
      }
      var geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      geos.push(geo);
      // Branching leaflet cards along each frond (2 rows per side).
      for (var st = 0; st < 3; st++) {
        var tt = 0.32 + st * 0.24;
        var rad2 = spread * tt;
        var h2 = 0.16 + 0.72 * Math.sin(tt * Math.PI * 0.86) - 0.26 * tt * tt - 0.06;
        for (var side = 0; side < 2; side++) {
          var sg = side === 0 ? 1 : -1;
          cards.add(geos, {
            name: st % 2 === 0 ? "fern" : "frondPale",
            x: dx * rad2 + px * sg * 0.16, y: h2, z: dz * rad2 + pz * sg * 0.16,
            w: 0.52 - st * 0.06, h: 0.36 - st * 0.04,
            yaw: Math.atan2(dx, dz) + (side ? Math.PI : 0) + 0.7, lean: 0.3, bend: 0.3,
            rows: 2, twist: sg * 0.2, shadeBase: 0.55, shadeTip: 0.95,
          });
        }
      }
    }
    // One soft upright frond card for fill (kept small).
    cards.add(geos, {
      name: "fern", x: 0, y: 0, z: 0, w: 0.95, h: 0.85, yaw: 0.5, lean: 0.28, bend: 0.42,
      rows: 3, shadeBase: 0.58, shadeTip: 0.96,
    });
    return mergeGeoms(geos);
  }

  // Sculpted rock families: stratified slab, cracked boulder, pebble cluster,
  // with baked vertex bands (warm lit top, cool dark moss-contact base, ink
  // crevices) and terrain-sunk skirts. All three share one instanced mesh.
  function buildRockGeometry() {
    var geos = [];
    var SLATE = new THREE.Color(0x3d4952);
    var MOSS_DARK = new THREE.Color(0x33463a);
    var ROCK_MIDC = new THREE.Color(0x6c5a50);
    var ROCK_WARM = new THREE.Color(0x9c7e66);
    var ROCK_CREAM = new THREE.Color(0xbfa07e);
    var CRACK = new THREE.Color(0x1e1815);
    var c = new THREE.Color();
    var tmp = new THREE.Color();

    function bandColor(y, topY, side, out) {
      // vertical banded rock colour: mossy/slate base -> warm mid -> cream top
      var t = clamp((y + 0.32) / (topY + 0.32), 0, 1);
      out.copy(MOSS_DARK).lerp(SLATE, smoothstep(0.05, 0.32, t));
      out.lerp(ROCK_MIDC, smoothstep(0.28, 0.62, t));
      out.lerp(ROCK_WARM, smoothstep(0.58, 0.9, t));
      out.lerp(ROCK_CREAM, smoothstep(0.86, 1.0, t) * 0.55);
      if (side) out.multiplyScalar(0.86);
      return out;
    }

    // ---- Variant A: stratified slab (three stepped irregular strata) ----
    (function () {
      var cx = -0.08, cz = 0.02, seed = 1.4;
      var layers = [
        { y0: -0.36, h: 0.46, rx: 0.86, rz: 0.68, rot: 0.25, ox: -0.05, oz: 0.04 },
        { y0: 0.1, h: 0.3, rx: 0.62, rz: 0.5, rot: 0.52, ox: 0.07, oz: -0.03 },
        { y0: 0.4, h: 0.2, rx: 0.4, rz: 0.34, rot: 0.86, ox: -0.03, oz: 0.05 },
      ];
      var sides = 7;
      var pos = [], col = [], idx = [];
      function vert(x, y, z, yTop, isTop, shade) {
        pos.push(x, y, z);
        if (isTop) c.copy(ROCK_WARM).lerp(ROCK_CREAM, clamp((y - 0.2) / 0.5, 0, 1) * 0.6);
        else bandColor(y, yTop, true, c);
        c.multiplyScalar(shade);
        col.push(c.r, c.g, c.b);
        return pos.length / 3 - 1;
      }
      for (var li = 0; li < layers.length; li++) {
        var L = layers[li];
        var top = L.y0 + L.h;
        var ring = [];
        for (var i = 0; i < sides; i++) {
          var a = (i / sides) * TAU + L.rot;
          var jit = 1 + 0.2 * Math.sin(i * 2.3 + seed + li * 1.7) + 0.11 * Math.cos(i * 4.1 + seed);
          ring.push({
            x: cx + (L.ox || 0) + Math.cos(a) * L.rx * jit,
            z: cz + (L.oz || 0) + Math.sin(a) * L.rz * jit,
            y: L.y0 + (i % 2 ? 0.025 : -0.02),
            top: top + (i % 2 ? 0.03 : -0.02),
          });
        }
        // side quads with strata bands; one or two faces darkened as crevices
        for (i = 0; i < sides; i++) {
          var p0 = ring[i], p1 = ring[(i + 1) % sides];
          var crack = (i === 2 && li === 0) || (i === 5 && li === 1);
          var shade = crack ? 0.42 : 0.9 + 0.16 * Math.sin(i * 1.7 + li + seed);
          var a0 = vert(p0.x, p0.y, p0.z, top, false, shade);
          var a1 = vert(p1.x, p1.y, p1.z, top, false, shade);
          var b0 = vert(p0.x, p0.top, p0.z, top, false, shade * 1.04);
          var b1 = vert(p1.x, p1.top, p1.z, top, false, shade * 1.04);
          idx.push(a0, a1, b0, a1, b1, b0);
          // dark upper ledge lip on alternate faces (strata shadow line)
          if (li === 0) {
            var u0 = vert(p0.x, top, p0.z, top, true, 0.8);
            var u1 = vert(p1.x, top, p1.z, top, true, 0.8);
            idx.push(b0, b1, u0, b1, u1, u0);
          }
        }
        // top cap (slightly domed) in warm lit tone
        var tc = vert(cx + 0.02 * Math.sin(seed + li), top + 0.05 + (li === layers.length - 1 ? 0.04 : 0.02), cz, top, true, 1.0);
        for (i = 0; i < sides; i++) {
          var q0 = ring[i], q1 = ring[(i + 1) % sides];
          var m0 = vert(q0.x, q0.top, q0.z, top, true, 0.9 + 0.1 * Math.sin(i * 2.1 + li));
          var m1 = vert(q1.x, q1.top, q1.z, top, true, 0.9 + 0.1 * Math.sin((i + 1) * 2.1 + li));
          idx.push(tc, m0, m1);
        }
      }
      var g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      geos.push(g);
    })();

    // ---- Variant B: cracked boulder (chiselled icosahedron, 80 tris) ----
    (function () {
      var g = new THREE.IcosahedronGeometry(0.55, 1);
      var pos = g.getAttribute("position");
      var seed = 3.1;
      var bx = 0.74, by = 0.12, bz = 0.3;
      for (var i = 0; i < pos.count; i++) {
        var x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        // chisel flat planes + shallow fracture
        var j = 1 + 0.18 * Math.sin(x * 5.3 + y * 3.1 + seed) + 0.12 * Math.cos(z * 6.1 + seed);
        x *= 1.12 * j; y *= 0.86 * j; z *= 0.94 * j;
        if (y < -0.3) y = -0.3 + (y + 0.3) * 0.2; // flat sunken base
        x = clamp(x, -0.68, 0.68);
        // split the boulder along a diagonal fracture: push the right half out
        if (x > 0.12) { x += 0.045; z += 0.03; }
        pos.setXYZ(i, x + bx, y + by + 0.4, z + bz);
      }
      g.computeVertexNormals();
      // bake per-vertex bands + ice/ink crack plane + moss cap
      paintGeometry(g, function (x, y, z, out) {
        var lx = x - bx, lz = z - bz;
        var top = clamp((y - 0.12) / 0.68, 0, 1);
        out.copy(MOSS_DARK).lerp(SLATE, smoothstep(0.02, 0.3, top));
        out.lerp(ROCK_MIDC, smoothstep(0.26, 0.6, top));
        out.lerp(ROCK_WARM, smoothstep(0.55, 0.95, top));
        // warm top lit planes
        out.lerp(ROCK_CREAM, smoothstep(0.82, 1, top) * 0.5);
        // moss contact base
        out.lerp(MOSS_TOP, smoothstep(0.28, 0.02, top) * 0.45);
        // ink fracture crevice on the split plane
        var crack = smoothstep(0.11, 0.0, Math.abs(lx - 0.12 - 0.02 * Math.sin(y * 4)));
        out.lerp(CRACK, crack * 0.72);
        // faceted planar shading noise
        out.multiplyScalar(0.88 + 0.16 * Math.sin(lx * 7 + lz * 5 + y * 4 + seed));
      });
      geos.push(g);
    })();

    // ---- Variant C: pebble cluster (5 displaced low-poly pebbles) ----
    (function () {
      var defs = [
        { x: -0.62, y: 0.08, z: -0.34, s: 0.23, sy: 0.7, seed: 1.1 },
        { x: 0.16, y: 0.07, z: 0.56, s: 0.2, sy: 0.68, seed: 3.9 },
      ];
      for (var d = 0; d < defs.length; d++) {
        var D = defs[d];
        var g = new THREE.IcosahedronGeometry(D.s, 0);
        var pos2 = g.getAttribute("position");
        for (var i = 0; i < pos2.count; i++) {
          var x = pos2.getX(i), y = pos2.getY(i), z = pos2.getZ(i);
          var j = 1 + 0.16 * Math.sin(x * 11 + D.seed) + 0.1 * Math.cos(z * 9 + D.seed);
          pos2.setXYZ(i, x * j * 1.15 + D.x, Math.max(y * j * D.sy, -D.s * 0.55) + D.y, z * j + D.z);
        }
        g.computeVertexNormals();
        (function (dd) {
          paintGeometry(g, function (x, y, z, out) {
            var ty = clamp((y + 0.14) / 0.34, 0, 1);
            out.copy(MOSS_DARK).lerp(ROCK_MIDC, smoothstep(0.1, 0.6, ty));
            out.lerp(ROCK_WARM, smoothstep(0.5, 1, ty) * 0.85);
            out.lerp(MOSS_TOP, smoothstep(0.35, 0.05, ty) * 0.4);
            out.multiplyScalar(0.86 + 0.16 * Math.sin(x * 9 + z * 7 + dd.seed));
          });
        })(D);
        geos.push(g);
      }
      // low terrain-sunk scree skirt slab under the pebbles
      var skirt = new THREE.CylinderGeometry(0.64, 0.78, 0.16, 7, 1);
      skirt.translate(-0.28, -0.02, 0.02);
      paintGeometry(skirt, function (x, y, z, out) {
        out.copy(MOSS_DARK).lerp(SLATE, clamp((y + 0.1) / 0.2, 0, 1) * 0.6).lerp(ROCK_MIDC, clamp((y + 0.05) / 0.15, 0, 1) * 0.3);
      });
      geos.push(skirt);
    })();

    return mergeGeoms(geos);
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
    fan: { moss: 1.1, crystal: 0.45, autumn: 1.3, wetland: 0.9 },
    mushroom: { moss: 1.1, crystal: 0.45, autumn: 1.15, wetland: 1.45 },
    jelly: { moss: 0.75, crystal: 1.05, autumn: 0.65, wetland: 1.55 },
    glow: { moss: 0.95, crystal: 0.85, autumn: 0.85, wetland: 1.5 },
    tuft: { moss: 1.35, crystal: 0.65, autumn: 1.05, wetland: 1.1 },
    fern: { moss: 1.5, crystal: 0.3, autumn: 1.2, wetland: 1.05 },
    rock: { moss: 0.8, crystal: 1.6, autumn: 0.7, wetland: 0.7 },
    arch: { moss: 1.2, crystal: 1.0, autumn: 0.9, wetland: 1.1 },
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
  // Judge overhaul budgets: denser micro-ecology (painted cards are cheap),
  // rarer high root gates, quieter glow.
  var FAN_A_CAP = 26;
  var FAN_B_CAP = 22;
  var MUSHROOM_CAP = 84;
  var ROOT_CAP = 5;
  var VINE_CAP = 38;
  var TUFT_CAP = 520;
  var FERN_CAP = 220;
  var ROCK_CAP = 180;
  var JELLY_CAP = 20;
  var GLOW_CAP = 320;
  var SPORE_CAP = 140;

  // Largest footprints are placed first inside a cell so groundcover mats fill
  // the gaps between trees, fans and hero flora instead of blocking them.
  var floraPlacementOrder = (function () {
    var list = flora.species.filter(function (sp) {
      return sp.batch && sp.kind !== "drift" && sp.kind !== "epiphyte" && sp.kind !== "overhead";
    });
    list.sort(function (a, b) {
      var sa = a.spacing || 0.8, sb = b.spacing || 0.8;
      if (sb !== sa) return sb - sa;
      return (a.salt || 0) - (b.salt || 0);
    });
    return list;
  })();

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
      scale: (1.0 + rng() * 1.25) * scaleMul,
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
    // Painted-card fans are cheap, so keep a few more mid-size ones alive.
    rng = world.rngFor(cx, cz, 101);
    if (rng() < 0.56 * regionMul(midZ, REGION_W.fan)) {
      var pos = tryPlace(rng, plantRule(2.6, 0.55, 11.0, 5.0), 2.4, 10);
      if (pos) cell.fanA.push(makeFanDesc(pos, rng, 0.86, fanAData));
    }
    rng = world.rngFor(cx, cz, 102);
    if (rng() < 0.46 * regionMul(midZ, REGION_W.fan)) {
      pos = tryPlace(rng, plantRule(2.6, 0.55, 11.0, 5.0), 2.4, 10);
      if (pos) cell.fanB.push(makeFanDesc(pos, rng, 0.94, fanBData));
    }

    // Mushroom clusters grow in small glades near the river.
    rng = world.rngFor(cx, cz, 103);
    for (var mi = 0; mi < 3; mi++) {
      if (rng() < 0.66 * regionMul(midZ, REGION_W.mushroom)) {
        pos = tryPlace(rng, plantRule(1.8, 0.5, 8.5, 2.6), 1.5, 4);
        if (pos) cell.mushrooms.push(makeMushroomDesc(pos, rng));
      }
    }

    // High twin-rib root gates: rare, slimmer, and rooted on the canyon
    // shoulders so they arch high over the lane (apex ~26u) and never cross the
    // camera path. Vines hang from the upper ribs, well above the flight band.
    rng = world.rngFor(cx, cz, 104);
    var centerAtMid = canyonCenter(midZ);
    var holdsCenter = centerAtMid >= cx * CELL_SIZE && centerAtMid < (cx + 1) * CELL_SIZE;
    // v0.42.1: overhead root gates retired. Their large dark ribs read as
    // alien arches, but at flight distance the combined rib/ink/vine assembly
    // resolved into dotted orbital loops over the ship and dominated the sky.
    // Keep the valley floor lush and let the authored landmarks carry scale.
    if (false && holdsCenter && rng() < 0.3 * regionMul(midZ, REGION_W.arch)) {
      var az = (cz + 0.15 + rng() * 0.7) * CELL_SIZE;
      var ax0 = canyonCenter(az) + (rng() - 0.5) * 1.6;
      var archClear = !exclude || (!exclude(ax0, az) && !exclude(ax0 - 11, az) && !exclude(ax0 + 11, az) && !exclude(ax0 - 15, az) && !exclude(ax0 + 15, az));
      if (archClear && clearOfSpawn(ax0, az) && Math.abs(az - SPAWN_Z) > 70 && !tooClose(ax0, az, 3.5)) {
        placed.push({ x: ax0, z: az, r: 3.5 });
        var arot = Math.atan((canyonCenter(az + 1) - canyonCenter(az - 1)) * 0.5);
        var ascale = 0.95 + rng() * 0.25;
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
          var vs = 0.8 + rng() * 0.35;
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

    // Floating lantern jellies over the corridor (more in the wetlands).
    rng = world.rngFor(cx, cz, 105);
    for (var ji = 0; ji < 2; ji++) {
      if (rng() < 0.24 * regionMul(midZ, REGION_W.jelly)) {
        var jp = sample(rng);
        var jdx = Math.abs(jp.x - canyonCenter(jp.z));
        if (jdx <= corridorHalf(jp.z) + 5 && clearOfSpawn(jp.x, jp.z)) {
          var jy = terrainHeight(jp.x, jp.z) + 5.5 + rng() * 6.0;
          cell.jellies.push({
            x: jp.x,
            wz: jp.z,
            baseY: jy,
            y: jy,
            scale: 0.9 + rng() * 0.7,
            phase: rng() * TAU,
            role: rng() < 0.6 ? 0 : 1,
            biome: world.biomeAt(jp.x, jp.z),
            anchors: jellyAnchors,
          });
        }
      }
    }

    // Sparse drifting glow motes (tiny, no giant white blooms).
    rng = world.rngFor(cx, cz, 106);
    for (var gi = 0; gi < 1; gi++) {
      if (rng() < 0.22 * regionMul(midZ, REGION_W.glow)) {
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

    // Ground cover: grass-card tufts, ferns and mossy boulder clusters,
    // embedded into the actual terrain. Dense layered carpet.
    rng = world.rngFor(cx, cz, 107);
    for (var ti = 0; ti < 26; ti++) {
      if (rng() < 0.86 * regionMul(midZ, REGION_W.tuft)) {
        pos = tryPlace(rng, plantRule(0.5, 1.25, 18.0, 0), 0.34, 5);
        if (pos) cell.tufts.push(makeGroundDesc(pos, 0, rng));
      }
    }
    rng = world.rngFor(cx, cz, 108);
    for (var fi = 0; fi < 10; fi++) {
      if (rng() < 0.8 * regionMul(midZ, REGION_W.fern)) {
        pos = tryPlace(rng, plantRule(1.1, 0.95, 15.0, 0), 0.62, 4);
        if (pos) cell.ferns.push(makeGroundDesc(pos, 1, rng));
      }
    }
    rng = world.rngFor(cx, cz, 109);
    for (var ri = 0; ri < 6; ri++) {
      if (rng() < 0.64 * regionMul(midZ, REGION_W.rock)) {
        pos = tryPlace(rng, function (x, z) {
          if (exclude && exclude(x, z)) return false;
          if (!world.canPlaceGround(x, z, { riverMargin: 0.6, maxSlope: 1.3, maxHeight: 15.0 })) return false;
          return world.biomeAt(x, z) !== "peak";
        }, 0.7, 4);
        if (pos) cell.rocks.push(makeGroundDesc(pos, 2, rng));
      }
    }

    // Registry-driven flora, largest footprints first so groundcover mats fill
    // the gaps between trees, fans and hero plants.
    for (var fsi = 0; fsi < floraPlacementOrder.length; fsi++) {
      var fsp = floraPlacementOrder[fsi];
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
  var rootMesh = makeInstanced(archData.geo, foliageSolidMat, ROOT_CAP);
  var vineMesh = makeInstanced(vineData.geo, foliageMat, VINE_CAP);
  var bellMesh = makeInstanced(bellGeo, jellyMat, JELLY_CAP);
  var tendrilMesh = makeInstanced(jellyTendrilData.geo, tendrilMat, JELLY_CAP);
  var tuftMesh = makeInstanced(tuftGeo, foliageMat, TUFT_CAP);
  var fernMesh = makeInstanced(fernGeo, foliageSwayMat, FERN_CAP);
  var rockMesh = makeInstanced(rockGeo, foliageSolidMat, ROCK_CAP);
  rockMesh.name = "eco:rocks";
  tuftMesh.name = "eco:tufts";
  fernMesh.name = "eco:ferns";

  // Ink hull companions (same matrices, written in the update loops). Cap ink
  // shells are skipped: the shader rim ink carries their contour and the
  // hand-painted gills keep the caps from reading as flat discs.
  var stemInk = makeInstanced(stemGeo, inkThinMat, MUSHROOM_CAP);
  var rootInk = makeInstanced(archData.geo, inkRootMat, ROOT_CAP);
  // Rock contours are carried by the gouache rim ink in foliageMat, so rocks
  // need no inverted-hull shell (keeps the high-tier triangle budget in check).
  var rockInk = null;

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
    river: new THREE.Color(0.92, 1.08, 1.04),
    glade: new THREE.Color(1.06, 1.04, 0.9),
    ridge: new THREE.Color(1.06, 0.97, 0.86),
    peak: new THREE.Color(1.0, 0.92, 0.98),
  };

  function tintProps(mesh, props, salt) {
    if (!props.length) return;
    for (var i = 0; i < props.length; i++) {
      var p = props[i];
      var tint = BIOME_TINTS[p.biome] || BIOME_TINTS.glade;
      var shade = 0.88 + 0.26 * world.hash01(i, props.length, salt);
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

    // Allocate caps nearest-first so the densest detail sits around the ship.
    var order = activeCells.slice().sort(function (a, b) {
      var ax = (a.cx + 0.5) * CELL_SIZE - ship.x, az = (a.cz + 0.5) * CELL_SIZE - ship.z;
      var bx = (b.cx + 0.5) * CELL_SIZE - ship.x, bz = (b.cz + 0.5) * CELL_SIZE - ship.z;
      var da = ax * ax + az * az, db = bx * bx + bz * bz;
      if (da !== db) return da - db;
      return a.cz - b.cz || a.cx - b.cx;
    });
    for (var c = 0; c < order.length; c++) {
      var cell = order[c];
      var i, p;

      // Far cells only contribute halo/spore points: geometry there is fully
      // inside the fog, so skipping it keeps the triangle budget flat.
      if (!cell.far) {
      for (i = 0; i < cell.fanA.length; i++) {
        if (fanAProps.length >= capLimit(FAN_A_CAP)) break;
        p = cell.fanA[i];
        allocGlowSlots(p, p.role, [0.55, 0.8, 1.0]);
        fanAProps.push(p);
      }
      for (i = 0; i < cell.fanB.length; i++) {
        if (fanBProps.length >= capLimit(FAN_B_CAP)) break;
        p = cell.fanB[i];
        allocGlowSlots(p, p.role, [0.6, 0.85, 1.05]);
        fanBProps.push(p);
      }
      for (i = 0; i < cell.mushrooms.length; i++) {
        if (mushroomProps.length >= capLimit(MUSHROOM_CAP)) break;
        p = cell.mushrooms[i];
        allocGlowSlots(p, p.role, [0.55, 0.68, 0.78]);
        mushroomProps.push(p);
      }
      for (i = 0; i < cell.roots.length; i++) {
        if (rootProps.length >= capLimit(ROOT_CAP)) break;
        p = cell.roots[i];
        allocGlowSlots(p, [p.role, 1, 1, p.role], [0.66, 0.8, 0.8, 0.66]);
        rootProps.push(p);
      }
      for (i = 0; i < cell.vines.length; i++) {
        if (vineProps.length >= capLimit(VINE_CAP)) break;
        p = cell.vines[i];
        allocGlowSlots(p, p.role, [0.62, 0.8]);
        vineProps.push(p);
      }
      for (i = 0; i < cell.jellies.length; i++) {
        if (jellyProps.length >= capLimit(JELLY_CAP)) break;
        p = cell.jellies[i];
        allocGlowSlots(p, [1, p.role], [0.92, 0.46]);
        jellyProps.push(p);
      }
      }
      for (i = 0; i < cell.freeGlows.length; i++) {
        p = cell.freeGlows[i];
        if (glowCursor >= capLimit(GLOW_CAP)) break;
        p.glowIndex = glowCursor;
        glowRoles[glowCursor] = p.role;
        glowSizes[glowCursor] = 1.15 + 0.35 * Math.sin(p.phase * 1.7);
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

  function updateMushrooms(stem, cap, stemInkM, props, time) {
    stem.count = props.length;
    cap.count = props.length;
    stemInkM.count = props.length;
    for (var i = 0; i < props.length; i++) {
      var p = props[i];
      var s = p.scale * (1 + 0.014 * Math.sin(time * 1.1 + p.phase));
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
      writeGlow(p, dummy.matrix);
    }
    stem.instanceMatrix.needsUpdate = true;
    cap.instanceMatrix.needsUpdate = true;
    stemInkM.instanceMatrix.needsUpdate = true;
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
      var pulse = 0.86 + 0.14 * Math.sin(time * 1.2 + p.phase);
      // Regional hue on glowing flora too (LD-017).
      var rt = world.regionTintAt ? world.regionTintAt(p.wz, _regionTint) : null;
      var rr = rt ? 1 + (rt[0] - 1) * 0.7 : 1;
      var rg = rt ? 1 + (rt[1] - 1) * 0.7 : 1;
      var rb = rt ? 1 + (rt[2] - 1) * 0.7 : 1;
      // Blend the live palette with warm natural paint so glowing flora and
      // jellies stay part of the gouache world instead of reading as neon.
      var nat = 0.44;
      arr[i * 3] = (col.r * (1 - nat) + 0.66 * nat) * pulse * rr;
      arr[i * 3 + 1] = (col.g * (1 - nat) + 0.56 * nat) * pulse * rg;
      arr[i * 3 + 2] = (col.b * (1 - nat) + 0.42 * nat) * pulse * rb;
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

    _c.setRGB(1, 1, 1).lerp(colors.accent, 0.03).lerp(colors.secondary, 0.02);
    foliageMat.uniforms.uTint.value.copy(_c);
    // Night / storm ambient from the live horizon colour: daytime palettes
    // land at (1,1,1); a dimmed night or storm horizon cools and darkens the
    // whole botanical layer so it never stays day-lit.
    var hl = colors.horizon.r * 0.32 + colors.horizon.g * 0.56 + colors.horizon.b * 0.12;
    var dayK = smoothstep(0.5, 0.92, hl / 0.78);
    gouacheAmbient.value.set(0.46 + 0.54 * dayK, 0.55 + 0.45 * dayK, 0.76 + 0.24 * dayK);

    // Palette plumbing for the wind-sway clock as well.
    ecoTime.value = time;

    glowMat.uniforms.uOpacity.value = 0.36 + activity * 0.08;
    glowMat.uniforms.uSizeScale.value = 0.62 + activity * 0.06;
    sporeMat.uniforms.uOpacity.value = 0.16 + activity * 0.1;
    sporeMat.uniforms.uSizeScale.value = 0.5 + activity * 0.12;

    updateFanGroup(fanAMesh, fanAProps, time);
    updateFanGroup(fanBMesh, fanBProps, time);
    updateMushrooms(stemMesh, capMesh, stemInk, mushroomProps, time);
    updateRoots(rootMesh, rootInk, rootProps, time);
    updateVines(vineMesh, vineProps, time);
    updateJellies(bellMesh, tendrilMesh, jellyProps, time, started, flow);
    updateGround(tuftMesh, null, tuftProps, time);
    updateGround(fernMesh, null, fernProps, time);
    updateGround(rockMesh, null, rockProps, time);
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
