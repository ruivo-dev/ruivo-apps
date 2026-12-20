// SB-047 owns this file (SB-031 built it, SB-033 made v2): core-only
// post-processing composer for SKYBOUND. Contract: docs/skybound-design.md
// (module table) + docs/backlog/items/SB-031.md (original) + SB-033.md (v2) +
// SB-047.md (v3: photo filters, letterbox, FXAA-lite).
//
// USAGE (wired into main.js by SB-032):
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
//   // SB-047 photo filters (grade-only: switching NEVER reallocates targets):
//   post.setFilter("noir");   // "neon" | "noir" | "sunset" | "storm" | "clean"
//   post.setFilter(null);     // back to the unfiltered grade
//
//   // SB-047 letterbox: black bars for a target aspect in the composite pass
//   // (no extra draw call). 0 turns it off. UI hiding is main's job.
//   post.setLetterbox(2.39);
//
//   // SB-047 FXAA-lite: constructor option, off by default. setAA toggles it
//   // at runtime (only the AA target is rebuilt, on an actual change).
//   // createPost(renderer, scene, camera, { aa: "fxaa" });
//
//   // runtime tier switching (SB-033): targets are reallocated ONLY when the
//   // tier actually changes; calling it with the current tier is a no-op.
//   post.setQuality("low");   // "high" | "medium" | "low" ("low" = no bloom/aberration)
//
//   // QA/debug snapshot (SB-033):
//   post.getStats(); // { tier, width, height, bloom, passes, drawCalls, bytes, ... }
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
//   render targets. resize()/setQuality() are the only places that allocate
//   (and they always dispose the targets they replace).
// - Memory (SB-033): each tier caps the scene target at maxPixels so a DPR 2
//   retina canvas cannot balloon the MSAA HalfFloat buffers (a 2560x1600
//   scene target at 4x MSAA + depth is ~188 MiB; the 1.44 Mpx cap bounds the
//   whole chain to ~73 MiB). Pixel-budget math is in _estimateBytes().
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
// maxPixels caps the scene target (and therefore every mip derived from it):
// at 4x MSAA a HalfFloat RGBA scene target costs 32 B/px color + 16 B/px depth,
// so 1.44 Mpx is ~66 MiB worst case for the scene plus ~7 MiB of bloom mips.
// Mobile runs the renderer at DPR <= 1.5 (0.74 Mpx on a 390x844 phone = ~37 MiB);
// the cap only bites on DPR 2 retina desktops/tablets, where it turns a 207 MiB
// chain into 73 MiB.
export const QUALITY_TIERS = {
  high:   { dprCap: 2,   bloom: "full",    aberration: true, msaa: 4, maxPixels: 1440000 },
  medium: { dprCap: 1.5, bloom: "quarter", aberration: true, msaa: 2, maxPixels: 921600 },
  low:    { dprCap: 1,   bloom: "off",     aberration: false, msaa: 0, maxPixels: 518400 },
};

// SB-047 photo filters. Each preset is a partial grade merged over the base
// grade (what setGrade wrote), so switching filters is grade-uniform-only:
// no render target is touched. FILTERS is the data the photo-mode UI (SB-044)
// lists; `grade` keys are the same ones defaultGrade documents.
//   neon   punchy contrast + slight magenta lift
//   noir   desaturate + vignette up + grain up
//   sunset warm lift, soft bloom
//   storm  cool shadows, aberration up, exposure down 0.1
//   clean  neutral (the default look)
export const FILTERS = Object.freeze([
  {
    id: "neon",
    label: "Neon",
    grade: {
      exposure: 1.12, saturation: 1.30, contrast: 1.24,
      lift: [0.022, 0.004, 0.020], vignette: 0.30, aberration: 0.0028,
      bloomStrength: 0.72, bloomThreshold: 0.85, grain: 0.032,
    },
  },
  {
    id: "noir",
    label: "Noir",
    grade: {
      exposure: 1.06, saturation: 0.14, contrast: 1.20,
      lift: [0.004, 0.004, 0.006], vignette: 0.62, aberration: 0.0008,
      bloomStrength: 0.34, grain: 0.095,
    },
  },
  {
    id: "sunset",
    label: "Sunset",
    grade: {
      exposure: 1.16, saturation: 1.12, contrast: 1.0,
      lift: [0.055, 0.026, 0.008], vignette: 0.22, aberration: 0.0020,
      bloomStrength: 0.78, bloomThreshold: 0.78, bloomKnee: 0.62, grain: 0.028,
    },
  },
  {
    id: "storm",
    label: "Storm",
    grade: {
      exposure: 1.00, saturation: 0.90, contrast: 1.09,
      lift: [0.0, 0.012, 0.032], vignette: 0.40, aberration: 0.0044,
      bloomStrength: 0.6, grain: 0.048,
    },
  },
  {
    id: "clean",
    label: "Clean",
    grade: Object.freeze({ ...defaultGrade }),
  },
]);
const FILTER_BY_ID = Object.create(null);
for (const f of FILTERS) FILTER_BY_ID[f.id] = f;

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
uniform vec2 uBar;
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

  // SB-047 letterbox: hard black bars for a target aspect. uBar is the
  // fraction of width/height hidden on each side (0,0 when off), so this is
  // free inside the composite quad - no extra draw call.
  vec2 barMask = step(uBar, uv) * step(uBar, 1.0 - uv);
  col *= barMask.x * barMask.y;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

