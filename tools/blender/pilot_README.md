# Pilot detail kit — Blender-authored parts for the Blood Summit Rush flyer

Blender 5.3.1 headless-authored detail kit (6 parts) that replaces the
procedural primitive helmet, visor, backpack, harness, boots and gloves in
`apps/blood-summit-rush/render/models.js`. Built in the same expedition
arcade-realism language as the hero and biome packs: crisp bevels, sculpted
lofted shells, smooth weighted normals, vertex-colour shading and a
warm-shell / cool-glass / graphite-hardware palette with livery-tinted paint
slots. The procedural flyer's articulation, wing shapes, animation and QA
hooks are untouched — integration is a separate step (guide below).

```
tools/blender/
  pilot_palette.py          palette/budgets/metadata for the 6 parts + PILOT slots
  pilot_kit.py              Blender builders (loft, arc sweep, lathe, bevel, subsurf+decimate,
                            weighted normals, vertex colours, multi-slot join, GLB export)
  pilot_convert.py          stdlib GLB -> BSM1 base64 JS modules (reuses glb_to_js.py)
  pilot_index.template.js   runtime API template
  pilot_render_previews.py  Eevee studio renders + assembled proxy-flyer lineup
  verify_pilot.mjs          Node contract check + report writer
  pilot_build_all.sh        one-command rebuild (build -> convert -> verify -> previews)

apps/blood-summit-rush/render/assets/models/pilot/
  index.js                  runtime API (createPilotGeometry / createPilotObject /
                            createPilotMaterial / pilotModelInfo / disposePilotObject /
                            listPilotModels + pack helpers)
  materials.js              imports untouched ../materials.js + PILOT slots
  models/<name>.js          generated per-part module (manifest + base64 BSM1 primitives)
  src/<name>.glb            exported source GLBs

qa-shots/blender/pilot/
  helmet_detail.png, visor_detail.png, pack_detail.png (+ _side), harness_detail.png (+ _back),
  boot_detail.png, glove_detail.png
  helmet_visor_assembly.png, helmet_visor_assembly_rear.png
  pilot_parts_lineup.png
  pilot_kit_assembly.png, pilot_kit_assembly_rear.png, pilot_kit_assembly_closeup.png,
  pilot_kit_assembly_belly.png
  verify-report.txt
```

## Regenerate

```bash
tools/blender/pilot_build_all.sh          # build -> convert -> verify -> previews
SKIP_PREVIEWS=1 tools/blender/pilot_build_all.sh
# single-part iteration:
/opt/homebrew/bin/blender -b --factory-startup --python tools/blender/pilot_kit.py -- --only helmet_detail --verbose
python3 tools/blender/pilot_convert.py
node tools/blender/verify_pilot.mjs
/opt/homebrew/bin/blender -b --factory-startup --python tools/blender/pilot_render_previews.py -- --only helmet_detail --no-lineups
```

