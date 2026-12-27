/**
 * terrain-shader.js — world-space gouache geology for Lumen Drift's canyon.
 *
 * The vertex shader in app.js is untouched (it must stay numerically identical
 * to world.js terrainHeight / peaks / river math); only the fragment material
 * is rebuilt here.
 *
 * Painted layers, from rock to water:
 *   - strata: world-space layers warped by low fbm, each stratum picks an
 *     ochre / terracotta / umber / pale band (crisp ink seams between layers)
 *   - chiselled facets: hard-value gouache planes inside a stratum
 *   - erosion ribs: vertical dark gullies + ochre highlight shoulders on
 *     cliffs (no sine mottling, no white vein scribbles)
 *   - lichen patches: crisp pale sage islands on rock
 *   - moss: slope-driven, hard-edged painted patches with a deep ink seam;
 *     region signatures: moss (rich + lichen), crystal (mauve rock + violet
 *     crystal glints), autumn (amber rock + rust/gold grass + leaf flecks),
 *     wetland (teal moss + wide wet banks)
 *   - wet riverbanks + storm sheen (dark, cool, specular)
 *   - deep teal river: flow bands, shoreline foam, plankton glow at night
 *   - sparse bioluminescent specks in the moss (brighter at night)
 *   - depth-graded aerial perspective (cool mid haze → horizon sky colour)
 *
 * Lighting is the shared atmosphere state: cool sky fill + warm key light by
 * day, cool moon key at night, dimmed and cooled under storm.
 */

function fbmDefs() {
  return `
    float hash11(float n) {
      return fract(sin(n * 127.1) * 43758.5453);
    }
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
    float fbm2(vec2 p) {
      return vnoise(p) * 0.62 + vnoise(p * 2.03 + vec2(7.1, 3.3)) * 0.38;
    }
    float fbm3(vec2 p) {
      return vnoise(p) * 0.52 + vnoise(p * 2.07 + vec2(5.2, 1.3)) * 0.30
           + vnoise(p * 4.11 + vec2(1.7, 9.2)) * 0.18;
    }
  `;
}

