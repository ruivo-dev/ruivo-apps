/**
 * post.js — filmic painter's grade, emissive-only bloom and paper grain.
 *
 * The repo's Three.js bundle has no addons, so this is a hand-rolled pass
 * graph on plain render targets:
 *
 *   scene (full, HalfFloat)
 *     -> bright pass (soft-knee threshold ~1.2, half res)
 *     -> separable gaussian blur H/V      (half res, tight halo)
 *     -> copy + separable blur H/V        (quarter res, wide soft halo)
 *     -> composite:
 *          tight + wide bloom (emissive-only, low energy)
 *          exposure, gentle filmic shoulder (no clipped whites)
 *          luminance-edge ink pass (subtle hand-inked contours)
 *          S-curve contrast, cool teal/violet shadows, warm ochre highlights
 *          controlled saturation, static paper grain, soft vignette
 *          tiny radial chromatic fringe only while boosting
 *
 * Convention: like the rest of the game the scene buffer is display-referred
 * linear-output (the renderer writes raw values; no sRGB encode). The grade
 * therefore works directly in that space and never applies a sqrt/contrast
 * wash. `?post=off` or a low tier still falls back to the direct path.
 */

const VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const BRIGHT_FRAGMENT = `
  varying vec2 vUv;
  uniform sampler2D tScene;
  uniform float uThreshold;
  uniform float uKnee;
  void main() {
    vec3 c = texture2D(tScene, vUv).rgb;
    c = min(c, vec3(8.0));
    float l = max(c.r, max(c.g, c.b));
    float soft = clamp(l - uThreshold + uKnee, 0.0, 2.0 * uKnee);
    soft = soft * soft / (4.0 * uKnee + 0.0001);
    float w = max(soft, l - uThreshold) / max(l, 0.0001);
    gl_FragColor = vec4(c * w, 1.0);
  }
`;

const COPY_FRAGMENT = `
  varying vec2 vUv;
  uniform sampler2D tInput;
  void main() {
    gl_FragColor = vec4(texture2D(tInput, vUv).rgb, 1.0);
  }
`;

const BLUR_FRAGMENT = `
  varying vec2 vUv;
  uniform sampler2D tInput;
  uniform vec2 uDirection;
  void main() {
    vec3 sum = texture2D(tInput, vUv).rgb * 0.227027;
    sum += texture2D(tInput, vUv + uDirection * 1.384615).rgb * 0.316216;
    sum += texture2D(tInput, vUv - uDirection * 1.384615).rgb * 0.316216;
    sum += texture2D(tInput, vUv + uDirection * 3.230769).rgb * 0.070270;
    sum += texture2D(tInput, vUv - uDirection * 3.230769).rgb * 0.070270;
    gl_FragColor = vec4(sum, 1.0);
  }
`;

