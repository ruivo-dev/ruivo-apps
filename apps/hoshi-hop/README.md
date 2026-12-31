# Hoshi Hop: Gloomfall — Nightfall

A dark platformer arena-defense demo: Hoshi guards the eclipse lantern from a Gloomling swarm on a
procedurally assembled night shrine, gathers soul motes and drafts a small set of deliberately
modest skills. **All gameplay is simulated in Blood and compiled to a dependency-free WebAssembly
core**; Three.js only renders its snapshot. The Nightfall arena kit, Hoshi and Gloomling models are
**procedurally modeled and baked to GLB with Clay Engine**.

![Hoshi Hop: Gloomfall gameplay](screenshots/gameplay.png)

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
| Walk onto a shadow spring | Bounce high |
| `Q`, or gamepad `X` / `LB` | **Crescent Slash** (starts at Lv 1) |
| `E`, or gamepad `B` / `RB` | **Foxfire** (unlocks in a level-up draft) |
| `F`, or gamepad `Y` / `RT` | **Spirit Bell** (unlocks in a level-up draft) |
| `1` / `2` / `3`, or click / tap a card | Pick a boon on the level-up draft |
| `R` or gamepad `Start` | Restart with a new seed |
| `Enter` on the finish screen | Play again |
| Touch | On-screen move / jump buttons; tap the skill chips (Q/E/F) to cast |

Guard the eclipse lantern through three waves. Every Gloomling that reaches it drains one lantern
light. Stomping enemies bounces Hoshi and sends out a short shock ring; Bloaters take two stomps
(3 HP) and burst into four Crawlers. Killing enemies drops soul motes (two kill-drops make one
mote); walking near one pulls it in, fills the XP bar, and a full bar opens a **3-card draft**.

### Modest skills & boons

The draft never offers a maxed upgrade, and no skill clears the screen. All cooldown reductions are
multiplicative with **Quickening** (`× (1 − 0.08 × level)`).

| Upgrade | Type | Effect per level | Max |
| --- | --- | --- | --- |
| **Crescent Slash** `Q` | Skill | Forward arc `1 dmg`; cooldown `2.5 → 2.0 s`, reach `2.0 → 2.6 m` | 3 |
| **Foxfire** `E` | Skill | Cooldown `3.8 → 3.1 s`; `1 + level` wisps (2 → 4), each seeks a distinct nearest Gloomling for `1 dmg` | 3 |
| **Spirit Bell** `F` | Skill | Cooldown `8.5 → 6.9 s`; stuns in `2.0 → 2.6 m` for `1.1 → 1.4 s`; **deals no damage** | 3 |
| **Heavy Stomp** | Stomp | Shock ring radius `1.25 → 1.38 m` (primary stomp `2 dmg`, ring `1 dmg`) | 2 |
| **Fleet Step** | Passive | `+6%` move speed | 2 |
| **Soul Magnet** | Passive | `+0.5 m` soul-mote pickup radius | 2 |
| **Lantern Ward** | Passive | `+1` max lantern light and restores `1` | 2 |
| **Quickening** | Passive | All skill cooldowns `−8%` | 2 |

Starting values: lantern `7` light, drain time `2.4 s`, post-hit ward `0.75 s`; XP to next level
`4`, then `+4` per level (`4, 8, 12, …`). Waves run `20 / 26 / 34 s` with spawn budgets
`105 / 250 / 400` and live caps `96 / 190 / 230`. Wave composition: Crawlers/Leapers in wave 1;
Crawlers, Leapers and Flutterers in wave 2; wave 3 adds Bloaters.

On the finish screen, **Play again** picks a new seed, **Same seed** retries the arena layout.
Add `?seed=12345` to the URL for a fixed seed, or `?stress=1` for the 720-agent benchmark wave.

| Draft | Clear |
| --- | --- |
| ![Level-up draft](screenshots/draft.png) | ![Nightfall clear](screenshots/clear.png) |

## Architecture

```
index.html, styles.css   HUD, XP bar, skill chips, draft modal, loading/finish overlays, touch controls
js/main.js               input, snapshot reader, events, HUD, draft flow, run flow
js/world.js              Three.js scene, blood-moon sky, Clay-baked kit, instanced Gloomlings + motes, camera
js/hoshi.js              pose/animation controller for the baked Hoshi GLB
js/particles.js          soft point-sprite pools, embers, shock/ring/arc FX (Crescent, Foxfire, Bell, motes)
js/audio.js              synthesized WebAudio SFX (no sample files)
src/main.blood           ENTIRE simulation: physics, skills, XP/drafts, enemy AI, waves, scoring, arena RNG
package.blood, build-blood.sh, game.wasm
assets/models/           Clay-baked GLBs: gloomfall-kit (Nightfall), hoshi, backdrop
assets/fonts/            Manrope 600/700/800 + Cinzel Decorative (both SIL OFL 1.1)
vendor/                  Three.js r187 + GLTFLoader
screenshots/, og.png
```

### Blood core

`src/main.blood` (Blood 0.0.25) compiles to `game.wasm` (~60 KB, zero imports) with:

- Deterministic seeded arena generation: variant ids, island positions/heights, springs, portals.
- Platformer player: run, variable jump, coyote time, jump buffer, double jump, springs, respawn,
  heavy stomp with short shock ring.
- Modest active skills on independent cooldowns (Crescent, Foxfire, Spirit Bell), 3-card weighted
  level-up draft with per-upgrade caps, XP motes, soul-magnet pickup radius and permanent upgrades.
