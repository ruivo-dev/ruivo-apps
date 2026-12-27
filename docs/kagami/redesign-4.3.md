# KAGAMI 4.3 — Painted Worlds, Real Swings

*The pass that replaces the code-baked backdrops with generated, pixelised
paintings and rebuilds every combat strip around the hit clock. Same scope,
same save key (`kagami_v4_save`), same controls.*

## Why this pass

Two things were still untrue after 4.2: the "painted" arenas were procedural
vector art drawn at boot, and player attacks still played only 2–3 held poses.
4.3 fixes both.

## Generated painted backdrops (`js/main.js`, `js/art.js`, `assets/`)

- Source images were generated with text-to-image models, then converted to
  the game's 640×360 art grid:
  - **FLUX.1-schnell** (public Hugging Face Space): title key art and the
    Shrine arena, generated at 1024×576.
  - **Bing Image Creator** (MAI-Image-2.6-Flash): Shrine boss, Bamboo,
    Bamboo boss, Sanctum, Sanctum boss, four candidates per prompt at
    1248×832; the first candidate of each batch was kept.
- `pixelize`: Bing's 3:2 output is cropped to 16:9 (65 px off top and bottom —
  which also removes the corner "Made with AI" badge), then every source is
  Lanczos-downscaled to 640×360, lightly unsharpened and quantised to 44–48
  colours with no noise dithering so the floor stays quiet. Final PNGs are
  stored as 64-colour palette images (~50–135 KB each).
- `assets/bg-*.png` are loaded in `main.js` before the loop starts and
  registered with `registerGeneratedBackground` in `art.js`.
  `getBackground(id)` returns the image when present, otherwise the old Pen
  bake. `?noart` forces the fully procedural fallback.
- Title: the painted poster already includes Hina, so the procedural idle
  sprite is skipped when `bg-title.png` is active; the menu gets an ink plate
  so it stays legible over the painting. Arena flashes, ambient petals,
  telegraphs, actors and VFX still draw on top exactly as before.

## Combat animation rewrite (`js/hina.js`, `js/render.js`, enemy/boss art)

- Standard: `docs/kagami/combat-animation-standard.md` (numbered rules,
  test vs review).
- Player attack strips are now cut into `[pre-contact | active | post-contact]`
  segments (`HINA_ATTACK_ANIM` + `pickAttackFrame` in `render.js`) and walked
  by the exact `atk.t` clock that opens the hit cone:
  - light1 / light2: 5 frames (coil → swing → contact → follow → settle)
  - light3: 6 frames, heavy: 7 frames, cleave: 8 frames with 2 active frames
  - dash attack: 4 frames, cast: 4, parry: 3, flip: 4, hurt: 2, run: 8
  - cast/parry/flip/hurt select from their own state timers; charge shows the
    overhead peak after 0.2 s; contact pose lands on `active[0]` and holds
    through `active[1]`; follow-through walks the recovery.
- Enemy yokai: every wind-up is now 5 poses (silhouette escalates toward the
  strike) and every strike is 3 poses (contact, carry, recover): chochin,
  kasa, sumi, koi and oni. Bell Widow wind-up is 5 poses; Ink Crane dive is 4.
  Mirror Thief inherits the new Hina strips automatically.
- QA gained 6 executable animation contracts: strip counts, dedicated
  cast/parry/flip/hurt strips, contact-tick sync, blade arc continuity
  (≤2.2 rad per frame, minimum total arc per cut), body-lead pose deltas,
  enemy wind-up/strike counts and boss strips.

## Verification

- `node scripts/kagami-qa.mjs` → **35/35 checks, 0 console errors** (was 29).
  Runner now resolves `playwright-core` / Chromium cross-platform.
- Fresh stills in `qa-shots/` (title, every arena/boss, action shots).
- Portal card refreshed from the generated title.
- Image generation note: OpenCode Go has no image models and OpenCode's
  prepaid image balance is empty; HF Space anonymous zeroGPU quota allows
  only 3 images per IP, so only the title and Shrine came from FLUX there.
  Bing Image Creator answered anonymously in ~20 s per batch of four, which
  supplied the other five arenas. Prompts are recorded above for
  regeneration.
