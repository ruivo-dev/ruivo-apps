// Complete Blender-authored wingsuit pilot for the Blood render layer:
// sculpted torso/pelvis/tail, ribbed neck collar, articulated upper/fore arms
// with elbow armour, thighs/shins with knee armour, 8 character-specific
// cambered closed-airfoil wing membranes (ribs, trim, livery tip panels, tip
// fins, cell vents, wingtip lights) plus the 6-part pilot detail kit (helmet,
// visor, pack, harness, boots, gloves).
//
// All geometry is built by tools/blender/wingsuit_kit.py and
// tools/blender/pilot_kit.py into compact base64 JS packs under
// render/assets/models/; no procedural body/wing primitives remain.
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
import { createWingsuitObject, createWingsuitMaterial } from "./assets/models/wingsuit/index.js";

const clamp = THREE.MathUtils.clamp;

// Wing planform parameters mirrored from tools/blender/wingsuit_palette.py.
// Used only for limb/wrist attach points; the wing surfaces themselves are
// sculpted in Blender with these exact parameters.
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

function shadeColor(hex, k) {
  return new THREE.Color(hex).multiplyScalar(k);
}

function mixColor(a, b, t) {
  return new THREE.Color(a).lerp(new THREE.Color(b), t);
}

// Wing surface attach point (identical to wingsuit_kit.wing_point).
function wingPoint(p, side, u, v, lift = 0) {
  const chord = p.root + (p.tip - p.root) * Math.pow(u, 0.72);
  const leadZ = -0.02 - u * p.sweep;
  const trailZ = leadZ + chord;
  let z = leadZ + (trailZ - leadZ) * v;
  if (v > 0.75 && p.jag > 0) {
    const teeth = Math.sin(u * Math.PI * 9) * 0.5 + 0.5;
    z += p.jag * teeth * ((v - 0.75) / 0.25);
  }
  const x = side * (0.03 + u * p.span);
  const y = Math.sin(v * Math.PI) * 0.078 * (1 - 0.4 * u)
    + Math.sin(u * Math.PI) * (0.028 + p.dihedral)
    + Math.pow(u, 2) * p.droop
    + lift;
  return new THREE.Vector3(x, y, z);
}

// Orient a Blender-canonical +Y limb mesh (length 0.5) from `from` toward `to`.
function placeLimb(mesh, from, to, authorLen = 0.5) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  mesh.position.copy(from);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.scale.y = len / authorLen;
  return mesh;
}

function disposeTree(root) {
  // Deduplicate so shared per-flyer materials and multi-mesh parts dispose
  // once across the wingsuit + pilot packs.
  const geos = new Set();
  const mats = new Set();
  root.traverse((o) => {
    if (o.geometry) geos.add(o.geometry);
    const list = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of list) if (m) mats.add(m);
  });
  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
}

