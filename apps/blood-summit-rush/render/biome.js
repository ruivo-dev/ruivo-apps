// Blender-authored biome signature set pieces for Blood Summit Rush.
//
// One World = one mountain = one unmistakable set-piece language built from
// the 10-model biome pack (render/assets/models/biome/). Everything here is
// decorative: Blood owns rings, obstacles, hazards, secrets and landmarks, so
// every piece is seated into the terrain and aligned to the ring corridor with
// generous clearance instead of acting as a collider.
//
// Ownership: World creates one BiomeSignature per map, shares one material map
// across all pieces on that map, drives the cheap emissive pulses from
// World.update(t), and disposes everything from World.dispose().
import * as THREE from "../vendor/three.module.js";
import {
  createBiomeGeometry,
  createBiomeMaterial,
  createBiomeObject,
  biomeModelInfo,
} from "./assets/models/biome/index.js";

const START_Z = 60;

// Per-map palette overrides and emissive pulse curves. Slot overrides are
// passed to createBiomeMaterial(); `color` replaces the slot colour outright
// (used for Gale's cold beacons), while `tint` multiplies the base colour.
const MAP_STYLE = {
  0: {
    // The Peak — warm golden-hour timber/lantern gateway and patrol gates.
    mats: {
      snowRoof: { tint: 0xf4f8ff },
      lantern: { tint: 0xffd6a0, emissive: 0xffb347, emissiveIntensity: 1.35 },
      timber: { tint: 0xd9b48a },
      warning: { emissiveIntensity: 0.4 },
    },
    pulses: [
      { slot: "lantern", amp: 0.35, speed: 1.6, phase: 0.0 },
      { slot: "warning", amp: 0.18, speed: 2.3, phase: 1.1 },
    ],
  },
  1: {
    // Needle Ridge — cold steel-blue stone and glassy ice shards.
    mats: {
      stone: { tint: 0xc3d0e0 },
      snowRoof: { tint: 0xe9f3ff },
      metal: { tint: 0xc8d8ea, roughness: 0.34, metalness: 0.6 },
      ice: { tint: 0xd4edff, emissive: 0x2f7fb0, emissiveIntensity: 0.18 },
      warning: { emissiveIntensity: 0.44 },
    },
    pulses: [
      { slot: "ice", amp: 0.09, speed: 0.9, phase: 0.3 },
      { slot: "warning", amp: 0.2, speed: 2.1, phase: 0.5 },
    ],
  },
  2: {
    // Hollow Giant — ancient bone, snow caps and icy rib icicles.
    mats: {
      bone: { tint: 0xf2e8cf },
      snowRoof: { tint: 0xf6faff },
      ice: { tint: 0xd9f1ff, emissive: 0x3a8fc4, emissiveIntensity: 0.2 },
    },
    pulses: [{ slot: "ice", amp: 0.1, speed: 0.8, phase: 0.0 }],
  },
  3: {
    // Redhorn — red dusk rock, carved rune lanterns and warm warning beacons.
    mats: {
      redRock: { tint: 0xffe2cc },
      lantern: { tint: 0xffb074, emissive: 0xff6a2a, emissiveIntensity: 1.65 },
      warning: { tint: 0xffc6a0, emissive: 0xff5a26, emissiveIntensity: 0.62 },
      steel: { tint: 0xe0c8b4, roughness: 0.42, metalness: 0.55 },
      timber: { tint: 0xe2b184 },
    },
    pulses: [
      { slot: "lantern", amp: 0.45, speed: 2.2, phase: 0.4 },
      { slot: "warning", amp: 0.28, speed: 3.1, phase: 1.4 },
    ],
  },
  4: {
    // Gale Pass — cold steel, ice-blue beacons and a wind-swept frozen chain.
    mats: {
      steel: { tint: 0xd0e2f4, roughness: 0.34, metalness: 0.68 },
      metal: { tint: 0xdcecfb, roughness: 0.3, metalness: 0.62 },
      iceBlue: { tint: 0xd2ecff, emissive: 0x2a6fa8, emissiveIntensity: 0.3 },
      lantern: { tint: 0xcfe9ff, color: 0xbfe6ff, emissive: 0x7cc8ff, emissiveIntensity: 1.25 },
      warning: { tint: 0xcfeaff, color: 0xa9dcff, emissive: 0x59b8ff, emissiveIntensity: 0.5 },
      snowRoof: { tint: 0xf0f8ff },
    },
    pulses: [
      { slot: "lantern", amp: 0.35, speed: 1.9, phase: 0.2 },
      { slot: "iceBlue", amp: 0.16, speed: 1.1, phase: 0.8 },
      { slot: "warning", amp: 0.25, speed: 2.6, phase: 1.6 },
    ],
  },
  5: {
    // Glassfall — violet crystal cathedral arches with neon dusk pulses.
    mats: {
      metal: { tint: 0xd6c4ee, roughness: 0.3, metalness: 0.66 },
      neonPink: { tint: 0xff9ade, emissive: 0xff2bb6, emissiveIntensity: 2.0 },
      crystal: { tint: 0xe0d0ff, emissive: 0x5f3fd6, emissiveIntensity: 0.28 },
      cyan: { tint: 0xa8ecff, emissive: 0x39cfff, emissiveIntensity: 1.35 },
    },
    pulses: [
      { slot: "neonPink", amp: 0.65, speed: 1.5, phase: 0.0 },
      { slot: "crystal", amp: 0.22, speed: 0.9, phase: 1.2 },
      { slot: "cyan", amp: 0.45, speed: 1.15, phase: 2.0 },
    ],
  },
  6: {
    // Glacier Bores — layered blue ice bores, cyan glow and a frozen wreck.
    mats: {
      iceBlue: { tint: 0xd0ecff, emissive: 0x1f6fb5, emissiveIntensity: 0.34 },
      ice: { tint: 0xe8f7ff, emissive: 0x2d7fb8, emissiveIntensity: 0.18 },
      snowRoof: { tint: 0xf2f9ff },
      stone: { tint: 0xb0cfe6 },
      cyan: { emissiveIntensity: 1.35 },
      lantern: { emissiveIntensity: 1.3 },
    },
    pulses: [
      { slot: "cyan", amp: 0.5, speed: 1.25, phase: 0.0 },
      { slot: "iceBlue", amp: 0.18, speed: 0.85, phase: 0.7 },
      { slot: "ice", amp: 0.1, speed: 0.7, phase: 1.5 },
    ],
  },
};

