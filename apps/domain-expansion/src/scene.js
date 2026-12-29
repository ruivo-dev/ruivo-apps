// DOMAIN EXPANSION — Three.js stage. Every frame is driven by the Blood
// snapshot: camera, domain bloom, caster pose, target wisps, slash ribbons,
// pulse rings, score and post grade. All geometry is authored in Blender or
// generated procedurally here; no external textures, no CDN.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { createCreature } from './creatures.js';

const PI = Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const easeOut = (t) => 1 - (1 - clamp(t, 0, 1)) ** 2;
const TAU = Math.PI * 2;

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

const NOISE_GLSL = `
float hash11(float p){ p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0)), c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 4; i++) { v += a * vnoise(p); p = m * p + vec2(7.1, 3.7); a *= 0.5; } return v; }
`;

// domain moods: 0 Malevolent Shrine, 1 Unlimited Void, 2 Chimera Shadow Garden
export const DOMAIN_STYLE = [
  { key: 'shrine', accent: '#ff3b24', accent2: '#ffb15a', deep: '#1a0507', flash: [1.0, 0.42, 0.28], tint: [1.03, 0.97, 0.94], bloom: 0.82, exposure: 1.0, vignette: 0.64, aberration: 0.0018, fog: '#170406' },
  { key: 'void', accent: '#72e8ff', accent2: '#8a6bff', deep: '#050822', flash: [0.72, 0.82, 1.0], tint: [0.97, 1.0, 1.05], bloom: 0.82, exposure: 0.95, vignette: 0.6, aberration: 0.0020, fog: '#050821' },
  { key: 'shadow', accent: '#59e2dc', accent2: '#7a5cff', deep: '#031015', flash: [0.5, 0.88, 0.96], tint: [0.97, 1.02, 1.05], bloom: 0.86, exposure: 1.0, vignette: 0.66, aberration: 0.0018, fog: '#041118' },
];

// ---------------------------------------------------------------- post chain
class PostFX {
  constructor(renderer, mobile) {
    this.renderer = renderer;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rtOpts = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true };
    this.hdr = new THREE.WebGLRenderTarget(4, 4, { ...rtOpts, samples: mobile ? 2 : 4 });
    this.bloomA = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    this.bloomB = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    const quadGeo = new THREE.PlaneGeometry(2, 2);
    this.quadScene = new THREE.Scene();
    this.quadCam = new THREE.Camera();
    const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
    this.prefilter = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { tScene: { value: this.hdr.texture }, uTexel: { value: new THREE.Vector2(1, 1) }, uThreshold: { value: 0.82 } },
      vertexShader: VERT,
      fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D tScene; uniform vec2 uTexel; uniform float uThreshold;
        void main(){
          vec3 c = texture2D(tScene, vUv + uTexel * vec2(-1.4, -1.4)).rgb;
          c += texture2D(tScene, vUv + uTexel * vec2(1.4, -1.4)).rgb;
          c += texture2D(tScene, vUv + uTexel * vec2(-1.4, 1.4)).rgb;
          c += texture2D(tScene, vUv + uTexel * vec2(1.4, 1.4)).rgb;
          c = min(c * 0.25, vec3(6.0));
          float br = max(c.r, max(c.g, c.b));
          float knee = max(uThreshold * 0.45, 0.0001);
          float soft = clamp(br - uThreshold + knee, 0.0, 2.0 * knee);
          soft = soft * soft / (4.0 * knee + 0.0001);
          float contrib = max(soft, br - uThreshold) / max(br, 0.0001);
          gl_FragColor = vec4(c * contrib, 1.0);
        }`,
    });
    this.blur = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { tSrc: { value: this.bloomA.texture }, uDir: { value: new THREE.Vector2(1, 0) } },
      vertexShader: VERT,
      fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uDir;
        void main(){
          vec3 c = texture2D(tSrc, vUv).rgb * 0.227027;
          c += texture2D(tSrc, vUv + uDir * 1.384615).rgb * 0.316216;
          c += texture2D(tSrc, vUv - uDir * 1.384615).rgb * 0.316216;
          c += texture2D(tSrc, vUv + uDir * 3.230769).rgb * 0.070270;
          c += texture2D(tSrc, vUv - uDir * 3.230769).rgb * 0.070270;
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.composite = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: {
        tScene: { value: this.hdr.texture }, tBloom: { value: this.bloomA.texture }, uRes: { value: new THREE.Vector2(1, 1) },
        uTime: { value: 0 }, uBloom: { value: 0.95 }, uExposure: { value: 1.08 }, uAberration: { value: 0.0018 },
        uFlash: { value: 0 }, uFlashColor: { value: new THREE.Color(1, 0.42, 0.28) }, uVignette: { value: 0.6 },
        uTint: { value: new THREE.Vector3(1, 1, 1) }, uSaturation: { value: 1.06 }, uSpeedLines: { value: 0 }, uCleave: { value: 0 },
      },
      vertexShader: VERT,
      fragmentShader: `precision highp float; varying vec2 vUv;
        uniform sampler2D tScene; uniform sampler2D tBloom; uniform vec2 uRes;
        uniform float uTime, uBloom, uExposure, uAberration, uFlash, uVignette, uSaturation, uSpeedLines, uCleave;
        uniform vec3 uFlashColor, uTint;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        vec3 RRTAndODTFit(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
        vec3 aces(vec3 color){
          const mat3 ACESInputMat = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
          const mat3 ACESOutputMat = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
          color = ACESInputMat * (color * uExposure / 0.6);
          color = RRTAndODTFit(color);
          color = ACESOutputMat * color;
          return clamp(color, 0.0, 1.0);
        }
        vec3 toSRGB(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(pow(c, vec3(1.0 / 2.4)) * 1.055 - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308)))); }
        void main(){
          vec2 uv = vUv; vec2 c = uv - 0.5; float aspect = uRes.x / uRes.y;
          float r = length(c * vec2(aspect * 0.72, 1.0));
          float ab = uAberration + uFlash * 0.006 + uSpeedLines * 0.004 + uCleave * 0.0018;
          vec3 s0 = texture2D(tScene, uv).rgb;
          vec3 col;
          col.r = texture2D(tScene, uv + c * ab).r;
          col.g = s0.g;
          col.b = texture2D(tScene, uv - c * ab).b;
          col += texture2D(tBloom, uv).rgb * uBloom;
          // radial manga speed lines during the bloom / surge
          float sl = max(uSpeedLines, uCleave * 0.32);
          if (sl > 0.002) {
            float ang = atan(c.y, c.x * aspect);
            float band = floor((ang + 3.14159265) * 34.0);
            float tick = step(0.72, hash(vec2(band, 7.3)));
            float len = smoothstep(0.25 + 0.1 * hash(vec2(band, 3.1)), 1.02, r);
            float line = tick * len * smoothstep(0.02, 0.1, abs(fract((ang + 3.14159265) * 34.0) - 0.5 - (hash(vec2(band, 9.1)) - 0.5) * 0.3));
            col += vec3(1.0, 0.86, 0.8) * line * sl * 0.42;
          }
          float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
          col *= uTint;
          col = mix(vec3(lum) * uTint, col, uSaturation);
          col += uFlashColor * uFlash * (0.26 + 0.78 * smoothstep(0.15, 0.95, r));
          col = mix(col, uFlashColor * 1.6, clamp(uFlash * 0.5, 0.0, 0.86));
          col *= 1.0 - uVignette * smoothstep(0.34, 1.02, r);
          col = aces(col);
          col = toSRGB(col);
          col += (hash(uv * uRes + fract(uTime) * 53.0) - 0.5) * 0.022;
          gl_FragColor = vec4(max(col, 0.0), 1.0);
        }`,
    });
    this.quad = new THREE.Mesh(quadGeo, this.composite);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
    this.w = 4; this.h = 4;
  }

  setSize(w, h) {
    this.w = w; this.h = h;
    this.hdr.setSize(w, h);
    const bw = Math.max(2, Math.floor(w / 4)), bh = Math.max(2, Math.floor(h / 4));
    this.bloomA.setSize(bw, bh); this.bloomB.setSize(bw, bh);
    this.composite.uniforms.uRes.value.set(w, h);
    this.bw = bw; this.bh = bh;
  }

  render(scene, camera, grade) {
    const r = this.renderer, u = this.composite.uniforms;
    r.setRenderTarget(this.hdr);
    r.setClearColor(0x000000, 1);
    r.clear();
    r.render(scene, camera);
    // bloom
    const q = this.quad;
    this.prefilter.uniforms.tScene.value = this.hdr.texture;
    this.prefilter.uniforms.uTexel.value.set(1 / this.w, 1 / this.h);
    this.prefilter.uniforms.uThreshold.value = grade.threshold ?? 0.82;
    q.material = this.prefilter;
    r.setRenderTarget(this.bloomA); r.render(this.quadScene, this.quadCam);
    const bx = 1 / this.bw, by = 1 / this.bh;
    const blur = (src, dst, dx, dy) => {
      this.blur.uniforms.tSrc.value = src.texture; this.blur.uniforms.uDir.value.set(dx, dy);
      q.material = this.blur; r.setRenderTarget(dst); r.render(this.quadScene, this.quadCam);
    };
    blur(this.bloomA, this.bloomB, bx, 0); blur(this.bloomB, this.bloomA, 0, by);
    blur(this.bloomA, this.bloomB, bx * 1.5, 0); blur(this.bloomB, this.bloomA, 0, by * 1.5);
    // composite
    u.tScene.value = this.hdr.texture; u.tBloom.value = this.bloomA.texture;
    u.uTime.value = grade.time; u.uBloom.value = grade.bloom; u.uExposure.value = grade.exposure;
    u.uAberration.value = grade.aberration; u.uVignette.value = grade.vignette;
    u.uFlash.value = grade.flash; u.uFlashColor.value.setRGB(...grade.flashColor);
    u.uTint.value.set(...grade.tint); u.uSaturation.value = grade.saturation ?? 1.06;
    u.uSpeedLines.value = grade.speedLines ?? 0; u.uCleave.value = grade.cleave ?? 0;
    q.material = this.composite;
    r.setRenderTarget(null);
    r.render(this.quadScene, this.quadCam);
  }
}

// ---------------------------------------------------------------- shared canvas textures
function makeGlyphTexture(text, { vertical = false, color = '#fff', glow = '#fff', font = '400 168px "Yuji Syuku", "Hiragino Mincho ProN", serif', w = 256, h = 256, pad = 20, blur = 14, weight = 1 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = glow; ctx.shadowBlur = blur;
  ctx.fillStyle = color;
  if (vertical) {
    const chars = [...text]; const size = Math.min(w * 0.76, (h - pad * 2) / chars.length);
    ctx.font = font.replace(/\d+px/, `${Math.floor(size)}px`);
    const step = (h - pad * 2) / chars.length;
    chars.forEach((ch, i) => { const y = pad + step * (i + 0.5); ctx.fillText(ch, w / 2, y); ctx.fillText(ch, w / 2, y); });
  } else {
    let size = Math.min(h * 0.72, (w - pad * 2) / Math.max(1, [...text].length) * 1.02);
    ctx.font = `400 ${Math.floor(size)}px "Yuji Syuku", "Hiragino Mincho ProN", serif`;
    ctx.fillText(text, w / 2, h / 2 + 2); ctx.fillText(text, w / 2, h / 2 + 2);
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}

function makeRadialTexture(inner = 'rgba(0,0,0,0.85)', outer = 'rgba(0,0,0,0)', size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size; const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner); g.addColorStop(0.5, 'rgba(0,0,0,0.35)'); g.addColorStop(1, outer);
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

const RADIAL_TEX = { tex: null };
function radialTex() { if (!RADIAL_TEX.tex) RADIAL_TEX.tex = makeRadialTexture(); return RADIAL_TEX.tex; }

// ---------------------------------------------------------------- sky dome
function makeSky() {
  const geo = new THREE.SphereGeometry(190, 48, 28);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    uniforms: { uTime: { value: 0 }, uWorld: { value: 1 }, uFlash: { value: 0 }, uEnergy: { value: 1 }, uDomain: { value: 0 } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_Position.z = gl_Position.w; }`,
    fragmentShader: `precision highp float; varying vec3 vDir; uniform float uTime, uWorld, uFlash, uEnergy, uDomain;
      ${NOISE_GLSL}
      void main(){
        vec3 d = normalize(vDir); float t = uTime;
        vec3 stageDir = normalize(vec3(0.0, 0.14, -1.0));
        float sAng = acos(clamp(dot(d, stageDir), -1.0, 1.0));
        vec3 stageCol; vec3 skyCol = vec3(0.0);
        if (uDomain < 0.5) {
          stageCol = vec3(0.008, 0.002, 0.004) + vec3(0.20, 0.02, 0.025) * exp(-sAng * 3.6) + vec3(0.02, 0.003, 0.005) * fbm(d.xy * 5.0 + vec2(t * 0.04, 0.0));
          vec3 moonDir = normalize(vec3(-0.28, 0.34, -0.90));
          float ang = acos(clamp(dot(d, moonDir), -1.0, 1.0));
          float h = clamp(d.y, -0.2, 1.0);
          vec3 base = mix(vec3(0.105, 0.007, 0.011), vec3(0.004, 0.001, 0.003), smoothstep(-0.06, 0.42, h));
          vec2 cuv = d.xz / (abs(d.y) + 0.34) * 1.25 + vec2(t * 0.012, t * 0.005);
          float warp = fbm(cuv * 0.72 + vec2(t * 0.018, 4.0));
          float cl = fbm(cuv * 1.65 + warp * 1.25);
          float cloudMask = smoothstep(0.38, 0.76, cl);
          vec3 cloudCol = mix(vec3(0.022, 0.004, 0.007), vec3(0.32, 0.034, 0.024), smoothstep(0.36, 0.9, cl) * (0.3 + 0.6 * exp(-ang * 2.2)));
          base = mix(base, cloudCol, cloudMask * 0.78);
          float disc = 1.0 - smoothstep(0.232, 0.244, ang);
          float maria = fbm((d - moonDir).xy * 28.0 + 4.0);
          vec3 moonCol = mix(vec3(1.15, 0.16, 0.065), vec3(0.42, 0.025, 0.018), smoothstep(0.34, 0.68, maria));
          base = mix(base, moonCol, disc * 0.96);
          float halo = exp(-ang * 4.4) * 0.5 + exp(-ang * 11.0) * 0.7;
          base += vec3(0.6, 0.045, 0.025) * halo * 0.5;
          float veil = smoothstep(0.58, 0.84, fbm(cuv * 2.3 + 8.0 + warp));
          base = mix(base, vec3(0.04, 0.006, 0.01), veil * (0.22 + 0.5 * disc));
          vec2 sg = vec2(atan(d.z, d.x), asin(clamp(d.y, -1.0, 1.0))) * 80.0;
          vec2 sc = floor(sg); vec2 sf = fract(sg) - 0.5; float sh = hash21(sc);
          float star = step(0.9, sh) * smoothstep(0.16, 0.0, length(sf)) * (0.55 + 0.45 * sin(t * 2.2 + sh * 80.0));
          base += vec3(1.0, 0.42, 0.24) * star * 1.4 * smoothstep(0.02, 0.35, d.y) * (1.0 - cloudMask * 0.7);
          base += vec3(0.55, 0.07, 0.045) * uFlash * (0.3 + 0.7 * cloudMask);
          base += vec3(0.5, 0.05, 0.03) * clamp(uEnergy - 0.8, 0.0, 1.0) * 0.18 * exp(-ang * 2.2);
          skyCol = base;
        } else if (uDomain < 1.5) {
          stageCol = vec3(0.006, 0.008, 0.038) + vec3(0.04, 0.10, 0.28) * exp(-sAng * 3.2) + vec3(0.035, 0.02, 0.12) * exp(-sAng * 6.0) * (0.5 + 0.5 * sin(d.x * 14.0 + t * 0.4));
          vec3 center = normalize(vec3(-0.04, 0.20, -0.98));
          float ang = acos(clamp(dot(d, center), -1.0, 1.0));
          vec2 p = vec2(atan(d.x, -d.z), asin(clamp(d.y, -1.0, 1.0)));
          float neb = fbm(p * vec2(2.2, 3.0) + vec2(t * 0.014, 0.0) + fbm(p * 1.5 + 4.0) * 1.35);
          vec3 col = vec3(0.004, 0.007, 0.03);
          col += mix(vec3(0.075, 0.02, 0.22), vec3(0.012, 0.09, 0.24), smoothstep(0.35, 0.7, neb)) * smoothstep(0.32, 0.88, neb) * 1.08;
          float swirl = fbm(p * 4.2 + vec2(0.0, t * 0.03) + p.y * 1.5);
          col += vec3(0.1, 0.26, 0.8) * exp(-abs(ang - 0.235) * 11.0) * (0.25 + 0.85 * smoothstep(0.3, 0.75, swirl));
          col += vec3(0.35, 0.18, 0.8) * exp(-abs(ang - 0.34) * 13.0) * (0.22 + 0.6 * smoothstep(0.45, 0.8, swirl));
          float disc = 1.0 - smoothstep(0.182, 0.197, ang);
          col = mix(col, vec3(0.001, 0.002, 0.007), disc);
          col += vec3(0.66, 0.86, 1.0) * exp(-abs(ang - 0.205) * 95.0) * 1.9;
          col += vec3(0.22, 0.4, 0.9) * exp(-ang * 6.0) * 0.26;
          vec2 sph = vec2(atan(d.z, d.x), asin(clamp(d.y, -1.0, 1.0))) * 90.0;
          vec2 cell = floor(sph); vec2 f = fract(sph) - 0.5; float sh = hash21(cell);
          float star = step(0.9, sh) * smoothstep(0.15, 0.0, length(f + (vec2(hash21(cell + 3.1), hash21(cell + 7.7)) - 0.5) * 0.55)) * (0.55 + 0.45 * sin(t * 2.3 + sh * 80.0));
          col += mix(vec3(0.7, 0.85, 1.0), vec3(1.0, 0.75, 0.95), hash21(cell + 1.7)) * star * 2.2 * smoothstep(0.21, 0.4, ang);
          col += vec3(0.45, 0.6, 1.0) * uFlash * 0.75;
          skyCol = col;
        } else {
          stageCol = vec3(0.004, 0.011, 0.016) + vec3(0.02, 0.15, 0.18) * exp(-sAng * 3.2) + vec3(0.055, 0.03, 0.16) * exp(-sAng * 5.0) * (0.5 + 0.5 * sin(d.y * 16.0 + t * 0.3));
          vec3 moonDir = normalize(vec3(0.06, 0.37, -0.88));
          float ang = acos(clamp(dot(d, moonDir), -1.0, 1.0));
          float h = clamp(d.y, -0.2, 1.0);
          vec3 base = mix(vec3(0.012, 0.055, 0.072), vec3(0.003, 0.008, 0.018), smoothstep(-0.06, 0.45, h));
          vec2 cuv = d.xz / (abs(d.y) + 0.32) * 1.5 + vec2(t * 0.010, t * 0.004);
          float warp = fbm(cuv * 0.7 + 2.0 + vec2(t * 0.012, 0.0));
          float cl = fbm(cuv * 1.8 + warp * 1.35);
          float cloudMask = smoothstep(0.36, 0.76, cl);
          vec3 cloudCol = mix(vec3(0.008, 0.022, 0.036), vec3(0.05, 0.13, 0.16), smoothstep(0.36, 0.9, cl) * (0.3 + 0.65 * exp(-ang * 2.4)));
          base = mix(base, cloudCol, cloudMask * 0.82);
          float disc = 1.0 - smoothstep(0.148, 0.158, ang);
          float maria = fbm((d - moonDir).xy * 30.0 + 9.0);
          vec3 moonCol = mix(vec3(0.95, 1.35, 1.55), vec3(0.3, 0.46, 0.58), smoothstep(0.36, 0.7, maria));
          base = mix(base, moonCol, disc * 0.94);
          base += vec3(0.14, 0.4, 0.48) * (exp(-ang * 4.8) * 0.42 + exp(-ang * 14.0) * 0.55);
          float veil = smoothstep(0.55, 0.82, fbm(cuv * 2.2 + 6.0 + warp));
          base = mix(base, vec3(0.008, 0.02, 0.03), veil * (0.28 + 0.45 * disc));
          base += vec3(0.28, 0.72, 0.82) * uFlash * (0.25 + 0.8 * cloudMask);
          skyCol = base;
        }
        vec3 col = mix(stageCol, skyCol, smoothstep(0.0, 1.0, uWorld));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.renderOrder = -100;
  return mesh;
}

// ---------------------------------------------------------------- water / shadow sea
function makeSea(domain) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uEnergy: { value: 1 }, uWaveR: { value: 0 }, uWaveA: { value: 0 }, uFlash: { value: 0 }, uDomain: { value: domain },
      uFogColor: { value: new THREE.Color(domain === 0 ? '#120305' : '#030b11') },
    },
    vertexShader: `varying vec3 vWorld; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `precision highp float; varying vec3 vWorld;
      uniform float uTime, uEnergy, uWaveR, uWaveA, uFlash, uDomain; uniform vec3 uFogColor;
      ${NOISE_GLSL}
      void main(){
        vec3 p = vWorld; float t = uTime; vec2 w = p.xz;
        float n1 = fbm(w * 0.16 + vec2(t * 0.045, t * 0.028));
        float n2 = fbm(w * 0.46 - vec2(t * 0.07, -t * 0.035));
        float waveA = sin(w.x * 0.55 + w.y * 0.21 + t * 0.7) * 0.12;
        float waveB = cos(w.y * 0.62 - w.x * 0.18 - t * 0.9) * 0.12;
        vec3 N = normalize(vec3((n1 - 0.5) * 1.25 + (n2 - 0.5) * 0.55 + waveA, 1.0, (n1 - 0.5) * 0.85 + (n2 - 0.5) * 0.65 + waveB));
        vec3 V = normalize(cameraPosition - p);
        float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.2);
        vec3 R = reflect(-V, N);
        float dist = length(p - cameraPosition);
        vec3 col;
        if (uDomain < 0.5) {
          vec3 deep = vec3(0.007, 0.002, 0.003);
          vec3 horizon = vec3(0.21, 0.018, 0.015);
          col = deep + horizon * fres * 0.8;
          float pool = exp(-length(w - vec2(0.0, -6.0)) * 0.075);
          col += vec3(0.72, 0.085, 0.028) * pool * (0.11 + 0.22 * n2);
          vec3 L = normalize(vec3(-0.28, 0.42, -0.86));
          float spec = pow(max(dot(R, L), 0.0), 22.0);
          col += vec3(0.95, 0.22, 0.09) * spec * 0.95;
          float vein = smoothstep(0.58, 0.82, fbm(w * 0.3 + vec2(t * 0.025, -t * 0.02)));
          col += vec3(0.36, 0.024, 0.016) * vein * (0.1 + fres * 0.55);
          // blood moon reflection streak
          float streak = exp(-abs(w.x + 3.5 - sin(t * 0.3) * 1.2) * 0.25) * smoothstep(-2.0, -18.0, w.y) * (0.25 + 0.45 * n2);
          col += vec3(0.8, 0.12, 0.05) * streak * 0.24;
          // ritual circle around the shrine
          vec2 c = w - vec2(0.0, -8.8);
          float rr = length(c); float ang = atan(c.y, c.x);
          float ringA = smoothstep(0.26, 0.0, abs(rr - 14.6)) + 0.55 * smoothstep(0.12, 0.0, abs(rr - 13.7));
          float ticks = step(0.55, fract(ang * 14.0 + t * 0.018)) * smoothstep(0.32, 0.0, abs(rr - 15.35)) * smoothstep(0.48, 0.0, abs(rr - 15.35));
          col += vec3(0.85, 0.12, 0.045) * (ringA * 0.34 + ticks * 0.36) * uEnergy * smoothstep(8.0, 1.5, dist);
          // expanding opening wave
          float wr = length((w - vec2(0.0, -4.0)) * vec2(1.0, 0.72));
          float wring = exp(-abs(wr - uWaveR) * 0.42) * uWaveA;
          col += vec3(0.95, 0.2, 0.085) * wring * 1.05;
        } else {
          vec3 deep = vec3(0.003, 0.009, 0.014);
          vec3 horizon = vec3(0.018, 0.082, 0.105);
          col = deep + horizon * fres * 0.8;
          float pool = exp(-length(w - vec2(0.0, -5.0)) * 0.065);
          col += vec3(0.08, 0.13, 0.46) * pool * (0.13 + 0.28 * n2);
          vec3 L = normalize(vec3(-0.34, 0.42, -0.84));
          float spec = pow(max(dot(R, L), 0.0), 26.0);
          col += vec3(0.26, 0.5, 0.64) * spec * 0.85;
          float ripples = sin(length(w - vec2(0.0, -6.0)) * 1.1 - t * 0.9 + n1 * 3.0);
          col += vec3(0.03, 0.12, 0.16) * smoothstep(0.55, 0.95, ripples) * (0.12 + 0.42 * fres) * smoothstep(34.0, 6.0, dist);
          float vein = smoothstep(0.56, 0.82, fbm(w * 0.33 + vec2(t * 0.03, -t * 0.018)));
          col += vec3(0.12, 0.075, 0.4) * vein * (0.12 + fres * 0.5);
          // moon reflection streak
          float streak = exp(-abs(w.x - 1.0 - sin(t * 0.22) * 1.6) * 0.3) * smoothstep(-3.0, -26.0, w.y) * (0.25 + 0.45 * n2);
          col += vec3(0.24, 0.5, 0.6) * streak * 0.28;
          float wr = length((w - vec2(0.0, -4.0)) * vec2(1.0, 0.72));
          float wring = exp(-abs(wr - uWaveR) * 0.42) * uWaveA;
          col += vec3(0.26, 0.72, 0.82) * wring * 1.0;
        }
        col = mix(col, uFogColor, smoothstep(22.0, 88.0, dist) * 0.93);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(340, 340, 1, 1), mat);
  mesh.rotation.x = -PI / 2; mesh.position.set(0, 0, -22);
  return mesh;
}

// ---------------------------------------------------------------- particle helpers
function makeMotes({ count = 260, box = [30, 15, 22], center = [0, 0, -3], colorA = [1.0, 0.28, 0.1], colorB = [1.0, 0.72, 0.35], size = 1.0, rise = 1.8, swirl = 0.5, seed = 1, opacity = 0.9, blend = 'add' }) {
  const R = rng(seed); const pos = new Float32Array(count * 3), aSeed = new Float32Array(count), aSize = new Float32Array(count), aSpeed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (R() - 0.5) * box[0] + center[0];
    pos[i * 3 + 1] = R() * box[1] + center[1];
    pos[i * 3 + 2] = (R() - 0.5) * box[2] + center[2];
    aSeed[i] = R(); aSize[i] = 0.5 + R() * 1.4; aSpeed[i] = 0.45 + R() * 0.95;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
  geo.setAttribute('aSpeed', new THREE.BufferAttribute(aSpeed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: blend === 'add' ? THREE.AdditiveBlending : THREE.NormalBlending, fog: false,
    uniforms: {
      uTime: { value: 0 }, uColorA: { value: new THREE.Color(...colorA) }, uColorB: { value: new THREE.Color(...colorB) },
      uSize: { value: size }, uPx: { value: 1 }, uHeight: { value: box[1] }, uBaseY: { value: center[1] }, uRise: { value: rise },
      uSwirl: { value: swirl }, uOpacity: { value: opacity }, uCenterX: { value: center[0] }, uCenterZ: { value: center[2] },
    },
    vertexShader: `attribute float aSeed, aSize, aSpeed; uniform float uTime, uSize, uPx, uHeight, uBaseY, uRise, uSwirl, uCenterX, uCenterZ; varying float vSeed; varying float vFade;
      void main(){
        vSeed = aSeed;
        vec3 p = position;
        float span = uHeight + 4.0;
        float yy = mod(p.y - uBaseY + uTime * uRise * aSpeed + 100.0, span) + uBaseY - 2.0;
        float life = clamp((yy - (uBaseY - 2.0)) / 2.5, 0.0, 1.0) * clamp(((uBaseY + uHeight + 2.0) - yy) / 2.5, 0.0, 1.0);
        p.y = yy;
        p.x += sin(uTime * (0.35 + aSpeed * 0.4) + aSeed * 21.0) * uSwirl * (0.35 + aSeed);
        p.z += cos(uTime * (0.3 + aSpeed * 0.3) + aSeed * 17.0) * uSwirl * 0.6;
        vFade = life * (0.55 + 0.45 * sin(uTime * 2.2 + aSeed * 40.0));
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * uSize * uPx * (230.0 / max(1.0, -mv.z)), 1.0, 44.0);
      }`,
    fragmentShader: `precision highp float; uniform vec3 uColorA, uColorB; uniform float uOpacity; varying float vSeed; varying float vFade;
      void main(){
        vec2 c = gl_PointCoord - 0.5; float d = length(c) * 2.0;
        if (d > 1.0) discard;
        float core = exp(-d * d * 7.0); float halo = smoothstep(1.0, 0.0, d) * 0.35;
        vec3 col = mix(uColorA, uColorB, vSeed);
        gl_FragColor = vec4(col * (core * 1.9 + halo), (core + halo) * uOpacity * clamp(vFade, 0.0, 1.0));
      }`,
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; return pts;
}

// star dome with twinkle (Void)
function makeStars(count = 1500) {
  const R = rng(0x57a45); const pos = new Float32Array(count * 3), aSeed = new Float32Array(count), aSize = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const u = R() * 2 - 1, a = R() * TAU, r = 38 + R() * 85, s = Math.sqrt(1 - u * u);
    pos[i * 3] = Math.cos(a) * s * r; pos[i * 3 + 1] = u * r * 0.75 + 6; pos[i * 3 + 2] = Math.sin(a) * s * r - 12;
    aSeed[i] = R(); aSize[i] = 0.4 + R() * R() * 2.2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uTime: { value: 0 }, uPx: { value: 1 }, uOpacity: { value: 1 } },
    vertexShader: `attribute float aSeed, aSize; uniform float uTime, uPx; varying float vTw; varying float vSeed;
      void main(){ vSeed = aSeed; vTw = 0.55 + 0.45 * sin(uTime * (0.8 + aSeed * 2.5) + aSeed * 60.0); vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(aSize * uPx * (110.0 / max(1.0, -mv.z)), 1.0, 14.0); }`,
    fragmentShader: `precision highp float; uniform float uOpacity; varying float vTw; varying float vSeed;
      void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c) * 2.0; if (d > 1.0) discard; float g = exp(-d * d * 8.0) + smoothstep(1.0, 0.0, d) * 0.2; vec3 col = mix(vec3(0.55, 0.78, 1.0), vec3(1.0, 0.86, 1.0), fract(vSeed * 7.0)); gl_FragColor = vec4(col * 1.7, g * vTw * uOpacity); }`,
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; return pts;
}

// orbital arcs for Void environment
function makeOrbitArcs() {
  const group = new THREE.Group();
  const arcs = [];
  const defs = [
    { r: 10.5, color: 0x4f8bff, tube: 0.035, rot: [1.12, 0.2, 0.1], op: 0.55 }, { r: 13.0, color: 0x8a6bff, tube: 0.03, rot: [1.3, -0.35, 0.3], op: 0.42 },
    { r: 16.0, color: 0x6fe6ff, tube: 0.025, rot: [0.9, 0.55, -0.25], op: 0.3 }, { r: 7.6, color: 0xb0d8ff, tube: 0.028, rot: [1.55, 0.0, 0.4], op: 0.45 },
  ];
  defs.forEach((d, i) => {
    const g = new THREE.TorusGeometry(d.r, d.tube, 6, 120, Math.PI * 1.15);
    const m = new THREE.MeshBasicMaterial({ color: d.color, transparent: true, opacity: d.op, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(0, 4.6, -8);
    mesh.rotation.set(...d.rot);
    group.add(mesh);
    const beads = new THREE.Group();
    for (let k = 0; k < 4; k++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.09 + i * 0.02, 8, 6), new THREE.MeshBasicMaterial({ color: d.color }));
      const a = k * 1.3 + i; b.position.set(Math.cos(a) * (d.r + 0.2), Math.sin(a) * (d.r + 0.2) * 0.6, Math.sin(a) * (d.r + 0.2) * 0.7);
      beads.add(b);
    }
    beads.rotation.set(...d.rot);
    group.add(beads);
    arcs.push({ mesh, beads, baseOpacity: d.op, speed: 0.05 + i * 0.018, dir: i % 2 ? -1 : 1 });
  });
  return { group, arcs };
}

// floating glyph cards (text panels / sprites)
function makeGlyphCards(domain, glyphData) {
  const group = new THREE.Group(); const cards = [];
  const texCache = {};
  for (const d of glyphData) {
    const key = `${d.text}|${d.vertical ? 1 : 0}|${d.color}`;
    if (!texCache[key]) texCache[key] = makeGlyphTexture(d.text, { vertical: d.vertical, color: d.color, glow: d.glow || d.color, w: d.texW || 256, h: d.texH || 384 });
    const mat = new THREE.SpriteMaterial({ map: texCache[key], color: 0xffffff, transparent: true, opacity: d.opacity ?? 0.5, depthWrite: false, blending: d.normal ? THREE.NormalBlending : THREE.AdditiveBlending, toneMapped: false });
    const sp = new THREE.Sprite(mat);
    sp.position.set(...d.pos); sp.scale.set(d.scale[0], d.scale[1], 1);
    if (d.rot) sp.material.rotation = d.rot;
    sp.userData = { basePos: sp.position.clone(), phase: d.phase ?? Math.random() * TAU, drift: d.drift ?? 0.3, speed: d.speed ?? 0.4, rotSpeed: d.rotSpeed ?? 0.05, baseRot: d.rot || 0 };
    group.add(sp); cards.push(sp);
  }
  return { group, cards };
}

// ---------------------------------------------------------------- ground / cast halos
function makeHalo(domain) {
  const group = new THREE.Group();
  const colA = domain === 0 ? new THREE.Color(1.0, 0.22, 0.08) : domain === 1 ? new THREE.Color(0.42, 0.82, 1.0) : new THREE.Color(0.32, 0.9, 0.94);
  const colB = domain === 0 ? new THREE.Color(0.55, 0.03, 0.02) : domain === 1 ? new THREE.Color(0.55, 0.36, 1.0) : new THREE.Color(0.52, 0.36, 1.0);
  // dark eclipse disc to swallow the background behind the caster
  const discMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: { uTime: { value: 0 }, uColA: { value: colA }, uColB: { value: colB }, uGlow: { value: 0.5 }, uDomain: { value: domain } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `precision highp float; varying vec2 vUv; uniform float uTime, uGlow; uniform vec3 uColA, uColB; uniform int uDomain;
      ${NOISE_GLSL}
      void main(){
        vec2 p = vUv - 0.5; float r = length(p) * 2.0; float a = atan(p.y, p.x);
        vec3 col = vec3(0.0); float alpha = 0.0;
        float disc = 1.0 - smoothstep(0.50, 0.53, r);
        col += vec3(0.004, 0.003, 0.006) * disc; alpha = max(alpha, disc * 0.86);
        float rim = exp(-abs(r - 0.57) * 42.0);
        float rim2 = exp(-abs(r - 0.64) * 20.0) * 0.5;
        float arcs = smoothstep(0.35, 0.9, fbm(vec2(a * 2.3 + uTime * 0.12, r * 6.0 - uTime * 0.25)));
        col += mix(uColA, uColB, 0.5 + 0.5 * sin(a * 2.0 + r * 9.0 - uTime * 0.5)) * rim * 2.6 * (0.6 + uGlow);
        col += mix(uColB, uColA, 0.5 + 0.5 * sin(a * 3.0 - uTime * 0.3)) * rim2 * arcs * 1.8;
        alpha = max(alpha, clamp(rim + rim2 * arcs * 0.8, 0.0, 1.0));
        // rotating tick marks
        float ticks = step(0.82, fract(a * 22.0 / 6.2831853 + uTime * 0.02)) * smoothstep(0.02, 0.0, abs(r - 0.72)) * 0.6;
        col += uColA * ticks * 2.0; alpha = max(alpha, ticks);
        alpha *= smoothstep(1.0, 0.82, r);
        gl_FragColor = vec4(col, alpha);
      }`,
  });
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), discMat);
  disc.position.set(0, 1.62, -1.25);
  group.add(disc);
  // orbiting energy rings around the caster
  const rings = [];
  const ringDefs = [
    { r: 0.84, tube: 0.007, col: colA, rot: [1.12, 0.25, 0.3], speed: 0.7 }, { r: 1.04, tube: 0.0055, col: colB, rot: [0.45, 1.15, -0.3], speed: -0.5 },
    { r: 1.22, tube: 0.0045, col: colA, rot: [1.55, 0.1, 0.9], speed: 0.38 },
  ];
  ringDefs.forEach((d, i) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(d.r, d.tube, 6, 80, Math.PI * 1.05), new THREE.MeshBasicMaterial({ color: d.col, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    m.position.set(0, 1.25 + i * 0.14, 0.08); m.rotation.set(...d.rot); m.userData = d; group.add(m); rings.push(m);
  });
  return { group, discMat, rings };
}

function makeAimReticle() {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
    uniforms: { uColor: { value: new THREE.Color(1, 0.4, 0.2) }, uTime: { value: 0 }, uActive: { value: 0 }, uPulse: { value: 0 }, uDomain: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `precision highp float; varying vec2 vUv; uniform vec3 uColor; uniform float uTime, uActive, uPulse, uDomain;
      void main(){
        vec2 p = vUv - 0.5; p.x *= 1.15; float r = length(p) * 2.0; float a = atan(p.y, p.x);
        float ring = smoothstep(0.035, 0.0, abs(r - 0.62 - uPulse * 0.12));
        float outer = smoothstep(0.02, 0.0, abs(r - 0.84)) * step(0.45, fract(a * (uDomain > 0.5 && uDomain < 1.5 ? 8.0 : 4.0) / 6.2831853 + uTime * 0.08));
        float cross = (smoothstep(0.03, 0.0, abs(p.x)) * smoothstep(0.14, 0.04, abs(p.y)) + smoothstep(0.03, 0.0, abs(p.y)) * smoothstep(0.14, 0.04, abs(p.x))) * smoothstep(0.28, 0.14, r);
        float dotc = 1.0 - smoothstep(0.03, 0.06, r);
        float alpha = (ring * 0.9 + outer * 0.85 + cross * 0.6 + dotc) * uActive;
        gl_FragColor = vec4(uColor * (1.0 + ring * 1.6 + uPulse * 1.2), alpha);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), mat);
  mesh.renderOrder = 30; mesh.visible = false;
  return mesh;
}

