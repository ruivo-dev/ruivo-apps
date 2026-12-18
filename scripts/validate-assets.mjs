#!/usr/bin/env node
/**
 * scripts/validate-assets.mjs — validate every import in assets/library/MANIFEST.md.
 *
 * Usage: node scripts/validate-assets.mjs [manifest-path]
 *
 * Checks, failing loudly (exit 1 with every violation listed):
 *  - manifest schema + CC0 license metadata + per-asset LICENSE note
 *  - originals present, byte/hash match, total zipped size under budget
 *  - every LOD level declared and present, sibling .bin matches buffer
 *  - glTF 2.0 structure: buffer ranges, accessor bounds, POSITION min/max,
 *    NORMAL present, indices in range, material references
 *  - triangle counts within per-LOD budget, strictly decreasing LOD0 > LOD1 > LOD2
 *  - textures declared, present, <= 1024px, at most one per asset
 *  - every file in each asset directory declared; totals under budgets
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const LIB = path.join(ROOT, "assets", "library");
const ORIG = path.join(ROOT, "assets", "originals");
const manifestPath = path.resolve(
  process.argv[2] || path.join(LIB, "MANIFEST.md"),
);

const errors = [];
const fail = (msg) => errors.push(msg);

function readManifest(file) {
  const text = fs.readFileSync(file, "utf8");
  const m = text.match(/```json\s*\n([\s\S]*?)\n```/);
  if (!m) throw new Error(`no fenced json manifest block in ${file}`);
  return JSON.parse(m[1]);
}

function parseGltf(file) {
  const raw = fs.readFileSync(file);
  if (raw.readUInt32LE(0) === 0x46546c67) {
    const jsonLen = raw.readUInt32LE(12);
    const doc = JSON.parse(raw.subarray(20, 20 + jsonLen).toString("utf8"));
    let off = 20 + jsonLen;
    const binLen = raw.readUInt32LE(off);
    const bin = raw.subarray(off + 8, off + 8 + binLen);
    return { doc, bin };
  }
  const doc = JSON.parse(raw.toString("utf8"));
  const buffers = (doc.buffers || []).map((b) => {
    if (!b.uri) return Buffer.alloc(0);
    if (b.uri.startsWith("data:")) {
      const b64 = b.uri.slice(b.uri.indexOf(",") + 1);
      return Buffer.from(b64, "base64");
    }
    const uriPath = path.resolve(path.dirname(file), decodeURIComponent(b.uri));
    if (!fs.existsSync(uriPath)) {
      fail(`${path.relative(ROOT, file)}: missing buffer uri ${b.uri}`);
      return Buffer.alloc(0);
    }
    return fs.readFileSync(uriPath);
  });
  return { doc, bin: buffers[0], buffers };
}

const COMP = {
  5120: { size: 1, get: (b, o) => b.readInt8(o) },
  5121: { size: 1, get: (b, o) => b.readUInt8(o) },
  5122: { size: 2, get: (b, o) => b.readInt16LE(o) },
  5123: { size: 2, get: (b, o) => b.readUInt16LE(o) },
  5125: { size: 4, get: (b, o) => b.readUInt32LE(o) },
  5126: { size: 4, get: (b, o) => b.readFloatLE(o) },
};
const NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

function readAccessorValues(doc, bin, ai, limit = Infinity) {
  const acc = doc.accessors[ai];
  const bv = doc.bufferViews[acc.bufferView];
  const comp = COMP[acc.componentType];
  const n = NCOMP[acc.type];
  if (!comp || !n) {
    fail(`accessor ${ai}: unsupported componentType/type`);
    return [];
  }
  const stride = bv.byteStride || comp.size * n;
  const start = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const count = Math.min(acc.count, limit);
  const out = [];
  for (let i = 0; i < count; i++) {
    const vals = [];
    for (let c = 0; c < n; c++) vals.push(comp.get(bin, start + i * stride + c * comp.size));
    out.push(n === 1 ? vals[0] : vals);
  }
  return out;
}

function imageDimensions(file) {
  const b = fs.readFileSync(file);
  if (b.length >= 24 && b.readUInt32BE(0) === 0x89504e47) {
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const marker = b[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
      }
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}

function validateGltf(assetDir, assetId, lodName, lodFile, declaredTris, budgetTris, maxTexDim) {
  const rel = `${assetId}/${lodFile}`;
  const file = path.join(assetDir, lodFile);
  if (!fs.existsSync(file)) { fail(`${rel}: missing file`); return 0; }
  let parsed;
  try {
    parsed = parseGltf(file);
  } catch (e) {
    fail(`${rel}: parse error: ${e.message}`);
    return 0;
  }
  const { doc, bin, buffers } = parsed;
  if (!doc.asset || doc.asset.version !== "2.0") fail(`${rel}: asset.version is not 2.0`);
  const buf = buffers ? buffers[0] : bin;
  if (!doc.buffers || !doc.buffers.length) fail(`${rel}: no buffers`);
  for (const b of doc.buffers || []) {
    if (b.byteLength !== buf.length) {
      fail(`${rel}: buffer byteLength ${b.byteLength} != actual ${buf.length}`);
    }
  }
  for (let i = 0; i < (doc.bufferViews || []).length; i++) {
    const bv = doc.bufferViews[i];
    const end = (bv.byteOffset || 0) + bv.byteLength;
    if (bv.byteLength <= 0 || end > buf.length) fail(`${rel}: bufferView ${i} out of range`);
  }
  for (let i = 0; i < (doc.accessors || []).length; i++) {
    const acc = doc.accessors[i];
    if (acc.bufferView === undefined || !doc.bufferViews[acc.bufferView]) {
      fail(`${rel}: accessor ${i} missing bufferView`); continue;
    }
    const bv = doc.bufferViews[acc.bufferView];
    const comp = COMP[acc.componentType];
    const n = NCOMP[acc.type];
    if (!comp || !n) { fail(`${rel}: accessor ${i} unsupported type`); continue; }
    const stride = bv.byteStride || comp.size * n;
    const end = (bv.byteOffset || 0) + (acc.byteOffset || 0) + stride * Math.max(0, acc.count - 1) + comp.size * n;
    if (end > (bv.byteOffset || 0) + bv.byteLength || end > buf.length) {
      fail(`${rel}: accessor ${i} reads past bufferView/buffer`);
    }
    if (acc.count <= 0) fail(`${rel}: accessor ${i} empty`);
  }
  const meshes = doc.meshes || [];
  if (!meshes.length) fail(`${rel}: no meshes`);
  let tris = 0;
  let mats = new Set();
  let imagesUsed = new Set();
  for (let mi = 0; mi < meshes.length; mi++) {
    for (let pi = 0; pi < meshes[mi].primitives.length; pi++) {
      const pr = meshes[mi].primitives[pi];
      const where = `${rel} mesh ${mi} prim ${pi}`;
      const posIdx = pr.attributes && pr.attributes.POSITION;
      if (posIdx === undefined) { fail(`${where}: missing POSITION`); continue; }
      if (pr.attributes.NORMAL === undefined) fail(`${where}: missing NORMAL`);
      const posAcc = doc.accessors[posIdx];
      if (!posAcc.min || !posAcc.max || posAcc.min.length !== 3 || posAcc.max.length !== 3) {
        fail(`${where}: POSITION accessor missing min/max`);
      } else {
        const positions = readAccessorValues(doc, buf, posIdx);
        for (let a = 0; a < 3; a++) {
          const mn = Math.min(...positions.map((p) => p[a]));
          const mx = Math.max(...positions.map((p) => p[a]));
          if (Math.abs(mn - posAcc.min[a]) > 1e-4 || Math.abs(mx - posAcc.max[a]) > 1e-4) {
            fail(`${where}: POSITION bounds disagree with accessor min/max`);
          }
        }
      }
      if (pr.indices === undefined) {
        fail(`${where}: missing indices`);
        tris += Math.floor(posAcc.count / 3);
      } else {
        const indAcc = doc.accessors[pr.indices];
        if (indAcc.componentType !== 5121 && indAcc.componentType !== 5123 && indAcc.componentType !== 5125) {
          fail(`${where}: index accessor not unsigned integer`);
        }
        if (indAcc.count % 3 !== 0) fail(`${where}: index count ${indAcc.count} not triangle-aligned`);
        const idx = readAccessorValues(doc, buf, pr.indices);
        let maxI = -1;
        for (const v of idx) if (v > maxI) maxI = v;
        if (maxI >= posAcc.count) fail(`${where}: index ${maxI} out of POSITION range ${posAcc.count}`);
        tris += indAcc.count / 3;
      }
      if (pr.material !== undefined) {
        if (!doc.materials || pr.material >= doc.materials.length) fail(`${where}: bad material ref ${pr.material}`);
        else {
          mats.add(pr.material);
          const m = doc.materials[pr.material];
          const tex = m.pbrMetallicRoughness && m.pbrMetallicRoughness.baseColorTexture;
          if (tex) {
            if (!doc.textures || tex.index >= doc.textures.length) fail(`${where}: bad texture ref`);
            else {
              const img = doc.textures[tex.index].source;
              if (!doc.images || img >= doc.images.length) fail(`${where}: bad image ref`);
              else imagesUsed.add(doc.images[img].uri);
            }
          }
        }
      }
    }
  }
  if (declaredTris !== undefined && tris !== declaredTris) {
    fail(`${rel}: actual triangles ${tris} != manifest ${declaredTris}`);
  }
  if (budgetTris !== undefined && tris > budgetTris) {
    fail(`${rel}: ${tris} triangles exceeds budget ${budgetTris}`);
  }
  for (const uri of imagesUsed) {
    const imgFile = path.resolve(assetDir, decodeURIComponent(uri));
    if (!fs.existsSync(imgFile)) { fail(`${rel}: missing texture ${uri}`); continue; }
    const dims = imageDimensions(imgFile);
    if (!dims) fail(`${rel}: cannot read texture dimensions for ${uri}`);
    else if (dims.width > maxTexDim || dims.height > maxTexDim) {
      fail(`${rel}: texture ${uri} ${dims.width}x${dims.height} exceeds ${maxTexDim}`);
    }
  }
  return { tris, materials: mats.size, images: imagesUsed.size };
}

try {
  const manifest = readManifest(manifestPath);
  const budgets = manifest.budgets || {};
  const maxOriginals = budgets.maxOriginalsBytes ?? 15 * 1024 * 1024;
  const maxLibrary = budgets.maxLibraryBytes ?? 3 * 1024 * 1024;
  const maxTexDim = budgets.maxTextureDimension ?? 1024;
  const minLod = budgets.minLODCount ?? 3;

  const assets = manifest.assets || [];
  if (!assets.length) fail("manifest has no assets");

  // Originals: presence, size, hash prefix, total budget.
  const archiveSet = new Set();
  let originalsBytes = 0;
  for (const a of manifest.originalArchives || []) {
    archiveSet.add(a.file);
    const p = path.join(ORIG, a.file);
    if (!fs.existsSync(p)) { fail(`original archive missing: ${a.file}`); continue; }
    const raw = fs.readFileSync(p);
    originalsBytes += raw.length;
    if (a.bytes !== raw.length) fail(`${a.file}: size ${raw.length} != manifest ${a.bytes}`);
    const sha = crypto.createHash("sha256").update(raw).digest("hex");
    if (a.sha256 && !sha.startsWith(a.sha256)) fail(`${a.file}: sha256 ${sha.slice(0, 16)} != ${a.sha256}`);
    if (a.license !== "CC0-1.0") fail(`${a.file}: license is ${a.license}, expected CC0-1.0`);
  }
  if (originalsBytes > maxOriginals) fail(`originals total ${originalsBytes} exceeds budget ${maxOriginals}`);

  // Asset dirs present must match manifest ids exactly.
  const actualDirs = fs.readdirSync(LIB, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  const listedIds = assets.map((a) => a.id).sort();
  if (new Set(listedIds).size !== listedIds.length) fail("duplicate asset ids in manifest");
  for (const d of actualDirs) if (!listedIds.includes(d)) fail(`unlisted directory assets/library/${d}`);
  for (const id of listedIds) if (!actualDirs.includes(id)) fail(`manifest asset dir missing: assets/library/${id}`);

  let libraryBytes = 0;
  let totalTris = { LOD0: 0, LOD1: 0, LOD2: 0 };
  const summary = [];

  for (const a of assets) {
    const dir = path.join(LIB, a.id);
    for (const key of ["sourceUrl", "author", "licenseUrl", "licenseProofUrl", "licenseProofFetched", "originalZip", "originalEntry"]) {
      if (!a[key]) fail(`${a.id}: missing ${key}`);
    }
    if (a.license !== "CC0-1.0") fail(`${a.id}: license ${a.license} is not CC0-1.0 — refusing to ship`);
    if (!/creativecommons\.org\/(publicdomain\/zero|licenses\/by\/4)/.test(a.licenseUrl || "")) {
      fail(`${a.id}: licenseUrl does not point at a CC0/public-domain deed`);
    }
    if (!archiveSet.has(a.originalZip)) fail(`${a.id}: originalZip ${a.originalZip} not in originalArchives`);
    const notePath = path.join(dir, a.licenseNote || "LICENSE.md");
    if (!fs.existsSync(notePath)) fail(`${a.id}: missing license note ${a.licenseNote || "LICENSE.md"}`);
    else {
      const note = fs.readFileSync(notePath, "utf8");
      if (!/CC0/i.test(note)) fail(`${a.id}: license note does not mention CC0`);
      if (a.sourceUrl && !note.includes(a.sourceUrl)) fail(`${a.id}: license note missing source URL`);
    }

    if (!fs.existsSync(dir)) continue;
    const actualFiles = [];
    (function walk(d, base = "") {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const rel = base ? `${base}/${e.name}` : e.name;
        if (e.isDirectory()) walk(path.join(d, e.name), rel);
        else actualFiles.push(rel);
      }
    })(dir);
    const declaredFiles = Object.keys(a.files || {});
    if (!declaredFiles.length) fail(`${a.id}: no files declared`);
    for (const f of actualFiles) {
      if (!declaredFiles.includes(f)) fail(`${a.id}: file ${f} exists but is not declared in manifest`);
    }
    for (const f of declaredFiles) {
      const full = path.join(dir, f);
      if (!fs.existsSync(full)) { fail(`${a.id}: declared file missing: ${f}`); continue; }
      const size = fs.statSync(full).size;
      libraryBytes += size;
      if (a.files[f] !== size) fail(`${a.id}/${f}: size ${size} != manifest ${a.files[f]}`);
    }

    const lods = a.lods || [];
    if (lods.length < minLod) fail(`${a.id}: has ${lods.length} LODs, need >= ${minLod}`);
    const trisByLod = [];
    const budget = a.lodTrisBudget || {};
    for (const lodFile of lods) {
      const lodName = path.basename(lodFile, path.extname(lodFile)).replace(".gltf", "");
      const res = validateGltf(dir, a.id, lodName, lodFile, a.lodTris ? a.lodTris[lodName] : undefined, budget[lodName], maxTexDim);
      if (res) {
        trisByLod.push(res.tris);
        if (totalTris[lodName] !== undefined) totalTris[lodName] += res.tris;
      }
    }
    for (let i = 0; i + 1 < trisByLod.length; i++) {
      if (!(trisByLod[i] > trisByLod[i + 1])) {
        fail(`${a.id}: LOD${i} (${trisByLod[i]} tris) must exceed LOD${i + 1} (${trisByLod[i + 1]} tris)`);
      }
    }
    const textures = a.textures || [];
    if (textures.length > 1) fail(`${a.id}: ${textures.length} textures exceeds budget of 1`);
    for (const t of textures) {
      const tf = path.join(dir, t);
      if (!fs.existsSync(tf)) { fail(`${a.id}: texture missing ${t}`); continue; }
      const dims = imageDimensions(tf);
      if (!dims) fail(`${a.id}: cannot read texture dimensions ${t}`);
      else if (dims.width > maxTexDim || dims.height > maxTexDim) {
        fail(`${a.id}: texture ${t} ${dims.width}x${dims.height} exceeds ${maxTexDim}`);
      }
    }
    summary.push({ id: a.id, tris: trisByLod, bytes: actualFiles.reduce((s, f) => s + fs.statSync(path.join(dir, f)).size, 0) });
  }

  if (libraryBytes > maxLibrary) fail(`library total ${libraryBytes} exceeds budget ${maxLibrary}`);

  if (errors.length) {
    console.error(`validate-assets: FAILED (${errors.length} violation${errors.length === 1 ? "" : "s"})`);
    for (const e of errors) console.error("  ✗ " + e);
    process.exit(1);
  }
  console.log("validate-assets: PASS");
  for (const s of summary) {
    console.log(`  ✓ ${s.id}: LOD tris ${s.tris.join(" / ")} — ${s.bytes.toLocaleString()} bytes`);
  }
  console.log(`  assets: ${assets.length} · LOD tris total ${totalTris.LOD0}/${totalTris.LOD1}/${totalTris.LOD2}`);
  console.log(`  originals: ${originalsBytes.toLocaleString()} / ${maxOriginals.toLocaleString()} bytes (${(originalsBytes / 1048576).toFixed(2)} MB)`);
  console.log(`  library:   ${libraryBytes.toLocaleString()} / ${maxLibrary.toLocaleString()} bytes (${(libraryBytes / 1048576).toFixed(2)} MB)`);
} catch (e) {
  console.error("validate-assets: ERROR " + e.message);
  process.exit(1);
}
