/**
 * art-palette.js — Gouache Drift palette, season drift and the unified
 * day / night / weather lighting state for Lumen Drift.
 *
 * THREE-free by design: every colour is written into a THREE.Color (or
 * Vector3) handed in by app.js, so this module can be imported by the app,
 * by tools and by tests without a second copy of three.module.min.js.
 *
 * Public API
 * ----------
 *   import { SEASON_PALETTES, createPaletteState, createAtmosphere } from "./art-palette.js";
 *
 *   const palette = createPaletteState(THREE);   // cur / base / target colours
 *   palette.setTarget(index); palette.step(dt); palette.snap(index);
 *
 *   const atmo = createAtmosphere(THREE);
 *   atmo.update(palette.base, dayPhase, storm, flash, rain);
 *   atmo.night, atmo.keyDir, atmo.skyTop, atmo.out, atmo.dim, atmo.exposure ...
 *
 * Colour script (see docs/art-direction.md):
 *   - local colour is earthy mineral: ochre / umber / terracotta rock, deep
 *     sage / teal moss and water, cream highlights;
 *   - shadows are cool (deep teal / indigo / violet), never grey;
 *   - saturation is reserved for small biological accents (cyan lumen, coral
 *     blossoms) and warm ochre sun rims;
 *   - day, dusk, night and storm are one lighting state, not a tint: the same
 *     object drives the sky, the terrain, the ship, fog and the post grade.
 */

export const PALETTE_STEP = 5;

// 4 season palettes (advanced every PALETTE_STEP lights, or on bloom).
// Shared keys feed the rest of the world (flora / fauna / structures / ships /
// orbs read `accent`, `secondary`, `orb`, `deep`, `horizon` live).
export const SEASON_PALETTES = [
  // 0 — Sage Morning: deep sage valley, terracotta cliffs, cyan + coral accents
  {
    accent: 0x6fe6d2, secondary: 0xf08a6a, orb: 0xffe7b0, deep: 0x113c44, horizon: 0xe7c9a4,
    rock: 0xa9623c, moss: 0x2e6350,
    skyTop: 0x1b5370, skyMid: 0x4f96a2, skyHorizon: 0xf0cfa4, sunColor: 0xffd9a0,
    cloudLit: 0xffe3bd, cloudShade: 0x765d7d,
    water: 0x2a8a86, waterDeep: 0x0d4450,
  },
  // 1 — Honey Afternoon: ochre mesas, golden light, olive-sage growth
  {
    accent: 0x62e0cf, secondary: 0xf08e5e, orb: 0xffdf9c, deep: 0x143d3f, horizon: 0xf0cc98,
    rock: 0xb3693a, moss: 0x38684a,
    skyTop: 0x1a4f70, skyMid: 0x569ca4, skyHorizon: 0xf6d09a, sunColor: 0xffcf8c,
    cloudLit: 0xffe8c2, cloudShade: 0x7b6378,
    water: 0x2f8f86, waterDeep: 0x0f4650,
  },
  // 2 — Rose Dusk: violet sky, rose-lit stone, cool teal shadows
  {
    accent: 0x8ce4dc, secondary: 0xf27a72, orb: 0xffd9ab, deep: 0x221f45, horizon: 0xee9f86,
    rock: 0x9c5a55, moss: 0x325954,
    skyTop: 0x2a2856, skyMid: 0x7a5a8e, skyHorizon: 0xf7a47c, sunColor: 0xff9e6a,
    cloudLit: 0xffb58f, cloudShade: 0x4a3c6a,
    water: 0x337c8a, waterDeep: 0x122a4c,
  },
  // 3 — Mist Teal: seafoam haze, warm stone, deep wet greens
  {
    accent: 0x74ece2, secondary: 0xf29a76, orb: 0xffedc4, deep: 0x0f3a46, horizon: 0xd9d2b6,
    rock: 0x96725a, moss: 0x2c6558,
    skyTop: 0x1c4f66, skyMid: 0x5d9ba2, skyHorizon: 0xe6d9bc, sunColor: 0xffe2b2,
    cloudLit: 0xfff0d6, cloudShade: 0x6c6e80,
    water: 0x2b8a8a, waterDeep: 0x0c3e4f,
  },
];

export const PALETTE_KEYS = [
  "accent", "secondary", "orb", "deep", "horizon", "rock", "moss",
  "skyTop", "skyMid", "skyHorizon", "sunColor", "cloudLit", "cloudShade",
  "water", "waterDeep",
];

function wrapIndex(index, length) {
  return ((Math.floor(index) % length) + length) % length;
}

