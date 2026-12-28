# Biome hero set pieces (Blender-authored runtime pack)

Second Blender-authored pack for **Blood Summit Rush**: ten map-defining hero
obstacles / landmark set pieces so each mountain has its own recognizable
silhouette and obstacle identity instead of a palette swap.

* Built by `tools/blender/biome_assets.py` (headless Blender 5.3.1) and
  converted by `tools/blender/biome_convert.py`.
* **Reuses without modifying** `../codec.js` (BSM1 decoder) and `../materials.js`
  (base slots are imported and merged in `./materials.js`).
* Base hero pack (`../index.js`, `../models/*`, `../src/*`), `world.js`,
  `sky.js`, `maps.js`, `main.blood`, `game.wasm`, tests and the `/summit-rush/`
  app are untouched.
* No fetch, no GLTFLoader, no DOM, no new vendor dependency. Plain ES modules,
  `atob` or `Buffer` base64 decode, works in browser and Node.

```js
import {
  listBiomeModels, biomeModelInfo, biomePackInfo, biomeMaterialNames,
  biomeMaterialSpec, getBiomeModelData, createBiomeMaterial,
  createBiomeGeometry, createBiomeObject, disposeBiomeObject, disposeBiomeGeometry,
} from "./assets/models/biome/index.js";
```

## API

* `listBiomeModels()` — names in delivery order (10 models).
* `biomeModelInfo(name)` — no-decode manifest: `{ name, tris, verts, bytes,
  bounds:{min,max}, size, pivot, axes, scale, parts:[{material, tris, verts,
  bytes, materialSpec}] }`.
* `biomePackInfo()` — totalled tris/verts/base64 bytes.
* `createBiomeGeometry(name)` — one `THREE.BufferGeometry` per material slot
  (`position`, `normal`, `color`, index; bounding box/sphere computed).
* `createBiomeObject(name, { materials?, tint?, castShadow?, receiveShadow?,
  vertexColors? })` — `THREE.Group` with one `Mesh` per slot. Pass a shared
  `materials` map (`{ slot: THREE.Material }`) to reuse materials across
  objects; `disposeBiomeObject(group)` disposes geometry + generated materials.
* `createBiomeMaterial(slot, overrides?)` — `MeshStandardMaterial` for any base
  or biome slot. `overrides = { tint, emissive, emissiveIntensity, roughness,
  metalness, envMapIntensity, vertexColors }`. `tint` multiplies base colour.
* `getBiomeModelData(name)` / `disposeBiomeGeometry(geo)` — cached typed arrays
  or dispose of a geometry result.

## Pack summary (measured by `tools/blender/verify_biome.mjs`)

**10 models — 13,952 tris, 16,951 verts, 377.0 KB base64 payload** (model JS
modules 387.1 KB on disk). All parts are closed watertight solids with positive
signed volume, 0 degenerate triangles, unit normals and linear vertex colours.
Coordinates: glTF/Three.js (+Y up, −Z forward, metres).

