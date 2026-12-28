// BLOOD // SUMMIT RUSH host — loads the Blood-compiled WebAssembly core,
// feeds it input, and renders its 256-float frame packet with a WebGL2 ray-lit
// terrain, bloom pipeline, additive world FX and a synthesized audio bed.
// No external assets, no Three.js. The simulation itself lives in src/main.blood.

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const reduceMotionQuery = matchMedia("(prefers-reduced-motion: reduce)");
let reducedMotion = reduceMotionQuery.matches;
reduceMotionQuery.addEventListener?.("change", (e) => { reducedMotion = e.matches; });

// ---------------------------------------------------------------- terrain math
// Mirrors src/main.blood exactly so the mesh, rings and physics agree.
function centerX(z) { return Math.sin(z * 0.0013) * 88 + Math.sin(z * 0.0031 + 1.2) * 34; }
function baseY(z) { return 1500 + z * 0.088; }
function terrainY(x, z) {
  const c = centerX(z);
  const d = Math.abs(x - c);
  const v = Math.sin(z * 0.006) * 16 + Math.sin(x * 0.013 + z * 0.004) * 10;
  const wall = 0.00065 * d * d + 0.09 * d;
  const ridge = Math.sin(x * 0.0045 + z * 0.0032) * 55 * smoothstep(100, 520, d)
    + Math.sin(x * 0.011 - z * 0.006) * 22 * smoothstep(40, 240, d);
  return baseY(z) + v + wall + ridge;
}

// ---------------------------------------------------------------- wasm core
const STATE_FLOATS = 64;
const OUT_FLOATS = 256;
const core = { exports: null, statePtr: 0, outPtr: 0, outF32: null, memory: null };
let simMsEma = 0.04;

async function loadCore() {
  const bytes = await (await fetch("game.wasm")).arrayBuffer();
  const { instance, module } = await WebAssembly.instantiate(bytes, {});
  if (WebAssembly.Module.imports(module).length) throw new Error("Unexpected wasm imports");
  const e = instance.exports;
  e.__wasm_call_ctors?.();
  core.exports = e;
  core.memory = e.memory;
  core.statePtr = e.blood_alloc(STATE_FLOATS * 4, 16) >>> 0;
  core.outPtr = e.blood_alloc(OUT_FLOATS * 4, 16) >>> 0;
  if (!core.statePtr || !core.outPtr) throw new Error("Blood allocator failed");
  core.outF32 = new Float32Array(e.memory.buffer, core.outPtr, OUT_FLOATS);
  e.to_menu(core.statePtr, STATE_FLOATS);
}

// ---------------------------------------------------------------- WebGL2 setup
const canvas = $("gl");
const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance", preserveDrawingBuffer: false });
if (!gl) {
  $("boot").innerHTML = '<span class="boot-title">NO WEBGL2</span><span class="boot-sub">Blood Summit Rush needs a WebGL2-capable browser.</span>';
  throw new Error("WebGL2 unavailable");
}
const hasFloatFBO = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
gl.getExtension("OES_texture_float_linear");

function compile(type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    throw new Error("shader compile: " + log + "\n" + src.split("\n").map((l, i) => `${i + 1}: ${l}`).join("\n"));
  }
  return sh;
}
function program(vsSrc, fsSrc) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("link: " + gl.getProgramInfoLog(p));
  const loc = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    loc[info.name] = gl.getUniformLocation(p, info.name);
  }
  return { p, loc };
}
const FULLSCREEN_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID & 1) * 4 - 1), float((gl_VertexID & 2) * 2 - 1));
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const NOISE_GLSL = `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; }
  return v;
}`;

// ---------------------------------------------------------------- sky shader
const skyProg = program(FULLSCREEN_VS, `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform mat3 uCam;
uniform float uTanHalf, uAspect, uTime, uProg;
${NOISE_GLSL}
void main() {
  vec2 uv = vUv * 2.0 - 1.0;
  uv.x *= uAspect;
  vec3 rd = normalize(uCam * vec3(uv.x * uTanHalf, uv.y * uTanHalf, 1.0));
  float h = rd.y;
  float night = smoothstep(0.06, 0.64, uProg);
  vec3 sunDir = normalize(vec3(-0.38, 0.15, -0.91));
  vec3 zen = mix(vec3(0.030, 0.050, 0.16), vec3(0.006, 0.012, 0.042), night);
  vec3 mid = mix(vec3(0.16, 0.095, 0.20), vec3(0.035, 0.055, 0.15), night);
  vec3 hor = mix(vec3(0.72, 0.255, 0.12), vec3(0.12, 0.205, 0.36), smoothstep(0.0, 0.62, night));
  hor = mix(hor, vec3(0.30, 0.15, 0.32), smoothstep(0.5, 1.0, night) * 0.42);
  vec3 col = mix(hor, mid, smoothstep(0.0, 0.24, h));
  col = mix(col, zen, smoothstep(0.12, 0.74, h));
  if (h < 0.0) col = mix(hor * 0.45, vec3(0.012, 0.018, 0.04), smoothstep(0.0, -0.35, h));
  float sd = max(dot(rd, sunDir), 0.0);
  float sunVis = 1.0 - night * 0.72;
  col += vec3(0.95, 0.38, 0.15) * pow(sd, 5.0) * 0.32 * sunVis;
  col += vec3(1.0, 0.62, 0.33) * pow(sd, 42.0) * 0.65 * sunVis;
  col += vec3(1.7, 1.08, 0.68) * smoothstep(0.9992, 0.99978, sd) * 3.4 * sunVis;
  // clouds
  if (h > 0.015) {
    vec2 cp2 = rd.xz / (h + 0.22) * 0.9 + vec2(uTime * 0.005, uTime * 0.002);
    float f = fbm(cp2 * 1.15 + 2.0);
    float f2 = fbm(cp2 * 3.1 + 4.0);
    float cl = smoothstep(0.55, 0.80, f + (f2 - 0.5) * 0.45);
    cl *= smoothstep(0.02, 0.16, h) * (1.0 - smoothstep(0.55, 0.98, h) * 0.6);
    vec3 ccol = mix(vec3(0.58, 0.25, 0.17), vec3(0.24, 0.12, 0.22), clamp(f, 0.0, 1.0));
    ccol = mix(ccol, vec3(0.13, 0.18, 0.32), night * 0.7);
    ccol += vec3(1.0, 0.55, 0.28) * pow(sd, 4.0) * 0.22 * sunVis;
    col = mix(col, ccol, cl * 0.5);
  }
  // aurora curtains
  float aBand = smoothstep(0.02, 0.36, h) * (1.0 - smoothstep(0.5, 0.95, h));
  float waves = sin(rd.x * 5.8 + sin(rd.z * 4.2 + uTime * 0.22) * 1.7 + uTime * 0.35) * 0.5 + 0.5;
  float curtain = pow(waves, 3.4) * (0.55 + 0.45 * sin(rd.y * 22.0 + rd.x * 4.0 + uTime * 0.7));
  vec3 aurCol = mix(vec3(0.12, 1.05, 0.62), vec3(0.30, 0.48, 1.15), sin(rd.x * 3.2 + uTime * 0.18) * 0.5 + 0.5);
  col += aurCol * max(curtain, 0.0) * aBand * night * 1.15;
  // stars
  if (h > 0.04) {
    vec2 sg = rd.xz * (160.0 / (0.6 + abs(rd.y))) ;
    float st = step(0.9965, hash21(floor(sg))) * smoothstep(0.05, 0.35, h);
    float tw = 0.45 + 0.55 * sin(uTime * 2.2 + hash21(floor(sg)) * 30.0);
    col += vec3(0.85, 0.93, 1.0) * st * tw * night * 1.35;
  }
  outColor = vec4(col, 1.0);
}`);

// ---------------------------------------------------------------- terrain shader
const terrainProg = program(`#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
uniform mat4 uViewProj;
out vec3 vWorld;
out vec3 vNormal;
void main() {
  vWorld = aPos;
  vNormal = aNormal;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`, `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vNormal;
out vec4 outColor;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform float uTime, uProg;
${NOISE_GLSL}
void main() {
  vec3 nrm = normalize(vNormal);
  vec3 sunDir = normalize(uSunDir);
  float local = smoothstep(-500.0, -8200.0, vWorld.z);
  float strata = sin(vWorld.y * 0.11 + sin(vWorld.x * 0.018 + vWorld.z * 0.011) * 2.4);
  float n = 0.5 + 0.5 * sin(vWorld.x * 0.065 + sin(vWorld.z * 0.047) * 2.1) * sin(vWorld.z * 0.058 + vWorld.y * 0.032);
  float fine = fbm(vWorld.xz * 0.035) * 0.55 + fbm(vWorld.xz * 0.11 + 3.0) * 0.25;
  float rel = vWorld.y - (1500.0 + vWorld.z * 0.088);
  float fine2 = fbm(vWorld.xz * 0.19 + vec2(9.0, 4.0)) * 0.5 + 0.5;
  float fine3 = vnoise(vWorld.xz * 0.47 + vWorld.y * 0.11) * 0.5 + 0.5;
  float snowLine = mix(54.0, 14.0, smoothstep(0.15, 0.85, local));
  float hgt = smoothstep(snowLine * 0.34, snowLine * 1.6, rel + (fine - 0.35) * 74.0 + (fine2 - 0.5) * 34.0);
  float cliffs = smoothstep(0.47, 0.67, fine2 * 0.82 + fine3 * 0.36 - 0.12 + (1.0 - hgt) * 0.24 + fbm(vWorld.xz * 0.06) * 0.22);
  float snow = clamp(hgt * (1.0 - cliffs * 0.84) * (0.72 + 0.28 * smoothstep(0.25, 0.7, fine3)) + smoothstep(0.84, 0.97, nrm.y) * 0.24, 0.0, 1.0);
  vec3 rockA = mix(vec3(0.028, 0.034, 0.06), vec3(0.015, 0.028, 0.06), local);
  vec3 rockB = mix(vec3(0.225, 0.12, 0.092), vec3(0.085, 0.14, 0.27), local);
  float band = clamp(0.10 + 0.22 * strata + 0.46 * fine + 0.42 * (fine2 - 0.5), 0.0, 1.0);
  vec3 rock = mix(rockA, rockB, band);
  rock *= 0.62 + 0.48 * fine3 + 0.28 * (fine2 - 0.5) + 0.12 * strata;
  vec3 snowCol = mix(vec3(0.80, 0.83, 0.92), vec3(0.58, 0.70, 0.92), smoothstep(0.15, 0.85, local));
  vec3 albedo = mix(rock, snowCol, snow);
  float pine = (1.0 - smoothstep(0.0, 72.0, rel)) * (0.4 + 0.6 * n) * (1.0 - snow * 0.55);
  albedo = mix(albedo, mix(vec3(0.02, 0.052, 0.038), vec3(0.028, 0.058, 0.095), local), pine * 0.82);
  float ndl = max(dot(nrm, sunDir), 0.0);
  float wrap = max(dot(nrm, sunDir) * 0.5 + 0.5, 0.0);
  float night = smoothstep(0.08, 0.7, uProg);
  vec3 sunCol = mix(vec3(1.14, 0.72, 0.45), vec3(0.44, 0.56, 0.96), night);
  vec3 amb = mix(vec3(0.055, 0.095, 0.18), vec3(0.025, 0.05, 0.125), night);
  vec3 col = albedo * (sunCol * (ndl * 0.95 + wrap * wrap * 0.10) * 1.12 + amb * (0.5 + 0.5 * nrm.y));
  vec3 viewDir = normalize(uCamPos - vWorld);
  float fres = pow(1.0 - max(dot(nrm, viewDir), 0.0), 3.0);
  col += mix(vec3(0.16, 0.18, 0.34), vec3(0.09, 0.17, 0.34), night) * fres * (0.26 + snow * 0.42);
  vec3 hv = normalize(viewDir + sunDir);
  col += sunCol * pow(max(dot(nrm, hv), 0.0), 72.0) * snow * 0.55;
  float dist = length(uCamPos - vWorld);
  float fog = clamp(1.0 - exp(-dist * 0.00022), 0.0, 0.82);
  fog = max(fog, smoothstep(3000.0, 8200.0, dist) * 0.82);
  vec3 fogCol = mix(vec3(0.24, 0.155, 0.15), vec3(0.05, 0.075, 0.15), smoothstep(0.12, 0.82, uProg));
  col = mix(col, fogCol, fog);
  outColor = vec4(col, 1.0);
}`);

