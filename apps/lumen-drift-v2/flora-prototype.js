/**
 * experiments/flora/prototype.js — LD-047 flora v2 prototype.
 *
 * Standalone ES module (Three.js passed in). Builds:
 *  - 3 hero species with real silhouettes:
 *      parasolTree  — S-curve trunk + layered scalloped parasol canopies + bells (procedural)
 *      mossPine     — library Kenney pine LOD0 re-skinned to the gouache palette
 *      fernCrown    — curved trunk + crossed alpha cards painted on canvas + bells
 *  - 2 groundcover systems: grassTuft (crossed painted cards) and fernPatch
 *    (library Poly Haven fern LOD0 near / painted card mid), gated by moisture/slope
 *  - 1 library rock prop (Poly Haven rock-moss LOD0) for library visibility
 *  - rule-based placement on the terrain query contract (heightAt/slopeAt/
 *    waterDistanceAt/isBuildable/regionAt) with negative-space clearings
 *  - 3 LOD rings per instance, chosen by distance to camera:
 *      near  hero meshes (instanced LOD0 geometry / library LOD0)
 *      mid   instanced crossed alpha cards with canvas-painted species cards
 *      far   points cloud (one draw call, per-point colour + size)
 *  - per-instance colour / scale / rotation variation and vertex-shader wind sway
 */
import { createTerrainAdapter } from "./terrain-adapter.js";
import { loadGltf } from "./gltf-loader.js";

export const SURVEY_HALF = 128;
export const SURVEY_AREA_HA = (SURVEY_HALF * 2 * SURVEY_HALF * 2) / 10000; // 6.5536 ha

export const NEGATIVE_SPACE = {
  clearingNoiseThreshold: 0.64,
  clearingFrequency: 0.019,
  heroSkipClearing: true,
  groundcoverKeepInClearingChance: 0.10,
  spawnClearingRadius: 12,
  heroClearRadius: 4.5,
  heroMinSpacing: 9.0,
  waterMargins: { hero: 4.0, groundcover: 0.8, rock: 2.5 },
  slopeLimits: { hero: 0.5, groundcover: 0.55, fern: 0.5, rock: 0.6 },
};

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- Gouache palette ----------
const PAL = {
  canopyDeep: 0x4c5a3c,
  canopyMid: 0x86a06b,
  canopyLight: 0xb6be86,
  canopyRim: 0xf2e6bc,
  underWarm: 0xa8866c,
  underDark: 0x6e5a4c,
  barkDark: 0x4c3829,
  barkMid: 0x8a6447,
  barkLight: 0xc9a374,
  bellDeep: 0xd98d72,
  bellLight: 0xffe2a8,
  bulbLow: 0xc8a292,
  bulbHigh: 0xfff6dc,
  bladeDark: 0x5c7444,
  bladeMid: 0xa2b46c,
  bladeTip: 0xe8e0a4,
  rockDark: 0x7d6452,
  rockMid: 0xa98a68,
  rockLight: 0xd6be98,
  mossTop: 0x8fa06b,
  ink: 0x4a332b,
  grassDark: 0x5d7447,
  grassMid: 0x8fa566,
  grassTip: 0xe6dea0,
  fernDark: 0x4f6a48,
  fernMid: 0x84a46d,
  fernTip: 0xd9d894,
};

const _c = { v: null };
function color(THREE, hex) {
  return new THREE.Color(hex);
}

// ---------- Geometry helpers ----------
function paintGeo(THREE, geo, fn) {
  const pos = geo.getAttribute("position");
  const arr = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    fn(pos.getX(i), pos.getY(i), pos.getZ(i), c, i);
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  return geo;
}

