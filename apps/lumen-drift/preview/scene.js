// Art-direction preview scene: one floating mossy slab with alien flora,
// sky creatures and a selectable hero craft, rendered in three ink/cel kits.
// Everything is procedural Three.js geometry; kits.js drives all colours.

import * as THREE from "../three.module.min.js";
import { buildGeometries } from "./geometries.js?v=fca5354389";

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
  const yAxis = new THREE.Vector3(0, 1, 0);
  const zAxis = new THREE.Vector3(0, 0, 1);
  const tendrilMat = rootLineMat;
  const veinMat = rootLineMat;
  const seamMat = rootLineMat;
  const glintMat = basicMaterial("glint");
  const antennaTipMat = basicMaterial("antennaTip");
  const intakeMat = basicMaterial("domeB");
  const engineCoreMat = basicMaterial("engine");
  const engineRingMat = basicMaterial("engineRing", {
    additive: true,
    doubleSide: true,
    opacityKey: "engineGlowOpacity",
    opacityMul: 0.9,
  });
  const edgeGlowMat = basicMaterial("wingFilm", { additive: true, doubleSide: true, opacityMul: 0.55 });
  const engineCoreGeo = new THREE.SphereGeometry(0.15, 14, 10);
  const engineRingGeo = new THREE.TorusGeometry(0.3, 0.04, 8, 28);
  const beadGeo = new THREE.SphereGeometry(0.05, 8, 6);
  const glintGeo = new THREE.SphereGeometry(0.05, 8, 6);

  const craftRoot = new THREE.Group();
  craftRoot.position.set(0.0, 0.82, 0.15);
  craftRoot.rotation.set(0.06, 0.62, 0);
  craftRoot.scale.setScalar(0.95);
  root.add(craftRoot);

  // Thruster bell + glowing core + ring + additive sprite, invented in local Z.
  function addThruster(parent, x, y, z, scale, glowMul, ringMul, phase) {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.scale.setScalar(scale);
    const noz = toonMesh(geo.nozzle, { a: "hullB", b: "hullB", min: 0, max: 0.3, doubleSide: true }, 0.75);
    grp.add(noz);
    const core = new THREE.Mesh(engineCoreGeo, engineCoreMat);
    core.position.set(0, 0, 0.28);
    core.scale.set(1.08, 1.08, 0.55);
    grp.add(core);
    const ring = new THREE.Mesh(engineRingGeo, engineRingMat);
    ring.position.set(0, 0, 0.29);
    ring.scale.setScalar(0.72);
    grp.add(ring);
    grp.add(glowSprite("engineRing", "engineGlowScale", glowMul, "engineGlowOpacity", ringMul, [0, 0, 0.42], 0.14, 2.3, phase || 0));
    parent.add(grp);
    return grp;
  }

  // ---------- hero craft A: Kite-class scout ----------
  const scoutNode = new THREE.Group();
  craftRoot.add(scoutNode);

  const scoutHullGroup = new THREE.Group();
  scoutHullGroup.scale.set(1.0, 0.78, 1.0);
  scoutNode.add(scoutHullGroup);
  scoutHullGroup.add(toonMesh(geo.scoutHull, { a: "hullA", b: "hullB", dir: zAxis, min: -0.22, max: 0.22 }, 1.2));
  scoutHullGroup.add(toonMesh(geo.scoutNose, { a: "wing", b: "wing", min: 0, max: 1 }, 1.26));

  const scoutSeams = [[0.302, -0.86], [0.474, 0.04], [0.448, 0.64]];
  for (const s of scoutSeams) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(s[0], 0.022, 6, 40), seamMat);
    ring.position.z = s[1];
    scoutHullGroup.add(ring);
  }

  // bubble canopy with ink frame hoops and flat glints
  const scoutCanopy = toonMesh(geo.dome, { a: "domeB", b: "domeA", dir: yAxis, min: -0.25, max: 0.25 }, 0.6);
  scoutCanopy.position.set(0, 0.29, -0.5);
  scoutCanopy.scale.set(1.0, 0.62, 1.85);
  scoutNode.add(scoutCanopy);
  const scoutGlintA = new THREE.Mesh(glintGeo, glintMat);
  scoutGlintA.position.set(-0.09, 0.23, -0.05);
  scoutGlintA.scale.set(0.75, 0.5, 1.6);
  scoutCanopy.add(scoutGlintA);
  const scoutGlintB = new THREE.Mesh(glintGeo, glintMat);
  scoutGlintB.position.set(0.105, 0.215, -0.085);
  scoutGlintB.scale.set(0.55, 0.42, 0.55);
  scoutCanopy.add(scoutGlintB);

  scoutNode.add(tubeFromPoints([
    [-0.26, 0.29, -0.5], [-0.225, 0.35, -0.5], [-0.12, 0.425, -0.5],
    [0, 0.447, -0.5], [0.12, 0.425, -0.5], [0.225, 0.35, -0.5], [0.26, 0.29, -0.5],
  ], 0.02, seamMat, 20, false));
  scoutNode.add(tubeFromPoints([
    [0, 0.368, -0.9], [0, 0.432, -0.7], [0, 0.448, -0.5], [0, 0.432, -0.3], [0, 0.39, -0.13],
  ], 0.017, seamMat, 16, false));

  // swept delta wings + winglets
  const scoutWingGeoL = mirrorGeometryX(geo.scoutWing);
  const scoutWingR = new THREE.Group();
  const scoutWingL = new THREE.Group();
  scoutWingR.position.set(0, 0.0, 0.04);
  scoutWingL.position.set(0, 0.0, 0.04);
  scoutNode.add(scoutWingR, scoutWingL);
  const scoutWingMeshR = toonMesh(geo.scoutWing, { a: "wing", b: "hullB", dir: xAxis, min: 0.14, max: 1.86 }, 1.15);
  const scoutWingMeshL = toonMesh(scoutWingGeoL, { a: "wing", b: "hullB", dir: negXAxis, min: 0.14, max: 1.86 }, 1.15);
  scoutWingR.add(scoutWingMeshR);
  scoutWingL.add(scoutWingMeshL);

  function addScoutWingDetail(mesh, mirrored) {
    const sign = mirrored ? -1 : 1;
    function mx(pts) { return pts.map(function (p) { return [p[0] * sign, p[1], p[2]]; }); }
    mesh.add(tubeFromPoints(mx([[0.24, 0.046, -0.5], [0.82, 0.046, -0.18], [1.62, 0.046, 0.22]]), 0.019, veinMat, 16, false));
    mesh.add(tubeFromPoints(mx([[0.3, 0.046, 0.38], [0.82, 0.046, 0.28], [1.6, 0.046, 0.38]]), 0.017, veinMat, 14, false));
    mesh.add(tubeFromPoints(mx([[0.7, 0.046, -0.25], [0.62, 0.046, 0.1], [0.68, 0.046, 0.42]]), 0.016, veinMat, 12, false));
    mesh.add(tubeFromPoints(mx([[0.24, 0.045, 0.67], [0.85, 0.045, 0.44], [1.8, 0.045, 0.49]]), 0.026, edgeGlowMat, 16, false));
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.105, 18), glintMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(sign * 0.98, 0.043, 0.02);
    mesh.add(disc);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.019, 6, 22), seamMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(sign * 0.98, 0.045, 0.02);
    mesh.add(ring);
  }
  addScoutWingDetail(scoutWingMeshR, false);
  addScoutWingDetail(scoutWingMeshL, true);

  for (const sgn of [1, -1]) {
    const winglet = toonMesh(geo.scoutWinglet, { a: "wing", b: "hullA", dir: yAxis, min: 0, max: 0.56 }, 1.0);
    winglet.position.set(sgn * 1.74, 0.0, 0.42);
    winglet.rotation.z = -sgn * 0.24;
    scoutNode.add(winglet);
  }

  // dorsal fin + beacon
  const scoutFin = toonMesh(geo.scoutFin, { a: "hullB", b: "wing", dir: yAxis, min: 0, max: 0.62 }, 1.0);
  scoutFin.position.set(0, 0.22, 0);
  scoutNode.add(scoutFin);
  const finBead = new THREE.Mesh(beadGeo, antennaTipMat);
  finBead.position.set(0, 0.85, 0.58);
  finBead.scale.setScalar(0.8);
  scoutNode.add(finBead);
  scoutNode.add(glowSprite("antennaTip", null, 0.34, "engineGlowOpacity", 0.9, [0, 0.86, 0.58], 0.18, 1.8, 0.4));

  // twin engine nacelles on the wings
  for (const sgn of [1, -1]) {
    const nac = new THREE.Group();
    nac.position.set(sgn * 0.5, 0.165, 0.84);
    nac.add(toonMesh(geo.scoutNacelle, { a: "hullA", b: "hullB", dir: zAxis, min: -0.5, max: 0.42 }, 1.0));
    const intakeDisc = new THREE.Mesh(new THREE.CircleGeometry(0.105, 18), intakeMat);
    intakeDisc.position.z = -0.463;
    intakeDisc.rotation.y = Math.PI;
    nac.add(intakeDisc);
    const intakeRing = toonMesh(new THREE.TorusGeometry(0.195, 0.045, 6, 26), { a: "wing", b: "wing", min: 0, max: 1 }, 0.9);
    intakeRing.position.z = -0.2;
    nac.add(intakeRing);
    const seamRing = new THREE.Mesh(new THREE.TorusGeometry(0.203, 0.02, 6, 26), seamMat);
    seamRing.position.z = 0.14;
    nac.add(seamRing);
    addThruster(nac, 0, 0, 0.36, 1.0, 0.48, 0.95, sgn * 0.6);
    scoutNode.add(nac);
    const pylon = toonMesh(new THREE.BoxGeometry(0.22, 0.09, 0.42), { a: "hullB", b: "hullB", min: 0, max: 1 }, 0.85);
    pylon.position.set(sgn * 0.34, 0.14, 0.92);
    scoutNode.add(pylon);
  }

  // central tail thruster
  addThruster(scoutNode, 0, 0.02, 1.06, 0.88, 0.62, 0.9, 1.3);

  // antenna whip + cabin lights
  scoutNode.add(tubeFromPoints([
    [0.2, 0.16, -0.82], [0.26, 0.42, -0.98], [0.32, 0.66, -1.12], [0.36, 0.8, -1.2],
  ], 0.018, tendrilMat, 14, false));
  const whipBead = new THREE.Mesh(beadGeo, antennaTipMat);
  whipBead.position.set(0.36, 0.8, -1.2);
  whipBead.scale.setScalar(0.75);
  scoutNode.add(whipBead);
  scoutNode.add(glowSprite("antennaTip", null, 0.3, "engineGlowOpacity", 0.85, [0.36, 0.8, -1.2], 0.2, 1.7, 1.1));

  const scoutLights = [[-0.388, 0.06, -0.5], [-0.335, 0.06, -0.72], [0.388, 0.06, -0.5], [0.335, 0.06, -0.72]];
  for (const p of scoutLights) {
    const lamp = new THREE.Mesh(beadGeo, glintMat);
    lamp.position.set(p[0], p[1], p[2]);
    lamp.scale.setScalar(0.52);
    scoutNode.add(lamp);
    scoutNode.add(glowSprite("glint", null, 0.17, "engineGlowOpacity", 0.55, p, 0.1, 2.1, p[2] * 3));
  }

  // ---------- hero craft B: Mule-class hauler ----------
  const haulerNode = new THREE.Group();
  haulerNode.visible = false;
  craftRoot.add(haulerNode);

  const haulerHullGroup = new THREE.Group();
  haulerHullGroup.scale.set(1.0, 0.82, 1.0);
  haulerNode.add(haulerHullGroup);
  haulerHullGroup.add(toonMesh(geo.haulerHull, { a: "hullA", b: "hullB", dir: zAxis, min: 0.02, max: 0.3 }, 1.2));

  // painted ochre band, ink seams and a roof hatch
  const haulerBand = toonMesh(new THREE.TorusGeometry(0.572, 0.05, 8, 34), { a: "wing", b: "wing", min: 0, max: 1 }, 0.9);
  haulerBand.position.z = 0.16;
  haulerHullGroup.add(haulerBand);
  const haulerSeams = [[0.552, -0.38], [0.53, 0.6]];
  for (const s of haulerSeams) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(s[0], 0.022, 6, 40), seamMat);
    ring.position.z = s[1];
    haulerHullGroup.add(ring);
  }
  haulerHullGroup.add(tubeFromPoints([
    [-0.16, 0.523, -0.42], [0, 0.545, -0.42], [0.16, 0.523, -0.42],
    [0.16, 0.538, -0.08], [0, 0.561, -0.08], [-0.16, 0.538, -0.08],
  ], 0.018, seamMat, 26, true));

  // hull roundels on both flanks
  for (const sgn of [1, -1]) {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.115, 20), basicMaterial("wing"));
    disc.position.set(sgn * 0.567, 0.03, -0.18);
    disc.rotation.y = sgn * Math.PI / 2;
    haulerNode.add(disc);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.02, 6, 24), seamMat);
    ring.position.set(sgn * 0.568, 0.03, -0.18);
    ring.rotation.y = sgn * Math.PI / 2;
    haulerNode.add(ring);
    const pip = new THREE.Mesh(new THREE.CircleGeometry(0.058, 16), glintMat);
    pip.position.set(sgn * 0.574, 0.03, -0.18);
    pip.rotation.y = sgn * Math.PI / 2;
    haulerNode.add(pip);
  }

  // octagonal bridge cab with wrap-around glass
  const haulerCab = toonMesh(geo.haulerCab, { a: "hullB", b: "hullA", dir: yAxis, min: -0.45, max: 0.45 }, 1.15);
  haulerCab.position.set(0, 0.02, -1.06);
  haulerCab.scale.set(1.08, 0.9, 1.3);
  haulerNode.add(haulerCab);

  const haulerGlass = toonMesh(geo.dome, { a: "domeB", b: "domeA", dir: yAxis, min: -0.25, max: 0.25 }, 0.65);
  haulerGlass.position.set(0, 0.17, -1.27);
  haulerGlass.scale.set(1.2, 0.55, 0.9);
  haulerNode.add(haulerGlass);
  const haulerGlintA = new THREE.Mesh(glintGeo, glintMat);
  haulerGlintA.position.set(-0.1, 0.13, -0.19);
  haulerGlintA.scale.set(0.9, 0.42, 0.6);
  haulerGlass.add(haulerGlintA);
  const haulerGlintB = new THREE.Mesh(glintGeo, glintMat);
  haulerGlintB.position.set(0.11, 0.1, -0.195);
  haulerGlintB.scale.set(0.4, 0.35, 0.4);
  haulerGlass.add(haulerGlintB);

  haulerNode.add(tubeFromPoints([
    [0, 0.307, -1.27], [0, 0.3, -1.34], [0, 0.282, -1.4], [0, 0.245, -1.46],
  ], 0.019, seamMat, 14, false));
  haulerNode.add(tubeFromPoints([
    [-0.26, 0.211, -1.36], [-0.2, 0.245, -1.365], [-0.1, 0.288, -1.37],
    [0, 0.297, -1.37], [0.1, 0.288, -1.37], [0.2, 0.245, -1.365], [0.26, 0.211, -1.36],
  ], 0.017, seamMat, 18, false));

  for (const sgn of [1, -1]) {
    const lamp = new THREE.Mesh(beadGeo, glintMat);
    lamp.position.set(sgn * 0.3, -0.14, -1.392);
    lamp.scale.setScalar(0.9);
    haulerNode.add(lamp);
    haulerNode.add(glowSprite("glint", null, 0.3, "engineGlowOpacity", 0.65, [sgn * 0.3, -0.14, -1.4], 0.1, 1.9, sgn * 1.4));
  }

  // side cargo pods doubling as booster nacelles
  for (const sgn of [1, -1]) {
    const pod = new THREE.Group();
    pod.position.set(sgn * 0.94, 0.0, 0.1);
    pod.add(toonMesh(geo.haulerPod, { a: "wing", b: "hullA", dir: zAxis, min: -0.7, max: 0.5 }, 1.1));
    for (const zz of [-0.2, 0.28]) {
      const stripe = toonMesh(new THREE.TorusGeometry(0.315, 0.034, 6, 26), { a: "hullB", b: "hullB", min: 0, max: 1 }, 0.8);
      stripe.position.z = zz;
      pod.add(stripe);
    }
    addThruster(pod, 0, 0, 0.68, 1.52, 0.5, 0.95, sgn * 0.8 + 0.3);
    haulerNode.add(pod);
    for (const pp of [-0.15, 0.38]) {
      const pylon = toonMesh(new THREE.BoxGeometry(0.4, 0.1, 0.26), { a: "hullB", b: "hullB", min: 0, max: 1 }, 0.85);
      pylon.position.set(sgn * 0.66, 0.0, 0.1 + pp);
      haulerNode.add(pylon);
    }
    for (const zz of [-0.1, 0.1]) {
      const lamp = new THREE.Mesh(beadGeo, glintMat);
      lamp.position.set(sgn * 1.25, 0.06, 0.1 + zz);
      lamp.scale.setScalar(0.55);
      haulerNode.add(lamp);
      haulerNode.add(glowSprite("glint", null, 0.18, "engineGlowOpacity", 0.55, [sgn * 1.255, 0.06, 0.1 + zz], 0.1, 2.0, zz * 5));
    }
  }

  // big central main engine + mounting collar
  const haulerCollar = toonMesh(new THREE.TorusGeometry(0.415, 0.055, 8, 30), { a: "hullB", b: "hullB", min: 0, max: 1 }, 0.9);
  haulerCollar.position.set(0, 0.02, 0.86);
  haulerCollar.scale.y = 0.84;
  haulerNode.add(haulerCollar);
  addThruster(haulerNode, 0, 0.02, 0.88, 1.85, 0.8, 1.0, 1.5);

  // dorsal rudder fin + beacon
  const haulerFin = toonMesh(geo.scoutFin, { a: "hullB", b: "wing", dir: yAxis, min: 0, max: 0.62 }, 1.0);
  haulerFin.position.set(0, 0.16, -0.08);
  haulerFin.scale.setScalar(1.15);
  haulerNode.add(haulerFin);
  const haulerFinBead = new THREE.Mesh(beadGeo, antennaTipMat);
  haulerFinBead.position.set(0, 0.87, 0.62);
  haulerFinBead.scale.setScalar(0.85);
  haulerNode.add(haulerFinBead);
  haulerNode.add(glowSprite("antennaTip", null, 0.34, "engineGlowOpacity", 0.9, [0, 0.88, 0.62], 0.18, 1.7, 2.2));

  // radar dish on a short mast
  haulerNode.add(tubeFromPoints([
    [0.18, 0.44, -0.55], [0.2, 0.64, -0.62], [0.22, 0.8, -0.66],
  ], 0.026, tendrilMat, 10, false));
  const dish = toonMesh(geo.dome, { a: "hullA", b: "hullB", dir: yAxis, min: -0.25, max: 0.25 }, 0.7);
  dish.position.set(0.22, 0.84, -0.66);
  dish.scale.set(0.9, 0.3, 0.9);
  dish.rotation.x = -0.8;
  haulerNode.add(dish);
  const feedBead = new THREE.Mesh(beadGeo, antennaTipMat);
  feedBead.position.set(0.22, 0.84 + 0.2 * Math.cos(0.8), -0.66 - 0.2 * Math.sin(0.8));
  feedBead.scale.setScalar(0.6);
  haulerNode.add(feedBead);
  haulerNode.add(glowSprite("antennaTip", null, 0.22, "engineGlowOpacity", 0.7, [0.22, 0.98, -0.8], 0.2, 1.6, 2.1));

  // belly sensor pod
  const belly = toonMesh(geo.dome, { a: "hullB", b: "hullA", dir: yAxis, min: -0.25, max: 0.25 }, 0.8);
  belly.position.set(0, -0.48, -0.25);
  belly.scale.set(0.9, 0.5, 1.7);
  haulerNode.add(belly);

  const wingGeoL = mirrorGeometryX(geo.wing);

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
    scoutNode.visible = id !== "hauler";
    haulerNode.visible = id === "hauler";
  }

  // ---------- animation ----------
  function update(t) {
    // kite scout hover + gentle banking
    scoutNode.position.y = Math.sin(t * 1.15) * 0.06;
    scoutNode.rotation.z = 0.04 + Math.sin(t * 0.85) * 0.03;
    scoutNode.rotation.x = Math.sin(t * 0.7 + 0.6) * 0.018;

    // mule hauler hover (heavier, slower)
    haulerNode.position.y = Math.sin(t * 0.9 + 0.9) * 0.05;
    haulerNode.rotation.z = 0.03 + Math.sin(t * 0.7 + 0.3) * 0.025;
    haulerNode.rotation.x = Math.sin(t * 0.55 + 0.2) * 0.015;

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