Coordinates are glTF/Three (+X right, +Y up, -Z forward, belly -Y) in
**flyer group-local units** (the game's `group.scale = 1.72` applies on top),
so every part drops in at scale `1.0` on the existing attach points.

## Measured pack (from `verify_pilot.mjs`)

**5,996 tris · 6,443 verts · 149.3 KB base64 payload** (167.3 KB on-disk JS
including manifests/index/materials; budgets 6,000 tris / 200 KB).
All parts watertight (0 open edges, every welded component positive signed
volume), 0 degenerate triangles, finite bounds, unit normals, colours in range.

| Model | Tris | Verts | JS | Slots | Bounds min → max | Size (x, y, z) | Pivot / axes |
| --- | ---: | ---: | ---: | ---: | --- | --- | --- |
| `helmet_detail` | 1934 | 2163 | 49.3 KB | 7 (pilotShell 838, pilotAccent 372, dark 408, alloy 160, metal 96, lamp 12, webbing 48) | (−0.205, −0.181, −0.219) → (0.205, 0.205, 0.298) | 0.410 × 0.386 × 0.517 | head centre; head −Z, up +Y, belly −Y; → add under `head` at (0, 0, 0), scale 1.0 (head group sits at (0, 0.1, −0.64)) |
| `visor_detail` | 656 | 798 | 17.8 KB | 3 (visorGlass 272, dark 296, alloy 88) | (−0.157, −0.089, −0.214) → (0.157, 0.109, −0.104) | 0.314 × 0.198 × 0.110 | same head centre; wrap front −Z of helmet; add under `head` at (0, 0, 0), scale 1.0 |
| `pack_detail` | 1478 | 1427 | 34.3 KB | 9 (pilotAccent 426, pilotShell 112, dark 220, metal 144, alloy 392, warning 48, lamp 64, cyan 24, webbing 48) | (−0.161, −0.074, −0.234) → (0.162, 0.173, 0.327) | 0.323 × 0.247 × 0.561 | pack mount centre; +Y up/outboard, −Z shoulders, +Z tail fin/strobe; position (0, 0.2, 0.14), scale 1.0 |
| `harness_detail` | 896 | 1128 | 24.8 KB | 4 (pilotAccent 140, webbing 400, alloy 296, dark 60) | (−0.207, −0.249, −0.262) → (0.207, 0.183, 0.150) | 0.414 × 0.432 × 0.412 | torso centre; X across, −Y chest/belly, +Y back, −Z shoulders, +Z waist; position (0, 0.02, 0.03), scale 1.0 |
| `boot_detail` | 576 | 520 | 12.9 KB | 5 (pilotAccent 216, pilotShell 124, rubberGrip 156, webbing 36, alloy 44) | (−0.066, −0.088, −0.280) → (0.066, 0.084, 0.066) | 0.132 × 0.172 × 0.346 | ankle/shin attachment; toe −Z, sole −Y, cuff +Y; under `shin` at (0, −0.005, 0.25) + `rotation.y = Math.PI` (toe trails +Z), scale 1.0 |
| `glove_detail` | 456 | 407 | 10.2 KB | 5 (pilotSuit 176, pilotAccent 124, rubberGrip 76, webbing 36, alloy 44) | (−0.055, −0.040, −0.176) → (0.055, 0.054, 0.052) | 0.110 × 0.094 × 0.228 | wrist centre; fingers −Z, back of hand +Y, grip pad −Y; at `wristLocal` in `fore`, local −Z aimed along `cuffDir`, scale 1.0 |

`boot_detail` head-local bounds sit close to the old boot boxes (old shin-local
boot spans z 0.205→0.515, y −0.075→0.045); the kit boot spans z 0.184→0.530 and
y −0.093→0.079 after the PI rotation. `helmet_detail` is ~0.18–0.20 radius with
the swept rear stabiliser fin extending to z = +0.298 (recommended scale 1.0;
use 0.94–1.0 if you want to match the old 0.45 head length exactly).

## Material slots (`pilot/materials.js`)

Reuses the untouched base slots (`metal`, `dark`, `warning`, `lamp`, `cyan`)
from `../materials.js` and adds 7 pilot slots:

| Slot | Base | PBR | Livery tint (in `createFlyerModel`) |
| --- | --- | --- | --- |
| `pilotShell` | `#f1f1ec` (near-white) | metal 0.30 / rough 0.27 | `c.helmet` (helmet shell, pack fairings, boot toe/cuff, glove guard if desired) |
| `pilotSuit` | `#ededed` (near-white) | metal 0.05 / rough 0.66 | `c.suit` (glove body) |
| `pilotAccent` | `#e4e4e4` (near-white) | metal 0.20 / rough 0.42 | `c.accent` (helmet spine/fin/pods/brow trim, pack shell/fin, harness pad + release tabs, boot upper, glove cuff/knuckle plate) |
| `visorGlass` | `#0b1626` | metal 0.55 / rough 0.06, emissive `#17334f` @ 0.55 | fixed; `createPilotMaterial` builds `MeshPhysicalMaterial` with clearcoat 1.0 / clearcoatRoughness 0.05 |
| `rubberGrip` | `#14171c` | metal 0.02 / rough 0.88 | fixed (soles, tread lugs, glove grip pad) |
| `webbing` | `#2f343c` | metal 0.03 / rough 0.84 | fixed (harness straps, zip tape, tabs, boot/glove straps) |
| `alloy` | `#b9c4d2` | metal 0.78 / rough 0.28 | fixed (buckles, D-rings, cam clamps, canister bands, zip pulls) |

Vertex colours are linear multipliers (0.78–1.0 shading) on the slot base;
hardware and glass use the fixed expedition finishes so the kit stays cohesive
across all 8 liveries.

## Runtime API (`pilot/index.js`)

```js
import {
  listPilotModels, hasPilotModel, pilotModelInfo, pilotPackInfo,
  getPilotModelData, pilotMaterialNames, pilotMaterialSpec,
  createPilotMaterial, createPilotGeometry, createPilotObject,
  disposePilotObject, disposePilotGeometry, PILOT_LIVERY_SLOTS,
} from "./assets/models/pilot/index.js";
```

* `listPilotModels()` → `["helmet_detail", "visor_detail", "pack_detail", "harness_detail", "boot_detail", "glove_detail"]`.
* `pilotModelInfo(name)` → manifest `{ name, tris, verts, bytes, bounds, size, pivot, axes, scale, parts[] }` (no decode).
* `createPilotGeometry(name)` → `{ name, tris, verts, bounds, pivot, axes, scale, parts: [{ name, material, materialSpec, geometry, tris, verts }] }`; each geometry has `position`, `normal`, `color`, index.
* `createPilotMaterial(slot, overrides?)` → `MeshStandardMaterial` (or `MeshPhysicalMaterial` for `visorGlass`); overrides: `tint, emissive, emissiveIntensity, roughness, metalness, envMapIntensity, vertexColors, clearcoat, clearcoatRoughness`. `mat.name = slot`.
* `createPilotObject(name, { materials?, tint?, castShadow?, receiveShadow?, vertexColors? })` → `THREE.Group` with one `Mesh` per material slot; pass a shared `{ slot: Material }` map (`materials`) so all parts reuse the flyer's materials. One `Mesh` per slot, `userData.slot` set.
* `disposePilotObject(group)` disposes its geometries and any materials it created itself (not caller-supplied shared materials); `disposePilotGeometry(geo)` disposes a geometry result.

## Integration guide for `render/models.js`

All numbers below are in the flyer group's local units (before the existing
`group.scale.setScalar(1.72)`), matching the current attach points.