// ---------------------------------------------------------------- slash ribbons (instanced)
const MAX_SLASHES = 22;
function makeSlashSystem(domain) {
  const geo = new THREE.PlaneGeometry(1, 1, 1, 1);
  const aux = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SLASHES * 2), 2);
  aux.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aAux', aux);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
    uniforms: { uDomain: { value: domain }, uEnergy: { value: 1 } },
    vertexShader: `attribute vec2 aAux; varying vec2 vUv; varying float vP; varying float vVariant;
      void main(){ vUv = uv; vP = aAux.x; vVariant = aAux.y; vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `precision highp float; varying vec2 vUv; varying float vP; varying float vVariant; uniform float uDomain, uEnergy;
      void main(){
        float x = vUv.x * 2.0 - 1.0; float y = vUv.y * 2.0 - 1.0; float p = clamp(vP, 0.0, 1.0);
        float bend = 0.16 + 0.035 * vVariant;
        float env = pow(max(0.0, 1.0 - x * x), 0.6);
        float curve = bend * (1.0 - x * x) - 0.04 + 0.035 * (vVariant - 2.5);
        float fade = 1.0 - smoothstep(0.52, 1.0, p);
        float lead = mix(0.0, 1.25, smoothstep(0.0, 0.52, p));
        float trail = lead - 0.62;
        float xl = vUv.x;
        float reveal = smoothstep(trail, trail + 0.16, xl) * (1.0 - smoothstep(lead - 0.03, lead + 0.015, xl));
        vec3 col; float alpha;
        if (uDomain < 0.5) {
          float d = abs(y - curve) / (0.15 * env + 0.035);
          float core = smoothstep(0.8, 0.0, d) * 1.6;
          float glow = exp(-d * 1.35) * 0.75;
          float edge = exp(-abs(y - curve - 0.1) * 10.0) * 0.35;
          col = mix(vec3(1.0, 0.13, 0.05), vec3(1.0, 0.95, 0.86), core * 0.82);
          col += vec3(0.45, 0.02, 0.015) * glow;
          alpha = (core + glow * 0.85 + edge) * reveal * fade;
        } else if (uDomain < 1.5) {
          float d = abs(y - curve * 1.25) / (0.11 * env + 0.035);
          float core = smoothstep(0.62, 0.0, d) * 1.9;
          float glow = exp(-d * 1.15) * 0.8;
          float echo = exp(-abs(y - curve * 1.25 + 0.14) * 16.0) * 0.5 * smoothstep(0.25, 0.7, env);
          // tiny data dashes along the trail
          float dash = step(0.55, fract(vUv.x * 16.0 + vVariant * 0.37)) * smoothstep(0.32, 0.0, abs(y - curve * 1.25 + 0.3)) * 0.4;
          col = mix(vec3(0.38, 0.28, 1.0), vec3(0.78, 0.97, 1.0), clamp(core * 0.7 + 0.2, 0.0, 1.0));
          col += vec3(0.22, 0.5, 1.0) * (glow + echo * 0.7);
          alpha = (core + glow * 0.8 + echo + dash) * reveal * fade;
        } else {
          float d1 = abs(y - (curve * 1.15 + 0.33 * env)) / (0.085 * env + 0.028);
          float d2 = abs(y - (curve * 1.15)) / (0.085 * env + 0.028);
          float d3 = abs(y - (curve * 1.15 - 0.33 * env)) / (0.085 * env + 0.028);
          float c1 = smoothstep(0.75, 0.0, d1), c2 = smoothstep(0.75, 0.0, d2), c3 = smoothstep(0.75, 0.0, d3);
          float g1 = exp(-d1 * 1.5), g2 = exp(-d2 * 1.5), g3 = exp(-d3 * 1.5);
          float core = max(c1, max(c2, c3));
          float glow = (g1 + g2 + g3) / 3.0;
          col = mix(vec3(0.32, 0.16, 0.85), vec3(0.72, 1.0, 1.0), clamp(core * 0.8 + 0.12, 0.0, 1.0));
          col += vec3(0.13, 0.55, 0.85) * glow * 0.7;
          alpha = (core * 1.35 + glow * 0.8) * reveal * fade;
        }
        gl_FragColor = vec4(col * (1.0 + 0.15 * uEnergy), clamp(alpha, 0.0, 2.0) * 0.92);
      }`,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, MAX_SLASHES);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false; mesh.renderOrder = 8; mesh.count = 0;
  mesh.userData.aux = aux;
  return mesh;
}

// ---------------------------------------------------------------- pulse rings / impact bursts
function makeGroundRingPool(domain) {
  const colors = domain === 0 ? ['#ff5a2a', '#ffb15a'] : domain === 1 ? ['#6fe6ff', '#8a6bff'] : ['#51e0dc', '#7a5cff'];
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, toneMapped: false,
    uniforms: { uColorA: { value: new THREE.Color(colors[0]) }, uColorB: { value: new THREE.Color(colors[1]) }, uAlpha: { value: 0 }, uMode: { value: 0 }, uDomain: { value: domain } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `precision highp float; varying vec2 vUv; uniform vec3 uColorA, uColorB; uniform float uAlpha, uMode, uDomain;
      void main(){
        vec2 p = vUv - 0.5; p.x *= 1.0; float r = length(p) * 2.0; float a = atan(p.y, p.x);
        float ring = smoothstep(0.055, 0.0, abs(r - 0.86));
        float inner = smoothstep(0.03, 0.0, abs(r - 0.74)) * 0.55;
        float outer = smoothstep(0.03, 0.0, abs(r - 0.95)) * 0.4;
        float ticks = step(0.72, fract(a * 24.0 / 6.2831853)) * smoothstep(0.05, 0.0, abs(r - 0.90));
        float runes = step(0.86, fract(a * 12.0 / 6.2831853)) * smoothstep(0.08, 0.0, abs(r - 0.63));
        vec3 col = mix(uColorA, uColorB, 0.5 + 0.5 * sin(a * 3.0 + r * 8.0));
        float alpha = (ring + inner + outer + ticks * 0.7 + runes * 0.8 * uMode) * uAlpha;
        alpha *= smoothstep(1.0, 0.9, r);
        gl_FragColor = vec4(col * (1.5 + ring * 1.8), clamp(alpha, 0.0, 1.5));
      }`,
  });
  const pool = [];
  for (let i = 0; i < 10; i++) {
    const m = mat.clone(); m.uniforms.uColorA.value = new THREE.Color(colors[0]); m.uniforms.uColorB.value = new THREE.Color(colors[1]);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
    mesh.rotation.x = -PI / 2; mesh.visible = false; mesh.renderOrder = 4; mesh.userData.pool = true;
    pool.push(mesh);
  }
  return pool;
}

function makeHitPool(domain) {
  const colors = domain === 0 ? ['#ffd0a2', '#ff3b22'] : domain === 1 ? ['#a9efff', '#7f6dff'] : ['#a9fbf5', '#6f5cff'];
  const baseFrag = `precision highp float; varying vec2 vUv; uniform float uAlpha, uDomain, uBig, uShape; uniform vec3 uColorA, uColorB;
    ${NOISE_GLSL}
    void main(){
      vec2 p = vUv - 0.5; float r = length(p) * 2.0; float a = atan(p.y, p.x);
      float ring = smoothstep(0.07, 0.0, abs(r - 0.72));
      float ring2 = smoothstep(0.035, 0.0, abs(r - 0.48)) * 0.6;
      float rays = 0.0;
      if (uDomain < 0.5) {
        // slash sparks: four diagonal cuts + hot core burst
        float cuts = smoothstep(0.06, 0.0, abs(p.x - p.y)) + smoothstep(0.06, 0.0, abs(p.x + p.y));
        rays = cuts * smoothstep(0.85, 0.15, r) * 0.9;
        float core = exp(-r * 5.5) * 2.0;
        vec3 col = mix(uColorB, uColorA, clamp(ring * 0.8 + core * 0.5, 0.0, 1.0));
        float alpha = ring + ring2 + rays + core * 0.8;
        gl_FragColor = vec4(col * (1.2 + core), clamp(alpha * uAlpha, 0.0, 2.0));
      } else if (uDomain < 1.5) {
        // information fracture: concentric rings, candlestick bars, glitch columns
        float bars = step(0.68, fract(a * 16.0 / 6.2831853 + uShape * 0.1)) * smoothstep(0.04, 0.0, abs(r - 0.6 - 0.12 * hash21(vec2(floor(a * 3.0), uShape)))) * 0.9;
        float glitch = step(0.8, hash21(vec2(floor(p.y * 26.0), floor(uShape * 5.0)))) * smoothstep(0.95, 0.2, abs(p.x)) * smoothstep(0.86, 0.4, r) * 0.55;
        float diamond = smoothstep(0.045, 0.0, abs(abs(p.x) + abs(p.y) - 0.5));
        float core = exp(-r * 6.0) * 2.2;
        vec3 col = mix(uColorB, uColorA, clamp(ring + diamond + core * 0.4, 0.0, 1.0));
        float alpha = ring + ring2 + bars + glitch + diamond + core * 0.9;
        gl_FragColor = vec4(col * (1.25 + core), clamp(alpha * uAlpha, 0.0, 2.0));
      } else {
        // shadow ink burst: ragged splat lobes + claw ticks
        float lobes = 0.55 + 0.22 * sin(a * 7.0 + uShape * 2.0) + 0.1 * fbm(vec2(a * 2.0, 3.0));
        float splat = smoothstep(lobes + 0.07, lobes, r) * smoothstep(lobes - 0.3, lobes, r) * 0.7;
        float claw = (smoothstep(0.05, 0.0, abs(p.x + p.y * 0.4 - 0.24)) + smoothstep(0.05, 0.0, abs(p.x + p.y * 0.4)) + smoothstep(0.05, 0.0, abs(p.x + p.y * 0.4 + 0.24))) * smoothstep(0.86, 0.2, r);
        float core = exp(-r * 5.2) * 1.8;
        vec3 col = mix(uColorB, uColorA, clamp(ring + claw * 0.7 + core * 0.4, 0.0, 1.0));
        float alpha = ring + ring2 * 0.7 + splat + claw * 0.9 + core * 0.8;
        gl_FragColor = vec4(col * (1.15 + core), clamp(alpha * uAlpha, 0.0, 2.0));
      }
    }`;
  const pool = [];
  for (let i = 0; i < 14; i++) {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, toneMapped: false,
      uniforms: { uAlpha: { value: 0 }, uDomain: { value: domain }, uBig: { value: 0 }, uShape: { value: i }, uColorA: { value: new THREE.Color(colors[0]) }, uColorB: { value: new THREE.Color(colors[1]) } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: baseFrag,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    mesh.visible = false; mesh.renderOrder = 9; pool.push(mesh);
  }
  return pool;
}

// ---------------------------------------------------------------- shadow hand (Chakra-like claw from the sea)
const HAND_MAT = new THREE.ShaderMaterial({
  uniforms: { uColorA: { value: new THREE.Color('#05090f') }, uColorB: { value: new THREE.Color('#4fd6e0') }, uColorC: { value: new THREE.Color('#5a44dd') }, uTime: { value: 0 }, uGlow: { value: 0.7 } },
  vertexShader: `varying vec3 vN; varying vec3 vView; varying vec3 vLocal;
    void main(){ vLocal = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vView = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `precision highp float; varying vec3 vN; varying vec3 vView; varying vec3 vLocal; uniform vec3 uColorA, uColorB, uColorC; uniform float uTime, uGlow;
    void main(){
      float f = 1.0 - clamp(dot(normalize(vN), normalize(vView)), 0.0, 1.0);
      float rim = pow(f, 2.7); float rim2 = pow(f, 5.2);
      vec3 col = uColorA + mix(uColorC, uColorB, 0.32 + 0.26 * sin(vLocal.y * 3.0 + uTime * 1.2)) * (rim * 0.8 + rim2 * 0.5) * uGlow;
      float veins = smoothstep(0.78, 0.96, sin(vLocal.x * 26.0 + sin(vLocal.y * 9.0 + uTime) * 2.0) * 0.5 + 0.5) * 0.07 * (0.25 + rim * 1.6);
      col += mix(uColorB, uColorC, 0.25) * veins;
      gl_FragColor = vec4(col, 1.0);
    }`,
});
// keep a single alternating hand material for all hands (per-domain tint via clone not needed: shadow only)
function buildHandGeometry() {
  // local space: wrist at y=0, fingers reaching +Y, palm normal roughly +Z
  const parts = [];
  const palm = new THREE.SphereGeometry(1, 16, 12); palm.scale(0.46, 0.56, 0.2); palm.translate(0, 0.58, 0); parts.push(palm);
  const wrist = new THREE.CylinderGeometry(0.24, 0.36, 0.62, 12, 1); wrist.translate(0, 0.02, 0); parts.push(wrist);
  const fingers = [
    { bx: -0.32, by: 1.02, len: 0.95, r: 0.115, spread: -0.16, curl: 0.35, seg: 3 },
    { bx: -0.11, by: 1.09, len: 1.08, r: 0.125, spread: -0.05, curl: 0.28, seg: 3 },
    { bx: 0.11, by: 1.09, len: 1.06, r: 0.12, spread: 0.06, curl: 0.28, seg: 3 },
    { bx: 0.31, by: 1.02, len: 0.92, r: 0.11, spread: 0.18, curl: 0.34, seg: 3 },
  ];
  for (const f of fingers) {
    let px = f.bx, py = f.by, ang = f.spread, rr = f.r;
    for (let s = 0; s < f.seg; s++) {
      const segLen = f.len / f.seg * (s === 0 ? 1.1 : 0.95);
      const cg = new THREE.CapsuleGeometry(rr, Math.max(0.05, segLen - rr * 2), 4, 8);
      cg.rotateZ(-ang); cg.translate(px + Math.sin(ang) * segLen * 0.5, py + Math.cos(ang) * segLen * 0.5, -s * 0.06 * f.curl - 0.05);
      parts.push(cg);
      px += Math.sin(ang) * segLen; py += Math.cos(ang) * segLen; ang += f.curl * (s === 0 ? 0.6 : 0.9); rr *= 0.84;
    }
  }
  // thumb
  {
    const cg1 = new THREE.CapsuleGeometry(0.15, 0.42, 4, 8); cg1.rotateZ(1.05); cg1.translate(0.56, 0.62, 0.02); parts.push(cg1);
    const cg2 = new THREE.CapsuleGeometry(0.125, 0.38, 4, 8); cg2.rotateZ(0.65); cg2.translate(0.8, 0.9, 0.08); parts.push(cg2);
  }
  return mergeGeometries(parts);
}