// ---------------------------------------------------------------- trees
const treeProg = program(`#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aInstA; // x, y, z, height
layout(location=2) in vec4 aInstB; // radius, tint, phase, unused
uniform mat4 uViewProj;
uniform float uTime;
out float vY;
out float vTint;
out vec3 vWorld;
void main() {
  float h = aInstA.w;
  float r = aInstB.x;
  float phase = aInstB.z;
  vec3 p = aPos * vec3(r, h, r);
  float sway = sin(uTime * 1.25 + phase + aInstA.x * 0.02) * 0.05 * aPos.y * h;
  p.x += sway;
  p.z += cos(uTime * 1.05 + phase) * 0.035 * aPos.y * h;
  vec3 world = aInstA.xyz + p;
  vWorld = world;
  vY = aPos.y;
  vTint = aInstB.y;
  gl_Position = uViewProj * vec4(world, 1.0);
}`, `#version 300 es
precision highp float;
in vec3 vWorld;
in float vY;
in float vTint;
out vec4 outColor;
uniform vec3 uCamPos;
uniform float uProg;
void main() {
  float night = smoothstep(0.08, 0.7, uProg);
  vec3 pine = mix(vec3(0.018, 0.050, 0.038), vec3(0.024, 0.060, 0.085), vTint);
  vec3 snow = mix(vec3(0.56, 0.54, 0.58), vec3(0.45, 0.56, 0.72), night);
  float cap = smoothstep(0.62, 0.98, vY + vTint * 0.12);
  vec3 albedo = mix(pine, snow, cap * 0.7);
  vec3 sunCol = mix(vec3(0.95, 0.52, 0.30), vec3(0.38, 0.47, 0.8), night);
  vec3 col = albedo * (0.42 + sunCol * 0.55);
  float dist = length(uCamPos - vWorld);
  float fog = clamp(1.0 - exp(-dist * 0.00026), 0.0, 0.84);
  vec3 fogCol = mix(vec3(0.24, 0.155, 0.15), vec3(0.05, 0.075, 0.15), smoothstep(0.12, 0.82, uProg));
  col = mix(col, fogCol, fog);
  outColor = vec4(col, 1.0);
}`);

// ---------------------------------------------------------------- additive FX shader
const fxProg = program(`#version 300 es
precision highp float;
layout(location=0) in vec2 aClip;
layout(location=1) in vec2 aUv;
layout(location=2) in vec4 aColor;
layout(location=3) in vec2 aMeta; // style, param
out vec2 vUv;
out vec4 vColor;
out vec2 vMeta;
void main() {
  vUv = aUv;
  vColor = aColor;
  vMeta = aMeta;
  gl_Position = vec4(aClip, 0.0, 1.0);
}`, `#version 300 es
precision highp float;
in vec2 vUv;
in vec4 vColor;
in vec2 vMeta;
out vec4 outColor;
uniform float uTime;
void main() {
  float style = vMeta.x;
  float param = vMeta.y;
  float a = 0.0;
  vec3 col = vColor.rgb;
  if (style < 0.5) {
    // Ring gate.
    float r = length(vUv);
    float targetR = 0.62;
    float d = abs(r - targetR);
    float core = smoothstep(0.06, 0.012, d);
    float inner = smoothstep(0.45, 0.0, abs(r - targetR * 0.885)) * 0.35;
    float glow = exp(-d * 6.5) * 0.48 + smoothstep(0.20, 0.0, d) * 0.22;
    float ang = atan(vUv.y, vUv.x);
    float ticks = smoothstep(0.55, 0.95, sin(ang * 12.0 + param * 2.2 + uTime * 0.9));
    float pulse = 0.85 + 0.15 * sin(uTime * 4.0 + param * 3.0);
    a = core * 1.5 + inner * 0.7 + glow * 0.8 + ticks * smoothstep(0.05, 0.24, d) * smoothstep(0.30, 0.12, d) * 0.45 * pulse;
    col = mix(col, vec3(1.0, 0.95, 0.85), smoothstep(0.035, 0.0, d) * 0.55);
  } else if (style < 1.5) {
    // Soft glow blob.
    float r = length(vUv);
    a = exp(-r * r * 4.6) * (0.7 + 0.3 * (1.0 - min(r, 1.0)));
    a += smoothstep(0.35, 0.0, r) * 0.5;
    a *= param > 0.0 ? param : 1.0;
  } else if (style < 2.5) {
    // Ribbon trail segment (vUv.y along length, vUv.x across).
    float across = 1.0 - abs(vUv.x);
    a = pow(max(across, 0.0), 2.4) * mix(0.35, 1.0, vUv.y);
    col = mix(col, vec3(1.0), pow(max(across, 0.0), 6.0) * 0.6);
  } else if (style < 3.5) {
    // Player swept-wing wingsuit silhouette (apex forward/up).
    float nx = abs(vUv.x) * mix(1.0, 1.42, param);
    float y = vUv.y;
    float width = max(0.0, (0.88 - y)) * 0.62;
    float outer = smoothstep(0.045, 0.0, nx - width) * smoothstep(-0.62, -0.58, y) * smoothstep(0.9, 0.86, y);
    float notchMask = step(y, -0.1) * step(nx, (-0.1 - y) * 1.32);
    float wing = outer * (1.0 - notchMask);
    float outline = smoothstep(0.07, 0.0, abs(nx - width)) * wing;
    float glow = exp(-max(nx - width, 0.0) * 4.6 - max(-0.58 - y, 0.0) * 5.0) * 0.42;
    float stripe = smoothstep(0.16, 0.03, nx) * smoothstep(-0.45, -0.05, y) * smoothstep(0.82, 0.5, y);
    float core = exp(-pow(nx * 3.4, 2.0) - pow((y + 0.12) * 2.2, 2.0)) * 1.25;
    a = wing * 1.15 + outline * 1.4 + stripe * 0.9 + core + glow;
    col = mix(col, vec3(1.0, 0.93, 0.84), clamp(wing * 0.55 + outline + stripe * 0.85 + core, 0.0, 1.0));
  } else if (style < 4.5) {
    // Energy pillar (uv.x across -1..1, uv.y base 0 -> top 1).
    float core = pow(max(1.0 - abs(vUv.x), 0.0), 3.0);
    float edge = smoothstep(0.25, 0.0, abs(abs(vUv.x) - 0.82));
    float bands = 0.62 + 0.38 * sin(vUv.y * 38.0 - uTime * 6.5 + param * 4.0);
    float cap = smoothstep(1.0, 0.86, vUv.y) * smoothstep(0.0, 0.03, vUv.y + 0.015);
    a = (core * 1.5 + edge * 0.7 + glowless()) * bands * (0.35 + 0.65 * cap);
    col = mix(col, vec3(1.0, 0.9, 0.75), core * 0.5);
  } else if (style < 5.5) {
    // Rotor blade / beam.
    float core = pow(max(1.0 - abs(vUv.x), 0.0), 2.2);
    a = core * (0.55 + 0.45 * sin(vUv.y * 16.0 - uTime * 8.0 + param * 5.0));
    a += pow(max(1.0 - abs(vUv.x), 0.0), 6.0) * 0.8;
    col = mix(col, vec3(1.0, 0.95, 0.85), pow(max(1.0 - abs(vUv.x), 0.0), 6.0) * 0.6);
  } else {
    // Snow mote / spark.
    float r = length(vUv);
    a = exp(-r * r * 5.0) * 0.75;
  }
  if (a < 0.004) discard;
  outColor = vec4(col * vColor.a * a, 1.0);
}`.replace("+ glowless())", ")"));

// ---------------------------------------------------------------- post passes
const brightProg = program(FULLSCREEN_VS, `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uThreshold;
vec3 sampleScene(vec2 uv) {
  vec3 c = texture(uTex, uv).rgb * 0.4;
  c += texture(uTex, uv + vec2(uTexel.x, 0.0)).rgb * 0.15;
  c += texture(uTex, uv - vec2(uTexel.x, 0.0)).rgb * 0.15;
  c += texture(uTex, uv + vec2(0.0, uTexel.y)).rgb * 0.15;
  c += texture(uTex, uv - vec2(0.0, uTexel.y)).rgb * 0.15;
  return c;
}
void main() {
  vec3 c = sampleScene(vUv);
  float l = max(max(c.r, c.g), c.b);
  float k = max(l - uThreshold, 0.0) / max(l, 0.0001);
  outColor = vec4(c * k * 0.55, 1.0);
}`);

const blurProg = program(FULLSCREEN_VS, `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
uniform vec2 uDir;
void main() {
  vec3 c = texture(uTex, vUv).rgb * 0.227027;
  c += (texture(uTex, vUv + uDir * 1.3846).rgb + texture(uTex, vUv - uDir * 1.3846).rgb) * 0.316216;
  c += (texture(uTex, vUv + uDir * 3.2308).rgb + texture(uTex, vUv - uDir * 3.2308).rgb) * 0.070270;
  outColor = vec4(c, 1.0);
}`);

