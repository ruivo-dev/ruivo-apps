// Actors: the procedural spellblade, three enemy families, their ground
// telegraphs, the blade trail, cape cloth and dash afterimages.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { clone as cloneSkinned } from '../vendor/SkeletonUtils.js';
import { tabardTexture, plateTexture, moltenTexture, constellationTexture, shieldTexture } from './textures.js';
const _axX = new THREE.Vector3(1, 0, 0), _axY = new THREE.Vector3(0, 1, 0), _axZ = new THREE.Vector3(0, 0, 1);
const _qTmp = new THREE.Quaternion();

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeIn = (t) => { t = clamp(t, 0, 1); return t * t; };
const angleLerp = (a, b, t) => { let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + d * t; };
const angleDiff = (a, b) => ((a - b + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
const yawOf = (x, z) => Math.atan2(x, z);

function std(color, o = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.35, ...o });
}
function add(parent, geo, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, shadow = true) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.set(sx, sy, sz);
  m.castShadow = shadow; parent.add(m); return m;
}
function group(parent, x = 0, y = 0, z = 0) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }

// ---------------------------------------------------------------- pose helpers
const POSE_KEYS = ['armRx','armRy','armRz','elbowRx','armLx','armLy','armLz','elbowLx','torsoX','torsoY','torsoZ','headX','headY','bobY','leanX','swordX','swordY','swordZ','legLx','legRx','shinLx','shinRx','legLz','legRz'];
function pose(o = {}) { const p = {}; for (const k of POSE_KEYS) p[k] = o[k] ?? 0; return p; }
function mixPose(out, a, b, t) { for (const k of POSE_KEYS) out[k] = a[k] + (b[k] - a[k]) * t; return out; }
function sampleKeys(keys, t, out) {
  // keys: [[time, pose], ...] sorted
  if (t <= keys[0][0]) return mixPose(out, keys[0][1], keys[0][1], 0);
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, p0] = keys[i], [t1, p1] = keys[i + 1];
    if (t <= t1) return mixPose(out, p0, p1, smooth((t - t0) / (t1 - t0)));
  }
  const last = keys[keys.length - 1][1]; return mixPose(out, last, last, 0);
}

const IDLE_POSE = pose({ armRx: 0.24, armRy: 0.05, armRz: 0.2, elbowRx: -0.34, armLx: 0.08, armLz: -0.16, elbowLx: -0.24, torsoX: 0.03, headY: 0.04, swordX: 0.58, swordZ: -0.12, legLx: 0.05, legRx: -0.07, legLz: -0.05, legRz: 0.05 });
const RUN_POSE = pose({ armRx: 0.52, armRy: -0.08, armRz: 0.34, elbowRx: -0.26, armLx: -0.38, armLz: -0.24, elbowLx: -0.62, torsoX: 0.2, torsoY: 0.05, headX: -0.1, swordX: 0.92, swordZ: 0.18, legLx: 0, legRx: 0, legLz: -0.04, legRz: 0.04 });
const DASH_POSE = pose({ armRx: 0.98, armRy: -0.2, armRz: 0.44, elbowRx: -0.12, armLx: 0.92, armLz: -0.34, elbowLx: -0.16, torsoX: 0.34, headX: -0.22, leanX: 0.52, bobY: -0.16, swordX: 1.0, swordZ: 0.22, legLx: -0.85, legRx: 0.55, shinLx: 0.9, shinRx: 0.3 });
const CAST_FIRE = pose({ armLx: -1.5, armLy: 0.05, armLz: -0.08, elbowLx: -0.08, armRx: 0.52, armRy: 0.1, armRz: 0.48, elbowRx: -0.45, torsoY: 0.34, torsoX: 0.08, leanX: 0.1, swordX: 0.72, swordZ: 0.1, legLx: 0.32, legRx: -0.22, legLz: -0.06, legRz: 0.06, headY: -0.15 });
const CAST_BOLT = pose({ armLx: -2.72, armLy: 0.1, armLz: -0.22, elbowLx: -0.16, armRx: 0.42, armRy: 0.15, armRz: 0.55, elbowRx: -0.4, torsoY: 0.22, torsoX: -0.12, leanX: -0.04, bobY: 0.05, swordX: 0.8, swordZ: 0.16, legLx: -0.08, legRx: 0.12, legLz: -0.07, legRz: 0.07, headX: -0.22 });
const CAST_FROST = pose({ armRx: -1.52, armRy: 0.06, armRz: 0.12, elbowRx: -0.04, armLx: 0.52, armLz: -0.42, elbowLx: -0.55, torsoY: -0.36, torsoX: 0.1, leanX: 0.16, swordX: 0.0, swordZ: 0.0, legLx: 0.28, legRx: -0.24, legLz: -0.06, legRz: 0.06, headY: 0.12 });

const SWING_KEYS = [
  // combo 0: right-to-left sever
  [[0, pose({ torsoY: 0.86, torsoX: 0.02, armRx: -1.3, armRy: 0.52, armRz: 0.44, elbowRx: -0.48, swordX: 0.28, swordZ: 0.42, armLx: -0.92, armLz: -0.52, elbowLx: -0.72, leanX: 0.03, bobY: -0.025, legLx: 0.22, legRx: -0.2, legLz: -0.08, legRz: 0.08, headY: -0.3 })],
   [0.24, pose({ torsoY: -0.86, torsoX: 0.12, armRx: -1.42, armRy: -0.52, armRz: 0.12, elbowRx: -0.2, swordX: -0.14, swordZ: -0.34, armLx: 0.5, armLz: -0.34, elbowLx: -0.42, leanX: 0.17, bobY: 0.025, legLx: 0.42, legRx: -0.34, legLz: -0.08, legRz: 0.08, headY: 0.25 })],
   [1, pose({ torsoY: -1.04, torsoX: 0.08, armRx: -0.9, armRy: -0.9, armRz: 0.16, elbowRx: -0.3, swordX: 0.36, swordZ: -0.2, armLx: 0.26, armLz: -0.3, elbowLx: -0.32, leanX: 0.1, bobY: 0.0, legLx: 0.34, legRx: -0.28, legLz: -0.07, legRz: 0.07, headY: 0.2 })]],
  // combo 1: backhand return
  [[0, pose({ torsoY: -0.95, torsoX: 0.04, armRx: -1.22, armRy: -0.95, armRz: 0.2, elbowRx: -0.32, swordX: 0.22, swordZ: -0.46, armLx: 0.3, armLz: -0.4, elbowLx: -0.42, leanX: 0.05, bobY: -0.02, legLx: 0.2, legRx: -0.16, legLz: -0.08, legRz: 0.08, headY: 0.25 })],
   [0.25, pose({ torsoY: 0.86, torsoX: 0.13, armRx: -1.46, armRy: 0.5, armRz: 0.34, elbowRx: -0.2, swordX: -0.1, swordZ: 0.45, armLx: -0.72, armLz: -0.5, elbowLx: -0.6, leanX: 0.18, bobY: 0.03, legLx: 0.4, legRx: -0.34, legLz: -0.08, legRz: 0.08, headY: -0.25 })],
   [1, pose({ torsoY: 1.04, torsoX: 0.08, armRx: -0.94, armRy: 0.95, armRz: 0.3, elbowRx: -0.26, swordX: 0.26, swordZ: 0.3, armLx: -0.48, armLz: -0.4, elbowLx: -0.48, leanX: 0.1, bobY: 0.0, legLx: 0.32, legRx: -0.26, legLz: -0.07, legRz: 0.07, headY: -0.2 })]],
  // combo 2: overhead ember cleave
  [[0, pose({ torsoY: 1.08, torsoX: -0.1, armRx: -2.56, armRy: 0.14, armRz: 0.22, elbowRx: -0.5, swordX: 0.16, swordZ: 0.1, armLx: -1.62, armLz: -0.36, elbowLx: -0.5, leanX: -0.07, bobY: 0.075, legLx: 0.15, legRx: -0.18, legLz: -0.11, legRz: 0.11, headX: -0.12 })],
   [0.31, pose({ torsoY: -1.32, torsoX: 0.3, armRx: -0.9, armRy: -0.9, armRz: 0.15, elbowRx: -0.15, swordX: -0.85, swordZ: -0.35, armLx: 0.72, armLz: -0.5, elbowLx: -0.32, leanX: 0.24, bobY: -0.075, legLx: 0.55, legRx: -0.42, legLz: -0.13, legRz: 0.13, headY: 0.25 })],
   [1, pose({ torsoY: -1.62, torsoX: 0.18, armRx: -0.5, armRy: -1.15, armRz: 0.1, elbowRx: -0.3, swordX: -0.2, swordZ: -0.45, armLx: 0.45, armLz: -0.45, elbowLx: -0.3, leanX: 0.17, bobY: -0.02, legLx: 0.46, legRx: -0.36, legLz: -0.1, legRz: 0.1, headY: 0.2 })]],
];
const SWING_TIMING = [[0.16, 0.50], [0.17, 0.52], [0.34, 0.92]];
export const SWING_CONTACT = SWING_TIMING.map((t) => t[0]);
const TRAIL_WINDOW = [[0.10, 0.40], [0.11, 0.40], [0.25, 0.72]];

// Authored heavy swings for the GLB hero (key poses in seconds from swing start).
// Bone ops follow AUTH_SWING_AXES; every pose is relative to the rest/idle rig.
const AUTH_SWING_AXES = {
  spine: 'yx', chest: 'yx', 'upper_arm.R': 'xzy', 'forearm.R': 'x', 'hand.R': 'xz',
  'upper_arm.L': 'xzy', 'forearm.L': 'x', 'thigh.L': 'x', 'thigh.R': 'x', 'shin.L': 'x', 'shin.R': 'x', head: 'yx',
};
const AUTH_SWING_BONES = Object.keys(AUTH_SWING_AXES);
const SWING_AUTH = [
  // combo 0 — Sever (contact 0.16 s): coil high over the right shoulder and hang there,
  // then whip a diagonal cut down across the body with a deep drop and a long overshoot
  [
    { t: 0.000, ease: 'io', yaw: -0.08, pitch: 0.02, roll: -0.01, bob: -0.03, fwd: -0.01, b: { spine: [-0.06, 0], chest: [-0.16, 0.01], 'upper_arm.R': [0.5, -0.12, 0.1], 'forearm.R': [-0.28], 'hand.R': [-0.18, 0], 'upper_arm.L': [-0.34, -0.16, 0], 'forearm.L': [-0.3], 'thigh.L': [-0.14], 'shin.L': [0.13], 'thigh.R': [0.12], 'shin.R': [0.1], head: [0.1, 0] } },
    { t: 0.090, ease: 'out', yaw: -0.40, pitch: 0.0, roll: -0.07, bob: -0.12, fwd: -0.08, b: { spine: [-0.24, -0.02], chest: [-0.58, -0.06], 'upper_arm.R': [1.28, -0.34, 0.24], 'forearm.R': [-0.62], 'hand.R': [-0.5, 0.1], 'upper_arm.L': [-1.0, -0.42, 0.05], 'forearm.L': [-0.72], 'thigh.L': [-0.42], 'shin.L': [0.4], 'thigh.R': [0.36], 'shin.R': [0.3], head: [0.34, 0.04] } },
    { t: 0.128, ease: 'io', yaw: -0.44, pitch: -0.01, roll: -0.075, bob: -0.135, fwd: -0.1, b: { spine: [-0.26, -0.025], chest: [-0.62, -0.07], 'upper_arm.R': [1.34, -0.36, 0.26], 'forearm.R': [-0.64], 'hand.R': [-0.53, 0.1], 'upper_arm.L': [-1.04, -0.44, 0.05], 'forearm.L': [-0.74], 'thigh.L': [-0.44], 'shin.L': [0.42], 'thigh.R': [0.38], 'shin.R': [0.32], head: [0.36, 0.04] } },
    { t: 0.160, ease: 'out', yaw: 0.30, pitch: 0.10, roll: 0.06, bob: -0.17, fwd: 0.20, b: { spine: [0.28, 0.06], chest: [0.62, 0.04], 'upper_arm.R': [-1.32, 0.95, -0.12], 'forearm.R': [-0.1], 'hand.R': [-0.12, 0], 'upper_arm.L': [0.56, 0.34, 0.12], 'forearm.L': [-0.4], 'thigh.L': [-0.52], 'shin.L': [0.48], 'thigh.R': [0.44], 'shin.R': [0.36], head: [-0.46, -0.06] } },
    { t: 0.235, ease: 'io', yaw: 0.45, pitch: 0.13, roll: 0.05, bob: -0.2, fwd: 0.27, b: { spine: [0.34, 0.08], chest: [0.72, 0.06], 'upper_arm.R': [-1.46, 1.26, -0.22], 'forearm.R': [-0.28], 'hand.R': [-0.08, 0], 'upper_arm.L': [0.7, 0.38, 0.14], 'forearm.L': [-0.44], 'thigh.L': [-0.56], 'shin.L': [0.52], 'thigh.R': [0.48], 'shin.R': [0.4], head: [-0.54, -0.03] } },
    { t: 0.355, ease: 'io', yaw: 0.16, pitch: 0.05, roll: 0.02, bob: -0.06, fwd: 0.08, b: { spine: [0.1, 0.05], chest: [0.24, 0.02], 'upper_arm.R': [-0.58, 0.36, -0.06], 'forearm.R': [-0.16], 'hand.R': [-0.05, 0], 'upper_arm.L': [0.18, 0.1, 0], 'forearm.L': [-0.14], 'thigh.L': [-0.2], 'shin.L': [0.18], 'thigh.R': [0.12], 'shin.R': [0.1], head: [-0.06, 0] } },
    { t: 0.500, ease: 'io', yaw: 0, pitch: 0, roll: 0, bob: 0, fwd: 0, b: {} },
  ],
  // combo 1 — Rising backhand (contact 0.17 s): wind low across the left, then tear upward and open right
  [
    { t: 0.000, ease: 'io', yaw: 0.1, pitch: 0.05, roll: 0.01, bob: -0.04, fwd: -0.01, b: { spine: [0.07, 0.02], chest: [0.18, 0.04], 'upper_arm.R': [-0.25, 0.3, -0.08], 'forearm.R': [-0.2], 'hand.R': [0, 0.2], 'upper_arm.L': [0.1, -0.1, 0], 'forearm.L': [-0.2], 'thigh.L': [-0.14], 'shin.L': [0.14], 'thigh.R': [0.12], 'shin.R': [0.1], head: [-0.1, 0] } },
    { t: 0.095, ease: 'out', yaw: 0.38, pitch: 0.07, roll: 0.05, bob: -0.13, fwd: 0.02, b: { spine: [0.26, 0.07], chest: [0.62, 0.08], 'upper_arm.R': [-0.62, 0.88, -0.24], 'forearm.R': [-0.38], 'hand.R': [0, 0.55], 'upper_arm.L': [0.3, -0.34, 0], 'forearm.L': [-0.56], 'thigh.L': [-0.38], 'shin.L': [0.36], 'thigh.R': [0.32], 'shin.R': [0.3], head: [-0.32, 0] } },
    { t: 0.135, ease: 'io', yaw: 0.42, pitch: 0.06, roll: 0.055, bob: -0.145, fwd: 0.0, b: { spine: [0.28, 0.075], chest: [0.66, 0.08], 'upper_arm.R': [-0.66, 0.92, -0.26], 'forearm.R': [-0.4], 'hand.R': [0, 0.58], 'upper_arm.L': [0.32, -0.36, 0], 'forearm.L': [-0.58], 'thigh.L': [-0.4], 'shin.L': [0.38], 'thigh.R': [0.34], 'shin.R': [0.32], head: [-0.34, 0] } },
    { t: 0.170, ease: 'out', yaw: -0.28, pitch: 0.0, roll: -0.06, bob: -0.04, fwd: 0.18, b: { spine: [-0.24, -0.02], chest: [-0.52, -0.04], 'upper_arm.R': [-1.36, 0.22, 0.26], 'forearm.R': [-0.05], 'hand.R': [0.9, 0], 'upper_arm.L': [-0.38, -0.32, 0], 'forearm.L': [-0.46], 'thigh.L': [-0.44], 'shin.L': [0.2], 'thigh.R': [0.28], 'shin.R': [0.15], head: [0.46, 0] } },
    { t: 0.265, ease: 'io', yaw: -0.48, pitch: -0.08, roll: -0.07, bob: 0.05, fwd: 0.25, b: { spine: [-0.3, 0], chest: [-0.66, -0.1], 'upper_arm.R': [-1.62, -0.18, 0.42], 'forearm.R': [-0.22], 'hand.R': [1.05, 0], 'upper_arm.L': [-0.58, -0.3, 0], 'forearm.L': [-0.52], 'thigh.L': [-0.36], 'shin.L': [0.1], 'thigh.R': [0.32], 'shin.R': [0.22], head: [0.54, 0] } },
    { t: 0.395, ease: 'io', yaw: -0.16, pitch: -0.02, roll: -0.02, bob: -0.02, fwd: 0.07, b: { spine: [-0.09, 0], chest: [-0.22, -0.02], 'upper_arm.R': [-0.62, 0, 0.1], 'forearm.R': [-0.1], 'hand.R': [0.34, 0], 'upper_arm.L': [-0.13, -0.1, 0], 'forearm.L': [-0.16], 'thigh.L': [-0.15], 'shin.L': [0.11], 'thigh.R': [0.11], 'shin.R': [0.07], head: [0.06, 0] } },
    { t: 0.520, ease: 'io', yaw: 0, pitch: 0, roll: 0, bob: 0, fwd: 0, b: {} },
  ],
  // combo 2 — Ruinous cleave (contact 0.34 s): a long overhead arch that hangs at the top,
  // then a full-body slam with a held ground crouch before the slow heavy rise
  [
    { t: 0.000, ease: 'io', yaw: -0.04, pitch: -0.03, roll: 0, bob: 0.01, fwd: -0.02, b: { spine: [0, -0.04], chest: [-0.05, -0.07], 'upper_arm.R': [0.72, -0.1, 0.05], 'forearm.R': [-0.3], 'hand.R': [-0.12, 0], 'upper_arm.L': [0.55, -0.25, 0], 'forearm.L': [-0.35], 'thigh.L': [-0.12], 'shin.L': [0.1], 'thigh.R': [0.14], 'shin.R': [0.12] } },
    { t: 0.215, ease: 'out', yaw: -0.14, pitch: -0.12, roll: 0, bob: 0.07, fwd: -0.1, b: { spine: [0, -0.18], chest: [-0.18, -0.32], 'upper_arm.R': [2.02, -0.28, 0.12], 'forearm.R': [-0.55], 'hand.R': [-0.36, 0], 'upper_arm.L': [1.7, -0.46, -0.12], 'forearm.L': [-0.68], 'thigh.L': [-0.3], 'shin.L': [0.24], 'thigh.R': [0.36], 'shin.R': [0.3], head: [0, -0.08] } },
    { t: 0.285, ease: 'io', yaw: -0.16, pitch: -0.15, roll: 0, bob: 0.09, fwd: -0.12, b: { spine: [0, -0.2], chest: [-0.2, -0.36], 'upper_arm.R': [2.1, -0.3, 0.13], 'forearm.R': [-0.58], 'hand.R': [-0.4, 0], 'upper_arm.L': [1.76, -0.48, -0.13], 'forearm.L': [-0.7], 'thigh.L': [-0.32], 'shin.L': [0.26], 'thigh.R': [0.4], 'shin.R': [0.33], head: [0, -0.1] } },
    { t: 0.340, ease: 'out', yaw: 0.03, pitch: 0.16, roll: 0, bob: -0.22, fwd: 0.28, b: { spine: [0, 0.11], chest: [0.14, 0.12], 'upper_arm.R': [-1.22, 0.66, -0.16], 'forearm.R': [-0.06], 'hand.R': [-0.22, 0], 'upper_arm.L': [-1.1, 0.52, 0.22], 'forearm.L': [-0.56], 'thigh.L': [-0.72], 'shin.L': [0.68], 'thigh.R': [0.54], 'shin.R': [0.46], head: [0, -0.34] } },
    { t: 0.435, ease: 'io', yaw: 0.04, pitch: 0.19, roll: 0, bob: -0.26, fwd: 0.33, b: { spine: [0, 0.13], chest: [0.16, 0.14], 'upper_arm.R': [-1.36, 0.82, -0.2], 'forearm.R': [-0.16], 'hand.R': [-0.28, 0], 'upper_arm.L': [-1.2, 0.58, 0.26], 'forearm.L': [-0.6], 'thigh.L': [-0.76], 'shin.L': [0.72], 'thigh.R': [0.58], 'shin.R': [0.5], head: [0, -0.38] } },
    { t: 0.660, ease: 'io', yaw: 0.03, pitch: 0.11, roll: 0, bob: -0.15, fwd: 0.18, b: { spine: [0, 0.07], chest: [0.08, 0.08], 'upper_arm.R': [-0.9, 0.44, -0.1], 'forearm.R': [-0.22], 'hand.R': [-0.14, 0], 'upper_arm.L': [-0.7, 0.28, 0.14], 'forearm.L': [-0.4], 'thigh.L': [-0.46], 'shin.L': [0.42], 'thigh.R': [0.34], 'shin.R': [0.28], head: [0, -0.16] } },
    { t: 0.800, ease: 'io', yaw: 0.01, pitch: 0.035, roll: 0, bob: -0.04, fwd: 0.05, b: { spine: [0, 0.02], chest: [0.02, 0.03], 'upper_arm.R': [-0.3, 0.12, -0.03], 'forearm.R': [-0.12], 'hand.R': [-0.04, 0], 'upper_arm.L': [-0.2, 0.06, 0.04], 'forearm.L': [-0.18], 'thigh.L': [-0.14], 'shin.L': [0.12], 'thigh.R': [0.08], 'shin.R': [0.06], head: [0, 0] } },
    { t: 0.920, ease: 'io', yaw: 0, pitch: 0, roll: 0, bob: 0, fwd: 0, b: {} },
  ],
];
const _authSwing = { yaw: 0, pitch: 0, roll: 0, bob: 0, fwd: 0, b: {} };
const _swingSampleP = { act: 1, actT: 0, combo: 0 };
for (const bone of AUTH_SWING_BONES) _authSwing.b[bone] = new Array(AUTH_SWING_AXES[bone].length).fill(0);
function sampleAuthSwing(track, t) {
  const out = _authSwing, n = track.length;
  let a = track[0], b = track[n - 1], k = 0;
  if (t >= b.t) { a = b; }
  else if (t > a.t) {
    for (let i = 0; i < n - 1; i++) {
      if (t <= track[i + 1].t) {
        a = track[i]; b = track[i + 1]; k = (t - a.t) / (b.t - a.t);
        const e = b.ease || 'io';
        k = e === 'in' ? k * k : e === 'out' ? 1 - (1 - k) * (1 - k) : k * k * (3 - 2 * k);
        break;
      }
    }
  }
  out.yaw = lerp(a.yaw, b.yaw, k); out.pitch = lerp(a.pitch, b.pitch, k); out.roll = lerp(a.roll, b.roll, k);
  out.bob = lerp(a.bob, b.bob, k); out.fwd = lerp(a.fwd, b.fwd, k);
  for (let bi = 0; bi < AUTH_SWING_BONES.length; bi++) {
    const bone = AUTH_SWING_BONES[bi], av = a.b[bone], bv = b.b[bone], ov = out.b[bone];
    for (let i = 0; i < ov.length; i++) ov[i] = lerp(av ? (av[i] || 0) : 0, bv ? (bv[i] || 0) : 0, k);
  }
  return out;
}