function mergeGeometries(parts) {
  // simple non-indexed merge with positions + normals
  let total = 0; const geos = parts.map((g) => { const ng = g.index ? g.toNonIndexed() : g; total += ng.attributes.position.count; return ng; });
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3); let o = 0;
  for (const g of geos) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}

function makeShadowHand(scale = 1) {
  const mesh = new THREE.Mesh(buildHandGeometry(), HAND_MAT);
  mesh.scale.setScalar(scale); mesh.frustumCulled = false;
  return mesh;
}

// ---------------------------------------------------------------- characters
const GRAD_TEX = (() => {
  const data = new Uint8Array([70, 70, 70, 130, 130, 130, 200, 200, 200, 255, 255, 255]);
  // gradientMap is sampled with N·L; 4 or 6 steps in a 1D strip
  const tex = new THREE.DataTexture(new Uint8Array([52, 52, 52, 255, 130, 130, 130, 255, 215, 215, 215, 255]), 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter; tex.magFilter = THREE.NearestFilter; tex.needsUpdate = true;
  return tex;
})();

const OUTLINE_MAT = new THREE.ShaderMaterial({
  side: THREE.BackSide, fog: false, toneMapped: false,
  uniforms: { uThick: { value: 0.0065 }, uColor: { value: new THREE.Color(0.012, 0.006, 0.012) } },
  vertexShader: `uniform float uThick; void main(){ vec3 p = position + normalize(normal) * uThick; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
  fragmentShader: `uniform vec3 uColor; void main(){ gl_FragColor = vec4(uColor, 1.0); }`,
});

function convertCharacter(root) {
  const toonMats = new Map();
  const clonedMeshes = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    const src = o.material; const name = src.name || '';
    if (name.startsWith('Metal')) {
      const m = new THREE.MeshStandardMaterial({ color: src.color.clone(), metalness: 0.85, roughness: 0.28, emissive: new THREE.Color(0.08, 0.07, 0.06), emissiveIntensity: 0.5 });
      o.material = m; return;
    }
    if (name.startsWith('EyeWhite')) { o.material = new THREE.MeshBasicMaterial({ color: src.color.clone(), toneMapped: false }); return; }
    if (name.startsWith('Glint')) { o.material = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }); return; }
    if (name.startsWith('Ink')) { o.material = new THREE.MeshBasicMaterial({ color: src.color.clone() }); return; }
    if (name.startsWith('Iris')) {
      const m = new THREE.MeshBasicMaterial({ color: src.color.clone(), toneMapped: false }); o.material = m;
      m.color.multiplyScalar(name === 'IrisRed' ? 1.5 : 1.08); return;
    }
    if (!toonMats.has(name)) {
      const m = new THREE.MeshToonMaterial({ color: src.color.clone(), gradientMap: GRAD_TEX });
      if (name.startsWith('Blindfold')) { m.color.multiplyScalar(1.5); }
      if (name.startsWith('HairWhite')) { m.emissive = new THREE.Color(0.1, 0.13, 0.17); }
      toonMats.set(name, m);
    }
    o.material = toonMats.get(name);
    clonedMeshes.push(o);
  });
  // inverted-hull ink outline on the main body mesh
  for (const o of clonedMeshes) {
    try {
      const out = new THREE.Mesh(o.geometry, OUTLINE_MAT);
      out.frustumCulled = false; out.renderOrder = -1;
      o.parent.add(out);
    } catch (e) { /* ignore */ }
  }
  return root;
}

function makeDais(accentHex) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x0b0a10, roughness: 0.62, metalness: 0.25, emissive: 0x070305, emissiveIntensity: 0.8 });
  const rock = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.74, 0.36, 9, 2), mat); rock.position.y = -0.18; g.add(rock);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.022, 6, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(accentHex), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  rim.rotation.x = PI / 2; rim.position.y = 0.008; g.add(rim);
  return g;
}

function makeCasterAura(colorA, colorB) {
  const g = new THREE.Group(); const list = [];
  const geos = [new THREE.TetrahedronGeometry(0.055, 0), new THREE.OctahedronGeometry(0.045, 0), new THREE.TetrahedronGeometry(0.036, 0)];
  for (let i = 0; i < 9; i++) {
    const m = new THREE.Mesh(geos[i % 3], new THREE.MeshBasicMaterial({ color: i % 2 ? colorA : colorB, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
    g.add(m); list.push({ m, a: i * 0.7, r: 0.95 + (i % 3) * 0.26, y: 0.7 + (i % 4) * 0.52, sp: 0.5 + (i % 3) * 0.22, ph: i * 1.37 });
  }
  g.userData.list = list; return g;
}
function updateCasterAura(g, t, e) {
  for (const s of g.userData.list) {
    const a = t * s.sp + s.a;
    s.m.position.set(Math.cos(a) * s.r, s.y + Math.sin(t * 1.3 + s.ph) * 0.14, Math.sin(a) * s.r);
    s.m.rotation.set(t * 0.9 + s.ph, t * 1.2, a);
    s.m.material.opacity = 0.45 + 0.35 * Math.sin(t * 2.1 + s.ph) + 0.25 * e;
  }
}

function addCaster(scene, gltfScene, { scale = 1.08, platform = null, dais = null, native = false, nativeKind = '' }) {
  const group = new THREE.Group();
  let model;
  if (native) {
    // Native Sketchfab characters keep their authored materials and textures:
    //  - 'yukio'  : Ryomen Sukuna by Ainef (CC BY 4.0), rigged + posed into the domain seal in Blender
    //               (blender/sukuna_yukio.py) and exported as assets/sukuna_yukio.glb.
    //  - 'shibuya': Sukuna Shibuya by polyknight (CC BY-NC-ND 4.0), shipped unmodified as a fallback.
    model = gltfScene;
    model.traverse((o) => {
      if (o.isMesh) {
        o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) { if (m && m.map) m.map.anisotropy = 4; }
      }
    });
    if (nativeKind === 'yukio') {
      // normalize the 1.75 m Blender export to the same staged height as the Shibuya cast
      const box = new THREE.Box3().setFromObject(model);
      const h = Math.max(0.01, box.max.y - box.min.y);
      const k = 2.12 / h;
      model.scale.setScalar(k);
      model.position.set(0.0, 0.157 - box.min.y * k, -0.085);
      // facial morph targets authored in blender/sukuna_yukio.py: blink / brow_angry / brow_raise / jaw_open
      const faces = [];
      model.traverse((o) => { if (o.isMesh && o.morphTargetDictionary && o.morphTargetInfluences && o.morphTargetDictionary.blink !== undefined) faces.push(o); });
      group.userData.face = { meshes: faces, cur: { blink: 0, brow_angry: 0, brow_raise: 0, jaw_open: 0 } };
    } else {
      model.scale.setScalar(0.6);
      model.position.set(0.0, 0.157, -0.085);
    }
  } else {
    model = convertCharacter(gltfScene);
    model.scale.setScalar(scale);
  }
  group.add(model);
  if (platform) group.add(platform);
  if (dais) group.add(dais);
  const face = group.userData.face || null;
  group.userData = { model, scale, platform, shadow: null, native, nativeKind, face };
  scene.add(group);
  return group;
}

function addBlobShadow(group, width = 2.2, depth = 1.4, y = 0.06) {
  const mat = new THREE.MeshBasicMaterial({ map: radialTex(), transparent: true, opacity: 0.72, depthWrite: false, color: 0x000000 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), mat);
  m.rotation.x = -PI / 2; m.position.y = y; group.add(m); group.userData.shadow = m; return m;
}

// floating platform ring under Gojo (child of his group, local coordinates)
function makeVoidPlatform() {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, toneMapped: false,
    uniforms: { uTime: { value: 0 }, uColorA: { value: new THREE.Color('#78e8ff') }, uColorB: { value: new THREE.Color('#8a6bff') }, uAlpha: { value: 0.85 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `precision highp float; varying vec2 vUv; uniform float uTime, uAlpha; uniform vec3 uColorA, uColorB;
      ${NOISE_GLSL}
      void main(){
        vec2 p = vUv - 0.5; float r = length(p) * 2.0; float a = atan(p.y, p.x);
        float ring1 = smoothstep(0.04, 0.0, abs(r - 0.80)) + smoothstep(0.025, 0.0, abs(r - 0.62)) * 0.8 + smoothstep(0.02, 0.0, abs(r - 0.92)) * 0.6;
        float ticks = step(0.6, fract(a * 28.0 / 6.2831853 + uTime * 0.06)) * smoothstep(0.06, 0.0, abs(r - 0.71));
        float runes = smoothstep(0.5, 0.9, fbm(vec2(a * 2.5 + uTime * 0.1, r * 4.0))) * smoothstep(0.16, 0.0, abs(r - 0.48)) * 0.6;
        float inner = smoothstep(0.06, 0.0, abs(r - 0.3)) * 0.4 + exp(-r * 4.0) * 0.5;
        vec3 col = mix(uColorA, uColorB, 0.5 + 0.5 * sin(a * 3.0 + uTime * 0.5 + r * 5.0));
        float alpha = (ring1 + ticks + runes + inner) * smoothstep(0.98, 0.86, r) * uAlpha;
        gl_FragColor = vec4(col * 1.6, alpha);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 5.4), mat);
  mesh.rotation.x = -PI / 2; mesh.position.y = 0.70; mesh.renderOrder = 3;
  return mesh;
}

export { PostFX, makeSky, makeSea, makeMotes, makeStars, makeOrbitArcs, makeGlyphCards, makeHalo, makeAimReticle, makeSlashSystem, makeGroundRingPool, makeHitPool, makeShadowHand, buildHandGeometry, addCaster, addBlobShadow, makeVoidPlatform, convertCharacter, GRAD_TEX, OUTLINE_MAT, HAND_MAT, DOMAIN_STYLE as STYLE, clamp, lerp, sstep, easeOut, TAU, PI, NOISE_GLSL, MAX_SLASHES };

// ---------------------------------------------------------------- target wisps
const G_ICO_HI = new THREE.IcosahedronGeometry(1, 3);
const G_ICO_MED = new THREE.IcosahedronGeometry(1, 2);
const G_ICO_LO = new THREE.IcosahedronGeometry(1, 1);
const G_SPHERE = new THREE.SphereGeometry(1, 16, 10);
const G_CONE = new THREE.ConeGeometry(1, 1, 7);
const G_BOX = new THREE.BoxGeometry(1, 1, 1);

const TARGET_MATS = {};

function makeCurseTarget() {
  const group = new THREE.Group();
  const bodyMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uHit: { value: 0 }, uSeed: { value: Math.random() * 6.28 }, uDead: { value: 0 } },
    fog: false, toneMapped: false,
    vertexShader: `uniform float uTime, uSeed, uHit; varying vec3 vView; varying vec3 vP; varying vec3 vN;
      void main(){
        vec3 p = position;
        float n = sin(p.x * 3.4 + uTime * 1.5 + uSeed) * 0.5 + sin(p.y * 4.6 - uTime * 1.9 + uSeed * 2.0) * 0.35 + sin(p.z * 3.9 + uTime * 1.2 + p.x * 2.0) * 0.35;
        p += normal * (0.075 * n + 0.11 * uHit * sin(p.y * 9.0 + uTime * 16.0));
        vP = p; vN = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(p, 1.0); vView = normalize(-mv.xyz); gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `precision highp float; varying vec3 vView; varying vec3 vP; varying vec3 vN; uniform float uTime, uHit, uDead;
      void main(){
        float f = 1.0 - clamp(abs(dot(normalize(vN), normalize(vView))), 0.0, 1.0);
        float rim = pow(f, 2.1); float rim2 = pow(f, 4.5);
        vec3 col = vec3(0.016, 0.006, 0.03) + vec3(0.95, 0.16, 0.055) * rim * 1.15 + vec3(0.5, 0.08, 0.85) * rim2 * 0.75;
        float vein = smoothstep(0.74, 0.95, sin(vP.x * 8.0 + vP.y * 6.0 + uTime * 1.3) * 0.5 + 0.5 + sin(vP.z * 7.0 - uTime) * 0.25);
        col += vec3(1.0, 0.25, 0.08) * vein * (0.25 + rim * 1.1);
        col += vec3(1.0, 0.72, 0.45) * uHit * (0.8 + rim * 2.0);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const body = new THREE.Mesh(G_ICO_HI, bodyMat); body.scale.set(1.05, 0.95, 0.9); group.add(body);
  // horns
  const hornMat = Tear('CurseHorn', '#2a1a1c');
  for (const s of [-1, 1]) {
    const h = new THREE.Mesh(G_CONE, hornMat); h.scale.set(0.15, 0.8, 0.15); h.position.set(s * 0.5, 0.8, 0.0); h.rotation.set(-0.2, 0, -s * 0.42); group.add(h);
    const h2 = new THREE.Mesh(G_CONE, hornMat); h2.scale.set(0.09, 0.46, 0.09); h2.position.set(s * 0.28, 0.92, -0.05); h2.rotation.set(0.1, 0, -s * 0.14); group.add(h2);
  }
  // burning eyes
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffb468, toneMapped: false });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x120302, toneMapped: false });
  const eyes = [];
  const eyeDefs = [[-0.36, 0.2, 0.8, 0.16], [0.36, 0.2, 0.8, 0.16], [-0.06, 0.52, 0.83, 0.085], [0.22, 0.54, 0.8, 0.07], [-0.68, -0.02, 0.52, 0.105], [0.66, 0.06, 0.55, 0.095]];
  for (const [x, y, z, r] of eyeDefs) {
    const e = new THREE.Mesh(G_SPHERE, eyeMat); e.position.set(x, y, z); e.scale.set(r, r * 0.82, r * 0.62); group.add(e); eyes.push(e);
    const p = new THREE.Mesh(G_BOX, pupilMat); p.position.set(x, y, z + r * 0.56); p.scale.set(r * 0.22, r * 1.25, r * 0.2); group.add(p);
  }
  // jagged maw
  const mouth = new THREE.Group();
  const mawMat = new THREE.MeshBasicMaterial({ color: 0x150306, toneMapped: false });
  const toothMat = new THREE.MeshBasicMaterial({ color: 0xf1d9b8, toneMapped: false });
  const arc = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.065, 6, 18, Math.PI), mawMat); arc.rotation.z = Math.PI; mouth.add(arc);
  for (let k = 0; k < 6; k++) {
    const a = 0.2 + (k / 5) * 0.72 * Math.PI; const tx = Math.cos(a) * 0.36; const ty = -Math.sin(a) * 0.36 + 0.02;
    const t = new THREE.Mesh(G_CONE, toothMat); t.scale.set(0.06, 0.2, 0.06); t.position.set(tx, ty + 0.03, 0.02); mouth.add(t);
    const b = new THREE.Mesh(G_CONE, toothMat); b.scale.set(0.055, 0.17, 0.055); b.position.set(tx * 0.85, -0.07, 0.02); mouth.add(b);
  }
  mouth.position.set(0, -0.2, 0.84); mouth.rotation.x = -0.08; group.add(mouth);
  return {
    group, body, bodyMat, eyes, mouth, eyeMat,
    update(t, time, idx) {
      const hit = Math.exp(-t.hitT * 9.0);
      bodyMat.uniforms.uTime.value = time + idx * 1.3; bodyMat.uniforms.uHit.value = hit;
      const sc = t.r * 1.3;
      let s = sc; let alpha = 1;
      if (t.state === 1) s = sc * easeOut(t.spawnT) * (1.0 + 0.08 * Math.sin(time * 22));
      else if (t.state === 3) { const d = clamp(t.spawnT, 0, 1); s = sc * (1.0 + 0.5 * Math.sin(d * PI) + d * 0.85); }
      s *= 1.0 - hit * 0.11; group.scale.setScalar(s);
      group.position.set(t.x, t.y, t.z);
      group.rotation.set(Math.sin(time * 0.6 + idx) * 0.08, Math.sin(time * 0.45 + idx * 1.7) * 0.28, Math.sin(time * 0.5 + idx) * 0.06);
      body.rotation.y = Math.sin(time * 0.8 + idx) * 0.25;
      mouth.rotation.x = -0.08 + Math.sin(time * 2.2 + idx) * 0.08 + hit * 0.3;
      eyeMat.color.setRGB(1.0 + hit * 1.3, 0.62 + hit * 0.8, 0.34 + hit * 0.6);
      for (const e of eyes) e.visible = t.state !== 3 || t.spawnT < 0.45;
      group.visible = true;
    },
  };
}

