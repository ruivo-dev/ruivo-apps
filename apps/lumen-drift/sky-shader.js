/**
 * sky-shader.js — hand-painted living sky for Lumen Drift.
 *
 * Layers, bottom to top:
 *   1. gouache sky gradient (horizon → mid → zenith, soft brush bands)
 *   2. night veil: fine star field concentrated in a milky band + faint nebula
 *   3. celestial bodies: sun disc + restrained halo by day, cratered moon and
 *      a small coral second moon at night, a subtle ringed planet always
 *   4. cloud deck: fbm cumulus banks near the horizon with three-value gouache
 *      shading sampled toward the sun, plus high cirrus veils
 *   5. storm: cover climbs toward 100 %, a rolling cloud wall darkens the
 *      horizon and sheet lightning (uFlash) lights the deck from inside
 *   6. horizon haze band + drifting pollen motes (day only)
 *
 * The colours are display-referred (same convention as the rest of the game):
 * the composite never sRGB-encodes, so values written here are the values the
 * grade sees. Kept well below the bloom threshold except the small sun disc.
 */

function fbmDefs(detail) {
  const oct = detail === "low" ? 2 : 4;
  const oct3 = detail === "low" ? 2 : 3;
  return `
    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 345.45));
      p += dot(p, p + 34.345);
      return fract(p.x * p.y);
    }
    float vnoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = hash21(i);
      float b = hash21(i + vec2(1.0, 0.0));
      float c = hash21(i + vec2(0.0, 1.0));
      float d = hash21(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }
    float fbm4(vec2 p) {
      float s = 0.0;
      float a = 0.5;
      for (int i = 0; i < ${oct}; i++) {
        s += a * vnoise(p);
        p = p * 2.03 + vec2(17.3, 9.1);
        a *= 0.5;
      }
      return s / ${oct === 2 ? "0.75" : "0.9375"};
    }
    float fbm3(vec2 p) {
      float s = 0.0;
      float a = 0.5;
      for (int i = 0; i < ${oct3}; i++) {
        s += a * vnoise(p);
        p = p * 2.07 + vec2(11.7, 5.4);
        a *= 0.5;
      }
      return s;
    }
    float fbm2(vec2 p) {
      return vnoise(p) * 0.62 + vnoise(p * 2.11 + vec2(7.1, 3.3)) * 0.38;
    }
  `;
}

