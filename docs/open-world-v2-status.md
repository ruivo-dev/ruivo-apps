# Open-world v2 — status and pickup point

Last updated: 2026-12-18. Written so work can resume on another machine from a
plain `git pull`. Everything below is committed and pushed.

## Shipped today

- **v0.22.0 is live** at <https://apps.ruivo.dev/lumen-drift/> (verify with
  `curl https://apps.ruivo.dev/lumen-drift/version.js`). It contains:
  - LD-040 ship/structure mesh merge — 162 → 94 draw calls (−42%)
  - LD-041 calm first flight (delivery 19.45 s, first gust 44.25 s)
  - LD-042 live 390×844 measurement, mid pixel cap 1.5 → 1.25, 4th degrade step 0.46
  - LD-043 docs refresh to Three.js r187

## Open-world wave 1 — merged into `lumen-drift`

All of LD-044…LD-051 are merged (`87380ab`) and marked `done`. The prototypes
are additive: the shipping game does not import them yet.

| Item | Artefact |
| --- | --- |
| LD-044 | `docs/open-world-design.md` — numeric design laws + per-ticket build contract |
| LD-045 | `docs/research/open-world-engines.md` — measured benchmark, verdict: **stay on Three.js r187** |
| LD-046/051 | `apps/lumen-drift/terrain2.js` — summit 249u, ceiling 280u, chunked streaming |
| LD-047/050 | flora v2 prototype (1,821 instances, 14 draw calls) + `assets/library/` CC0 set |
| LD-048 | `apps/lumen-drift/placement2.js` — hamlet/shrine/flying-house grammar |
| LD-049 | `apps/lumen-drift/explore2.js` — 31-entry atlas, vistas, routes, postcards |

Merged-tree gate was green: build, `test-world`, `test-onboarding`, `test-meta`,
`test-net`, `test-terrain2`, `test-placement2`, `test-explore`,
`validate-assets`, and the headless smoke (zero console errors).

## Branch `ws36-slice` — in progress (pushed, not merged)

`14e9c6c` **LD-054 (terrain half)**:

- `apps/lumen-drift/terrain2.js` gained valley carving — `valleyDistanceAt`,
  `valleyHalfWidthAt` (225 ± 75u), `valleyHalfWidthTribAt` (190 ± 55u),
  `valleyFactorAt` (0 on the river axis → 1 at the rim), `inValley`. Cell peaks
  are scaled by `(0.3 + 0.7 * valleyFactorAt)` so the river corridor reads as
  open valley floor between ranges.
- Sky anchors: `isSkyAnchor(x, z, y, opts)` with `SKY_ANCHOR_MIN_Y = 90`,
  `HARBOUR_CLEARANCE = 60`, dry-land check, per-harbour clearance override.
- `scripts/test-terrain2.mjs` extended (mask width range, axis/rim factors,
  determinism, sky-band and clearance gates). Passing:
  `terrain2.js checks passed (summit 249.0u, scan max 261.1u, ceiling 280u)`.

## Next steps, in order

1. **LD-054 remainder** — replace the z-bucket minimap (`canyonCenter`-based)
   with the LD-049 2D atlas. Do it inside the v2 slice where the minimap lives.
2. **LD-052 vertical slice** — new standalone app at `apps/lumen-drift-v2/`
   (the shipping `apps/lumen-drift/` stays untouched until cutover):
   terrain2 streaming (`experiments/world2`), one grounded hamlet + the flying
   house/sky-harbour (`experiments/structures`), flora v2 LOD rings with at
   least one `assets/library` CC0 asset (`experiments/flora`), flight v2
   (280u ceiling, thermals, altitude camera/fog), explore2 atlas + 2D map
   (`experiments/explore`). Free exploration only — no forced corridor; one
   guided first discovery inside 60 s. `scripts/build.sh` already globs
   `apps/*/`, so a new folder is picked up automatically.
3. Measure at 390×844 mid tier (fps / draw calls / triangles), screenshot the
   valley, hamlet, flying house, summit and atlas into
   `docs/art/openworld/v2slice-*.png`, and write the side-by-side verdict
   against v0.22.0 in LD-052 Notes.
4. **LD-053** (unclaimed) — flora v3 hero silhouettes + moss-rock grounding via
   terrain2 slope/height queries, within the LD-047 budget (≤14 flora calls).
5. **LD-039** (unblocked; LD-038 is deployed) — cloud save auth token and
   conflict merge.
6. **LD-021** — audio ear pass; needs a human on real speakers.

## Gate to run before any merge

```bash
export PATH=/usr/bin:$PATH           # the ~/.local node shim is broken on the Pi
bash scripts/build.sh
for t in world onboarding meta net terrain2 placement2 explore; do node scripts/test-$t.mjs; done
node scripts/validate-assets.mjs
NODE_PATH=/home/ruivo/workspace/lumen-harness/node_modules node scripts/smoke.mjs .   # 2-4 min on Pi
```

Release flow: merge into `lumen-drift` → bump `VERSION` + both CHANGELOGs →
build + full gate → smoke → `git merge --ff-only` into `main` → push both →
verify live `version.js`.
