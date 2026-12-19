# SKYBOUND — CC0 / free-commercial asset research (SB-008)

Status: research only, 2026-12-19, branch `sb8-assets`. **No assets downloaded into
this repo and nothing committed but this report.** License pages below were actually
fetched on 2026-12-19 (method given per source); quotes are from the fetched text.

## Recommendation (TL;DR)

**Keep the procedural hero and the procedural instanced city. Do not swap either
for a downloaded model in the first shipped build.**

- The hero's core feel is a verlet cape (8×6 cloth grid, wind from velocity) plus
  limbs that trail/lean/kick on a spring-damper flight model
  (`docs/skybound-design.md`, SB-002). Every CC0 hero candidate below is a rigged
  humanoid mesh with baked locomotion clips — none ships a cape with cloth physics,
  and none ships a verified *flying* cycle. Swapping buys a prettier idle pose and
  costs: vendored `GLTFLoader` + `AnimationMixer`, a retarget/custom flying pose,
  shoulder-tuning for a procedural cape anyway, and decimation of a 13k-tri model
  to fit a ~1-2k-tri budget — for a character that fills a small part of a chase view.
- The city is instanced boxes whose AABBs *are* the colliders
  (`world.collideSphere`, towers/ground only) and whose emissive windows/canvas
  textures are the neon look. Downloaded buildings (Kenney/Quaternius) are
  flat-coloured or PBR-textured street-level pieces; instancing them means
  extracting geometry, discarding materials, and re-deriving AABB footprints —
  i.e. re-building the tower system around someone else's silhouettes.
- **Optional trial, only if SB-002's procedural hero reads badly in screenshots:**
  timeboxed experiment-branch trial of candidate H1 (Quaternius Superhero) slimmed
  to one decimated GLB with flat materials + the same procedural cape. See §7.
- Sky: keep the procedural gradient sky. One optional add-on scored well:
  Poly Haven *Kloppenheim 06 (Pure Sky)* at **1k HDR = 1,173,154 bytes** for
  `scene.environment` reflections only (§4).

If the orchestrator overrides and wants a downloaded hero anyway, H1 < H3 < H2 ≪ H4.

## 1. What Skybound actually needs (constraints used for scoring)

From `docs/skybound-design.md` and the SB-001..005 stubs on this branch:

| Need | Detail |
|---|---|
| Hero | ~1.8 u kid, capsule+radius-0.9 sphere collision, arms trail, legs kick when idle, lean into accel, **verlet cape 8×6**, dash snap. Target: readable at chase-camera distance, 60 fps mid-phone. |
| City | Canyon of instanced towers in 220×220×90 bounds; colliders are AABBs; smashable billboards/crates are separate; neon emissive look, flat colours. |
| Sky/light | Stylised neon dusk; fog hides far field. No photoreal requirement. |
| Engine | Three.js **0.187.0**, single vendored `apps/skybound/three.module.min.js`, zero npm/build, ES modules with relative imports only. **No `GLTFLoader` is vendored** (only file in `apps/skybound/` besides game code is `three.module.min.js`). |
| Budgets (proposed, §6) | Hero ≤ a few k tris (single instance), each tower type ≤ ~1k tris instanced, ≤1024px textures, whole added library ≤ ~3 MB — mirroring LD-050. |

## 2. Hero shortlist (≤5, all CC0 with direct proof)

Fetched 2026-12-19. "Proof" = the exact page that states the license, fetched this
session — not a secondary blog. Poly counts/sizes are author-stated or itch-listed
where marked; anything marked *unverified* was not measured from a file (no
downloads in this research pass).

### H1 — Quaternius Universal Base Characters (Superhero M/F) — best downloaded fit

- **Source / proof:** https://quaternius.com/packs/universalbasecharacters.html
  (HTTP 200 via curl+webfetch). Header: `License CC0` → creativecommons.org/publicdomain/zero/1.0/.
  Body: *"6 game-ready character models in Superhero, Regular, and Teen proportions
  (male and female)… Humanoid Rig… **Free to use in personal, educational and
  commercial projects. (CC0 License)** … .FBX and .glTF formats"*. Mirror:
  https://quaternius.itch.io/universal-base-characters ("Creative Commons Zero v1.0
  Universal" in page metadata, fetched HTTP 200).
- **Fit:** the only candidate that is literally a superhero-proportioned kid-able
  base on a humanoid rig, in glTF, CC0. 20 hairstyles included — all but one would
  be deleted. **No cape, no flight.**