// ---------------------------------------------------------------- blade body builder
function buildBladeBody(M, override = null) {
  const pick = (m) => override || m;
  const root = new THREE.Group();
  const model = new THREE.Group(); root.add(model);
  const legL = group(model, -0.19, 0.94, 0);
  const legR = group(model, 0.19, 0.94, 0);
  for (const [leg, side] of [[legL, -1], [legR, 1]]) {
    add(leg, new THREE.CylinderGeometry(0.115, 0.14, 0.5, 6), pick(M.armorDark), 0, -0.25, 0);
    add(leg, new THREE.SphereGeometry(0.125, 6, 5), pick(M.gold), 0, -0.5, 0.01, 0, 0, 0, 1, 0.9, 1).castShadow = false;
    const shin = group(leg, 0, -0.5, 0);
    add(shin, new THREE.CylinderGeometry(0.095, 0.115, 0.44, 6), pick(M.armor), 0, -0.22, 0);
    add(shin, new THREE.BoxGeometry(0.15, 0.28, 0.06), pick(M.armorDark), 0, -0.2, 0.1, 0.08, 0, 0);
    add(shin, new THREE.BoxGeometry(0.22, 0.16, 0.4), pick(M.leather), 0, -0.44, 0.08);
    add(shin, new THREE.BoxGeometry(0.24, 0.055, 0.42), pick(M.gold), 0, -0.37, 0.09).castShadow = false;
    add(shin, new THREE.BoxGeometry(0.045, 0.3, 0.045), pick(M.gold), 0, -0.2, 0.14, 0.08, 0, 0).castShadow = false;
    add(shin, new THREE.ConeGeometry(0.085, 0.22, 4), pick(M.gold), 0, -0.44, 0.33, Math.PI / 2, Math.PI / 4, 0, 1, 1, 0.8);
    add(leg, new THREE.BoxGeometry(0.2, 0.24, 0.08), pick(M.armor), 0, -0.16, 0.115, 0.06, 0, 0);
    add(leg, new THREE.BoxGeometry(0.19, 0.08, 0.08), pick(M.armor), 0, -0.25, 0.12, -0.18, 0, 0);
    leg.userData.shin = shin;
  }
  const torso = group(model, 0, 0.98, 0);
  add(torso, new THREE.BoxGeometry(0.46, 0.2, 0.3), pick(M.armorDark), 0, 0.04, 0);
  add(torso, new THREE.BoxGeometry(0.52, 0.09, 0.34), pick(M.gold), 0, 0.13, 0).castShadow = false;
  // tassets and front tabard (woven rune cloth)
  add(torso, new THREE.BoxGeometry(0.24, 0.56, 0.06), pick(M.tabard), 0, -0.27, 0.19, 0.06, 0, 0);
  add(torso, new THREE.BoxGeometry(0.26, 0.05, 0.07), pick(M.gold), 0, -0.48, 0.205, 0.06, 0, 0).castShadow = false;
  add(torso, new THREE.BoxGeometry(0.16, 0.4, 0.05), pick(M.tabard), 0, -0.2, -0.19, -0.08, 0, 0);
  add(torso, new THREE.BoxGeometry(0.14, 0.34, 0.055), pick(M.tabard), -0.26, -0.3, 0.12, 0.1, 0.25, 0.08);
  add(torso, new THREE.BoxGeometry(0.14, 0.34, 0.055), pick(M.tabard), 0.26, -0.3, 0.12, 0.1, -0.25, -0.08);
  for (const s2 of [-1, 1]) {
    add(torso, new THREE.BoxGeometry(0.16, 0.32, 0.3), pick(M.armor), s2 * 0.32, -0.14, 0, 0, 0, s2 * 0.16);
    add(torso, new THREE.BoxGeometry(0.18, 0.055, 0.32), pick(M.gold), s2 * 0.345, -0.25, 0, 0, 0, s2 * 0.16).castShadow = false;
  }
  // layered mantle across the shoulders + crimson cowl wrap + clasp
  add(torso, new THREE.BoxGeometry(0.92, 0.12, 0.38), pick(M.clothDark), 0, 0.86, -0.1, -0.14, 0, 0);
  add(torso, new THREE.BoxGeometry(0.72, 0.085, 0.34), pick(M.cloth), 0, 0.9, -0.2, -0.2, 0, 0);
  add(torso, new THREE.TorusGeometry(0.265, 0.085, 6, 16), pick(M.cloth), 0, 0.8, 0.02, Math.PI / 2, 0, 0, 1.08, 0.95, 1.0);
  add(torso, new THREE.TorusGeometry(0.235, 0.06, 5, 14), pick(M.clothDark), 0, 0.845, 0.05, Math.PI / 2 - 0.12, 0, 0, 1.0, 0.9, 1.0);
  add(torso, new THREE.BoxGeometry(0.1, 0.32, 0.055), pick(M.cloth), -0.13, 0.6, 0.275, 0.16, 0, 0.2);
  add(torso, new THREE.BoxGeometry(0.08, 0.24, 0.05), pick(M.clothDark), 0.12, 0.63, 0.28, 0.18, 0, -0.18);
  add(torso, new THREE.OctahedronGeometry(0.05, 0), pick(M.gold), 0, 0.8, 0.28, 0, 0, 0, 1.1, 1.5, 0.7).castShadow = false;
  // ember charms hanging from the belt
  for (const sx of [-0.33, 0.33]) {
    add(torso, new THREE.CylinderGeometry(0.012, 0.012, 0.22, 4), pick(M.leather), sx, -0.06, 0.19, 0.1, 0, 0).castShadow = false;
    add(torso, new THREE.OctahedronGeometry(0.038, 0), pick(M.core), sx, -0.2, 0.2, 0, 0, 0, 0.9, 1.4, 0.8, false);
  }
  add(torso, new THREE.BoxGeometry(0.16, 0.36, 0.3), pick(M.armorDark), -0.3, -0.15, 0, 0, 0, -0.14);
  add(torso, new THREE.BoxGeometry(0.16, 0.36, 0.3), pick(M.armorDark), 0.3, -0.15, 0, 0, 0, 0.14);
  // cuirass: faceted barrel + breastplate + rune core
  const cuir = add(torso, new THREE.CylinderGeometry(0.33, 0.235, 0.62, 6), pick(M.armor), 0, 0.43, 0, 0, Math.PI / 6, 0, 1, 1, 0.72);
  add(torso, new THREE.BoxGeometry(0.44, 0.3, 0.14), pick(M.armor), 0, 0.5, 0.23, -0.08, 0, 0);
  add(torso, new THREE.BoxGeometry(0.34, 0.045, 0.16), pick(M.gold), 0, 0.65, 0.25).castShadow = false;
  // circular ember medallion on the breastplate
  add(torso, new THREE.TorusGeometry(0.108, 0.026, 6, 20), pick(M.gold), 0, 0.53, 0.32, 0, 0, 0, 1, 1, 1).castShadow = false;
  add(torso, new THREE.CylinderGeometry(0.098, 0.098, 0.03, 18), pick(M.armorDark), 0, 0.53, 0.307, Math.PI / 2, 0, 0).castShadow = false;
  const core = add(torso, new THREE.OctahedronGeometry(0.062, 0), pick(M.core), 0, 0.53, 0.345, 0, 0, 0, 1, 1.45, 0.62);
  core.castShadow = false;
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; add(torso, new THREE.ConeGeometry(0.018, 0.07, 4), pick(M.gold), Math.cos(a) * 0.145, 0.53 + Math.sin(a) * 0.145, 0.32, 0, 0, a - Math.PI / 2, 1, 1, 0.5).castShadow = false; }
  add(torso, new THREE.BoxGeometry(0.44, 0.035, 0.05), pick(M.gold), 0, 0.3, 0.245).castShadow = false;
  add(torso, new THREE.CylinderGeometry(0.24, 0.34, 0.18, 6), pick(M.gold), 0, 0.79, 0, 0, Math.PI / 6, 0, 1, 1, 0.85);
  // pauldrons: layered plates, gold trim, twin swept horns
  for (const s of [-1, 1]) {
    add(torso, new THREE.SphereGeometry(0.265, 7, 5), pick(M.armor), s * 0.47, 0.71, 0, 0, 0, 0, 1.06, 0.82, 1.04);
    add(torso, new THREE.BoxGeometry(0.36, 0.1, 0.42), pick(M.armorDark), s * 0.55, 0.8, 0, 0, 0, s * -0.3);
    add(torso, new THREE.BoxGeometry(0.38, 0.05, 0.44), pick(M.gold), s * 0.585, 0.835, 0, 0, 0, s * -0.3).castShadow = false;
    add(torso, new THREE.ConeGeometry(0.1, 0.4, 5), pick(M.gold), s * 0.66, 0.97, 0, 0, 0, s * -0.55).castShadow = true;
    add(torso, new THREE.ConeGeometry(0.07, 0.3, 5), pick(M.gold), s * 0.78, 0.86, 0.06, 0, 0, s * -1.0).castShadow = true;
    add(torso, new THREE.TorusGeometry(0.2, 0.032, 5, 14), pick(M.gold), s * 0.47, 0.645, 0, Math.PI / 2, 0, 0).castShadow = false;
  }
  // head: hooded cowl, shadowed face, ember eyes
  const head = group(torso, 0, 1.0, 0.02);
  add(head, new THREE.CylinderGeometry(0.2, 0.3, 0.24, 6), pick(M.clothDark), 0, -0.04, -0.02, 0.08, 0, 0);
  add(head, new THREE.SphereGeometry(0.225, 7, 6), pick(M.cloth), 0, 0.14, -0.03, 0, 0, 0, 0.96, 1.08, 1.02);
  add(head, new THREE.ConeGeometry(0.15, 0.38, 6), pick(M.cloth), 0, 0.25, -0.16, -1.0, 0, 0);
  add(head, new THREE.BoxGeometry(0.34, 0.07, 0.22), pick(M.gold), 0, 0.27, 0.02, 0.2, 0, 0).castShadow = false;
  add(head, new THREE.OctahedronGeometry(0.04, 0), pick(M.core), 0, 0.3, 0.13, 0, 0, 0, 0.8, 1.3, 0.6, false);
  add(head, new THREE.SphereGeometry(0.16, 7, 5), pick(M.void), 0, 0.1, 0.1, 0, 0, 0, 0.86, 1.05, 0.7);
  if (!override) {
    add(head, new THREE.OctahedronGeometry(0.036, 0), M.eye, -0.065, 0.11, 0.21, 0, 0, 0, 1.5, 0.75, 0.6, false);
    add(head, new THREE.OctahedronGeometry(0.036, 0), M.eye, 0.065, 0.11, 0.21, 0, 0, 0, 1.5, 0.75, 0.6, false);
  }
  // arms
  const armL = group(torso, -0.48, 0.68, 0);
  add(armL, new THREE.CylinderGeometry(0.105, 0.115, 0.4, 6), pick(M.armorDark), 0, -0.2, 0);
  add(armL, new THREE.BoxGeometry(0.16, 0.22, 0.12), pick(M.armor), -0.075, -0.18, 0);
  const elbowL = group(armL, 0, -0.4, 0);
  add(elbowL, new THREE.CylinderGeometry(0.09, 0.105, 0.36, 6), pick(M.armor), 0, -0.18, 0);
  add(elbowL, new THREE.CylinderGeometry(0.108, 0.12, 0.15, 6), pick(M.gold), 0, -0.26, 0);
  add(elbowL, new THREE.BoxGeometry(0.15, 0.22, 0.055), pick(M.armor), 0, -0.17, 0.09, 0.06, 0, 0);
  add(elbowL, new THREE.SphereGeometry(0.105, 6, 5), pick(M.leather), 0, -0.4, 0.02);
  add(elbowL, new THREE.ConeGeometry(0.055, 0.22, 4), pick(M.gold), 0, -0.04, -0.11, -1.15, 0, 0);
  const armR = group(torso, 0.48, 0.68, 0);
  add(armR, new THREE.CylinderGeometry(0.105, 0.115, 0.4, 6), pick(M.armorDark), 0, -0.2, 0);
  add(armR, new THREE.BoxGeometry(0.16, 0.22, 0.12), pick(M.armor), 0.075, -0.18, 0);
  const elbowR = group(armR, 0, -0.4, 0);
  add(elbowR, new THREE.CylinderGeometry(0.09, 0.105, 0.36, 6), pick(M.armor), 0, -0.18, 0);
  add(elbowR, new THREE.CylinderGeometry(0.108, 0.12, 0.15, 6), pick(M.gold), 0, -0.26, 0);
  add(elbowR, new THREE.BoxGeometry(0.15, 0.22, 0.055), pick(M.armor), 0, -0.17, 0.09, 0.06, 0, 0);
  add(elbowR, new THREE.SphereGeometry(0.11, 6, 5), pick(M.leather), 0, -0.4, 0.02);
  add(elbowR, new THREE.ConeGeometry(0.055, 0.22, 4), pick(M.gold), 0, -0.04, -0.11, -1.15, 0, 0);
  const swordPivot = group(elbowR, 0, -0.43, 0.04);
  // sword points along +Z; the pommel sits behind the grip
  const bladeMat = pick(M.blade);
  add(swordPivot, new THREE.CylinderGeometry(0.042, 0.048, 0.4, 6), pick(M.leather), 0, 0, -0.14, Math.PI / 2, 0, 0);
  add(swordPivot, new THREE.TorusGeometry(0.052, 0.018, 5, 12), pick(M.gold), 0, 0, -0.3, 0, 0, 0);
  add(swordPivot, new THREE.OctahedronGeometry(0.085, 0), pick(M.gold), 0, 0, -0.4, 0, 0, 0, 0.9, 0.9, 1.25);
  add(swordPivot, new THREE.BoxGeometry(0.16, 0.11, 0.1), pick(M.gold), 0, 0, 0.075, 0, 0, 0);
  // curved quillons sweeping toward the blade
  for (const s2 of [-1, 1]) {
    add(swordPivot, new THREE.TorusGeometry(0.17, 0.034, 5, 10, Math.PI * 0.62), pick(M.gold), s2 * 0.2, 0, 0.075, 0, 0, s2 > 0 ? -0.2 : Math.PI - 0.75, 1, 1, 1);
    add(swordPivot, new THREE.ConeGeometry(0.05, 0.18, 4), pick(M.gold), s2 * 0.37, 0.04, 0.075, 0, 0, s2 * -0.25);
  }
  // guard ember gem
  add(swordPivot, new THREE.OctahedronGeometry(0.08, 0), pick(M.gold), 0, 0, 0.12, 0, 0, 0, 0.85, 1.25, 0.6);
  const guardGem = add(swordPivot, new THREE.OctahedronGeometry(0.05, 0), pick(M.bladeCore), 0, 0, 0.17, 0, 0, 0, 0.85, 1.5, 0.6, false);
  guardGem.castShadow = false;
  const blade = add(swordPivot, new THREE.CylinderGeometry(0.018, 0.1, 2.02, 4), bladeMat, 0, 0, 1.24, Math.PI / 2, Math.PI / 4, 0, 1, 1, 0.52);
  blade.castShadow = true;
  add(swordPivot, new THREE.CylinderGeometry(0.008, 0.052, 1.88, 4), pick(M.bladeCore), 0, 0, 1.24, Math.PI / 2, Math.PI / 4, 0, 1, 1, 0.62).castShadow = false;
  // etched ember runes along the fuller
  for (const rz of [0.7, 1.04, 1.38, 1.72, 2.02]) add(swordPivot, new THREE.OctahedronGeometry(0.032, 0), pick(M.bladeCore), 0, 0.056, rz, 0, 0, 0, 0.7, 0.5, 1.8, false);
  const swordBase = new THREE.Object3D(); swordBase.position.set(0, 0, 0.55); swordPivot.add(swordBase);
  const swordTip = new THREE.Object3D(); swordTip.position.set(0, 0, 2.2); swordPivot.add(swordTip);
  const anchorL = new THREE.Object3D(); anchorL.position.set(-0.27, 0.7, -0.17); torso.add(anchorL);
  const anchorR = new THREE.Object3D(); anchorR.position.set(0.27, 0.7, -0.17); torso.add(anchorR);
  const anchorC = new THREE.Object3D(); anchorC.position.set(0, 0.7, -0.21); torso.add(anchorC);
  return { root, model, torso, head, armL, elbowL, armR, elbowR, legL, legR, swordPivot, swordBase, swordTip, anchors: [anchorL, anchorC, anchorR], core };
}

function makeBladeMaterials() {
  const tab = tabardTexture();
  const steel = plateTexture('steel');
  return {
    tabard: new THREE.MeshStandardMaterial({ map: tab, emissiveMap: tab, emissive: 0xffffff, emissiveIntensity: 0.18, roughness: 0.86, metalness: 0.06 }),
    armor: new THREE.MeshStandardMaterial({ map: steel, color: 0xe9edff, metalness: 0.72, roughness: 0.4 }),
    armorDark: std(0x161a26, { metalness: 0.62, roughness: 0.44 }),
    cloth: std(0x9a1e2b, { metalness: 0.05, roughness: 0.88, emissive: 0x2a070a, emissiveIntensity: 0.55 }),
    clothDark: std(0x5a111c, { metalness: 0.05, roughness: 0.94 }),
    leather: std(0x2f1b15, { metalness: 0.1, roughness: 0.82 }),
    gold: std(0xdfa94e, { metalness: 0.9, roughness: 0.28, emissive: 0x4a2708, emissiveIntensity: 0.7 }),
    core: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 0.46, 0.12), toneMapped: false }),
    eye: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 1.15, 0.38), toneMapped: false }),
    void: std(0x050408, { metalness: 0.1, roughness: 1 }),
    blade: std(0xb8c3d9, { metalness: 0.88, roughness: 0.22, emissive: 0xff6a22, emissiveIntensity: 0.55 }),
    bladeCore: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.95, 0.32), toneMapped: false }),
  };
}

// ---------------------------------------------------------------- sword trail
class SwordTrail {
  constructor(scene) {
    this.max = 160;
    this.samples = [];
    this.verts = new Float32Array(this.max * 6 * 3);
    this.uvs = new Float32Array(this.max * 6 * 2);
    for (let i = 0; i < this.max; i++) for (let k = 0; k < 6; k++) this.uvs[(i * 6 + k) * 2] = (k === 1 || k === 2 || k === 4) ? 1 : 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.verts, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(this.uvs, 2).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uColorA: { value: new THREE.Color(1.0, 0.5, 0.16) }, uColorB: { value: new THREE.Color(1.0, 0.9, 0.62) }, uStrength: { value: 1.0 }, uTime: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `precision highp float; varying vec2 vUv; uniform vec3 uColorA, uColorB; uniform float uStrength, uTime;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
void main(){
  float age = vUv.y; float across = vUv.x;
  float edge = smoothstep(0.0, 0.55, across) * (1.0 - smoothstep(0.84, 1.0, across) * 0.8);
  float fade = pow(1.0 - age, 1.7);
  float streaks = 0.72 + 0.28 * smoothstep(0.35, 0.8, sin((across * 11.0 + h(vec2(floor(age * 14.0), 2.0)) * 4.0 + uTime * 3.0)) * 0.5 + 0.5);
  vec3 col = mix(uColorA, uColorB, smoothstep(0.42, 0.98, across) * (1.0 - age * 0.75));
  float a = edge * fade * streaks * uStrength;
  if (a < 0.005) discard;
  gl_FragColor = vec4(col * a * 1.25, a);
}`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    });
    this.mesh = new THREE.Mesh(geo, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 8; this.mesh.visible = false; scene.add(this.mesh);
    this.geo = geo;
  }
  clear() { this.samples.length = 0; this.mesh.visible = false; }
  push(base, tip, combo) { this.samples.push({ base: base.clone(), tip: tip.clone(), age: 0, combo }); if (this.samples.length > this.max) this.samples.shift(); }
  update(dt, combo, aspect = 0) {
    for (const s of this.samples) s.age += dt;
    const lifeOf = (c) => c === 2 ? 0.36 : 0.24;
    while (this.samples.length && this.samples[0].age > lifeOf(this.samples[0].combo)) this.samples.shift();
    const n = this.samples.length;
    if (n < 2) { this.geo.setDrawRange(0, 0); this.mesh.visible = false; return; }
    // newest first
    const arr = this.samples;
    let q = 0;
    for (let i = 0; i < n - 1; i++) {
      const a = arr[i], b = arr[i + 1];
      const t0 = clamp(a.age / lifeOf(a.combo), 0, 1), t1 = clamp(b.age / lifeOf(b.combo), 0, 1);
      const v = [a.base.x, a.base.y, a.base.z, a.tip.x, a.tip.y, a.tip.z, b.tip.x, b.tip.y, b.tip.z, a.base.x, a.base.y, a.base.z, b.tip.x, b.tip.y, b.tip.z, b.base.x, b.base.y, b.base.z];
      for (let k = 0; k < 18; k++) this.verts[q * 18 + k] = v[k];
      // true age along the ribbon (continuous fade instead of one feather per segment)
      for (let k = 0; k < 6; k++) this.uvs[(q * 6 + k) * 2 + 1] = k === 2 || k === 4 || k === 5 ? t1 : t0;
      q++;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.uv.needsUpdate = true;
    this.geo.setDrawRange(0, q * 6);
    this.mesh.visible = true;
    const pal = aspect === 1 ? [0.32, 0.74, 1.0, 0.86, 0.98, 1.0] : aspect === 2 ? [0.46, 0.52, 1.15, 0.88, 0.92, 1.05] : [1.0, 0.5, 0.18, 1.0, 0.92, 0.7];
    const gain = combo === 2 ? 1.3 : combo === 1 ? 1.08 : 1.0;
    this.mat.uniforms.uColorA.value.setRGB(pal[0] * gain, pal[1] * gain, pal[2] * gain);
    this.mat.uniforms.uColorB.value.setRGB(Math.min(1.35, pal[3] * gain), Math.min(1.35, pal[4] * gain), Math.min(1.35, pal[5] * gain));
    this.mat.uniforms.uStrength.value = combo === 2 ? 1.35 : combo === 1 ? 1.02 : 0.92;
  }
}

// ---------------------------------------------------------------- cape cloth
class Cape {
  constructor(scene) {
    this.COLS = 3; this.ROWS = 7; this.SEG = 0.265;
    this.pos = []; this.prev = [];
    for (let c = 0; c < this.COLS; c++) { this.pos.push(Array.from({ length: this.ROWS }, () => new THREE.Vector3())); this.prev.push(Array.from({ length: this.ROWS }, () => new THREE.Vector3())); }
    this.verts = new Float32Array(this.COLS * this.ROWS * 3);
    const cols = new Float32Array(this.COLS * this.ROWS * 3);
    for (let r = 0; r < this.ROWS; r++) for (let c = 0; c < this.COLS; c++) {
      const i = (r * this.COLS + c) * 3; const k = r / (this.ROWS - 1);
      const edge = c === 1 ? 1.0 : 0.8;
      cols[i] = lerp(0.64, 0.26, k) * edge + (r === 0 ? 0.12 : 0); cols[i + 1] = lerp(0.075, 0.028, k) * edge; cols[i + 2] = lerp(0.11, 0.055, k) * edge;
    }
    const idx = [];
    for (let r = 0; r < this.ROWS - 1; r++) for (let c = 0; c < this.COLS - 1; c++) {
      const a = r * this.COLS + c, b = a + 1, d = a + this.COLS, e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.verts, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geo.setIndex(idx);
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.05, side: THREE.DoubleSide, emissive: 0x4a0c14, emissiveIntensity: 0.9 });
    this.mesh = new THREE.Mesh(geo, this.mat); this.mesh.frustumCulled = false; this.mesh.castShadow = false; scene.add(this.mesh);
    this.geo = geo; this.init = false;
    this._t = { a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), right: new THREE.Vector3(), back: new THREE.Vector3(), up: new THREE.Vector3(), ref: new THREE.Vector3(), tmp: new THREE.Vector3(), v: new THREE.Vector3() };
    this.vel = new THREE.Vector3();
  }
  reset() { this.init = false; }
  update(dt, time, rig, velocity, mode) {
    dt = Math.min(dt, 1 / 30);
    const t = this._t;
    rig.root.updateMatrixWorld(true);
    rig.anchors[0].getWorldPosition(t.a); rig.anchors[1].getWorldPosition(t.b); rig.anchors[2].getWorldPosition(t.c);
    const anchors = [t.a, t.b, t.c];
    // local right / back from the model yaw
    const yaw = rig.root.rotation.y;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    t.right.set(fz, 0, -fx); t.back.set(-fx, 0, -fz); t.up.set(0, 1, 0);
    void velocity;
    if (!this.init) {
      for (let c = 0; c < 3; c++) for (let r = 0; r < this.ROWS; r++) {
        const p = this.pos[c][r]; p.copy(anchors[c]).addScaledVector(t.back, r * 0.09).addScaledVector(t.up, -r * 0.22).addScaledVector(t.right, (c - 1) * r * 0.035);
        this.prev[c][r].copy(p);
      }
      this.init = true;
    }
    const wind = 0.7 + 0.3 * Math.sin(time * 0.9 + Math.cos(time * 0.7) * 1.3);
    const menu = mode === 'menu';
    for (let c = 0; c < 3; c++) {
      this.pos[c][0].copy(anchors[c]); this.prev[c][0].copy(anchors[c]);
      for (let r = 1; r < this.ROWS; r++) {
        const p = this.pos[c][r], pr = this.prev[c][r];
        const vx = (p.x - pr.x) * 0.94, vy = (p.y - pr.y) * 0.94, vz = (p.z - pr.z) * 0.94;
        pr.copy(p);
        const wave = Math.sin(time * 2.3 + r * 0.8 + c * 1.1 + (menu ? 0.7 : 0));
        const gx = (0.5 * wind + 0.42 * wave) * (menu ? 0.55 : 1.0);
        const gz = (0.26 * wind + 0.24 * Math.cos(time * 1.7 + r * 0.6 + c)) * (menu ? 0.5 : 1.0);
        // spring toward the rest frame
        const spread = (c - 1) * (0.24 + r * 0.035);
        t.ref.copy(anchors[c]).addScaledVector(t.back, 0.05 + r * 0.075 + r * r * 0.007).addScaledVector(t.up, -r * this.SEG).addScaledVector(t.right, spread);
        p.x += vx + (gx + (t.ref.x - p.x) * 2.6) * dt * dt * 5.2;
        p.y += vy + (-5.2 + (t.ref.y - p.y) * 3.2) * dt * dt * 5.2;
        p.z += vz + (gz + (t.ref.z - p.z) * 2.6) * dt * dt * 5.2;
        // length constraint
        t.tmp.copy(p).sub(this.pos[c][r - 1]);
        const len = t.tmp.length() || 0.0001;
        const k = this.SEG / len;
        p.copy(this.pos[c][r - 1]).addScaledVector(t.tmp, k);
        // do not let cloth fall below the shins
        if (p.y < 0.08) p.y = 0.08;
      }
    }
    let q = 0;
    for (let r = 0; r < this.ROWS; r++) for (let c = 0; c < this.COLS; c++) {
      const p = this.pos[c][r]; this.verts[q++] = p.x; this.verts[q++] = p.y; this.verts[q++] = p.z;
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.computeVertexNormals(); this.geo.computeBoundingSphere();
  }
}

