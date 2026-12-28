// Procedural wingsuit pilot for the Blood render layer.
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
  root.traverse((o) => {
    if (o.geometry && o.geometry !== _unitCapsule) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) m.dispose();
  });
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
  const helmet = new THREE.Color(c.helmet);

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
  const helmetMat = material(helmet, { roughness: 0.26, metalness: 0.38 });
  const helmetAccentMat = material(mixColor(helmet, accent, 0.75), { roughness: 0.32, metalness: 0.34 });
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: 0x0a1420,
    roughness: 0.06,
    metalness: 0.55,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    emissive: 0x17334f,
    emissiveIntensity: 0.55,
    side: THREE.DoubleSide,
  });
  const rubberMat = material(0x13161d, { roughness: 0.86, metalness: 0.04 });
  const metalMat = material(0x8d97a6, { roughness: 0.3, metalness: 0.75 });
  const beaconMat = new THREE.MeshBasicMaterial({ color: mixColor(accent, 0x9fe8ff, 0.5), toneMapped: false });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff2d8, toneMapped: false });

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

  // Chest panel on the belly side with a zip seam and harness buckles.
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.045, 0.34), accentMat);
  chest.position.set(0, -0.185, -0.09);
  group.add(chest);
  const zip = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.02, 0.62), suitDarkMat);
  zip.position.set(0, -0.212, 0.02);
  group.add(zip);
  const buckleL = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.03, 0.06), metalMat);
  buckleL.position.set(-0.1, -0.205, -0.16);
  group.add(buckleL);
  const buckleR = buckleL.clone();
  buckleR.position.x = 0.1;
  group.add(buckleR);

  // Shoulder pads.
  for (const side of [-1, 1]) {
    const pad = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), accentMat);
    pad.scale.set(0.105, 0.075, 0.14);
    pad.position.set(side * 0.195, 0.045, -0.22);
    group.add(pad);
  }

  // Side ribs / livery stripe along the torso flanks.
  for (const side of [-1, 1]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.05, 0.5), accentMat);
    stripe.position.set(side * 0.205, 0.0, 0.04);
    group.add(stripe);
  }

  // Back harness straps.
  for (const side of [-1, 1]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.028, 0.58), accentMat);
    strap.position.set(side * 0.125, 0.165, 0.02);
    group.add(strap);
  }

  // ---- backpack ----------------------------------------------------------
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.15, 0.42), accentMat);
  pack.position.set(0, 0.2, 0.14);
  group.add(pack);
  const packCap = new THREE.Mesh(unitCapsule(), suitDarkMat);
  packCap.scale.set(0.115, 0.09, 0.055);
  packCap.rotation.x = Math.PI / 2;
  packCap.position.set(0, 0.275, 0.11);
  group.add(packCap);
  // Aero fin: height varies with the wing silhouette.
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.16 * (shape.fin / 0.16), 0.26), accentMat);
  fin.position.set(0, 0.285, 0.34);
  fin.rotation.x = -0.18;
  group.add(fin);
  const finTip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.12), trimMat);
  finTip.position.set(0, 0.36, 0.38);
  group.add(finTip);
  // Pack strobe.
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), beaconMat);
  beacon.position.set(0, 0.292, 0.4);
  group.add(beacon);

  // ---- head / sculpted helmet -------------------------------------------
  const head = new THREE.Group();
  head.position.set(0, 0.1, -0.64);
  group.add(head);

  const neck = new THREE.Mesh(unitCapsule(), suitDarkMat);
  neck.scale.set(0.075, 0.045, 0.075);
  neck.rotation.x = Math.PI / 2;
  neck.position.set(0, -0.005, 0.13);
  head.add(neck);

  // Skull base / balaclava.
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), rubberMat);
  skull.scale.set(1.0, 0.96, 1.12);
  head.add(skull);

  // Sculpted helmet shell: dome with a swept rear and a small brim.
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(0.19, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.66),
    helmetMat,
  );
  shell.scale.set(1.0, 1.02, 1.18);
  shell.rotation.x = -0.14;
  shell.position.set(0, 0.015, 0.005);
  head.add(shell);
  const shellRear = new THREE.Mesh(new THREE.SphereGeometry(0.175, 16, 10), helmetMat);
  shellRear.scale.set(0.94, 0.82, 0.78);
  shellRear.position.set(0, -0.02, 0.1);
  head.add(shellRear);

  // Helmet livery stripe + aero ridge.
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.04, 0.34), helmetAccentMat);
  ridge.position.set(0, 0.185, 0.03);
  head.add(ridge);
  const stripeTop = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.018, 0.05), accentMat);
  stripeTop.position.set(0, 0.192, 0.02);
  head.add(stripeTop);

  // Brim / brow lip.
  const brim = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.032, 0.09), helmetMat);
  brim.position.set(0, 0.055, -0.175);
  brim.rotation.x = 0.22;
  head.add(brim);

  // Glossy curved visor wrapping the front of the face.
  const visor = new THREE.Mesh(
    new THREE.SphereGeometry(0.166, 22, 10, -Math.PI / 2 - 0.95, 1.9, Math.PI * 0.4, Math.PI * 0.29),
    visorMat,
  );
  visor.scale.set(1.02, 1.02, 1.16);
  visor.position.set(0, 0.0, 0.002);
  visor.rotation.x = -0.08;
  head.add(visor);

  // Brow lamp and chin bar with breather.
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.022, 0.03), lampMat);
  lamp.position.set(0, 0.088, -0.2);
  head.add(lamp);
  const chin = new THREE.Mesh(unitCapsule(), accentMat);
  chin.scale.set(0.085, 0.085, 0.075);
  chin.rotation.z = Math.PI / 2;
  chin.position.set(0, -0.125, -0.11);
  head.add(chin);
  const breather = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.05, 8), metalMat);
  breather.rotation.x = Math.PI / 2;
  breather.position.set(0, -0.14, -0.185);
  head.add(breather);
  // Ear pods.
  for (const side of [-1, 1]) {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.04, 10), accentMat);
    pod.rotation.z = Math.PI / 2;
    pod.position.set(side * 0.168, -0.01, 0.02);
    head.add(pod);
    const podCap = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.045, 8), metalMat);
    podCap.rotation.z = Math.PI / 2;
    podCap.position.set(side * 0.178, -0.01, 0.02);
    head.add(podCap);
  }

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
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.055, 8), accentMat);
    cuff.position.copy(wristLocal).multiplyScalar(0.9);
    const cuffDir = wristLocal.clone().normalize();
    cuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), cuffDir);
    fore.add(cuff);
    const glove = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.055, 0.16), rubberMat);
    glove.position.copy(wristLocal).addScaledVector(cuffDir, 0.055);
    glove.quaternion.copy(cuff.quaternion);
    glove.rotateX(Math.PI / 2);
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
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.105, 0.25), rubberMat);
    boot.position.set(0, -0.008, 0.34);
    shin.add(boot);
    const toe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.075, 0.085), accentMat);
    toe.position.set(0, -0.01, 0.455);
    shin.add(toe);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.026, 0.31), suitDarkMat);
    sole.position.set(0, -0.062, 0.36);
    shin.add(sole);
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
    beacon,
    beaconMat,
    visor,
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
  // Pack strobe + wingtip beacons.
  if (ud.beaconMat) {
    const strobe = 0.65 + 0.35 * Math.sin(t * 5.2 + ud.phase * 0.1);
    ud.beaconMat.color.setRGB(strobe, strobe, strobe);
  }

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