- **Body:** author-stated *"Average 13k triangle count"* — 6–10× the proposed hero
  budget; needs offline decimation + vertex-colour/flat re-skin. Textured (small atlas).
- **Size:** itch lists the free zip at **122 MB** (fetched 2026-12-19) — the whole
  pack (6 bases + hair + textures, all formats). Only one GLB would survive slimming.
  Note the pack's *"a portion of the kit is completely free"* wording: the free
  standard zip is the CC0 one per the page header/features; re-confirm its file list
  at download time before committing anything (orchestrator gate, §6).
- **Animation:** none in-pack. Compatible with Quaternius Universal Animation
  Library (UAL, CC0, https://quaternius.itch.io/universal-animation-library — fetched;
  "120+ animations", free zip listed 15 MB). **No flying clip was found** in the
  fetched UAL description (it lists locomotion/sprint/crawl/swim/sit/death); a
  superman pose would be custom-keyed or a rotated swim clip. UAL ≠ free in the
  pack: 2nd zip/driver needed.

### H2 — Quaternius Ultimate Animated Character Pack — older, conversion cost

- **Source / proof:** https://quaternius.com/packs/ultimatedanimatedcharacter.html
  (HTTP 200). Header `License CC0`; body: *"50+ different animated characters, with
  many animations! All in FBX, OBJ and Blend formats, free to use in personal and
  commercial projects."* (Nov 2019, 52 models icon.)
- **Fit:** many characters incl. hero types with baked clips (per-character clip
  lists online are secondary — *unverified* here). Current page lists **FBX/OBJ/Blend
  only, no glTF** — using it in Three means a Blender FBX→glTF + retarget pass.
- **Body/size:** *unverified* from a file this pass (secondary listings claim
  ~1–9.8k tris/character — do not budget on that). Strictly dominated by H1 unless a
  specific character's silhouette is wanted.

### H3 — KayKit Character Pack: Adventurers (Mage/Rogue) — small, rigged, wrong genre

- **Source / proof:** https://kaylousberg.itch.io/kaykit-adventurers (HTTP 200).
  *"**Free for personal and commercial use**, no attribution required. (CC0
  Licensed)… Included files are .FBX, .GLTF"*; itch metadata: *"Asset license:
  Creative Commons Zero v1.0 Universal"*. Free tier = 5 of 8 characters.
- **Fit:** fully rigged + animated, single 1024² gradient atlas (author says it
  "can be downsampled to 128×128"). The **Mage has a static cape mesh** — the only
  candidate with any cape, but it's skinned cloth, not verlet; the hat/staff/book
  and fantasy outfits would be stripped and re-skinned to a kid silhouette anyway.
- **Body/size:** itch lists **Free 2.0 zip = 12 MB** (fetched 2026-12-19). Per-model
  tri counts *unverified* (author: "low poly optimized… mobile"). Its rig
  (Rig_Medium) does **not** share clips with H1/UAL without retarget.
- Companion animation pack (separate download, CC0, GLTF, listed 14 MB):
  https://kaylousberg.itch.io/kaykit-character-animations — basic locomotion, again
  no flight cycle found in the fetched text.

### H4 — Kenney Space Kit astronaut — static prop, not a character system

- **Source / proof:** https://kenney.nl/assets/space-kit (HTTP 200 via webfetch;
  plain curl gets a 403 bot wall — use a browser UA). Page header: *"CC0 License —
  150 assets"*, released 2020-08-27.
- **Fit:** astronaut figures are static low-poly props (`character` category
  mirrors list Astronaut A/B as single GLBs, CC0-1.0). No rig, no clips: limbs
  would have to be cut into procedural pivots — at which point the procedural
  hero (SB-002) is already that, with better proportions. A recoloured astronaut
  reads "space tourist", not "kid with rocket-cape".
- **Body/size:** *unverified* (Kenney's signed download endpoint returns a bot-wall
  to curl/HEAD this session; a browser download works). Kenney kits ship
  `Models/GLTF format/*.glb` — verified for the Nature Kit in LD-050's manifest,
  *assumed, to confirm at download* for this kit.

### H5 — Poly Pizza individual models — aggregator, per-file burden (not recommended)

- https://poly.pizza (search `Superhero`, fetched 2026-12-19) returned 9 results,
  mostly paid-store bundles (e.g. Synty POLYGON Kids) and costume bundles — **no
  clean single CC0 caped hero surfaced**. Poly Pizza's licence is *per model*
  (CC0 **or** CC-BY 3.0 varies by file/author), so every file needs its own proof
  page + credit list if CC-BY. Fine for one-off props; wrong shape for the hero.