const tearCache = new Map();
function Tear(key, hex) {
  if (!tearCache.has(key)) tearCache.set(key, new THREE.MeshBasicMaterial({ color: new THREE.Color(hex), toneMapped: false }));
  return tearCache.get(key);
}

function makeVoidTarget() {
  const group = new THREE.Group();
  const core = new THREE.Group(); group.add(core);
  const coreMat = new THREE.MeshBasicMaterial({ color: 0x050a22, toneMapped: false });
  const coreMesh = new THREE.Mesh(G_ICO_MED, coreMat); coreMesh.scale.setScalar(0.82); core.add(coreMesh);
  const shardGeo = new THREE.OctahedronGeometry(0.86, 0);
  const shard = new THREE.Mesh(shardGeo, coreMat); shard.scale.set(1.0, 1.32, 1.0); core.add(shard);
  const edgesMat = new THREE.LineBasicMaterial({ color: 0x74e9ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(shardGeo), edgesMat); edges.scale.copy(shard.scale); core.add(edges);
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x357bff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const glow = new THREE.Mesh(G_ICO_LO, glowMat); glow.scale.setScalar(0.55); core.add(glow);
  // orbital data rings
  const rings = new THREE.Group(); group.add(rings);
  const r1 = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.028, 6, 48), new THREE.MeshBasicMaterial({ color: 0x72e8ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); r1.rotation.x = 1.15; rings.add(r1);
  const r2 = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.022, 6, 48), new THREE.MeshBasicMaterial({ color: 0x8a6bff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); r2.rotation.set(0.35, 0.9, 0.3); rings.add(r2);
  const r3 = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.024, 6, 40), new THREE.MeshBasicMaterial({ color: 0xbfefff, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); r3.rotation.set(1.6, 0.1, 0.6); rings.add(r3);
  // twin star eyes
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xcaf7ff, toneMapped: false });
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(G_ICO_LO, eyeMat); e.scale.set(0.12, 0.2, 0.1); e.position.set(s * 0.3, 0.12, 0.86); group.add(e);
    const p = new THREE.Mesh(G_BOX, new THREE.MeshBasicMaterial({ color: 0x1b2cff, toneMapped: false })); p.scale.set(0.025, 0.15, 0.03); p.position.set(s * 0.3, 0.12, 0.97); group.add(p);
  }
  // orbiting shards
  const shards = [];
  for (let k = 0; k < 5; k++) {
    const m = new THREE.Mesh(new THREE.TetrahedronGeometry(0.14 + (k % 2) * 0.05), new THREE.MeshBasicMaterial({ color: k % 2 ? 0xa58aff : 0x8ff2ff, toneMapped: false }));
    group.add(m); shards.push(m);
  }
  return {
    group, core, coreMat, edgesMat, glowMat, rings, shards, eyeMat, r1, r2, r3, glow,
    update(t, time, idx) {
      const hit = Math.exp(-t.hitT * 8.5);
      let s = t.r * 1.0;
      if (t.state === 1) s = t.r * 1.0 * easeOut(t.spawnT) * (1.0 + 0.06 * Math.sin(time * 24));
      else if (t.state === 3) { const d = clamp(t.spawnT, 0, 1); s = t.r * 1.0 * (1.0 + 0.55 * Math.sin(d * PI) + d * 0.7); }
      s *= 1.0 - hit * 0.1; group.scale.setScalar(s);
      group.position.set(t.x, t.y, t.z);
      group.rotation.y = Math.sin(time * 0.4 + idx * 1.4) * 0.5; group.rotation.z = Math.sin(time * 0.35 + idx) * 0.12;
      core.rotation.set(time * 0.35 + idx, time * 0.55 + idx * 0.7, 0);
      rings.rotation.set(time * 0.28 + idx * 0.5, time * 0.22 + idx, Math.sin(time * 0.4 + idx) * 0.2);
      r1.rotation.z = time * 0.6; r2.rotation.z = -time * 0.42; r3.rotation.z = time * 0.5;
      shards.forEach((sh, k) => { const a = time * (1.1 + k * 0.17) + k * 1.3 + idx * 0.7; sh.position.set(Math.cos(a) * 1.45, Math.sin(a * 0.8) * 0.55, Math.sin(a) * 1.25); sh.rotation.set(a, a * 1.3, a * 0.7); });
      edgesMat.color.setRGB(0.45 + hit * 1.2, 0.9 + hit * 0.2, 1.0);
      coreMat.color.setRGB(0.02 + hit * 0.5, 0.04 + hit * 0.5, 0.13 + hit * 0.6);
      glowMat.opacity = 0.42 + 0.24 * Math.sin(time * 3 + idx) + hit * 0.5; glow.scale.setScalar(0.55 + hit * 0.4);
      eyeMat.color.setRGB(0.78 + hit * 0.6, 0.96 + hit * 0.2, 1.0);
      group.visible = true;
    },
  };
}

function makeShadowTarget() {
  const group = new THREE.Group();
  const beastMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uHit: { value: 0 } },
    fog: false, toneMapped: false,
    vertexShader: `varying vec3 vN; varying vec3 vView; varying vec3 vLocal; void main(){ vLocal = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vView = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `precision highp float; varying vec3 vN; varying vec3 vView; varying vec3 vLocal; uniform float uHit, uTime;
      void main(){
        float f = 1.0 - clamp(dot(normalize(vN), normalize(vView)), 0.0, 1.0);
        float rim = pow(f, 2.3);
        vec3 col = vec3(0.012, 0.018, 0.036) + mix(vec3(0.25, 0.16, 0.85), vec3(0.22, 0.86, 0.9), 0.5 + 0.5 * sin(vLocal.y * 4.0 + uTime * 0.8)) * rim * 1.4;
        col += vec3(0.55, 0.95, 1.0) * uHit * (0.7 + rim * 2.2);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const parts = [];
  const add = (geo, mat, pos, scl, rot) => { const m = new THREE.Mesh(geo, mat); m.position.set(...pos); m.scale.set(...scl); if (rot) m.rotation.set(...rot); group.add(m); parts.push(m); return m; };
  add(G_ICO_MED, beastMat, [0, 0, 0], [0.86, 0.76, 0.82]);
  add(G_ICO_MED, beastMat, [0, -0.16, 0.62], [0.42, 0.34, 0.52]);
  add(G_ICO_MED, beastMat, [0, 0.2, -0.56], [0.58, 0.62, 0.62]);
  for (const s of [-1, 1]) {
    add(G_CONE, beastMat, [s * 0.48, 0.86, -0.02], [0.26, 0.86, 0.2], [-0.16, 0, -s * 0.3]);
    add(G_CONE, beastMat, [s * 0.86, 0.2, -0.2], [0.3, 1.15, 0.22], [0.1, 0, -s * 1.22]);
    add(G_CONE, beastMat, [s * 0.68, -0.05, -0.32], [0.26, 1.0, 0.2], [0.25, 0, -s * 1.5]);
    // slanted predator eyes
    const eye = add(G_ICO_LO, new THREE.MeshBasicMaterial({ color: 0x7ff0ff, toneMapped: false }), [s * 0.3, 0.15, 0.7], [0.14, 0.072, 0.07], [0, 0, s * 0.3]);
    eye.userData.eye = true;
    add(G_BOX, new THREE.MeshBasicMaterial({ color: 0x03131a }), [s * 0.3, 0.15, 0.77], [0.022, 0.095, 0.03], [0, 0, s * 0.3]);
    // fangs
    add(G_CONE, Tear('BeastFang', '#b6f5fa'), [s * 0.19, -0.3, 0.96], [0.055, 0.24, 0.055], [Math.PI, 0, 0]);
    add(G_CONE, Tear('BeastFang', '#b6f5fa'), [s * 0.33, -0.22, 0.86], [0.045, 0.18, 0.045], [Math.PI, 0, 0]);
  }
  // tail tendrils
  add(G_ICO_LO, beastMat, [0.12, -0.06, -1.0], [0.26, 0.26, 0.5]);
  add(G_ICO_LO, beastMat, [0.26, -0.02, -1.38], [0.16, 0.18, 0.42], [0, 0.35, 0]);
  add(G_ICO_LO, beastMat, [0.44, 0.06, -1.68], [0.09, 0.1, 0.3], [0, 0.55, 0]);
  return {
    group, beastMat, eyes: parts.filter((p) => p.userData.eye),
    update(t, time, idx) {
      const hit = Math.exp(-t.hitT * 8.0);
      let s = t.r * 0.95;
      if (t.state === 1) s = t.r * 0.95 * easeOut(t.spawnT) * (1.0 + 0.06 * Math.sin(time * 22));
      else if (t.state === 3) { const d = clamp(t.spawnT, 0, 1); s = t.r * 0.95 * (1.0 + 0.4 * Math.sin(d * PI) + d * 0.6); }
      s *= 1.0 - hit * 0.09; group.scale.setScalar(s);
      group.position.set(t.x, t.y, t.z);
      group.rotation.set(Math.sin(time * 0.55 + idx) * 0.07, Math.sin(time * 0.5 + idx * 1.6) * 0.34, Math.sin(time * 0.6 + idx) * 0.06);
      beastMat.uniforms.uTime.value = time + idx; beastMat.uniforms.uHit.value = hit;
      const eyeGlow = 0.8 + 0.2 * Math.sin(time * 4.0 + idx * 2) + hit * 0.7;
      for (const e of parts.filter((p) => p.userData.eye)) { e.material.color.setRGB(0.35 * eyeGlow, 0.92 * eyeGlow, 1.0 * eyeGlow); }
      group.visible = true;
    },
  };
}

// ---------------------------------------------------------------- FX bundle per domain
// Jagged sky-to-target lightning bolts used by the Shadow Garden signature move.
function makeBoltPool(count) {
  const R = rng(0xb017);
  const pool = [];
  for (let b = 0; b < count; b++) {
    const g = new THREE.Group(); const segs = [];
    const pts = [new THREE.Vector3(0, 10.5, 0)];
    for (let i = 1; i <= 7; i++) {
      const f = i / 7;
      pts.push(new THREE.Vector3((R() - 0.5) * (1.7 - f * 0.9), 10.5 - f * 10.4 - 0.4, (R() - 0.5) * (1.1 - f * 0.5)));
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], c = pts[i + 1]; const len = a.distanceTo(c);
      const mat = new THREE.MeshBasicMaterial({ color: i % 2 ? 0xd9fcff : 0x8df3ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
      const seg = new THREE.Mesh(new THREE.BoxGeometry(0.075, len, 0.075), mat);
      seg.position.copy(a).lerp(c, 0.5);
      seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.clone().sub(a).normalize());
      seg.userData.ph = R() * 6.28; g.add(seg); segs.push(seg);
      if (i % 2 === 1) {
        // short branching fork
        const fm = mat.clone(); const fl = 1.3 + R() * 1.4;
        const fork = new THREE.Mesh(new THREE.BoxGeometry(0.045, fl, 0.045), fm);
        fork.position.copy(c).add(new THREE.Vector3((R() - 0.5) * 0.9, -fl * 0.4, (R() - 0.5) * 0.5));
        fork.rotation.set((R() - 0.5) * 0.9, 0, (R() - 0.5) * 1.6);
        fork.userData.ph = R() * 6.28; g.add(fork); segs.push(fork);
      }
    }
    g.visible = false; g.userData.segs = segs; pool.push(g);
  }
  return pool;
}

function makeFX(scene, domain) {
  const fx = { domain, slash: makeSlashSystem(domain), rings: makeGroundRingPool(domain), hits: makeHitPool(domain) };
  scene.add(fx.slash);
  for (const r of fx.rings) scene.add(r);
  for (const h of fx.hits) scene.add(h);
  if (domain === 2) { fx.bolts = makeBoltPool(5); for (const b of fx.bolts) scene.add(b); }
  return fx;
}

const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
const AX_Y = new THREE.Vector3(0, 1, 0), AX_Z = new THREE.Vector3(0, 0, 1);

const PU_WAVE = 0, PU_HIT = 1, PU_KILL = 2, PU_MISS = 3, PU_AMBIENT = 4, PU_CAST = 5, PU_HAND = 6, PU_VOID = 7, PU_OPEN = 8, PU_THIRD = 9, PU_BREACH = 10;

