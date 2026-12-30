# Abyssfall Blood — full port notes, contract & QA

Target: **Abyssfall Blood** (`apps/blood-abyssfall/`) — a full Blood-language port
of **Abyssfall** (`apps/cometfall/`, kept intact as the reference). All gameplay
rules live in a dependency-free WebAssembly module built from
`apps/blood-abyssfall/src/*.blood` (Blood 0.0.28). The browser layer keeps the
original Canvas2D renderer, DOM screens, save/meta, settings and WebAudio synth
and projects the live Blood snapshot.

The earlier core-only experiment is in `experiments/abyssfall-blood/` (stage +
physics golden benchmark, 2.79× faster WASM core in Chromium).

## 1. Ownership split

| Concern | Blood core (`src/*.blood`) | Host (`game.js`, `main.js`, reused app modules) |
| --- | --- | --- |
| Seeds & RNG | Mulberry32, `seed` plumbing | Picks random/Daily seed, date strings |
| Stage & bosses | `generate_stage`, patterns, spacing, dressing, boss arenas/reserves, anomalies, House Rules HP, `forceAnomaly` | Theme/name/boss copy metadata, sprites/HUD |
| Drop plans & physics | 1/2/3 lane pre-roll, spawn, gravity, magnetism, collisions, bounce, walls, ceiling, anti-stuck, clamp, drain, gate | Calls `aim/drop/nudge/mab`, draws snapshot balls/pegs |
| Pegs & scoring | Hit/crit/combo/score, crystal, prism, heart, lucky, bomb/explode, guard→warden, chain, echo, blast, ward chain, jackpot, kill bonuses | Popups, bursts, rings, audio, HUD projection |
| Run flow | Head-start, stage clear, world boss pearls/unlock ids, slot roll/payout, draft/reroll/skip, 24 upgrades, wagers, tutorial, game over | Bank run/save, achievements, screens, toasts |
| Persistence/meta | None (inputs passed from host) | `localStorage` save, perks, skins, daily history, settings |
| Rendering | None | Original `view.js` / `hud.js` / `titlescene.js` / `slotart.js` / `icons.js` |
| UI / audio | None | Original `ui.js` / `index.html` / `styles.css` / `audio.js` |

## 2. Core ABI

