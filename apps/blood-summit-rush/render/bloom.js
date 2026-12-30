// Source-only bloom pass: bright-pass + separable gaussian at quarter
// resolution. It writes no full-resolution buffer - the quarter-res result
// stays in `texture` and is added (in linear HDR, before tone mapping) by
// the final grade pass. That removes UnrealBloomPass's 5-mip chain and two
// extra full-screen passes (~5 ms/frame at 1.5x on Retina).
import * as THREE from "../vendor/three.module.js";
import { Pass, FullScreenQuad } from "../vendor/postprocessing/Pass.js";

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BRIGHT_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 uTexel;
  uniform float uThreshold;
  varying vec2 vUv;
  void main() {
    // 4-tap box downsample to quarter res, then a soft-knee bright pass so
    // only lights, glow and lit windows bloom - not whole snowfields.
    vec3 c = texture2D(tDiffuse, vUv + uTexel * vec2(-0.5, -0.5)).rgb
           + texture2D(tDiffuse, vUv + uTexel * vec2(0.5, -0.5)).rgb
           + texture2D(tDiffuse, vUv + uTexel * vec2(-0.5, 0.5)).rgb
           + texture2D(tDiffuse, vUv + uTexel * vec2(0.5, 0.5)).rgb;
    c *= 0.25;
    float br = max(c.r, max(c.g, c.b));
    float knee = uThreshold * 0.5 + 1e-4;
    float soft = clamp(br - uThreshold + knee, 0.0, 2.0 * knee);
    soft = soft * soft / (4.0 * knee);
    float contrib = max(soft, br - uThreshold) / max(br, 1e-4);
    gl_FragColor = vec4(min(c * contrib, vec3(24.0)), 1.0);
  }
`;

// 5-tap linear-sampled gaussian (offsets 1.3846 / 3.2308 texels).
const BLUR_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 uStep;
  varying vec2 vUv;
  void main() {
    vec3 c = texture2D(tDiffuse, vUv).rgb * 0.227027;
    c += (texture2D(tDiffuse, vUv + uStep * 1.384615).rgb
        + texture2D(tDiffuse, vUv - uStep * 1.384615).rgb) * 0.316216;
    c += (texture2D(tDiffuse, vUv + uStep * 3.230769).rgb
        + texture2D(tDiffuse, vUv - uStep * 3.230769).rgb) * 0.070270;
    gl_FragColor = vec4(c, 1.0);
  }
`;

export class BloomPass extends Pass {
  constructor(resolution = new THREE.Vector2(1280, 800), { strength = 0.55, threshold = 0.9, spread = 1.15, downscale = 4 } = {}) {
    super();
    this.needsSwap = false;
    this.strength = strength;
    this.threshold = threshold;
    this.spread = spread;
    this.downscale = downscale;
    this._w = Math.max(1, Math.round(resolution.x / downscale));
    this._h = Math.max(1, Math.round(resolution.y / downscale));

    const rtOpts = {
      type: THREE.HalfFloatType,
      depthBuffer: false,
      stencilBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    };
    this.rtA = new THREE.WebGLRenderTarget(this._w, this._h, rtOpts);
    this.rtB = new THREE.WebGLRenderTarget(this._w, this._h, rtOpts);

    const matOpts = { depthTest: false, depthWrite: false };
    this.brightMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uTexel: { value: new THREE.Vector2(1 / 1280, 1 / 800) },
        uThreshold: { value: threshold },
      },
      vertexShader: VERT,
      fragmentShader: BRIGHT_FRAG,
      ...matOpts,
    });
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uStep: { value: new THREE.Vector2(1 / this._w, 0) },
      },
      vertexShader: VERT,
      fragmentShader: BLUR_FRAG,
      ...matOpts,
    });
    this._quad = new FullScreenQuad(this.brightMat);
  }

  /** Quarter-res linear bloom texture, added by the grade pass. */
  get texture() {
    return this.rtA.texture;
  }

  setSize(width, height) {
    const w = Math.max(1, Math.round(width / this.downscale));
    const h = Math.max(1, Math.round(height / this.downscale));
    this._w = w;
    this._h = h;
    this.rtA.setSize(w, h);
    this.rtB.setSize(w, h);
  }

  render(renderer, _writeBuffer, readBuffer) {
    const oldAutoClear = renderer.autoClear;
    renderer.autoClear = false;

    // 1. bright pass + downsample to quarter res.
    this.brightMat.uniforms.tDiffuse.value = readBuffer.texture;
    this.brightMat.uniforms.uTexel.value.set(1 / Math.max(1, readBuffer.width), 1 / Math.max(1, readBuffer.height));
    this.brightMat.uniforms.uThreshold.value = this.threshold;
    this._quad.material = this.brightMat;
    renderer.setRenderTarget(this.rtA);
    this._quad.render(renderer);

    // 2. separable gaussian blur at quarter res (H then V).
    this._quad.material = this.blurMat;
    this.blurMat.uniforms.tDiffuse.value = this.rtA.texture;
    this.blurMat.uniforms.uStep.value.set(this.spread / this._w, 0);
    renderer.setRenderTarget(this.rtB);
    this._quad.render(renderer);
    this.blurMat.uniforms.tDiffuse.value = this.rtB.texture;
    this.blurMat.uniforms.uStep.value.set(0, this.spread / this._h);
    renderer.setRenderTarget(this.rtA);
    this._quad.render(renderer);

    renderer.autoClear = oldAutoClear;
  }

  dispose() {
    this.rtA.dispose();
    this.rtB.dispose();
    this.brightMat.dispose();
    this.blurMat.dispose();
    this._quad.dispose();
  }
}