**Rejected for the hero:** Adobe Mixamo (no CC0/redistribution grant — its terms
allow use in rendered projects, not shipping the rigged assets as game files; do
not cite as CC0), Ready Player Me (avatar-service ToS, not a downloadable CC0
mesh), Synty POLYGON packs (paid), Sketchfab Downloadable store (per-model
licences, mostly CC-BY with attribution + non-redistribution nuances — usable
only file-by-file, nothing verified this pass).

## 3. City assets

### C1 — Kenney City Kit (Commercial) — the only downloaded-city option worth slimming

- **Proof:** https://kenney.nl/assets/city-kit-commercial (HTTP 200 via webfetch).
  *"CC0 License — 50 assets"*, **v2.1, 2025-07-21**, tags city/skyscraper/building.
  Family: Suburban (40), Industrial (40), Roads (90) — same CC0 header pattern
  (Suburban/Roads/Industrial pages returned in search + fetched Roads/Industrial
  headers same session; spot-check before any download).
- **Fit:** flat-colour low-poly towers/skyscrapers — closest style match to
  Skybound's neon-flat canyon. Still: no emissive window plan, fixed footprints.
- **Body/size:** *unverified this pass* (bot-walled signed endpoint, see H4).
  LD-050 precedent: Kenney Nature Kit zip = 10,537,521 B with per-model GLBs of
  80–204 tris — expect single-digit MB for the kit and a few hundred tris/building,
  **but measure after an orchestrator-approved download; do not budget on analogy**.
- **Use if adopted:** extract ≤6 tower GLBs → bake LODs → `InstancedMesh` per type
  → collider AABB = footprint×height (not mesh bounds) → canvas/emissive window
  texture overlay. Roads/Industrial only as ground dressing.

### C2 — Quaternius Downtown City MegaKit — CC0 but wrong scale/style for us

- **Proof:** https://quaternius.com/packs/downtowncitymegakit.html (HTTP 200).
  *"300+ unique models… **Free to use in personal, educational and commercial
  projects. (CC0 License)**"*, glTF+FBX+Blend, 315-model icon. Boston/NYC-style
  blocks with shared *optimized texture sets*; the fake-window-interior shader and
  custom collisions are **Source (paid)** features — the free glTFs are plain
  textured pieces.
- **Size (fetched itch listing): free zip 223 MB** (Source zip 918 MB). That alone
  breaks any LD-050-style originals budget (15 MB) by 15×, for street-level pieces
  whose texture atlases we'd discard for the neon look. **Rejected** unless the
  art direction pivots photoreal — it shouldn't.

### C3 — Poly Haven "Modular Urban Apartments Facade" — photoreal façade, texture blow-up

- **Proof/API (fetched 2026-12-19):** https://polyhaven.com/license — *"Our assets
  are all licensed as CC0… You can use our assets for any purpose, including
  commercial work… redistribute them"*. Asset `modular_urban_apartments_facade`
  (author James Ray Cock) via `https://api.polyhaven.com/info/modular_urban_apartments_facade`
  and `/files/…` (HTTP 200).
- **Numbers from the API:** glTF JSON alone **270,799 B**, plus a full PBR stack
  (plaster/trim/objects × diffuse/normal/rough/arm/AO/metal/alpha/emissive) where
  each 1k JPG map is ~0.5–1.1 MB — dozens of maps to ship ≥ several MB of textures
  for *one façade*, in a scanned-photoreal style that fights the neon-flat look.
  **Rejected as geometry;** Poly Haven's value to Skybound is HDRIs/textures (§4),
  where its ≤1k diffuse-only rule fits LD-050.

### C4 — Keep procedural (recommended)

Instanced boxes + canvas window textures + AABB colliders is already the design
(SB-003). It gives: seed-varied canyon layout, collider==mesh by construction,
emissive windows for near-miss readability, ~zero download/licence surface, and
trivial density/perf control on mobile. Downloaded towers only win if SB-003's
silhouettes photograph badly — then C1-slimmed is the fallback, not a swap.

## 4. Sky / HDRI / textures

- **Procedural gradient + fog (recommended default):** matches neon dusk, zero
  bytes, zero PMREM cost, and SB-001's chase camera never needs image-based light.
