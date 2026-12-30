// VESPER renderer — WebGL2, no textures, no dependencies.
// One procedural sky pass, instanced birds read straight from Blood's Wasm buffer,
// a tiny instanced sprite pass for light, and a film-grain vignette to finish.

const BG_VERT = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const BG_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec2 uRes;
uniform float uTime;
uniform float uDusk;
uniform float uDawn;
uniform float uAspect;
uniform float uQuality;
uniform vec2 uWispH;
uniform float uWispGlow;
uniform float uRain;
uniform float uLightning;
uniform float uCalm;
uniform vec2 uRoost; // x in height units, y = opening 0..1
out vec4 outColor;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  v += a * vnoise(p);
  p = p * 2.03 + vec2(17.1, 9.2);
  a *= 0.5;
  v += a * vnoise(p);
  p = p * 2.01 + vec2(-8.3, 13.7);
  a *= 0.5;
  v += a * vnoise(p);
  p = p * 2.02 + vec2(4.1, -6.6);
  a *= 0.5;
  if (uQuality > 0.5) {
    v += a * vnoise(p);
  }
  return v;
}

float lineSeg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}

float ridge(float x, float base, float amp, float seed, float speed) {
  float xx = x + uTime * speed;
  return base + amp * (
    0.55 * sin(xx * 1.55 + seed) +
    0.28 * sin(xx * 3.85 + seed * 2.1) +
    0.12 * sin(xx * 8.3 + seed * 3.7) +
    0.05 * sin(xx * 19.0 + seed * 5.0)
  );
}

float starLayer(vec2 h, float cells, float density, float seed, float twinkle, float t) {
  vec2 grid = vec2(h.x * cells, h.y * cells * 0.82);
  vec2 cell = floor(grid);
  vec2 f = fract(grid);
  float rnd = hash12(cell + vec2(seed, seed * 2.3));
  if (rnd > density) return 0.0;
  vec2 pos = vec2(hash12(cell + 7.7 + seed), hash12(cell + 3.1 + seed)) * 0.72 + 0.14;
  float d = length(f - pos);
  float bright = smoothstep(0.075, 0.0, d);
  float phase = hash12(cell + 13.9 + seed) * 6.2831;
  float tw = 0.62 + 0.38 * sin(t * twinkle + phase);
  return bright * tw;
}

