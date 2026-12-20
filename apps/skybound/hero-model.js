// SB-043/SB-051 own this file. Hero "Nova, comic-ink" - built from the SB-038
// CC0 KayKit rig (assets/hero/LICENSE.md) on the SB-042 input contract.
//
// Silhouette-first budget: the six GLB skinned meshes are merged into ONE
// SkinnedMesh (one material = one draw call), the mage's head/hair mesh is
// dropped (the face is slop at every distance; §4.2 says "Face: none"), and a
// helmet dome + wraparound visor + crest fin + shoulder blades are appended to
// the same geometry, skinned to the head/chest bones. Total hero draw calls:
// shell 1 + ink outline shell 1 + verlet cape 1 = 3 (budget 3).
//
// SB-051 comic-ink look: a three-band toon ramp replaces the PBR response, the
// palette is remapped to a bold red suit / teal visor / yellow accents, and an
// inverted-hull outline shell (same skinned geometry, back faces, expanded
// along the bind normals) inks the silhouette. Proportions are exaggerated at
// load time by scaling vertices around their dominant hand/foot bone and by
// enlarging the helmet - still one geometry, one skeleton, no extra draw.
//
// `aAccent` is a per-vertex 0..1 channel (0 suit, 0.5 yellow, 1 teal) so
// helmet/visor/crest read without a second material.
import * as THREE from "./three.module.min.js";
import { GLTFLoader } from "./vendor/GLTFLoader.js";

export const HERO_ASSET_URL = "./assets/hero/hero.glb";
const FADE = 0.15;
const MODEL_SCALE = 1.0;    // ~1.9 u silhouette at the rig's world scale (§4.2)
const MODEL_Y = -0.92;      // rig origin is at the feet; capsule centre is 0
const SWAP_DUR = 0.18;      // brief scale settle when the GLB replaces the placeholder
const CAPE_HALF_WIDTH = 0.36; // rig units; pin span across the shoulders (hero.js owns the 8x4 twin-tail grid)
const ONE_SHOT_MAX = { dash: 0.75, hit: 0.45, strike_punch: 0.35, strike_kick: 0.4, victory: Infinity };

// Hero-facing state names -> clip names baked into hero.glb.
const LOOP_CLIP = { idle: "idle", cruise: "cruise", climb: "climb", brake: "brake" };

// --- SB-051 comic-ink constants -------------------------------------------
// Palette: bold red suit, teal visor, yellow accents (the comic-ink direction).
// Values are linear-ish sRGB picked to stay saturated after the toon ramp.
const SUIT_DARK = new THREE.Color(0x3a0710);
const SUIT = new THREE.Color(0xd81f2c);
const YELLOW = new THREE.Color(0xffc81f);
const TEAL = new THREE.Color(0x1fe0c8);
const INK = new THREE.Color(0x0b0810);
const INK_THICKNESS = 0.028;  // inverted-hull expansion in rig units (~1.5% height)
const HEAD_SCALE = 1.10;      // comic head ratio: helmet reads at chase distance
const HAND_SCALE = 1.9;       // oversized gloves
const FOOT_SCALE = 1.65;      // oversized boots
// 3-step ramp: shadow / mid / lit. NearestFilter keeps the bands hard.
const TOON_STEPS = [0.36, 0.70, 1.0];