function fillColor(THREE, geo, c) {
  const pos = geo.getAttribute("position");
  const arr = new Float32Array(pos.count * 3);
  const col = new THREE.Color(c);
  for (let i = 0; i < pos.count; i++) {
    arr[i * 3] = col.r;
    arr[i * 3 + 1] = col.g;
    arr[i * 3 + 2] = col.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  return geo;
}

function mergeGeos(THREE, geos, withUV = false) {
  let totalV = 0;
  let totalI = 0;
  for (const g of geos) {
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    if (!g.getAttribute("color")) fillColor(THREE, g, 0xffffff);
    const p = g.getAttribute("position");
    totalV += p.count;
    totalI += g.index ? g.index.count : p.count;
  }
  const pos = new Float32Array(totalV * 3);
  const nor = new Float32Array(totalV * 3);
  const col = new Float32Array(totalV * 3);
  const uv = withUV ? new Float32Array(totalV * 2) : null;
  const idx = new Uint32Array(totalI);
  let vo = 0;
  let io = 0;
  for (const g of geos) {
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    const c = g.getAttribute("color");
    const u = g.getAttribute("uv");
    pos.set(p.array, vo * 3);
    nor.set(n.array, vo * 3);
    if (c.itemSize === 4) {
      for (let i = 0; i < p.count; i++) {
        col[(vo + i) * 3] = c.getX(i);
        col[(vo + i) * 3 + 1] = c.getY(i);
        col[(vo + i) * 3 + 2] = c.getZ(i);
      }
    } else {
      col.set(c.array, vo * 3);
    }
    if (withUV) {
      if (u) uv.set(u.array, vo * 2);
      else uv.fill(0, vo * 2, (vo + p.count) * 2);
    }
    if (g.index) {
      const ia = g.index.array;
      for (let j = 0; j < ia.length; j++) idx[io + j] = ia[j] + vo;
      io += ia.length;
    } else {
      for (let j = 0; j < p.count; j++) idx[io + j] = vo + j;
      io += p.count;
    }
    vo += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  out.setAttribute("color", new THREE.BufferAttribute(col, 3));
  if (withUV) out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

function bladeGeo(THREE, spec) {
  const rows = spec.rows || 4;
  const across = 3;
  const pos = [];
  const col = [];
  const idx = [];
  const leanX = spec.leanX || 0;
  const leanZ = spec.leanZ || 0;
  const len = Math.hypot(leanX, leanZ) || 1;
  const perpX = -leanZ / len;
  const perpZ = leanX / len;
  const c = new THREE.Color();
  const dark = new THREE.Color(spec.dark);
  const mid = new THREE.Color(spec.mid);
  const tip = new THREE.Color(spec.tip);
  for (let r = 0; r < rows; r++) {
    const t = r / (rows - 1);
    const cx = (spec.baseX || 0) + leanX * t * t;
    const cz = (spec.baseZ || 0) + leanZ * t * t;
    const w = spec.width * (1 - t * 0.85) + 0.012;
    const y = (spec.baseY || 0) + spec.height * t;
    for (let k = 0; k < across; k++) {
      const v = k / (across - 1) - 0.5;
      pos.push(cx + perpX * w * v, y + (1 - Math.abs(v * 2)) * 0.05 * Math.sin(t * Math.PI), cz + perpZ * w * v);
      c.copy(dark).lerp(mid, 0.3 + t * 0.55).lerp(tip, t * t * 0.7);
      if (k !== 1) c.multiplyScalar(0.86);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let r = 0; r < rows - 1; r++) {
    for (let k = 0; k < across - 1; k++) {
      const q = r * across + k;
      const e = q + across;
      idx.push(q, q + 1, e, q + 1, e + 1, e);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function parasolCanopyGeo(THREE, spec) {
  const seg = spec.segments || 12;
  const rings = spec.rings || 4;
  const R = spec.radius;
  const H = spec.height;
  const droop = spec.droop === undefined ? R * 0.24 : spec.droop;
  const lobes = spec.lobes || 5;
  const notch = spec.notch === undefined ? 0.13 : spec.notch;
  const thickness = spec.thickness === undefined ? 0.09 : spec.thickness;
  const tilt = spec.tilt === undefined ? 0.14 : spec.tilt;
  const seed = spec.seed || 0;
  const pos = [];
  const col = [];
  const idx = [];
  const c = new THREE.Color();
  const deep = new THREE.Color(PAL.canopyDeep);
  const mid = new THREE.Color(PAL.canopyMid);
  const rimC = new THREE.Color(PAL.canopyRim);
  const light = new THREE.Color(PAL.canopyLight);
  const uWarm = new THREE.Color(PAL.underWarm);
  const uDark = new THREE.Color(PAL.underDark);

  function ringPoint(t, a) {
    const lob = 1 + notch * Math.cos(lobes * a + seed) * t * t;
    const rad = R * t * lob;
    const y = H * (1 - t * t) - droop * t * t * t + tilt * Math.cos(a + seed * 1.7) * t * t;
    return { x: Math.cos(a) * rad, y, z: Math.sin(a) * rad };
  }
  for (let r = 0; r < rings; r++) {
    const t = r / (rings - 1);
    for (let s = 0; s <= seg; s++) {
      const a = (s / seg) * TAU;
      const p = ringPoint(t, a);
      pos.push(p.x, p.y, p.z);
      c.copy(deep).lerp(mid, 0.2 + t * 0.8);
      c.lerp(rimC, Math.pow(t, 4) * 0.9);
      c.lerp(light, (1 - t) * 0.22);
      c.offsetHSL(0.006 * Math.sin(a * 3 + seed), 0.02, 0.026 * Math.sin(a * 5 + t * 6 + seed));
      col.push(c.r, c.g, c.b);
    }
  }
  for (let r = 0; r < rings - 1; r++) {
    for (let s = 0; s < seg; s++) {
      const q0 = r * (seg + 1) + s;
      const q1 = q0 + 1;
      const q2 = q0 + seg + 1;
      const q3 = q2 + 1;
      idx.push(q0, q1, q2, q1, q3, q2);
    }
  }
  const topCount = rings * (seg + 1);
  for (let r = 0; r < rings; r++) {
    const tu = 1 - r / (rings - 1);
    for (let s = 0; s <= seg; s++) {
      const au = (s / seg) * TAU;
      const pu = ringPoint(tu, au);
      const under = 0.07 + thickness * Math.pow(tu, 1.6);
      pos.push(pu.x * (1 - 0.02 * tu), pu.y - under, pu.z * (1 - 0.02 * tu));
      c.copy(uWarm).lerp(uDark, 0.25 + tu * 0.6);
      c.offsetHSL(0.004 * Math.sin(au * 4 + seed), 0.01, 0.02 * Math.sin(au * 3 + tu * 5));
      col.push(c.r, c.g, c.b);
    }
  }
  const topRim = (rings - 1) * (seg + 1);
  for (let s = 0; s < seg; s++) {
    const ra0 = topRim + s;
    const ra1 = ra0 + 1;
    const rb0 = topCount + s;
    const rb1 = rb0 + 1;
    idx.push(ra0, rb0, ra1, ra1, rb0, rb1);
  }
  for (let r = 0; r < rings - 1; r++) {
    for (let s = 0; s < seg; s++) {
      const u0 = topCount + r * (seg + 1) + s;
      const u1 = u0 + 1;
      const u2 = u0 + seg + 1;
      const u3 = u2 + 1;
      idx.push(u0, u2, u1, u1, u2, u3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function barkPaint(THREE, geo, height) {
  const dark = new THREE.Color(PAL.barkDark);
  const mid = new THREE.Color(PAL.barkMid);
  const light = new THREE.Color(PAL.barkLight);
  return paintGeo(THREE, geo, (x, y, z, c) => {
    const t = clamp(y / height, 0, 1);
    c.copy(dark).lerp(mid, 0.15 + t * 0.7).lerp(light, t * t * 0.55);
    c.multiplyScalar(0.9 + 0.1 * Math.sin(y * 3.1 + x * 4.2));
  });
}

function bellPart(THREE, x, y, z, scale, geos) {
  const strand = new THREE.CylinderGeometry(0.018 * scale, 0.024 * scale, 0.52 * scale, 4);
  strand.translate(x, y, z);
  paintGeo(THREE, strand, (px, py, pz, c) => {
    c.copy(color(THREE, PAL.barkMid)).lerp(color(THREE, PAL.bellDeep), 0.35);
  });
  geos.push(strand);
  const bell = new THREE.ConeGeometry(0.15 * scale, 0.36 * scale, 5);
  bell.rotateX(Math.PI);
  bell.translate(x, y - 0.44 * scale, z);
  paintGeo(THREE, bell, (px, py, pz, c) => {
    c.copy(color(THREE, PAL.bellDeep)).lerp(color(THREE, PAL.bellLight), clamp(0.5 - py / (0.36 * scale), 0, 1));
  });
  geos.push(bell);
}

function buildParasolTreeGeo(THREE) {
  const geos = [];
  const trunkPts = [
    new THREE.Vector3(0.0, -0.25, 0.0),
    new THREE.Vector3(0.22, 1.1, 0.06),
    new THREE.Vector3(-0.12, 2.3, 0.02),
    new THREE.Vector3(0.26, 3.5, 0.1),
    new THREE.Vector3(0.04, 4.7, 0.0),
    new THREE.Vector3(0.3, 5.7, 0.06),
  ];
  geos.push(barkPaint(THREE, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(trunkPts), 10, 0.32, 6, false), 5.9));
  const knees = [
    [new THREE.Vector3(0.05, 0.35, 0.1), new THREE.Vector3(0.6, 0.08, 0.32), new THREE.Vector3(1.05, -0.12, 0.42)],
    [new THREE.Vector3(-0.05, 0.3, -0.08), new THREE.Vector3(-0.52, 0.05, -0.3), new THREE.Vector3(-0.9, -0.15, -0.32)],
  ];
  for (const k of knees) {
    geos.push(barkPaint(THREE, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(k), 4, 0.11, 4, false), 0.6));
  }
  const tiers = [
    { y: 5.4, R: 3.5, H: 1.32, lobes: 5, seed: 0.6, seg: 14, rings: 4, rot: 0.4 },
    { y: 6.75, R: 1.95, H: 0.92, lobes: 6, seed: 2.3, seg: 12, rings: 4, rot: 2.0 },
    { y: 7.75, R: 1.05, H: 0.66, lobes: 4, seed: 4.1, seg: 10, rings: 4, rot: 4.4 },
  ];
  for (const T of tiers) {
    const canopy = parasolCanopyGeo(THREE, {
      radius: T.R, height: T.H, segments: T.seg, rings: T.rings,
      lobes: T.lobes, seed: T.seed, notch: 0.13, droop: T.R * 0.2, tilt: 0.14,
    });
    canopy.rotateY(T.rot);
    canopy.translate(0.18 * Math.sin(T.seed), T.y, 0.1 * Math.cos(T.seed));
    geos.push(canopy);
  }
  const bellAngles = [0.5, 2.1, 3.6, 5.2];
  for (let bi = 0; bi < bellAngles.length; bi++) {
    const ba = bellAngles[bi];
    const br = 2.75;
    bellPart(THREE, Math.cos(ba) * br, 4.55 - 0.22 * Math.sin(bi * 1.7), Math.sin(ba) * br, 1.0, geos);
  }
  const crownStem = new THREE.CylinderGeometry(0.03, 0.05, 0.5, 4);
  crownStem.translate(0.05, 8.62, 0.02);
  paintGeo(THREE, crownStem, (x, y, z, c) => { c.copy(color(THREE, PAL.barkMid)).lerp(color(THREE, PAL.canopyMid), 0.3); });
  geos.push(crownStem);
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.11, 0.06),
    new THREE.Vector2(0.16, 0.17),
    new THREE.Vector2(0.08, 0.29),
    new THREE.Vector2(0.0, 0.34),
  ];
  const crown = new THREE.LatheGeometry(profile, 6);
  crown.translate(0.05, 8.62, 0.02);
  paintGeo(THREE, crown, (x, y, z, c) => {
    const t = clamp((y - 8.62) / 0.34, 0, 1);
    c.copy(color(THREE, PAL.bulbLow)).lerp(color(THREE, PAL.bulbHigh), t * 0.95);
  });
  geos.push(crown);
  for (let fi = 0; fi < 2; fi++) {
    geos.push(bladeGeo(THREE, {
      baseX: 0.05 + fi * 0.1, baseZ: 0.05 - fi * 0.12, baseY: 2.1 + fi * 0.8,
      height: 1.15 + fi * 0.3, width: 0.34,
      leanX: fi === 0 ? -0.65 : 0.7, leanZ: 0.2, rows: 4,
      dark: PAL.canopyDeep, mid: PAL.canopyMid, tip: PAL.canopyLight,
    }));
  }
  return mergeGeos(THREE, geos, false);
}

// LD-053: a crossed multi-plane card geometry for the mid ring. Three planes
// at 60 deg give every hero a volumetric layered silhouette (six tris) instead
// of a flat two-plane cross, for +2 tris per mid instance.
function buildCrossedCardsGeo(THREE, planes = 3, w = 0.94, h = 1.0) {
  const geos = [];
  for (let i = 0; i < planes; i++) {
    const q = cardQuadGeo(THREE, w, h);
    q.rotateY((i / planes) * Math.PI);
    geos.push(q);
  }
  return mergeGeos(THREE, geos, true);
}

// LD-053: near pine boughs. A lobed, vertex-coloured bough merged into the
// library pine geometry at load, so the near silhouette breaks the symmetric
// stacked-cone read without spending an extra draw call (flora budget <=14).
function pineBoughGeo(THREE, spec) {
  const seg = spec.seg || 8;
  const rings = spec.rings || 3;
  const R = spec.radius, H = spec.height;
  const droop = spec.droop === undefined ? R * 0.35 : spec.droop;
  const lobes = spec.lobes || 4;
  const seed = spec.seed || 0;
  const pos = [], col = [], idx = [];
  const c = new THREE.Color();
  const deep = new THREE.Color(0x35543a);
  const mid = new THREE.Color(0x6d8a54);
  const rim = new THREE.Color(0xd6d29a);
  const under = new THREE.Color(0x4f4a36);
  function pt(t, a) {
    const lob = 1 + 0.12 * Math.cos(lobes * a + seed) * t * t;
    const rad = R * t * lob;
    const y = H * (1 - t * t) - droop * t * t;
    return { x: Math.cos(a) * rad, y, z: Math.sin(a) * rad };
  }
  for (let r = 0; r < rings; r++) {
    const t = r / (rings - 1);
    for (let s = 0; s <= seg; s++) {
      const a = (s / seg) * TAU;
      const p = pt(t, a);
      pos.push(p.x, p.y, p.z);
      c.copy(deep).lerp(mid, 0.25 + t * 0.7).lerp(rim, Math.pow(t, 3) * 0.55);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let r = 0; r < rings - 1; r++) {
    for (let s = 0; s < seg; s++) {
      const q0 = r * (seg + 1) + s, q1 = q0 + 1, q2 = q0 + seg + 1, q3 = q2 + 1;
      idx.push(q0, q1, q2, q1, q3, q2);
    }
  }
  // closed underside so boughs read solid from below
  const topCount = rings * (seg + 1);
  for (let r = 0; r < rings; r++) {
    const t = r / (rings - 1);
    for (let s = 0; s <= seg; s++) {
      const a = (s / seg) * TAU;
      const p = pt(t, a);
      pos.push(p.x * 0.98, p.y - 0.05, p.z * 0.98);
      c.copy(under).lerp(deep, 0.35 + t * 0.3);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let r = 0; r < rings - 1; r++) {
    for (let s = 0; s < seg; s++) {
      const u0 = topCount + r * (seg + 1) + s, u1 = u0 + 1, u2 = u0 + seg + 1, u3 = u2 + 1;
      idx.push(u0, u2, u1, u1, u2, u3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function buildPineBoughsGeo(THREE) {
  const boughs = [
    { x: 0.55, y: 1.55, z: 0.35, radius: 1.55, height: 1.0, rotY: 0.4, tiltX: 0.28, tiltZ: -0.22, seed: 0.7 },
    { x: -0.62, y: 2.55, z: -0.28, radius: 1.45, height: 0.95, rotY: 2.2, tiltX: -0.26, tiltZ: 0.25, seed: 2.1 },
    { x: 0.2, y: 3.55, z: -0.6, radius: 1.35, height: 0.9, rotY: 4.0, tiltX: 0.3, tiltZ: 0.18, seed: 3.7 },
    { x: -0.35, y: 4.5, z: 0.5, radius: 1.18, height: 0.82, rotY: 5.3, tiltX: -0.22, tiltZ: -0.24, seed: 5.1 },
    { x: 0.12, y: 5.35, z: 0.05, radius: 0.95, height: 0.72, rotY: 1.2, tiltX: 0.15, tiltZ: 0.12, seed: 6.4 },
  ];
  const geos = [];
  for (const b of boughs) {
    const g = pineBoughGeo(THREE, { radius: b.radius, height: b.height, seg: 8, rings: 3, seed: b.seed });
    g.rotateX(b.tiltX);
    g.rotateZ(b.tiltZ);
    g.rotateY(b.rotY);
    g.translate(b.x, b.y, b.z);
    geos.push(g);
  }
  return mergeGeos(THREE, geos, false);
}

function cardQuadGeo(THREE, w, h) {
  const hw = w / 2;
  const pos = [
    -hw, 0, 0, hw, 0, 0, hw, h, 0, -hw, h, 0,
    0, 0, -hw, 0, 0, hw, 0, h, hw, 0, h, -hw,
  ];
  const uv = [0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1];
  const nor = [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  fillColor(THREE, g, 0xffffff);
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  return g;
}

function buildFernCrownParts(THREE) {
  const vertexGeos = [];
  const cardGeos = [];
  const trunkPts = [
    new THREE.Vector3(0.0, -0.22, 0.0),
    new THREE.Vector3(0.2, 1.0, 0.05),
    new THREE.Vector3(-0.1, 2.1, 0.0),
    new THREE.Vector3(0.22, 3.1, 0.08),
    new THREE.Vector3(-0.05, 4.1, 0.02),
    new THREE.Vector3(0.16, 5.0, 0.05),
  ];
  vertexGeos.push(barkPaint(THREE, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(trunkPts), 9, 0.27, 5, false), 5.2));
  const branchDefs = [
    [new THREE.Vector3(0.18, 4.9, 0.05), new THREE.Vector3(0.8, 5.6, 0.4), new THREE.Vector3(1.4, 6.1, 0.5)],
    [new THREE.Vector3(0.02, 4.6, 0.02), new THREE.Vector3(-0.8, 5.2, -0.35), new THREE.Vector3(-1.5, 5.6, -0.4)],
  ];
  for (const b of branchDefs) {
    vertexGeos.push(barkPaint(THREE, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(b), 4, 0.09, 4, false), 5.8));
  }
  bellPart(THREE, 1.25, 5.75, 0.44, 0.8, vertexGeos);
  bellPart(THREE, -1.3, 5.3, -0.36, 0.75, vertexGeos);
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.1, 0.06),
    new THREE.Vector2(0.15, 0.16),
    new THREE.Vector2(0.08, 0.27),
    new THREE.Vector2(0.0, 0.31),
  ];
  const crown = new THREE.LatheGeometry(profile, 6);
  crown.translate(0.16, 5.36, 0.05);
  paintGeo(THREE, crown, (x, y, z, c) => {
    const t = clamp((y - 5.36) / 0.31, 0, 1);
    c.copy(color(THREE, PAL.bulbLow)).lerp(color(THREE, PAL.bulbHigh), t * 0.95);
  });
  vertexGeos.push(crown);
  vertexGeos.push(bladeGeo(THREE, {
    baseX: 0.05, baseZ: 0.05, baseY: 2.3, height: 1.25, width: 0.33,
    leanX: -0.72, leanZ: 0.24, rows: 4,
    dark: PAL.canopyDeep, mid: PAL.canopyMid, tip: PAL.canopyLight,
  }));

  // Layered crossed leaf-cluster cards around the crown (canvas-painted alpha).
  const cards = [
    { y: 4.9, x: 0.0, z: 0.0, w: 3.6, h: 3.2, rot: 0.2, tilt: 0.16, roll: 0.18 },
    { y: 5.1, x: 0.0, z: 0.0, w: 3.4, h: 3.0, rot: 2.3, tilt: -0.18, roll: -0.15 },
    { y: 5.6, x: 0.55, z: 0.4, w: 2.7, h: 2.5, rot: 4.1, tilt: 0.2, roll: 0.3 },
    { y: 5.4, x: -0.6, z: -0.35, w: 2.8, h: 2.6, rot: 5.3, tilt: -0.2, roll: -0.25 },
    { y: 6.3, x: 0.15, z: 0.1, w: 2.2, h: 2.1, rot: 1.1, tilt: 0.22, roll: 0.2 },
    { y: 6.5, x: 0.0, z: 0.0, w: 1.8, h: 1.7, rot: 3.7, tilt: -0.12, roll: -0.2 },
  ];
  for (const cdef of cards) {
    const q = cardQuadGeo(THREE, cdef.w, cdef.h);
    q.rotateX(cdef.tilt);
    q.rotateZ(cdef.roll);
    q.rotateY(cdef.rot);
    q.translate(cdef.x, cdef.y - cdef.h * 0.35, cdef.z);
    cardGeos.push(q);
  }
  return {
    vertex: mergeGeos(THREE, vertexGeos, false),
    cards: mergeGeos(THREE, cardGeos, true),
  };
}

function buildGrassCardGeo(THREE) {
  return cardQuadGeo(THREE, 0.95, 1.0);
}

// ---------- Canvas-painted textures (gouache alpha cards) ----------
function makeCanvasTexture(THREE, w, h, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, w, h);
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function seeded(i) {
  const x = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
  return x - Math.floor(x);
}

function scallopTier(ctx, cx, cy, rx, ry, lobes, phase, seed, colors) {
  ctx.save();
  ctx.beginPath();
  const n = 40;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = Math.PI + t * Math.PI; // left -> right over the top
    const lob = 1 + 0.1 * Math.cos(lobes * a * 2 + phase) * Math.sin(t * Math.PI);
    const x = cx + Math.cos(a) * rx * (1 + 0.02 * lob);
    const y = cy + Math.sin(a) * ry * lob;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  // warm underside droop
  ctx.quadraticCurveTo(cx + rx * 0.55, cy + ry * 0.5, cx, cy + ry * 0.36);
  ctx.quadraticCurveTo(cx - rx * 0.55, cy + ry * 0.5, cx - rx, cy);
  ctx.closePath();
  ctx.fillStyle = colors.deep;
  ctx.fill();
  // mid body
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = Math.PI + t * Math.PI;
    const lob = 1 + 0.1 * Math.cos(lobes * a * 2 + phase) * Math.sin(t * Math.PI);
    const x = cx + Math.cos(a) * rx * 0.88 * (1 + 0.02 * lob);
    const y = cy + 2 + Math.sin(a) * ry * 0.8 * lob;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.quadraticCurveTo(cx, cy + ry * 0.12, cx - rx * 0.88, cy + 2);
  ctx.closePath();
  ctx.fillStyle = colors.mid;
  ctx.fill();
  // warm rim arcs
  ctx.strokeStyle = colors.rim;
  ctx.lineWidth = Math.max(2, rx * 0.035);
  ctx.lineCap = "round";
  for (let k = 0; k < lobes; k++) {
    const t0 = (k + 0.18) / lobes;
    const t1 = (k + 0.72) / lobes;
    ctx.beginPath();
    for (let i = 0; i <= 8; i++) {
      const t = t0 + (t1 - t0) * (i / 8);
      const a = Math.PI + t * Math.PI;
      const lob = 1 + 0.1 * Math.cos(lobes * a * 2 + phase) * Math.sin(t * Math.PI);
      const x = cx + Math.cos(a) * rx * 0.98 * (1 + 0.02 * lob);
      const y = cy + Math.sin(a) * ry * 0.95 * lob + 3;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // underside shadow band + ribs
  ctx.fillStyle = colors.under;
  ctx.beginPath();
  ctx.ellipse(cx, cy + ry * 0.24, rx * 0.72, ry * 0.26, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = colors.underDark;
  ctx.lineWidth = Math.max(1.5, rx * 0.02);
  for (let k = 0; k < 4; k++) {
    const a = Math.PI * (0.2 + k * 0.2);
    ctx.beginPath();
    ctx.moveTo(cx, cy + ry * 0.1);
    ctx.lineTo(cx + Math.cos(a) * rx * 0.85, cy + ry * 0.2 + Math.sin(a) * ry * 0.1);
    ctx.stroke();
  }
  ctx.restore();
}

function drawTrunk(ctx, w, h, sway, seed) {
  ctx.save();
  ctx.fillStyle = "#6a4a34";
  ctx.beginPath();
  ctx.moveTo(w * 0.44, h);
  ctx.bezierCurveTo(w * (0.44 + sway), h * 0.68, w * (0.5 - sway), h * 0.48, w * 0.5, h * 0.3);
  ctx.lineTo(w * 0.54, h * 0.3);
  ctx.bezierCurveTo(w * (0.56 - sway), h * 0.5, w * (0.5 + sway), h * 0.7, w * 0.58, h);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#b98a67";
  ctx.lineWidth = w * 0.018;
  ctx.beginPath();
  ctx.moveTo(w * 0.55, h * 0.95);
  ctx.bezierCurveTo(w * (0.55 + sway), h * 0.7, w * 0.53, h * 0.5, w * 0.515, h * 0.35);
  ctx.stroke();
  // knee roots
  ctx.strokeStyle = "#5c3f2d";
  ctx.lineWidth = w * 0.03;
  ctx.beginPath();
  ctx.moveTo(w * 0.47, h * 0.93);
  ctx.quadraticCurveTo(w * 0.37, h * 0.96, w * 0.31, h);
  ctx.moveTo(w * 0.55, h * 0.93);
  ctx.quadraticCurveTo(w * 0.64, h * 0.96, w * 0.69, h);
  ctx.stroke();
  ctx.restore();
}

function drawBell(ctx, x, y, s, seed) {
  ctx.save();
  ctx.fillStyle = "#d98d72";
  ctx.beginPath();
  ctx.moveTo(x - s * 0.45, y - s * 0.75);
  ctx.quadraticCurveTo(x, y - s * 1.02, x + s * 0.45, y - s * 0.75);
  ctx.lineTo(x, y + s * 0.25);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#ffe2a8";
  ctx.beginPath();
  ctx.ellipse(x - s * 0.12, y - s * 0.62, s * 0.15, s * 0.24, -0.4, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawLeafCluster(ctx, x, y, r, angle, seed, colors) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const n = 9;
  for (let i = 0; i < n; i++) {
    const spread = (i / (n - 1) - 0.5) * 1.9;
    const len = r * (0.72 + 0.3 * Math.sin(i * 2.1 + seed));
    const wid = r * (0.16 + 0.08 * seeded(seed + i));
    ctx.save();
    ctx.rotate(spread);
    const grad = ctx.createLinearGradient(0, 0, 0, -len);
    grad.addColorStop(0, colors.deep);
    grad.addColorStop(0.55, colors.mid);
    grad.addColorStop(1, colors.rim);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-wid, -len * 0.35, -wid * 0.9, -len * 0.78, 0, -len);
    ctx.bezierCurveTo(wid * 0.9, -len * 0.78, wid, -len * 0.35, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = colors.deep;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = Math.max(1, r * 0.012);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -len * 0.94);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawParasolCard(ctx, w, h) {
  drawTrunk(ctx, w, h, 0.025, 1.2);
  const colors = {
    deep: "#4c5a3c", mid: "#86a06b", rim: "#f2e6bc",
    under: "#8f6e58", underDark: "#6e5a4c",
  };
  scallopTier(ctx, w * 0.5, h * 0.44, w * 0.42, h * 0.2, 5, 0.6, 1.3, colors);
  scallopTier(ctx, w * 0.5, h * 0.3, w * 0.28, h * 0.14, 6, 2.3, 2.7, colors);
  scallopTier(ctx, w * 0.49, h * 0.19, w * 0.17, h * 0.09, 4, 4.1, 4.1, colors);
  // LD-053: two offset canopy clusters break the umbrella's symmetry at range.
  scallopTier(ctx, w * 0.32, h * 0.4, w * 0.22, h * 0.11, 4, 1.8, 2.9, colors);
  scallopTier(ctx, w * 0.69, h * 0.36, w * 0.2, h * 0.1, 4, 3.4, 3.8, colors);
  drawBell(ctx, w * 0.25, h * 0.62, w * 0.055, 1);
  drawBell(ctx, w * 0.68, h * 0.65, w * 0.05, 2);
  drawBell(ctx, w * 0.48, h * 0.11, w * 0.06, 3);
}

function drawPineCard(ctx, w, h) {
  // LD-053: layered asymmetric foliage clusters (not stacked cones): seven
  // overlapping scalloped bough blobs, offset left/right with lit upper rims
  // and a visible trunk break so the silhouette reads as a real pine at 150m.
  ctx.save();
  ctx.fillStyle = "#6a4a34";
  ctx.beginPath();
  ctx.moveTo(w * 0.46, h);
  ctx.lineTo(w * 0.49, h * 0.28);
  ctx.lineTo(w * 0.52, h * 0.28);
  ctx.lineTo(w * 0.55, h);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#b98a67";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w * 0.535, h * 0.96);
  ctx.lineTo(w * 0.525, h * 0.55);
  ctx.stroke();
  ctx.restore();
  const colors = { deep: "#3f5a3e", mid: "#6d8a54", rim: "#d9d49a" };
  // [cx, cy, rx, ry, phase, seed] back to front, bottom-up
  const clusters = [
    [0.5, 0.8, 0.38, 0.155, 0.0, 1.2],
    [0.33, 0.66, 0.26, 0.145, -0.3, 2.4],
    [0.68, 0.62, 0.25, 0.145, 0.28, 3.1],
    [0.5, 0.5, 0.31, 0.16, 0.06, 4.6],
    [0.41, 0.36, 0.225, 0.135, -0.16, 5.7],
    [0.61, 0.3, 0.2, 0.12, 0.16, 6.3],
    [0.5, 0.18, 0.125, 0.105, 0.0, 7.4],
  ];
  for (const [cx, cy, rx, ry, phase, seed] of clusters) {
    ctx.save();
    ctx.beginPath();
    const n = 42;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const a = Math.PI * 2 * t;
      const scallop = 1 + 0.14 * Math.cos(a * 7 + seed * 2.1) + 0.07 * Math.sin(a * 3 + phase * 5);
      const x = w * (cx + Math.cos(a) * rx * scallop);
      const y = h * (cy + Math.sin(a) * ry * scallop);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = colors.deep;
    ctx.fill();
    // mid body slightly lifted
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const a = Math.PI * 2 * t;
      const scallop = 1 + 0.14 * Math.cos(a * 7 + seed * 2.1);
      const x = w * (cx + Math.cos(a) * rx * 0.78 * scallop);
      const y = h * (cy - 0.014 + Math.sin(a) * ry * 0.66 * scallop);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = colors.mid;
    ctx.fill();
    // lit bough strokes on the upper arc
    ctx.strokeStyle = colors.rim;
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    for (let k = 0; k < 4; k++) {
      const a0 = Math.PI + (0.22 + k * 0.19) * Math.PI;
      const a1 = a0 + 0.14;
      const s0 = 1 + 0.14 * Math.cos(a0 * 7 + seed * 2.1);
      const s1 = 1 + 0.14 * Math.cos(a1 * 7 + seed * 2.1);
      ctx.beginPath();
      ctx.moveTo(w * (cx + Math.cos(a0) * rx * 0.82 * s0), h * (cy + Math.sin(a0) * ry * 0.72 * s0));
      ctx.lineTo(w * (cx + Math.cos(a1) * rx * 0.82 * s1), h * (cy + Math.sin(a1) * ry * 0.72 * s1));
      ctx.stroke();
    }
    // soft under-shadow crescent
    ctx.fillStyle = "rgba(50, 62, 44, 0.35)";
    ctx.beginPath();
    ctx.ellipse(w * cx, h * (cy + ry * 0.42), w * rx * 0.62, h * ry * 0.24, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

function drawFernCrownCard(ctx, w, h) {
  drawTrunk(ctx, w, h, -0.03, 2.3);
  ctx.strokeStyle = "#6a4a34";
  ctx.lineWidth = w * 0.035;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(w * 0.51, h * 0.42);
  ctx.quadraticCurveTo(w * 0.68, h * 0.32, w * 0.79, h * 0.28);
  ctx.moveTo(w * 0.5, h * 0.45);
  ctx.quadraticCurveTo(w * 0.32, h * 0.36, w * 0.22, h * 0.32);
  ctx.stroke();
  const colors = { deep: "#425a3d", mid: "#7fa466", rim: "#f0e5b0" };
  drawLeafCluster(ctx, w * 0.5, h * 0.48, h * 0.26, -0.15, 1.7, colors);
  drawLeafCluster(ctx, w * 0.36, h * 0.4, h * 0.21, -0.75, 3.1, colors);
  drawLeafCluster(ctx, w * 0.66, h * 0.36, h * 0.22, 0.7, 4.9, colors);
  drawLeafCluster(ctx, w * 0.48, h * 0.24, h * 0.18, 0.1, 6.2, colors);
  drawLeafCluster(ctx, w * 0.69, h * 0.2, h * 0.14, 0.95, 2.2, colors);
  drawBell(ctx, w * 0.78, h * 0.35, w * 0.05, 1);
  drawBell(ctx, w * 0.23, h * 0.4, w * 0.045, 2);
}

function drawGrassCard(ctx, w, h) {
  const blades = 15;
  for (let i = 0; i < blades; i++) {
    const t = i / (blades - 1);
    const baseX = w * (0.5 + (t - 0.5) * 0.42);
    const lean = (t - 0.5) * 0.55 + (seeded(i + 1) - 0.5) * 0.25;
    const len = h * (0.35 + 0.55 * seeded(i * 2.3 + 0.6));
    const tipX = baseX + Math.sin(lean) * len * 0.65;
    const tipY = h - len;
    const grad = ctx.createLinearGradient(baseX, h, baseX, tipY);
    grad.addColorStop(0, "#4f6440");
    grad.addColorStop(0.5, "#7f9a5c");
    grad.addColorStop(1, "#e6dea0");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(baseX - w * 0.022, h);
    ctx.quadraticCurveTo(baseX + Math.sin(lean) * len * 0.3 - w * 0.02, h - len * 0.55, tipX, tipY);
    ctx.quadraticCurveTo(baseX + Math.sin(lean) * len * 0.35 + w * 0.018, h - len * 0.5, baseX + w * 0.022, h);
    ctx.closePath();
    ctx.fill();
  }
}

function drawFernCard(ctx, w, h) {
  const fronds = 8;
  for (let f = 0; f < fronds; f++) {
    const t = f / (fronds - 1);
    const ang = -Math.PI * 0.5 + (t - 0.5) * 1.85;
    const len = h * (0.44 + 0.2 * Math.sin(t * Math.PI) + 0.1 * seeded(f + 2));
    const baseX = w * 0.5, baseY = h * 0.98;
    ctx.save();
    ctx.translate(baseX, baseY);
    ctx.rotate(ang + Math.PI * 0.5);
    const grad = ctx.createLinearGradient(0, 0, 0, -len);
    grad.addColorStop(0, "#415b3d");
    grad.addColorStop(0.55, "#7c9f66");
    grad.addColorStop(1, "#d7d694");
    ctx.strokeStyle = grad;
    ctx.lineWidth = Math.max(2, w * 0.016);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(w * 0.06, -len * 0.5, 0, -len);
    ctx.stroke();
    const pairs = 10;
    for (let p = 1; p <= pairs; p++) {
      const u = p / (pairs + 1);
      const y = -len * u;
      const half = (len * 0.24) * Math.sin(u * Math.PI) + 3;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.quadraticCurveTo(-half * 0.6, y - half * 0.35, -half, y - half * 0.55);
      ctx.quadraticCurveTo(-half * 0.4, y + half * 0.15, 0, y + half * 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.quadraticCurveTo(half * 0.6, y - half * 0.35, half, y - half * 0.55);
      ctx.quadraticCurveTo(half * 0.4, y + half * 0.15, 0, y + half * 0.1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawRockCard(ctx, w, h) {
  ctx.save();
  ctx.beginPath();
  const n = 18;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU - Math.PI * 0.5;
    const r = 0.34;
    const wobble = 0.82 + 0.22 * seeded(i * 1.7 + 2.1);
    const x = w * 0.5 + Math.cos(a) * w * r * wobble * 1.25;
    const y = h * 0.62 + Math.sin(a) * h * r * wobble * 0.92;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = "#8d6f58";
  ctx.fill();
  ctx.restore();
  // facets
  ctx.fillStyle = "#b99a76";
  ctx.beginPath();
  ctx.moveTo(w * 0.36, h * 0.44);
  ctx.quadraticCurveTo(w * 0.52, h * 0.3, w * 0.66, h * 0.42);
  ctx.quadraticCurveTo(w * 0.56, h * 0.62, w * 0.38, h * 0.68);
  ctx.closePath();
  ctx.fill();
  // moss cap
  ctx.fillStyle = "#8fa06b";
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.36, w * 0.28, h * 0.13, -0.08, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = "#f0e6b8";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(w * 0.48, h * 0.33, w * 0.2, h * 0.07, -0.1, Math.PI * 1.05, Math.PI * 1.9);
  ctx.stroke();
  ctx.fillStyle = "#5f4b3b";
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.86, w * 0.3, h * 0.06, 0, 0, TAU);
  ctx.fill();
}

// ---------- Shaders ----------
const FOLIAGE_VERT = `
attribute vec3 color;
uniform float uTime;
uniform float uSway;
uniform float uFogNear;
uniform float uFogFar;
varying vec3 vColor;
varying vec3 vNormalW;
varying vec3 vWorldPos;
varying float vFog;
#ifdef USE_MAP
varying vec2 vUv;
#endif
void main() {
  vec3 p = position;
  vec3 origin = vec3(0.0);
  #ifdef USE_INSTANCING
    origin = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  #endif
  float h = max(p.y, 0.0);
  float phase = origin.x * 0.33 + origin.z * 0.27;
  float gust = sin(uTime * 1.15 + phase) * 0.62 + sin(uTime * 2.35 + phase * 1.63 + 1.3) * 0.38;
  float bend = uSway * h * h * gust;
  p.x += bend;
  p.z += bend * 0.55;
  #ifdef USE_INSTANCING
    vec4 wp = instanceMatrix * vec4(p, 1.0);
    vec3 wn = normalize(mat3(instanceMatrix) * normal);
  #else
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vec3 wn = normalize(mat3(modelMatrix) * normal);
  #endif
  vColor = color;
  #ifdef USE_INSTANCING_COLOR
    vColor *= instanceColor;
  #endif
  vNormalW = wn;
  vWorldPos = wp.xyz;
  vec4 mv = viewMatrix * wp;
  vFog = smoothstep(uFogNear, uFogFar, -mv.z);
  #ifdef USE_MAP
    vUv = uv;
  #endif
  gl_Position = projectionMatrix * mv;
}
`;

const FOLIAGE_FRAG = `
uniform vec3 uSun;
uniform vec3 uShade;
uniform vec3 uInk;
uniform vec3 uFogColor;
uniform float uRimInk;
#ifdef USE_MAP
uniform sampler2D uMap;
uniform float uAlphaTest;
varying vec2 vUv;
#endif
varying vec3 vColor;
varying vec3 vNormalW;
varying vec3 vWorldPos;
varying float vFog;
void main() {
  #ifdef USE_MAP
    vec4 tex = texture2D(uMap, vUv);
    if (tex.a < uAlphaTest) discard;
    vec3 base = vColor * tex.rgb;
  #else
    vec3 base = vColor;
  #endif
  vec3 n = normalize(vNormalW);
  if (!gl_FrontFacing) n = -n;
  float ndl = dot(n, normalize(uSun));
  float lit = smoothstep(-0.30, 0.55, ndl);
  vec3 col = mix(base * uShade, base, lit);
  col = mix(col, base * 1.10 + vec3(0.04, 0.03, 0.02), smoothstep(0.45, 0.95, ndl) * 0.45);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float rim = pow(1.0 - clamp(abs(dot(n, V)), 0.0, 1.0), 2.2);
  col = mix(col, uInk, smoothstep(0.55, 0.95, rim) * uRimInk);
  float grain = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);
  col *= 0.97 + grain * 0.06;
  col = mix(col, uFogColor, vFog);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const POINT_VERT = `
attribute vec3 color;
attribute float aSize;
uniform float uPixelRatio;
uniform float uFogNear;
uniform float uFogFar;
varying vec3 vColor;
varying float vFog;
void main() {
  vColor = color;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float dist = max(1.0, -mv.z);
  gl_PointSize = clamp(aSize * uPixelRatio * (300.0 / dist), 1.5, 46.0);
  vFog = smoothstep(uFogNear, uFogFar, dist);
  gl_Position = projectionMatrix * mv;
}
`;

const POINT_FRAG = `
uniform vec3 uFogColor;
varying vec3 vColor;
varying float vFog;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r2 = dot(d, d);
  if (r2 > 0.25) discard;
  vec3 col = vColor;
  col = mix(col * 0.72, col, smoothstep(0.25, 0.02, r2));
  col *= 1.0 - smoothstep(0.12, 0.25, r2) * 0.35;
  col = mix(col, uFogColor, vFog);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// ---------- Species configuration ----------
function speciesDefs(THREE, textures, library) {
  return [
    {
      id: "parasolTree",
      name: "Parasol Lantern Tree",
      tier: "hero",
      height: 8.8,
      footRadius: 0.95,
      perHa: 1.0,
      regionWeights: { moss: 1.25, crystal: 0.45, autumn: 1.15, wetland: 0.85 },
      scale: [0.82, 1.24],
      rotJitter: 0.05,
      nearRadius: 62,
      midRadius: 165,
      farRadius: 260,
      sink: 0.12,
      minWater: 4.0,
      maxWater: 999,
      maxSlope: 0.5,
      moistureFalloff: 0,
      clearRadius: 4.5,
      pointSize: 7.2,
      pointColor: 0x7f9a5c,
      cardTexture: textures.parasolCard,
      nearParts: [
        { geometry: library.parasolGeo, map: null, sway: 0.013, rimInk: 0.30, alphaTest: 0.0 },
      ],
      cardSway: 0.014,
      cardRimInk: 0.25,
    },
    {
      id: "mossPine",
      name: "Moss Pine (Kenney library LOD0)",
      tier: "hero",
      height: 7.0,
      footRadius: 0.5,
      perHa: 0.9,
      regionWeights: { moss: 1.15, crystal: 0.75, autumn: 1.2, wetland: 0.9 },
      scale: [0.86, 1.3],
      rotJitter: 0.04,
      nearRadius: 62,
      midRadius: 165,
      farRadius: 260,
      sink: 0.1,
      minWater: 4.0,
      maxWater: 999,
      maxSlope: 0.5,
      moistureFalloff: 0,
      clearRadius: 4.5,
      pointSize: 6.8,
      pointColor: 0x5f7a4f,
      cardTexture: textures.pineCard,
      nearParts: [
        { geometry: library.pine.geometry, map: null, sway: 0.011, rimInk: 0.30, alphaTest: 0.0 },
      ],
      cardSway: 0.012,
      cardRimInk: 0.25,
    },
    {
      id: "fernCrown",
      name: "Fern Crown Tree",
      tier: "hero",
      height: 8.1,
      footRadius: 0.6,
      perHa: 0.8,
      regionWeights: { moss: 0.95, crystal: 0.5, autumn: 1.05, wetland: 1.35 },
      scale: [0.82, 1.22],
      rotJitter: 0.055,
      nearRadius: 62,
      midRadius: 165,
      farRadius: 260,
      sink: 0.12,
      minWater: 3.6,
      maxWater: 999,
      maxSlope: 0.5,
      moistureFalloff: 0,
      clearRadius: 4.5,
      pointSize: 7.0,
      pointColor: 0x728f55,
      cardTexture: textures.fernCrownCard,
      nearParts: [
        { geometry: library.fernCrownParts.vertex, map: null, sway: 0.013, rimInk: 0.30, alphaTest: 0.0 },
        { geometry: library.fernCrownParts.cards, map: textures.leafCluster, sway: 0.02, rimInk: 0.16, alphaTest: 0.35 },
      ],
      cardSway: 0.014,
      cardRimInk: 0.25,
    },
    {
      id: "fernPatch",
      name: "Fern Patch (Poly Haven library LOD0)",
      tier: "ground",
      height: 1.1,
      footRadius: 0.45,
      perHa: 30,
      regionWeights: { moss: 1.3, crystal: 0.35, autumn: 0.95, wetland: 1.4 },
      scale: [0.72, 1.32],
      rotJitter: 0.12,
      nearRadius: 24,
      midRadius: 86,
      farRadius: 185,
      sink: 0.03,
      minWater: 0.9,
      maxWater: 20,
      maxSlope: 0.5,
      moistureFalloff: 12,
      clearRadius: 0.9,
      pointSize: 1.6,
      pointColor: 0x86a56a,
      cardTexture: textures.fernCard,
      nearParts: [
        { geometry: library.fern.geometry, map: library.fern.texture, sway: 0.022, rimInk: 0.2, alphaTest: 0.02 },
      ],
      cardSway: 0.085,
      cardRimInk: 0.14,
    },
    {
      id: "grassTuft",
      name: "Grass Tuft",
      tier: "ground",
      height: 0.78,
      footRadius: 0.22,
      perHa: 240,
      regionWeights: { moss: 1.25, crystal: 0.45, autumn: 1.0, wetland: 1.25 },
      scale: [0.65, 1.25],
      rotJitter: 0.16,
      nearRadius: 26,
      midRadius: 88,
      farRadius: 190,
      sink: 0.02,
      minWater: 0.8,
      maxWater: 18,
      maxSlope: 0.55,
      moistureFalloff: 12,
      clearRadius: 0.45,
      pointSize: 1.18,
      pointColor: 0x9fae6d,
      cardTexture: textures.grassCard,
      nearParts: [
        { geometry: library.grassCardGeo, map: textures.grassCard, sway: 0.095, rimInk: 0.12, alphaTest: 0.3 },
      ],
      cardSway: 0.095,
      cardRimInk: 0.12,
    },
    {
      id: "mossRock",
      name: "Moss Rock (Poly Haven library LOD0)",
      tier: "prop",
      height: 1.8,
      footRadius: 1.0,
      perHa: 5,
      regionWeights: { moss: 0.9, crystal: 1.45, autumn: 0.85, wetland: 0.8 },
      scale: [0.8, 1.6],
      rotJitter: 0.05,
      nearRadius: 34,
      midRadius: 95,
      farRadius: 200,
      sink: 0.16,
      minWater: 2.5,
      maxWater: 999,
      maxSlope: 0.6,
      moistureFalloff: 0,
      clearRadius: 2.0,
      pointSize: 3.2,
      pointColor: 0xa48a6c,
      cardTexture: textures.rockCard,
      nearParts: [
        { geometry: library.rock.geometry, map: library.rock.texture, sway: 0.0, rimInk: 0.2, alphaTest: 0.02 },
      ],
      cardSway: 0.0,
      cardRimInk: 0.18,
    },
  ];
}

// ---------- Main factory ----------
export async function createFloraPrototype(THREE, opts = {}) {
  const terrain = opts.terrain || createTerrainAdapter({ seed: opts.seed });
  const seed = terrain.seed;
  const timeUniform = { value: 0 };
  const sunUniform = { value: new THREE.Vector3(-0.42, 0.78, 0.46).normalize() };
  const shadeUniform = { value: new THREE.Color(0.68, 0.60, 0.58) };
  const inkUniform = { value: new THREE.Color(PAL.ink) };
  const fogColorUniform = { value: new THREE.Color(0xc9d2c0) };
  const fogNearUniform = { value: 72 };
  const fogFarUniform = { value: 235 };
  const pixelRatioUniform = { value: opts.pixelRatio || 1 };

  const group = new THREE.Group();
  group.name = "floraV2";

  // Shared materials factory.
  function makeFoliageMaterial(spec) {
    const s = spec || {};
    const uniforms = {
      uTime: timeUniform,
      uSun: sunUniform,
      uShade: shadeUniform,
      uInk: inkUniform,
      uFogColor: fogColorUniform,
      uFogNear: fogNearUniform,
      uFogFar: fogFarUniform,
      uSway: { value: s.sway || 0 },
      uRimInk: { value: s.rimInk === undefined ? 0.28 : s.rimInk },
    };
    const defines = {};
    if (s.map) {
      defines.USE_MAP = "";
      uniforms.uMap = { value: s.map };
      uniforms.uAlphaTest = { value: s.alphaTest || 0.3 };
    }
    return new THREE.ShaderMaterial({
      uniforms,
      defines,
      vertexShader: FOLIAGE_VERT,
      fragmentShader: FOLIAGE_FRAG,
      side: THREE.DoubleSide,
      transparent: false,
      depthWrite: true,
      fog: false,
    });
  }

  const pointMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uPixelRatio: pixelRatioUniform,
      uFogColor: fogColorUniform,
      uFogNear: fogNearUniform,
      uFogFar: fogFarUniform,
    },
    vertexShader: POINT_VERT,
    fragmentShader: POINT_FRAG,
    transparent: true,
    depthWrite: false,
    fog: false,
  });

  // ---------- Canvas textures ----------
  const textures = {
    parasolCard: makeCanvasTexture(THREE, 256, 256, drawParasolCard),
    pineCard: makeCanvasTexture(THREE, 256, 256, drawPineCard),
    fernCrownCard: makeCanvasTexture(THREE, 256, 256, drawFernCrownCard),
    grassCard: makeCanvasTexture(THREE, 256, 256, drawGrassCard),
    fernCard: makeCanvasTexture(THREE, 256, 256, drawFernCard),
    rockCard: makeCanvasTexture(THREE, 256, 256, drawRockCard),
    leafCluster: makeCanvasTexture(THREE, 512, 256, (ctx, w, h) => {
      const colors = { deep: "#425a3d", mid: "#7fa466", rim: "#f0e5b0" };
      drawLeafCluster(ctx, w * 0.3, h * 0.86, h * 0.7, -0.55, 1.1, colors);
      drawLeafCluster(ctx, w * 0.68, h * 0.9, h * 0.68, 0.5, 3.4, colors);
      drawLeafCluster(ctx, w * 0.5, h * 0.56, h * 0.56, 0.05, 5.2, colors);
    }),
  };

  // ---------- Library assets (CC0, LOD chosen for the slice budget) ----------
  // LD-052: the prototype drew the fern and moss rock at LOD0 (6,232 and
  // 11,000 tris) inside the near ring, pushing a valley frame to 311k tris
  // against the LD-044 mobile budget. They are 1.1u/1.8u groundcover, so the
  // slice draws them at LOD2 (1,416 / 816 tris); the hero pine stays LOD0.
  const LIB = "./assets/library/";
  const [pine, fern, rock] = await Promise.all([
    loadGltf(THREE, LIB + "kenney-pine-round-a/LOD0.gltf", {
      reskin: { leafsDark: "#7b955a", woodBarkDark: "#6b4a34" },
    }),
    loadGltf(THREE, LIB + "polyhaven-fern-02/LOD2.gltf"),
    loadGltf(THREE, LIB + "polyhaven-rock-moss-01/LOD2.gltf"),
  ]);
  // LD-053: merge lobed boughs into the library pine near geometry so its
  // silhouette breaks the symmetric cone at 50m without adding a draw call.
  const pineBoughsGeo = buildPineBoughsGeo(THREE);
  pine.geometry = mergeGeos(THREE, [pine.geometry, pineBoughsGeo], false);
  pine.tris += (pineBoughsGeo.index ? pineBoughsGeo.index.count : pineBoughsGeo.attributes.position.count) / 3;
  const libraryAssets = [
    { id: "kenney-pine-round-a", lod: "LOD0", tris: pine.tris, role: "mossPine hero near mesh (+LD-053 boughs)" },
    { id: "polyhaven-fern-02", lod: "LOD2", tris: fern.tris, role: "fernPatch groundcover near mesh" },
    { id: "polyhaven-rock-moss-01", lod: "LOD2", tris: rock.tris, role: "mossRock prop near mesh" },
  ];
  const library = {
    pine,
    fern,
    rock,
    parasolGeo: buildParasolTreeGeo(THREE),
    fernCrownParts: buildFernCrownParts(THREE),
    grassCardGeo: buildGrassCardGeo(THREE),
  };

  const defs = speciesDefs(THREE, textures, library);
  const crossedCardGeo = buildCrossedCardsGeo(THREE, 3, 0.94, 1.0);

  // ---------- Deterministic placement ----------
  const hash01 = (ix, iz, salt) => terrain.hash01(ix, iz, salt);
  function valueNoise01(x, z, salt) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
    const a = hash01(ix, iz, salt);
    const b = hash01(ix + 1, iz, salt);
    const c = hash01(ix, iz + 1, salt);
    const d = hash01(ix + 1, iz + 1, salt);
    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
  }
  const clearingAt = (x, z) =>
    valueNoise01(x * NEGATIVE_SPACE.clearingFrequency + 7.3, z * NEGATIVE_SPACE.clearingFrequency - 2.9, 77) >
    NEGATIVE_SPACE.clearingNoiseThreshold;

  const cells = new Map();
  const GRID = 8;
  const MAX_CLEAR = 4.5;
  const key = (ix, iz) => ix + "," + iz;
  const placedItems = [];
  function tooClose(x, z, radius) {
    const cx = Math.floor(x / GRID), cz = Math.floor(z / GRID);
    const span = Math.ceil((radius + MAX_CLEAR) / GRID);
    for (let dz = -span; dz <= span; dz++) {
      for (let dx = -span; dx <= span; dx++) {
        const list = cells.get(key(cx + dx, cz + dz));
        if (!list) continue;
        for (const it of list) {
          const ddx = x - it.x, ddz = z - it.z;
          const rr = radius + it.r;
          if (ddx * ddx + ddz * ddz < rr * rr) return true;
        }
      }
    }
    return false;
  }
  function registerPlaced(x, z, r) {
    const cx = Math.floor(x / GRID), cz = Math.floor(z / GRID);
    const k = key(cx, cz);
    if (!cells.has(k)) cells.set(k, []);
    const item = { x, z, r };
    cells.get(k).push(item);
    placedItems.push(item);
  }

  const instancesBySpecies = new Map();
  const statsBySpecies = new Map();
  const reg4 = [0, 0, 0, 0];

  // LD-053 grounding: seat every prop at the lowest terrain sample under its
  // footprint (minus sink), so nothing floats on a slope and the uphill side
  // embeds naturally. Footprint radius scales with the instance.
  function seatProp(def, x, z, scale) {
    const fr = (def.footRadius || 0.4) * scale;
    const terrainY = terrain.heightAt(x, z);
    let minH = terrainY;
    // Sample the footprint rim plus one inner ring so a prop can't hover on a
    // ridge between sparse samples.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.37;
      const h = terrain.heightAt(x + Math.cos(a) * fr, z + Math.sin(a) * fr);
      if (h < minH) minH = h;
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.37;
      const h = terrain.heightAt(x + Math.cos(a) * fr * 0.55, z + Math.sin(a) * fr * 0.55);
      if (h < minH) minH = h;
    }
    return { y: minH - def.sink, footRadius: fr, terrainY, minGround: minH, seatDrop: terrainY - minH };
  }

  for (let si = 0; si < defs.length; si++) {
    const def = defs[si];
    const list = [];
    const rng = terrain.rng(1000 + si * 37);
    const target = Math.round(def.perHa * SURVEY_AREA_HA);
    const maxAttempts = Math.max(400, target * (def.tier === "ground" ? 400 : 250));
    let attempts = 0;

    while (list.length < target && attempts < maxAttempts) {
      attempts++;
      const x = (rng() * 2 - 1) * SURVEY_HALF;
      const z = (rng() * 2 - 1) * SURVEY_HALF;
      const region = terrain.regionAt(x, z); // query contract: regionAt
      terrain.regionWeightsAt(x, z, reg4);
      const rw = def.regionWeights;
      const affinity = Math.max(
        0.05,
        reg4[0] * rw.moss + reg4[1] * rw.crystal + reg4[2] * rw.autumn + reg4[3] * rw.wetland,
      );
      if (rng() > clamp(affinity / 1.25, 0.05, 1)) continue;

      const wd = terrain.waterDistanceAt(x, z); // query contract: waterDistanceAt
      if (wd < def.minWater || wd > def.maxWater) continue;
      const slope = terrain.slopeAt(x, z); // query contract: slopeAt
      if (slope > def.maxSlope) continue;

      if (def.moistureFalloff > 0) {
        const moist = clamp(1 - (wd - def.minWater) / def.moistureFalloff, 0, 1);
        if (rng() > 0.10 + 0.90 * moist) continue;
      }

      // query contract: isBuildable (slope/water/height gate)
      if (!terrain.isBuildable(x, z, {
        maxSlope: def.maxSlope,
        waterMargin: def.minWater,
        minAboveWater: def.tier === "hero" ? 1.0 : def.tier === "prop" ? 0.6 : 0.3,
      })) continue;

      if (def.tier === "hero") {
        if (wd < NEGATIVE_SPACE.waterMargins.hero) continue;
        if (Math.hypot(x, z) < NEGATIVE_SPACE.spawnClearingRadius) continue;
        if (clearingAt(x, z)) continue;
        // Hero spacing: 2 * 4.5 = 9m minimum between heroes.
      } else if (def.tier === "ground") {
        if (clearingAt(x, z) && rng() > NEGATIVE_SPACE.groundcoverKeepInClearingChance) continue;
        if (Math.hypot(x, z) < 3.5 && rng() > 0.35) continue;
      } else if (clearingAt(x, z)) {
        continue;
      }

      if (tooClose(x, z, def.clearRadius)) continue;

      const scale = lerp(def.scale[0], def.scale[1], rng());
      const seat = seatProp(def, x, z, scale); // query contract: heightAt
      const y = seat.y;
      const rotY = rng() * TAU;
      const tiltX = (rng() - 0.5) * def.rotJitter * 2;
      const tiltZ = (rng() - 0.5) * def.rotJitter * 2;
      const phase = rng() * TAU;
      const shade = 0.82 + rng() * 0.34;
      const hue = (rng() - 0.5) * 0.03;
      const sat = (rng() - 0.5) * 0.05;
      const col = new THREE.Color(1, 1, 1);
      col.offsetHSL(hue, sat, (shade - 1) * 0.32);
      col.multiplyScalar(shade);
      // region tint blended at 55% so species keep their local palette
      col.r *= 1 + (region.tint[0] - 1) * 0.55;
      col.g *= 1 + (region.tint[1] - 1) * 0.55;
      col.b *= 1 + (region.tint[2] - 1) * 0.55;

      const inst = {
        species: def.id,
        x, z, y, scale, rotY, tiltX, tiltZ, phase,
        color: [col.r, col.g, col.b],
        regionId: region.id,
        regionIndex: region.index,
        waterDist: wd,
        slope,
        clearing: clearingAt(x, z),
        footRadius: seat.footRadius,
        terrainY: seat.terrainY,
        minGround: seat.minGround,
        seatDrop: seat.seatDrop,
      };
      list.push(inst);
      registerPlaced(x, z, def.clearRadius);
    }
    instancesBySpecies.set(def.id, list);
    def.placedTarget = target;
    def.placedActual = list.length;

    // Density stats by region + moisture mask.
    const byRegion = { moss: 0, crystal: 0, autumn: 0, wetland: 0 };
    const byMask = { riparian: 0, moist: 0, upland: 0 };
    for (const it of list) {
      byRegion[it.regionId] = (byRegion[it.regionId] || 0) + 1;
      if (it.waterDist <= 6) byMask.riparian++;
      else if (it.waterDist <= 20) byMask.moist++;
      else byMask.upland++;
    }
    statsBySpecies.set(def.id, {
      total: list.length,
      perHa: +(list.length / SURVEY_AREA_HA).toFixed(2),
      targetPerHa: def.perHa,
      byRegion,
      byRegionPerHa: Object.fromEntries(Object.entries(byRegion).map(([k, v]) => [k, +(v / SURVEY_AREA_HA).toFixed(2)])),
      byMask,
      byMaskPerHa: Object.fromEntries(Object.entries(byMask).map(([k, v]) => [k, +(v / SURVEY_AREA_HA).toFixed(2)])),
      scale: def.scale,
      height: def.height,
      tier: def.tier,
    });
  }

  const totalInstances = [...instancesBySpecies.values()].reduce((s, a) => s + a.length, 0);

  // ---------- Ring meshes ----------
  const ringState = {
    near: { total: 0, bySpecies: {}, tris: 0, meshes: 0 },
    mid: { total: 0, bySpecies: {}, tris: 0, meshes: 0 },
    far: { total: 0, bySpecies: {}, tris: 0, points: 1 },
  };
  const dummy = new THREE.Object3D();
  dummy.matrixAutoUpdate = false;
  const _col = new THREE.Color();

  for (const def of defs) {
    const list = instancesBySpecies.get(def.id);
    const cap = Math.max(1, list.length);
    def.nearMeshes = def.nearParts.map((part) => {
      const mat = makeFoliageMaterial({
        map: part.map,
        sway: part.sway,
        rimInk: part.rimInk,
        alphaTest: part.alphaTest,
      });
      const mesh = new THREE.InstancedMesh(part.geometry, mat, cap);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.name = `near:${def.id}:${part.map ? "cards" : "mesh"}`;
      group.add(mesh);
      return mesh;
    });
    const midMat = makeFoliageMaterial({
      map: def.cardTexture,
      sway: def.cardSway,
      rimInk: def.cardRimInk,
      alphaTest: 0.34,
    });
    const midMesh = new THREE.InstancedMesh(crossedCardGeo, midMat, cap);
    midMesh.count = 0;
    midMesh.frustumCulled = false;
    midMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    midMesh.name = `mid:${def.id}`;
    group.add(midMesh);
    def.midMesh = midMesh;

    // Precompute per-species triangle counts.
    def.nearTrisPerInstance = def.nearParts.reduce((sum, part) => {
      const g = part.geometry;
      return sum + (g.index ? g.index.count : g.attributes.position.count) / 3;
    }, 0);
    def.midTrisPerInstance = 6;
  }

  // One far point cloud for the whole flora.
  const pointCap = Math.max(1, totalInstances);
  const pointPositions = new Float32Array(pointCap * 3);
  const pointColors = new Float32Array(pointCap * 3);
  const pointSizes = new Float32Array(pointCap);
  const pointGeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pointPositions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const colAttr = new THREE.BufferAttribute(pointColors, 3);
  colAttr.setUsage(THREE.DynamicDrawUsage);
  const sizeAttr = new THREE.BufferAttribute(pointSizes, 1);
  sizeAttr.setUsage(THREE.DynamicDrawUsage);
  pointGeo.setAttribute("position", posAttr);
  pointGeo.setAttribute("color", colAttr);
  pointGeo.setAttribute("aSize", sizeAttr);
  pointGeo.setDrawRange(0, 0);
  const farPoints = new THREE.Points(pointGeo, pointMaterial);
  farPoints.frustumCulled = false;
  farPoints.renderOrder = 3;
  farPoints.name = "far:floraPoints";
  group.add(farPoints);

  const pointBaseColors = {};
  for (const def of defs) pointBaseColors[def.id] = new THREE.Color(def.pointColor);

  let lastCamX = NaN, lastCamZ = NaN, lastCamY = NaN;

  function rebuildRings(cameraPos, force = false) {
    if (!force &&
        Math.abs(cameraPos.x - lastCamX) < 0.05 &&
        Math.abs(cameraPos.y - lastCamY) < 0.05 &&
        Math.abs(cameraPos.z - lastCamZ) < 0.05) {
      return false;
    }
    lastCamX = cameraPos.x;
    lastCamY = cameraPos.y;
    lastCamZ = cameraPos.z;
    const camX = cameraPos.x, camZ = cameraPos.z;
    const near = { total: 0, bySpecies: {}, tris: 0, meshes: 0 };
    const mid = { total: 0, bySpecies: {}, tris: 0, meshes: 0 };
    const far = { total: 0, bySpecies: {}, tris: 0, points: 0 };
    let farCount = 0;

    for (const def of defs) {
      const list = instancesBySpecies.get(def.id);
      let nNear = 0, nMid = 0, nFar = 0;
      for (let i = 0; i < list.length; i++) {
        const inst = list[i];
        const dx = inst.x - camX, dz = inst.z - camZ;
        const d = Math.sqrt(dx * dx + dz * dz);
        if (d < def.nearRadius) {
          dummy.position.set(inst.x, inst.y, inst.z);
          dummy.rotation.set(inst.tiltX, inst.rotY, inst.tiltZ);
          dummy.scale.set(inst.scale, inst.scale, inst.scale);
          dummy.updateMatrix();
          for (const mesh of def.nearMeshes) {
            mesh.setMatrixAt(nNear, dummy.matrix);
            _col.setRGB(inst.color[0], inst.color[1], inst.color[2]);
            mesh.setColorAt(nNear, _col);
          }
          nNear++;
        } else if (d < def.midRadius) {
          dummy.position.set(inst.x, inst.y, inst.z);
          dummy.rotation.set(inst.tiltX * 0.5, inst.rotY, inst.tiltZ * 0.5);
          // LD-053: the crossed card is a unit quad; scale it to the species'
          // height (was only inst.scale, so 150m cards were 1u tall and
          // vanished into the fog instead of reading as hero silhouettes).
          const ms = inst.scale * def.height;
          dummy.scale.set(ms, ms, ms);
          dummy.updateMatrix();
          def.midMesh.setMatrixAt(nMid, dummy.matrix);
          _col.setRGB(inst.color[0], inst.color[1], inst.color[2]);
          def.midMesh.setColorAt(nMid, _col);
          nMid++;
        } else if (d < def.farRadius) {
          const base = pointBaseColors[def.id];
          const s = inst.scale;
          const o = farCount * 3;
          pointPositions[o] = inst.x;
          pointPositions[o + 1] = inst.y + def.height * s * 0.52;
          pointPositions[o + 2] = inst.z;
          pointColors[o] = base.r * inst.color[0];
          pointColors[o + 1] = base.g * inst.color[1];
          pointColors[o + 2] = base.b * inst.color[2];
          pointSizes[farCount] = def.pointSize * s * (0.85 + 0.3 * ((inst.phase / TAU) % 1));
          farCount++;
          nFar++;
        }
      }
      for (const mesh of def.nearMeshes) {
        mesh.count = nNear;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        if (nNear > 0) near.meshes++;
      }
      def.midMesh.count = nMid;
      def.midMesh.instanceMatrix.needsUpdate = true;
      if (def.midMesh.instanceColor) def.midMesh.instanceColor.needsUpdate = true;
      if (nMid > 0) mid.meshes++;
      near.bySpecies[def.id] = nNear;
      mid.bySpecies[def.id] = nMid;
      far.bySpecies[def.id] = nFar;
      near.total += nNear;
      mid.total += nMid;
      far.total += nFar;
      near.tris += nNear * def.nearTrisPerInstance;
      mid.tris += nMid * def.midTrisPerInstance;
    }
    pointGeo.setDrawRange(0, farCount);
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    far.points = farCount > 0 ? 1 : 0;
    ringState.near = near;
    ringState.mid = mid;
    ringState.far = far;
    return true;
  }

  // ---------- Terrain mesh + water ----------
  const TERRAIN_HALF = 220;
  const SEG = 96;
  const terrainGeo = new THREE.PlaneGeometry(TERRAIN_HALF * 2, TERRAIN_HALF * 2, SEG, SEG);
  terrainGeo.rotateX(-Math.PI / 2);
  const tpos = terrainGeo.getAttribute("position");
  const tcol = new Float32Array(tpos.count * 3);
  const lowA = new THREE.Color(0x6f8055), lowB = new THREE.Color(0x8c9c64);
  const high = new THREE.Color(0xa89676), mud = new THREE.Color(0x9a8a64);
  const rockC = new THREE.Color(0x9a8a72);
  const tmp = new THREE.Color();
  for (let i = 0; i < tpos.count; i++) {
    const x = tpos.getX(i), z = tpos.getZ(i);
    const h = terrain.heightAt(x, z);
    tpos.setY(i, h);
    const reg = terrain.regionAt(x, z);
    const slope = terrain.slopeAt(x, z);
    const wd = terrain.waterDistanceAt(x, z);
    const n = valueNoise01(x * 0.07 + 3.1, z * 0.07 - 1.7, 41);
    tmp.copy(lowA).lerp(lowB, clamp((h - 3) / 10, 0, 1) + (n - 0.5) * 0.5);
    tmp.lerp(mud, clamp(1 - wd / 4.5, 0, 1) * 0.75);
    tmp.lerp(high, clamp((h - 8) / 8, 0, 1) * 0.7);
    tmp.lerp(rockC, clamp((slope - 0.3) / 0.45, 0, 1) * 0.8);
    tmp.r *= 1 + (reg.tint[0] - 1) * 0.45;
    tmp.g *= 1 + (reg.tint[1] - 1) * 0.45;
    tmp.b *= 1 + (reg.tint[2] - 1) * 0.45;
    tcol[i * 3] = tmp.r;
    tcol[i * 3 + 1] = tmp.g;
    tcol[i * 3 + 2] = tmp.b;
  }
  terrainGeo.setAttribute("color", new THREE.BufferAttribute(tcol, 3));
  terrainGeo.computeVertexNormals();
  terrainGeo.computeBoundingSphere();
  const terrainMat = makeFoliageMaterial({ map: null, sway: 0, rimInk: 0.05 });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.name = "terrain";
  group.add(terrainMesh);

  const waterGeo = new THREE.PlaneGeometry(TERRAIN_HALF * 2, TERRAIN_HALF * 2, 1, 1);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshBasicMaterial({
    color: 0x7ea6a8,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = terrain.WATER_LEVEL;
  waterMesh.name = "water";
  group.add(waterMesh);

  // ---------- Helpers exposed to main / debug ----------
  function updateTime(t) {
    timeUniform.value = t;
  }
  function setPixelRatio(r) {
    pixelRatioUniform.value = r;
  }
  function stats() {
    const species = {};
    for (const def of defs) {
      species[def.id] = {
        ...statsBySpecies.get(def.id),
        nearTrisPerInstance: def.nearTrisPerInstance,
        midTrisPerInstance: def.midTrisPerInstance,
        placedTarget: def.placedTarget,
        placedActual: def.placedActual,
      };
    }
    return {
      survey: { half: SURVEY_HALF, areaHa: +SURVEY_AREA_HA.toFixed(4) },
      totalInstances,
      species,
      rings: JSON.parse(JSON.stringify(ringState)),
      wind: { time: timeUniform.value, swayHeights: "h^2 per vertex", speciesSway: Object.fromEntries(defs.map((d) => [d.id, d.nearParts.map((p) => p.sway)])) },
      libraryAssets,
      textures: Object.keys(textures).length + 2,
      negativeSpace: NEGATIVE_SPACE,
      terrainContract: terrain.contract || ["heightAt", "slopeAt", "waterDistanceAt", "isBuildable", "regionAt"],
      grounding: groundingAudit(),
      cameraAssetHash: lastCamX,
    };
  }
  function getHeroInstances() {
    const out = [];
    for (const def of defs) {
      if (def.tier !== "hero") continue;
      const list = instancesBySpecies.get(def.id);
      for (let i = 0; i < list.length; i++) out.push({ species: def.id, index: i, x: list[i].x, y: list[i].y, z: list[i].z, height: def.height * list[i].scale });
    }
    return out;
  }
  function getSpeciesPositions(id) {
    return instancesBySpecies.get(id) || [];
  }

  // LD-052 slice hook: sync the flora shader fog with the host scene fog.
  function setFog(color, near, far) {
    fogColorUniform.value.copy(color);
    fogNearUniform.value = near;
    fogFarUniform.value = far;
  }

  // LD-053: independent grounding audit over the terrain query contract.
  // Verifies every prop's base sits on the lowest terrain sample under its
  // footprint (minus sink): float > 0 would be a hovering prop, embed beyond
  // the sink budget would be a buried one.
  function groundingAudit() {
    let maxFloat = -Infinity, maxEmbedBeyondSink = 0, maxDrop = 0, checked = 0, worst = null;
    const bySpecies = {};
    for (const def of defs) {
      const list = instancesBySpecies.get(def.id) || [];
      let sFloat = -Infinity, sEmbed = 0;
      for (const inst of list) {
        const fr = inst.footRadius || (def.footRadius || 0.4) * inst.scale;
        let minH = terrain.heightAt(inst.x, inst.z);
        const centerH = minH;
        // Independent dense audit: 12 rim samples + 6 inner samples at a
        // different angular phase than seatProp, plus the centre.
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU + 0.11;
          const h = terrain.heightAt(inst.x + Math.cos(a) * fr, inst.z + Math.sin(a) * fr);
          if (h < minH) minH = h;
        }
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU + 0.11;
          const h = terrain.heightAt(inst.x + Math.cos(a) * fr * 0.55, inst.z + Math.sin(a) * fr * 0.55);
          if (h < minH) minH = h;
        }
        const float = inst.y - minH; // <= 0 means the base is at/below the lowest footprint ground
        const embedBeyondSink = (minH - inst.y) - def.sink;
        const drop = centerH - minH;
        if (float > maxFloat) maxFloat = float;
        if (embedBeyondSink > maxEmbedBeyondSink) maxEmbedBeyondSink = embedBeyondSink;
        if (drop > maxDrop) maxDrop = drop;
        if (float > sFloat) sFloat = float;
        if (embedBeyondSink > sEmbed) sEmbed = embedBeyondSink;
        if (!worst || float > worst.float) {
          worst = { species: def.id, x: +inst.x.toFixed(2), z: +inst.z.toFixed(2), y: +inst.y.toFixed(3), minGround: +minH.toFixed(3), float: +float.toFixed(4), slope: +inst.slope.toFixed(3) };
        }
        checked++;
      }
      bySpecies[def.id] = { checked: list.length, maxFloat: sFloat === -Infinity ? 0 : +sFloat.toFixed(4), maxEmbedBeyondSink: +sEmbed.toFixed(4) };
    }
    return {
      checked,
      rule: "baseY = min(terrain over footprint) - sink",
      maxFloat: maxFloat === -Infinity ? 0 : +maxFloat.toFixed(4),
      maxEmbedBeyondSink: +maxEmbedBeyondSink.toFixed(4),
      maxSeatDrop: +maxDrop.toFixed(3),
      bySpecies,
      worst,
    };
  }

  // Flat instance list for audit/debug (survey-local coordinates).
  function instances() {
    const out = [];
    for (const def of defs) {
      const list = instancesBySpecies.get(def.id) || [];
      for (const inst of list) {
        out.push({
          species: def.id, tier: def.tier, sink: def.sink,
          x: inst.x, y: inst.y, z: inst.z, scale: inst.scale,
          footRadius: inst.footRadius, terrainY: inst.terrainY, minGround: inst.minGround, slope: inst.slope,
        });
      }
    }
    return out;
  }

  // Initial ring build around a default camera; main calls again with the real camera.
  rebuildRings(new THREE.Vector3(0, 18, 60), true);

  return {
    group,
    terrain,
    defs,
    instancesBySpecies,
    rebuildRings,
    updateTime,
    setFog,
    setPixelRatio,
    stats,
    groundingAudit,
    instances,
    getHeroInstances,
    getSpeciesPositions,
    libraryAssets,
    fogColor: fogColorUniform.value,
    fogNear: fogNearUniform.value,
    fogFar: fogFarUniform.value,
    timeUniform,
  };
}