void main() {
  vec2 uv = vUv;
  vec2 h = vec2(uv.x * uAspect, uv.y);
  float t = uv.y;
  float warm = clamp(uDusk, 0.0, 1.0);
  float dawn = clamp(uDawn, 0.0, 1.0);

  // Two evening palettes blended by progress, then lifted into dawn.
  vec3 eTop = vec3(0.024, 0.040, 0.110);
  vec3 eUpper = vec3(0.066, 0.105, 0.268);
  vec3 eMid = vec3(0.222, 0.172, 0.410);
  vec3 eLow = vec3(0.654, 0.282, 0.414);
  vec3 eHor = vec3(1.000, 0.535, 0.360);
  vec3 eSun = vec3(1.000, 0.830, 0.540);

  vec3 lTop = vec3(0.020, 0.040, 0.135);
  vec3 lUpper = vec3(0.100, 0.140, 0.340);
  vec3 lMid = vec3(0.360, 0.196, 0.452);
  vec3 lLow = vec3(0.825, 0.335, 0.405);
  vec3 lHor = vec3(1.000, 0.610, 0.385);
  vec3 lSun = vec3(1.000, 0.888, 0.640);

  vec3 dTop = vec3(0.042, 0.130, 0.300);
  vec3 dUpper = vec3(0.170, 0.255, 0.515);
  vec3 dMid = vec3(0.610, 0.388, 0.618);
  vec3 dLow = vec3(0.952, 0.578, 0.486);
  vec3 dHor = vec3(1.000, 0.840, 0.610);
  vec3 dSun = vec3(1.000, 0.948, 0.785);

  vec3 cTop = mix(mix(eTop, lTop, warm), dTop, dawn);
  vec3 cUpper = mix(mix(eUpper, lUpper, warm), dUpper, dawn);
  vec3 cMid = mix(mix(eMid, lMid, warm), dMid, dawn);
  vec3 cLow = mix(mix(eLow, lLow, warm), dLow, dawn);
  vec3 cHor = mix(mix(eHor, lHor, warm), dHor, dawn);
  vec3 cSun = mix(mix(eSun, lSun, warm), dSun, dawn);

  // ── sky gradient
  vec3 col = mix(cHor, cLow, smoothstep(0.19, 0.36, t));
  col = mix(col, cMid, smoothstep(0.30, 0.54, t));
  col = mix(col, cUpper, smoothstep(0.48, 0.78, t));
  col = mix(col, cTop, smoothstep(0.72, 1.0, t));

  // calm sky: clouds and shooting stars settle down, the light stays
  float ct = uTime * (1.0 - 0.94 * uCalm);

  // ── a thin crescent moon
  vec2 moonPos = vec2(uAspect * 0.76, 0.825);
  float mdist = length(h - moonPos);
  float mcres = smoothstep(0.074, 0.070, mdist) * (1.0 - smoothstep(0.064, 0.060, length(h - moonPos - vec2(0.030, -0.020))));
  float moonFade = 1.0 - 0.55 * dawn;
  col += vec3(0.84, 0.89, 1.0) * mcres * moonFade * 0.92;
  col += vec3(0.55, 0.65, 1.0) * exp(-mdist * 8.0) * 0.12 * moonFade;

  // ── stars behind everything
  float starFade = smoothstep(0.26, 0.50, t) * (1.0 - 0.32 * warm) * (1.0 - 0.86 * dawn);
  float stars = starLayer(h, 44.0, 0.11, 1.0, 1.8, uTime) * 0.95;
  stars += starLayer(h, 68.0, 0.10, 5.0, 2.7, uTime) * 0.55;
  stars += starLayer(h, 102.0, 0.13, 9.0, 3.4, uTime) * 0.32;
  vec3 starCol = mix(vec3(0.72, 0.82, 1.0), vec3(1.0, 0.9, 0.76), warm * 0.5);
  col += starCol * stars * starFade;

  // ── a rare shooting star
  float cycle = 15.0;
  float st = mod(ct, cycle);
  if (st < 0.85 && uCalm < 0.5) {
    float q = st / 0.85;
    vec2 start = vec2(uAspect * 0.78, 0.88);
    vec2 end = vec2(uAspect * 0.58, 0.72);
    vec2 p = mix(start, end, q);
    vec2 dir = normalize(end - start);
    vec2 rel = h - p;
    float along = dot(rel, dir);
    float across = abs(dot(rel, vec2(-dir.y, dir.x)));
    float tail = smoothstep(-0.16, 0.0, along) * smoothstep(0.012, 0.0, across);
    tail *= (1.0 - smoothstep(0.0, 0.03, along));
    col += vec3(1.0, 0.9, 0.75) * tail * sin(q * 3.14159) * 0.85 * starFade;
  }

  // ── the sun, sinking through the sky
  vec2 sunPos = vec2(uAspect * (0.76 - 0.26 * warm), 0.375 - 0.028 * sin(warm * 3.14159) + 0.036 * dawn);
  float sunR = 0.112 + 0.018 * warm + 0.016 * dawn;
  float sd = length((h - sunPos) * vec2(1.0, 1.035));
  float disc = smoothstep(sunR + 0.0035, sunR - 0.0035, sd);
  float halo = exp(-sd * 7.5) * 0.52 + exp(-sd * 2.1) * 0.17;
  col += cLow * exp(-sd * 3.0) * 0.25;
  col += cSun * halo;
  vec3 sunDisc = mix(cSun, vec3(1.0, 0.975, 0.90), 0.45 * smoothstep(sunR, 0.0, sd));
  col = mix(col, sunDisc, disc);

  // ── cloud sheets, lit from below
  float cl1 = fbm(vec2(h.x * 1.35 + ct * 0.006, h.y * 2.65 + 2.2) + vec2(1.7, 4.2));
  float band1 = smoothstep(0.50, 0.74, cl1) * smoothstep(0.37, 0.46, t) * (1.0 - smoothstep(0.66, 0.88, t));
  float cl2 = fbm(vec2(h.x * 2.2 - ct * 0.011, h.y * 5.1 + 6.4) + vec2(8.3, 1.1));
  float band2 = smoothstep(0.52, 0.80, cl2) * smoothstep(0.23, 0.33, t) * (1.0 - smoothstep(0.44, 0.58, t));
  float lit = exp(-sd * 2.45);
  vec3 cloudLit = mix(cMid * 0.72, cSun * 1.02, clamp(lit * 0.95 + 0.10, 0.0, 1.0));
  vec3 cloudCool = mix(cMid * 0.52, cLow * 0.70, 0.38 + 0.3 * warm);
  col = mix(col, mix(cloudCool, cloudLit, clamp(lit * 1.25, 0.0, 1.0)), band1 * (0.42 + 0.28 * lit));
  col = mix(col, mix(cHor * 0.80, cloudLit, 0.72), band2 * (0.34 + 0.26 * lit));

  // ── horizon haze
  float hz = exp(-pow((t - 0.235) / 0.10, 2.0));
  col = mix(col, mix(cHor, cSun, 0.36 + 0.22 * lit), hz * 0.22);

  // ── the star's warm pool of light on the sky
  vec2 wp = vec2(uWispH.x, uWispH.y);
  float wd = length((h - wp) * vec2(1.0, 0.92));
  col += vec3(1.0, 0.66, 0.36) * exp(-wd * 2.7) * (0.085 + 0.075 * uWispGlow);

  float grainSeed = hash12(gl_FragCoord.xy + fract(uTime) * 13.0);

  // ── three ridges and the mist that lies between them
  vec3 mistCol = mix(cHor, cLow, 0.36 + 0.18 * warm);
  vec3 farCol = mix(cLow, cMid, 0.58) * 0.62;
  vec3 midCol = mix(cMid, cTop, 0.55) * 0.64;
  vec3 nearCol = mix(cTop, vec3(0.016, 0.020, 0.050), 0.62) * 0.82;

  float farY = ridge(h.x, 0.258, 0.040, 0.9, 0.0025);
  float farMask = smoothstep(0.003, -0.0015, t - farY);
  col = mix(col, farCol + cSun * exp(-sd * 4.2) * 0.10, farMask);

  float m1 = exp(-pow((t - 0.225) / 0.050, 2.0)) * (0.50 + 0.38 * vnoise(vec2(h.x * 3.8 + ct * 0.017, 1.7)));
  col = mix(col, mistCol, clamp(m1, 0.0, 0.62));

  float midY = ridge(h.x * 1.12 + 3.0, 0.190, 0.056, 2.4, 0.005);
  float midMask = smoothstep(0.003, -0.0015, t - midY);
  col = mix(col, midCol + cLow * exp(-sd * 3.0) * 0.08, midMask);

  float m2 = exp(-pow((t - 0.155) / 0.050, 2.0)) * (0.48 + 0.42 * vnoise(vec2(h.x * 4.6 - ct * 0.022, 7.3)));
  col = mix(col, mistCol * 0.82, clamp(m2, 0.0, 0.56));

  float nearY = ridge(h.x * 1.38 + 8.0, 0.108, 0.070, 4.7, 0.009);
  nearY += (vnoise(vec2(h.x * 58.0, 3.3)) - 0.5) * 0.012;
  nearY += (vnoise(vec2(h.x * 130.0 + uTime * 0.18, 8.1)) - 0.5) * 0.005;
  float nearMask = smoothstep(0.0024, -0.0012, t - nearY);
  col = mix(col, nearCol, nearMask);

  // ── the roost: an ancient tree on the far ridge, opening for the final flight
  if (uRoost.y > 0.002) {
    float openR = clamp(uRoost.y, 0.0, 1.0);
    vec2 base = vec2(uRoost.x, 0.205);
    vec2 p = h - base;
    float bend = 0.020 * sin(p.y * 21.0) + 0.10 * p.y * p.y;
    float tw = mix(0.036, 0.014, smoothstep(0.0, 0.30, p.y));
    float trunk = smoothstep(tw + 0.007, tw - 0.004, abs(p.x - bend)) * smoothstep(-0.02, 0.015, p.y) * smoothstep(0.36, 0.30, p.y);
    trunk = max(trunk, smoothstep(0.060, 0.015, abs(p.x)) * smoothstep(-0.04, 0.0, p.y) * smoothstep(0.055, 0.0, p.y));
    float br = 0.0;
    br = max(br, smoothstep(0.020, 0.006, lineSeg(p, vec2(0.006, 0.25), vec2(-0.135, 0.43))));
    br = max(br, smoothstep(0.020, 0.006, lineSeg(p, vec2(0.010, 0.27), vec2(0.160, 0.44))));
    br = max(br, smoothstep(0.016, 0.005, lineSeg(p, vec2(0.008, 0.31), vec2(0.030, 0.52))));
    br = max(br, smoothstep(0.012, 0.004, lineSeg(p, vec2(-0.07, 0.35), vec2(-0.19, 0.47))));
    vec2 c = p - vec2(0.0, 0.45);
    float leafNoise = 0.018 * sin(atan(c.y, c.x) * 13.0 + uTime * 0.35) + 0.010 * sin(c.x * 95.0 + c.y * 70.0);
    float canopy = 0.0;
    canopy = max(canopy, smoothstep(0.175, 0.145, length(c * vec2(1.0, 0.80)) + leafNoise));
    canopy = max(canopy, smoothstep(0.125, 0.100, length(c - vec2(-0.165, 0.025)) + leafNoise));
    canopy = max(canopy, smoothstep(0.135, 0.108, length(c - vec2(0.170, 0.035)) + leafNoise));
    canopy = max(canopy, smoothstep(0.115, 0.092, length(c - vec2(-0.075, 0.135)) + leafNoise));
    canopy = max(canopy, smoothstep(0.120, 0.096, length(c - vec2(0.082, 0.150)) + leafNoise));
    canopy = max(canopy, smoothstep(0.100, 0.080, length(c - vec2(0.005, -0.115)) + leafNoise));
    float sil = max(max(trunk, br), canopy) * smoothstep(0.0, 0.03, p.y) * smoothstep(0.0, 0.35, openR);
    vec2 rp = h - vec2(uRoost.x, uRoost.y);
    float haloR = exp(-length(rp * vec2(1.0, 1.08)) * 5.2);
    col += vec3(1.0, 0.60, 0.28) * haloR * 0.22 * openR;
    col = mix(col, vec3(0.022, 0.026, 0.058) + cTop * 0.22, sil);
    vec2 lg = h * 46.0;
    vec2 lc = floor(lg);
    vec2 lf = fract(lg) - 0.5;
    float lr = hash12(lc + 19.0);
    float lit = smoothstep(0.16, 0.02, length(lf)) * step(0.72, lr) * canopy;
    float twk = 0.55 + 0.45 * sin(uTime * (1.5 + lr * 3.0) + lr * 40.0);
    col += vec3(1.0, 0.72, 0.36) * lit * twk * openR * 0.95;
  }

  // ── rain: two quiet diagonal layers
  if (uRain > 0.01) {
    for (int j = 0; j < 2; j++) {
      float fj = float(j);
      vec2 rp = vec2(h.x * (18.0 + 6.0 * fj) + h.y * 2.0, h.y * (7.0 + 4.0 * fj) + uTime * (22.0 + 10.0 * fj));
      vec2 cell = floor(rp);
      vec2 f = fract(rp);
      float rnd = hash12(cell + fj * 19.1 + 5.0);
      float visible = step(0.62, rnd);
      float x0 = 0.15 + 0.7 * hash12(cell + 11.0);
      float streak = smoothstep(0.10, 0.0, abs(f.x - x0)) * smoothstep(0.0, 0.25, f.y) * smoothstep(1.0, 0.55, f.y);
      col += vec3(0.66, 0.78, 1.0) * streak * visible * uRain * (j == 0 ? 0.13 : 0.08);
    }
    col = mix(col, vec3(0.34, 0.38, 0.55), uRain * 0.07 * smoothstep(0.1, 0.9, t));
  }

  // ── lightning: a cool flash across the whole sky
  col += vec3(0.55, 0.66, 1.0) * uLightning * (0.22 + 0.16 * (1.0 - t));

  // low valley shadow
  col *= mix(1.0, 0.72, smoothstep(0.10, 0.0, t));

  // film dither: two hash steps keep the long gradients quiet
  col += (grainSeed - 0.5) / 210.0;
  col += (hash12(gl_FragCoord.xy * 1.7 + 4.0) - 0.5) / 255.0;

  outColor = vec4(max(col, 0.0), 1.0);
}`;

const BIRD_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec2 aPos;
layout(location = 2) in vec2 aVel;
layout(location = 3) in vec4 aParams;
uniform vec2 uWorld;
uniform float uSize;
out vec2 vLocal;
out vec2 vParams;
out float vState;
void main() {
  float phase = aParams.x;
  float seed = aParams.y;
  float energy = clamp(aParams.z, 0.0, 1.0);
  vec2 heading = normalize(aVel + vec2(0.0001, 0.0002));
  vec2 side = vec2(-heading.y, heading.x);
  float fold = 0.24 + 0.76 * (0.5 + 0.5 * cos(phase));
  float size = uSize * (0.80 + 0.42 * seed) * (0.94 + 0.10 * energy);
  float along = aCorner.x * size * 1.38;
  along -= abs(aCorner.y) * size * (1.0 - fold) * 0.62;
  float across = aCorner.y * size * 1.10 * fold;
  vec2 world = aPos + heading * along + side * across;
  vec2 clip = vec2(world.x / uWorld.x * 2.0 - 1.0, 1.0 - world.y / uWorld.y * 2.0);
  gl_Position = vec4(clip, 0.0, 1.0);
  vLocal = aCorner;
  vParams = vec2(seed, energy);
  vState = 0.0;
}`;

