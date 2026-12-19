/**
 * post.js - a small desktop post-processing chain for the v2 slice.
 *
 * The repo's Three.js bundle has no addons, so this is a hand-rolled pass
 * graph on plain render targets:
 *
 *   scene -> HDR-ish target -> bright pass (threshold) -> separable gaussian
 *   blur (two passes) -> composite (bloom + colour grade + vignette)
 *
 * Every pass is one fullscreen triangle, so the whole chain costs four draw
 * calls and two half-resolution buffers. The light-themed world (beacon,
 * shrine, engine, windows, fireflies) is exactly what bloom flatters, and the
 * grade/vignette give the frame a deliberate finish instead of raw renderer
 * output. Desktop only: `?post=off` or a low profile falls back to the direct
 * render path. Lumen Drift v1 writes linear colour to the canvas by design, so
 * the composite deliberately performs no sRGB encode.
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
    float l = max(c.r, max(c.g, c.b));
    float soft = clamp(l - uThreshold + uKnee, 0.0, 2.0 * uKnee);
    soft = soft * soft / (4.0 * uKnee + 0.0001);
    float w = max(soft, l - uThreshold) / max(l, 0.0001);
    gl_FragColor = vec4(c * w, 1.0);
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
  uniform sampler2D tBloom;
  uniform float uBloom;
  uniform float uVignette;
  uniform float uExposure;
  uniform float uSaturation;
  void main() {
    vec3 c = texture2D(tScene, vUv).rgb;
    vec3 bloom = texture2D(tBloom, vUv).rgb;
    c += bloom * uBloom;
    c *= uExposure;
    // Grade where the eye sees it: the canvas displays this linear buffer
    // roughly as sqrt, so work in that space and return to linear.
    vec3 d = sqrt(clamp(c, 0.0, 1.0));
    d = mix(d, d * d * (3.0 - 2.0 * d), 0.4);
    float l = dot(d, vec3(0.2126, 0.7152, 0.0722));
    d = mix(vec3(l), d, uSaturation);
    // Warm highlights, cool shadows.
    d += vec3(0.02, 0.012, 0.0) * smoothstep(0.5, 1.0, l);
    d -= vec3(0.0, 0.004, 0.012) * (1.0 - smoothstep(0.0, 0.5, l));
    vec2 dv = vUv - 0.5;
    d *= clamp(1.0 - dot(dv, dv) * uVignette, 0.0, 1.0);
    gl_FragColor = vec4(clamp(d * d, 0.0, 1.0), 1.0);
  }
`;

export function createPost({ THREE, renderer, scene, camera, bloom = 0.4, threshold = 0.78, vignette = 0.9, exposure = 1.0, saturation = 1.12 }) {
  const quadScene = new THREE.Scene();
  const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
  quad.frustumCulled = false;
  quadScene.add(quad);

  const sceneTarget = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  const brightTarget = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  const blurA = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  const blurB = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });

  const brightMat = new THREE.ShaderMaterial({
    uniforms: {
      tScene: { value: sceneTarget.texture },
      uThreshold: { value: threshold },
      uKnee: { value: 0.25 },
    },
    vertexShader: VERTEX,
    fragmentShader: BRIGHT_FRAGMENT,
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
      tBloom: { value: blurB.texture },
      uBloom: { value: bloom },
      uVignette: { value: vignette },
      uExposure: { value: exposure },
      uSaturation: { value: saturation },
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

    pass(brightMat, brightTarget);
    blurMat.uniforms.tInput.value = brightTarget.texture;
    blurMat.uniforms.uDirection.value.set(1 / blurA.width, 0);
    pass(blurMat, blurA);
    blurMat.uniforms.tInput.value = blurA.texture;
    blurMat.uniforms.uDirection.value.set(0, 1 / blurA.height);
    pass(blurMat, blurB);

    renderer.setRenderTarget(null);
    pass(compositeMat, null);
  }

  function dispose() {
    sceneTarget.dispose();
    brightTarget.dispose();
    blurA.dispose();
    blurB.dispose();
    quad.geometry.dispose();
    brightMat.dispose();
    blurMat.dispose();
    compositeMat.dispose();
  }

  return { render, resize, dispose, lastStats, materials: { brightMat, blurMat, compositeMat } };
}