`Game` lives in `std.hot` behind a `u64` handle.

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
game_pick_upgrade(handle, id) / game_reroll_draft(handle) / game_skip_draft(handle)
game_show_title(handle) / game_abandon(handle)
game_snapshot(handle, out: [f64]) -> u32
game_clear_events(handle)
```

Debug/QA: `game_debug_jump`, `game_debug_clear`, `game_debug_over`,
`game_debug_hit`, `game_debug_hot`, `game_debug_set`,
`game_debug_set_peg`, `game_debug_spawn_ball`, `game_add_pearls`.

`[f64]` slice exports lower to `(ptr, len)` in WASM; the host allocates
`OUT_LEN * 8 = 6144 * 8` bytes via `blood_alloc` and refreshes its
`Float64Array` view if `memory.buffer` changes.

## 3. Snapshot layout (`OUT_LEN = 6144` doubles)

Header `0..71`:

| Slot | Field | Slot | Field |
| --- | --- | --- | --- |
| 0 | mode (0 title,1 aim,2 drop,3 clear,4 draft,5 over) | 1 | score |
| 2 | combo | 3 | mult |
| 4 | best combo | 5 | jackpot |
| 6 | pearls | 7 | nudges |
| 8 | prism | 9 | aimX |
| 10 | stage index | 11 | world |
| 12 | step | 13 | boss flag |
| 14 | boss kind code | 15 | payout |
| 16 | seal gate | 17 | anomaly code |
| 18 | gateX | 19 | gate catches |
| 20 | gate phase | 21 | drop plan count |
| 22..30 | 3 lanes × dx/vx/vy | 31 | drop hits |
| 32 | drop ward hit | 33 | drop score |
| 34 | jackpot at drop | 35 | tier seen |
| 36 | hit count | 37 | clear timer |
| 38 | slot shown | 39 | slot pending |
| 40..42 | slot reels | 43 | slot match id (-1 none) |
| 44 | slot count | 45 | draft count |
| 46..48 | draft card ids | 49 | draft rerolled |
| 50 | draft luck | 51 | second wind used |
| 52 | drop ward break | 53 | house rules |
| 54 | bosses broken | 55 | wager id |
| 56 | wager accepted | 57 | wager done |
| 58 | wager win | 59 | wager loss |
| 60 | Mab charges | 61 | Mab max |
| 62 | tutorial active | 63 | tutorial step |
| 64 | tutorial drops | 65 | daily |
| 66 | daily rule code | 67 | record beat (host) |
| 68 | boss timer | 69 | event count |
| 70 | peg count | 71 | ball count |

- `80..106`: modifier bag (same fields as `baseMods` in `upgrades.js`).
- `112..135`: 24 owned upgrade stacks in `UPGRADES` order.
- `160..3999`: pegs, stride 24 × 160: `x,y,r,type,hp,maxHp,alive,cool,orbit,
  orbitRx,orbitRy,orbitAngle,bossKind,phase,shielded,magnet,sweepAxis,sweepAmp,
  sweepMax,sweepMode,baseX,baseY,...`.
- `4000..4127`: balls, stride 8 × 16: `x,y,vx,vy,r,alive,age,nearDrain`.
- `4160..5183`: events, 8 doubles each: `code,a,b,c,d,e,f,g`.

## 4. Event stream

Core → host events are drained from every snapshot and cleared via
`game_clear_events`:

`1 stage start` (a>0 new stage, a=-1 shot ended), `2 hit`, `3 kill`,
`4 jackpot`, `5 drain` (flags: 1 gate recover, 2 gate spent, 4 near miss,
8 second wind, 16 at mouth), `6 boss phase`, `7 wager`, `8 updraft`, `9 Mab`,
`10 stage clear`, `11 world unlock`, `12 slot ready`, `13 slot paid`,
`14 game over`, `15 banner` (1 combo, 3 warden broken, 5 win tier,
6 vault overflow), `16 toast` (bank full, prism, heart, lucky, jackpot close,
vault max), `17 award`, `18 tutorial`, `19 jackpot charge popup`,
`20 explode`, `21 burst`, `22 drop`, `23 reroll`, `24 upgrade picked`,
`25 skip`, `26 boss blink`.

## 5. Parity checklist

- Stage generator: all six patterns, spacing, ward/crystal/lucky/prism/bomb/
  heart dressing, bosses (`eye/maw/angler/shark/vault/collector`), guards,
  reserve spots, arena clearing, loops past stage 30, House Rules HP, anomaly
  board changes and `forceAnomaly` — Blood tests assert reference layouts.
- Physics & scoring: identical step math to `sim.js`; headless balance golden
  continues to match; full app QA covers drops, gates, wagers, Mab, updraft,
  plans, jackpots, bosses, slots, drafts, rerolls, skips and builds.
- Meta: Chip Cage (`buyPerk`), House Rules cycle, world chooser/unlock,
  achievements/skins, souvenir toasts, daily rule/date/share/history, pause/
  meta/title navigation and settings persistence stay in the original host
  modules and are covered by `scripts/test-blood-abyssfall.mjs`.
- PWA: service worker caches the new shell + `game.wasm`.

## 6. Verification

- Final `game.wasm` (110,800 B): `blood check` clean; `blood test` 7/7
  (`src/tests.blood`).
- `scripts/test-blood-abyssfall.mjs` all 14 flag runs exit 0 on the final build:
  base (`--fast --drops 1`), `--ux`, `--progress`, `--reroll`, `--fun`,
  `--boss`, `--win`, `--gate`, `--hot`, `--daily --drops 1`,
  `--mobile --flow-only`, `--pad`, `--drops 1 --smart`, `--stage 5`
  (Playwright headless Chromium; run with `NODE_PATH` pointing at a Playwright
  install).
- Pinned-seed visual parity capture (same `Date.now`/`Math.random` seed,
  `debugJump(5, "twin-moons")`): identical 25-peg "The House" board, same
  tutorial beat, same drop score (17,596) and best (33,200); only the version
  badge differs (`0.35.0` vs `0.35.0-blood`).
- Blood rule fixes found during QA: stage start now mirrors the original
  `aim()` tutorial advance; snapshot `mult` is live `mult_now()` (prism and
  combo changes show immediately in the HUD).

## 7. Performance summary

| Metric | Original JS app | Blood/WASM app |
| --- | --- | --- |
| Core balance workload (200 × 6 × 10 stages, Chromium, 7 interleaved reps) | 1883.7 ms | **675.5 ms (2.79×)** |
| Full-app `update()` loop (renderer/audio/DOM stubbed, 200 drops, 5 interleaved rounds) | 1.637 µs/step | 1.601 µs/step (1.02×; bridge offsets core gain) |
| Core WASM size | — | 110,800 B raw / 38,577 B gzip / 32,555 B brotli |
| Full app payload (source/media, gzip-sum) | 605,688 B raw / 305,122 B gzip | 687,820 B raw / 335,340 B gzip |

The simulation/rules core is materially faster, but the reused Canvas2D/DOM
renderer dominates real frame time, so visible FPS is effectively unchanged.
Headless balance/tests and future pure-Blood rendering benefit most.