const BIRD_FRAG = `#version 300 es
precision highp float;
in vec2 vLocal;
in vec2 vParams;
uniform vec3 uWarm;
uniform vec3 uHot;
uniform vec3 uCoral;
uniform float uTime;
out vec4 outColor;
void main() {
  vec2 p = vLocal;
  float u = p.x;
  float v = abs(p.y);

  // spindle body
  float br = 0.115 * (1.0 - smoothstep(0.15, 0.95, abs(u - 0.02)));
  br *= smoothstep(-0.90, -0.32, u) * smoothstep(0.99, 0.72, u);
  float body = smoothstep(br + 0.075, br - 0.025, v);

  // two swept-back, pointed wings
  float s = clamp(v, 0.0, 1.0);
  float center = mix(0.27, -0.36, smoothstep(0.0, 1.0, s));
  center -= 0.065 * sin(s * 3.14159);
  float halfW = mix(0.295, 0.030, pow(s, 0.72));
  float wing = smoothstep(halfW + 0.105, halfW - 0.035, abs(u - center));
  wing *= smoothstep(1.03, 0.91, v + 0.02) * smoothstep(0.025, 0.11, v);

  // a short, forked tail
  float tailW = mix(0.205, 0.095, smoothstep(-0.42, -1.0, u));
  tailW *= mix(0.55, 1.0, smoothstep(-0.55, -0.82, u));
  float tail = smoothstep(tailW + 0.06, tailW - 0.02, v) * smoothstep(-1.02, -0.90, u) * smoothstep(-0.34, -0.52, u);

  float shape = max(body, max(wing, tail));
  float inside = smoothstep(0.42, 0.58, shape);
  float halo = pow(clamp(shape, 0.0, 1.0), 2.4) * 0.34;
  float core = smoothstep(0.72, 0.95, shape) * (1.0 - smoothstep(0.0, 0.62, v));

  float seed = vParams.x;
  vec3 warm = mix(uCoral, uWarm, fract(seed * 5.7));
  vec3 base = mix(warm, uHot, clamp(0.08 + 0.36 * vParams.y + 0.30 * core, 0.0, 0.72));
  float shimmer = 0.93 + 0.07 * sin(seed * 43.0 + uTime * 2.4);
  vec3 col = mix(base, uHot, clamp(inside * 0.08 + core * 0.24, 0.0, 0.6));
  float alpha = inside * 0.97 + halo * (1.0 - inside) * 0.95;
  outColor = vec4(col * shimmer, alpha);
}`;