| Model | Tris | Verts | b64 | Bounds min → max (m) | Slots (tris) |
| --- | ---: | ---: | ---: | --- | --- |
| `peak_lodge_gate` | 1556 | 2243 | 47.6 KB | (−35.65, −0.90, −8.40) → (35.65, 30.80, 8.40) | stone 336, timber 488, snowRoof 124, lantern 204, dark 164, warning 56, canvas 88, ice 96 |
| `needle_spire` | 884 | 1063 | 23.8 KB | (−5.71, −0.90, −4.98) → (7.30, 45.40, 5.98) | stone 406, snowRoof 96, ice 72, metal 216, warning 34, dark 60 |
| `giant_ribcage` | 1864 | 2267 | 50.1 KB | (−46.25, −1.45, −14.02) → (46.14, 58.27, 13.73) | bone 1294, snowRoof 360, ice 210 |
| `red_obelisk` | 1174 | 1134 | 27.1 KB | (−11.65, −0.40, −11.55) → (11.51, 50.40, 11.67) | redRock 560, lantern 518, warning 96 |
| `storm_belltower` | 1394 | 1761 | 38.8 KB | (−7.85, −1.00, −7.34) → (7.84, 39.32, 7.98) | stone 136, steel 422, metal 108, dark 216, lantern 188, iceBlue 96, snowRoof 168, warning 60 |
| `glass_crown_spire` | 1544 | 1805 | 40.5 KB | (−39.90, −0.50, −8.11) → (39.90, 67.50, 8.47) | metal 308, crystal 562, neonPink 424, cyan 250 |
| `blue_bore_arch` | 1548 | 1327 | 33.1 KB | (−47.50, −1.11, −10.51) → (47.50, 55.83, 9.82) | iceBlue 358, ice 596, snowRoof 206, stone 216, cyan 172 |
| `icebreaker_wreck` | 1776 | 1905 | 44.1 KB | (−13.41, −3.90, −20.63) → (12.15, 23.45, 19.00) | enamel 356, timber 92, warning 168, dark 328, lantern 144, metal 156, iceBlue 264, snowRoof 196, stone 72 |
| `avalanche_gate` | 884 | 1556 | 31.5 KB | (−16.50, −0.40, −5.69) → (16.50, 14.15, 2.35) | stone 112, timber 236, steel 178, canvas 180, dark 144, warning 34 |
| `quarry_derrick` | 1328 | 1890 | 40.2 KB | (−9.48, −0.65, −19.28) → (9.23, 41.70, 7.60) | redRock 240, steel 640, timber 136, dark 220, warning 80, lantern 12 |

## Material slots (`./materials.js`)

`../materials.js` stays the single source for the 14 base slots (`metal`,
`dark`, `warning`, `emissive`, `lamp`, `tail`, `cyan`, `glass`, `canvas`,
`enamel`, `rubber`, `wood`, `ice`, `stone`); `./materials.js` imports that
table and adds 9 biome slots:

| Slot | Base hex | Metal / Rough | Emissive (intensity) | Used for |
| --- | --- | --- | --- | --- |
| `bone` | `#cfc7ae` | 0.0 / 0.82 | – | giant ribcage ribs, spine, knuckles |
| `snowRoof` | `#eef5ff` | 0.0 / 0.78 | – | snow-laden roofs, ledges, snow caps |
| `timber` | `#8a5a34` | 0.0 / 0.86 | – | lodge frames, belfry deck, avalanche gate, derrick |
| `redRock` | `#b4532f` | 0.0 / 0.90 | – | Redhorn obelisk, derrick footings/ore |
| `iceBlue` | `#3f9fe0` | 0.05 / 0.22 | – | glacier bore ring/seracs, ship floe, weeping ice |
| `neonPink` | `#ff4fc8` | 0.0 / 0.28 | `#ff2bb6` @ 2.2 | Glassfall arch ribs, spire edge lines, windows |
| `crystal` | `#c6b3fb` | 0.12 / 0.18 | `#5f3fd6` @ 0.18 | Glassfall faceted spires + crown spikes |
| `steel` | `#7c8896` | 0.72 / 0.40 | – | storm tower ironwork, derrick lattice, gate truss |
| `lantern` | `#ffd58a` | 0.0 / 0.32 | `#ffb347` @ 1.2 | warm windows, hanging lanterns, rune inlays, crown crystal |

Vertex colours are linear multipliers on the slot base colour (weathering,
strata, moss, snow dusting, glyph glow), so `createBiomeMaterial` enables
`vertexColors: true` by default.

## Pivots, orientation and suggested placements

All models use `+Y` up, `-Z` forward, metres. Gates/arches span along **X** so
with yaw `0` they frame a course running along `-Z`; align the span across the
corridor at `x = centerX(z)` and set `y = heightAt(cx, z) - embed`:

| Model | Map / use | Pivot & fit | Suggested placement |
| --- | --- | --- | --- |
| `peak_lodge_gate` | The Peak (Mirror Tarn) | Origin ground centre; 71.3 m span (outer roofs), 30.8 m tall, legs embed 0.9 m. | Hero gateway across the corridor at the first ridge saddle / mirror-tarn approach. Scale 0.9–1.1; yaw = corridor tangent (`atan2(centerX(z-20)-centerX(z+20), 40)`). Clear opening 45 m wide × 15 m under the truss. |
| `needle_spire` | Needle Ridge | Base centre; 45.4 m tall, ~13 m base spread, embeds 0.9 m. Beacon tip at y = 45.4. | Signature needle replacing/dominating the ridge horizon; 1 hero at a bend or 2–3 at scales 0.7–1.05 with random yaw for a shard field (keep ≥ 15 m from the ring corridor centre). |
| `giant_ribcage` | Hollow Giant (bowl / giant) | Ground centre; 92.4 m span, 58.3 m tall, 27.8 m deep; feet embed 1.45 m. Rib vault clears ~44 m half-width, ~46 m under the spine. | Tunnel arch spanning the bowl/corridor at the giant's mid-course; 1–2 along Z (30–60 m apart) with slight yaw ±6° for a ribcage tunnel. |
| `red_obelisk` | Redhorn | Base centre; 50.4 m tall, 23.2 m base; faces aligned to ±X/±Z. | Hero monolith on a mesa shoulder / inside a wide corridor bend at the red-pillar section; place 1 at scale 1.0 facing ±Z so glyph bands and crown read down-course; smaller 0.6 copies can flank mesas. |
| `storm_belltower` | Gale Pass (Weeping Wall) | Base centre; 39.3 m to vane beacon, 15.7 m base; arrows point −Z at yaw 0. | Landmark at the Weeping Wall wind gap / storm ridge; scale 1.0–1.15, yaw toward corridor so the vane arrow and lit clock face (−Z) read head-on. |
| `glass_crown_spire` | Glassfall (Glass Crown) | Ground centre; 79.8 m span, 67.5 m tall, 16.6 m deep; twin plinths embed 0.5 m. | Signature Glassfall skyline gateway over the city corridor; one hero at the crown plaza then optionally repeat at 0.7 scale as distant portal frames (fog hides fine detail). |
| `blue_bore_arch` | Glacier Bores (Blue Bore) | Ground centre; 95.0 m span, 55.8 m tall, 20.3 m deep; feet embed 1.1 m; bore opening ~66.5 m wide × 36.4 m high. | Tunnel portal / blue-ice bore ring: place on a straight ice reach with ring corridor centred; 1–2 per map, ideally with snow/ice cliffs close behind the outer rim. Sink 1–1.5 m into glacier floor. |
| `icebreaker_wreck` | Glacier Bores (signature landmark) | Waterline/ice pivot at y = 0 (floe crosses y = 0); 39.6 m long incl. floe (ship ~35.6 m), 25.6 m across floe, 23.5 m mast; bow −Z pitched down, stern +Z lifted 7°, propeller/rudder at stern clear the ice. | Frozen landmark beside the course in a glacier basin: place on ice/water plane at terrain/water height, yaw 20–50° off the corridor so the bow-in-ice 3/4 and stern propeller both read; scale 1.0–1.3. |
| `avalanche_gate` | The Peak / Needle corridor variety | Ground centre; gate span 30.2 m (33.0 m incl. guy anchors), 14.15 m tall, 7.8 m deep; footings embed 0.4 m. | Lower, faster corridor gate between fan/rotor sections; repeat at 1.0–1.1 scale on The Peak and Needle Ridge (alternate with lodge gate). Baffles face ±Z. |
| `quarry_derrick` | Redhorn | Ground centre; 41.7 m to sheave crown, 18.7 m base footprint; boom + suspended bucket swing toward −Z/−X (bucket at x ≈ −7, z ≈ −16.8, y ≈ 9–15). | Mining derrick beside a Redhorn canyon wall / quarry shelf, rotated so boom/bucket reach toward the course; 1 hero plus optional 0.6-scale background copies; scale 1.0–1.15. |

## Suggested world integration

