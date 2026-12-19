# Open-world v2 — status and pickup point

Last updated: 2026-12-19. Written so work can resume on another machine from a
plain `git pull`. Everything below is committed and pushed.

## Live

- **v0.32.0** is live:
  - shipping game at <https://apps.ruivo.dev/lumen-drift/> (LD-063 PC-quality
    pass on the v2 slice; LD-060 reporting; verify with
    `curl https://apps.ruivo.dev/lumen-drift/version.js`);
  - open-world **v2 vertical slice** at
    <https://apps.ruivo.dev/lumen-drift-v2/> (experimental, standalone app);
  - portal card for the slice in `portal/index.html`.

## Completed waves

### Wave 1 — LD-044…LD-051 (merged `87380ab`)

| Item | Artefact |
| --- | --- |
| LD-044 | `docs/open-world-design.md` — numeric design laws + per-ticket build contract |
| LD-045 | `docs/research/open-world-engines.md` — measured benchmark, verdict: **stay on Three.js r187** |
| LD-046/051 | `apps/lumen-drift/terrain2.js` — summit 249u, ceiling 280u, chunked streaming |
| LD-047/050 | flora v2 prototype + `assets/library/` CC0 set |
| LD-048 | `apps/lumen-drift/placement2.js` — hamlet/shrine/flying-house grammar |
| LD-049 | `apps/lumen-drift/explore2.js` — discovery atlas, vistas, routes, postcards |

### Wave 2 — vertical slice (LD-052 + LD-054, merged `4621130`, v0.23.0)

- **New app `apps/lumen-drift-v2/`**: `main.js`, `index.html`, `models.js`,
  `flora-prototype.js`, `terrain-adapter.js`, `gltf-loader.js` and
  `assets/library/` (CC0, 1.3 MB). Builds to `dist/lumen-drift-v2/`.
- **Terrain/flight**: terrain2 chunked 192u streaming tiles (LOD 24/12/6 segs),
  valley carving, pads flattened into the ground, 280u ceiling, altitude
  camera/fog scaling, thermal columns with lift + particles, soft world rim,
  free flight with hover/brake/boost.
- **Structures**: grammar-placed 6-house Mosslight Hamlet at stage z≈220, mega
  mooring spire with flying house 52u above the pad (tethers, bob/drift) and
  Lantern Shrine; merged opaque + additive glow meshes; hamlet paths.
- **Explore**: explore2 28-entry atlas, first-light discovery goal, optional
  Lantern → Sky-Harbour route, 2D atlas minimap + `M` atlas overlay.
- **LD-054**: terrain2 valley mask + sky-anchor queries (`isSkyAnchor`,
  clearance 60u); the slice minimap is the explore2 2D atlas (no
  `canyonCenter`/z-bucket code in `apps/lumen-drift-v2/`).

### Wave 3 — flora v3 polish (LD-053, merged `6ee5ab2`, v0.24.0)

- **Hero silhouettes fixed + upgraded** (`experiments/flora/prototype.js` and
  `apps/lumen-drift-v2/flora-prototype.js`):
  - mid-ring crossed cards now scale by `def.height * inst.scale` (they were
    ~1u tall, so 150m heroes disappeared into fog) and use 3 planes (6 tris);
  - `drawPineCard` paints seven layered asymmetric bough clusters,
    `drawParasolCard` adds two offset canopy clusters;
  - mossPine's Kenney library mesh gets five lobed, vertex-coloured boughs
    merged at load (204 → 524 tris, still one draw call). Card-overlay idea
    was dropped to keep flora at ≤14 draw calls.
- **Grounding**:
  - `seatProp()` samples the footprint (8 rim + 4 inner points) and seats at
    the lowest terrain sample minus `sink`;
  - `stats().grounding` independent dense audit (12 rim + 6 inner + centre):
    1,821 prototype props, max float **-0.0101u**, max embed beyond sink
    **+0.0061u**; mossRock max float -0.1317u / +0.0214u;
  - v2 slice uses pad-blended `groundAt` as flora `heightAt` and excludes pads
    with a 4.0u margin (2.2u blend + 1.6u max footprint): 1,435 props, min pad
    gap 3.59u, zero pad-blend overlap, zero raw-terrain2 mismatches.
- **Evidence**: `docs/art/openworld/flora-v3-{parasolTree,mossPine,fernCrown}-{50m,150m}.png`
  (regenerate with `node scripts/test-flora.mjs --silhouettes docs/art/openworld`)
  and refreshed `v2slice-*.png` from `node scripts/test-v2.mjs . --shots`.
