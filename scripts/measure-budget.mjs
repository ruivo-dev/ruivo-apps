// Static render-budget probe for Lumen Drift (LD-033).
//   node scripts/measure-budget.mjs
//
// Builds the streaming modules headlessly (Node, no WebGL) for every quality
// tier and prints draw calls, triangles, live instances and point particles
// at spawn. Terrain triangles are derived from the tier's grid resolution.
// These are CPU-side scene counts: the final drawn numbers can be lower after
// frustum culling and must be confirmed in a browser with ?stats=1.
import * as THREE from "../apps/lumen-drift/three.module.min.js";
import { createWorld } from "../apps/lumen-drift/world.js";
import { createEcosystem } from "../apps/lumen-drift/ecosystem.js";
import { createFauna } from "../apps/lumen-drift/fauna.js";
import { createStructures } from "../apps/lumen-drift/structures.js";
import { createGameplay } from "../apps/lumen-drift/gameplay.js";
import { createWind } from "../apps/lumen-drift/wind.js";
import { createShips } from "../apps/lumen-drift/ships.js";
import { QUALITY_PRESETS } from "../apps/lumen-drift/performance.js";

const world = createWorld();
const colors = {
  accent: new THREE.Color(0xa6ecd4),
  secondary: new THREE.Color(0xf0b7a2),
  orb: new THREE.Color(0xfff0c0),
  deep: new THREE.Color(0x35595b),
  horizon: new THREE.Color(0xe9c9a0),
};

const TERRAIN_TILE = 450;

function trianglesOf(geo) {
  if (geo.index) return geo.index.count / 3;
  const pos = geo.attributes.position;
  return pos ? pos.count / 3 : 0;
}

function measure(group) {
  let drawCalls = 0;
  let triangles = 0;
  group.traverse((o) => {
    if (!o.isMesh && !o.isPoints && !o.isLine && !o.isLineSegments) return;
    if (!o.visible) return;
    drawCalls += 1;
    const copies = o.isMesh && o.isInstancedMesh ? o.count : 1;
    triangles += trianglesOf(o.geometry) * copies;
  });
  return { drawCalls, triangles: Math.round(triangles) };
}

const fixed = {};
{
  const structures = createStructures(THREE, { world, colors });
  const gameplay = createGameplay(THREE, {
    world,
    colors,
    getStructures: () => structures.structures,
    getStructuresApi: () => structures,
  });
  const wind = createWind(THREE, { world, colors });
  const ships = createShips(THREE, { world, colors, onPass: () => {} });
  fixed.structures = measure(structures.group);
  fixed.gameplay = measure(gameplay.group);
  fixed.wind = measure(wind.group);
  fixed.ships = measure(ships.group);
}

const rows = [];
for (const name of ["high", "mid", "low"]) {
  const q = QUALITY_PRESETS[name];
  const eco = createEcosystem(THREE, {
    world,
    quality: { radiusScale: q.ecoRadiusScale, capScale: q.ecoCapScale, fogScale: q.fogScale },
  });
  const fauna = createFauna(THREE, {
    world,
    quality: { radiusScale: q.faunaRadiusScale, capScale: q.faunaCapScale, fogScale: q.fogScale },
  });
  const es = eco.stats();
  const fs = fauna.stats();
  rows.push({
    tier: name,
    "eco calls": measure(eco.group).drawCalls,
    "eco tris": measure(eco.group).triangles,
    "eco inst": es.fanA + es.fanB + es.mushrooms + es.roots + es.vines + es.jellies + es.tufts + es.ferns + es.rocks + Object.values(es.flora).reduce((a, b) => a + b, 0),
    glows: es.glows,
    spores: es.spores,
    "fauna calls": measure(fauna.group).drawCalls,
    "fauna tris": measure(fauna.group).triangles,
    sparks: fs.sparks,
    "terrain segs": q.terrainSegments,
    "terrain tris": q.terrainSegments * q.terrainSegments * 2,
    "pixel cap": q.pixelRatioCap,
  });
}

console.log("Fixed modules at spawn (same on every tier):");
console.table(fixed);
console.log(`Terrain tile: ${TERRAIN_TILE} units; triangles = 2 * segments^2`);
console.log("Quality-scaled modules at spawn:");
console.table(rows);
