# Blender hero-asset pipeline — Blood Summit Rush

Headless Blender (5.3.1, `/opt/homebrew/bin/blender`) *modelling* pipeline that replaces
improvised primitive assemblies with real modelled, shaded, decimated hero props, packed
into a self-contained runtime ES-module bundle (no runtime fetch, no GLTFLoader, no new
vendor dependency, no Blender at runtime).

```
tools/blender/
  palette.py            single source of truth: material slots, PBR specs, budgets, pivots
  bsr_kit.py            modelling toolkit (glTF-space helpers, bmesh loft/lathe/bevel/curve,
                        modifier bake -> triangulate -> weighted normals -> vertex colours)
  build_assets.py       the 9 model builders; run inside Blender, exports src/<name>.glb
  glb_to_js.py          stdlib GLB reader -> quantized BSM1 chunks -> ES modules (no Blender)
  index.template.js     runtime API template (createModelGeometry / createModelObject / ...)
  render_previews.py    Eevee studio renders + lineups from the exported GLBs (Blender)
  verify_models.mjs     Node contract check of the runtime pack + report writer
  build_all.sh          one-command regeneration (build -> convert -> verify -> previews)

apps/blood-summit-rush/render/assets/models/
  index.js              generated dispatcher / runtime API
  codec.js              portable base64 + BSM1 chunk decoder (atob or Buffer)
  materials.js          generated MATERIAL_SPECS (linear RGB PBR slots)
  models/<name>.js      generated per-model module (manifest + base64 primitive chunks)
  src/<name>.glb        generated source GLBs (for inspection / standalone glTF viewers)
  README.md             short integrator API sheet

qa-shots/blender/
  <name>.png            hero 3/4 studio renders (11 renders incl. alt angles)
  rotor_assembly.png    fan_hub + 3x fan_blade + fan_shroud assembled
  lineup_props.png      gondola, city_car, ice_crystal, icicle_pillar, river_boat
  verify-report.txt     output of verify_models.mjs
```

## Regenerate

```bash
# everything: GLBs -> JS pack -> Node verify -> previews
tools/blender/build_all.sh

# individual steps
/opt/homebrew/bin/blender -b --factory-startup --python tools/blender/build_assets.py
#   add: -- --only fan_blade,airship  --verbose   (single-asset iteration, per-part tri counts)
python3 tools/blender/glb_to_js.py
node tools/blender/verify_models.mjs
/opt/homebrew/bin/blender -b --factory-startup --python tools/blender/render_previews.py
#   add: -- --only airship --no-lineups --size 1100x800 --samples 32
```

`build_assets.py` fails (exit 2) if any model lands outside its triangle budget in
`palette.py`; `verify_models.mjs` fails (exit 1) on count/bounds/normal/colour/indices/
winding/payload-size violations. Previews are rendered from the **exported GLBs** with
backface culling on and palette materials (`baseColor * vertexColor`), so they match what
the runtime sees and expose winding mistakes.

## How the models are made

All geometry is authored in **glTF / Three.js space** (+Y up, −Z forward, metres) and
mapped into Blender only at vertex-creation time (`bsr_kit.G`), so the stock glTF
exporter's Y-up conversion lands assets exactly in game coordinates. Every part is built
in a bmesh with a linear float colour layer (`Col`), baked through real Blender
operations (lofting, bmesh bevel, lathe/spin, curve-to-mesh, **Subdivision Surface**,
**Decimate** collapse, **Triangulate**, **Weighted Normal** with sharp edges from angle
thresholds), optionally
post-coloured from final position/normal (`color_fn`), then joined per model into one mesh
with one primitive per material slot.

Per-asset modelling operations:

| Asset | Operations used |
| --- | --- |
| `fan_blade` | 12-station NACA airfoil loft with spanwise twist/sweep/camber/taper, weighted normals, beveled root platform, hex bolts (lathe), inflated airfoil warning sleeves, ice tip cap + faceted crystal shards |
| `fan_shroud` | Closed-profile lathe duct (32 seg), lathe hub collar (24 seg), 4 lofted 10-point streamlined struts, arc-swept warning plates, lathe bolt ring, lathe cyan light ring |
| `fan_hub` | 18-seg spinner lathe with cooling groove, cone-hugging warning band lathe, surface-aligned hex bolt ring, cyan beacon dome + collar light ring |
| `airship` | 24-gore pillowed envelope loft (pole fans), closed-profile hoop lathes, 4 tapered-lens lofted tail fins + warning tip sleeves, lofted boat gondola hull + single-sided emissive pane fans, lathe nose/tail caps, lathe nacelles + lofted pylons, twisted 6-pt-section prop blades |
| `gondola` | 8-section rounded-rectangle cabin loft (weighted normals), single-sided pane fans for frames/windows, warning belt loft, parallel-transport tube loft for the swan-neck hanger, beveled grip platform + jaws, beveled undercarriage |
| `city_car` | Low-res cage -> **Subdivision Surface** -> **Decimate (collapse 0.46)** body, lofted glass canopy, beveled body-coloured roof + trim, lathe wheels (tyre + hub cap), light-bar pane fans |
| `river_boat` | 11-point U-section lofted hull, closed slab timber deck (plank vertex colours), beveled deckhouse/pilothouse/roofs, **curve-to-mesh** (POLY spline, 4-sided bevel) bulwark handrail loop, lathe funnel + mast + bollards, rotated crate boxes, pane fans |
| `ice_crystal` | 9 jittered hexagonal crystal shards (multi-ring loft + bent apex) flat-shaded with facet-normal colouring, smooth lathe snow drift, 2 cyan inner glow shards |
| `icicle_pillar` | 10-sided jittered rock column loft (flat shaded, snow-capped top faces), faceted snow cap, 10 cone icicles, warning band loft, faceted double-pointed orange beacon crystal, 4 base ice shards |

## Asset pack (measured by `verify_models.mjs`)

All models: **10,234 tris**, **11,114 verts**, **255.8 KB** base64 payload (< 350 KB budget).
GLB sources total ~505 KB. Coordinates: glTF/Three (+Y up, −Z forward, metres).

| Model | Tris | Verts | JS b64 | Bounds min → max | Pivot / axes | Slots (tris) |
| --- | ---: | ---: | ---: | --- | --- | --- |
| `fan_blade` | 756 | 677 | 16.7 KB | (0, −0.17, −0.07) → (1.003, 0.15, 0.064) | pivot at hub centre; extends +X to x=1.0; Y = chord/tangential, Z = thickness/rotor axis; scale uniformly by rotor radius `r` | metal 376, ice 180, warning 104, dark 96 |
| `fan_shroud` | 1472 | 1401 | 33.6 KB | (−1, −1, −0.10) → (1, 1, 0.092) | pivot at rotor centre; ring in XY plane (R=1.0), depth along Z; scale by `r` | metal 800, dark 432, warning 112, cyan 128 |
| `fan_hub` | 980 | 1003 | 23.5 KB | (−0.268, −0.264, −0.288) → (0.268, 0.264, 0.128) | pivot at rotor centre; axis +Z, spinner nose −Z; scale by `r` | metal 504, warning 160, dark 160, cyan 156 |
| `airship` | 2944 | 2518 | 62.7 KB | (−8.3, −8.3, −20.46) → (8.3, 8.3, 20.9) | pivot at envelope centre; nose −Z; ~41.4 m long, 16.6 m across fins | canvas 768, dark 764, metal 600, warning 528, enamel 188, emissive 96 |
| `gondola` | 920 | 802 | 20.0 KB | (−1.02, −3.80, −1.77) → (1.02, 0.05, 1.77) | pivot at roof grip / cable clamp (0,0,0); cabin hangs below in −Y; length along Z | metal 300, enamel 252, dark 232, emissive 112, warning 24 |
| `city_car` | 876 | 696 | 18.1 KB | (−0.96, 0.007, −2.14) → (0.96, 1.67, 2.12) | pivot at ground centre (tyres on y≈0); nose −Z; 4.27 m long | enamel 264, rubber 256, dark 136, metal 128, glass 76, lamp 8, tail 8 |
| `river_boat` | 1070 | 1031 | 24.7 KB | (−2.2, −0.87, −7.0) → (2.2, 4.5, 7.0) | pivot at waterline centre (y=0 at waterline); bow −Z, transom +Z; 14 m long | enamel 482, dark 260, emissive 144, wood 120, warning 64 |
| `ice_crystal` | 690 | 1638 | 31.1 KB | (−1.43, −0.27, −1.33) → (1.86, 4.98, 1.33) | pivot at base centre; Y up; shards embed 0.27 m below y=0 for slope seating; ~5 m tall | ice 634, cyan 56 |
| `icicle_pillar` | 526 | 1348 | 25.3 KB | (−1.36, −0.35, −1.49) → (1.60, 7.06, 1.25) | pivot at base centre; Y up; rock embeds 0.35 m below y=0; beacon tip at y=7.06 | ice 250, stone 176, warning 100 |