export function createFlyerModel(character, colors = null) {
  const ch = character || {};
  const c = { suit: 0xffffff, accent: 0x222222, helmet: 0xffffff, membrane: 0xcccccc, ...(colors || ch.colors || {}) };
  const charId = WING_SHAPES[ch.id] ? ch.id : "kestrel";
  const shape = WING_SHAPES[charId];
  const group = new THREE.Group();
  group.name = `flyer-${ch.id || "unknown"}`;

  // ---- materials (per flyer so disposeFlyerModel cleans them up) ----------
  const accent = new THREE.Color(c.accent);
  const membrane = new THREE.Color(c.membrane);
  const darkTrim = mixColor(accent, 0x101418, 0.25);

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

  const wsMats = {
    wingsuitSuit: createWingsuitMaterial("wingsuitSuit", { tint: c.suit }),
    wingsuitDark: createWingsuitMaterial("wingsuitDark", { tint: shadeColor(c.suit, 0.62) }),
    wingsuitAccent: createWingsuitMaterial("wingsuitAccent", { tint: c.accent }),
    wingsuitMembrane: createWingsuitMaterial("wingsuitMembrane", {
      tint: c.membrane,
      emissive: membrane.clone().multiplyScalar(0.07),
      emissiveIntensity: 1.0,
    }),
    wingsuitSeam: createWingsuitMaterial("wingsuitSeam", { tint: shadeColor(c.membrane, 0.62) }),
    wingsuitTrim: createWingsuitMaterial("wingsuitTrim", { tint: darkTrim }),
    wingsuitGlow: createWingsuitMaterial("wingsuitGlow"),
    webbing: pilotMats.webbing,
    alloy: pilotMats.alloy,
    rubberGrip: pilotMats.rubberGrip,
  };

  // ---- sculpted torso / pelvis / tail (Blender body_core) -----------------
  const torso = createWingsuitObject("body_core", { materials: wsMats });
  group.add(torso);

  // ---- harness + pack (Blender pilot kit) --------------------------------
  const harness = createPilotObject("harness_detail", { materials: pilotMats });
  harness.position.set(0, 0.02, 0.03);
  group.add(harness);

  const pack = createPilotObject("pack_detail", { materials: pilotMats });
  pack.position.set(0, 0.2, 0.14);
  group.add(pack);
  // Alloy quick-release pull ring on the rig (small hardware detail).
  const pullRing = new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.004, 6, 12), pilotMats.alloy);
  pullRing.position.set(0.105, 0.16, 0.06);
  pullRing.rotation.y = Math.PI / 2;
  pack.add(pullRing);

  // ---- head / neck collar + sculpted helmet ------------------------------
  const head = new THREE.Group();
  head.position.set(0, 0.1, -0.64);
  group.add(head);

  const neck = createWingsuitObject("body_neck", { materials: wsMats });
  neck.position.set(0, -0.005, 0.13);
  head.add(neck);

  const helmet = createPilotObject("helmet_detail", { materials: pilotMats });
  const visorPart = createPilotObject("visor_detail", { materials: pilotMats });
  head.add(helmet, visorPart);
  const visorGlassMesh = visorPart.children.find((m) => m.userData.slot === "visorGlass") || visorPart;

  // ---- wings + articulated arms (Blender wingsuit kit) --------------------
  const wingModel = `wing_${charId}`;
  function makeWing(side) {
    const wing = new THREE.Group();
    wing.position.set(side * 0.19, 0.055, -0.24);

    const membrane = createWingsuitObject(wingModel, { materials: wsMats, mirrorX: side < 0 });
    wing.add(membrane);

    const pAt = (u, v, lift) => wingPoint(shape, side, u, v, lift);
    const shoulder = new THREE.Vector3(0.0, 0.035, 0.02);
    const elbow = pAt(0.44, 0.08, 0.042);
    const wrist = pAt(0.84, 0.06, 0.034);

    const upperArm = placeLimb(createWingsuitObject("body_upper_arm", { materials: wsMats }), shoulder, elbow);
    wing.add(upperArm);

    // Forearm pivots at the elbow so flutter bends the wrist.
    const fore = new THREE.Group();
    fore.position.copy(elbow);
    wing.add(fore);
    const wristLocal = wrist.clone().sub(elbow);
    const foreMesh = placeLimb(createWingsuitObject("body_forearm", { materials: wsMats }),
                               new THREE.Vector3(0, 0, 0), wristLocal);
    fore.add(foreMesh);
    const cuffDir = wristLocal.clone().normalize();
    const glove = createPilotObject("glove_detail", { materials: pilotMats });
    glove.position.copy(wristLocal);
    glove.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), cuffDir);
    fore.add(glove);

    return { wing, fore, elbow };
  }

  const wL = makeWing(-1);
  const wR = makeWing(1);
  const wingL = wL.wing;
  const wingR = wR.wing;
  group.add(wingL, wingR);

  // ---- legs (thigh + knee armour + shin + boot, articulated) --------------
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

    leg.add(createWingsuitObject("body_thigh", { materials: wsMats }));

    const shin = new THREE.Group();
    shin.position.set(0, 0, 0.27);
    leg.add(shin);
    shinGroups.push(shin);
    shin.add(createWingsuitObject("body_shin", { materials: wsMats }));
    const boot = createPilotObject("boot_detail", { materials: pilotMats });
    boot.position.set(0, -0.005, 0.25);
    boot.rotation.y = Math.PI;
    shin.add(boot);
  }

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
    tipBeaconMat: wsMats.wingsuitGlow,
    visor: visorGlassMesh,
    pilotMats,
    wingsuitMats: wsMats,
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
  // Pack strobe (Blender lamp slot, shares the helmet brow lamp) + wingtip lights.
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
