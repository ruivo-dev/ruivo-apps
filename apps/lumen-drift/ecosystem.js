/**
 * ecosystem.js — procedural bioluminescent alien flora & fauna for Lumen Drift.
 *
 * Standalone ES module, ZERO imports (Three.js is passed in by the caller).
 *
 * Public API
 * ----------
 *   import { createEcosystem } from "./ecosystem.js";
 *
 *   const ecosystem = createEcosystem(THREE, {
 *     scene: scene,                 // optional, informational only (not mutated)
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
 * Set pieces (60 recycled props + 12 overhead spore blooms + 220 pollen motes)
 * ---------------------------------------------------------------------------
 *   1. Giant ribbed fan / coral-frond plants  — 2 InstancedMesh groups (16)
 *   2. Bioluminescent mushroom clusters       — stems + additive caps (14 clusters)
 *   3. Giant ribbed root arches               — merged tubes, high overhead (6)
 *   4. Hanging vines / tendrils with glowing tips — tube strands (18)
 *   5. Floating jellyfish-like creatures      — pulsing bells + trailing tendrils (6)
 *   6. Spore blooms + drifting pollen         — one additive Points cloud of halo
 *                                               points plus one pollen Points cloud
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
export function createEcosystem(THREE, config) {
  "use strict";

  var cfg = config || {};
  var rand = typeof cfg.rand === "function"
    ? cfg.rand
    : function (a, b) { return a + Math.random() * (b - a); };

  var canyonCenter = typeof cfg.canyonCenter === "function"
    ? cfg.canyonCenter
    : function (z) { return Math.sin(z * 0.015) * 5 + Math.sin(z * 0.033 + 1) * 2.2; };
  var corridorHalf = typeof cfg.corridorHalf === "function"
    ? cfg.corridorHalf
    : function (z) {
      var a = 0.5 + 0.5 * Math.sin(z * 0.021 + 0.4);
      var b = 0.5 + 0.5 * Math.sin(z * 0.0093 + 2.0);
      return 7.0 + 3.4 * a * a * (3.0 - 2.0 * a) + 1.4 * b;
    };
  function forkZone(z) {
    var t = clamp(0.5 + 0.5 * Math.sin(z * 0.017 + 1.2), 0, 1);
    return smoothstep(0.58, 0.86, t);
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

  /**
   * CPU copy of the terrain height in the app's terrain vertex shader.
   * Used only at placement / recycle time so props sit on floor edges & walls.
   */
  function terrainHeight(wx, wz) {
    var dx = Math.abs(wx - canyonCenter(wz));
    var hw = corridorHalf(wz);
    var t = Math.max(0, (dx - hw) / 8);
    var tLump = clamp(t, 0, 1.4);
    var lumps = Math.sin(wz * 0.16 + wx * 0.24 + 0.6) * 1.1 * tLump
              + Math.sin(wz * 0.071 - wx * 0.33 + 2.1) * 1.6 * tLump;
    var ridge = t * Math.sqrt(t) * (
      11 + 2.4 * Math.sin(wz * 0.07 + wx * 0.11) + 1.3 * Math.sin(wz * 0.031 - 0.7) + lumps
    );
    var floorMask = 1 - smoothstep(hw - 0.8, hw + 2.4, dx);
    var dune = Math.sin(wz * 0.23 + wx * 0.42) * 0.16 + Math.sin(wz * 0.11 - wx * 0.65) * 0.11;
    var fork = forkZone(wz);
    var mx = dx / 2.7;
    var m2 = mx * mx;
    var median = 1.5 * fork * Math.exp(-m2 * m2) * floorMask;
    var fx = (dx - 4.4) / 1.35;
    var forkChannels = -0.3 * fork * Math.exp(-fx * fx);
    var riverBed = -0.42 * Math.exp(-dx * dx * 0.3) * (1 - fork * 0.92);
    return ridge + dune * floorMask + riverBed + median + forkChannels;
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

  // ---------- Shared distance fog (injected into MeshBasicMaterial) ----------
  var fogNear = { value: 52 };
  var fogFar = { value: 195 };
  var fogColor = { value: colors.horizon };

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
    "  // Same soft two-step gouache light as the Kite scout hull.",
    "  float lit = smoothstep(-0.30, 0.50, ndl);",
    "  vec3 col = mix(vCol * uShade, vCol, lit);",
    "  col = mix(col, vCol * 1.08 + vec3(0.035, 0.03, 0.02), smoothstep(0.45, 0.90, ndl) * 0.5);",
    "  // Thin warm ink edge at grazing angles for painted silhouettes.",
    "  float rim = pow(1.0 - clamp(abs(dot(n, normalize(-vView))), 0.0, 1.0), 2.0);",
    "  col = mix(col, uInk, smoothstep(0.5, 0.92, rim) * uRimInk);",
    "  col += vCol * uGlow * 0.16;",
    "  col = mix(col, uFogColor, vFog);",
    "  gl_FragColor = vec4(col, 1.0);",
    "}",
  ].join("\n");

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
      },
      vertexShader: ECO_VERT,
      fragmentShader: ECO_FRAG,
      side: THREE.DoubleSide,
      fog: false,
    });
  }

  var foliageMat = makeGouacheMaterial({ rimInk: 0.34 });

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
    "  gl_PointSize = min(gl_PointSize, 86.0 * uPixelRatio);",
    "  vFade = 1.0 - smoothstep(75.0, 190.0, dist);",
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
  var bellGeo = buildJellyBell();
  var jellyTendrilData = buildJellyTendrils();
  var tuftGeo = buildTuftGeometry();
  var fernGeo = buildFernGeometry();
  var rockGeo = buildRockGeometry();

  // ---------- Prop counts (60 recycled set-dressing props total) ----------
  var FAN_A_COUNT = 12;
  var FAN_B_COUNT = 8;
  var MUSHROOM_COUNT = 22;
  var ROOT_COUNT = 6;
  var VINE_COUNT = 18;
  var TUFT_COUNT = 90;
  var FERN_COUNT = 20;
  var ROCK_COUNT = 26;
  var JELLY_COUNT = 6;
  var FREE_GLOW_COUNT = 12;
  var SPORE_COUNT = 220;

  // Halo-point bookkeeping. Each prop owns a contiguous slice of these arrays.
  var glowRoleData = [];
  var glowSizeData = [];
  var glowPhaseData = [];

  function addGlow(role, size) {
    glowRoleData.push(role);
    glowSizeData.push(size);
    glowPhaseData.push(rand(0, Math.PI * 2));
  }

  function makeFanProps(count, variant, fanGeoData) {
    var arr = [];
    var scaleMul = variant === 1 ? 1.12 : 1.0;
    for (var i = 0; i < count; i++) {
      var home = {
        localZ: rand(-6, -155),
        side: rand(0, 1) < 0.5 ? -1 : 1,
        edge: rand(0.5, 5.8),
        scale: rand(1.05, 2.8) * scaleMul,
        rotY: 0,
        rotZ: rand(-0.1, 0.1),
        phase: rand(0, Math.PI * 2),
      };
      home.rotY = (home.side > 0 ? -Math.PI / 2 : Math.PI / 2) + rand(-0.24, 0.24);
      var role = rand(0, 1) < 0.55 ? 0 : 1;
      var p = {
        home: home,
        wz: home.localZ,
        side: home.side,
        edge: home.edge,
        scale: home.scale,
        scaleMul: scaleMul,
        rotY: home.rotY,
        rotZ: home.rotZ,
        phase: home.phase,
        anchors: fanGeoData.anchors,
        glowStart: glowRoleData.length,
        glowCount: fanGeoData.anchors.length,
      };
      p.dx = corridorHalf(p.wz) + p.edge;
      p.x = canyonCenter(p.wz) + p.side * p.dx;
      p.y = terrainHeight(p.x, p.wz) - 0.3;
      for (var k = 0; k < p.glowCount; k++) {
        addGlow(role, 1.3 + k * 0.7);
      }
      arr.push(p);
    }
    return arr;
  }

  function makeMushroomProps(count, anchors) {
    var arr = [];
    for (var i = 0; i < count; i++) {
      var home = {
        localZ: rand(-5, -150),
        side: rand(0, 1) < 0.5 ? -1 : 1,
        edge: rand(0.5, 6.2),
        scale: rand(0.85, 1.95),
        rotY: rand(0, Math.PI * 2),
        phase: rand(0, Math.PI * 2),
      };
      var role = rand(0, 1) < 0.45 ? 0 : (rand(0, 1) < 0.5 ? 1 : 2);
      var p = {
        home: home,
        wz: home.localZ,
        side: home.side,
        edge: home.edge,
        scale: home.scale,
        rotY: home.rotY,
        phase: home.phase,
        role: role,
        anchors: anchors,
        glowStart: glowRoleData.length,
        glowCount: anchors.length,
      };
      p.dx = corridorHalf(p.wz) + p.edge;
      p.x = canyonCenter(p.wz) + p.side * p.dx;
      p.y = terrainHeight(p.x, p.wz) - 0.25;
      for (var k = 0; k < p.glowCount; k++) {
        addGlow(role, 1.5 + rand(0, 0.9));
      }
      arr.push(p);
    }
    return arr;
  }

  function makeRootProps(count, anchors) {
    var arr = [];
    for (var i = 0; i < count; i++) {
      var home = {
        localZ: rand(-20, -180),
        scale: rand(0.95, 1.2),
        rotY: rand(-0.18, 0.18),
        phase: rand(0, Math.PI * 2),
      };
      var role = rand(0, 1) < 0.5 ? 0 : 1;
      var p = {
        home: home,
        wz: home.localZ,
        scale: home.scale,
        rotY: home.rotY,
        phase: home.phase,
        anchors: anchors,
        glowStart: glowRoleData.length,
        glowCount: anchors.length,
      };
      p.x = canyonCenter(p.wz);
      p.y = 0;
      for (var k = 0; k < p.glowCount; k++) {
        addGlow(k % 2 === 0 ? role : 2, 2.2 + k * 0.25);
      }
      arr.push(p);
    }
    return arr;
  }

  function makeVineProps(count, anchors) {
    var arr = [];
    for (var i = 0; i < count; i++) {
      var home = {
        localZ: rand(-5, -150),
        side: rand(0, 1) < 0.5 ? -1 : 1,
        edge: rand(0.4, 5.2),
        topY: rand(14.0, 20.0),
        scale: rand(0.8, 1.6),
        rotY: rand(0, Math.PI * 2),
        rotZ: rand(-0.08, 0.08),
        phase: rand(0, Math.PI * 2),
      };
      var role = rand(0, 1) < 0.6 ? 2 : 0;
      var p = {
        home: home,
        wz: home.localZ,
        side: home.side,
        edge: home.edge,
        topY: home.topY,
        scale: home.scale,
        rotY: home.rotY,
        rotZ: home.rotZ,
        phase: home.phase,
        anchors: anchors,
        glowStart: glowRoleData.length,
        glowCount: anchors.length,
      };
      p.dx = corridorHalf(p.wz) + p.edge;
      p.x = canyonCenter(p.wz) + p.side * p.dx;
      p.y = p.topY;
      for (var k = 0; k < p.glowCount; k++) {
        addGlow(role, 1.8 + k * 0.5);
      }
      arr.push(p);
    }
    return arr;
  }

  function makeJellyProps(count, anchors) {
    var arr = [];
    for (var i = 0; i < count; i++) {
      var home = {
        localZ: rand(-8, -135),
        side: rand(0, 1) < 0.5 ? -1 : 1,
        edge: rand(0.9, 2.4),
        baseY: rand(3.5, 13.6),
        scale: rand(0.8, 1.4),
        phase: rand(0, Math.PI * 2),
      };
      var role = rand(0, 1) < 0.55 ? 2 : 0;
      var p = {
        home: home,
        wz: home.localZ,
        side: home.side,
        edge: home.edge,
        baseY: home.baseY,
        scale: home.scale,
        phase: home.phase,
        role: role,
        anchors: anchors,
        glowStart: glowRoleData.length,
        glowCount: 3,
      };
      p.dx = corridorHalf(p.wz) - p.edge;
      p.x = canyonCenter(p.wz) + p.side * p.dx;
      p.y = p.baseY;
      addGlow(2, 3.4);
      addGlow(role, 1.3);
      addGlow(role, 1.3);
      arr.push(p);
    }
    return arr;
  }

  function makeFreeGlows(count) {
    var arr = [];
    for (var i = 0; i < count; i++) {
      var home = {
        localZ: rand(-10, -170),
        dx: rand(-1, 1),
        y: rand(14.0, 20.0),
        amp: rand(0.4, 1.2),
        phase: rand(0, Math.PI * 2),
      };
      var role = rand(0, 1) < 0.6 ? 2 : 0;
      var p = {
        home: home,
        wz: home.localZ,
        dx: home.dx,
        y: home.y,
        amp: home.amp,
        phase: home.phase,
        role: role,
        glowIndex: glowRoleData.length,
      };
      addGlow(role, rand(3.2, 5.8));
      arr.push(p);
    }
    return arr;
  }

  function placeGround(p) {
    var hw = corridorHalf(p.wz);
    var inner = p.kind === 2 ? 3.0 : 2.6;
    p.dx = inner + p.edge * Math.max(0.6, hw + 1.1 - inner);
    p.x = canyonCenter(p.wz) + p.side * p.dx;
    p.y = terrainHeight(p.x, p.wz) - (p.kind === 2 ? 0.2 * p.scale : 0.02);
  }

  function makeGroundProps(count, kind) {
    var arr = [];
    for (var i = 0; i < count; i++) {
      var home = {
        localZ: rand(-4, -165),
        side: rand(0, 1) < 0.5 ? -1 : 1,
        edge: rand(0.02, 0.98),
        scale: kind === 2 ? rand(0.45, 1.15) : (kind === 1 ? rand(0.7, 1.4) : rand(0.7, 1.45)),
        rotY: rand(0, Math.PI * 2),
        phase: rand(0, Math.PI * 2),
      };
      var p = {
        kind: kind,
        home: home,
        wz: home.localZ,
        side: home.side,
        edge: home.edge,
        scale: home.scale,
        rotY: home.rotY,
        phase: home.phase,
      };
      placeGround(p);
      arr.push(p);
    }
    return arr;
  }

  var tuftProps = makeGroundProps(TUFT_COUNT, 0);
  var fernProps = makeGroundProps(FERN_COUNT, 1);
  var rockProps = makeGroundProps(ROCK_COUNT, 2);
  var groundPropsAll = tuftProps.concat(fernProps, rockProps);

  var fanAProps = makeFanProps(FAN_A_COUNT, 0, fanAData);
  var fanBProps = makeFanProps(FAN_B_COUNT, 1, fanBData);
  var mushroomProps = makeMushroomProps(MUSHROOM_COUNT, mushroomAnchors);
  var rootProps = makeRootProps(ROOT_COUNT, archData.anchors);
  var vineProps = makeVineProps(VINE_COUNT, vineData.anchors);
  var jellyProps = makeJellyProps(JELLY_COUNT, [
    new THREE.Vector3(0, 0.22, 0),
    jellyTendrilData.anchors[0],
    jellyTendrilData.anchors[1],
  ]);
  var freeGlows = makeFreeGlows(FREE_GLOW_COUNT);

  // ---------- Instanced meshes ----------
  function makeInstanced(geo, mat, count) {
    var mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  }

  var fanAMesh = makeInstanced(fanAData.geo, foliageMat, FAN_A_COUNT);
  var fanBMesh = makeInstanced(fanBData.geo, foliageMat, FAN_B_COUNT);
  var stemMesh = makeInstanced(stemGeo, foliageMat, MUSHROOM_COUNT);
  var capMesh = makeInstanced(capGeo, glowCapMat, MUSHROOM_COUNT);
  var rootMesh = makeInstanced(archData.geo, foliageMat, ROOT_COUNT);
  var vineMesh = makeInstanced(vineData.geo, foliageMat, VINE_COUNT);
  var bellMesh = makeInstanced(bellGeo, jellyMat, JELLY_COUNT);
  var tendrilMesh = makeInstanced(jellyTendrilData.geo, tendrilMat, JELLY_COUNT);
  var tuftMesh = makeInstanced(tuftGeo, foliageMat, TUFT_COUNT);
  var fernMesh = makeInstanced(fernGeo, foliageMat, FERN_COUNT);
  var rockMesh = makeInstanced(rockGeo, foliageMat, ROCK_COUNT);

  // Ink hull companions (same matrices, written in the update loops).
  var stemInk = makeInstanced(stemGeo, inkThinMat, MUSHROOM_COUNT);
  var capInk = makeInstanced(capGeo, inkThinMat, MUSHROOM_COUNT);
  var rootInk = makeInstanced(archData.geo, inkRootMat, ROOT_COUNT);
  var rockInk = makeInstanced(rockGeo, inkRockMat, ROCK_COUNT);

  function initShades(mesh, count) {
    for (var i = 0; i < count; i++) {
      var shade = rand(0.78, 1.08);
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

  initShades(fanAMesh, FAN_A_COUNT);
  initShades(fanBMesh, FAN_B_COUNT);
  initShades(stemMesh, MUSHROOM_COUNT);
  initShades(rootMesh, ROOT_COUNT);
  initShades(vineMesh, VINE_COUNT);
  initShades(tuftMesh, TUFT_COUNT);
  initShades(fernMesh, FERN_COUNT);
  initShades(rockMesh, ROCK_COUNT);
  initWhite(capMesh, MUSHROOM_COUNT);
  initWhite(bellMesh, JELLY_COUNT);
  initWhite(tendrilMesh, JELLY_COUNT);

  // ---------- Halo / glow point cloud ----------
  var glowCount = glowRoleData.length;
  var glowPositions = new Float32Array(glowCount * 3);
  var glowGeo = new THREE.BufferGeometry();
  var glowPosAttr = new THREE.BufferAttribute(glowPositions, 3);
  glowPosAttr.setUsage(THREE.DynamicDrawUsage);
  glowGeo.setAttribute("position", glowPosAttr);
  glowGeo.setAttribute("aSize", new THREE.Float32BufferAttribute(glowSizeData, 1));
  glowGeo.setAttribute("aRole", new THREE.Float32BufferAttribute(glowRoleData, 1));
  glowGeo.setAttribute("aPhase", new THREE.Float32BufferAttribute(glowPhaseData, 1));

  var glowMat = makePointMaterial(0.9, 1.0);
  var glowPoints = new THREE.Points(glowGeo, glowMat);
  glowPoints.frustumCulled = false;
  glowPoints.renderOrder = 3;
  group.add(glowPoints);

  // ---------- Drifting pollen / spore motes ----------
  var sporeProps = [];
  var sporePositions = new Float32Array(SPORE_COUNT * 3);
  var sporeSizes = new Float32Array(SPORE_COUNT);
  var sporeRoles = new Float32Array(SPORE_COUNT);
  var sporePhases = new Float32Array(SPORE_COUNT);

  for (var si = 0; si < SPORE_COUNT; si++) {
    var shome = {
      localZ: rand(-4, -165),
      dx: rand(-1, 1),
      y: rand(0.4, 16.5),
      amp: rand(0.3, 1.1),
      phase: rand(0, Math.PI * 2),
    };
    sporeProps.push({
      home: shome,
      wz: shome.localZ,
      dx: shome.dx,
      y: shome.y,
      amp: shome.amp,
      phase: shome.phase,
    });
    sporeSizes[si] = rand(0.28, 0.75);
    sporeRoles[si] = rand(0, 1) < 0.75 ? 2 : 0;
    sporePhases[si] = rand(0, Math.PI * 2);
  }

  var sporeGeo = new THREE.BufferGeometry();
  var sporePosAttr = new THREE.BufferAttribute(sporePositions, 3);
  sporePosAttr.setUsage(THREE.DynamicDrawUsage);
  sporeGeo.setAttribute("position", sporePosAttr);
  sporeGeo.setAttribute("aSize", new THREE.BufferAttribute(sporeSizes, 1));
  sporeGeo.setAttribute("aRole", new THREE.BufferAttribute(sporeRoles, 1));
  sporeGeo.setAttribute("aPhase", new THREE.BufferAttribute(sporePhases, 1));

  var sporeMat = makePointMaterial(0.45, 0.75);
  var sporePoints = new THREE.Points(sporeGeo, sporeMat);
  sporePoints.frustumCulled = false;
  sporePoints.renderOrder = 2;
  group.add(sporePoints);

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

  function updateFanGroup(mesh, props, time, scroll) {
    for (var i = 0; i < props.length; i++) {
      var p = props[i];
      var lz = p.wz + scroll;
      if (lz > 16) {
        p.wz -= rand(70, 150);
        p.side = rand(0, 1) < 0.5 ? -1 : 1;
        p.edge = rand(0.5, 5.8);
        p.dx = corridorHalf(p.wz) + p.edge;
        p.scale = rand(1.05, 2.8) * p.scaleMul;
        p.rotY = (p.side > 0 ? -Math.PI / 2 : Math.PI / 2) + rand(-0.24, 0.24);
        p.rotZ = rand(-0.1, 0.1);
        p.phase = rand(0, Math.PI * 2);
        p.x = canyonCenter(p.wz) + p.side * p.dx;
        p.y = terrainHeight(p.x, p.wz) - 0.3;
        lz = p.wz + scroll;
      }
      dummy.position.set(p.x, p.y, lz);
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

  function updateMushrooms(stem, cap, stemInkM, capInkM, props, time, scroll) {
    for (var i = 0; i < props.length; i++) {
      var p = props[i];
      var lz = p.wz + scroll;
      if (lz > 16) {
        p.wz -= rand(60, 130);
        p.side = rand(0, 1) < 0.5 ? -1 : 1;
        p.edge = rand(0.5, 6.2);
        p.dx = corridorHalf(p.wz) + p.edge;
        p.scale = rand(0.85, 1.95);
        p.rotY = rand(0, Math.PI * 2);
        p.phase = rand(0, Math.PI * 2);
        p.x = canyonCenter(p.wz) + p.side * p.dx;
        p.y = terrainHeight(p.x, p.wz) - 0.25;
        lz = p.wz + scroll;
      }
      var s = p.scale * (1 + 0.012 * Math.sin(time * 1.1 + p.phase));
      dummy.position.set(p.x, p.y, lz);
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

  function updateRoots(mesh, inkMesh, props, time, scroll) {
    for (var i = 0; i < props.length; i++) {
      var p = props[i];
      var lz = p.wz + scroll;
      if (lz > 16) {
        p.wz -= rand(90, 170);
        p.scale = rand(0.95, 1.2);
        p.rotY = rand(-0.18, 0.18);
        p.phase = rand(0, Math.PI * 2);
        p.x = canyonCenter(p.wz);
        p.y = 0;
        lz = p.wz + scroll;
      }
      dummy.position.set(p.x, p.y, lz);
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

  function updateVines(mesh, props, time, scroll) {
    for (var i = 0; i < props.length; i++) {
      var p = props[i];
      var lz = p.wz + scroll;
      if (lz > 16) {
        p.wz -= rand(60, 130);
        p.side = rand(0, 1) < 0.5 ? -1 : 1;
        p.edge = rand(0.4, 5.2);
        p.dx = corridorHalf(p.wz) + p.edge;
        p.topY = rand(14.0, 20.0);
        p.scale = rand(0.8, 1.6);
        p.rotY = rand(0, Math.PI * 2);
        p.rotZ = rand(-0.08, 0.08);
        p.phase = rand(0, Math.PI * 2);
        p.x = canyonCenter(p.wz) + p.side * p.dx;
        p.y = p.topY;
        lz = p.wz + scroll;
      }
      dummy.position.set(p.x, p.y, lz);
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

  function updateJellies(bell, tendril, props, time, scroll, shipX, shipY, started, flow) {
    for (var i = 0; i < props.length; i++) {
      var p = props[i];
      var lz = p.wz + scroll;
      if (lz > 16) {
        p.wz -= rand(50, 110);
        p.side = rand(0, 1) < 0.5 ? -1 : 1;
        p.edge = rand(0.9, 2.4);
        p.dx = corridorHalf(p.wz) - p.edge;
        p.baseY = rand(3.5, 13.6);
        p.scale = rand(0.8, 1.4);
        p.phase = rand(0, Math.PI * 2);
        p.x = canyonCenter(p.wz) + p.side * p.dx;
        p.y = p.baseY;
        lz = p.wz + scroll;
      }
      var bobAmp = started ? 0.55 : 0.35;
      var bob = Math.sin(time * 0.9 + p.phase) * bobAmp;
      var sway = Math.sin(time * 0.5 + p.phase * 1.3) * 0.35;
      var pulse = 1 + Math.sin(time * 1.6 + p.phase) * 0.08;
      var px = p.x + sway;
      var py = p.baseY + bob;
      if (started) {
        var ddx = p.x - shipX;
        var ddy = p.baseY - shipY;
        var d2 = ddx * ddx + ddy * ddy;
        var near = d2 < 49 ? 1 - d2 / 49 : 0;
        var push = near * near;
        px += (ddx >= 0 ? 1 : -1) * push * 0.7;
        py += push * 0.55;
      }
      dummy.position.set(px, py, lz);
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

  function updateGround(mesh, inkMesh, props, time, scroll) {
    for (var i = 0; i < props.length; i++) {
      var p = props[i];
      var lz = p.wz + scroll;
      if (lz > 16) {
        p.wz -= rand(35, 115);
        p.side = rand(0, 1) < 0.5 ? -1 : 1;
        p.edge = rand(0.02, 0.98);
        p.scale = p.kind === 2 ? rand(0.45, 1.15) : (p.kind === 1 ? rand(0.7, 1.4) : rand(0.7, 1.45));
        p.rotY = rand(0, Math.PI * 2);
        p.phase = rand(0, Math.PI * 2);
        placeGround(p);
        lz = p.wz + scroll;
      }
      var s = p.scale;
      var sway = p.kind === 2 ? 0 : Math.sin(time * 0.8 + p.phase) * 0.045;
      dummy.position.set(p.x, p.y, lz);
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

  function updateGlowColors(mesh, props, time) {
    if (!mesh.instanceColor) return;
    var arr = mesh.instanceColor.array;
    for (var i = 0; i < props.length; i++) {
      var p = props[i];
      var col = p.role === 0 ? colors.accent : (p.role === 1 ? colors.secondary : colors.orb);
      var pulse = 0.82 + 0.18 * Math.sin(time * 1.2 + p.phase);
      arr[i * 3] = col.r * pulse;
      arr[i * 3 + 1] = col.g * pulse;
      arr[i * 3 + 2] = col.b * pulse;
    }
    mesh.instanceColor.needsUpdate = true;
  }

  function applyReset(scroll) {
    var i, p;
    for (i = 0; i < fanAProps.length; i++) {
      p = fanAProps[i];
      p.wz = p.home.localZ - scroll;
      p.side = p.home.side;
      p.edge = p.home.edge;
      p.dx = corridorHalf(p.wz) + p.edge;
      p.scale = p.home.scale;
      p.rotY = p.home.rotY;
      p.rotZ = p.home.rotZ;
      p.phase = p.home.phase;
      p.x = canyonCenter(p.wz) + p.side * p.dx;
      p.y = terrainHeight(p.x, p.wz) - 0.3;
    }
    for (i = 0; i < fanBProps.length; i++) {
      p = fanBProps[i];
      p.wz = p.home.localZ - scroll;
      p.side = p.home.side;
      p.edge = p.home.edge;
      p.dx = corridorHalf(p.wz) + p.edge;
      p.scale = p.home.scale;
      p.rotY = p.home.rotY;
      p.rotZ = p.home.rotZ;
      p.phase = p.home.phase;
      p.x = canyonCenter(p.wz) + p.side * p.dx;
      p.y = terrainHeight(p.x, p.wz) - 0.3;
    }
    for (i = 0; i < mushroomProps.length; i++) {
      p = mushroomProps[i];
      p.wz = p.home.localZ - scroll;
      p.side = p.home.side;
      p.edge = p.home.edge;
      p.dx = corridorHalf(p.wz) + p.edge;
      p.scale = p.home.scale;
      p.rotY = p.home.rotY;
      p.phase = p.home.phase;
      p.x = canyonCenter(p.wz) + p.side * p.dx;
      p.y = terrainHeight(p.x, p.wz) - 0.25;
    }
    for (i = 0; i < rootProps.length; i++) {
      p = rootProps[i];
      p.wz = p.home.localZ - scroll;
      p.scale = p.home.scale;
      p.rotY = p.home.rotY;
      p.phase = p.home.phase;
      p.x = canyonCenter(p.wz);
      p.y = 0;
    }
    for (i = 0; i < vineProps.length; i++) {
      p = vineProps[i];
      p.wz = p.home.localZ - scroll;
      p.side = p.home.side;
      p.edge = p.home.edge;
      p.dx = corridorHalf(p.wz) + p.edge;
      p.topY = p.home.topY;
      p.scale = p.home.scale;
      p.rotY = p.home.rotY;
      p.rotZ = p.home.rotZ;
      p.phase = p.home.phase;
      p.x = canyonCenter(p.wz) + p.side * p.dx;
      p.y = p.topY;
    }
    for (i = 0; i < jellyProps.length; i++) {
      p = jellyProps[i];
      p.wz = p.home.localZ - scroll;
      p.side = p.home.side;
      p.edge = p.home.edge;
      p.dx = corridorHalf(p.wz) - p.edge;
      p.baseY = p.home.baseY;
      p.scale = p.home.scale;
      p.phase = p.home.phase;
      p.x = canyonCenter(p.wz) + p.side * p.dx;
      p.y = p.baseY;
    }
    for (i = 0; i < groundPropsAll.length; i++) {
      p = groundPropsAll[i];
      p.wz = p.home.localZ - scroll;
      p.side = p.home.side;
      p.edge = p.home.edge;
      p.scale = p.home.scale;
      p.rotY = p.home.rotY;
      p.phase = p.home.phase;
      placeGround(p);
    }
    for (i = 0; i < freeGlows.length; i++) {
      p = freeGlows[i];
      p.wz = p.home.localZ - scroll;
      p.dx = p.home.dx;
      p.y = p.home.y;
      p.amp = p.home.amp;
      p.phase = p.home.phase;
    }
    for (i = 0; i < sporeProps.length; i++) {
      p = sporeProps[i];
      p.wz = p.home.localZ - scroll;
      p.dx = p.home.dx;
      p.y = p.home.y;
      p.amp = p.home.amp;
      p.phase = p.home.phase;
    }
    activity = 0.8;
    resetPending = false;
  }

  function update(dt, time, scroll, speed, shipX, shipY, started) {
    if (resetPending) applyReset(scroll);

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
    pointPixelRatio.value = dpr;
    fogColor.value = colors.horizon;

    _c.setRGB(1, 1, 1).lerp(colors.accent, 0.045).lerp(colors.secondary, 0.025);
    foliageMat.uniforms.uTint.value.copy(_c);

    glowMat.uniforms.uOpacity.value = 0.82 + activity * 0.16;
    glowMat.uniforms.uSizeScale.value = 0.92 + activity * 0.12;
    sporeMat.uniforms.uOpacity.value = 0.32 + activity * 0.22;
    sporeMat.uniforms.uSizeScale.value = 0.8 + activity * 0.2;

    updateFanGroup(fanAMesh, fanAProps, time, scroll);
    updateFanGroup(fanBMesh, fanBProps, time, scroll);
    updateMushrooms(stemMesh, capMesh, stemInk, capInk, mushroomProps, time, scroll);
    updateRoots(rootMesh, rootInk, rootProps, time, scroll);
    updateVines(vineMesh, vineProps, time, scroll);
    updateJellies(bellMesh, tendrilMesh, jellyProps, time, scroll, shipX, shipY, started, flow);
    updateGround(tuftMesh, null, tuftProps, time, scroll);
    updateGround(fernMesh, null, fernProps, time, scroll);
    updateGround(rockMesh, rockInk, rockProps, time, scroll);

    // Overhead drifting spore blooms (free halo points).
    for (var i = 0; i < freeGlows.length; i++) {
      var f = freeGlows[i];
      var flz = f.wz + scroll;
      if (flz > 16) {
        f.wz -= rand(70, 150);
        f.dx = rand(-1, 1);
        f.y = rand(14.0, 20.0);
        f.amp = rand(0.4, 1.2);
        f.phase = rand(0, Math.PI * 2);
      }
      var fspan = corridorHalf(f.wz) + 2.0;
      var fx = canyonCenter(f.wz) + f.dx * fspan + Math.sin(time * 0.25 + f.phase) * f.amp;
      var fy = f.y + Math.sin(time * 0.5 + f.phase * 1.3) * f.amp * 0.6;
      var fo = f.glowIndex * 3;
      glowPositions[fo] = fx;
      glowPositions[fo + 1] = fy;
      glowPositions[fo + 2] = f.wz + scroll;
    }

    // Pollen / spore motes.
    for (var s = 0; s < sporeProps.length; s++) {
      var sp = sporeProps[s];
      var slz = sp.wz + scroll;
      if (slz > 18) {
        sp.wz -= rand(60, 130);
        sp.dx = rand(-1, 1);
        sp.y = rand(0.4, 16.5);
        sp.amp = rand(0.3, 1.1);
        sp.phase = rand(0, Math.PI * 2);
      }
      var sspan = corridorHalf(sp.wz) + 3.0;
      var sx = canyonCenter(sp.wz) + sp.dx * sspan + Math.sin(time * 0.35 + sp.phase) * sp.amp;
      var sy = sp.y + Math.sin(time * 0.5 + sp.phase * 1.7) * sp.amp * 0.6;
      sporePositions[s * 3] = sx;
      sporePositions[s * 3 + 1] = sy;
      sporePositions[s * 3 + 2] = sp.wz + scroll;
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

  // Keep particle point sizes in step with the renderer's adaptive pixel ratio.
  function setPixelRatio(r) {
    if (typeof r === "number" && r > 0) dpr = Math.min(r, 2);
  }

  // Initialise instance matrices and point positions before the first render.
  update(0, 0, 0, 12, canyonCenter(0), 4.6, false);

  return {
    group: group,
    update: update,
    reset: reset,
    setPixelRatio: setPixelRatio,
  };
}
