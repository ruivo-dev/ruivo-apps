// Emberwake arena: the static 3D court, its sky and lighting, the isometric
// camera and the HDR post chain. Everything here is procedural — no assets.
import * as THREE from 'three';

export const BOUND = 12.5;
export const PILLARS = [[5.4, 2.2], [-5.4, -5.4], [2.2, -5.4], [-2.2, 5.4]];
export const PILLAR_R = 0.95;
export const CAM_YAW = Math.PI / 4;
const _pv1 = new THREE.Vector3(), _pv2 = new THREE.Vector3(), _pv3 = new THREE.Vector3(), _pv4 = new THREE.Vector3();

function clampTheme(i) { i = i | 0; return i < 0 ? 0 : i > 2 ? 2 : i; }

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

function makeFloorTexture(renderer) {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
  const ctx = c.getContext('2d'); const cx = S / 2, cy = S / 2; const R = S * 0.5;
  const r = rng(0x51f15e);
  const bg = ctx.createRadialGradient(cx, cy, R * 0.05, cx, cy, R);
  bg.addColorStop(0, '#1c1823'); bg.addColorStop(0.55, '#14111b'); bg.addColorStop(1, '#0b0910');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, S, S);
  const rings = [[0.16, 1], [0.36, 12], [0.60, 20], [0.84, 28], [0.975, 32]];
  for (let ri = 0; ri < rings.length - 1; ri++) {
    const r0 = rings[ri][0] * R, r1 = rings[ri + 1][0] * R, n = rings[ri + 1][1];
    const off = ri * 0.37 + 0.13;
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2 + (ri === 1 ? 0 : off), a1 = ((k + 1) / n) * Math.PI * 2 + (ri === 1 ? 0 : off);
      ctx.beginPath();
      ctx.arc(cx, cy, r1 - 2, a0 + 0.006, a1 - 0.006);
      ctx.arc(cx, cy, r0 + 2, a1 - 0.006, a0 + 0.006, true);
      ctx.closePath();
      const v = 0.78 + r() * 0.5, warm = r();
      const cr = Math.round(48 * v + warm * 14), cg = Math.round(41 * v + warm * 5), cb = Math.round(56 * v + warm * 10);
      ctx.fillStyle = `rgb(${cr},${cg},${cb})`; ctx.fill();
      ctx.save(); ctx.clip();
      // mottling inside the tile
      for (let j = 0; j < 7; j++) {
        const rr = r0 + r() * (r1 - r0), aa = a0 + r() * (a1 - a0), rad = 10 + r() * 34;
        const g = ctx.createRadialGradient(cx + Math.cos(aa) * rr, cy + Math.sin(aa) * rr, 0, cx + Math.cos(aa) * rr, cy + Math.sin(aa) * rr, rad);
        g.addColorStop(0, r() > 0.5 ? 'rgba(160,130,125,0.10)' : 'rgba(5,4,10,0.22)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g; ctx.fillRect(cx - R, cy - R, S, S);
      }
      ctx.restore();
      ctx.strokeStyle = 'rgba(6,4,9,0.9)'; ctx.lineWidth = 4; ctx.stroke();
      ctx.strokeStyle = 'rgba(170,135,120,0.09)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(cx, cy, Math.min(r1 - 5, r0 + 5), a0 + 0.02, a1 - 0.02); ctx.stroke();
      if (ri === 0) {} // center disc handled below
    }
  }
  // centre disc
  ctx.beginPath(); ctx.arc(cx, cy, 0.16 * R - 2, 0, Math.PI * 2); ctx.fillStyle = '#1b1622'; ctx.fill(); ctx.strokeStyle = 'rgba(6,4,9,0.9)'; ctx.lineWidth = 4; ctx.stroke();
  // hairline cracks
  for (let i = 0; i < 46; i++) {
    let a = r() * Math.PI * 2, rad = (0.2 + r() * 0.72) * R, x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
    ctx.beginPath(); ctx.moveTo(x, y); let dir = r() * Math.PI * 2;
    for (let j = 0; j < 5; j++) { dir += (r() - 0.5) * 0.9; x += Math.cos(dir) * (8 + r() * 16); y += Math.sin(dir) * (8 + r() * 16); ctx.lineTo(x, y); }
    ctx.strokeStyle = 'rgba(4,3,8,0.55)'; ctx.lineWidth = 1 + r() * 1.4; ctx.stroke();
  }
  // fine grain
  const img = ctx.getImageData(0, 0, S, S), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * 20; d[i] = Math.max(0, Math.min(255, d[i] + n)); d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n)); d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n)); }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
  return tex;
}

function makeStoneTexture(seed = 7) {
  const W = 256, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d'); const r = rng(seed);
  ctx.fillStyle = '#221d29'; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 240; i++) {
    const x = r() * W, y = r() * H, w = 4 + r() * 48, h = 8 + r() * 70;
    ctx.fillStyle = r() > 0.5 ? `rgba(160,135,145,${0.025 + r() * 0.05})` : `rgba(4,3,8,${0.05 + r() * 0.12})`;
    ctx.fillRect(x, y, w, h);
  }
  for (let i = 0; i < 12; i++) {
    ctx.beginPath(); let x = r() * W, y = r() * H; ctx.moveTo(x, y);
    for (let j = 0; j < 5; j++) { x += (r() - 0.5) * 50; y += 16 + r() * 34; ctx.lineTo(x, y); }
    ctx.strokeStyle = `rgba(3,2,6,${0.35 + r() * 0.3})`; ctx.lineWidth = 1.5 + r() * 2; ctx.stroke();
  }
  for (let y = 0; y < H; y += 14 + r() * 20) {
    ctx.fillStyle = `rgba(170,145,130,${0.035 + r() * 0.03})`; ctx.fillRect(0, y, W, 1 + r() * 2);
  }
  const img = ctx.getImageData(0, 0, W, H), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * 26; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeBannerTexture() {
  const W = 256, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d'); const r = rng(0xba66e2);
  const g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, '#3d0c12'); g.addColorStop(0.28, '#7c1620'); g.addColorStop(0.52, '#a1202a'); g.addColorStop(0.76, '#6e121c'); g.addColorStop(1, '#390b11');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 26; i++) { ctx.fillStyle = `rgba(0,0,0,${0.03 + r() * 0.07})`; ctx.fillRect(r() * W, 0, 3 + r() * 12, H); }
  ctx.strokeStyle = '#d7a750'; ctx.lineWidth = 7; ctx.strokeRect(14, 14, W - 28, H - 28);
  ctx.strokeStyle = 'rgba(255,225,160,0.5)'; ctx.lineWidth = 2; ctx.strokeRect(26, 26, W - 52, H - 52);
  // flame-and-diamond sigil
  ctx.save(); ctx.translate(W / 2, H * 0.42);
  ctx.strokeStyle = '#e1b25a'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(0, -92); ctx.lineTo(64, 0); ctx.lineTo(0, 92); ctx.lineTo(-64, 0); ctx.closePath(); ctx.stroke();
  ctx.fillStyle = '#e8b65a';
  ctx.beginPath(); ctx.moveTo(0, -54); ctx.bezierCurveTo(34, -14, 36, 26, 0, 50); ctx.bezierCurveTo(-36, 26, -34, -14, 0, -54); ctx.fill();
  ctx.fillStyle = '#7e1620'; ctx.beginPath(); ctx.moveTo(0, -18); ctx.bezierCurveTo(15, 4, 16, 26, 0, 38); ctx.bezierCurveTo(-16, 26, -15, 4, 0, -18); ctx.fill();
  ctx.restore();
  // torn swallow-tail bottom
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath(); ctx.moveTo(W * 0.5, H); ctx.lineTo(W * 0.5, H - 72); ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(W * 0.5, H); ctx.lineTo(W * 0.5, H - 72); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  // darken top hem
  const top = ctx.createLinearGradient(0, 0, 0, 70); top.addColorStop(0, 'rgba(5,2,4,0.6)'); top.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = top; ctx.fillRect(0, 0, W, 70);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

const NOISE_GLSL = `
float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  float a = hash21(i), b = hash21(i+vec2(1.0,0.0)), c = hash21(i+vec2(0.0,1.0)), d = hash21(i+vec2(1.0,1.0));
  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for(int i=0;i<4;i++){ v += a*vnoise(p); p = p*2.03 + vec2(13.1, 7.7); a *= 0.5; } return v; }
`;

const FLAME_FRAG = `
uniform float uTime, uSeed, uFade, uSpeed;
varying vec2 vUv;
${NOISE_GLSL}
void main() {
  float t = uTime * uSpeed + uSeed * 9.0;
  float y = vUv.y;
  float width = mix(0.46, 0.10, pow(y, 0.8));
  float x = (vUv.x - 0.5) / width;
  float n1 = fbm(vec2(vUv.x * 3.4 + uSeed * 3.0, y * 2.4 - t));
  float n2 = fbm(vec2(vUv.x * 6.5 - uSeed * 2.0, y * 4.4 - t * 1.7));
  float sway = (n1 - 0.5) * 0.9 * y;
  float shape = 1.0 - abs(x + sway) - y * 0.34 + (n2 - 0.5) * 0.75;
  float body = smoothstep(-0.08, 0.34, shape) * smoothstep(1.0, 0.80, y) * smoothstep(0.0, 0.035, y);
  float core = smoothstep(0.15, 0.75, shape) * (1.0 - smoothstep(0.0, 0.72, y));
  vec3 col = mix(vec3(0.95, 0.14, 0.02), vec3(1.0, 0.48, 0.08), smoothstep(-0.05, 0.45, shape));
  col = mix(col, vec3(1.0, 0.86, 0.46), core);
  col = mix(col, vec3(1.0, 0.88, 0.62), core * core * (1.0 - y * 1.2));
  if (body < 0.01) discard;
  // clamped so overlapping brazier quads stay amber instead of clipping to white
  gl_FragColor = vec4(col * (0.78 + 0.42 * core) * uFade * uTint, body * uFade);
}`;

function makeFlameMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uSeed: { value: Math.random() }, uFade: { value: 1 }, uSpeed: { value: 2.0 }, uTint: { value: new THREE.Color(1, 1, 1) } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `precision highp float; uniform float uTime, uSeed, uFade, uSpeed; uniform vec3 uTint; varying vec2 vUv; \n${NOISE_GLSL}\n` +
      FLAME_FRAG.slice(FLAME_FRAG.indexOf('void main')),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
  });
}


// Three act palettes: Drowned Court, Rime Vaults, Storm Foundry.
const THEMES = [
  {
    skyTop: [0.012, 0.010, 0.042], skyMid: [0.070, 0.030, 0.095], skyHor: [0.30, 0.085, 0.050], glow: [0.95, 0.28, 0.08],
    cloudA: [0.055, 0.028, 0.10], cloudB: [0.42, 0.15, 0.085], fog: 0x0d0812, bg: 0x09060d,
    hemiSky: 0x8f9cff, hemiGround: 0x2c150f, hemiInt: 0.95, moon: 0x9bb6ff, moonInt: 2.25, warm: 0xffb27a, warmInt: 1.75,
    runeCool: [0.22, 1.15, 1.15], runeWarm: [1.6, 0.62, 0.2], sigA: [1.0, 0.38, 0.10], sigB: [1.0, 0.72, 0.34],
    flameTint: [1.0, 1.0, 1.0], flameCore: [0.95, 0.28, 0.08], mist: [1.0, 1.0, 1.0], mistA: [0.035, 0.025, 0.065], mistB: [0.20, 0.075, 0.055],
    floorTint: 0xffffff, stone: 0x9d94a6, stoneDark: 0x6b6477, hero: 0xffd2a2, brazier: 0xff8638, bloom: 0.95, exposure: 1.08,
  },
  {
    skyTop: [0.010, 0.025, 0.060], skyMid: [0.040, 0.085, 0.14], skyHor: [0.18, 0.28, 0.36], glow: [0.35, 0.72, 0.95],
    cloudA: [0.05, 0.09, 0.14], cloudB: [0.35, 0.55, 0.68], fog: 0x08111b, bg: 0x060b12,
    hemiSky: 0x9fd0ff, hemiGround: 0x182636, hemiInt: 1.0, moon: 0xc6e6ff, moonInt: 2.35, warm: 0x8fc6ff, warmInt: 1.15,
    runeCool: [0.35, 0.95, 1.4], runeWarm: [0.55, 1.05, 1.45], sigA: [0.22, 0.55, 0.95], sigB: [0.72, 0.95, 1.25],
    flameTint: [0.35, 0.7, 1.35], flameCore: [0.35, 0.72, 0.95], mist: [0.78, 0.95, 1.22], mistA: [0.03, 0.06, 0.10], mistB: [0.16, 0.3, 0.42],
    floorTint: 0xa9c4e6, stone: 0x8d9fbc, stoneDark: 0x56687f, hero: 0xb8dcff, brazier: 0x6fb8ff, bloom: 0.9, exposure: 1.05,
  },
  {
    skyTop: [0.035, 0.012, 0.040], skyMid: [0.12, 0.03, 0.045], skyHor: [0.42, 0.12, 0.035], glow: [1.0, 0.36, 0.08],
    cloudA: [0.10, 0.03, 0.05], cloudB: [0.52, 0.17, 0.07], fog: 0x140908, bg: 0x0e0708,
    hemiSky: 0xb59cff, hemiGround: 0x3a140a, hemiInt: 0.95, moon: 0xc2a8ff, moonInt: 2.1, warm: 0xffa05c, warmInt: 2.25,
    runeCool: [1.35, 0.55, 1.5], runeWarm: [1.75, 0.5, 0.14], sigA: [1.0, 0.28, 0.06], sigB: [1.15, 0.55, 0.18],
    flameTint: [1.25, 0.85, 0.62], flameCore: [1.0, 0.34, 0.06], mist: [1.1, 0.85, 0.72], mistA: [0.08, 0.03, 0.03], mistB: [0.38, 0.13, 0.05],
    floorTint: 0xffc3a4, stone: 0xb09a90, stoneDark: 0x6e5a55, hero: 0xffc08a, brazier: 0xff7a30, bloom: 1.0, exposure: 1.1,
  },
];
const _c = new THREE.Color();
function setVec(u, arr) { u.value.setRGB(arr[0], arr[1], arr[2]); }

