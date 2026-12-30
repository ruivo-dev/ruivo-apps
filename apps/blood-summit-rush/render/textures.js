// Bakes procedural detail textures at boot (no image files): a rocky surface
// with strata and cracks, and a fine snow surface. Used triplanar by the
// terrain shader and as a map on the rock structures.
import * as THREE from "../vendor/three.module.js";

function hash2(ix, iy) {
  let h = ix * 374761393 + iy * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  h = h ^ (h >> 16);
  return ((h >>> 0) % 100000) / 100000;
}

function vnoise(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function fbm(x, y, octaves = 5) {
  let v = 0;
  let amp = 0.5;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    v += vnoise(x, y) * amp;
    norm += amp;
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 9.7;
    amp *= 0.5;
  }
  return v / norm;
}

function makeCanvas(size) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  return c;
}

function finish(canvas, { srgb = true, repeat = 4 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 4;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return tex;
}

// Tangent-space normal map derived from a texture's luminance, so the
// procedural art gets real surface relief without any asset files.
export function normalFromTexture(src, strength = 2) {
  const canvas = src.image;
  const size = canvas.width;
  const data = canvas.getContext("2d").getImageData(0, 0, size, size).data;
  const out = makeCanvas(size);
  const octx = out.getContext("2d");
  const img = octx.createImageData(size, size);
  const d = img.data;
  const lum = (x, y) => {
    x = (x + size) % size;
    y = (y + size) % size;
    const i = (y * size + x) * 4;
    return (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) / 255;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Normal tilts toward the lower side of the height field.
      const nx = (lum(x - 1, y) - lum(x + 1, y)) * strength;
      const ny = (lum(x, y - 1) - lum(x, y + 1)) * strength;
      const len = Math.hypot(nx, ny, 1);
      const o = (y * size + x) * 4;
      d[o] = ((nx / len) * 0.5 + 0.5) * 255;
      d[o + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      d[o + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      d[o + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return finish(out, { srgb: false, repeat: 1 });
}

// Rocky ground: neutral mid-grey with warped strata, dark cracks, speckled
// grain. Kept colour-neutral so the per-map palette owns the tint; the shader
// only multiplies this as luminance detail.
export function makeRockTexture(size = 512) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * 4;
      const v = (y / size) * 4;
      const warp = fbm(u * 1.3, v * 1.6, 4);
      const strata = Math.pow(0.5 + 0.5 * Math.sin((v + warp * 1.5) * 10.0), 2.2);
      const grain = fbm(u * 7 + 3.1, v * 7 + 8.7, 4);
      const vein = Math.max(0, 1 - Math.abs(fbm(u * 3 + 11, v * 3 + 5, 3) - 0.5) * 16);
      const crack = Math.max(0, 1 - Math.abs(fbm(u * 1.7 + 21, v * 1.7 + 13, 3) - 0.5) * 26);
      let lum = 0.68 + strata * 0.14 + (grain - 0.5) * 0.22 - vein * 0.15 - crack * 0.22;
      lum = Math.max(0.42, Math.min(0.98, lum));
      const o = (y * size + x) * 4;
      // Very slight cool/warm strata variation only; no brown cast baked in.
      const warm = (strata - 0.5) * 0.018;
      d[o] = Math.round(Math.min(1, lum + warm) * 255);
      d[o + 1] = Math.round(Math.min(1, lum + 0.004) * 255);
      d[o + 2] = Math.round(Math.min(1, lum - warm) * 255);
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finish(canvas, { repeat: 1 });
}

// Snow detail: near-white with wind-drift ripples (sastrugi), soft dunes and
// faint blue-shaded troughs. Multiplied by the terrain shader as luminance
// detail so the palette snow colour stays clean.
export function makeSnowTexture(size = 512) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * 4;
      const v = (y / size) * 4;
      const drift = fbm(u * 1.9 + 4.2, v * 1.9 + 1.8, 4);
      // elongated wind ripples along x with gentle warping
      const ripple = Math.sin((v * 5.2 + fbm(u * 1.4 + 2.7, v * 1.4 + 6.1, 3) * 2.6 + u * 1.7) * Math.PI * 2);
      const ripple2 = Math.sin((v * 11.5 + fbm(u * 2.6 + 8.2, v * 2.6 + 3.4, 2) * 1.8 - u * 2.2) * Math.PI * 2);
      const grain = fbm(u * 11 + 1.3, v * 11 + 7.4, 3);
      const lum = 0.9 + (drift - 0.5) * 0.09 + ripple * 0.022 + ripple2 * 0.01 + (grain - 0.5) * 0.035;
      const o = (y * size + x) * 4;
      const shade = (1 - ripple) * 0.012;
      d[o] = Math.round(Math.min(1, lum - shade * 0.4) * 255);
      d[o + 1] = Math.round(Math.min(1, lum) * 255);
      d[o + 2] = Math.round(Math.min(1, lum + shade * 1.6) * 255);
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finish(canvas, { repeat: 1 });
}

// ------------------------------------------------------------ scanned rock
//
// Real CC0 scanned rock (Poly Haven rock_face_03) for genuine fracture,
// cracks and lichen instead of fbm noise. It loads in the background and
// gets white-balanced to a neutral detail map here at runtime, so every
// map's own palette tint still decides the colour while the fine detail
// and the matching tangent-space normal map do the rest.
const ROCK_DIFF_URL = new URL("./assets/tex/rock_face_diff.webp", import.meta.url).href;
const ROCK_NORMAL_URL = new URL("./assets/tex/rock_face_normal.webp", import.meta.url).href;

let _photoRock = null;

/** The loaded scanned rock, or null until the background load finishes. */
export function rockPhoto() {
  return _photoRock;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`texture failed: ${src}`));
    img.src = src;
  });
}