function makeToonRamp() {
  const data = new Uint8Array(TOON_STEPS.length * 4);
  for (let i = 0; i < TOON_STEPS.length; i++) {
    const v = Math.round(TOON_STEPS[i] * 255);
    data[i * 4] = v; data[i * 4 + 1] = v; data[i * 4 + 2] = v; data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, TOON_STEPS.length, 1, THREE.RGBAFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

// --- one-time geometry helpers (load-time only; never in update) -------------
// Append a THREE geometry to the accumulator with a rigid bone binding.
// `matrix` places it in rig space, `bone` is the skin joint it rides, and
// `accent` is the per-vertex palette channel (0 shell .. 1 warm white).
function makeAccumulator() {
  return { pos: [], nor: [], uv: [], joint: [], weight: [], accent: [], index: [], count: 0 };
}

const _m3 = new THREE.Matrix3();
const _v = new THREE.Vector3();
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
// additive bone layer temps (no per-frame allocation)
const _xAxis = new THREE.Vector3(1, 0, 0);
const _qAdd = new THREE.Quaternion();

function appendGeometry(acc, geo, matrix, bone, accent) {
  const pos = geo.getAttribute("position");
  const nor = geo.getAttribute("normal");
  const uv = geo.getAttribute("uv");
  const idx = geo.index;
  if (matrix) _m3.getNormalMatrix(matrix);
  for (let i = 0; i < pos.count; i++) {
    _v.fromBufferAttribute(pos, i);
    if (matrix) _v.applyMatrix4(matrix);
    acc.pos.push(_v.x, _v.y, _v.z);
    if (nor) {
      _v.fromBufferAttribute(nor, i);
      if (matrix) _v.applyMatrix3(_m3).normalize();
      acc.nor.push(_v.x, _v.y, _v.z);
    } else {
      acc.nor.push(0, 1, 0);
    }
    if (uv) acc.uv.push(uv.getX(i), uv.getY(i)); else acc.uv.push(0, 0);
    acc.joint.push(bone, 0, 0, 0);
    acc.weight.push(1, 0, 0, 0);
    acc.accent.push(accent);
  }
  if (idx) {
    for (let i = 0; i < idx.count; i++) acc.index.push(acc.count + idx.getX(i));
  } else {
    for (let i = 0; i < pos.count; i++) acc.index.push(acc.count + i);
  }
  acc.count += pos.count;
}

// Copy a GLB skinned primitive verbatim (it already carries joints/weights).
function appendSkinned(acc, geo, accent) {
  const pos = geo.getAttribute("position");
  const nor = geo.getAttribute("normal");
  const uv = geo.getAttribute("uv");
  const joint = geo.getAttribute("skinIndex");
  const weight = geo.getAttribute("skinWeight");
  const idx = geo.index;
  for (let i = 0; i < pos.count; i++) {
    acc.pos.push(pos.getX(i), pos.getY(i), pos.getZ(i));
    acc.nor.push(nor ? nor.getX(i) : 0, nor ? nor.getY(i) : 1, nor ? nor.getZ(i) : 0);
    acc.uv.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
    acc.joint.push(joint.getX(i), joint.getY(i), joint.getZ(i), joint.getW(i));
    acc.weight.push(weight.getX(i), weight.getY(i), weight.getZ(i), weight.getW(i));
    acc.accent.push(accent);
  }
  if (idx) {
    for (let i = 0; i < idx.count; i++) acc.index.push(acc.count + idx.getX(i));
  } else {
    for (let i = 0; i < pos.count; i++) acc.index.push(acc.count + i);
  }
  acc.count += pos.count;
}

// Faceted look: strip the index and rebuild normals so every face is flat.
function flat(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
}

function buildGeometry(acc) {  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(acc.pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(acc.nor, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(acc.uv, 2));
  geo.setAttribute("skinIndex", new THREE.Uint8BufferAttribute(acc.joint, 4));
  geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(acc.weight, 4));
  geo.setAttribute("aAccent", new THREE.Float32BufferAttribute(acc.accent, 1));
  geo.setIndex(acc.index);
  geo.computeBoundingSphere();
  return geo;
}

// --- the Nova look ---------------------------------------------------------
// Toon shell: a 3-band MeshToonMaterial carries the same skinned geometry and
// atlas detail, with the comic palette + a hot rim folded in at compile time.
function makeHeroMaterial(srcMat) {
  const mat = new THREE.MeshToonMaterial({
    color: 0xffffff,
    map: srcMat && srcMat.map ? srcMat.map : null,
    gradientMap: makeToonRamp(),
  });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aAccent;\nvarying float vAccent;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAccent = aAccent;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vAccent;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        // Comic palette: the atlas is detail/luminance only. Suit red by
        // default, yellow for mid accents (gloves/crest/gem), teal at the top
        // of the accent range (visor, pauldron edge).
        float luma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        vec3 suitCol = mix(vec3(0.34, 0.03, 0.06), vec3(1.0, 0.15, 0.18), smoothstep(0.06, 0.62, luma));
        vec3 midCol = mix(vec3(0.78, 0.46, 0.04), vec3(1.0, 0.82, 0.10), smoothstep(0.1, 0.7, luma));
        vec3 accentCol = mix(midCol, vec3(0.10, 0.92, 0.82), smoothstep(0.55, 0.95, vAccent));
        diffuseColor.rgb = mix(suitCol, accentCol, smoothstep(0.22, 0.55, vAccent));
        // Hard ink terminator: a touch of ink keeps the bands drawn, not muddy.
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.03, 0.07), 0.10);`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        // Hot rim (comic highlight), stronger on the suit, weaker on the visor.
        float rimF = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 3.0) * (1.0 - 0.5 * vAccent);
        totalEmissiveRadiance += vec3(1.0, 0.72, 0.35) * rimF * 1.25;
        // Visor glow: the teal band is the one lit-from-within surface.
        totalEmissiveRadiance += vec3(0.12, 0.88, 0.78) * smoothstep(0.55, 1.0, vAccent) * 0.9;`);
  };
  mat.customProgramCacheKey = () => "nova-hero-comic-ink";
  mat.needsUpdate = true;
  return mat;
}