Flat-shaded crystal/pillar faces split vertices, which is why `ice_crystal` and
`icicle_pillar` have more vertices than triangles.

## Material slots (`materials.js`, linear-sRGB values)

| Slot | Base hex | Base (linear) | Metallic | Rough | Emissive (linear) / intensity | Used by |
| --- | --- | --- | ---: | ---: | --- | --- |
| `metal` | `#a3b0c2` | 0.3663, 0.4342, 0.5395 | 0.62 | 0.36 | – | all fan parts, airship fins/nacelles, gondola arm+grip, boat (hubs in car) |
| `dark` | `#3a424f` | 0.0423, 0.0545, 0.0782 | 0.50 | 0.52 | – | bolts, frames, hoops, funnel, skids, prop hubs, trims |
| `warning` | `#ff6a1f` | 1.0, 0.1441, 0.0137 | 0.15 | 0.42 | 1.0, 0.1022, 0.006 @ 0.22 | blade bands, shroud arcs, hub band, fin tips, nose ring, props, beacon, belts |
| `emissive` | `#ffc46e` | 1.0, 0.552, 0.1559 | 0.00 | 0.35 | 1.0, 0.4452, 0.0782 @ 1.7 | lit windows (airship gondola, gondola, river boat) |
| `lamp` | `#eef8ff` | 0.855, 0.9387, 1.0 | 0.00 | 0.30 | 0.624, 0.8148, 1.0 @ 2.0 | city_car headlights |
| `tail` | `#ff3a26` | 1.0, 0.0423, 0.0194 | 0.10 | 0.40 | 1.0, 0.0176, 0.006 @ 1.5 | city_car taillights |
| `cyan` | `#5fe3ff` | 0.1144, 0.7682, 1.0 | 0.00 | 0.30 | 0.0395, 0.6724, 1.0 @ 1.5 | shroud light ring, hub beacon/collar, crystal cores |
| `glass` | `#1d3346` | 0.0123, 0.0331, 0.0612 | 0.55 | 0.08 | – | city_car canopy |
| `canvas` | `#d9d2c3` | 0.6939, 0.6445, 0.5457 | 0.03 | 0.74 | – | airship envelope |
| `enamel` | `#e8ebee` | 0.807, 0.8308, 0.855 | 0.18 | 0.40 | – | painted bodywork: car body/roof, gondola cabin, boat hull/houses, airship gondola |
| `rubber` | `#202327` | 0.0144, 0.0168, 0.0203 | 0.00 | 0.90 | – | city_car tyres |
| `wood` | `#b58a5c` | 0.4621, 0.2542, 0.107 | 0.00 | 0.82 | – | boat deck + crates |
| `ice` | `#9fdcff` | 0.3467, 0.7157, 1.0 | 0.04 | 0.16 | – | blade frost/shards, crystals, snow, icicles |
| `stone` | `#8d9aab` | 0.2664, 0.3231, 0.4072 | 0.04 | 0.86 | – | icicle_pillar rock |