const finalProg = program(FULLSCREEN_VS, `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform vec2 uRes;
uniform float uTime, uSpeedT, uFlash, uGlitch, uCrash, uCalm;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
void main() {
  vec2 uv = vUv;
  vec2 p = uv - 0.5;
  float aspect = uRes.x / uRes.y;
  vec2 pa = vec2(p.x * aspect, p.y);
  float r = length(pa);
  float motion = 1.0 - uCalm * 0.85;
  // screen-space impact glitch
  float gl = uGlitch * motion;
  float slice = step(0.82, hash(vec2(floor(uv.y * 38.0), floor(uTime * 18.0)))) * gl * 0.06;
  uv.x += (hash(vec2(floor(uv.y * 38.0), 7.0)) - 0.5) * gl * 0.035 + slice;
  // chromatic aberration
  vec2 ca = (p * (0.0011 + uSpeedT * 0.0032 + gl * 0.012)) * motion;
  vec3 col;
  col.r = texture(uScene, uv + ca).r;
  col.g = texture(uScene, uv).g;
  col.b = texture(uScene, uv - ca).b;
  // radial speed smear
  float blurAmt = (uSpeedT * uSpeedT * 0.045 + gl * 0.02) * motion;
  if (blurAmt > 0.001) {
    vec3 acc = col;
    float wsum = 1.0;
    for (int i = 1; i <= 5; i++) {
      float k = float(i) / 5.0;
      vec2 su = uv - p * blurAmt * k;
      float w = 1.0 - k * 0.55;
      acc += texture(uScene, su).rgb * w;
      wsum += w;
    }
    col = acc / wsum;
  }
  // bloom
  vec3 bloom = texture(uBloom, uv).rgb;
  bloom += texture(uBloom, uv + vec2(0.004, 0.0)).rgb * 0.35;
  bloom += texture(uBloom, uv - vec2(0.004, 0.0)).rgb * 0.35;
  col += bloom * (0.95 + uSpeedT * 0.55 + gl * 0.7);
  // speed lines
  if (uSpeedT > 0.35) {
    float ang = atan(pa.y, pa.x);
    float band = sin(ang * 68.0 + sin(ang * 9.0 + uTime * 0.6) * 2.0);
    float fine = pow(max(band, 0.0), 26.0);
    float mask = smoothstep(0.16, 0.72, r) * (1.0 - smoothstep(0.92, 1.35, r));
    float streak = fine * mask * smoothstep(0.35, 1.0, uSpeedT) * (0.34 * motion);
    col += vec3(1.0, 0.88, 0.72) * streak;
  }
  // hot flash
  col += vec3(1.0, 0.62, 0.35) * uFlash * (0.55 + bloom * 0.6);
  col += vec3(0.85, 0.10, 0.08) * uCrash * (0.35 + r * 0.8);
  // grade
  col *= 0.92;
  col = aces(col);
  col = pow(col, vec3(0.96, 0.985, 1.02));
  // saturation + split toning
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(lum), col, 1.12);
  col += vec3(0.018, 0.006, -0.012) * (1.0 - lum);
  // vignette + grain
  float vig = 1.0 - smoothstep(0.42, 1.22, r) * (0.62 - uSpeedT * 0.12);
  col *= vig;
  float grain = (hash(uv * uRes + fract(uTime) * 71.0) - 0.5) * (0.022 + uSpeedT * 0.018) * motion;
  col += grain;
  col = pow(max(col, 0.0), vec3(1.0 / 2.2));
  outColor = vec4(col, 1.0);
}`);

// ---------------------------------------------------------------- geometry builders
function buildTerrain() {
  const nx = 124, nz = 420;
  const x0 = -1500, x1 = 1500, z0 = 300, z1 = -10500;
  const verts = new Float32Array((nx + 1) * (nz + 1) * 6);
  let o = 0;
  for (let iz = 0; iz <= nz; iz++) {
    const z = lerp(z0, z1, iz / nz);
    for (let ix = 0; ix <= nx; ix++) {
      const x = lerp(x0, x1, ix / nx);
      const y = terrainY(x, z);
      const e = 4;
      const hx = terrainY(x + e, z) - terrainY(x - e, z);
      const hz = terrainY(x, z + e) - terrainY(x, z - e);
      let nxv = -hx, nyv = 2 * e, nzv = -hz;
      const l = Math.hypot(nxv, nyv, nzv);
      nxv /= l; nyv /= l; nzv /= l;
      verts[o++] = x; verts[o++] = y; verts[o++] = z;
      verts[o++] = nxv; verts[o++] = nyv; verts[o++] = nzv;
    }
  }
  const idx = new Uint32Array(nx * nz * 6);
  let ii = 0;
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const a = iz * (nx + 1) + ix;
      const b = a + 1;
      const c = a + (nx + 1);
      const d = c + 1;
      idx[ii++] = a; idx[ii++] = b; idx[ii++] = c;
      idx[ii++] = b; idx[ii++] = d; idx[ii++] = c;
    }
  }
  return { verts, idx, count: idx.length };
}

function coneGeometry(sides = 6) {
  // unit cone: base radius 1 at y=0, tip at y=1; flat normals
  const arr = [];
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const p0 = [Math.cos(a0), 0, Math.sin(a0)];
    const p1 = [Math.cos(a1), 0, Math.sin(a1)];
    const tip = [0, 1, 0];
    arr.push(...p0, ...tip, ...p1);
  }
  return new Float32Array(arr);
}

function buildTrees() {
  const list = [];
  let seed = 1337;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  let guard = 0;
  while (list.length < 2400 && guard < 20000) {
    guard++;
    const z = lerp(220, -10300, rnd());
    const side = rnd() < 0.5 ? -1 : 1;
    const off = 34 + rnd() * 620;
    const x = centerX(z) + side * off;
    const y = terrainY(x, z);
    const rel = y - baseY(z);
    if (rel > 260) continue;
    const slope = Math.abs(terrainY(x + 6, z) - terrainY(x - 6, z)) / 12 + Math.abs(terrainY(x, z + 6) - terrainY(x, z - 6)) / 12;
    if (slope > 0.75) continue;
    const height = 9 + rnd() * 20 * (1 + off / 900);
    const radius = height * (0.20 + rnd() * 0.09);
    list.push([x, y - 1.5, z, height, radius, rnd(), rnd() * 6.283]);
  }
  const inst = new Float32Array(list.length * 8);
  list.forEach((t, i) => {
    inst[i * 8] = t[0]; inst[i * 8 + 1] = t[1]; inst[i * 8 + 2] = t[2]; inst[i * 8 + 3] = t[3];
    inst[i * 8 + 4] = t[4]; inst[i * 8 + 5] = t[5]; inst[i * 8 + 6] = t[6]; inst[i * 8 + 7] = 0;
  });
  return { inst, count: list.length };
}

// ---------------------------------------------------------------- GL buffers
const terrain = buildTerrain();
const terrainVAO = gl.createVertexArray();
gl.bindVertexArray(terrainVAO);
const terrainVBO = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, terrainVBO);
gl.bufferData(gl.ARRAY_BUFFER, terrain.verts, gl.STATIC_DRAW);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
gl.enableVertexAttribArray(1);
gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
const terrainIBO = gl.createBuffer();
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, terrainIBO);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, terrain.idx, gl.STATIC_DRAW);

const treeData = buildTrees();
const treeVAO = gl.createVertexArray();
gl.bindVertexArray(treeVAO);
const treeGeo = coneGeometry(6);
const treeGeoBuf = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, treeGeoBuf);
gl.bufferData(gl.ARRAY_BUFFER, treeGeo, gl.STATIC_DRAW);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
const treeInstBuf = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, treeInstBuf);
gl.bufferData(gl.ARRAY_BUFFER, treeData.inst, gl.STATIC_DRAW);
gl.enableVertexAttribArray(1);
gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0);
gl.vertexAttribDivisor(1, 1);
gl.enableVertexAttribArray(2);
gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);
gl.vertexAttribDivisor(2, 1);

const emptyVAO = gl.createVertexArray();

const FX_MAX_VERTS = 15000;
const FX_STRIDE = 10;
const fxData = new Float32Array(FX_MAX_VERTS * FX_STRIDE);
let fxCount = 0;
const fxVAO = gl.createVertexArray();
gl.bindVertexArray(fxVAO);
const fxVBO = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, fxVBO);
gl.bufferData(gl.ARRAY_BUFFER, fxData.byteLength, gl.DYNAMIC_DRAW);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 2, gl.FLOAT, false, FX_STRIDE * 4, 0);
gl.enableVertexAttribArray(1);
gl.vertexAttribPointer(1, 2, gl.FLOAT, false, FX_STRIDE * 4, 8);
gl.enableVertexAttribArray(2);
gl.vertexAttribPointer(2, 4, gl.FLOAT, false, FX_STRIDE * 4, 16);
gl.enableVertexAttribArray(3);
gl.vertexAttribPointer(3, 2, gl.FLOAT, false, FX_STRIDE * 4, 32);
gl.bindVertexArray(null);

// ---------------------------------------------------------------- framebuffers
let RT = { w: 1, h: 1, scene: null, sceneTex: null, bloomA: null, bloomATex: null, bloomB: null, bloomBTex: null, depthRB: null };
let canvasW = 1, canvasH = 1, cssW = 1, cssH = 1;
let qualityIndex = 3;
const QUALITY_STEPS = [0.55, 0.7, 0.85, 1.0, 1.15];
let dprCap = 1.5;

function makeTex(w, h) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  const internal = hasFloatFBO ? gl.RGBA16F : gl.RGBA8;
  const type = hasFloatFBO ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, gl.RGBA, type, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}
function makeFBO(w, h, withDepth) {
  const tex = makeTex(w, h);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  let rb = null;
  if (withDepth) {
    rb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fbo, tex, rb };
}
function disposeRT(rt) {
  for (const k of ["scene", "bloomA", "bloomB"]) {
    if (rt[k]) { gl.deleteFramebuffer(rt[k].fbo); gl.deleteTexture(rt[k].tex); if (rt[k].rb) gl.deleteRenderbuffer(rt[k].rb); }
  }
}
function resizeTargets() {
  cssW = Math.max(320, window.innerWidth);
  cssH = Math.max(240, window.innerHeight);
  const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
  canvasW = Math.floor(cssW * dpr);
  canvasH = Math.floor(cssH * dpr);
  if (canvas.width !== canvasW || canvas.height !== canvasH) { canvas.width = canvasW; canvas.height = canvasH; }
  const scale = QUALITY_STEPS[qualityIndex];
  const rw = Math.max(2, Math.floor(cssW * Math.min(dpr, 1.25) * scale));
  const rh = Math.max(2, Math.floor(cssH * Math.min(dpr, 1.25) * scale));
  if (RT.w === rw && RT.h === rh && RT.scene) return;
  disposeRT(RT);
  const bw = Math.max(2, Math.floor(rw / 4));
  const bh = Math.max(2, Math.floor(rh / 4));
  RT = { w: rw, h: rh, scene: makeFBO(rw, rh, true), bloomA: makeFBO(bw, bh, false), bloomB: makeFBO(bw, bh, false) };
  if ($("boot-res")) $("boot-res").textContent = `${rw}×${rh} · ${(dpr * scale).toFixed(2)}x`;
  holdQualityUntil = performance.now() + 1100;
}
let holdQualityUntil = 0;
function applyDpr() {
  dprCap = Math.min(window.devicePixelRatio || 1, 1.5);
  resizeTargets();
}
window.addEventListener("resize", resizeTargets);