- **Tests**: `scripts/test-flora.mjs` asserts grounding, ≤14 flora calls and
  ≤120k scene tris; `scripts/test-v2.mjs` asserts the grounding audit,
  pad-blend clearance and raw-terrain agreement.

### Measured budget (v0.24.0, mid tier, SwiftShader, frozen poses)

| View | Draw calls | Triangles |
| --- | ---: | ---: |
| valley | 60 | 94,552 |
| hamlet | 54 | 77,336 |
| shrine | 57 | 32,698 |
| skyhouse | 58 | 54,804 |
| mooring | 55 | 74,636 |
| summit | 66 | 23,806 |
| thermal | 54 | 29,370 |
| mobile valley (390×844) | 60 | 94,552 |
| mobile hamlet | 53 | 75,048 |
| mobile skyhouse | 57 | 52,516 |

All within the slice gate (≤70 calls, ≤250k tris) and the 120k mobile tris
target; flora draw calls stay 14 (7 near + 6 mid + 1 far points in wide views).
Absolute fps on a real phone remains unverified (Pi runs SwiftShader) → LD-055.

### Wave 4 — cloud save auth + merge (LD-039, merged `769e412`, v0.25.0)

- Backend (`pi4-homelab` `4b2cc40`, live): migration `003_save_auth`
  (`token_hash`, `recovery_hash`, CAS `revision`), token issued on first
  save, 401 without `x-save-token`, legacy rows claimable, `POST
  /api/save/:id/recover` rotates the token from the blob's `cloudRecovery`,
  stale `x-save-revision` GETs 409, CORS updated.
- Client: token/revision persistence, recovery-and-retry on 401, merge on GET
  and 409 pull-merge-retry on PUT; `mergeSaves` unions unlocks/regions, maxes
  wallets/counters/odometer, keeps the newer loadout and unknown keys.
- Tests: backend `npm test` 30 pass; live curl + client integration checks;
  `test-meta`, `test-net` (new auth/recovery/merge/409 cases) and full gate
  pass.

### Wave 5 — save data controls (LD-057, merged `3cb927f`, v0.26.0)

- Backend (`pi4-homelab` `57c8339`, live): authenticated
  `DELETE /api/save/:profileId` (401 without token, 404 missing, removes row +
  hashes), CORS allows DELETE, `deleteSave` store method, tests for auth/
  missing/legacy claim/cors and fake store.
- Client: hangar "Save data" row - Export save (JSON backup of local blob
  including `cloudRecovery`) and two-step Delete cloud save (remote only;
  clears token/revision, no immediate re-push, next change creates fresh cloud
  save + token; 401 recover-and-retry, 404 missing, offline no-op); local
  meta/controls untouched.
- Tests: `test-net` new delete/backup/recovery/offline/404 cases; `smoke`
  drives hangar buttons + download + offline confirm; live Node integration
  verified delete/recover/recreate. Docs updated.

### Wave 6 — ghost moderation + expiry (LD-059, merged `3c79005`, v0.27.0)

- Backend (`pi4-homelab` `e86e545`, live): `api/src/ghost-policy.js`
  (14-day retention, 25 per seed, 500 global), migration `004_ghost_expiry`,
  `pruneGhosts` on read/write in `listGhosts`/`addGhost`, clock-driven prune.
- Moderation: blocklist with leetspeak/separator handling in `validation.js`
  for leaderboard/ghost names and save display-name fields (`400 name
  contains blocked language`); ordinary names remain valid.
- Tests: backend 34 cases (31 pass, 3 Postgres-gated skips) covering expiry
  boundary, per-seed cap, moderation and CORS/auth; `test-net` covers
  empty/404 ghost fallback and rejected-post retry; live curl checks +
  migration applied; full release gate passes.

### Wave 7 — accounts and cross-device saves (LD-058, merged `0c74711`, v0.28.0)

- Backend (`pi4-homelab` `48bc0ea`, live): `api/src/account-auth.js`
  (scrypt password hashes, hashed session tokens, `x-account-token`,
  20-session cap), migration `005_accounts`, `/api/account/*` routes,
  account-aware save GET/PUT/DELETE/create, CORS for the account header;
  linked saves require the owning account session and refuse recovery.