// ---------------------------------------------------------------- player rig
export class PlayerRig {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer || null;
    this.authored = null;
    this._trailBase = new THREE.Vector3(); this._trailTip = new THREE.Vector3();
    this.M = makeBladeMaterials();
    this.body = buildBladeBody(this.M);
    this.body.root.scale.setScalar(1.3);
    scene.add(this.body.root);
    this.trail = new SwordTrail(scene);
    this.cape = new Cape(scene);
    this.aspect = -1; this.accent = { core: [1.7, 0.46, 0.12], eye: [2.8, 1.15, 0.38] };
    this.setAspect(0);
    this.pose = pose(); this.tmpPose = pose(); this.targetPose = pose(); this.fromPose = pose();
    this.yaw = yawOf(0.6, -0.8); this.body.root.rotation.y = this.yaw;
    this.runPhase = 0; this.speed = 0; this.lastX = 0; this.lastZ = 0; this.moving = 0;
    this.castFollow = 0; this.castKind = 0; this.attackSmear = 0;
    this._prevAct = 0; this._prevActT = 0;
    this.guard = 1; this.turnVel = 0; this.movingPeak = 0; this.moveYaw = null;
    this.dashGhostT = 0;
    // ghosts
    this.ghosts = [];
    const ghostGeoCache = {};
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.8, 1.15), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const gb = buildBladeBody(makeBladeMaterials(), mat);
      gb.root.scale.setScalar(1.3); gb.root.visible = false; scene.add(gb.root);
      this.ghosts.push({ body: gb, mat, life: 0, max: 0.28 });
    }
  }
  // ---------------------------------------------------------------- authored GLB hero
  _buildHeroEnv(renderer) {
    const c = document.createElement('canvas'); c.width = 64; c.height = 32;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 32);
    g.addColorStop(0, '#26386e'); g.addColorStop(0.42, '#6a5a8c'); g.addColorStop(0.56, '#c98a5a'); g.addColorStop(0.78, '#3a2430'); g.addColorStop(1, '#0e0a14');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 32);
    const rg = ctx.createRadialGradient(46, 16, 1, 46, 16, 19);
    rg.addColorStop(0, 'rgba(255,170,90,0.9)'); rg.addColorStop(1, 'rgba(255,170,90,0)');
    ctx.fillStyle = rg; ctx.fillRect(0, 0, 64, 32);
    const tex = new THREE.CanvasTexture(c); tex.mapping = THREE.EquirectangularReflectionMapping; tex.colorSpace = THREE.SRGBColorSpace;
    const pm = new THREE.PMREMGenerator(renderer); const env = pm.fromEquirectangular(tex).texture; tex.dispose(); pm.dispose();
    return env;
  }
  async loadAuthored() {
    try {
      const gltf = await new Promise((res, rej) => new GLTFLoader().load('assets/hero.glb', res, undefined, rej));
      const model = gltf.scene;
      const env = this.renderer ? this._buildHeroEnv(this.renderer) : null;
      const mats = {};
      model.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false;
          const m = o.material;
          if (m) { mats[m.name] = m; m.envMap = env; m.envMapIntensity = 1.05; if (!RIM_EXCLUDE.has(m.name)) addRim(m, 0.52, 2.5); m.needsUpdate = true; }
        }
      });
      // gentle material tuning for the arena's direct-light rig
      if (mats.Armor_Navy) { mats.Armor_Navy.metalness = 0.72; mats.Armor_Navy.envMapIntensity = 1.22; }
      if (mats.Armor_NavyEdge) { mats.Armor_NavyEdge.metalness = 0.78; mats.Armor_NavyEdge.envMapIntensity = 1.22; }
      if (mats.Gold) mats.Gold.envMapIntensity = 1.32;
      if (mats.Gold_Antique) mats.Gold_Antique.envMapIntensity = 1.28;
      if (mats.Blade_Steel) { mats.Blade_Steel.metalness = 0.8; mats.Blade_Steel.roughness = 0.27; mats.Blade_Steel.envMapIntensity = 1.35; }
      const root = new THREE.Group(); root.name = 'HeroAuthored'; root.rotation.order = 'YXZ'; root.add(model); this.scene.add(root);
      const rawBones = {}; model.traverse((o) => { if (o.isBone) rawBones[o.name] = o; });
      const bones = {}; const baseQuat = {};
      for (const k in rawBones) {
        bones[k] = rawBones[k]; baseQuat[k] = rawBones[k].quaternion.clone();
        const m = k.match(/^(.*?)([LR])$/);
        if (m) { const dot = m[1] + '.' + m[2]; bones[dot] = rawBones[k]; baseQuat[dot] = rawBones[k].quaternion.clone(); }
      }
      // rest-pose sword markers relative to the hand bone (blender (x,y,z) → glTF (x,z,-y))
      root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); root.scale.setScalar(1); root.updateMatrixWorld(true);
      const hand = bones['hand.R'];
      const inv = new THREE.Matrix4().copy(hand.matrixWorld).invert();
      const gripW = new THREE.Vector3(-0.445, 1.335, 0.365);
      const tipW = new THREE.Vector3(-0.824, 2.720, 0.628);
      const baseLocal = gripW.clone().applyMatrix4(inv);
      const tipLocal = tipW.clone().applyMatrix4(inv);
      root.scale.setScalar(1.28);
      this.authored = { root, model, bones, baseQuat, mats, env, baseLocal, tipLocal, pool: [] };
      // hide the procedural stand-in visuals, keep it animating for state/timeline parity
      this.body.root.visible = false;
      this.cape.mesh.visible = false;
      for (const g of this.ghosts) { g.life = 0; g.body.root.visible = false; }
      this._applyAuthoredAspect(this.aspect);
      return true;
    } catch (err) {
      console.warn('authored hero failed to load; keeping procedural rig', err);
      return false;
    }
  }
  _applyAuthoredAspect(aspect) {
    const A = this.authored; if (!A) return;
    const t = aspect === 1 ? { ember: [0.22, 0.62, 1.0], eye: [0.5, 0.9, 1.0], blade: 0x2f9ee6, bladeI: 0.4 }
      : aspect === 2 ? { ember: [0.55, 0.42, 1.0], eye: [0.78, 0.68, 1.0], blade: 0x5f5cff, bladeI: 0.4 }
      : { ember: [1.0, 0.32, 0.06], eye: [1.0, 0.72, 0.32], blade: 0x000000, bladeI: 0.0 };
    const m = A.mats;
    if (m.Ember) { m.Ember.color.setRGB(t.ember[0], t.ember[1], t.ember[2]); m.Ember.emissive.setRGB(t.ember[0], t.ember[1], t.ember[2]); m.Ember.emissiveIntensity = 7.5; }
    if (m.EmberEye) { m.EmberEye.color.setRGB(t.eye[0], t.eye[1], t.eye[2]); m.EmberEye.emissive.setRGB(t.eye[0], t.eye[1], t.eye[2]); m.EmberEye.emissiveIntensity = 13.0; }
    if (m.Blade_Steel) { m.Blade_Steel.emissive.setHex(t.blade); m.Blade_Steel.emissiveIntensity = t.bladeI; }
  }
  _spawnAuthoredGhost() {
    const A = this.authored; if (!A) return;
    let g = A.pool.find((x) => x.life <= 0);
    if (!g) {
      const root = cloneSkinned(A.model);
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.8, 1.15), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const bones = {};
      root.traverse((o) => { if (o.isMesh) { o.material = mat; o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; } if (o.isBone) bones[o.name] = o; });
      const holder = new THREE.Group(); holder.add(root); holder.visible = false; this.scene.add(holder);
      g = { holder, root, bones, mat, life: 0, max: 0.28 };
      A.pool.push(g);
    }
    g.holder.position.copy(A.root.position); g.holder.rotation.copy(A.root.rotation); g.holder.scale.copy(A.root.scale);
    for (const k in A.bones) { const b = g.bones[k]; if (b) b.quaternion.copy(A.bones[k].quaternion); }
    g.life = g.max; g.holder.visible = true; g.mat.opacity = 0.4;
  }
  _updateAuthored(dt, time, p, mode, snap) {
    const A = this.authored, root = A.root, old = this.body.root, B = A.bones, BQ = A.baseQuat;
    for (const k in B) B[k].quaternion.copy(BQ[k]);
    const add = (name, axis, ang) => {
      const b = B[name]; if (!b || Math.abs(ang) < 1e-5) return;
      _qTmp.setFromAxisAngle(axis === 'x' ? _axX : axis === 'y' ? _axY : _axZ, ang);
      b.quaternion.premultiply(_qTmp);
    };
    const moving = mode === 'menu' ? 0 : this.moving;
    const act = p.act | 0;
    // hit flinch: full recoil on contact, easing out as hurtT drains (kept out of key-posed actions)
    const hurt = act === 0 ? smooth(clamp((p.hurtT || 0) / 0.26, 0, 1)) * (1 - 0.35 * moving) : 0;
    // the combat guard stance fades out while a key-posed action plays so swings/casts stay clean
    const busy = act !== 0 || this.castFollow > 0.001;
    this.guard += ((busy ? 0 : 1) - this.guard) * (1 - Math.exp(-30 * Math.max(dt, 0.001)));
    const gw = this.guard * (1 - 0.42 * hurt);
    const breathe = Math.sin(time * 1.9);
    const shift = Math.sin(time * 0.52);      // slow weight shift between the feet
    const scan = Math.sin(time * 0.37);       // even slower head scan
    let bob = breathe * 0.009 + shift * 0.007;
    let rootLean = 0, rootRoll = shift * 0.014;
    add('spine', 'x', breathe * 0.014);
    add('chest', 'x', breathe * 0.011);
    add('chest', 'y', shift * 0.045 + scan * 0.02);
    add('hips', 'y', shift * 0.032);
    add('head', 'x', breathe * 0.012);
    add('head', 'y', mode === 'menu' ? Math.sin(time * 0.35) * 0.2 : scan * 0.10 + Math.sin(time * 0.23) * 0.04);
    add('head', 'z', scan * 0.025);
    // low ready guard: sword angled down-forward, off hand braced at the hip
    if (gw > 0.001) {
      add('upper_arm.R', 'x', (-0.78 + breathe * 0.018) * gw);
      add('upper_arm.R', 'y', 0.20 * gw);
      add('upper_arm.R', 'z', (0.24 + breathe * 0.028) * gw);
      add('forearm.R', 'x', -0.22 * gw);
      add('hand.R', 'z', (1.08 + shift * 0.045) * gw);
      add('hand.R', 'x', breathe * 0.02 * gw);
      add('upper_arm.L', 'x', 0.15 * gw);
      add('upper_arm.L', 'z', -0.45 * gw);
      add('forearm.L', 'x', -0.80 * gw);
      add('thigh.L', 'y', 0.09 * gw); add('thigh.R', 'y', -0.09 * gw);
    }
    if (moving > 0.02 && act === 0) {
      // run cycle: two footfalls per stride, bob lowest at contact and highest at passing
      // stride frequency follows the real ground speed so the feet don't skate
      this.runPhase += dt * clamp(this.speed * 2.35, 4.0, 12.0);
      const s = Math.sin(this.runPhase), c = Math.cos(this.runPhase), mv = moving;
      const thL = -s * 0.78 * mv, thR = s * 0.78 * mv;
      const shL = Math.max(0, s) * 1.05 * mv, shR = Math.max(0, -s) * 1.05 * mv;
      // foot planting: the root drops by the shortest leg's shortening so the stance foot stays on the floor
      const L1 = 0.45, L2 = 0.42;
      const shortening = (t, sh) => L1 * (1 - Math.cos(t)) + L2 * (1 - Math.cos(t + sh));
      bob -= Math.min(shortening(thL, shL), shortening(thR, shR)) + 0.01 * mv;
      rootLean += (0.12 + 0.02 * c) * mv;
      rootRoll += -s * 0.03 * mv;
      add('spine', 'y', -s * 0.06 * mv);
      add('chest', 'y', -s * 0.11 * mv);
      add('head', 'y', s * 0.05 * mv);
      add('thigh.L', 'x', thL); add('thigh.R', 'x', thR);
      add('shin.L', 'x', shL); add('shin.R', 'x', shR);
      // foot roll: keep the sole near level through swing, point the toe on push-off
      const rollL = -(rootLean * 0.55 + thL + shL) * 0.82, rollR = -(rootLean * 0.55 + thR + shR) * 0.82;
      add('foot.L', 'x', (rollL - Math.max(0, -s) * 0.22) * mv); add('foot.R', 'x', (rollR - Math.max(0, s) * 0.22) * mv);
      add('upper_arm.L', 'x', s * 0.50 * mv); add('forearm.L', 'x', (-0.30 - Math.max(0, -s) * 0.25) * mv);
      // tuck the blade close while running instead of carrying it out front
      add('upper_arm.R', 'x', (0.42 + c * 0.06) * mv); add('forearm.R', 'x', -0.62 * mv); add('hand.R', 'z', (-0.50 + c * 0.05) * mv);
    }
    // strafe aim: legs swing toward the travel direction while hips and shoulders stay on the cursor
    const aimRel = (moving > 0.02 && act === 0 && mode !== 'menu' && this.moveYaw != null)
      ? clamp(angleDiff(this.moveYaw, this.yaw), -0.75, 0.75) * moving * 0.9 : 0;
    if (Math.abs(aimRel) > 0.001) {
      add('hips', 'y', aimRel * 0.22);
      add('thigh.L', 'y', aimRel * 0.60); add('thigh.R', 'y', aimRel * 0.60);
      add('spine', 'y', -aimRel * 0.28); add('chest', 'y', -aimRel * 0.36);
    }
    // bank into turns
    const bank = clamp(-(this.turnVel || 0) * 0.045, -0.10, 0.10);
    rootRoll += bank * (0.35 + 0.65 * moving);
    // turn-in-place step: a short pivot read when the hero spins on the spot
    const turnStep = act === 0 ? clamp(Math.abs(this.turnVel || 0) * 0.05, 0, 0.30) * (1 - moving) : 0;
    if (turnStep > 0.01) {
      add('thigh.L', 'x', -0.24 * turnStep); add('shin.L', 'x', 0.34 * turnStep); add('foot.L', 'x', 0.16 * turnStep);
      add('thigh.R', 'x', 0.17 * turnStep); add('shin.R', 'x', 0.24 * turnStep);
      add('chest', 'y', -0.10 * turnStep);
      bob -= 0.02 * turnStep;
    }
    // start/stop settle: a brief crouch that keeps the run from snapping back to idle
    const settle = act === 0 ? this.movingPeak * (1 - moving) : 0;
    if (settle > 0.02) {
      rootLean += 0.22 * settle;
      bob -= 0.035 * settle;
      add('thigh.L', 'x', -0.30 * settle); add('shin.L', 'x', 0.45 * settle);
      add('thigh.R', 'x', 0.15 * settle); add('shin.R', 'x', 0.25 * settle);
      add('upper_arm.L', 'x', -0.20 * settle);
    }
    // hit flinch: torso and head snap back, the guard drops and the lead foot braces
    if (hurt > 0.001) {
      rootLean -= 0.22 * hurt;
      rootRoll += 0.05 * hurt;
      bob -= 0.035 * hurt;
      add('spine', 'x', -0.13 * hurt); add('chest', 'x', -0.09 * hurt); add('chest', 'y', 0.16 * hurt);
      add('head', 'x', -0.17 * hurt); add('head', 'y', -0.12 * hurt); add('head', 'z', 0.06 * hurt);
      add('upper_arm.L', 'x', -0.34 * hurt); add('upper_arm.L', 'z', -0.16 * hurt); add('forearm.L', 'x', -0.36 * hurt);
      add('upper_arm.R', 'x', 0.16 * hurt); add('forearm.R', 'x', -0.22 * hurt);
      add('thigh.L', 'x', -0.22 * hurt); add('shin.L', 'x', 0.30 * hurt); add('foot.L', 'x', -0.08 * hurt);
      add('thigh.R', 'x', 0.12 * hurt); add('shin.R', 'x', 0.16 * hurt);
    }
    const wind = Math.sin(time * 1.6) * 0.05 + 0.03;
    let c1 = 0.03 + wind * 0.6 + moving * 0.10, c2 = wind + moving * 0.16, c3 = wind * 1.4 + moving * 0.20;
    let swingYaw = 0, swingFwd = 0;
    if (p.act === 1) {
      const c = clamp(p.combo | 0, 0, 2);
      const sw = sampleAuthSwing(SWING_AUTH[c], p.actT);
      for (let bi = 0; bi < AUTH_SWING_BONES.length; bi++) {
        const bone = AUTH_SWING_BONES[bi], axes = AUTH_SWING_AXES[bone], vals = sw.b[bone];
        for (let i = 0; i < axes.length; i++) add(bone, axes[i], vals[i]);
      }
      rootLean += sw.pitch; rootRoll += sw.roll; bob += sw.bob;
      swingYaw = sw.yaw; swingFwd = sw.fwd;
      // cape lifts and streams back with the lunge
      c1 += -swingFwd * 1.3; c2 += -swingFwd * 1.8; c3 += -swingFwd * 2.4;
    } else if (p.act === 2) {
      const k = smooth(clamp(p.actT / 0.12, 0, 1));
      const e = k * 0.9;
      add('spine', 'x', -0.05 * e); add('chest', 'y', 0.16 * e);
      add('upper_arm.L', 'x', -0.85 * e); add('upper_arm.L', 'z', 0.25 * e); add('forearm.L', 'x', -0.35 * e);
      add('upper_arm.R', 'x', -0.18 * e); add('forearm.R', 'x', -0.12 * e);
      c1 += 0.08 * e; c2 += 0.12 * e;
    } else if (p.act === 3) {
      rootLean += 0.30;
      add('upper_arm.R', 'x', 0.5); add('upper_arm.L', 'x', 0.6); add('forearm.L', 'x', -0.3);
      add('thigh.L', 'x', -0.55); add('thigh.R', 'x', 0.5); add('shin.L', 'x', 0.6); add('shin.R', 'x', 0.55);
      c1 += -0.28; c2 += -0.32; c3 += -0.30; bob += 0.04;
    } else if (this.castFollow > 0.001) {
      const e = smooth(clamp(this.castFollow / 0.26, 0, 1)) * 0.85;
      add('spine', 'x', -0.05 * e); add('chest', 'y', 0.16 * e);
      add('upper_arm.L', 'x', -0.85 * e); add('upper_arm.L', 'z', 0.25 * e); add('forearm.L', 'x', -0.35 * e);
      add('upper_arm.R', 'x', -0.18 * e); add('forearm.R', 'x', -0.12 * e);
    }
    add('cape_1', 'x', c1); add('cape_2', 'x', c2); add('cape_3', 'x', c3);
    const faceYaw = old.rotation.y;
    root.position.set(old.position.x + Math.sin(faceYaw) * swingFwd, bob, old.position.z + Math.cos(faceYaw) * swingFwd);
    root.rotation.set(rootLean, faceYaw + swingYaw, rootRoll);
    root.updateMatrixWorld(true);
    this._trailBase.copy(A.baseLocal).applyMatrix4(B['hand.R'].matrixWorld);
    this._trailTip.copy(A.tipLocal).applyMatrix4(B['hand.R'].matrixWorld);
  }
  setAspect(aspect) {
    if (this.aspect === aspect) return;
    this.aspect = aspect;
    this._applyAuthoredAspect(aspect);
    const A = aspect === 1 ? { core: [0.3, 1.15, 1.55], eye: [0.9, 1.9, 2.5], bladeEm: 0x2f9ee6, clothEm: 0x08202e, capeEm: 0x0c2c3a }
      : aspect === 2 ? { core: [0.62, 0.55, 1.75], eye: [1.45, 1.35, 2.8], bladeEm: 0x5f5cff, clothEm: 0x141033, capeEm: 0x18124a }
      : { core: [1.7, 0.46, 0.12], eye: [2.8, 1.15, 0.38], bladeEm: 0xff6a22, clothEm: 0x2a070a, capeEm: 0x4a0c14 };
    this.accent = A;
    this.M.blade.emissive.setHex(A.bladeEm);
    this.M.core.color.setRGB(A.core[0], A.core[1], A.core[2]);
    this.M.eye.color.setRGB(A.eye[0], A.eye[1], A.eye[2]);
    this.M.cloth.emissive.setHex(A.clothEm);
    this.cape.mat.emissive.setHex(A.capeEm);
  }
  reset(x = 0, z = 0) {
    this.body.root.position.set(x, 0, z); this.lastX = x; this.lastZ = z; this.yaw = this.body.root.rotation.y;
    this.cape.reset(); this.trail.clear(); this.castFollow = 0; this._prevAct = 0; this._prevActT = 0; this.guard = 1; this.turnVel = 0; this.movingPeak = 0; this.moveYaw = null;
    for (const g of this.ghosts) { g.life = 0; g.body.root.visible = false; }
    if (this.authored) for (const g of this.authored.pool) { g.life = 0; g.holder.visible = false; }
  }
  onCast(kind) { this.castFollow = 0.26; this.castKind = kind; }
  _copyGhostPose(dst) {
    const s = this.body, d = dst;
    d.root.position.copy(s.root.position); d.root.rotation.y = s.root.rotation.y;
    d.model.rotation.copy(s.model.rotation); d.model.position.y = s.model.position.y;
    d.torso.position.copy(s.torso.position); d.torso.rotation.copy(s.torso.rotation);
    d.head.rotation.copy(s.head.rotation);
    d.armL.rotation.copy(s.armL.rotation); d.armR.rotation.copy(s.armR.rotation);
    d.elbowL.rotation.copy(s.elbowL.rotation); d.elbowR.rotation.copy(s.elbowR.rotation);
    d.legL.rotation.copy(s.legL.rotation); d.legR.rotation.copy(s.legR.rotation);
    d.legL.userData.shin.rotation.copy(s.legL.userData.shin.rotation); d.legR.userData.shin.rotation.copy(s.legR.userData.shin.rotation);
    d.swordPivot.rotation.copy(s.swordPivot.rotation);
  }
  _spawnGhost() {
    const g = this.ghosts.reduce((a, b) => (a.life <= b.life ? a : b));
    this._copyGhostPose(g.body); g.body.root.visible = true; g.life = g.max; g.mat.opacity = 0.42;
  }
  update(dt, time, snap, mode) {
    const p = snap.player;
    this.setAspect((snap.aspect | 0) % 3);
    const root = this.body.root;
    const dx = p.x - this.lastX, dz = p.z - this.lastZ;
    const moved = Math.hypot(dx, dz);
    this.lastX = p.x; this.lastZ = p.z;
    // travel direction is tracked separately from facing so strafing can be posed
    if (mode !== 'menu' && moved > 1e-4) {
      const my = yawOf(dx, dz);
      this.moveYaw = this.moveYaw == null ? my : angleLerp(this.moveYaw, my, 1 - Math.exp(-12 * Math.max(dt, 0.001)));
    }
    if (mode === 'menu') root.position.set(0, 0, 0); else root.position.set(p.x, 0, p.z);
    const speedTarget = mode === 'menu' ? 0 : (dt > 0 ? moved / dt : 0);
    this.speed += (speedTarget - this.speed) * (1 - Math.exp(-10 * Math.max(dt, 0.001)));
    const walkTarget = mode !== 'menu' && this.speed > 1.2 && p.act === 0;
    this.moving = lerp(this.moving, walkTarget ? 1 : 0, 1 - Math.exp(-12 * Math.max(dt, 0.001)));
    this.movingPeak = Math.max(this.moving, this.movingPeak * Math.exp(-7 * Math.max(dt, 0.001)));

    // facing
    let targetYaw = mode === 'menu' ? 0.64 + Math.sin(time * 0.18) * 0.08 : yawOf(p.faceX, p.faceZ);
    if (p.act === 3) targetYaw = yawOf(p.swingX, p.swingZ) || targetYaw;
    const prevYaw = this.yaw;
    this.yaw = angleLerp(this.yaw, targetYaw, 1 - Math.exp(-(p.act === 1 ? 20 : 14) * Math.max(dt, 0.001)));
    const yawDelta = ((this.yaw - prevYaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    this.turnVel = dt > 0 ? yawDelta / dt : 0;
    root.rotation.y = this.yaw;

    // choose blend pose
    const dst = this.targetPose;
    let blend = 1 - Math.exp(-16 * Math.max(dt, 0.001));
    if (mode === 'menu') {
      mixPose(dst, IDLE_POSE, IDLE_POSE, 0);
      this.attackSmear = 0;
    } else if (p.act === 1) {
      const c = clamp(p.combo | 0, 0, 2);
      sampleKeys(SWING_KEYS[c], clamp(p.actT / SWING_TIMING[c][1], 0, 1), dst);
      blend = 1;
      this.attackSmear = 1;
    } else if (p.act === 2) {
      const kind = clamp(snap.castKind, 1, 3);
      const wind = kind === 1 ? 0.12 : 0.08;
      const cp = kind === 1 ? CAST_FIRE : kind === 2 ? CAST_BOLT : CAST_FROST;
      mixPose(dst, IDLE_POSE, cp, smooth(clamp(p.actT / wind, 0, 1)));
      blend = 1;
    } else if (p.act === 3) {
      mixPose(dst, IDLE_POSE, DASH_POSE, 0.9);
      blend = 1 - Math.exp(-26 * Math.max(dt, 0.001));
    } else if (this.castFollow > 0) {
      const k = smooth(clamp(this.castFollow / 0.26, 0, 1));
      const cp = this.castKind === 1 ? CAST_FIRE : this.castKind === 2 ? CAST_BOLT : CAST_FROST;
      mixPose(dst, IDLE_POSE, cp, k * 0.92);
      this.castFollow = Math.max(0, this.castFollow - Math.max(dt, 0));
      blend = 1 - Math.exp(-22 * Math.max(dt, 0.001));
    } else if (this.attackSmear > 0.001) {
      mixPose(dst, this.pose, IDLE_POSE, 1 - this.attackSmear);
      this.attackSmear *= Math.exp(-10 * Math.max(dt, 0.001));
      blend = 1;
    } else {
      mixPose(dst, IDLE_POSE, RUN_POSE, this.moving);
      blend = 1 - Math.exp(-11 * Math.max(dt, 0.001));
    }
    if (mode === 'menu') {
      // brief menu flourish: sword lowered, idle breathing
    }
    const pp = this.pose;
    if (blend >= 0.999) { for (const k of POSE_KEYS) pp[k] = dst[k]; }
    else { for (const k of POSE_KEYS) pp[k] += (dst[k] - pp[k]) * blend; }

    // idle breathing + run cycle overlays
    const breathe = Math.sin(time * (mode === 'menu' ? 1.5 : 2.2));
    pp.bobY += breathe * 0.015;
    pp.torsoX += breathe * 0.012;
    pp.headY += (mode === 'menu' ? Math.sin(time * 0.35) * 0.18 : 0);
    if (this.moving > 0.02 && p.act === 0) {
      this.runPhase += dt * (5.4 + this.speed * 0.85);
      const s = Math.sin(this.runPhase), c = Math.cos(this.runPhase);
      const mv = this.moving;
      pp.legLx += s * 0.72 * mv; pp.legRx -= s * 0.72 * mv;
      pp.shinLx += Math.max(0, -s) * 0.95 * mv; pp.shinRx += Math.max(0, s) * 0.95 * mv;
      pp.armLx -= s * 0.42 * mv; pp.armRx += s * 0.12 * mv;
      pp.bobY += Math.abs(c) * 0.065 * mv + 0.01;
      pp.torsoY += s * 0.08 * mv; pp.torsoZ += s * 0.035 * mv; pp.headY -= s * 0.06 * mv;
    } else if (mode === 'menu') {
      this.runPhase = 0;
    }
    // apply pose
    const b = this.body;
    b.model.rotation.x = pp.leanX; b.model.position.y = 0;
    b.torso.position.y = 0.98 + pp.bobY;
    b.torso.rotation.set(pp.torsoX, pp.torsoY, pp.torsoZ);
    b.head.rotation.set(pp.headX, pp.headY, 0);
    b.armR.rotation.set(pp.armRx, pp.armRy, pp.armRz); b.elbowR.rotation.x = pp.elbowRx;
    b.armL.rotation.set(pp.armLx, pp.armLy, pp.armLz); b.elbowL.rotation.x = pp.elbowLx;
    b.legL.rotation.set(pp.legLx, 0, pp.legLz); b.legR.rotation.set(pp.legRx, 0, pp.legRz);
    b.legL.userData.shin.rotation.x = pp.shinLx; b.legR.userData.shin.rotation.x = pp.shinRx;
    b.swordPivot.rotation.set(pp.swordX, pp.swordY, pp.swordZ);
    // sword glow follows cooldown/cast energy a little
    b.core.rotation.y += dt * 2.2; b.core.scale.setScalar(1.0 + 0.12 * Math.sin(time * 4.2));
    const ac = this.accent, cpl = 0.9 + 0.12 * Math.sin(time * 3.1);
    this.M.core.color.setRGB(ac.core[0] * cpl, ac.core[1] * cpl, ac.core[2] * cpl);
    this.M.eye.color.setRGB(ac.eye[0], ac.eye[1] * (0.94 + 0.08 * Math.sin(time * 5.0)), ac.eye[2]);

    if (this.authored) this._updateAuthored(dt, time, p, mode, snap);
    // sword trail sampling + update
    let trailCombo = 0;
    if (mode !== 'menu' && p.act === 1) {
      const c = clamp(p.combo | 0, 0, 2);
      const [w0, w1] = TRAIL_WINDOW[c];
      trailCombo = c;
      const tNow = p.actT;
      if (tNow > w0 && tNow < w1) {
        if (this.authored) {
          // densify the blade sweep so the ribbon stays a smooth crescent at 60 fps
          const from = this._prevAct === 1 ? Math.max(w0, Math.min(this._prevActT, tNow)) : Math.max(w0, tNow - 1 / 60);
          const nSub = 4;
          _swingSampleP.combo = c;
          for (let i = 0; i < nSub; i++) {
            _swingSampleP.actT = from + (tNow - from) * (i / nSub);
            this._updateAuthored(0, time, _swingSampleP, mode, snap);
            this.trail.push(this._trailBase, this._trailTip, c);
          }
          _swingSampleP.actT = tNow;
          this._updateAuthored(0, time, _swingSampleP, mode, snap);
          this.trail.push(this._trailBase, this._trailTip, c);
        } else {
          root.updateMatrixWorld(true);
          const base = b.swordBase.getWorldPosition(new THREE.Vector3());
          const tip = b.swordTip.getWorldPosition(new THREE.Vector3());
          this.trail.push(base, tip, c);
        }
      }
    }
    this._prevAct = p.act; this._prevActT = p.actT;
    this.trail.update(dt, trailCombo, this.aspect);
    // dash ghosts
    if (this.authored) {
      if (p.act === 3) {
        this.dashGhostT -= dt;
        if (this.dashGhostT <= 0) { this._spawnAuthoredGhost(); this.dashGhostT = 0.055; }
      } else this.dashGhostT = 0;
      for (const g of this.authored.pool) {
        if (g.life > 0) {
          g.life -= dt;
          if (g.life <= 0) { g.holder.visible = false; g.mat.opacity = 0; }
          else g.mat.opacity = 0.40 * Math.pow(g.life / g.max, 1.5);
        }
      }
    } else {
      if (p.act === 3) {
        this.dashGhostT -= dt;
        if (this.dashGhostT <= 0) { this._spawnGhost(); this.dashGhostT = 0.055; }
      } else this.dashGhostT = 0;
      for (const g of this.ghosts) {
        if (g.life > 0) {
          g.life -= dt;
          if (g.life <= 0) { g.body.root.visible = false; g.mat.opacity = 0; }
          else g.mat.opacity = 0.42 * Math.pow(g.life / g.max, 1.5);
        }
      }
    }
    // cape cloth in world space (procedural fallback only; authored hero has a skinned cape)
    if (!this.authored) this.cape.update(dt, time, b, null, mode);
    // export facing for camera / fx
    this.facingX = Math.sin(this.yaw); this.facingZ = Math.cos(this.yaw);
  }
}

// ---------------------------------------------------------------- enemy builders
function makeEnemyMaterials(bodyColor, glowColor, clothColor, opts = {}) {
  const steel = plateTexture('steel'), teal = plateTexture('teal'), tab = tabardTexture();
  const molten = moltenTexture(), robe = constellationTexture();
  let body;
  if (opts.bodyTexture === 'teal') body = new THREE.MeshStandardMaterial({ map: teal, color: 0xd2e5eb, metalness: 0.72, roughness: 0.42 });
  else if (opts.bodyTexture === 'steel') body = new THREE.MeshStandardMaterial({ map: steel, color: 0xc3d0e8, metalness: 0.74, roughness: 0.42 });
  else if (opts.bodyTexture === 'molten') body = new THREE.MeshStandardMaterial({ map: molten, emissiveMap: molten, emissive: 0xffffff, emissiveIntensity: 0.42, color: 0xb9ada8, metalness: 0.58, roughness: 0.55 });
  else body = std(bodyColor, { metalness: 0.55, roughness: 0.52, emissive: 0x000000, emissiveIntensity: 0 });
  return {
    body,
    dark: std(0x111019, { metalness: 0.35, roughness: 0.78 }),
    metal: std(0x6b5c5a, { metalness: 0.8, roughness: 0.38 }),
    bright: std(0xb9b3c6, { metalness: 0.85, roughness: 0.3 }),
    rust: std(0x6a3824, { metalness: 0.55, roughness: 0.62 }),
    gold: std(0xdfa94e, { metalness: 0.88, roughness: 0.3, emissive: 0x3a2008, emissiveIntensity: 0.55 }),
    cloth: std(clothColor, { roughness: 0.9, metalness: 0.04, emissive: opts.clothEmissive || 0x000000, emissiveIntensity: 0.35 }),
    tabard: new THREE.MeshStandardMaterial({ map: tab, emissiveMap: tab, emissive: 0xffffff, emissiveIntensity: 0.17, roughness: 0.86, metalness: 0.05 }),
    clothPale: new THREE.MeshStandardMaterial({ map: robe, emissiveMap: robe, emissive: 0xffffff, emissiveIntensity: 0.52, roughness: 0.78, metalness: 0.12, side: THREE.DoubleSide, color: 0xffffff }),
    veil: new THREE.MeshStandardMaterial({ color: 0xa9b4ff, emissive: 0x5a55d8, emissiveIntensity: 0.42, transparent: true, opacity: 0.13, roughness: 0.35, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false }),
    wardenSteel: opts.bodyTexture === 'teal' ? body : new THREE.MeshStandardMaterial({ map: teal, metalness: 0.72, roughness: 0.4, emissive: 0x04171d, emissiveIntensity: 0.6 }),
    steelTex: opts.bodyTexture === 'steel' ? body : new THREE.MeshStandardMaterial({ map: steel, color: 0xc9d4ee, metalness: 0.68, roughness: 0.44 }),
    molten: opts.bodyTexture === 'molten' ? body : new THREE.MeshStandardMaterial({ map: molten, emissiveMap: molten, emissive: 0xffffff, emissiveIntensity: 0.72, metalness: 0.6, roughness: 0.55 }),
    shieldWarden: new THREE.MeshStandardMaterial({ map: shieldTexture('warden'), emissiveMap: shieldTexture('warden'), emissive: 0xffffff, emissiveIntensity: 0.34, roughness: 0.4, metalness: 0.5 }),
    shieldVowguard: new THREE.MeshStandardMaterial({ map: shieldTexture('vowguard'), emissiveMap: shieldTexture('vowguard'), emissive: 0xffffff, emissiveIntensity: 0.28, roughness: 0.44, metalness: 0.5 }),
    fur: std(0x4c3627, { roughness: 0.96, metalness: 0.04 }),
    bone: std(0xbfb29c, { roughness: 0.72, metalness: 0.12 }),
    void: std(0x040307, { roughness: 1, metalness: 0 }),
    eye: new THREE.MeshBasicMaterial({ color: new THREE.Color(...glowColor), toneMapped: false }),
    orb: new THREE.MeshBasicMaterial({ color: new THREE.Color(...glowColor), toneMapped: false }),
    ember: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.72, 0.18), toneMapped: false }),
    ice: new THREE.MeshStandardMaterial({ color: 0x9fdcff, emissive: 0x2f9ee6, emissiveIntensity: 0.8, roughness: 0.12, metalness: 0.15, transparent: true, opacity: 0.92, flatShading: true }),
  };
}

