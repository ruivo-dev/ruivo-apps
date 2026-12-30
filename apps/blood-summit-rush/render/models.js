// Procedural wingsuit pilot for the Blood render layer, upgraded with the
// Blender-authored pilot detail kit (helmet, visor, pack, harness, boots, gloves).
//
// Upgraded beyond the Summit Rush low-poly flyer: smooth sculpted helmet with
// a glossy curved visor, articulated upper/lower arms and legs, a cambered
// wingsuit membrane with panel seams, leading/trailing trim, livery tip
// panels and character-specific wing silhouettes (diver, glider, carver,
// sprinter, soarer, cruiser, striker), plus canvas/rubber/glossy materials,
// a pack strobe and animated wing flutter, tuck/flare, stall buffet and trick
// tuck.
//
// Public API (unchanged):
//   createFlyerModel(character, colors) -> THREE.Group
//   updateFlyerModel(model, dt, player, t)
//   disposeFlyerModel(model)
//
// Prone flight pose: head toward -Z, belly down (-Y), backpack up (+Y).
// Animation state lives as plain numbers in group.userData: no per-frame
// allocations.
import * as THREE from "../vendor/three.module.js";
import { createPilotObject, createPilotMaterial } from "./assets/models/pilot/index.js";

const clamp = THREE.MathUtils.clamp;

// Character-specific wing silhouettes. Local units, model scale applied below.
const WING_SHAPES = {
  kestrel:   { span: 0.96, root: 0.62, tip: 0.24, sweep: 0.17, droop: -0.045, jag: 0.010, fin: 0.16, dihedral: 0.02 },
  swift:     { span: 0.86, root: 0.58, tip: 0.17, sweep: 0.30, droop: -0.095, jag: 0.012, fin: 0.20, dihedral: -0.01 },
  albatross: { span: 1.20, root: 0.60, tip: 0.19, sweep: 0.11, droop: -0.015, jag: 0.000, fin: 0.13, dihedral: 0.045 },
  harrier:   { span: 0.88, root: 0.73, tip: 0.30, sweep: 0.21, droop: -0.035, jag: 0.048, fin: 0.27, dihedral: 0.01 },
  merlin:    { span: 0.90, root: 0.55, tip: 0.17, sweep: 0.26, droop: -0.060, jag: 0.026, fin: 0.19, dihedral: 0.0 },
  condor:    { span: 1.24, root: 0.70, tip: 0.24, sweep: 0.13, droop: 0.004, jag: 0.000, fin: 0.12, dihedral: 0.05 },
  kite:      { span: 1.04, root: 0.66, tip: 0.22, sweep: 0.15, droop: -0.035, jag: 0.004, fin: 0.15, dihedral: 0.025 },
  raven:     { span: 0.94, root: 0.67, tip: 0.26, sweep: 0.23, droop: -0.055, jag: 0.072, fin: 0.23, dihedral: 0.012 },
};
const DEFAULT_WING = WING_SHAPES.kestrel;

// Shared unit geometries (small GPU footprint across 6+ pilots).
let _unitCapsule = null;
function unitCapsule() {
  if (!_unitCapsule) _unitCapsule = new THREE.CapsuleGeometry(1, 1, 4, 10);
  return _unitCapsule;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

function material(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.68,
    metalness: 0.06,
    ...opts,
  });
}

function shadeColor(hex, k) {
  const c = new THREE.Color(hex);
  c.multiplyScalar(k);
  return c;
}

function mixColor(a, b, t) {
  return new THREE.Color(a).lerp(new THREE.Color(b), t);
}