Vertex colours are **linear multipliers on `baseColor`** (grime, panel seams, gore
alternation, livery paint on `enamel`, crystal facet shading…), so `createModelMaterial`
always enables `vertexColors: true`. All materials are verified the same way in Eevee
previews (Color Attribute × base) and at runtime.

## Runtime API (`render/assets/models/index.js`)

```js
import {
  hasModel, modelNames, modelInfo, modelPackInfo, materialNames, materialSpec,
  getModelData, createModelMaterial, createModelGeometry, createModelObject,
  disposeModelObject, disposeModelGeometry,
} from "./assets/models/index.js";
```

* `hasModel(name)` / `modelNames()` — membership / list of the 9 models.
* `modelInfo(name)` — manifest without decoding: `{ name, tris, verts, bytes, bounds:{min,max}, size, pivot, axes, scale, parts:[{name, material, materialSpec, tris, verts, bytes}] }`.
* `modelPackInfo()` — totals across the pack.
* `getModelData(name)` — cached decoded typed arrays: `parts[].{positions:Float32Array, normals:Float32Array, colors:Float32Array, indices:Uint16Array, material, materialSpec, tris, verts}`.
* `createModelGeometry(name)` — one `THREE.BufferGeometry` per material slot (`position`, `normal`, `color`, index) with computed bounding box/sphere; `parts[].{name, material, materialSpec, geometry, tris, verts}`.
* `createModelMaterial(slot, overrides?)` — `MeshStandardMaterial` from the slot spec; `overrides = { tint, emissive, emissiveIntensity, roughness, metalness, envMapIntensity, vertexColors }` (`tint` multiplies the base colour for theme variation).
* `createModelObject(name, { materials?, tint?, castShadow?, receiveShadow?, vertexColors? })` — `THREE.Group` with one `Mesh` per slot; `materials` is an optional caller-owned `{ slot: Material }` map that is reused (pass the same map to batch several models on shared materials).
* `disposeModelGeometry(geo)` / `disposeModelObject(group)` — dispose created geometries.

Every decode is lazy and cached; nothing runs at import time except static module
evaluation. `codec.js` decodes base64 with `globalThis.atob` and falls back to
`Buffer.from` (both paths are tested by `verify_models.mjs`).

### Chunk format (`codec.js`)

`BSM1` little-endian header (40 bytes): magic, flags (bit0 colours, bit1 uint32 indices),
uint32 vertexCount, uint32 indexCount, float32 min[3], float32 max[3]; then uint16×3
quantized positions, int8×3 normals, uint8×3 linear colours, uint16 indices. Decoding
expands to plain `Float32Array`/`Uint16Array` for direct GPU upload.

## Integration guide for `render/world.js`

Everything below assumes `import { createModelGeometry, createModelMaterial, createModelObject, modelInfo } from "./assets/models/index.js";`

**Shared slot materials.** Build one material per slot once (or one set per theme tint) and
reuse them everywhere for draw-call batching and cache warmth:

```js
const slotMats = {};
const slotMat = (slot, tint) => (slotMats[tint + ":" + slot] ||= createModelMaterial(slot, tint ? { tint } : {}));
```

**1. Turbine rotors (`obstacles` kind 1, the existing `#syncRotors` loop).**
The old code scaled a box `(r, width, thick)` per arm. The new assets are unit-radius
modular parts (world.js multiplies by rotor radius `r`):