function buildThrall(M, base) {
  const root = new THREE.Group(); const model = group(root, 0, 0, 0);
  const legL = group(model, -0.17, 0.82, 0), legR = group(model, 0.17, 0.82, 0);
  for (const leg of [legL, legR]) {
    add(leg, new THREE.CylinderGeometry(0.085, 0.11, 0.42, 5), M.dark, 0, -0.21, 0);
    const shin = group(leg, 0, -0.42, 0);
    add(shin, new THREE.CylinderGeometry(0.07, 0.09, 0.38, 5), M.rust, 0, -0.19, 0);
    add(shin, new THREE.BoxGeometry(0.19, 0.11, 0.32), M.dark, 0, -0.37, 0.06);
    leg.userData.shin = shin;
  }
  const torso = group(model, 0, 0.82, 0);
  add(torso, new THREE.BoxGeometry(0.36, 0.16, 0.26), M.dark, 0, 0.02, 0);
  add(torso, new THREE.CylinderGeometry(0.27, 0.2, 0.56, 6), M.body, 0, 0.38, 0.02, 0.12, Math.PI / 6, 0, 1, 1, 0.76);
  add(torso, new THREE.SphereGeometry(0.2, 6, 4), M.body, 0, 0.62, -0.1, 0, 0, 0, 1.3, 0.7, 0.9);
  for (const s of [-1, 1]) {
    add(torso, new THREE.ConeGeometry(0.13, 0.38, 5), M.rust, s * 0.38, 0.7, 0, 0, 0, s * -0.7);
    add(torso, new THREE.TorusGeometry(0.12, 0.03, 5, 10), M.metal, s * 0.34, 0.62, 0.08, Math.PI / 2, 0, 0).castShadow = false;
    add(torso, new THREE.BoxGeometry(0.16, 0.46, 0.04), M.cloth, s * 0.2, -0.18, 0.18, 0.12, 0, s * 0.15);
  }
  add(torso, new THREE.BoxGeometry(0.14, 0.52, 0.04), M.cloth, 0, -0.22, 0.21, 0.08, 0, 0);
  const head = group(torso, 0, 0.78, 0.12);
  add(head, new THREE.IcosahedronGeometry(0.175, 0), M.bone, 0, 0.06, 0.04, 0, 0, 0, 0.9, 1.05, 0.92);
  add(head, new THREE.BoxGeometry(0.17, 0.07, 0.08), M.bone, 0, -0.06, 0.16);
  add(head, new THREE.ConeGeometry(0.21, 0.34, 5), M.dark, 0, 0.2, -0.05, -0.25, 0, 0);
  add(head, new THREE.ConeGeometry(0.055, 0.46, 5), M.bone, -0.19, 0.2, 0.02, 0.2, 0, 0.85);
  add(head, new THREE.ConeGeometry(0.055, 0.46, 5), M.bone, 0.19, 0.2, 0.02, 0.2, 0, -0.85);
  add(head, new THREE.OctahedronGeometry(0.03, 0), M.eye, -0.065, 0.07, 0.19, 0, 0, 0, 1.6, 0.7, 0.6, false);
  add(head, new THREE.OctahedronGeometry(0.03, 0), M.eye, 0.065, 0.07, 0.19, 0, 0, 0, 1.6, 0.7, 0.6, false);
  const armL = group(torso, -0.38, 0.62, 0.02);
  add(armL, new THREE.CylinderGeometry(0.075, 0.09, 0.36, 5), M.body, 0, -0.18, 0);
  const elbowL = group(armL, 0, -0.36, 0);
  add(elbowL, new THREE.CylinderGeometry(0.062, 0.078, 0.34, 5), M.rust, 0, -0.17, 0);
  add(elbowL, new THREE.ConeGeometry(0.07, 0.26, 4), M.bone, 0, -0.42, 0.03, Math.PI, 0, 0);
  for (let i = -1; i <= 1; i++) add(elbowL, new THREE.ConeGeometry(0.025, 0.2, 4), M.bone, i * 0.055, -0.5, 0.1 + Math.abs(i) * -0.02, 1.1, 0, i * 0.2, 1, 1, 1, false);
  const armR = group(torso, 0.38, 0.62, 0.02);
  add(armR, new THREE.CylinderGeometry(0.075, 0.09, 0.36, 5), M.body, 0, -0.18, 0);
  const elbowR = group(armR, 0, -0.36, 0);
  add(elbowR, new THREE.CylinderGeometry(0.062, 0.078, 0.34, 5), M.rust, 0, -0.17, 0);
  add(elbowR, new THREE.SphereGeometry(0.085, 5, 4), M.dark, 0, -0.36, 0.02);
  const cleaver = group(elbowR, 0, -0.38, 0.04);
  add(cleaver, new THREE.CylinderGeometry(0.035, 0.04, 0.36, 5), M.dark, 0, 0, -0.12, Math.PI / 2, 0, 0);
  add(cleaver, new THREE.BoxGeometry(0.06, 0.12, 0.15), M.rust, 0, 0, 0.07);
  add(cleaver, new THREE.BoxGeometry(0.065, 0.34, 0.86), M.metal, 0, 0.07, 0.58, 0, 0, 0.12);
  add(cleaver, new THREE.ConeGeometry(0.1, 0.3, 3), M.metal, 0, 0.14, 1.15, Math.PI / 2, 0.5, 0, 1, 1, 0.5);
  const ice = buildIce(M, root, 0.75, 5);
  model.scale.setScalar(1.12);
  return { kind: 0, root, model, torso, head, armL, elbowL, armR, elbowR, legL, legR, cleaver, ice, phase: 0, body: M.body };
}

function buildHexer(M, base) {
  const root = new THREE.Group(); const model = group(root, 0, 1.3, 0);
  model.scale.setScalar(1.12);
  const robe = add(model, new THREE.CylinderGeometry(0.2, 0.72, 1.75, 7, 3, true), M.cloth, 0, -0.1, 0, 0, 0, 0, 1, 1, 0.9);
  robe.material.side = THREE.DoubleSide;
  add(model, new THREE.CylinderGeometry(0.3, 0.78, 0.95, 7, 1, true), M.dark, 0, -0.48, 0, 0, 0.4, 0, 1, 1, 0.9).material.side = THREE.DoubleSide;
  add(model, new THREE.TorusGeometry(0.38, 0.07, 5, 12), M.rust, 0, 0.62, 0, Math.PI / 2, 0, 0, 1, 0.9, 1);
  add(model, new THREE.SphereGeometry(0.33, 7, 5), M.cloth, 0, 0.62, 0.02, 0, 0, 0, 1.15, 0.62, 0.95);
  const head = group(model, 0, 0.88, 0.02);
  add(head, new THREE.ConeGeometry(0.36, 0.72, 6), M.cloth, 0, 0.12, -0.06, -0.3, 0, 0);
  add(head, new THREE.SphereGeometry(0.215, 7, 5), M.void, 0, 0.02, 0.16, 0, 0, 0, 0.86, 1.05, 0.72);
  add(head, new THREE.OctahedronGeometry(0.044, 0), M.eye, -0.075, 0.04, 0.3, 0, 0, 0, 1.6, 0.75, 0.55, false);
  add(head, new THREE.OctahedronGeometry(0.044, 0), M.eye, 0.075, 0.04, 0.3, 0, 0, 0, 1.6, 0.75, 0.55, false);
  const armL = group(model, -0.38, 0.52, 0.06);
  add(armL, new THREE.CylinderGeometry(0.07, 0.17, 0.62, 6, 1, true), M.cloth, 0, -0.3, 0).material.side = THREE.DoubleSide;
  const elbowL = group(armL, 0, -0.58, 0);
  add(elbowL, new THREE.ConeGeometry(0.06, 0.26, 5), M.bone, 0, -0.12, 0.02, Math.PI, 0, 0);
  const armR = group(model, 0.38, 0.52, 0.06);
  add(armR, new THREE.CylinderGeometry(0.07, 0.17, 0.62, 6, 1, true), M.cloth, 0, -0.3, 0).material.side = THREE.DoubleSide;
  const elbowR = group(armR, 0, -0.58, 0);
  add(elbowR, new THREE.ConeGeometry(0.06, 0.26, 5), M.bone, 0, -0.12, 0.02, Math.PI, 0, 0);
  const orbPivot = group(model, 0, 0.34, 0.52);
  const orb = add(orbPivot, new THREE.IcosahedronGeometry(0.13, 1), M.orb, 0, 0, 0, 0, 0, 0, 1, 1, 1, false);
  add(orbPivot, new THREE.TorusGeometry(0.22, 0.02, 5, 16), M.eye, 0, 0, 0, 0.6, 0.3, 0, 1, 1, 1, false);
  const ice = buildIce(M, root, 0.72, 5);
  return { kind: 1, root, model, torso: model, head, armL, elbowL, armR, elbowR, orbPivot, orb, ice, phase: 0, body: M.body };
}

function buildBrute(M, base) {
  const root = new THREE.Group(); const model = group(root, 0, 0, 0);
  model.scale.setScalar(1.08);
  const legL = group(model, -0.4, 1.12, 0), legR = group(model, 0.4, 1.12, 0);
  for (const leg of [legL, legR]) {
    add(leg, new THREE.CylinderGeometry(0.24, 0.3, 0.55, 7), M.body, 0, -0.27, 0);
    add(leg, new THREE.SphereGeometry(0.25, 6, 5), M.rust, 0, -0.55, 0.06, 0, 0, 0, 1.05, 0.72, 1.2);
    const shin = group(leg, 0, -0.55, 0);
    add(shin, new THREE.CylinderGeometry(0.22, 0.3, 0.52, 7), M.dark, 0, -0.26, 0);
    add(shin, new THREE.BoxGeometry(0.5, 0.24, 0.66), M.dark, 0, -0.52, 0.1);
    add(shin, new THREE.BoxGeometry(0.56, 0.09, 0.1), M.metal, 0, -0.42, 0.38);
    leg.userData.shin = shin;
  }
  const torso = group(model, 0, 1.05, 0);
  add(torso, new THREE.BoxGeometry(1.1, 0.34, 0.66), M.dark, 0, 0.05, 0);
  add(torso, new THREE.CylinderGeometry(0.84, 0.6, 1.1, 8), M.body, 0, 0.62, 0, 0, Math.PI / 8, 0, 1, 1, 0.82);
  add(torso, new THREE.BoxGeometry(0.94, 0.58, 0.26), M.rust, 0, 0.68, 0.5, -0.06, 0, 0);
  add(torso, new THREE.BoxGeometry(0.6, 0.1, 0.3), M.metal, 0, 0.93, 0.52);
  add(torso, new THREE.BoxGeometry(0.1, 0.5, 0.3), M.metal, -0.34, 0.68, 0.54);
  add(torso, new THREE.BoxGeometry(0.1, 0.5, 0.3), M.metal, 0.34, 0.68, 0.54);
  const core = add(torso, new THREE.OctahedronGeometry(0.17, 0), M.eye, 0, 0.56, 0.62, 0, 0, 0, 1, 1.3, 0.7, false);
  for (const s of [-1, 1]) add(torso, new THREE.BoxGeometry(0.36, 0.55, 0.12), M.rust, s * 0.36, -0.08, 0.4, 0.12, 0, s * -0.12);
  add(torso, new THREE.BoxGeometry(0.3, 0.62, 0.1), M.cloth, 0, -0.14, 0.47, 0.08, 0, 0);
  const head = group(torso, 0, 1.34, 0.12);
  add(head, new THREE.CylinderGeometry(0.25, 0.3, 0.42, 6), M.body, 0, 0, 0, 0, Math.PI / 6, 0, 1.05, 1, 0.95);
  add(head, new THREE.BoxGeometry(0.38, 0.12, 0.34), M.metal, 0, -0.02, 0.14);
  add(head, new THREE.ConeGeometry(0.09, 0.55, 5), M.bone, -0.3, 0.18, 0, 0.1, 0, 1.0);
  add(head, new THREE.ConeGeometry(0.09, 0.55, 5), M.bone, 0.3, 0.18, 0, 0.1, 0, -1.0);
  add(head, new THREE.BoxGeometry(0.05, 0.055, 0.06), M.eye, -0.1, 0.0, 0.335, 0, 0, 0, 1, 1, 1, false);
  add(head, new THREE.BoxGeometry(0.05, 0.055, 0.06), M.eye, 0.1, 0.0, 0.335, 0, 0, 0, 1, 1, 1, false);
  for (const s of [-1, 1]) {
    add(torso, new THREE.SphereGeometry(0.42, 7, 5), M.body, s * 0.92, 0.96, 0, 0, 0, 0, 1.05, 0.82, 1.05);
    add(torso, new THREE.TorusGeometry(0.27, 0.06, 5, 12), M.metal, s * 0.95, 0.84, 0, Math.PI / 2, 0, 0);
    add(torso, new THREE.ConeGeometry(0.16, 0.55, 5), M.bone, s * 1.12, 1.3, -0.05, 0, 0, s * -0.6);
  }
  const armL = group(torso, -0.95, 0.86, 0.06);
  add(armL, new THREE.CylinderGeometry(0.24, 0.3, 0.52, 7), M.body, 0, -0.26, 0);
  const elbowL = group(armL, 0, -0.52, 0);
  add(elbowL, new THREE.CylinderGeometry(0.27, 0.34, 0.56, 7), M.dark, 0, -0.28, 0);
  add(elbowL, new THREE.TorusGeometry(0.3, 0.055, 5, 12), M.metal, 0, -0.12, 0, Math.PI / 2, 0, 0);
  add(elbowL, new THREE.BoxGeometry(0.5, 0.48, 0.5), M.rust, 0, -0.64, 0.05);
  const armR = group(torso, 0.95, 0.86, 0.06);
  add(armR, new THREE.CylinderGeometry(0.24, 0.3, 0.52, 7), M.body, 0, -0.26, 0);
  const elbowR = group(armR, 0, -0.52, 0);
  add(elbowR, new THREE.CylinderGeometry(0.27, 0.34, 0.56, 7), M.dark, 0, -0.28, 0);
  add(elbowR, new THREE.TorusGeometry(0.3, 0.055, 5, 12), M.metal, 0, -0.12, 0, Math.PI / 2, 0, 0);
  add(elbowR, new THREE.BoxGeometry(0.5, 0.48, 0.5), M.rust, 0, -0.64, 0.05);
  const maul = group(elbowR, 0, -0.64, 0.08);
  add(maul, new THREE.CylinderGeometry(0.07, 0.085, 2.5, 6), M.dark, 0, 0, 0.48, Math.PI / 2, 0, 0);
  add(maul, new THREE.BoxGeometry(0.98, 0.56, 0.6), M.metal, 0, 0, 1.62);
  add(maul, new THREE.BoxGeometry(1.08, 0.16, 0.7), M.rust, 0, 0, 1.62);
  add(maul, new THREE.ConeGeometry(0.17, 0.3, 4), M.metal, 0.57, 0, 1.62, 0, 0, -Math.PI / 2);
  add(maul, new THREE.ConeGeometry(0.17, 0.3, 4), M.metal, -0.57, 0, 1.62, 0, 0, Math.PI / 2);
  const ice = buildIce(M, root, 1.35, 7);
  return { kind: 2, root, model, torso, head, armL, elbowL, armR, elbowR, legL, legR, maul, core, ice, phase: 0, body: M.body };
}

function buildVowguard(M, base) {
  const root = new THREE.Group(); const model = group(root, 0, 0, 0);
  model.scale.setScalar(1.14);
  const legL = group(model, -0.22, 0.94, 0), legR = group(model, 0.22, 0.94, 0);
  for (const leg of [legL, legR]) {
    add(leg, new THREE.CylinderGeometry(0.13, 0.16, 0.46, 6), M.dark, 0, -0.23, 0);
    const shin = group(leg, 0, -0.46, 0);
    add(shin, new THREE.CylinderGeometry(0.115, 0.14, 0.4, 6), M.body, 0, -0.2, 0);
    add(shin, new THREE.SphereGeometry(0.145, 6, 5), M.metal, 0, 0.02, 0.06, 0, 0, 0, 1, 0.8, 1);
    add(shin, new THREE.BoxGeometry(0.26, 0.15, 0.44), M.dark, 0, -0.42, 0.08);
    add(shin, new THREE.BoxGeometry(0.28, 0.07, 0.14), M.bright, 0, -0.35, 0.27);
    leg.userData.shin = shin;
  }
  const torso = group(model, 0, 0.94, 0);
  add(torso, new THREE.BoxGeometry(0.52, 0.22, 0.36), M.dark, 0, 0.04, 0);
  add(torso, new THREE.TorusGeometry(0.3, 0.05, 6, 14), M.gold, 0, 0.16, 0, Math.PI / 2, 0, 0, 1, 0.82, 1).castShadow = false;
  add(torso, new THREE.CylinderGeometry(0.4, 0.31, 0.66, 7), M.body, 0, 0.46, 0, 0, Math.PI / 7, 0, 1, 1, 0.8);
  add(torso, new THREE.BoxGeometry(0.5, 0.36, 0.16), M.bright, 0, 0.53, 0.27, -0.06, 0, 0);
  add(torso, new THREE.BoxGeometry(0.11, 0.42, 0.19), M.body, -0.27, 0.5, 0.25, 0, 0, -0.06);
  add(torso, new THREE.BoxGeometry(0.11, 0.42, 0.19), M.body, 0.27, 0.5, 0.25, 0, 0, 0.06);
  add(torso, new THREE.OctahedronGeometry(0.07, 0), M.eye, 0, 0.57, 0.36, 0, 0, 0, 1, 1.2, 0.5, false);
  add(torso, new THREE.BoxGeometry(0.26, 0.56, 0.07), M.cloth, 0, -0.26, 0.3, 0.1, 0, 0);
  add(torso, new THREE.BoxGeometry(0.28, 0.06, 0.08), M.gold, 0, -0.02, 0.33, 0.1, 0, 0);
  add(torso, new THREE.BoxGeometry(0.2, 0.46, 0.36), M.cloth, -0.36, -0.12, 0, 0, 0, -0.14);
  add(torso, new THREE.BoxGeometry(0.2, 0.46, 0.36), M.cloth, 0.36, -0.12, 0, 0, 0, 0.14);
  for (const s of [-1, 1]) {
    add(torso, new THREE.SphereGeometry(0.27, 7, 5), M.body, s * 0.5, 0.76, 0, 0, 0, 0, 1.05, 0.8, 1.0);
    add(torso, new THREE.BoxGeometry(0.34, 0.1, 0.4), M.gold, s * 0.56, 0.84, 0, 0, 0, s * -0.35);
    add(torso, new THREE.ConeGeometry(0.085, 0.34, 5), M.bright, s * 0.66, 1.06, 0, 0, 0, s * -0.5);
  }
  const head = group(torso, 0, 1.02, 0.03);
  add(head, new THREE.CylinderGeometry(0.235, 0.265, 0.46, 8), M.steelTex, 0, 0.04, 0, 0, Math.PI / 8, 0);
  add(head, new THREE.CylinderGeometry(0.19, 0.25, 0.12, 8), M.bright, 0, 0.28, 0, 0, Math.PI / 8, 0);
  add(head, new THREE.BoxGeometry(0.36, 0.13, 0.16), M.bright, 0, 0.04, 0.19);
  add(head, new THREE.BoxGeometry(0.24, 0.045, 0.05), M.void, 0, 0.055, 0.28);
  add(head, new THREE.BoxGeometry(0.055, 0.04, 0.055), M.eye, -0.075, 0.055, 0.29, 0, 0, 0, 1, 1, 1, false);
  add(head, new THREE.BoxGeometry(0.055, 0.04, 0.055), M.eye, 0.075, 0.055, 0.29, 0, 0, 0, 1, 1, 1, false);
  add(head, new THREE.BoxGeometry(0.035, 0.22, 0.3), M.gold, 0, 0.34, -0.02);
  add(head, new THREE.ConeGeometry(0.09, 0.42, 4), M.cloth, 0, 0.46, -0.14, -0.55, 0, 0);
  // left arm + tower shield
  const armL = group(torso, -0.52, 0.74, 0.02);
  add(armL, new THREE.CylinderGeometry(0.105, 0.125, 0.4, 6), M.dark, 0, -0.2, 0);
  const elbowL = group(armL, 0, -0.4, 0);
  add(elbowL, new THREE.CylinderGeometry(0.095, 0.115, 0.36, 6), M.steelTex, 0, -0.18, 0);
  add(elbowL, new THREE.SphereGeometry(0.12, 6, 5), M.metal, 0, -0.36, 0.02);
  const shield = group(elbowL, 0.0, -0.22, 0.36);
  // forward-facing tower shield with authored face art
  add(shield, new THREE.BoxGeometry(1.04, 1.6, 0.12), M.dark, 0, 0, 0);
  add(shield, new THREE.PlaneGeometry(1.0, 1.52), M.shieldVowguard, 0, 0, 0.067, 0, 0, 0, 1, 1, 1, false);
  add(shield, new THREE.BoxGeometry(1.14, 0.1, 0.17), M.gold, 0, 0.79, 0);
  add(shield, new THREE.BoxGeometry(1.14, 0.1, 0.17), M.gold, 0, -0.79, 0);
  add(shield, new THREE.BoxGeometry(0.1, 1.64, 0.17), M.gold, -0.5, 0, 0);
  add(shield, new THREE.BoxGeometry(0.1, 1.64, 0.17), M.gold, 0.5, 0, 0);
  add(shield, new THREE.ConeGeometry(0.08, 0.26, 4), M.gold, 0, 0.94, 0);
  add(shield, new THREE.ConeGeometry(0.07, 0.2, 4), M.gold, 0, -0.92, 0, Math.PI, 0, 0);
  add(shield, new THREE.OctahedronGeometry(0.11, 0), M.eye, 0, 0, 0.14, 0, 0, 0, 0.7, 1.35, 0.5, false);
  // right arm + flanged mace
  const armR = group(torso, 0.52, 0.74, 0.02);
  add(armR, new THREE.CylinderGeometry(0.105, 0.125, 0.4, 6), M.dark, 0, -0.2, 0);
  const elbowR = group(armR, 0, -0.4, 0);
  add(elbowR, new THREE.CylinderGeometry(0.095, 0.115, 0.36, 6), M.steelTex, 0, -0.18, 0);
  add(elbowR, new THREE.TorusGeometry(0.115, 0.035, 5, 10), M.gold, 0, -0.28, 0, Math.PI / 2, 0, 0);
  add(elbowR, new THREE.SphereGeometry(0.12, 6, 5), M.metal, 0, -0.38, 0.02);
  const mace = group(elbowR, 0, -0.4, 0.06);
  add(mace, new THREE.CylinderGeometry(0.05, 0.06, 0.85, 6), M.dark, 0, 0, 0.3, Math.PI / 2, 0, 0);
  add(mace, new THREE.SphereGeometry(0.17, 6, 5), M.metal, 0, 0, 0.84);
  for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5; add(mace, new THREE.ConeGeometry(0.07, 0.26, 4), M.bright, Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0.84, Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2); }
  add(mace, new THREE.ConeGeometry(0.07, 0.28, 4), M.bright, 0, 0, 1.08, Math.PI / 2, 0, 0);
  const ice = buildIce(M, root, 1.08, 6);
  return { kind: 3, root, model, torso, head, armL, elbowL, armR, elbowR, legL, legR, shield, mace, ice, phase: 0, body: M.body };
}

function buildHound(M, base) {
  const root = new THREE.Group(); const model = group(root, 0, 0, 0);
  model.scale.setScalar(1.14);
  const body = group(model, 0, 0.9, 0);
  add(body, new THREE.CylinderGeometry(0.34, 0.3, 1.12, 7), M.molten, 0, 0, 0, Math.PI / 2, 0, 0, 1, 1, 0.88);
  add(body, new THREE.SphereGeometry(0.36, 7, 5), M.molten, 0, 0.04, 0.46, 0, 0, 0, 1.06, 0.95, 1.0);
  add(body, new THREE.SphereGeometry(0.29, 6, 5), M.dark, 0, -0.02, -0.5, 0, 0, 0, 0.95, 0.9, 1.1);
  // spine ridges and glowing furnace cracks
  for (let i = 0; i < 5; i++) {
    const z = 0.42 - i * 0.22;
    add(body, new THREE.ConeGeometry(0.075 - i * 0.006, 0.3 - (i % 2) * 0.06, 4), M.bone, 0, 0.37, z, -0.35, 0, 0, 1, 1, 0.6);
  }
  add(body, new THREE.BoxGeometry(0.06, 0.06, 0.75), M.eye, 0.31, 0.06, -0.02, 0, 0, 0, 1, 1, 1, false);
  add(body, new THREE.BoxGeometry(0.06, 0.06, 0.75), M.eye, -0.31, 0.06, -0.02, 0, 0, 0, 1, 1, 1, false);
  add(body, new THREE.BoxGeometry(0.5, 0.05, 0.34), M.ember, 0, 0.25, -0.08, 0, 0, 0, 1, 1, 1, false);
  // head
  const head = group(body, 0, 0.2, 0.72);
  add(head, new THREE.BoxGeometry(0.36, 0.32, 0.42), M.molten, 0, 0, 0.06, 0.08, 0, 0);
  const snout = add(head, new THREE.ConeGeometry(0.2, 0.52, 4), M.dark, 0, -0.05, 0.44, Math.PI / 2, Math.PI / 4, 0, 1, 1, 0.78);
  void snout;
  add(head, new THREE.BoxGeometry(0.3, 0.12, 0.3), M.dark, 0, -0.17, 0.26);
  add(head, new THREE.BoxGeometry(0.22, 0.07, 0.28), M.ember, 0, -0.06, 0.36, 0, 0, 0, 1, 1, 1, false);
  const jaw = group(head, 0, -0.16, 0.18);
  add(jaw, new THREE.BoxGeometry(0.26, 0.08, 0.36), M.dark, 0, 0, 0.16);
  for (let i = 0; i < 4; i++) { const s = i < 2 ? -1 : 1; add(jaw, new THREE.ConeGeometry(0.022, 0.1, 4), M.bone, s * 0.09, 0.07, 0.08 + (i % 2) * 0.16, 0, 0, 0, 1, 1, 1, false); }
  add(head, new THREE.OctahedronGeometry(0.042, 0), M.eye, -0.12, 0.06, 0.25, 0, 0, 0, 1.5, 0.7, 0.6, false);
  add(head, new THREE.OctahedronGeometry(0.042, 0), M.eye, 0.12, 0.06, 0.25, 0, 0, 0, 1.5, 0.7, 0.6, false);
  add(head, new THREE.ConeGeometry(0.07, 0.32, 4), M.rust, -0.14, 0.25, -0.06, -0.4, 0, 0.35);
  add(head, new THREE.ConeGeometry(0.07, 0.32, 4), M.rust, 0.14, 0.25, -0.06, -0.4, 0, -0.35);
  // tail
  const tail = group(body, 0, 0.12, -0.62);
  add(tail, new THREE.ConeGeometry(0.11, 0.7, 5), M.dark, 0, 0.12, -0.34, -1.15, 0, 0);
  add(tail, new THREE.ConeGeometry(0.08, 0.44, 5), M.eye, 0, 0.42, -0.76, -1.3, 0, 0, 1, 1, 1, false);
  // four legs
  const legs = [];
  for (const [lx, lz, front] of [[-0.27, 0.42, true], [0.27, 0.42, true], [-0.29, -0.44, false], [0.29, -0.44, false]]) {
    const leg = group(model, lx, 0.78, lz);
    add(leg, new THREE.CylinderGeometry(0.1, 0.115, 0.42, 5), M.body, 0, -0.2, 0, front ? -0.18 : 0.2, 0, 0);
    const shin = group(leg, 0, -0.4, front ? 0.08 : -0.08);
    add(shin, new THREE.CylinderGeometry(0.065, 0.08, 0.38, 5), M.dark, 0, -0.18, 0, front ? 0.18 : -0.2, 0, 0);
    add(shin, new THREE.BoxGeometry(0.2, 0.1, 0.28), M.rust, 0, -0.37, 0.05);
    leg.userData.shin = shin; legs.push(leg);
  }
  const ice = buildIce(M, root, 0.9, 6);
  return { kind: 4, root, model, torso: body, head, jaw, tail, legs, ice, phase: 0, body: M.body };
}