// ---------------------------------------------------------------- matrix helpers
function perspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}
function lookAt(eye, target, up) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
    1,
  ]);
}
function mul4(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return o;
}

// ---------------------------------------------------------------- input
const keys = new Set();
let pulseBits = 0;
let pointerSteer = { x: 0, y: 0, active: false, id: null, lastX: 0, lastY: 0, touch: false };
let touchTuck = false;
let touchFlare = false;
let padTuck = false, padFlare = false, padStartPrev = false, padPrev = [];
let padAxisSteer = { x: 0, y: 0 };
let steerHold = { x: 0, y: 0 };

function isGameControl(el) { return el && (el.tagName === "BUTTON" || el.tagName === "INPUT" || el.tagName === "SELECT"); }
window.addEventListener("keydown", (e) => {
  // Global keys work even when a modal button owns focus.
  if (e.code === "Escape" && !menuOpen && !summaryOpen && runState === 1) {
    e.preventDefault();
    togglePause();
    return;
  }
  if (e.code === "KeyR" && (summaryOpen || runState === 2 || runState === 3)) {
    e.preventDefault();
    startRun();
    return;
  }
  if (isGameControl(e.target)) return;
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === "KeyQ") pulseBits |= 4;
  else if (e.code === "KeyE") pulseBits |= 8;
  else if (e.code === "KeyZ") pulseBits |= 16;
  else if (e.code === "KeyC") pulseBits |= 32;
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => { keys.clear(); pointerSteer.active = false; touchTuck = false; touchFlare = false; });

canvas.addEventListener("pointerdown", (e) => {
  if (menuOpen || paused || summaryOpen) return;
  pointerSteer.id = e.pointerId;
  pointerSteer.touch = e.pointerType === "touch";
  pointerSteer.lastX = e.clientX; pointerSteer.lastY = e.clientY;
  pointerSteer.active = pointerSteer.touch;
  if (!pointerSteer.touch) {
    pointerSteer.x = clamp((e.clientX - cssW * 0.5) / (cssW * 0.38), -1, 1);
    pointerSteer.y = clamp((cssH * 0.5 - e.clientY) / (cssH * 0.34), -1, 1);
  }
  try { canvas.setPointerCapture(e.pointerId); } catch {}
});
canvas.addEventListener("pointermove", (e) => {
  if (pointerSteer.touch) {
    if (!pointerSteer.active || e.pointerId !== pointerSteer.id) return;
    const dx = (e.clientX - pointerSteer.lastX) / 74;
    const dy = (e.clientY - pointerSteer.lastY) / 74;
    steerHold.x = clamp(steerHold.x + dx * 1.45, -1, 1);
    steerHold.y = clamp(steerHold.y - dy * 1.45, -1, 1);
    pointerSteer.lastX = e.clientX; pointerSteer.lastY = e.clientY;
  } else {
    // mouse uses absolute position from center for direct, low-latency steering
    pointerSteer.x = clamp((e.clientX - cssW * 0.5) / (cssW * 0.38), -1, 1);
    pointerSteer.y = clamp((cssH * 0.5 - e.clientY) / (cssH * 0.34), -1, 1);
  }
});
const endPointer = (e) => {
  if (e.pointerId !== pointerSteer.id) return;
  pointerSteer.active = false; pointerSteer.id = null; pointerSteer.touch = false;
};
canvas.addEventListener("pointerup", endPointer);
canvas.addEventListener("pointercancel", endPointer);
canvas.addEventListener("pointerleave", (e) => { if (!pointerSteer.touch) { pointerSteer.x = 0; pointerSteer.y = 0; } });

// touch buttons
function bindHold(id, set) {
  const el = $(id); if (!el) return;
  const down = (e) => { e.preventDefault(); el.classList.add("is-down"); set(true); try { el.setPointerCapture?.(e.pointerId); } catch {} };
  const up = (e) => { e.preventDefault(); el.classList.remove("is-down"); set(false); };
  el.addEventListener("pointerdown", down);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  el.addEventListener("lostpointercapture", up);
  el.addEventListener("contextmenu", (e) => e.preventDefault());
}
bindHold("t-tuck", (v) => { touchTuck = v; });
bindHold("t-flare", (v) => { touchFlare = v; });
function bindPulse(id, bit) {
  const el = $(id); if (!el) return;
  el.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    el.classList.add("is-down");
    pulseBits |= bit;
    setTimeout(() => el.classList.remove("is-down"), 140);
  });
  el.addEventListener("contextmenu", (e) => e.preventDefault());
}
bindPulse("t-roll-l", 4); bindPulse("t-roll-r", 8);
bindPulse("t-flip-u", 32); bindPulse("t-flip-d", 16);

if (matchMedia("(pointer: coarse)").matches) document.body.classList.add("touch");

function pollGamepad() {
  let pad = null;
  try { pad = [...(navigator.getGamepads?.() || [])].find((p) => p && p.connected) || null; } catch {}
  if (!pad) { padTuck = false; padFlare = false; padAxisSteer.x = 0; padAxisSteer.y = 0; padStartPrev = false; padPrev = []; return; }
  const held = (i) => !!pad.buttons?.[i] && (pad.buttons[i].pressed || (pad.buttons[i].value ?? 0) > 0.5);
  const edge = (i) => held(i) && !padPrev[i];
  const ax = pad.axes?.[0] || 0, ay = pad.axes?.[1] || 0;
  padAxisSteer.x = Math.abs(ax) > 0.16 ? ax : 0;
  padAxisSteer.y = Math.abs(ay) > 0.16 ? -ay : 0;
  padTuck = held(0);
  padFlare = held(1);
  if (edge(4)) pulseBits |= 4;
  if (edge(5)) pulseBits |= 8;
  if (edge(2)) pulseBits |= 16;
  if (edge(3)) pulseBits |= 32;
  const start = held(9);
  if (start && !padStartPrev) {
    if (menuOpen) startRun();
    else if (paused) togglePause();
    else if (summaryOpen) startRun();
    else if (runState === 1) togglePause();
  }
  padStartPrev = start;
  padPrev = (pad.buttons || []).map((b) => !!b && (b.pressed || (b.value ?? 0) > 0.5));
}

// ---------------------------------------------------------------- state / flow
let menuOpen = true;
let paused = false;
let summaryOpen = false;
let runState = 0;
let worldTime = 0;
let stateObj = null;
let pendingSummary = null;
let flashTimeout = null;
let hintTimeout = null;
let best = loadBest();
let bestTrick = 0, topSpeed = 0, runStartedAt = 0;
let flash = 0, glitch = 0, crashAmt = 0, shake = 0;
let summaryShownFor = -1;
let introHintDone = false;
const trail = [];
const particles = [];
const motes = [];
const ringGlowSnapshot = [];
for (let i = 0; i < 90; i++) {
  motes.push({
    ox: (Math.sin(i * 12.9898) * 43758.5453) % 1,
    oy: (Math.sin(i * 78.233) * 12543.123) % 1,
    oz: (Math.sin(i * 39.425) * 18372.11) % 1,
    s: 0.5 + ((i * 7) % 10) / 10,
  });
}

function loadBest() {
  try {
    const raw = JSON.parse(localStorage.getItem("blood-summit-rush-best") || "null");
    if (raw && typeof raw === "object") return { score: Math.max(0, Number(raw.score) || 0), dist: Math.max(0, Number(raw.dist) || 0), runs: Math.max(0, Number(raw.runs) || 0), rings: Math.max(0, Number(raw.rings) || 0) };
  } catch {}
  return { score: 0, dist: 0, runs: 0, rings: 0 };
}
function saveBest() {
  try { localStorage.setItem("blood-summit-rush-best", JSON.stringify(best)); } catch {}
}
function refreshBestUI() {
  $("best-score").textContent = Math.round(best.score).toLocaleString("en-US");
  $("best-dist").textContent = `${Math.round(best.dist).toLocaleString("en-US")} m`;
  $("best-runs").textContent = String(best.runs);
}

function readState() {
  const o = core.outF32;
  return {
    mode: o[0], x: o[1], y: o[2], z: o[3], yaw: o[4], pitch: o[5], roll: o[6], speed: o[7],
    alt: o[8], surge: o[9], surgeT: o[10], score: o[11], dist: o[12], rings: o[13], chain: o[14],
    ringLine: o[15], time: o[16], boostT: o[17], trickType: o[18], trickAngle: o[19], recover: o[20],
    prox: o[21], events: o[22], eventValue: o[23], crashKind: o[24], trickActive: o[25] > 0.5,
    trickTime: o[26], trickDir: o[27], trickChain: o[28], trickFlash: o[30], ringNext: o[31],
  };
}

function startRun() {
  if (paused) resumeAudio();
  core.exports.reset(core.statePtr, STATE_FLOATS);
  menuOpen = false; summaryOpen = false; paused = false; pendingSummary = null;
  $("menu").classList.add("hidden");
  $("over").classList.add("hidden");
  $("pause").classList.add("hidden");
  $("hud").classList.remove("hidden");
  trail.length = 0; particles.length = 0;
  flash = 0; glitch = 0; crashAmt = 0; shake = 0;
  bestTrick = 0; topSpeed = 0; runStartedAt = performance.now();
  introHintDone = false;
  stateObj = readState();
  runState = 1;
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur?.();
  showHint("Thread the rings · skim the deck · hold Tuck to dive · chain tricks low", 4200);
  ensureAudio();
  lastFrame = performance.now();
}
function quitToMenu() {
  core.exports.to_menu(core.statePtr, STATE_FLOATS);
  menuOpen = true; summaryOpen = false; paused = false; pendingSummary = null;
  $("menu").classList.remove("hidden");
  $("over").classList.add("hidden");
  $("pause").classList.add("hidden");
  $("hud").classList.add("hidden");
  trail.length = 0; particles.length = 0;
  runState = 0;
  refreshBestUI();
  resumeAudio();
  audioSetMenu();
  lastFrame = performance.now();
}
function togglePause() {
  if (runState !== 1 || summaryOpen) return;
  paused = !paused;
  $("pause").classList.toggle("hidden", !paused);
  if (paused) { suspendAudio(); $("btn-resume").focus({ preventScroll: true }); }
  else { resumeAudio(); if (document.activeElement?.blur) document.activeElement.blur(); }
  lastFrame = performance.now();
}

function showFlash(text) {
  if (!text) return;
  const el = $("flash");
  el.textContent = text;
  el.classList.remove("show");
  void el.offsetWidth;
  el.classList.add("show");
}
function showHint(text, ms = 3600) {
  const el = $("hint");
  el.textContent = text;
  el.classList.remove("hidden");
  el.style.opacity = "1";
  clearTimeout(hintTimeout);
  hintTimeout = setTimeout(() => { el.style.opacity = "0"; }, ms);
}