### 1. Materials (per flyer, livery-tinted)

Create one material set per flyer inside `createFlyerModel` (the existing
`disposeTree` then disposes everything cleanly when the flyer is removed):

```js
import {
  createPilotObject, createPilotMaterial,
} from "./assets/models/pilot/index.js";

// after `const c = { suit, accent, helmet, membrane, ... }`
const pilotMats = {
  pilotShell:  createPilotMaterial("pilotShell",  { tint: c.helmet }),
  pilotSuit:   createPilotMaterial("pilotSuit",   { tint: c.suit }),
  pilotAccent: createPilotMaterial("pilotAccent", { tint: c.accent }),
  visorGlass:  createPilotMaterial("visorGlass"),
  rubberGrip:  createPilotMaterial("rubberGrip"),
  webbing:     createPilotMaterial("webbing"),
  alloy:       createPilotMaterial("alloy"),
  metal:       createPilotMaterial("metal"),
  dark:        createPilotMaterial("dark"),
  warning:     createPilotMaterial("warning"),
  lamp:        createPilotMaterial("lamp"),
  cyan:        createPilotMaterial("cyan"),
};
```

`c.helmet`, `c.suit`, `c.accent` are the same `colors` already resolved from
`character.colors` / liveries (`SHARED_LIVERIES` and per-character colours), so
all 8 characters and 3 shared liveries automatically repaint the kit. Slots
not listed in `PILOT_LIVERY_SLOTS` (visor, rubber, webbing, alloy, hardware,
lamps) stay fixed.

### 2. Head: `helmet_detail` + `visor_detail` (inside the `head` group)

The `head` group already sits at `(0, 0.1, -0.64)`; both parts are authored
around the head centre and need **no offset/rotation**, only scale 1.0.

Remove from `head`:
`skull`, `shell`, `shellRear`, `ridge`, `stripeTop`, `brim`, `lamp`, `chin`,
`breather`, the `pod`/`podCap` loop, and the old `visor` sphere mesh.
Keep `neck`.

```js
const helmet = createPilotObject("helmet_detail", { materials: pilotMats });
const visorPart = createPilotObject("visor_detail", { materials: pilotMats });
head.add(helmet, visorPart);
// reuse the visor glass mesh for the glint pulse in updateFlyerModel:
ud.visor = visorPart.children.find((m) => m.userData.slot === "visorGlass");
```

`helmet_detail` already carries its own brow lamp strip (`lamp` slot), chin
guard/breather, ear pods, cam buckles, rear vents and the swept stabiliser fin.

### 3. Pack: `pack_detail` (back, +Y)

Replace `pack`, `packCap`, `fin`, `finTip`, and the `beacon` sphere with:

```js
const packGroup = createPilotObject("pack_detail", { materials: pilotMats });
packGroup.position.set(0, 0.2, 0.14);   // same centre as the old pack box
group.add(packGroup);
ud.pack = packGroup;
```

The strobe lens is the pack's `lamp` slot mesh. To keep the strobe pulse in
`updateFlyerModel`, either point `ud.beaconMat` at the pack's `lamp` material
(`const lampMesh = packGroup.children.find(m => m.userData.slot === "lamp"); ud.beaconMat = lampMesh.material;`)
and replace `ud.beaconMat.color.setRGB(strobe, strobe, strobe)` with
`ud.beaconMat.emissiveIntensity = 1.1 + 1.8 * strobe;`, or give the pack its own
lamp material instance (`{ ...pilotMats, lamp: createPilotMaterial("lamp") }`).
Shared `lamp` also pulses the helmet brow strip in sync.

Optional silhouette variation: the old fin height was `shape.fin / 0.16`; the
new pack fin is fixed at the nominal 0.16 height. Leave scale 1.0 for all
characters, or scale `packGroup.scale.y` slightly by `0.94 + 0.10 * (shape.fin / 0.16)`
if you want per-character fin variation (the pack body will scale together).