export function createPaletteState(THREE) {
  const cur = {};
  const base = {};
  const target = {};
  for (const key of PALETTE_KEYS) {
    cur[key] = new THREE.Color(SEASON_PALETTES[0][key]);
    base[key] = cur[key].clone();
    target[key] = cur[key].clone();
  }
  function setTarget(index) {
    const p = SEASON_PALETTES[wrapIndex(index, SEASON_PALETTES.length)];
    for (const key of PALETTE_KEYS) target[key].setHex(p[key]);
  }
  function snap(index) {
    const p = SEASON_PALETTES[wrapIndex(index, SEASON_PALETTES.length)];
    for (const key of PALETTE_KEYS) {
      cur[key].setHex(p[key]);
      base[key].setHex(p[key]);
      target[key].setHex(p[key]);
    }
  }
  function step(dt) {
    const blend = 1 - Math.exp(-2.2 * dt);
    for (const key of PALETTE_KEYS) base[key].lerp(target[key], blend);
  }
  snap(0);
  return { cur, base, target, setTarget, snap, step, keys: PALETTE_KEYS };
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const sstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// Constant targets used to compose the lighting state. Kept as plain
// r/g/b triples so the module stays THREE-free, then set into the cached
// colours once.
const RGB = {
  sunsetSun: [1.0, 0.58, 0.34],
  sunLow: [1.0, 0.66, 0.38],
  sunDay: [1.0, 0.94, 0.82],
  duskSkyTop: [0.15, 0.17, 0.36],
  duskSkyMid: [0.85, 0.48, 0.45],
  duskHorizon: [1.0, 0.64, 0.43],
  nightTop: [0.02, 0.043, 0.11],
  nightMid: [0.043, 0.114, 0.212],
  nightHorizon: [0.102, 0.22, 0.314],
  nightCloudLit: [0.345, 0.48, 0.643],
  nightCloudShade: [0.051, 0.102, 0.18],
  stormTop: [0.122, 0.173, 0.212],
  stormMid: [0.2, 0.267, 0.306],
  stormHorizon: [0.333, 0.4, 0.424],
  stormCloudLit: [0.467, 0.525, 0.56],
  stormCloudShade: [0.11, 0.15, 0.18],
  dayRim: [1.0, 0.925, 0.796],
  duskRim: [1.0, 0.698, 0.486],
  nightRim: [0.561, 0.722, 0.902],
  ambientDay: [0.435, 0.584, 0.643],
  ambientDusk: [0.54, 0.392, 0.47],
  ambientNight: [0.102, 0.2, 0.314],
  ambientStorm: [0.29, 0.353, 0.392],
  moonKey: [0.624, 0.753, 0.933],
  deepNight: [0.039, 0.071, 0.149],
  deepStorm: [0.102, 0.165, 0.196],
  inkDay: [0.102, 0.078, 0.094],
  inkNight: [0.027, 0.043, 0.078],
  waterDeepNight: [0.024, 0.086, 0.16],
  moonDisc: [0.86, 0.91, 0.96],
};

export function createAtmosphere(THREE) {
  const C = (r, g, b) => new THREE.Color(r, g, b);
  const K = {};
  for (const key of Object.keys(RGB)) K[key] = C(RGB[key][0], RGB[key][1], RGB[key][2]);
  const HM = (hex) => new THREE.Color(hex);

  const state = {
    night: 0, day: 1, twilight: 0, storm: 0, wet: 0, flash: 0,
    sunDir: new THREE.Vector3(-0.31, 0.78, 0.48).normalize(),
    keyDir: new THREE.Vector3(-0.31, 0.78, 0.48).normalize(),
    // sky bodies: the moon and ringed planet sit ahead of the valley (-z) so
    // they frame the intro vista and the chase view.
    moonDir: new THREE.Vector3(-0.43, 0.30, -0.86).normalize(),
    moon2Dir: new THREE.Vector3(0.70, 0.24, -0.67).normalize(),
    planetDir: new THREE.Vector3(0.52, 0.31, -0.80).normalize(),
    skyTop: C(0.106, 0.325, 0.44),
    skyMid: C(0.31, 0.588, 0.635),
    skyHorizon: C(0.94, 0.81, 0.64),
    sunDisc: C(1.0, 0.93, 0.8),
    moonDisc: C(0.86, 0.91, 0.96),
    cloudLit: C(1.0, 0.89, 0.74),
    cloudShade: C(0.46, 0.365, 0.49),
    keyColor: C(1.0, 0.85, 0.63),
    ambient: C(0.26, 0.35, 0.39),
    fogColor: C(0.86, 0.78, 0.65),
    fogMid: C(0.64, 0.68, 0.67),
    rock: C(0.66, 0.38, 0.24),
    moss: C(0.25, 0.49, 0.33),
    water: C(0.16, 0.54, 0.53),
    waterDeep: C(0.05, 0.27, 0.31),
    ink: C(0.102, 0.078, 0.094),
    dim: C(1, 1, 1),
    rim: C(1.0, 0.925, 0.796),
    // Shared live colours for the rest of the world (see update()).
    out: {
      accent: new THREE.Color(0.435, 0.902, 0.824),
      secondary: new THREE.Color(0.94, 0.54, 0.42),
      orb: new THREE.Color(1.0, 0.906, 0.69),
      deep: new THREE.Color(0.067, 0.235, 0.267),
      horizon: new THREE.Color(0.86, 0.78, 0.65),
    },
    exposure: 1.0,
    saturation: 1.07,
    bloom: 0.85,
    vignette: 0.52,
    rimAmt: 0.075,
    inkStrength: 0.30,
  };

  const _a = new THREE.Color();
  const _b = new THREE.Color();
  const _sunKey = new THREE.Vector3();
  const MOON_KEY = new THREE.Vector3(-0.42, 0.74, 0.42).normalize();
  let lastPhase = -1, lastStorm = -1, lastFlash = -1, lastRain = -1;

  /**
   * Recompute the full lighting state for this frame.
   *   base      palette.base colours (season, unlit)
   *   dayPhase  0 sunrise, 0.25 noon, 0.5 sunset, 0.75 midnight
   *   storm     0..1 weather gloom (0 clear, 1 storm)
   *   flash     0..1 sheet-lightning envelope
   *   rain      0..1 rain amount
   */
  function update(base, dayPhase, stormIn, flashIn, rainIn) {
    const storm = clamp01(stormIn || 0);
    const rain = clamp01(rainIn || 0);
    const flash = clamp01(flashIn || 0);
    const th = dayPhase * Math.PI * 2;
    const elev = Math.sin(th);
    // Elevation → phase weights. Sunset/sunrise (elev 0) stays a warm dusk
    // (night ~0.4) instead of snapping to midnight; night completes by elev -0.42.
    const night = 1 - clamp01((elev + 0.42) / 0.74);
    const day = clamp01((elev + 0.02) / 0.3);
    const twi = Math.exp(-Math.pow(elev / 0.22, 2));

    // Skip the colour maths when nothing that drives it has changed.
    if (Math.abs(dayPhase - lastPhase) < 1e-5 && Math.abs(storm - lastStorm) < 1e-4
      && Math.abs(flash - lastFlash) < 1e-3 && Math.abs(rain - lastRain) < 1e-3) {
      return state;
    }
    lastPhase = dayPhase; lastStorm = storm; lastFlash = flash; lastRain = rain;

    state.night = night; state.day = day; state.twilight = twi;
    state.storm = storm; state.flash = flash;
    state.wet = clamp01(rain * 0.5 + storm * 0.65 + flash * 0.1);

    // ---- key light geometry ----
    // Sun rises on the right (+x), arcs high behind the valley at noon and
    // sets on the left (-x); the moon takes over as key at night.
    // Rises right-front, arcs high behind-left at noon, sets left-front so the
    // low sun sits in the valley notch ahead of the camera at dawn and dusk.
    const sx = Math.cos(th) * 0.9 - 0.12;
    const sy = elev * 0.92;
    const sz = Math.sin(th) * 0.42 - Math.abs(Math.cos(th)) * 0.62;
    state.sunDir.set(sx, sy, sz).normalize();
    _sunKey.set(sx, Math.max(sy, 0.2), sz).normalize();
    const sunW = day + twi * 0.3;
    const moonW = night * (1 - day) * 1.1;
    state.keyDir.copy(_sunKey).multiplyScalar(sunW).addScaledVector(MOON_KEY, moonW);
    if (state.keyDir.lengthSq() < 1e-6) state.keyDir.copy(MOON_KEY);
    state.keyDir.normalize();

    // ---- sky gradient ----
    state.skyTop.copy(base.skyTop);
    state.skyMid.copy(base.skyMid);
    state.skyHorizon.copy(base.skyHorizon);
    state.skyTop.lerp(K.duskSkyTop, twi * 0.55);
    _a.copy(base.secondary).lerp(K.duskSkyMid, 0.35);
    state.skyMid.lerp(_a, twi * 0.62);
    state.skyHorizon.lerp(K.duskHorizon, twi * 0.72);
    const nSky = night * (1 - twi * 0.5);                 // dusk keeps its warm glow
    state.skyTop.lerp(K.nightTop, nSky);
    state.skyMid.lerp(K.nightMid, nSky);
    state.skyHorizon.lerp(K.nightHorizon, nSky);
    state.skyTop.lerp(K.stormTop, storm * 0.8);
    state.skyMid.lerp(K.stormMid, storm * 0.8);
    state.skyHorizon.lerp(K.stormHorizon, storm * 0.74);

    // sun / moon discs
    state.sunDisc.copy(K.sunDay).lerp(base.sunColor, 0.5).lerp(K.sunLow, twi * 0.7);
    state.sunDisc.multiplyScalar(1 - storm * 0.35);
    state.moonDisc.copy(K.moonDisc);

    // clouds
    state.cloudLit.copy(base.cloudLit).lerp(K.sunsetSun, twi * 0.55)
      .lerp(K.nightCloudLit, nSky * 0.9).lerp(K.stormCloudLit, storm * 0.74);
    state.cloudLit.multiplyScalar(1 - storm * 0.16);
    state.cloudShade.copy(base.cloudShade).lerp(K.duskSkyTop, twi * 0.5)
      .lerp(K.nightCloudShade, nSky * 0.95).lerp(K.stormCloudShade, storm * 0.62);

    // ---- light colours ----
    _a.copy(base.sunColor).lerp(K.sunsetSun, twi * 0.75);
    const sunI = day * (1 - storm * 0.52) * 0.94;
    state.keyColor.copy(_a).multiplyScalar(sunI);
    state.keyColor.add(_b.copy(K.moonKey).multiplyScalar(night * 0.52 * (1 - storm * 0.35)));

    _a.copy(K.ambientDay).multiplyScalar(0.6);
    _b.copy(K.ambientDusk).multiplyScalar(0.55);
    _a.lerp(_b, twi * 0.6);
    _b.copy(K.ambientNight).multiplyScalar(0.88);
    _a.lerp(_b, night);
    _b.copy(K.ambientStorm).multiplyScalar(0.62);
    _a.lerp(_b, storm * 0.72);
    state.ambient.copy(_a);
    // lightning briefly lifts the fill
    if (flash > 0) state.ambient.add(_b.setRGB(0.34, 0.42, 0.56).multiplyScalar(flash * 0.6));

    // ---- fog / aerial perspective ----
    state.fogColor.copy(state.skyHorizon).lerp(state.skyMid, 0.58).multiplyScalar(0.9);
    state.fogMid.copy(state.fogColor).lerp(state.skyTop, 0.38);

    // ---- shared live colours for flora / fauna / structures / ships ----
    const o = state.out;
    o.accent.copy(base.accent).multiplyScalar(1 - storm * 0.06 + night * 0.02);
    o.secondary.copy(base.secondary).multiplyScalar((1 - night * 0.12) * (1 - storm * 0.1));
    o.orb.copy(base.orb).multiplyScalar((1 - night * 0.05) * (1 - storm * 0.08));
    o.deep.copy(base.deep).lerp(K.deepNight, night * 0.55).lerp(K.deepStorm, storm * 0.45);
    o.horizon.copy(state.fogColor);

    // ---- terrain local albedo ----
    state.rock.copy(base.rock);
    state.moss.copy(base.moss);
    state.water.copy(base.water);
    state.waterDeep.copy(base.waterDeep).lerp(K.waterDeepNight, night * 0.5);
    state.ink.copy(K.inkDay).lerp(K.inkNight, night * 0.85);

    // ---- ship / prop re-light ----
    state.dim.setRGB(1, 1, 1);
    if (night > 0) state.dim.lerp(_a.setRGB(0.30, 0.39, 0.56), night);
    if (storm > 0) state.dim.lerp(_a.setRGB(0.58, 0.65, 0.72), storm * 0.62);
    state.rim.copy(K.dayRim).lerp(K.duskRim, twi * 0.75).lerp(K.nightRim, night);
    state.rimAmt = 0.075 + night * 0.11 + storm * 0.02 + twi * 0.03;

    // ---- post grade ----
    state.exposure = (1.04 - night * 0.31) * (1 - storm * 0.16);
    state.saturation = 1.07 + night * 0.05 + storm * 0.03;
    state.bloom = 0.85 + night * 0.25;
    state.vignette = 0.52 + night * 0.14 + storm * 0.1;
    state.inkStrength = 0.30 + night * 0.05;
    return state;
  }

  state.update = update;
  return state;
}

export { clamp01, sstep };
