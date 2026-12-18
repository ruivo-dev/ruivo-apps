/**
 * experiments/flora/gltf-loader.js
 *
 * Minimal dependency-free glTF 2.0 loader for the cleaned assets in
 * assets/library/ (JSON .gltf + sibling .bin + optional diffuse image).
 * Only what the prototype needs: merge all primitives into one indexed
 * BufferGeometry with position/normal/uv/color, bake per-material colour
 * factors (with optional gouache reskin), and load the base colour texture.
 */

const COMP = {
  5120: { size: 1, read: (dv, o) => dv.getInt8(o) },
  5121: { size: 1, read: (dv, o) => dv.getUint8(o) },
  5122: { size: 2, read: (dv, o) => dv.getInt16(o, true) },
  5123: { size: 2, read: (dv, o) => dv.getUint16(o, true) },
  5125: { size: 4, read: (dv, o) => dv.getUint32(o, true) },
  5126: { size: 4, read: (dv, o) => dv.getFloat32(o, true) },
};
const NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

function readAccessor(doc, bufferViews, dv, ai) {
  const acc = doc.accessors[ai];
  const bv = doc.bufferViews[acc.bufferView];
  const comp = COMP[acc.componentType];
  const n = NCOMP[acc.type];
  const stride = bv.byteStride || comp.size * n;
  const start = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const out = new Array(acc.count);
  for (let i = 0; i < acc.count; i++) {
    if (n === 1) out[i] = comp.read(dv, start + i * stride);
    else {
      const v = [0, 0, 0, 0];
      for (let c = 0; c < n; c++) v[c] = comp.read(dv, start + i * stride + c * comp.size);
      out[i] = v;
    }
  }
  return out;
}

export async function loadTexture(THREE, url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`texture fetch failed ${res.status} ${url}`);
  const blob = await res.blob();
  let image;
  if (typeof createImageBitmap === "function") {
    image = await createImageBitmap(blob, { imageOrientation: "none", premultiplyAlpha: "none" });
  } else {
    image = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`image decode failed ${url}`));
      img.src = URL.createObjectURL(blob);
    });
  }
  const tex = new THREE.Texture(image);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export async function loadGltf(THREE, url, opts = {}) {
  const baseUrl = new URL(url, window.location.href);
  const res = await fetch(baseUrl);
  if (!res.ok) throw new Error(`gltf fetch failed ${res.status} ${url}`);
  const doc = await res.json();
  const reskin = opts.reskin || {};
  if (doc.asset.version !== "2.0") throw new Error(`unsupported gltf version ${doc.asset.version}`);

  const buffers = await Promise.all(
    (doc.buffers || []).map(async (b) => {
      const bUrl = new URL(b.uri, baseUrl);
      const r = await fetch(bUrl);
      if (!r.ok) throw new Error(`buffer fetch failed ${r.status} ${bUrl}`);
      return new Uint8Array(await r.arrayBuffer());
    }),
  );
  const dv = new DataView(buffers[0].buffer, buffers[0].byteOffset, buffers[0].byteLength);

  // Material colour resolution: reskin (hex string/number) wins, else glTF
  // linear baseColorFactor, else white. Textured materials stay white so the
  // map supplies the albedo.
  function materialColor(mi) {
    const mat = (doc.materials || [])[mi];
    if (!mat) return [1, 1, 1];
    const pbr = mat.pbrMetallicRoughness || {};
    const hasTex = !!(pbr.baseColorTexture && pbr.baseColorTexture.index !== undefined);
    const key = mat.name || String(mi);
    if (reskin[key] !== undefined) {
      const c = new THREE.Color(reskin[key]);
      return [c.r, c.g, c.b];
    }
    if (hasTex) return [1, 1, 1];
    const f = pbr.baseColorFactor || [1, 1, 1, 1];
    return [f[0], f[1], f[2]];
  }

  const pos = [];
  const nor = [];
  const uv = [];
  const col = [];
  const idx = [];
  let vertexOffset = 0;
  let tris = 0;
  let textureUrl = null;
  let alphaMode = "OPAQUE";
  let doubleSided = true;
  const materialIndices = new Set();

  for (const mesh of doc.meshes || []) {
    for (const pr of mesh.primitives || []) {
      const posAcc = readAccessor(doc, doc.bufferViews, dv, pr.attributes.POSITION);
      const norAcc = pr.attributes.NORMAL !== undefined
        ? readAccessor(doc, doc.bufferViews, dv, pr.attributes.NORMAL)
        : null;
      const uvAcc = pr.attributes.TEXCOORD_0 !== undefined
        ? readAccessor(doc, doc.bufferViews, dv, pr.attributes.TEXCOORD_0)
        : null;
      const idxAcc = pr.indices !== undefined
        ? readAccessor(doc, doc.bufferViews, dv, pr.indices)
        : null;
      const mi = pr.material !== undefined ? pr.material : 0;
      materialIndices.add(mi);
      const mat = doc.materials && doc.materials[mi];
      if (mat) {
        if (mat.alphaMode) alphaMode = mat.alphaMode;
        if (mat.doubleSided !== undefined) doubleSided = !!mat.doubleSided;
        const pbr = mat.pbrMetallicRoughness || {};
        if (pbr.baseColorTexture && pbr.baseColorTexture.index !== undefined && !textureUrl) {
          const tex = doc.textures[pbr.baseColorTexture.index];
          const img = doc.images && doc.images[tex.source];
          if (img && img.uri) textureUrl = new URL(img.uri, baseUrl).href;
        }
      }
      const c = materialColor(mi);
      const count = posAcc.length;
      for (let i = 0; i < count; i++) {
        pos.push(posAcc[i][0], posAcc[i][1], posAcc[i][2]);
        if (norAcc) nor.push(norAcc[i][0], norAcc[i][1], norAcc[i][2]);
        else nor.push(0, 1, 0);
        if (uvAcc) uv.push(uvAcc[i][0], uvAcc[i][1]);
        else uv.push(0, 0);
        col.push(c[0], c[1], c[2]);
      }
      if (idxAcc) {
        for (let i = 0; i < idxAcc.length; i += 3) {
          idx.push(idxAcc[i] + vertexOffset, idxAcc[i + 1] + vertexOffset, idxAcc[i + 2] + vertexOffset);
        }
        tris += idxAcc.length / 3;
      } else {
        for (let i = 0; i < count; i += 3) {
          idx.push(vertexOffset + i, vertexOffset + i + 1, vertexOffset + i + 2);
        }
        tris += count / 3;
      }
      vertexOffset += count;
    }
  }

  const geometry = new THREE.BufferGeometry();
  const posArr = new Float32Array(pos);
  geometry.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(nor), 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(uv), 2));
  geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(col), 3));
  geometry.setIndex(idx);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  let texture = null;
  if (textureUrl) texture = await loadTexture(THREE, textureUrl);

  const bb = geometry.boundingBox;
  return {
    geometry,
    texture,
    textureUrl,
    alphaMode,
    doubleSided,
    tris,
    materials: [...materialIndices],
    bounds: {
      min: [bb.min.x, bb.min.y, bb.min.z],
      max: [bb.max.x, bb.max.y, bb.max.z],
    },
  };
}
