// SB-031 owns this file: core-only post-processing composer for SKYBOUND.
// Contract: docs/skybound-design.md (module table) + docs/backlog/items/SB-031.md
//
// USAGE (SB-032 wires this into main.js; main.js is untouched by this item):
//
//   import { createPost, defaultGrade } from "./post.js";
//
//   const post = createPost(renderer, scene, camera, { quality: "high" });
//   post.resize(innerWidth, innerHeight);
//
//   // in the frame loop, instead of renderer.render(scene, camera):
//   post.render(dt);
//
//   // on window resize:
//   post.resize(innerWidth, innerHeight);
//
//   // runtime grade tweaks (all keys optional, merged over the current grade):
//   post.setGrade({ bloomStrength: 0.7, aberration: 0.002, vignette: 0.35 });
//
//   // mobile tier: "high" | "medium" | "low" ("low" turns bloom + aberration off)
//   post.setQuality("low");
//
//   // teardown:
//   post.dispose();
//
// Design notes:
// - No three/examples imports. Every pass is a ShaderMaterial on one
//   full-screen quad (PlaneGeometry(2,2) + an ortho camera), so it works with
//   the vendored r187 core module alone.
// - The scene renders into a HalfFloat render target (linear light, MSAA on
//   the high tier). Bright pass -> separable 5-tap gaussian blur at two mips
//   (half + quarter) -> composite: ACES-ish grade, radial chromatic
//   aberration on the edges, vignette, animated film grain, sRGB encode.
// - Tone mapping is not applied while rendering into a render target in
//   r187, so the scene RT stays linear; the composite does the tone map once.
// - Everything is preallocated: render() only writes uniforms and switches
//   render targets. resize() is the only place that allocates (and disposes).
import * as THREE from "./three.module.min.js";

// Grade defaults tuned for SKYBOUND's bright pastel city: gentle bloom on
// the neon, a cool lift in the shadows, a soft vignette and light grain.
export const defaultGrade = {
  exposure: 1.10,        // linear exposure before the tone curve
  saturation: 1.07,      // 1 = untouched
  contrast: 1.02,        // applied after the ACES fit, around 0.5
  lift: 0.006,           // raises blacks; number = cool tint, or [r,g,b]
  vignette: 0.30,        // 0..1 corner darkening
  aberration: 0.0018,    // radial RGB split at the edges, in UV units
  bloomStrength: 0.55,   // composite weight of the two blurred mips
  bloomThreshold: 0.9,   // linear brightness where bloom starts
  bloomKnee: 0.45,       // soft threshold width
  grain: 0.03,           // animated film grain amplitude
};

// Quality tiers: pixel-ratio cap for the post targets, bloom chain and MSAA.
export const QUALITY_TIERS = {
  high:   { dprCap: 2,   bloom: "full",    aberration: true, msaa: 4 },
  medium: { dprCap: 1.5, bloom: "quarter", aberration: true, msaa: 2 },
  low:    { dprCap: 1,   bloom: "off",     aberration: false, msaa: 0 },
};

const _size = new THREE.Vector2();
const _buf = new THREE.Vector2();
const _liftColor = new THREE.Color();

const QUAD_VERT = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

// Soft-threshold bright pass (knee) at half resolution.
const BRIGHT_FRAG = /* glsl */`
uniform sampler2D tScene;
uniform float uThreshold;
uniform float uKnee;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tScene, vUv).rgb;
  float br = max(c.r, max(c.g, c.b));
  float knee = max(uKnee, 1e-4);
  float soft = clamp(br - uThreshold + knee, 0.0, 2.0 * knee);
  soft = soft * soft / (4.0 * knee);
  float contrib = max(soft, br - uThreshold) / max(br, 1e-4);
  gl_FragColor = vec4(c * contrib, 1.0);
}`;

// 5-tap gaussian (linear-sampling weights). uDir is one texel in UV units.
const BLUR_FRAG = /* glsl */`
uniform sampler2D tDiffuse;
uniform vec2 uDir;
varying vec2 vUv;
void main() {
  vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.227027;
  sum += texture2D(tDiffuse, vUv + uDir * 1.384615).rgb * 0.316216;
  sum += texture2D(tDiffuse, vUv - uDir * 1.384615).rgb * 0.316216;
  sum += texture2D(tDiffuse, vUv + uDir * 3.230769).rgb * 0.070270;
  sum += texture2D(tDiffuse, vUv - uDir * 3.230769).rgb * 0.070270;
  gl_FragColor = vec4(sum, 1.0);
}`;