export class Arena {
  constructor(canvas) {
    this.canvas = canvas;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
    this.renderer = renderer;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x09060d);
    this.scene.fog = new THREE.FogExp2(0x0d0812, 0.018);
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 180);
    this.camera.position.set(20, 26, 20);
    this.camera.lookAt(0, 0.6, 0);
    this.cam = {
      yaw: CAM_YAW, dist: 31.0, focus: new THREE.Vector3(0, 0.4, 0), look: new THREE.Vector3(0, 0.4, 0),
      shake: 0, kick: 0, menuT: 0, zoom: 1.02, t: 0,
    };
    this.time = 0;
    this.floaters = [];
    this.braziers = [];
    this.brazierLights = [];
    this.structGroups = [];
    this.bossDress = null;
    this.bossDressMats = [];
    this.bossRuneRing = null;
    this._bossKind = -1;
    this._buildSky();
    this._buildLights();
    this._buildCourt();
    this._buildPost();
    this.theme = -1;
    this.setTheme(0);
  }

  _buildPost() {
    const r = this.renderer;
    const target = (depth) => new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType, depthBuffer: depth, stencilBuffer: false,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false,
    });
    const hdr = target(true), bloomA = target(false), bloomB = target(false);
    const quadGeo = new THREE.PlaneGeometry(2, 2);
    const quadScene = new THREE.Scene();
    const quadCam = new THREE.Camera();
    const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
    const prefilterMat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { tScene: { value: hdr.texture }, uTexel: { value: new THREE.Vector2(1, 1) }, uThreshold: { value: 0.82 } },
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
    const blurMat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { tSrc: { value: bloomA.texture }, uDir: { value: new THREE.Vector2(1, 0) } },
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
    const compositeMat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: {
        tScene: { value: hdr.texture }, tBloom: { value: bloomA.texture }, uRes: { value: new THREE.Vector2(1, 1) },
        uTime: { value: 0 }, uBloom: { value: 0.95 }, uExposure: { value: 1.08 }, uAberration: { value: 0.0016 }, uBlur: { value: 0 },
        uFlash: { value: 0 }, uFlashColor: { value: new THREE.Color(1, 0.6, 0.3) }, uHurt: { value: 0 }, uVignette: { value: 0.55 }, uLow: { value: 0 },
      },
      vertexShader: VERT,
      fragmentShader: `precision highp float; varying vec2 vUv;
        uniform sampler2D tScene; uniform sampler2D tBloom; uniform vec2 uRes;
        uniform float uTime, uBloom, uExposure, uAberration, uBlur, uFlash, uHurt, uVignette, uLow; uniform vec3 uFlashColor;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        vec3 RRTAndODTFit(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
        vec3 aces(vec3 color){
          const mat3 ACESInputMat = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
          const mat3 ACESOutputMat = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
          color *= uExposure / 0.6;
          color = ACESInputMat * color;
          color = RRTAndODTFit(color);
          color = ACESOutputMat * color;
          return clamp(color, 0.0, 1.0);
        }
        vec3 toSRGB(vec3 c){ return mix(pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) * 1.055 - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308)))); }
        void main(){
          vec2 uv = vUv; vec2 c = uv - 0.5; float aspect = uRes.x / uRes.y;
          vec3 s0 = texture2D(tScene, uv).rgb;
          vec3 col;
          float ab = uAberration + uHurt * 0.0035;
          if (ab > 0.00001) {
            col.r = texture2D(tScene, uv + c * ab).r;
            col.g = s0.g;
            col.b = texture2D(tScene, uv - c * ab).b;
          } else col = s0;
          if (uBlur > 0.001) {
            vec3 acc = col; float wsum = 1.0;
            for (int i = 1; i <= 4; i++) {
              float k = float(i) / 4.0; float w = 1.0 - k * 0.62;
              acc += texture2D(tScene, uv - c * uBlur * k * (0.6 + 0.55 * length(c))).rgb * w; wsum += w;
            }
            col = acc / wsum;
          }
          col += texture2D(tBloom, uv).rgb * uBloom;
          // gentle teal shadows, amber highlights
          float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
          col *= mix(vec3(0.92, 0.98, 1.06), vec3(1.05, 1.0, 0.95), smoothstep(0.02, 0.65, lum));
          col = mix(vec3(lum), col, 1.08);
          float edge = smoothstep(0.34, 0.86, length(c * vec2(aspect * 0.72, 1.0)));
          col += vec3(0.36, 0.018, 0.025) * edge * max(uLow, uHurt * 0.95);
          col += uFlashColor * uFlash * (0.22 + 0.58 * edge);
          col *= 1.0 - uVignette * smoothstep(0.38, 1.02, length(c * vec2(aspect * 0.78, 1.0)));
          col = aces(col);
          col = toSRGB(col);
          col = pow(col, vec3(0.99, 0.998, 1.01));
          col += (hash(uv * uRes + fract(uTime) * 53.0) - 0.5) * 0.018;
          gl_FragColor = vec4(max(col, 0.0), 1.0);
        }`,
    });
    const quad = new THREE.Mesh(quadGeo, compositeMat); quad.frustumCulled = false; quadScene.add(quad);
    this.post = { hdr, bloomA, bloomB, hdrW: 4, hdrH: 4, bloomW: 1, bloomH: 1, quad, quadScene, quadCam, prefilterMat, blurMat, compositeMat };
    this.bloom = { strength: 0.95, enabled: true, threshold: 0.82 };
    this.cssW = 1; this.cssH = 1; this.quality = 2;
  }

  _buildSky() {
    const geo = new THREE.SphereGeometry(92, 40, 24);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uTime: { value: 0 }, uTop: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uCloudA: { value: new THREE.Color() }, uCloudB: { value: new THREE.Color() } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `precision highp float; varying vec3 vDir; uniform float uTime; uniform vec3 uTop, uMid, uHor, uGlow, uCloudA, uCloudB;
${NOISE_GLSL}
void main(){
  vec3 d = normalize(vDir); float h = d.y;
  vec3 col = mix(uHor, uMid, smoothstep(-0.06, 0.25, h)); col = mix(col, uTop, smoothstep(0.2, 0.78, h));
  vec3 glowDir = normalize(vec3(-0.52, 0.05, -0.85));
  float g = pow(max(dot(normalize(vec3(d.x, max(d.y, 0.0) + 0.02, d.z)), glowDir), 0.0), 5.0);
  col += uGlow * g * 0.8;
  vec2 cp = d.xz / (abs(d.y) + 0.32) * 1.7 + vec2(uTime * 0.007, 0.0);
  float n = fbm(cp); float n2 = fbm(cp * 2.4 + 3.0);
  float cl = smoothstep(0.46, 0.78, n + (n2 - 0.5) * 0.35) * smoothstep(-0.02, 0.2, h) * (1.0 - smoothstep(0.55, 0.95, h));
  vec3 ccol = mix(uCloudA, uCloudB, g * 1.25 + 0.12);
  col = mix(col, ccol, cl * 0.72);
  vec2 sg = d.xz / (0.38 + abs(h)) * 58.0; vec2 cell = floor(sg);
  float st = step(0.9955, hash21(cell)) * smoothstep(0.06, 0.4, h);
  st *= 0.45 + 0.55 * sin(uTime * 1.6 + hash21(cell + 7.0) * 40.0);
  col += vec3(0.72, 0.82, 1.0) * st * 1.1;
  float below = smoothstep(0.03, -0.16, h);
  col = mix(col, vec3(0.035, 0.026, 0.055), below);
  gl_FragColor = vec4(col, 1.0);
}`,
    });
    this.skyMat = mat;
    const sky = new THREE.Mesh(geo, mat); sky.frustumCulled = false; sky.renderOrder = -20; this.scene.add(sky);
  }

  _buildLights() {
    const s = this.scene;
    this.hemi = new THREE.HemisphereLight(0x8f9cff, 0x2c150f, 0.95); s.add(this.hemi);
    this.heroLight = new THREE.PointLight(0xffd2a2, 9, 9, 1.7); this.heroLight.position.set(0, 3.4, 1.4); s.add(this.heroLight);
    const moon = new THREE.DirectionalLight(0x9bb6ff, 2.25);
    moon.position.set(-11, 21, -9); moon.target.position.set(0, 0, 0);
    moon.castShadow = true; moon.shadow.mapSize.set(1024, 1024);
    moon.shadow.camera.left = -17; moon.shadow.camera.right = 17; moon.shadow.camera.top = 17; moon.shadow.camera.bottom = -17;
    moon.shadow.camera.near = 1; moon.shadow.camera.far = 60; moon.shadow.bias = -0.0006; moon.shadow.normalBias = 0.035;
    s.add(moon); s.add(moon.target); this.moon = moon;
    const warm = new THREE.DirectionalLight(0xffb27a, 1.75);
    warm.position.set(12, 12, 15); warm.target.position.set(0, 1, 0); s.add(warm); s.add(warm.target); this.warmKey = warm;
  }

  _buildCourt() {
    const s = this.scene;
    const stoneTex = makeStoneTexture(11), stoneTex2 = makeStoneTexture(23);
    this.stoneMat = new THREE.MeshStandardMaterial({ map: stoneTex, color: 0x9d94a6, roughness: 0.86, metalness: 0.08 });
    this.stoneDark = new THREE.MeshStandardMaterial({ map: stoneTex2, color: 0x6b6477, roughness: 0.9, metalness: 0.05 });
    this.bronzeMat = new THREE.MeshStandardMaterial({ color: 0x6e4a24, roughness: 0.42, metalness: 0.85, emissive: 0x2a1305, emissiveIntensity: 0.6 });
    this.goldMat = new THREE.MeshStandardMaterial({ color: 0xcf9b46, roughness: 0.32, metalness: 0.9, emissive: 0x4a2708, emissiveIntensity: 0.7 });
    this.runeCool = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 1.15, 1.15), toneMapped: false });
    this.runeWarm = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.62, 0.2), toneMapped: false });

    // ---- main platform
    this.floorMat = new THREE.MeshStandardMaterial({ map: makeFloorTexture(this.renderer), roughness: 0.62, metalness: 0.14 });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(15.5, 96), this.floorMat);
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; s.add(floor);
    // platform side and lower ledge
    const side = new THREE.Mesh(new THREE.CylinderGeometry(15.5, 14.9, 1.7, 64, 1, true), this.stoneDark);
    side.position.y = -0.86; s.add(side);
    const ledge = new THREE.Mesh(new THREE.CylinderGeometry(17.4, 17.7, 0.42, 64), this.stoneMat.clone());
    ledge.material.map = stoneTex.clone(); ledge.material.map.repeat.set(10, 1); ledge.material.map.needsUpdate = true;
    ledge.position.y = -0.66; ledge.receiveShadow = true; s.add(ledge);
    // dark outer terrace + abyss basin so the court no longer sits in an open salmon void
    const terrace = new THREE.Mesh(new THREE.RingGeometry(17.5, 27, 72), new THREE.MeshStandardMaterial({ color: 0x130f1a, roughness: 0.96, metalness: 0.04 }));
    terrace.rotation.x = -Math.PI / 2; terrace.position.y = -0.9; terrace.receiveShadow = true; s.add(terrace);
    const abyss = new THREE.Mesh(new THREE.CircleGeometry(88, 40), new THREE.MeshBasicMaterial({ color: 0x0a0712 }));
    abyss.rotation.x = -Math.PI / 2; abyss.position.y = -4.2; s.add(abyss);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(15.5, 0.085, 8, 128), this.goldMat);
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.015; s.add(rim);
    const rimHi = new THREE.Mesh(new THREE.TorusGeometry(15.42, 0.025, 6, 128), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 0.64, 0.22), toneMapped: false }));
    rimHi.rotation.x = Math.PI / 2; rimHi.position.y = 0.08; s.add(rimHi);

    // ---- central rune sigil
    const sigilMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      uniforms: { uTime: { value: 0 }, uStyle: { value: 0 }, uSigA: { value: new THREE.Color() }, uSigB: { value: new THREE.Color() } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `precision highp float; varying vec2 vUv; uniform float uTime, uStyle; uniform vec3 uSigA, uSigB;
float ring(float r, float a, float w){ return smoothstep(w, 0.0, abs(r - a)); }
void main(){
  vec2 p = (vUv - 0.5) * 11.6; float r = length(p); float a = atan(p.y, p.x);
  float f = 0.0;
  f += ring(r, 2.25, 0.035) + ring(r, 2.47, 0.018) * 0.8 + ring(r, 5.35, 0.022) * 0.65;
  float ticks = step(0.55, fract((a + uTime * 0.03) * 24.0 / 6.2831853)) * smoothstep(3.9, 4.0, r) * (1.0 - smoothstep(4.32, 4.42, r));
  f += ticks * 0.75;
  float ticks2 = step(0.5, fract((a - uTime * 0.05) * 48.0 / 6.2831853)) * smoothstep(4.72, 4.8, r) * (1.0 - smoothstep(4.98, 5.06, r));
  f += ticks2 * 0.5;
  if (uStyle < 0.5) {
    // Act I: eight-spoke flame wheel around a diamond
    float spokes = smoothstep(0.82, 1.0, abs(cos(a * 4.0 + 0.785398))) * smoothstep(2.47, 2.6, r) * (1.0 - smoothstep(3.55, 3.7, r)) * 0.65;
    f += spokes;
    vec2 q = vec2(p.x + p.y, p.x - p.y) * 0.70710678;
    float star = max(ring(abs(q.x) + abs(q.y), 0.72, 0.03), ring(abs(q.x) + abs(q.y), 1.12, 0.02) * 0.6);
    f += star * (1.0 - smoothstep(1.18, 1.3, abs(q.x) + abs(q.y)));
  } else if (uStyle < 1.5) {
    // Act II: six-fold snowflake with branching arms and a central hexagon
    float arms = smoothstep(0.86, 0.985, abs(cos(a * 3.0 + uTime * 0.04)));
    f += arms * smoothstep(0.55, 0.95, r) * (1.0 - smoothstep(3.5, 3.75, r)) * 0.7;
    float branch = smoothstep(0.8, 0.97, abs(cos(a * 6.0 + 0.5236))) * smoothstep(1.9, 2.05, r) * (1.0 - smoothstep(2.95, 3.15, r)) * 0.42;
    f += branch;
    float hx = max(abs(p.x) * 0.8660254 + abs(p.y) * 0.5, abs(p.y));
    f += ring(hx, 0.92, 0.04) + ring(hx, 1.32, 0.02) * 0.6;
    float rime = step(0.62, fract((a - uTime * 0.02) * 36.0 / 6.2831853)) * smoothstep(3.6, 3.7, r) * (1.0 - smoothstep(3.95, 4.05, r)) * 0.55;
    f += rime;
  } else {
    // Act III: eight-tooth storm gear around an eight-point compass star and a zigzag bolt ring
    float gearBand = smoothstep(1.12, 1.26, r) * (1.0 - smoothstep(1.74, 1.88, r));
    float teeth = 0.5 + 0.5 * smoothstep(0.25, 0.85, cos(a * 8.0 + uTime * 0.08));
    f += gearBand * teeth * 0.8;
    float rays = smoothstep(0.88, 0.99, abs(cos(a * 4.0 + 0.785398))) * smoothstep(0.4, 0.78, r) * (1.0 - smoothstep(2.2, 2.42, r)) * 0.56;
    f += rays;
    float zig = abs(fract((a / 6.2831853) * 24.0 + (r - 3.0) * 0.28 + uTime * 0.04) - 0.5);
    f += (1.0 - smoothstep(0.03, 0.11, abs(zig - 0.25))) * smoothstep(2.62, 2.78, r) * (1.0 - smoothstep(3.28, 3.46, r)) * 0.36;
  }
  float pulse = 0.78 + 0.22 * sin(uTime * 1.3 + r * 0.6);
  float edge = 1.0 - smoothstep(5.5, 5.8, r);
  vec3 col = mix(uSigA, uSigB, smoothstep(3.6, 5.4, r));
  float alpha = clamp(f, 0.0, 1.4) * pulse * edge;
  if (alpha < 0.005) discard;
  gl_FragColor = vec4(col * alpha * 1.25, alpha);
}`,
    });
    this.sigilMat = sigilMat;
    const sigil = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 11.6), sigilMat);
    sigil.rotation.x = -Math.PI / 2; sigil.position.y = 0.024; sigil.renderOrder = 2; s.add(sigil);

    // outer floor runes: thin glowing arcs near the edge
    const arcMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.35, 0.55, 0.2), transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    for (let i = 0; i < 12; i++) {
      const arc = new THREE.Mesh(new THREE.RingGeometry(13.15, 13.24, 20, 1, i * Math.PI / 6 + 0.05, Math.PI / 6 - 0.16), arcMat);
      arc.rotation.x = -Math.PI / 2; arc.position.y = 0.02; s.add(arc);
    }

    // ---- pillars at the four collision points
    this.pillarGroup = new THREE.Group(); s.add(this.pillarGroup);
    for (let i = 0; i < PILLARS.length; i++) {
      const [px, pz] = PILLARS[i];
      const g = new THREE.Group(); g.position.set(px, 0, pz); g.rotation.y = i * 0.7;
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.34, 2.05), this.stoneMat); plinth.position.y = 0.17; plinth.castShadow = plinth.receiveShadow = true; g.add(plinth);
      const plinth2 = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.22, 1.74), this.stoneDark); plinth2.position.y = 0.44; plinth2.castShadow = true; g.add(plinth2);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.82, 3.25, 10, 3), this.stoneMat); shaft.position.y = 2.16; shaft.castShadow = shaft.receiveShadow = true; g.add(shaft);
      // fluting: eight thin raised ribs
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4 + 0.2;
        const flute = new THREE.Mesh(new THREE.BoxGeometry(0.13, 3.0, 0.16), this.stoneDark);
        flute.position.set(Math.sin(a) * 0.73, 2.16, Math.cos(a) * 0.73); flute.rotation.y = a; flute.castShadow = true; g.add(flute);
      }
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.3, 1.82), this.stoneMat); cap.position.y = 3.94; cap.castShadow = true; g.add(cap);
      const cap2 = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.2, 1.45), this.stoneDark); cap2.position.y = 4.18; cap2.castShadow = true; g.add(cap2);
      // broken crown: one tall shard and a short one
      const shard = new THREE.Mesh(new THREE.ConeGeometry(0.52, 1.15, 5), this.stoneDark); shard.position.set(0.16, 4.8, -0.08); shard.rotation.z = -0.12; shard.castShadow = true; g.add(shard);
      const shard2 = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.55, 4), this.stoneDark); shard2.position.set(-0.42, 4.52, 0.3); shard2.rotation.z = 0.25; g.add(shard2);
      // cool rune bands and a warm ember band
      const band1 = new THREE.Mesh(new THREE.TorusGeometry(0.80, 0.035, 6, 28), this.runeCool); band1.rotation.x = Math.PI / 2; band1.position.y = 1.0; g.add(band1);
      const band2 = new THREE.Mesh(new THREE.TorusGeometry(0.71, 0.03, 6, 28), this.runeCool); band2.rotation.x = Math.PI / 2; band2.position.y = 3.55; g.add(band2);
      const band3 = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.028, 6, 28), this.runeWarm); band3.rotation.x = Math.PI / 2; band3.position.y = 2.45; g.add(band3);
      // vertical glyph strip facing the centre
      const glyph = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 1.1), this.runeWarm);
      const ang = Math.atan2(-px, -pz);
      glyph.position.set(Math.sin(ang) * 0.85, 1.75, Math.cos(ang) * 0.85); glyph.rotation.y = ang; g.add(glyph);
      // per-pillar materials so a pillar can fade out when it blocks a boss
      const fadeA = this.stoneMat.clone(), fadeB = this.stoneDark.clone();
      fadeA.transparent = true; fadeB.transparent = true;
      g.traverse((o) => {
        if (!o.isMesh) return;
        if (o.material === this.stoneMat) o.material = fadeA;
        else if (o.material === this.stoneDark) o.material = fadeB;
      });
      g.userData.fadeMats = [fadeA, fadeB]; g.userData.fade = 1;
      this.pillarGroup.add(g);
    }

    // ---- braziers around the rim
    this.braziers = [];
    const BCOUNT = 8;
    for (let i = 0; i < BCOUNT; i++) {
      const a = (i + 0.5) * Math.PI * 2 / BCOUNT + 0.2;
      const g = new THREE.Group(); g.position.set(Math.cos(a) * 14.35, 0, Math.sin(a) * 14.35);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.68, 1.02, 8), this.stoneMat); base.position.y = 0.51; base.castShadow = base.receiveShadow = true; g.add(base);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.055, 6, 16), this.goldMat); collar.rotation.x = Math.PI / 2; collar.position.y = 1.02; g.add(collar);
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.46, 0.36, 12, 1, true), this.bronzeMat); bowl.position.y = 1.2; bowl.castShadow = true; g.add(bowl);
      const bowlIn = new THREE.Mesh(new THREE.CircleGeometry(0.76, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.25, 0.4, 0.08), toneMapped: false })); bowlIn.rotation.x = -Math.PI / 2; bowlIn.position.y = 1.33; g.add(bowlIn);
      const rimT = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.05, 6, 20), this.bronzeMat); rimT.rotation.x = Math.PI / 2; rimT.position.y = 1.38; g.add(rimT);
      const flames = [];
      for (let k = 0; k < 2; k++) {
        const fm = makeFlameMaterial(); fm.uniforms.uSeed.value = i * 1.7 + k * 0.6; fm.uniforms.uSpeed.value = 1.7 + (i % 3) * 0.12;
        const f = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 2.25), fm); f.position.y = 2.42; f.rotation.y = k * Math.PI / 2 + 0.4; f.renderOrder = 3; g.add(f); flames.push(f);
      }
      let light = null;
      if (i % 3 === 0) {
        light = new THREE.PointLight(0xff8638, 72, 18, 1.75); light.position.set(0, 2.35, 0); g.add(light);
        this.brazierLights.push({ light, base: 68, seed: i * 2.3 });
      }
      s.add(g); this.braziers.push({ group: g, flames, seed: i * 1.37 });
    }

    // ---- act-specific rim dressing: drowned pools, rime crystals, foundry vents
    this.actProps = [];
    {
      const poolMat = new THREE.MeshStandardMaterial({ color: 0x08222e, roughness: 0.16, metalness: 0.6, transparent: true, opacity: 0.92 });
      const iceMat = new THREE.MeshStandardMaterial({ color: 0xa8dcff, emissive: 0x1c6aa8, emissiveIntensity: 0.55, roughness: 0.12, metalness: 0.15, flatShading: true });
      const ventBody = new THREE.MeshStandardMaterial({ color: 0x2a1a14, roughness: 0.85, metalness: 0.3 });
      const ventGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 0.45, 0.1), toneMapped: false });
      const N = 12;
      for (let a = 0; a < 3; a++) {
        const g = new THREE.Group(); g.visible = false; s.add(g); this.actProps.push(g);
        for (let i = 0; i < N; i++) {
          const ang = (i + 0.5) * Math.PI * 2 / N + 0.15;
          const r = 11.9 + (i % 3) * 0.5;
          const x = Math.cos(ang) * r, z = Math.sin(ang) * r;
          const rot = ang * 2.3;
          const big = i % 3 === 0;
          if (a === 0) {
            const pool = new THREE.Mesh(new THREE.CircleGeometry((big ? 1.6 : 0.9) + (i % 3) * 0.28, 18), poolMat);
            pool.rotation.x = -Math.PI / 2; pool.position.set(x, 0.036, z); g.add(pool);
            const slab = new THREE.Mesh(new THREE.BoxGeometry(0.9 + (i % 2) * 0.5, 0.28, 0.42), this.stoneDark);
            slab.position.set(x + 0.5, 0.14, z - 0.3); slab.rotation.y = rot; slab.castShadow = true; g.add(slab);
            if (big) {
              // drowned ruin: a leaning broken arch fragment rising out of the pool
              const h1 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.3, 0.42), this.stoneDark);
              h1.position.set(x - 0.35, 1.15, z + 0.1); h1.rotation.z = 0.14; h1.rotation.y = rot; h1.castShadow = true; g.add(h1);
              const h2 = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.5, 0.36), this.stoneDark);
              h2.position.set(x + 0.42, 0.75, z - 0.12); h2.rotation.z = -0.2; h2.rotation.y = rot; h2.castShadow = true; g.add(h2);
              const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.26, 0.38), this.stoneDark);
              lintel.position.set(x + 0.02, 2.2, z - 0.02); lintel.rotation.z = 0.1; lintel.rotation.y = rot; lintel.castShadow = true; g.add(lintel);
            }
          } else if (a === 1) {
            for (let k = 0; k < (big ? 6 : 4); k++) {
              const h = (big ? 1.2 : 0.5) + ((i + k) % 4) * (big ? 0.7 : 0.35);
              const shard = new THREE.Mesh(new THREE.ConeGeometry(0.09 + (k % 2) * 0.06 + (big ? 0.12 : 0), h, 5), iceMat);
              shard.position.set(x + Math.cos(rot + k * 1.7) * (big ? 0.5 : 0.28), h / 2, z + Math.sin(rot + k * 1.7) * (big ? 0.5 : 0.28));
              shard.rotation.set(Math.sin(i + k) * 0.18, rot, Math.cos(i * 1.3 + k) * 0.18);
              g.add(shard);
            }
          } else {
            const grate = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.12, 10), ventBody);
            grate.position.set(x, 0.06, z); g.add(grate);
            const slot = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), ventGlow);
            slot.rotation.x = -Math.PI / 2; slot.position.set(x, 0.125, z); g.add(slot);
            const fin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.5, 0.8), ventBody);
            fin.position.set(x, 0.3, z); fin.rotation.y = rot; g.add(fin);
            if (big) {
              // foundry chimney with a glowing throat
              const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.5, 2.1, 8), ventBody);
              stack.position.set(x, 1.05, z); stack.castShadow = true; g.add(stack);
              const throat = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.26, 0.16, 10), ventGlow);
              throat.position.set(x, 2.14, z); g.add(throat);
              const band = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.035, 6, 14), this.goldMat);
              band.rotation.x = Math.PI / 2; band.position.set(x, 1.7, z); g.add(band);
              // glowing vent slots on the stack face so the furnace reads from the camera
              for (let k = 0; k < 3; k++) {
                const va = rot + k * Math.PI * 2 / 3;
                const slotV = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.55), ventGlow);
                slotV.position.set(x + Math.sin(va) * 0.42, 0.95, z + Math.cos(va) * 0.42);
                slotV.rotation.y = va; g.add(slotV);
              }
            }
          }
        }
      }
    }

    // ---- broken colosseum wall and tall pillars outside the ledge
    const wallR = 18.9;
    for (let i = 0; i < 34; i++) {
      const a = i * Math.PI * 2 / 34;
      // leave four broad stairs/gates at the diagonals
      const gate = Math.abs(Math.sin(a * 2 + 0.785398));
      if (gate < 0.26) continue;
      const da = Math.atan2(Math.sin(a - Math.PI / 4), Math.cos(a - Math.PI / 4));
      if (Math.abs(da) < 0.7) continue; // keep the camera side of the court uncluttered
      const h = 1.5 + (0.5 + 0.5 * Math.sin(i * 2.7 + 1.3)) * 1.75;
      const w = 2.7 + (i % 3) * 0.25;
      const block = new THREE.Mesh(new THREE.BoxGeometry(w, h, 1.05), i % 2 ? this.stoneMat : this.stoneDark);
      block.position.set(Math.cos(a) * wallR, h / 2 - 0.42, Math.sin(a) * wallR); block.rotation.y = -a + Math.PI / 2; s.add(block);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.18, 0.22, 1.26), this.stoneDark); cap.position.set(Math.cos(a) * wallR, h - 0.3, Math.sin(a) * wallR); cap.rotation.y = -a + Math.PI / 2; s.add(cap);
    }
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI * 2 / 10 + 0.3;
      const r = 17.9, h = 6.2 + (i % 3) * 1.6 + (i % 2) * 1.1;
      if (Math.abs(Math.atan2(Math.sin(a - Math.PI / 4), Math.cos(a - Math.PI / 4))) < 0.85) continue;
      const cg = new THREE.Group(); cg.position.set(Math.cos(a) * r, -0.45, Math.sin(a) * r); cg.rotation.y = -a;
      const pl = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.5, 1.55), this.stoneDark); pl.position.y = 0.25; cg.add(pl);
      const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.66, h, 9), this.stoneMat); sh.position.y = 0.5 + h / 2; cg.add(sh);
      const cp = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.3, 1.5), this.stoneDark); cp.position.y = 0.5 + h + 0.1; cg.add(cp);
      if (i % 2 === 0) { const rb = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.035, 6, 24), this.runeCool); rb.rotation.x = Math.PI / 2; rb.position.y = 0.5 + h * 0.72; cg.add(rb); }
      s.add(cg);
    }

    // ---- hanging banners on poles behind the wall
    const bannerTex = makeBannerTexture();
    const bannerMat = new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.9, metalness: 0.0, side: THREE.DoubleSide, emissive: 0x280508, emissiveIntensity: 0.55 });
    const bannerMatClones = [];
    for (const [a, r, h] of [[-2.36, 16.8, 9.4], [-0.8, 16.8, 9.0], [2.36, 16.8, 9.2], [Math.PI, 17.2, 9.8]]) {
      const g = new THREE.Group(); g.position.set(Math.cos(a) * r, 0, Math.sin(a) * r); g.rotation.y = -a + Math.PI / 2;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, h, 8), this.stoneDark); pole.position.y = h / 2 - 0.4; g.add(pole);
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.1, 6), this.goldMat); bar.rotation.z = Math.PI / 2; bar.position.set(0.6, h - 1.0, 0.15); g.add(bar);
      const bm = bannerMat.clone(); bm.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = { value: 0 }; sh.uniforms.uPhase = { value: a * 2.1 };
        bm.userData.shader = sh;
        sh.vertexShader = 'uniform float uTime; uniform float uPhase;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          float wy = (position.y + 1.7) / 3.4; float wave = sin(position.y * 2.1 + uTime * 1.5 + uPhase) * 0.16 * (0.25 + wy) + sin(position.y * 4.2 - uTime * 2.2 + uPhase * 1.7) * 0.045 * wy;
          transformed.z += wave; transformed.x += sin(position.y * 1.3 + uTime * 0.8 + uPhase) * 0.05 * wy;`);
      };
      bm.customProgramCacheKey = () => 'banner-sway';
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 3.4, 4, 12), bm); banner.position.set(0.95, h - 2.75, 0.2); g.add(banner);
      bannerMatClones.push(bm);
      s.add(g);
    }
    this.bannerMats = bannerMatClones;

    // ---- distant monoliths, broken arches and floating rocks
    const monoMat = new THREE.MeshStandardMaterial({ color: 0x18131f, roughness: 0.92, metalness: 0.1 });
    for (let i = 0; i < 11; i++) {
      const a = i * 2.399 + 0.6, r = 29 + (i % 4) * 5.5;
      const h = 9 + (i * 3.7 % 13), w = 2.2 + (i % 3) * 0.9;
      const g = new THREE.Group(); g.position.set(Math.cos(a) * r, -5 + (i % 3) * 1.2, Math.sin(a) * r); g.rotation.y = -a + (i % 2) * 0.5;
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * 0.72), monoMat); body.position.y = h / 2; g.add(body);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(w * 0.78, 2.2, 4), monoMat); cap.position.y = h + 1.1; cap.rotation.y = Math.PI / 4; g.add(cap);
      const slit = new THREE.Mesh(new THREE.PlaneGeometry(0.16, h * 0.55), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 0.42, 0.14), toneMapped: false }));
      slit.position.set(0, h * 0.52, w * 0.365); g.add(slit);
      s.add(g);
    }
    const archMat = new THREE.MeshStandardMaterial({ color: 0x17121d, roughness: 0.9, metalness: 0.1 });
    for (const [a, r, rad, rot] of [[-1.15, 38, 7.2, 0.1], [2.45, 41, 8.8, -0.25], [0.7, 44, 6.2, 0.2]]) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(rad, rad * 0.11, 8, 22, Math.PI * 0.72), archMat);
      arch.position.set(Math.cos(a) * r, -rad * 0.55, Math.sin(a) * r); arch.rotation.set(rot, -a + Math.PI / 2, 0.25); s.add(arch);
    }
    const rr = rng(4421);
    for (let i = 0; i < 9; i++) {
      const a = rr() * Math.PI * 2, r = 21 + rr() * 15, y = 4 + rr() * 9;
      const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45 + rr() * 0.95, 0), monoMat);
      rock.position.set(Math.cos(a) * r, y, Math.sin(a) * r); rock.rotation.set(rr() * 6, rr() * 6, rr() * 6);
      s.add(rock); this.floaters.push({ mesh: rock, y, phase: rr() * 6.28, amp: 0.3 + rr() * 0.5 });
    }

    // mist ring outside the court
    const mist = new THREE.Mesh(new THREE.PlaneGeometry(86, 86), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: { uTime: { value: 0 }, uMist: { value: new THREE.Color(1, 1, 1) }, uMistA: { value: new THREE.Color() }, uMistB: { value: new THREE.Color() } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `precision highp float; varying vec2 vUv; uniform float uTime; uniform vec3 uMist, uMistA, uMistB;
