# Abyssfall Blood

A full Blood-language port of **Abyssfall** (`apps/cometfall`, kept intact as the
reference). Every gameplay rule now runs in a dependency-free WebAssembly core
(`game.wasm`, 110 KB raw / 38.5 KB gzip) built from `src/*.blood` with Blood
0.0.28. The browser layer reuses the original pixel renderer, HUD, DOM screens,
persistence and synthesized audio, and projects the live Blood snapshot each
frame.

## Layout

| File | Role |
| --- | --- |
| `game.wasm` | Free-standing `wasm32-unknown-unknown` build of the Blood core. No host imports. |
| `src/*.blood` | Blood game core: constants/types, RNG, anomalies, stage generation + bosses, upgrades/draft, rewards/slots, physics, rules, snapshot/events and exports. |
| `game.js` | Thin bridge: validates/loads `game.wasm`, mirrors the snapshot into the original host state shape, calls core exports for actions and maps core events to view/ui/audio effects. |
| `main.js` | Browser bootstrap, input (keyboard/pointer/touch/gamepad), save persistence, settings and render loop. Adapted from the original app to `await` the WASM load and pass the engine to `createGame`. |
| `index.html`, `styles.css` | Original UI shell and responsive pixel-cabinet styles. |
| `view.js`, `hud.js`, `titlescene.js`, `slotart.js`, `icons.js`, `constants.js` | Original canvas renderer/HUD/title art modules, unchanged in behaviour. |
| `ui.js`, `meta.js`, `unlocks.js`, `worlds.js`, `rewards.js`, `upgrades.js`, `anomalies.js`, `version.js` | Original host presentation/metadata/save modules. Gameplay data is owned by Blood; the host keeps display metadata and persistence. |
| `audio.js` | Original WebAudio synthesis. |
| `build.sh` | `blood check` + `blood test` + builds `game.wasm`. |
| `sw.js`, `manifest.webmanifest`, icons | PWA offline shell and install metadata. |

## Blood core API

The core stores `Game` in `std.hot` behind a `u64` handle.

```text
game_new(seed: u32) -> u64
game_free(handle)
game_reset(handle, seed, start_world, daily, daily_rule, house_rules,
           perk_core, perk_tilt, perk_lens, perk_twin, perk_gate,
           perk_boost, perk_broker, perk_spark, tutorial)
game_aim(handle, x) / game_aim_by(handle, dx)
game_drop(handle) / game_nudge(handle) / game_mab(handle)
game_toggle_wager(handle)
game_tick(handle, dt)
game_slot_paid(handle) / game_slot_done(handle)
game_pick_upgrade(handle, card_id) / game_reroll_draft(handle) / game_skip_draft(handle)
game_show_title(handle) / game_abandon(handle)
game_snapshot(handle, out: [f64]) -> u32   # 6144 doubles
game_clear_events(handle)
```

Debug/QA routes mirroring the original app: `game_debug_jump`,
`game_debug_clear`, `game_debug_over`, `game_debug_hit`, `game_debug_hot`,
`game_debug_set`, `game_debug_set_peg`, `game_debug_spawn_ball`,
`game_add_pearls`.

`[f64]` exports lower to `(ptr, len)` in WASM; the host allocates the 6144-double
snapshot buffer with `blood_alloc` (6144 × 8 = 49,152 bytes) and refreshes its
typed-array view if memory grows.

## Snapshot layout (6144 f64)

| Offset | Contents |
| --- | --- |
| `0..71` | Header: mode, score, combo, mult, best combo, jackpot, pearls, updrafts, prism, aimX, stage index/world/step, boss flag/kind/payout/sealGate, anomaly, gate, drop plan (count + 3 lanes × dx/vx/vy), drop stats, clear/slot state, draft hand, wager, Mab/tutorial state, events count, peg/ball counts. |
| `80..106` | Modifier bag (comet, nudge, bounce, multiball, tripleShot, crit, wardDamage, jackpotGain, etc.). |
| `112..135` | Owned upgrade stacks in `UPGRADES` order (24 cards). |
| `160..3999` | Pegs, stride 24 × up to 160: x, y, r, type code, hp, maxHp, alive, cool, orbit state, boss variant/phase/shield/magnet, sweep axis/amp/max/mode, base position. |
| `4000..4127` | Balls, stride 8 × 16: x, y, vx, vy, r, alive, age, nearDrain. |
| `4160..5183` | Events, 8 doubles each (code + 7 payload fields), up to 128 per snapshot. |

