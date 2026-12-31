// Runtime rig/animation controller for the baked Hoshi GLB.
// The simulation core owns physics; this module only poses the character.

function need(root, name) {
  const n = root.getObjectByName(name);
  if (!n) throw new Error(`Hoshi model is missing ${name}`);
  return n;
}

function damp(a, b, lambda, dt) {
  return a + (b - a) * (1 - Math.exp(-lambda * dt));
}

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

export function createHoshi(root) {
  const rig = {
    root,
    visual: need(root, "rigVisual"),
    upper: need(root, "rigUpper"),
    head: need(root, "rigHead"),
    legL: need(root, "rigLegL"),
    legR: need(root, "rigLegR"),
    armL: need(root, "rigArmL"),
    armR: need(root, "rigArmR"),
    tailL: need(root, "rigTailL"),
    tailR: need(root, "rigTailR"),
    eyeL: need(root, "rigEyeL"),
    eyeR: need(root, "rigEyeR"),
  };

  const a = {
    squash: 0, squashVel: 0, runPhase: 0, twirl: 1, yaw: 0.25, lean: 0,
    legLX: 0, legRX: 0, armLX: 0, armRX: 0, armLZ: -0.3, armRZ: 0.3,
    headTilt: 0, headNod: 0, tailLX: 0.16, tailRX: 0.16, tailLZ: -0.08, tailRZ: 0.08,
    blinkTimer: 2.4, blink: 0,
  };

  function reset() {
    a.squash = 0; a.squashVel = 0; a.runPhase = 0; a.twirl = 1; a.yaw = 0.25; a.lean = 0;
    a.legLX = 0; a.legRX = 0; a.armLX = 0; a.armRX = 0; a.armLZ = -0.3; a.armRZ = 0.3;
    a.headTilt = 0; a.headNod = 0; a.tailLX = 0.16; a.tailRX = 0.16; a.tailLZ = -0.08; a.tailRZ = 0.08;
    a.blinkTimer = 2.4; a.blink = 0;
    rig.visual.scale.set(1, 1, 1);
    rig.visual.rotation.set(0, 0, 0);
    rig.upper.position.y = 0.44;
    rig.legL.rotation.set(0, 0, -0.035);
    rig.legR.rotation.set(0, 0, 0.035);
    rig.armL.rotation.set(0, 0, -0.3);
    rig.armR.rotation.set(0, 0, 0.3);
    rig.head.rotation.set(0, 0, 0);
    rig.tailL.rotation.set(0.16, 0, -0.08);
    rig.tailR.rotation.set(0.16, 0, 0.08);
    rig.eyeL.scale.y = 1;
    rig.eyeR.scale.y = 1;
  }

  function impulse(amount) {
    a.squashVel += amount;
  }

  function twirl() {
    a.twirl = 0;
    a.squashVel -= 2.0;
  }

  function update(dt, s) {
    const t = s.elapsed;
    const onGround = s.grounded && !s.won;
    const speedRatio = clamp(Math.abs(s.vx) / 6.2, 0, 1);
    const run = onGround ? speedRatio : 0;
    const won = s.won;

    if (onGround && Math.abs(s.vx) > 0.25) a.runPhase += dt * (7.5 + 6.5 * speedRatio);

    // Springy squash & stretch.
    a.squashVel += (-a.squash * 210 - a.squashVel * 20) * dt;
    a.squash += a.squashVel * dt;
    a.squash = clamp(a.squash, -0.3, 0.42);
    rig.visual.scale.set(1 + a.squash * 0.12, 1 - a.squash * 0.24, 1 + a.squash * 0.12);

    // Double-jump twirl.
    let twirlAngle = 0;
    if (a.twirl < 1) {
      a.twirl = Math.min(1, a.twirl + dt / 0.46);
      const e = 1 - Math.pow(1 - a.twirl, 3);
      twirlAngle = e * Math.PI * 2;
    }
    rig.visual.rotation.y = twirlAngle;

    let targetYaw = s.facing * (0.3 + 0.08 * speedRatio);
    if (won) targetYaw = 0;
    a.yaw = damp(a.yaw, targetYaw, 10, dt);
    rig.root.position.set(s.x, s.y, 0);
    rig.root.rotation.y = a.yaw;

    let targetLean = -s.facing * speedRatio * 0.085;
    if (!onGround && !won) targetLean = clamp(-s.vx * 0.016, -0.1, 0.1);
    if (won) targetLean = Math.sin(t * 6.2) * 0.035;
    a.lean = damp(a.lean, targetLean, 9, dt);
    rig.visual.rotation.z = a.lean;

    const runBob = onGround ? Math.abs(Math.sin(a.runPhase)) * 0.042 * run : 0;
    const idleBob = onGround ? Math.sin(t * 2.1) * 0.007 * (1 - run) : 0;
    rig.upper.position.y = 0.44 + runBob + idleBob;

    const swing = Math.sin(a.runPhase) * run;
    let legLT = -swing;
    let legRT = swing;
    if (won) {
      const hop = Math.sin(t * 6.3);
      legLT = -0.26 + hop * 0.3;
      legRT = -0.26 - hop * 0.3;
    } else if (!onGround) {
      const rising = s.vy > 0;
      legLT = rising ? -0.74 : -0.36;
      legRT = rising ? 0.42 : 0.3;
    }
    a.legLX = damp(a.legLX, legLT, 15, dt);
    a.legRX = damp(a.legRX, legRT, 15, dt);
    rig.legL.rotation.set(a.legLX, 0, -0.035);
    rig.legR.rotation.set(a.legRX, 0, 0.035);

    let armLZT = -0.3 - Math.sin(t * 2.1) * 0.03;
    let armRZT = 0.3 + Math.sin(t * 2.1) * 0.03;
    let armLXT = swing * 0.85;
    let armRXT = -swing * 0.85;
    if (won) {
      const wave = Math.sin(t * 7.4) * 0.16;
      armLZT = -2.05 + wave;
      armRZT = 2.05 - wave;
      armLXT = 0;
      armRXT = 0;
    } else if (!onGround) {
      const rising = s.vy > 0;
      armLZT = rising ? -1.72 : -1.3;
      armRZT = rising ? 1.72 : 1.3;
      armLXT = rising ? 0.1 : -0.2;
      armRXT = rising ? 0.1 : -0.2;
    }
    a.armLZ = damp(a.armLZ, armLZT, 13, dt);
    a.armRZ = damp(a.armRZ, armRZT, 13, dt);
    a.armLX = damp(a.armLX, armLXT, 14, dt);
    a.armRX = damp(a.armRX, armRXT, 14, dt);
    rig.armL.rotation.set(a.armLX, 0, a.armLZ);
    rig.armR.rotation.set(a.armRX, 0, a.armRZ);

    let headTiltT = s.facing * 0.05 * (onGround ? 0.6 + 0.4 * speedRatio : 0.35) + Math.sin(t * 1.8) * 0.018;
    let headNodT = onGround ? Math.sin(a.runPhase * 2) * 0.028 * run : -0.06;
    if (won) {
      headTiltT = Math.sin(t * 4.7) * 0.085;
      headNodT = Math.sin(t * 6.3 + 0.6) * 0.045;
    }
    a.headTilt = damp(a.headTilt, headTiltT, 8, dt);
    a.headNod = damp(a.headNod, headNodT, 9, dt);
    rig.head.rotation.set(a.headNod, 0, a.headTilt);

    const lift = onGround ? 0 : clamp(s.vy / 10, -0.8, 1);
    const flare = won ? 0.22 + Math.sin(t * 6.8) * 0.09 : lift * 0.19;
    const sway = Math.sin(t * 2.5) * 0.085 + Math.sin(a.runPhase) * 0.06 * run;
    const tailX = 0.16 + (onGround ? 0 : -lift * 0.08) + Math.sin(t * 2.1 + 0.5) * 0.035;
    a.tailLZ = damp(a.tailLZ, -0.08 - flare + sway, 9, dt);
    a.tailRZ = damp(a.tailRZ, 0.08 + flare + sway * 0.85, 9, dt);
    a.tailLX = damp(a.tailLX, tailX, 9, dt);
    a.tailRX = damp(a.tailRX, tailX, 9, dt);
    rig.tailL.rotation.set(a.tailLX, 0, a.tailLZ);
    rig.tailR.rotation.set(a.tailRX, 0, a.tailRZ);

    // Blink.
    a.blinkTimer -= dt;
    if (a.blinkTimer <= 0) {
      const rnd = Math.sin(t * 12.9898 + 4.1) * 43758.5453;
      a.blinkTimer = 2.3 + (rnd - Math.floor(rnd)) * 2.7;
      a.blink = 0.14;
    }
    let openness = 1;
    if (a.blink > 0) {
      a.blink = Math.max(0, a.blink - dt);
      const u = clamp(a.blink / 0.14, 0, 1);
      openness = 1 - 0.9 * Math.sin(u * Math.PI);
    }
    rig.eyeL.scale.y = openness;
    rig.eyeR.scale.y = openness;
  }

  return { root, rig, reset, update, impulse, twirl };
}