```js
// once: one InstancedMesh per material slot for the whole rotor set
const bladeParts  = createModelGeometry("fan_blade").parts;   // metal, dark, warning, ice
const shroudParts = createModelGeometry("fan_shroud").parts;  // metal, dark, warning, cyan
const hubParts    = createModelGeometry("fan_hub").parts;     // metal, warning, dark, cyan
const nRotors = rotorObstacles.length;
const bladeIM  = bladeParts.map(p  => new THREE.InstancedMesh(p.geometry,  slotMat(p.material),  nRotors * 3));
const shroudIM = shroudParts.map(p => new THREE.InstancedMesh(p.geometry, slotMat(p.material), nRotors));
const hubIM    = hubParts.map(p    => new THREE.InstancedMesh(p.geometry, slotMat(p.material), nRotors));
for (const im of [...bladeIM, ...shroudIM, ...hubIM]) { im.frustumCulled = false; root.add(im); }
// optional: drop the "ice" / "cyan" / "dark" slots on low quality tiers to save draw calls

// per frame (or every 2nd/3rd frame on mobile): _v1 = pos, _v2 = (r,r,r), _q1/_q2 = quats
for (let k = 0; k < nRotors; k++) {
  const o = 256 + rotorIdx[k] * 8;
  const x = snap[o], y = snap[o+1], z = snap[o+2], r = snap[o+3];
  const ang = snap[o+5] + runTime * snap[o+6];
  _v1.set(x, y, z); _v2.set(r, r, r);
  _q2.identity();                                  // shroud is static
  shroudIM.forEach(im => { _m1.compose(_v1, _q2, _v2); im.setMatrixAt(k, _m1); });
  _q1.setFromAxisAngle(_rotorZ, ang);              // hub spins with the blades
  hubIM.forEach(im => { _m1.compose(_v1, _q1, _v2); im.setMatrixAt(k, _m1); });
  for (let a = 0; a < 3; a++) {
    _q1.setFromAxisAngle(_rotorZ, ang + a * 2.0943951);
    _m1.compose(_v1, _q1, _v2);
    bladeIM.forEach(im => im.setMatrixAt(k * 3 + a, _m1));
  }
}
// mark instanceMatrix.needsUpdate = true on all IMs when changed
```
Blade pivot is the hub centre, +X radial, rotor axis +Z, tip at x=1.0 → `scale = r`
(no non-uniform scale needed; the old `width/thick` heuristics are gone). Shroud radius
is 1.0, hub radius 0.28. Cost: 4,720 tris per rotor, 12 instanced draw calls for **all**
rotors (not per rotor); 5 rotors ≈ 23.6k tris (~4.5% of the current ~520k-tri desktop
budget). Keep all 12 calls on desktop; on mobile a "slim" tier with only `metal`+`warning`
slots (shroud/hub share the same materials) uses 2–4 calls.

**2. Airship (landmark / sky dressing, `airship`).** 41.4 m long, nose −Z, origin at the
envelope centre, 2,944 tris, 6 slots (`canvas`, `dark`, `metal`, `warning`, `enamel`,
`emissive`). For 1–2 airships use `createModelObject("airship", { materials })`; for more,
build one `InstancedMesh` per slot. Drift: translate along a spline at 6–10 m/s, add
`y = sin(t·0.25+φ)·0.6` bob and `roll = sin(t·0.3)·0.04`, yaw to face the velocity vector
(`rotation.y = atan2(-v.x, -v.z)` because the nose is −Z). Scale 1 = metres. The window
strip is the `emissive` slot — raise `emissiveIntensity` at dusk or tint `canvas` per map
theme (alpine: cool white; city: dusk lilac; glacier: pale blue).

**3. Cable-car gondolas (`gondola`).** 920 tris, 5 slots, origin **at the roof grip**,
cabin hangs −1.45 m to −3.8 m. Compute the cable curve point `p(t)` and tangent; set
`obj.position.copy(p)` — the grip sits on the cable automatically. Swing is a rotation
about the grip (no pivot offset needed): `obj.rotation.set(pitch + sin(t·1.3+φ)·0.035, yaw, sin(t·1.1+φ)·0.05)`. Space them 30–60 m apart along the cable, alternate livery via
`createModelMaterial("enamel", { tint: 0xffd9a0 })`-style tinted material sets if desired.

**4. City cars (`city_car`).** 4.27 m long, nose −Z, pivot at ground centre (tyres on
y≈0), 876 tris, 7 slots (`enamel`, `glass`, `rubber`, `metal`, `dark`, `lamp`, `tail`).
Best as 7 `InstancedMesh` (count = number of cars) along street/walkway splines: each
frame compose position (snap y to terrain/street height), yaw from tangent
(`Math.atan2(-tan.x, -tan.z)` + π if driving toward +Z… nose is −Z, so
`atan2(-tan.x, -tan.z)` faces the tangent), scale 1.0–1.15. Per-instance colour via
`im.setColorAt(i, color)` recolours `enamel`/`glass`/`rubber` together (instanceColor
multiplies the slot base colour) — tint only the `enamel` IM for livery variety, keep
`lamp`/`tail` near white so emissives stay pure. Rooftop lidar pod and light bars are
small slots; on a tight mobile budget you can drop `glass`/`lamp`/`tail` parts at build
time in world.js (`parts.filter`), though the two 8-tri light slots are what sell the car
at dusk.

