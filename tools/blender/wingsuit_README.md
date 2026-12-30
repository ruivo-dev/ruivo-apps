# Wingsuit kit — Blender-authored complete body + wings for the Blood Summit Rush flyer

Blender 5.3.1 headless-authored replacement for **all** procedural wingsuit
body and wing geometry in `apps/blood-summit-rush/render/models.js`: sculpted
torso/pelvis/tail, ribbed neck collar, articulated upper/fore arms with elbow
armour, thighs/shins with knee armour, and 8 character-specific cambered closed
airfoil wing membranes with raised ribs, aero trim, livery tip panels, tip fins,
cell vents and wingtip lights. Built in the same expedition arcade-realism
language as the hero, biome, pilot and CC0 packs: crisp bevels, lofted shells,
smooth weighted normals, vertex-colour shading and near-white livery tint slots.
Combines with the 6-part pilot detail kit (helmet, visor, pack, harness, boots,
gloves) for a fully modelled flyer.

```
tools/blender/
  wingsuit_palette.py          palette/budgets/wing planforms + WINGSUIT slots
  wingsuit_kit.py              Blender builders (loft, subsurf+decimate, weighted
                               normals, vertex colours, multi-slot join, GLB export)
  wingsuit_convert.py          stdlib GLB -> BSM1 base64 JS modules (reuses glb_to_js.py)
  wingsuit_index.template.js   runtime API template (includes mirrorX wing mirroring)
  wingsuit_render_previews.py  Eevee studio renders + full assembled flyer + wing lineup
  verify_wingsuit.mjs          Node contract check + report writer
  wingsuit_build_all.sh        one-command rebuild (build -> convert -> verify -> previews)

apps/blood-summit-rush/render/assets/models/wingsuit/
  index.js                  runtime API (createWingsuitGeometry / createWingsuitObject /
                            createWingsuitMaterial / disposeWingsuitObject /
                            wingsuitModelInfo / wingsuitPackInfo + helpers)
  materials.js              imports base + pilot slots, adds WINGSUIT slots
  models/<name>.js          generated per-part module (manifest + base64 BSM1 primitives)
  src/<name>.glb            exported source GLBs

qa-shots/blender/wingsuit/
  wingsuit_body_core.png, wingsuit_wing_kestrel.png, wingsuit_lineup.png
  wingsuit_full_assembly.png / _top.png / _belly.png / _closeup.png
  verify-report.txt
```

## Regenerate

```bash
tools/blender/wingsuit_build_all.sh          # build -> convert -> verify -> previews
SKIP_PREVIEWS=1 tools/blender/wingsuit_build_all.sh
# single-part iteration:
/opt/homebrew/bin/blender -b --factory-startup --python tools/blender/wingsuit_kit.py -- --only wing_kestrel --verbose
python3 tools/blender/wingsuit_convert.py
node tools/blender/verify_wingsuit.mjs
/opt/homebrew/bin/blender -b --factory-startup --python tools/blender/wingsuit_render_previews.py
```

Coordinates are glTF/Three (+X right, +Y up, -Z forward, belly -Y) in
**flyer group-local units** (the game's `group.scale = 1.72` applies on top).

## Measured pack (`verify_wingsuit.mjs`)

**10,918 tris · 10,165 verts · 247.4 KB base64 payload** (274.1 KB on-disk JS
including manifests/index/materials; budgets 12,000 tris / 320 KB). All parts
watertight (0 open edges, every welded component positive signed volume), 0
degenerate triangles, finite bounds, unit normals, colours in range.

| Model | Tris | Slots | Pivot / attach |
| --- | ---: | --- | --- |
| `body_core` | 1238 | 6 | group origin; torso + pelvis + tail fairing + shoulder cowls |
| `body_neck` | 466 | 3 | under `head` at `(0, -0.005, 0.13)` |
| `body_upper_arm` | 510 | 4 | canonical +Y length 0.5; shoulder → elbow, `scale.y = len / 0.5` |
| `body_forearm` | 316 | 3 | canonical +Y length 0.5; under `fore`, elbow → wrist |
| `body_thigh` | 382 | 3 | under `leg` at origin; +Z toward knee, includes knee armour |
| `body_shin` | 314 | 3 | under `shin` at origin; +Z toward ankle, boot at `(0, -0.005, 0.25)` |
| `wing_<character>` × 8 | 890–1046 | 5 | under `wing` at `(side * 0.19, 0.055, -0.24)`; `mirrorX: true` for left |

## Material slots (`wingsuit/materials.js`)

Reuses base (`../materials.js`) + pilot (`../pilot/materials.js`) hardware slots
(`webbing`, `alloy`, `rubberGrip`) and adds 7 wingsuit slots. All near-white
livery bases are tinted per flyer in `createFlyerModel`:

| Slot | Livery tint |
| --- | --- |
| `wingsuitSuit` | `c.suit` |
| `wingsuitDark` | `shadeColor(c.suit, 0.62)` |
| `wingsuitAccent` | `c.accent` |
| `wingsuitMembrane` | `c.membrane` (+ faint emissive, DoubleSide) |
| `wingsuitSeam` | `shadeColor(c.membrane, 0.62)` (DoubleSide) |
| `wingsuitTrim` | `mix(accent, 0x101418, 0.25)` |
| `wingsuitGlow` | fixed cool-white emissive, pulses with pack strobe |

## Runtime API (`wingsuit/index.js`)

```js
import {
  listWingsuitModels, wingsuitModelInfo, wingsuitPackInfo, createWingsuitGeometry,
  createWingsuitObject, createWingsuitMaterial, disposeWingsuitObject,
  disposeWingsuitGeometry, WINGSUIT_LIVERY_SLOTS,
} from "./assets/models/wingsuit/index.js";
```

`createWingsuitObject(name, { materials, mirrorX, tint, ... })` returns one
`THREE.Group` with one `Mesh` per material slot; `userData.model` /
`userData.slot` identify each part for QA. `mirrorX: true` mirrors the
right-authored wing geometry across X with corrected triangle winding, so both
wings share one compact payload with no negative-scale transforms.

`disposeFlyerModel` → `disposeTree(group)` deduplicates and disposes all
wingsuit + pilot geometries and materials; per-flyer material maps are kept
local to `createFlyerModel` so shared hardware slots are never double-disposed.

## Verification

- `node tools/blender/verify_wingsuit.mjs` → PASS (14 parts, watertight, mirrorX winding check, tint overrides).
- `NODE_PATH=... node scripts/test-blood-summit.mjs . --shots` → **87/87** (added check: 12 wingsuit models on player flyer, 0 primitive body/wing geometries).
- `NODE_PATH=... node scripts/test-summit.mjs` → **71/71** (old app untouched).
- Desktop 1280×720: 60 fps, 294–324 calls / 610k–714k tris.
- Mobile 390×844: 60 fps at 1.25× quality, 279–312 calls / 677k–713k tris.