function updateFX(fx, snap, camera, time, world) {
  // ---- slash ribbons
  const aux = fx.slash.userData.aux;
  let n = 0;
  for (let i = 0; i < snap.slashes.length && n < MAX_SLASHES; i++) {
    const s = snap.slashes[i];
    const p = clamp(s.age / Math.max(0.01, s.life), 0, 1);
    _q.setFromAxisAngle(AX_Y, s.yaw); _q2.setFromAxisAngle(AX_Z, s.tilt); _q.multiply(_q2);
    _v.set(s.x, s.y, s.z); _s.set(s.len, s.width, 1);
    _m4.compose(_v, _q, _s);
    fx.slash.setMatrixAt(n, _m4);
    aux.setXY(n, p, s.variant + (s.style === 3 ? 2 : 0));
    n++;
  }
  for (let i = n; i < MAX_SLASHES; i++) { _s.set(0, 0, 0); _v.set(0, 0, 0); _q.identity(); _m4.compose(_v, _q, _s); fx.slash.setMatrixAt(i, _m4); aux.setXY(i, 0, 0); }
  fx.slash.count = MAX_SLASHES; fx.slash.instanceMatrix.needsUpdate = true; aux.needsUpdate = true;

  // ---- ground rings + billboards
  let ri = 0, hi = 0;
  for (let i = 0; i < snap.pulses.length; i++) {
    const p = snap.pulses[i]; const k = p.age / Math.max(0.01, p.life); const inv = 1 - clamp(k, 0, 1);
    // ground ring assignments
    let ringR = 0, ringAlpha = 0, mode = 0;
    if (p.kind === PU_WAVE) { ringR = p.r * (0.14 + 0.9 * easeOut(k)); ringAlpha = Math.pow(inv, 1.15) * 0.92; mode = 1; }
    else if (p.kind === PU_OPEN) { ringR = p.r * (0.12 + 0.9 * easeOut(k)); ringAlpha = Math.pow(inv, 1.2) * 0.78; mode = 1; }
    else if (p.kind === PU_KILL) { ringR = p.r * (1.2 + 2.8 * easeOut(k)); ringAlpha = inv * 0.62; }
    else if (p.kind === PU_HAND && p.y > 0.5) { ringR = p.r * (1.3 + 2.2 * easeOut(k)); ringAlpha = inv * 0.68; mode = 1; }
    else if (p.kind === PU_THIRD) { ringR = p.r * (0.22 + 1.15 * easeOut(k)); ringAlpha = Math.pow(inv, 1.1) * 0.98; mode = 1; }
    else if (p.kind === PU_BREACH) { ringR = p.r * (0.8 + 2.8 * easeOut(k)); ringAlpha = inv * 0.9; mode = 1; }
    if (ringR > 0 && ri < fx.rings.length && (world > 0.25 || p.kind === PU_WAVE || p.kind === PU_BREACH || p.kind === PU_THIRD)) {
      const m = fx.rings[ri++]; m.visible = true;
      m.position.set(p.x, (p.kind === PU_WAVE || p.kind === PU_OPEN) ? 0.09 : 0.075, (p.kind === PU_WAVE || p.kind === PU_OPEN) ? p.z : (p.z + 0.15));
      m.scale.set(ringR, ringR, 1); m.material.uniforms.uAlpha.value = ringAlpha; m.material.uniforms.uMode.value = mode;
      m.rotation.z = time * 0.1 + i;
    }
    // billboard burst
    let hitAlpha = 0, hitR = 0;
    if (p.kind === PU_HIT) { hitR = p.r * (1.35 + 2.5 * easeOut(k)); hitAlpha = Math.pow(inv, 1.6) * 0.82; }
    else if (p.kind === PU_MISS) { hitR = p.r * (1.2 + 2.0 * easeOut(k)); hitAlpha = inv * 0.45; }
    else if (p.kind === PU_AMBIENT) { hitR = p.r * (1.0 + 1.3 * easeOut(k)); hitAlpha = inv * 0.5; }
    else if (p.kind === PU_KILL) { hitR = p.r * (1.5 + 2.6 * easeOut(k)); hitAlpha = Math.pow(inv, 1.35) * 0.85; }
    else if (p.kind === PU_VOID) { hitR = p.r * (1.4 + 2.5 * easeOut(k)); hitAlpha = Math.pow(inv, 1.45) * 0.7; }
    else if (p.kind === PU_HAND && p.y > 0.5) { hitR = p.r * (1.4 + 2.2 * easeOut(k)); hitAlpha = Math.pow(inv, 1.45) * 0.75; }
    else if (p.kind === PU_CAST) { hitR = p.r * (1.15 + 3.1 * easeOut(k)); hitAlpha = Math.pow(inv, 1.4) * 0.72; }
    else if (p.kind === PU_THIRD) { hitR = p.r * (1.15 + 2.6 * easeOut(k)); hitAlpha = Math.pow(inv, 1.45) * 0.95; }
    else if (p.kind === PU_BREACH) { hitR = p.r * (1.25 + 2.3 * easeOut(k)); hitAlpha = Math.pow(inv, 1.3) * 0.95; }
    if (fx.domain === 1 && (p.kind === PU_HIT || p.kind === PU_VOID || p.kind === PU_KILL)) hitAlpha *= 0.8;
    if (hitAlpha > 0 && hi < Math.min(fx.hits.length, fx.hits.length)) {
      const m = fx.hits[hi]; m.visible = true;
      m.position.set(p.x, p.y, p.z + 0.55); m.quaternion.copy(camera.quaternion);
      m.rotateZ(time * 0.35 + i * 0.9);
      m.scale.set(hitR * 2.0, hitR * 2.0, 1);
      const u = m.material.uniforms; u.uAlpha.value = hitAlpha; u.uShape.value = (p.r * 1.37 + hi * 0.7 + k * 1.5) % 11; u.uBig.value = (p.kind === PU_KILL || p.kind === PU_BREACH || p.kind === PU_THIRD) ? 1 : 0;
      hi++;
    }
  }
  for (let i = ri; i < fx.rings.length; i++) fx.rings[i].visible = false;
  for (let i = hi; i < fx.hits.length; i++) fx.hits[i].visible = false;
  // ---- Shadow Garden Nue lightning: one jagged bolt per PU_THIRD target pulse
  if (fx.bolts) {
    let bi = 0;
    for (let i = 0; i < snap.pulses.length && bi < fx.bolts.length; i++) {
      const p = snap.pulses[i]; if (p.kind !== PU_THIRD) continue;
      const k = p.age / Math.max(0.01, p.life); if (k > 0.72) continue;
      const b = fx.bolts[bi++]; const flick = 0.6 + 0.4 * Math.sin(time * 92 + bi * 4.1);
      b.visible = true;
      b.position.set(p.x, p.y + 0.4, p.z);
      b.rotation.y = time * 0.7 + bi * 1.3;
      const sc = (0.55 + p.r * 0.22) * (0.8 + 0.25 * flick);
      b.scale.set(sc, 0.72 + p.r * 0.11, sc);
      for (const seg of b.userData.segs) seg.material.opacity = Math.pow(1 - k / 0.72, 1.1) * flick * (0.7 + 0.3 * Math.sin(time * 57 + seg.userData.ph));
    }
    for (let i = bi; i < fx.bolts.length; i++) fx.bolts[i].visible = false;
  }
  return { rings: ri, hits: hi, slashes: n };
}

// update scatter of target groups from the snapshot
function updateTargets(pool, list, time, domain) {
  for (let i = 0; i < pool.length; i++) {
    const t = list[i];
    if (!t || t.state === 0) { pool[i].group.visible = false; continue; }
    pool[i].update(t, time, i);
  }
}

// ---------------------------------------------------------------- builder helpers
function addContactShadow(parent, w, d, x, z, opacity = 0.8) {
  const mat = new THREE.MeshBasicMaterial({ map: radialTex(), transparent: true, opacity, depthWrite: false, color: 0x000000, fog: false });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -PI / 2; m.position.set(x, 0.06, z); m.renderOrder = 1; parent.add(m); return m;
}

function prepShrine(gltf) {
  const root = gltf;
  const parts = {}; const emissive = [];
  root.traverse((o) => {
    if (o.name && (o.name.includes('Shrine_') || o.name === 'Shrine_Body' || o.name === 'Shrine_Jaw' || o.name === 'Shrine_Core' || o.name === 'Shrine_Skulls' || o.name === 'Shrine_SkullCrest' || o.name === 'Shrine_Trees')) parts[o.name] = o;
    if (o.isMesh) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m) continue;
        if ((m.name || '').includes('Glow') || (m.name || '').includes('Eye')) {
          if (!emissive.find((e) => e.mat === m)) emissive.push({ mat: m, base: m.emissiveIntensity ?? 1, name: m.name || '' });
        }
        m.envMapIntensity = 0.8;
      }
    }
  });
  return { root, parts, emissive };
}

function setupShrineMaterials(scene, gltfShrine) {
  const prep = prepShrine(gltfShrine);
  const { root, parts, emissive } = prep;
  root.scale.setScalar(1.52); root.position.set(0, 0, -9.6);
  const jaw = parts.Shrine_Jaw || null; const crest = parts.Shrine_SkullCrest || null;
  if (jaw) { jaw.userData.baseRot = jaw.rotation.clone(); jaw.userData.basePos = jaw.position.clone(); }
  if (crest) { crest.userData.basePos = crest.position.clone(); crest.userData.baseRot = crest.rotation.clone(); }
  return { root, parts, emissive, jaw, crest, prep };
}

// Facial expression driver for the rigged Heian Sukuna (morph targets exported from Blender).
const FACE_KEYS = ['blink', 'brow_angry', 'brow_raise', 'jaw_open'];
function idleBlink(time, period = 4.9, phase = 1.7) {
  const u = ((time + phase) % period + period) % period;
  if (u > 0.17) return 0;
  const k = Math.sin(Math.PI * u / 0.17);
  return k * k;
}
function driveFace(face, snap, time, dt) {
  if (!face || !face.meshes.length) return;
  const goal = { blink: 0, brow_angry: 0.14, brow_raise: 0, jaw_open: 0 };
  const ct = snap.castT;
  const isCast = snap.mode === 1;
  if (isCast) {
    const ph = snap.phase;
    if (ph === 0) {
      // eyes shut through the opening beat, then snap open into the glare as "Domain Expansion." lands
      goal.blink = ct < 0.93 ? 1 : 0;
      goal.brow_angry = sstep(0.92, 1.34, ct) * 0.9;
      goal.brow_raise = sstep(0.9, 1.0, ct) * (1 - sstep(1.08, 1.45, ct)) * 0.45;
      goal.jaw_open = 0;
    } else if (ph === 1) {
      goal.blink = 0;
      goal.brow_angry = 0.95 + 0.05 * Math.sin(ct * 3.4);
      const talk = 0.16 + 0.13 * Math.abs(Math.sin((ct - 1.28) * 19.0)) * (1 - sstep(2.4, 2.75, ct));
      goal.jaw_open = clamp(talk, 0, 0.3);
    } else if (ph === 3) {
      // second close-up: eyes closed, then a slow burning glare before the shrine is named
      goal.blink = ct < 10.62 ? 1 : 0;
      goal.brow_angry = 0.55 + 0.45 * sstep(10.55, 11.0, ct);
      goal.brow_raise = sstep(10.58, 10.68, ct) * (1 - sstep(10.78, 11.1, ct)) * 0.35;
      goal.jaw_open = 0.06;
    } else if (ph === 4) {
      goal.blink = 0;
      goal.brow_angry = 0.9;
      goal.jaw_open = 0.1 + 0.1 * Math.abs(Math.sin((ct - 11.4) * 17.0));
    } else if (ph === 5) {
      goal.blink = (ct > 13.45 && ct < 13.62) ? 1 : 0;
      goal.brow_angry = 0.72;
      goal.jaw_open = 0.05;
    } else {
      goal.brow_angry = 0.2;
    }
  } else if (snap.mode === 0) {
    // menu preview: calm, with occasional natural blinks
    goal.blink = idleBlink(time, 4.4, 0.9);
    goal.brow_angry = 0.16;
  } else if (snap.mode === 2) {
    // open arena: alive and watching, blinks every few seconds
    goal.blink = idleBlink(time, 4.6, 1.4);
    goal.brow_angry = 0.22 + 0.08 * Math.min(1, snap.energy || 0);
    if (snap.cleave > 0.2) goal.brow_angry = 0.5;
  } else {
    goal.blink = 0; goal.brow_angry = 0.1;
  }
  const cur = face.cur;
  const k = Math.min(1, dt * (goal.blink > cur.blink ? 26 : 15));
  for (const key of FACE_KEYS) {
    const rate = key === 'blink' ? k : Math.min(1, dt * 8.5);
    cur[key] += (goal[key] - cur[key]) * rate;
  }
  for (const mesh of face.meshes) {
    const d = mesh.morphTargetDictionary, inf = mesh.morphTargetInfluences;
    for (const key of FACE_KEYS) { const idx = d[key]; if (idx !== undefined) inf[idx] = cur[key]; }
  }
}

// ---------------------------------------------------------------- Shrine cast set pieces
// Spectral red eyes / maw / crimson smoke seen during the dark void beat of the cast.
function makeVoidCurtain() {
  const group = new THREE.Group(); group.visible = false;
  const backMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, toneMapped: false,
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uPulse: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `precision highp float; varying vec2 vUv; uniform float uTime, uAlpha, uPulse;
      ${NOISE_GLSL}
      void main(){
        vec2 p = vUv - 0.5; p.x *= 1.78;
        float r = length(p);
        vec2 q = vec2(p.x * 1.1 + uTime * 0.018, p.y * 1.55 - uTime * 0.032);
        float n = fbm(q * 2.4 + 3.1);
        float n2 = fbm(q * 4.8 - vec2(uTime * 0.045, 0.0) + 7.7);
        float smoke = smoothstep(0.4, 0.9, n * 0.68 + n2 * 0.45);
        vec3 col = vec3(0.004, 0.001, 0.0015) + vec3(0.19, 0.011, 0.009) * smoke * (0.2 + 0.5 * uPulse);
        // rising crimson tendrils
        float tend = pow(max(0.0, sin(p.x * 8.5 + sin(p.y * 5.0 + uTime * 0.36) * 2.6 + n * 5.0)), 9.0) * smoothstep(0.96, 0.12, r) * (0.16 + 0.55 * uPulse);
        col += vec3(0.46, 0.035, 0.02) * tend * (0.4 + 0.6 * n2);
        // smoky claws sweeping upward from the bottom
        float claw = smoothstep(0.74, 0.92, fbm(vec2(p.x * 3.2 + uTime * 0.04, p.y * 1.4 + uTime * 0.12))) * smoothstep(0.05, 0.75, 0.5 - p.y) * (0.06 + 0.34 * uPulse);
        col += vec3(0.24, 0.016, 0.012) * claw;
        col *= 0.6 + 0.4 * smoothstep(1.0, 0.25, r);
        col += vec3(0.055, 0.006, 0.006) * uPulse * smoothstep(0.55, 0.0, r);
        gl_FragColor = vec4(col, uAlpha);
      }`,
  });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(96, 56), backMat);
  back.position.set(0, 7, -30); back.renderOrder = -6; group.add(back);

  const eyeMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, fog: false, toneMapped: false, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `precision highp float; varying vec2 vUv; uniform float uTime, uAlpha;
      void main(){
        vec2 p = vUv * 2.0 - 1.0;
        float ax = abs(p.x);
        float body = pow(max(0.0, 1.0 - ax), 0.72);
        float top = 0.55 * body * (0.7 + 0.3 * p.x);
        float bot = -0.42 * body * (0.78 - 0.22 * p.x);
        float inside = (1.0 - smoothstep(-0.06, 0.02, p.y - top)) * smoothstep(-0.02, 0.06, p.y - bot);
        float cy = (top + bot) * 0.5; float hh = max(0.08, (top - bot) * 0.5);
        float d = abs(p.y - cy) / hh;
        float core = exp(-p.x * p.x * 3.6) * exp(-d * d * 2.2);
        float pupil = exp(-p.x * p.x * 26.0) * exp(-d * d * 5.5);
        vec3 col = mix(vec3(0.8, 0.07, 0.03), vec3(1.0, 0.84, 0.7), clamp(core * 0.95, 0.0, 1.0));
        col *= 1.0 - 0.85 * pupil;
        float flick = 0.86 + 0.14 * sin(uTime * 23.0) * sin(uTime * 7.1);
        gl_FragColor = vec4(col * (1.35 + core * 1.4), inside * (0.34 + core * 1.5) * uAlpha * flick);
      }`,
  });
  const eyeL = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 3.2), eyeMat);
  eyeL.position.set(4.7, 7.15, -12.5); eyeL.rotation.z = 0.235; eyeL.renderOrder = -3;
  const eyeR = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 3.2), eyeMat.clone());
  eyeR.position.set(-4.7, 7.15, -12.5); eyeR.rotation.z = -0.235; eyeR.scale.x = -1; eyeR.renderOrder = -3;
  group.add(eyeL, eyeR);

  const mawMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, fog: false, toneMapped: false, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `precision highp float; varying vec2 vUv; uniform float uTime, uAlpha;
      void main(){
        vec2 p = vUv * 2.0 - 1.0;
        float tx = fract(p.x * 4.5 + 0.5) - 0.5;
        float fang = 1.0 - abs(tx) * 2.0;
        float topY = 0.52 - fang * 0.62;
        float botY = -0.52 + fang * 0.62;
        float xmask = 1.0 - smoothstep(0.78, 0.98, abs(p.x));
        float topRow = smoothstep(topY - 0.02, topY + 0.05, p.y) * (1.0 - smoothstep(0.5, 0.6, p.y));
        float botRow = (1.0 - smoothstep(botY - 0.05, botY + 0.02, p.y)) * smoothstep(-0.6, -0.5, p.y);
        float fangs = clamp(topRow + botRow, 0.0, 1.0) * xmask;
        float glow = exp(-abs(p.y) * 2.4) * exp(-p.x * p.x * 1.4) * 0.45 * xmask;
        vec3 col = mix(vec3(0.72, 0.05, 0.025), vec3(1.0, 0.7, 0.5), clamp(fangs * 0.85 + glow * 0.6, 0.0, 1.0));
        float flick = 0.84 + 0.16 * sin(uTime * 19.0);
        gl_FragColor = vec4(col * 1.45, (fangs * 0.9 + glow) * uAlpha * flick);
      }`,
  });
  const maw = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 2.5), mawMat);
  maw.position.set(0, 4.15, -12.65); maw.renderOrder = -3; maw.visible = false; // spectral maw is kept dormant: the eyes + smoke carry the void beat

  const motes = makeMotes({ count: 150, box: [30, 18, 22], center: [0, 6, -13], colorA: [1.0, 0.1, 0.035], colorB: [1.0, 0.4, 0.24], size: 0.82, rise: 1.5, swirl: 0.95, seed: 77, opacity: 0.55 });
  group.add(motes);
  return { group, backMat, eyes: [eyeL, eyeR], maw, mawMat, motes };
}