- Client: account session in `lumen-drift:account:v1`; hangar Account row
  with inline sign-in/registration, account save list/restore, sign out and
  two-step revoke; sign-in elsewhere restores the newest (or chosen) save,
  merges with `mergeSaves` and pushes the merged blob once.
- Tests: backend `npm test` 40 cases all pass with Postgres (throwaway
  container); `test-net` covers register/link/login/restore/merge/explicit
  pick/logout/revoke/expired/offline/account-scoped delete; smoke covers the
  offline account form; live curl account flow passed on api.ruivo.dev.

### Wave 8 — living world (LD-061, v0.29.0)

- **New `apps/lumen-drift-v2/wonder.js`**: one sky dome shader (gradient, sun
  disk + halo on the directional light's direction, 3-octave FBM cloud banks,
  dusk stars, lightning flash term); slow day cycle (`?day=0..1`,
  `?cycle=off`) driving sky colours, sun/hemisphere intensity and fog colour;
  weather machine (`?weather=clear|breeze|rain|storm`) blending cloud, wind
  and rain; rain as one `LineSegments` pool wrapped around the camera; wind
  gust consumed by `stepFlight`; instanced birds with a vertex-shader wing
  flap; night fireflies.
- **Budget**: at most +3 draw calls (birds always, rain/fireflies only when
  active). `test-v2` asserts birds per view, storm rain/wind, midnight stars
  and fireflies, and the ≤70-call budget in all states (storm 63, night 57,
  summit in rain 69); refreshed `v2slice-*.png`.
- Reference ideas (not code) from the MengTo agent-skills library: shared sun
  direction across sky/light, continuous day/night weights with usable night
  ambient, bounded faded particle volumes, and the silhouette-first VFX pass
  order.

### Wave 9 — render quality (LD-062, v0.30.0)

- **Water** (`apps/lumen-drift-v2/water.js`): one `ShaderMaterial` plane -
  per-pixel analytic wave normals with per-wave footprint fade, Schlick
  fresnel into the sky gradient, sun glitter on the shared sun direction,
  rain rings, stylised reflection tint and scene fog.
- **Terrain**: fragment detail on the existing standard material (fbm grain,
  slow hue patches, slope rock, wet band + lower roughness at the bank);
  region tint softened to 0.3.
- **Grading + shadows**: `NeutralToneMapping` consistently applied to sky,
  terrain and water; 1024² sun shadow map (one extra call for the merged
  structure mesh) with terrain receiving; instanced contact blobs for pads and
  ship.
- **Budget**: valley 63, hamlet 57, storm summit 70, night 57 calls; refreshed
  `v2slice-*.png`.

### Wave 10 — PC quality (LD-063, v0.32.0)

- Desktop-first profiles (low/mid/high/ultra; default high at ≥900 px wide)
  with DPR 2 and 2048² shadows; `test-v2` pins mid so the slice gate stays
  deterministic.
- `post.js` hand-rolled chain: scene target → bright pass → separable blur →
  composite (bloom, filmic shoulder, saturation, split-tone, vignette); linear
  target, one sRGB encode, no double tone mapping.
- Adaptive resolution and one-shot shadow updates; terrain normal relief from
  the baked detail texture; richer ship model with a desktop sun shadow.
- Evidence: `test-v2` green; desktop shot harness green with post (69 calls,
  108.8k tris at 1280×800).

## Next steps, in order

1. **LD-055** (todo) — real-device 390×844 mid-tier frame check of
   `/lumen-drift-v2/` (30 fps target; needs a physical phone / the user).
2. **LD-056** (todo) — v2 cutover: port meta/online/audio layers, reconcile
   `lumen-drift:explore2:v1` with legacy saves, keep rollback. Do after LD-055.
3. **LD-021** (todo) — audio ear pass; needs a human on real speakers.

## Gate to run before any merge

```bash
export PATH=/usr/bin:$PATH           # the ~/.local node shim is broken on the Pi
bash scripts/build.sh
for t in world onboarding meta net terrain2 placement2 explore; do node scripts/test-$t.mjs; done
NODE_PATH=/home/ruivo/workspace/lumen-harness/node_modules node scripts/test-flora.mjs --silhouettes docs/art/openworld
NODE_PATH=/home/ruivo/workspace/lumen-harness/node_modules node scripts/test-v2.mjs . --shots
node scripts/validate-assets.mjs
NODE_PATH=/home/ruivo/workspace/lumen-harness/node_modules node scripts/smoke.mjs .   # 2-4 min on Pi
```
