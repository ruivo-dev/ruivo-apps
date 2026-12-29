// DOMAIN EXPANSION — the three spirit families, authored procedurally in
// Three.js with eerie rim shaders, articulated claws, jaws, hounds and husks.
// Every creature exposes the same tiny contract as the old target visuals:
//   { group, update(t, time, idx) }
// where `t` is one parsed Blood target (x, y, z, r, kind, state, spawnT,
// hitT, variant, atk …). All motion here is driven by the Blood snapshot:
// idle drift, winding up a lunge as atk approaches zero, flinch on hit and
// a tearing collapse on death.
import * as THREE from 'three';

const icoHi = new THREE.IcosahedronGeometry(1, 3);
const ico = new THREE.IcosahedronGeometry(1, 2);
const icoLo = new THREE.IcosahedronGeometry(1, 1);
const sphere = new THREE.SphereGeometry(1, 14, 9);
const cone = new THREE.ConeGeometry(1, 1, 7);
const box = new THREE.BoxGeometry(1, 1, 1);
const octa = new THREE.OctahedronGeometry(1, 0);
const tetra = new THREE.TetrahedronGeometry(1, 0);
const torus = new THREE.TorusGeometry(1, 0.028, 5, 48);

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => 1 - (1 - clamp(t, 0, 1)) ** 2;

