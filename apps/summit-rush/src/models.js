// Procedural low-poly wingsuit flyer. Prone flight pose, head toward -Z,
// belly down, backpack up.
//
// Public API:
//   createFlyerModel(character) -> THREE.Group   (userData documented below)
//   updateFlyerModel(model, dt, player, t)       per-frame pose + animation
//   disposeFlyerModel(model)                    frees geometries/materials
//
// The returned group's userData holds:
//   characterId, wings: [wingL, wingR], head, legs, torso
//   update(dt, player, t)  - same as updateFlyerModel(model, ...)
// The update path keeps all state in userData as plain numbers: no per-frame
// allocations, no new vectors or objects.
import * as THREE from "../vendor/three.module.js";

const clamp = THREE.MathUtils.clamp;

// Swept membrane from shoulder (origin) to wrist. Mirrored by side.
function wingGeometry(side) {
  const v = [
    [0.0, 0.0, -0.06], // 0 root leading edge (shoulder)
    [-0.02, -0.03, 0.46], // 1 root trailing edge (hip)
    [0.36, 0.02, 0.0], // 2 mid leading
    [0.33, -0.02, 0.54], // 3 mid trailing
    [0.74, 0.07, 0.16], // 4 tip leading (wrist)
    [0.62, 0.02, 0.6], // 5 tip trailing
  ];
  const tris = side > 0
    ? [[0, 1, 2], [1, 3, 2], [2, 3, 4], [3, 5, 4]]
    : [[0, 2, 1], [1, 2, 3], [2, 4, 3], [3, 4, 5]];
  const positions = [];
  for (const t of tris) {
    for (const i of t) {
      const [x, y, z] = v[i];
      positions.push(x * side, y, z);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

function standard(color, roughness = 0.7, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, flatShading: true, ...extra });
}

export function createFlyerModel(character, colors = null) {
  const ch = character || {};
  const c = { suit: 0xffffff, accent: 0x222222, helmet: 0xffffff, membrane: 0xcccccc, ...(colors || ch.colors || {}) };
  const group = new THREE.Group();
  group.name = `flyer-${ch.id || "unknown"}`;

  const suitMat = standard(c.suit, 0.65);
  const accentMat = standard(c.accent, 0.8);
  const helmetMat = standard(c.helmet, 0.35, { metalness: 0.15 });
  const membraneMat = standard(c.membrane, 0.7, { side: THREE.DoubleSide });
  const glassMat = standard(0x101722, 0.18, { metalness: 0.5 });

  // ---- torso -------------------------------------------------------------
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.62, 3, 8), suitMat);
  torso.rotation.x = Math.PI / 2;
  torso.position.z = 0.05;
  group.add(torso);

  // Chest plate on the belly side.
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.05, 0.36), accentMat);
  chest.position.set(0, -0.18, -0.1);
  group.add(chest);

  // ---- backpack ----------------------------------------------------------
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.13, 0.4), accentMat);
  pack.position.set(0, 0.17, 0.14);
  group.add(pack);
  const packFin = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.09, 0.24), accentMat);
  packFin.position.set(0, 0.24, 0.36);
  group.add(packFin);
  for (const side of [-1, 1]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.5), accentMat);
    strap.position.set(0.12 * side, 0.13, -0.08);
    group.add(strap);
  }

  // ---- head --------------------------------------------------------------
  const head = new THREE.Group();
  head.position.set(0, 0.1, -0.64);
  group.add(head);

  const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.1, 2, 6), accentMat);
  neck.rotation.x = Math.PI / 2;
  neck.position.z = 0.12;
  head.add(neck);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 8), accentMat);
  skull.scale.set(1, 0.95, 1.1);
  head.add(skull);
  // Helmet dome sits over the top of the head, open at the jaw.
  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.185, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6),
    helmetMat,
  );
  helmet.rotation.x = -0.12;
  head.add(helmet);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.07, 0.05), glassMat);
  visor.position.set(0, -0.03, -0.16);
  visor.rotation.x = -0.2;
  head.add(visor);
  const chin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.08), accentMat);
  chin.position.set(0, -0.1, -0.12);
  head.add(chin);
  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.06, 0.2), accentMat);
  crest.position.set(0, 0.14, 0.03);
  head.add(crest);

  // ---- wings (membrane + arm) -------------------------------------------
  const armGeo = new THREE.CapsuleGeometry(0.06, 0.32, 2, 6);
  const foreGeo = new THREE.CapsuleGeometry(0.05, 0.26, 2, 6);
  const handGeo = new THREE.BoxGeometry(0.1, 0.05, 0.14);

  function makeWing(side) {
    const wing = new THREE.Group();
    wing.position.set(0.19 * side, 0.06, -0.24);
    const membrane = new THREE.Mesh(wingGeometry(side), membraneMat);
    wing.add(membrane);

    const upper = new THREE.Mesh(armGeo, suitMat);
    upper.position.set(0.16 * side, 0.01, -0.03);
    upper.rotation.z = (Math.PI / 2) * side;
    wing.add(upper);
    const fore = new THREE.Mesh(foreGeo, suitMat);
    fore.position.set(0.43 * side, 0.04, 0.05);
    fore.rotation.z = (Math.PI / 2) * side;
    fore.rotation.y = -0.16 * side;
    wing.add(fore);
    const hand = new THREE.Mesh(handGeo, accentMat);
    hand.position.set(0.62 * side, 0.05, 0.12);
    hand.rotation.y = -0.16 * side;
    wing.add(hand);
    const tipFin = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.07, 0.16), accentMat);
    tipFin.position.set(0.54 * side, 0.01, 0.46);
    wing.add(tipFin);
    return wing;
  }

  const wingL = makeWing(-1);
  const wingR = makeWing(1);
  group.add(wingL, wingR);

  // ---- legs --------------------------------------------------------------
  const legs = new THREE.Group();
  legs.position.set(0, -0.02, 0.48);
  group.add(legs);

  const thighGeo = new THREE.CapsuleGeometry(0.075, 0.24, 2, 6);
  const shinGeo = new THREE.CapsuleGeometry(0.06, 0.26, 2, 6);
  const bootGeo = new THREE.BoxGeometry(0.11, 0.09, 0.2);
  const legGroups = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(0.1 * side, 0, 0);
    legs.add(leg);
    legGroups.push(leg);

    const thigh = new THREE.Mesh(thighGeo, suitMat);
    thigh.rotation.x = Math.PI / 2;
    thigh.position.z = 0.14;
    leg.add(thigh);
    const shin = new THREE.Mesh(shinGeo, accentMat);
    shin.rotation.x = Math.PI / 2;
    shin.position.z = 0.4;
    leg.add(shin);
    const boot = new THREE.Mesh(bootGeo, helmetMat);
    boot.position.z = 0.6;
    leg.add(boot);
  }

  group.scale.setScalar(1.4);

  const ud = {
    characterId: ch.id || "unknown",
    wings: [wingL, wingR],
    wingL,
    wingR,
    head,
    legs,
    legL: legGroups[0],
    legR: legGroups[1],
    torso,
    pack,
    headBaseY: head.position.y,
    // Animation state: plain numbers only, mutated in place.
    phase: 0,
    active: 0,
    tuck: 0,
    flare: 0,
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

// Subtle life, driven from the player state main.js already exposes:
//  - wing flutter that rises with speed, plus tuck/flare sweep
//  - head leads the bank and pitches with the nose
//  - legs trail the turn with a soft lag, alternating a little in flight
//  - when the flyer is not moving (menu / pause / summary) it falls back to a
//    gentle idle: slow wing breathing, a head scan and a relaxed leg sway.
export function updateFlyerModel(model, dt, player, t = 0) {
  if (!model) return;
  const ud = model.userData;
  if (!ud || !ud.wings) return;
  const step = clamp(dt || 0, 0, 0.1);
  if (step <= 0) return;

  // "Flying" = the player position actually changed since the last frame.
  // The menu, pause and summary screens leave the player parked, so the same
  // model softens into the idle pose there.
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
  ud.active += ((moving ? 1 : 0) - ud.active) * (1 - Math.exp(-5 * step));
  const active = ud.active;
  const idle = 1 - active;

  const speed = Math.max(0, player?.speed ?? 0);
  const speedT = clamp(speed / 110, 0, 1);
  const roll = player?.roll ?? 0;
  const pitch = player?.pitch ?? 0;
  const stall = player?.stall ?? 0;

  // Tuck / flare pose blending.
  const pose = 1 - Math.exp(-8 * step);
  ud.tuck += ((player?.tuck ? 1 : 0) - ud.tuck) * pose;
  ud.flare += ((player?.flare ? 1 : 0) - ud.flare) * pose;

  // Wing flutter: fast and tight at speed, a slow breath when idle.
  ud.phase += step * (5 + speedT * 16 + active * 3);
  const amp = 0.014 * idle + (0.025 + speedT * 0.06 + stall * 0.025) * active;
  const flap = Math.sin(ud.phase) * amp;

  const sweep = ud.tuck * 0.5 - ud.flare * 0.22;
  ud.wingL.rotation.z = -flap;
  ud.wingR.rotation.z = flap;
  ud.wingL.rotation.y = sweep;
  ud.wingR.rotation.y = -sweep;
  ud.wingL.rotation.x = ud.wingR.rotation.x = -0.04 + ud.tuck * 0.14 - ud.flare * 0.08;

  // Head: look into the bank, pitch with the nose, scan slowly when idle.
  const scan = Math.sin(t * 0.5) * 0.18 * idle;
  ud.head.rotation.y = clamp(roll * 0.55 + scan, -0.7, 0.7);
  ud.head.rotation.z = clamp(-roll * 0.4, -0.45, 0.45);
  ud.head.rotation.x = clamp(pitch * 0.35, -0.4, 0.4) + Math.sin(t * 0.9) * 0.03 * idle;
  ud.head.position.y = ud.headBaseY + Math.sin(t * 1.6) * 0.012 * idle;

  // Legs: swing against the bank, tighten in a tuck, kick gently in flight.
  const legTarget = -roll * 0.3 + ud.tuck * 0.18 - ud.flare * 0.12;
  ud.legLag += (legTarget - ud.legLag) * (1 - Math.exp(-4 * step));
  ud.legs.rotation.y = ud.legLag;
  ud.legs.rotation.x = -0.04 + speedT * 0.08 * active;
  const kick = Math.sin(ud.phase * 0.7) * 0.05 * active;
  ud.legL.rotation.x = kick;
  ud.legR.rotation.x = -kick;
}

export function disposeFlyerModel(model) {
  if (!model) return;
  model.traverse((o) => {
    o.geometry?.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) m.dispose();
  });
}
