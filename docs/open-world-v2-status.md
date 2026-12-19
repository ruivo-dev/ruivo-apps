# Open-world v2 — status and pickup point

Last updated: 2026-12-19. Written so work can resume on another machine from a
plain `git pull`. Everything below is committed and pushed.

## Live

- **v0.23.0** is live:
  - shipping game at <https://apps.ruivo.dev/lumen-drift/> (unchanged apart
    from the version bump since v0.22.0; verify with
    `curl https://apps.ruivo.dev/lumen-drift/version.js`);
  - open-world **v2 vertical slice** at
    <https://apps.ruivo.dev/lumen-drift-v2/> (experimental, standalone app);
  - portal card for the slice added in `portal/index.html`.

## Open-world wave 1 — merged into `lumen-drift`

All of LD-044…LD-051 are merged (`87380ab`) and marked `done`:

| Item | Artefact |
| --- | --- |
| LD-044 | `docs/open-world-design.md` — numeric design laws + per-ticket build contract |
| LD-045 | `docs/research/open-world-engines.md` — measured benchmark, verdict: **stay on Three.js r187** |
| LD-046/051 | `apps/lumen-drift/terrain2.js` — summit 249u, ceiling 280u, chunked streaming |
| LD-047/050 | flora v2 prototype + `assets/library/` CC0 set |
| LD-048 | `apps/lumen-drift/placement2.js` — hamlet/shrine/flying-house grammar |
| LD-049 | `apps/lumen-drift/explore2.js` — discovery atlas, vistas, routes, postcards |

## Wave 2 — vertical slice landed (LD-052 + LD-054 done)

Merged via `ws36-slice` (`cfd232d` → merge `4621130`):

- **New app `apps/lumen-drift-v2/`**: `main.js`, `index.html`, `models.js`,
  `flora-prototype.js`, `terrain-adapter.js`, `gltf-loader.js` and
  `assets/library/` (CC0, 1.5 MB). Builds to `dist/lumen-drift-v2/`.
- **Terrain/flight**: terrain2 chunked 192u streaming tiles (LOD 24/12/6 segs),
  valley carving, pads flattened into the ground, 280u ceiling, altitude
  camera/fog scaling, thermal columns with lift + particles, soft world rim,
  free flight with hover/brake/boost.
- **Structures**: grammar-placed 6-house Mosslight Hamlet at stage z≈220, mega
  mooring spire with flying house 52u above the pad (tethers, bob/drift) and
  Lantern Shrine; merged opaque + additive glow meshes; hamlet paths.
- **Flora**: LD-047 LOD rings on terrain2, survey shifted to the stage centre,
  score 1,435 instances; library pine LOD0, fern LOD2, moss rock LOD2 (LOD2
  chosen to hold the triangle budget); slope gate compressed ×0.45 for
  terrain2's steep banks.
- **Explore**: explore2 28-entry atlas, first-light discovery goal, optional
  Lantern → Sky-Harbour route, 2D atlas minimap + `M` atlas overlay.
- **Measured budget** (mid tier, SwiftShader, frozen poses): valley 60 calls /
  89k tris; hamlet 53-54 / 69-71k; skyhouse 57-58 / 44-46k; summit 66 / 24k —
  inside the design gate ≤70 calls / ≤250k tris and below the mobile 120k
  tris target; v0.22.0 mobile mid measured 80 calls / 112k tris. Absolute fps
  on a real phone is still unverified (Pi runs SwiftShader).
- **Evidence**: `docs/art/openworld/v2slice-*.png` (roads: valley, hamlet,
  shrine, skyhouse, mooring, summit, thermal, atlas, mobile-valley) and
  `scripts/test-v2.mjs` (headless gate, zero console errors).
- **LD-054**: terrain2 valley mask + sky-anchor queries (`isSkyAnchor`,
  clearance 60u) and the 2D atlas minimap replacement in the v2 slice; no
  `canyonCenter` code in `apps/lumen-drift-v2/`.
- Decision: shipping game stays at `/lumen-drift/` for now; the slice beats it
  on the measurable gates but needs a real-device frame check and LD-053
  polish before cutover.

## Next steps, in order

1. **LD-053** (todo, unclaimed) — flora v3 hero silhouettes + moss-rock
   grounding on terrain2; also fixes flora sampling raw terrain heights vs
   pad-flattened tiles, within the ≤14 flora calls budget.
2. **Real-device frame check** of `/lumen-drift-v2/` at 390×844 mid tier
   (30 fps target) — Pi SwiftShader cannot measure absolute fps.
3. **LD-039** — cloud save auth token + conflict merge (unblocked; LD-038
   deployed).
4. Cutover plan when v2 replaces the shipping game: port meta/online/audio
   and decide how `explore2`'s own storage key relates to old saves.
5. **LD-021** — audio ear pass; needs a human on real speakers.

## Gate to run before any merge

```bash
export PATH=/usr/bin:$PATH           # the ~/.local node shim is broken on the Pi
bash scripts/build.sh
for t in world onboarding meta net terrain2 placement2 explore; do node scripts/test-$t.mjs; done
NODE_PATH=/home/ruivo/workspace/lumen-harness/node_modules node scripts/test-v2.mjs .
node scripts/validate-assets.mjs
NODE_PATH=/home/ruivo/workspace/lumen-harness/node_modules node scripts/smoke.mjs .   # 2-4 min on Pi
```