function buildWarden(M, base) {
  const root = new THREE.Group(); const model = group(root, 0, 0, 0);
  model.scale.setScalar(1.2);
  const legL = group(model, -0.5, 1.42, 0), legR = group(model, 0.5, 1.42, 0);
  for (const leg of [legL, legR]) {
    add(leg, new THREE.CylinderGeometry(0.28, 0.34, 0.6, 7), M.wardenSteel, 0, -0.3, 0);
    add(leg, new THREE.SphereGeometry(0.3, 7, 5), M.gold, 0, -0.62, 0.08, 0, 0, 0, 1.05, 0.8, 1.15);
    add(leg, new THREE.ConeGeometry(0.11, 0.42, 4), M.bone, 0, -0.58, 0.34, Math.PI / 2, 0, 0);
    add(leg, new THREE.BoxGeometry(0.62, 0.1, 0.16), M.gold, 0, -0.5, 0.36);
    const shin = group(leg, 0, -0.62, 0);
    add(shin, new THREE.CylinderGeometry(0.26, 0.34, 0.66, 7), M.wardenSteel, 0, -0.35, 0);
    add(shin, new THREE.BoxGeometry(0.58, 0.2, 0.76), M.dark, 0, -0.7, 0.12);
    add(shin, new THREE.BoxGeometry(0.64, 0.1, 0.2), M.gold, 0, -0.55, 0.44);
    add(shin, new THREE.BoxGeometry(0.2, 0.08, 0.24), M.eye, 0, -0.66, 0.5, 0, 0, 0, 1, 1, 1, false);
    leg.userData.shin = shin;
  }
  const torso = group(model, 0, 1.42, 0);
  add(torso, new THREE.BoxGeometry(1.3, 0.34, 0.8), M.dark, 0, 0.06, 0);
  add(torso, new THREE.BoxGeometry(1.44, 0.2, 0.9), M.gold, 0, 0.24, 0, 0, 0, 0, 1, 1, 1).castShadow = false;
  add(torso, new THREE.CylinderGeometry(0.86, 0.66, 1.16, 8), M.wardenSteel, 0, 0.74, 0, 0, Math.PI / 8, 0, 1, 1, 0.8);
  add(torso, new THREE.BoxGeometry(1.0, 0.42, 0.28), M.wardenSteel, 0, 0.86, 0.56, -0.06, 0, 0);
  add(torso, new THREE.BoxGeometry(0.64, 0.14, 0.32), M.gold, 0, 1.1, 0.58);
  add(torso, new THREE.BoxGeometry(0.12, 0.66, 0.34), M.bright, -0.36, 0.78, 0.58);
  add(torso, new THREE.BoxGeometry(0.12, 0.66, 0.34), M.bright, 0.36, 0.78, 0.58);
  add(torso, new THREE.TorusGeometry(0.27, 0.07, 6, 18), M.gold, 0, 0.68, 0.68);
  const core = add(torso, new THREE.OctahedronGeometry(0.2, 0), M.eye, 0, 0.68, 0.74, 0, 0, 0, 1, 1.35, 0.62, false);
  // thick fur mantle around the neck
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    add(torso, new THREE.SphereGeometry(0.22 + (i % 2) * 0.045, 6, 4), M.fur, Math.cos(a) * 0.66, 1.34 + (i % 2) * 0.05, Math.sin(a) * 0.45 - 0.04, 0, 0, 0, 1.15, 0.8, 1.05);
    add(torso, new THREE.ConeGeometry(0.1, 0.36, 4), M.fur, Math.cos(a) * 0.8, 1.24, Math.sin(a) * 0.56 - 0.04, Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9);
  }
  for (const s of [-1, 1]) add(torso, new THREE.BoxGeometry(0.42, 0.72, 0.12), M.rust, s * 0.4, -0.08, 0.5, 0.1, 0, s * -0.1);
  add(torso, new THREE.BoxGeometry(0.4, 0.86, 0.08), M.tabard, 0, -0.2, 0.56, 0.08, 0, 0);
  add(torso, new THREE.BoxGeometry(0.42, 0.08, 0.1), M.gold, 0, 0.06, 0.59, 0.08, 0, 0).castShadow = false;
  // tattered rear mantle
  for (const [sx, sr] of [[-0.5, 0.22], [0, 0], [0.5, -0.22]]) add(torso, new THREE.BoxGeometry(0.44, 1.25, 0.08), M.tabard, sx, 0.08, -0.62, -0.16, 0, sr);
  // pauldrons
  for (const s of [-1, 1]) {
    add(torso, new THREE.SphereGeometry(0.56, 8, 6), M.wardenSteel, s * 1.02, 1.05, 0, 0, 0, 0, 1.05, 0.82, 1.1);
    add(torso, new THREE.SphereGeometry(0.4, 7, 5), M.gold, s * 1.2, 0.84, 0, 0, 0, 0, 1.0, 0.66, 1.0);
    add(torso, new THREE.TorusGeometry(0.36, 0.07, 5, 14), M.gold, s * 1.06, 0.9, 0, Math.PI / 2, 0, 0);
    add(torso, new THREE.BoxGeometry(0.5, 0.14, 0.72), M.gold, s * 1.18, 1.32, 0, 0, 0, s * -0.35);
    // twin swept horns per shoulder (large + short)
    add(torso, new THREE.ConeGeometry(0.18, 0.88, 5), M.gold, s * 1.36, 1.56, -0.04, 0, 0, s * -0.62);
    add(torso, new THREE.ConeGeometry(0.13, 0.62, 5), M.bone, s * 1.74, 1.72, -0.04, 0, 0, s * -1.05);
    add(torso, new THREE.ConeGeometry(0.11, 0.48, 5), M.bone, s * 1.02, 1.56, -0.1, -0.25, 0, s * -0.3);
    add(torso, new THREE.ConeGeometry(0.09, 0.34, 4), M.bone, s * 0.86, 1.62, 0.12, 0.35, 0, s * -0.12);
  }
  const head = group(torso, 0, 1.68, 0.1);
  add(head, new THREE.CylinderGeometry(0.36, 0.4, 0.72, 8), M.wardenSteel, 0, 0.05, 0, 0, Math.PI / 8, 0);
  add(head, new THREE.BoxGeometry(0.56, 0.2, 0.24), M.bright, 0, 0.04, 0.28);
  add(head, new THREE.BoxGeometry(0.4, 0.07, 0.1), M.void, 0, 0.07, 0.41);
  add(head, new THREE.BoxGeometry(0.075, 0.055, 0.08), M.eye, -0.11, 0.07, 0.43, 0, 0, 0, 1, 1, 1, false);
  add(head, new THREE.BoxGeometry(0.075, 0.055, 0.08), M.eye, 0.11, 0.07, 0.43, 0, 0, 0, 1, 1, 1, false);
  add(head, new THREE.TorusGeometry(0.36, 0.065, 6, 14), M.gold, 0, 0.46, 0, Math.PI / 2, 0, 0);
  for (let i = 0; i < 6; i++) { const a = i * Math.PI * 2 / 6 + 0.3; const tall = i === 0 ? 0.5 : 0; add(head, new THREE.ConeGeometry(0.08, 0.46 + (i % 2) * 0.2 + tall, 4), i % 2 ? M.gold : M.bone, Math.cos(a) * 0.36, 0.6 + tall * 0.25, Math.sin(a) * 0.36, 0, 0, 0, 1, 1, 1); }
  // tall crown blade, brow horns and cheek guards
  add(head, new THREE.ConeGeometry(0.1, 0.92, 4), M.gold, 0, 1.02, -0.02);
  add(head, new THREE.BoxGeometry(0.6, 0.075, 0.1), M.gold, 0, 0.31, 0.36, 0.15, 0, 0).castShadow = false;
  for (const s of [-1, 1]) {
    add(head, new THREE.ConeGeometry(0.11, 0.66, 5), M.bone, s * 0.44, 0.4, -0.02, 0, 0, s * -1.12);
    add(head, new THREE.ConeGeometry(0.07, 0.38, 4), M.bone, s * 0.35, 0.12, -0.08, 0, 0, s * -1.28);
    add(head, new THREE.BoxGeometry(0.1, 0.44, 0.34), M.wardenSteel, s * 0.33, 0.0, 0.14, 0, 0, s * 0.06);
  }
  // left arm + tower shield
  const armL = group(torso, -1.0, 0.94, 0.04);
  add(armL, new THREE.CylinderGeometry(0.22, 0.26, 0.56, 7), M.dark, 0, -0.28, 0);
  const elbowL = group(armL, 0, -0.56, 0);
  add(elbowL, new THREE.CylinderGeometry(0.2, 0.25, 0.54, 7), M.wardenSteel, 0, -0.27, 0);
  add(elbowL, new THREE.BoxGeometry(0.44, 0.46, 0.5), M.rust, 0, -0.56, 0.04);
  const shield = group(elbowL, 0.0, -0.32, 0.5);
  // massive forward-facing tower shield with authored face art and glowing relic
  add(shield, new THREE.BoxGeometry(1.74, 2.5, 0.24), M.dark, 0, 0.05, 0);
  add(shield, new THREE.PlaneGeometry(1.62, 2.36), M.shieldWarden, 0, 0.05, 0.128, 0, 0, 0, 1, 1, 1, false);
  add(shield, new THREE.BoxGeometry(1.94, 0.16, 0.32), M.gold, 0, 1.3, 0);
  add(shield, new THREE.BoxGeometry(1.94, 0.16, 0.32), M.gold, 0, -1.2, 0);
  add(shield, new THREE.BoxGeometry(0.16, 2.66, 0.32), M.gold, -0.89, 0.05, 0);
  add(shield, new THREE.BoxGeometry(0.16, 2.66, 0.32), M.gold, 0.89, 0.05, 0);
  add(shield, new THREE.TorusGeometry(0.42, 0.07, 6, 20), M.gold, 0, 0.05, 0.19);
  add(shield, new THREE.OctahedronGeometry(0.34, 0), M.eye, 0, 0.05, 0.22, 0, 0, 0, 0.58, 1.05, 0.42, false);
  for (const [sx, sy] of [[-0.89, 1.3], [0.89, 1.3], [-0.89, -1.2], [0.89, -1.2]]) add(shield, new THREE.OctahedronGeometry(0.12, 0), M.gold, sx, sy, 0.18, 0, 0, 0, 1, 1, 0.6);
  for (const s of [-1, 1]) {
    add(shield, new THREE.ConeGeometry(0.16, 0.58, 4), M.bone, s * 1.02, 0.05, 0, 0, 0, s * -Math.PI / 2);
    add(shield, new THREE.TorusGeometry(0.33, 0.05, 5, 14), M.gold, 0, 0.72, 0.18, 0, 0, 0).castShadow = false;
  }
  // right arm + greatsword
  const armR = group(torso, 1.0, 0.94, 0.04);
  add(armR, new THREE.CylinderGeometry(0.22, 0.26, 0.56, 7), M.dark, 0, -0.28, 0);
  const elbowR = group(armR, 0, -0.56, 0);
  add(elbowR, new THREE.CylinderGeometry(0.2, 0.25, 0.54, 7), M.wardenSteel, 0, -0.27, 0);
  add(elbowR, new THREE.TorusGeometry(0.23, 0.06, 5, 12), M.gold, 0, -0.42, 0, Math.PI / 2, 0, 0);
  add(elbowR, new THREE.BoxGeometry(0.44, 0.46, 0.5), M.rust, 0, -0.56, 0.04);
  const sword = group(elbowR, 0, -0.58, 0.1);
  add(sword, new THREE.CylinderGeometry(0.075, 0.085, 0.92, 6), M.dark, 0, 0, 0.12, Math.PI / 2, 0, 0);
  add(sword, new THREE.SphereGeometry(0.15, 6, 5), M.gold, 0, 0, -0.38, 0, 0, 0, 1, 1, 1.2);
  add(sword, new THREE.BoxGeometry(1.1, 0.2, 0.2), M.gold, 0, 0, 0.62);
  add(sword, new THREE.ConeGeometry(0.15, 0.46, 4), M.bright, -0.66, 0, 0.62, 0, 0, Math.PI / 2);
  add(sword, new THREE.ConeGeometry(0.15, 0.46, 4), M.bright, 0.66, 0, 0.62, 0, 0, -Math.PI / 2);
  add(sword, new THREE.OctahedronGeometry(0.17, 0), M.gold, 0, 0, 0.63, 0, 0, 0, 1, 1.3, 0.7);
  add(sword, new THREE.OctahedronGeometry(0.1, 0), M.eye, 0, 0, 0.76, 0, 0, 0, 1, 1.45, 0.6, false);
  const blade = add(sword, new THREE.CylinderGeometry(0.07, 0.28, 3.3, 4), M.bright, 0, 0, 2.3, Math.PI / 2, Math.PI / 4, 0, 1, 1, 0.36);
  add(sword, new THREE.CylinderGeometry(0.04, 0.16, 3.05, 4), M.eye, 0, 0, 2.25, Math.PI / 2, Math.PI / 4, 0, 1, 1, 0.5, false);
  add(sword, new THREE.BoxGeometry(0.24, 0.24, 0.34), M.eye, 0, 0, 0.86, 0, 0, 0, 1, 1, 1, false);
  const ice = buildIce(M, root, 1.9, 9);
  return { kind: 5, root, model, torso, head, armL, elbowL, armR, elbowR, legL, legR, shield, sword, blade, core, ice, phase: 0, body: M.body };
}

function buildChorister(M, base) {
  const root = new THREE.Group(); const model = group(root, 0, 1.45, 0);
  model.scale.setScalar(1.24);
  // layered robe
  const robeOuter = add(model, new THREE.CylinderGeometry(0.24, 1.0, 2.15, 9, 3, true), M.clothPale, 0, -0.28, 0, 0, 0.2, 0, 1, 1, 0.86);
  robeOuter.material.side = THREE.DoubleSide;
  const robeMid = add(model, new THREE.CylinderGeometry(0.2, 0.86, 1.75, 8, 2, true), M.cloth, 0, -0.22, 0, 0, 0.55, 0, 1, 1, 0.84);
  robeMid.material.side = THREE.DoubleSide;
  add(model, new THREE.CylinderGeometry(0.14, 0.6, 2.1, 7, 2, true), M.void, 0, -0.3, 0, 0, 0, 0, 1, 1, 0.7).material.side = THREE.DoubleSide;
  // tattered hem shards
  for (let i = 0; i < 9; i++) { const a = i * Math.PI * 2 / 9 + 0.2; add(model, new THREE.ConeGeometry(0.17, 0.95, 4), M.clothPale, Math.cos(a) * 0.82, -1.45, Math.sin(a) * 0.72, Math.PI + 0.16 * Math.cos(a), a, 0.16 * Math.sin(a)); }
  // floating translucent over-veils that catch the light
  const veilOuter = add(model, new THREE.CylinderGeometry(0.52, 1.5, 2.5, 12, 1, true), M.veil, 0, -0.48, 0, 0, 0.35, 0, 1, 1, 0.9);
  veilOuter.renderOrder = 4; veilOuter.castShadow = false;
  const veilUpper = add(model, new THREE.CylinderGeometry(0.2, 0.95, 1.1, 10, 1, true), M.veil, 0, 0.32, 0, 0, 0.9, 0, 1, 1, 0.85);
  veilUpper.renderOrder = 4; veilUpper.castShadow = false;
  for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5 + 0.5; add(model, new THREE.PlaneGeometry(0.32, 1.9), M.veil, Math.cos(a) * 0.68, -0.35, Math.sin(a) * 0.62, 0.12 * Math.sin(a), -a + Math.PI / 2, 0.1 * Math.cos(a)).castShadow = false; }
  add(model, new THREE.TorusGeometry(0.44, 0.07, 6, 14), M.gold, 0, 0.72, 0, Math.PI / 2, 0, 0, 1, 0.86, 1);
  add(model, new THREE.SphereGeometry(0.4, 8, 5), M.clothPale, 0, 0.78, 0.02, 0, 0, 0, 1.2, 0.62, 0.96);
  add(model, new THREE.BoxGeometry(0.28, 0.5, 0.06), M.gold, 0, 0.22, 0.4);
  // halo rings behind
  const halo = group(model, 0, 1.3, -0.3);
  add(halo, new THREE.TorusGeometry(0.95, 0.045, 6, 30), M.eye, 0, 0, 0, 0, 0, 0, 1, 1, 1, false);
  add(halo, new THREE.TorusGeometry(0.72, 0.028, 5, 24), M.gold, 0, 0, 0.02, 0, 0, 0, 1, 1, 1, false);
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; add(halo, new THREE.ConeGeometry(0.045, 0.34, 4), M.bright, Math.cos(a) * 1.2, Math.sin(a) * 1.2, 0, 0, 0, Math.PI / 2 + a, 1, 1, 1, false); }
  const halo2 = group(model, 0, 1.0, 0.3);
  add(halo2, new THREE.TorusGeometry(1.3, 0.025, 5, 34), M.eye, 0, 0, 0, 1.15, 0.2, 0, 1, 1, 1, false);
  const halo3 = group(model, 0, 1.55, -0.44);
  add(halo3, new THREE.TorusGeometry(1.62, 0.018, 5, 40), M.gold, 0, 0, 0, 0.25, 0.35, 0, 1, 1, 1, false);
  add(halo3, new THREE.TorusGeometry(1.42, 0.014, 5, 36), M.eye, 0, 0, 0, -0.2, -0.5, 0, 1, 1, 1, false);
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; add(halo3, new THREE.ConeGeometry(0.035, 0.26, 4), M.bright, Math.cos(a) * 1.85, Math.sin(a) * 1.85, 0, 0, 0, Math.PI / 2 + a, 1, 1, 1, false); }
  // head: veil and void face
  const head = group(model, 0, 1.02, 0.02);
  add(head, new THREE.CylinderGeometry(0.2, 0.36, 0.62, 7), M.clothPale, 0, 0.06, -0.02, 0.06, 0.2, 0);
  add(head, new THREE.ConeGeometry(0.44, 1.05, 7), M.clothPale, 0, 0.22, -0.16, -0.44, 0, 0);
  add(head, new THREE.SphereGeometry(0.23, 8, 6), M.void, 0, 0.06, 0.2, 0, 0, 0, 0.84, 1.08, 0.66);
  add(head, new THREE.OctahedronGeometry(0.05, 0), M.eye, -0.08, 0.08, 0.34, 0, 0, 0, 1.6, 0.72, 0.5, false);
  add(head, new THREE.OctahedronGeometry(0.05, 0), M.eye, 0.08, 0.08, 0.34, 0, 0, 0, 1.6, 0.72, 0.5, false);
  add(head, new THREE.TorusGeometry(0.25, 0.035, 5, 16), M.gold, 0, 0.32, 0.04, 0.3, 0, 0);
  add(head, new THREE.ConeGeometry(0.075, 0.62, 5), M.gold, 0, 0.68, 0.02, -0.1, 0, 0);
  add(head, new THREE.ConeGeometry(0.14, 0.95, 5), M.clothPale, 0, 0.3, -0.34, -0.62, 0, 0);
  for (const s of [-1, 1]) add(head, new THREE.ConeGeometry(0.055, 0.46, 4), M.gold, s * 0.25, 0.52, -0.02, 0, 0, s * -0.52);
  // sleeves / arms
  const armL = group(model, -0.46, 0.64, 0.04);
  add(armL, new THREE.CylinderGeometry(0.08, 0.24, 0.72, 7, 1, true), M.clothPale, 0, -0.32, 0, 0, 0, -0.22).material.side = THREE.DoubleSide;
  const elbowL = group(armL, 0, -0.68, 0.04);
  add(elbowL, new THREE.CylinderGeometry(0.055, 0.12, 0.52, 6, 1, true), M.cloth, 0, -0.24, 0).material.side = THREE.DoubleSide;
  add(elbowL, new THREE.ConeGeometry(0.055, 0.24, 5), M.bone, 0, -0.5, 0.03, Math.PI, 0, 0);
  const armR = group(model, 0.46, 0.64, 0.04);
  add(armR, new THREE.CylinderGeometry(0.08, 0.24, 0.72, 7, 1, true), M.clothPale, 0, -0.32, 0, 0, 0, 0.22).material.side = THREE.DoubleSide;
  const elbowR = group(armR, 0, -0.68, 0.04);
  add(elbowR, new THREE.CylinderGeometry(0.055, 0.12, 0.52, 6, 1, true), M.cloth, 0, -0.24, 0).material.side = THREE.DoubleSide;
  add(elbowR, new THREE.ConeGeometry(0.055, 0.24, 5), M.bone, 0, -0.5, 0.03, Math.PI, 0, 0);
  // floating hymn stones + focus
  const stones = group(model, 0, 0.45, 0.5);
  for (let i = 0; i < 7; i++) {
    const a = i * Math.PI * 2 / 7 + 0.4;
    add(stones, new THREE.OctahedronGeometry(0.1 + (i % 2) * 0.03, 0), i % 3 === 0 ? M.gold : M.eye, Math.cos(a) * 0.58, Math.sin(i * 1.7) * 0.12, Math.sin(a) * 0.58, a, a * 2, 0, 1, 1.7, 1, false);
  }
  const focus = group(model, 0, 0.5, 0.62);
  const focusCore = add(focus, new THREE.OctahedronGeometry(0.18, 0), M.orb, 0, 0, 0, 0, 0, 0, 1, 1.5, 0.8, false);
  const focusRing = add(focus, new THREE.TorusGeometry(0.3, 0.032, 5, 20), M.eye, 0, 0, 0, 0.8, 0.3, 0, 1, 1, 1, false);
  add(focus, new THREE.TorusGeometry(0.4, 0.022, 5, 22), M.gold, 0, 0, 0, 0.2, 1.1, 0, 1, 1, 1, false);
  const ice = buildIce(M, root, 1.7, 8);
  return { kind: 6, root, model, torso: model, head, armL, elbowL, armR, elbowR, halo, halo2, halo3, stones, focus, focusCore, focusRing, ice, phase: 0, body: M.body };
}

function buildRegent(M, base) {
  const root = new THREE.Group(); const model = group(root, 0, 0, 0);
  model.scale.setScalar(1.26);
  const legL = group(model, -0.54, 1.52, 0), legR = group(model, 0.54, 1.52, 0);
  for (const leg of [legL, legR]) {
    add(leg, new THREE.CylinderGeometry(0.29, 0.36, 0.66, 7), M.molten, 0, -0.33, 0);
    add(leg, new THREE.SphereGeometry(0.32, 7, 5), M.gold, 0, -0.68, 0.08, 0, 0, 0, 1.05, 0.82, 1.15);
    add(leg, new THREE.ConeGeometry(0.12, 0.42, 4), M.bone, 0, -0.64, 0.36, Math.PI / 2, 0, 0);
    const shin = group(leg, 0, -0.68, 0);
    add(shin, new THREE.CylinderGeometry(0.27, 0.36, 0.72, 7), M.molten, 0, -0.36, 0);
    add(shin, new THREE.BoxGeometry(0.62, 0.22, 0.86), M.dark, 0, -0.74, 0.14);
    add(shin, new THREE.BoxGeometry(0.7, 0.1, 0.22), M.gold, 0, -0.58, 0.48);
    add(shin, new THREE.BoxGeometry(0.22, 0.09, 0.2), M.ember, 0, -0.46, 0.34, 0.3, 0, 0, 1, 1, 1, false);
    add(shin, new THREE.ConeGeometry(0.09, 0.34, 4), M.bone, 0.3, -0.72, 0.5, Math.PI / 2, 0, -0.3);
    add(shin, new THREE.ConeGeometry(0.09, 0.34, 4), M.bone, -0.3, -0.72, 0.5, Math.PI / 2, 0, 0.3);
    leg.userData.shin = shin;
  }
  const torso = group(model, 0, 1.52, 0);
  add(torso, new THREE.BoxGeometry(1.34, 0.36, 0.84), M.dark, 0, 0.06, 0);
  add(torso, new THREE.BoxGeometry(1.5, 0.22, 0.94), M.gold, 0, 0.26, 0).castShadow = false;
  add(torso, new THREE.CylinderGeometry(0.92, 0.7, 1.22, 8), M.molten, 0, 0.8, 0, 0, Math.PI / 8, 0, 1, 1, 0.82);
  add(torso, new THREE.BoxGeometry(1.05, 0.46, 0.3), M.molten, 0, 0.92, 0.58, -0.06, 0, 0);
  // glowing chest furnace
  const core = add(torso, new THREE.OctahedronGeometry(0.2, 0), M.ember, 0, 0.72, 0.76, 0, 0, 0, 1, 1.3, 0.55, false);
  for (let i = -1; i <= 1; i++) add(torso, new THREE.BoxGeometry(0.08, 0.46, 0.08), M.ember, i * 0.26, 0.72, 0.74, 0, 0, i * -0.2, 1, 1, 1, false);
  for (const s of [-1, 1]) add(torso, new THREE.BoxGeometry(0.44, 0.78, 0.13), M.rust, s * 0.42, -0.06, 0.53, 0.1, 0, s * -0.1);
  add(torso, new THREE.BoxGeometry(0.42, 0.88, 0.11), M.tabard, 0, -0.14, 0.6, 0.08, 0, 0);
  add(torso, new THREE.TorusGeometry(0.38, 0.07, 6, 20), M.gold, 0, 0.72, 0.63, 0, 0, 0);
  for (const [sx, sr] of [[-0.62, 0.28], [-0.2, 0.08], [0.24, -0.1], [0.64, -0.3]]) add(torso, new THREE.BoxGeometry(0.46, 1.36, 0.09), M.cloth, sx, 0.08, -0.66, -0.18, 0, sr);
  // pauldrons + furnace stacks
  for (const s of [-1, 1]) {
    add(torso, new THREE.SphereGeometry(0.62, 8, 6), M.molten, s * 1.08, 1.12, 0, 0, 0, 0, 1.05, 0.84, 1.1);
    add(torso, new THREE.SphereGeometry(0.44, 7, 5), M.rust, s * 1.26, 0.9, 0, 0, 0, 0, 1.0, 0.7, 1.02);
    add(torso, new THREE.TorusGeometry(0.38, 0.075, 6, 14), M.gold, s * 1.1, 0.96, 0, Math.PI / 2, 0, 0);
    add(torso, new THREE.CylinderGeometry(0.16, 0.2, 0.66, 6), M.rust, s * 0.92, 1.62, -0.28, -0.2, 0, s * -0.18);
    add(torso, new THREE.CylinderGeometry(0.17, 0.17, 0.08, 6), M.ember, s * 0.98, 1.95, -0.36, 0, 0, 0, 1, 1, 1, false);
    add(torso, new THREE.ConeGeometry(0.17, 0.8, 5), M.bone, s * 1.44, 1.6, -0.02, 0, 0, s * -0.62);
    add(torso, new THREE.ConeGeometry(0.12, 0.5, 5), M.bone, s * 1.12, 1.66, -0.1, -0.25, 0, s * -0.32);
  }
  // crowned head
  const head = group(torso, 0, 1.8, 0.12);
  add(head, new THREE.CylinderGeometry(0.35, 0.4, 0.68, 8), M.dark, 0, 0.04, 0, 0, Math.PI / 8, 0);
  add(head, new THREE.BoxGeometry(0.54, 0.2, 0.26), M.rust, 0, 0.03, 0.28);
  add(head, new THREE.BoxGeometry(0.38, 0.075, 0.1), M.void, 0, 0.07, 0.41);
  add(head, new THREE.BoxGeometry(0.08, 0.06, 0.085), M.ember, -0.11, 0.07, 0.43, 0, 0, 0, 1, 1, 1, false);
  add(head, new THREE.BoxGeometry(0.08, 0.06, 0.085), M.ember, 0.11, 0.07, 0.43, 0, 0, 0, 1, 1, 1, false);
  add(head, new THREE.BoxGeometry(0.06, 0.34, 0.1), M.ember, 0, -0.08, 0.42, 0.2, 0, 0, 1, 1, 1, false);
  add(head, new THREE.TorusGeometry(0.37, 0.075, 6, 16), M.gold, 0, 0.46, 0, Math.PI / 2, 0, 0);
  for (let i = 0; i < 9; i++) {
    const a = i * Math.PI * 2 / 9 + 0.2;
    const h = i === 0 ? 1.1 : 0.42 + (i % 3) * 0.16;
    add(head, new THREE.ConeGeometry(i === 0 ? 0.11 : 0.085, h, 4), i % 2 ? M.gold : M.ember, Math.cos(a) * 0.37, 0.54 + h * 0.35, Math.sin(a) * 0.37, 0, 0, 0, 1, 1, 1, i % 2 === 0 ? false : true);
  }
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + 0.5; add(head, new THREE.OctahedronGeometry(0.05, 0), M.ember, Math.cos(a) * 0.43, 0.44, Math.sin(a) * 0.43, 0, 0, 0, 1, 1.5, 0.7, false); }
  add(head, new THREE.ConeGeometry(0.11, 0.62, 5), M.bone, -0.38, 0.36, -0.02, 0, 0, 0.9);
  add(head, new THREE.ConeGeometry(0.11, 0.62, 5), M.bone, 0.38, 0.36, -0.02, 0, 0, -0.9);
  // left arm + magma gauntlet
  const armL = group(torso, -1.06, 1.0, 0.04);
  add(armL, new THREE.CylinderGeometry(0.24, 0.28, 0.58, 7), M.dark, 0, -0.29, 0);
  const elbowL = group(armL, 0, -0.58, 0);
  add(elbowL, new THREE.CylinderGeometry(0.22, 0.27, 0.56, 7), M.molten, 0, -0.28, 0);
  add(elbowL, new THREE.BoxGeometry(0.5, 0.5, 0.54), M.rust, 0, -0.6, 0.04);
  add(elbowL, new THREE.SphereGeometry(0.26, 6, 5), M.rust, 0, -0.86, 0.06, 0, 0, 0, 1.05, 0.9, 1.1);
  add(elbowL, new THREE.OctahedronGeometry(0.15, 0), M.ember, 0, -0.86, 0.24, 0, 0, 0, 1, 1, 0.6, false);
  // right arm + greatsword
  const armR = group(torso, 1.06, 1.0, 0.04);
  add(armR, new THREE.CylinderGeometry(0.24, 0.28, 0.58, 7), M.dark, 0, -0.29, 0);
  const elbowR = group(armR, 0, -0.58, 0);
  add(elbowR, new THREE.CylinderGeometry(0.22, 0.27, 0.56, 7), M.molten, 0, -0.28, 0);
  add(elbowR, new THREE.TorusGeometry(0.25, 0.065, 5, 12), M.gold, 0, -0.44, 0, Math.PI / 2, 0, 0);
  add(elbowR, new THREE.BoxGeometry(0.5, 0.5, 0.54), M.rust, 0, -0.6, 0.04);
  const sword = group(elbowR, 0, -0.62, 0.1);
  add(sword, new THREE.CylinderGeometry(0.08, 0.09, 1.0, 6), M.dark, 0, 0, 0.1, Math.PI / 2, 0, 0);
  add(sword, new THREE.SphereGeometry(0.16, 6, 5), M.gold, 0, 0, -0.42, 0, 0, 0, 1, 1, 1.2);
  add(sword, new THREE.BoxGeometry(1.24, 0.22, 0.22), M.gold, 0, 0, 0.62);
  add(sword, new THREE.ConeGeometry(0.16, 0.52, 4), M.ember, -0.74, 0, 0.62, 0, 0, Math.PI / 2, 1, 1, 1, false);
  add(sword, new THREE.ConeGeometry(0.16, 0.52, 4), M.ember, 0.74, 0, 0.62, 0, 0, -Math.PI / 2, 1, 1, 1, false);
  add(sword, new THREE.CylinderGeometry(0.085, 0.32, 3.56, 4), M.molten, 0, 0, 2.42, Math.PI / 2, Math.PI / 4, 0, 1, 1, 0.34);
  const bladeCore = add(sword, new THREE.CylinderGeometry(0.05, 0.2, 3.3, 4), M.ember, 0, 0, 2.38, Math.PI / 2, Math.PI / 4, 0, 1, 1, 0.5, false);
  add(sword, new THREE.BoxGeometry(0.32, 0.32, 0.38), M.ember, 0, 0, 0.88, 0, 0, 0, 1, 1, 1, false);
  add(sword, new THREE.BoxGeometry(0.5, 0.12, 0.34), M.gold, 0, 0, 0.62, 0, 0, 0, 1, 1, 1).castShadow = false;
  add(sword, new THREE.OctahedronGeometry(0.25, 0), M.gold, 0, 0, 0.6, 0, 0, 0, 1, 1, 0.7);
  const ice = buildIce(M, root, 2.0, 9);
  return { kind: 7, root, model, torso, head, armL, elbowL, armR, elbowR, legL, legR, sword, bladeCore, core, ice, phase: 0, body: M.body };
}