### 4. Harness: `harness_detail` (torso centre)

Replace `chest`, `zip`, `buckleL`, `buckleR`, both shoulder `pad`s, both side
`stripe`s, and both back `strap`s with:

```js
const harness = createPilotObject("harness_detail", { materials: pilotMats });
harness.position.set(0, 0.02, 0.03);     // torso capsule centre
group.add(harness);
```

It supplies the belly pad, centre zip seam + alloy pull, twin quick-release
buckles with release tabs, shoulder loops wrapping the torso at the shoulder
line, D-rings, and back straps that meet the pack anchors. (The old shoulder
pads sit exactly on the new shoulder loops, so remove them.)

### 5. Boots: `boot_detail` (per shin)

Inside the existing `for (const side of [-1, 1])` leg loop, under `shin`
(after the shin limb), replace `boot`, `toe`, and `sole`:

```js
const boot = createPilotObject("boot_detail", { materials: pilotMats });
boot.position.set(0, -0.005, 0.25);  // ankle / shin end, same as old boot
boot.rotation.y = Math.PI;           // authored toe -Z -> trails +Z in prone pose
shin.add(boot);
```

The boot (sole −Y, cuff +Y) keeps the old sole orientation (belly side) and
extends the toe/cuff slightly to cover the old gaps at the shin joint.

### 6. Gloves: `glove_detail` (per wing, in `fore`)

Inside `makeWing(side)`, replace the old `cuff` cylinder and `glove` box with:

```js
const glove = createPilotObject("glove_detail", { materials: pilotMats });
glove.position.copy(wristLocal);
glove.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), cuffDir);
fore.add(glove);
```

`glove_detail` is symmetric in X (no thumb side), so the same part works on
both wings; the minimal rotation keeps the back of the hand (+Y) facing
outward/up, and the wrist cuff covers the last 0.05 units of forearm. The
existing `fore` rotation animation (wrist flex) drives it unchanged.

### 7. Disposal, QA hooks, performance

* **Disposal:** `disposeFlyerModel` → `disposeTree(group)` traverses every
  child mesh and disposes geometry + material; the pilot parts live inside the
  flyer group, so no extra disposal code is required. Keep pilot materials
  per-flyer (as above) rather than module-global, because `disposeTree`
  disposes all materials it finds.
* **QA hooks/contract:** the flyer gains 38 meshes (7+3+9+4+5+5+5) and 5,896
  tris while removing ~30 primitive meshes; it stays multi-mesh (≫6), ≫100
  tris, has 14+ distinct materials (≫3), still mixes `BufferGeometry` with
  `CapsuleGeometry`/`SphereGeometry`/`ConeGeometry`/`BoxGeometry`/`TubeGeometry`
  on the body/wings (≫2 geometry types), and the bbox only grows slightly at
  helmet/boot extremities (still ≫ 0.6 × 0.15 × 0.5).
* **Draw calls:** each `createPilotObject` creates one mesh per used slot
  (3–9 per part). For 6 rivals + player + ghosts this is ~30–35 extra small
  meshes per flyer; if needed, the `harness`/`boot`/`glove` hardware slots
  (`alloy`/`webbing`) can be merged later or pilot meshes can be instanced
  across rivals sharing a livery.
* **Old `/summit-rush/` app:** untouched; the pilot pack is additive under
  `render/assets/models/pilot/` and imports only `../codec.js` and
  `../materials.js`.

## Iteration log (inspected renders → changes)

1. Initial build passed budgets but helmet dome was inside-out, rear fin was
   small, rear vents protruded as spikes (box long-axis was along the surface
   normal), brow ridge and visor frame crossed at the temple corners creating
   cream notches, pack had a floating vent bar, harness D-rings floated, boot
   strap hovered off the instep, and glove knuckles read as four loose boxes.
2. Fixes: per-island outward winding guard; helmet brow pulled inside the
   visor frame envelope and tucked into the dome; visor arc tightened (±52°/±54°)
   with the frame pushed 2 mm outside the lens; fin enlarged; vents re-authored
   as horizontal slats on the real superellipse shell; pack vents placed via
   interpolated shell surface normal; harness pad/D-ring tabs and strap
   geometry refined; boot rebuilt at 11 segments with a ribbon instep strap and
   ribbed sole; glove knuckle plate sculpted as one hugging plate with four
   ridges and a curved wrist strap; removed thin vertex-colour seam masks that
   zig-zagged across decimated triangles; proxy-flyer wing faces triangulated
   and livery tints added to previews.
3. Final renders: clean helmet + visor assembly front/rear, pack detail/strobe
   and canister read, fitted harness visible in belly assembly, boots/gloves
   seated on the proxy flyer. `verify_pilot.mjs` PASS.