// Spectral teal/blue curse debris flanking the shrine on reveal and in the open domain.
function makeCurseDebris() {
  const group = new THREE.Group();
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, toneMapped: false,
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 0.6 } },
    vertexShader: `varying vec3 vN; varying vec3 vView; varying vec3 vP; void main(){ vP = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vView = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `precision highp float; varying vec3 vN; varying vec3 vView; varying vec3 vP; uniform float uTime, uAlpha;
      void main(){
        float f = 1.0 - clamp(dot(normalize(vN), normalize(vView)), 0.0, 1.0);
        float rim = pow(f, 2.7);
        float scan = smoothstep(0.72, 1.0, sin(vP.y * 10.0 - uTime * 2.4 + vP.x * 3.0) * 0.5 + 0.5);
        float noise = smoothstep(0.42, 0.9, sin(vP.x * 7.0 + uTime * 0.8) * sin(vP.z * 6.0 - uTime * 0.6) * 0.5 + 0.5);
        vec3 col = mix(vec3(0.04, 0.46, 0.92), vec3(0.15, 0.88, 0.82), 0.5 + 0.5 * sin(vP.y * 1.6 + uTime + vP.x * 0.6));
        col = mix(col, vec3(0.4, 0.28, 0.95), 0.32 * noise);
        float a = (rim * 0.56 + scan * 0.1 + 0.02) * uAlpha * (0.55 + 0.45 * noise);
        gl_FragColor = vec4(col * (0.62 + rim * 0.55), a);
      }`,
  });
  const R = rng(0xdecaf1);
  const slabs = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 10; i++) {
      const w = 0.6 + R() * 1.25, h = 1.6 + R() * 3.6 + (i % 3) * 0.55, d = 0.9 + R() * 1.2;
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      const x = side * (10.6 + i * 1.05 + R() * 0.8), z = -5.6 - R() * 6.0 - (i % 2) * 1.5;
      m.position.set(x, h * 0.5 - 0.95, z);
      m.rotation.y = (R() - 0.5) * 0.85; m.rotation.z = (R() - 0.5) * 0.16;
      m.userData = { baseX: x, baseY: m.position.y, ph: R() * 6.28, amp: 0.08 + R() * 0.11 };
      group.add(m); slabs.push(m);
    }
  }
  const motes = makeMotes({ count: 150, box: [40, 11, 22], center: [0, 2.0, -7], colorA: [0.1, 0.72, 0.95], colorB: [0.4, 0.36, 1.0], size: 0.74, rise: 2.0, swirl: 1.3, seed: 41, opacity: 0.6 });
  group.add(motes);
  return { group, mat, slabs, motes };
}

function buildShrineDomain(assets) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x060102);
  scene.fog = new THREE.FogExp2(0x120306, 0.0082);
  const sky = makeSky(); sky.material.uniforms.uDomain.value = 0; scene.add(sky);
  const envRoot = new THREE.Group(); scene.add(envRoot);
  const stageRoot = new THREE.Group(); scene.add(stageRoot);

  const water = makeSea(0); envRoot.add(water);
  const shrine = setupShrineMaterials(scene, assets.shrine);
  envRoot.add(shrine.root);
  const contact = addContactShadow(envRoot, 34, 26, 0, -6.2, 0.82);

  // embers over the whole domain + local stage dust
  const embers = makeMotes({ count: 360, box: [36, 17, 28], center: [0, 0, -4], colorA: [1.0, 0.2, 0.055], colorB: [1.0, 0.72, 0.34], size: 1.05, rise: 1.9, swirl: 0.85, seed: 3, opacity: 0.95 });
  envRoot.add(embers);
  const stageMotes = makeMotes({ count: 110, box: [6.5, 4.6, 5.0], center: [0, 0.2, 0.3], colorA: [1.0, 0.18, 0.06], colorB: [1.0, 0.6, 0.28], size: 0.72, rise: 0.9, swirl: 0.34, seed: 9, opacity: 0.95 });
  stageRoot.add(stageMotes);

  // floating calligraphy around the shrine
  const cards = makeGlyphCards(0, [
    { text: '伏魔御廚子', vertical: true, pos: [-12.0, 6.9, -2.6], scale: [2.5, 5.2], color: '#ff7b45', glow: '#ff3a1a', opacity: 0.42, phase: 0.2, drift: 0.35, speed: 0.35, rotSpeed: 0.02 },
    { text: '伏魔御廚子', vertical: true, pos: [12.2, 7.4, -4.0], scale: [2.1, 4.4], color: '#ff9a56', glow: '#ff3a1a', opacity: 0.3, phase: 1.7, drift: 0.3, speed: 0.3, rotSpeed: -0.015 },
    { text: '呪', pos: [-8.4, 3.3, 1.2], scale: [1.9, 2.3], color: '#ff7040', glow: '#ff2b16', opacity: 0.3, phase: 2.4, drift: 0.4, speed: 0.45, rotSpeed: 0.04 },
    { text: '呪', pos: [8.7, 5.8, 0.2], scale: [2.2, 2.6], color: '#ff8f4f', glow: '#ff2b16', opacity: 0.24, phase: 4.1, drift: 0.35, speed: 0.4, rotSpeed: -0.03 },
  ]);
  envRoot.add(cards.group);

  // stage halo & energy rings
  const halo = makeHalo(0); stageRoot.add(halo.group);
  // cast-only dark crimson void with spectral eyes/maw, and spectral teal curse debris around the open arena
  const voidCurtain = makeVoidCurtain(); scene.add(voidCurtain.group);
  const curseDebris = makeCurseDebris(); envRoot.add(curseDebris.group);

  // lights
  const hemi = new THREE.HemisphereLight(0x5c1512, 0x040101, 0.55); scene.add(hemi);
  const amb = new THREE.AmbientLight(0x3a0d0b, 0.45); scene.add(amb);
  const key = new THREE.DirectionalLight(0xffb48a, 2.2); key.position.set(5, 11, 13); scene.add(key);
  const stageKey = new THREE.DirectionalLight(0xfff8f0, 2.5); stageKey.position.set(-3.5, 4.7, 7); scene.add(stageKey);
  const rim = new THREE.DirectionalLight(0xff3a22, 2.0); rim.position.set(-6, 6, -8); scene.add(rim);
  const glowA = new THREE.PointLight(0xff3b1c, 600, 36, 1.8); glowA.position.set(0, 4.1, -5.0); scene.add(glowA);
  const glowB = new THREE.PointLight(0xff7a32, 320, 30, 1.8); glowB.position.set(0, 10.6, -8.0); scene.add(glowB);
  const stageRim = new THREE.PointLight(0xff321a, 0, 11, 1.8); stageRim.position.set(0.7, 2.4, -1.0); scene.add(stageRim);
  const camFill = new THREE.PointLight(0xfff8f2, 0, 14, 1.6); scene.add(camFill);
  const heroLight = new THREE.PointLight(0xffdcc4, 0, 15, 1.5); scene.add(heroLight);
  const tealA = new THREE.PointLight(0x28cfe6, 0, 42, 1.8); tealA.position.set(-10.5, 4.6, -5.2); scene.add(tealA);
  const tealB = new THREE.PointLight(0x4b7cff, 0, 42, 1.8); tealB.position.set(10.8, 5.0, -4.8); scene.add(tealB);

  // caster
  const caster = addCaster(scene, assets.sukuna, { scale: 1.22, dais: makeDais('#ff5a2c'), native: !!assets.sukunaNative, nativeKind: assets.sukunaKind || '' });
  // native Sukuna rig: preserve the authored pose and layer subtle breathing, aim-tracking and cast tension on top
  const casterRig = [];
  {
    const rigNames = ['Spine_02', 'Spine1_03', 'Spine2_04', 'Neck_05', 'Head_06', 'LeftShoulder_024', 'RightShoulder_048', 'LeftArm_025', 'RightArm_049', 'Spine', 'Chest', 'Neck', 'Head'];
    caster.traverse((o) => { if (o.isBone && rigNames.includes(o.name)) casterRig.push({ bone: o, base: o.quaternion.clone(), name: o.name }); });
  }
  const _rq = new THREE.Quaternion(), _re = new THREE.Euler();
  const poseRig = (snap, t, w) => {
    if (!casterRig.length) return;
    const dx = snap.aimX - snap.casterX, dz = 0.4 - snap.casterZ, dy = snap.aimY - (snap.casterY + 2.6);
    const yaw = snap.casterYaw + Math.sin(t * 0.5) * (w < 0.5 ? 0.015 : 0.03);
    const fwd = -dx * Math.sin(yaw) - dz * Math.cos(yaw), rgt = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    const lookY = w > 0.5 ? clamp(Math.atan2(rgt, Math.max(0.2, fwd)), -0.38, 0.38) : 0;
    const lookX = w > 0.5 ? clamp(dy * 0.05, -0.2, 0.24) : 0;
    const tense = clamp(0.35 * snap.cleave + Math.max(0, snap.flash) * 0.5, 0, 1);
    for (const r of casterRig) {
      let rx = 0, ry = 0, rz = 0;
      if (r.name === 'Spine_02') { rx = Math.sin(t * 1.5) * 0.016 + tense * 0.03; }
      else if (r.name === 'Spine1_03') { rx = Math.sin(t * 1.5 + 0.4) * 0.014 + tense * 0.035; ry = Math.sin(t * 0.62) * 0.02 + lookY * 0.22; }
      else if (r.name === 'Spine2_04') { rx = Math.sin(t * 1.5 + 0.8) * 0.012 + tense * 0.03; ry = Math.sin(t * 0.62 + 0.3) * 0.022 + lookY * 0.28; rz = Math.sin(t * 0.7) * 0.012; }
      else if (r.name === 'Spine') { rx = Math.sin(t * 1.5) * 0.012 + tense * 0.02; }
      else if (r.name === 'Chest') { rx = Math.sin(t * 1.5 + 0.5) * 0.01 + tense * 0.025; ry = lookY * 0.14; }
      else if (r.name === 'Neck_05') { rx = -lookX * 0.28 - tense * 0.04; ry = lookY * 0.34; }
      else if (r.name === 'Neck') { rx = -lookX * 0.18 - tense * 0.03; ry = lookY * 0.26; }
      else if (r.name === 'Head_06') { rx = -lookX * 0.42 + Math.sin(t * 1.1) * 0.015 - tense * 0.05; ry = lookY * 0.5 + Math.sin(t * 0.45) * 0.035; rz = Math.sin(t * 0.9) * 0.018; }
      else if (r.name === 'Head') { rx = -lookX * 0.28 + Math.sin(t * 1.1) * 0.012 - tense * 0.035; ry = lookY * 0.36 + Math.sin(t * 0.45) * 0.03; rz = Math.sin(t * 0.9) * 0.014; }
      else if (r.name === 'LeftShoulder_024' || r.name === 'RightShoulder_048') { const sg = r.name[0] === 'L' ? 1 : -1; rz = sg * (Math.sin(t * 1.5 + 0.4) * 0.012 + tense * 0.07); rx = -tense * 0.06; }
      else if (r.name === 'LeftArm_025' || r.name === 'RightArm_049') { const sg = r.name[0] === 'L' ? 1 : -1; rx = Math.sin(t * 1.15 + (sg > 0 ? 0 : 1.4)) * 0.016 - tense * 0.05; rz = sg * tense * 0.06; }
      _re.set(rx, ry, rz); _rq.setFromEuler(_re);
      r.bone.quaternion.copy(r.base).multiply(_rq);
    }
  };
  // targets
  const targets = []; for (let i = 0; i < 10; i++) { const t = createCreature(0, i); t.group.visible = false; scene.add(t.group); targets.push(t); }
  const fx = makeFX(scene, 0);
  const reticle = makeAimReticle(); reticle.material.uniforms.uColor.value.set('#ff7a45'); reticle.material.uniforms.uDomain.value = 0; scene.add(reticle);

  const stagePos = new THREE.Vector3();
  return {
    id: 0, scene, sky, envRoot, stageRoot, fx, reticle,
    update(snap, dt, camera, stage) {
      const t = snap.time, w = snap.world, e = snap.energy;
      const ph = snap.phase; const ct = snap.castT;
      const isCast = snap.mode === 1;
      const voidBeat = isCast && ph === 2;   // dark crimson void (cast_t 2.75-10.25)
      const wideBeat = isCast && ph === 4;   // wide dark shot + title slam (11.40-12.35)
      const su = sky.material.uniforms; su.uTime.value = t; su.uWorld.value = w; su.uEnergy.value = e; su.uFlash.value = snap.flash * 0.7;
      water.material.uniforms.uTime.value = t; water.material.uniforms.uEnergy.value = e; water.material.uniforms.uWaveR.value = snap.waveR; water.material.uniforms.uWaveA.value = snap.waveA; water.material.uniforms.uFlash.value = snap.flash;
      envRoot.visible = w > 0.015;
      stageRoot.visible = w < 0.99 && !voidBeat && !wideBeat;
      // caster transform
      const inStage = w < 0.5;
      let bx = snap.casterX, by = snap.casterY, bz = snap.casterZ;
      const bob = inStage ? Math.sin(t * 1.8) * 0.006 : Math.sin(t * 1.25) * 0.015;
      caster.position.set(bx, by + (inStage ? 0 : 0.34) + bob, bz);
      caster.rotation.y = snap.casterYaw + Math.sin(t * 0.5) * (inStage ? 0.015 : 0.03);
      const puff = 1 + (inStage ? 0.012 * Math.sin(t * 2.0 + 0.4) + 0.02 * e * Math.sin(t * 8.0) * (snap.phase === 1 ? 1 : 0.2) : 0.006 * Math.sin(t * 1.4));
      const envScale = caster.userData.native && !inStage ? 1.14 : 1.0;
      caster.scale.setScalar(envScale * puff);
      caster.visible = !voidBeat;
      poseRig(snap, t, w);
      driveFace(caster.userData.face, snap, t, dt);
      heroLight.position.set(bx + 1.45, 3.45, bz + 2.55);
      heroLight.intensity = w * (inStage ? 0 : 24) * (0.86 + 0.14 * Math.sin(t * 1.9));
      // rise + mechanisms
      const rise = snap.rise;
      shrine.root.position.y = -16.0 * (1 - rise) + Math.sin(t * 0.7) * 0.05 * rise;
      shrine.root.rotation.y = Math.sin(t * 0.23) * 0.012;
      shrine.root.rotation.z = Math.sin(t * 0.31) * 0.004;
      if (shrine.jaw) {
        const open = sstep(0.3, 0.92, rise);
        const chomp = 0.5 + 0.5 * Math.sin(t * 1.05);
        shrine.jaw.rotation.x = 0.07 + open * (0.16 + 0.13 * chomp) + 0.012 * Math.sin(t * 0.7);
      }
      if (shrine.crest) {
        shrine.crest.position.y = shrine.crest.userData.basePos.y + Math.sin(t * 0.75 + 0.5) * 0.05 + snap.shake * 0.02;
        shrine.crest.rotation.z = Math.sin(t * 0.5) * 0.012;
      }
      for (const em of shrine.emissive) {
        const fl = 0.84 + 0.16 * Math.sin(t * 5.0 + em.base) + 0.1 * Math.sin(t * 11.0);
        const boost = em.name.includes('GlowDim') ? 0.72 + 0.24 * e : 0.72 + 0.36 * e + 0.35 * Math.max(0, snap.flash);
        em.mat.emissiveIntensity = em.base * boost * fl;
      }
      // contact shadow follows caster in env
      const shC = contact.material; shC.opacity = 0.82 * w;
      contact.position.x = bx; contact.position.z = bz + 0.1;
      // lights blend stage -> env
      stageKey.intensity = lerp(1.55, 0.25, w); key.intensity = lerp(0.28, 2.05, w);
      hemi.intensity = lerp(0.32, 0.46, w); amb.intensity = lerp(0.26, 0.42, w);
      glowA.intensity = lerp(36, 340 + 130 * e, w) * (0.9 + 0.1 * Math.sin(t * 6.0));
      glowB.intensity = lerp(16, 160 + 60 * e, w);
      stageRim.intensity = (1 - w) * (5 + 22 * e) * (0.85 + 0.15 * Math.sin(t * 7.0));
      rim.intensity = lerp(0.38, 2.05, w);
      camFill.position.set(camera.position.x, camera.position.y + 0.1, camera.position.z - 0.35); camFill.intensity = (1 - w) * 6.0 * (0.7 + 0.3 * e);
      // stage halo
      const hu = halo.discMat.uniforms; hu.uTime.value = t; hu.uGlow.value = 0.35 + 0.65 * e; halo.group.position.x = 0;
      halo.rings.forEach((m, i) => { m.rotation.z += dt * m.userData.speed; m.rotation.x += dt * 0.25 * m.userData.speed; m.material.opacity = (0.16 + 0.38 * e) * (1 - w); m.scale.setScalar(0.9 + 0.16 * e + 0.04 * Math.sin(t * 3 + i)); });
      stageMotes.material.uniforms.uTime.value = t; stageMotes.material.uniforms.uOpacity.value = 0.55 + 0.45 * e;
      embers.material.uniforms.uTime.value = t; embers.material.uniforms.uOpacity.value = 0.85 * (0.55 + 0.45 * e);
      embers.material.uniforms.uPx.value = stage.px;
      stageMotes.material.uniforms.uPx.value = stage.px;
      // cards
      for (const c of cards.cards) {
        const u = c.userData; c.position.x = u.basePos.x + Math.sin(t * u.speed + u.phase) * u.drift; c.position.y = u.basePos.y + Math.sin(t * u.speed * 0.8 + u.phase * 2) * u.drift * 0.7;
        c.material.rotation = u.baseRot + Math.sin(t * u.speed * 0.5 + u.phase) * 0.06; c.material.opacity = (u.opacityBase ?? (u.opacityBase = c.material.opacity)) * (0.7 + 0.3 * e);
      }
      // ---- cast-only void curtain: crimson smoke, spectral eyes and fanged maw
      let vcAlpha = 0, eyeA = 0, mawA = 0, vcPulse = 0;
      if (voidBeat) {
        vcAlpha = sstep(0.0, 0.4, ct - 2.75) * (1 - sstep(9.9, 10.25, ct));
        const e1 = sstep(7.55, 7.75, ct) * (1 - sstep(8.02, 8.24, ct));
        const e2 = sstep(8.3, 8.42, ct) * (1 - sstep(8.82, 9.06, ct));
        eyeA = Math.max(e1 * 0.85, e2);
        if (e2 > 0.01) eyeA *= 0.82 + 0.18 * Math.sin(ct * 37.0);
        mawA = sstep(8.42, 8.56, ct) * (1 - sstep(8.82, 9.0, ct));
        vcPulse = 0.34 + 0.2 * Math.sin(ct * 1.25) + 0.55 * Math.max(e1, e2, mawA);
      } else if (wideBeat) {
        vcAlpha = 0.95; eyeA = 0.055; mawA = 0; vcPulse = 0.3 + 0.12 * Math.sin(ct * 2.2);
      }
      voidCurtain.group.visible = vcAlpha > 0.01;
      if (voidCurtain.group.visible) {
        voidCurtain.backMat.uniforms.uTime.value = t;
        voidCurtain.backMat.uniforms.uAlpha.value = vcAlpha;
        voidCurtain.backMat.uniforms.uPulse.value = vcPulse;
        for (const eye of voidCurtain.eyes) { eye.visible = eyeA > 0.01; eye.material.uniforms.uTime.value = t; eye.material.uniforms.uAlpha.value = eyeA; }
        voidCurtain.maw.visible = false;
        voidCurtain.motes.material.uniforms.uTime.value = t; voidCurtain.motes.material.uniforms.uPx.value = stage.px; voidCurtain.motes.material.uniforms.uOpacity.value = 0.5 * vcAlpha;
      }
      // ---- spectral teal curse debris flanking the shrine
      curseDebris.mat.uniforms.uTime.value = t;
      curseDebris.mat.uniforms.uAlpha.value = (0.5 + 0.32 * e) * (0.82 + 0.18 * Math.sin(t * 1.3));
      for (const sl of curseDebris.slabs) {
        sl.position.x = sl.userData.baseX + Math.sin(t * 0.46 + sl.userData.ph) * sl.userData.amp;
        sl.position.y = sl.userData.baseY + Math.sin(t * 0.62 + sl.userData.ph * 1.3) * sl.userData.amp * 0.9;
      }
      curseDebris.motes.material.uniforms.uTime.value = t; curseDebris.motes.material.uniforms.uPx.value = stage.px;
      curseDebris.motes.material.uniforms.uOpacity.value = (0.2 + 0.32 * e) * (0.7 + 0.3 * Math.sin(t * 1.1));
      tealA.intensity = lerp(0, 46 + 28 * e, w) * (0.85 + 0.15 * Math.sin(t * 3.1));
      tealB.intensity = lerp(0, 38 + 22 * e, w) * (0.85 + 0.15 * Math.sin(t * 2.7 + 1.4));

      updateTargets(targets, snap.targets, t, 0);
      updateFX(fx, snap, camera, t, w);
      // reticle
      const active = snap.mode === 2 ? 1 : 0;
      reticle.visible = active > 0;
      reticle.material.uniforms.uTime.value = t; reticle.material.uniforms.uActive.value = active; reticle.material.uniforms.uPulse.value = snap.strikeCD; reticle.material.uniforms.uColor.value.set('#ff8a4c');
      reticle.position.set(snap.aimX, snap.aimY, snap.aimZ + 0.6); reticle.quaternion.copy(camera.quaternion); reticle.scale.setScalar(1.0 + 0.3 * (1 - snap.strikeCD) * 0.2);
      stagePos.set(snap.casterX, snap.casterY, snap.casterZ);
    },
    get casterWorld() { return stagePos; },
    getFace() {
      const f = caster.userData.face;
      if (!f) return null;
      return { cur: { ...f.cur }, keys: f.meshes[0] ? Object.keys(f.meshes[0].morphTargetDictionary || {}) : [] };
    },
  };
}

// ---------------------------------------------------------------- Void set pieces
function makeSingularity() {
  const group = new THREE.Group(); group.position.set(0.2, 5.1, -27.5);
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(3.15, 36, 24), new THREE.MeshBasicMaterial({ color: 0x000208, fog: false }));
  group.add(sphere);
  const haloMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, toneMapped: false,
    uniforms: { uTime: { value: 0 }, uColA: { value: new THREE.Color('#6fe6ff') }, uColB: { value: new THREE.Color('#8a6bff') }, uEnergy: { value: 1 }, uFlash: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `precision highp float; varying vec2 vUv; uniform float uTime, uEnergy, uFlash; uniform vec3 uColA, uColB;
      ${NOISE_GLSL}
      void main(){
        vec2 p = vUv * 2.0 - 1.0; float r = length(p); float a = atan(p.y, p.x); float t = uTime;
        float warp = fbm(vec2(a * 1.5 + r * 2.4 - t * 0.22, r * 5.0 - t * 0.16));
        float ring = exp(-abs(r - 0.335 - warp * 0.012) * 30.0) * (0.85 + 0.45 * sin(a * 3.0 + t * 0.9));
        float ring2 = exp(-abs(r - 0.43 - warp * 0.035) * 14.0) * (0.32 + 0.8 * warp);
        float disk = exp(-r * 3.6) * 0.22 * smoothstep(0.02, 0.28, r);
        float ticks = step(0.7, fract((a + t * 0.05) * 26.0 / 6.2831853)) * smoothstep(0.022, 0.0, abs(r - (0.55 + warp * 0.045)));
        float streaks = pow(max(0.0, fbm(vec2(a * 2.0 + r * 4.0, t * 0.1)) - 0.32), 2.0) * smoothstep(0.06, 0.34, r) * smoothstep(0.98, 0.5, r) * 0.75;
        float spoke = pow(max(0.0, sin(a * 7.0 + r * 5.0 - t * 0.5 + warp * 3.0)), 8.0) * smoothstep(0.95, 0.36, r) * smoothstep(0.3, 0.4, r) * 0.25;
        vec3 col = mix(uColA, uColB, smoothstep(0.2, 0.8, 0.5 + 0.5 * sin(a * 2.0 + r * 6.0 - t * 0.45)));
        col = mix(col, vec3(0.72, 0.9, 1.0), clamp(ring * 0.3, 0.0, 0.6));
        float alpha = (ring * 1.25 + ring2 * 0.85 + disk * 0.5 + ticks * 0.85 + streaks * 0.55 + spoke) * smoothstep(1.0, 0.8, r);
        alpha *= (0.54 + 0.17 * uEnergy + 0.55 * uFlash);
        gl_FragColor = vec4(col * (1.25 + ring * 1.6 + uFlash), clamp(alpha, 0.0, 2.0));
      }`,
  });
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(23, 23), haloMat); halo.position.set(0, 0.0, 2.6); group.add(halo);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xa6efff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(4.45, 0.075, 8, 120), ringMat); ringMesh.position.set(0, -0.2, 3.4); ringMesh.rotation.set(1.06, 0.16, 0.1); group.add(ringMesh);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(5.5, 0.04, 8, 120), new THREE.MeshBasicMaterial({ color: 0x8a6bff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  ring2.position.set(0, 0.2, 2.2); ring2.rotation.set(1.28, -0.3, 0.25); group.add(ring2);
  // soft glow sprite behind
  const gc = document.createElement('canvas'); gc.width = gc.height = 256; const gx = gc.getContext('2d');
  const gg = gx.createRadialGradient(128, 128, 4, 128, 128, 128); gg.addColorStop(0, 'rgba(110,160,255,0.55)'); gg.addColorStop(0.4, 'rgba(70,90,255,0.22)'); gg.addColorStop(1, 'rgba(0,0,0,0)');
  gx.fillStyle = gg; gx.fillRect(0, 0, 256, 256); const gt = new THREE.CanvasTexture(gc);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: gt, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  glow.scale.set(32, 32, 1); glow.position.set(0, 0, 1.1); group.add(glow);
  return { group, haloMat, ringMesh, ring2, ringMat, sphere, glow };
}

function makeGalaxy() {
  const count = 1050, R = rng(0x9a1a); const pos = new Float32Array(count * 3), col = new Float32Array(count * 3), aSize = new Float32Array(count), aSeed = new Float32Array(count);
  const cA = new THREE.Color('#57c8ff'), cB = new THREE.Color('#8a6bff'), cC = new THREE.Color('#ffd7f5'), tmp = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const r = 1.5 + Math.pow(R(), 0.62) * 13.5; const arm = i % 3; const th = arm * TAU / 3 + r * 0.52 + (R() - 0.5) * 0.75 + (R() - 0.5) * r * 0.035;
    pos[i * 3] = Math.cos(th) * r; pos[i * 3 + 1] = Math.sin(th) * r * 0.86; pos[i * 3 + 2] = (R() - 0.5) * (1.9 - r * 0.07);
    const f = R(); const c = f < 0.5 ? tmp.copy(cA).lerp(cB, f * 2) : tmp.copy(cB).lerp(cC, (f - 0.5) * 2);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; aSize[i] = 0.45 + R() * R() * 1.9; aSeed[i] = R();
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1)); geo.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false, vertexColors: true,
    uniforms: { uTime: { value: 0 }, uPx: { value: 1 }, uOpacity: { value: 1 } },
    vertexShader: `attribute float aSize, aSeed; varying vec3 vCol; varying float vTw; uniform float uTime, uPx;
      void main(){ vCol = color; vTw = 0.6 + 0.4 * sin(uTime * (0.6 + aSeed * 1.9) + aSeed * 30.0); vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(aSize * uPx * (190.0 / max(1.0, -mv.z)), 1.0, 15.0); }`,
    fragmentShader: `precision highp float; varying vec3 vCol; varying float vTw; uniform float uOpacity; void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c) * 2.0; if (d > 1.0) discard; float a = exp(-d * d * 5.0) + smoothstep(1.0, 0.0, d) * 0.25; gl_FragColor = vec4(vCol * 1.9, a * vTw * uOpacity); }`,
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false;
  const group = new THREE.Group(); group.position.set(0.0, 5.0, -22.5); group.rotation.set(1.06, 0.18, 0.42); group.add(pts);
  return { group, mat };
}

function makeShards() {
  const group = new THREE.Group(); const list = []; const R = rng(0x51a2d);
  for (let i = 0; i < 11; i++) {
    const g = new THREE.Group();
    const geo = new THREE.CircleGeometry(0.8 + R() * 0.9, 3 + (i % 2));
    const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: i % 2 ? 0x6c7dff : 0x58c7ff, transparent: true, opacity: 0.06 + R() * 0.07, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: i % 2 ? 0x9e8aff : 0x8debff, transparent: true, opacity: 0.35 + R() * 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    g.add(fill); g.add(edges);
    const side = i % 2 ? 1 : -1; const x = side * (7.0 + R() * 5.6) + (R() - 0.5) * 1.5; const y = 2.2 + R() * 8.5; const z = -8.5 + R() * 8.5;
    g.position.set(x, y, z); g.userData = { base: new THREE.Vector3(x, y, z), rot: new THREE.Vector3(R() * 6, R() * 6, R() * 6), spin: (R() - 0.5) * 0.35, phase: R() * 6.28, amp: 0.25 + R() * 0.3 };
    list.push(g); group.add(g);
  }
  return { group, list };
}

const DUST = {};
function dustMotes(seed = 1) {
  if (!DUST[seed]) DUST[seed] = makeMotes({ count: 200, box: [36, 16, 26], center: [0, 1.2, -5], colorA: [0.25, 0.52, 1.0], colorB: [0.62, 0.42, 1.0], size: 0.55, rise: 0.65, swirl: 1.0, seed, opacity: 0.75 });
  return DUST[seed];
}

function buildVoidDomain(assets) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x02041a);
  scene.fog = new THREE.FogExp2(0x050821, 0.0042);
  const sky = makeSky(); sky.material.uniforms.uDomain.value = 1; scene.add(sky);
  const envRoot = new THREE.Group(); scene.add(envRoot);
  const stageRoot = new THREE.Group(); scene.add(stageRoot);

  const stars = makeStars(1650); envRoot.add(stars);
  const sing = makeSingularity(); envRoot.add(sing.group);
  const galaxy = makeGalaxy(); envRoot.add(galaxy.group);
  const arcs = makeOrbitArcs(); envRoot.add(arcs.group);
  const shards = makeShards(); envRoot.add(shards.group);
  const dust = dustMotes(11); envRoot.add(dust);

  // arena floor illusion: faint concentric ripples faintly glowing under the void
  const floorMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, toneMapped: false,
    uniforms: { uTime: { value: 0 }, uEnergy: { value: 1 }, uColorA: { value: new THREE.Color('#5fd8ff') }, uColorB: { value: new THREE.Color('#8a6bff') } },
    vertexShader: `varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `precision highp float; varying vec2 vUv; varying vec3 vW; uniform float uTime, uEnergy; uniform vec3 uColorA, uColorB;
      ${NOISE_GLSL}
      void main(){
        vec2 p = vW.xz - vec2(0.0, 0.5); float r = length(p); float a = atan(p.y, p.x);
        float rings = pow(0.5 + 0.5 * sin(r * 2.1 - uTime * 0.7 + fbm(p * 0.22 + uTime * 0.03) * 5.0), 8.0);
        float spokes = pow(0.5 + 0.5 * sin(a * 18.0 + r * 0.5 - uTime * 0.25), 14.0) * smoothstep(24.0, 6.0, r);
        float fade = smoothstep(36.0, 5.0, r) * smoothstep(1.0, 4.0, r);
        vec3 col = mix(uColorA, uColorB, 0.5 + 0.5 * sin(a * 2.0 + r * 0.25));
        float alpha = (rings * 0.24 + spokes * 0.16) * fade * (0.4 + 0.6 * uEnergy);
        gl_FragColor = vec4(col * 1.15, alpha);
      }`,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), floorMat); floor.rotation.x = -PI / 2; floor.position.set(0, -3.8, -6); envRoot.add(floor);

  const stageMotes = makeMotes({ count: 110, box: [6.5, 4.8, 5.0], center: [0, 0.4, 0.3], colorA: [0.25, 0.55, 1.0], colorB: [0.62, 0.45, 1.0], size: 0.72, rise: 0.85, swirl: 0.36, seed: 13, opacity: 0.95 });
  stageRoot.add(stageMotes);
  const halo = makeHalo(1); stageRoot.add(halo.group);

  const cards = makeGlyphCards(1, [
    { text: '無量空処', vertical: true, pos: [11.6, 7.0, -2.2], scale: [2.7, 6.6], color: '#8feaff', glow: '#3f9cff', opacity: 0.52, phase: 0.4, drift: 0.32, speed: 0.32, rotSpeed: 0.015, texW: 256, texH: 512 },
    { text: '無量空処', vertical: true, pos: [-12.1, 7.6, -4.0], scale: [2.2, 5.4], color: '#b19cff', glow: '#6b4dff', opacity: 0.33, phase: 1.9, drift: 0.3, speed: 0.27, rotSpeed: -0.012, texW: 256, texH: 512 },
    { text: '情報', vertical: true, pos: [-9.2, 4.0, -0.4], scale: [1.4, 3.2], color: '#a8efff', glow: '#3f9cff', opacity: 0.34, phase: 2.8, drift: 0.35, speed: 0.36, rotSpeed: 0.02, texW: 256, texH: 512 },
    { text: '無限', vertical: true, pos: [9.3, 4.1, 0.2], scale: [1.5, 3.3], color: '#c2b4ff', glow: '#6b4dff', opacity: 0.32, phase: 4.2, drift: 0.35, speed: 0.38, rotSpeed: -0.02, texW: 256, texH: 512 },
    { text: '0x7F3A ∞ 0101', pos: [0.0, 8.7, -9.5], scale: [5.6, 1.0], color: '#9fe8ff', glow: '#3f9cff', opacity: 0.24, phase: 3.3, drift: 0.4, speed: 0.25, rotSpeed: 0.0, texW: 512, texH: 128 },
    { text: '01 10 11 00 10 01', pos: [-10.6, 2.3, -6.5], scale: [5.2, 0.9], color: '#bba9ff', glow: '#6b4dff', opacity: 0.24, phase: 5.2, drift: 0.4, speed: 0.3, rotSpeed: 0.0, texW: 512, texH: 128 },
    { text: '∞', pos: [8.6, 8.5, -6.5], scale: [1.8, 1.8], color: '#d6f4ff', glow: '#5fb8ff', opacity: 0.38, phase: 1.2, drift: 0.5, speed: 0.34, rotSpeed: 0.06 },
    { text: '∞', pos: [-7.8, 8.1, -7.2], scale: [1.3, 1.3], color: '#b8a4ff', glow: '#7a5cff', opacity: 0.3, phase: 4.7, drift: 0.5, speed: 0.32, rotSpeed: -0.05 },
  ]);
  envRoot.add(cards.group);

  // lights
  const hemi = new THREE.HemisphereLight(0x445eae, 0x020314, 0.72); scene.add(hemi);
  const amb = new THREE.AmbientLight(0x1b2460, 0.55); scene.add(amb);
  const key = new THREE.DirectionalLight(0xcfe4ff, 2.2); key.position.set(4, 9, 13); scene.add(key);
  const stageKey = new THREE.DirectionalLight(0xf7f5ff, 2.6); stageKey.position.set(-3.2, 4.8, 7); scene.add(stageKey);
  const rim = new THREE.DirectionalLight(0x5e7bff, 2.1); rim.position.set(-6, 7, -8); scene.add(rim);
  const pointCyan = new THREE.PointLight(0x3f9cff, 300, 44, 1.7); pointCyan.position.set(0, 5.4, -15.5); scene.add(pointCyan);
  const pointViolet = new THREE.PointLight(0x7a4dff, 180, 34, 1.8); pointViolet.position.set(4.5, 6.5, -7.0); scene.add(pointViolet);
  const stageRim = new THREE.PointLight(0x4b8cff, 0, 12, 1.7); stageRim.position.set(0.7, 2.4, -1.0); scene.add(stageRim);
  const camFill = new THREE.PointLight(0xf0f3ff, 0, 14, 1.6); scene.add(camFill);

  // caster Gojo with floating platform
  const platform = makeVoidPlatform();
  const caster = addCaster(scene, assets.gojo, { scale: 1.16, platform });
  platform.visible = true;

  const casterAura = makeCasterAura(0x8fe9ff, 0x9a82ff); caster.add(casterAura);
  const targets = []; for (let i = 0; i < 10; i++) { const t = createCreature(1, i); t.group.visible = false; scene.add(t.group); targets.push(t); }
  const fx = makeFX(scene, 1);
  const reticle = makeAimReticle(); scene.add(reticle);

  return {
    id: 1, scene, sky, envRoot, stageRoot, fx, reticle,
    update(snap, dt, camera, stage) {
      const t = snap.time, w = snap.world, e = snap.energy;
      const su = sky.material.uniforms; su.uTime.value = t; su.uWorld.value = w; su.uEnergy.value = e; su.uFlash.value = snap.flash * 0.85;
      envRoot.visible = w > 0.015; stageRoot.visible = w < 0.99;
      const inStage = w < 0.5;
      const bob = inStage ? Math.sin(t * 1.6) * 0.015 : Math.sin(t * 0.9) * 0.085;
      caster.position.set(snap.casterX, snap.casterY + bob, snap.casterZ);
      caster.rotation.y = snap.casterYaw + Math.sin(t * 0.42) * (inStage ? 0.018 : 0.04);
      caster.rotation.z = Math.sin(t * 0.55 + 0.3) * (inStage ? 0.006 : 0.02);
      caster.scale.setScalar(1 + (inStage ? 0.01 * Math.sin(t * 2.0) : 0.006 * Math.sin(t * 1.2)));
      platform.visible = w > 0.35;
      platform.material.uniforms.uTime.value = t; platform.material.uniforms.uAlpha.value = 0.55 + 0.35 * e + 0.2 * Math.sin(t * 1.8);
      platform.rotation.z = t * 0.06;
      updateCasterAura(casterAura, t, e);

      // singularity + galaxy
      sing.haloMat.uniforms.uTime.value = t; sing.haloMat.uniforms.uEnergy.value = e; sing.haloMat.uniforms.uFlash.value = snap.flash * 0.8;
      sing.ringMesh.rotation.z = t * 0.08; sing.ring2.rotation.z = -t * 0.05; sing.ringMat.opacity = 0.38 + 0.16 * Math.sin(t * 1.6) + 0.08 * e;
      sing.sphere.scale.setScalar(1 + 0.025 * Math.sin(t * 1.1) + 0.03 * snap.flash);
      sing.glow.material.opacity = 0.26 + 0.16 * e + 0.08 * Math.sin(t * 1.3);
      galaxy.group.rotation.z = 0.42 + t * 0.045; galaxy.mat.uniforms.uTime.value = t; galaxy.mat.uniforms.uOpacity.value = 0.52 + 0.24 * e; galaxy.mat.uniforms.uPx.value = stage.px;
      stars.rotation.y = t * 0.012; stars.material.uniforms.uTime.value = t; stars.material.uniforms.uOpacity.value = 0.62 + 0.22 * e; stars.material.uniforms.uPx.value = stage.px;
      floorMat.uniforms.uTime.value = t; floorMat.uniforms.uEnergy.value = e;
      for (const a of arcs.arcs) { a.mesh.rotation.y += dt * a.speed * a.dir; a.beads.rotation.y -= dt * a.speed * 1.4 * a.dir; a.mesh.material.opacity = a.baseOpacity * (0.35 + 0.45 * e); }
      arcs.group.position.y = Math.sin(t * 0.3) * 0.15;
      for (const sh of shards.list) {
        const u = sh.userData; sh.position.set(u.base.x + Math.sin(t * 0.3 + u.phase) * u.amp, u.base.y + Math.sin(t * 0.35 + u.phase * 1.7) * u.amp, u.base.z + Math.cos(t * 0.25 + u.phase) * u.amp * 0.5);
        sh.rotation.set(u.rot.x + t * u.spin, u.rot.y + t * u.spin * 0.7, u.rot.z + t * u.spin * 0.4);
      }
      dust.material.uniforms.uTime.value = t; dust.material.uniforms.uPx.value = stage.px; dust.material.uniforms.uOpacity.value = (0.36 + 0.26 * e) * (0.45 + 0.55 * w);
      // stage
      const hu = halo.discMat.uniforms; hu.uTime.value = t; hu.uGlow.value = 0.35 + 0.65 * e;
      halo.rings.forEach((m, i) => { m.rotation.z += dt * m.userData.speed; m.rotation.x += dt * 0.22 * m.userData.speed; m.material.opacity = (0.16 + 0.38 * e) * (1 - w); m.scale.setScalar(0.9 + 0.16 * e + 0.04 * Math.sin(t * 3 + i)); });
      stageMotes.material.uniforms.uTime.value = t; stageMotes.material.uniforms.uPx.value = stage.px; stageMotes.material.uniforms.uOpacity.value = 0.55 + 0.45 * e;
      // lights
      stageKey.intensity = lerp(1.5, 0.28, w); key.intensity = lerp(0.3, 1.8, w);
      hemi.intensity = lerp(0.36, 0.58, w); amb.intensity = lerp(0.3, 0.48, w);
      pointCyan.intensity = lerp(14, 245 + 80 * e, w) * (0.92 + 0.08 * Math.sin(t * 4.2)); pointViolet.intensity = lerp(6, 165 + 45 * e, w);
      stageRim.intensity = (1 - w) * (4 + 16 * e) * (0.86 + 0.14 * Math.sin(t * 6.3));
      rim.intensity = lerp(0.38, 2.05, w);
      camFill.position.set(camera.position.x, camera.position.y + 0.1, camera.position.z - 0.35); camFill.intensity = (1 - w) * 6.6 * (0.7 + 0.3 * e);
      // cards
      for (const c of cards.cards) {
        const u = c.userData; if (u.opacityBase === undefined) u.opacityBase = c.material.opacity;
        c.position.x = u.basePos.x + Math.sin(t * u.speed + u.phase) * u.drift; c.position.y = u.basePos.y + Math.sin(t * u.speed * 0.8 + u.phase * 2.1) * u.drift * 0.8; c.position.z = u.basePos.z + Math.sin(t * u.speed * 0.5 + u.phase) * 0.6;
        c.material.rotation = u.baseRot + Math.sin(t * u.speed * 0.45 + u.phase) * 0.05; c.material.opacity = u.opacityBase * (0.65 + 0.35 * e);
      }
      updateTargets(targets, snap.targets, t, 1);
      updateFX(fx, snap, camera, t, w);
      const active = snap.mode === 2 ? 1 : 0; reticle.visible = active > 0;
      reticle.material.uniforms.uTime.value = t; reticle.material.uniforms.uActive.value = active; reticle.material.uniforms.uPulse.value = snap.strikeCD; reticle.material.uniforms.uColor.value.set('#82ecff'); reticle.material.uniforms.uDomain.value = 1;
      reticle.position.set(snap.aimX, snap.aimY, snap.aimZ + 0.6); reticle.quaternion.copy(camera.quaternion);
    },
  };
}

