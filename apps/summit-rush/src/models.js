// Procedural low-poly wingsuit flyer. Prone flight pose, head toward -Z.
import * as THREE from "../vendor/three.module.js";

function wingGeometry(side) {
  // side: +1 right, -1 left. Two triangles forming a swept membrane.
  const v = [
    [0.16 * side, 0.02, -0.5],
    [0.2 * side, 0.02, 0.4],
    [1.06 * side, 0.12, 0.5],
    [0.74 * side, 0.07, -0.34],
  ];
  const positions = [];
  const tris = side > 0 ? [[0, 1, 2], [0, 2, 3]] : [[0, 2, 1], [0, 3, 2]];
  for (const t of tris) for (const i of t) positions.push(...v[i]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

export function createFlyerModel(character) {
  const c = character.colors;
  const group = new THREE.Group();
  group.name = `flyer-${character.id}`;

  const suitMat = new THREE.MeshStandardMaterial({ color: c.suit, roughness: 0.65, flatShading: true });
  const accentMat = new THREE.MeshStandardMaterial({ color: c.accent, roughness: 0.8, flatShading: true });
  const helmetMat = new THREE.MeshStandardMaterial({ color: c.helmet, roughness: 0.35, metalness: 0.15, flatShading: true });
  const membraneMat = new THREE.MeshStandardMaterial({
    color: c.membrane,
    roughness: 0.7,
    side: THREE.DoubleSide,
    flatShading: true,
  });

  // Torso lying along Z.
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.85, 3, 8), suitMat);
  torso.rotation.x = Math.PI / 2;
  group.add(torso);

  // Backpack hump.
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.52), accentMat);
  pack.position.set(0, 0.2, 0.12);
  group.add(pack);

  // Head + helmet + visor.
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), suitMat);
  head.position.set(0, 0.06, -0.72);
  group.add(head);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), helmetMat);
  helmet.position.copy(head.position);
  helmet.rotation.x = Math.PI * 0.62;
  group.add(helmet);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.06), accentMat);
  visor.position.set(0, 0.03, -0.9);
  group.add(visor);

  // Wings.
  const wingR = new THREE.Mesh(wingGeometry(1), membraneMat);
  const wingL = new THREE.Mesh(wingGeometry(-1), membraneMat);
  group.add(wingR, wingL);

  // Arms (leading edge of the wing).
  const armGeo = new THREE.CapsuleGeometry(0.06, 0.85, 2, 6);
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(armGeo, suitMat);
    arm.position.set(0.48 * side, 0.05, -0.16);
    arm.rotation.z = (Math.PI / 2) * side;
    arm.rotation.y = -0.12 * side;
    group.add(arm);
  }

  // Legs + boots.
  const legGeo = new THREE.CapsuleGeometry(0.08, 0.5, 2, 6);
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(legGeo, accentMat);
    leg.position.set(0.13 * side, -0.04, 0.72);
    leg.rotation.x = Math.PI / 2;
    group.add(leg);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.22), helmetMat);
    boot.position.set(0.13 * side, -0.04, 1.05);
    group.add(boot);
  }

  group.scale.setScalar(1.4);
  group.userData = { wings: [wingL, wingR], head, characterId: character.id };
  return group;
}

// Subtle life: wing flutter scaled by speed, head leads the bank.
export function updateFlyerModel(model, dt, player, t = 0) {
  if (!model) return;
  const ud = model.userData;
  const speedT = THREE.MathUtils.clamp((player?.speed ?? 0) / 110, 0, 1);
  const flutter = Math.sin(t * (6 + speedT * 18)) * (0.02 + speedT * 0.06);
  if (ud.wings) {
    ud.wings[0].rotation.z = -flutter;
    ud.wings[1].rotation.z = flutter;
  }
  if (ud.head) {
    ud.head.rotation.z = THREE.MathUtils.clamp(-(player?.roll ?? 0) * 0.5, -0.5, 0.5);
    ud.head.rotation.y = THREE.MathUtils.clamp((player?.pitch ?? 0) * 0.4, -0.4, 0.4);
  }
}

export function disposeFlyerModel(model) {
  if (!model) return;
  model.traverse((o) => {
    o.geometry?.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) m.dispose();
  });
}
