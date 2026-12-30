// Emberwake effects: pooled particles, fire/ice/lightning spell visuals,
// ground decals, projectile ghosts and pooled spell lights.
import * as THREE from 'three';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;

function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
function rnd(a = 1, b) { if (b === undefined) { b = a; a = 0; } return a + Math.random() * (b - a); }

const NOISE = `
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for(int i=0;i<4;i++){ v += a*vn(p); p = p*2.03 + vec2(13.1, 7.7); a *= 0.5; } return v; }
`;

// ---------------------------------------------------------------- points
class ParticlePool {
  constructor(scene, max, additive) {
    this.max = max; this.additive = additive; this.cursor = 0;
    this.items = Array.from({ length: max }, () => ({ life: 0, max: 1, x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, size0: 1, size1: 0, r0: 1, g0: 1, b0: 1, r1: 1, g1: 1, b1: 1, alpha: 1, grav: 0, drag: 0 }));
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 4); this.siz = new Float32Array(max);
    for (let i = 0; i < max; i++) { this.pos[i * 3 + 1] = -50; this.siz[i] = 0; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.siz, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 1000 }, uAdd: { value: additive ? 1 : 0 } },
      vertexShader: `attribute float aSize; attribute vec4 aColor; varying vec4 vColor; uniform float uScale;
        void main(){ vColor = aColor; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(aSize * uScale / max(0.5, -mv.z), 1.0, 220.0); }`,
      fragmentShader: `precision highp float; varying vec4 vColor; uniform float uAdd;
void main(){
  vec2 p = gl_PointCoord * 2.0 - 1.0; float d = length(p); if (d > 1.0) discard;
  float rim = smoothstep(1.0, 0.0, d);
  if (uAdd > 0.5) { float core = exp(-d * d * 5.0); gl_FragColor = vec4(vColor.rgb * (rim * 0.55 + core * 0.9) * vColor.a, 1.0); }
  else { gl_FragColor = vec4(vColor.rgb, pow(rim, 1.3) * vColor.a); }
}`,
      transparent: true, depthWrite: false, depthTest: true, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: false,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false; this.points.renderOrder = additive ? 9 : 7; scene.add(this.points);
    this.geo = geo;
  }
  clear() { for (const p of this.items) p.life = 0; for (let i = 0; i < this.max; i++) { this.col[i * 4 + 3] = 0; this.siz[i] = 0; } this.geo.attributes.aColor.needsUpdate = true; this.geo.attributes.aSize.needsUpdate = true; }
  emit(o) {
    const p = this.items[this.cursor]; this.cursor = (this.cursor + 1) % this.max;
    p.x = o.x; p.y = o.y; p.z = o.z; p.vx = o.vx || 0; p.vy = o.vy || 0; p.vz = o.vz || 0;
    p.life = p.max = o.life || 0.5; p.size0 = o.size ?? 0.15; p.size1 = o.sizeEnd ?? 0;
    const c = o.color || [1, 1, 1], c1 = o.colorEnd || c;
    p.r0 = c[0]; p.g0 = c[1]; p.b0 = c[2]; p.r1 = c1[0]; p.g1 = c1[1]; p.b1 = c1[2];
    p.alpha = o.alpha ?? 1; p.grav = o.grav || 0; p.drag = o.drag || 0;
    return p;
  }
  update(dt) {
    if (dt <= 0) return;
    const pos = this.pos, col = this.col, siz = this.siz;
    for (let i = 0; i < this.max; i++) {
      const p = this.items[i];
      if (p.life <= 0) { if (siz[i] !== 0) { siz[i] = 0; col[i * 4 + 3] = 0; } continue; }
      p.life -= dt;
      if (p.life <= 0) { siz[i] = 0; col[i * 4 + 3] = 0; this.pos[i * 3 + 1] = -50; continue; }
      p.vy += p.grav * dt;
      const d = Math.max(0, 1 - p.drag * dt); p.vx *= d; p.vy *= d; p.vz *= d;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.03 && p.grav < 0) { p.y = 0.03; p.vy *= -0.32; p.vx *= 0.6; p.vz *= 0.6; }
      const t = 1 - p.life / p.max;
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      siz[i] = lerp(p.size0, p.size1, t);
      col[i * 4] = lerp(p.r0, p.r1, t); col[i * 4 + 1] = lerp(p.g0, p.g1, t); col[i * 4 + 2] = lerp(p.b0, p.b1, t);
      col[i * 4 + 3] = p.alpha * (t < 0.1 ? t / 0.1 : 1) * (1 - smooth((t - 0.55) / 0.45));
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.aColor.needsUpdate = true; this.geo.attributes.aSize.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- flame sprite batch
const FLAME_FRAG = `precision highp float; varying vec2 vUv; varying vec4 vParamOut; uniform float uTime, uFade;
${NOISE}
void main(){
  float age = vParamOut.x, seed = vParamOut.y, kind = vParamOut.w;
  float t = uTime * 2.6 + seed * 9.0;
  float y = vUv.y;
  // rising teardrop: narrow at the top, torn by noise
  float width = mix(0.44, 0.075, pow(y, 0.72)) * mix(1.15, 0.72, age);
  float x = (vUv.x - 0.5) / width;
  float n1 = fbm(vec2(vUv.x * 3.2 + seed * 4.0, y * 2.2 - t));
  float n2 = fbm(vec2(vUv.x * 6.4 - seed * 3.0, y * 4.4 - t * 1.75));
  float sway = (n1 - 0.5) * (0.55 + y * 0.9);
  float shape = 1.0 - abs(x + sway) - y * 0.36 + (n2 - 0.5) * 0.78;
  float body = smoothstep(-0.06, 0.32, shape) * (1.0 - smoothstep(0.86, 1.0, y)) * smoothstep(0.0, 0.045, y);
  float core = smoothstep(0.36, 0.95, shape) * (1.0 - smoothstep(0.0, 0.6, y));
  vec3 col = mix(vec3(0.72, 0.07, 0.01), vec3(0.98, 0.31, 0.045), smoothstep(-0.06, 0.42, shape));
  col = mix(col, vec3(1.1, 0.58, 0.15), core);
  col = mix(col, vec3(1.3, 0.92, 0.48), core * core * (1.0 - y * 1.4) * (1.0 - age * 0.85));
  if (kind > 0.5) { // saturated cyan rime-crystal flash instead of a white blob
    vec3 ice = mix(vec3(0.05, 0.22, 0.72), vec3(0.16, 0.72, 1.5), core);
    col = mix(col, ice, 0.9) * 0.98;
  }
  float fade = smoothstep(0.0, 0.07, age) * (1.0 - smoothstep(0.56, 1.0, age));
  float a = body * fade * vParamOut.z;
  if (a < 0.01) discard;
  gl_FragColor = vec4(col * (0.74 + core * 0.22) * a * uFade, 1.0);
}`;

class FlameBatch {
  constructor(scene, max = 28) {
    this.max = max; this.items = [];
    this.pos = new Float32Array(max * 4 * 3); this.uv = new Float32Array(max * 4 * 2); this.param = new Float32Array(max * 4 * 4);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('vParam', new THREE.BufferAttribute(this.param, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(Array.from({ length: max * 6 }, (_, i) => (Math.floor(i / 6) * 4) + [0, 1, 2, 0, 2, 3][i % 6]));
    this.geo = geo;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uFade: { value: 1 } },
      vertexShader: `attribute vec4 vParam; varying vec2 vUv; varying vec4 vParamOut; void main(){ vUv = uv; vParamOut = vParam; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: FLAME_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    });
    this.mesh = new THREE.Mesh(geo, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 10; scene.add(this.mesh);
    this.right = new THREE.Vector3(); this.up = new THREE.Vector3(); this.camDir = new THREE.Vector3();
    for (let i = 0; i < max; i++) {
      const u0 = i * 4; for (let k = 0; k < 4; k++) { this.uv[(u0 + k) * 2] = (k === 1 || k === 2) ? 1 : 0; this.uv[(u0 + k) * 2 + 1] = (k >= 2) ? 1 : 0; }
    }
  }
  clear() { this.items.length = 0; for (let i = 0; i < this.param.length; i++) this.param[i] = 0; this.geo.attributes.vParam.needsUpdate = true; }
  spawn(o) { if (this.items.length >= this.max) this.items.shift(); this.items.push({ x: o.x, y: o.y, z: o.z, vx: o.vx || 0, vy: o.vy ?? 1.5, vz: o.vz || 0, sx0: o.sx0 ?? 1.2, sy0: o.sy0 ?? 0.9, sx1: o.sx1 ?? 1.6, sy1: o.sy1 ?? 2.6, life: o.life ?? 0.6, max: o.life ?? 0.6, seed: Math.random() * 10, kind: o.kind || 0, drag: o.drag ?? 1.2, rise: o.rise ?? 1.4, fade: o.fade ?? 1 }); }
  update(dt, time, camera) {
    this.mat.uniforms.uTime.value = time;
    this.right.setFromMatrixColumn(camera.matrixWorld, 0); this.up.setFromMatrixColumn(camera.matrixWorld, 1);
    const items = this.items;
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i]; it.life -= dt;
      if (it.life <= 0) { items.splice(i, 1); continue; }
      it.vy += it.rise * dt; it.vx *= Math.max(0, 1 - it.drag * dt); it.vz *= Math.max(0, 1 - it.drag * dt);
      it.x += it.vx * dt; it.y += it.vy * dt; it.z += it.vz * dt;
    }
    const pos = this.pos, par = this.param;
    for (let i = 0; i < this.max; i++) {
      const it = i < items.length ? items[i] : null; const u0 = i * 4;
      if (!it) { for (let k = 0; k < 4; k++) { pos[(u0 + k) * 3] = 0; pos[(u0 + k) * 3 + 1] = -60; pos[(u0 + k) * 3 + 2] = 0; par[(u0 + k) * 4 + 3] = 0; } continue; }
      const t = 1 - it.life / it.max;
      const w = lerp(it.sx0, it.sx1, smooth(t)) * 0.5, h = lerp(it.sy0, it.sy1, smooth(t)) * 0.5;
      const cx = it.x, cy = it.y, cz = it.z;
      const rx = this.right.x * w, ry = this.right.y * w, rz = this.right.z * w;
      const ux = this.up.x * h, uy = this.up.y * h, uz = this.up.z * h;
      // corners: 0 bottom-left, 1 bottom-right, 2 top-right, 3 top-left
      const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (let k = 0; k < 4; k++) {
        const a = pts[k][0], b = pts[k][1];
        pos[(u0 + k) * 3] = cx + rx * a + ux * b; pos[(u0 + k) * 3 + 1] = cy + ry * a + uy * b; pos[(u0 + k) * 3 + 2] = cz + rz * a + uz * b;
        par[(u0 + k) * 4] = t; par[(u0 + k) * 4 + 1] = it.seed; par[(u0 + k) * 4 + 2] = it.fade; par[(u0 + k) * 4 + 3] = it.kind;
      }
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.vParam.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- ground decals / rings
const DECAL_FRAG = `precision highp float; varying vec2 vUv; varying vec4 vData; ${NOISE}
void main(){
  vec2 p = vUv * 2.0 - 1.0; float r = length(p); if (r > 1.15) discard;
  float type = vData.x, rem = vData.y, seed = vData.z, warm = vData.w; // rem = remaining life fraction (1 new -> 0 gone)
  float age = 1.0 - rem; float rn = r + (fbm(p * 2.6 + seed * 7.0) - 0.5) * 0.34;
  vec4 res = vec4(0.0);
  if (type < 0.5) { // ember scorch, fades over ~5 s
    float mask = smoothstep(1.02, 0.28, rn) * smoothstep(1.12, 0.9, r);
    float n = fbm(p * 3.4 + seed * 11.0); float n2 = fbm(p * 7.5 - seed * 4.0);
    float cracks = smoothstep(0.55, 0.68, n + n2 * 0.22) * smoothstep(1.0, 0.12, r);
    float hot = pow(rem, 2.2) * smoothstep(0.0, 0.35, rem);
    vec3 charCol = vec3(0.035, 0.026, 0.03) * (0.75 + 0.5 * n2);
    vec3 glowCol = mix(vec3(1.15, 0.26, 0.035), vec3(1.7, 0.8, 0.24), hot) * cracks * (0.5 + 1.6 * hot);
    vec3 col = charCol * 0.82 + glowCol;
    float a = mask * smoothstep(0.0, 0.05, rem) * (0.62 + 0.38 * cracks) * smoothstep(0.0, 0.25, rem);
    res = vec4(col, a);
  } else if (type < 1.5) { // frost splat, geometric crystal bloom
    float mask = smoothstep(1.05, 0.2, rn);
    float ang = atan(p.y, p.x); float star = abs(cos(ang * 3.0 + seed * 2.0));
    float veins = smoothstep(0.55, 0.9, star * (1.0 - r * 0.55) + (fbm(p * 4.0 + seed * 5.0) - 0.5) * 0.6);
    float rime = smoothstep(0.45, 0.85, fbm(p * 5.5 + seed * 3.0)) * mask;
    vec3 col = mix(vec3(0.08, 0.32, 0.62), vec3(0.48, 0.85, 1.1), veins);
    col = mix(col, vec3(1.05, 0.98, 1.15), smoothstep(0.14, 0.0, r) + rime * 0.35);
    float a = (mask * 0.42 + veins * mask * 0.42 + rime * 0.2) * smoothstep(0.0, 0.08, rem) * (1.0 - smoothstep(0.68, 1.0, rem));
    res = vec4(col, a);
  } else { // coloured shock pulse ring
    float ring = smoothstep(0.07, 0.012, abs(r - (0.22 + 0.7 * age)));
    float a = ring * (1.0 - smoothstep(0.42, 1.0, age));
    vec3 rc = mix(vec3(0.32, 0.62, 1.15), vec3(0.95, 0.46, 0.16), clamp(warm, 0.0, 1.0));
    res = vec4(rc * (0.85 + 0.3 * a) * a, a * 0.48);
  }
  if (res.a < 0.006) discard;
  gl_FragColor = res;
}`;

class GroundDecalBatch {
  constructor(scene, max = 24) {
    this.max = max; this.items = [];
    this.pos = new Float32Array(max * 4 * 3); this.uv = new Float32Array(max * 4 * 2); this.data = new Float32Array(max * 4 * 4);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('vData', new THREE.BufferAttribute(this.data, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(Array.from({ length: max * 6 }, (_, i) => Math.floor(i / 6) * 4 + [0, 2, 1, 0, 3, 2][i % 6]));
    this.geo = geo;
    this.mat = new THREE.ShaderMaterial({ vertexShader: `attribute vec4 vData; varying vec2 vUv; varying vec4 vDataOut; void main(){ vUv = uv; vDataOut = vData; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`, fragmentShader: DECAL_FRAG.replace('varying vec4 vData;', 'varying vec4 vDataOut;').replace(/vData\./g, 'vDataOut.'), transparent: true, depthWrite: false, blending: THREE.NormalBlending, side: THREE.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.mesh = new THREE.Mesh(geo, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; scene.add(this.mesh);
    for (let i = 0; i < max; i++) { const u0 = i * 4; for (let k = 0; k < 4; k++) { this.uv[(u0 + k) * 2] = (k === 1 || k === 2) ? 1 : 0; this.uv[(u0 + k) * 2 + 1] = k >= 2 ? 1 : 0; } }
  }
  clear() { this.items.length = 0; this.data.fill(0); this.geo.attributes.vData.needsUpdate = true; }
  add(type, x, z, radius, life, seed = Math.random() * 10, warm = 0.5) {
    if (this.items.length >= this.max) this.items.shift();
    this.items.push({ type, x, z, radius, life, max: life, seed, rot: Math.random() * TAU, warm });
  }
  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) { const it = this.items[i]; it.life -= dt; if (it.life <= 0) this.items.splice(i, 1); }
    const pos = this.pos, dat = this.data;
    for (let i = 0; i < this.max; i++) {
      const it = i < this.items.length ? this.items[i] : null; const u0 = i * 4;
      if (!it) { for (let k = 0; k < 4; k++) { this.data[(u0 + k) * 4] = 0; this.data[(u0 + k) * 4 + 1] = 0; pos[(u0 + k) * 3 + 1] = -60; } continue; }
      const c = Math.cos(it.rot), s = Math.sin(it.rot), R = it.radius;
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (let k = 0; k < 4; k++) {
        const lx = corners[k][0] * R, lz = corners[k][1] * R;
        pos[(u0 + k) * 3] = it.x + lx * c - lz * s; pos[(u0 + k) * 3 + 1] = 0.03 + (it.type === 2 ? 0.008 : 0); pos[(u0 + k) * 3 + 2] = it.z + lx * s + lz * c;
        dat[(u0 + k) * 4] = it.type; dat[(u0 + k) * 4 + 1] = clamp(it.life / it.max, 0, 1); dat[(u0 + k) * 4 + 2] = it.seed; dat[(u0 + k) * 4 + 3] = it.warm ?? 0.5;
      }
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.vData.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- ice splinters
class IceShards {
  constructor(scene, max = 36) {
    this.max = max; this.items = [];
    const geo = new THREE.OctahedronGeometry(1, 0); geo.scale(0.085, 0.085, 0.34);
    const mat = new THREE.MeshStandardMaterial({ color: 0xc4efff, emissive: 0x3fb9ff, emissiveIntensity: 0.85, roughness: 0.12, metalness: 0.15, flatShading: true, transparent: true, opacity: 0.95 });
    this.mesh = new THREE.InstancedMesh(geo, mat, max); this.mesh.frustumCulled = false; this.mesh.castShadow = false; scene.add(this.mesh);
    this.dummy = new THREE.Object3D(); this.zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < max; i++) this.mesh.setMatrixAt(i, this.zero); this.mesh.instanceMatrix.needsUpdate = true;
  }
  clear() { this.items.length = 0; for (let i = 0; i < this.max; i++) this.mesh.setMatrixAt(i, this.zero); this.mesh.instanceMatrix.needsUpdate = true; }
  burst(x, y, z, nx, nz, count = 12, power = 1) {
    for (let i = 0; i < count; i++) {
      if (this.items.length >= this.max) this.items.shift();
      const a = Math.random() * TAU, sp = rnd(1.2, 4.6) * power;
      const dirx = Math.cos(a) + nx * 1.4, dirz = Math.sin(a) + nz * 1.4;
      this.items.push({ x: x + Math.cos(a) * 0.25, y: y + rnd(-0.2, 0.6), z: z + Math.sin(a) * 0.25, vx: dirx * sp, vy: rnd(2.6, 6.4) * power, vz: dirz * sp, rx: Math.random() * TAU, ry: Math.random() * TAU, rz: Math.random() * TAU, wx: rnd(-9, 9), wy: rnd(-9, 9), wz: rnd(-9, 9), s: rnd(0.55, 1.3) * power, life: rnd(0.55, 0.95), max: 1, bounced: false });
    }
  }
  update(dt) {
    if (dt <= 0) return;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i]; p.life -= dt; if (p.life <= 0) { this.items.splice(i, 1); continue; }
      p.vy -= 13 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rx += p.wx * dt; p.ry += p.wy * dt; p.rz += p.wz * dt;
      if (p.y < 0.07 && p.vy < 0) { p.y = 0.07; if (!p.bounced) { p.bounced = true; p.vy = -p.vy * 0.35; p.vx *= 0.55; p.vz *= 0.55; p.wx *= 0.5; p.wz *= 0.5; } else { p.vy = 0; p.vx *= 0.82; p.vz *= 0.82; p.wx = 0; p.wy *= 0.9; p.wz = 0; } }
    }
    for (let i = 0; i < this.max; i++) {
      if (i < this.items.length) {
        const p = this.items[i]; const s = p.s * (0.3 + 0.7 * clamp(p.life / 0.35, 0, 1));
        this.dummy.position.set(p.x, p.y, p.z); this.dummy.rotation.set(p.rx, p.ry, p.rz); this.dummy.scale.set(s, s, s); this.dummy.updateMatrix(); this.mesh.setMatrixAt(i, this.dummy.matrix);
      } else this.mesh.setMatrixAt(i, this.zero);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- crystal spikes (frost burst)
class CrystalSpikes {
  constructor(scene, max = 20) {
    this.max = max; this.slots = [];
    const geo = new THREE.ConeGeometry(0.13, 1, 5, 1); geo.translate(0, 0.5, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0xaadfff, emissive: 0x2b9ee8, emissiveIntensity: 0.82, roughness: 0.08, metalness: 0.12, flatShading: true, transparent: true, opacity: 0.92 });
    for (let i = 0; i < max; i++) { const mesh = new THREE.Mesh(geo, mat); mesh.visible = false; mesh.castShadow = false; mesh.frustumCulled = false; scene.add(mesh); this.slots.push({ mesh, active: false, age: 0, life: 0, delay: 0, x: 0, z: 0, h: 1, w: 1, tiltX: 0, tiltZ: 0, yaw: 0 }); }
  }
  clear() { for (const s of this.slots) { s.active = false; s.mesh.visible = false; } }
  spawn(x, z, count = 7, scale = 1, ring = false) {
    for (let k = 0; k < count; k++) {
      let slot = this.slots.find((s) => !s.active) || this.slots[(k * 7 + 3) % this.max];
      // a ring keeps the spikes around the rim of the impact so the centre stays readable
      const a = ring ? (k / count) * TAU + rnd(-0.16, 0.16) : (k / count) * TAU + rnd(-0.35, 0.35);
      const rad = ring ? (0.44 + rnd(-0.12, 0.2)) * scale : rnd(0.16, 0.78) * scale;
      slot.active = true; slot.age = 0; slot.life = rnd(0.7, 1.2); slot.delay = rnd(0, 0.045); slot.x = x + Math.cos(a) * rad; slot.z = z + Math.sin(a) * rad;
      slot.h = rnd(0.55, 1.25) * scale * (0.65 + rad * 0.55); slot.w = rnd(0.65, 1.25) * scale; slot.tiltX = Math.sin(a) * rnd(0.08, 0.42); slot.tiltZ = -Math.cos(a) * rnd(0.08, 0.42); slot.yaw = rnd(0, TAU);
      slot.mesh.position.set(slot.x, 0.02, slot.z); slot.mesh.rotation.set(slot.tiltX, slot.yaw, slot.tiltZ); slot.mesh.scale.set(0.001, 0.001, 0.001); slot.mesh.visible = false;
    }
  }
  update(dt) {
    if (dt <= 0) return;
    for (const s of this.slots) {
      if (!s.active) continue;
      s.age += dt; const a = s.age - s.delay;
      if (a < 0) { s.mesh.visible = false; continue; }
      const k = clamp(a / s.life, 0, 1), grow = smooth(clamp(a / 0.11, 0, 1)) * (1 + 0.25 * Math.sin(clamp(a / 0.11, 0, 1) * Math.PI)), fade = 1 - smooth(clamp((k - 0.72) / 0.28, 0, 1));
      const sx = s.w * grow * (0.7 + 0.3 * fade), sy = s.h * grow * fade;
      s.mesh.visible = fade > 0.015 && sy > 0.01; s.mesh.scale.set(Math.max(0.001, sx), Math.max(0.001, sy), Math.max(0.001, sx));
      if (k >= 1) { s.active = false; s.mesh.visible = false; }
    }
  }
}

// ---------------------------------------------------------------- spell lights
class SpellLights {
  constructor(scene) {
    // One pooled flash light plus one persistent light for the active projectile.
    this.slots = [];
    for (let i = 0; i < 2; i++) { const light = new THREE.PointLight(0xff8a3c, 0, 12, 1.8); scene.add(light); this.slots.push({ light, kind: 0, power: 0, life: 0, max: 1, dyn: true, x: 0, y: 1.2, z: 0, seed: 0 }); }
  }
  begin() { const s = this.slots[1]; s.power = 0; s.life = 0; s.light.intensity = 0; }
  color(kind) { return kind === 'fire' ? [1.0, 0.46, 0.16] : kind === 'frost' ? [0.42, 0.82, 1.0] : kind === 'bolt' ? [0.55, 0.68, 1.0] : kind === 'heal' ? [0.55, 1.0, 0.55] : kind === 'violet' ? [0.72, 0.4, 1.0] : kind === 'teal' ? [0.36, 0.95, 0.95] : kind === 'gold' ? [1.0, 0.82, 0.42] : [1.0, 0.85, 0.6]; }
  flash(kind, x, y, z, power, life) {
    const s = this.slots[0]; if (s.power > 0 && s.life / s.max > 0.45 && power < s.power * 0.8) return; // keep the stronger flash
    const c = this.color(kind); s.light.color.setRGB(c[0], c[1], c[2]); s.kind = kind; s.power = power; s.life = s.max = life; s.dyn = true; s.x = x; s.y = y; s.z = z; s.seed = Math.random() * 10;
  }
  addPersistent(kind, x, y, z, power) {
    const s = this.slots[1]; if (s.power > 0 && s.power < power * 1.25) { s.x = x; s.y = y; s.z = z; return; }
    const c = this.color(kind);
    s.light.color.setRGB(c[0], c[1], c[2]); s.kind = kind; s.power = power; s.life = 1; s.max = 1; s.dyn = false; s.x = x; s.y = y; s.z = z; s.seed = 0;
  }
  update(dt, time) {
    for (const s of this.slots) {
      if (s.power <= 0) { s.light.intensity = 0; continue; }
      if (s.dyn) { s.life -= dt; if (s.life <= 0) { s.power = 0; s.light.intensity = 0; continue; } const k = s.life / s.max; s.light.position.set(s.x, s.y, s.z); s.light.intensity = s.power * k * k * (0.82 + 0.18 * Math.sin(time * 31 + s.seed)); }
      else { s.light.position.set(s.x, s.y, s.z); s.light.intensity = s.power * (0.86 + 0.14 * Math.sin(time * 14 + s.x * 2.0)); }
    }
  }
}

// ---------------------------------------------------------------- fireball / shard / orb views
const FIRE_SHELL_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FIRE_SHELL_FRAG = `precision highp float;
varying vec2 vUv; uniform float uTime, uSeed, uFade;
${NOISE}
void main(){
  vec2 p = vUv * 2.0 - 1.0; float r = length(p); if (r > 1.0) discard;
  float t = uTime * 3.4 + uSeed * 11.0;
  float ang = atan(p.y, p.x);
  vec2 q = vec2(p.x * 1.12, p.y * (p.y > 0.0 ? 0.86 : 0.62));
  float n = fbm(q * 2.4 + vec2(uSeed * 7.0, -t * 1.35));
  float n2 = fbm(q * 5.2 + vec2(n * 1.3 + uSeed * 3.0, -t * 2.1));
  float rr = length(q);
  float edgeR = 0.54 + (n - 0.5) * 0.5 + (n2 - 0.5) * 0.24 + 0.07 * sin(ang * 5.0 + t * 0.9);
  float shell = smoothstep(edgeR + 0.03, edgeR - 0.05, rr);
  float body = smoothstep(edgeR + 0.06, 0.16, rr + (n2 - 0.5) * 0.26);
  float core = smoothstep(0.26, 0.03, length(p * vec2(1.0, 1.3)));
  vec3 col = mix(vec3(0.62, 0.035, 0.008), vec3(0.88, 0.2, 0.032), smoothstep(0.0, 0.85, n + 0.15));
  col = mix(col, vec3(1.02, 0.44, 0.085), body * 0.9);
  col = mix(col, vec3(1.3, 0.8, 0.3), core * 0.9);
  vec2 c2 = p - vec2(0.0, 0.17);
  float head = exp(-dot(c2, c2) * 13.0);
  col += vec3(0.5, 0.34, 0.14) * head;
  float a = clamp(shell * (0.52 + 0.36 * n) + core * 0.66 + head * 0.55, 0.0, 1.0) * uFade;
  if (a < 0.012) discard;
  gl_FragColor = vec4(col * (0.78 + 0.3 * core + 0.22 * head) * a, 1.0);
}`;

function makeFireShell() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uSeed: { value: Math.random() * 3 }, uFade: { value: 1 } },
    vertexShader: FIRE_SHELL_VERT, fragmentShader: FIRE_SHELL_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
  });
}

// ---------------------------------------------------------------- lightning ribbon batch
const RIBBON_VERT = `attribute vec3 aColor; varying vec3 vColor; void main(){ vColor = aColor; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const RIBBON_FRAG = `precision highp float; varying vec3 vColor; void main(){ gl_FragColor = vec4(vColor, 1.0); }`;

class RibbonBatch {
  constructor(scene, maxVerts = 9000) {
    this.max = maxVerts; this.pos = new Float32Array(maxVerts * 3); this.col = new Float32Array(maxVerts * 3); this.n = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    this.geo = geo;
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: RIBBON_VERT, fragmentShader: RIBBON_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 11; scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  end() { this.geo.setDrawRange(0, this.n); this.geo.attributes.position.needsUpdate = true; this.geo.attributes.aColor.needsUpdate = true; }
  quad(p0, p1, p2, p3, r, g, b) {
    if (this.n + 6 > this.max) return;
    const pts = [p0, p1, p2, p0, p2, p3];
    for (let i = 0; i < 6; i++) { const k = (this.n + i) * 3; this.pos[k] = pts[i][0]; this.pos[k + 1] = pts[i][1]; this.pos[k + 2] = pts[i][2]; this.col[k] = r; this.col[k + 1] = g; this.col[k + 2] = b; }
    this.n += 6;
  }
}

// ---------------------------------------------------------------- master FX
export class FX {
  constructor(scene, camera) {
    this.scene = scene; this.camera = camera;
    this.glow = new ParticlePool(scene, 900, true);
    this.smoke = new ParticlePool(scene, 260, false);
    this.flames = new FlameBatch(scene, 30);
    this.decals = new GroundDecalBatch(scene, 32);
    this.shards = new IceShards(scene, 40);
    this.spikes = new CrystalSpikes(scene, 20);
    this.lights = new SpellLights(scene);
    this.ribbons = new RibbonBatch(scene, 12000);
    this.right = new THREE.Vector3(); this.up = new THREE.Vector3(); this.camDir = new THREE.Vector3();
    this.pixelHeight = 720; this.drawStats = { particles: 0 };
    this.burnTimers = new Float32Array(16);
    this.shockTimers = new Float32Array(16);
    this.orbTimers = new Float32Array(12);
    this.zaps = [];
    this._initProjectiles();
    this._initOrbs();
  }

  _initProjectiles() {
    this.fireViews = []; this.frostViews = [];
    const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.55, 0.72, 0.24), toneMapped: false });
    for (let i = 0; i < 16; i++) {
      const g = new THREE.Group();
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8), coreMat); g.add(core);
      const shellMat = makeFireShell();
      const shell = new THREE.Mesh(new THREE.PlaneGeometry(2.55, 2.55), shellMat); shell.position.z = 0.02; g.add(shell);
      g.visible = false; this.scene.add(g);
      this.fireViews.push({ g, core, shell, shellMat });
    }
    const frostMat = new THREE.MeshStandardMaterial({ color: 0x9fe4ff, emissive: 0x2fb4ff, emissiveIntensity: 2.6, roughness: 0.12, metalness: 0.2, flatShading: true });
    const frostCoreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.15, 2.0, 2.9), toneMapped: false });
    for (let i = 0; i < 16; i++) {
      const g = new THREE.Group();
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), frostMat); crystal.scale.set(0.95, 0.95, 3.7); g.add(crystal);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.5, 4), frostCoreMat); tip.rotation.x = Math.PI / 2; tip.position.z = 0.62; tip.rotation.z = Math.PI / 4; g.add(tip);
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), this._haloMat('#59d4ff')); halo.position.z = 0.02; g.add(halo);
      g.visible = false; this.scene.add(g);
      this.frostViews.push({ g, crystal, halo });
    }
  }
  _haloMat(color) {
    return new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uStrength: { value: 0.34 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `precision highp float; varying vec2 vUv; uniform vec3 uColor; uniform float uStrength;
void main(){ vec2 p = vUv * 2.0 - 1.0; float r = length(p); float a = exp(-r * r * 5.5) * 0.75 + exp(-r * r * 24.0) * 0.5; a *= smoothstep(1.0, 0.7, r) * uStrength; gl_FragColor = vec4(uColor * a, a); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    });
  }
  _initOrbs() {
    this.orbViews = [];
    for (let i = 0; i < 12; i++) {
      const g = new THREE.Group();
      const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.55, 2.3), toneMapped: false });
      const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.45, 1.7), toneMapped: false });
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), coreMat); g.add(core);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.028, 5, 18), ringMat); ring.rotation.x = 1.1; g.add(ring);
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), this._haloMat('#b06bff')); halo.position.z = 0.01; g.add(halo);
      g.visible = false; this.scene.add(g);
      this.orbViews.push({ g, core, ring, halo, coreMat, ringMat, haloMat: halo.material, kind: -1 });
    }
    this.orbPalette = [
      [[1.5, 0.55, 2.3], [0.9, 0.45, 1.7], [0.69, 0.42, 1.0]],
      [[1.7, 1.35, 2.6], [0.75, 0.7, 2.1], [0.78, 0.68, 1.0]],
      [[2.6, 0.95, 0.3], [2.1, 0.5, 0.15], [1.0, 0.46, 0.18]],
    ];
  }

  clear() {
    this.zaps.length = 0;
    this.glow.clear(); this.smoke.clear(); this.flames.clear(); this.decals.clear(); this.shards.clear(); this.spikes.clear(); this.ribbons.begin(); this.ribbons.end();
    for (const v of this.fireViews) v.g.visible = false; for (const v of this.frostViews) v.g.visible = false; for (const v of this.orbViews) v.g.visible = false;
    this.burnTimers.fill(0); this.shockTimers.fill(0); this.orbTimers.fill(0); this.lights.begin(); this.lights.update(0, 0);
  }
  setPixelHeight(px) { this.pixelHeight = px; }

  // ------------------------------------------------------------ helpers
  spark(x, y, z, o = {}) {
    this.glow.emit({ x, y, z, vx: o.vx ?? rnd(-2, 2), vy: o.vy ?? rnd(0.5, 3), vz: o.vz ?? rnd(-2, 2), life: o.life ?? rnd(0.25, 0.6), size: o.size ?? rnd(0.08, 0.2), sizeEnd: o.sizeEnd ?? 0.01, color: o.color ?? [2.2, 0.9, 0.28], colorEnd: o.colorEnd ?? [1.1, 0.16, 0.03], grav: o.grav ?? -3.5, drag: o.drag ?? 1.2, alpha: o.alpha ?? 1 });
  }
  puff(x, y, z, o = {}) {
    this.smoke.emit({ x, y, z, vx: o.vx ?? rnd(-0.4, 0.4), vy: o.vy ?? rnd(0.5, 1.2), vz: o.vz ?? rnd(-0.4, 0.4), life: o.life ?? rnd(0.8, 1.5), size: o.size ?? 0.5, sizeEnd: o.sizeEnd ?? 1.8, color: o.color ?? [0.055, 0.045, 0.05], colorEnd: o.colorEnd ?? [0.03, 0.03, 0.04], alpha: o.alpha ?? 0.55, grav: o.grav ?? 0.15, drag: o.drag ?? 0.9 });
  }

  // ------------------------------------------------------------ event-driven effects
  castFlash(kind, x, z, dx, dz) {
    if (kind === 1) {
      for (let i = 0; i < 8; i++) this.spark(x + dx * 0.8, 1.15, z + dz * 0.8, { vx: dx * rnd(1, 4) + rnd(-1.2, 1.2), vy: rnd(0.4, 2.2), vz: dz * rnd(1, 4) + rnd(-1.2, 1.2), life: rnd(0.2, 0.45), size: rnd(0.1, 0.22), color: [1.6, 0.66, 0.18] });
      this.flames.spawn({ x: x + dx * 0.9, y: 1.25, z: z + dz * 0.9, vx: dx * 1.2, vy: 1.8, vz: dz * 1.2, sx0: 0.8, sy0: 0.7, sx1: 1.1, sy1: 1.7, life: 0.32 });
      this.lights.flash('fire', x + dx * 0.8, 1.3, z + dz * 0.8, 26, 0.32);
    } else if (kind === 2) {
      for (let i = 0; i < 10; i++) this.spark(x + rnd(-0.3, 0.3), 1.4 + rnd(0, 0.4), z + rnd(-0.3, 0.3), { vx: rnd(-2.5, 2.5), vy: rnd(0.5, 3.5), vz: rnd(-2.5, 2.5), life: rnd(0.15, 0.35), size: rnd(0.08, 0.18), color: [0.7, 0.95, 1.65], colorEnd: [0.2, 0.3, 1.0], grav: 0.5 });
      this.lights.flash('bolt', x, 1.7, z, 34, 0.22);
    } else {
      for (let i = 0; i < 10; i++) this.spark(x + dx * 0.8, 1.15, z + dz * 0.8, { vx: dx * rnd(1.5, 4) + rnd(-0.9, 0.9), vy: rnd(-0.4, 2.0), vz: dz * rnd(1.5, 4) + rnd(-0.9, 0.9), life: rnd(0.25, 0.5), size: rnd(0.08, 0.2), color: [0.6, 1.05, 1.5], colorEnd: [0.15, 0.42, 0.9], grav: -0.4, drag: 2.2 });
      this.lights.flash('frost', x + dx * 0.8, 1.25, z + dz * 0.8, 22, 0.3);
    }
  }

  slashHit(x, z, nx, nz, style, heavy = false) {
    const n = heavy ? 22 : 13;
    const dirA = Math.atan2(nz, nx);
    // hot flash star right at the point of contact
    this.spark(x + nx * 0.15, 1.22, z + nz * 0.15, { vx: 0, vy: 0, vz: 0, life: heavy ? 0.11 : 0.08, size: heavy ? 0.76 : 0.5, sizeEnd: 0.2, color: heavy ? [2.3, 1.6, 0.85] : [2.1, 1.9, 1.5], colorEnd: [1.4, 0.5, 0.15], grav: 0, drag: 0 });
    for (let i = 0; i < n; i++) {
      const a = dirA + rnd(-0.8, 0.8), sp = rnd(3.0, heavy ? 11.5 : 7.8);
      this.spark(x, rnd(0.85, 1.65), z, { vx: Math.cos(a) * sp, vy: rnd(0.3, 3.6), vz: Math.sin(a) * sp - 0.8, life: rnd(0.2, heavy ? 0.62 : 0.48), size: rnd(0.09, heavy ? 0.32 : 0.2), color: heavy ? [2.0, 0.95, 0.32] : [1.7, 1.35, 0.85], colorEnd: [0.95, 0.2, 0.04], grav: -8.5, drag: 1.7 });
    }
    // ground chip ring at the impact point
    this.decals.add(2, x, z, heavy ? 2.4 : 1.35, heavy ? 0.3 : 0.2, 0, heavy ? 1 : 0.55);
    if (heavy) {
      for (let i = 0; i < 7; i++) this.puff(x + rnd(-0.6, 0.6), 0.8, z + rnd(-0.6, 0.6), { size: 0.5, sizeEnd: 1.9, alpha: 0.46, life: 1.0 });
      for (let i = 0; i < 8; i++) { const a = Math.random() * TAU, sp = rnd(1.5, 4.6); this.spark(x + rnd(-0.3, 0.3), rnd(0.1, 0.4), z + rnd(-0.3, 0.3), { vx: Math.cos(a) * sp, vy: rnd(2.2, 4.8), vz: Math.sin(a) * sp, life: rnd(0.45, 0.85), size: rnd(0.11, 0.2), color: [0.45, 0.38, 0.36], colorEnd: [0.16, 0.13, 0.13], grav: -13.0, drag: 0.6 }); }
      this.lights.flash('fire', x, 1.3, z, 36, 0.32);
    } else {
      this.lights.flash('gold', x, 1.3, z, 14, 0.14);
    }
  }

  heroSlash(x, z, dx, dz, combo, aspect = 0) {
    const len = Math.hypot(dx, dz) || 1; dx /= len; dz /= len;
    const lx = dz, lz = -dx; // hero's left
    const pal = aspect === 1 ? { a: [0.45, 1.05, 1.7], b: [0.82, 1.42, 2.0], light: 'frost', warm: 0 }
      : aspect === 2 ? { a: [0.72, 0.66, 1.85], b: [1.15, 1.05, 2.2], light: 'bolt', warm: 0.2 }
      : { a: [1.7, 0.72, 0.22], b: [1.95, 1.3, 0.72], light: 'fire', warm: 1 };
    const fadeCol = [pal.b[0] * 0.5, pal.b[1] * 0.5, pal.b[2] * 0.5];
    if (combo === 2) {
      // ruinous cleave: the blade bites the floor ahead — dust ring, sparks and a scorch pulse
      const ix = x + dx * 1.5, iz = z + dz * 1.5;
      // white-hot slam star, stone chips and a second fast shock ring
      this.spark(ix, 1.2, iz, { vx: 0, vy: 0, vz: 0, life: 0.12, size: 1.0, sizeEnd: 0.28, color: [2.3, 1.5, 0.75], colorEnd: [1.6, 0.5, 0.12], grav: 0, drag: 0 });
      for (let i = 0; i < 8; i++) { const a = Math.random() * TAU, sp = rnd(2.0, 5.2); this.spark(ix + rnd(-0.35, 0.35), rnd(0.1, 0.4), iz + rnd(-0.35, 0.35), { vx: Math.cos(a) * sp, vy: rnd(2.4, 5.0), vz: Math.sin(a) * sp, life: rnd(0.5, 0.9), size: rnd(0.12, 0.22), color: [0.5, 0.42, 0.4], colorEnd: [0.17, 0.14, 0.14], grav: -13.5, drag: 0.6 }); }
      for (let i = 0; i < 12; i++) {
        const a = Math.atan2(dz, dx) + rnd(-1.3, 1.3), r = rnd(0.2, 0.75);
        this.puff(ix + Math.cos(a) * r, rnd(0.12, 0.3), iz + Math.sin(a) * r, { vx: Math.cos(a) * rnd(1.6, 4.4), vy: rnd(0.25, 1.0), vz: Math.sin(a) * rnd(1.6, 4.4), size: rnd(0.45, 0.72), sizeEnd: rnd(1.5, 2.4), life: rnd(0.55, 0.95), alpha: 0.44, color: [0.085, 0.07, 0.085], colorEnd: [0.05, 0.045, 0.06] });
      }
      for (let i = 0; i < 28; i++) {
        const a = Math.random() * TAU, sp = rnd(1.2, 5.6);
        this.spark(ix + rnd(-0.45, 0.45), rnd(0.08, 0.5), iz + rnd(-0.45, 0.45), { vx: Math.cos(a) * sp * 0.65 + dx * rnd(0.5, 2.6), vy: rnd(2.2, 6.4), vz: Math.sin(a) * sp * 0.65 + dz * rnd(0.5, 2.6), life: rnd(0.3, 0.75), size: rnd(0.1, 0.3), color: pal.a, colorEnd: fadeCol, grav: -9.5, drag: 1.2 });
      }
      for (let i = 0; i < 9; i++) {
        this.spark(ix + rnd(-0.8, 0.8), rnd(0.2, 0.6), iz + rnd(-0.8, 0.8), { vx: rnd(-1.2, 1.2) + dx, vy: rnd(0.8, 2.4), vz: rnd(-1.2, 1.2) + dz, life: rnd(0.7, 1.35), size: rnd(0.07, 0.16), sizeEnd: 0.02, color: pal.a, colorEnd: fadeCol, grav: 0.6, drag: 0.7 });
      }
      this.decals.add(2, ix, iz, 2.9, 0.46, 0, pal.warm);
      this.decals.add(2, ix, iz, 3.6, 0.32, 0.22, 0.9);
      if (aspect === 1) this.decals.add(1, ix, iz, 1.6, 1.3, Math.random() * 10, 0);
      else if (aspect === 2) this.decals.add(2, ix, iz, 1.5, 0.34, 0.25, 0.15);
      else this.decals.add(0, ix, iz, 1.7, 1.4, Math.random() * 10, 1);
      this.lights.flash(pal.light, ix, 1.0, iz, 40, 0.34);
    } else {
      // fast cuts: crescent of sparks shed along the edge of the swing, a glint at the cut line
      const n = combo === 1 ? 19 : 16, side = combo === 1 ? -1 : 1, dirY = combo === 1 ? 1 : -1;
      const gx = x + dx * 0.95, gz = z + dz * 0.95;
      this.spark(gx, 1.2 + dirY * 0.12, gz, { vx: 0, vy: 0, vz: 0, life: 0.07, size: 0.6, sizeEnd: 0.16, color: pal.b, colorEnd: pal.a, grav: 0, drag: 0 });
      this.decals.add(2, gx, gz, 1.75, 0.22, 0, pal.warm);
      for (let i = 0; i < n; i++) {
        const u = rnd(-0.5, 0.5), fwd = rnd(0.55, 1.35), sp = rnd(2.4, 6.4);
        this.spark(x + dx * fwd + lx * u, rnd(0.7, 1.55), z + dz * fwd + lz * u, { vx: dx * sp * 0.65 + lx * (u * 3.2 + side * rnd(0.6, 2.6)), vy: dirY * rnd(0.6, 2.5) + 0.7, vz: dz * sp * 0.65 + lz * (u * 3.2 + side * rnd(0.6, 2.6)), life: rnd(0.2, 0.48), size: rnd(0.08, 0.22), color: pal.b, colorEnd: pal.a, grav: -7.5, drag: 1.8 });
      }
      this.lights.flash(pal.light, x + dx * 0.9, 1.25, z + dz * 0.9, 22, 0.18);
    }
  }

  _fireImpact(x, z, nx, nz, direct) {
    const fx = x, fz = z;
    const baseY = 0.05;
    this.decals.add(0, fx, fz, 2.5, 3.4, Math.random() * 10, 1);
    this.decals.add(2, fx, fz, 2.9, 0.4, 0, 1);
    // flattened first flame against the surface, a tall central pillar, then rising tongues
    this.flames.spawn({ x: fx + nx * 0.2, y: 0.5, z: fz + nz * 0.2, vx: nx * 1.8, vy: 0.45, vz: nz * 1.8, sx0: 2.6, sy0: 0.5, sx1: 1.9, sy1: 1.25, life: 0.3, drag: 3.0, seed: 1, fade: 0.62 });
    this.flames.spawn({ x: fx, y: 1.15, z: fz, vx: nx * 0.5, vy: 2.6, vz: nz * 0.5, sx0: 1.35, sy0: 2.2, sx1: 0.95, sy1: 3.6, life: 0.56, rise: 1.5, drag: 0.7, seed: 2.4, fade: 0.85 });
    // dark smoke ring rolls outward from the blast
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + rnd(-0.2, 0.2), cs = Math.cos(a), sn = Math.sin(a);
      this.puff(fx + cs * 0.5, rnd(0.25, 0.5), fz + sn * 0.5, { vx: cs * rnd(1.6, 2.6), vy: rnd(0.25, 0.7), vz: sn * rnd(1.6, 2.6), size: 0.75, sizeEnd: 2.5, life: rnd(0.8, 1.25), alpha: 0.46, color: [0.05, 0.04, 0.045], colorEnd: [0.025, 0.02, 0.03], grav: 0.1 });
    }
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * TAU, r = rnd(0.1, 0.9);
      this.flames.spawn({ x: fx + Math.cos(a) * r + nx * 0.25, y: rnd(0.4, 0.9), z: fz + Math.sin(a) * r + nz * 0.25, vx: nx * rnd(0.6, 2.2) + rnd(-0.5, 0.5), vy: rnd(1.2, 2.4), vz: nz * rnd(0.6, 2.2) + rnd(-0.5, 0.5), sx0: rnd(0.95, 1.35), sy0: rnd(0.95, 1.35), sx1: rnd(0.75, 1.2), sy1: rnd(1.9, 2.7), life: rnd(0.5, 0.82), rise: 1.2, drag: 1.2, seed: Math.random() * 10 });
    }
    // sparks thrown along the surface normal and up
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * TAU, sp = rnd(1.5, 8.5);
      this.spark(fx, rnd(0.25, 1.3), fz, { vx: Math.cos(a) * sp + nx * rnd(2, 6), vy: rnd(1.5, 7.2), vz: Math.sin(a) * sp + nz * rnd(2, 6), life: rnd(0.35, 0.95), size: rnd(0.1, 0.3), color: [1.65, 0.62, 0.14], colorEnd: [0.85, 0.12, 0.02], grav: -8.5, drag: 1.3 });
    }
    // slow rising embers
    for (let i = 0; i < 14; i++) {
      this.spark(fx + rnd(-1.1, 1.1), rnd(0.3, 1.4), fz + rnd(-1.1, 1.1), { vx: rnd(-0.6, 0.6) + nx, vy: rnd(0.8, 2.6), vz: rnd(-0.6, 0.6) + nz, life: rnd(0.9, 2.0), size: rnd(0.06, 0.16), sizeEnd: 0.02, color: [1.5, 0.55, 0.13], colorEnd: [0.8, 0.13, 0.02], grav: 0.7, drag: 0.8 });
    }
    // smoke
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * TAU, r = rnd(0.1, 1.1);
      this.puff(fx + Math.cos(a) * r, rnd(0.6, 1.5), fz + Math.sin(a) * r, { vx: rnd(-0.5, 0.5) + nx * 0.8, vy: rnd(0.8, 1.7), vz: rnd(-0.5, 0.5) + nz * 0.8, size: rnd(0.8, 1.3), sizeEnd: rnd(2.4, 3.6), life: rnd(1.1, 1.9), alpha: 0.5, color: [0.065, 0.05, 0.052], colorEnd: [0.035, 0.03, 0.04] });
    }
    this.lights.flash('fire', fx + nx * 0.3, 1.35, fz + nz * 0.3, direct ? 26 : 18, 0.5);
    void baseY;
  }

  _frostImpact(x, z, nx, nz, direct) {
    this.decals.add(1, x, z, 2.2, 3.4, Math.random() * 10, 0);
    this.decals.add(2, x, z, 2.3, 0.36, 0, 0);
    // saturated cyan crystal flash at the centre
    this.flames.spawn({ x: x + nx * 0.12, y: 0.85, z: z + nz * 0.12, vx: nx * 1.2, vy: 0.3, vz: nz * 1.2, sx0: 0.95, sy0: 1.35, sx1: 1.05, sy1: 1.25, life: 0.2, kind: 1, drag: 2.0, rise: 0.2, seed: 4.2, fade: 0.55 });
    this.shards.burst(x, 0.85, z, nx, nz, direct ? 12 : 9, 1);
    // a crown of spikes rings the impact so the centre silhouette stays open
    this.spikes.spawn(x, z, direct ? 9 : 6, direct ? 1.25 : 0.85, true);
    this.spikes.spawn(x, z, direct ? 3 : 2, direct ? 0.7 : 0.5, false);
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * TAU, sp = rnd(1.4, 6.4);
      this.spark(x + rnd(-0.4, 0.4), rnd(0.3, 1.5), z + rnd(-0.4, 0.4), { vx: Math.cos(a) * sp + nx * 2.0, vy: rnd(0.4, 4.8), vz: Math.sin(a) * sp + nz * 2.0, life: rnd(0.35, 0.85), size: rnd(0.08, 0.22), color: [0.28, 0.82, 1.65], colorEnd: [0.08, 0.32, 0.95], grav: -5.0, drag: 1.8 });
    }
    // low rolling cold mist, blue enough to read as frost rather than white smoke
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + rnd(-0.25, 0.25), r = rnd(0.35, 0.9), cs = Math.cos(a), sn = Math.sin(a);
      this.puff(x + cs * r, rnd(0.22, 0.65), z + sn * r, { vx: cs * rnd(0.9, 1.9), vy: rnd(0.1, 0.45), vz: sn * rnd(0.9, 1.9), size: rnd(0.7, 1.0), sizeEnd: rnd(2.2, 3.0), life: rnd(0.9, 1.5), alpha: 0.34, color: [0.16, 0.36, 0.58], colorEnd: [0.05, 0.13, 0.28], grav: 0.05, drag: 0.7 });
    }
    this.lights.flash('frost', x, 1.1, z, direct ? 24 : 16, 0.38);
  }

  fireImpact(x, z, nx, nz, direct = true) { this._fireImpact(x, z, nx || 0, nz || 1, direct); }
  frostImpact(x, z, nx, nz, direct = true) { this._frostImpact(x, z, nx || 0, nz || 1, direct); }

  boltAnchor(x, z, hop, castId) {
    const y = rnd(0.9, 1.4);
    const n = 5;
    for (let i = 0; i < n; i++) this.spark(x + rnd(-0.15, 0.15), y + rnd(-0.25, 0.25), z + rnd(-0.15, 0.15), { vx: rnd(-3.6, 3.6), vy: rnd(0.2, 3.6), vz: rnd(-3.6, 3.6), life: rnd(0.15, 0.34), size: rnd(0.07, 0.18), color: [0.72, 0.7, 1.75], colorEnd: [0.22, 0.24, 0.95], grav: -3.0, drag: 2.4 });
    this.decals.add(2, x, z, 0.85 + hop * 0.08, 0.24, 0, 0.12);
    // a vertical jagged strike drops from the sky onto the anchor (and again on restrike)
    if (this.zaps.length >= 10) this.zaps.shift();
    this.zaps.push({ x, z, age: 0, life: 0.24, seed: Math.random() * 10, power: hop === 0 ? 0.85 : 0.78 });
    if (hop < 2) this.lights.flash('bolt', x, 1.25, z, hop === 0 ? 20 : 12, 0.22);
    void castId;
  }
  boltRestrike(x, z) {
    for (let i = 0; i < 5; i++) this.spark(x + rnd(-0.2, 0.2), rnd(0.8, 1.5), z + rnd(-0.2, 0.2), { vx: rnd(-2.6, 2.6), vy: rnd(0.3, 2.6), vz: rnd(-2.6, 2.6), life: rnd(0.12, 0.28), size: rnd(0.07, 0.16), color: [0.72, 0.7, 1.75], colorEnd: [0.22, 0.24, 0.95], grav: -2.5 });
    if (this.zaps.length >= 10) this.zaps.shift();
    this.zaps.push({ x, z, age: 0, life: 0.3, seed: Math.random() * 10, power: 1.15 });
    this.lights.flash('bolt', x, 1.2, z, 17, 0.18);
  }

  reaction(type, x, z, nx = 0, nz = 1, bonus = 0) {
    if (type === 1) { // Melt: hissing steam and a wide amber pop
      this.decals.add(2, x, z, 2.6, 0.42, 0, 1);
      for (let i = 0; i < 14; i++) { const a = Math.random() * TAU, sp = rnd(1.8, 5.5); this.spark(x, rnd(0.5, 1.6), z, { vx: Math.cos(a) * sp, vy: rnd(0.8, 4.2), vz: Math.sin(a) * sp, life: rnd(0.3, 0.7), size: rnd(0.1, 0.26), color: [1.9, 0.95, 0.35], colorEnd: [0.9, 0.3, 0.08], grav: -2.0, drag: 1.4 }); }
      for (let i = 0; i < 6; i++) this.puff(x + rnd(-0.5, 0.5), rnd(0.7, 1.5), z + rnd(-0.5, 0.5), { size: 0.8, sizeEnd: 2.6, life: rnd(0.8, 1.5), alpha: 0.42, vy: 1.1, color: [0.24, 0.2, 0.22], colorEnd: [0.1, 0.09, 0.11] });
      this.flames.spawn({ x, y: 1.1, z, sx0: 1.5, sy0: 1.4, sx1: 1.6, sy1: 2.4, life: 0.36, fade: 0.8 });
      this.lights.flash('fire', x, 1.3, z, 34, 0.34);
      void nx; void nz; void bonus;
    } else if (type === 2) { // Overload: violent violet-orange detonation
      this.decals.add(2, x, z, 3.1, 0.5, 0, 0.85);
      this.decals.add(2, x, z, 2.1, 0.36, 0, 0.25);
      for (let i = 0; i < 24; i++) { const a = Math.random() * TAU, sp = rnd(2.4, 8.8); const vio = Math.random() < 0.45; this.spark(x, rnd(0.4, 1.6), z, { vx: Math.cos(a) * sp, vy: rnd(0.6, 5.4), vz: Math.sin(a) * sp, life: rnd(0.28, 0.7), size: rnd(0.1, 0.3), color: vio ? [0.85, 0.65, 2.1] : [2.1, 0.85, 0.25], colorEnd: vio ? [0.32, 0.2, 0.9] : [0.85, 0.16, 0.03], grav: -3.0, drag: 1.5 }); }
      for (let i = 0; i < 3; i++) this.flames.spawn({ x: x + rnd(-0.5, 0.5), y: rnd(0.8, 1.4), z: z + rnd(-0.5, 0.5), sx0: 1.6, sy0: 1.4, sx1: 1.9, sy1: 2.6, life: rnd(0.35, 0.55), kind: 0, fade: 0.85 });
      for (let i = 0; i < 4; i++) this.puff(x + rnd(-0.7, 0.7), rnd(0.5, 1.3), z + rnd(-0.7, 0.7), { size: 0.8, sizeEnd: 2.6, life: rnd(0.8, 1.4), alpha: 0.5, color: [0.08, 0.05, 0.1], colorEnd: [0.04, 0.03, 0.05] });
      this.lights.flash('violet', x, 1.2, z, 46, 0.4);
      this.lights.flash('fire', x, 1.2, z, 40, 0.34);
      void bonus;
    } else { // Superconduct: ringing blue-white cold burst
      this.decals.add(2, x, z, 3.0, 0.48, 0, 0.0);
      this.decals.add(1, x, z, 2.3, 3.4, Math.random() * 10, 0);
      this.shards.burst(x, 0.9, z, nx, nz, 16, 1.15);
      this.spikes.spawn(x, z, 8, 1.0);
      for (let i = 0; i < 26; i++) { const a = Math.random() * TAU, sp = rnd(1.8, 7.2); this.spark(x, rnd(0.3, 1.6), z, { vx: Math.cos(a) * sp, vy: rnd(0.4, 4.8), vz: Math.sin(a) * sp, life: rnd(0.3, 0.75), size: rnd(0.1, 0.26), color: Math.random() < 0.35 ? [0.9, 0.75, 1.7] : [0.55, 1.0, 1.65], colorEnd: [0.16, 0.36, 0.95], grav: -3.4, drag: 1.7 }); }
      this.lights.flash('frost', x, 1.2, z, 38, 0.4);
      this.lights.flash('bolt', x, 1.3, z, 26, 0.3);
      void bonus;
    }
  }

  block(x, z, nx = 0, nz = 1) {
    const a0 = Math.atan2(nz, nx);
    for (let i = 0; i < 12; i++) { const a = a0 + rnd(-0.8, 0.8), sp = rnd(2.0, 6.5); this.spark(x, rnd(1.0, 1.8), z, { vx: Math.cos(a) * sp, vy: rnd(0.4, 2.8), vz: Math.sin(a) * sp, life: rnd(0.18, 0.42), size: rnd(0.08, 0.2), color: [2.0, 1.7, 0.9], colorEnd: [1.1, 0.5, 0.15], grav: -8.0, drag: 1.6 }); }
    this.decals.add(2, x, z, 1.3, 0.26, 0, 0.55);
    this.lights.flash('gold', x, 1.5, z, 18, 0.2);
  }

  vowbreak(x, z, radius = 5.6) {
    const R = radius / 0.92;
    this.decals.add(2, x, z, R, 0.62, 0, 0.45);
    this.decals.add(2, x, z, R * 0.72, 0.5, 0, 0.9);
    this.decals.add(2, x, z, R * 0.46, 0.4, 0, 0.15);
    this.decals.add(0, x, z, 3.4, 5.5, Math.random() * 10, 1);
    for (let i = 0; i < 46; i++) { const a = Math.random() * TAU, sp = rnd(4.0, 13.0); const r = rnd(0.3, radius * 0.55); this.spark(x + Math.cos(a) * r, rnd(0.3, 1.8), z + Math.sin(a) * r, { vx: Math.cos(a) * sp, vy: rnd(1.0, 6.5), vz: Math.sin(a) * sp, life: rnd(0.4, 1.0), size: rnd(0.12, 0.34), color: Math.random() < 0.3 ? [2.2, 1.6, 0.7] : [2.1, 0.8, 0.22], colorEnd: [0.85, 0.15, 0.03], grav: -4.5, drag: 1.6 }); }
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + rnd(-0.2, 0.2), r = rnd(1.2, radius * 0.82); this.flames.spawn({ x: x + Math.cos(a) * r, y: rnd(0.5, 1.2), z: z + Math.sin(a) * r, vx: Math.cos(a) * 0.8, vy: rnd(1.6, 3.2), vz: Math.sin(a) * 0.8, sx0: 1.3, sy0: 1.2, sx1: 1.5, sy1: 2.4, life: rnd(0.45, 0.8), rise: 1.4, drag: 1.2 }); }
    for (let i = 0; i < 8; i++) { const a = Math.random() * TAU, r = rnd(1.0, radius * 0.7); this.puff(x + Math.cos(a) * r, rnd(0.3, 1.0), z + Math.sin(a) * r, { size: 0.9, sizeEnd: 3.0, life: rnd(0.9, 1.6), alpha: 0.42, vy: 0.9, color: [0.08, 0.05, 0.05], colorEnd: [0.04, 0.03, 0.04] }); }
    this.lights.flash('fire', x, 1.4, z, 64, 0.6);
    this.lights.flash('gold', x, 1.4, z, 40, 0.5);
  }

  bossPhase(x, z, kind) {
    const pal = kind === 5 ? [[0.45, 1.35, 1.45], [0.3, 0.75, 0.85]] : kind === 6 ? [[1.35, 0.75, 1.9], [0.6, 0.35, 1.0]] : [[2.1, 0.8, 0.24], [0.85, 0.18, 0.04]];
    this.decals.add(2, x, z, 5.2, 0.7, 0, kind === 7 ? 0.9 : 0.1);
    this.decals.add(2, x, z, 3.6, 0.55, 0, kind === 5 ? 0.0 : 0.7);
    for (let i = 0; i < 30; i++) { const a = Math.random() * TAU, sp = rnd(3.0, 10.5); this.spark(x + Math.cos(a) * 0.6, rnd(0.4, 2.2), z + Math.sin(a) * 0.6, { vx: Math.cos(a) * sp, vy: rnd(0.6, 5.5), vz: Math.sin(a) * sp, life: rnd(0.4, 0.95), size: rnd(0.12, 0.34), color: pal[0], colorEnd: pal[1], grav: -2.5, drag: 1.4 }); }
    for (let i = 0; i < 7; i++) this.puff(x + rnd(-1.4, 1.4), rnd(0.4, 1.8), z + rnd(-1.4, 1.4), { size: 1.0, sizeEnd: 3.2, life: rnd(1.0, 1.8), alpha: 0.45, vy: 0.8 });
    this.lights.flash(kind === 5 ? 'teal' : kind === 6 ? 'violet' : 'fire', x, 1.6, z, 56, 0.55);
    this.lights.flash(kind === 5 ? 'bolt' : kind === 6 ? 'violet' : 'gold', x, 1.6, z, 34, 0.45);
  }

  blink(x, z, ox, oz, kind) {
    const pal = kind === 6 ? [[1.1, 0.85, 1.9], [0.42, 0.3, 0.95]] : [[1.9, 0.7, 0.22], [0.8, 0.2, 0.05]];
    for (let i = 0; i < 12; i++) { const a = Math.random() * TAU, sp = rnd(1.2, 4.2); this.spark(ox + rnd(-0.3, 0.3), rnd(0.8, 2.2), oz + rnd(-0.3, 0.3), { vx: Math.cos(a) * sp, vy: rnd(0.3, 2.6), vz: Math.sin(a) * sp, life: rnd(0.3, 0.6), size: rnd(0.1, 0.24), color: pal[0], colorEnd: pal[1], grav: 0.4, drag: 1.6 }); }
    for (let i = 0; i < 5; i++) this.puff(ox + rnd(-0.5, 0.5), rnd(0.6, 1.8), oz + rnd(-0.5, 0.5), { size: 0.9, sizeEnd: 2.4, life: rnd(0.6, 1.1), alpha: 0.38, color: [0.07, 0.05, 0.11] });
    for (let i = 0; i < 14; i++) { const a = Math.random() * TAU, sp = rnd(1.4, 4.8); this.spark(x + Math.cos(a) * 0.4, rnd(0.7, 2.2), z + Math.sin(a) * 0.4, { vx: Math.cos(a) * sp, vy: rnd(0.3, 3.0), vz: Math.sin(a) * sp, life: rnd(0.3, 0.65), size: rnd(0.1, 0.26), color: pal[0], colorEnd: pal[1], grav: 0.2, drag: 1.5 }); }
    this.lights.flash(kind === 6 ? 'violet' : 'fire', x, 1.6, z, 34, 0.32);
    this.lights.flash(kind === 6 ? 'violet' : 'fire', ox, 1.6, oz, 22, 0.26);
  }

  enemyStrike(x, z, kind, hit) {
    if (kind === 4) { // hound charge: low scorch streak
      this.decals.add(2, x, z, 2.6, 0.4, 0, 0.9);
      for (let i = 0; i < 10; i++) { const a = Math.random() * TAU, sp = rnd(2.0, 6.0); this.spark(x + rnd(-0.4, 0.4), rnd(0.15, 0.6), z + rnd(-0.4, 0.4), { vx: Math.cos(a) * sp, vy: rnd(0.6, 2.4), vz: Math.sin(a) * sp, life: rnd(0.25, 0.55), size: rnd(0.08, 0.22), color: [2.0, 0.7, 0.2], colorEnd: [0.8, 0.15, 0.03], grav: -4.0, drag: 1.6 }); }
      if (hit) { this.decals.add(0, x, z, 1.8, 3.2, Math.random() * 10, 1); this.lights.flash('fire', x, 0.8, z, 24, 0.3); }
    } else if (kind === 5 || kind === 6 || kind === 7) { // boss casts / impacts
      const pal = kind === 5 ? [[0.45, 1.35, 1.45], [0.3, 0.75, 0.85]] : kind === 6 ? [[1.3, 0.8, 1.9], [0.55, 0.32, 1.0]] : [[2.1, 0.8, 0.24], [0.85, 0.18, 0.04]];
      this.decals.add(2, x, z, kind === 5 ? 4.4 : kind === 6 ? 2.5 : 4.4, 0.45, 0, kind === 7 ? 0.9 : 0.15);
      if (hit) this.decals.add(0, x, z, kind === 7 ? 3.2 : 2.2, 3.8, Math.random() * 10, kind === 7 ? 1 : 0.2);
      for (let i = 0; i < 14; i++) { const a = Math.random() * TAU, sp = rnd(2.0, 7.0); this.spark(x + Math.cos(a) * 0.5, rnd(0.2, 1.4), z + Math.sin(a) * 0.5, { vx: Math.cos(a) * sp, vy: rnd(0.5, 3.6), vz: Math.sin(a) * sp, life: rnd(0.3, 0.8), size: rnd(0.1, 0.3), color: pal[0], colorEnd: pal[1], grav: -3.0, drag: 1.5 }); }
      for (let i = 0; i < 5; i++) this.puff(x + rnd(-1.2, 1.2), rnd(0.3, 1.2), z + rnd(-1.2, 1.2), { size: 0.9, sizeEnd: 2.6, life: rnd(0.8, 1.4), alpha: 0.42, vy: 0.8 });
      this.lights.flash(kind === 5 ? 'teal' : kind === 6 ? 'violet' : 'fire', x, 1.3, z, hit ? 52 : 34, 0.42);
    } else if (kind === 3) {
      if (hit) {
        this.decals.add(2, x, z, 2.6, 0.36, 0, 0.35);
        for (let i = 0; i < 8; i++) { const a = Math.random() * TAU, sp = rnd(1.6, 4.6); this.spark(x + rnd(-0.3, 0.3), rnd(0.7, 1.5), z + rnd(-0.3, 0.3), { vx: Math.cos(a) * sp, vy: rnd(0.4, 2.2), vz: Math.sin(a) * sp, life: 0.3, size: rnd(0.08, 0.2), color: [1.6, 1.9, 1.4], colorEnd: [0.5, 0.85, 0.8], grav: -5.0, drag: 1.6 }); }
        this.lights.flash('teal', x, 1.2, z, 22, 0.26);
      }
    } else if (kind === 2) {
      this.decals.add(2, x, z, 3.3, 0.46, 0, 0.9);
      for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + rnd(-0.2, 0.2), sp = rnd(2.2, 4.8); this.spark(x + Math.cos(a) * 0.5, rnd(0.1, 0.35), z + Math.sin(a) * 0.5, { vx: Math.cos(a) * sp, vy: rnd(0.4, 1.7), vz: Math.sin(a) * sp, life: rnd(0.35, 0.7), size: rnd(0.25, 0.55), sizeEnd: 0.04, color: [1.3, 0.55, 0.18], colorEnd: [0.5, 0.14, 0.04], alpha: 0.55, grav: -1.8, drag: 1.6 }); }
      for (let i = 0; i < 6; i++) this.puff(x + rnd(-1.2, 1.2), 0.25, z + rnd(-1.2, 1.2), { size: 0.7, sizeEnd: 2.2, life: rnd(0.8, 1.4), alpha: 0.45, vy: 0.7 });
      for (let i = 0; i < 12; i++) { const a = Math.random() * TAU; this.spark(x, 0.25, z, { vx: Math.cos(a) * rnd(2, 7), vy: rnd(2, 5.5), vz: Math.sin(a) * rnd(2, 7), life: rnd(0.35, 0.7), size: rnd(0.08, 0.2), color: [1.55, 0.58, 0.18], colorEnd: [0.8, 0.13, 0.02], grav: -10, drag: 1.0 }); }
      this.lights.flash('fire', x, 0.8, z, 46, 0.36);
    } else if (kind === 0 && hit) {
      for (let i = 0; i < 5; i++) this.spark(x + rnd(-0.3, 0.3), 1.0, z + rnd(-0.3, 0.3), { vx: rnd(-2, 2), vy: rnd(0.4, 2.2), vz: rnd(-2, 2), life: 0.3, size: 0.12, color: [1.8, 0.55, 0.25], grav: -5 });
    }
  }

  enemyDeath(x, z, kind) {
    const boss = kind >= 5, big = kind === 2 || boss, mid = kind === 1 || kind === 6;
    const cols = kind === 6 ? [[1.25, 0.9, 1.9], [0.5, 0.3, 0.95]]
      : kind === 5 || kind === 3 ? [[0.6, 1.5, 1.5], [0.2, 0.55, 0.7]]
      : kind === 4 || kind === 7 ? [[2.0, 0.75, 0.22], [0.8, 0.16, 0.04]]
      : mid ? [[0.42, 0.7, 1.5], [0.16, 0.24, 0.85]] : [[1.5, 0.46, 0.16], [0.7, 0.16, 0.05]];
    const n = boss ? 44 : big ? 26 : 15;
    const spread = boss ? 2.0 : 1;
    for (let i = 0; i < n; i++) this.spark(x + rnd(-0.4, 0.4) * spread, rnd(0.4, big ? 2.4 : 1.8), z + rnd(-0.4, 0.4) * spread, { vx: rnd(-3.2, 3.2) * (big ? 1.4 : 1), vy: rnd(0.8, boss ? 5.5 : 4.0), vz: rnd(-3.2, 3.2) * (big ? 1.4 : 1), life: rnd(0.4, boss ? 1.3 : 0.95), size: rnd(0.1, boss ? 0.42 : 0.3), color: cols[0], colorEnd: cols[1], grav: -1.2, drag: 1.6 });
    for (let i = 0; i < (boss ? 14 : big ? 8 : 5); i++) this.puff(x + rnd(-0.6, 0.6) * spread, rnd(0.3, 1.8), z + rnd(-0.6, 0.6) * spread, { vx: rnd(-0.8, 0.8), vy: rnd(0.5, 1.6), vz: rnd(-0.8, 0.8), size: 0.6 + (boss ? 0.7 : big ? 0.5 : 0), sizeEnd: 2.2 + (boss ? 1.4 : big ? 0.8 : 0), life: rnd(0.9, 1.8), alpha: 0.5, color: mid ? [0.07, 0.06, 0.12] : [0.07, 0.05, 0.05], colorEnd: [0.03, 0.03, 0.04] });
    if (boss) {
      this.decals.add(2, x, z, 6.4, 0.75, 0, kind === 7 ? 0.95 : kind === 5 ? 0.0 : 0.15);
      this.decals.add(2, x, z, 4.2, 0.6, 0, kind === 6 ? 0.0 : 0.8);
      this.decals.add(0, x, z, 3.6, 5.5, Math.random() * 10, kind === 7 ? 1 : 0.2);
      this.lights.flash(kind === 5 ? 'teal' : kind === 6 ? 'violet' : 'fire', x, 1.5, z, 78, 0.7);
      this.lights.flash(kind === 5 ? 'bolt' : kind === 6 ? 'violet' : 'gold', x, 1.5, z, 46, 0.55);
      return;
    }
    if (big) this.decals.add(0, x, z, 2.2, 3.8, Math.random() * 10, kind === 4 ? 1 : 0.3);
    this.decals.add(2, x, z, big ? 3.0 : 1.7, 0.4, 0, kind === 1 || kind === 6 ? 0 : kind === 3 ? 0.1 : 0.9);
    this.lights.flash(kind === 1 || kind === 6 ? 'violet' : kind === 3 ? 'teal' : 'fire', x, 1.0, z, big ? 40 : 22, 0.35);
  }

  hurt(x, z) {
    for (let i = 0; i < 10; i++) { const a = Math.random() * TAU, sp = rnd(1.5, 4.5); this.spark(x, rnd(0.7, 1.6), z, { vx: Math.cos(a) * sp, vy: rnd(0.4, 3.0), vz: Math.sin(a) * sp, life: rnd(0.3, 0.6), size: rnd(0.1, 0.24), color: [1.7, 0.25, 0.16], colorEnd: [0.7, 0.07, 0.05], grav: -6.0, drag: 1.8 }); }
    this.lights.flash('hurt', x, 1.2, z, 30, 0.28);
  }
  pickup(x, z, kind = 0) {
    // ember = green heal sparkle, ash = ember-orange, shard = violet fury
    const c0 = kind === 1 ? [1.7, 0.85, 0.35] : kind === 2 ? [0.85, 0.68, 1.7] : [0.65, 1.15, 0.5];
    const c1 = kind === 1 ? [0.8, 0.25, 0.08] : kind === 2 ? [0.3, 0.2, 0.8] : [0.18, 0.6, 0.24];
    const warm = kind === 1 ? 1 : kind === 2 ? 0 : 0.35;
    for (let i = 0; i < 12; i++) { const a = Math.random() * TAU, sp = rnd(1.0, 3.2); this.spark(x, rnd(0.3, 0.8), z, { vx: Math.cos(a) * sp, vy: rnd(1.0, 3.8), vz: Math.sin(a) * sp, life: rnd(0.4, 0.8), size: rnd(0.1, 0.22), color: c0, colorEnd: c1, grav: -1.2, drag: 1.6 }); }
    this.decals.add(2, x, z, 1.2, 0.36, 0, warm);
  }
  heal(x, z, amount) {
    for (let i = 0; i < 8 + Math.round(amount); i++) this.spark(x + rnd(-0.5, 0.5), rnd(0.2, 1.8), z + rnd(-0.5, 0.5), { vx: rnd(-0.3, 0.3), vy: rnd(1.0, 2.5), vz: rnd(-0.3, 0.3), life: rnd(0.6, 1.2), size: rnd(0.1, 0.24), color: [0.6, 1.15, 0.5], colorEnd: [0.2, 0.6, 0.24], grav: 0.8, drag: 0.6 });
  }
  dashBurst(x, z) {
    for (let i = 0; i < 8; i++) this.spark(x + rnd(-0.3, 0.3), rnd(0.2, 1.0), z + rnd(-0.3, 0.3), { vx: rnd(-1.2, 1.2), vy: rnd(0.2, 1.5), vz: rnd(-1.2, 1.2), life: rnd(0.25, 0.55), size: rnd(0.1, 0.24), color: [0.45, 1.45, 1.9], colorEnd: [0.12, 0.45, 0.8], alpha: 0.7, grav: 0.4, drag: 2.0 });
  }
  spawnBurst(x, z, kind, idx) {
    const col = kind === 1 || kind === 6 ? [0.55, 0.4, 1.4] : kind === 3 || kind === 5 ? [0.45, 1.35, 1.4] : kind === 2 || kind === 4 || kind === 7 ? [1.7, 0.55, 0.17] : [1.5, 0.25, 0.18];
    const boss = kind >= 5;
    for (let i = 0; i < 14; i++) { const a = Math.random() * TAU, sp = rnd(0.6, 2.4); this.spark(x + Math.cos(a) * 0.4, rnd(0.1, 1.2), z + Math.sin(a) * 0.4, { vx: Math.cos(a) * sp * 0.5, vy: rnd(1.0, 3.8), vz: Math.sin(a) * sp * 0.5, life: rnd(0.45, 0.9), size: rnd(0.1, 0.25), color: col, colorEnd: [0.4, 0.2, 0.5], grav: 0.8, drag: 0.9 }); }
    for (let i = 0; i < 4; i++) this.puff(x + rnd(-0.4, 0.4), 0.3, z + rnd(-0.4, 0.4), { size: 0.6, sizeEnd: 1.9, life: rnd(0.7, 1.2), alpha: 0.42, vy: 0.7, color: [0.06, 0.045, 0.07] });
    this.decals.add(2, x, z, boss ? 5.0 : 1.6, 0.45, 0, kind === 1 || kind === 6 || kind === 3 || kind === 5 ? 0.05 : 0.7);
    this.lights.flash(kind === 1 || kind === 6 ? 'violet' : kind === 3 || kind === 5 ? 'teal' : 'fire', x, 0.9, z, boss ? 48 : 26, 0.34);
    void idx;
  }
  orbBreak(x, z) {
    for (let i = 0; i < 8; i++) { const a = Math.random() * TAU, sp = rnd(1, 3); this.spark(x, rnd(0.7, 1.5), z, { vx: Math.cos(a) * sp, vy: rnd(0.3, 2.4), vz: Math.sin(a) * sp, life: rnd(0.25, 0.5), size: rnd(0.1, 0.22), color: [0.85, 0.35, 1.3], colorEnd: [0.3, 0.14, 0.7], grav: -2.5, drag: 1.6 }); }
  }

  // ------------------------------------------------------------ per-frame visuals synced from the snapshot
  update(dt, time, snap, mode) {
    const cam = this.camera;
    this.right.setFromMatrixColumn(cam.matrixWorld, 0); this.up.setFromMatrixColumn(cam.matrixWorld, 1);
    cam.getWorldDirection(this.camDir);
    const pointScale = this.pixelHeight / (2 * Math.tan(cam.fov * Math.PI / 360));
    this.glow.mat.uniforms.uScale.value = pointScale; this.smoke.mat.uniforms.uScale.value = pointScale;

    // spells in flight
    let fireCount = 0, frostCount = 0;
    this.lights.begin();
    for (let i = 0; i < 16; i++) {
      const p = snap.projs[i], fv = this.fireViews[i], sv = this.frostViews[i];
      const isFire = p.state > 0.5 && p.kind === 1, isFrost = p.state > 0.5 && p.kind === 2;
      fv.g.visible = isFire; sv.g.visible = isFrost;
      if (isFire) {
        fv.g.position.set(p.x, 0.95, p.z);
        fv.shell.quaternion.copy(cam.quaternion); // billboard faces the camera
        // orient the shell so its forward (+y in UV) leans along velocity
        const ang = Math.atan2(-p.vx, -p.vz);
        fv.shell.rotateZ(-ang + Math.PI / 2 + Math.PI / 4);
        fv.shellMat.uniforms.uTime.value = time; fv.shellMat.uniforms.uSeed.value = i * 1.7 + 0.3;
        const pulse = 1 + 0.08 * Math.sin(time * 22 + i);
        fv.g.scale.setScalar(pulse);
        // shed slower embers + a dark wake
        if (dt > 0) {
          for (let k = 0; k < 2; k++) {
            this.glow.emit({ x: p.x + rnd(-0.28, 0.28), y: rnd(0.45, 1.35), z: p.z + rnd(-0.28, 0.28), vx: -p.vx * rnd(0.06, 0.16) + rnd(-0.5, 0.5), vy: rnd(0.2, 1.3), vz: -p.vz * rnd(0.06, 0.16) + rnd(-0.5, 0.5), life: rnd(0.35, 0.8), size: rnd(0.1, 0.24), sizeEnd: 0.02, color: [1.45, 0.52, 0.12], colorEnd: [0.8, 0.12, 0.02], grav: 0.8, drag: 1.0 });
          }
          if (Math.random() < 0.55) this.puff(p.x - p.vx * 0.04, 1.0 + rnd(-0.2, 0.25), p.z - p.vz * 0.04, { vx: -p.vx * 0.05 + rnd(-0.3, 0.3), vy: rnd(0.3, 0.8), vz: -p.vz * 0.05 + rnd(-0.3, 0.3), size: 0.5, sizeEnd: 1.4, life: 0.55, alpha: 0.3, color: [0.06, 0.045, 0.05] });
        }
        if (fireCount < 2) { this.lights.addPersistent('fire', p.x, 1.2, p.z, 18); fireCount++; }
      }
      if (isFrost) {
        sv.g.position.set(p.x, 1.0, p.z); sv.g.rotation.y = Math.atan2(p.vx, p.vz); sv.g.rotation.z = Math.sin(time * 9 + i) * 0.1;
        sv.halo.quaternion.copy(cam.quaternion);
        if (dt > 0) {
          for (let k = 0; k < 2; k++) this.glow.emit({ x: p.x + rnd(-0.1, 0.1), y: 1.0 + rnd(-0.12, 0.12), z: p.z + rnd(-0.1, 0.1), vx: -p.vx * 0.12 + rnd(-0.3, 0.3), vy: rnd(-0.1, 0.5), vz: -p.vz * 0.12 + rnd(-0.3, 0.3), life: rnd(0.22, 0.42), size: rnd(0.12, 0.28), sizeEnd: 0.01, color: [0.42, 0.78, 1.2], colorEnd: [0.12, 0.35, 0.8], grav: 0.1, drag: 2.0 });
        }
        if (frostCount < 1) { this.lights.addPersistent('frost', p.x, 1.25, p.z, 12); frostCount++; }
      }
    }
    // enemy orbs
    for (let i = 0; i < 12; i++) {
      const p = snap.eprojs[i], ov = this.orbViews[i]; const on = p.state > 0.5; ov.g.visible = on;
      if (!on) { this.orbTimers[i] = 0; continue; }
      const ok = clamp(p.kind | 0, 0, 2);
      if (ov.kind !== ok) {
        ov.kind = ok; const pal = this.orbPalette[ok];
        ov.coreMat.color.setRGB(...pal[0]); ov.ringMat.color.setRGB(...pal[1]); ov.haloMat.uniforms.uColor.value.setRGB(...pal[2]);
        ov.g.scale.setScalar(ok === 2 ? 1.22 : 1.0);
      }
      ov.g.position.set(p.x, 1.1, p.z); ov.core.scale.setScalar(1 + 0.12 * Math.sin(time * 8 + i)); ov.ring.rotation.z = time * 2.5 + i; ov.halo.quaternion.copy(cam.quaternion); ov.ring.quaternion.copy(cam.quaternion);
      if (dt > 0) {
        this.orbTimers[i] -= dt;
        if (this.orbTimers[i] <= 0) { this.orbTimers[i] = 0.035; this.glow.emit({ x: p.x + rnd(-0.12, 0.12), y: 1.1 + rnd(-0.12, 0.12), z: p.z + rnd(-0.12, 0.12), vx: -p.vx * 0.12 + rnd(-0.3, 0.3), vy: rnd(-0.2, 0.5), vz: -p.vz * 0.12 + rnd(-0.3, 0.3), life: rnd(0.25, 0.5), size: rnd(0.12, 0.28), sizeEnd: 0.02, color: [0.85, 0.32, 1.3], colorEnd: [0.28, 0.14, 0.65], grav: 0.3, drag: 1.0 }); }
      }
      if (i < 1) this.lights.addPersistent('violet', p.x, 1.3, p.z, 11);
    }
    // burning enemies crackle with small flames and embers
    if (snap) {
      for (let i = 0; i < 16; i++) {
        const e = snap.enemies[i];
        const burning = mode === 'play' && e && e.state === 2 && e.burn > 0.02;
        if (!burning) { this.burnTimers[i] = 0; }
        else {
        if (dt <= 0) continue;
        this.burnTimers[i] -= dt;
        if (this.burnTimers[i] <= 0) {
          this.burnTimers[i] = rnd(0.08, 0.17);
          const h = e.kind === 5 ? 2.9 : e.kind === 7 ? 3.0 : e.kind === 6 ? 1.9 : e.kind === 2 ? 2.3 : e.kind === 3 ? 1.55 : e.kind === 4 ? 1.15 : e.kind === 1 ? 1.25 : 1.3;
          const r = e.kind === 2 || e.kind >= 5 ? 0.65 : 0.34;
          this.flames.spawn({ x: e.x + rnd(-r, r), y: h + rnd(-0.25, 0.35), z: e.z + rnd(-r, r), vx: rnd(-0.35, 0.35), vy: rnd(0.8, 1.7), vz: rnd(-0.35, 0.35), sx0: 0.55, sy0: 0.75, sx1: 0.55, sy1: 1.25, life: rnd(0.3, 0.48), seed: Math.random() * 10, rise: 0.8 });
          if (Math.random() < 0.4) this.glow.emit({ x: e.x + rnd(-r, r), y: h + rnd(0, 0.5), z: e.z + rnd(-r, r), vx: rnd(-0.4, 0.4), vy: rnd(1.0, 2.4), vz: rnd(-0.4, 0.4), life: rnd(0.5, 1.1), size: rnd(0.08, 0.17), color: [1.45, 0.52, 0.12], colorEnd: [0.8, 0.12, 0.02], grav: 0.6, drag: 0.5 });
        }
        }
        // shocked enemies shed small violet-white arcs and static
        const shocked = mode === 'play' && e && e.state === 2 && e.shock > 0.02;
        if (!shocked) { this.shockTimers[i] = 0; continue; }
        if (dt <= 0) continue;
        this.shockTimers[i] -= dt;
        if (this.shockTimers[i] <= 0) {
          this.shockTimers[i] = rnd(0.06, 0.14);
          const sh = e.kind === 5 ? 2.8 : e.kind === 7 ? 2.9 : e.kind === 6 ? 1.9 : e.kind === 2 ? 2.2 : e.kind === 3 ? 1.5 : e.kind === 4 ? 1.1 : 1.2;
          this.glow.emit({ x: e.x + rnd(-0.45, 0.45), y: rnd(0.4, sh), z: e.z + rnd(-0.45, 0.45), vx: rnd(-1.8, 1.8), vy: rnd(0.2, 1.8), vz: rnd(-1.8, 1.8), life: rnd(0.12, 0.28), size: rnd(0.06, 0.16), color: [0.72, 0.78, 1.9], colorEnd: [0.24, 0.3, 1.0], grav: 0.4, drag: 1.6 });
          if (Math.random() < 0.3) this.lights.flash('bolt', e.x, 1.2, e.z, 9, 0.12);
        }
      }
    }
    // pickup motes are static sparkles drawn as points on the ground in main via decals? add here none.
    // update pooled systems
    for (let i = this.zaps.length - 1; i >= 0; i--) { const z = this.zaps[i]; z.age += dt; if (z.age >= z.life) this.zaps.splice(i, 1); }
    this.glow.update(dt); this.smoke.update(dt); this.flames.update(dt, time, cam); this.decals.update(dt); this.shards.update(dt); this.spikes.update(dt); this.lights.update(dt, time);
    this._renderChains(snap, time);
    this.ribbons.end();
  }

  _renderChains(snap, time) {
    const rb = this.ribbons; rb.begin();
    if (snap) {
      const rx = this.right.x, rz = this.right.z;
      for (let ci = 0; ci < 4; ci++) {
        const c = snap.chains[ci]; if (!c || c.active < 0.5 || c.count < 1) continue;
        const age = c.age, life = c.life, restrike = c.restrikeT;
        const overall = smooth(clamp(age / 0.025, 0, 1)) * (1 - smooth(clamp((age - life * 0.5) / (life * 0.5), 0, 1)));
        if (overall <= 0.004) continue;
        const boost = 1 + 0.8 * Math.exp(-Math.pow((age - (restrike + 0.02)) / 0.045, 2));
        const forkBoost = Math.exp(-Math.pow((age - (restrike + 0.03)) / 0.06, 2));
        let ax = c.ox, az = c.oz;
        for (let h = 0; h < c.count; h++) {
          const delay = h * 0.034; const ha = age - delay; if (ha < 0) break;
          const bx = c.nodes[h][0], bz = c.nodes[h][1];
          const seed = ci * 17.3 + h * 7.7 + c.castId * 3.1;
          const env = smooth(clamp(ha / 0.02, 0, 1)) * (1 - smooth(clamp((ha - 0.14) / (life - 0.14), 0, 1)));
          const e = Math.max(env, 0.0001) * Math.min(1.2, boost);
          const dx = bx - ax, dz = bz - az; const len = Math.hypot(dx, dz) || 0.001;
          const px = -dz / len, pz = dx / len;
          const y0 = 1.36, y1 = 1.14 + 0.26 * hash(seed + 4.0);
          const pts = [];
          const SEG = 7;
          for (let k = 0; k <= SEG; k++) {
            const t = k / SEG;
            const taper = Math.sin(t * Math.PI);
            const envT = Math.pow(taper, 0.55);
            const j1 = (hash(seed + k * 2.3) - 0.5) * 2, j2 = (hash(seed + k * 5.7 + 9.0) - 0.5) * 2;
            const off = j1 * 0.44 * envT;
            const y = lerp(y0, y1, t) + j2 * 0.16 * envT + Math.sin(t * Math.PI) * 0.14;
            pts.push([ax + dx * t + px * off, y, az + dz * t + pz * off]);
          }
          // main bolt: blue corona then white core, ribbon width faces the camera
          const drawRibbon = (width, r, g, b) => {
            for (let k = 0; k < SEG; k++) {
              const p0 = pts[k], p1 = pts[k + 1];
              const w0 = width * (0.72 + 0.55 * Math.sin((k / SEG) * Math.PI)), w1 = width * (0.72 + 0.55 * Math.sin(((k + 1) / SEG) * Math.PI));
              rb.quad([p0[0] - rx * w0, p0[1], p0[2] - rz * w0], [p0[0] + rx * w0, p0[1], p0[2] + rz * w0], [p1[0] + rx * w1, p1[1], p1[2] + rz * w1], [p1[0] - rx * w1, p1[1], p1[2] - rz * w1], r, g, b);
            }
          };
          drawRibbon(0.27, 0.035 * e, 0.13 * e, 0.82 * e);
          drawRibbon(0.12, 0.13 * e, 0.32 * e, 1.28 * e);
          drawRibbon(0.056, 0.9 * e, 1.04 * e, 1.42 * e);
          // decorative forks: short, tapered, no damage
          const forkSets = 1 + Math.round(forkBoost * 0.9);
          for (let fs = 0; fs < forkSets; fs++) {
            for (let f = 0; f < 2; f++) {
              const sd = seed + 40.0 + f * 3.7 + fs * 31.0;
              const baseT = 0.25 + 0.5 * hash(sd);
              const baseK = Math.min(SEG - 1, Math.floor(baseT * SEG));
              const fp0 = pts[baseK];
              const ang = Math.atan2(dz, dx) + (hash(sd + 1.0) > 0.5 ? 1 : -1) * (0.45 + hash(sd + 2.0) * 0.75);
              const flen = 0.7 + hash(sd + 3.0) * 0.95;
              let fx0 = fp0[0], fy0 = fp0[1], fz0 = fp0[2];
              let prev = fp0;
              const fw = 0.032;
              for (let k = 1; k <= 3; k++) {
                const a2 = ang + (hash(sd + k * 2.1) - 0.5) * 0.9;
                const l = flen / 3;
                const nx = fx0 + Math.cos(a2) * l, nz = fz0 + Math.sin(a2) * l, ny = Math.max(0.25, fy0 - 0.14 * k + (hash(sd + k * 5.0) - 0.5) * 0.3);
                const nxt = [nx, ny, nz];
                const w = fw * (1 - (k - 1) / 3.4) * (0.8 + 0.5 * forkBoost);
                const ff = 0.55 + 0.6 * forkBoost;
                rb.quad([prev[0] - rx * w, prev[1], prev[2] - rz * w], [prev[0] + rx * w, prev[1], prev[2] + rz * w], [nxt[0] + rx * w, nxt[1], nxt[2] + rz * w], [nxt[0] - rx * w, nxt[1], nxt[2] - rz * w], 0.34 * e * ff, 0.5 * e * ff, 1.25 * e * ff);
                prev = nxt; fx0 = nx; fy0 = ny; fz0 = nz;
              }
            }
          }
          // anchor flare discs at each hop (billboarded across camera right/up)
          const fl = Math.exp(-Math.pow(ha / 0.04, 1.6)) * Math.min(1.1, boost) * env;
          if (fl > 0.02) {
            const r = 0.24 + 0.1 * fl; const cx = bx, cy = y1, cz = bz;
            for (let k = 0; k < 6; k++) {
              const a = (k / 6) * TAU, a2 = ((k + 1) / 6) * TAU;
              rb.quad([cx, cy, cz], [cx + (this.right.x * Math.cos(a) + this.up.x * Math.sin(a)) * r, cy + (this.right.y * Math.cos(a) + this.up.y * Math.sin(a)) * r, cz + (this.right.z * Math.cos(a) + this.up.z * Math.sin(a)) * r], [cx + (this.right.x * Math.cos(a2) + this.up.x * Math.sin(a2)) * r, cy + (this.right.y * Math.cos(a2) + this.up.y * Math.sin(a2)) * r, cz + (this.right.z * Math.cos(a2) + this.up.z * Math.sin(a2)) * r], [cx, cy, cz], 0.12 * fl, 0.24 * fl, 0.95 * fl);
            }
          }
          ax = bx; az = bz;
        }
      }
    }
    // vertical sky-strike zaps: jagged columns of violet corona, blue mid and white core
    if (this.zaps.length) {
      const rx = this.right.x, rz = this.right.z;
      for (const z of this.zaps) {
        const env = smooth(clamp(z.age / 0.02, 0, 1)) * (1 - smooth(clamp((z.age - 0.06) / Math.max(0.05, z.life - 0.06), 0, 1)));
        if (env <= 0.01) continue;
        const flick = 0.72 + 0.28 * Math.sin(time * 64 + z.seed * 11.3);
        const e = env * flick * z.power / 0.85;
        const SEG = 9, yTop = 6.4, yBot = 0.3;
        const pts = [];
        const lean = (hash(z.seed + 1.7) - 0.5) * 0.5;
        for (let k = 0; k <= SEG; k++) {
          const t = k / SEG;
          const taper = Math.sin(Math.pow(t, 0.8) * Math.PI);
          const j = (hash(z.seed + k * 3.9) - 0.5) * 2 * taper;
          const off = j * 0.52 + lean * (1 - t);
          const y = lerp(yTop, yBot, t) + (k > 0 && k < SEG ? (hash(z.seed + k * 6.1) - 0.5) * 0.22 : 0);
          pts.push([z.x + rx * off, y, z.z + rz * off]);
        }
        const ribbon = (width, r, g, b) => {
          for (let k = 0; k < SEG; k++) {
            const p0 = pts[k], p1 = pts[k + 1];
            const t0 = k / SEG, t1 = (k + 1) / SEG;
            const w0 = width * (0.5 + 0.75 * Math.pow(t0, 0.7)) * (0.72 + 0.5 * Math.sin(t0 * Math.PI));
            const w1 = width * (0.5 + 0.75 * Math.pow(t1, 0.7)) * (0.72 + 0.5 * Math.sin(t1 * Math.PI));
            rb.quad([p0[0] - rx * w0, p0[1], p0[2] - rz * w0], [p0[0] + rx * w0, p0[1], p0[2] + rz * w0], [p1[0] + rx * w1, p1[1], p1[2] + rz * w1], [p1[0] - rx * w1, p1[1], p1[2] - rz * w1], r, g, b);
          }
        };
        // slimmer than the first pass so the column reads as lightning without hiding the target it struck
        ribbon(0.5, 0.26 * e, 0.17 * e, 0.9 * e);
        ribbon(0.22, 0.42 * e, 0.52 * e, 1.6 * e);
        ribbon(0.07, 1.4 * e, 1.4 * e, 1.8 * e);
      }
    }
    void time;
  }
}
