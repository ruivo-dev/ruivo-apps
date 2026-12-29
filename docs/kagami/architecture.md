# KAGAMI 9.0 architecture

## One canvas, one Blood core, one thin host

```
apps/kagami/
├─ blood/                 Blood 0.0.25 package (the whole run simulation)
│  ├─ package.blood
│  ├─ build.sh            blood test/check/lint + wasm build
│  └─ src/*.blood         types, util, entities, damage, player, skills,
│                         enemies, boss, progress, world, export, tests
├─ kagami.wasm            compiled core (zero host imports, ~176 KB)
├─ index.html             shell + boot watchdog
├─ styles.css             shell / hints / focus ring
└─ js/
   ├─ main.js             boot, settings, canvas fit, input/audio unlock, loop, hooks
   ├─ bridge.js           WASM loader + snapshot parser (3,584 floats)
   ├─ host.js             title/hub/dialogue/dojo/settings/mirror/confirm/pause
   │                      state, run lifecycle, save/meta, a11y live region
   ├─ content.js          display copy: regions, boons, weapons, events, dialogue
   ├─ render.js           draws snapshot + all host screens on 640×360 canvas
   ├─ core.js             fixed 60 Hz loop, input, 5×7 + 7×9 pixel fonts, audio
   ├─ rig.js              one key-posed pixel rig for 11 actors (+ dev/rig-src)
   ├─ vfx.js              pooled particles, telegraphs, zones, projectiles, FX
   ├─ icons.js            boon icons (28×28 / 40×40)
   ├─ art/backdrops.js    painted plate pack + live ambient layers + fallbacks
   └─ art/ui.js           panels, bars, keycaps, glyphs, pips
   └─ art.js              Pen rasteriser (kept: icons.js draws with it)
apps/kagami/legacy/       pre-9.0 game.js, hina.js, enemies-art.js,
                          boss-art.js, sprites.js, vfx-art.js — unused reference
```

## Frame flow

1. `main.js` runs `createLoop` (fixed 1/60 s step). Each tick calls
   `host.tick(dt)`:
   - host scenes (title/hub/dialogue/dojo/overlay) update locally;
   - in a run, held keys + consumed presses become an input bitmask and
     `core.tick(held, pressed, ax, ay, dt)` writes the 3,584-float snapshot;
   - header[32] carries the tick's events (hits, parry, tells, boss phase,
     room clear, death, ending…) which the host maps to audio SFX and state
     transitions; `host.prepareFrame()` spawns new core FX slots into `vfx`.
2. Once per animation frame `drawFrame(ctx, host)` draws: plate + ambient,
   world transform (shake/zoom), `vfx.drawUnder` (telegraphs, zones, ground
   FX), actors depth-sorted by floor `y` via `drawActor` (rig cache →
   `drawImage`), `vfx.drawOver` (projectiles, slashes, particles), post FX,
   floating texts, flash, HUD, run sub-screens (draft/shop/event/dead/gates)
   and host overlays (pause+BUILD, map, settings, mirror, confirm, dojo).
3. `host.updateAria()` keeps `#sr-status` (aria-live polite) in sync with the
   current scene, overlay, build, and run state.

## Blood snapshot (see `docs/kagami/9.0-overhaul.md` §5)

Header (128) · Player (64) · Boss (64) · Enemies 32×24 · Projectiles 64×12 ·
Telegraphs 32×16 · Zones 32×12 · FX 48×12 · Texts 24×8 · Choices (96).
`bridge.js` parses it into plain objects; the renderer never mutates it.

## Save / meta

- `kagami_v9_meta`: `{moon, vit, parry, hand, castCd, revive, weapon, clears,
  deaths, totalTime, bestStage, bestMoon, tutorialSeen, seen{cold_open, thief}}`.
- `kagami_v9_run`: stage-entry run save `{seed, weapon, stage, hp, maxHp, gilt,
  moonBonus, runTime, slots[3], passives[], reviveUsed}` — resumed with
  `k_resume_run` + `k_set_slot` + `k_set_passive` before the first tick.
- `kagami_v9_settings`: `{shake, reduced, sound, volume}`; OS
  `prefers-reduced-motion` is a runtime overlay only (locks rows, forces
  reduced + shake off) and never overwrites stored prefs.
- Payouts: clear `round((80 + moonBonus) × (1 + 0.15·moon-siphon))`;
  death `12 + 4×stage + moonBonus`.

## Testing

- `bash apps/kagami/blood/build.sh` — 12/12 Blood tests, check, lint, wasm.
- `node scripts/kagami-core-check.mjs` — 29/29 pure-Node contract checks.
- `node scripts/kagami-qa.mjs` — 63/63 headless browser flow checks, 0 console
  errors/warnings, screenshots in `qa-shots/kagami-9.0-*.png`.
- `node scripts/kagami-anim-sheet.mjs` — real in-game attack contact sheet.