const HAWK_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec2 aPos;
layout(location = 2) in vec2 aVel;
layout(location = 3) in vec4 aParams; // state, time, seed, kind (0 goshawk, 1 kestrel, 2 Warden)
uniform vec2 uWorld;
uniform float uSize;
out vec2 vLocal;
out vec2 vParams;
out float vKind;
void main() {
  float state = aParams.x;
  float seed = aParams.z;
  float kind = aParams.w;
  vec2 heading = normalize(aVel + vec2(0.0001, 0.0002));
  vec2 side = vec2(-heading.y, heading.x);
  float warden = step(1.5, kind) * step(kind, 2.5);
  float merlin = step(2.5, kind) * step(kind, 3.5);
  float raider = step(3.5, kind);
  float flap = raider > 0.5 ? 6.4 : (merlin > 0.5 ? 8.6 : (warden > 0.5 ? 4.4 : (kind > 0.5 ? 7.4 : 5.6)));
  float phase = aParams.y * flap + seed * 6.2831;
  float fold = warden > 0.5 ? (0.64 + 0.36 * (0.5 + 0.5 * cos(phase))) : (0.58 + 0.42 * (0.5 + 0.5 * cos(phase)));
  float dive = step(1.5, state) * step(state, 2.5);
  float scale = warden > 0.5 ? 1.58 : (raider > 0.5 ? 0.82 : (merlin > 0.5 ? 0.72 : (kind > 0.5 ? 0.86 : 1.0)));
  float size = uSize * scale * (0.90 + 0.20 * seed);
  float along = aCorner.x * size * 1.34;
  float across = aCorner.y * size * 1.10 * fold * (1.0 - 0.10 * dive);
  along -= abs(aCorner.y) * size * (0.24 * dive + 0.20 * (1.0 - fold));
  vec2 world = aPos + heading * along + side * across;
  vec2 clip = vec2(world.x / uWorld.x * 2.0 - 1.0, 1.0 - world.y / uWorld.y * 2.0);
  gl_Position = vec4(clip, 0.0, 1.0);
  vLocal = aCorner;
  vParams = vec2(state, seed);
  vKind = kind;
}`;

const HAWK_FRAG = `#version 300 es
precision highp float;
in vec2 vLocal;
in vec2 vParams;
uniform float uTime;
in float vKind;
out vec4 outColor;
void main() {
  vec2 p = vLocal;
  float u = p.x;
  float v = abs(p.y);
  float state = vParams.x;
  float kind = vKind;
  float dive = step(1.5, state) * step(state, 2.5);

  // broad chest and powerful head
  float br = mix(0.16, 0.095, smoothstep(-0.25, 0.95, u));
  br *= smoothstep(-0.82, -0.30, u) * smoothstep(1.04, 0.72, u);
  float body = smoothstep(br + 0.08, br - 0.025, v);

  // wide raptor wings; in a dive they sweep back and shorten
  float s = clamp(v, 0.0, 1.0);
  float center = mix(0.30 - 0.10 * dive, -0.46, smoothstep(0.0, 1.0, s));
  center -= 0.075 * sin(s * 3.14159);
  float halfW = mix(0.35, 0.050, pow(s, 0.64));
  float wing = smoothstep(halfW + 0.13, halfW - 0.045, abs(u - center));
  wing *= smoothstep(1.04, 0.90, v + 0.02) * smoothstep(0.025, 0.12, v);

  // a broad fan tail
  float tailW = mix(0.29, 0.21, smoothstep(-0.42, -1.0, u));
  float tail = smoothstep(tailW + 0.07, tailW - 0.025, v);
  tail *= smoothstep(-1.04, -0.90, u) * smoothstep(-0.28, -0.52, u);

  float shape = max(body, max(wing, tail));
  float inside = smoothstep(0.42, 0.58, shape);
  float rim = smoothstep(0.28, 0.52, shape) * (1.0 - inside);
  float halo = pow(clamp(shape, 0.0, 1.0), 2.0) * 0.30;

  // ember-bright eyes and a warm edge where the last light catches the feathers
  float warden = step(1.5, kind) * step(kind, 2.5);
  float merlin = step(2.5, kind) * step(kind, 3.5);
  float raider = step(3.5, kind);
  float eyeS = warden > 0.5 ? 1.35 : 1.0;
  float eye1 = smoothstep(0.075 * eyeS, 0.02, length(vec2(p.x - 0.58, p.y - 0.13 * eyeS)));
  float eye2 = smoothstep(0.075 * eyeS, 0.02, length(vec2(p.x - 0.58, p.y + 0.13 * eyeS)));
  float eyes = max(eye1, eye2);
  float eyeGlow = exp(-length(vec2((p.x - 0.58) * 0.7, p.y)) * (11.0 / eyeS)) * 0.45;

  vec3 shadow = warden > 0.5 ? vec3(0.050, 0.026, 0.090) : (raider > 0.5 ? vec3(0.028, 0.034, 0.052) : (merlin > 0.5 ? vec3(0.050, 0.105, 0.160) : (kind > 0.5 ? vec3(0.16, 0.080, 0.060) : vec3(0.085, 0.050, 0.108))));
  vec3 ember = warden > 0.5 ? vec3(0.78, 0.34, 1.0) : (raider > 0.5 ? vec3(0.62, 0.86, 1.0) : (merlin > 0.5 ? vec3(0.42, 0.84, 1.0) : (kind > 0.5 ? vec3(1.0, 0.62, 0.28) : vec3(1.0, 0.36, 0.26))));
  vec3 hot = warden > 0.5 ? vec3(1.0, 0.72, 0.42) : (raider > 0.5 ? vec3(0.97, 0.99, 1.0) : (merlin > 0.5 ? vec3(0.84, 0.97, 1.0) : (kind > 0.5 ? vec3(1.0, 0.86, 0.55) : vec3(1.0, 0.78, 0.46))));
  float pulse = 0.82 + 0.18 * sin(uTime * (warden > 0.5 ? 4.0 : (raider > 0.5 ? 10.0 : (merlin > 0.5 ? 9.0 : 7.0))) + vParams.y * 30.0);
  float haloK = warden > 0.5 ? 1.8 : (raider > 0.5 ? 1.0 : (merlin > 0.5 ? 0.9 : (kind > 0.5 ? 0.75 : 1.0)));

  vec3 col = mix(mix(ember, hot, rim * 0.7), shadow, inside * 0.90);
  col += ember * (halo * 0.50 * haloK + eyeGlow * pulse) * (1.0 - inside * 0.3);
  col = mix(col, hot, eyes * (0.75 + 0.25 * pulse));
  float alpha = inside * 0.97 + rim * 0.50 + halo * 0.55 * haloK * (1.0 - inside) + eyeGlow * 0.18;
  if (warden > 0.5) {
    // Warden: a thin crown line and violet breath around the eyes
    float brow = smoothstep(0.028, 0.0, abs(p.x - 0.42 - vParams.y * 0.02)) * smoothstep(0.30, 0.05, abs(p.y)) * (1.0 - inside * 0.4);
    col += ember * brow * 0.55 * pulse;
    alpha += brow * 0.25;
  }
  if (state > 2.5 && state < 3.5) {
    // stunned: the silhouette flickers and cools
    col = mix(col, vec3(0.42, 0.35, 0.55), 0.36 + 0.16 * sin(uTime * 13.0));
    alpha *= 0.82;
  }
  outColor = vec4(col, clamp(alpha, 0.0, 1.0));
}`;

const SPRITE_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec2 aPos;
layout(location = 2) in vec4 aColor;
layout(location = 3) in vec4 aShape; // size, kind, rotation, stretch
layout(location = 4) in vec4 aExtra; // phase, softness, spare, spare
uniform vec2 uWorld;
out vec2 vUv;
out vec4 vColor;
out vec4 vShape;
out vec4 vExtra;
void main() {
  float size = aShape.x;
  float c = cos(aShape.z);
  float s = sin(aShape.z);
  vec2 r = vec2(aCorner.x * c - aCorner.y * s, aCorner.x * s + aCorner.y * c);
  r.x *= aShape.w;
  vec2 world = aPos + r * size;
  vec2 clip = vec2(world.x / uWorld.x * 2.0 - 1.0, 1.0 - world.y / uWorld.y * 2.0);
  gl_Position = vec4(clip, 0.0, 1.0);
  vUv = aCorner;
  vColor = aColor;
  vShape = aShape;
  vExtra = aExtra;
}`;