- **Optional — Poly Haven Kloppenheim 06 (Pure Sky), CC0**
  (https://polyhaven.com/license; API `info/kloppenheim_06_puresky` HTTP 200,
  authors Greg Zaal / Jarod Guest; categories include sunset/sunrise, pure skies).
  Exact sizes from `https://api.polyhaven.com/files/kloppenheim_06_puresky`:

  | Res | HDR (B) | EXR (B) |
  |---|---:|---:|
  | **1k** | **1,173,154** | 5,372,679 |
  | 2k | 4,434,394 | 19,611,872 |
  | 4k | 17,385,661 | 73,949,801 |

  Use case: `PMREMGenerator.fromEquirectangular` 1k HDR → `scene.environment`
  only (reflections on hero/rings), keep procedural sky as background. Tonemapped
  JPG previews also exist in the API if a cheap background is ever wanted.
- **ambientCG (CC0)** — proof https://docs.ambientcg.com/license (HTTP 200):
  *"All ambientCG assets are provided under the Creative Commons CC0 1.0 Universal
  License… include the raw files in your project, for example a video game."*
  Example checked: DaySkyHDRI020A (HTTP 200) lists 1K `.zip` **3 MB** … 16K 458 MB,
  tags Cloud/Overcast/Storm — overcast, wrong mood; EveningSkyHDRI019A similarly
  1K 3 MB. ambientCG is the better CC0 source if a specific *texture* (asphalt,
  paving) is ever needed at ≤1k diffuse-only; for Skybound's sky, Poly Haven's
  pure-sunset HDRI fits better and is smaller.
- Kenney **Skyboxes** (space-series, CC0) exist per the Kenney assets index —
  flat gradient cubes; equivalent to the procedural sky, no advantage.

## 5. Three.js 0.187 GLTF loading notes (SB-001/SB-002 interface points)

1. **Loader not vendored.** `apps/skybound/` ships only `three.module.min.js`
   (0.187.0 core). `examples/jsm/loaders/GLTFLoader.js` from the same three
   version imports the bare `three` specifier + `../utils/BufferGeometryUtils.js`.
   Options, cheapest first: (a) vendor those two files and rewrite imports to
   relative paths (consistent with `hero.js`'s `from "./three.module.min.js"`);
   (b) add an importmap in `index.html` (SB-001 owns that file — contract change,
   report first); (c) LD-050's minimal `experiments/flora/gltf-loader.js` —
   **insufficient here**: it loads static merged geometry + diffuse only, no
   skins, morphs, or `AnimationClip`s, so it cannot drive a rigged hero, though
   it *would* suffice for baked-static city pieces.
2. **Animation:** rigged GLTF → `AnimationMixer` + `SkeletonUtils.clone()` (also
   in examples/jsm) per hero/drone instance; clips are baked root-motion travel —
   **zero the root motion** and drive position from Skybound's own flight model
   (`hero.position/velocity`), or flight and clip will fight. No flying clip
   exists in H1/UAL or H3 packs as fetched — budget a custom pose.
3. **Compression:** avoid Draco (extra wasm decoder + per-file cost). If a GLB
   must shrink, use meshoptimizer (`EXT_meshopt_compression`, single-file JS
   decoder) — or simply decimate (better: fewer tris *and* no decoder).
4. **Materials:** r152+ defaults (sRGB output, physically-correct lights) — downloaded
   PBR maps will look washed under the neon setup. Plan to override with
   `MeshStandardMaterial` flat colours + emissive canvas windows; drop
   normal/roughness/AO maps (LD-050 rule) except one ≤1024 diffuse if kept at all.
5. **Scale/axes:** glTF is Y-up/metres — good — but normalize anyway: hero to
   ~1.8 u centred at capsule centre (collision radius 0.9 already defined),
   towers grounded y=0 with footprint recorded for AABBs. Quaternius/KayKit rigs
   have different proportions/bone names — never mix H1 body + H3 clips.
6. **Perf:** one 13k-tri hero is fine; 300+ textured city pieces as individual
   meshes are not (draw calls + texture memory on mid phones). City adoption
   *requires* the offline merge/instance bake in §6 — there is no runtime shortcut
   compatible with the 60 fps target.

## 6. Cleanup / LOD pipeline (mirroring LD-050)

LD-050's shipped pattern (`assets/library/MANIFEST.md`, `scripts/clean-assets.py`,
`scripts/validate-assets.mjs`): untouched originals in `assets/originals/` under a
15 MB zip budget; cleaned `assets/library/<id>/` with `LOD0/1/2.gltf`+`.bin`
(strictly decreasing tris), ≤1 diffuse ≤1024², y=0 grounded normalised scale,
per-asset `LICENSE.md` (source URL, author, licence-page URL, fetched date,
modifications), machine-readable JSON manifest, validator enforcing budgets.
Skybound adaptation (new item, only on orchestrator approval — **not** part of SB-008):