function buildIce(M, root, radius, count) {
  const g = new THREE.Group(); g.visible = false; root.add(g);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + i * 0.9, r = radius * (0.55 + (i % 3) * 0.18);
    const h = 0.4 + (i % 3) * 0.26 + radius * 0.18;
    add(g, new THREE.ConeGeometry(0.11 + (i % 2) * 0.04, h, 5), M.ice, Math.cos(a) * r, h * 0.4, Math.sin(a) * r, Math.sin(a) * 0.45, a, -Math.cos(a) * 0.45, 1, 1, 1, false);
  }
  return g;
}

const ENEMY_COLORS = [
  { body: 0x3a3f36, glow: [2.4, 0.42, 0.24], cloth: 0x5a1a1c, dot: [2.2, 0.4, 0.18] },
  { body: 0x2d2142, glow: [0.55, 2.1, 2.2], cloth: 0x3a1f5e, dot: [0.5, 1.9, 2.0] },
  { body: 0x3c2c2c, glow: [2.6, 0.72, 0.18], cloth: 0x6e1a1a, dot: [2.4, 0.66, 0.16] },
  { body: 0x34414f, glow: [1.5, 2.25, 2.2], cloth: 0x1b3a52, bodyTexture: 'steel', dot: [1.3, 2.0, 2.0] },
  { body: 0x4a2a20, glow: [2.75, 0.86, 0.22], cloth: 0x6b2214, dot: [2.5, 0.8, 0.2] },
  { body: 0x33414f, glow: [1.35, 2.25, 2.35], cloth: 0x243f58, bodyTexture: 'teal', clothEmissive: 0x07141c, dot: [1.2, 2.0, 2.1] },
  { body: 0x6e6688, glow: [1.5, 1.05, 2.75], cloth: 0x40305c, clothPale: 0xd8d6ee, clothEmissive: 0x1a1636, dot: [1.35, 0.95, 2.5] },
  { body: 0x2b1d1a, glow: [2.9, 0.95, 0.22], cloth: 0x8f1f18, bodyTexture: 'molten', clothEmissive: 0x2a0705, dot: [2.6, 0.85, 0.2] },
];

const ENEMY_BUILDERS = [buildThrall, buildHexer, buildBrute, buildVowguard, buildHound, buildWarden, buildChorister, buildRegent];