const COMPOSITE_FRAGMENT = `
  varying vec2 vUv;
  uniform sampler2D tScene;
  uniform sampler2D tBloomA;
  uniform sampler2D tBloomB;
  uniform float uBloom;
  uniform float uVignette;
  uniform float uExposure;
  uniform float uSaturation;
  uniform float uInk;
  uniform float uGrain;
  uniform float uBoost;
  uniform vec2 uTexel;
  uniform vec3 uInkCol;
  uniform vec3 uShadowTint;
  uniform vec3 uHighTint;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  // Soft-knee highlight shoulder: linear below 0.66, rolls off asymptotically
  // so nothing hard-clips to white.
  vec3 shoulder(vec3 c) {
    const float a = 0.66;
    vec3 hi = max(c - a, 0.0);
    return min(c, vec3(a)) + hi / (1.0 + hi * 2.1);
  }

  vec3 lumaTap(vec2 uv) {
    return texture2D(tScene, uv).rgb;
  }

  void main() {
    vec3 c = texture2D(tScene, vUv).rgb;
    // subtle radial chromatic fringe only while boosting / riding a current
    if (uBoost > 0.001) {
      vec2 dvb = vUv - 0.5;
      vec2 off = dvb * dot(dvb, dvb) * 0.010 * uBoost;
      c.r = mix(c.r, texture2D(tScene, vUv + off).r, 0.7);
      c.b = mix(c.b, texture2D(tScene, vUv - off).b, 0.7);
    }

    // ---- emissive-only bloom (tight + wide), warm tinted ----
    vec3 bA = texture2D(tBloomA, vUv).rgb;
    vec3 bB = texture2D(tBloomB, vUv).rgb;
    vec3 bloom = bA * 0.55 + bB * 0.45;
    c += bloom * uBloom * vec3(1.0, 0.95, 0.86);

    c *= uExposure;
    c = shoulder(c);

    // ---- luminance-edge ink pass: subtle dark contour on value breaks ----
    vec2 tx = uTexel * 1.35;
    float lc = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float lp0 = dot(texture2D(tScene, vUv + vec2(tx.x, 0.0)).rgb, vec3(0.2126, 0.7152, 0.0722)) * uExposure;
    float lm0 = dot(texture2D(tScene, vUv - vec2(tx.x, 0.0)).rgb, vec3(0.2126, 0.7152, 0.0722)) * uExposure;
    float lp1 = dot(texture2D(tScene, vUv + vec2(0.0, tx.y)).rgb, vec3(0.2126, 0.7152, 0.0722)) * uExposure;
    float lm1 = dot(texture2D(tScene, vUv - vec2(0.0, tx.y)).rgb, vec3(0.2126, 0.7152, 0.0722)) * uExposure;
    float edge = abs(lp0 - lm0) + abs(lp1 - lm1);
    edge = smoothstep(0.10, 0.55, edge) * uInk;
    c = mix(c, c * 0.42 + uInkCol, edge * 0.16);

    // ---- filmic contrast S-curve ----
    vec3 s = c * c * (3.0 - 2.0 * c);
    c = mix(c, s, 0.26);

    // ---- split tone: cool teal/violet shadows, warm ochre highlights ----
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float sh = 1.0 - smoothstep(0.0, 0.42, l);
    float hi = smoothstep(0.46, 0.94, l);
    c *= mix(vec3(1.0), uShadowTint, sh * 0.6);
    c *= mix(vec3(1.0), uHighTint, hi * 0.65);
    // keep the deepest darks inky teal rather than grey
    c += vec3(0.006, 0.012, 0.018) * (1.0 - smoothstep(0.0, 0.22, l));

    // ---- saturation ----
    float l2 = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l2), c, uSaturation);

    // ---- static paper grain (two scales, stronger in the mids) ----
    vec2 gp = vUv * uTexel * 1100.0;
    float g1 = hash12(floor(gp));
    float g2 = hash12(floor(gp * 0.31) + 17.3);
    float g = (g1 - 0.5) * 0.72 + (g2 - 0.5) * 0.28;
    c += g * uGrain * (0.5 + 0.5 * smoothstep(0.05, 0.55, l2));

    // ---- soft vignette ----
    vec2 dv = vUv - 0.5;
    float vd = dot(dv * vec2(1.0, 0.92), dv * vec2(1.0, 0.92));
    c *= clamp(1.0 - vd * uVignette * 1.55, 0.0, 1.0);

    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
  }
`;

