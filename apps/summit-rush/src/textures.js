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

// Rocky ground: mid-grey base, warped strata, dark cracks, speckled grain.
export function makeRockTexture(size = 512) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * 4;
      const v = (y / size) * 4;
      const warp = fbm(u * 1.5, v * 1.5, 4);
      const strata = Math.sin((v + warp * 1.4) * 9.0) * 0.5 + 0.5;
      const grain = fbm(u * 6 + 3.1, v * 6 + 8.7, 4);
      const crack = Math.max(0, 1 - Math.abs(fbm(u * 3 + 11, v * 3 + 5, 3) - 0.5) * 14);
      let lum = 0.46 + strata * 0.12 + grain * 0.22 - crack * 0.34;
      lum = Math.max(0.08, Math.min(0.92, lum));
      const warm = 0.02 + strata * 0.04;
      const o = (y * size + x) * 4;
      d[o] = Math.round(Math.min(1, lum + warm) * 255);
      d[o + 1] = Math.round(Math.min(1, lum + warm * 0.4) * 255);
      d[o + 2] = Math.round(Math.min(1, lum - warm * 0.4) * 255);
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finish(canvas, { repeat: 1 });
}

// Snow: near-white with soft undulations and a faint blue shadow tint.
export function makeSnowTexture(size = 512) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * 4;
      const v = (y / size) * 4;
      const drift = fbm(u * 2 + 4.2, v * 2 + 1.8, 4);
      const grain = fbm(u * 9 + 1.3, v * 9 + 7.4, 3);
      const lum = 0.88 + drift * 0.09 + grain * 0.03;
      const o = (y * size + x) * 4;
      d[o] = Math.round(lum * 255);
      d[o + 1] = Math.round(Math.min(1, lum + 0.02) * 255);
      d[o + 2] = Math.round(Math.min(1, lum + 0.04) * 255);
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finish(canvas, { repeat: 1 });
}