// ---------------------------------------------------------------- authored enemy GLB cache
const ENEMY_MODEL_NAMES = ['thrall', 'hexer', 'brute', 'vowguard', 'hound', 'warden', 'chorister', 'regent'];
const ENEMY_TINT = [['Body'], ['Cloth'], ['Body'], ['Steel', 'ArmorDark'], ['Hide'], ['Teal'], ['Robe'], ['Iron']];
const ENEMY_BOB = [0.6, 1.0, 0.9, 0.8, 0.7, 1.55, 1.6, 1.55];
const ENEMY_MODELS = {};
let ENEMY_ENV = null;
const _eQ = new THREE.Quaternion();
// Warm fresnel rim for authored GLB characters so dark armor reads against the arena floor.
const RIM_COLOR = new THREE.Color(1.0, 0.68, 0.42);
function addRim(mat, strength = 0.62, power = 2.4) {
  if (!mat || mat.userData._rim) return;
  mat.userData._rim = true;
  const c = RIM_COLOR, st = strength, pw = power;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: c };
    shader.uniforms.uRimStrength = { value: st };
    shader.uniforms.uRimPower = { value: pw };
    shader.fragmentShader = 'uniform vec3 uRimColor; uniform float uRimStrength; uniform float uRimPower;\n' + shader.fragmentShader.replace('#include <opaque_fragment>', `{
      float rimF = pow(1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), uRimPower);
      outgoingLight += uRimColor * rimF * uRimStrength;
    }
    #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'ember-rim';
  mat.needsUpdate = true;
}
const RIM_EXCLUDE = new Set(['Void', 'Glow', 'GlowEye', 'GlowHot', 'Star', 'Ember', 'EmberHot', 'Blade', 'Blade_Steel', 'Veil', 'Ice']);

// ---------------------------------------------------------------- enemy rig (pool slot, bodies built on demand)
export class EnemyRig {
  static async loadModels(renderer, env) {
    ENEMY_ENV = env || null;
    const loader = new GLTFLoader();
    let ok = 0;
    for (let k = 0; k < ENEMY_MODEL_NAMES.length; k++) {
      const name = ENEMY_MODEL_NAMES[k];
      try {
        const gltf = await new Promise((res, rej) => loader.load('assets/models/' + name + '.glb', res, undefined, rej));
        ENEMY_MODELS[k] = { name, scene: gltf.scene };
        ok++;
      } catch (err) {
        console.warn('enemy model failed to load:', name, err);
      }
    }
    return ok;
  }
  constructor(scene, index) {
    this.scene = scene; this.index = index;
    this.bodies = [];
    this.activeKind = -1; this.yaw = 0; this.phase = 0; this.prev = [0, 0]; this.hasPrev = false; this.dyingSpin = 0;
    // Rig 0 builds every kind up front so their materials/pipelines warm under the boot overlay.
    if (index === 0) for (let k = 0; k < 8; k++) this._body(k);
  }
  _body(k) {
    if (this.bodies[k]) return this.bodies[k];
    const c = ENEMY_COLORS[k] || ENEMY_COLORS[0];
    const M = makeEnemyMaterials(c.body, c.glow, c.cloth, { clothEmissive: c.clothEmissive, clothPale: c.clothPale, bodyTexture: c.bodyTexture });
    const b = ENEMY_BUILDERS[k](M, k);
    b.matSet = M; b.baseEmissive = new THREE.Color(0x000000); b.root.visible = false; this.scene.add(b.root);
    if (ENEMY_MODELS[k]) this._attachAuthored(k, b);
    this.bodies[k] = b;
    return b;
  }
  _attachAuthored(k, b) {
    const tpl = ENEMY_MODELS[k]; if (!tpl) return;
    const model = cloneSkinned(tpl.scene);
    const seen = new Map(); const mats = {};
    model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false;
        const src = o.material; let cm = seen.get(src);
        if (!cm) {
          cm = src.clone(); seen.set(src, cm);
          if (ENEMY_ENV) { cm.envMap = ENEMY_ENV; cm.envMapIntensity = 0.9; }
          if (cm.name === 'Veil') { cm.transparent = true; cm.opacity = 0.24; cm.depthWrite = false; cm.side = THREE.DoubleSide; }
          if (['Gold', 'GoldDark', 'Blade', 'Steel', 'Teal', 'Iron', 'IronEdge', 'ArmorDark', 'Hide', 'Bone'].includes(cm.name)) cm.envMapIntensity = 1.08;
          // large boss glow surfaces bloom into white blobs at gameplay distance; keep the accents, tame the body
          if (k >= 5 && (cm.name === 'Glow' || cm.name === 'GlowHot' || cm.name === 'Star')) cm.emissiveIntensity *= 0.55;
          cm.needsUpdate = true;
        }
        if (!RIM_EXCLUDE.has(cm.name)) addRim(cm, 0.66, 2.3);
        o.material = cm; if (cm.name) mats[cm.name] = cm;
      }
    });
    const raw = {}; model.traverse((o) => { if (o.isBone) raw[o.name] = o; });
    const bones = {}; const baseQuat = {};
    for (const key in raw) {
      bones[key] = raw[key]; baseQuat[key] = raw[key].quaternion.clone();
      const m = key.match(/^(.*?)([LR])$/);
      if (m) { const dot = m[1] + '.' + m[2]; bones[dot] = raw[key]; baseQuat[dot] = raw[key].quaternion.clone(); }
    }
    const root = new THREE.Group(); root.add(model);
    const baseScale = k === 5 ? 1.45 : k === 6 ? 1.3 : k === 7 ? 1.42 : (k === 2 ? 1.18 : 1.0);
    root.scale.setScalar(baseScale);
    b.root.add(root); b.model.visible = false;
    const tint = [];
    for (const nm of (ENEMY_TINT[k] || [])) if (mats[nm]) tint.push(mats[nm]);
    b.authored = { root, model, bones, baseQuat, mats, tint, kind: k, bob: ENEMY_BOB[k] || 1.0, baseScale };
  }
  _tintAuthored(A, e, time) {
    const flashK = clamp(e.flash / 0.14, 0, 1);
    for (const m of A.tint) {
      if (flashK > 0.02) { m.emissive.setRGB(0.9, 0.38, 0.2); m.emissiveIntensity = 0.5 * flashK; }
      else if (e.freeze > 0.02) { m.emissive.setRGB(0.28, 0.58, 1.0); m.emissiveIntensity = 0.55 + 0.14 * Math.sin(time * 9 + this.index); }
      else if (e.chill > 0.02) { m.emissive.setRGB(0.2, 0.48, 0.9); m.emissiveIntensity = 0.3; }
      else if (e.shock > 0.02) { m.emissive.setRGB(0.32, 0.4, 0.95); m.emissiveIntensity = 0.25 + 0.14 * Math.sin(time * 26 + this.index * 2.1); }
      else { m.emissive.setRGB(0, 0, 0); m.emissiveIntensity = 0; }
    }
  }
  _updateAuthored(b, e, time, dt, moving) {
    const A = b.authored, B = A.bones, k = e.kind, idx = this.index * 0.73 + 0.4;
    for (const key in B) B[key].quaternion.copy(A.baseQuat[key]);
    for (const key of ['orb', 'focus', 'halo', 'stones']) if (B[key]) B[key].scale.set(1, 1, 1);
    A.root.position.set(0, 0, 0); A.root.rotation.set(0, 0, 0); A.root.scale.setScalar(A.baseScale);
    if (e.state === 3) return;
    const add = (bone, axis, ang) => {
      const bb = B[bone]; if (!bb || Math.abs(ang) < 1e-4) return;
      _eQ.setFromAxisAngle(axis === 'x' ? _axX : axis === 'y' ? _axY : _axZ, ang);
      bb.quaternion.premultiply(_eQ);
    };
    const s = A.bob;
    let bob = 0, pitch = 0, roll = 0;
    const windDur = [0.46, 0.58, 0.92, 0.55, 0.55, 0.72, 0.85, 0.92][k] || 0.5;
    const strDur = [0.55, 0.38, 0.62, 0.62, 0.5, 0.52, 0.52, 0.55][k] || 0.5;
    const p = clamp(e.aiT / (e.aiState === 1 ? windDur : strDur), 0, 1);
    const wind = e.aiState === 1 ? easeOut(p) : 0;
    const strike = e.aiState === 2 ? (1 - Math.pow(1 - clamp(p / 0.3, 0, 1), 2)) * (1 - smooth(clamp((p - 0.62) / 0.38, 0, 1))) : 0;
    const walk = (e.aiState === 0 && moving > 0.15) ? clamp(moving / 2.2, 0, 1) : 0;
    if (k === 1) {
      // Hexer: floating caster cradling the orb
      bob = Math.sin(time * 1.9 + idx) * 0.07 * s;
      add('spine', 'x', Math.sin(time * 1.2 + idx) * 0.03);
      add('head', 'y', Math.sin(time * 0.7 + idx) * 0.12);
      add('hips', 'z', Math.sin(time * 0.9 + idx) * 0.02);
      add('upper_arm.L', 'x', -0.55 * wind - 0.25 * strike + 0.04 * Math.sin(time * 1.6 + idx));
      add('upper_arm.R', 'x', -0.55 * wind - 0.25 * strike - 0.04 * Math.sin(time * 1.6 + idx));
      add('forearm.L', 'x', -0.16 * wind - 0.08 * strike); add('forearm.R', 'x', -0.16 * wind - 0.08 * strike);
      add('chest', 'x', -0.08 * wind + 0.15 * strike);
      if (B.orb) { B.orb.scale.setScalar(1 + 0.1 * Math.sin(time * 5 + idx) + 0.2 * wind + 0.25 * strike); add('orb', 'y', time * 0.8); }
    } else if (k === 6) {
      // Chorister: floating astral priest
      bob = Math.sin(time * 1.4 + idx) * 0.11 * s;
      add('spine', 'x', 0.02 * Math.sin(time * 1.1 + idx));
      add('chest', 'z', 0.015 * Math.sin(time * 0.8 + idx));
      add('head', 'y', Math.sin(time * 0.6 + idx) * 0.14);
      add('head', 'x', -0.08 * wind + 0.1 * strike);
      add('halo', 'y', time * 0.25 + e.phase * 0.4);
      add('stones', 'y', time * 0.5);
      add('focus', 'y', time * 1.2);
      if (B.focus) B.focus.scale.setScalar(1 + 0.1 * Math.sin(time * 4 + idx) + 0.22 * wind + 0.28 * strike);
      add('upper_arm.L', 'x', -0.45 * wind - 0.5 * strike - 0.05 * Math.sin(time * 1.3 + idx));
      add('upper_arm.R', 'x', -0.45 * wind - 0.5 * strike + 0.05 * Math.sin(time * 1.3 + idx));
      add('forearm.L', 'x', -0.25 * wind - 0.28 * strike); add('forearm.R', 'x', -0.25 * wind - 0.28 * strike);
      add('spine', 'x', -0.10 * wind + 0.12 * strike);
    } else if (k === 4) {
      // Cinderhound: quadruped
      const ph = this.phase + idx;
      bob = Math.sin(time * 2.2 + idx) * 0.015;
      add('tail_1', 'y', Math.sin(time * 3.0 + idx) * 0.28); add('tail_2', 'y', Math.sin(time * 3.0 + idx - 0.7) * 0.36); add('tail_3', 'y', Math.sin(time * 3.0 + idx - 1.4) * 0.42);
      add('head', 'y', Math.sin(time * 1.1 + idx) * 0.12); add('head', 'x', -0.08 * wind + 0.16 * strike);
      add('neck', 'x', -0.06 * wind + 0.1 * strike);
      add('jaw', 'x', 0.06 + 0.05 * Math.sin(time * 1.7 + idx) + 0.5 * wind + 0.35 * strike);
      pitch = -0.14 * wind + 0.17 * strike; bob += (-0.06 * wind + 0.05 * strike) * s;
      const sw = Math.sin(ph) * 0.55 * walk;
      add('leg_FL', 'x', -sw + 0.35 * wind - 0.35 * strike); add('leg_BR', 'x', -sw - 0.15 * wind + 0.2 * strike);
      add('leg_FR', 'x', sw + 0.35 * wind - 0.35 * strike); add('leg_BL', 'x', sw - 0.15 * wind + 0.2 * strike);
      bob += Math.abs(Math.cos(ph)) * 0.03 * walk;
      if (walk > 0) add('body', 'x', 0.03 * Math.sin(ph * 2) * walk);
    } else {
      // grounded humanoids: thrall(0), brute(2), vowguard(3), warden(5), regent(7)
      const ph = this.phase + idx;
      add('spine', 'x', 0.02 * Math.sin(time * 2.0 + idx));
      add('head', 'y', Math.sin(time * 0.8 + idx) * 0.08);
      add('upper_arm.R', 'x', 0.03 * Math.sin(time * 1.4 + idx));
      add('upper_arm.L', 'x', -0.03 * Math.sin(time * 1.4 + idx));
      if (k >= 5) {
        add('cape_1', 'x', 0.04 + 0.05 * Math.sin(time * 1.5 + idx) + 0.10 * walk - 0.08 * wind + 0.18 * strike);
        add('cape_2', 'x', 0.06 * Math.sin(time * 1.5 + idx - 0.6) + 0.16 * walk - 0.12 * wind + 0.24 * strike);
      }
      if (walk > 0) {
        const sw = Math.sin(ph) * walk;
        add('thigh.L', 'x', -sw * 0.55); add('thigh.R', 'x', sw * 0.55);
        add('shin.L', 'x', Math.max(0, -Math.cos(ph)) * 0.65 * walk); add('shin.R', 'x', Math.max(0, Math.cos(ph)) * 0.65 * walk);
        add('upper_arm.L', 'x', sw * 0.35); add('upper_arm.R', 'x', -sw * 0.22);
        bob += Math.abs(Math.cos(ph)) * 0.06 * walk * s;
      }
      if (k === 0) {
        add('spine', 'x', -0.12 * wind + 0.22 * strike); add('chest', 'y', 0.35 * wind - 0.45 * strike);
        add('upper_arm.R', 'x', -1.1 * wind + 0.9 * strike); add('forearm.R', 'x', -0.25 * wind + 0.25 * strike);
        add('upper_arm.L', 'x', 0.3 * wind - 0.5 * strike);
        add('thigh.L', 'x', -0.25 * strike); add('shin.L', 'x', 0.3 * strike);
      } else if (k === 2) {
        add('spine', 'x', -0.18 * wind + 0.32 * strike);
        add('upper_arm.R', 'x', -1.5 * wind + 0.95 * strike); add('upper_arm.L', 'x', -1.4 * wind + 0.9 * strike);
        add('forearm.R', 'x', -0.3 * wind + 0.2 * strike); add('forearm.L', 'x', -0.3 * wind + 0.2 * strike);
        add('chest', 'y', 0.2 * wind - 0.25 * strike);
        add('thigh.L', 'x', -0.2 * strike); add('shin.L', 'x', 0.25 * strike);
      } else if (k === 3) {
        add('chest', 'y', 0.3 * wind - 0.4 * strike);
        add('upper_arm.R', 'x', -0.95 * wind + 0.8 * strike); add('forearm.R', 'x', -0.2 * wind + 0.18 * strike);
        add('upper_arm.L', 'x', -0.1 * wind + 0.25 * strike); add('forearm.L', 'x', 0.05 * wind - 0.1 * strike);
        add('spine', 'x', -0.08 * wind + 0.16 * strike);
      } else if (k === 5) {
        add('spine', 'x', -0.10 * wind + 0.2 * strike); add('chest', 'y', 0.34 * wind - 0.5 * strike);
        add('upper_arm.R', 'x', -1.15 * wind + 0.9 * strike); add('forearm.R', 'x', -0.32 * wind + 0.26 * strike);
        add('upper_arm.L', 'x', -0.25 * wind + 0.1 * strike); add('forearm.L', 'x', -0.2 * wind);
        add('head', 'x', 0.05 * wind - 0.1 * strike);
        pitch += 0.1 * strike; bob += (-0.04 * wind + 0.05 * strike) * s;
      } else if (k === 7) {
        add('spine', 'x', -0.12 * wind + 0.22 * strike); add('chest', 'y', 0.4 * wind - 0.55 * strike);
        add('upper_arm.R', 'x', -1.35 * wind + 1.0 * strike); add('upper_arm.R', 'y', 0.18 * wind - 0.25 * strike);
        add('forearm.R', 'x', -0.3 * wind + 0.25 * strike);
        add('upper_arm.L', 'x', 0.3 * wind - 0.1 * strike); add('forearm.L', 'x', -0.25 * wind);
        pitch += 0.1 * strike; bob += (-0.05 * wind + 0.06 * strike) * s;
      }
    }
    A.root.position.y = bob; A.root.rotation.x = pitch; A.root.rotation.z = roll;
  }
  reset() { for (const b of this.bodies) { if (b) b.root.visible = false; } this.activeKind = -1; this.hasPrev = false; }
  update(dt, time, e, px, pz, hitstopDt) {
    if (e.state === 0 || e.kind > 7) {
      if (this.activeKind >= 0 && this.bodies[this.activeKind]) this.bodies[this.activeKind].root.visible = false;
      this.activeKind = -1; this.hasPrev = false; return;
    }
    if (e.state === 1) { // spawn telegraph: hide body
      if (this.activeKind >= 0 && this.bodies[this.activeKind]) this.bodies[this.activeKind].root.visible = false;
      return;
    }
    if (this.activeKind !== e.kind) {
      if (this.activeKind >= 0 && this.bodies[this.activeKind]) this.bodies[this.activeKind].root.visible = false;
      this.activeKind = e.kind; this.yaw = yawOf(e.yawX, e.yawZ); this.phase = 0; this.hasPrev = false;
    }
    const b = this._body(e.kind);
    b.root.visible = true;
    const root = b.root;
    // facing: bosses and shield-bearers use their simulation yaw; chasers face the player
    const boss = e.kind >= 5, guard = e.kind === 3;
    let want = this.yaw;
    if (e.state === 2) {
      if (boss || guard) { if (Math.hypot(e.yawX, e.yawZ) > 0.05) want = Math.atan2(e.yawX, e.yawZ); }
      else if (e.aiState === 0) { const tx = px - e.x, tz = pz - e.z; if (Math.hypot(tx, tz) > 0.05) want = Math.atan2(tx, tz); }
      else if (Math.hypot(e.yawX, e.yawZ) > 0.05) want = Math.atan2(e.yawX, e.yawZ);
    }
    const turn = boss ? 7 : (guard ? 8 : (e.aiState === 0 ? 9 : 20));
    this.yaw = angleLerp(this.yaw, want, 1 - Math.exp(-turn * Math.max(dt, 0.001)));
    root.rotation.y = this.yaw;
    root.position.x = e.x; root.position.z = e.z;
    const moving = this.hasPrev ? Math.hypot(e.x - this.prev[0], e.z - this.prev[1]) / Math.max(dt, 0.001) : 0;
    this.prev[0] = e.x; this.prev[1] = e.z; this.hasPrev = true;

    // material tint: hit flash > freeze > chill > shock > normal
    const flashK = clamp(e.flash / 0.14, 0, 1);
    const mat = b.matSet.body;
    if (flashK > 0.02) { mat.emissive.setRGB(0.9, 0.38, 0.2); mat.emissiveIntensity = 0.42 * flashK; }
    else if (e.freeze > 0.02) { mat.emissive.setRGB(0.28, 0.58, 1.0); mat.emissiveIntensity = 0.5 + 0.14 * Math.sin(time * 9 + this.index); }
    else if (e.chill > 0.02) { mat.emissive.setRGB(0.2, 0.48, 0.9); mat.emissiveIntensity = 0.22; }
    else if (e.shock > 0.02) { mat.emissive.setRGB(0.32, 0.4, 0.95); mat.emissiveIntensity = 0.2 + 0.14 * Math.sin(time * 26 + this.index * 2.1); }
    else if (mat.emissiveMap) { mat.emissive.setRGB(1, 1, 1); mat.emissiveIntensity = 0.42; }
    else { mat.emissive.setRGB(0, 0, 0); mat.emissiveIntensity = 0; }
    // ice crystals
    b.ice.visible = e.freeze > 0.02 && e.state === 2;
    if (b.ice.visible) { b.ice.rotation.y += dt * 0.25; const s = 0.92 + 0.08 * Math.sin(time * 7 + this.index); b.ice.scale.set(s, s, s); }

    // per-kind ambient pulses
    if (e.kind === 1) {
      b.orb.scale.setScalar(1.0 + 0.16 * Math.sin(time * 5 + this.index));
      b.orb.rotation.y += dt * 2.4;
    }
    if (e.kind === 2) { b.core.scale.set(1.0 + 0.1 * Math.sin(time * 4 + this.index), 1.3, 0.7); }
    if (e.kind === 5) { b.core.scale.set(1.0 + 0.1 * Math.sin(time * 3.4 + this.index), 1.35, 0.62); }
    if (e.kind === 6) {
      b.halo.rotation.z += dt * (0.5 + e.phase * 0.4); b.halo2.rotation.z -= dt * 0.7; if (b.halo3) b.halo3.rotation.z -= dt * 0.35;
      b.stones.rotation.y += dt * (1.1 + e.phase * 0.5);
      b.focusCore.rotation.y += dt * 2.2; b.focusCore.scale.setScalar(1.0 + 0.12 * Math.sin(time * 5.2 + this.index));
      b.focusRing.rotation.z += dt * 1.8;
    }
    if (e.kind === 7) {
      b.core.scale.set(1.0 + 0.1 * Math.sin(time * 4.2 + this.index), 1.3, 0.55);
      b.bladeCore.scale.setScalar(1.0 + 0.08 * Math.sin(time * 6 + this.index));
    }

    if (e.kind === 0) this._animThrall(b, e, time, dt, moving);
    else if (e.kind === 1) this._animHexer(b, e, time, dt, moving);
    else if (e.kind === 2) this._animBrute(b, e, time, dt, moving);
    else if (e.kind === 3) this._animVowguard(b, e, time, dt, moving);
    else if (e.kind === 4) this._animHound(b, e, time, dt, moving);
    else if (e.kind === 5) this._animWarden(b, e, time, dt, moving);
    else if (e.kind === 6) this._animChorister(b, e, time, dt, moving);
    else this._animRegent(b, e, time, dt, moving);
    if (b.authored) { this._tintAuthored(b.authored, e, time); this._updateAuthored(b, e, time, dt, moving); }
  }

  _animThrall(b, e, time, dt, moving) {
    const root = b.root, slow = e.chill > 0.02 ? 0.45 : 1.0;
    if (e.state === 3) {
      const k = clamp(e.aiT / 0.48, 0, 1);
      root.position.y = -k * 1.15; root.rotation.z = k * 0.9; root.rotation.x = -k * 0.55; root.scale.setScalar(1 - k * 0.2);
      b.model.position.y = 0; return;
    }
    root.rotation.z = 0; root.rotation.x = 0; root.scale.setScalar(1); root.position.y = 0;
    const busy = e.aiState !== 0;
    if (e.freeze > 0.02) { b.model.position.y = 0; return; }
    if (!busy) {
      this.phase += dt * slow * (2.4 + Math.min(6, moving * 1.5));
      const s = Math.sin(this.phase), c = Math.cos(this.phase), mv = clamp(moving / 2.5, 0, 1);
      b.model.rotation.x = 0.2 + 0.04 * Math.abs(c);
      b.model.position.y = Math.abs(c) * 0.05 * mv;
      b.legL.rotation.x = s * 0.7 * mv; b.legR.rotation.x = -s * 0.7 * mv;
      b.legL.userData.shin.rotation.x = Math.max(0, -s) * 0.8 * mv; b.legR.userData.shin.rotation.x = Math.max(0, s) * 0.8 * mv;
      b.torso.rotation.set(0.14 + 0.04 * s, 0.12 * s * mv, 0.04 * s * mv);
      b.head.rotation.set(-0.1, 0.08 * Math.sin(time * 1.3 + this.index), 0);
      b.armR.rotation.set(0.5 + 0.15 * s * mv, -0.1, 0.36); b.elbowR.rotation.x = -0.5; b.cleaver.rotation.set(0.95, 0, 0.1);
      b.armL.rotation.set(-0.45 - 0.25 * s * mv, 0, 0.25); b.elbowL.rotation.x = -0.65;
    } else if (e.aiState === 1) {
      const p = easeOut(clamp(e.aiT / 0.46, 0, 1));
      b.model.rotation.x = lerp(0.2, -0.06, p); b.model.position.y = 0.03 * p;
      b.legL.rotation.x = lerp(0, 0.32, p); b.legR.rotation.x = lerp(0, -0.25, p); b.legL.userData.shin.rotation.x = 0; b.legR.userData.shin.rotation.x = 0.25 * p;
      b.torso.rotation.set(lerp(0.14, -0.15, p), lerp(0, 0.55, p), 0);
      b.armR.rotation.set(lerp(0.5, -2.55, p), lerp(-0.1, 0.3, p), lerp(0.36, 0.22, p)); b.elbowR.rotation.x = lerp(-0.5, -0.25, p); b.cleaver.rotation.set(lerp(0.95, 0.1, p), 0, 0.1);
      b.armL.rotation.set(lerp(-0.45, -1.2, p), 0, 0.32); b.elbowL.rotation.x = lerp(-0.65, -0.9, p);
      b.head.rotation.set(-0.15, lerp(0, -0.3, p), 0);
    } else {
      const k = clamp(e.aiT / 0.55, 0, 1);
      const strike = smooth(clamp(k / 0.22, 0, 1)), back = smooth(clamp((k - 0.3) / 0.7, 0, 1));
      const raise = 1 - strike;
      b.model.rotation.x = lerp(lerp(-0.06, 0.36, strike), 0.2, back);
      b.model.position.y = 0;
      b.legL.rotation.x = lerp(lerp(0.32, 0.5, strike), 0, back); b.legR.rotation.x = lerp(lerp(-0.25, -0.4, strike), 0, back);
      b.legL.userData.shin.rotation.x = 0.3 * raise; b.legR.userData.shin.rotation.x = 0.35 * strike * (1 - back);
      b.torso.rotation.set(lerp(lerp(-0.15, 0.34, strike), 0.14, back), lerp(lerp(0.55, -0.62, strike), 0, back), 0);
      b.armR.rotation.set(lerp(lerp(-2.55, -0.5, strike), 0.5, back), lerp(0.3, -0.55, strike) * (1 - back) - 0.1 * back, lerp(0.22, 0.18, strike) + 0.18 * back);
      b.elbowR.rotation.x = lerp(lerp(-0.25, -0.15, strike), -0.5, back); b.cleaver.rotation.set(lerp(lerp(0.1, -0.45, strike), 0.95, back), 0, 0.1);
      b.armL.rotation.set(lerp(lerp(-1.2, 0.55, strike), -0.45, back), 0, 0.28); b.elbowL.rotation.x = lerp(-0.9, -0.65, back);
      b.head.rotation.set(-0.1, lerp(-0.3, 0.25, strike) * (1 - back), 0);
    }
  }

  _animHexer(b, e, time, dt, moving) {
    const root = b.root, slow = e.chill > 0.02 ? 0.5 : 1.0;
    if (e.state === 3) {
      const k = clamp(e.aiT / 0.48, 0, 1);
      root.position.y = k * 0.9; root.rotation.y += dt * (4 + k * 10); root.scale.setScalar(1 - k * 0.55);
      b.orbPivot.scale.setScalar(1 + k * 1.4); return;
    }
    root.rotation.z = 0; root.rotation.x = 0; root.scale.setScalar(1);
    root.position.y = 0;
    const bob = Math.sin(time * 2.1 + this.index * 1.3) * 0.11;
    b.model.position.y = 1.3 + bob;
    b.model.rotation.z = Math.sin(time * 1.4 + this.index) * 0.045;
    if (e.freeze > 0.02) { b.orbPivot.scale.setScalar(0.8); return; }
    const orb = b.orb || b.orbPivot.children[0];
    if (e.aiState === 0) {
      const strafe = Math.sin(time * 1.8 + this.index) * 0.07;
      b.model.rotation.x = clamp(moving * 0.025, 0, 0.16); b.model.rotation.y = strafe;
      b.armL.rotation.set(-0.5 + 0.12 * Math.sin(time * 2.2 + this.index), 0, -0.6); b.elbowL.rotation.x = -0.35;
      b.armR.rotation.set(-0.5 - 0.12 * Math.sin(time * 2.2 + this.index), 0, 0.6); b.elbowR.rotation.x = -0.35;
      b.orbPivot.position.set(0.22 * Math.sin(time * 1.1 + this.index), 0.34 + 0.06 * Math.sin(time * 2.6), 0.56); b.orbPivot.scale.setScalar(0.85);
      b.head.rotation.set(0.05, 0.12 * Math.sin(time * 0.8 + this.index), 0);
    } else if (e.aiState === 1) {
      const p = easeOut(clamp(e.aiT / 0.58, 0, 1));
      b.model.rotation.x = lerp(0.02, -0.12, p); b.model.rotation.y = 0;
      b.armL.rotation.set(lerp(-0.5, -2.25, p), 0, lerp(-0.6, -0.28, p)); b.elbowL.rotation.x = lerp(-0.35, -0.25, p);
      b.armR.rotation.set(lerp(-0.5, -2.1, p), 0, lerp(0.6, 0.28, p)); b.elbowR.rotation.x = lerp(-0.35, -0.25, p);
      b.orbPivot.position.set(0, lerp(0.34, 0.7, p), lerp(0.56, 0.34, p)); b.orbPivot.scale.setScalar(lerp(0.85, 1.45, p));
      b.head.rotation.set(lerp(0.05, -0.18, p), 0, 0);
    } else {
      const k = clamp(e.aiT / 0.38, 0, 1);
      const fire = smooth(clamp(k / 0.22, 0, 1)), back = smooth(clamp((k - 0.35) / 0.65, 0, 1));
      const ext = fire * (1 - back);
      b.model.rotation.x = 0.14 * ext + 0.02 * back;
      b.armL.rotation.set(lerp(lerp(-2.25, -1.35, fire), -0.5, back), 0, lerp(-0.28, -0.35, fire) - 0.25 * back); b.elbowL.rotation.x = -0.15;
      b.armR.rotation.set(lerp(lerp(-2.1, -1.35, fire), -0.5, back), 0, lerp(0.28, 0.36, fire) + 0.24 * back); b.elbowR.rotation.x = -0.2;
      b.orbPivot.position.set(0, lerp(lerp(0.7, 0.42, fire), 0.34, back), lerp(lerp(0.34, 0.82, fire), 0.56, back));
      b.orbPivot.scale.setScalar(lerp(lerp(1.45, 1.15, fire), 0.85, back));
      b.head.rotation.set(0.02, 0, 0);
    }
    orb.rotation.y += dt * 2.5;
  }

  _animBrute(b, e, time, dt, moving) {
    const root = b.root, slow = e.chill > 0.02 ? 0.5 : 1.0;
    if (e.state === 3) {
      const k = clamp(e.aiT / 0.48, 0, 1);
      root.position.y = -k * 1.7; root.rotation.x = k * 0.85; root.rotation.z = k * 0.22; root.scale.setScalar(1 - k * 0.12);
      b.model.position.y = 0; return;
    }
    root.rotation.z = 0; root.rotation.x = 0; root.scale.setScalar(1); root.position.y = 0;
    if (e.freeze > 0.02) { b.model.position.y = 0; return; }
    if (e.aiState === 0) {
      this.phase += dt * slow * (1.6 + Math.min(4, moving * 1.1));
      const s = Math.sin(this.phase), c = Math.cos(this.phase), mv = clamp(moving / 2.0, 0, 1);
      b.model.rotation.x = 0.1 + 0.035 * Math.abs(c) * mv; b.model.position.y = Math.abs(c) * 0.07 * mv;
      b.legL.rotation.x = s * 0.45 * mv; b.legR.rotation.x = -s * 0.45 * mv;
      b.legL.userData.shin.rotation.x = Math.max(0, -s) * 0.5 * mv; b.legR.userData.shin.rotation.x = Math.max(0, s) * 0.5 * mv;
      b.torso.rotation.set(0.12, 0.07 * s * mv, 0.05 * s * mv);
      b.armR.rotation.set(-0.28 + 0.12 * s * mv, 0.12, 0.34); b.elbowR.rotation.x = -0.62; b.maul.rotation.set(-0.62, 0, 0.1);
      b.armL.rotation.set(-0.28 - 0.12 * s * mv, -0.12, -0.34); b.elbowL.rotation.x = -0.62;
      b.head.rotation.set(0.06, 0.05 * Math.sin(time * 1.1 + this.index), 0);
    } else if (e.aiState === 1) {
      const p = easeOut(clamp(e.aiT / 0.92, 0, 1));
      b.model.rotation.x = lerp(0.1, -0.08, p); b.model.position.y = 0.06 * p;
      b.legL.rotation.x = lerp(0, 0.28, p); b.legR.rotation.x = lerp(0, -0.22, p); b.legL.userData.shin.rotation.x = 0; b.legR.userData.shin.rotation.x = 0.22 * p;
      b.torso.rotation.set(lerp(0.12, -0.24, p), 0, 0);
      b.armR.rotation.set(lerp(-0.28, -2.75, p), lerp(0.12, 0.05, p), lerp(0.34, 0.16, p)); b.elbowR.rotation.x = lerp(-0.62, -0.2, p); b.maul.rotation.set(lerp(-0.62, 0.25, p), 0, 0.1);
      b.armL.rotation.set(lerp(-0.28, -2.75, p), lerp(-0.12, -0.05, p), lerp(-0.34, -0.16, p)); b.elbowL.rotation.x = lerp(-0.62, -0.2, p);
      b.head.rotation.set(lerp(0.06, -0.25, p), 0, 0);
    } else {
      const k = clamp(e.aiT / 0.9, 0, 1);
      const strike = smooth(clamp(k / 0.16, 0, 1)), back = smooth(clamp((k - 0.32) / 0.68, 0, 1));
      b.model.rotation.x = lerp(lerp(-0.08, 0.5, strike), 0.1, back); b.model.position.y = 0;
      b.legL.rotation.x = lerp(lerp(0.28, 0.55, strike), 0, back); b.legR.rotation.x = lerp(lerp(-0.22, -0.45, strike), 0, back);
      b.legL.userData.shin.rotation.x = 0.3 * (1 - strike); b.legR.userData.shin.rotation.x = 0.35 * strike * (1 - back);
      b.torso.rotation.set(lerp(lerp(-0.24, 0.5, strike), 0.12, back), 0, 0);
      b.armR.rotation.set(lerp(lerp(-2.75, -0.62, strike), -0.28, back), 0.12, 0.34); b.elbowR.rotation.x = lerp(lerp(-0.2, -0.1, strike), -0.62, back);
      b.armL.rotation.set(lerp(lerp(-2.75, -0.62, strike), -0.28, back), -0.12, -0.34); b.elbowL.rotation.x = lerp(lerp(-0.2, -0.1, strike), -0.62, back);
      b.maul.rotation.set(lerp(lerp(0.25, -1.15, strike), -0.62, back), 0, 0.1);
      b.head.rotation.set(lerp(-0.2, 0.1, strike) * (1 - back), 0, 0);
    }
  }

  _animVowguard(b, e, time, dt, moving) {
    const root = b.root, slow = e.chill > 0.02 ? 0.5 : 1.0;
    if (e.state === 3) {
      const k = clamp(e.aiT / 0.48, 0, 1);
      root.position.y = -k * 0.7; root.rotation.x = -k * 1.05; root.rotation.z = k * 0.3; root.scale.setScalar(1 - k * 0.1);
      b.model.position.y = 0; return;
    }
    root.rotation.z = 0; root.rotation.x = 0; root.scale.setScalar(1); root.position.y = 0;
    if (e.freeze > 0.02) { b.model.position.y = 0; return; }
    // shield arm (left) keeps the tower shield between the guard and its prey
    const guardUp = e.aiState === 0;
    const sh = guardUp ? 1 : e.aiState === 1 ? 0.82 : 0.18;
    b.armL.rotation.set(lerp(-0.5, -1.22, sh), 0, lerp(-0.5, -0.12, sh));
    b.elbowL.rotation.set(-0.42, 0, 0.18 * sh);
    b.shield.rotation.set(0.02, lerp(0.35, 0.0, sh), 0);
    if (e.aiState === 0) {
      this.phase += dt * slow * (1.8 + Math.min(5, moving * 1.4));
      const s = Math.sin(this.phase), c = Math.cos(this.phase), mv = clamp(moving / 2.0, 0, 1);
      b.model.rotation.x = 0.06 + 0.03 * Math.abs(c) * mv; b.model.position.y = Math.abs(c) * 0.04 * mv;
      b.legL.rotation.x = s * 0.45 * mv; b.legR.rotation.x = -s * 0.45 * mv;
      b.legL.userData.shin.rotation.x = Math.max(0, -s) * 0.45 * mv; b.legR.userData.shin.rotation.x = Math.max(0, s) * 0.45 * mv;
      b.torso.rotation.set(0.08, 0.05 * s * mv, 0);
      b.armR.rotation.set(-0.2 + 0.1 * s * mv, 0.05, 0.4); b.elbowR.rotation.x = -0.85; b.mace.rotation.set(-0.55, 0, 0.1);
      b.head.rotation.set(0.03, 0.05 * Math.sin(time * 1.1 + this.index), 0);
    } else if (e.aiState === 1) {
      const p = easeOut(clamp(e.aiT / 0.55, 0, 1));
      b.model.rotation.x = lerp(0.06, -0.08, p); b.model.position.y = 0.03 * p;
      b.legL.rotation.x = lerp(0, 0.26, p); b.legR.rotation.x = lerp(0, -0.2, p); b.legL.userData.shin.rotation.x = 0;
      b.torso.rotation.set(lerp(0.08, -0.12, p), lerp(0, 0.42, p), 0);
      b.armR.rotation.set(lerp(-0.2, -2.6, p), lerp(0.05, 0.32, p), lerp(0.4, 0.2, p)); b.elbowR.rotation.x = lerp(-0.85, -0.3, p); b.mace.rotation.set(lerp(-0.55, 0.2, p), 0, 0.1);
      b.head.rotation.set(-0.08, lerp(0, -0.18, p), 0);
    } else {
      const k = clamp(e.aiT / 0.8, 0, 1);
      const strike = smooth(clamp(k / 0.16, 0, 1)), back = smooth(clamp((k - 0.36) / 0.64, 0, 1));
      b.model.rotation.x = lerp(lerp(-0.08, 0.34, strike), 0.06, back);
      b.legL.rotation.x = lerp(lerp(0.26, 0.4, strike), 0, back); b.legR.rotation.x = lerp(lerp(-0.2, -0.3, strike), 0, back);
      b.torso.rotation.set(lerp(lerp(-0.12, 0.32, strike), 0.08, back), lerp(lerp(0.42, -0.5, strike), 0, back), 0);
      b.armR.rotation.set(lerp(lerp(-2.6, -0.6, strike), -0.2, back), lerp(0.32, -0.4, strike) * (1 - back), 0.4);
      b.elbowR.rotation.x = lerp(lerp(-0.3, -0.2, strike), -0.85, back); b.mace.rotation.set(lerp(lerp(0.2, -1.0, strike), -0.55, back), 0, 0.1);
      b.head.rotation.set(lerp(-0.08, 0.1, strike) * (1 - back), 0, 0);
    }
  }

  _animHound(b, e, time, dt, moving) {
    const root = b.root, slow = e.chill > 0.02 ? 0.55 : 1.0;
    if (e.state === 3) {
      const k = clamp(e.aiT / 0.48, 0, 1);
      root.position.y = -k * 0.55; root.rotation.z = k * 0.9; root.rotation.x = k * 0.3; root.scale.setScalar(1 - k * 0.25);
      b.model.position.y = 0; return;
    }
    root.rotation.z = 0; root.rotation.x = 0; root.scale.setScalar(1); root.position.y = 0;
    if (e.freeze > 0.02) { b.model.position.y = 0; return; }
    const legs = b.legs;
    if (e.aiState === 0) {
      this.phase += dt * slow * (5.5 + Math.min(8, moving * 1.9));
      const s = Math.sin(this.phase), c = Math.cos(this.phase), mv = clamp(moving / 2.5, 0, 1);
      b.model.rotation.x = 0.04 + 0.05 * s * mv; b.model.position.y = Math.abs(c) * 0.07 * mv;
      legs[0].rotation.x = s * 0.75 * mv; legs[1].rotation.x = -s * 0.75 * mv; legs[2].rotation.x = -s * 0.7 * mv; legs[3].rotation.x = s * 0.7 * mv;
      for (let i = 0; i < 4; i++) legs[i].userData.shin.rotation.x = Math.max(0, (i % 2 ? -s : s)) * 0.7 * mv;
      b.torso.rotation.set(0.05 * Math.sin(this.phase * 0.5), 0.04 * s * mv, 0);
      b.head.rotation.set(0.08 + 0.05 * c * mv, 0.12 * Math.sin(time * 2.4 + this.index), 0);
      b.jaw.rotation.x = 0.12 + 0.1 * Math.max(0, Math.sin(time * 3 + this.index));
      b.tail.rotation.x = 0.15 * Math.sin(time * 5 + this.index); b.tail.rotation.z = 0.2 * Math.sin(time * 3.7 + this.index);
    } else if (e.aiState === 1) {
      const p = easeOut(clamp(e.aiT / 0.55, 0, 1));
      b.model.rotation.x = lerp(0.04, -0.26, p); b.model.position.y = lerp(0, -0.16, p);
      b.torso.rotation.set(lerp(0, 0.18, p), 0, 0);
      for (let i = 0; i < 4; i++) { legs[i].rotation.x = lerp(0, i < 2 ? 0.65 : -0.6, p); legs[i].userData.shin.rotation.x = lerp(0, i < 2 ? 0.9 : 0.7, p); }
      b.head.rotation.set(lerp(0.08, 0.28, p), 0, 0); b.jaw.rotation.x = lerp(0.12, 0.42, p);
      b.tail.rotation.x = lerp(0, -0.4, p);
    } else {
      const k = clamp(e.aiT / 0.75, 0, 1);
      const lunge = Math.sin(clamp(k / 0.28, 0, 1) * Math.PI * 0.5), back = smooth(clamp((k - 0.45) / 0.55, 0, 1));
      const stretch = lunge * (1 - back);
      b.model.rotation.x = lerp(lerp(-0.26, 0.26, stretch), 0.04, back); b.model.position.y = lerp(lerp(-0.16, 0.06, stretch), 0, back);
      b.torso.rotation.set(lerp(lerp(0.18, -0.12, stretch), 0, back), 0, 0);
      for (let i = 0; i < 4; i++) { legs[i].rotation.x = lerp(lerp(i < 2 ? 0.65 : -0.6, i < 2 ? -0.85 : 0.9, stretch), 0, back); legs[i].userData.shin.rotation.x = lerp(0.2, 0, back); }
      b.head.rotation.set(lerp(lerp(0.28, -0.1, stretch), 0.08, back), 0, 0); b.jaw.rotation.x = lerp(0.42, 0.12, back);
      b.tail.rotation.x = lerp(lerp(-0.4, 0.3, stretch), 0, back);
    }
  }

  _animWarden(b, e, time, dt, moving) {
    const root = b.root, slow = e.chill > 0.02 ? 0.65 : 1.0, p2 = e.phase > 0.5;
    if (e.state === 3) {
      const k = clamp(e.aiT / 0.48, 0, 1);
      root.position.y = -k * 1.5; root.rotation.x = k * 0.55; root.rotation.z = k * 0.2; root.scale.setScalar(1 - k * 0.08);
      b.model.position.y = 0; return;
    }
    root.rotation.z = 0; root.rotation.x = 0; root.scale.setScalar(1); root.position.y = 0;
    if (e.freeze > 0.02) { b.model.position.y = 0; return; }
    const atk = e.attack | 0;
    if (e.aiState === 0) {
      this.phase += dt * slow * (1.4 + Math.min(4, moving * 1.2)) * (p2 ? 1.25 : 1);
      const s = Math.sin(this.phase), c = Math.cos(this.phase), mv = clamp(moving / 2.0, 0, 1);
      b.model.rotation.x = 0.06 + 0.04 * Math.abs(c) * mv; b.model.position.y = Math.abs(c) * 0.07 * mv;
      b.legL.rotation.x = s * 0.4 * mv; b.legR.rotation.x = -s * 0.4 * mv;
      b.legL.userData.shin.rotation.x = Math.max(0, -s) * 0.45 * mv; b.legR.userData.shin.rotation.x = Math.max(0, s) * 0.45 * mv;
      b.torso.rotation.set(0.08 + 0.03 * s * mv, 0.05 * s * mv, 0.03 * s * mv);
      b.armL.rotation.set(-0.55, 0, -0.2); b.elbowL.rotation.set(-0.35, 0, 0.12); b.shield.rotation.set(0.02, 0.06, 0);
      b.armR.rotation.set(-0.25 + 0.12 * s * mv, 0.1, 0.36); b.elbowR.rotation.x = -0.55; b.sword.rotation.set(-0.5, 0, 0.12);
      b.head.rotation.set(0.04, 0.07 * Math.sin(time * 0.9 + this.index), 0);
    } else if (e.aiState === 1) {
      if (atk === 0) { // sweep: coil right, raise greatsword wide
        const p = easeOut(clamp(e.aiT / (p2 ? 0.58 : 0.72), 0, 1));
        b.model.rotation.x = lerp(0.06, -0.05, p); b.model.position.y = 0.05 * p;
        b.torso.rotation.set(lerp(0.08, -0.12, p), lerp(0, 0.95, p), 0);
        b.armR.rotation.set(lerp(-0.25, -2.35, p), lerp(0.1, -0.55, p), lerp(0.36, 0.5, p)); b.elbowR.rotation.x = lerp(-0.55, -0.25, p); b.sword.rotation.set(lerp(-0.5, 0.25, p), 0, 0.12);
        b.armL.rotation.set(-0.55, 0, lerp(-0.2, 0.05, p)); b.head.rotation.set(-0.06, lerp(0, -0.3, p), 0);
        b.legL.rotation.x = lerp(0, 0.26, p); b.legR.rotation.x = lerp(0, -0.2, p);
      } else if (atk === 1) { // slam: raise greatsword overhead
        const p = easeOut(clamp(e.aiT / (p2 ? 0.74 : 0.92), 0, 1));
        b.model.rotation.x = lerp(0.06, -0.12, p); b.model.position.y = 0.09 * p;
        b.torso.rotation.set(lerp(0.08, -0.22, p), 0, 0);
        b.armR.rotation.set(lerp(-0.25, -2.9, p), 0.06, lerp(0.36, 0.15, p)); b.elbowR.rotation.x = lerp(-0.55, -0.2, p); b.sword.rotation.set(lerp(-0.5, 0.3, p), 0, 0.12);
        b.armL.rotation.set(lerp(-0.55, -1.9, p), 0, lerp(-0.2, -0.4, p)); b.elbowL.rotation.x = lerp(-0.35, -0.4, p); b.shield.rotation.set(0.02, 0.25, 0);
        b.head.rotation.set(lerp(0.04, -0.2, p), 0, 0);
        b.legL.rotation.x = lerp(0, 0.2, p); b.legR.rotation.x = lerp(0, -0.16, p);
      } else { // charge: crouch behind the tower shield
        const p = easeOut(clamp(e.aiT / (p2 ? 0.50 : 0.62), 0, 1));
        b.model.rotation.x = lerp(0.06, 0.3, p); b.model.position.y = lerp(0, -0.12, p);
        b.torso.rotation.set(lerp(0.08, 0.28, p), 0, 0);
        b.armL.rotation.set(lerp(-0.55, -1.15, p), 0, lerp(-0.2, -0.1, p)); b.elbowL.rotation.set(-0.5, 0, 0.25); b.shield.rotation.set(0, 0.02, 0);
        b.armR.rotation.set(lerp(-0.25, 0.4, p), 0.3, 0.5); b.elbowR.rotation.x = -0.9; b.sword.rotation.set(-0.2, 0, 0.3);
        b.head.rotation.set(lerp(0.04, 0.12, p), 0, 0);
        b.legL.rotation.x = lerp(0, 0.45, p); b.legR.rotation.x = lerp(0, -0.5, p); b.legL.userData.shin.rotation.x = 0.4 * p; b.legR.userData.shin.rotation.x = 0.55 * p;
      }
    } else {
      const dur = p2 ? 0.42 : 0.62, k = clamp(e.aiT / dur, 0, 1);
      const strike = smooth(clamp(k / 0.2, 0, 1)), back = smooth(clamp((k - 0.4) / 0.6, 0, 1));
      const s = strike * (1 - back);
      b.model.rotation.x = lerp(lerp(0.06, atk === 2 ? 0.36 : 0.32, s), 0.06, back); b.model.position.y = 0;
      b.legL.rotation.x = lerp(lerp(0, 0.32, s), 0, back); b.legR.rotation.x = lerp(lerp(0, -0.28, s), 0, back);
      b.torso.rotation.set(lerp(lerp(0, atk === 0 ? 0.22 : 0.34, s), 0.08, back), lerp(lerp(0, atk === 0 ? -1.15 : 0, s), 0, back), 0);
      if (atk === 0) {
        b.armR.rotation.set(lerp(lerp(-2.35, -0.7, s), -0.25, back), lerp(lerp(-0.55, 0.7, s), 0.1, back), lerp(0.5, 0.3, s)); b.elbowR.rotation.x = lerp(lerp(-0.25, -0.15, s), -0.55, back);
        b.sword.rotation.set(lerp(lerp(0.25, -0.7, s), -0.5, back), 0, 0.12);
      } else if (atk === 1) {
        b.armR.rotation.set(lerp(lerp(-2.9, -0.55, s), -0.25, back), 0.06, lerp(0.15, 0.36, s)); b.elbowR.rotation.x = lerp(lerp(-0.2, -0.1, s), -0.55, back);
        b.sword.rotation.set(lerp(lerp(0.3, -1.2, s), -0.5, back), 0, 0.12);
        b.armL.rotation.set(lerp(lerp(-1.9, -0.6, s), -0.55, back), 0, -0.2);
      } else {
        b.armL.rotation.set(lerp(lerp(-1.15, -0.8, s), -0.55, back), 0, -0.2); b.shield.rotation.set(0, 0.05, 0);
        b.armR.rotation.set(lerp(0.4, -0.25, back), 0.2, 0.4);
      }
      b.head.rotation.set(lerp(-0.12, 0.04, back), 0, 0);
    }
  }

  _animChorister(b, e, time, dt, moving) {
    const root = b.root, slow = e.chill > 0.02 ? 0.7 : 1.0, p2 = e.phase > 0.5;
    if (e.state === 3) {
      const k = clamp(e.aiT / 0.48, 0, 1);
      root.position.y = k * 1.4; root.rotation.y += dt * (3 + k * 9); root.scale.setScalar(1 - k * 0.45);
      b.halo.scale.setScalar(1 + k * 1.3); b.focus.scale.setScalar(1 + k * 1.2); return;
    }
    root.rotation.z = 0; root.rotation.x = 0; root.scale.setScalar(1); root.position.y = 0;
    const bob = Math.sin(time * 1.8 + this.index * 1.2) * 0.16;
    b.model.position.y = 1.45 + bob;
    b.model.rotation.z = Math.sin(time * 1.2 + this.index) * 0.05;
    b.model.rotation.x = 0;
    if (e.freeze > 0.02) { return; }
    const atk = e.attack | 0;
    if (e.aiState === 0) {
      const strafe = Math.sin(time * 1.5 + this.index) * 0.06;
      b.model.rotation.x = clamp(moving * 0.022, 0, 0.14); b.model.rotation.y = strafe;
      b.armL.rotation.set(-0.25 + 0.1 * Math.sin(time * 1.8 + this.index), 0, -0.55 - 0.06 * Math.sin(time * 1.3)); b.elbowL.rotation.x = -0.3;
      b.armR.rotation.set(-0.25 - 0.1 * Math.sin(time * 1.8 + this.index), 0, 0.55 + 0.06 * Math.sin(time * 1.3)); b.elbowR.rotation.x = -0.3;
      b.halo.scale.setScalar(1.0); b.halo2.rotation.x = 1.15; b.focus.scale.setScalar(0.85 + 0.05 * Math.sin(time * 2.7));
      b.stones.position.set(0, 0.45 + 0.05 * Math.sin(time * 2.2), 0.5);
      b.head.rotation.set(0.05, 0.1 * Math.sin(time * 0.8 + this.index), 0);
    } else if (e.aiState === 1) {
      const dur = atk === 0 ? (p2 ? 0.72 : 0.85) : atk === 1 ? (p2 ? 0.52 : 0.62) : 0.28;
      const p = easeOut(clamp(e.aiT / dur, 0, 1));
      if (atk === 2) { // blink: fold in
        b.model.rotation.x = lerp(0, 0.24, p); b.halo.scale.setScalar(lerp(1, 0.55, p)); b.focus.scale.setScalar(lerp(0.85, 0.2, p));
        b.armL.rotation.set(lerp(-0.25, -0.5, p), 0, lerp(-0.55, -0.9, p)); b.armR.rotation.set(lerp(-0.25, -0.5, p), 0, lerp(0.55, 0.9, p));
        b.model.position.y = 1.45 + bob + 0.2 * p;
      } else {
        b.model.rotation.x = lerp(0.02, -0.14, p);
        b.armL.rotation.set(lerp(-0.25, -2.35, p), 0, lerp(-0.55, -0.22, p)); b.elbowL.rotation.x = lerp(-0.3, -0.2, p);
        b.armR.rotation.set(lerp(-0.25, -2.2, p), 0, lerp(0.55, 0.22, p)); b.elbowR.rotation.x = lerp(-0.3, -0.2, p);
        b.halo.scale.setScalar(lerp(1.0, 1.3, p)); b.halo2.rotation.x = lerp(1.15, 0.35, p);
        b.focus.scale.setScalar(lerp(0.9, 1.5, p)); b.focus.position.set(0, lerp(0.5, 0.95, p), lerp(0.62, 0.42, p));
        b.stones.position.set(0, lerp(0.45, 0.8, p), lerp(0.5, 0.3, p));
        b.head.rotation.set(lerp(0.05, -0.2, p), 0, 0);
      }
    } else {
      const dur = atk === 2 ? 0.32 : (p2 ? 0.32 : 0.5), k = clamp(e.aiT / dur, 0, 1);
      const fire = smooth(clamp(k / 0.24, 0, 1)), back = smooth(clamp((k - 0.42) / 0.58, 0, 1));
      const ext = fire * (1 - back);
      b.model.rotation.x = 0.16 * ext + 0.02 * back;
      b.armL.rotation.set(lerp(lerp(-2.35, -1.4, fire), -0.25, back), 0, lerp(-0.22, -0.35, fire) - 0.2 * back); b.elbowL.rotation.x = -0.15;
      b.armR.rotation.set(lerp(lerp(-2.2, -1.42, fire), -0.25, back), 0, lerp(0.22, 0.36, fire) + 0.2 * back); b.elbowR.rotation.x = -0.18;
      b.halo.scale.setScalar(lerp(lerp(1.3, 1.06, fire), 1.0, back)); b.halo2.rotation.x = lerp(lerp(0.35, 1.0, fire), 1.15, back);
      b.focus.position.set(0, lerp(lerp(0.95, 0.62, fire), 0.5, back), lerp(lerp(0.42, 0.9, fire), 0.62, back));
      b.focus.scale.setScalar(lerp(lerp(1.5, 1.25, fire), 0.85, back));
      b.stones.position.set(0, lerp(lerp(0.8, 0.55, fire), 0.45, back), lerp(lerp(0.3, 0.62, fire), 0.5, back));
      b.head.rotation.set(0.02, 0, 0);
    }
    b.focusCore.rotation.y += dt * (2.5 + slow);
    b.focusRing.rotation.z += dt * 2.0;
  }

  _animRegent(b, e, time, dt, moving) {
    const root = b.root, slow = e.chill > 0.02 ? 0.65 : 1.0, p2 = e.phase > 0.5;
    if (e.state === 3) {
      const k = clamp(e.aiT / 0.48, 0, 1);
      root.position.y = -k * 1.6; root.rotation.x = k * 0.6; root.rotation.z = -k * 0.24; root.scale.setScalar(1 - k * 0.08);
      b.model.position.y = 0; return;
    }
    root.rotation.z = 0; root.rotation.x = 0; root.scale.setScalar(1); root.position.y = 0;
    if (e.freeze > 0.02) { b.model.position.y = 0; return; }
    const atk = e.attack | 0;
    if (e.aiState === 0) {
      this.phase += dt * slow * (1.5 + Math.min(4, moving * 1.2)) * (p2 ? 1.3 : 1);
      const s = Math.sin(this.phase), c = Math.cos(this.phase), mv = clamp(moving / 2.0, 0, 1);
      b.model.rotation.x = 0.07 + 0.04 * Math.abs(c) * mv; b.model.position.y = Math.abs(c) * 0.07 * mv;
      b.legL.rotation.x = s * 0.42 * mv; b.legR.rotation.x = -s * 0.42 * mv;
      b.legL.userData.shin.rotation.x = Math.max(0, -s) * 0.45 * mv; b.legR.userData.shin.rotation.x = Math.max(0, s) * 0.45 * mv;
      b.torso.rotation.set(0.08 + 0.03 * s * mv, 0.06 * s * mv, 0.03 * s * mv);
      b.armL.rotation.set(-0.3 + 0.14 * s * mv, -0.06, -0.32); b.elbowL.rotation.x = -0.55;
      b.armR.rotation.set(-0.25 + 0.12 * s * mv, 0.08, 0.38); b.elbowR.rotation.x = -0.58; b.sword.rotation.set(-0.5, 0, 0.14);
      b.head.rotation.set(0.04, 0.07 * Math.sin(time * 1.0 + this.index), 0);
    } else if (e.aiState === 1) {
      if (atk === 0) { // fire nova: crouch, arms flung wide
        const dur = p2 ? 0.74 : 0.92, p = easeOut(clamp(e.aiT / dur, 0, 1));
        b.model.rotation.x = lerp(0.07, 0.22, p); b.model.position.y = lerp(0, -0.08, p);
        b.torso.rotation.set(lerp(0.08, 0.16, p), 0, 0);
        b.armL.rotation.set(lerp(-0.3, -1.15, p), 0, lerp(-0.32, -1.15, p)); b.elbowL.rotation.x = lerp(-0.55, -0.45, p);
        b.armR.rotation.set(lerp(-0.25, -1.15, p), 0, lerp(0.38, 1.15, p)); b.elbowR.rotation.x = lerp(-0.58, -0.45, p); b.sword.rotation.set(-0.2, 0, 0.4);
        b.head.rotation.set(lerp(0.04, 0.18, p), 0, 0);
        b.legL.rotation.x = lerp(0, 0.32, p); b.legR.rotation.x = lerp(0, -0.28, p); b.legL.userData.shin.rotation.x = 0.35 * p;
      } else if (atk === 1) { // ember volley: raise blade and off hand
        const dur = p2 ? 0.50 : 0.62, p = easeOut(clamp(e.aiT / dur, 0, 1));
        b.model.rotation.x = lerp(0.07, -0.06, p); b.model.position.y = 0.04 * p;
        b.torso.rotation.set(lerp(0.08, -0.14, p), 0, 0);
        b.armR.rotation.set(lerp(-0.25, -2.6, p), 0.15, lerp(0.38, 0.2, p)); b.elbowR.rotation.x = lerp(-0.58, -0.25, p); b.sword.rotation.set(lerp(-0.5, 0.25, p), 0, 0.14);
        b.armL.rotation.set(lerp(-0.3, -1.7, p), 0, lerp(-0.32, -0.5, p)); b.elbowL.rotation.x = lerp(-0.55, -0.3, p);
        b.head.rotation.set(lerp(0.04, -0.12, p), 0, 0);
        b.legL.rotation.x = lerp(0, 0.2, p); b.legR.rotation.x = lerp(0, -0.18, p);
      } else { // cinder charge
        const dur = p2 ? 0.54 : 0.66, p = easeOut(clamp(e.aiT / dur, 0, 1));
        b.model.rotation.x = lerp(0.07, 0.34, p); b.model.position.y = lerp(0, -0.14, p);
        b.torso.rotation.set(lerp(0.08, 0.3, p), 0, 0);
        b.armR.rotation.set(lerp(-0.25, 0.5, p), 0.25, 0.55); b.elbowR.rotation.x = -0.85; b.sword.rotation.set(-0.2, 0, 0.35);
        b.armL.rotation.set(lerp(-0.3, 0.3, p), -0.2, -0.55); b.elbowL.rotation.x = -0.9;
        b.head.rotation.set(lerp(0.04, 0.1, p), 0, 0);
        b.legL.rotation.x = lerp(0, 0.5, p); b.legR.rotation.x = lerp(0, -0.55, p); b.legL.userData.shin.rotation.x = 0.4 * p; b.legR.userData.shin.rotation.x = 0.55 * p;
      }
    } else {
      const dur = p2 ? 0.40 : 0.64, k = clamp(e.aiT / dur, 0, 1);
      const strike = smooth(clamp(k / 0.2, 0, 1)), back = smooth(clamp((k - 0.42) / 0.58, 0, 1));
      const s = strike * (1 - back);
      b.model.rotation.x = lerp(lerp(0.07, atk === 0 ? 0.3 : 0.34, s), 0.07, back); b.model.position.y = 0;
      b.legL.rotation.x = lerp(lerp(0, 0.34, s), 0, back); b.legR.rotation.x = lerp(lerp(0, -0.3, s), 0, back); b.legL.userData.shin.rotation.x = 0.3 * s; b.legR.userData.shin.rotation.x = 0.3 * s;
      b.torso.rotation.set(lerp(lerp(0, 0.32, s), 0.08, back), 0, 0);
      if (atk === 0) {
        b.armL.rotation.set(lerp(lerp(-1.15, -0.55, s), -0.3, back), 0, lerp(lerp(-1.15, -0.6, s), -0.32, back));
        b.armR.rotation.set(lerp(lerp(-1.15, -0.55, s), -0.25, back), 0.2, lerp(lerp(1.15, 0.65, s), 0.38, back)); b.sword.rotation.set(-0.35, 0, 0.3);
      } else if (atk === 1) {
        b.armR.rotation.set(lerp(lerp(-2.6, -1.45, s), -0.25, back), 0.15, 0.3); b.elbowR.rotation.x = lerp(-0.25, -0.58, back);
        b.sword.rotation.set(lerp(lerp(0.25, -0.5, s), -0.5, back), 0, 0.14);
        b.armL.rotation.set(lerp(lerp(-1.7, -1.3, s), -0.3, back), 0, -0.4);
      } else {
        b.armR.rotation.set(lerp(lerp(0.5, -0.4, s), -0.25, back), 0.25, 0.5); b.elbowR.rotation.x = lerp(-0.85, -0.58, back); b.sword.rotation.set(lerp(-0.2, -0.5, back), 0, 0.2);
        b.armL.rotation.set(lerp(lerp(0.3, -0.4, s), -0.3, back), -0.2, -0.5); b.elbowL.rotation.x = lerp(-0.9, -0.55, back);
      }
      b.head.rotation.set(lerp(-0.12, 0.04, back), 0, 0);
    }
  }
}

// ---------------------------------------------------------------- ground telegraphs
const TELE_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const TELE_FRAG = `precision highp float; varying vec2 vUv; uniform float uProg, uAlpha, uKind, uTime, uBody, uWide; uniform vec3 uColor;
void main(){
  float alpha = 0.0, edge = 0.0, fill = 0.0, core = 0.0;
  float wide = step(0.5, uWide);
  if (uKind < 0.5) { // cone: uv.x radius, uv.y across
    float r = vUv.x; float across = abs(vUv.y - 0.5) * 2.0; float lead = uProg;
    float rim = smoothstep(0.965, 0.985, r) * (1.0 - smoothstep(0.99, 1.0, r));
    float side = smoothstep(0.9, 0.99, across) * (1.0 - smoothstep(0.995, 1.0, across));
    edge = rim + side * 1.05;
    float hatch = 0.5 + 0.5 * sin((r * 26.0 - uTime * 3.0) * 3.14159);
    fill = (1.0 - smoothstep(lead - 0.08, lead, r)) * (0.17 + 0.13 * hatch) * mix(1.0, 0.86, wide);
    core = smoothstep(lead - 0.11, lead - 0.03, r) * (1.0 - smoothstep(lead - 0.02, lead + 0.01, r));
    alpha = 0.05 + edge * 0.9 + fill + core * 1.1;
  } else if (uKind < 1.5) { // circle: radial uv
    float r = length(vUv - 0.5) * 2.0; float lead = uProg;
    float ang = atan(vUv.y - 0.5, vUv.x - 0.5);
    float edgeW = mix(0.065, 0.036, wide); // the ring keeps a readable weight as the circle grows
    edge = smoothstep(1.0 - edgeW, 0.992, r) * step(r, 1.0);
    float sectors = mix(16.0, 8.0, wide);
    float spokes = smoothstep(0.55, 0.9, sin(ang * sectors + uTime * 1.5) * 0.5 + 0.5) * smoothstep(0.35, 0.9, r) * (1.0 - smoothstep(0.9, 0.99, r));
    fill = (1.0 - smoothstep(lead - 0.08, lead, r)) * 0.16;
    core = smoothstep(lead - 0.12, lead - 0.04, r) * (1.0 - smoothstep(lead - 0.02, lead + 0.03, r));
    alpha = step(r, 1.0) * (0.05 + edge * 0.95 + fill + spokes * 0.18 + core * 1.0);
  } else if (uKind < 2.5) { // line: uv.x across, uv.y along
    float across = abs(vUv.x - 0.5) * 2.0; float r = vUv.y; float lead = uProg;
    float taper = smoothstep(0.0, 0.16, r) * (1.0 - smoothstep(0.86, 1.0, r));
    float rails = smoothstep(0.5, 0.64, across) * (1.0 - smoothstep(0.84, 0.96, across));
    edge = mix(smoothstep(0.78, 0.97, across), rails + smoothstep(0.93, 0.995, across) * 0.45, wide);
    float spine = (1.0 - smoothstep(0.0, 0.22, across)) * 0.55 * (1.0 - wide * 0.75);
    float chev = pow(max(0.0, sin((r * 13.0 - uTime * 5.5) * 3.14159265)), 6.0);
    fill = (1.0 - smoothstep(lead - 0.07, lead, r)) * (0.10 + chev * 0.32) * (1.0 - across * across * 0.72 * wide);
    core = smoothstep(lead - 0.07, lead - 0.02, r) * (1.0 - smoothstep(lead - 0.005, lead + 0.02, r));
    alpha = (0.045 + edge * 0.55 + spine + fill + core * 0.95) * taper;
  } else { // spawn ring
    float r = length(vUv - 0.5) * 2.0;
    float ring = smoothstep(0.6, 0.74, r) * (1.0 - smoothstep(0.88, 0.99, r));
    float ang = atan(vUv.y - 0.5, vUv.x - 0.5);
    float dashes = step(0.42, fract(ang * 6.0 / 6.2831853 + uTime * 0.6));
    alpha = ring * (0.3 + 0.7 * dashes) * (0.55 + 0.45 * sin(uTime * 8.0)) * 0.9 + smoothstep(0.2, 0.55, r) * 0.07;
  }
  float pulse = 0.88 + 0.12 * sin(uTime * 15.0);
  alpha *= uAlpha * uBody * pulse;
  if (alpha < 0.004) discard;
  vec3 col = uColor * (0.9 + 0.5 * edge + 0.6 * core);
  gl_FragColor = vec4(col * alpha, alpha);
}`;

function makeSectorGeometry(halfAngle, segs = 22) {
  const pos = [], uv = [], idx = [];
  pos.push(0, 0, 0); uv.push(0, 0.5);
  for (let i = 0; i <= segs; i++) {
    const a = -halfAngle + (i / segs) * halfAngle * 2;
    pos.push(Math.sin(a), 0, Math.cos(a)); uv.push(1, i / segs);
  }
  for (let i = 1; i <= segs; i++) idx.push(0, i + 1, i);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export class TelegraphPool {
  constructor(scene) {
    this.scene = scene; this.items = [];
    const sector = makeSectorGeometry(43 * Math.PI / 180, 22);
    const sectorWide = makeSectorGeometry(56.6 * Math.PI / 180, 24);
    const circle = new THREE.PlaneGeometry(1, 1); circle.rotateX(-Math.PI / 2);
    const line = new THREE.PlaneGeometry(1, 1); line.rotateX(Math.PI / 2);
    const spawn = new THREE.PlaneGeometry(1, 1); spawn.rotateX(-Math.PI / 2);
    const spawnOuter = makeRingGeometry(0.62, 1.0);
    this.geo = { sector, sectorWide, circle, line, spawn, spawnOuter };
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uProg: { value: 0 }, uAlpha: { value: 0 }, uKind: { value: 0 }, uTime: { value: 0 }, uBody: { value: 1 }, uWide: { value: 0 }, uColor: { value: new THREE.Color(1.5, 0.28, 0.08) } },
        vertexShader: TELE_VERT, fragmentShader: TELE_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
      });
      const mesh = new THREE.Mesh(sector, mat); mesh.visible = false; mesh.renderOrder = 2; mesh.frustumCulled = false; scene.add(mesh);
      this.items.push({ mesh, mat });
    }
  }
  hideAll() { for (const it of this.items) it.mesh.visible = false; }
  update(snap, time) {
    for (let i = 0; i < 16; i++) {
      const en = snap.enemies[i], it = this.items[i]; if (!en) continue;
      const mesh = it.mesh, u = it.mat.uniforms; u.uTime.value = time;
      let on = false;
      const place = (geom, kind, prog, r, g, b, alpha, body = 1, wide = 0) => {
        mesh.geometry = geom; u.uKind.value = kind; u.uProg.value = clamp(prog, 0, 1);
        u.uColor.value.setRGB(r, g, b); u.uAlpha.value = alpha; u.uBody.value = body; u.uWide.value = wide;
      };
      const lineAt = (x, z, fx, fz, len, width, prog, r, g, b, alpha) => {
        // wide lanes read as two rails around a dark channel; brightness falls with size so big boss lanes do not white out
        const body = clamp(1.15 / Math.sqrt(width), 0.5, 1), wide = width >= 1.5 ? 1 : 0;
        place(this.geo.line, 2, prog, r, g, b, alpha, body, wide);
        mesh.position.set(x + fx * len * 0.5, 0.055, z + fz * len * 0.5);
        mesh.rotation.set(0, Math.atan2(fx, fz), 0); mesh.scale.set(width, 1, len);
      };
      const circleAt = (x, z, radius, prog, r, g, b, alpha) => {
        const body = clamp(1.4 / Math.sqrt(radius), 0.5, 1), wide = radius >= 3.6 ? 1 : 0;
        place(this.geo.circle, 1, prog, r, g, b, alpha, body, wide);
        mesh.position.set(x, 0.05, z); mesh.rotation.set(0, 0, 0); const s = radius * 2; mesh.scale.set(s, 1, s);
      };
      const sectorAt = (x, z, yaw, radius, prog, r, g, b, alpha, wide = false) => {
        // sectors keep at least 0.62 brightness so a 5 m boss cone stays legible across the whole court
        const body = clamp(1.7 / Math.sqrt(radius), 0.62, 1);
        place(wide ? this.geo.sectorWide : this.geo.sector, 0, prog, r, g, b, alpha, body, wide ? 1 : 0);
        mesh.position.set(x, 0.05, z); mesh.rotation.set(0, yaw, 0); mesh.scale.set(radius, 1, radius);
      };
      if (en.state === 1) { // spawn
        on = true;
        const boss = en.kind >= 5;
        place(this.geo.spawnOuter, 3, en.aiT / 0.9, 1.0, 0.28, 0.55, 0);
        if (en.kind === 2 || en.kind === 3 || en.kind === 4 || en.kind === 7) u.uColor.value.setRGB(1.55, 0.32, 0.08);
        else if (en.kind === 6) u.uColor.value.setRGB(1.15, 0.6, 1.75);
        else if (en.kind === 5) u.uColor.value.setRGB(0.38, 1.2, 1.35);
        mesh.position.set(en.x, 0.045, en.z); mesh.rotation.set(0, time * 1.2, 0);
        const s = (boss ? 3.6 : 1.8) + 0.16 * Math.sin(time * 9 + i); mesh.scale.set(s, 1, s);
        u.uAlpha.value = 0.45 + 0.5 * u.uProg.value;
      } else if (en.state === 2 && en.aiState === 1) {
        on = true;
        const yaw = Math.atan2(en.yawX, en.yawZ), kind = en.kind, atk = en.attack | 0, p2 = en.phase > 0.5;
        if (kind >= 5 && atk === 3) {
          // final stand: pulsing ring showing the pattern radius, brightening through the stagger window
          const stag = en.aiT >= 4.8;
          circleAt(en.x, en.z, kind === 7 ? 5.2 : kind === 5 ? 4.8 : 3.0, clamp(en.aiT / 6.0, 0.05, 1), stag ? 1.55 : 1.4, stag ? 0.78 : 0.42, stag ? 0.32 : 0.1, stag ? 0.92 : 0.72);
        } else if (kind === 0) {
          sectorAt(en.x, en.z, yaw, 2.5, en.aiT / 0.46, 1.55, 0.3, 0.08, 0.9);
        } else if (kind === 1) {
          lineAt(en.x, en.z, en.yawX, en.yawZ, 11.0, 0.55, en.aiT / 0.58, 1.25, 0.42, 1.1, 0.85);
        } else if (kind === 2) {
          circleAt(en.x, en.z, 3.35, en.aiT / 0.92, 1.65, 0.27, 0.06, 0.95);
        } else if (kind === 3) {
          sectorAt(en.x, en.z, yaw, 2.95, en.aiT / 0.55, 0.5, 1.35, 1.25, 0.92, true);
        } else if (kind === 4) {
          lineAt(en.x, en.z, en.yawX, en.yawZ, 9.0, 2.5, en.aiT / 0.55, 1.65, 0.48, 0.12, 0.9);
        } else if (kind === 5) {
          if (atk === 0) sectorAt(en.x, en.z, yaw, 5.0, en.aiT / (p2 ? 0.58 : 0.72), 0.45, 1.35, 1.45, 0.95, true);
          else if (atk === 1) circleAt(en.x, en.z, 4.2, en.aiT / (p2 ? 0.74 : 0.92), 0.42, 1.3, 1.45, 0.95);
          else lineAt(en.x, en.z, en.yawX, en.yawZ, 8.6, 3.8, en.aiT / (p2 ? 0.50 : 0.62), 0.5, 1.4, 1.5, 0.9);
        } else if (kind === 6) {
          if (atk === 0) circleAt(en.x, en.z, 2.35, en.aiT / (p2 ? 0.72 : 0.85), 1.25, 0.55, 1.8, 0.9);
          else if (atk === 1) lineAt(en.x, en.z, en.yawX, en.yawZ, 10.5, 1.6, en.aiT / (p2 ? 0.52 : 0.62), 1.3, 0.55, 1.8, 0.88);
          else circleAt(en.x, en.z, 1.5, en.aiT / 0.28, 1.5, 1.2, 2.0, 0.85);
        } else if (kind === 7) {
          if (atk === 0) circleAt(en.x, en.z, 4.3, en.aiT / (p2 ? 0.74 : 0.92), 1.75, 0.34, 0.08, 0.95);
          else if (atk === 1) lineAt(en.x, en.z, en.yawX, en.yawZ, 11.0, 2.2, en.aiT / (p2 ? 0.50 : 0.62), 1.65, 0.46, 0.1, 0.88);
          else lineAt(en.x, en.z, en.yawX, en.yawZ, 9.4, 4.2, en.aiT / (p2 ? 0.54 : 0.66), 1.8, 0.32, 0.06, 0.92);
        }
      }
      mesh.visible = on;
    }
  }
}

function makeRingGeometry(inner, outer) {
  void inner; void outer;
  const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2);
  return g;
}

// ---------------------------------------------------------------- Vowbrand sigils (Blender-authored emblems)
// Three small emissive emblems (Kindled / Frostbound / Warded) hover and turn above branded elites.
let BRAND_TEMPLATE = null;
export class BrandRig {
  static async load() {
    try {
      const gltf = await new Promise((res, rej) => new GLTFLoader().load('assets/models/brands.glb', res, undefined, rej));
      BRAND_TEMPLATE = gltf.scene;
      return true;
    } catch (e) { console.warn('brand sigils failed to load', e); return false; }
  }
  constructor(scene) {
    this.slots = []; this.ok = false;
    if (!BRAND_TEMPLATE) return;
    const names = ['', 'SigilKindled', 'SigilFrostbound', 'SigilWarded'];
    for (let i = 0; i < 8; i++) {
      const g = new THREE.Group(); g.visible = false; const parts = [null];
      for (let b = 1; b <= 3; b++) {
        const src = BRAND_TEMPLATE.getObjectByName(names[b]);
        if (!src) continue;
        const m = src.clone(true);
        m.position.set(0, 0, 0); m.rotation.set(0, 0, 0);
        m.traverse((o) => {
          if (!o.isMesh) return;
          o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false;
          const mat = o.material && o.material.clone ? o.material.clone() : o.material;
          if (mat && mat.emissive) { mat.toneMapped = false; mat.emissiveIntensity = Math.max(1, (mat.emissiveIntensity || 1) * 1.25); }
          o.material = mat;
        });
        m.visible = false; g.add(m); parts[b] = m;
      }
      scene.add(g); this.slots.push({ g, parts });
    }
    this.ok = true;
  }
  update(time, snap) {
    if (!this.ok) return;
    let n = 0;
    for (let i = 0; i < 16; i++) {
      const en = snap.enemies[i];
      if ((en.state !== 2 && en.state !== 1) || !(en.brand > 0)) continue;
      if (n >= this.slots.length) break;
      const s = this.slots[n++];
      // emblem floats above the head: boss heights are never branded, only the five enemy kinds
      const top = en.kind === 2 ? 2.55 : en.kind === 3 ? 2.05 : en.kind === 1 ? 2.2 : en.kind === 4 ? 1.35 : 1.85;
      s.g.visible = true;
      s.g.position.set(en.x, top + 0.1 + 0.07 * Math.sin(time * 2.4 + i * 1.3), en.z);
      s.g.rotation.y = time * 1.25 + i * 1.7;
      s.g.rotation.x = Math.sin(time * 1.1 + i) * 0.14;
      s.g.scale.setScalar(en.kind === 2 ? 1.75 : 1.4);
      for (let b = 1; b <= 3; b++) { const p = s.parts[b]; if (p) p.visible = en.brand === b; }
    }
    for (let k = n; k < this.slots.length; k++) this.slots[k].g.visible = false;
  }
}