const SKY_VERT = `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

function skyFrag(detail) {
  return `
    uniform float uTime;
    uniform float uPulse;
    uniform float uNight;
    uniform float uDay;
    uniform float uTwilight;
    uniform float uStorm;
    uniform float uFlash;
    uniform vec3 uAccent;
    uniform vec3 uSecondary;
    uniform vec3 uDeep;
    uniform vec3 uHorizon;
    uniform vec3 uOrb;
    uniform vec3 uSkyTop;
    uniform vec3 uSkyMid;
    uniform vec3 uSkyHorizon;
    uniform vec3 uCloudLit;
    uniform vec3 uCloudShade;
    uniform vec3 uSunDisc;
    uniform vec3 uMoonDisc;
    uniform vec3 uSunDir;
    uniform vec3 uMoonDir;
    uniform vec3 uMoon2Dir;
    uniform vec3 uPlanetDir;
    uniform vec3 uFlashDir;
    varying vec3 vDir;
    ${fbmDefs(detail)}

    void main() {
      vec3 d = normalize(vDir);
      float y = d.y;
      float storm = uStorm;
      float night = uNight;

      // ---- 1. gouache gradient ----
      float hy = clamp(y, -0.25, 1.0);
      vec3 col = mix(uSkyHorizon, uSkyMid, smoothstep(-0.015, 0.20, hy));
      col = mix(col, uSkyTop, smoothstep(0.14, 0.62, hy));
      col = mix(col, uSkyHorizon * 0.68, smoothstep(0.0, -0.25, y));
      // faint horizontal brush bands
      float band = smoothstep(0.42, 0.5, fract(hy * 7.5 + 0.18)) * (1.0 - smoothstep(0.5, 0.58, fract(hy * 7.5 + 0.18)));
      col = mix(col, mix(uSkyMid, uSkyHorizon, 0.5), band * 0.045 * (1.0 - storm * 0.5));

      // warm sun-side lift in the sky dome
      vec3 sdir = normalize(uSunDir);
      float sd = max(dot(d, sdir), 0.0);

      // ---- 2. night veil: stars + milky band ----
      float starVis = smoothstep(0.30, 0.82, night) * (1.0 - smoothstep(0.25, 0.70, storm));
      if (starVis > 0.002) {
        vec3 nd = d;
        vec2 sp = vec2(atan(nd.z, nd.x), asin(clamp(nd.y, -1.0, 1.0)));
        // milky band along a tilted great circle
        float bandD = abs(dot(nd, normalize(vec3(0.36, 0.5, 0.79))));
        float milky = exp(-bandD * bandD * 10.0);
        float neb = fbm3(vec2(sp.x * 1.4, sp.y * 2.4) + vec2(4.0, 1.5));
        vec3 nightCol = col + vec3(0.055, 0.085, 0.14) * milky * (0.35 + 0.65 * neb);
        // fine stars
        vec2 sg = sp * vec2(96.0, 66.0);
        vec2 cell = floor(sg);
        float rnd = hash21(cell + 2.7);
        vec2 off = (vec2(hash21(cell + 3.1), hash21(cell + 7.7)) - 0.5) * 0.62;
        float dist = length(fract(sg) - 0.5 - off);
        float star = step(0.90, rnd) * smoothstep(0.085, 0.0, dist) * (0.35 + 0.65 * fract(rnd * 17.3));
        star *= 0.7 + 0.3 * sin(uTime * (1.2 + fract(rnd * 31.0) * 2.4) + rnd * 60.0);
        // sparse bright stars
        vec2 sg2 = sp * vec2(34.0, 24.0);
        vec2 c2 = floor(sg2);
        float r2 = hash21(c2 + 9.0);
        vec2 o2 = (vec2(hash21(c2 + 1.3), hash21(c2 + 5.1)) - 0.5) * 0.5;
        float star2 = step(0.965, r2) * smoothstep(0.15, 0.0, length(fract(sg2) - 0.5 - o2));
        float hfade = smoothstep(0.015, 0.2, y);
        vec3 starCol = mix(vec3(0.82, 0.9, 1.0), vec3(1.0, 0.84, 0.68), step(0.74, fract(rnd * 7.0)));
        nightCol += starCol * (star * (0.5 + milky * 0.85) + star2 * 0.85) * hfade;
        col = mix(col, nightCol, starVis);
      }

      // ---- 3. celestial bodies ----
      // Ringed planet (always present, subtle).
      {
        vec3 pdir = normalize(uPlanetDir);
        vec3 pr = normalize(cross(pdir, vec3(0.0, 1.0, 0.0)));
        vec3 pu = normalize(cross(pr, pdir));
        vec2 pq = vec2(dot(d, pr), dot(d, pu));
        float ca = cos(0.42);
        float sa = sin(0.42);
        vec2 rq = vec2(pq.x * ca + pq.y * sa, -pq.x * sa + pq.y * ca);
        float pr2 = 0.022;
        float len = length(pq);
        float disc = 1.0 - smoothstep(pr2 * 0.88, pr2, len);
        float nz = sqrt(max(0.0, 1.0 - (len * len) / (pr2 * pr2)));
        vec3 nb = normalize(vec3(pq / pr2 * 0.9, nz + 0.25));
        float bands = 0.5 + 0.5 * sin(pq.y / pr2 * 7.0 + vnoise(vec2(pq.x / pr2 * 2.0, pq.y / pr2 * 5.0)) * 3.0);
        vec3 pcolA = mix(uSecondary, uCloudLit, 0.55);
        vec3 pcolB = mix(uDeep, uSecondary, 0.35);
        vec3 pcol = mix(pcolB, pcolA, bands);
        float plight = smoothstep(-0.25, 0.7, dot(nb, normalize(vec3(0.6, 0.5, 0.62))) + 0.2);
        pcol *= 0.42 + 0.6 * plight;
        float ringD = abs(length(rq * vec2(1.0, 3.4)) - pr2 * 2.05);
        float ring = (1.0 - smoothstep(0.0022, 0.0052, ringD)) * step(0.0, dot(d, pdir));
        float ringShadow = smoothstep(-0.002, 0.006, rq.y);
        float pAmt = (1.0 - storm * 0.8) * (0.5 + 0.5 * smoothstep(0.02, 0.22, y));
        col = mix(col, pcol, disc * pAmt * 0.82);
        col = mix(col, mix(uCloudLit, pcolA, 0.4), ring * (1.0 - disc * 0.75) * (0.35 + 0.35 * ringShadow) * pAmt);
      }

      // Sun (day / twilight).
      float sunVis = uDay * smoothstep(-0.1, 0.03, sdir.y) * (1.0 - storm * 0.8);
      if (sunVis > 0.002) {
        float discR = mix(0.99935, 0.9990, uTwilight);
        float sunDiscM = smoothstep(discR, discR + 0.00028, sd);
        float halo = pow(sd, 140.0) * 0.26 + pow(sd, 22.0) * 0.16 + pow(sd, 4.0) * 0.07;
        col += uSunDisc * halo * sunVis * (1.0 + uTwilight * 0.55);
        col = mix(col, mix(uSunDisc, vec3(1.0, 0.95, 0.86), 0.3), sunDiscM * sunVis * 0.95);
      }

      // Moons (night, and faintly at deep twilight).
      float moonVis = smoothstep(0.25, 0.8, night) * (1.0 - storm * 0.72);
      if (moonVis > 0.002) {
        vec3 mdir = normalize(uMoonDir);
        float md = max(dot(d, mdir), 0.0);
        float mDisc = smoothstep(0.99955, 0.99976, md);
        float mHalo = pow(md, 190.0) * 0.24 + pow(md, 22.0) * 0.09 + pow(md, 4.0) * 0.035;
        vec3 mr = normalize(cross(mdir, vec3(0.0, 1.0, 0.0)));
        vec3 mu = normalize(cross(mr, mdir));
        vec2 mq = vec2(dot(d, mr), dot(d, mu)) / 0.026;
        vec2 msq = mq * mq;
        float mrim = smoothstep(0.55, 1.0, length(mq));
        float maria = fbm3(mq * 2.1 + vec2(3.0, 1.0));
        vec3 mcol = mix(uMoonDisc * 0.82, uMoonDisc, smoothstep(0.32, 0.68, maria));
        mcol *= 1.0 - mrim * 0.26;
        col += uMoonDisc * mHalo * moonVis;
        col = mix(col, mcol, mDisc * moonVis * 0.96);

        // small coral second moon with a soft crescent shading
        vec3 m2 = normalize(uMoon2Dir);
        float m2d = max(dot(d, m2), 0.0);
        float m2Disc = smoothstep(0.99974, 0.99988, m2d);
        col += mix(uSecondary, vec3(1.0, 0.9, 0.82), 0.4) * pow(m2d, 300.0) * 0.14 * moonVis;
        col = mix(col, mix(uSecondary, uOrb, 0.45) * 0.86, m2Disc * moonVis * 0.88);
      }

      // ---- 4. painted cloud deck ----
      vec2 cp = d.xz / (max(y, 0.0) + 0.3);
      float cover = mix(0.61, 1.08, storm);
      vec2 q1 = cp * vec2(0.72, 1.15) + vec2(uTime * 0.006, -uTime * 0.003 + 1.7);
      float n1 = fbm4(q1);
      float n1b = fbm2(q1 * 2.3 + vec2(11.0, 4.0));
      float shape = n1 * 0.74 + n1b * 0.26;
      float th = 1.045 - cover * 0.94;
      float dens = smoothstep(th, th + 0.14, shape);
      dens *= smoothstep(-0.01, 0.05, y) * (1.0 - smoothstep(mix(0.42, 0.56, storm), mix(0.74, 0.98, storm), y));
      // lighting: compare density toward the sun
      vec2 sunOff = normalize(vec2(sdir.x, sdir.z) + vec2(0.0001, 0.0001)) * 0.42;
      float nToward = fbm4(q1 - sunOff) * 0.74 + fbm2((q1 - sunOff) * 2.3 + vec2(11.0, 4.0)) * 0.26;
      float lit = smoothstep(-0.04, 0.11, shape - nToward);
      lit = mix(lit, floor(lit * 3.0 + 0.5) / 3.0, 0.6);
      vec3 cCol = mix(uCloudShade, uCloudLit, lit);
      cCol += uCloudLit * 0.13 * smoothstep(0.0, 0.4, lit) * (1.0 - smoothstep(0.55, 0.98, dens));
      // storm tint on the deck
      cCol = mix(cCol, vec3(0.17, 0.22, 0.27) + uCloudLit * 0.12, storm * 0.5);
      // soft under-light near the horizon
      float hglow = 1.0 - smoothstep(0.0, 0.2, y);
      cCol = mix(cCol, mix(cCol, uSkyHorizon, 0.45), hglow * 0.5);
      float alpha = clamp(dens * mix(0.88, 0.97, storm), 0.0, 0.97);
      col = mix(col, cCol, alpha);

      // high cirrus veils (behind the cumulus alpha, but blended soft)
      vec2 q2 = cp * vec2(0.42, 2.1) + vec2(-uTime * 0.004, 0.4);
      float n2 = fbm3(q2);
      float veil = smoothstep(0.54 - storm * 0.24, 0.86, n2) * smoothstep(0.07, 0.3, y) * (1.0 - smoothstep(0.55, 0.95, y));
      vec3 veilCol = mix(uCloudLit, uCloudShade, 0.3 + 0.4 * night);
      col = mix(col, veilCol, veil * (0.32 + 0.2 * storm) * (1.0 - dens * 0.7));

      // rolling storm wall near the horizon
      if (storm > 0.02) {
        vec2 q3 = cp * vec2(0.8, 0.5) + vec2(uTime * 0.03, 3.0);
        float wall = fbm4(q3) * 0.7 + fbm2(q3 * 3.0 - vec2(uTime * 0.05, 0.0)) * 0.3;
        float wallMask = smoothstep(0.26, -0.02, y) * smoothstep(0.36, 0.64, wall + storm * 0.1);
        vec3 wallCol = mix(uCloudShade, uCloudLit, 0.22) * 0.82;
        col = mix(col, wallCol, wallMask * storm * 0.78);
        dens = max(dens, wallMask * storm);
      }

      // sheet lightning: lights the cloud deck from inside, biased to uFlashDir
      if (uFlash > 0.001) {
        float dirBoost = 0.45 + 0.55 * smoothstep(0.1, 0.9, dot(d, normalize(uFlashDir)));
        float sheet = (0.35 + 0.65 * clamp(dens * 1.4, 0.0, 1.0)) * dirBoost;
        col += vec3(0.62, 0.74, 0.94) * uFlash * sheet * 0.85;
      }

      // ---- 5. horizon haze band ----
      float haze = 1.0 - smoothstep(0.0, 0.075, abs(y));
      col = mix(col, uSkyHorizon, haze * 0.34);
      // sun-side horizon warmth (day/dusk only)
      col += mix(uCloudLit, uSecondary, 0.35) * pow(sd, 5.0) * 0.10 * (1.0 - night * 0.7) * (1.0 - storm * 0.6);

      // drifting pollen motes (day only)
      float moteVis = (1.0 - night) * (1.0 - storm) * smoothstep(0.03, 0.2, y);
      if (moteVis > 0.01) {
        vec2 fp = cp * 7.0 + vec2(uTime * 0.03, uTime * 0.012);
        vec2 fcell = floor(fp);
        float frnd = hash21(fcell + 17.0);
        float mote = step(0.972, frnd) * smoothstep(0.2, 0.0, length(fract(fp) - 0.5));
        mote *= 0.55 + 0.45 * sin(uTime * 0.9 + frnd * 50.0);
        col += mix(uOrb, uAccent, 0.4) * mote * moteVis * 0.28;
      }

      col *= 1.0 + uPulse * 0.045;
      gl_FragColor = vec4(col, 1.0);
    }
  `;
}

export function createSkyShader({ detail = "high" } = {}) {
  return {
    vertexShader: SKY_VERT,
    fragmentShader: skyFrag(detail),
  };
}