**5. River boats (`river_boat`).** 14 m long, bow −Z, pivot at **waterline centre** so
bobbing works around y = water level: `obj.position.y = waterY + sin(t·0.9+φ)·0.06`,
`rotation.z = sin(t·0.7+φ)·0.025`, `rotation.x = sin(t·0.5+φ)·0.012`; yaw along the river
tangent. 1,070 tris, 5 slots, use `createModelObject` (1–3 boats) or per-slot
`InstancedMesh` for a barge convoy. Scale 1 = metres (some maps may want 0.7–0.9 to fit
the gorge width).

**6. Ice crystals (`ice_crystal`) and frozen pillars (`icicle_pillar`).** Both flat-shaded,
pivot at base centre with geometry embedded 0.27–0.35 m below y=0 so they seat on slopes:
sink them ~0.15 m into terrain and randomise yaw + scale (crystals 0.6–1.4 for shore
teeth, 1.0+ for hero clusters; pillars 0.8–1.25). `ice_crystal` = 690 tris / 2 slots
(`ice`, `cyan`), 5 m tall nominal; `icicle_pillar` = 526 tris / 3 slots (`stone`, `ice`,
`warning` orange beacon), 7 m tall nominal, replaces the old box-pillar + crystal assembly
(obstacle kind 0 / hazard spires). Instancing: 2–3 `InstancedMesh` calls cover hundreds
of crystals. Vertex-colour `instanceColor` tints let you shift crystal hue per map
(glacier cyan, city magenta/cyan via `setColorAt` on the `ice` IM).

**Theme tinting.** `createModelMaterial(slot, { tint })` multiplies `baseColor` once;
for per-instance variation use `InstancedMesh.setColorAt` (works with `vertexColors` —
three multiplies instanceColor × vertexColor × baseColor). All slots are single-sided
`FrontSide`-safe (verified positive signed volume per closed part; the only single-sided
sheets are emissive window panes and the gondola warning belt, both outward-facing).

## QA artifacts

Renders (`qa-shots/blender/`): `fan_blade.png`, `fan_shroud.png`, `fan_hub.png`,
`airship.png`, `airship_front.png`, `gondola.png`, `gondola_rear.png`, `city_car.png`,
`city_car_rear.png`, `river_boat.png`, `river_boat_bow.png`, `ice_crystal.png`,
`icicle_pillar.png`, `rotor_assembly.png`, `lineup_props.png`, plus `verify-report.txt`.

Iterations made after inspecting the first renders: fixed airship hoops/nose band being
swallowed by the pillowed gores (now proud bands), moved engine nacelles outboard (were
buried inside the envelope), widened blade chords 15% for rotor presence, moved the hub
warning band from the hidden rear onto the visible front cone and added the cyan collar
light, made the city_car roof a body-coloured inset panel (was a floating white slab),
rebuilt the icicle_pillar snow cap flush/faceted with longer icicles (was a smooth hat
with tiny spikes), smoothed + deepened the ice_crystal snow drift and facet contrast,
and raised shroud collar / hub light-ring segment counts.

## Notes / possible follow-ups

* Airship propellers and gondola/car have no separate moving parts (props are baked into
  the `warning`/`dark` slots) so they cannot spin independently; acceptable at airship
  distance, a separate prop model can be split out later if close fly-bys are added.
* `createModelGeometry` allocates fresh `BufferGeometry` objects on each call; cache the
  result per model in `world.js` and share it across meshes/instances.
* Trees/buildings/terrain are out of scope for this pack (this covers the requested 8
  hero props + the optional `icicle_pillar`).
