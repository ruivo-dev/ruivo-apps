# Emberwake

An isometric 3D spellblade arena demo whose **entire combat simulation** is written in [Blood](https://blood-lang.org) 0.0.25 and compiled to a dependency-free WebAssembly core (`game.wasm`, ~58 KB). The browser side is a thin TypeScript-free ES-module host: Three.js r187 renders the court, WebGL2 bloom grades the frame, and WebAudio synthesizes every sound.

Three waves, one blade, 19 Vowless to put down.

## Play

```sh
# from the repo root
bash scripts/build.sh
python3 -m http.server 8080 --directory dist
# open http://localhost:8080/emberwake/
```

Or open `apps/emberwake/index.html` through any static server. No install step, no CDN, no external assets: every texture, mesh, animation and sound is generated at runtime.

### Controls

| Input | Action |
| --- | --- |
| `WASD` / arrows | Move (screen-relative; mouse aims) |
| Mouse | Aim ground-plane direction |
| `LMB` / `J` | Three-hit blade combo — hold to chain. Third hit is a wide cleave. |
| `Space` / `Shift` | Dash with i-frames · 2 charges, 0.7 s recharge. Cancels attack/cast recovery. |
| `Q` / right-click | **Ember Lance** — compact fireball; direct hit + 2.35 m splash, then burning ticks every 0.5 s. |
| `E` | **Chain Lightning** — first contact along the aim ray, then up to 5 targets within 5.5 m and line of sight; delayed restrike. |
| `R` | **Frost Shard** — fast shard; 18 direct + 9 in a 1.65 m burst. First hit chills (48% slow), a second hit freezes for 1.1 s. |
| `Esc` / `P` | Pause |
| `M` | Mute / unmute |
| `R` or `Enter` | Rise again from the result panel |
| Touch | Left joystick + right-hand buttons; aims at the nearest active enemy |

A frozen enemy takes **50% more blade damage** until it thaws.

## The fight

- **Thrall** (46 HP) — melee. Telegraphs a 2.5 m, 86° cleave cone for 0.46 s, then strikes for 10.
- **Hexer** (38 HP) — keeps 5–8.5 m away, strafes, breaks cover and fires slow orbs every ~2 s. Its 11 m firing line is telegraphed live.
- **Brute** (150 HP) — slow juggernaut. Winds up a 3.35 m ground slam for 0.92 s: 22 damage and a knockback that launches the player.

The four pillars stop movement, projectiles, line of sight and Chain Lightning hops. Every damaging contact carries the cast ID, surface normal and target index in the event queue; the host consumes those events for damage numbers, sparks, impacts, camera shake, audio and lights. Damage is never recalculated in JavaScript.

Waves: 5 → 6 → 8 enemies (`Thralls`, `Hexers`, `Brutes`). Clearing a wave restores 8 vitality; every third kill drops an ember seed worth 8 more. Hits build a combo multiplier (up to ×3.0 at 20 hits, 3 s decay). Best score and clears are stored in `localStorage`. A live **FPS badge** sits under the score in the top-right corner; its dot turns amber below 45 fps and red below 28.

## Layout

```
apps/emberwake/
  src/main.blood     Blood core: 14 tests + arena, combat, spells, waves, events
  game.wasm          committed release build of the core (no imports)
  src/main.js        host: input -> world intent, event -> feedback, HUD, overlays, QA API
  src/arena.js       procedural court, lights, sky, camera rig, HDR bloom + grade chain
  src/actors.js      procedural spellblade, Vowless rigs, cape cloth, sword trail, ghosts, telegraphs
  src/fx.js          pooled particles, fireball shells, fire/frost impacts, crystal spikes, chain ribbons, decals, lights
  src/audio.js       WebAudio synth (ambient drone + every SFX, no samples)
  vendor/            Three.js r187 + postprocessing modules (MIT)
  index.html, styles.css, favicon.svg
```

## Blood core API

`game.wasm` exports three plain C-ABI functions plus Blood's allocator:

```c
reset(statePtr, stateLen);                       // fresh run (1.7 s before wave 1)
to_menu(statePtr, stateLen);                     // idle menu state
tick(statePtr, stateLen, inputBits, moveX, moveZ, aimX, aimZ, dt, outPtr, outLen)
```

- **State:** 768 `f32` slots in host memory. The host never reads or edits them directly.
- **Input bits:** attack 1, dash 2, Ember Lance 4, Chain Lightning 8, Frost Shard 16.
- **Output:** 1024 `f32` slots — header, player, 16 enemies, 16 player projectiles, 12 enemy projectiles, 4 chain records, 8 pickups, and up to 48 contact events of 8 floats. See the constants at the top of `src/main.blood` and the parser in `src/main.js`.
- **Events:** hit, death, player hurt, fire contact, frost contact, bolt node, bolt restrike, wave start/clear, pickup, dash, swing, cast, enemy strike/windup, player died, victory, spawn, orb break.

The simulation is deterministic for a given seed, input stream and `dt` (there is no `Date.now()` or random in Blood). Hitstop is applied host-side by pausing the accumulator; the core only reports it.

## Build & test

Requires Blood 0.0.25, Clang and `wasm-ld`:

```sh
export PATH="$HOME/.local/blood:$PATH"
export BLOOD_CC=/opt/homebrew/opt/llvm/bin/clang
export BLOOD_WASM_LD=/opt/homebrew/bin/wasm-ld
sh apps/emberwake/build.sh       # blood test && blood build --target wasm32-unknown --emit cdylib
```

The Blood suite covers movement/pillars, the three-hit combo and cones, dash charges/i-frames, fire direct/splash/burn, cover misses, Chain Lightning order/cap/LOS/restrike, frost chill/freeze, frozen shatter, enemy telegraphs, wave flow to victory, defeat, state round-trip and determinism.

Browser QA (`?qa=1` disables the rAF sim so a bot can drive the real host deterministically):

```sh
node scripts/emberwake-qa.mjs          # 21 checks + 14 screenshots in qa-shots/
# needs playwright-core and a Chromium; PLAYWRIGHT_CORE / CHROME_PATH override lookup
```

It exercises the real menu → start → spells → waves → victory/defeat loop, pause freeze, localStorage record, the full roster of cast events, and a touch/mobile layout. Screenshots are written as `qa-shots/emberwake-*.png`.

## Design notes

- **Why Blood?** The tick is a flat, allocation-free state machine with fixed-size entity arrays, so it compiles to a tiny WASM module that can run several hundred simulated steps per millisecond. Presentation stays in JS where the DOM and Three.js live; gameplay ownership is entirely in Blood.
- **Readability over noise.** Fire, lightning and frost use different motion silhouettes: a compact comet with an ember wake, a jagged camera-facing filament with forks and a restrike pulse, and a faceted shard plus ground crystal spire burst. Ground telegraphs and 2D health bars carry the enemy intent; colour, sound and HUD cooldowns confirm it.
- **Accessibility.** Respects `prefers-reduced-motion` (softens shake, chromatic aberration, blur and flash), keeps buttons keyboard-focusable, labels icon buttons, mutes by default only through the visible toggle, and uses DOM text for all critical stats. Touch gets its own layout and controls; portrait phones get a rotate hint.