// 4-tap box downsample (half -> quarter).
const DOWN_FRAG = /* glsl */`
uniform sampler2D tDiffuse;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tDiffuse, vUv + uTexel * vec2(-0.5, -0.5)).rgb;
  c += texture2D(tDiffuse, vUv + uTexel * vec2(0.5, -0.5)).rgb;
  c += texture2D(tDiffuse, vUv + uTexel * vec2(-0.5, 0.5)).rgb;
  c += texture2D(tDiffuse, vUv + uTexel * vec2(0.5, 0.5)).rgb;
  gl_FragColor = vec4(c * 0.25, 1.0);
}`;

const COMPOSITE_FRAG = /* glsl */`
uniform sampler2D tScene;
uniform sampler2D tBloomHalf;
uniform sampler2D tBloomQuarter;
uniform vec2 uResolution;
uniform float uTime;
uniform float uExposure;
uniform float uSaturation;
uniform float uContrast;
uniform float uVignette;
uniform float uAberration;
uniform float uBloomStrength;
uniform float uGrain;
uniform float uReduced;
uniform vec3 uLift;
varying vec2 vUv;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

// Narkowicz 2015 ACES fit: cheap, hue-stable, filmic shoulder.
vec3 acesFilm(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

vec3 linearToSRGB(vec3 c) {
  c = max(c, vec3(0.0));
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec2 uv = vUv;
  vec2 d = uv - 0.5;
  float r2 = dot(d, d);

  // Chromatic aberration grows toward the edges (zero-ish in the center).
  vec2 off = d * uAberration * (0.25 + 3.0 * r2);
  vec3 col;
  col.r = texture2D(tScene, uv + off).r;
  col.g = texture2D(tScene, uv).g;
  col.b = texture2D(tScene, uv - off).b;

  vec3 bloom = texture2D(tBloomHalf, uv).rgb * 0.55 +
               texture2D(tBloomQuarter, uv).rgb * 0.85;
  col += bloom * uBloomStrength;

  col *= uExposure;

  float luma = dot(col, LUMA);
  col += uLift * (1.0 - smoothstep(0.0, 0.6, luma));
  col = mix(vec3(luma), col, uSaturation);

  col = acesFilm(col);
  col = (col - 0.5) * uContrast + 0.5;
  col = max(col, vec3(0.0));

  float vig = smoothstep(0.32, 0.95, length(d) * 1.12);
  col *= 1.0 - uVignette * vig;

  col = linearToSRGB(col);

  // Animated film grain (frozen + attenuated under reduced motion).
  float n = hash12(uv * uResolution + vec2(uTime * 61.7, uTime * 37.9));
  col += (n - 0.5) * uGrain * mix(1.0, 0.35, uReduced);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

function makeMaterial(frag, uniforms) {
  return new THREE.ShaderMaterial({
    vertexShader: QUAD_VERT,
    fragmentShader: frag,
    uniforms,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
}

function makeTarget(w, h, opts = {}) {
  const rt = new THREE.WebGLRenderTarget(w, h, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer: !!opts.depth,
    stencilBuffer: false,
    type: opts.type || THREE.UnsignedByteType,
    samples: opts.samples || 0,
  });
  rt.texture.generateMipmaps = false;
  return rt;
}

export class Post {
  constructor(renderer, scene, camera, opts = {}) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.enabled = true;
    this._autoResize = opts.autoResize !== false;

    this.quality = QUALITY_TIERS[opts.quality] ? opts.quality : "high";
    this._tier = QUALITY_TIERS[this.quality];
    this._dprCap = Number.isFinite(opts.pixelRatio) ? opts.pixelRatio : this._tier.dprCap;

    this.grade = Object.assign({}, defaultGrade, opts.grade || {});
    this._reduced = opts.reducedMotion !== undefined
      ? !!opts.reducedMotion
      : (typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? !!window.matchMedia("(prefers-reduced-motion: reduce)").matches : false);

    this._time = 0;
    this._lastNow = 0;
    this._cssW = 0; this._cssH = 0;
    this.pixelWidth = 0; this.pixelHeight = 0;

    // Full-screen quad (one mesh, materials swapped per pass).
    this._quadScene = new THREE.Scene();
    this._quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this._quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this._quad.frustumCulled = false;
    this._quadScene.add(this._quad);

    this._brightMat = makeMaterial(BRIGHT_FRAG, {
      tScene: { value: null },
      uThreshold: { value: this.grade.bloomThreshold },
      uKnee: { value: this.grade.bloomKnee },
    });
    this._blurMat = makeMaterial(BLUR_FRAG, {
      tDiffuse: { value: null },
      uDir: { value: new THREE.Vector2(0, 0) },
    });
    this._downMat = makeMaterial(DOWN_FRAG, {
      tDiffuse: { value: null },
      uTexel: { value: new THREE.Vector2(0, 0) },
    });
    this._compositeMat = makeMaterial(COMPOSITE_FRAG, {
      tScene: { value: null },
      tBloomHalf: { value: null },
      tBloomQuarter: { value: null },
      uResolution: { value: new THREE.Vector2(1, 1) },
      uTime: { value: 0 },
      uExposure: { value: this.grade.exposure },
      uSaturation: { value: this.grade.saturation },
      uContrast: { value: this.grade.contrast },
      uVignette: { value: this.grade.vignette },
      uAberration: { value: this.grade.aberration },
      uBloomStrength: { value: this.grade.bloomStrength },
      uGrain: { value: this.grade.grain },
      uReduced: { value: this._reduced ? 1 : 0 },
      uLift: { value: new THREE.Vector3(0, 0, 0) },
    });

    // HalfFloat keeps HDR highlights for the bloom threshold; fall back to
    // 8-bit when the context cannot render to float targets.
    const caps = renderer.capabilities;
    this._canHalf = !!(caps && (caps.isWebGL2 ||
      renderer.extensions.has("EXT_color_buffer_half_float") ||
      renderer.extensions.has("EXT_color_buffer_float")));
    this._rtType = this._canHalf ? THREE.HalfFloatType : THREE.UnsignedByteType;

    this._rtScene = null; this._halfA = null; this._halfB = null;
    this._quarterA = null; this._quarterB = null;

    this._applyGradeUniforms();
    this._alloc();
  }

  // CSS pixels; internal targets are capped by the quality tier's pixel ratio.
  resize(w, h) {
    w = Math.max(1, Math.round(w || 1));
    h = Math.max(1, Math.round(h || 1));
    this._cssW = w; this._cssH = h;
    const dpr = Math.min(this.renderer.getPixelRatio() || 1, this._dprCap);
    const pw = Math.max(2, Math.round(w * dpr));
    const ph = Math.max(2, Math.round(h * dpr));
    if (pw === this.pixelWidth && ph === this.pixelHeight) return this;
    this.pixelWidth = pw; this.pixelHeight = ph;
    this._alloc();
    return this;
  }

  _alloc() {
    const pw = this.pixelWidth || 2, ph = this.pixelHeight || 2;
    const dispose = (rt) => { if (rt) rt.dispose(); };
    dispose(this._rtScene); dispose(this._halfA); dispose(this._halfB);
    dispose(this._quarterA); dispose(this._quarterB);

    this._rtScene = makeTarget(pw, ph, {
      depth: true, type: this._rtType, samples: this._tier.msaa,
    });
    const hw = Math.max(1, pw >> 1), hh = Math.max(1, ph >> 1);
    const qw = Math.max(1, pw >> 2), qh = Math.max(1, ph >> 2);
    this._halfA = makeTarget(hw, hh, { type: this._rtType });
    this._halfB = makeTarget(hw, hh, { type: this._rtType });
    this._quarterA = makeTarget(qw, qh, { type: this._rtType });
    this._quarterB = makeTarget(qw, qh, { type: this._rtType });

    this._compositeMat.uniforms.uResolution.value.set(pw, ph);
  }

  // Keep targets in step with the renderer without requiring main to call
  // resize() every frame (a cheap comparison, no allocation).
  _syncSize() {
    this.renderer.getSize(_size);
    const dpr = Math.min(this.renderer.getPixelRatio() || 1, this._dprCap);
    const pw = Math.max(2, Math.round(_size.x * dpr));
    const ph = Math.max(2, Math.round(_size.y * dpr));
    if (pw !== this.pixelWidth || ph !== this.pixelHeight || _size.x !== this._cssW || _size.y !== this._cssH) {
      this._cssW = Math.round(_size.x); this._cssH = Math.round(_size.y);
      this.pixelWidth = pw; this.pixelHeight = ph;
      this._alloc();
    }
  }

  setGrade(partial = {}) {
    for (const k of Object.keys(partial)) {
      if (partial[k] !== undefined) this.grade[k] = partial[k];
    }
    this._applyGradeUniforms();
    return this;
  }

  _applyGradeUniforms() {
    const g = this.grade;
    const u = this._compositeMat.uniforms;
    u.uExposure.value = g.exposure;
    u.uSaturation.value = g.saturation;
    u.uContrast.value = g.contrast;
    u.uVignette.value = g.vignette;
    u.uAberration.value = this._tier.aberration ? g.aberration : 0;
    u.uBloomStrength.value = g.bloomStrength;
    u.uGrain.value = g.grain;
    u.uReduced.value = this._reduced ? 1 : 0;
    if (typeof g.lift === "number") _liftColor.setRGB(0.55, 0.72, 1.0).multiplyScalar(g.lift);
    else if (Array.isArray(g.lift)) _liftColor.setRGB(g.lift[0] || 0, g.lift[1] || 0, g.lift[2] || 0);
    else if (g.lift && g.lift.isColor) _liftColor.copy(g.lift);
    else _liftColor.setRGB(0, 0, 0);
    u.uLift.value.set(_liftColor.r, _liftColor.g, _liftColor.b);
    this._brightMat.uniforms.uThreshold.value = g.bloomThreshold;
    this._brightMat.uniforms.uKnee.value = g.bloomKnee;
  }

  // Accessibility: freeze and soften the grain (the in-game settings panel can
  // call this alongside fx.reducedMotion).
  setReducedMotion(on) {
    this._reduced = !!on;
    this._compositeMat.uniforms.uReduced.value = this._reduced ? 1 : 0;
    return this;
  }

  setQuality(name) {    if (!QUALITY_TIERS[name]) return this;
    this.quality = name;
    this._tier = QUALITY_TIERS[name];
    this._dprCap = this._tier.dprCap;
    this._applyGradeUniforms();
    // Re-evaluate the pixel-ratio cap even at the same CSS size.
    this.resize(this._cssW || 1, this._cssH || 1);
    return this;
  }

  _advance(dt) {
    if (this._reduced) return;   // grain freezes under reduced motion
    let step = dt;
    if (!Number.isFinite(step)) {
      const now = (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000;
      step = this._lastNow ? Math.min(0.1, now - this._lastNow) : 1 / 60;
      this._lastNow = now;
    }
    this._time += Math.min(Math.max(step, 0), 0.1);
    this._compositeMat.uniforms.uTime.value = this._time;
  }

  _pass(material, target) {
    this._quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this._quadScene, this._quadCam);
  }

  render(dt) {
    const r = this.renderer;
    if (!this.enabled) { r.render(this.scene, this.camera); return this; }
    if (this._autoResize) this._syncSize();
    this._advance(dt);

    const prev = r.getRenderTarget();
    r.setRenderTarget(this._rtScene);
    r.render(this.scene, this.camera);

    const tier = this._tier;
    const bloom = tier.bloom !== "off" && this.grade.bloomStrength > 0.001;
    if (bloom) {
      const bm = this._brightMat.uniforms;
      bm.tScene.value = this._rtScene.texture;
      this._pass(this._brightMat, this._halfA);

      const blur = this._blurMat.uniforms;
      blur.tDiffuse.value = this._halfA.texture;
      blur.uDir.value.set(1 / this._halfA.width, 0);
      this._pass(this._blurMat, this._halfB);
      blur.tDiffuse.value = this._halfB.texture;
      blur.uDir.value.set(0, 1 / this._halfB.height);
      this._pass(this._blurMat, this._halfA);

      if (tier.bloom === "full") {
        const down = this._downMat.uniforms;
        down.tDiffuse.value = this._halfA.texture;
        down.uTexel.value.set(1 / this._halfA.width, 1 / this._halfA.height);
        this._pass(this._downMat, this._quarterA);

        blur.tDiffuse.value = this._quarterA.texture;
        blur.uDir.value.set(1 / this._quarterA.width, 0);
        this._pass(this._blurMat, this._quarterB);
        blur.tDiffuse.value = this._quarterB.texture;
        blur.uDir.value.set(0, 1 / this._quarterB.height);
        this._pass(this._blurMat, this._quarterA);
      }
    }

    const cu = this._compositeMat.uniforms;
    cu.tScene.value = this._rtScene.texture;
    cu.tBloomHalf.value = bloom ? this._halfA.texture : this._rtScene.texture;
    cu.tBloomQuarter.value = bloom && tier.bloom === "full" ? this._quarterA.texture : this._rtScene.texture;
    cu.uBloomStrength.value = bloom ? this.grade.bloomStrength : 0;

    r.setRenderTarget(prev);
    this._quad.material = this._compositeMat;
    r.render(this._quadScene, this._quadCam);
    return this;
  }

  dispose() {
    for (const rt of [this._rtScene, this._halfA, this._halfB, this._quarterA, this._quarterB]) {
      if (rt) rt.dispose();
    }
    this._rtScene = this._halfA = this._halfB = this._quarterA = this._quarterB = null;
    this._brightMat.dispose(); this._blurMat.dispose();
    this._downMat.dispose(); this._compositeMat.dispose();
    this._quad.geometry.dispose();
    this.enabled = false;
  }
}

export function createPost(renderer, scene, camera, opts = {}) {
  return new Post(renderer, scene, camera, opts);
}
