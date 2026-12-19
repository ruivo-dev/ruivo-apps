/**
 * water.js - the river surface for the open-world v2 slice.
 *
 * A single draw call: one plane, shaded per pixel from analytic sine-wave
 * derivatives (never from the interpolated vertex normal), with
 *
 *   - Schlick fresnel mixing a dark river body into the sky gradient,
 *   - a warm sun glitter lobe aligned with the same sun direction as the sky,
 *   - rain rings on the surface when the weather is wet,
 *   - distance footprint fade so far water never boils into moiré,
 *   - fog into the scene's own fog colour, then the renderer's tone mapping.
 *
 * The idea set is adapted from the MengTo agent-skills notes on realistic
 * water and landscape shading (reference only, no code copied).
 */

const VERTEX = `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const FRAGMENT = `
  varying vec3 vWorld;
  uniform float uTime;
  uniform float uRain;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyTop;
  uniform vec3 uSkyMid;
  uniform vec3 uSkyBot;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;

  float wHash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float wNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = wHash(i);
    float b = wHash(i + vec2(1.0, 0.0));
    float c = wHash(i + vec2(0.0, 1.0));
    float d = wHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    vec2 p = vWorld.xz;
    float dist = distance(cameraPosition, vWorld);
    // Each wave only lives while its wavelength covers a few pixels.
    float nearFade = 1.0 - smoothstep(40.0, 170.0, dist);
    float midFade = 1.0 - smoothstep(90.0, 320.0, dist);

    float sx = 0.0;
    float sz = 0.0;
    float ph;
    ph = p.x * 0.42 + p.y * 0.16 + uTime * 1.35;
    sx += cos(ph) * 0.42 * 0.16 * nearFade;
    sz += cos(ph) * 0.16 * 0.16 * nearFade;
    ph = p.x * -0.22 + p.y * 0.38 + uTime * 1.05;
    sx += cos(ph) * -0.22 * 0.13 * nearFade;
    sz += cos(ph) * 0.38 * 0.13 * nearFade;
    ph = p.x * 0.11 + p.y * -0.31 + uTime * 0.7;
    sx += cos(ph) * 0.11 * 0.12 * midFade;
    sz += cos(ph) * -0.31 * 0.12 * midFade;
    ph = p.x * -0.27 + p.y * -0.13 + uTime * 0.95;
    sx += cos(ph) * -0.27 * 0.09 * nearFade;
    sz += cos(ph) * -0.13 * 0.09 * nearFade;
    ph = p.x * 0.05 + p.y * 0.09 + uTime * 0.45;
    sx += cos(ph) * 0.05 * 0.05 * midFade;
    sz += cos(ph) * 0.09 * 0.05 * midFade;

    // Rain rings: seeded cells, each an expanding ring in the normal.
    if (uRain > 0.01) {
      vec2 cell = floor(p * 0.6);
      vec2 f = fract(p * 0.6) - 0.5;
      float h = wHash(cell);
      float age = fract(uTime * 0.8 + h);
      float r = length(f);
      float ring = sin((r - age * 0.45) * 46.0)
        * smoothstep(age * 0.45 + 0.16, age * 0.45, r)
        * (1.0 - age) * uRain;
      sx += ring * f.x * 3.0;
      sz += ring * f.y * 3.0;
    }

    vec3 N = normalize(vec3(-sx, 1.0, -sz));
    vec3 V = normalize(cameraPosition - vWorld);
    float fres = pow(1.0 - max(dot(V, N), 0.0), 5.0);
    fres = 0.02 + 0.68 * fres;

    vec3 R = reflect(-V, N);
    float ry = clamp(R.y, 0.0, 1.0);
    vec3 skyCol = mix(uSkyBot, uSkyMid, smoothstep(0.0, 0.2, ry));
    skyCol = mix(skyCol, uSkyTop, smoothstep(0.2, 0.7, ry));
    // Stylised river: keep some water blue in the reflection so grazing
    // angles read as a river, not as a mirror of the haze.
    skyCol = mix(skyCol, vec3(0.10, 0.27, 0.36), 0.38);

    vec3 L = normalize(uSunDir);
    float rh = max(dot(R, L), 0.0);
    float glitter = pow(rh, 160.0) * 2.4 + pow(rh, 14.0) * 0.12;

    vec3 deep = vec3(0.012, 0.075, 0.1);
    vec3 shallow = vec3(0.05, 0.22, 0.22);
    vec3 body = mix(deep, shallow, 0.32 + 0.3 * (0.5 + 0.5 * sin(p.x * 0.03 + p.y * 0.05 + uTime * 0.2)));

    vec3 col = mix(body, skyCol, fres);
    col += uSunColor * glitter * (0.35 + 0.65 * (1.0 - fres));
    // Wet storm air kills the glitter and cools the body.
    col = mix(col, col * vec3(0.75, 0.82, 0.9), uRain * 0.5);

    float fogF = smoothstep(uFogNear, uFogFar, dist);
    col = mix(col, uFogColor, fogF);

    gl_FragColor = vec4(col, 0.94);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createRiverWater({ THREE, radius, level, wonder }) {
  const uniforms = {
    uTime: { value: 0 },
    uRain: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color(1, 1, 1) },
    uSkyTop: { value: new THREE.Color(0.24, 0.5, 0.77) },
    uSkyMid: { value: new THREE.Color(0.62, 0.78, 0.91) },
    uSkyBot: { value: new THREE.Color(0.91, 0.94, 0.89) },
    uFogColor: { value: new THREE.Color(0.79, 0.84, 0.86) },
    uFogNear: { value: 130 },
    uFogFar: { value: 660 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 3.1, radius * 3.1), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = level;
  mesh.name = "water";
  mesh.renderOrder = 1;

  function update(tSec, fog) {
    const su = wonder.skyUniforms;
    uniforms.uTime.value = tSec;
    uniforms.uRain.value = wonder.rain;
    uniforms.uSunDir.value.copy(su.sunDir.value);
    uniforms.uSunColor.value.copy(su.sunColor.value);
    uniforms.uSkyTop.value.copy(su.top.value);
    uniforms.uSkyMid.value.copy(su.mid.value);
    uniforms.uSkyBot.value.copy(su.bot.value);
    if (fog) {
      uniforms.uFogColor.value.copy(fog.color);
      uniforms.uFogNear.value = fog.near;
      uniforms.uFogFar.value = fog.far;
    }
  }

  return { mesh, material, uniforms, update };
}