/**
 * Neutralise the scanned diffuse: divide each channel by its mean (removes
 * the orange cast, keeps per-pixel colour variation), scale back around
 * mid-grey and lift the darkest pixels so shadows stay detail, not void.
 */
function neutralDetailCanvas(img, size = 1024) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, size, size);
  const image = ctx.getImageData(0, 0, size, size);
  const px = image.data;
  const n = size * size;
  const mean = [0, 0, 0];
  for (let i = 0; i < px.length; i += 4) {
    mean[0] += px[i];
    mean[1] += px[i + 1];
    mean[2] += px[i + 2];
  }
  for (let c = 0; c < 3; c++) mean[c] /= n;
  const gain = 0.8;
  const gamma = 0.52;
  // Pull every channel toward the shared luminance so no warm cast leaks in.
  const lumPx = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    lumPx[i] = px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114;
  }
  let lumMean = 0;
  for (let i = 0; i < n; i++) lumMean += lumPx[i];
  lumMean = Math.max(1, lumMean / n);
  for (let i = 0; i < n; i++) {
    const L = px[i * 4], G = px[i * 4 + 1], B = px[i * 4 + 2];
    const base = Math.pow((lumPx[i] / lumMean) * gain, gamma);
    const out = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      const mean = Math.max(1, mean[c]);
      const own = Math.pow((px[i * 4 + c] / mean) * gain, gamma);
      // 75% neutral luminance detail + 25% original subtle hue variation
      out[c] = Math.max(0.34, Math.min(0.99, 0.3 + (own - 0.35) * 0.62 + base * 0.12));
    }
    px[i * 4] = Math.round(out[0] * 255);
    px[i * 4 + 1] = Math.round(out[1] * 255);
    px[i * 4 + 2] = Math.round(out[2] * 255);
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/**
 * Load the scanned rock pair and prepare it for the renderer. Resolves to
 * `{ map, normal }` (canvas + image) or null if the files aren't served
 * (the procedural textures stay in place, so the game still works).
 */
export async function loadRockPhoto() {
  try {
    const [diff, normal] = await Promise.all([loadImage(ROCK_DIFF_URL), loadImage(ROCK_NORMAL_URL)]);
    _photoRock = { map: neutralDetailCanvas(diff), normal };
    return _photoRock;
  } catch {
    _photoRock = null;
    return null;
  }
}

/** Wrap a loaded photo/normal source as a tileable Three.js texture. */
export function photoTextureSource(source, { srgb = true, repeat = 1 } = {}) {
  const tex = source.isTexture ? source.clone() : new THREE.Texture(source);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 8;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// --------------------------------------------------- CC0 snow + glacier ice
//
// Normalised CC0 surface maps (Poly Haven snow_02, ambientCG Ice003): neutral
// wind-snow detail + sastrugi normal, and blue glacier ice + fracture normal.
// Like the scanned rock above they load in the background and swap into the
// live procedural textures once available, so the procedural maps stay as a
// synchronous fallback when the files are missing. Loading starts at module
// evaluation so both pairs are normally ready before the first World builds.
export const SNOW_DIFF_URL = new URL("./assets/tex/cc0/snow_diff.jpg", import.meta.url).href;
export const SNOW_NOR_URL = new URL("./assets/tex/cc0/snow_nor.jpg", import.meta.url).href;
export const ICE_DIFF_URL = new URL("./assets/tex/cc0/ice_diff.jpg", import.meta.url).href;
export const ICE_NOR_URL = new URL("./assets/tex/cc0/ice_nor.jpg", import.meta.url).href;

let _snowPhoto = null;
let _icePhoto = null;
let _snowPromise = null;
let _icePromise = null;

/** Loaded CC0 snow pair `{ map, normal }` (THREE textures), or null. */
export function snowPhoto() {
  return _snowPhoto;
}

/** Loaded CC0 ice pair `{ map, normal }` (THREE textures), or null. */
export function icePhoto() {
  return _icePhoto;
}

function canvasTextureFromImage(img, size, srgb, anisotropy) {
  const canvas = makeCanvas(size);
  canvas.getContext("2d").drawImage(img, 0, 0, size, size);
  const tex = finish(canvas, { srgb, repeat: 1 });
  tex.anisotropy = anisotropy;
  return tex;
}

async function loadSurfacePair(diffUrl, norUrl, size = 512) {
  const [diff, nor] = await Promise.all([loadImage(diffUrl), loadImage(norUrl)]);
  return {
    map: canvasTextureFromImage(diff, size, true, 8),
    normal: canvasTextureFromImage(nor, size, false, 8),
  };
}

/** Load the CC0 snow diffuse + micro-normal pair (idempotent). */
export function loadSnowPhoto() {
  if (_snowPhoto) return Promise.resolve(_snowPhoto);
  if (!_snowPromise) {
    _snowPromise = (async () => {
      try {
        _snowPhoto = await loadSurfacePair(SNOW_DIFF_URL, SNOW_NOR_URL);
      } catch {
        _snowPhoto = null;
      }
      return _snowPhoto;
    })();
  }
  return _snowPromise;
}

/** Load the CC0 glacier ice diffuse + normal pair (idempotent). */
export function loadIcePhoto() {
  if (_icePhoto) return Promise.resolve(_icePhoto);
  if (!_icePromise) {
    _icePromise = (async () => {
      try {
        _icePhoto = await loadSurfacePair(ICE_DIFF_URL, ICE_NOR_URL);
      } catch {
        _icePhoto = null;
      }
      return _icePhoto;
    })();
  }
  return _icePromise;
}

if (typeof Image !== "undefined" && typeof document !== "undefined") {
  loadSnowPhoto();
  loadIcePhoto();
}