function handleEvents(ev, s) {
  if (!ev) return;
  const pts = Math.round(s.eventValue || 0);
  if (ev & 256) { /* finish handled below */ }
  if (ev & 16) { showFlash(`LINE CLEAR +${pts}`); spawnBurst(s.x, s.y, s.z, [1.0, 0.72, 0.3], 26, 1.35); addSurgeFx(); audioChime(880, 0.12); }
  else if (ev & 8) { showFlash(`LANDMARK +${pts}`); spawnBurst(s.x, s.y, s.z, [1.0, 0.35, 0.95], 30, 1.5); addSurgeFx(); audioChime(660, 0.14); }
  else if (ev & 2) { showFlash(`RED GATE +${pts}`); spawnBurst(s.x, s.y, s.z, [1.0, 0.28, 0.2], 18, 1.1); audioChime(520, 0.09); }
  else if (ev & 4) { showFlash(`BOOST GATE +${pts}`); spawnBurst(s.x, s.y, s.z, [0.3, 0.85, 1.0], 18, 1.0); audioChime(740, 0.09); }
  else if (ev & 1) { showFlash(`RING +${pts}`); spawnBurst(s.x, s.y, s.z, [1.0, 0.65, 0.25], 10, 0.8); audioChime(620, 0.07); }
  if (ev & 32) {
    bestTrick = Math.max(bestTrick, pts);
    if (ev & 512) showFlash(`LOW TRICK +${pts}`);
    else if (ev & 1024) showFlash(`COMBO ×2 +${pts}`);
    else showFlash(`TRICK +${pts}`);
    spawnBurst(s.x, s.y, s.z, [0.5, 0.9, 1.0], 14, 0.9);
    audioWhoosh();
  }
  if (ev & 128) {
    showFlash("FLOW SURGE");
    flash = Math.max(flash, 0.4);
    spawnBurst(s.x, s.y, s.z, [1.0, 0.7, 0.3], 24, 1.2);
    audioRiser();
  }
  if (ev & 2048) { showFlash(`NEAR MISS +${pts}`); audioChime(990, 0.05); }
  if (ev & 64) {
    crashAmt = 1; glitch = 1; flash = 0.75; shake = 1.6;
    spawnBurst(s.x, s.y, s.z, [1.0, 0.35, 0.18], 48, 1.7);
    audioCrash();
  }
  if (ev & 256) {
    flash = 0.35;
    spawnBurst(s.x, s.y, s.z, [1.0, 0.8, 0.45], 42, 1.7);
    audioFinish();
  }
}

// ---------------------------------------------------------------- particles / bursts
function spawnBurst(x, y, z, color, n, power) {
  for (let i = 0; i < n; i++) {
    if (particles.length > 180) particles.shift();
    const a = Math.random() * Math.PI * 2;
    const b = (Math.random() - 0.5) * Math.PI;
    const sp = (0.5 + Math.random()) * 16 * power;
    particles.push({
      x, y, z,
      vx: Math.cos(a) * Math.cos(b) * sp,
      vy: Math.sin(b) * sp,
      vz: Math.sin(a) * Math.cos(b) * sp,
      life: 0, max: 0.6 + Math.random() * 0.7,
      size: (0.5 + Math.random() * 1.2) * power,
      color: [...color],
    });
  }
}
function addSurgeFx() { /* subtle flash handled by showFlash */ }

// ---------------------------------------------------------------- audio
const audio = {
  ctx: null, master: null, windGain: null, windFilter: null, windHiGain: null, windHiFilter: null,
  enabled: localStorage.getItem("blood-summit-muted") !== "1", noiseBuf: null, beatTimer: null,
};
function ensureAudio() {
  if (audio.ctx) { if (audio.ctx.state === "suspended" && !paused) audio.ctx.resume(); return; }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  const ctx = new Ctx();
  audio.ctx = ctx;
  const master = ctx.createGain();
  master.gain.value = audio.enabled ? 0.72 : 0;
  master.connect(ctx.destination);
  audio.master = master;
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let lastV = 0;
  for (let i = 0; i < len; i++) { lastV = lastV * 0.7 + (Math.random() * 2 - 1) * 0.3; d[i] = lastV; }
  audio.noiseBuf = buf;
  const src = ctx.createBufferSource();
  src.buffer = buf; src.loop = true;
  const low = ctx.createBiquadFilter(); low.type = "lowpass"; low.frequency.value = 240; low.Q.value = 0.7;
  const lowGain = ctx.createGain(); lowGain.gain.value = 0;
  src.connect(low).connect(lowGain).connect(master);
  const hi = ctx.createBiquadFilter(); hi.type = "bandpass"; hi.frequency.value = 900; hi.Q.value = 0.7;
  const hiGain = ctx.createGain(); hiGain.gain.value = 0;
  src.connect(hi).connect(hiGain).connect(master);
  src.start();
  audio.windGain = lowGain; audio.windFilter = low;
  audio.windHiGain = hiGain; audio.windHiFilter = hi;
  audioSetMenu();
}
function audioSetMenu() {
  if (!audio.ctx) return;
  const t = audio.ctx.currentTime;
  audio.windGain?.gain.setTargetAtTime(0.05, t, 0.3);
  audio.windHiGain?.gain.setTargetAtTime(0.008, t, 0.3);
  audio.windFilter?.frequency.setTargetAtTime(180, t, 0.3);
  audio.windHiFilter?.frequency.setTargetAtTime(520, t, 0.3);
}
function audioUpdate(speed, state) {
  if (!audio.ctx) return;
  const t = audio.ctx.currentTime;
  const sp = clamp((speed - 20) / 110, 0, 1.15);
  const g = state === 1 || state === 2 || state === 3 ? sp : 0.06;
  audio.windGain?.gain.setTargetAtTime(0.06 + g * 0.34, t, 0.12);
  audio.windHiGain?.gain.setTargetAtTime(0.004 + g * g * 0.22, t, 0.12);
  audio.windFilter?.frequency.setTargetAtTime(180 + sp * 520, t, 0.15);
  audio.windHiFilter?.frequency.setTargetAtTime(500 + sp * 1700, t, 0.15);
}
function suspendAudio() { try { audio.ctx?.suspend(); } catch {} }
function resumeAudio() { try { audio.ctx?.resume(); } catch {} }
function setMuted(muted) {
  audio.enabled = !muted;
  try { localStorage.setItem("blood-summit-muted", muted ? "1" : "0"); } catch {}
  if (audio.master && audio.ctx) audio.master.gain.setTargetAtTime(muted ? 0 : 0.72, audio.ctx.currentTime, 0.04);
  const btn = $("btn-sound");
  btn.setAttribute("aria-pressed", String(!muted));
  btn.classList.toggle("off", muted);
}
function tone(freq, dur, type = "sine", gain = 0.12, slide = 0) {
  if (!audio.ctx || !audio.enabled) return;
  const ctx = audio.ctx, t = ctx.currentTime;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(audio.master);
  o.start(t); o.stop(t + dur + 0.02);
}
function noiseBurst(dur, freq, gain, q = 0.8, slideTo = null) {
  if (!audio.ctx || !audio.noiseBuf || !audio.enabled) return;
  const ctx = audio.ctx, t = ctx.currentTime;
  const src = ctx.createBufferSource(); src.buffer = audio.noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (slideTo) f.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(audio.master);
  src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.02);
}
function audioChime(freq, dur) { tone(freq, 0.16 + dur, "sine", 0.11); tone(freq * 1.5, 0.12 + dur * 0.5, "triangle", 0.05); }
function audioWhoosh() { noiseBurst(0.32, 500, 0.18, 1.2, 180); tone(180, 0.22, "sawtooth", 0.035, -80); }
function audioRiser() { noiseBurst(0.55, 300, 0.2, 0.9, 2800); tone(220, 0.5, "triangle", 0.08, 500); }
function audioCrash() { noiseBurst(0.9, 180, 0.55, 0.5, 60); tone(70, 0.6, "sawtooth", 0.25, -40); }
function audioFinish() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.45, "triangle", 0.1), i * 90)); }

// ---------------------------------------------------------------- render helpers
const SUN_DIR = (() => { const v = [-0.38, 0.15, -0.91]; const l = Math.hypot(...v); return v.map((x) => x / l); })();
let lastFrame = performance.now();
let frameMsEma = 16, fpsCount = 0, fpsAcc = 0, fpsAt = 0;
let fpsShown = 60;
let cam = null;

function buildCamera(s, now) {
  const calm = reducedMotion ? 0.2 : 1;
  const speedT = clamp((s.speed - 25) / 85, 0, 1);
  const cp = Math.cos(s.pitch);
  const fx = Math.sin(s.yaw) * cp, fy = Math.sin(s.pitch), fz = -Math.cos(s.yaw) * cp;
  // basis of player's frame
  let rx = -fz, ry = 0, rz = fx;
  const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
  let ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
  const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
  const bank = s.roll * (reducedMotion ? 0.1 : 0.34);
  const cb = Math.cos(bank), sb = Math.sin(bank);
  const r2x = rx * cb + ux * sb, r2y = ry * cb + uy * sb, r2z = rz * cb + uz * sb;
  const u2x = ux * cb - rx * sb, u2y = uy * cb - ry * sb, u2z = uz * cb - rz * sb;
  // chase camera
  const crashPull = s.mode === 2 ? (1 - Math.max(0, 1 - (now - (pendingSummary?.start || now)) / 800)) * 10 : 0;
  const dist = (10.8 + speedT * 4.4) + crashPull;
  const height = 3.2 + speedT * 0.4 + crashPull * 0.15;
  const sh = shake * 0.55 * calm;
  const n1 = Math.sin(now * 0.047) * sh, n2 = Math.cos(now * 0.039) * sh;
  const camPos = [
    s.x - fx * dist + u2x * height + r2x * (0.65 + n1),
    s.y - fy * dist + u2y * height + r2y * (0.65 + n2),
    s.z - fz * dist + u2z * height + r2z * (0.65 + n1 * 0.6),
  ];
  const lookAhead = (s.mode === 2 ? 2.0 : 20 + speedT * 13);
  const target = [s.x + fx * lookAhead, s.y + fy * lookAhead + 1.1, s.z + fz * lookAhead];
  let cfx = target[0] - camPos[0], cfy = target[1] - camPos[1], cfz = target[2] - camPos[2];
  const cfl = Math.hypot(cfx, cfy, cfz) || 1; cfx /= cfl; cfy /= cfl; cfz /= cfl;
  // camera up blends world up with player rolled up
  const rollMix = reducedMotion ? 0.12 : 0.55;
  let upx = u2x * rollMix, upy = 1 - rollMix + u2y * rollMix, upz = u2z * rollMix;
  let crx = cfy * upz - cfz * upy, cry = cfz * upx - cfx * upz, crz = cfx * upy - cfy * upx;
  const crl = Math.hypot(crx, cry, crz) || 1; crx /= crl; cry /= crl; crz /= crl;
  const cux = cry * cfz - crz * cfy, cuy = crz * cfx - crx * cfz, cuz = crx * cfy - cry * cfx;
  const fovDeg = (62 + speedT * 26 + Math.min(12, s.surgeT > 0 ? 8 : 0)) * (reducedMotion ? 0.9 : 1);
  const fov = (fovDeg * Math.PI) / 180;
  const aspect = cssW / cssH;
  const tanHalf = Math.tan(fov / 2);
  return {
    pos: camPos, fwd: [cfx, cfy, cfz], right: [crx, cry, crz], up: [cux, cuy, cuz],
    aspect, tanHalf, fov, speedT,
  };
}
function project(x, y, z) {
  const c = cam;
  const dx = x - c.pos[0], dy = y - c.pos[1], dz = z - c.pos[2];
  const zc = dx * c.fwd[0] + dy * c.fwd[1] + dz * c.fwd[2];
  if (zc < 0.8) return null;
  const xc = dx * c.right[0] + dy * c.right[1] + dz * c.right[2];
  const yc = dx * c.up[0] + dy * c.up[1] + dz * c.up[2];
  const inv = 1 / (zc * c.tanHalf);
  const sx = (xc * inv / c.aspect * 0.5 + 0.5) * cssW;
  const sy = (0.5 - yc * inv * 0.5) * cssH;
  const scale = cssH / (2 * zc * c.tanHalf);
  return { x: sx, y: sy, z: zc, scale };
}