// Inverted-hull ink shell: same skinned geometry, back faces only, pushed out
// along the bind-space normal BEFORE skinning so it tracks every pose.
function makeInkMaterial() {
  const mat = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        // bind-space normal: expands before skinning, so the ink follows poses
        transformed += normal * ${INK_THICKNESS.toFixed(4)};`);
  };
  mat.customProgramCacheKey = () => "nova-ink-outline";
  return mat;
}

export class HeroModel {
  constructor(url = HERO_ASSET_URL) {
    this.group = new THREE.Group();
    this.group.position.y = MODEL_Y;
    this.group.scale.setScalar(MODEL_SCALE);
    this._pivot = new THREE.Group();
    this._pivot.rotation.y = Math.PI; // asset faces +Z, Skybound forward is -Z
    this.group.add(this._pivot);

    this.ready = false;
    this.failed = false;
    this.active = false;
    this.onReady = null;
    this.onFail = null;

    this._mixer = null;
    this._actions = new Map();
    this._current = null;
    this._state = null;
    this._locoState = "idle";
    this._override = null;
    this._overrideLeft = 0;
    this._victory = false;
    this._anchorBone = null;
    this._swapT = 0;
    this._speedN = 0;
    this.material = null;
    // SB-051 pose layer (land squash / run lean / jump stretch), written by
    // hero.js every frame; applied after the swap scale so they never fight.
    this._squash = 0;   // 0..1 landing squash
    this._stretch = 0;  // 0..1 jump stretch
    this._lean = 0;     // rad, forward lean (+ = nose down toward -Z)
    this._bob = 0;      // rig units, run-cycle bounce
    // SB-051 additive bone layer (run cycle / crouch / take-off), applied
    // after the mixer so it layers over whatever GLB clip is playing.
    this._runW = 0; this._runPhase = 0; this._landW = 0; this._jumpW = 0;
    this._bone = null;

    try {
      new GLTFLoader().load(url, (gltf) => this._onLoad(gltf), undefined, (err) => this._onError(err));
    } catch (err) {
      this._onError(err);
    }
  }

  _onLoad(gltf) {
    const model = gltf.scene;
    model.updateMatrixWorld(true);

    // Collect the skinned primitives; the head mesh (face + hair blob) is
    // dropped - the helmet below replaces it.
    const prims = [];
    const allPrims = [];
    let skeleton = null;
    let bindMatrix = null;
    model.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      allPrims.push(o);
      if (!skeleton) { skeleton = o.skeleton; bindMatrix = o.bindMatrix; }
      if (/head/i.test(o.name)) return;
      prims.push(o);
    });
    if (!skeleton || !prims.length) { this._onError(new Error("no skinned meshes")); return; }

    let headIdx = -1, chestIdx = -1;
    // SB-051 exaggeration targets (KayKit rig names): hands and feet.
    const handIdx = [], footIdx = [];
    for (let i = 0; i < skeleton.bones.length; i++) {
      const n = skeleton.bones[i].name;
      if (n === "head") headIdx = i;
      if (n === "chest") chestIdx = i;
      if (/^hand/i.test(n)) handIdx.push(i);
      if (/^(foot|toes)/i.test(n)) footIdx.push(i);
    }
    if (headIdx < 0) headIdx = 0;
    if (chestIdx < 0) chestIdx = 0;

    // Bind-space bone frames (mesh space = rig space; all mesh nodes share the
    // rig's identity transform). inverse(IBM) = bone world matrix at bind.
    const headBind = new THREE.Matrix4().copy(skeleton.boneInverses[headIdx]).invert();
    const chestBind = new THREE.Matrix4().copy(skeleton.boneInverses[chestIdx]).invert();
    const headPos = new THREE.Vector3().setFromMatrixPosition(headBind);
    const chestPos = new THREE.Vector3().setFromMatrixPosition(chestBind);

    const acc = makeAccumulator();
    let bodyStart = -1, bodyCount = 0;
    for (const o of prims) {
      if (/body/i.test(o.name)) { bodyStart = acc.count; bodyCount = o.geometry.getAttribute("position").count; }
      appendSkinned(acc, o.geometry, 0);
    }
    // Taper the robe: the mage's bell hem is what makes the hero a blob. Below
    // the belt, pull x/z in toward the legs so the silhouette narrows to the
    // boots (§4.2 "taper to boots"). Weights are untouched, so the skirt still
    // follows the hips; only the bind-space shape changes.
    if (bodyStart >= 0) {
      for (let i = bodyStart; i < bodyStart + bodyCount; i++) {
        const y = acc.pos[i * 3 + 1];
        const k = y < 1.0 ? 0.74 + 0.26 * clamp01((y - 0.42) / 0.58) : 1;
        acc.pos[i * 3] *= k;
        acc.pos[i * 3 + 2] *= k;
        acc.nor[i * 3] *= 1 / k;
        acc.nor[i * 3 + 2] *= 1 / k;
        const nl = Math.hypot(acc.nor[i * 3], acc.nor[i * 3 + 1], acc.nor[i * 3 + 2]) || 1;
        acc.nor[i * 3] /= nl; acc.nor[i * 3 + 1] /= nl; acc.nor[i * 3 + 2] /= nl;
      }
    }

    // --- SB-051 exaggerated proportions -------------------------------------
    // Scale every vertex that belongs to a hand/foot bone around that bone's
    // bind position. Uniform scale in bind space, so normals stay valid; the
    // blended wrist/ankle verts scale by their weight (no seam pop).
    const _center = new THREE.Vector3();
    const _boneM = new THREE.Matrix4();
    const emphasizeBone = (boneList, factor, accent) => {
      for (const bi of boneList) {
        _boneM.copy(skeleton.boneInverses[bi]).invert();
        _center.setFromMatrixPosition(_boneM);
        for (let i = 0; i < acc.count; i++) {
          let w = 0;
          for (let k = 0; k < 4; k++) {
            if (acc.joint[i * 4 + k] === bi) { w = acc.weight[i * 4 + k]; break; }
          }
          if (w <= 0.001) continue;
          const k = 1 + (factor - 1) * w;
          acc.pos[i * 3] = _center.x + (acc.pos[i * 3] - _center.x) * k;
          acc.pos[i * 3 + 1] = _center.y + (acc.pos[i * 3 + 1] - _center.y) * k;
          acc.pos[i * 3 + 2] = _center.z + (acc.pos[i * 3 + 2] - _center.z) * k;
          // yellow gloves/boots: blend the accent channel toward 0.5
          acc.accent[i] += (accent - acc.accent[i]) * w;
        }
      }
    };
    emphasizeBone(handIdx, HAND_SCALE, 0.5);
    emphasizeBone(footIdx, FOOT_SCALE, 0.5);

    // --- helmet: helmet-first, no face (§4.2) --------------------------------
    // hc sits above the head bone; every piece is rigid-bound to it and the
    // whole helmet is scaled up around hc for the comic head ratio.
    const hc = headPos.clone().add(new THREE.Vector3(0, 0.18, 0));
    const helmetM = new THREE.Matrix4().makeTranslation(hc.x, hc.y, hc.z)
      .multiply(new THREE.Matrix4().makeScale(HEAD_SCALE, HEAD_SCALE, HEAD_SCALE));
    const localM = (x, y, z, rx = 0, ry = 0, rz = 0) => helmetM.clone()
      .multiply(new THREE.Matrix4().makeTranslation(x, y, z))
      .multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
    // faceted crown: low-segment cap, flat normals -> deliberate, not a bald ball
    const dome = flat(new THREE.SphereGeometry(0.27, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.60));
    dome.scale(1.0, 1.10, 1.16);
    appendGeometry(acc, dome, helmetM, headIdx, 0.04);
    // nape shell closes the back of the helmet down past the brow
    const nape = flat(new THREE.SphereGeometry(0.265, 8, 5, Math.PI * 0.5, Math.PI, Math.PI * 0.18, Math.PI * 0.72));
    nape.scale(1.0, 1.05, 1.12);
    appendGeometry(acc, nape, helmetM, headIdx, 0.04);
    // brow ridge juts over the visor
    const brow = new THREE.BoxGeometry(0.42, 0.055, 0.12);
    appendGeometry(acc, brow, localM(0, 0.075, 0.20, -0.18), headIdx, 0.12);
    // wraparound visor band - the one bright horizontal the helmet needs. The
    // rig faces +Z in its own frame (the model group flips it by PI).
    const visor = new THREE.CylinderGeometry(0.272, 0.262, 0.10, 16, 1, true, -1.28, 2.56);
    appendGeometry(acc, visor, localM(0, -0.035, 0.015, -0.10), headIdx, 1.0);
    // jaw guard: tapered wedge under the visor
    const jaw = new THREE.CylinderGeometry(0.20, 0.145, 0.16, 6, 1, false, -1.2, 2.4);
    jaw.rotateY(-Math.PI / 2);
    appendGeometry(acc, jaw, localM(0, -0.135, 0.10, 0.22), headIdx, 0.10);
    // ear discs anchor the helmet sides
    for (const side of [-1, 1]) {
      const ear = new THREE.CylinderGeometry(0.075, 0.075, 0.05, 8);
      ear.rotateZ(Math.PI / 2);
      appendGeometry(acc, ear, localM(side * 0.255, -0.01, 0.02), headIdx, 0.25);
    }
    // crest: swept twin-spike fin, the 64 px top notch. Two thin blades splayed
    // into a V so the crest reads from BEHIND (the chase view), not just side-on.
    const crestShape = new THREE.Shape();
    crestShape.moveTo(-0.18, 0.0);
    crestShape.lineTo(0.22, 0.0);
    crestShape.lineTo(0.10, 0.28);
    crestShape.lineTo(0.02, 0.20);
    crestShape.lineTo(-0.08, 0.36);
    crestShape.lineTo(-0.21, 0.12);
    crestShape.closePath();
    for (const side of [-1, 1]) {
      const crest = new THREE.ExtrudeGeometry(crestShape, { depth: 0.055, bevelEnabled: false });
      crest.translate(0, 0, -0.0275);
      const crestM = helmetM.clone()
        .multiply(new THREE.Matrix4().makeTranslation(side * 0.035, 0.18, 0.02))
        .multiply(new THREE.Matrix4().makeRotationZ(side * 0.26))
        .multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2));
      appendGeometry(acc, crest, crestM, headIdx, 0.5);
    }
    // chest emblem: one saturated dot on the torso (yellow accent)
    const gem = new THREE.OctahedronGeometry(0.085);
    gem.scale(0.8, 1.2, 0.35);
    appendGeometry(acc, gem, new THREE.Matrix4().makeTranslation(chestPos.x, chestPos.y + 0.10, chestPos.z + 0.36), chestIdx, 0.5);

    // --- shoulder blades: the 40%-height silhouette line -------------------
    for (const side of [-1, 1]) {
      const padShape = new THREE.Shape();
      padShape.moveTo(-0.14, -0.08);
      padShape.lineTo(0.16, -0.03);
      padShape.lineTo(0.12, 0.08);
      padShape.lineTo(-0.11, 0.06);
      padShape.closePath();
      const pad = new THREE.ExtrudeGeometry(padShape, { depth: 0.24, bevelEnabled: false });
      pad.translate(0, 0, -0.12);
      pad.rotateY(Math.PI / 2); // blade runs front-back, flares in X
      const padM = new THREE.Matrix4().makeTranslation(chestPos.x + side * 0.29, chestPos.y + 0.14, chestPos.z)
        .multiply(new THREE.Matrix4().makeRotationZ(side * -0.40));
      appendGeometry(acc, pad, padM, chestIdx, 0.22);
      // warm leading edge on each pad: a thin strip, not a white slab
      const edge = new THREE.BoxGeometry(0.035, 0.05, 0.26);
      const edgeM = new THREE.Matrix4().makeTranslation(chestPos.x + side * 0.41, chestPos.y + 0.19, chestPos.z)
        .multiply(new THREE.Matrix4().makeRotationZ(side * -0.40));
      appendGeometry(acc, edge, edgeM, chestIdx, 1.0);
    }

    const geo = buildGeometry(acc);
    const srcMat = prims[0].material;
    this.material = makeHeroMaterial(srcMat);
    const parent = model.getObjectByName("Rig_Medium") || model;
    const merged = new THREE.SkinnedMesh(geo, this.material);
    merged.name = "Nova_Shell";
    merged.castShadow = true;
    merged.frustumCulled = false; // skinned bounds move with the pose
    merged.bind(skeleton, bindMatrix);
    merged.bindMode = prims[0].bindMode;
    merged.position.copy(prims[0].position);
    merged.rotation.copy(prims[0].rotation);
    merged.scale.copy(prims[0].scale);
    // Ink outline: the same geometry and skeleton on a back-face shell. It is
    // the third and last hero draw call (shell + ink + cape).
    const ink = new THREE.SkinnedMesh(geo, makeInkMaterial());
    ink.name = "Nova_Ink";
    ink.castShadow = false;
    ink.receiveShadow = false;
    ink.frustumCulled = false;
    ink.renderOrder = -1;
    ink.bind(skeleton, bindMatrix);
    ink.bindMode = merged.bindMode;
    ink.position.copy(merged.position);
    ink.rotation.copy(merged.rotation);
    ink.scale.copy(merged.scale);
    for (const o of allPrims) o.parent.remove(o);
    parent.add(merged);
    parent.add(ink);
    this._shell = merged;
    this._ink = ink;

    this._model = model;
    this._pivot.add(model);

    this._mixer = new THREE.AnimationMixer(model);
    for (const clip of gltf.animations) {
      if (!clip.name) continue;
      const action = this._mixer.clipAction(clip);
      const looping = clip.name in LOOP_CLIP;
      action.setLoop(looping ? THREE.LoopRepeat : THREE.LoopOnce, looping ? Infinity : 1);
      action.clampWhenFinished = !looping;
      action.enabled = true;
      action.setEffectiveWeight(0);
      this._actions.set(clip.name, action);
    }
    this._anchorBone = model.getObjectByName("chest") || model.getObjectByName("spine") || model.getObjectByName("hips");
    // Limbs for the additive action layer. GLTFLoader sanitizes bone names
    // ("upperleg.l" -> "upperlegl"), so match by pattern + side. Missing bones
    // are simply skipped.
    const sideBone = (prefix, side) => {
      const re = new RegExp(`^${prefix}\\.?${side}$`, "i");
      return skeleton.bones.find((b) => re.test(b.name)) || null;
    };
    this._bone = {
      hipL: sideBone("upperleg", "l"), hipR: sideBone("upperleg", "r"),
      kneeL: sideBone("lowerleg", "l"), kneeR: sideBone("lowerleg", "r"),
      armL: sideBone("upperarm", "l"), armR: sideBone("upperarm", "r"),
      elbowL: sideBone("lowerarm", "l"), elbowR: sideBone("lowerarm", "r"),
    };

    this.ready = true;
    this.active = true;
    this._swapT = 0;
    this._play("idle", 0, true);
    if (this.onReady) this.onReady();
  }

  _onError(err) {
    this.failed = true;
    this.active = false;
    console.warn("[hero] hero.glb failed to load; keeping procedural hero.", err);
    if (this.onFail) this.onFail(err);
  }

  // Crossfade to a clip. restart=true replays one-shots from frame 0.
  _play(name, fade = FADE, restart = false) {
    const action = this._actions.get(name);
    if (!action) return;
    if (action === this._current && !restart) return;
    const prev = this._current;
    if (restart || !action.isRunning()) action.reset();
    action.setEffectiveWeight(1).play();
    if (prev && prev !== action) {
      if (fade > 0) {
        action.fadeIn(fade);
        prev.fadeOut(fade);
      } else {
        prev.stop();
        action.setEffectiveWeight(1);
      }
    } else if (fade > 0 && !prev) {
      action.fadeIn(fade);
    }
    this._current = action;
    this._state = name;
  }

  // Locomotion is the resting state: idle/cruise/climb/brake, with the cruise
  // loop time-scaled by speed. Ignored while a one-shot or victory owns the pose.
  setLocomotion(state, speedN = 0) {
    this._locoState = state in LOOP_CLIP ? state : "idle";
    this._speedN = speedN;
    if (!this.active || this._override || this._victory) return;
    const action = this._actions.get(this._locoState);
    if (action) {
      const ts = this._locoState === "cruise" ? 0.7 + speedN * 1.2
        : this._locoState === "climb" ? 1.15
          : this._locoState === "brake" ? 0.9 : 1;
      action.setEffectiveTimeScale(ts);
    }
    this._play(this._locoState, FADE);
  }

  playOneShot(name) {
    if (!this.active || this._victory) return;
    const action = this._actions.get(name);
    if (!action) return;
    this._override = name;
    this._overrideLeft = ONE_SHOT_MAX[name] ?? Math.min(action.getClip().duration, 0.8);
    this._play(name, FADE, true);
  }

  setVictory(on) {
    if (!this.active) return;
    this._victory = !!on;
    if (this._victory) {
      this._override = "victory";
      this._overrideLeft = Infinity;
      this._play("victory", FADE, true);
    } else {
      this._override = null;
      this._overrideLeft = 0;
      this._play(this._locoState, FADE);
    }
  }

  reset() {
    this._victory = false;
    this._override = null;
    this._overrideLeft = 0;
    this._locoState = "idle";
    this._speedN = 0;
    this._swapT = 1;
    this._squash = 0; this._stretch = 0; this._lean = 0; this._bob = 0;
    this._runW = 0; this._runPhase = 0; this._landW = 0; this._jumpW = 0;
    this.group.scale.setScalar(MODEL_SCALE);
    this.group.rotation.x = 0;
    this.group.position.y = MODEL_Y;
    if (!this.active) return;
    for (const action of this._actions.values()) action.stop();
    this._current = null;
    this._state = null;
    this._play("idle", 0, true);
  }

  // Fill cape pin positions in WORLD space from the chest/spine bone. The
  // caller reuses the same Vector3 array every frame (zero allocations).
  fillCapeAnchors(anchors, cols) {
    const bone = this._anchorBone;
    if (!bone) return false;
    bone.updateWorldMatrix(true, false);
    const m = bone.matrixWorld;
    for (let c = 0; c < cols; c++) {
      const u = cols > 1 ? c / (cols - 1) : 0.5;
      anchors[c].set((u - 0.5) * CAPE_HALF_WIDTH * 2, 0.14, -0.20).applyMatrix4(m);
    }
    return true;
  }

  // SB-051: hero.js writes the action pose here (land squash, jump stretch,
  // run lean/bob). Applied on top of the swap scale, so they compose cleanly.
  setActionPose(squash, stretch, lean, bob) {
    this._squash = squash;
    this._stretch = stretch;
    this._lean = lean;
    this._bob = bob;
  }

  // SB-051: additive limb layer. runW/landW/jumpW are 0..1 pose weights and
  // runPhase is the stride phase; everything is applied after the mixer.
  setActionBones(runW, runPhase, landW, jumpW) {
    this._runW = runW;
    this._runPhase = runPhase;
    this._landW = landW;
    this._jumpW = jumpW;
  }

  _addBoneRot(bone, angle) {
    if (!bone || Math.abs(angle) < 1e-4) return;
    _qAdd.setFromAxisAngle(_xAxis, angle);
    bone.quaternion.multiply(_qAdd);
  }

  _applyActionBones() {
    const b = this._bone;
    if (!b) return;
    const runW = this._runW, landW = this._landW, jumpW = this._jumpW;
    if (runW > 0.01) {
      const s = Math.sin(this._runPhase);
      this._addBoneRot(b.hipL, s * 0.85 * runW);
      this._addBoneRot(b.hipR, -s * 0.85 * runW);
      this._addBoneRot(b.kneeL, -Math.max(0, -s) * 1.15 * runW);
      this._addBoneRot(b.kneeR, -Math.max(0, s) * 1.15 * runW);
      this._addBoneRot(b.armL, -s * 0.7 * runW);
      this._addBoneRot(b.armR, s * 0.7 * runW);
      this._addBoneRot(b.elbowL, -0.55 * runW);
      this._addBoneRot(b.elbowR, -0.55 * runW);
    }
    if (landW > 0.01) {
      this._addBoneRot(b.hipL, -0.75 * landW);
      this._addBoneRot(b.hipR, -0.75 * landW);
      this._addBoneRot(b.kneeL, 1.15 * landW);
      this._addBoneRot(b.kneeR, 1.15 * landW);
      this._addBoneRot(b.armL, -0.5 * landW);
      this._addBoneRot(b.armR, -0.5 * landW);
    }
    if (jumpW > 0.01) {
      // take-off: lead knee drives up, trailing leg extends, both arms sweep up
      this._addBoneRot(b.hipL, 0.55 * jumpW);
      this._addBoneRot(b.hipR, -0.45 * jumpW);
      this._addBoneRot(b.kneeL, -1.25 * jumpW);
      this._addBoneRot(b.kneeR, -0.45 * jumpW);
      this._addBoneRot(b.armL, 1.25 * jumpW);
      this._addBoneRot(b.armR, 1.25 * jumpW);
    }
  }

  update(dt) {
    if (!this.active) return;
    let swap = 1;
    if (this._swapT < 1) {
      this._swapT = Math.min(1, this._swapT + dt / SWAP_DUR);
      const u = this._swapT;
      swap = 0.9 + 0.1 * u * u * (3 - 2 * u);
    }
    // SB-051 action layer: squash widens and shortens, stretch narrows and
    // lengthens. The rig origin is at the feet, so both compress toward the
    // ground instead of floating the hero.
    const sq = this._squash, st = this._stretch;
    const sy = swap * (1 - 0.30 * sq + 0.18 * st);
    const sxz = swap * (1 + 0.16 * sq - 0.10 * st);
    this.group.scale.set(MODEL_SCALE * sxz, MODEL_SCALE * sy, MODEL_SCALE * sxz);
    this.group.rotation.x = this._lean;
    this.group.position.y = MODEL_Y + this._bob;
    if (this._override && this._overrideLeft !== Infinity) {
      this._overrideLeft -= dt;
      if (this._overrideLeft <= 0) {
        this._override = null;
        this._play(this._locoState, FADE);
      }
    }
    this._mixer.update(dt);
    this._applyActionBones();
  }
}