// ---------------------------------------------------------------- Shadow set pieces
function makeShadowBirds() {
  const group = new THREE.Group();
  const shape = new THREE.Shape();
  const pts = [[0, 0], [1.1, 0.55], [2.5, 0.78], [3.45, 0.42], [2.85, 0.16], [3.9, -0.08], [2.62, -0.2], [3.15, -0.58], [1.86, -0.35], [0.62, -0.38], [0, -0.26]];
  shape.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]); shape.closePath();
  const geo = new THREE.ShapeGeometry(shape, 2);
  const mat = new THREE.MeshBasicMaterial({ color: 0x020a11, side: THREE.DoubleSide, transparent: true, opacity: 0.94, fog: false, toneMapped: false });
  const edgeGeo = new THREE.BufferGeometry(); const ev = []; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; ev.push(a[0], a[1], 0, b[0], b[1], 0); }
  edgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(ev, 3));
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x3ca9bb, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
  const left = new THREE.Group(), right = new THREE.Group();
  const rw = new THREE.Mesh(geo, mat); rw.position.z = -0.02; right.add(rw); right.add(new THREE.LineSegments(edgeGeo, edgeMat));
  const lw = new THREE.Mesh(geo, mat); lw.position.z = -0.02; lw.scale.x = -1; left.add(lw); const le = new THREE.LineSegments(edgeGeo, edgeMat); le.scale.x = -1; left.add(le);
  group.add(left); group.add(right);
  group.userData = { left, right };
  return { group, left, right };
}