// fx vertex push: screen px -> clip, uv, rgba, meta
function pushVert(px, py, u, v, col, style, param) {
  if (fxCount >= FX_MAX_VERTS) return;
  const o = fxCount * FX_STRIDE;
  fxData[o] = (px / cssW) * 2 - 1;
  fxData[o + 1] = 1 - (py / cssH) * 2;
  fxData[o + 2] = u; fxData[o + 3] = v;
  fxData[o + 4] = col[0]; fxData[o + 5] = col[1]; fxData[o + 6] = col[2]; fxData[o + 7] = col[3];
  fxData[o + 8] = style; fxData[o + 9] = param;
  fxCount++;
}
function addQuadPts(p0, p1, p2, p3, col, style, param) {
  const uv = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const pts = [p0, p1, p2, p3];
  const order = [0, 1, 2, 0, 2, 3];
  for (const k of order) pushVert(pts[k][0], pts[k][1], uv[k][0], uv[k][1], col, style, param);
}
function addRect(cx, cy, hw, hh, rot, col, style, param) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const ax = hw * c, ay = hw * s, bx = -hh * s, by = hh * c;
  addQuadPts([cx - ax - bx, cy - ay - by], [cx + ax - bx, cy + ay - by], [cx + ax + bx, cy + ay + by], [cx - ax + bx, cy - ay + by], col, style, param);
}
function addGlow(x, y, radius, col, style = 1, param = 1) {
  addQuadPts([x - radius, y - radius], [x + radius, y - radius], [x + radius, y + radius], [x - radius, y + radius], col, style, param);
}
function addRibbonSegment(x0, y0, x1, y1, hw0, hw1, col0, col1, style, param) {
  let dx = x1 - x0, dy = y1 - y0;
  const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
  const nx = -dy, ny = dx;
  const p0 = [x0 + nx * hw0, y0 + ny * hw0], p1 = [x1 + nx * hw1, y1 + ny * hw1];
  const p2 = [x1 - nx * hw1, y1 - ny * hw1], p3 = [x0 - nx * hw0, y0 - ny * hw0];
  // uv: x across, y along (0 at start, 1 at end)
  const verts = [
    [p0, -1, 0, col0], [p3, 1, 0, col0], [p2, 1, 1, col1],
    [p0, -1, 0, col0], [p2, 1, 1, col1], [p1, -1, 1, col1],
  ];
  for (const [pt, u, v, col] of verts) pushVert(pt[0], pt[1], u, v, col, style, param);
}

function buildFx(s, now, dt) {
  fxCount = 0;
  const o = core.outF32;
  const col = [1, 1, 1, 1];
  // --- upcoming rings
  for (let i = 0; i < 16; i++) {
    const off = 32 + i * 6;
    const rz = o[off + 2];
    if (rz === 0 && o[off + 3] === 0) continue;
    const rx = o[off], ry = o[off + 1], rr = o[off + 3], kind = o[off + 4] | 0, isNext = o[off + 5] > 0.5;
    const p = project(rx, ry, rz);
    if (!p || p.z < 5 || p.z > 1900) continue;
    const pr = rr * p.scale;
    if (pr < 0.6 || pr > cssH * 3.2) continue;
    const base = [
      [1.0, 0.58, 0.22],
      [1.0, 0.24, 0.18],
      [0.24, 0.86, 1.0],
      [1.0, 0.35, 0.92],
    ][clamp(kind, 0, 3)];
    const pulse = isNext ? 1.0 + 0.35 * Math.sin(worldTime * 6.5) : 0.82;
    const fogFade = clamp(1 - (p.z - 700) / 1200, 0.15, 1);
    const inten = (kind === 3 ? 1.15 : 0.86) * pulse * fogFade;
    // glow halo
    addGlow(p.x, p.y, pr * 2.9, [base[0], base[1], base[2], 0.10 * inten], 1, 1.1);
    // ring quad; uv radius 0.62 corresponds to ring radius
    const half = pr / 0.62;
    addRect(p.x, p.y, half, half, 0, [base[0] * 0.95, base[1] * 0.95, base[2] * 0.95, inten], 0, kind + worldTime * 0.6);
    if (isNext && !ringGlowSnapshot[i]) ringGlowSnapshot[i] = 1;
  }
  // --- obstacles
  for (let i = 0; i < 16; i++) {
    const off = 128 + i * 6;
    const oz = o[off + 2];
    if (oz === 0 && o[off + 1] === 0 && o[off + 3] === 0) continue;
    const ox = o[off], oy = o[off + 1], orad = o[off + 3], kind = o[off + 4] | 0, param = o[off + 5];
    if (oz > s.z + 20 || oz < s.z - 1600) continue;
    if (kind === 0) {
      // crystal pillar
      const pb = project(ox, oy, oz);
      const pt = project(ox, oy + param, oz);
      if (!pb || !pt || pb.z < 2) continue;
      const wpx = Math.max(2, orad * pb.scale);
      const dx = pt.x - pb.x, dy = pt.y - pb.y;
      const l = Math.hypot(dx, dy) || 1;
      const nx = -dy / l * wpx, ny = dx / l * wpx;
      const fade = clamp(1 - (pb.z - 900) / 900, 0.08, 1);
      const colr = [1.0, 0.25, 0.2, 0.62 * fade];
      // uv.y needs 0 at base (pb) -> 1 at top (pt); addQuadPts order has uv corners; build custom ribbon
      const verts = [
        [pb.x - nx, pb.y - ny, -1, 0], [pb.x + nx, pb.y + ny, 1, 0], [pt.x + nx, pt.y + ny, 1, 1],
        [pb.x - nx, pb.y - ny, -1, 0], [pt.x + nx, pt.y + ny, 1, 1], [pt.x - nx, pt.y - ny, -1, 1],
      ];
      for (const [x, y, u, v] of verts) pushVert(x, y, u, v, colr, 4, param * 0.2);
      addGlow(pt.x, pt.y, wpx * 1.4, [1.0, 0.35, 0.2, 0.22 * fade], 1, 1);
      addGlow(pb.x, pb.y, wpx * 1.9, [1.0, 0.22, 0.18, 0.12 * fade], 1, 0.9);
    } else {
      // rotating energy rotor
      const pc = project(ox, oy, oz);
      if (!pc || pc.z < 4) continue;
      const sr = orad * pc.scale;
      if (sr < 1 || sr > cssH * 2.6) continue;
      const fade = clamp(1 - (pc.z - 900) / 1000, 0.08, 1);
      const colr = [1.0, 0.22, 0.55, 0.55 * fade];
      addGlow(pc.x, pc.y, sr * 1.75, [1.0, 0.15, 0.45, 0.07 * fade], 1, 1.0);
      addGlow(pc.x, pc.y, sr * 0.35, [1.0, 0.5, 0.7, 0.3 * fade], 1, 1.1);
      for (let k = 0; k < 3; k++) {
        const ang = param + (k / 3) * Math.PI * 2;
        const ex = ox + Math.cos(ang) * orad;
        const ey = oy + Math.sin(ang) * orad;
        const pe = project(ex, ey, oz);
        if (!pe) continue;
        addRibbonSegment(pc.x, pc.y, pe.x, pe.y, Math.max(1.2, sr * 0.045), Math.max(0.6, sr * 0.015), [1.0, 0.25, 0.55, 0.42 * fade], [1.0, 0.45, 0.7, 0.08 * fade], 5, param + k * 0.7);
      }
    }
  }
  // --- trail samples
  if (s.mode === 1 || s.mode === 0) {
    const lastT = trail[trail.length - 1];
    if (!lastT || Math.hypot(s.x - lastT[0], s.y - lastT[1], s.z - lastT[2]) > 0.4) {
      trail.push([s.x, s.y, s.z]);
      if (trail.length > 44) trail.shift();
    }
  } else if (s.mode === 2) {
    // trail burns away on crash
  }
  if (trail.length > 1) {
    const proj = trail.map((p) => project(p[0], p[1], p[2]));
    for (let i = 1; i < trail.length; i++) {
      const a = proj[i - 1], b = proj[i];
      if (!a || !b) continue;
      const t0 = i / trail.length, t1 = (i + 1) / trail.length;
      const nearFade = clamp((Math.min(a.z, b.z) - 10) / 14, 0.0, 1.0);
      if (nearFade <= 0) continue;
      if (Math.max(Math.abs(a.x), Math.abs(a.y), Math.abs(b.x), Math.abs(b.y)) > Math.max(cssW, cssH) * 2.2) continue;
      const hw0 = (0.4 + t0 * 1.1) * clamp(a.scale * 0.75, 1.5, 8) * nearFade;
      const hw1 = (0.4 + t1 * 1.1) * clamp(b.scale * 0.75, 1.5, 8) * nearFade;
      const colA = t0 > 0.75 ? [1.0, 0.72, 0.42, 0.45 * t0 * nearFade] : [0.3, 0.72, 1.0, 0.28 * t0 * nearFade];
      const colB = t1 > 0.75 ? [1.0, 0.72, 0.42, 0.45 * t1 * nearFade] : [0.3, 0.72, 1.0, 0.28 * t1 * nearFade];
      addRibbonSegment(a.x, a.y, b.x, b.y, hw0, hw1, colA, colB, 2, 0);
    }
  }
  // --- particles burst
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.life += dt;
    if (pt.life >= pt.max) { particles.splice(i, 1); continue; }
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
    pt.vx *= 1 - 1.8 * dt; pt.vy -= 7 * dt; pt.vz *= 1 - 1.8 * dt;
    const pr = project(pt.x, pt.y, pt.z);
    if (!pr) continue;
    const lf = 1 - pt.life / pt.max;
    const size = Math.max(2, pt.size * clamp(pr.scale * 1.2, 4, 26));
    addGlow(pr.x, pr.y, size, [pt.color[0], pt.color[1], pt.color[2], lf * 0.85], 1, lf);
  }
  // --- drifting snow / dust motes around the camera
  const box = 150;
  for (let i = 0; i < motes.length; i++) {
    const m = motes[i];
    let mx = (m.ox * box * 2 + cam.pos[0] * 0.2 + Math.sin(worldTime * 0.4 + i) * 4) % (box * 2);
    let my = (m.oy * box * 1.2 + cam.pos[1] * 0.2 - worldTime * (1.5 + m.s * 2)) % (box * 1.2);
    let mz = (m.oz * box * 2 + cam.pos[2] * 0.4) % (box * 2);
    if (mx < 0) mx += box * 2; if (my < 0) my += box * 1.2; if (mz < 0) mz += box * 2;
    const wx = cam.pos[0] - box + mx, wy = cam.pos[1] - box * 0.6 + my, wz = cam.pos[2] - box + mz;
    const pr = project(wx, wy, wz);
    if (!pr || pr.z < 7 || pr.z > 200) continue;
    const near = clamp((pr.z - 7) / 10, 0, 1);
    const sz = Math.min(5.5, Math.max(0.8, pr.scale * (0.02 + m.s * 0.018) * 2.2)) * (0.6 + 0.4 * near);
    const warm = smoothstep(0.1, 0.7, s.prog || 0) < 0.5;
    addGlow(pr.x, pr.y, sz, warm ? [1.0, 0.78, 0.55, 0.34 * near] : [0.75, 0.9, 1.0, 0.38 * near], 6, 1);
  }
  // --- player wingsuit
  const pp = project(s.x, s.y, s.z);
  if (pp && s.mode !== 2) {
    const size = cssH * (reducedMotion ? 0.06 : 0.072);
    const rollVis = s.roll * 0.85 + (s.trickType === 1 ? s.trickAngle : 0);
    const flipSquash = s.trickType === 2 ? Math.max(0.28, Math.abs(Math.cos(s.trickAngle * 0.5)) * 1.0) : 1;
    const tuck = keys.has("Space") || touchTuck || padTuck ? 1 : 0;
    addGlow(pp.x, pp.y, size * 1.75, [1.0, 0.42, 0.16, 0.16], 1, 1);
    addGlow(pp.x, pp.y, size * 1.1, [0.45, 0.75, 1.0, 0.07], 1, 1);
    const hw = size * 1.32, hh = size * 1.05 * flipSquash;
    const c = Math.cos(rollVis), sn = Math.sin(rollVis);
    const ax = hw * c, ay = hw * sn, bx = -hh * sn, by = hh * c;
    const pts = [[pp.x - ax - bx, pp.y - ay - by], [pp.x + ax - bx, pp.y + ay - by], [pp.x + ax + bx, pp.y + ay + by], [pp.x - ax + bx, pp.y - ay + by]];
    const uv = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const order = [0, 1, 2, 0, 2, 3];
    // use meta param=tuck, and uv directly
    const colP = [0.72, 0.42, 0.22, 1.0];
    for (const k of order) pushVert(pts[k][0], pts[k][1], uv[k][0], uv[k][1], colP, 3, tuck);
  }
}