// Wing surface parametric point. u: 0 root .. 1 tip, v: 0 leading .. 1 trailing.
function wingPoint(p, side, u, v, lift = 0) {
  const chord = p.root + (p.tip - p.root) * Math.pow(u, 0.72);
  const leadZ = -0.02 - u * p.sweep;
  const trailZ = leadZ + chord;
  let z = leadZ + (trailZ - leadZ) * v;
  if (v > 0.75 && p.jag > 0) {
    // Serrated trailing edge for the angular silhouettes (harrier/raven/merlin).
    const teeth = Math.sin(u * Math.PI * 9) * 0.5 + 0.5;
    z += p.jag * teeth * ((v - 0.75) / 0.25);
  }
  const x = side * (0.03 + u * p.span);
  // Cambered airfoil billow + wingtip droop + gentle dihedral.
  const y = Math.sin(v * Math.PI) * 0.078 * (1 - 0.4 * u)
    + Math.sin(u * Math.PI) * (0.028 + p.dihedral)
    + Math.pow(u, 2) * p.droop
    + lift;
  return [x, y, z];
}

function wingGridGeometry(p, side, { u0 = 0, u1 = 1, v0 = 0, v1 = 1, yOff = 0 } = {}) {
  const SU = 8;
  const SV = 4;
  const positions = new Float32Array((SU + 1) * (SV + 1) * 3);
  const uvs = new Float32Array((SU + 1) * (SV + 1) * 2);
  const idx = [];
  let o = 0;
  let t = 0;
  for (let iv = 0; iv <= SV; iv++) {
    for (let iu = 0; iu <= SU; iu++) {
      const fu = iu / SU;
      const fv = iv / SV;
      const u = u0 + (u1 - u0) * fu;
      const v = v0 + (v1 - v0) * fv;
      const [x, y, z] = wingPoint(p, side, u, v, yOff);
      positions[o++] = x;
      positions[o++] = y;
      positions[o++] = z;
      uvs[t++] = fu;
      uvs[t++] = fv;
    }
  }
  for (let iv = 0; iv < SV; iv++) {
    for (let iu = 0; iu < SU; iu++) {
      const a = iv * (SU + 1) + iu;
      const b = a + 1;
      const c = a + (SU + 1);
      const d = c + 1;
      if (side > 0) idx.push(a, c, b, b, c, d);
      else idx.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// Tube along a wing edge (leading or trailing).
function wingEdgeTube(p, side, v, radius, materialRef) {
  const pts = [];
  for (let i = 0; i <= 8; i++) {
    const u = i / 8;
    const [x, y, z] = wingPoint(p, side, u, v, 0.004);
    pts.push(new THREE.Vector3(x, y, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 14, radius, 4, false);
  return new THREE.Mesh(geo, materialRef);
}

function orientLimb(mesh, from, to) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  mesh.position.copy(from).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return len;
}

function limb(materialRef, radius, from, to) {
  const mesh = new THREE.Mesh(unitCapsule(), materialRef);
  const len = orientLimb(mesh, from, to);
  // unitCapsule spans 3 units on Y (radius 1 hemispheres + length 1 cylinder).
  mesh.scale.set(radius, Math.max(0.01, (len + radius * 0.9) / 3), radius);
  return mesh;
}

function disposeTree(root) {
  // Deduplicate so shared per-flyer materials and multi-mesh parts dispose
  // once, and skip the module-cached unit capsule shared by all flyers.
  const geos = new Set();
  const mats = new Set();
  root.traverse((o) => {
    if (o.geometry && o.geometry !== _unitCapsule) geos.add(o.geometry);
    const list = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of list) if (m) mats.add(m);
  });
  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
}

export function createFlyerModel(character, colors = null) {
  const ch = character || {};
  const c = { suit: 0xffffff, accent: 0x222222, helmet: 0xffffff, membrane: 0xcccccc, ...(colors || ch.colors || {}) };
  const shape = WING_SHAPES[ch.id] || DEFAULT_WING;
  const group = new THREE.Group();
  group.name = `flyer-${ch.id || "unknown"}`;

  // ---- materials ---------------------------------------------------------
  const suit = mixColor(c.suit, 0x000000, 0.0);
  const suitDark = shadeColor(c.suit, 0.58);
  const accent = new THREE.Color(c.accent);
  const membrane = new THREE.Color(c.membrane);
  const membraneDark = shadeColor(c.membrane, 0.62);

  const suitMat = material(suit, { roughness: 0.7, metalness: 0.05 });
  const suitDarkMat = material(suitDark, { roughness: 0.82, metalness: 0.1 });
  const accentMat = material(accent, { roughness: 0.5, metalness: 0.22 });
  const membraneMat = material(membrane, {
    roughness: 0.62,
    metalness: 0.04,
    side: THREE.DoubleSide,
    emissive: membrane.clone().multiplyScalar(0.07),
  });
  const trimMat = material(mixColor(accent, 0x101418, 0.25), { roughness: 0.45, metalness: 0.3 });
  const seamMat = material(membraneDark, {
    roughness: 0.55,
    metalness: 0.2,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const tipMat = material(mixColor(membrane, accent, 0.65), {
    roughness: 0.5,
    metalness: 0.12,
    side: THREE.DoubleSide,
    emissive: mixColor(membrane, accent, 0.6).multiplyScalar(0.1),
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const beaconMat = new THREE.MeshBasicMaterial({ color: mixColor(accent, 0x9fe8ff, 0.5), toneMapped: false });

  // Blender pilot-kit materials, owned per flyer so disposeFlyerModel cleans
  // them up. Livery slots are tinted from the resolved character palette;
  // glass/hardware/webbing stay fixed expedition finishes.
  const pilotMats = {
    pilotShell: createPilotMaterial("pilotShell", { tint: c.helmet }),
    pilotSuit: createPilotMaterial("pilotSuit", { tint: c.suit }),
    pilotAccent: createPilotMaterial("pilotAccent", { tint: c.accent }),
    visorGlass: createPilotMaterial("visorGlass"),
    rubberGrip: createPilotMaterial("rubberGrip"),
    webbing: createPilotMaterial("webbing"),
    alloy: createPilotMaterial("alloy"),
    metal: createPilotMaterial("metal"),
    dark: createPilotMaterial("dark"),
    warning: createPilotMaterial("warning"),
    lamp: createPilotMaterial("lamp"),
    cyan: createPilotMaterial("cyan"),
  };

  // ---- torso -------------------------------------------------------------
  const torso = new THREE.Mesh(unitCapsule(), suitMat);
  torso.scale.set(0.21, 0.27, 0.19);
  torso.rotation.x = Math.PI / 2;
  torso.position.set(0, 0.02, 0.03);
  group.add(torso);

  // Hips / pelvis fairing.
  const hips = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), suitDarkMat);
  hips.scale.set(0.2, 0.155, 0.24);
  hips.position.set(0, -0.01, 0.33);
  group.add(hips);

  // Blender harness: belly pad, zip seam, quick-release buckles, shoulder
  // loops, D-rings and back straps (torso capsule centre).
  const harness = createPilotObject("harness_detail", { materials: pilotMats });
  harness.position.set(0, 0.02, 0.03);
  group.add(harness);

  // ---- backpack (Blender pack + strobe) ----------------------------------
  const pack = createPilotObject("pack_detail", { materials: pilotMats });
  pack.position.set(0, 0.2, 0.14);
  group.add(pack);

  // ---- head / sculpted helmet -------------------------------------------
  const head = new THREE.Group();
  head.position.set(0, 0.1, -0.64);
  group.add(head);

  const neck = new THREE.Mesh(unitCapsule(), suitDarkMat);
  neck.scale.set(0.075, 0.045, 0.075);
  neck.rotation.x = Math.PI / 2;
  neck.position.set(0, -0.005, 0.13);
  head.add(neck);

  // Blender helmet + wrap visor: authored around the head centre, no offset.
  const helmet = createPilotObject("helmet_detail", { materials: pilotMats });
  const visorPart = createPilotObject("visor_detail", { materials: pilotMats });
  head.add(helmet, visorPart);
  const visorGlassMesh = visorPart.children.find((m) => m.userData.slot === "visorGlass") || visorPart;

  // ---- wings (membrane + trim + articulated arms) ------------------------
  const wingGeo = side => wingGridGeometry(shape, side);
  const seamGeos = side => [
    wingGridGeometry(shape, side, { v0: 0.44, v1: 0.48, yOff: 0.009 }),
    wingGridGeometry(shape, side, { v0: 0.76, v1: 0.8, yOff: 0.009 }),
  ];
  const tipGeo = side => wingGridGeometry(shape, side, { u0: 0.68, u1: 0.99, yOff: 0.007 });

  function makeWing(side) {
    const wing = new THREE.Group();
    wing.position.set(side * 0.19, 0.055, -0.24);

    wing.add(new THREE.Mesh(wingGeo(side), membraneMat));
    for (const g of seamGeos(side)) wing.add(new THREE.Mesh(g, seamMat));
    wing.add(new THREE.Mesh(tipGeo(side), tipMat));
    wing.add(wingEdgeTube(shape, side, 0.0, 0.017, trimMat));
    wing.add(wingEdgeTube(shape, side, 1.0, 0.011, trimMat));

    // Arm skeleton along the leading edge: upper arm -> elbow -> forearm -> glove.
    const pAt = (u, v, lift) => {
      const [x, y, z] = wingPoint(shape, side, u, v, lift);
      return new THREE.Vector3(x, y, z);
    };
    const shoulder = new THREE.Vector3(side * 0.0, 0.035, 0.02);
    const elbow = pAt(0.44, 0.08, 0.042);
    const wrist = pAt(0.84, 0.06, 0.034);
    const tip = pAt(0.985, 0.07, 0.02);

    wing.add(limb(suitMat, 0.06, shoulder, elbow));
    const elbowPad = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), accentMat);
    elbowPad.position.copy(elbow);
    wing.add(elbowPad);

    // Forearm pivots at the elbow so flutter bends the wrist.
    const fore = new THREE.Group();
    fore.position.copy(elbow);
    wing.add(fore);
    const wristLocal = wrist.clone().sub(elbow);
    const foreMesh = limb(suitMat, 0.048, new THREE.Vector3(0, 0, 0), wristLocal);
    fore.add(foreMesh);
    const cuffDir = wristLocal.clone().normalize();
    const glove = createPilotObject("glove_detail", { materials: pilotMats });
    glove.position.copy(wristLocal);
    glove.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), cuffDir);
    fore.add(glove);
    // Wingtip aero fin.
    const tipFin = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.085, 0.16 * (shape.fin / 0.16)), accentMat);
    tipFin.position.copy(tip).add(new THREE.Vector3(0, 0.035, 0.03));
    tipFin.rotation.x = -0.2;
    wing.add(tipFin);
    // Small leading-edge light.
    const tipLight = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 5), beaconMat);
    tipLight.position.copy(tip).add(new THREE.Vector3(0, 0.01, 0.0));
    wing.add(tipLight);

    return { wing, fore, elbow };
  }

  const wL = makeWing(-1);
  const wR = makeWing(1);
  const wingL = wL.wing;
  const wingR = wR.wing;
  group.add(wingL, wingR);

  // ---- legs (thigh + knee + shin + boot, articulated) --------------------
  const legs = new THREE.Group();
  legs.position.set(0, -0.02, 0.46);
  group.add(legs);

  const legGroups = [];
  const shinGroups = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.1, 0, 0);
    legs.add(leg);
    legGroups.push(leg);

    leg.add(limb(suitMat, 0.082, new THREE.Vector3(0, 0.0, -0.03), new THREE.Vector3(0, 0.0, 0.26)));
    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), accentMat);
    knee.scale.set(1, 0.86, 1.05);
    knee.position.set(0, 0.0, 0.27);
    leg.add(knee);

    const shin = new THREE.Group();
    shin.position.set(0, 0, 0.27);
    leg.add(shin);
    shinGroups.push(shin);
    shin.add(limb(suitDarkMat, 0.066, new THREE.Vector3(0, 0, -0.01), new THREE.Vector3(0, 0, 0.25)));
    const boot = createPilotObject("boot_detail", { materials: pilotMats });
    boot.position.set(0, -0.005, 0.25);
    boot.rotation.y = Math.PI;
    shin.add(boot);
  }

  // Small tail stabiliser between the legs (membrane colour).
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 4), membraneMat);
  tail.rotation.x = Math.PI / 2;
  tail.rotation.z = Math.PI / 4;
  tail.position.set(0, 0.035, 0.52);
  group.add(tail);

  group.scale.setScalar(1.72);

  const ud = {
    characterId: ch.id || "unknown",
    wings: [wingL, wingR],
    wingL,
    wingR,
    foreL: wL.fore,
    foreR: wR.fore,
    head,
    legs,
    legL: legGroups[0],
    legR: legGroups[1],
    shinL: shinGroups[0],
    shinR: shinGroups[1],
    torso,
    pack,
    beaconMat: pilotMats.lamp,
    tipBeaconMat: beaconMat,
    visor: visorGlassMesh,
    pilotMats,
    shape,
    headBaseY: head.position.y,
    // Animation state: plain numbers only, mutated in place.
    phase: 0,
    active: 0,
    tuck: 0,
    flare: 0,
    trick: 0,
    legLag: 0,
    lastX: 0,
    lastY: 0,
    lastZ: 0,
    hasLast: false,
  };
  ud.update = (dt, player, t = 0) => updateFlyerModel(group, dt, player, t);
  group.userData = ud;
  return group;
}