const SPRITE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
in vec4 vColor;
in vec4 vShape;
in vec4 vExtra;
uniform float uTime;
out vec4 outColor;
void main() {
  float kind = vShape.y;
  float phase = vExtra.x;
  vec2 p = vUv;
  float d = length(p);
  float alpha = 0.0;
  vec3 col = vColor.rgb;

  if (kind < 0.5) {
    // soft glow
    alpha = exp(-d * d * 3.8) * 0.85 + exp(-d * 2.2) * 0.16;
    alpha *= smoothstep(1.0, 0.72, d);
  } else if (kind < 1.5) {
    // ember: hot core, halo, four-point glint
    float pulse = 0.86 + 0.14 * sin(uTime * 4.2 + phase);
    float core = exp(-d * d * 34.0) * 1.9;
    float halo = exp(-d * 5.0) * 0.40;
    vec2 q = mat2(cos(phase), -sin(phase), sin(phase), cos(phase)) * p;
    float ray = exp(-abs(q.x) * 34.0 - abs(q.y) * 5.2) + exp(-abs(q.y) * 34.0 - abs(q.x) * 5.2);
    alpha = (core + halo + ray * 0.56) * pulse;
    col = mix(col, vec3(1.0, 0.97, 0.84), clamp(core * 0.45, 0.0, 1.0));
    alpha *= smoothstep(1.0, 0.78, d);
  } else if (kind < 2.5) {
    // shock ring
    float ring = exp(-pow((d - 0.80) / 0.050, 2.0));
    float soft = exp(-pow((d - 0.72) / 0.13, 2.0)) * 0.28;
    float front = exp(-pow((d - 0.90) / 0.025, 2.0)) * 0.55;
    alpha = (ring + soft + front) * smoothstep(1.0, 0.93, d);
    col = mix(col, vec3(1.0, 0.93, 0.80), ring * 0.35);
  } else if (kind < 3.5) {
    // the guiding star: white-gold heart, cross flare and slow rotating rays
    vec2 q = mat2(cos(phase), -sin(phase), sin(phase), cos(phase)) * p;
    vec2 r = mat2(0.7071, -0.7071, 0.7071, 0.7071) * q;
    float core = exp(-d * d * 96.0) * 1.65;
    float warm = exp(-d * d * 24.0) * 0.30;
    float halo = exp(-d * 5.2) * 0.20;
    float rayA = exp(-abs(p.x) * 52.0 - abs(p.y) * 7.0) + exp(-abs(p.y) * 52.0 - abs(p.x) * 7.0);
    float rayB = exp(-abs(r.x) * 62.0 - abs(r.y) * 18.0) + exp(-abs(r.y) * 62.0 - abs(r.x) * 18.0);
    float turn = 0.72 + 0.28 * sin(uTime * 0.9 + phase * 0.2);
    alpha = core + warm + halo + (rayA * 0.95 + rayB * 0.36 * turn) * smoothstep(1.0, 0.22, d);
    col = mix(col, vec3(1.0, 0.965, 0.86), clamp(core * 0.5 + warm * 0.15, 0.0, 1.0));
    alpha *= smoothstep(1.0, 0.86, d);
  } else if (kind < 4.5) {
    // dust, feathers and sparks: soft tear-shaped fleck
    float core = smoothstep(1.0, 0.15, length(vec2(p.x * 0.48, p.y)));
    float sheen = 0.45 + 0.55 * exp(-abs(p.y) * 5.0);
    alpha = core * sheen;
    col = mix(col, vec3(1.0, 0.94, 0.82), exp(-d * 2.6) * 0.35);
  } else {
    // tiny four-point star
    float star = exp(-abs(p.x) * 50.0 - abs(p.y) * 8.0) + exp(-abs(p.y) * 50.0 - abs(p.x) * 8.0);
    alpha = exp(-d * d * 30.0) * 0.9 + star * 0.55;
    alpha *= smoothstep(1.0, 0.76, d);
  }

  alpha = clamp(alpha, 0.0, 1.0) * vColor.a;
  outColor = vec4(col * alpha, 1.0);
}`;

const POST_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec2 uRes;
uniform float uTime;
uniform float uReduced;
uniform float uVignette;
out vec4 outColor;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec2 q = gl_FragCoord.xy / uRes;
  vec2 c = q - 0.5;
  c.x *= uRes.x / uRes.y * 0.74;
  float d = length(c);
  float vig = smoothstep(0.30, 0.96, d * 1.22) * 0.62 * uVignette;
  float grain = (hash12(gl_FragCoord.xy + vec2(uTime * 61.0, uTime * 37.0)) - 0.5) * 0.075 * (1.0 - 0.45 * uReduced);
  vec3 tint = vec3(0.024, 0.018, 0.048);
  float alpha = clamp(vig + max(grain, 0.0) * 0.42, 0.0, 0.94);
  outColor = vec4(tint + max(grain, 0.0) * 0.11, alpha);
}`;