- **Slim-first originals rule:** pack zips H1 (122 MB) / C2 (223 MB) cannot enter
  `originals/` under a 15 MB cap. Either (a) keep only the extracted single GLB +
  `LICENSE.txt` from the pack as the "original" (hash it), discarding the rest of
  the zip, or (b) raise the originals budget for a separate `assets/skybound/`
  library and say so in its manifest. Prefer (a) — small, reviewable diffs.
- **Budgets:** hero LOD0 ≤ 3,000 tris after decimation (cap, not target — H1
  starts at ~13k), city piece ≤ 1,000 tris LOD0 instanced, textures ≤1×1024²
  diffuse (hero atlas downsampled per KayKit-style guidance; city: canvas
  windows, no photo maps), cleaned library total ≤ 3 MB, originals ≤ 15 MB.
- **Steps per asset:** record provenance → extract GLB → decimate LOD0/1/2
  (e.g. Blender/`gltfpack`/`clean-assets.py` pattern) → strip animations except
  baked idle limbs if used → recolour to Skybound palette + emissive windows →
  ground/centre/normalize → write `LICENSE.md` with *this report's* fetched
  proof URLs + fetch date → manifest JSON → `validate-assets.mjs` run →
  screenshot in `apps/skybound/` before merge. Nothing ships on a secondary
  listing's licence claim (the H5/Poly Pizza and Mixamo traps, §2).

## 7. Keep-procedural vs swap — decision

| Criterion | Procedural (recommended) | Downloaded hero (H1) | Downloaded city (C1) |
|---|---|---|---|
| Cape feel (core mechanic) | Verlet cloth native | Still needs procedural cape fitted to shoulders | n/a |
| Flight animation | Spring-damper + procedural limbs (SB-002 design) | No flying clip in UAL; custom pose + root-motion surgery | n/a |
| Visual fit | Neon-flat kid, matches rings/billboards | 13k-tri textured adult superhero; decimate + reskin to converge on procedural look | Flat-colour towers fit; windows still custom |
| Load/perf risk | Zero (no loader, no fetch) | Vendored GLTFLoader + mixer + 122 MB pack slimmed to 1 GLB | Instancing bake required; collider regen |
| Licence surface | None | CC0, proof fetched (re-confirm free-zip contents at download) | CC0, proof fetched; zip size unmeasured |
| Reversibility | — | High (single mesh swap behind `hero.group`) | Medium (world layout/colliders) |

**Verdict:** keep procedural hero + procedural city for the ship build. The only
downloaded asset worth pre-approving is the optional 1k Poly Haven HDRI for
environment reflections (1.17 MB, CC0, exact size verified). If SB-002's hero
fails its screenshot review, run the H1 timebox experiment (one GLB, decimated,
flat, procedural cape, experiment branch) rather than committing the pack.

## 8. Verification log (2026-12-19)

Fetched HTTP 200 this session: quaternius.com (UBC, Ultimate Animated, Downtown
MegaKit), polyhaven.com/license + `api.polyhaven.com/info|files` for
`kloppenheim_06_puresky` & `modular_urban_apartments_facade`, docs.ambientcg.com/license
+ ambientcg.com asset pages (DaySkyHDRI020A, EveningSkyHDRI019A),
kaylousberg.itch.io (Adventurers 12 MB free zip; Character Animations 14 MB),
quaternius.itch.io (UBC 122 MB, Downtown 223 MB, UAL 15 MB free zip — itch
download listings), kenney.nl asset pages via webfetch (City Kit Commercial,
Space Kit). **Not** verified from files: Kenney kit zip sizes/tri counts
(signed-download bot wall to curl/HEAD — browser works), Quaternius/KayKit
per-model tri counts beyond author text, Poly Pizza per-model licences.
Licence-proof expiry note (LD-050 precedent): re-fetch proof pages if/when any
asset is actually downloaded.

## Follow-ups (not SB-008)

- SB-002 screenshot gate decides the H1 timebox trial; SB-003 decides C1 vs
  procedural silhouettes. Both are contract touches on files SB-008 must not edit.
- If a trial is approved: new backlog item for the §6 slimming pipeline +
  vendored GLTFLoader decision (§5.1) with SB-001.
- Optional: ambientCG ≤1k asphalt/paving diffuse for street dressing (CC0,
  proof above) — only if the ground plane needs texture; canvas noise may do.