export const TERRAIN_FRAG = `
  uniform float uTime;
  uniform float uPulse;
  uniform float uNight;
  uniform float uStorm;
  uniform float uWet;
  uniform float uFlash;
  uniform vec3 uAccent;
  uniform vec3 uSecondary;
  uniform vec3 uDeep;
  uniform vec3 uHorizon;
  uniform vec3 uOrb;
  uniform vec3 uRock;
  uniform vec3 uMoss;
  uniform vec3 uWater;
  uniform vec3 uWaterDeep;
  uniform vec3 uInk;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uAmbient;
  uniform vec3 uFogColor;
  uniform vec3 uFogMid;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform vec2 uRipple;
  uniform float uRippleAge;
  varying vec3 vNormal;
  varying vec3 vPos;
  varying float vH;
  varying float vDepth;
  varying float vCenter;
  varying float vPeak;
  varying vec3 vRegionTint;
  varying vec4 vRegionW;
  uniform vec4 uGateA;
  uniform vec2 uGateB;

  ${fbmDefs()}

  void main() {
    vec3 n = normalize(vNormal);
    float up = clamp(n.y, 0.0, 1.0);
    float slope = 1.0 - up;
    vec3 p = vPos;
    float camDist = distance(p, cameraPosition);
    float peak = smoothstep(0.25, 3.0, vPeak);
    float inkFade = 1.0 - smoothstep(46.0, 112.0, camDist);
    float nearDetail = 1.0 - smoothstep(16.0, 60.0, camDist);
    float midDetail = 1.0 - smoothstep(70.0, 150.0, camDist);

    vec4 rw = vRegionW;
    float rMoss = rw.x;
    float rCrystal = rw.y;
    float rAutumn = rw.z;
    float rWet = rw.w;

    // River geometry mirrors the vertex/CPU fork math (purely for wetness and
    // water shading; the heightfield itself is untouched).
    float fork = smoothstep(0.58, 0.86, 0.5 + 0.5 * sin(p.z * 0.017 + 1.2));
    float sep = 4.4 * fork;
    float cdx = abs(p.x - vCenter);
    float cdxF = min(abs(p.x - (vCenter - sep)), abs(p.x - (vCenter + sep)));
    float channelDist = mix(cdx, cdxF, smoothstep(0.02, 0.25, fork));
    float noPeak = 1.0 - smoothstep(0.2, 1.3, vPeak);
    float cliff = smoothstep(0.12, 0.44, slope);

    // ================= rock =================
    // world-space strata, gently warped so layers dip and fold
    float warp = fbm2(p.xz * 0.065) * 2.6 + fbm2(p.xz * 0.21 + 3.7) * 0.6;
    float strata = p.y * 0.58 + warp + p.x * 0.012;
    float layer = floor(strata);
    float lf = fract(strata);
    float lh = hash21(vec2(layer * 1.31 + 2.7, 5.1));

    vec3 rk = uRock;
    vec3 ochre = mix(rk, uOrb, 0.34);
    vec3 umber = rk * vec3(0.60, 0.47, 0.44) + uDeep * 0.10;
    vec3 pale = mix(rk, vec3(0.90, 0.82, 0.68), 0.55);
    vec3 layerCol = rk;
    layerCol = mix(layerCol, ochre, step(0.52, lh));
    layerCol = mix(layerCol, umber, step(0.80, lh));
    layerCol = mix(layerCol, pale, step(0.93, lh));
    // region leans: crystal mauve, autumn amber, wetland cool teal stone
    layerCol = mix(layerCol, mix(layerCol, vec3(0.62, 0.52, 0.72), 0.55), rCrystal * 0.62);
    layerCol = mix(layerCol, layerCol * vec3(1.14, 0.95, 0.74), rAutumn * 0.6);
    layerCol = mix(layerCol, layerCol * vec3(0.86, 0.96, 0.98), rWet * 0.35);

    // chiselled gouache facets (hard value planes)
    vec2 fq = vec2(p.x * 0.85 + p.z * 0.42, p.y * 0.9 - p.z * 0.2 + p.x * 0.15);
    float fn = vnoise(fq + fbm2(fq * 1.6) * 0.55);
    float facet = smoothstep(0.44, 0.56, fn);
    layerCol *= mix(0.83, 1.10, facet);
    layerCol += mix(uOrb, uSecondary, 0.35) * facet * 0.04;

    // erosion ribs / gullies running down cliffs
    vec2 rp = vec2(p.x * 0.82 + p.z * 0.57, p.z * 0.82 - p.x * 0.57);
    float ribN = vnoise(vec2(rp.x * 1.15 + fbm2(rp * 0.35) * 2.2, p.y * 0.11));
    float rib = 1.0 - smoothstep(0.0, 0.055, abs(ribN - 0.5));
    float ribN2 = vnoise(vec2(rp.x * 2.8 + 13.0, p.y * 0.24));
    float rib2 = 1.0 - smoothstep(0.0, 0.05, abs(ribN2 - 0.5));
    layerCol = mix(layerCol, layerCol * 0.58 + uDeep * 0.06, rib * cliff * 0.72);
    layerCol = mix(layerCol, layerCol * 1.13 + uOrb * 0.04,
                   smoothstep(0.54, 0.60, ribN) * (1.0 - smoothstep(0.62, 0.72, ribN)) * cliff * 0.5);
    layerCol = mix(layerCol, layerCol * 0.72, rib2 * cliff * 0.42);

    // lichen patches on rock: crisp pale sage islands
    float lichN = fbm2(p.xz * 0.42 + vec2(p.y * 0.33, -p.y * 0.21) + 13.0);
    float lich = smoothstep(0.60, 0.632, lichN + rMoss * 0.03);
    vec3 lichCol = mix(mix(uMoss, vec3(0.74, 0.78, 0.58), 0.5), uOrb, 0.14);
    vec3 rockCol = mix(layerCol, lichCol, lich * 0.55 * midDetail + lich * 0.18 * (1.0 - midDetail));

    // crisp ink seams between strata
    float layerSeam = 1.0 - smoothstep(0.0, 0.04, min(lf, 1.0 - lf));
    float strata2 = p.y * 1.55 + warp * 1.8 + 0.3;
    float seam2 = 1.0 - smoothstep(0.0, 0.03, min(fract(strata2), 1.0 - fract(strata2)));
    rockCol = mix(rockCol, uInk, (layerSeam * 0.70 + seam2 * 0.32) * inkFade * (0.5 + 0.5 * cliff));

    // crystal region: sparse violet crystal glints
    vec2 cg = vec2(p.x * 0.55 + p.z * 0.3, p.y * 0.7 + p.x * 0.2);
    float cRnd = hash21(floor(cg) + 17.0);
    float cDiamond = smoothstep(0.40, 0.18, abs(fract(cg.x) - 0.5) + abs(fract(cg.y) - 0.5));
    float crystalGlint = cDiamond * step(0.80, cRnd) * (0.35 + 0.65 * facet);
    rockCol = mix(rockCol, vec3(0.82, 0.74, 0.94), crystalGlint * rCrystal * 0.52 * mix(0.35, 1.0, inkFade));

    // ================= moss =================
    float mossField = up * 1.05 - slope * 0.5 + fbm2(p.xz * 0.15 + 2.0) * 0.36 - 0.56
                    + rMoss * 0.08 + rAutumn * 0.04 - rCrystal * 0.16 - peak * 0.10;
    float mossMask = smoothstep(0.0, 0.035, mossField);
    mossMask *= 1.0 - smoothstep(0.36, 0.60, slope) * 0.88;   // steep faces stay rock

    float mossPatch = fbm3(p.xz * 0.55 + 4.0);
    vec3 mossDeep = uMoss * vec3(0.42, 0.54, 0.58) + uDeep * 0.16;
    vec3 mossMid = uMoss;
    vec3 mossLight = mix(uMoss, mix(uOrb, uAccent, 0.22), 0.24);
    vec3 mossCol = mix(mossDeep, mossMid, smoothstep(0.20, 0.46, mossPatch));
    mossCol = mix(mossCol, mossLight, smoothstep(0.56, 0.72, mossPatch));
    // mossy valley: richer, slightly lighter sage brush strokes
    mossCol = mix(mossCol, mossLight, rMoss * 0.10 * smoothstep(0.45, 0.7, mossPatch));
    // autumn: gold / rust grass
    mossCol = mix(mossCol, mix(mossCol, vec3(0.78, 0.56, 0.26), 0.58), rAutumn * 0.72);
    // wetland: deep teal moss
    mossCol = mix(mossCol, mossCol * vec3(0.70, 0.95, 0.96), rWet * 0.58);

    float mossEdge = 1.0 - smoothstep(0.0, 0.085, abs(mossField));
    vec3 col = mix(rockCol, mossCol, mossMask);
    col = mix(col, uInk, mossEdge * inkFade * 0.55 * (1.0 - smoothstep(0.36, 0.60, slope) * 0.72));

    // ================= near-field detail =================
    if (nearDetail > 0.001) {
      // pebbles
      vec2 pebXZ = p.xz * 1.75;
      vec2 pebCell = floor(pebXZ);
      float pebRnd = hash21(pebCell + 3.3);
      vec2 pebFr = fract(pebXZ) - 0.5;
      pebFr -= (vec2(hash21(pebCell + 1.1), hash21(pebCell + 5.7)) - 0.5) * 0.5;
      float peb = smoothstep(0.30, 0.16, length(pebFr));
      vec3 pebbleCol = mix(uRock * 0.68 + uDeep * 0.08, pale * 0.88, step(0.5, pebRnd));
      col = mix(col, pebbleCol, peb * step(0.78, pebRnd) * nearDetail * 0.55);

      // leaf / petal / crystal flecks
      vec2 flXZ = p.xz * 2.6 + 7.0;
      vec2 flCell = floor(flXZ);
      float flRnd = hash21(flCell);
      vec2 flFr = fract(flXZ) - 0.5 - (vec2(hash21(flCell + 2.2), hash21(flCell + 8.8)) - 0.5) * 0.55;
      float fleck = smoothstep(0.24, 0.08, length(flFr)) * step(0.92, flRnd) * nearDetail;
      col = mix(col, mix(uSecondary, uOrb, 0.35), fleck * (rAutumn * 0.55 + rMoss * 0.12));
      col = mix(col, vec3(0.80, 0.76, 0.92), fleck * rCrystal * 0.38);

      // paper grain / dry brush
      float grain = hash21(floor(p.xz * 22.0) + floor(p.y * 17.0)) - 0.5;
      col *= 1.0 + grain * (0.045 + nearDetail * 0.06);
    }

    // ================= lighting =================
    vec3 sn = normalize(uSunDir);
    float ndl = dot(n, sn);
    float lit = smoothstep(-0.08, 0.34, ndl);
    float litHigh = smoothstep(0.42, 0.80, ndl);
    vec3 amb = uAmbient * (0.55 + 0.45 * up);
    vec3 light = amb + uSunColor * (lit * 0.92 + litHigh * 0.30);
    col *= light;
    col += uSunColor * litHigh * up * 0.05;

    // ================= wet banks + storm sheen =================
    float bankWet = (1.0 - smoothstep(1.5, mix(4.6, 6.4, rWet), channelDist)) * noPeak;
    float wetAmt = clamp(bankWet * 0.85 + uWet * 0.30, 0.0, 1.0);
    col = mix(col, col * vec3(0.58, 0.68, 0.72) + uDeep * 0.08, wetAmt);
    vec3 V = normalize(cameraPosition - p);
    vec3 H = normalize(sn + V);
    float sheen = pow(max(dot(n, H), 0.0), 22.0) * (uWet * 0.35 + bankWet * 0.25 + uFlash * 0.3);
    col += (uSunColor * 0.8 + uAmbient * 0.3) * sheen;

    // ================= bioluminescent specks =================
    vec2 spc = floor(p.xz * 3.1 + 1.7);
    float sph = hash21(spc + 2.1);
    float speck = step(0.970, sph) * smoothstep(0.22, 0.03, length(fract(p.xz * 3.1 + 1.7) - 0.5));
    float tw = 0.62 + 0.38 * sin(uTime * 1.6 + sph * 40.0);
    float speckVis = (0.20 + uNight * 1.05) * (1.0 - smoothstep(30.0, 82.0, camDist));
    col += mix(uAccent, uOrb, step(0.988, sph)) * speck * mossMask * tw * speckVis * 1.1;

    // ================= river =================
    float water = (1.0 - smoothstep(1.48, 1.92, channelDist)) * noPeak;
    if (water > 0.001) {
      float depthT = 1.0 - smoothstep(0.15, 1.65, channelDist);
      float ft = p.z * 0.17 - uTime * 0.48 + sin(p.x * 1.35 + p.z * 0.05) * 0.55;
      float fn1 = fbm2(vec2(p.x * 0.85 + 2.0, ft));
      float fn2 = vnoise(vec2(p.x * 1.9 - 3.0, p.z * 0.34 - uTime * 0.75 + fn1 * 1.2));
      float flowLine = smoothstep(0.52, 0.70, fn2 * 0.7 + fn1 * 0.45);
      vec3 wDeep = mix(uWaterDeep, uDeep, 0.30);
      vec3 rcol = mix(uWater, wDeep, smoothstep(0.15, 0.95, depthT));
      rcol = mix(rcol, mix(uWater, uAccent, 0.42) * 1.06, flowLine * 0.42);
      // soft grazing reflection of the sky fill / key light
      float fres = pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 3.0);
      rcol = mix(rcol, mix(uAmbient, uSunColor, 0.35) * 0.9, fres * 0.32);
      // shoreline whitewater
      float foamN = fbm2(vec2(p.x * 1.7, p.z * 0.55 - uTime * 0.7) + 4.0);
      float shore = smoothstep(1.02, 1.46, channelDist) * (1.0 - smoothstep(1.46, 1.86, channelDist));
      float foam = shore * smoothstep(0.34, 0.66, foamN + 0.12) * 0.85;
      rcol = mix(rcol, mix(uOrb, uAccent, 0.48) * 0.86, foam * 0.8);
      // storm chop
      float chop = smoothstep(0.55, 0.80, vnoise(vec2(p.x * 2.4, p.z * 0.8 - uTime * 1.5))) * uStorm;
      rcol = mix(rcol, mix(uOrb, uAccent, 0.5), chop * 0.22);
      // night plankton: luminous cyan flow threads
      float plankton = smoothstep(0.6, 0.85, fn2) * smoothstep(0.3, 0.75, fn1);
      rcol += uAccent * plankton * (uNight * 0.50 + 0.04);
      // river follows the world light so it darkens at night / storm
      float riverLight = mix(0.5, 0.9, clamp(uStorm * 0.85 + uNight, 0.0, 1.0));
      rcol *= mix(vec3(1.0), uAmbient + uSunColor * 0.85, riverLight);
      col = mix(col, rcol, water);
    }

    // ================= region gates (subtle) =================
    float gateDist = min(
      min(min(abs(p.z - uGateA.x), abs(p.z - uGateA.y)),
          min(abs(p.z - uGateA.z), abs(p.z - uGateA.w))),
      min(abs(p.z - uGateB.x), abs(p.z - uGateB.y))
    );
    float corridorMask = 1.0 - smoothstep(6.0, 30.0, abs(p.x - vCenter));
    float gateCore = exp(-gateDist * gateDist / 26.0);
    float gateRim = exp(-pow(abs(gateDist) - 4.2, 2.0) / 2.2);
    col = mix(col, mix(uInk, uAccent, 0.5), gateCore * corridorMask * 0.10);
    col += mix(uAccent, uOrb, 0.5) * gateRim * corridorMask * (0.11 + uNight * 0.15);

    // ================= collect pulse: thin dual ring =================
    if (uRippleAge < 1.6) {
      float rdist = distance(p.xz, uRipple);
      float rad = uRippleAge * 9.0;
      float fade = max(0.0, 1.0 - uRippleAge / 1.25);
      float r1 = exp(-pow((rdist - rad) / 0.42, 2.0)) * fade;
      float r2 = exp(-pow((rdist - rad * 0.74) / 0.32, 2.0)) * max(0.0, 1.0 - uRippleAge / 1.0) * 0.55;
      col = mix(col, mix(uAccent, uOrb, 0.45), clamp(r1 + r2, 0.0, 1.0) * 0.55);
    }

    col += mix(uAccent, uOrb, 0.5) * slope * uPulse * 0.04;

    // ================= aerial perspective =================
    float airMid = smoothstep(uFogNear * 0.45, uFogFar * 0.66, camDist);
    col = mix(col, mix(col, uFogMid, 0.5), airMid * 0.56);
    float fog = smoothstep(uFogNear, uFogFar, camDist);
    fog = fog * fog * (3.0 - 2.0 * fog);
    col = mix(col, uFogColor, fog);

    // sheet lightning briefly lifts the whole slope
    col += vec3(0.62, 0.74, 0.92) * uFlash * (0.12 + 0.14 * up);

    gl_FragColor = vec4(col, 1.0);
  }
`;