const BONE = [
  new THREE.MeshBasicMaterial({ color: 0xe2d1b1, toneMapped: false }),
  new THREE.MeshBasicMaterial({ color: 0xc7f4ff, toneMapped: false }),
  new THREE.MeshBasicMaterial({ color: 0xb5f5f7, toneMapped: false }),
];
const VOID_DARK = new THREE.MeshBasicMaterial({ color: 0x070b1e, toneMapped: false });
const PUPIL = new THREE.MeshBasicMaterial({ color: 0x050409, toneMapped: false });
const BOLT_A = new THREE.MeshBasicMaterial({ color: 0x7ff4ff, toneMapped: false, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
const BOLT_B = new THREE.MeshBasicMaterial({ color: 0x9c8aff, toneMapped: false, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
const RING_CYAN = new THREE.MeshBasicMaterial({ color: 0x6fe6ff, toneMapped: false, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
const RING_VIOLET = new THREE.MeshBasicMaterial({ color: 0x8d78ff, toneMapped: false, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });

const BODY_VERT = `
  uniform float uTime, uHit, uDanger;
  varying vec3 vN; varying vec3 vView; varying vec3 vP;
  void main() {
    vec3 p = position;
    // twitch a little when wounded or lunging
    p += normal * (uHit * 0.035 * sin(p.y * 18.0 + uTime * 34.0) + uDanger * 0.018 * sin(p.x * 11.0 + uTime * 9.0));
    vP = p;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vN = normalize(normalMatrix * normal);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;
const BODY_FRAG = `
  precision highp float;
  uniform float uTime, uHit, uDanger, uDomain, uShift;
  varying vec3 vN; varying vec3 vView; varying vec3 vP;
  void main() {
    float f = 1.0 - clamp(dot(normalize(vN), normalize(vView)), 0.0, 1.0);
    float rim = pow(f, 2.1); float rim2 = pow(f, 4.4);
    vec3 col;
    if (uDomain < 0.5) {
      col = vec3(0.022, 0.007, 0.014);
      col += vec3(1.0, 0.15, 0.045) * rim * 1.25 + vec3(0.5, 0.045, 0.02) * rim2 * 0.7;
      float crack = smoothstep(0.72, 0.96, sin(vP.y * 15.0 + sin(vP.x * 9.0 + uTime * 2.0 + uShift) * 2.0 + sin(vP.z * 11.0 - uTime) * 1.4) * 0.5 + 0.5);
      col += vec3(1.0, 0.34 + 0.25 * uDanger, 0.06) * crack * (0.42 + 0.95 * uDanger + 0.5 * uHit);
    } else if (uDomain < 1.5) {
      col = vec3(0.012, 0.016, 0.052);
      col += mix(vec3(0.35, 0.25, 1.0), vec3(0.25, 0.85, 1.0), 0.5 + 0.5 * sin(vP.y * 6.0 + uTime + uShift * 3.0)) * (rim * 1.25 + rim2 * 0.7);
      float scan = smoothstep(0.86, 1.0, sin(vP.y * 26.0 - uTime * 5.0 + sin(vP.x * 8.0 + uTime * 2.0) * 1.5) * 0.5 + 0.5);
      col += vec3(0.32, 0.86, 1.0) * scan * (0.22 + 0.78 * uDanger);
    } else {
      col = vec3(0.011, 0.017, 0.038);
      col += mix(vec3(0.22, 0.86, 0.9), vec3(0.5, 0.34, 1.0), 0.35 + 0.35 * sin(vP.y * 4.0 + uTime + uShift)) * (rim * 1.3 + rim2 * 0.55);
      float vein = smoothstep(0.82, 0.97, sin(vP.y * 13.0 + sin(vP.x * 7.0 + uTime) * 1.8) * 0.5 + 0.5) * smoothstep(1.25, 0.3, length(vP));
      col += vec3(0.35, 0.85, 0.95) * vein * (0.16 + 0.55 * uDanger);
    }
    vec3 flashCol = uDomain < 0.5 ? vec3(1.0, 0.78, 0.55) : (uDomain < 1.5 ? vec3(0.72, 0.95, 1.0) : vec3(0.62, 0.96, 0.98));
    col += flashCol * uHit * (0.75 + rim * 1.9);
    gl_FragColor = vec4(col, 1.0);
  }`;

function bodyMat(domain, seed) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uHit: { value: 0 }, uDanger: { value: 0 }, uDomain: { value: domain }, uShift: { value: seed } },
    vertexShader: BODY_VERT, fragmentShader: BODY_FRAG, fog: false, toneMapped: false,
  });
}

function part(parent, geo, material, pos, scl, rot) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(pos[0], pos[1], pos[2]);
  if (scl) m.scale.set(scl[0], scl[1], scl[2]);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  parent.add(m);
  return m;
}

// ============================================================ 1. Cursed spirit brute (Malevolent Shrine)
function makeCurse(index) {
  const group = new THREE.Group();
  const body = bodyMat(0, index * 1.7 + 0.4);
  const bone = BONE[0];
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffb24f, toneMapped: false, transparent: true, opacity: 1 });
  const dark = PUPIL;
  const rig = new THREE.Group(); group.add(rig);

  part(rig, ico, body, [0, -0.38, 0], [0.48, 0.46, 0.4]);
  const torso = new THREE.Group(); torso.position.set(0, 0.04, 0); rig.add(torso);
  part(torso, ico, body, [0, 0.42, 0], [0.68, 0.78, 0.54]);
  for (const s of [-1, 1]) {
    part(torso, ico, body, [s * 0.31, 0.64, 0.1], [0.35, 0.42, 0.36]);
    // rib spikes curling off the flanks
    for (let k = 0; k < 3; k++) part(torso, cone, bone, [s * 0.55, 0.22 + k * 0.22, 0.1 - k * 0.05], [0.075, 0.4, 0.075], [0, 0, s * -1.15]);
  }
  // spine thorns
  for (let k = 0; k < 4; k++) part(torso, cone, body, [0, 0.82 - k * 0.2, -0.5 + k * 0.03], [0.14, 0.5, 0.14], [0.85 + (k % 2) * 0.15, 0, 0]);
  // burning core (weak point)
  const core = part(torso, octa, eyeMat, [0, 0.28, 0.5], [0.16, 0.24, 0.12]);

  // head
  const head = new THREE.Group(); head.position.set(0, 0.96, 0.15); torso.add(head);
  part(head, ico, body, [0, 0.2, 0], [0.44, 0.43, 0.43]);
  part(head, ico, body, [0, 0.12, 0.34], [0.35, 0.25, 0.31]); // upper snout
  for (const s of [-1, 1]) {
    part(head, ico, body, [s * 0.27, 0.35, 0.22], [0.27, 0.12, 0.23], [0, 0, s * 0.32]); // brow
    part(head, cone, bone, [s * 0.4, 0.54, -0.05], [0.11, 0.82, 0.11], [-0.32, 0, s * -0.58]); // horns
  }
  const eyes = [];
  eyes.push(part(head, sphere, eyeMat, [0, 0.27, 0.45], [0.15, 0.125, 0.085]));
  for (const s of [-1, 1]) {
    eyes.push(part(head, sphere, eyeMat, [s * 0.27, 0.29, 0.36], [0.09, 0.075, 0.06]));
    eyes.push(part(head, sphere, eyeMat, [s * 0.37, 0.11, 0.29], [0.06, 0.05, 0.05]));
  }
  part(head, box, dark, [0, 0.27, 0.535], [0.036, 0.17, 0.02]);
  part(head, box, dark, [-0.27, 0.29, 0.42], [0.022, 0.1, 0.02]);
  part(head, box, dark, [0.27, 0.29, 0.42], [0.022, 0.1, 0.02]);
  // upper fangs
  for (let k = 0; k < 5; k++) part(head, cone, bone, [(k - 2) * 0.115, -0.03, 0.55 - Math.abs(k - 2) * 0.035], [0.058, 0.24 + (k % 2) * 0.07, 0.058], [Math.PI, 0, 0]);
  // jaw
  const jaw = new THREE.Group(); jaw.position.set(0, 0.07, 0.1); head.add(jaw);
  part(jaw, ico, body, [0, -0.13, 0.33], [0.35, 0.145, 0.37]);
  part(jaw, ico, dark, [0, -0.04, 0.3], [0.13, 0.055, 0.28]); // tongue / throat
  for (let k = 0; k < 5; k++) part(jaw, cone, bone, [(k - 2) * 0.105, -0.02, 0.53 - Math.abs(k - 2) * 0.03], [0.052, 0.2 + ((k + 1) % 2) * 0.06, 0.052]);
  // crown of extra horns for heavier variants
  const crown = new THREE.Group(); head.add(crown);
  for (let k = 0; k < 5; k++) part(crown, cone, bone, [(k - 2) * 0.11, 0.5 + (k === 2 ? 0.06 : 0), -0.12 - Math.abs(k - 2) * 0.035], [0.07, 0.42 + (k === 2 ? 0.2 : 0), 0.07], [-0.5, 0, (k - 2) * 0.24]);

  // long arms with claws
  function arm(side) {
    const sh = new THREE.Group(); sh.position.set(side * 0.64, 0.86, 0.06); torso.add(sh);
    part(sh, ico, body, [0, 0, 0], [0.21, 0.21, 0.21]);
    part(sh, ico, body, [side * 0.1, -0.47, 0.02], [0.18, 0.57, 0.18], [0, 0, side * -0.14]);
    const fore = new THREE.Group(); fore.position.set(side * 0.17, -0.93, 0); sh.add(fore);
    part(fore, ico, body, [side * 0.02, -0.47, 0.06], [0.155, 0.6, 0.165]);
    const hand = new THREE.Group(); hand.position.set(side * 0.03, -1.03, 0.08); fore.add(hand);
    part(hand, ico, body, [0, -0.07, 0], [0.18, 0.18, 0.15]);
    for (let f = 0; f < 3; f++) part(hand, cone, bone, [(f - 1) * 0.115, -0.4, 0.07 + (f === 1 ? 0.06 : 0)], [0.058, 0.74, 0.058], [-0.32 + (f === 1 ? -0.12 : -f * 0.12), 0, (f - 1) * 0.22]);
    return { sh, fore, hand };
  }
  const armL = arm(1), armR = arm(-1);
  // dangling vestigial legs
  for (const s of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(s * 0.27, -0.7, 0); rig.add(leg);
    part(leg, ico, body, [s * 0.06, -0.3, 0.1], [0.21, 0.46, 0.23], [0.35, 0, s * 0.2]);
    part(leg, cone, bone, [s * 0.08, -0.74, 0.3], [0.095, 0.52, 0.095], [1.2 + s * 0.12, 0, 0]);
  }

  return {
    group,
    update(t, time, idx) {
      const boss = t.kind === 3;
      const kindScale = boss ? 1.24 : t.kind === 0 ? 0.86 : t.kind === 2 ? 1.11 : 1.0;
      const base = t.r * 0.93 * kindScale;
      const spawn = t.state === 1 ? ease(t.spawnT) : 1;
      const dead = t.state === 3 ? clamp(t.spawnT, 0, 1) : 0;
      const hit = Math.exp(-t.hitT * 8.5);
      const dng = t.state === 2 && t.atk < 3.0 ? clamp(1 - (t.atk - 0.15) / 2.85, 0, 1) : 0;
      group.position.set(t.x, t.y + 0.07 * Math.sin(time * 1.7 + idx), t.z + dng * 1.15 - dead * 0.55);
      group.scale.setScalar(base * spawn * (1 - 0.54 * dead) * (1 + 0.05 * Math.sin(time * 22) * (t.state === 1 ? 1 : 0)));
      rig.rotation.set(0.05 + dng * 0.2 + dead * 0.75, Math.sin(time * 0.55 + idx * 1.7) * 0.2 + dng * 0.18, Math.sin(time * 0.8 + idx) * 0.045 + hit * 0.1 * Math.sin(time * 42) + dead * 0.6);
      torso.scale.set(1 + 0.035 * Math.sin(time * 2.1 + idx), 1 + 0.05 * Math.sin(time * 2.1 + idx), 1 + 0.035 * Math.sin(time * 2.1 + idx + 1.1));
      head.rotation.set(-0.08 + Math.sin(time * 1.3 + idx) * 0.08 - dng * 0.22 + hit * 0.22 * Math.sin(time * 32), Math.sin(time * 0.85 + idx * 2.2) * 0.22 + dng * 0.06, Math.sin(time * 0.7 + idx) * 0.06 + hit * 0.08 * Math.sin(time * 36));
      jaw.rotation.x = 0.16 + 0.16 * Math.sin(time * 2.3 + idx * 1.3) + dng * (0.45 + 0.1 * Math.sin(time * 12 + idx)) + hit * 0.32 + (1 - spawn) * 0.3 + dead * 0.6;
      const swing = Math.sin(time * 1.15 + idx * 1.4) * 0.13;
      armL.sh.rotation.set(swing - dng * 1.05 + hit * 0.2 * Math.sin(time * 29), 0, 0.22 + Math.sin(time * 0.9 + idx) * 0.06 + dng * 0.16);
      armR.sh.rotation.set(-swing + Math.sin(time * 1.15 + idx * 1.4 + 1.6) * 0.13 - dng * 1.05 + hit * 0.2 * Math.sin(time * 29 + 1), 0, -0.22 - Math.sin(time * 0.9 + idx + 1) * 0.06 - dng * 0.16);
      armL.fore.rotation.x = -0.16 - swing * 0.6 - dng * 0.5 + dead * 0.5;
      armR.fore.rotation.x = -0.16 + swing * 0.6 - dng * 0.5 + dead * 0.5;
      armL.hand.rotation.x = -0.12 - dng * 0.28 + Math.sin(time * 2.4 + idx) * 0.09;
      armR.hand.rotation.x = -0.12 - dng * 0.28 + Math.sin(time * 2.4 + idx + 1) * 0.09;
      crown.visible = t.kind >= 2;
      crown.scale.setScalar(boss ? 1.25 : 1);
      body.uniforms.uTime.value = time + idx * 1.9; body.uniforms.uHit.value = hit * 0.9; body.uniforms.uDanger.value = dng + dead * 0.35;
      const pulse = 1 + 0.14 * Math.sin(time * 4.0 + idx * 2) + dng * 0.38;
      core.scale.set(0.16 * pulse, 0.24 * pulse, 0.12 * pulse);
      eyeMat.color.setRGB(1.0 + dng * 1.2 + hit * 0.5, 0.6 + dng * 0.2, 0.26 + dng * 0.1);
      eyeMat.opacity = 1 - dead * 0.7;
      group.visible = true;
    },
  };
}

// ============================================================ 2. Information husk (Unlimited Void)
function makeHusk(index) {
  const group = new THREE.Group();
  const body = bodyMat(1, index * 1.3 + 0.8);
  const bone = BONE[1];
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x8ff4ff, toneMapped: false });
  const rig = new THREE.Group(); group.add(rig);
  const seed = index * 1.7;

  const torso = new THREE.Group(); rig.add(torso);
  part(torso, ico, body, [0, 0.28, 0], [0.5, 0.78, 0.33]);
  part(torso, ico, body, [0, 0.98, 0.02], [0.28, 0.28, 0.26]); // neck stump
  const core = part(torso, octa, eyeMat, [0, 0.5, 0.28], [0.2, 0.3, 0.12]);
  // floating rib shards
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) part(torso, tetra, bone, [s * (0.48 + k * 0.04), 0.6 - k * 0.24, 0.08 + k * 0.03], [0.1, 0.24, 0.07], [0.2, k, s * 0.3]);

  // faceless head with hollow mouth and slit eyes
  const head = new THREE.Group(); head.position.set(0, 1.45, 0.03); rig.add(head);
  part(head, ico, body, [0, 0.14, 0], [0.34, 0.43, 0.32]);
  part(head, icoHi, VOID_DARK, [0, 0.04, 0.256], [0.19, 0.28, 0.12]); // hollow face
  const mkEye = (x, y, z, w, h) => part(head, box, eyeMat, [x, y, z], [w, h, 0.03], [0, 0, x < 0 ? -0.28 : 0.28]);
  mkEye(-0.12, 0.17, 0.3, 0.065, 0.2); mkEye(0.12, 0.17, 0.3, 0.065, 0.2);
  const mouth = part(head, box, eyeMat, [0, -0.08, 0.315], [0.035, 0.17, 0.03]);
  // floating crown shards
  const crown = new THREE.Group(); crown.position.set(0, 0.56, 0); head.add(crown);
  for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; part(crown, tetra, k % 2 ? eyeMat : bone, [Math.cos(a) * 0.25, 0.08 + (k % 2) * 0.12, Math.sin(a) * 0.25], [0.085, 0.19, 0.085], [k, k * 0.7, k * 1.2]); }

  // floating arm segments (pivots at shoulders)
  function arm(side) {
    const sh = new THREE.Group(); sh.position.set(side * 0.58, 0.82, 0); rig.add(sh);
    part(sh, ico, body, [side * 0.06, -0.34, 0], [0.17, 0.47, 0.17], [0, 0, side * -0.1]);
    const fore = new THREE.Group(); fore.position.set(side * 0.1, -0.78, 0); sh.add(fore);
    part(fore, ico, body, [side * 0.03, -0.36, 0.03], [0.145, 0.46, 0.145]);
    const hand = new THREE.Group(); hand.position.set(side * 0.05, -0.8, 0.04); fore.add(hand);
    part(hand, icoLo, body, [0, -0.05, 0], [0.15, 0.17, 0.12]);
    for (let f = 0; f < 3; f++) part(hand, cone, bone, [(f - 1) * 0.09, -0.38, 0.05], [0.042, 0.62, 0.042], [-0.25, 0, (f - 1) * 0.26]);
    return { sh, fore, hand };
  }
  const armL = arm(1), armR = arm(-1);

  // leg shards suspended below the torso
  function leg(side) {
    const hip = new THREE.Group(); hip.position.set(side * 0.24, -0.42, 0); rig.add(hip);
    part(hip, ico, body, [0, -0.38, 0], [0.18, 0.56, 0.19], [0, 0, side * -0.05]);
    const shin = new THREE.Group(); shin.position.set(0, -0.92, 0); hip.add(shin);
    part(shin, ico, body, [0, -0.3, 0.03], [0.135, 0.44, 0.14]);
    part(shin, tetra, bone, [0, -0.72, 0.1], [0.1, 0.22, 0.16]);
    return { hip, shin };
  }
  const legL = leg(1), legR = leg(-1);
  // suspended fragments orbiting the body
  const shards = new THREE.Group(); rig.add(shards);
  for (let k = 0; k < 7; k++) { const a = k * 1.3; const m = part(shards, k % 2 ? tetra : octa, k % 3 ? RING_CYAN : RING_VIOLET, [Math.cos(a) * (0.75 + (k % 3) * 0.12), -0.8 + k * 0.3, Math.sin(a) * 0.5], [0.07 + (k % 3) * 0.03, 0.16 + (k % 2) * 0.1, 0.07], [a, a * 0.6, 0]); m.userData.baseY = -0.8 + k * 0.3; m.userData.baseRx = a; }

  // orbit rings
  const rings = new THREE.Group(); rings.position.set(0, 0.25, 0); rig.add(rings);
  const ringA = part(rings, torus, RING_CYAN, [0, 0, 0], [0.92, 0.92, 0.92], [1.15, 0.2, 0.25]);
  const ringB = part(rings, torus, RING_VIOLET, [0, 0.08, 0], [1.25, 1.25, 1.25], [0.35, 1.1, 0.4]);
  const ringC = part(rings, torus, RING_CYAN, [0, -0.05, 0], [1.48, 1.48, 1.48], [1.5, 0.1, 0.8]);

  return {
    group,
    update(t, time, idx) {
      const boss = t.kind === 3;
      const kindScale = boss ? 1.22 : t.kind === 0 ? 0.86 : t.kind === 2 ? 1.11 : 1.0;
      const base = t.r * 0.92 * kindScale;
      const spawn = t.state === 1 ? ease(t.spawnT) : 1;
      const dead = t.state === 3 ? clamp(t.spawnT, 0, 1) : 0;
      const hit = Math.exp(-t.hitT * 8.5);
      const dng = t.state === 2 && t.atk < 3.0 ? clamp(1 - (t.atk - 0.15) / 2.85, 0, 1) : 0;
      const glitch = Math.sin(time * 17 + idx * 3.1) > 0.94 ? Math.sin(time * 61 + idx) * 0.12 : 0;
      group.position.set(t.x + glitch * (0.4 + dng), t.y + 0.09 * Math.sin(time * 1.3 + idx * 2), t.z + dng * 1.15 - dead * 0.4);
      group.scale.setScalar(base * spawn * (1 - 0.5 * dead) * (1 + 0.05 * Math.sin(time * 23) * (t.state === 1 ? 1 : 0)));
      rig.rotation.set(0.04 + dng * 0.22 + dead * 0.5, Math.sin(time * 0.45 + idx * 1.3) * 0.28 + glitch * 1.3 + dng * 0.1, Math.sin(time * 0.7 + idx) * 0.06 + hit * 0.12 * Math.sin(time * 40) + dead * 0.65);
      torso.scale.set(1 + 0.025 * Math.sin(time * 1.8 + idx), 1 + 0.04 * Math.sin(time * 1.8 + idx), 1 + 0.025 * Math.sin(time * 1.8 + idx + 1));
      head.rotation.set(Math.sin(time * 1.1 + idx * 1.6) * 0.1 - dng * 0.26 + hit * 0.25 * Math.sin(time * 34), Math.sin(time * 0.7 + idx) * 0.3 + glitch * 2.0, Math.sin(time * 1.9 + idx * 2) * 0.14 + glitch);
      // arms hang like a marionette then reach forward as they wind up
      const sw = Math.sin(time * 0.9 + idx * 1.5) * 0.16;
      armL.sh.rotation.set(sw - dng * 1.25 + glitch * 0.5, 0, 0.26 + Math.sin(time * 0.8 + idx) * 0.06 + dng * 0.12);
      armR.sh.rotation.set(-sw + Math.sin(time * 0.9 + idx * 1.5 + 1.7) * 0.16 - dng * 1.25 - glitch * 0.5, 0, -0.26 - Math.sin(time * 0.8 + idx + 1) * 0.06 - dng * 0.12);
      armL.fore.rotation.x = -0.2 - dng * 0.4 + Math.sin(time * 1.3 + idx) * 0.1 + glitch * 0.8;
      armR.fore.rotation.x = -0.2 - dng * 0.4 + Math.sin(time * 1.3 + idx + 1.4) * 0.1 - glitch * 0.8;
      legL.hip.rotation.set(Math.sin(time * 0.8 + idx) * 0.12 - dng * 0.35 + dead * 0.4, 0, 0.06 + Math.sin(time * 0.7 + idx) * 0.05);
      legR.hip.rotation.set(Math.sin(time * 0.8 + idx + 1.5) * 0.12 - dng * 0.35 + dead * 0.4, 0, -0.06 - Math.sin(time * 0.7 + idx + 1) * 0.05);
      legL.shin.rotation.x = 0.22 + Math.sin(time * 0.9 + idx) * 0.12 + dead * 0.5;
      legR.shin.rotation.x = 0.22 + Math.sin(time * 0.9 + idx + 1.2) * 0.12 + dead * 0.5;
      rings.rotation.y = time * 0.55 + seed; rings.rotation.x = Math.sin(time * 0.3 + idx) * 0.25; rings.rotation.z = Math.sin(time * 0.27 + idx) * 0.2;
      ringA.rotation.z = time * 0.6; ringB.rotation.z = -time * 0.4; ringC.rotation.z = time * 0.3;
      ringC.visible = t.kind >= 2;
      shards.rotation.y = -time * 0.4 + idx; shards.rotation.x = time * 0.22;
      shards.children.forEach((m, k) => { m.position.y = m.userData.baseY + Math.sin(time * 2.2 + k * 1.7 + idx) * 0.09; m.rotation.x = m.userData.baseRx + time * 0.4 * (k % 2 ? 1 : -1); });
      crown.rotation.y = time * 0.5 + idx; crown.scale.setScalar(boss ? 1.25 : 1);
      mouth.scale.y = 0.17 + dng * 0.16 + 0.05 * Math.sin(time * 6 + idx);
      body.uniforms.uTime.value = time + idx * 1.5; body.uniforms.uHit.value = hit * 0.9; body.uniforms.uDanger.value = dng + dead * 0.4;
      const pulse = 1 + 0.14 * Math.sin(time * 4.2 + idx * 2) + dng * 0.4;
      core.scale.set(0.2 * pulse, 0.3 * pulse, 0.12 * pulse);
      eyeMat.color.setRGB(0.55 + dng * 0.6 + hit * 0.8, 0.9 + dng * 0.1, 1.0);
      group.visible = true;
    },
  };
}

// ============================================================ 3. Divine hound (Chimera Shadow Garden)
function makeHound(index) {
  const group = new THREE.Group();
  const body = bodyMat(2, index * 1.4 + 0.3);
  const bone = BONE[2];
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x7ff4f4, toneMapped: false });
  const rig = new THREE.Group(); group.add(rig);
  const seed = index * 1.9;

  // torso
  part(rig, ico, body, [0, 0.26, -0.05], [0.58, 0.6, 1.12]);
  part(rig, ico, body, [0, 0.38, 0.6], [0.63, 0.68, 0.7]);
  part(rig, ico, body, [0, 0.34, -0.72], [0.58, 0.62, 0.66]);
  // spine ridge and haunches
  for (let k = 0; k < 5; k++) part(rig, cone, body, [0, 0.84 - k * 0.04, -0.85 + k * 0.36], [0.13, 0.42 - (k % 2) * 0.08, 0.13], [-0.65, 0, 0]);
  for (const s of [-1, 1]) {
    part(rig, ico, body, [s * 0.46, 0.18, -0.7], [0.34, 0.44, 0.44]);
    // shoulder mane flames
    for (let k = 0; k < 3; k++) part(rig, cone, body, [s * (0.42 + k * 0.1), 0.76 - k * 0.17, 0.32 - k * 0.12], [0.16, 0.62 - k * 0.1, 0.16], [-0.7 - k * 0.15, 0, s * -0.7]);
  }
  // neck + head
  const neck = new THREE.Group(); neck.position.set(0, 0.74, 1.06); rig.add(neck);
  part(neck, ico, body, [0, 0.04, 0.1], [0.42, 0.45, 0.5]);
  const head = new THREE.Group(); head.position.set(0, 0.15, 0.42); neck.add(head);
  part(head, ico, body, [0, 0.1, 0.05], [0.4, 0.38, 0.44]);
  part(head, ico, body, [0, -0.06, 0.47], [0.28, 0.24, 0.43]); // muzzle
  part(head, ico, PUPIL, [0, -0.02, 0.86], [0.115, 0.095, 0.095]); // nose
  // ears + mane
  for (const s of [-1, 1]) {
    part(head, cone, body, [s * 0.25, 0.42, -0.02], [0.15, 0.72, 0.12], [-0.25, 0, s * -0.2]);
    part(head, cone, bone, [s * 0.2, -0.22, 0.58], [0.055, 0.27, 0.055], [Math.PI + 0.12, 0, 0]); // upper fangs
    part(head, ico, body, [s * 0.25, 0.28, 0.2], [0.23, 0.1, 0.2], [0.2, 0, s * 0.32]); // brow
  }
  for (let k = 0; k < 3; k++) part(head, cone, body, [0, 0.42 - k * 0.03, -0.25 - k * 0.13], [0.12, 0.56, 0.12], [-1.0 - k * 0.15, 0, (k - 1) * 0.25]);
  // eyes (slanted)
  const eyes = [];
  for (const s of [-1, 1]) {
    eyes.push(part(head, sphere, eyeMat, [s * 0.28, 0.12, 0.31], [0.105, 0.06, 0.065], [0, 0, s * 0.32]));
    part(head, box, PUPIL, [s * 0.28, 0.12, 0.365], [0.022, 0.085, 0.025], [0, 0, s * 0.32]);
  }
  // lower jaw
  const jaw = new THREE.Group(); jaw.position.set(0, -0.16, 0.15); head.add(jaw);
  part(jaw, ico, body, [0, -0.06, 0.36], [0.24, 0.105, 0.4]);
  part(jaw, ico, PUPIL, [0, 0.0, 0.38], [0.12, 0.045, 0.28]); // maw
  for (const s of [-1, 1]) {
    part(jaw, cone, bone, [s * 0.16, 0.04, 0.58], [0.045, 0.2, 0.045]);
    part(jaw, cone, bone, [s * 0.2, 0.03, 0.38], [0.045, 0.2, 0.045]);
  }
  // crown horns for heavy variants
  const crown = new THREE.Group(); head.add(crown);
  for (const s of [-1, 1]) {
    part(crown, cone, bone, [s * 0.34, 0.44, 0.02], [0.095, 0.72, 0.095], [-0.15, 0, s * -0.36]);
    part(crown, cone, bone, [s * 0.24, 0.5, -0.14], [0.075, 0.5, 0.075], [-0.45, 0, s * -0.2]);
  }
  // four legs, two-bone IK-ish swing groups
  function leg(x, y, z, front, side) {
    const hip = new THREE.Group(); hip.position.set(x, y, z); rig.add(hip);
    part(hip, ico, body, [0, -0.26, 0], [0.17, 0.36, 0.21]);
    const knee = new THREE.Group(); knee.position.set(0, -0.5, 0); hip.add(knee);
    part(knee, ico, body, [0, -0.26, front ? 0.03 : -0.02], [0.125, 0.36, 0.145]);
    const paw = new THREE.Group(); paw.position.set(0, -0.56, front ? 0.05 : 0); knee.add(paw);
    part(paw, ico, body, [0, 0, 0.12], [0.155, 0.1, 0.24]);
    for (let f = 0; f < 3; f++) part(paw, cone, bone, [(f - 1) * 0.09, -0.01, 0.34], [0.04, 0.2, 0.04], [1.35, 0, (f - 1) * 0.15]);
    return { hip, knee, paw, side, front };
  }
  const legFL = leg(0.38, 0.1, 0.66, true, 1), legFR = leg(-0.38, 0.1, 0.66, true, -1);
  const legBL = leg(0.4, 0.1, -0.72, false, 1), legBR = leg(-0.4, 0.1, -0.72, false, -1);
  // tail
  const tail = new THREE.Group(); tail.position.set(0, 0.55, -1.12); rig.add(tail);
  part(tail, ico, body, [0, 0.08, -0.34], [0.17, 0.18, 0.48]);
  const tail2 = new THREE.Group(); tail2.position.set(0, 0.14, -0.72); tail.add(tail2);
  part(tail2, ico, body, [0, 0.08, -0.26], [0.115, 0.12, 0.36]);
  part(tail2, cone, body, [0, 0.12, -0.62], [0.09, 0.36, 0.09], [-1.65, 0, 0]);

  return {
    group,
    update(t, time, idx) {
      const boss = t.kind === 3;
      const kindScale = boss ? 1.24 : t.kind === 0 ? 0.84 : t.kind === 2 ? 1.12 : 1.0;
      const base = t.r * 0.84 * kindScale;
      const spawn = t.state === 1 ? ease(t.spawnT) : 1;
      const dead = t.state === 3 ? clamp(t.spawnT, 0, 1) : 0;
      const hit = Math.exp(-t.hitT * 8.5);
      const dng = t.state === 2 && t.atk < 3.0 ? clamp(1 - (t.atk - 0.15) / 2.85, 0, 1) : 0;
      group.position.set(t.x, t.y + 0.06 * Math.sin(time * 2.4 + idx * 1.8), t.z + dng * 1.15 - dead * 0.4);
      group.scale.setScalar(base * spawn * (1 - 0.48 * dead) * (1 + 0.05 * Math.sin(time * 24) * (t.state === 1 ? 1 : 0)));
      // prowl in a 3/4 profile; when winding up, swing to face the domain core
      rig.rotation.set(dng * 0.2 + dead * 0.55, -0.62 + Math.sin(time * 0.45 + idx * 1.5) * 0.32 + dng * 0.58, Math.sin(time * 0.7 + idx) * 0.04 + hit * 0.1 * Math.sin(time * 38) + dead * 0.35);
      rig.position.y = 0.03 * Math.sin(time * 3.6 + idx) - 0.1 * dng;
      // gallop/lope legs
      const cadence = 3.4 + 1.4 * dng;
      const ph = time * cadence + seed;
      const amp = 0.42 + 0.25 * dng;
      legFL.hip.rotation.x = Math.sin(ph) * amp - dng * 0.55; legBR.hip.rotation.x = Math.sin(ph) * amp * 0.85 - dng * 0.35;
      legFR.hip.rotation.x = Math.sin(ph + Math.PI) * amp - dng * 0.55; legBL.hip.rotation.x = Math.sin(ph + Math.PI) * amp * 0.85 - dng * 0.35;
      legFL.knee.rotation.x = 0.25 + Math.max(0, Math.sin(ph + 0.9)) * 0.7 + dng * 0.15; legBR.knee.rotation.x = 0.25 + Math.max(0, Math.sin(ph + 0.9)) * 0.55;
      legFR.knee.rotation.x = 0.25 + Math.max(0, Math.sin(ph + Math.PI + 0.9)) * 0.7 + dng * 0.15; legBL.knee.rotation.x = 0.25 + Math.max(0, Math.sin(ph + Math.PI + 0.9)) * 0.55;
      for (const l of [legFL, legFR, legBL, legBR]) l.paw.rotation.x = -0.2 - l.knee.rotation.x * 0.5;
      // head / neck / jaw
      neck.rotation.set(-0.08 + Math.sin(ph * 2) * 0.035 - dng * 0.35 + hit * 0.25 * Math.sin(time * 30), Math.sin(time * 0.9 + idx * 2) * 0.12 - dng * 0.15, Math.sin(time * 0.7 + idx) * 0.08);
      head.rotation.set(0.12 + Math.sin(time * 1.5 + idx) * 0.08 - dng * 0.15 + hit * 0.2 * Math.sin(time * 32), Math.sin(time * 0.8 + idx * 2.4) * 0.22, Math.sin(time * 0.9 + idx) * 0.06);
      jaw.rotation.x = 0.1 + 0.1 * Math.sin(time * 2.6 + idx * 1.4) + dng * (0.5 + 0.12 * Math.sin(time * 13 + idx)) + hit * 0.32 + dead * 0.5;
      tail.rotation.set(0.25 + Math.sin(time * 1.8 + idx) * 0.18, Math.sin(time * 1.35 + idx * 2) * 0.32, 0.1);
      tail2.rotation.set(0.15 + Math.sin(time * 1.8 + idx + 0.8) * 0.22, Math.sin(time * 1.35 + idx * 2 + 1) * 0.3, 0);
      crown.visible = t.kind >= 2;
      crown.scale.setScalar(boss ? 1.22 : 1);
      body.uniforms.uTime.value = time + idx * 1.6; body.uniforms.uHit.value = hit * 0.9; body.uniforms.uDanger.value = dng + dead * 0.35;
      eyeMat.color.setRGB(0.42 + dng * 0.5 + hit * 0.6, 0.9 + dng * 0.1, 1.0);
      // variant hotspot: heavier kinds glow violet through the shared rim
      body.uniforms.uShift.value = seed + (t.kind === 2 || boss ? 2.6 : 0.0);
      group.visible = true;
    },
  };
}

export function createCreature(domain, index) {
  if (domain === 0) return makeCurse(index);
  if (domain === 1) return makeHusk(index);
  return makeHound(index);
}