// SB-047 FXAA-lite (console variant: 5 luma taps + 4 blend taps). Runs as an
// optional final pass on the composited LDR image; it only blends along
// detected edges and clamps to the local luma range, so bloom gradients are
// not smeared. uBar repeats the letterbox mask so bars stay pure black.
const FXAA_FRAG = /* glsl */`
uniform sampler2D tDiffuse;
uniform vec2 uTexel;
uniform vec2 uBar;
varying vec2 vUv;

float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

void main() {
  vec2 uv = vUv;
  vec3 rgbM = texture2D(tDiffuse, uv).rgb;

  float lM  = luma(rgbM);
  float lNW = luma(texture2D(tDiffuse, uv + vec2(-uTexel.x,  uTexel.y)).rgb);
  float lNE = luma(texture2D(tDiffuse, uv + vec2( uTexel.x,  uTexel.y)).rgb);
  float lSW = luma(texture2D(tDiffuse, uv + vec2(-uTexel.x, -uTexel.y)).rgb);
  float lSE = luma(texture2D(tDiffuse, uv + vec2( uTexel.x, -uTexel.y)).rgb);

  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));

  // Edge direction from the diagonal luma gradient, scaled to a small
  // texel-space step and clamped so one hot pixel cannot smear the frame.
  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
  float dirReduce = max((lNW + lNE + lSW + lSE) * 0.03125, 1.0 / 128.0);
  float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = clamp(dir * rcpDirMin, vec2(-8.0), vec2(8.0)) * uTexel;

  vec3 rgbA = 0.5 * (
    texture2D(tDiffuse, uv + dir * (1.0 / 3.0 - 0.5)).rgb +
    texture2D(tDiffuse, uv + dir * (2.0 / 3.0 - 0.5)).rgb);
  vec3 rgbB = rgbA * 0.5 + 0.25 * (
    texture2D(tDiffuse, uv + dir * -0.5).rgb +
    texture2D(tDiffuse, uv + dir *  0.5).rgb);

  float lB = luma(rgbB);
  vec3 rgb = (lB < lMin || lB > lMax) ? rgbA : rgbB;

  vec2 barMask = step(uBar, uv) * step(uBar, 1.0 - uv);
  gl_FragColor = vec4(rgb * barMask.x * barMask.y, 1.0);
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
    // SB-047: the unfiltered grade is kept separately so a photo filter can
    // never compound and setFilter(null) restores exactly what setGrade wrote.
    this._baseGrade = Object.assign({}, this.grade);
    this.filter = null;
    this.letterbox = 0;      // target aspect for black bars; 0 = off
    this.aa = opts.aa === "fxaa" ? "fxaa" : "none"; // FXAA-lite is opt-in
    this._bar = new THREE.Vector2(0, 0);
    this._reduced = opts.reducedMotion !== undefined
      ? !!opts.reducedMotion
      : (typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? !!window.matchMedia("(prefers-reduced-motion: reduce)").matches : false);

    this._time = 0;
    this._lastNow = 0;
    this._cssW = 0; this._cssH = 0;
    this.pixelWidth = 0; this.pixelHeight = 0;
    // SB-033 QA counters: allocs proves setQuality only reallocates on an
    // actual tier change; passes/drawCalls/bloom describe the last frame.
    this._allocCount = 0;
    this._lastPasses = 0;
    this._lastDrawCalls = 0;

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
      uBar: { value: this._bar }, // shared with the FXAA pass: one update, both
    });
    this._aaMat = makeMaterial(FXAA_FRAG, {
      tDiffuse: { value: null },
      uTexel: { value: new THREE.Vector2(1, 1) },
      uBar: { value: this._bar },
    });

    // HalfFloat keeps HDR highlights for the bloom threshold; fall back to
    // 8-bit when the context cannot render to float targets.
    const caps = renderer.capabilities;
    this._canHalf = !!(caps && (caps.isWebGL2 ||
      renderer.extensions.has("EXT_color_buffer_half_float") ||
      renderer.extensions.has("EXT_color_buffer_float")));
    this._rtType = this._canHalf ? THREE.HalfFloatType : THREE.UnsignedByteType;

    this._rtScene = null; this._halfA = null; this._halfB = null;
    this._quarterA = null; this._quarterB = null; this._aaTarget = null;

    this._applyGradeUniforms();
    this._alloc();
  }

  // CSS pixels; internal targets are capped by the quality tier's pixel ratio
  // and its maxPixels budget (SB-033).
  resize(w, h) {
    w = Math.max(1, Math.round(w || 1));
    h = Math.max(1, Math.round(h || 1));
    this._cssW = w; this._cssH = h;
    const [pw, ph] = this._computeSize(w, h);
    if (pw === this.pixelWidth && ph === this.pixelHeight) return this;
    this.pixelWidth = pw; this.pixelHeight = ph;
    this._alloc();
    return this;
  }

  // The one place that turns CSS size + tier into target pixels: pixel ratio is
  // clamped by the tier's dprCap, then the result is scaled down to maxPixels.
  _computeSize(cssW, cssH) {
    const dpr = Math.min(this.renderer.getPixelRatio() || 1, this._dprCap);
    let pw = Math.max(2, Math.round(Math.max(1, cssW) * dpr));
    let ph = Math.max(2, Math.round(Math.max(1, cssH) * dpr));
    const maxPx = this._tier.maxPixels || 0;
    if (maxPx > 0 && pw * ph > maxPx) {
      const s = Math.sqrt(maxPx / (pw * ph));
      pw = Math.max(2, Math.floor(pw * s));
      ph = Math.max(2, Math.floor(ph * s));
    }
    return [pw, ph];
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
    this._updateLetterboxUniforms();
    this._setAATarget();
    this._allocCount++;
  }

  // SB-047: letterbox math lives on the CPU: given the target aspect and the
  // canvas pixel aspect, hide the excess on the wide or tall axis. uBar is a
  // fraction per side, consumed by both the composite and FXAA shaders.
  _updateLetterboxUniforms() {
    const target = this.letterbox > 0 ? this.letterbox : 0;
    const pw = this.pixelWidth || 0, ph = this.pixelHeight || 0;
    if (!target || pw <= 0 || ph <= 0) {
      this._bar.set(0, 0);
    } else {
      const canvasAspect = pw / ph;
      if (canvasAspect > target) this._bar.set((1 - target / canvasAspect) / 2, 0);
      else this._bar.set(0, (1 - canvasAspect / target) / 2);
    }
  }

  // SB-047: the FXAA pass needs one LDR full-res target. It only exists while
  // AA is on, so the default path keeps the exact v2 memory footprint.
  _setAATarget() {
    if (this._aaTarget) { this._aaTarget.dispose(); this._aaTarget = null; }
    if (this.aa !== "fxaa") return;
    this._aaTarget = makeTarget(this.pixelWidth || 2, this.pixelHeight || 2);
    this._aaMat.uniforms.uTexel.value.set(1 / this._aaTarget.width, 1 / this._aaTarget.height);
  }

  // Keep targets in step with the renderer without requiring main to call
  // resize() every frame (a cheap comparison, no allocation).
  _syncSize() {
    this.renderer.getSize(_size);
    const w = Math.round(_size.x), h = Math.round(_size.y);
    const [pw, ph] = this._computeSize(w, h);
    this._cssW = w; this._cssH = h;
    if (pw !== this.pixelWidth || ph !== this.pixelHeight) {
      this.pixelWidth = pw; this.pixelHeight = ph;
      this._alloc();
    }
  }

  // SB-047: setGrade writes the *base* grade; an active photo filter is
  // re-applied on top, so main's dynamic kicks still land underneath it.
  setGrade(partial = {}) {
    for (const k of Object.keys(partial)) {
      if (partial[k] !== undefined) this._baseGrade[k] = partial[k];
    }
    this._deriveGrade();
    this._applyGradeUniforms();
    return this;
  }

  // SB-047 photo filters. Grade uniforms only - no target is allocated,
  // resized or recreated, so a filter switch is free on the GPU.
  setFilter(name) {
    const id = name == null ? null : String(name);
    const preset = id ? FILTER_BY_ID[id] : null;
    if (id && !preset) return this;          // unknown id: keep the current look
    const next = preset ? preset.id : null;
    if (next === this.filter) return this;
    this.filter = next;
    this._deriveGrade();
    this._applyGradeUniforms();
    return this;
  }

  // effective grade = base grade + active preset overrides (same object kept,
  // so external references to post.grade stay live).
  _deriveGrade() {
    const g = this.grade;
    for (const k of Object.keys(g)) delete g[k];
    Object.assign(g, this._baseGrade);
    const preset = this.filter ? FILTER_BY_ID[this.filter] : null;
    if (preset) Object.assign(g, preset.grade);
  }

  // SB-047 letterbox: aspect is the target ratio (2.39, 21/9, ...); 0/off
  // removes the bars. Only two uniforms change - no reallocation.
  setLetterbox(aspect = 0) {
    const a = Number(aspect);
    this.letterbox = Number.isFinite(a) && a > 0 ? a : 0;
    this._updateLetterboxUniforms();
    return this;
  }

  // SB-047 FXAA-lite toggle. Only the AA target is rebuilt, and only when
  // the mode actually changes.
  setAA(mode) {
    const next = mode === "fxaa" ? "fxaa" : "none";
    if (next === this.aa) return this;
    this.aa = next;
    this._setAATarget();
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

  // SB-033: runtime tier switch. Same tier = no-op (no realloc). A real change
  // rebuilds the targets because MSAA sample count and the bloom chain are
  // baked into them; the old targets are disposed by _alloc().
  setQuality(name) {
    if (!QUALITY_TIERS[name] || name === this.quality) return this;
    this.quality = name;
    this._tier = QUALITY_TIERS[name];
    this._dprCap = this._tier.dprCap;
    this._applyGradeUniforms();
    const [pw, ph] = this._computeSize(this._cssW || 1, this._cssH || 1);
    this.pixelWidth = pw; this.pixelHeight = ph;
    this._alloc();
    return this;
  }

  // SB-033: QA/debug snapshot. bytes is the estimated GPU memory of the whole
  // target chain (see _estimateBytes); allocs counts target rebuilds so a
  // harness can prove setQuality(sameTier) does not reallocate.
  getStats() {
    const tier = this._tier;
    return {
      tier: this.quality,
      width: this.pixelWidth,
      height: this.pixelHeight,
      bloom: tier.bloom !== "off" && this.grade.bloomStrength > 0.001,
      bloomMips: tier.bloom,
      passes: this._lastPasses,
      drawCalls: this._lastDrawCalls,
      msaa: tier.msaa,
      allocs: this._allocCount,
      maxPixels: tier.maxPixels,
      filter: this.filter,
      letterbox: this.letterbox,
      aa: this.aa,
      bytes: this._estimateBytes(),
    };
  }

  // GPU bytes held by the render targets: scene color (RGBA half = 8 B/px or
  // 8-bit = 4 B/px) + depth (4 B/px), both per MSAA sample, plus two half and
  // two quarter mip targets.
  _estimateBytes() {
    const bpp = this._rtType === THREE.HalfFloatType ? 8 : 4;
    const px = Math.max(1, this.pixelWidth * this.pixelHeight);
    const samples = Math.max(1, this._tier.msaa);
    const scene = px * (bpp + 4) * samples;
    const mips = Math.floor(px / 4) * bpp * 2 + Math.floor(px / 16) * bpp * 2;
    const aa = this._aaTarget ? px * 4 : 0; // FXAA target is 8-bit RGBA
    return scene + mips + aa;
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
    this._lastPasses++;
    this._lastDrawCalls += this.renderer.info.render.calls;
  }

  render(dt) {
    const r = this.renderer;
    this._lastPasses = 0; this._lastDrawCalls = 0;
    if (!this.enabled) {
      r.render(this.scene, this.camera);
      this._lastDrawCalls = r.info.render.calls;
      return this;
    }
    if (this._autoResize) this._syncSize();
    this._advance(dt);

    const prev = r.getRenderTarget();
    r.setRenderTarget(this._rtScene);
    r.render(this.scene, this.camera);
    this._lastDrawCalls += r.info.render.calls;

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

    const useAA = this.aa === "fxaa" && !!this._aaTarget;
    this._pass(this._compositeMat, useAA ? this._aaTarget : prev);
    if (useAA) {
      this._aaMat.uniforms.tDiffuse.value = this._aaTarget.texture;
      this._pass(this._aaMat, prev);
    }
    return this;
  }

  dispose() {
    for (const rt of [this._rtScene, this._halfA, this._halfB, this._quarterA, this._quarterB, this._aaTarget]) {
      if (rt) rt.dispose();
    }
    this._rtScene = this._halfA = this._halfB = this._quarterA = this._quarterB = this._aaTarget = null;
    this._brightMat.dispose(); this._blurMat.dispose();
    this._downMat.dispose(); this._compositeMat.dispose(); this._aaMat.dispose();
    this._quad.geometry.dispose();
    this.enabled = false;
  }
}

export function createPost(renderer, scene, camera, opts = {}) {
  return new Post(renderer, scene, camera, opts);
}