Event codes cover stage start/clear, peg hit/kill, jackpot/charge, drain/gate/
Second Wind, boss phase/blink, wager actions, updraft, Mab, world unlock, slot
ready/paid, game over, banners, toasts, awards, tutorial steps, explosions,
bursts, drop, draft reroll, upgrade picked and skip.

## Feature parity

Ported into Blood (all rules live in `src/`):

- Seeded RNG (Mulberry32) and the full `generate_stage` pipeline: all six
  patterns, spacing filter, special peg dressing, boss arenas/guards/reserves,
  World-loop scaling, House Rules HP and all six anomalies (including
  `forceAnomaly` for QA/Daily).
- Drop physics: pre-rolled 1/2/3-lane plans, gravity, peg magnetism, walls,
  ceiling, collisions/bounce, anti-stuck kick, speed clamp, drain, gate catches,
  gate-skip second wind.
- Scoring: base hits, crits, combo/multiplier/tiers, fever, prism, echo, chain
  zap, kill bonuses, jackpot charge/check/payout, lucky/clover/crystal effects,
  bomb explosions, Updraft Blast, Ward Chain.
- Bosses: The House (slide/widen/blink), The Dealer (gate seal + re-dealing
  guards), The Pit Boss (skim/magnet/payout), The Shark (circles/blink/guards),
  The Vault (shield/re-plate), The Collector (updraft skim/payout/guards), with
  2/3 and 1/3 HP phase beats, orbit motion and reinforcement reserves.
- Run flow: head-start drafts and pearls, stage clear bonus/pearls, world boss
  unlock + boss cache pearls + House Rules unlock, slot spin/payout + High
  Roller/Pair Up, draft deals/reroll (no repeats)/skip, owned stacks, all 24
  cards, Pip wagers, Mab bat, updraft/Mab charges, tutorial beats, game over
  summary and Daily rules/seed.
- Full state machine, pause/meta/title/menu transitions handled by the host.

Host-side (intentionally reused from the original app, not gameplay): Canvas2D
renderer/HUD/title art, DOM screens, localStorage save/perks/achievements/
skins/daily history, settings, audio synthesis, PWA service worker.

## Build & test

Requires [Blood](https://blood-lang.org) 0.0.28 (release archive verified) and
`wasm-ld` (the Blood prebuilt toolchain includes/targets it):

```sh
cd apps/blood-abyssfall
BLOOD=/path/to/blood sh build.sh
# check + tests + release native/wasm build -> game.wasm
```

The Blood tests (`src/tests.blood`, 7 tests) cover RNG parity, reference stage
layouts, drop plans, draft/apply cards, slot rolls, a full drop tick loop and
boss phase/shield mechanics.

Browser QA (Playwright):

```sh
NODE_PATH=/path/to/node_modules-with-playwright-core \
  node scripts/test-blood-abyssfall.mjs --fast --drops 1
# flags: --ux --progress --reroll --fun --boss --win --gate --hot --daily --mobile --pad --stage N
```

## Performance

- **Core simulation** (same workload as `experiments/abyssfall-blood`:
  200 trials × 6 drops × 10 stages in Chromium, interleaved reps): JS modules
  1883.7 ms → Blood/WASM 675.5 ms, **2.79× faster** (core-only experiment
  WASM 39.6 KB). Native arm64 CLI 523 ms.
- **Whole-game update loop** with renderer/audio/DOM stubbed identically in
  both apps (200 drops, 24 warm-ups, median of 5 interleaved rounds; saved in
  `experiments/abyssfall-blood/results/bench-app-2026-12-30.json`): original JS
  `game.update` 1.637 µs/step vs Blood wrapper `update` (WASM tick + snapshot +
  host mirror) 1.601 µs/step — **1.02×**, effectively parity in this
  microbenchmark. The core is much faster, but snapshot projection + the much
  larger JS host run flow offsets it for single-frame updates. In a real frame
  the Canvas2D rendering and DOM HUD are identical and dominate, so visible FPS
  is essentially unchanged; the 2.8× core speedup matters for headless/balance/
  AI workloads and future pure-Blood rendering.
- **Payload**: entire app source/media 864 KB vs 656 KB original (WASM 110 KB
  raw / 38.5 KB gzip / 32.5 KB brotli); ~30 KB extra transferred.

## Known differences / follow-ups

- Renderer, DOM UI, audio and persistence remain JS (same split as the Summit
  Rush Blood port); only the simulation/rules moved to Blood.
- Host metadata (`upgrades.js`, `rewards.js`, `anomalies.js`) is intentionally
  duplicated for display; gameplay values come from the Blood snapshot.
- Canvas title scene still uses the original procedural title art.
