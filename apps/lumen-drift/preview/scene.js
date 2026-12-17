// Art-direction preview scene: one floating mossy slab with alien flora,
// sky creatures and a selectable hero craft, rendered in three ink/cel kits.
// Everything is procedural Three.js geometry; kits.js drives all colours.

import * as THREE from "../three.module.min.js";
import { buildGeometries } from "./geometries.js?v=3102a78b15";

export function buildScene(glowTexture) {
  "use strict";

  const geo = buildGeometries(THREE);
  const root = new THREE.Group();

  // ---------- material registries ----------
  const toonSpecs = [];   // { mat, spec }
  const inkSpecs = [];    // { mat, scale }
  const basicSpecs = [];  // { mat, key, opacityKey, opacityMul }
  const glowItems = [];   // additive sprites that pulse and recolour
  const capMeshes = [];   // mushroom caps switch to unlit in night kit
  const smoothCache = new WeakMap();

  function clamp(v, a, b) {
    return v < a ? a : (v > b ? b : v);
  }
  function seeded(i) {
    const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  // ---------- shaders ----------
  const TOON_VERT = [
    "uniform vec3 uGradDir;",
    "uniform float uGradMin;",
    "uniform float uGradMax;",
    "varying vec3 vNormalV;",
    "varying vec3 vViewDir;",
    "varying float vGrad;",
    "void main() {",
    "  vec4 worldPos = modelMatrix * vec4(position, 1.0);",
    "  vec4 mv = viewMatrix * worldPos;",
    "  vNormalV = normalize(normalMatrix * normal);",
    "  vViewDir = normalize(-mv.xyz);",
    "  vGrad = clamp((dot(position, uGradDir) - uGradMin) / max(uGradMax - uGradMin, 0.0001), 0.0, 1.0);",
    "  gl_Position = projectionMatrix * mv;",
    "}",
  ].join("\n");

  const TOON_FRAG = [
    "uniform vec3 uColorA;",
    "uniform vec3 uColorB;",
    "uniform vec3 uShade;",
    "uniform vec3 uRim;",
    "uniform float uRimAmt;",
    "uniform float uSoft;",
    "varying vec3 vNormalV;",
    "varying vec3 vViewDir;",
    "varying float vGrad;",
    "void main() {",
    "  vec3 n = normalize(vNormalV);",
    "  vec3 v = normalize(vViewDir);",
    "  vec3 base = mix(uColorA, uColorB, vGrad);",
    "  float ndl = dot(n, normalize(vec3(-0.38, 0.82, 0.42)));",
    "  float rim = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.2);",
    "  vec3 col;",
    "  if (uSoft < 0.5) {",
    "    float lit = smoothstep(0.04, 0.12, ndl);",
    "    float high = smoothstep(0.54, 0.62, ndl);",
    "    col = mix(base * uShade, base, lit);",
    "    col = mix(col, base * 1.10 + vec3(0.045), high * 0.5);",
    "    col += uRim * rim * uRimAmt;",
    "  } else {",
    "    float lit = smoothstep(-0.30, 0.50, ndl);",
    "    col = mix(base * uShade, base, lit);",
    "    col = mix(col, base * 1.10 + vec3(0.04), smoothstep(0.45, 0.90, ndl) * 0.55);",
    "    col += uRim * rim * uRimAmt;",
    "  }",
    "  gl_FragColor = vec4(col, 1.0);",
    "}",
  ].join("\n");

  const INK_VERT = [
    "uniform float uThick;",
    "void main() {",
    "  vec3 p = position + normalize(normal) * uThick;",
    "  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);",
    "}",
  ].join("\n");

  const INK_FRAG = [
    "uniform vec3 uInk;",
    "void main() {",
    "  gl_FragColor = vec4(uInk, 1.0);",
    "}",
  ].join("\n");

  // ---------- material / mesh helpers ----------
  function toonMaterial(spec) {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uColorA: { value: new THREE.Color() },
        uColorB: { value: new THREE.Color() },
        uShade: { value: new THREE.Color() },
        uRim: { value: new THREE.Color() },
        uRimAmt: { value: 0.1 },
        uSoft: { value: 0.0 },
        uGradDir: { value: spec.dir ? spec.dir.clone() : new THREE.Vector3(0, 1, 0) },
        uGradMin: { value: spec.min !== undefined ? spec.min : 0.0 },
        uGradMax: { value: spec.max !== undefined ? spec.max : 1.0 },
      },
      vertexShader: TOON_VERT,
      fragmentShader: TOON_FRAG,
      side: spec.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    });
    toonSpecs.push({ mat: mat, spec: spec });
    return mat;
  }

  // Averaged, weld-by-position normals so the inverted ink hull stays
  // connected around hard edges on extruded shapes (wings, fans, cap).
  function smoothNormalGeometry(geometry) {
    let cached = smoothCache.get(geometry);
    if (cached) return cached;
    const g = geometry.clone();
    const pos = g.attributes.position;
    const index = g.index;
    const acc = {};
    function keyOf(i) {
      return Math.round(pos.getX(i) * 1000) + "," + Math.round(pos.getY(i) * 1000) + "," + Math.round(pos.getZ(i) * 1000);
    }
    function addTri(a, b, c) {
      const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a);
      const bx = pos.getX(b), by = pos.getY(b), bz = pos.getZ(b);
      const cx = pos.getX(c), cy = pos.getY(c), cz = pos.getZ(c);
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const keys = [keyOf(a), keyOf(b), keyOf(c)];
      for (let k = 0; k < 3; k++) {
        const entry = acc[keys[k]] || (acc[keys[k]] = [0, 0, 0]);
        entry[0] += nx; entry[1] += ny; entry[2] += nz;
      }
    }
    if (index) {
      for (let i = 0; i < index.count; i += 3) addTri(index.getX(i), index.getX(i + 1), index.getX(i + 2));
    } else {
      for (let i = 0; i < pos.count; i += 3) addTri(i, i + 1, i + 2);
    }
    const normals = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const entry = acc[keyOf(i)] || [0, 1, 0];
      const len = Math.sqrt(entry[0] * entry[0] + entry[1] * entry[1] + entry[2] * entry[2]) || 1;
      normals[i * 3] = entry[0] / len;
      normals[i * 3 + 1] = entry[1] / len;
      normals[i * 3 + 2] = entry[2] / len;
    }
    g.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    smoothCache.set(geometry, g);
    return g;
  }

  function addInk(mesh, inkScale) {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uInk: { value: new THREE.Color(0x20160f) },
        uThick: { value: 0.05 * inkScale },
      },
      vertexShader: INK_VERT,
      fragmentShader: INK_FRAG,
      side: THREE.BackSide,
    });
    inkSpecs.push({ mat: mat, scale: inkScale });
    const shell = new THREE.Mesh(smoothNormalGeometry(mesh.geometry), mat);
    mesh.add(shell);
    return mesh;
  }

  function inkify(mesh, inkScale) {
    if (!inkScale) return mesh;
    return addInk(mesh, inkScale === true ? 1 : inkScale);
  }

  function toonMesh(geometry, spec, inkScale) {
    const mesh = new THREE.Mesh(geometry, toonMaterial(spec));
    return inkify(mesh, inkScale === undefined ? 1 : inkScale);
  }

  function basicMaterial(key, opts) {
    opts = opts || {};
    const transparent = !!(opts.additive || opts.transparent);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: transparent,
      opacity: 1,
      blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: !transparent,
      side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
      fog: false,
    });
    basicSpecs.push({
      mat: mat,
      key: key,
      opacityKey: opts.opacityKey || null,
      opacityMul: opts.opacityMul !== undefined ? opts.opacityMul : 1,
    });
    return mat;
  }

  function basicMesh(geometry, key, opts) {
    return new THREE.Mesh(geometry, basicMaterial(key, opts));
  }

  function glowSprite(colorKey, scaleKey, scaleMul, opacityKey, opacityMul, pos, pulseAmp, freq, phase) {
    const mat = new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0xffffff,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const sprite = new THREE.Sprite(mat);
    if (pos) sprite.position.set(pos[0], pos[1], pos[2]);
    glowItems.push({
      sprite: sprite,
      colorKey: colorKey,
      scaleKey: scaleKey || null,
      scaleMul: scaleMul !== undefined ? scaleMul : 1,
      opacityKey: opacityKey || null,
      opacityMul: opacityMul !== undefined ? opacityMul : 1,
      pulseAmp: pulseAmp || 0,
      freq: freq || 1.7,
      phase: phase || 0,
      base: 1,
    });
    return sprite;
  }

  function tubeFromPoints(points, radius, material, segments, closed) {
    const vecs = points.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); });
    const curve = new THREE.CatmullRomCurve3(vecs, !!closed);
    return new THREE.Mesh(new THREE.TubeGeometry(curve, segments || 14, radius, 5, !!closed), material);
  }

  // Mirror a geometry across X while keeping outward winding + normals.
  function mirrorGeometryX(geometry) {
    const g = geometry.clone();
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setX(i, -pos.getX(i));
    if (g.index) {
      const idx = g.index.array;
      for (let i = 0; i < idx.length; i += 3) {
        const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t;
      }
      g.index.needsUpdate = true;
    } else {
      for (const name in g.attributes) {
        const attr = g.attributes[name];
        const size = attr.itemSize;
        const arr = attr.array;
        for (let i = 0; i < attr.count; i += 3) {
          const a = (i + 1) * size, b = (i + 2) * size;
          for (let k = 0; k < size; k++) {
            const tmp = arr[a + k]; arr[a + k] = arr[b + k]; arr[b + k] = tmp;
          }
        }
        attr.needsUpdate = true;
      }
    }
    g.computeVertexNormals();
    return g;
  }

  // ---------- floating slab ----------
  const SLAB_Y = -1.6;
  const slabTopY = function (x, z) {
    const r = Math.sqrt(x * x + z * z) / 1.02;
    return SLAB_Y + geo.slabTop(r) * 0.95 - 0.06;
  };

  const slab = toonMesh(geo.slab, { a: "slabB", b: "slabA", min: -0.82, max: 0.42 }, 1.1);
  slab.position.set(0, SLAB_Y, 0);
  slab.scale.set(1.02, 1.0, 1.02);
  root.add(slab);

  // Hanging ink roots under the slab
  const rootLineMat = basicMaterial("tendril");
  const rootCurves = [
    [[-1.45, -2.12, 0.6], [-1.55, -2.4, 0.64], [-1.38, -2.7, 0.6], [-1.5, -2.96, 0.7]],
    [[-0.5, -2.28, 0.2], [-0.4, -2.55, 0.26], [-0.56, -2.82, 0.16], [-0.46, -3.06, 0.22]],
    [[0.6, -2.24, -0.4], [0.7, -2.48, -0.46], [0.54, -2.72, -0.38], [0.64, -2.92, -0.46]],
    [[1.5, -2.12, 0.5], [1.62, -2.36, 0.56], [1.46, -2.58, 0.5], [1.56, -2.82, 0.58]],
  ];
  for (const pts of rootCurves) root.add(tubeFromPoints(pts, 0.036, rootLineMat, 16, false));

  // Mossy boulders
  const rockGeo = new THREE.SphereGeometry(0.32, 14, 10);
  const rocks = [
    [-0.7, -0.5, 1.15, 0.55, 0.95, 0.5],
    [0.42, 0.88, 0.85, 0.5, 0.8, -0.4],
    [1.05, -0.2, 0.65, 0.45, 0.7, 1.2],
  ];
  for (const r of rocks) {
    const rock = toonMesh(rockGeo, { a: "slabB", b: "slabA", min: -0.32, max: 0.32 }, 0.85);
    rock.position.set(r[0], slabTopY(r[0], r[1]) + 0.32 * r[3] * 0.42, r[1]);
    rock.scale.set(r[2], r[3], r[4]);
    rock.rotation.y = r[5];
    root.add(rock);
  }

  // ---------- giant ribbed fans ----------
  const fanRibs = [
    [[-0.05, 0.12, 0.042], [-0.16, 0.7, 0.042], [-0.205, 1.5, 0.042], [-0.125, 2.15, 0.042], [0, 2.47, 0.042]],
    [[0, 0.12, 0.045], [0.01, 0.8, 0.045], [0.005, 1.5, 0.045], [0, 2.44, 0.045]],
    [[0.05, 0.12, 0.042], [0.16, 0.7, 0.042], [0.205, 1.5, 0.042], [0.125, 2.15, 0.042], [0, 2.47, 0.042]],
  ];

  function makeFan(size, aKey, bKey, x, z, rotY, phase) {
    const g = new THREE.Group();
    g.position.set(x, slabTopY(x, z) - 0.06, z);
    g.rotation.y = rotY;
    g.scale.setScalar(size);
    const blade = toonMesh(geo.fanBlade, { a: aKey, b: bKey, min: 0, max: 2.5 }, 1.0);
    g.add(blade);
    const ribMat = basicMaterial("tendril");
    for (const pts of fanRibs) g.add(tubeFromPoints(pts, 0.018, ribMat, 14, false));
    const halo = glowSprite("fanTip", null, 1.25, "fanHalo", 1, [0, 2.3, 0.02], 0.14, 1.3, phase);
    g.add(halo);
    root.add(g);
    return g;
  }

  makeFan(0.95, "fanA", "fanB", -1.9, -1.35, 0.34, 0.2);
  makeFan(0.68, "fanB", "fanTip", -1.15, -1.75, -0.26, 1.9);
  makeFan(0.6, "fanA", "fanB", 1.95, -1.55, -0.42, 3.3);

  // ---------- glowing mushroom clusters ----------
  const capBasicMat = basicMaterial("mushCapA");
  const mushrooms = [
    [1.25, 1.45, -1.22, 0.2, 0.0],
    [0.9, 1.9, -0.82, -0.5, 1.3],
    [0.7, 1.08, -0.78, 0.8, 2.4],
    [0.95, 1.78, -1.62, 0.05, 3.1],
    [0.62, -0.38, 1.32, 0.4, 4.0],
    [0.45, -0.68, 1.24, -0.3, 5.1],
  ];

  function makeMushroom(size, x, z, rotY, phase) {
    const g = new THREE.Group();
    g.position.set(x, slabTopY(x, z) - 0.04, z);
    g.rotation.y = rotY;
    g.scale.setScalar(size);
    const stem = toonMesh(geo.stem, { a: "mushStem", b: "mushStem", min: 0, max: 1.2 }, 0.62);
    g.add(stem);
    const capMat = toonMaterial({ a: "mushCapB", b: "mushCapA", min: 0, max: 0.4 });
    const capMesh = inkify(new THREE.Mesh(geo.cap, capMat), 0.8);
    capMesh.position.y = 1.18;
    g.add(capMesh);
    capMeshes.push({ mesh: capMesh, toonMat: capMat });
    const halo = glowSprite("mushCapA", null, 1.3, "mushHalo", 1, [0, 1.36, 0], 0.16, 1.7, phase);
    g.add(halo);
    root.add(g);
    return g;
  }
  for (const m of mushrooms) makeMushroom(m[0], m[1], m[2], m[3], m[4]);

  // ---------- grass tufts ----------
  for (let i = 0; i < 20; i++) {
    const ang = i * 2.399963 + 0.7;
    const rad = 0.55 + Math.sqrt((i + 0.5) / 20) * 1.7;
    const x = Math.cos(ang) * rad * 1.04;
    const z = Math.sin(ang) * rad * 0.95;
    let blocked = false;
    for (const r of rocks) {
      const dx = x - r[0], dz = z - r[1];
      if (dx * dx + dz * dz < 0.36) { blocked = true; break; }
    }
    if (blocked) continue;
    const tuft = toonMesh(geo.tuft, { a: "tuft", b: "tuft", min: -0.2, max: 0.2 }, 0.5);
    const s = 0.7 + seeded(i) * 0.75;
    tuft.position.set(x, slabTopY(x, z) - 0.03, z);
    tuft.scale.set(s, s, s);
    tuft.rotation.y = seeded(i + 7) * 3.1;
    tuft.rotation.z = (seeded(i + 3) - 0.5) * 0.35;
    root.add(tuft);
  }

  // ---------- drifting pollen ----------
  const POLLEN_COUNT = 74;
  const pollenPos = new Float32Array(POLLEN_COUNT * 3);
  for (let i = 0; i < POLLEN_COUNT; i++) {
    pollenPos[i * 3] = (seeded(i * 3 + 1) - 0.5) * 9.2;
    pollenPos[i * 3 + 1] = -2.6 + seeded(i * 3 + 2) * 5.8;
    pollenPos[i * 3 + 2] = -3.0 + seeded(i * 3 + 3) * 6.4;
  }
  const pollenGeo = new THREE.BufferGeometry();
  pollenGeo.setAttribute("position", new THREE.BufferAttribute(pollenPos, 3));
  const pollenMat = new THREE.PointsMaterial({
    map: glowTexture,
    color: 0xffffff,
    size: 0.14,
    transparent: true,
    opacity: 0.6,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
    fog: false,
  });
  const pollen = new THREE.Points(pollenGeo, pollenMat);
  pollen.frustumCulled = false;
  root.add(pollen);

  // ---------- shared hero-craft resources ----------
  const xAxis = new THREE.Vector3(1, 0, 0);
  const negXAxis = new THREE.Vector3(-1, 0, 0);
  const tendrilMat = rootLineMat;
  const veinMat = rootLineMat;
  const seamMat = rootLineMat;
  const glintMat = basicMaterial("glint");
  const antennaTipMat = basicMaterial("antennaTip");
  const engineCoreMat = basicMaterial("engine");
  const engineRingMat = basicMaterial("engineRing", {
    additive: true,
    doubleSide: true,
    opacityKey: "engineGlowOpacity",
    opacityMul: 0.9,
  });
  const wingGlowMat = basicMaterial("wingFilm", { additive: true, doubleSide: true, opacityMul: 0.2 });
  const engineCoreGeo = new THREE.SphereGeometry(0.15, 14, 10);
  const engineRingGeo = new THREE.TorusGeometry(0.3, 0.04, 8, 28);
  const beadGeo = new THREE.SphereGeometry(0.05, 8, 6);
  const glintGeo = new THREE.SphereGeometry(0.05, 8, 6);

  const craftRoot = new THREE.Group();
  craftRoot.position.set(0.0, 0.82, 0.15);
  craftRoot.rotation.set(0.06, 0.62, 0);
  craftRoot.scale.setScalar(0.95);
  root.add(craftRoot);

  // ---------- hero craft A: seed-pod skiff ----------
  const podNode = new THREE.Group();
  craftRoot.add(podNode);

  const hullGroup = new THREE.Group();
  hullGroup.scale.set(1.12, 0.64, 1.0);
  podNode.add(hullGroup);
  hullGroup.add(toonMesh(geo.hull, { a: "hullB", b: "hullA", min: -0.56, max: 0.56 }, 1.25));

  const podSeams = [[0.566, -0.12], [0.526, 0.42], [0.426, -0.68]];
  for (const s of podSeams) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(s[0], 0.026, 6, 40), seamMat);
    ring.position.z = s[1];
    hullGroup.add(ring);
  }

  const podDome = toonMesh(geo.dome, { a: "domeB", b: "domeA", min: -0.25, max: 0.25 }, 0.6);
  podDome.position.set(0, 0.33, -0.42);
  podDome.scale.set(0.9, 0.62, 1.35);
  podNode.add(podDome);
  const podGlint = new THREE.Mesh(glintGeo, glintMat);
  podGlint.position.set(-0.06, 0.09, 0.235);
  podGlint.scale.set(1.0, 0.8, 0.75);
  podDome.add(podGlint);

  const wingGeoL = mirrorGeometryX(geo.wing);
  const podWingR = new THREE.Group();
  const podWingL = new THREE.Group();
  podWingR.position.set(0.26, 0.03, 0.04);
  podWingL.position.set(-0.26, 0.03, 0.04);
  podWingR.scale.setScalar(0.86);
  podWingL.scale.setScalar(0.86);
  podWingR.rotation.z = 0.08;
  podWingL.rotation.z = -0.08;
  podNode.add(podWingR, podWingL);

  const podWingMeshR = toonMesh(geo.wing, { a: "wing", b: "wingFilm", dir: xAxis, min: 0.12, max: 1.95 }, 1.0);
  const podWingMeshL = toonMesh(wingGeoL, { a: "wing", b: "wingFilm", dir: negXAxis, min: 0.12, max: 1.95 }, 1.0);
  podWingR.add(podWingMeshR);
  podWingL.add(podWingMeshL);

  function addWingVeins(mesh, mirrored) {
    const sign = mirrored ? -1 : 1;
    const veins = [
      [[0.22, 0.038, 0.08], [0.85, 0.038, -0.12], [1.45, 0.038, -0.24], [1.86, 0.038, -0.22]],
      [[0.26, 0.04, -0.02], [0.6, 0.042, -0.3], [0.86, 0.042, -0.56]],
      [[0.26, 0.038, 0.12], [0.62, 0.04, 0.32], [0.95, 0.04, 0.42]],
    ];
    for (const pts of veins) {
      const m = pts.map(function (p) { return [p[0] * sign, p[1], p[2]]; });
      mesh.add(tubeFromPoints(m, 0.019, veinMat, 10, false));
    }
  }
  addWingVeins(podWingMeshR, false);
  addWingVeins(podWingMeshL, true);

  const wingFilmR = new THREE.Mesh(geo.wing, wingGlowMat);
  const wingFilmL = new THREE.Mesh(wingGeoL, wingGlowMat);
  wingFilmR.position.y = 0.012;
  wingFilmL.position.y = 0.012;
  wingFilmR.scale.set(0.9, 1, 0.86);
  wingFilmL.scale.set(0.9, 1, 0.86);
  podWingR.add(wingFilmR);
  podWingL.add(wingFilmL);

  podNode.add(new THREE.Mesh(geo.tendrilR, tendrilMat));
  podNode.add(new THREE.Mesh(geo.tendrilL, tendrilMat));
  for (const sgn of [1, -1]) {
    const bead = new THREE.Mesh(beadGeo, antennaTipMat);
    bead.position.set(sgn * 0.5, 0.16, 1.95);
    podNode.add(bead);
    const tipGlow = glowSprite("antennaTip", null, 0.42, "engineGlowOpacity", 0.6, [sgn * 0.5, 0.16, 1.98], 0.2, 1.9, sgn * 0.8);
    podNode.add(tipGlow);
  }

  const podEngine = new THREE.Mesh(engineCoreGeo, engineCoreMat);
  podEngine.position.set(0, 0, 1.17);
  podEngine.scale.set(1.15, 0.86, 0.72);
  podNode.add(podEngine);
  const podRing = new THREE.Mesh(engineRingGeo, engineRingMat);
  podRing.position.set(0, 0, 1.07);
  podNode.add(podRing);
  podNode.add(glowSprite("engineRing", "engineGlowScale", 0.82, "engineGlowOpacity", 1, [0, 0.02, 1.2], 0.14, 2.3, 0));

  // ---------- hero craft B: beetle-carapace glider ----------
  const beetleNode = new THREE.Group();
  beetleNode.visible = false;
  craftRoot.add(beetleNode);

  beetleNode.add(toonMesh(geo.beetleBody, { a: "hullB", b: "hullA", min: -0.5, max: 0.5 }, 1.15));

  const waistPts = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    waistPts.push([Math.cos(a) * 0.747, Math.sin(a) * 0.527, 0.02]);
  }
  beetleNode.add(tubeFromPoints(waistPts, 0.024, seamMat, 64, true));
  beetleNode.add(tubeFromPoints([
    [0, 0.345, -1.04], [0, 0.447, -0.72], [0, 0.516, -0.3],
    [0, 0.526, 0.1], [0, 0.42, 0.82], [0, 0.305, 1.1],
  ], 0.021, seamMat, 24, false));

  const beetleHead = toonMesh(geo.beetleHead, { a: "hullB", b: "hullA", min: -0.25, max: 0.25 }, 1.0);
  beetleHead.position.set(0, 0.02, -1.38);
  beetleHead.scale.set(1.05, 0.92, 0.95);
  beetleNode.add(beetleHead);

  for (const sgn of [1, -1]) {
    const eye = toonMesh(geo.dome, { a: "domeB", b: "domeA", min: -0.25, max: 0.25 }, 0.42);
    eye.position.set(sgn * 0.15, 0.08, -1.56);
    eye.scale.set(0.42, 0.48, 0.36);
    beetleNode.add(eye);
    const glint = new THREE.Mesh(glintGeo, glintMat);
    glint.position.set(-0.06, 0.09, 0.235);
    glint.scale.set(1.0, 1.0, 0.6);
    eye.add(glint);

    beetleNode.add(new THREE.Mesh(sgn === 1 ? geo.antennaR : geo.antennaL, tendrilMat));
    const tip = new THREE.Mesh(beadGeo, antennaTipMat);
    tip.position.set(sgn * 0.66, 0.52, -2.06);
    tip.scale.setScalar(1.15);
    beetleNode.add(tip);
    beetleNode.add(glowSprite("antennaTip", null, 0.55, "engineGlowOpacity", 0.8, [sgn * 0.66, 0.52, -2.06], 0.22, 1.6, sgn * 0.7 + 1.0));
  }

  const beetleEngine = new THREE.Mesh(engineCoreGeo, engineCoreMat);
  beetleEngine.position.set(0, 0.0, 1.36);
  beetleEngine.scale.set(1.2, 0.86, 0.72);
  beetleNode.add(beetleEngine);
  const beetleRing = new THREE.Mesh(engineRingGeo, engineRingMat);
  beetleRing.position.set(0, 0, 1.3);
  beetleRing.scale.setScalar(0.95);
  beetleNode.add(beetleRing);
  beetleNode.add(glowSprite("engineRing", "engineGlowScale", 0.82, "engineGlowOpacity", 1, [0, 0.0, 1.44], 0.14, 2.3, 0.9));

  // ---------- sky manta ----------
  const manta = new THREE.Group();
  manta.position.set(-2.55, 1.86, 0.05);
  manta.rotation.set(0.06, -0.55, 0.1);
  manta.scale.setScalar(0.72);
  root.add(manta);

  manta.add(toonMesh(geo.mantaBody, { a: "mantaB", b: "mantaA", min: -0.15, max: 0.15 }, 1.2));
  manta.add(new THREE.Mesh(geo.mantaTail, basicMaterial("mantaTail")));
  for (const sgn of [1, -1]) {
    const eye = new THREE.Mesh(glintGeo, glintMat);
    eye.position.set(sgn * 0.115, 0.075, -0.7);
    eye.scale.set(0.6, 0.6, 0.55);
    manta.add(eye);
  }

  const mantaWingR = new THREE.Group();
  const mantaWingL = new THREE.Group();
  mantaWingR.position.set(0.1, 0.02, 0.12);
  mantaWingL.position.set(-0.1, 0.02, 0.12);
  mantaWingR.scale.setScalar(0.6);
  mantaWingL.scale.setScalar(0.6);
  mantaWingR.add(toonMesh(geo.wing, { a: "mantaWing", b: "mantaA", dir: xAxis, min: 0.12, max: 1.95 }, 1.25));
  mantaWingL.add(toonMesh(wingGeoL, { a: "mantaWing", b: "mantaA", dir: negXAxis, min: 0.12, max: 1.95 }, 1.25));
  manta.add(mantaWingR, mantaWingL);

  // ---------- balloon jelly ----------
  const jelly = new THREE.Group();
  jelly.position.set(2.5, 1.85, -0.15);
  jelly.rotation.y = -0.35;
  jelly.scale.setScalar(0.86);
  root.add(jelly);

  const jellyBell = new THREE.Group();
  jelly.add(jellyBell);
  const bellProfile = [
    new THREE.Vector2(0.0, 0.62),
    new THREE.Vector2(0.16, 0.58),
    new THREE.Vector2(0.36, 0.38),
    new THREE.Vector2(0.5, 0.1),
    new THREE.Vector2(0.46, -0.06),
    new THREE.Vector2(0.24, -0.16),
    new THREE.Vector2(0.0, -0.12),
  ];
  const bellGeo = new THREE.LatheGeometry(bellProfile, 20);
  bellGeo.computeVertexNormals();
  jellyBell.add(toonMesh(bellGeo, { a: "jellyB", b: "jellyA", min: -0.16, max: 0.62 }, 1.05));
  jellyBell.add(glowSprite("jellyCore", "jellyGlowScale", 0.62, "jellyGlowOpacity", 1, [0, 0.16, 0], 0.14, 1.5, 0.8));

  const jellyTendrilMat = basicMaterial("jellyTendril");
  const jellyTendrils = [];
  const tendrilScales = [0.82, 1.22, 0.95, 1.12, 0.88];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.4;
    const tj = new THREE.Mesh(geo.jellyTendril, jellyTendrilMat);
    tj.position.set(Math.cos(a) * 0.26, -0.1, Math.sin(a) * 0.26);
    tj.scale.set(1, tendrilScales[i], 1);
    const baseX = -Math.sin(a) * 0.16;
    const baseZ = Math.cos(a) * 0.16;
    tj.rotation.x = baseX;
    tj.rotation.z = baseZ;
    jelly.add(tj);
    jellyTendrils.push({ mesh: tj, baseX: baseX, baseZ: baseZ, phase: i * 1.3 });
  }

  // ---------- style + craft switching ----------
  function applyKit(kit) {
    const c = kit.colors;
    const shade = kit.shade;

    for (const item of toonSpecs) {
      const u = item.mat.uniforms;
      u.uColorA.value.setHex(c[item.spec.a]);
      u.uColorB.value.setHex(c[item.spec.b]);
      u.uShade.value.r = shade[0];
      u.uShade.value.g = shade[1];
      u.uShade.value.b = shade[2];
      u.uRim.value.setHex(kit.rim);
      u.uRimAmt.value = kit.rimAmt;
      u.uSoft.value = kit.soft;
    }

    for (const item of inkSpecs) {
      item.mat.uniforms.uInk.value.setHex(kit.ink);
      item.mat.uniforms.uThick.value = kit.thick * item.scale;
    }

    for (const item of basicSpecs) {
      item.mat.color.setHex(c[item.key]);
      let op = item.opacityKey ? c[item.opacityKey] : 1;
      op *= item.opacityMul;
      item.mat.opacity = op;
    }

    const brightCaps = c.capBright > 0.5;
    for (const cap of capMeshes) cap.mesh.material = brightCaps ? capBasicMat : cap.toonMat;

    for (const item of glowItems) {
      item.sprite.material.color.setHex(c[item.colorKey]);
      const s = item.scaleKey ? c[item.scaleKey] * item.scaleMul : item.scaleMul;
      item.sprite.scale.set(s, s, 1);
      let base = item.opacityKey ? c[item.opacityKey] : 1;
      base *= item.opacityMul;
      item.base = base;
      item.sprite.material.opacity = base;
      item.sprite.visible = base > 0.002;
    }

    pollenMat.color.setHex(c.fanTip);
    pollenMat.opacity = kit.id === "twilight" ? 0.95 : (kit.id === "gouache" ? 0.38 : 0.55);
    pollenMat.size = kit.id === "twilight" ? 0.17 : 0.14;
  }

  function setCraft(id) {
    podNode.visible = id !== "beetle";
    beetleNode.visible = id === "beetle";
  }

  // ---------- animation ----------
  function update(t) {
    // seed-pod skiff hover + wing breath
    podNode.position.y = Math.sin(t * 1.15) * 0.07;
    podNode.rotation.z = 0.05 + Math.sin(t * 0.85) * 0.03;
    podNode.rotation.x = Math.sin(t * 0.7 + 0.6) * 0.02;
    podWingR.rotation.z = 0.08 + Math.sin(t * 1.5) * 0.06;
    podWingL.rotation.z = -0.08 - Math.sin(t * 1.5 + 0.25) * 0.06;

    // beetle glider hover
    beetleNode.position.y = Math.sin(t * 1.05 + 0.9) * 0.065;
    beetleNode.rotation.z = 0.045 + Math.sin(t * 0.8 + 0.3) * 0.03;
    beetleNode.rotation.x = Math.sin(t * 0.65 + 0.2) * 0.018;

    // sky manta flap
    manta.position.y = 1.86 + Math.sin(t * 0.8 + 0.5) * 0.09;
    manta.rotation.z = 0.1 + Math.sin(t * 0.6) * 0.04;
    mantaWingR.rotation.z = 0.14 + Math.sin(t * 1.6) * 0.17;
    mantaWingL.rotation.z = -0.14 - Math.sin(t * 1.6 + 0.3) * 0.17;

    // balloon jelly pulse + tendril sway
    jelly.position.y = 1.85 + Math.sin(t * 0.7 + 1.7) * 0.1;
    const pulse = Math.sin(t * 1.4);
    jellyBell.scale.set(1 - pulse * 0.03, 1 + pulse * 0.06, 1 - pulse * 0.03);
    for (const tj of jellyTendrils) {
      tj.mesh.rotation.z = tj.baseZ + Math.sin(t * 1.1 + tj.phase) * 0.12;
      tj.mesh.rotation.x = tj.baseX + Math.cos(t * 0.9 + tj.phase) * 0.1;
    }

    // warm bioluminescent pulses
    for (const item of glowItems) {
      if (!item.sprite.visible) continue;
      item.sprite.material.opacity = Math.max(0, item.base * (1 + item.pulseAmp * Math.sin(t * item.freq + item.phase)));
    }

    // drifting pollen field
    pollen.rotation.y = Math.sin(t * 0.12) * 0.16;
    pollen.position.y = Math.sin(t * 0.4) * 0.06;
  }

  return { root: root, applyKit: applyKit, setCraft: setCraft, update: update };
}