```js
import {
  createBiomeGeometry, createBiomeMaterial, createBiomeObject, biomeModelInfo,
} from "./assets/models/biome/index.js";

// Shared per-slot materials (batch all biome landmarks on one material set per theme):
const biomeMats = {
  stone: createBiomeMaterial("stone"),
  timber: createBiomeMaterial("timber"),
  lantern: createBiomeMaterial("lantern", { emissiveIntensity: 1.4 }),
  snowRoof: createBiomeMaterial("snowRoof"),
  // ...only the slots used by the placed models
};

function placeBiomeLandmark(name, { x, y, z, yaw = 0, scale = 1 }) {
  const obj = createBiomeObject(name, { materials: biomeMats, castShadow: true, receiveShadow: true });
  obj.position.set(x, y, z);
  obj.rotation.y = yaw;
  obj.scale.setScalar(scale);
  root.add(obj);
  return obj;
}

// Cache one geometry set per model when repeating a model with InstancedMesh:
const parts = createBiomeGeometry("needle_spire").parts; // mesh per part.geometry + biomeMats[part.material]
```

* **Base height:** for arches/gates/towers/derrick use
  `heightAt(centerX(z), z) - embed` (embed 0.4–1.5 m from the table above) so
  feet sink into uneven terrain; for `icebreaker_wreck` use the local
  ice/water plane height at `y = 0` (pivot already at the waterline/ice plane).
* **Yaw:** gates/arches span along X and their opening faces Z; set
  `rotation.y = Math.atan2(centerX(z - 20) - centerX(z + 20), 40)` to follow
  the corridor tangent (positive rotation turns −Z toward the tangent).
* **Draw calls:** each model is 3–9 meshes (one per used material slot), 9
  slots max. For 1–3 hero landmarks use `createBiomeObject`; for repeated
  spires/obelisks/derricks build one `InstancedMesh` per part from
  `createBiomeGeometry(name).parts` and call `setMatrixAt` per instance.
  Drop high-cost emissive slots (`neonPink`, `lantern`) on low tiers if needed;
  all silhouettes stay intact without them (keep the `crystal`/`metal` body).
* **Material overrides / theme variation** (pass to `createBiomeMaterial`):
  * `createBiomeMaterial("neonPink", { emissiveIntensity: 1.4 + 1.2 * pulse })` —
    pulse Glassfall arch/crown neon, or tint `{ tint: 0xff7ad9 }` / `{ tint: 0x66e8ff }`
    for map alt palettes.
  * `createBiomeMaterial("crystal", { emissiveIntensity: 0.1 + 0.35 * nighttime })`
    and tint `{ tint: 0xd9c8ff }` for Glassfall dusk.
  * `createBiomeMaterial("lantern", { emissiveIntensity: 0.9 + 0.5 * night })`
    (warm windows/runes/beacons on all maps); tint to `0xffd9a0` for The Peak
    golden hour or `0xff9a5c` for Redhorn dusk.
  * `createBiomeMaterial("cyan", { emissiveIntensity: 1.2 + 0.5 * pulse })` —
    Blue Bore glow veins / Glass Crown pendants.
  * `createBiomeMaterial("warning", { emissiveIntensity: 0.22 + 0.25 * dark })` —
    beacons (needle, beacon crystals, Redhorn rune accents).
  * `createBiomeMaterial("iceBlue", { tint: 0xcfeaff })` for brighter aurora
    nights or `{ tint: 0x9fd2ff }` for a deeper glacial tone; `snowRoof` tint
    `0xf2f7ff` matches The Peak snow.
  * Per-instance variation: `InstancedMesh.setColorAt(i, color)` multiplies
    vertex colours × slot base (use subtle 0.9–1.05 grey tints to avoid blowing
    out dark paint bands).

## Regenerate

```bash
tools/blender/biome_build_all.sh                 # build GLBs -> JS -> verify -> previews
SKIP_PREVIEWS=1 tools/blender/biome_build_all.sh # skip the 77 s Eevee render step

# single-asset loop
/opt/homebrew/bin/blender -b --factory-startup --python tools/blender/biome_assets.py -- --only needle_spire --verbose
python3 tools/blender/biome_convert.py
node tools/blender/verify_biome.mjs
/opt/homebrew/bin/blender -b --factory-startup --python tools/blender/biome_render_previews.py -- --only needle_spire --no-lineups
```

Artifacts: `src/<name>.glb` (source GLBs), `models/<name>.js` (base64 BSM1
chunks), `index.js`, `materials.js`; QA renders and `verify-report.txt` under
`qa-shots/blender/biome/`, build/convert/verify/preview logs under
`qa-shots/blender/biome/logs/`.