${NOISE_GLSL}
void main(){
  vec2 p = (vUv - 0.5) * 86.0; float r = length(p);
  float band = smoothstep(16.6, 21.0, r) * (1.0 - smoothstep(27.0, 39.0, r));
  float n = fbm(p * 0.11 + vec2(uTime * 0.022, uTime * 0.012));
  float n2 = fbm(p * 0.27 - vec2(uTime * 0.03, 0.0));
  float a = band * smoothstep(0.38, 0.78, n + n2 * 0.25) * 0.42;
  vec3 col = mix(uMistA, uMistB, smoothstep(0.35, 0.8, n2)) * uMist;
  if (a < 0.004) discard;
  gl_FragColor = vec4(col, a);
}`,
    }));
    mist.rotation.x = -Math.PI / 2; mist.position.y = 0.2; mist.renderOrder = 1; s.add(mist); this.mistMat = mist.material;

    // ground shadow overlay near the camera-facing rim to seat the arena in darkness
    // (kept intentionally simple; fog + sky do the heavy lifting)
    this._buildActStructures();
    this._buildBossDress();
  }

  /** Per-act architecture at the rim: moat and ruin piers, hexagonal rime floor with ice ribs, iron gear ring with molten channels. */
  _buildActStructures() {
    const s = this.scene;
    // angles sit midway between the eight braziers, on the far and side rim (camera side stays clear)
    const ANGLES = [2.55, 3.34, 4.13, 4.91, 5.70];
    const stoneA = this.stoneMat, stoneB = this.stoneDark;
    // ---- Act I: Drowned Court
    {
      const g = new THREE.Group(); g.visible = false; s.add(g); this.structGroups.push(g);
      const water = new THREE.Mesh(new THREE.RingGeometry(12.6, 13.5, 96, 1), new THREE.MeshStandardMaterial({ color: 0x06141c, roughness: 0.08, metalness: 0.72, emissive: 0x0a3340, emissiveIntensity: 0.55 }));
      water.rotation.x = -Math.PI / 2; water.position.y = 0.04; g.add(water);
      const kerbIn = new THREE.Mesh(new THREE.TorusGeometry(12.58, 0.06, 5, 110), stoneB); kerbIn.rotation.x = Math.PI / 2; kerbIn.position.y = 0.09; g.add(kerbIn);
      const kerbOut = new THREE.Mesh(new THREE.TorusGeometry(13.52, 0.07, 5, 110), stoneB); kerbOut.rotation.x = Math.PI / 2; kerbOut.position.y = 0.1; g.add(kerbOut);
      for (const a of ANGLES) {
        const ca = Math.cos(a), sa = Math.sin(a), x = ca * 13.05, z = sa * 13.05;
        const faceIn = Math.atan2(-ca, -sa);
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.62, 2.5, 0.62), stoneA);
        post.position.set(x, 1.25, z); post.rotation.set(0, faceIn, 0.05); post.castShadow = true; g.add(post);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.22, 0.8), stoneB);
        cap.position.set(x, 2.56, z); cap.rotation.set(0, faceIn, 0.05); cap.castShadow = true; g.add(cap);
        const slab = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.9, 0.34), stoneB);
        slab.position.set(x + Math.cos(a + 1.9) * 0.74, 0.86, z + Math.sin(a + 1.9) * 0.74);
        slab.rotation.set(0.3, a + 0.4, -0.24); slab.castShadow = true; g.add(slab);
        const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 1.3), this.runeCool);
        strip.position.set(x - ca * 0.34, 1.3, z - sa * 0.34); strip.rotation.y = faceIn; g.add(strip);
        const block = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.42, 0.72), stoneB);
        block.position.set(Math.cos(a - 0.36) * 13.1, 0.2, Math.sin(a - 0.36) * 13.1); block.rotation.set(0.1, a + 0.5, 0.2); block.castShadow = true; g.add(block);
        const ripple = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.6, 18), this.runeCool);
        ripple.rotation.x = -Math.PI / 2; ripple.position.set(x, 0.052, z); g.add(ripple);
      }
    }
    // ---- Act II: Rime Vaults
    {
      const g = new THREE.Group(); g.visible = false; s.add(g); this.structGroups.push(g);
      const iceGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.42, 0.92, 1.55), transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const iceSolid = new THREE.MeshStandardMaterial({ color: 0x9ed8ff, emissive: 0x1d76b8, emissiveIntensity: 0.85, roughness: 0.1, metalness: 0.15, flatShading: true });
      // faint hex inlay rings at the rim (separate, dimmer material: they must not out-shine the ice arches or telegraphs)
      const hexGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.16, 0.56, 1.02), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      for (const [r0, r1] of [[12.6, 12.67], [13.16, 13.22], [13.86, 13.9]]) {
        const hex = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 6, 1), hexGlow);
        hex.rotation.x = -Math.PI / 2; hex.rotation.z = Math.PI / 6; hex.position.y = 0.045; g.add(hex);
      }
      const innerHex = new THREE.Mesh(new THREE.RingGeometry(11.5, 11.54, 6, 1), hexGlow);
      innerHex.rotation.x = -Math.PI / 2; innerHex.rotation.z = Math.PI / 6; innerHex.position.y = 0.042; g.add(innerHex);
      for (const a of ANGLES) {
        const rib = new THREE.Group(); rib.position.set(Math.cos(a) * 13.55, 0.02, Math.sin(a) * 13.55); rib.rotation.y = -a + Math.PI / 2; rib.scale.set(1, 1.18, 1); g.add(rib);
        const arch = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.16, 6, 18, Math.PI), iceSolid); arch.castShadow = true; rib.add(arch);
        const arch2 = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.1, 5, 14, Math.PI), iceSolid); arch2.rotation.x = 0.3; arch2.position.z = 0.14; rib.add(arch2);
        const vein = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.038, 4, 18, Math.PI), iceGlow); vein.position.z = 0.18; rib.add(vein);
        for (const sx of [-1, 1]) {
          const base = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.05, 5), iceSolid);
          base.position.set(sx * 1.66, 0.52, 0.06); base.rotation.z = -sx * 0.16; base.castShadow = true; rib.add(base);
        }
      }
    }
    // ---- Act III: Storm Foundry
    {
      const g = new THREE.Group(); g.visible = false; s.add(g); this.structGroups.push(g);
      const iron = new THREE.MeshStandardMaterial({ color: 0x2a2228, roughness: 0.46, metalness: 0.85, emissive: 0x160a05, emissiveIntensity: 0.5 });
      const molten = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 0.52, 0.12), toneMapped: false });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(13.55, 0.15, 6, 86), iron); ring.rotation.x = Math.PI / 2; ring.position.y = 0.12; g.add(ring);
      const ring2 = new THREE.Mesh(new THREE.TorusGeometry(12.7, 0.07, 5, 86), iron); ring2.rotation.x = Math.PI / 2; ring2.position.y = 0.09; g.add(ring2);
      for (let k = 0; k < 24; k++) {
        const a = k * Math.PI * 2 / 24;
        let nearBrazier = false;
        for (let b = 0; b < 8; b++) { const ba = (b + 0.5) * Math.PI / 4 + 0.2; if (Math.abs(Math.atan2(Math.sin(a - ba), Math.cos(a - ba))) < 0.16) { nearBrazier = true; break; } }
        if (nearBrazier) continue;
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.44), iron);
        tooth.position.set(Math.cos(a) * 13.94, 0.12, Math.sin(a) * 13.94); tooth.rotation.y = Math.PI / 2 - a; g.add(tooth);
      }
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4 + 0.2 + 0.3927;
        const cg = new THREE.Group(); cg.position.set(Math.cos(a) * 13.35, 0.042, Math.sin(a) * 13.35); cg.rotation.y = Math.PI / 2 - a; g.add(cg);
        const casing = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.05, 2.0), iron); cg.add(casing);
        const core = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 1.78), molten); core.rotation.x = -Math.PI / 2; core.position.y = 0.036; cg.add(core);
      }
      for (const a of ANGLES) {
        const ca = Math.cos(a), sa = Math.sin(a);
        const py = new THREE.Group(); py.position.set(ca * 13.55, 0, sa * 13.55); py.rotation.y = Math.atan2(-ca, -sa); g.add(py);
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.36, 0.95), iron); base.position.y = 0.34; base.castShadow = true; py.add(base);
        const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.62, 2.3, 0.62), iron); shaft.position.y = 1.62; shaft.castShadow = true; py.add(shaft);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.2, 0.86), iron); cap.position.y = 2.84; py.add(cap);
        for (let k = 0; k < 3; k++) {
          const slot = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.34, 0.06), molten);
          slot.position.set(0, 0.92 + k * 0.62, 0.32); py.add(slot);
        }
        for (const sx of [-0.28, 0.28]) {
          const prong = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.8, 0.12), iron);
          prong.position.set(sx, 3.3, 0); prong.rotation.z = -sx * 0.55; py.add(prong);
        }
        const collar = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.05, 5, 4), this.goldMat);
        collar.rotation.x = Math.PI / 2; collar.rotation.z = Math.PI / 4; collar.position.y = 2.42; py.add(collar);
      }
    }
    // hidden until setTheme picks one
    for (const g of this.structGroups) g.visible = false;
  }

  /** Boss chamber dressing: eight rune obelisks and twin glowing rings around the rim, tinted per boss. */
  _buildBossDress() {
    const s = this.scene;
    const dress = new THREE.Group(); dress.visible = false; s.add(dress); this.bossDress = dress;
    this.bossDressMats = [];
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    ringMat.userData.baseOpacity = 0.85; ringMat.userData.phase = 0;
    const barMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    barMat.userData.baseOpacity = 0.7; barMat.userData.phase = 1.3;
    const bandMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.bossDressMats.push(ringMat, barMat, bandMat);
    const ringGroup = new THREE.Group(); dress.add(ringGroup); this.bossRuneRing = ringGroup;
    const outer = new THREE.Mesh(new THREE.TorusGeometry(12.25, 0.055, 6, 110), ringMat); outer.rotation.x = Math.PI / 2; outer.position.y = 0.075; ringGroup.add(outer);
    const inner = new THREE.Mesh(new THREE.TorusGeometry(11.55, 0.03, 5, 96), ringMat); inner.rotation.x = Math.PI / 2; inner.position.y = 0.07; ringGroup.add(inner);
    for (let k = 0; k < 24; k++) {
      const a = k * Math.PI * 2 / 24;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.02, 0.26), barMat);
      bar.position.set(Math.cos(a) * 12.46, 0.075, Math.sin(a) * 12.46); bar.rotation.y = Math.PI / 2 - a; ringGroup.add(bar);
    }
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 4;
      const diamond = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.02, 0.3), barMat);
      diamond.position.set(Math.cos(a) * 11.9, 0.075, Math.sin(a) * 11.9); diamond.rotation.y = Math.PI / 4 - a; ringGroup.add(diamond);
    }
    const obeliskMat = this.stoneDark.clone();
    for (let k = 0; k < 8; k++) {
      const a = 0.59 + Math.PI / 8 + k * Math.PI / 4;
      // camera-side corner stays open
      if (Math.abs(Math.atan2(Math.sin(a - Math.PI / 4), Math.cos(a - Math.PI / 4))) < 0.62) continue;
      const h = 2.9 + (k % 3) * 0.5;
      const ob = new THREE.Group(); ob.position.set(Math.cos(a) * 15.25, 0, Math.sin(a) * 15.25); ob.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a)); dress.add(ob);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.46, 0.82), obeliskMat); base.position.y = 0.4; base.castShadow = true; ob.add(base);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.34, h, 4), obeliskMat); shaft.position.y = 0.63 + h / 2; shaft.rotation.y = Math.PI / 4; shaft.castShadow = true; ob.add(shaft);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.56, 4), obeliskMat); tip.position.y = 0.63 + h + 0.28; tip.rotation.y = Math.PI / 4; ob.add(tip);
      for (let j = 0; j < 3; j++) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.07, 0.05), bandMat);
        band.position.set(0, 1.15 + j * 0.7, 0.3 - j * 0.02); ob.add(band);
      }
      const glyph = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.8), bandMat);
      glyph.position.set(-0.06, 2.0, 0.33); glyph.rotation.z = 0.5; ob.add(glyph);
    }
  }

  /** Reskin the court for an act: 0 Drowned Court, 1 Rime Vaults, 2 Storm Foundry. */
  setTheme(index) {
    const i = clampTheme(index);
    if (this.theme === i) return;
    this.theme = i;
    const t = THEMES[i];
    const su = this.skyMat.uniforms;
    setVec(su.uTop, t.skyTop); setVec(su.uMid, t.skyMid); setVec(su.uHor, t.skyHor); setVec(su.uGlow, t.glow);
    setVec(su.uCloudA, t.cloudA); setVec(su.uCloudB, t.cloudB);
    this.scene.background.setHex(t.bg); this.scene.fog.color.setHex(t.fog);
    this.hemi.color.setHex(t.hemiSky); this.hemi.groundColor.setHex(t.hemiGround); this.hemi.intensity = t.hemiInt;
    this.moon.color.setHex(t.moon); this.moon.intensity = t.moonInt;
    this.warmKey.color.setHex(t.warm); this.warmKey.intensity = t.warmInt;
    this.heroLight.color.setHex(t.hero);
    setVec(this.sigilMat.uniforms.uSigA, t.sigA); setVec(this.sigilMat.uniforms.uSigB, t.sigB);
    this.sigilMat.uniforms.uStyle.value = i;
    this.runeCoolBase = t.runeCool; this.runeWarmBase = t.runeWarm;
    const mu = this.mistMat.uniforms;
    setVec(mu.uMist, t.mist); setVec(mu.uMistA, t.mistA); setVec(mu.uMistB, t.mistB);
    this.floorMat.color.setHex(t.floorTint).multiplyScalar(1.18);
    this.stoneMat.color.setHex(t.stone); this.stoneDark.color.setHex(t.stoneDark);
    for (const b of this.braziers) {
      for (const f of b.flames) { const u = f.material.uniforms; if (u.uTint) setVec(u.uTint, t.flameTint); }
    }
    for (const l of this.brazierLights) { l.light.color.setHex(t.brazier); }
    this.bloom.strength = t.bloom;
    if (this.actProps) for (let k = 0; k < this.actProps.length; k++) this.actProps[k].visible = k === i;
    // per-act architecture and pillar proportions
    if (this.structGroups) for (let k = 0; k < this.structGroups.length; k++) this.structGroups[k].visible = k === i;
    if (this.pillarGroup) { const ph = [0.86, 1.12, 0.94][i]; for (const g of this.pillarGroup.children) g.scale.y = ph; }
    if (this.post) this.post.compositeMat.uniforms.uExposure.value = t.exposure;
  }

  /** Show the boss chamber dressing (8 obelisks + rune rings) tinted for boss kind 5/6/7; kind 0 hides it. */
  setBossPresent(kind) {
    const k = (kind | 0) >= 5 ? (kind | 0) : 0;
    if (this._bossKind === k) return;
    this._bossKind = k;
    if (!this.bossDress) return;
    this.bossDress.visible = k > 0;
    if (!k) return;
    const c = k === 5 ? [0.32, 1.2, 1.32] : k === 6 ? [1.05, 0.58, 1.78] : [1.72, 0.56, 0.16];
    for (const m of this.bossDressMats) m.color.setRGB(c[0], c[1], c[2]);
  }

  /** Compile and link every material up front (hidden FX, enemy rigs, shadows, post) under the boot overlay. */
  warmup() {
    const hidden = [];
    this.scene.traverse((o) => { if (o.visible === false) hidden.push(o); });
    try {
      this.renderer.compile(this.scene, this.camera);
      // Force one real draw with pooled actors/FX temporarily visible so the GPU driver
      // finishes linking every pipeline now instead of on the first cast or spawn.
      for (const o of hidden) o.visible = true;
      this.renderer.setRenderTarget(this.post.hdr);
      this.renderer.clear();
      this.renderer.render(this.scene, this.camera);
      this.renderer.setRenderTarget(null);
    } catch (e) { /* warmup is best-effort */ }
    for (const o of hidden) o.visible = false;
    try { this.render(); } catch (e) { /* ignore */ }
  }

  resize(w, h, dpr) {
    const p = this.post;
    this.cssW = w; this.cssH = h;
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    const bw = Math.max(2, Math.round(w * dpr)), bh = Math.max(2, Math.round(h * dpr));
    if (bw !== p.hdrW || bh !== p.hdrH) {
      p.hdr.setSize(bw, bh); p.hdrW = bw; p.hdrH = bh;
      const qw = Math.max(2, Math.ceil(bw / 4)), qh = Math.max(2, Math.ceil(bh / 4));
      p.bloomA.setSize(qw, qh); p.bloomB.setSize(qw, qh); p.bloomW = qw; p.bloomH = qh;
    }
    p.compositeMat.uniforms.uRes.value.set(w, h);
  }

  setQuality(q) {
    // q: 0 low (no shadows, softer bloom), 1 medium, 2 high
    this.quality = q;
    this.bloom.strength = q === 0 ? 0.72 : 0.95;
    this.renderer.shadowMap.enabled = q > 0;
    this.moon.castShadow = q > 0;
  }

  resetCamera() {
    this.cam.focus.set(0, 0.4, 0); this.cam.look.set(0, 0.4, 0); this.cam.shake = 0; this.cam.kick = 0; this.cam.menuT = 0;
    if (this.pillarGroup) for (const g of this.pillarGroup.children) {
      g.userData.fade = 1; const mats = g.userData.fadeMats; if (mats) for (const m of mats) m.opacity = 1;
    }
  }
  /** Fade pillars that sit between the camera and the active boss. */
  updateBossPillars(boss) {
    if (!this.pillarGroup) return;
    this.camera.updateMatrixWorld(true);
    for (const g of this.pillarGroup.children) {
      const mats = g.userData.fadeMats; if (!mats) continue;
      let target = 1;
      if (boss) {
        _pv1.set(g.position.x, 2.3, g.position.z); _pv2.set(boss.x, 2.3, boss.z);
        const dp = _pv1.distanceTo(this.camera.position), db = _pv2.distanceTo(this.camera.position);
        if (dp < db - 0.6) {
          _pv3.copy(_pv1).project(this.camera); _pv4.copy(_pv2).project(this.camera);
          if (Math.abs(_pv3.x - _pv4.x) < 0.17 && Math.abs(_pv3.y - _pv4.y) < 0.36) target = 0.24;
        }
      }
      const cur = g.userData.fade ?? 1;
      const next = cur + (target - cur) * 0.2;
      g.userData.fade = next;
      for (const m of mats) m.opacity = next;
    }
  }

  update(dt, time) {
    this.time = time;
    const t = time;
    this.skyMat.uniforms.uTime.value = t;
    this.sigilMat.uniforms.uTime.value = t;
    this.mistMat.uniforms.uTime.value = t;
    const pulse = 0.86 + 0.14 * Math.sin(t * 1.25);
    const rc = this.runeCoolBase || [0.22, 1.15, 1.15], rw = this.runeWarmBase || [1.6, 0.62, 0.2];
    if (this.runeCool) this.runeCool.color.setRGB(rc[0] * pulse, rc[1] * pulse, rc[2] * pulse);
    if (this.runeWarm) this.runeWarm.color.setRGB(rw[0] * (0.88 + 0.12 * Math.sin(t * 2.1)), rw[1] * pulse, rw[2] * pulse);
    for (const b of this.braziers) {
      for (const f of b.flames) { f.material.uniforms.uTime.value = t; }
    }
    for (const l of this.brazierLights) {
      const f = 0.82 + 0.13 * Math.sin(t * 9.2 + l.seed) + 0.07 * Math.sin(t * 23.0 + l.seed * 2.7);
      l.light.intensity = l.base * f;
    }
    for (const bm of this.bannerMats) {
      if (bm.userData.shader) bm.userData.shader.uniforms.uTime.value = t;
    }
    for (const f of this.floaters) {
      f.mesh.position.y = f.y + Math.sin(t * 0.32 + f.phase) * f.amp;
      f.mesh.rotation.y += dt * 0.05;
    }
    if (this.bossDress && this.bossDress.visible) {
      if (this.bossRuneRing) this.bossRuneRing.rotation.y = t * 0.12;
      for (const m of this.bossDressMats) {
        if (m.transparent) m.opacity = (m.userData.baseOpacity ?? 0.8) * (0.74 + 0.26 * Math.sin(t * 2.4 + (m.userData.phase || 0)));
      }
    }
  }

  /**
   * Update camera. mode 'menu' gives a slow breathing orbit; otherwise the
   * camera leans toward the player and adds shake/dash kick.
   */
  updateCamera(dt, px, pz, ax, az, mode, shake, dashKick, opts = {}) {
    const c = this.cam;
    const reduced = !!opts.reduced;
    c.t += dt;
    // each act frames the court from a slightly different yaw and distance (all inside the camera-side wall gap)
    const camAct = clampTheme(this.theme);
    const camYaw = CAM_YAW + [0.06, -0.06, 0.03][camAct], camDist = [30.5, 31.0, 31.5][camAct];
    let yaw = camYaw, dist = camDist * c.zoom, targetY = 0.55, fovBase = 32;
    let fx = px, fz = pz;
    if (mode === 'menu') {
      c.menuT += dt;
      yaw = camYaw + Math.sin(c.menuT * 0.13) * 0.075;
      dist = camDist * 1.17;
      fx = Math.sin(c.menuT * 0.17) * 0.5; fz = Math.cos(c.menuT * 0.12) * 0.4;
      targetY = 0.9;
    } else {
      fx = px + ax * 0.3; fz = pz + az * 0.3;
      dist = camDist * (c.zoom - Math.min(0.035, dashKick * 0.02));
      if (opts.boss) {
        // boss chamber: frame the player and the boss together, slightly tighter lens
        const bdx = opts.boss.x - fx, bdz = opts.boss.z - fz, bd = Math.hypot(bdx, bdz) || 1;
        const shift = Math.min(3.7, bd * 0.52);
        fx += bdx / bd * shift; fz += bdz / bd * shift;
        targetY += 1.05; dist *= 1.08; fovBase = 30;
      }
    }
    const k = 1 - Math.exp(-(mode === 'menu' ? 1.4 : 4.2) * dt);
    c.focus.x += (fx - c.focus.x) * k; c.focus.z += (fz - c.focus.z) * k; c.focus.y += (0.4 - c.focus.y) * k;
    c.look.x += (fx - c.look.x) * k; c.look.z += (fz - c.look.z) * k; c.look.y += (targetY - c.look.y) * k;
    // slow drift when idle so the court always feels alive
    const drift = mode === 'menu' ? 0 : 0.12;
    const ox = Math.sin(yaw) * Math.cos(0.745) * dist, oy = Math.sin(0.745) * dist, oz = Math.cos(yaw) * Math.cos(0.745) * dist;
    const sh = reduced ? shake * 0.25 : shake;
    const sx = Math.sin(c.t * 71.3) * 0.16 * sh + Math.sin(c.t * 37.1) * 0.09 * sh;
    const sz = Math.cos(c.t * 63.7) * 0.16 * sh;
    const sy = Math.sin(c.t * 89.1) * 0.12 * sh;
    this.camera.position.set(c.focus.x + ox + sx, targetY + 0.35 + oy + sy, c.focus.z + oz + sz);
    this.camera.lookAt(c.look.x + sx * 0.35 + Math.sin(c.t * 0.21) * drift, c.look.y, c.look.z + sz * 0.35 + Math.cos(c.t * 0.17) * drift);
    const targetFov = fovBase + (reduced ? 0 : Math.min(4.2, dashKick * 2.2));
    this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-8 * dt));
    this.camera.updateProjectionMatrix();
  }

  setGrade({ flash = 0, flashColor = null, hurt = 0, low = 0, aberration = 0.0016, blur = 0, time = 0 } = {}) {
    const u = this.post.compositeMat.uniforms;
    u.uTime.value = time; u.uFlash.value = flash; u.uHurt.value = hurt; u.uLow.value = low; u.uAberration.value = aberration; u.uBlur.value = blur;
    if (flashColor) u.uFlashColor.value.copy(flashColor);
  }

  render() {
    const r = this.renderer, p = this.post;
    r.setRenderTarget(p.hdr);
    r.clear();
    r.render(this.scene, this.camera);
    const bloomOn = this.bloom.enabled && this.bloom.strength > 0.001;
    if (bloomOn) {
      const quad = p.quad;
      p.prefilterMat.uniforms.uTexel.value.set(1 / p.hdrW, 1 / p.hdrH);
      p.prefilterMat.uniforms.uThreshold.value = this.bloom.threshold;
      quad.material = p.prefilterMat;
      r.setRenderTarget(p.bloomA); r.render(p.quadScene, p.quadCam);
      const bx = 1 / p.bloomW, by = 1 / p.bloomH;
      const blur = (src, dst, dx, dy) => { p.blurMat.uniforms.tSrc.value = src.texture; p.blurMat.uniforms.uDir.value.set(dx, dy); quad.material = p.blurMat; r.setRenderTarget(dst); r.render(p.quadScene, p.quadCam); };
      blur(p.bloomA, p.bloomB, bx, 0);
      blur(p.bloomB, p.bloomA, 0, by);
      blur(p.bloomA, p.bloomB, bx * 1.4, 0);
      blur(p.bloomB, p.bloomA, 0, by * 1.4);
    }
    const u = p.compositeMat.uniforms;
    u.tScene.value = p.hdr.texture; u.tBloom.value = p.bloomA.texture;
    u.uBloom.value = bloomOn ? this.bloom.strength : 0.0;
    p.quad.material = p.compositeMat;
    r.setRenderTarget(null);
    r.render(p.quadScene, p.quadCam);
  }
}