// ---------------------------------------------------------------- render frame
function drawFullscreen() {
  gl.bindVertexArray(emptyVAO);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

function render(now, dt, s) {
  cam = buildCamera(s, now);
  const prog = clamp(-s.z / 9000, 0, 1);
  s.prog = prog;
  // update camera-dependent world time / fx
  buildFx(s, now, dt);

  // ---- scene pass
  gl.bindFramebuffer(gl.FRAMEBUFFER, RT.scene.fbo);
  gl.viewport(0, 0, RT.w, RT.h);
  gl.disable(gl.BLEND);
  gl.disable(gl.DEPTH_TEST);
  gl.depthMask(true);
  gl.clearColor(0.01, 0.015, 0.03, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  // sky
  gl.useProgram(skyProg.p);
  gl.uniformMatrix3fv(skyProg.loc.uCam, false, new Float32Array([
    cam.right[0], cam.right[1], cam.right[2],
    cam.up[0], cam.up[1], cam.up[2],
    cam.fwd[0], cam.fwd[1], cam.fwd[2],
  ]));
  gl.uniform1f(skyProg.loc.uTanHalf, cam.tanHalf);
  gl.uniform1f(skyProg.loc.uAspect, cam.aspect);
  gl.uniform1f(skyProg.loc.uTime, worldTime);
  gl.uniform1f(skyProg.loc.uProg, prog);
  drawFullscreen();

  // terrain + trees
  const view = lookAt(cam.pos, [cam.pos[0] + cam.fwd[0], cam.pos[1] + cam.fwd[1], cam.pos[2] + cam.fwd[2]], cam.up);
  const projM = perspective(cam.fov, cam.aspect, 0.6, 12000);
  const vp = mul4(projM, view);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.depthMask(true);
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.BACK);

  gl.useProgram(terrainProg.p);
  gl.uniformMatrix4fv(terrainProg.loc.uViewProj, false, vp);
  gl.uniform3fv(terrainProg.loc.uCamPos, cam.pos);
  gl.uniform3fv(terrainProg.loc.uSunDir, SUN_DIR);
  gl.uniform1f(terrainProg.loc.uTime, worldTime);
  gl.uniform1f(terrainProg.loc.uProg, prog);
  gl.bindVertexArray(terrainVAO);
  gl.drawElements(gl.TRIANGLES, terrain.count, gl.UNSIGNED_INT, 0);

  gl.disable(gl.CULL_FACE);
  gl.useProgram(treeProg.p);
  gl.uniformMatrix4fv(treeProg.loc.uViewProj, false, vp);
  gl.uniform3fv(treeProg.loc.uCamPos, cam.pos);
  gl.uniform1f(treeProg.loc.uTime, worldTime);
  gl.uniform1f(treeProg.loc.uProg, prog);
  gl.bindVertexArray(treeVAO);
  gl.drawArraysInstanced(gl.TRIANGLES, 0, treeGeo.length / 3, treeData.count);

  // ---- additive world FX
  gl.disable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);
  gl.useProgram(fxProg.p);
  gl.uniform1f(fxProg.loc.uTime, worldTime);
  gl.bindVertexArray(fxVAO);
  gl.bindBuffer(gl.ARRAY_BUFFER, fxVBO);
  if (fxCount > 0) gl.bufferSubData(gl.ARRAY_BUFFER, 0, fxData, 0, fxCount * FX_STRIDE);
  gl.drawArrays(gl.TRIANGLES, 0, fxCount);
  gl.disable(gl.BLEND);

  // ---- bloom bright pass
  gl.bindVertexArray(emptyVAO);
  const bw = RT.bloomA.fbo ? RT.bloomA.fbo : null;
  // find sizes
  const bTexW = Math.max(2, Math.floor(RT.w / 4));
  const bTexH = Math.max(2, Math.floor(RT.h / 4));
  gl.bindFramebuffer(gl.FRAMEBUFFER, RT.bloomA.fbo);
  gl.viewport(0, 0, bTexW, bTexH);
  gl.useProgram(brightProg.p);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, RT.scene.tex);
  gl.uniform1i(brightProg.loc.uTex, 0);
  gl.uniform2f(brightProg.loc.uTexel, 1 / RT.w, 1 / RT.h);
  gl.uniform1f(brightProg.loc.uThreshold, 1.05);
  drawFullscreen();

  // ---- blur H/V twice
  gl.useProgram(blurProg.p);
  gl.uniform1i(blurProg.loc.uTex, 0);
  for (let pass = 0; pass < 2; pass++) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, RT.bloomB.fbo);
    gl.viewport(0, 0, bTexW, bTexH);
    gl.bindTexture(gl.TEXTURE_2D, RT.bloomA.tex);
    gl.uniform2f(blurProg.loc.uDir, (1.0 + pass * 0.8) / bTexW, 0);
    drawFullscreen();
    gl.bindFramebuffer(gl.FRAMEBUFFER, RT.bloomA.fbo);
    gl.bindTexture(gl.TEXTURE_2D, RT.bloomB.tex);
    gl.uniform2f(blurProg.loc.uDir, 0, (1.0 + pass * 0.8) / bTexH);
    drawFullscreen();
  }

  // ---- final composite to canvas
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, canvasW, canvasH);
  gl.useProgram(finalProg.p);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, RT.scene.tex);
  gl.uniform1i(finalProg.loc.uScene, 0);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, RT.bloomA.tex);
  gl.uniform1i(finalProg.loc.uBloom, 1);
  gl.uniform2f(finalProg.loc.uRes, canvasW, canvasH);
  gl.uniform1f(finalProg.loc.uTime, worldTime);
  gl.uniform1f(finalProg.loc.uSpeedT, cam.speedT);
  gl.uniform1f(finalProg.loc.uFlash, flash);
  gl.uniform1f(finalProg.loc.uGlitch, glitch);
  gl.uniform1f(finalProg.loc.uCrash, crashAmt);
  gl.uniform1f(finalProg.loc.uCalm, reducedMotion ? 0.15 : 1);
  drawFullscreen();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindVertexArray(null);
}

// ---------------------------------------------------------------- HUD updates
let hudCache = "";
function updateHud(s) {
  $("h-speed").textContent = Math.round(s.speed * 3.6);
  $("h-alt").textContent = Math.round(Math.max(0, s.alt));
  $("h-score").textContent = Math.round(s.score).toLocaleString("en-US");
  $("h-dist").innerHTML = `${Math.round(s.dist).toLocaleString("en-US")}<small>M</small>`;
  $("h-rings").textContent = String(s.rings);
  $("h-time").innerHTML = `${s.time.toFixed(1)}<small>S</small>`;
  const spdPct = clamp((s.speed * 3.6 / 480) * 100, 0, 100);
  $("speed-fill").style.width = `${spdPct}%`;
  const surgePct = clamp(s.surge, 0, 1) * 100;
  $("surge-fill").style.width = `${surgePct}%`;
  $("surge-pct").textContent = s.surgeT > 0 ? "SURGE!" : `${Math.round(surgePct)}%`;
  $("surge-label").textContent = s.surgeT > 0 ? "FLOW SURGE ACTIVE" : "FLOW SURGE";
  document.querySelector(".surge-wrap")?.classList.toggle("active", s.surgeT > 0);
  const lowOn = s.prox > 1.45;
  $("low-tag").classList.toggle("hidden", !lowOn);
  if (lowOn) $("prox-mult").textContent = `×${s.prox.toFixed(1)}`;
  $("recover-tag").classList.toggle("hidden", !(s.recover > 0.05));
  const comboOn = s.chain >= 2;
  $("combo").classList.toggle("hidden", !comboOn);
  if (comboOn) $("combo-num").textContent = `×${Math.min(s.chain, 8)}`;
  const finishIn = s.z + 9000;
  $("finish-cue").classList.toggle("hidden", !(s.mode === 1 && finishIn > 0 && finishIn < 650));
  $("tel-sim").textContent = `SIM ${(simMsEma * 1000).toFixed(1)} µs`;
  $("boot-sim").textContent = `${(simMsEma * 1000).toFixed(1)} µs/tick`;
  $("tel-fps").textContent = `${fpsShown} FPS`;
  $("boot-sim").textContent = `${(simMsEma * 1000).toFixed(1)} µs/tick`;
}