// Embed depths from the biome pack README (metres at scale 1).
const EMBED = {
  peak_lodge_gate: 0.9,
  needle_spire: 0.9,
  giant_ribcage: 1.45,
  red_obelisk: 0.4,
  storm_belltower: 1.0,
  glass_crown_spire: 0.5,
  blue_bore_arch: 1.1,
  icebreaker_wreck: 0.4,
  avalanche_gate: 0.4,
  quarry_derrick: 0.6,
};

// Instanced models: one InstancedMesh per material slot for all repeats.
const INSTANCED = new Set(["needle_spire", "red_obelisk", "quarry_derrick", "storm_belltower", "avalanche_gate"]);

// Scratch objects reused while composing instance matrices.
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _v2 = new THREE.Vector3();
const _q2 = new THREE.Quaternion();

function safeDisposeGeometry(geometries, geometry) {
  if (!geometry || geometries.has(geometry)) return;
  geometries.add(geometry);
  geometry.dispose();
}

/** Build the corridor ring flight line lookup from the Blood world_data rings. */
function makeFlightLine(rings) {
  const pts = rings
    .filter((r) => r && Number.isFinite(r.x) && Number.isFinite(r.z))
    .map((r) => ({ x: r.x, y: r.y, z: r.z, r: r.r || 12 }))
    .sort((a, b) => b.z - a.z);
  return function flightAt(z) {
    const n = pts.length;
    if (!n) return null;
    if (z >= pts[0].z) return pts[0];
    if (z <= pts[n - 1].z) return pts[n - 1];
    for (let i = 0; i < n - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (z <= a.z && z >= b.z) {
        const span = a.z - b.z;
        const t = span > 1e-4 ? (a.z - z) / span : 0;
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, r: a.r + (b.r - a.r) * t };
      }
    }
    return pts[n - 1];
  };
}

/**
 * Build one map's signature set-piece group.
 * ctx: { root, mapId, theme, blood, heightAt, centerX, finishZ }
 * Returns { materials, update(t), dispose() }.
 */