- Up to 720 concurrent Gloomlings among 768 slots, four types; Bloaters (3 HP) split into 4
  Crawlers (2 in stress mode). Lane navigation with gap hops, drain-at-lantern, stun timers.
- Wave pacing: `105 / 250 / 400` spawns over `20 / 26 / 34 s`; combo/multiplier, lantern lights +
  ward. The stress debug wave spawns 1600 enemies over 40 s with the 720 cap and god mode.

Exports: `gf_new(seed) -> handle`, `gf_free(handle)`, `gf_reset(handle, seed)`,
`gf_tick(handle, moveX, jumpHeld, jumpPressed, skillBits, dt, outPtr, outLen)` where `skillBits`
is bit0 Crescent / bit1 Foxfire / bit2 Spirit Bell, `gf_pick(handle, pickIndex)` to resolve a draft
and resume play, `gf_debug_wave(handle, wave, god)` (benchmark/stress).

Snapshot (`OUT_FLOATS = 7024` f32):

- Header `0..63`: mode (0 play, 1 win, 2 lose, 3 draft), time, wave index/active/intermission/
  time/duration/budget/total, alive, peak, lantern HP/max/ward, score, combo/combo timer/best combo,
  XP/xpNext/level, kills, stomps, casts, seed, arena variant ids and island/spring/portal layout,
  player x/y/vx/vy/grounded/facing/jumps/platform, event count, eight upgrade levels, three active
  skill cooldowns + cooldown maxima, three draft offers, pickup count, wave cap.
- Enemies at `64`, stride `8`, max 768: `[type, x, y, z, phase, facing, mode, aux]` (`aux` = drain
  fraction or negative stun seconds).
- Soul motes at `6208`, stride `5`, max 48: `[x, y, z, value, phase]`.
- Events at `6448`, stride `6`, max 96 (`EV_STOMP`, `EV_JUMP`, `EV_JUMP2`, `EV_LAND`, `EV_SPRING`,
  `EV_LANTERN`, `EV_WAVE_START`, `EV_WAVE_CLEAR`, `EV_WIN`, `EV_LOSE`, `EV_RESPAWN`, `EV_SPLIT`,
  `EV_CRESCENT`, `EV_FOXFIRE`, `EV_BELL`, `EV_MOTE`, `EV_LEVELUP`).

### Clay kit

The Clay lab in `experiments/anime-platformer-demo/` (`src/models/gloomfall-kit.ts`,
`models/gloomfall-kit.ts`) bakes the Nightfall `gloomfall-kit.glb`:

- `kit-side-0..7` — eight dark moonlit obsidian islands with dead trees, thorn bushes, grave
  lanterns, tombstone variants, candle clusters and glowing spirit shrooms.
- `kit-center-0..3` — four 7 m center-shrine islands with the middle kept clear.
- `gloom-crawler`, `gloom-leaper`, `gloom-flutterer`, `gloom-bloater` — dark Gloomling models with
  emissive eyes for readability against the night.
- `star-lantern` — obsidian eclipse-lantern shrine (`lanternStar` + crimson `lanternHalo` nodes
  animated by the host, dark eclipse disc behind the star).
- `rift-portal` — crimson rift ring that spawns the swarm.
- `gloom-spring` — shadow spring (`gloomSpringCap` squashes when Hoshi bounces).

The web host loads the GLB once; island/clone transforms come from the Blood snapshot. Gloomlings
and soul motes become `InstancedMesh` pools. Models are never generated at runtime.

## Verify

```sh
sh build-blood.sh                        # blood check + 11 tests + release wasm
bash ../../scripts/build.sh              # full static site build from the repo root
node scripts/test-hoshi-hop.mjs [--quick] [--no-shots]   # browser QA (release worktree)
```

QA performed in Chromium (ANGLE Metal, Apple M1, 1280×720, `--ignore-gpu-blocklist
--enable-webgl --use-angle=metal`):

- **Core tests:** 11/11 Blood tests pass (arena determinism, run/jump/double-jump/land, springs,
  stomp ring + Bloater 3 HP, Bloater split, Crescent arc + motes, Foxfire/Bell stun, level-up draft
  + caps, lantern loss, 720-agent stress cap).
- **Browser QA:** 22/22 checks pass — load, real-keyboard movement/jump/Q cast, idle loss + retry,
  full autopilot win, stress perf, mobile touch/jump/skill tap, zero console/page errors.
- **Scripted playthrough** (in-page autopilot using synthetic keyboard events, picking drafts) on
  seed 101: won all three waves in ~88 s, **7/7 lantern lights**, level 15, 55,350 score, **964
  Gloomlings**, 50 best combo, 69 peak swarm, 14 drafts picked; skills never exceeded level 3.
- **720-agent stress wave (`?stress=1`):** 60.1 fps presented with vsync at 720 live Gloomlings
  (976 draw calls, 3.74 M triangles, zero frames over 33 ms). The Blood tick measures ~0.012 ms at
  the 720 cap.
- **Mobile portrait (390×844) + landscape (844×390):** touch controls, tappable skill chips,
  jump/double jump, compact bottom HUD, rotate hint in portrait.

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

- Hoshi Hop: Gloomfall — original demo; Three.js r187 (MIT); Manrope and Cinzel Decorative fonts
  (SIL OFL 1.1, see `assets/fonts/OFL.txt` and `assets/fonts/OFL-CinzelDecorative.txt`); Blood
  language & compiler (0.0.25); Clay Engine 0.6.3 for the lab models.
- Cinzel Decorative by Natanael Gama (Google Fonts, SIL OFL 1.1).
