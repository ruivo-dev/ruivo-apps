// codec.js — runtime decoder for the Blood Summit Rush Blender asset pack.
//
// Each primitive in the generated model modules stores a compact base64 "BSM1"
// chunk (little-endian):
//
//   offset  size  field
//   0       4     magic "BSM1"
//   4       1     flags   bit0 = colors present, bit1 = 32-bit indices
//   5       3     reserved
//   8       4     uint32  vertexCount
//   12      4     uint32  indexCount
//   16      12    float32 min[3]  (quantization bounds, glTF/Three metres)
//   28      12    float32 max[3]
//   40      6*vc  uint16  positions (x,y,z per vertex, quantized to [min,max])
//   ..      3*vc  int8    normals   (x,y,z per vertex, /127 then normalized)
//   ..      3*vc  uint8   colours   (r,g,b linear multipliers, only if flag bit0)
//   ..      2*ic  uint16  triangle indices (or 4*ic uint32 if flag bit1)
//
// Decoding expands the quantized data into plain Float32Array / Uint16Array so
// Three.js can upload it directly.  No DOM, no fetch, no external dependency.

const MAGIC = 0x314d5342; // "BSM1" read as little-endian uint32

export function decodeBase64(b64) {
  if (typeof globalThis.atob === "function") {
    const s = globalThis.atob(b64);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  if (typeof globalThis.Buffer !== "undefined") {
    return new Uint8Array(globalThis.Buffer.from(b64, "base64"));
  }
  throw new Error("codec: no base64 decoder available (expected atob or Buffer)");
}

export function decodeChunk(b64, name = "?") {
  const bytes = decodeBase64(b64);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.byteLength < 40 || dv.getUint32(0, true) !== MAGIC) {
    throw new Error(`codec: bad chunk magic for "${name}"`);
  }
  const flags = dv.getUint8(4);
  const vertexCount = dv.getUint32(8, true);
  const indexCount = dv.getUint32(12, true);
  const min = [dv.getFloat32(16, true), dv.getFloat32(20, true), dv.getFloat32(24, true)];
  const max = [dv.getFloat32(28, true), dv.getFloat32(32, true), dv.getFloat32(36, true)];
  const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  const hasColors = (flags & 1) !== 0;
  const wide = (flags & 2) !== 0;

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const colors = hasColors ? new Float32Array(vertexCount * 3) : null;
  const indices = wide ? new Uint32Array(indexCount) : new Uint16Array(indexCount);

  let o = 40;
  const inv = 1 / 65535;
  for (let i = 0; i < vertexCount; i++) {
    const q = i * 3;
    positions[q] = min[0] + dv.getUint16(o, true) * inv * size[0];
    positions[q + 1] = min[1] + dv.getUint16(o + 2, true) * inv * size[1];
    positions[q + 2] = min[2] + dv.getUint16(o + 4, true) * inv * size[2];
    o += 6;
  }
  const invN = 1 / 127;
  for (let i = 0; i < vertexCount; i++) {
    const q = i * 3;
    const x = dv.getInt8(o) * invN;
    const y = dv.getInt8(o + 1) * invN;
    const z = dv.getInt8(o + 2) * invN;
    const l = Math.hypot(x, y, z) || 1;
    normals[q] = x / l;
    normals[q + 1] = y / l;
    normals[q + 2] = z / l;
    o += 3;
  }
  if (hasColors) {
    const invC = 1 / 255;
    for (let i = 0; i < vertexCount * 3; i++) colors[i] = dv.getUint8(o + i) * invC;
    o += vertexCount * 3;
  }
  if (wide) {
    for (let i = 0; i < indexCount; i++) {
      indices[i] = dv.getUint32(o, true);
      o += 4;
    }
  } else {
    for (let i = 0; i < indexCount; i++) {
      indices[i] = dv.getUint16(o, true);
      o += 2;
    }
  }
  return {
    positions,
    normals,
    colors,
    indices,
    bounds: { min, max },
    vertexCount,
    indexCount,
    triCount: (indexCount / 3) | 0,
    bytes: dv.byteLength,
  };
}

export const CHUNK_VERSION = "BSM1";