export function createBiomeSignature(ctx) {
  const { root, mapId, blood, heightAt, centerX } = ctx;
  const mapKey = Number.isFinite(mapId) ? mapId : 0;
  const style = MAP_STYLE[mapKey] || MAP_STYLE[0];
  const finishZ = Number.isFinite(ctx.finishZ) ? ctx.finishZ : -7200;
  const courseLength = START_Z - finishZ;
  const courseZ = (f) => START_Z + f * (finishZ - START_Z);
  const tangentYaw = (z) => Math.atan2(centerX(z - 20) - centerX(z + 20), 40);
  const flightAt = makeFlightLine(blood?.rings || []);

  const materials = Object.create(null);
  const geometries = new Set();
  const pulses = [];
  const instances = []; // built InstancedMeshes (for potential future culling)
  const heroGroups = [];

  // ---- shared per-map material factory --------------------------------
  function getMaterial(slot) {
    if (materials[slot]) return materials[slot];
    const cfg = style.mats[slot] || {};
    const { color, ...overrides } = cfg;
    const mat = createBiomeMaterial(slot, overrides);
    if (color !== undefined) mat.color.setHex(color);
    mat.name = `biome:${mapKey}:${slot}`;
    materials[slot] = mat;
    return mat;
  }

  // Seat a model on the terrain: sample the footprint + centre, take the
  // lowest ground so the piece never floats, then press it in by embed.
  function seatBase(model, x, z, yaw, scale, embed) {
    const info = biomeModelInfo(model);
    if (!info) return heightAt(x, z) - embed * scale;
    const { min, max } = info.bounds;
    const cxL = (min[0] + max[0]) * 0.5;
    const czL = (min[2] + max[2]) * 0.5;
    const hx = (max[0] - min[0]) * 0.5;
    const hz = (max[2] - min[2]) * 0.5;
    const cs = Math.cos(yaw);
    const sn = Math.sin(yaw);
    let low = heightAt(x, z);
    for (const ax of [-0.8, 0, 0.8]) {
      for (const az of [-0.8, 0, 0.8]) {
        if (ax === 0 && az === 0) continue;
        const lx = (cxL + ax * hx) * scale;
        const lz = (czL + az * hz) * scale;
        const wx = x + lx * cs + lz * sn;
        const wz = z - lx * sn + lz * cs;
        const h = heightAt(wx, wz);
        if (h < low) low = h;
      }
    }
    return low - embed * scale;
  }

  // ---- placement tables ------------------------------------------------
  // Each piece: { model, name, x, z, yaw, scale, embed?/baseY?, waterline? }
  const pieces = [];
  const pushPiece = (model, spec) => {
    const embed = spec.embed !== undefined ? spec.embed : EMBED[model] ?? 0.5;
    const yaw = spec.yaw || 0;
    const piece = {
      model,
      name: spec.name,
      x: spec.x,
      z: spec.z,
      yaw,
      scale: spec.scale ?? 1,
      embed,
    };
    if (spec.waterline) {
      // icebreaker_wreck pivot is already at the waterline/ice plane.
      piece.baseY = heightAt(spec.x, spec.z) - embed * piece.scale;
    } else {
      piece.baseY = seatBase(model, piece.x, piece.z, yaw, piece.scale, embed);
    }
    pieces.push(piece);
    return piece;
  };
  const flank = (model, z, side, off, scale, opts = {}) => {
    const x = centerX(z) + side * off;
    return pushPiece(model, {
      x,
      z,
      scale,
      yaw: opts.yaw !== undefined ? opts.yaw : tangentYaw(z) + (opts.yawOff || 0),
      name: opts.name,
      embed: opts.embed,
      waterline: opts.waterline,
    });
  };
  // Flank placement biased to the ring-lane side at z so the piece reads from
  // the actual flight line while staying out on the valley flank (>= minOff
  // from the corridor centreline and >= gap metres off the lane itself).
  const laneFlank = (model, z, opts = {}) => {
    const f = flightAt(z);
    const lane = f ? f.x - centerX(z) : 0;
    const side = opts.side !== undefined ? opts.side : (Math.abs(lane) < 15 ? (opts.fallbackSide ?? 1) : Math.sign(lane));
    const gap = opts.gap ?? 65;
    const minOff = opts.minOff ?? 110;
    const maxOff = opts.maxOff ?? 205;
    const off = Math.min(maxOff, Math.max(minOff, Math.abs(lane) + gap));
    return flank(model, z, side, off, opts.scale ?? 1, opts);
  };
  const atLane = (model, z, scale, opts = {}) => {
    const f = flightAt(z);
    const x = opts.offset !== undefined ? centerX(z) + opts.offset : f ? f.x : centerX(z);
    return pushPiece(model, {
      x,
      z,
      scale,
      yaw: tangentYaw(z),
      name: opts.name,
      embed: opts.embed,
    });
  };

  if (mapKey === 0) {
    // The Peak: lodge gateway across the saddle approach to Mirror Tarn plus
    // timber/steel patrol gates on the lower flanks through the first 2.5 km.
    pushPiece("peak_lodge_gate", {
      name: "biome-peak-lodge",
      x: centerX(-1460),
      z: -1460,
      yaw: tangentYaw(-1460),
      scale: 1.3,
    });
    laneFlank("avalanche_gate", -380, { gap: 52, minOff: 100, maxOff: 160, scale: 1.15, side: 1, yawOff: 0.08 });
    laneFlank("avalanche_gate", -1000, { gap: 52, minOff: 100, maxOff: 160, scale: 1.08, yawOff: -0.06 });
    laneFlank("avalanche_gate", -2450, { gap: 52, minOff: 100, maxOff: 170, scale: 1.18, yawOff: 0.05 });
  } else if (mapKey === 1) {
    // Needle Ridge: staggered needle-spire shard field flanking the tight
    // chute plus two low timber/steel gates across the corridor floor.
    const spires = [
      [-430, 1.55],
      [-860, 1.4],
      [-1390, 1.68],
      [-2270, 1.48],
      [-3460, 1.55],
      [-5120, 1.38],
      [-6420, 1.62],
    ];
    for (let i = 0; i < spires.length; i++) {
      const [z, scale] = spires[i];
      // Random yaw per the README shard-field guidance (deterministic).
      laneFlank("needle_spire", z, {
        gap: 58,
        minOff: 112,
        maxOff: 200,
        scale,
        yawOff: (i * 2.399963) % (Math.PI * 2),
      });
    }
    pushPiece("avalanche_gate", { x: centerX(-720), z: -720, scale: 1.12, yaw: tangentYaw(-720) });
    pushPiece("avalanche_gate", { x: centerX(-2660), z: -2660, scale: 1.05, yaw: tangentYaw(-2660) });
  } else if (mapKey === 2) {
    // Hollow Giant: two colossal petrified ribcage tunnel arches spanning the
    // bowl corridor at 35% and 65% of the course. Scaled so the ring flight
    // line threads cleanly under the spine (>= 15m mesh clearance) and aligned
    // to the flight lane at those z stations.
    atLane("giant_ribcage", courseZ(0.35), 2.4, { name: "biome-giant-ribcage" });
    atLane("giant_ribcage", courseZ(0.65), 2.4, { name: "biome-giant-ribcage-2" });
  } else if (mapKey === 3) {
    // Redhorn: carved red obelisks lining the terraced mesas plus quarry
    // derricks on the ledges, booms swung toward the course.
    const obelisks = [
      [-420, 1.35],
      [-1020, 1.2],
      [-1860, 1.45],
      [-3780, 1.28],
      [-4560, 1.38],
      [-5480, 1.25],
    ];
    for (const [z, scale] of obelisks) {
      laneFlank("red_obelisk", z, { gap: 68, minOff: 112, maxOff: 195, scale });
    }
    for (const [z, scale] of [[-1500, 1.22], [-4740, 1.16]]) {
      const f = flightAt(z);
      const lane = f ? f.x - centerX(z) : 0;
      const side = lane >= 0 ? 1 : -1;
      const off = Math.min(190, Math.max(115, Math.abs(lane) + 72));
      flank("quarry_derrick", z, side, off, scale, { yaw: side > 0 ? 0.75 : -1.35 });
    }
  } else if (mapKey === 4) {
    // Gale Pass: storm belltowers on the local wind-side flank (wind side
    // mirrors the Blood obstacle bias) with hanging ice chains.
    const towers = [
      [-360, 1.35],
      [-1180, 1.22],
      [-2360, 1.38],
      [-4480, 1.28],
    ];
    for (const [z, scale] of towers) {
      const windSide = Math.sin(z * 0.0024 + 0.7) >= 0 ? 1 : -1;
      laneFlank("storm_belltower", z, { side: windSide, gap: 72, minOff: 112, maxOff: 200, scale });
    }
  } else if (mapKey === 5) {
    // Glassfall: crystalline cathedral arches framing the downtown canyon at
    // two early stations plus one just past the Glass Crown landmark.
    pushPiece("glass_crown_spire", {
      name: "biome-glass-crown",
      x: centerX(-740),
      z: -740,
      yaw: tangentYaw(-740),
      scale: 1.25,
    });
    pushPiece("glass_crown_spire", {
      name: "biome-glass-crown-2",
      x: centerX(-2140),
      z: -2140,
      yaw: tangentYaw(-2140),
      scale: 1.25,
    });
    pushPiece("glass_crown_spire", {
      name: "biome-glass-crown-3",
      x: centerX(-3600),
      z: -3600,
      yaw: tangentYaw(-3600),
      scale: 1.15,
    });
  } else {
    // Glacier Bores: two monumental layered blue-ice bore arches the ring
    // flight line threads through (>= 14m mesh clearance from the corridor),
    // plus the icebreaker wreck frozen into the valley basin ahead.
    atLane("blue_bore_arch", -1340, 2.5, { name: "biome-blue-bore" });
    atLane("blue_bore_arch", -4600, 2.5, { name: "biome-blue-bore-2" });
    // Wreck frozen into the landmark basin, bow angled toward the valley.
    const wz = -3980;
    pushPiece("icebreaker_wreck", {
      name: "biome-icebreaker",
      x: centerX(wz) - 75,
      z: wz,
      yaw: -0.62,
      scale: 1.3,
      waterline: true,
    });
  }

  // ---- build hero objects ---------------------------------------------
  for (const p of pieces) {
    if (INSTANCED.has(p.model)) continue;
    // Ensure the shared per-map material map has every slot this model uses
    // so createBiomeObject() reuses our materials instead of generating extras.
    const modelInfo = biomeModelInfo(p.model);
    if (modelInfo) for (const part of modelInfo.parts) getMaterial(part.material);
    const group = createBiomeObject(p.model, { materials, castShadow: true, receiveShadow: true });
    const nodeName = p.name || `biome-${p.model}`;
    group.name = nodeName;
    group.position.set(p.x, p.baseY, p.z);
    group.rotation.y = p.yaw;
    group.scale.setScalar(p.scale);
    group.userData.asset = "biome";
    group.userData.modelName = p.model;
    group.userData.slotGroup = p.model;
    for (const mesh of group.children) {
      if (!mesh.isMesh) continue;
      const slot = mesh.userData.slot || "part";
      mesh.name = `${nodeName}:${slot}`;
      mesh.userData.asset = "biome";
      mesh.userData.modelName = p.model;
      mesh.userData.slot = slot;
      safeDisposeGeometry(geometries, mesh.geometry);
    }
    root.add(group);
    heroGroups.push(group);
  }

  // ---- build instanced sets (one InstancedMesh per material slot) ------
  const byModel = new Map();
  for (const p of pieces) {
    if (!INSTANCED.has(p.model)) continue;
    if (!byModel.has(p.model)) byModel.set(p.model, []);
    byModel.get(p.model).push(p);
  }
  const instancedNames = {
    needle_spire: "biome-needle-spires",
    red_obelisk: "biome-red-obelisks",
    quarry_derrick: "biome-quarry-derricks",
    storm_belltower: "biome-storm-belltowers",
    avalanche_gate: "biome-avalanche-gates",
  };
  for (const [model, list] of byModel) {
    const baseName = instancedNames[model] || `biome-${model}`;
    const geo = createBiomeGeometry(model);
    const count = list.length;
    for (let pi = 0; pi < geo.parts.length; pi++) {
      const part = geo.parts[pi];
      const mat = getMaterial(part.material);
      const mesh = new THREE.InstancedMesh(part.geometry, mat, count);
      mesh.name = pi === 0 ? baseName : `${baseName}:${part.material}`;
      mesh.userData = {
        asset: "biome",
        modelName: model,
        slot: part.material,
        tris: part.tris,
      };
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      for (let i = 0; i < count; i++) {
        const p = list[i];
        _e.set(0, p.yaw, 0);
        _q.setFromEuler(_e);
        _v.set(p.x, p.baseY, p.z);
        _s.set(p.scale, p.scale, p.scale);
        _m.compose(_v, _q, _s);
        mesh.setMatrixAt(i, _m);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere?.();
      safeDisposeGeometry(geometries, part.geometry);
      root.add(mesh);
      instances.push(mesh);
    }
  }

  // ---- Gale Pass hanging frozen chains / icicles on the wind towers ----
  if (mapKey === 4) {
    const towers = byModel.get("storm_belltower") || [];
    if (towers.length) {
      const strandAngles = [0.4, 2.5, 4.6];
      const linkCount = 6;
      const linkRadius = 0.78;
      const linkTube = 0.19;
      const linkSpacing = 1.35;
      const attachR = 5.9;
      const attachY = 26.8;
      const linkGeo = new THREE.TorusGeometry(linkRadius, linkTube, 4, 6);
      const perTower = strandAngles.length * linkCount;
      const links = new THREE.InstancedMesh(linkGeo, getMaterial("iceBlue"), towers.length * perTower);
      links.name = "biome-gale-icechains";
      links.userData = {
        asset: "biome",
        modelName: "storm_belltower",
        slot: "iceBlue",
        role: "ice-chain",
        tris: Math.round((linkGeo.index ? linkGeo.index.count : linkGeo.getAttribute("position").count) / 3),
      };
      links.castShadow = true;
      links.receiveShadow = true;
      const tipGeo = new THREE.ConeGeometry(0.46, 2.2, 5, 1);
      tipGeo.rotateX(Math.PI);
      tipGeo.translate(0, -1.1, 0);
      const tips = new THREE.InstancedMesh(tipGeo, getMaterial("iceBlue"), towers.length * strandAngles.length);
      tips.name = "biome-gale-icechains:tips";
      tips.userData = {
        asset: "biome",
        modelName: "storm_belltower",
        slot: "iceBlue",
        role: "ice-chain",
        tris: 10,
      };
      let li = 0;
      let ti = 0;
      for (const t of towers) {
        _e.set(0, t.yaw, 0);
        _q.setFromEuler(_e);
        _v.set(t.x, t.baseY, t.z);
        _s.set(t.scale, t.scale, t.scale);
        _m.compose(_v, _q, _s); // tower matrix
        for (const a of strandAngles) {
          const lx = Math.cos(a) * attachR;
          const lz = Math.sin(a) * attachR;
          for (let k = 0; k < linkCount; k++) {
            const ly = attachY - (k + 0.5) * linkSpacing;
            // Alternate each link 90 degrees around the vertical axis so the
            // chain reads as interlocking links instead of stacked rings.
            _e.set(0, a + (k % 2 ? Math.PI * 0.5 : 0), 0);
            _q2.setFromEuler(_e);
            _v2.set(lx, ly, lz);
            _s.set(1.12 - k * 0.05, 1.12 - k * 0.05, 1.12 - k * 0.05);
            _m2.compose(_v2, _q2, _s);
            _m2.premultiply(_m);
            links.setMatrixAt(li++, _m2);
          }
          // Icicle tip hanging under the last link.
          _e.set(0, a, 0);
          _q2.setFromEuler(_e);
          _v2.set(lx, attachY - linkCount * linkSpacing - 0.4, lz);
          _s.set(1, 1, 1);
          _m2.compose(_v2, _q2, _s);
          _m2.premultiply(_m);
          tips.setMatrixAt(ti++, _m2);
        }
      }
      links.instanceMatrix.needsUpdate = true;
      tips.instanceMatrix.needsUpdate = true;
      links.computeBoundingSphere?.();
      tips.computeBoundingSphere?.();
      root.add(links, tips);
      instances.push(links, tips);
      safeDisposeGeometry(geometries, linkGeo);
      safeDisposeGeometry(geometries, tipGeo);
    }
  }

  // ---- emissive pulses (cheap, allocation-free) ------------------------
  for (const def of style.pulses) {
    const mat = materials[def.slot];
    if (!mat || !mat.emissive) continue;
    pulses.push({
      mat,
      base: mat.emissiveIntensity,
      amp: def.amp,
      speed: def.speed,
      phase: def.phase || 0,
    });
  }
  // Only touch materials that were actually created for this map's pieces.
  const activePulses = pulses.filter((p) => p.mat && p.mat.emissive);

  return {
    mapId: mapKey,
    materials,
    pieces,
    groups: heroGroups,
    instances,
    update(t) {
      for (let i = 0; i < activePulses.length; i++) {
        const p = activePulses[i];
        p.mat.emissiveIntensity = p.base + p.amp * (0.5 + 0.5 * Math.sin(t * p.speed + p.phase));
      }
    },
    dispose() {
      for (const key of Object.keys(materials)) {
        try {
          materials[key].dispose();
        } catch {}
        delete materials[key];
      }
      for (const g of geometries) {
        try {
          g.dispose();
        } catch {}
      }
      geometries.clear();
      pulses.length = 0;
      heroGroups.length = 0;
      instances.length = 0;
      pieces.length = 0;
    },
  };
}