const POST_VERT = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

function compile(gl, type, source) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`Shader compile failed: ${log}`);
  }
  return sh;
}

function program(gl, vsSource, fsSource) {
  const vs = compile(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fsSource);
  const p = gl.createProgram();
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(p);
    gl.deleteProgram(p);
    throw new Error(`Program link failed: ${log}`);
  }
  const u = {};
  const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(p, i);
    u[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, info.name);
  }
  return { p, u };
}

// Sprite instance layout: pos(2), color(4), shape(size, kind, rotation, stretch)(4), extra(4).
const SPRITE_STRIDE_FLOATS = 14;

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    powerPreference: 'high-performance',
  });
  if (!gl) throw new Error('VESPER needs WebGL2, which this browser did not provide.');

  const bg = program(gl, BG_VERT, BG_FRAG);
  const bird = program(gl, BIRD_VERT, BIRD_FRAG);
  const hawk = program(gl, HAWK_VERT, HAWK_FRAG);
  const sprite = program(gl, SPRITE_VERT, SPRITE_FRAG);
  const post = program(gl, POST_VERT, POST_FRAG);

  const emptyVao = gl.createVertexArray();

  // ── instance geometry: one quad for every instanced pass
  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  function makeBirdVao(instanceBuffer) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
    const stride = 32;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 8);
    gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 16);
    gl.vertexAttribDivisor(3, 1);
    gl.bindVertexArray(null);
    return vao;
  }

  const birdBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, birdBuf);
  gl.bufferData(gl.ARRAY_BUFFER, 8000 * 32, gl.DYNAMIC_DRAW);
  const birdVao = makeBirdVao(birdBuf);

  const hawkBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, hawkBuf);
  gl.bufferData(gl.ARRAY_BUFFER, 8 * 32, gl.DYNAMIC_DRAW);
  const hawkVao = makeBirdVao(hawkBuf);

  // ── sprite instances
  const spriteCap = 1200;
  const spriteData = new Float32Array(spriteCap * SPRITE_STRIDE_FLOATS);
  const spriteBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuf);
  gl.bufferData(gl.ARRAY_BUFFER, spriteData.byteLength, gl.DYNAMIC_DRAW);
  const spriteVao = gl.createVertexArray();
  gl.bindVertexArray(spriteVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuf);
  const ss = SPRITE_STRIDE_FLOATS * 4;
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, ss, 0);
  gl.vertexAttribDivisor(1, 1);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, ss, 8);
  gl.vertexAttribDivisor(2, 1);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 4, gl.FLOAT, false, ss, 24);
  gl.vertexAttribDivisor(3, 1);
  gl.enableVertexAttribArray(4);
  gl.vertexAttribPointer(4, 4, gl.FLOAT, false, ss, 40);
  gl.vertexAttribDivisor(4, 1);
  gl.bindVertexArray(null);

  let width = 1;
  let height = 1;
  let worldW = 1600;
  let worldH = 900;
  let pixelRatio = 1;
  let contextLost = false;

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    // WebGL objects do not survive a lost context; a reload is the cleanest recovery.
    location.reload();
  });

  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  gl.clearColor(0.02, 0.025, 0.07, 1);

  const hawkInstances = new Float32Array(8 * 8);

  function setSize(nextW, nextH, nextWorldW, nextWorldH, dpr) {
    width = Math.max(1, Math.round(nextW));
    height = Math.max(1, Math.round(nextH));
    worldW = nextWorldW;
    worldH = nextWorldH;
    pixelRatio = dpr;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
  }

  function render(scene) {
    if (contextLost) return;
    width = canvas.width;
    height = canvas.height;
    worldW = scene.worldW;
    worldH = scene.worldH;
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT);

    // 1 — the sky
    gl.disable(gl.BLEND);
    gl.useProgram(bg.p);
    gl.bindVertexArray(emptyVao);
    gl.uniform2f(bg.u.uRes, width, height);
    gl.uniform1f(bg.u.uTime, scene.time);
    gl.uniform1f(bg.u.uDusk, scene.dusk);
    gl.uniform1f(bg.u.uDawn, scene.dawn);
    gl.uniform1f(bg.u.uAspect, worldW / worldH);
    gl.uniform1f(bg.u.uQuality, scene.quality);
    gl.uniform2f(bg.u.uWispH, scene.wispX / worldH, 1 - scene.wispY / worldH);
    gl.uniform1f(bg.u.uWispGlow, scene.wispGlow);
    gl.uniform1f(bg.u.uRain, scene.rain);
    gl.uniform1f(bg.u.uLightning, scene.lightning);
    gl.uniform1f(bg.u.uCalm, scene.calm ? 1 : 0);
    gl.uniform2f(bg.u.uRoost, scene.roost.x / worldH, scene.roost.open);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2 — light: star, embers, dust, shock rings (additive)
    if (scene.spriteCount > 0) {
      const floats = Math.min(scene.spriteCount, spriteCap) * SPRITE_STRIDE_FLOATS;
      gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, scene.sprites, 0, floats);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(sprite.p);
      gl.bindVertexArray(spriteVao);
      gl.uniform2f(sprite.u.uWorld, worldW, worldH);
      gl.uniform1f(sprite.u.uTime, scene.time);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.min(scene.spriteCount, spriteCap));
    }

    // 3 — the murmur: birds read directly from Blood's linear memory
    if (scene.birdCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, birdBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, scene.birds, 0, scene.birdCount * 8);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(bird.p);
      gl.bindVertexArray(birdVao);
      const pl = scene.plumage || { warm: [1.0, 0.60, 0.26], hot: [1.0, 0.87, 0.60], coral: [1.0, 0.34, 0.20] };
      gl.uniform2f(bird.u.uWorld, worldW, worldH);
      gl.uniform1f(bird.u.uSize, 13.4);
      gl.uniform3f(bird.u.uWarm, pl.warm[0], pl.warm[1], pl.warm[2]);
      gl.uniform3f(bird.u.uHot, pl.hot[0], pl.hot[1], pl.hot[2]);
      gl.uniform3f(bird.u.uCoral, pl.coral[0], pl.coral[1], pl.coral[2]);
      gl.uniform1f(bird.u.uTime, scene.time);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, scene.birdCount);
    }

    // 4 — goshawks
    const hawkCount = scene.hawkCount | 0;
    if (hawkCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, hawkBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, hawkInstances, 0, hawkCount * 8);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(hawk.p);
      gl.bindVertexArray(hawkVao);
      gl.uniform2f(hawk.u.uWorld, worldW, worldH);
      gl.uniform1f(hawk.u.uSize, 18.8);
      gl.uniform1f(hawk.u.uTime, scene.time);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, hawkCount);
    }

    // 5 — film grain + vignette
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(post.p);
    gl.bindVertexArray(emptyVao);
    gl.uniform2f(post.u.uRes, width, height);
    gl.uniform1f(post.u.uTime, scene.time);
    gl.uniform1f(post.u.uReduced, scene.reduced ? 1 : 0);
    gl.uniform1f(post.u.uVignette, scene.vignette);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindVertexArray(null);
  }

  return {
    gl,
    setSize,
    render,
    /** Copies active hawks into the compact instance layout expected by the hawk shader. */
    uploadHawks(hawks, count, time) {
      let n = 0;
      for (let i = 0; i < count; i++) {
        const state = hawks[i * 8 + 4];
        if (state <= 0.5) continue;
        const x = hawks[i * 8];
        const y = hawks[i * 8 + 1];
        const vx = hawks[i * 8 + 2];
        const vy = hawks[i * 8 + 3];
        const seed = hawks[i * 8 + 6];
        const o = n * 8;
        hawkInstances[o] = x;
        hawkInstances[o + 1] = y;
        hawkInstances[o + 2] = vx;
        hawkInstances[o + 3] = vy;
        hawkInstances[o + 4] = state;
        hawkInstances[o + 5] = time;
        hawkInstances[o + 6] = seed;
        hawkInstances[o + 7] = i >= 6 ? 4 : i === 1 || i === 5 ? 1 : i === 2 ? 3 : i === 3 ? 2 : 0;
        n++;
      }
      return n;
    },
    spriteCapacity: spriteCap,
    spriteStride: SPRITE_STRIDE_FLOATS,
  };
}
