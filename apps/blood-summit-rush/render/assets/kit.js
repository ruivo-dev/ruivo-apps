// kit.js — runtime helpers for wiring the Blender-authored model pack into
// render/world.js. Caches one decoded geometry part-set per model and one
// material per (theme/slot/variant) key, and builds named per-slot
// InstancedMeshes that share those geometries/materials.
import * as THREE from "../../vendor/three.module.js";
import { createModelGeometry, createModelMaterial } from "./models/index.js";

export function createBlenderKit() {
  const geoCache = new Map();
  const matCache = new Map();
  const rawGeos = [];

  // Decoded part list for a model, cached. rotateX bakes a fixed X rotation
  // into every slot geometry (used to face fan shroud/hub fronts toward +Z).
  function getParts(model, { rotateX = 0 } = {}) {
    let entry = geoCache.get(model);
    if (!entry) {
      const g = createModelGeometry(model);
      if (rotateX) for (const p of g.parts) p.geometry.rotateX(rotateX);
      entry = { parts: g.parts, tris: g.tris, bounds: g.bounds };
      geoCache.set(model, entry);
      rawGeos.push(g);
    }
    return entry.parts;
  }

  // Cached MeshStandardMaterial for a slot. `color` replaces the palette base
  // colour (for theme accents the multiplicative `tint` cannot reach);
  // every other override is forwarded to createModelMaterial.
  function getMat(key, slot, overrides = {}) {
    let mat = matCache.get(key);
    if (!mat) {
      const { color, ...rest } = overrides;
      mat = createModelMaterial(slot, rest);
      if (color !== undefined) mat.color.setHex(color);
      mat.name = `blender:${slot}:${key}`;
      matCache.set(key, mat);
    }
    return mat;
  }

  // Build one InstancedMesh per material slot of a model.
  //   material(slot) -> THREE.Material
  //   nameOf(slot, index, total) -> mesh name (default: base / base:slot)
  function slotInstances({
    model,
    base = model,
    count,
    material,
    nameOf = null,
    dynamic = true,
    frustumCulled = true,
    rotateX = 0,
    slots = null,
  }) {
    const parts = getParts(model, { rotateX }).filter((p) => !slots || slots.includes(p.material));
    const out = [];
    parts.forEach((p, i) => {
      const mat = material(p.material);
      const im = new THREE.InstancedMesh(p.geometry, mat, count);
      im.name = nameOf ? nameOf(p.material, i, parts.length) : i === 0 ? base : `${base}:${p.material}`;
      im.userData = {
        asset: "blender",
        modelName: model,
        slot: p.material,
        tris: p.tris,
      };
      if (dynamic) im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.frustumCulled = frustumCulled;
      out.push(im);
    });
    return out;
  }

  function dispose() {
    for (const g of rawGeos) for (const p of g.parts) p.geometry.dispose();
    for (const m of matCache.values()) m.dispose();
    rawGeos.length = 0;
    geoCache.clear();
    matCache.clear();
  }

  return { getParts, getMat, slotInstances, dispose };
}