export function createPost({ THREE, renderer, scene, camera, bloom = 0.85, threshold = 1.18, vignette = 0.52, exposure = 1.0, saturation = 1.07 }) {
  const quadScene = new THREE.Scene();
  const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
  quad.frustumCulled = false;
  quadScene.add(quad);

  const rtOptions = {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    stencilBuffer: false,
  };
  const sceneTarget = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  const brightTarget = new THREE.WebGLRenderTarget(1, 1, rtOptions);
  const blurA = new THREE.WebGLRenderTarget(1, 1, rtOptions);
  const blurB = new THREE.WebGLRenderTarget(1, 1, rtOptions);
  const wideA = new THREE.WebGLRenderTarget(1, 1, rtOptions);
  const wideB = new THREE.WebGLRenderTarget(1, 1, rtOptions);

  const brightMat = new THREE.ShaderMaterial({
    uniforms: {
      tScene: { value: sceneTarget.texture },
      uThreshold: { value: threshold },
      uKnee: { value: 0.35 },
    },
    vertexShader: VERTEX,
    fragmentShader: BRIGHT_FRAGMENT,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const copyMat = new THREE.ShaderMaterial({
    uniforms: { tInput: { value: null } },
    vertexShader: VERTEX,
    fragmentShader: COPY_FRAGMENT,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const blurMat = new THREE.ShaderMaterial({
    uniforms: {
      tInput: { value: null },
      uDirection: { value: new THREE.Vector2(0, 0) },
    },
    vertexShader: VERTEX,
    fragmentShader: BLUR_FRAGMENT,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const compositeMat = new THREE.ShaderMaterial({
    uniforms: {
      tScene: { value: sceneTarget.texture },
      tBloomA: { value: blurB.texture },
      tBloomB: { value: wideB.texture },
      uBloom: { value: bloom },
      uVignette: { value: vignette },
      uExposure: { value: exposure },
      uSaturation: { value: saturation },
      uInk: { value: 0.3 },
      uGrain: { value: 0.04 },
      uBoost: { value: 0 },
      uTexel: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
      uInkCol: { value: new THREE.Color(0.10, 0.085, 0.095) },
      uShadowTint: { value: new THREE.Color(0.80, 0.99, 1.16) },
      uHighTint: { value: new THREE.Color(1.10, 1.025, 0.86) },
    },
    vertexShader: VERTEX,
    fragmentShader: COMPOSITE_FRAGMENT,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

  const lastStats = { calls: 0, triangles: 0 };
  const size = new THREE.Vector2();

  function resize() {
    renderer.getDrawingBufferSize(size);
    const w = Math.max(1, Math.floor(size.x));
    const h = Math.max(1, Math.floor(size.y));
    sceneTarget.setSize(w, h);
    const hw = Math.max(1, Math.floor(w / 2));
    const hh = Math.max(1, Math.floor(h / 2));
    brightTarget.setSize(hw, hh);
    blurA.setSize(hw, hh);
    blurB.setSize(hw, hh);
    const qw = Math.max(1, Math.floor(w / 4));
    const qh = Math.max(1, Math.floor(h / 4));
    wideA.setSize(qw, qh);
    wideB.setSize(qw, qh);
    compositeMat.uniforms.uTexel.value.set(1 / w, 1 / h);
  }
  resize();

  function pass(material, target) {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(quadScene, quadCamera);
  }

  function render() {
    renderer.setRenderTarget(sceneTarget);
    renderer.clear();
    renderer.render(scene, camera);
    lastStats.calls = renderer.info.render.calls;
    lastStats.triangles = renderer.info.render.triangles;

    // tight half-res halo
    pass(brightMat, brightTarget);
    blurMat.uniforms.tInput.value = brightTarget.texture;
    blurMat.uniforms.uDirection.value.set(1 / blurA.width, 0);
    pass(blurMat, blurA);
    blurMat.uniforms.tInput.value = blurA.texture;
    blurMat.uniforms.uDirection.value.set(0, 1 / blurA.height);
    pass(blurMat, blurB);

    // wide quarter-res halo fed by the tight blur
    copyMat.uniforms.tInput.value = blurB.texture;
    pass(copyMat, wideA);
    blurMat.uniforms.tInput.value = wideA.texture;
    blurMat.uniforms.uDirection.value.set(1 / wideA.width, 0);
    pass(blurMat, wideA);
    blurMat.uniforms.tInput.value = wideA.texture;
    blurMat.uniforms.uDirection.value.set(0, 1 / wideA.height);
    pass(blurMat, wideB);

    renderer.setRenderTarget(null);
    pass(compositeMat, null);
  }

  function dispose() {
    sceneTarget.dispose();
    brightTarget.dispose();
    blurA.dispose();
    blurB.dispose();
    wideA.dispose();
    wideB.dispose();
    quad.geometry.dispose();
    brightMat.dispose();
    copyMat.dispose();
    blurMat.dispose();
    compositeMat.dispose();
  }

  return {
    render,
    resize,
    dispose,
    lastStats,
    uniforms: compositeMat.uniforms,
    materials: { brightMat, blurMat, compositeMat, copyMat },
  };
}