// Per-frame pose + animation. Reads the same player surface Summit Rush used
// (pos, speed, roll, pitch, stall, tuck, flare) plus optional trick flags.
export function updateFlyerModel(model, dt, player, t = 0) {
  if (!model) return;
  const ud = model.userData;
  if (!ud || !ud.wings) return;
  const step = clamp(dt || 0, 0, 0.1);

  // "Flying" = the pilot position actually changed since the last update.
  let moving = false;
  const pos = player?.pos;
  if (pos) {
    if (ud.hasLast) {
      const dx = pos.x - ud.lastX;
      const dy = pos.y - ud.lastY;
      const dz = pos.z - ud.lastZ;
      moving = dx * dx + dy * dy + dz * dz > 1e-8;
    }
    ud.lastX = pos.x;
    ud.lastY = pos.y;
    ud.lastZ = pos.z;
    ud.hasLast = true;
  }
  if (step > 0) {
    ud.active += ((moving ? 1 : 0) - ud.active) * (1 - Math.exp(-5 * step));
  }
  const active = ud.active;
  const idle = 1 - active;

  const speed = Math.max(0, player?.speed ?? 0);
  const speedT = clamp(speed / 105, 0, 1);
  const roll = player?.roll ?? 0;
  const pitch = player?.pitch ?? 0;
  const stall = clamp(player?.stall ?? 0, 0, 1);

  const pose = step > 0 ? 1 - Math.exp(-8 * step) : 1;
  if (step > 0) {
    ud.tuck += ((player?.tuck ? 1 : 0) - ud.tuck) * pose;
    ud.flare += ((player?.flare ? 1 : 0) - ud.flare) * pose;
    ud.trick += ((player?.trickActive ? 1 : 0) - ud.trick) * (1 - Math.exp(-12 * step));
  }
  const tuck = ud.tuck;
  const flare = ud.flare;
  const trick = ud.trick;

  // Wing flutter: fast and tight at speed, a slow breath when idle. Stall adds
  // a nervous buffet (higher frequency, separate band).
  ud.phase += step * (5 + speedT * 16 + active * 3);
  const amp = 0.014 * idle + (0.022 + speedT * 0.055 + stall * 0.05 + trick * 0.02) * active;
  const flap = Math.sin(ud.phase) * amp;
  const buffet = Math.sin(ud.phase * 2.7 + 1.3) * stall * active * 0.035;

  const sweep = tuck * 0.5 - flare * 0.24 + trick * 0.42;
  const dihedral = flare * 0.1 - tuck * 0.06;
  ud.wingL.rotation.z = -flap + dihedral + buffet;
  ud.wingR.rotation.z = flap - dihedral - buffet;
  ud.wingL.rotation.y = sweep;
  ud.wingR.rotation.y = -sweep;
  ud.wingL.rotation.x = ud.wingR.rotation.x = -0.04 + tuck * 0.16 - flare * 0.1;

  // Forearm/wrist flex follows the same wave so the wing reads as articulated
  // cloth + limb, not a rigid board.
  const flex = Math.sin(ud.phase * 0.9 + 0.6) * (0.03 + speedT * 0.05 + stall * 0.06);
  ud.foreL.rotation.z = flex - tuck * 0.14 + flare * 0.08;
  ud.foreR.rotation.z = -flex + tuck * 0.14 - flare * 0.08;
  ud.foreL.rotation.x = ud.foreR.rotation.x = -tuck * 0.1;

  // Head: look into the bank, pitch with the nose, scan slowly when idle.
  const scan = Math.sin(t * 0.5) * 0.2 * idle;
  ud.head.rotation.y = clamp(roll * 0.55 + scan, -0.72, 0.72);
  ud.head.rotation.z = clamp(-roll * 0.42, -0.48, 0.48);
  ud.head.rotation.x = clamp(pitch * 0.34 + trick * 0.16, -0.45, 0.45)
    + Math.sin(t * 0.9) * 0.03 * idle
    + buffet * 0.6;
  ud.head.position.y = ud.headBaseY + Math.sin(t * 1.6) * 0.012 * idle;

  // Visor glint pulse: subtle so the visor reads as glass in sunset light.
  if (ud.visor?.material) {
    ud.visor.material.emissiveIntensity = 0.45 + Math.sin(t * 1.3 + ud.phase * 0.2) * 0.12 + speedT * 0.14;
  }
  // Pack strobe (Blender lamp slot, shares the helmet brow lamp) + wingtip beacons.
  const strobe = 0.65 + 0.35 * Math.sin(t * 5.2 + ud.phase * 0.1);
  if (ud.beaconMat) ud.beaconMat.emissiveIntensity = 1.1 + 1.8 * strobe;
  if (ud.tipBeaconMat) ud.tipBeaconMat.color.setRGB(strobe, strobe, strobe);

  // Legs: swing against the bank, tighten in a tuck, kick gently in flight.
  const legTarget = -roll * 0.32 + tuck * 0.2 - flare * 0.14 + trick * 0.22;
  if (step > 0) ud.legLag += (legTarget - ud.legLag) * (1 - Math.exp(-4 * step));
  ud.legs.rotation.y = ud.legLag;
  ud.legs.rotation.x = -0.04 + speedT * 0.08 * active - tuck * 0.05;
  const kick = Math.sin(ud.phase * 0.7) * 0.055 * active;
  ud.legL.rotation.x = kick + tuck * 0.08;
  ud.legR.rotation.x = -kick + tuck * 0.06;
  const bend = 0.05 + tuck * 0.24 + flare * 0.12 - speedT * 0.03 + Math.sin(ud.phase * 0.7 + 0.8) * 0.03 * active;
  ud.shinL.rotation.x = bend;
  ud.shinR.rotation.x = bend;
  ud.legL.rotation.z = -0.05 - flare * 0.05;
  ud.legR.rotation.z = 0.05 + flare * 0.05;
}

export function disposeFlyerModel(model) {
  if (!model) return;
  disposeTree(model);
}
