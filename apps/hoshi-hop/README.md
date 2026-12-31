# Hoshi Hop: Gloomfall

A browser arena-defense demo: Hoshi guards the Star Lantern from a Gloomling swarm on a
procedurally assembled floating shrine. **All gameplay is simulated in Blood and compiled to a
dependency-free WebAssembly core**; Three.js only renders its snapshot. The arena kit, Hoshi and
Gloomling models are **procedurally modeled and baked to GLB with Clay Engine**.

![Hoshi Hop: Gloomfall](screenshots/gameplay.png)

## Play

```sh
# from the repo root
bash scripts/build.sh
python3 -m http.server 8080 --directory dist
# open http://localhost:8080/hoshi-hop/
```

Or play at **https://apps.ruivo.dev/hoshi-hop/**.

| Input | Action |
| --- | --- |
| `A` / `D`, `←` / `→`, left stick / d-pad | Run |
| `Space`, `W`, `↑`, or gamepad `A` | Jump (hold higher, press again in the air to twirl) |
| Walk onto a mint spring bloom | Bounce high |
| `E`, `Shift`, or gamepad `X` / `Y` | **Hanami Burst** when Bloom is full |
| `R` or gamepad `Start` | Restart with a new seed |
| `Enter` on the finish screen | Play again |
| Touch | On-screen move / jump / burst buttons |

Guard the lantern through three waves. Every Gloomling that reaches it drains one lantern light.
Stomping enemies bounces Hoshi and clears a shock ring; nearby Bloaters split into Crawlers.
The Star Lantern banishes anything left when a wave timer expires. On the finish screen,
**Play again** picks a new seed, **Same seed** retries the arena layout.
Add `?seed=12345` to the URL for a fixed seed, or `?stress=1` for the 720-agent benchmark wave.

## Architecture

```
index.html, styles.css   HUD, loading veil, finish overlay and touch controls
js/main.js               input, snapshot reader, events, HUD, run flow
js/world.js              Three.js scene, Clay-baked kit, instanced Gloomlings, camera
js/hoshi.js              pose/animation controller for the baked Hoshi GLB
js/particles.js          soft point-sprite pools, ambient motes, shock rings
js/audio.js              synthesized WebAudio SFX (no sample files)
src/main.blood           ENTIRE simulation: player physics, enemy AI, waves, scoring, arena RNG
package.blood, build-blood.sh, game.wasm
assets/models/           Clay-baked GLBs: gloomfall-kit, hoshi, spring, backdrop
assets/fonts/            Manrope 600/700/800 (OFL)
vendor/                  Three.js r187 + GLTFLoader
screenshots/, og.png
```

### Blood core

`src/main.blood` (Blood 0.0.25) compiles to `game.wasm` (~45 KB, zero imports) with:

- Deterministic seeded arena generation: variant ids, island positions/heights, springs, portals.
- Platformer player: run, variable jump, coyote time, jump buffer, double jump, springs, respawn.
- Up to 720 concurrent Gloomlings among 768 slots, four types: Crawlers, Leapers, Flutterers
  (free-flying), Bloaters (split into Crawlers when stomped).
- Lane navigation with edge detection and parabolic gap hops, drain-at-lantern state, Bloaters
  splitting, stomp shock rings, Hanami Burst, combo/multiplier, Bloom meter, lantern lights + ward.
- Wave pacing: 180 / 620 / 2,600 spawns over 20 / 24 / 32 s; 768-slot snapshot with up to 96 events.

Exports: `gf_new(seed) -> handle`, `gf_free(handle)`, `gf_reset(handle, seed)`,
`gf_tick(handle, moveX, jumpHeld, jumpPressed, burstPressed, dt, outPtr, outLen)`,
`gf_debug_wave(handle, wave, god)` (benchmark/stress).

Snapshot (`6784` f32): header `0..63`, then up to 768 enemies × 8 floats at offset 64
`[type, x, y, z, phase, facing, mode, drain]`, then up to 96 events × 6 floats at offset 6208.

### Clay kit

The Clay lab in `experiments/anime-platformer-demo/` (`src/models/gloomfall-kit.ts`,
`models/gloomfall-kit.ts`) bakes `gloomfall-kit.glb` — 8 side-island variants, 4 center-island
variants, 4 Gloomling models, the Star Lantern shrine and the rift portal. The web app loads that
GLB once; island/clone transforms are set from the Blood snapshot, and each Gloomling part becomes
an `InstancedMesh` (4 types, up to 720 instances each). Models are not generated at runtime.

## Verify

```sh
sh build-blood.sh                        # blood check + 9 tests + release wasm
bash ../../scripts/build.sh              # full static site build from the repo root
```

QA performed in Chromium (ANGLE Metal, Apple M1, 1280×720):

- **Core tests:** 9/9 Blood tests pass (arena determinism, run/jump/double-jump/land, springs,
  stomp ring + combo + Bloom, Bloater split, Hanami Burst, lantern loss, 720-agent stress cap).
- **Idle run:** lantern falls in 11.2 s; lose overlay shows; **Same seed** resets HP/score/wave/overlay.
- **Scripted playthrough** (in-page autopilot using real keyboard events) on seed 101:
  won all three waves in 86.5 s, **6/6 lantern lights**, ~205k score, **3,527 Gloomlings**,
  peak swarm **272**, best combo ×32, 14 bursts; clear overlay shows stats and Play again resets.
- **720-agent stress wave (`?stress=1`):** 60.2 fps presented with vsync at 720 live Gloomlings
  (978 draw calls, 3.74 M triangles, zero frames over 33 ms); 174 fps / 5.75 ms average with vsync
  disabled in the same headless browser. The Blood tick itself measures ~0.013 ms at the 720 cap.
- **Mobile portrait (390×844) + landscape (844×390):** touch controls, jump/double jump,
  responsive HUD, rotate hint in portrait.
- **R** restarts with a new seed; **Play again** / **Same seed** behave as labelled.

## Rebuild the Blood core

Requires Blood 0.0.25, Clang with a wasm32 target and `wasm-ld`:

```sh
sh build-blood.sh
# blood check
# blood test
# blood build --release --emit cdylib --target wasm32-unknown-unknown -o game.wasm
```

Environment overrides: `BLOOD`, `BLOOD_CC` (default `/opt/homebrew/opt/llvm/bin/clang`),
`BLOOD_WASM_LD` (default `/opt/homebrew/bin/wasm-ld`).

## Credits

- Hoshi Hop: Gloomfall — original demo; Three.js r187 (MIT); Manrope font (SIL OFL 1.1, see
  `assets/fonts/OFL.txt`); Blood language & compiler (0.0.25); Clay Engine 0.6.3 for the lab models.
