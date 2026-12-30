# Blood Summit Rush — v2 host

A seven-mountain wingsuit descent whose **entire simulation** is written in
[Blood](https://blood-lang.org) and compiled to a dependency-free WebAssembly
core (`game.wasm`, ~60 KB). The browser host is deliberately thin: it owns UI
metadata, input capture, persistence, audio and projects the live Blood
snapshot into a Three.js render layer (`render/scene.js`). **No gameplay,
terrain-height, hazard, rival or scoring math lives in JavaScript.**

> Host/renderer scope: `main.js`, `index.html`, `styles.css`, `README.md`.
> `render/**` and `vendor/**` are owned by the render layer thread.
> `src/main.blood`, `package.blood` and `game.wasm` are owned by the Blood core
> thread. This host targets the v2 core (core commit `3f84dc9`).

## Layout

| File | Role |
| --- | --- |
| `main.js` | WASM loader/ABI adapters, Blood snapshot → renderer `viewState`, host settings/character/livery/rival metadata, WebAudio synth, input (keyboard / gamepad / pointer / touch), menu, HUD, settings, summary, persistence and daily/weekly challenges. |
| `render/scene.js` | Three.js render layer: `createBloodRenderer(canvas, { exports, worldHeight, centerX })` returning `{ setMap(mapId, worldDataF32), update(outF32, viewState, dt, now), renderInfo() }`. Builds terrain, landmarks, rings, obstacles, hazards, avalanche, flyer models, rivals and post-processing from the Blood core. |
| `vendor/` | Vendored Three.js + post-processing modules for the render layer. |
| `index.html` | Boot veil, start menu shell, HUD instruments, pause/settings/summary dialogs, touch deck. |
| `styles.css` | Glass-panel start menu, 7 map cards with generated SVG art, responsive HUD, touch controls, overlay panels, reduced-motion support. |
| `favicon.svg` | Icon. |

## Blood v2 core API

```text
reset(statePtr, 192, map_id, mode, seed, target_time, wind_mod, tailwind, risky_mult)
to_menu(statePtr, 192, map_id, t)
tick(statePtr, 192, input, ax, ay, dt, outPtr, 768) -> u32 event bits
world_data(map_id, outPtr, 768) -> u32 len
world_height(map_id, x, z) -> f32
center_x(map_id, z) -> f32
```

- State block: 192 `f32` slots. Snapshot / world packet: 768 `f32` slots.
- Modes: `0` idle/menu, `1` descent, `2` survival, `3` race, `4` zen;
  Blood sets state to `5` on crash and `6` on finish.
- Input bits: tuck `1`, flare `2`, roll L/R `4`/`8`, flip front/back `16`/`32`.
- Event bits: ring `1`, risky `2`, boost `4`, landmark `8`, line `16`,
  trick `32`, crash `64`, surge `128`, finish `256`, lowtrick `512`,
  combo `1024`, near `2048`, avalanche `4096`, outran `8192`, sector `16384`,
  secret `32768`, race pass `65536`.
- The host calls the raw Blood slice ABI (`[f32]` lowers to `ptr, len`), so
  calls pass `(statePtr, 192, …)` / `(…, outPtr, 768)` with no extra length
  arguments. It also tolerates the older explicit-length WASM ABI shape.

### 768-float non-overlapping snapshot / world layout

| Offset | Entries | Layout |
| --- | --- | --- |
| `0..63` | header | `0 mode, 1 x, 2 y, 3 z, 4 yaw, 5 pitch, 6 roll, 7 speed, 8 alt, 9 surge, 10 surge_t, 11 score, 12 dist, 13 rings, 14 chain, 15 ring_line, 16 run_time, 17 boost_t, 18 trick_type, 19 trick_angle, 20 recover, 21 prox, 22 event_value, 23 crash_kind, 24 trick_active, 25 trick_time, 26 trick_dir, 27 trick_chain, 28 trick_flash, 29 ring_next, 30 risky_count, 31 landmark_count, 32 avalanche_gap, 33 avalanche_active, 34 avalanche_ride, 35 avalanche_just_started, 36 avalanche_speed, 37 race_pos, 38 race_total, 39 race_target_time, 40 race_passed_flag, 41 sector_next, 42 last_sector_time, 43 last_sector_split, 44 low_line_time, 45 ride_time, 46 low_tricks, 47 best_trick, 48 secrets_found, 49 ghost_target_time, 50 map_id, 51 modifier_wind, 52 tailwind, 53 risky_mult, 54 ghost_delta, 55 event_bits_float, 56 outran_flag, 57..59 sector_times(3), 60..62 sector_splits(3), 63 finish_time` |
| `64..255` | 32 rings × 6 | `x, y, z, r, kind, is_next` |
| `256..575` | 40 obstacles × 8 | `x, y, z, r, top, phase, spin, kind` |
| `576..615` | 5 rivals × 8 | `x, y, z, base_speed, current_speed, rubber, finished_at, phase` |
| `616..675` | 10 hazards × 6 | `x, y, z, r, strength, width` |
| `676..691` | 4 secrets × 4 | `x, y, z, found_flag` |
| `692..699` | landmark | `x, y, z, gx, gy, gz, r, kind` |

`world_data` header `0..23` is read once per selected map:
`id, difficulty, theme (0 alpine / 1 city / 2 glacier), hazard_kind,
landmark_kind, seed, finish_z, bend, twist, width, ridge, spur, phase, wind,
turn_mod, drag_mod, draft, ring_spacing, hazard_count, hazard_strength,
landmark_ring_index, lift, ring_cap(32), obs_cap(40)`.

The host calls `world_data` once per map (cached), then uses `world_height` /
`center_x` for terrain-mesh vertices, normals, pines and prop placement. All
ring / obstacle / rival / hazard / secret / landmark positions used at runtime
come from the Blood snapshot.

## Maps (host metadata; geometry comes from Blood)

| # | Map | Theme | Hazard label | Landmark | Difficulty |
| --- | --- | --- | --- | --- | --- |
| 0 | The Peak | alpine | Warm thermals | Mirror Tarn | 1 |
| 1 | Needle Ridge | alpine | Ridge shear | The Needle Gate | 2 |
| 2 | Hollow Giant | alpine | Cold sinks | The Hanging Giant | 3 |
| 3 | Redhorn | alpine | Rockfall lanes | The Red Obelisk | 4 |
| 4 | Gale Pass | alpine | Gust corridors | The Weeping Wall | 5 |
| 5 | Glassfall | city dusk | Canyon gusts + tower draft | The Glass Crown | 2 |
| 6 | Glacier Bores | glacier | Breakaway icefalls | The Blue Bore | 3 |

## Host features

- **Start menu** — 7 map cards (name, tagline, hazard label, difficulty pips,
  generated theme art, best run), selected-map detail + record bar, 4 mode
  buttons, Daily / Weekly challenge chips, career best score/distance/runs,
  sound + settings, launch CTA, controls legend and live core telemetry.
- **Daily / Weekly challenges** — deterministic from the local date / ISO week:
  one map, fixed seed and one rotating modifier (`Clear skies` ×0.6 wind,
  `Gale warning` ×1.6 wind, `Tailwind` +3.2, `Red alert` risky gates ×2). The
  modifier's `(wind_mod, tailwind, risky_mult)` values go straight into Blood's
  `reset`. Challenge bests and recent history are stored separately and never
  touch map records or ghosts.
- **HUD** — speed, altitude, score, distance, rings, chain + ring-line pips,
  flow-surge meter, stamina/recovery bar, low-line multiplier, finish cue,
  avalanche gap meter (omitted in race), race position + gap to nearest rival,
  sector split chip, ghost delta chip against the stored best time, telemetry
  (sim µs, FPS, render scale), event flashes, hints, rival name tags and a
  desktop key legend. Touch deck appears on coarse pointers.
- **Pause / summary** — `Esc` pauses (Resume, Restart, Settings, quick Reduce
  Motion, Quit). Summary shows crash/finish title, medal or next-medal target,
  final score/best, distance, top speed, rings, time, best trick, landmarks,
  highlights (sectors, ghost, avalanche, tricks, secrets, race place) and
  Fly again / Menu. `R` / `F` restarts, `Esc` returns to menu.
- **Persistence** — one `localStorage` key `blood-summit-rush-v2`: career and
  per-map bests, per-map ghost time (descent), race win/place records, selected
  map/mode, sound mute, settings, daily/weekly history. v1 best scores migrate
  once. Zen runs never record; challenge runs only update challenge records.
- **Settings** — steering sensitivity, invert pitch, FOV offset, camera
  distance, shake scale, master volume and reduce motion. Saved on change and
  applied live. With no explicit choice, reduce motion follows the OS.
- **Audio (WebAudio, fully synthesized, no samples)** — two-layer wind bed tied
  to speed, avalanche rumble tied to gap, event chimes, boost sweep, trick
  whoosh, surge riser, crash impact + sub drop, finish/secret arpeggios, sector
  tones, master volume + persisted mute. Start/Resume unlocks audio on the
  first user gesture.
- **Input** — keyboard, gamepad (left stick + D-pad, A tuck, B flare, LB/RB
  roll, X/Y flip, Start pause/confirm, B back, Start confirm in menus) and
  touch/mouse drag steering with a virtual joystick plus touch Tuck / Flare /
  Roll / Flip buttons.

## Render layer integration

The host no longer ships its own primitive WebGL2 renderer. `render/scene.js`
is the single 3D presentation layer, driven every frame from the Blood
snapshot so visuals cannot drift from physics:

```js
const R = createBloodRenderer(canvas, {
  exports,                 // game.wasm exports (world_height / center_x / …)
  worldHeight: (map, x, z) => exports.world_height(map, x, z),
  centerX: (map, z) => exports.center_x(map, z),
});
R.setMap(mapId, worldDataF32);            // on boot + every map change (768 floats)
R.update(outF32, viewState, dt, now);     // every animation frame
R.renderInfo();                           // { calls, tris, quality, w, h, … }
```

- **Map handoff** — the host caches the 768-float `world_data` packet per map
  and calls `R.setMap(mapId, worldDataF32)` on boot, map selection and run
  start. Map geometry, entities and landmarks are keyed off that packet plus
  `exports.world_height` / `exports.center_x`, so Blood stays the single
  authority for terrain and course shape.
- **Frame handoff** — every frame the host passes the live 768-float `tick`
  output (`rings 64`, `obstacles 256`, `rivals 576`, `hazards 616`,
  `secrets 676`, `landmark 692`) and a `viewState` built from Blood output plus
  host state: `mode`, `mapId`/`map`/`info`, `inRun`/`menu`/`paused`/
  `summaryOpen`, player `character` + `livery`/`liveryId` + resolved
  `colors`/`playerColors` (8 flyers, 3 liveries stored in profile), `rivals`
  (names + colours + live pace), `settings` (`sens`/`sensitivity`,
  `invertPitch`, `fov`, `dist`/`cameraDist`, `shake`, `volume`,
  `reducedMotion`/`reduceMotion`), `flash`, `glitch`, `crashAmt`/`crash`,
  `speedT`, `events`, `time`, `dt` and `now`.
- **Live tuning** — settings changes (sensitivity, invert pitch, FOV offset,
  camera distance, shake, volume, reduced motion) are reflected in `viewState`
  immediately and take effect in the renderer without a reload. Pausing or
  opening the summary passes `dt = 0` so the scene freezes.
- **Diagnostics** — `window.__bloodSummit.renderInfo` merges host telemetry
  (`fps`, `simUs`, `backend`, canvas/CSS size, `renderError`) with the
  renderer's own `renderInfo()` (`calls`, `tris`, `quality`, …).
- **Failure handling** — `render/scene.js` is a static ES-module import, so the
  build's dependency-aware hashing busts its cache with the rest of the app. A
  renderer `update`/`setMap` failure is caught once and surfaced through
  `renderInfo().renderError`; a fatal renderer construction error is reported
  on the boot veil rather than failing silently.

## Controls

| Action | Keyboard | Gamepad | Touch |
| --- | --- | --- | --- |
| Dive / pull up | `↓` / `↑` or `S` / `W` | left stick Y / D-pad ↑↓ | drag down / up |
| Bank & turn | `←` / `→` or `A` / `D` | left stick X / D-pad ←→ | drag left / right |
| Tuck (faster, steeper) | hold `Space` | hold A | hold **Tuck** |
| Flare (bleed speed, climb) | hold `Shift` | hold B | hold **Flare** |
| Barrel roll | `Q` / `E` | LB / RB | **Roll ⟲ / ⟳** |
| Front / back flip | `Z` / `C` | X / Y | **Flip ↑ / ↓** |
| Pause / resume | `Esc` (or `P`) | Start | pause button |
| Restart | `R` (paused / summary), `F` (summary) | — | pause → Restart run |
| Menus | `Enter` starts/challenges | D-pad moves focus, A confirm, B back, Start start/resume | tap |

## Build, run and test

`game.wasm` is the core thread's release binary. For a local host build from the
core source (requires Blood 0.0.25, Clang and wasm-ld):

```sh
export BLOOD_CC=/opt/homebrew/opt/llvm/bin/clang
export BLOOD_WASM_LD=/opt/homebrew/opt/lld/bin/wasm-ld
blood build --target wasm32-unknown --emit cdylib -o game.wasm
```

Serve the folder with `.wasm → application/wasm` (any static server). Quick
local check:

```sh
python3 -m http.server 8080   # or a tiny server that sets application/wasm
```

The host validates the required v2 exports on boot and reports missing symbols
or shader errors on the boot veil instead of failing silently.

### QA hooks

`window.__bloodSummit` exposes read-only state/save/render diagnostics plus
`startRun`, `quitToMenu`, `togglePause`, `restartRun`, `selectMap`, `setMode`,
`startDaily`, `startWeekly` and a few **test-only** helpers (`debugFinish`,
`debugCrash`, `debugGap`, `debugJumpZ`, `debugJumpAt`, `debugNextRing`) that
write positions directly into the Blood state block so short Playwright smokes
can reach ring, finish, crash and avalanche paths without flying 8 km. They are
not used by normal gameplay.

### Known gaps / hand-off notes

- The host binds the v2 snapshot offsets above; if the core changes them, update
  `OUT_RINGS / OUT_OBS / OUT_RIVALS / OUT_HAZARDS / OUT_SECRETS / OUT_LANDMARK`
  at the top of `main.js`.
- The QA helpers assume the core's `Game` state slot order (`x,y,z,… mode,
  target_time, av_front_z, av_active, av_done`). They are isolated under
  `exposeQA()` and never touched by the normal play loop.
- Rival name tags are DOM overlays (5 elements max) updated from Blood's rival
  positions; everything else in-world is drawn by the Three.js render layer.
- The host projects rival tags with its own lightweight camera estimate; the
  renderer owns the actual rendered camera and framing.