function makeEyesField() {
  const count = 54, R = rng(0xeeee5); const pos = new Float32Array(count * 3), aSeed = new Float32Array(count), aCol = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const side = i % 2 ? 1 : -1; pos[i * 3] = side * (6.0 + R() * 16.0) + (R() - 0.5) * 2; pos[i * 3 + 1] = 0.3 + R() * 4.6; pos[i * 3 + 2] = -9.0 - R() * 13.0;
    aSeed[i] = R(); aCol[i] = R();
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1)); geo.setAttribute('aCol', new THREE.BufferAttribute(aCol, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
    uniforms: { uTime: { value: 0 }, uPx: { value: 1 }, uOpacity: { value: 0.8 } },
    vertexShader: `attribute float aSeed, aCol; uniform float uTime, uPx; varying float vSeed; varying float vCol; varying float vBlink;
      void main(){ vSeed = aSeed; vCol = aCol; float bl = smoothstep(0.86, 1.0, sin(uTime * (0.45 + aSeed * 0.7) + aSeed * 47.0)); vBlink = 0.25 + 0.75 * bl; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp((0.7 + aSeed * 0.8) * uPx * (130.0 / max(1.0, -mv.z)), 4.0, 26.0); }`,
    fragmentShader: `precision highp float; varying float vSeed; varying float vCol; varying float vBlink; uniform float uOpacity;
      void main(){ vec2 q = gl_PointCoord - 0.5; float d1 = length(vec2(q.x - 0.18, q.y)); float d2 = length(vec2(q.x + 0.18, q.y));
        float a = smoothstep(0.17, 0.05, d1) + smoothstep(0.17, 0.05, d2); float pupil = smoothstep(0.06, 0.01, min(d1, d2));
        vec3 col = mix(vec3(0.15, 0.72, 0.86), vec3(0.64, 0.45, 1.0), step(0.72, vCol)); col = mix(col, vec3(0.01, 0.02, 0.03), pupil * 0.75);
        gl_FragColor = vec4(col * 1.7, a * vBlink * uOpacity); }`,
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; return pts;
}

function buildShadowDomain(assets) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x020a10);
  scene.fog = new THREE.FogExp2(0x041118, 0.0080);
  const sky = makeSky(); sky.material.uniforms.uDomain.value = 2; scene.add(sky);
  const envRoot = new THREE.Group(); scene.add(envRoot);
  const stageRoot = new THREE.Group(); scene.add(stageRoot);

  const sea = makeSea(2); envRoot.add(sea);
  // drowned city lights are suggested by the dark horizon and the eyes in the deep water
  const eyes = makeEyesField(); envRoot.add(eyes);
  const birds = makeShadowBirds(); envRoot.add(birds.group);

  // permanent giant hands rising from the shadow sea
  const handDefs = [
    { x: -9.8, z: -6.6, s: 1.95, ry: 0.5, ph: 0.2, by: -1.25, rz: 0.2 }, { x: 9.1, z: -6.8, s: 2.1, ry: -0.54, ph: 1.3, by: -1.3, rz: -0.22 },
    { x: 0.0, z: -10.2, s: 2.55, ry: 0.06, ph: 2.4, by: -1.05, rz: 0.05 }, { x: -14.8, z: -10.5, s: 2.05, ry: 0.8, ph: 3.1, by: -1.25, rz: 0.22 },
    { x: 14.4, z: -10.0, s: 2.0, ry: -0.76, ph: 4.0, by: -1.3, rz: -0.2 }, { x: -13.6, z: 0.6, s: 1.65, ry: 0.45, ph: 5.2, by: -1.45, rz: 0.26 },
    { x: 13.3, z: 0.2, s: 1.6, ry: -0.42, ph: 5.9, by: -1.45, rz: -0.24 },
  ];
  const envHands = handDefs.map((d) => { const h = makeShadowHand(d.s); h.position.set(d.x, d.by, d.z); h.rotation.set(-0.14, d.ry, d.rz); envRoot.add(h); return { mesh: h, ...d }; });

  const embers = makeMotes({ count: 260, box: [34, 14, 26], center: [0, 0, -4], colorA: [0.16, 0.6, 0.7], colorB: [0.46, 0.34, 1.0], size: 0.8, rise: 1.0, swirl: 1.3, seed: 23, opacity: 0.72 });
  envRoot.add(embers);
  const stageMotes = makeMotes({ count: 110, box: [6.5, 4.8, 5.0], center: [0, 0.3, 0.3], colorA: [0.16, 0.62, 0.7], colorB: [0.45, 0.34, 1.0], size: 0.72, rise: 0.9, swirl: 0.36, seed: 29, opacity: 0.95 });
  stageRoot.add(stageMotes);
  const halo = makeHalo(2); stageRoot.add(halo.group);

  const cards = makeGlyphCards(2, [
    { text: '嵌合暗翳庭', vertical: true, pos: [11.7, 6.8, -2.6], scale: [2.6, 6.6], color: '#7df1ea', glow: '#3fc9d8', opacity: 0.46, phase: 0.3, drift: 0.32, speed: 0.32, rotSpeed: 0.015, texW: 256, texH: 512 },
    { text: '嵌合暗翳庭', vertical: true, pos: [-12.2, 7.3, -4.2], scale: [2.1, 5.2], color: '#a99aff', glow: '#6c4dff', opacity: 0.32, phase: 1.7, drift: 0.3, speed: 0.27, rotSpeed: -0.012, texW: 256, texH: 512 },
    { text: '十種影法術', vertical: true, pos: [9.6, 3.8, 0.2], scale: [1.4, 4.0], color: '#8fdcdc', glow: '#3fc9d8', opacity: 0.3, phase: 2.9, drift: 0.34, speed: 0.36, rotSpeed: 0.018, texW: 256, texH: 512 },
    { text: '影', pos: [-8.9, 4.2, 0.6], scale: [1.9, 2.3], color: '#b4a4ff', glow: '#6c4dff', opacity: 0.32, phase: 4.0, drift: 0.4, speed: 0.4, rotSpeed: -0.035 },
    { text: '影', pos: [0.0, 9.3, -10.5], scale: [1.6, 1.9], color: '#8ff0ee', glow: '#3fc9d8', opacity: 0.2, phase: 5.1, drift: 0.4, speed: 0.3, rotSpeed: 0.025 },
  ]);
  envRoot.add(cards.group);

  // lights
  const hemi = new THREE.HemisphereLight(0x356c78, 0x020406, 0.58); scene.add(hemi);
  const amb = new THREE.AmbientLight(0x0e1d27, 0.55); scene.add(amb);
  const key = new THREE.DirectionalLight(0xbbe4ee, 1.95); key.position.set(-4, 9, 12); scene.add(key);
  const stageKey = new THREE.DirectionalLight(0xfff0e4, 2.75); stageKey.position.set(-3.2, 4.8, 7); scene.add(stageKey);
  const rim = new THREE.DirectionalLight(0x4a80ff, 1.9); rim.position.set(-6, 6, -8); scene.add(rim);
  const pointTeal = new THREE.PointLight(0x2cc7d8, 320, 38, 1.7); pointTeal.position.set(0, 3.2, -4.6); scene.add(pointTeal);
  const pointViolet = new THREE.PointLight(0x6c4dff, 180, 34, 1.8); pointViolet.position.set(-4.2, 2.6, 0.6); scene.add(pointViolet);
  const stageRim = new THREE.PointLight(0x35c4d8, 0, 11, 1.8); stageRim.position.set(0.7, 2.4, -1.0); scene.add(stageRim);
  const camFill = new THREE.PointLight(0xf2f3ff, 0, 14, 1.6); scene.add(camFill);

  // caster Megumi + blob shadow in env
  const caster = addCaster(scene, assets.megumi, { scale: 1.2, dais: makeDais('#5cebe2') });
  const contact = addContactShadow(envRoot, 3.4, 3.0, 0, 0, 0.78);

  // 12 pooled event hands keyed to pulse slots
  const eventHands = []; for (let i = 0; i < 12; i++) { const h = makeShadowHand(1); h.visible = false; scene.add(h); eventHands.push(h); }

  const casterAura = makeCasterAura(0x6ff0e8, 0x8f72ff); caster.add(casterAura);
  const targets = []; for (let i = 0; i < 10; i++) { const t = createCreature(2, i); t.group.visible = false; scene.add(t.group); targets.push(t); }
  const fx = makeFX(scene, 2);
  const reticle = makeAimReticle(); scene.add(reticle);

  return {
    id: 2, scene, sky, envRoot, stageRoot, fx, reticle,
    update(snap, dt, camera, stage) {
      const t = snap.time, w = snap.world, e = snap.energy, rise = snap.rise;
      const su = sky.material.uniforms; su.uTime.value = t; su.uWorld.value = w; su.uEnergy.value = e; su.uFlash.value = snap.flash * 0.7;
      const ssu = sea.material.uniforms; ssu.uTime.value = t; ssu.uEnergy.value = e; ssu.uWaveR.value = snap.waveR; ssu.uWaveA.value = snap.waveA; ssu.uFlash.value = snap.flash;
      envRoot.visible = w > 0.015; stageRoot.visible = w < 0.99;
      const inStage = w < 0.5;
      caster.position.set(snap.casterX, snap.casterY + (inStage ? 0 : 0.34) + (inStage ? Math.sin(t * 1.7) * 0.007 : Math.sin(t * 1.1) * 0.016), snap.casterZ);
      caster.rotation.y = snap.casterYaw + Math.sin(t * 0.48) * (inStage ? 0.016 : 0.034);
      caster.scale.setScalar(1 + (inStage ? 0.01 * Math.sin(t * 2.0) : 0.006 * Math.sin(t * 1.3)));
      contact.position.set(snap.casterX, 0.085, snap.casterZ + 0.12); contact.material.opacity = 0.78 * w;
      updateCasterAura(casterAura, t, e);
      // hands
      HAND_MAT.uniforms.uTime.value = t; HAND_MAT.uniforms.uGlow.value = 0.65 + 0.32 * e + 0.18 * Math.sin(t * 0.8);
      for (const h of envHands) {
        const m = h.mesh; const dp = Math.sin(t * 0.34 + h.ph);
        m.position.set(h.x + Math.sin(t * 0.25 + h.ph) * 0.4, h.by - (1 - rise) * 5.2 + dp * 0.3 + 0.22 * rise, h.z + Math.cos(t * 0.2 + h.ph) * 0.28);
        m.rotation.set(-0.14 + Math.sin(t * 0.4 + h.ph) * 0.1, h.ry + Math.sin(t * 0.24 + h.ph) * 0.2, h.rz + Math.sin(t * 0.32 + h.ph * 2.0) * 0.11);
        m.scale.setScalar(h.s * (0.84 + 0.16 * rise));
      }
      // sky birds
      const bg = birds.group; bg.position.set(0.2 + Math.sin(t * 0.065) * 4.8, 10.4 + Math.sin(t * 0.11) * 0.45, -22.5); bg.scale.setScalar(2.55 - (1 - rise) * 0.8);
      const flap = Math.sin(t * 1.25) * 0.55 + 0.12; birds.right.rotation.y = flap; birds.left.rotation.y = -flap; birds.right.rotation.z = 0.06 + Math.sin(t * 1.25) * 0.05; birds.left.rotation.z = -0.06 - Math.sin(t * 1.25) * 0.05;
      eyes.material.uniforms.uTime.value = t; eyes.material.uniforms.uPx.value = stage.px; eyes.material.uniforms.uOpacity.value = (0.45 + 0.3 * e) * w;
      // stage
      const hu = halo.discMat.uniforms; hu.uTime.value = t; hu.uGlow.value = 0.35 + 0.65 * e;
      halo.rings.forEach((m, i) => { m.rotation.z += dt * m.userData.speed; m.rotation.x += dt * 0.22 * m.userData.speed; m.material.opacity = (0.16 + 0.38 * e) * (1 - w); m.scale.setScalar(0.9 + 0.16 * e + 0.04 * Math.sin(t * 3 + i)); });
      stageMotes.material.uniforms.uTime.value = t; stageMotes.material.uniforms.uPx.value = stage.px; stageMotes.material.uniforms.uOpacity.value = 0.55 + 0.45 * e;
      embers.material.uniforms.uTime.value = t; embers.material.uniforms.uPx.value = stage.px; embers.material.uniforms.uOpacity.value = 0.52 * (0.55 + 0.45 * e);
      // lights
      stageKey.intensity = lerp(1.75, 0.3, w); key.intensity = lerp(0.3, 1.8, w);
      hemi.intensity = lerp(0.3, 0.5, w); amb.intensity = lerp(0.26, 0.42, w);
      pointTeal.intensity = lerp(10, 300 + 110 * e, w) * (0.9 + 0.1 * Math.sin(t * 4.5)); pointViolet.intensity = lerp(5, 170 + 55 * e, w);
      stageRim.intensity = (1 - w) * (4 + 18 * e) * (0.86 + 0.14 * Math.sin(t * 6.4));
      rim.intensity = lerp(0.36, 1.95, w);
      camFill.position.set(camera.position.x, camera.position.y + 0.1, camera.position.z - 0.35); camFill.intensity = (1 - w) * 8.2 * (0.7 + 0.3 * e);
      // cards
      for (const c of cards.cards) {
        const u = c.userData; if (u.opacityBase === undefined) u.opacityBase = c.material.opacity;
        c.position.x = u.basePos.x + Math.sin(t * u.speed + u.phase) * u.drift; c.position.y = u.basePos.y + Math.sin(t * u.speed * 0.8 + u.phase * 2.1) * u.drift * 0.8;
        c.material.rotation = u.baseRot + Math.sin(t * u.speed * 0.45 + u.phase) * 0.05; c.material.opacity = u.opacityBase * (0.65 + 0.35 * e);
      }
      // event hands keyed to pulse slots
      for (let i = 0; i < eventHands.length; i++) {
        const p = snap.pulses[i]; const h = eventHands[i];
        if (!p || p.kind !== PU_HAND || p.y <= 0.5 || w < 0.45) { if (h.visible) h.visible = false; continue; }
        const k = clamp(p.age / Math.max(0.05, p.life), 0, 1); const emerge = sstep(0, 0.28, k) * (1 - sstep(0.72, 1, k));
        const sc = 0.6 + p.r * 0.42; const riseAmt = emerge * (1.45 + p.y * 0.36);
        h.visible = true; h.scale.setScalar(sc); h.position.set(p.x + Math.sin(p.x * 1.3 + k) * 0.15, -2.7 * sc + riseAmt + 0.25, p.z + 0.55);
        h.rotation.set(-0.16 + 0.22 * emerge, Math.sin(p.x * 0.9) * 0.2 + (1 - emerge) * 0.25, Math.sin(p.x * 1.7) * 0.14);
      }
      updateTargets(targets, snap.targets, t, 2);
      updateFX(fx, snap, camera, t, w);
      const active = snap.mode === 2 ? 1 : 0; reticle.visible = active > 0;
      reticle.material.uniforms.uTime.value = t; reticle.material.uniforms.uActive.value = active; reticle.material.uniforms.uPulse.value = snap.strikeCD; reticle.material.uniforms.uColor.value.set('#72f2ee'); reticle.material.uniforms.uDomain.value = 2;
      reticle.position.set(snap.aimX, snap.aimY, snap.aimZ + 0.6); reticle.quaternion.copy(camera.quaternion);
    },
  };
}

// ---------------------------------------------------------------- stage
const _ray = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _hit = new THREE.Vector3();

export class DomainStage {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.opts = opts;
    this.mobile = opts.mobile ?? (navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, depth: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.preserve });
    this.renderer.setPixelRatio(1);
    this.renderer.autoClear = false;
    this.renderer.info.autoReset = false;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.debug.checkShaderErrors = true;
    this.camera = new THREE.PerspectiveCamera(52, 1, 0.08, 420);
    this.camera.rotation.order = 'YXZ';
    this.post = new PostFX(this.renderer, this.mobile);
    this.domains = []; this.active = 0;
    this.quality = 1.0; this.cssW = 1; this.cssH = 1; this.ratio = 1; this.internalW = 4; this.internalH = 4;
    this.baseBudget = this.mobile ? 1.15e6 : 2.25e6;
    this.lastInfo = { calls: 0, tris: 0, points: 0, fx: null };
    this.ready = false;
  }

  async loadGLB(url) {
    const loader = new GLTFLoader();
    return new Promise((resolve, reject) => loader.load(url, resolve, undefined, (e) => reject(new Error(`GLB load failed: ${url} (${e?.message || e})`))));
  }

  async init(onProgress = () => {}) {
    const steps = ['Awakening the shrine', 'Summoning the King of Curses', 'Opening the Six Eyes', 'Casting ten shadows', 'Opening the domain'];
    const out = {};
    let loaded = 0;
    const totalLoads = 4;
    onProgress(0.06, steps[0]);
    const loadOne = async (url, key, idx) => {
      const g = await this.loadGLB(url); out[key] = g.scene; loaded++;
      onProgress(0.08 + 0.62 * (loaded / totalLoads), steps[idx]);
    };
    const loadSukuna = async () => {
      try {
        // Primary: Ryomen Sukuna by Ainef (CC BY 4.0), rigged + posed into the domain seal in Blender.
        const g = await this.loadGLB('assets/sukuna_yukio.glb'); out.sukuna = g.scene; out.sukunaNative = true; out.sukunaKind = 'yukio';
      } catch (e1) {
        console.warn('sukuna_yukio.glb unavailable, trying Sukuna Shibuya:', e1);
        try {
          const g = await this.loadGLB('assets/sukuna_shibuya.glb'); out.sukuna = g.scene; out.sukunaNative = true; out.sukunaKind = 'shibuya';
        } catch (e2) {
          console.warn('sukuna_shibuya.glb unavailable, using Blender fallback:', e2);
          const g = await this.loadGLB('assets/sukuna.glb'); out.sukuna = g.scene; out.sukunaNative = false; out.sukunaKind = 'blender';
        }
      }
      loaded++; onProgress(0.08 + 0.62 * (loaded / totalLoads), steps[1]);
    };
    await Promise.all([loadOne('assets/shrine.glb', 'shrine', 0), loadSukuna(), loadOne('assets/gojo.glb', 'gojo', 2), loadOne('assets/megumi.glb', 'megumi', 3)]);
    onProgress(0.74, 'Raising the domains');
    this.domains.push(buildShrineDomain(out));
    await new Promise((r) => setTimeout(r, 0)); onProgress(0.80, 'Weaving the void');
    this.domains.push(buildVoidDomain(out));
    await new Promise((r) => setTimeout(r, 0)); onProgress(0.86, 'Flooding the shadow garden');
    this.domains.push(buildShadowDomain(out));
    await new Promise((r) => setTimeout(r, 0)); onProgress(0.92, 'Warming shaders');
    this.resize();
    // prewarm every domain so the first switch and cast do not hitch
    const warmSnap = (id) => ({ mode: 0, domain: id, castT: 0, time: 0.5, energy: 1, phase: 4, rise: 1, world: 1, bloom: 1, waveR: 0, waveA: 0, flash: 0, shake: 0, casterX: [5.25, 5.1, 5.25][id], casterY: [0.34, 2.55, 0.46][id], casterZ: [6.8, 6.9, 6.7][id], casterYaw: -0.36, casterGlow: 0.5, camX: [0.8, 0, 0.7][id], camY: [7.95, 4.85, 6.25][id], camZ: [24, 21.9, 23.2][id], lookX: 0.2, lookY: [4.35, 4.75, 2.95][id], lookZ: [-5.2, -3.5, -3.4][id], fov: [50, 58, 55][id], roll: 0, score: 0, combo: 0, comboMult: 1, comboTime: 0, cleave: 0, openT: 0, strikeCD: 0, aimX: 0, aimY: 3.4, aimZ: 0, targets: [], slashes: [], pulses: [], events: [] });
    // dummy targets for a quick compile render
    const dummyT = (i) => ({ state: 2, x: 0, y: 3, z: 0, hp: 100, maxHp: 100, r: 1, kind: 0, age: 1, hitT: 3, seed: i, bob: 0.2, spd: 1, spawnT: 1, variant: i, dying: 0 });
    for (let i = 0; i < 3; i++) {
      this.active = i; const snap = warmSnap(i);
      snap.targets = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => { const t = dummyT(k); t.x = [-3, 0, 3][k % 3]; t.y = 2.5 + (k % 4) * 0.7; t.z = -1; return t; });
      this.renderFrame(snap, 0.016);
      this.renderer.compile(this.domains[i].scene, this.camera);
    }
    this.active = 0; this.ready = true;
    onProgress(1, 'Domain ready');
  }

  setDomain(id) { this.active = clamp(id | 0, 0, 2); }
  setQuality(q) {
    const nq = clamp(q, 0.55, 1.0);
    if (Math.abs(nq - this.quality) < 0.01) return;
    this.quality = nq; this.resize();
  }

  resize() {
    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth || 1280);
    const h = Math.max(1, this.canvas.clientHeight || window.innerHeight || 720);
    this.cssW = w; this.cssH = h;
    const basePR = Math.min(window.devicePixelRatio || 1, this.mobile ? 1.25 : 1.6);
    const budgetPR = Math.sqrt(this.baseBudget / (w * h));
    this.ratio = Math.max(0.5, Math.min(basePR, budgetPR) * this.quality);
    const iw = Math.max(320, Math.round(w * this.ratio)), ih = Math.max(180, Math.round(h * this.ratio));
    if (iw === this.internalW && ih === this.internalH) return;
    this.internalW = iw; this.internalH = ih;
    this.renderer.setSize(iw, ih, false);
    this.canvas.style.width = '100%'; this.canvas.style.height = '100%';
    this.post.setSize(iw, ih);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  aimFromPointer(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    _ndc.x = ((clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
    _ndc.y = -(((clientY - r.top) / Math.max(1, r.height)) * 2 - 1);
    _ray.setFromCamera(_ndc, this.camera);
    const o = _ray.ray.origin, d = _ray.ray.direction;
    if (Math.abs(d.z) > 1e-5) {
      const t = (0 - o.z) / d.z;
      if (t > 0) { _hit.copy(o).addScaledVector(d, t); return { x: clamp(_hit.x, -9.6, 9.6), y: clamp(_hit.y, 1.1, 7.3) }; }
    }
    return { x: _ndc.x * 8.5, y: 3.4 + _ndc.y * 2.6 };
  }

  renderFrame(snap, dt) {
    const dom = this.domains[this.active]; if (!dom) return;
    const cam = this.camera;
    const sh = snap.shake || 0; const t = snap.time;
    const sx = Math.sin(t * 61.3) * 0.085 * sh + Math.sin(t * 113.7 + 1.3) * 0.035 * sh;
    const sy = Math.sin(t * 47.7 + 0.7) * 0.07 * sh + Math.sin(t * 139.1) * 0.03 * sh;
    cam.position.set(snap.camX + sx, snap.camY + sy, snap.camZ);
    cam.up.set(0, 1, 0);
    cam.lookAt(snap.lookX + sx * 0.35, snap.lookY + sy * 0.35, snap.lookZ);
    cam.rotateZ(snap.roll + Math.sin(t * 53.0) * 0.012 * sh + Math.sin(t * 97.0) * 0.008 * sh);
    const targetFov = snap.fov + (snap.cleave || 0) * 1.2;
    if (Math.abs(cam.fov - targetFov) > 0.01) { cam.fov = targetFov; cam.updateProjectionMatrix(); }
    const style = DOMAIN_STYLE[this.active];
    const px = this.internalH / 900;
    dom.update(snap, dt, cam, { px, mobile: this.mobile, quality: this.quality });
    const speedLines = Math.max(snap.cleave * 0.5, (snap.mode === 1 && snap.castT > 3.23 && snap.castT < 3.95) ? snap.flash * 0.9 : 0);
    const grade = {
      time: t, bloom: style.bloom, exposure: style.exposure, aberration: style.aberration + (snap.flash || 0) * 0.002, vignette: style.vignette,
      flash: clamp(snap.flash || 0, 0, 1.25), flashColor: style.flash, tint: style.tint, saturation: 1.06,
      speedLines, cleave: snap.cleave || 0, threshold: 0.82,
    };
    this.renderer.info.reset();
    this.post.render(dom.scene, cam, grade);
    const info = this.renderer.info.render;
    this.lastInfo = { calls: info.calls, tris: info.triangles, points: info.points, internalW: this.internalW, internalH: this.internalH, quality: this.quality, ratio: this.ratio };
  }

  update(snap, dt) { this.renderFrame(snap, dt); }

  renderInfo() { return { ...this.lastInfo, active: this.active, ready: this.ready, cssW: this.cssW, cssH: this.cssH }; }
  faceInfo() { const d = this.domains[this.active]; return d && d.getFace ? d.getFace() : null; }
}

// re-export FX helpers used by tests / host
export { updateFX, updateTargets };