function showSummary(s, finished) {
  summaryOpen = true;
  const sc = Math.round(s.score);
  const dist = Math.round(s.dist);
  const newBest = sc > best.score;
  best.score = Math.max(best.score, sc);
  best.dist = Math.max(best.dist, dist);
  best.rings = Math.max(best.rings, s.rings);
  best.runs += 1;
  saveBest();
  refreshBestUI();
  $("over-eyebrow").textContent = finished ? "RUN COMPLETE" : "IMPACT";
  $("over-title").textContent = finished ? "VALLEY RUNOUT" : crashTitle(s.crashKind);
  let medal = "none", medalText = "NO MEDAL";
  if (finished) {
    if (sc >= 12000) { medal = "gold"; medalText = "GOLD RUN"; }
    else if (sc >= 8000) { medal = "silver"; medalText = "SILVER RUN"; }
    else if (sc >= 4500) { medal = "bronze"; medalText = "BRONZE RUN"; }
    else { medal = "none"; medalText = "FINISHED"; }
  } else {
    medal = "none"; medalText = dist > 0 ? `${dist.toLocaleString("en-US")} M DEEP` : "NO MEDAL";
  }
  const medalEl = $("over-medal");
  medalEl.textContent = medalText;
  medalEl.className = `medal ${medal}`;
  $("over-score").textContent = sc.toLocaleString("en-US");
  $("over-dist").textContent = `${dist.toLocaleString("en-US")} m`;
  $("over-top").textContent = `${Math.round(topSpeed)} km/h`;
  $("over-rings").textContent = String(s.rings);
  $("over-time").textContent = `${s.time.toFixed(1)} s`;
  $("over-trick").textContent = Math.round(bestTrick).toLocaleString("en-US");
  $("over-best").textContent = newBest ? `NEW BEST · ${sc.toLocaleString("en-US")}` : `BEST ${Math.round(best.score).toLocaleString("en-US")}`;
  $("over-note").textContent = finished ? "Completed the full 9,000 m descent." : "The mountain always wins the first few rounds.";
  $("hud").classList.add("hidden");
  $("over").classList.remove("hidden");
  $("btn-again").focus({ preventScroll: true });
  if (finished) showFlash(""); // no-op
}
function crashTitle(kind) {
  if (kind === 0) return "KISSED THE MOUNTAIN";
  if (kind === 1) return "PILLAR PROBLEM";
  if (kind === 2) return "CHOPPED BY THE ROTOR";
  return "SPLATTED ON THE RIDGE";
}

// ---------------------------------------------------------------- main loop
function frame(now) {
  requestAnimationFrame(frame);
  if (!core.exports) return;
  const realDt = Math.min((now - lastFrame) / 1000, 0.05);
  lastFrame = now;
  const dt = paused ? 0 : realDt;

  // input
  pollGamepad();
  if (!paused && !summaryOpen) worldTime += realDt;
  let input = 0;
  if (runState === 1 && !paused && !summaryOpen) {
    if (keys.has("Space") || touchTuck || padTuck) input |= 1;
    if (keys.has("ShiftLeft") || keys.has("ShiftRight") || touchFlare || padFlare) input |= 2;
    input |= pulseBits;
    pulseBits = 0;
  } else {
    pulseBits = 0;
  }
  // steering axes
  let ax = 0, ay = 0;
  if (runState === 1 && !paused && !summaryOpen) {
    if (keys.has("ArrowLeft") || keys.has("KeyA")) ax -= 1;
    if (keys.has("ArrowRight") || keys.has("KeyD")) ax += 1;
    if (keys.has("ArrowUp") || keys.has("KeyW")) ay += 1;
    if (keys.has("ArrowDown") || keys.has("KeyS")) ay -= 1;
    if (pointerSteer.touch) { ax += steerHold.x; ay += steerHold.y; }
    else { ax += pointerSteer.x * 0.9; ay += pointerSteer.y * 0.9; }
    ax += padAxisSteer.x; ay += padAxisSteer.y;
    ax = clamp(ax, -1, 1); ay = clamp(ay, -1, 1);
    // decay touch steering
    if (pointerSteer.touch) {
      steerHold.x *= Math.exp(-1.8 * realDt);
      steerHold.y *= Math.exp(-1.8 * realDt);
    }
  }

  // tick Blood core
  const tickActive = !paused && !summaryOpen;
  let events = 0;
  if (tickActive) {
    const t0 = performance.now();
    events = core.exports.tick(core.statePtr, STATE_FLOATS, input, ax, ay, dt, core.outPtr, OUT_FLOATS) >>> 0;
    const tickMs = performance.now() - t0;
    simMsEma = simMsEma * 0.92 + tickMs * 0.08;
    stateObj = readState();
    const s = stateObj;
    runState = s.mode;
    if (s.mode === 1) {
      topSpeed = Math.max(topSpeed, s.speed * 3.6);
      if (!introHintDone && s.time > 5.5) { introHintDone = true; }
    }
    if (events) handleEvents(events, s);
    // pending summary for crash/finish
    if ((s.mode === 2 || s.mode === 3) && !pendingSummary && !summaryOpen) {
      pendingSummary = { at: now + (s.mode === 2 ? 850 : 600), finished: s.mode === 3, start: now };
    }
    if (pendingSummary && now >= pendingSummary.at && !summaryOpen) {
      pendingSummary = null;
      showSummary(s, s.mode === 3);
    }
  }

  // decay screen FX even through summary
  const s = stateObj || readState();
  const decay = paused ? 0 : realDt;
  flash = Math.max(0, flash - decay * 2.4);
  glitch = Math.max(0, glitch - decay * 3.0);
  crashAmt = Math.max(0, crashAmt - decay * 1.25);
  shake = Math.max(0, shake - decay * 3.2);
  if (s.mode === 1 && s.surgeT > 0) shake = Math.max(shake, 0.25);

  // adaptive resolution
  frameMsEma = frameMsEma * 0.92 + realDt * 1000 * 0.08;
  fpsAcc += realDt; fpsCount++;
  if (now - fpsAt > 350) {
    fpsShown = Math.round(fpsCount / Math.max(fpsAcc, 0.001));
    fpsAt = now; fpsAcc = 0; fpsCount = 0;
    if (now > holdQualityUntil && !document.hidden) {
      if (frameMsEma > 21 && qualityIndex > 0) { qualityIndex--; resizeTargets(); }
      else if (frameMsEma < 15.5 && qualityIndex < QUALITY_STEPS.length - 1) { qualityIndex++; resizeTargets(); }
      else if ($("boot-res")) {
        const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
        $("boot-res").textContent = `${RT.w}×${RT.h} · ${(dpr * QUALITY_STEPS[qualityIndex]).toFixed(2)}x`;
      }
    }
  }

  // HUD
  if (!menuOpen) updateHud(s);
  audioUpdate(s.speed, s.mode);

  // render
  render(now, decay, s);

  if (!bootHidden) {
    bootHidden = true;
    setTimeout(() => $("boot")?.classList.add("hidden"), 180);
  }
  if (menuOpen) refreshBestUI();
}
let bootHidden = false;

// ---------------------------------------------------------------- wiring
$("btn-start").addEventListener("click", () => { ensureAudio(); if (audio.ctx?.state === "suspended") audio.ctx.resume(); startRun(); });
$("btn-again").addEventListener("click", () => startRun());
$("btn-menu").addEventListener("click", () => quitToMenu());
$("btn-pause").addEventListener("click", () => { if (!paused) togglePause(); });
$("btn-resume").addEventListener("click", () => togglePause());
$("btn-restart").addEventListener("click", () => { paused = false; $("pause").classList.add("hidden"); startRun(); });
$("btn-quit").addEventListener("click", () => { paused = false; $("pause").classList.add("hidden"); quitToMenu(); });
$("btn-sound").addEventListener("click", () => setMuted(audio.enabled));
setMuted(!audio.enabled);

refreshBestUI();

(async () => {
  try {
    await loadCore();
    resizeTargets();
    stateObj = readState();
    core.exports.tick(core.statePtr, STATE_FLOATS, 0, 0, 0, 0.016, core.outPtr, OUT_FLOATS);
    stateObj = readState();
    cam = buildCamera(stateObj, 0);
    lastFrame = performance.now();
    requestAnimationFrame(frame);
    window.__bloodSummit = {
      get state() { return stateObj; },
      get mode() { return runState; },
      get summaryOpen() { return summaryOpen; },
      get paused() { return paused; },
      startRun, quitToMenu, togglePause,
      debugJump(dist, alt = 180) {
        const z = -dist;
        const mem = new Float32Array(core.memory.buffer, core.statePtr, STATE_FLOATS);
        mem[0] = centerX(z); mem[1] = terrainY(mem[0], z) + alt; mem[2] = z;
        mem[3] = 0; mem[4] = -0.08; mem[5] = 0; mem[6] = 52; mem[7] = z; mem[8] = 1;
        mem[9] = dist / 52; mem[10] = Math.max(0, Math.floor(((-220 - z) / 230) + 1)); mem[11] = 0;
        mem[18] = 0; mem[19] = 0;
      },
      debugSet(x, y, z) {
        const mem = new Float32Array(core.memory.buffer, core.statePtr, STATE_FLOATS);
        mem[0] = x; mem[1] = y; mem[2] = z; mem[7] = z + 1;
      },
      ringAt(i) {
        const z = -220 - i * 230;
        const c = centerX(z);
        const x = c + Math.sin(i * 2.17 + 0.6) * 105;
        const ybase = terrainY(x, z);
        const kind = i % 11 === 5 ? 3 : i % 6 === 4 ? 1 : i % 5 === 3 ? 2 : 0;
        if (kind === 3) { const lx = c + Math.sin(i * 1.3) * 40; return { x: lx, y: terrainY(lx, z) + 138, z, r: 23, kind }; }
        if (kind === 1) return { x, y: ybase + 42 + Math.sin(i * 0.7) * 14, z, r: 9.5, kind };
        if (kind === 2) return { x, y: ybase + 112 + Math.cos(i * 1.7) * 34, z, r: 12.5, kind };
        return { x, y: ybase + 96 + Math.sin(i * 1.31) * 38, z, r: 13.5, kind };
      },
      get cam() { return cam; },
      get wasmBytes() { return 0; },
      core,
      renderInfo: () => ({ w: RT.w, h: RT.h, canvasW, canvasH, quality: QUALITY_STEPS[qualityIndex], simMs: simMsEma }),
    };
  } catch (err) {
    console.error(err);
    $("boot").innerHTML = `<span class="boot-title">BOOT FAILED</span><span class="boot-sub">${String(err.message || err).slice(0, 220)}</span>`;
  }
})();
