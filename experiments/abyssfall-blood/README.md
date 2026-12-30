# Abyssfall Blood core — port + benchmark

> The full playable port built on this core is in
> [`apps/blood-abyssfall`](../../apps/blood-abyssfall/README.md), with notes in
> [`docs/blood-abyssfall-port.md`](../../docs/blood-abyssfall-port.md).

This directory holds the first Blood-language port slice of **Abyssfall**
(`apps/cometfall/`): the deterministic simulation core that drives a drop.

The original JavaScript game remains the reference and is untouched. Everything
here is an experiment in how much faster the simulation runs when the same
rules are compiled by Blood (native + WebAssembly).

## What is ported

- `rng.blood` — Mulberry32, bit-for-bit identical to `stage.js`.
- `anomalies.blood` — anomaly table, weights, stage/boss gating and weighted roll.
- `types.blood` — board constants, peg/boss/anomaly types, boss phase helper.
- `stage.blood` — full `generateStage`: all six layouts (grid, rings, diamond,
  columns, spiral, sprinkle), spacing filter, six boss arenas, anomalies,
  decoration roles and ward counts.
- `sim.blood` — `stepBall` physics (gravity, magnet pull, collisions, bounce,
  walls, ceiling, anti-stuck kick, speed clamp, drain) plus the balance harness's
  hit/HP/combo/score rules including guard→warden damage.
- `bench.blood` — the `cometfall-balance.mjs` workload: stages 1–10, random ward
  targeting, drops, aggregation, checksum; native CLI plus a `bench_workload`
  WASM export.

Not ported yet: `view.js` / `hud.js` / `titlescene.js` rendering, `ui.js` DOM
screens, `audio.js`, `game.js` run flow (draft, slots, upgrades, wagers, Mab,
meta/save, daily), and the special-peg effects that sit above the balance
harness. The current artifact is an engine-core port and benchmark, not yet a
playable app.

## Correctness checks

- `blood test`: 5/5 pass.
- Stage dumps match JS on sampled stages/seeds (including bosses and anomalies):
  stage 1 seed 7/7919/7920, stage 2 seed 15838, stage 3 seed 23757, stage 4
  seed 31676, stage 5 seed 39595, stage 7 seed 55433, stage 10 seed 79190,
  stage 30 seed 12345. Layout, types, HP, payouts and anomalies match; trig-based
  coordinates match to ~1e-16 (a couple of pegs differ in the last float bit
  because V8 and the native/WASM libm round differently).
- Reference first trial (`stage 1`, trial 0) matches JS drop-for-drop exactly:
  hits 11/3/3, wards 1/0/1, score 410/60/130, time 2.2/3.0/1.6, cleared on drop 2.
  This is a Blood test (`tests.blood`).
- Aggregate rows are statistically close but not bit-identical across all seeds
  because physics is chaotic: a last-bit `sin`/`cos` difference can change a
  peg graze later in a drop. Blood native and Blood WASM produce the identical
  checksum (`9277561600274395185` for 200 trials × 6 drops).

## Benchmark before / after

Workload: `bench_workload(trials, drops)` = stages 1–10 × `trials` seeded runs ×
up to `drops` drops, exactly matching `scripts/cometfall-balance.mjs` rules.
Primary comparison is in the same Chromium process (interleaved reps to share
CPU load drift), 200 trials × 6 drops × 10 stages = 12,000 drop slots:

| Implementation | Median | Speedup | Size |
| --- | ---: | ---: | ---: |
| JS modules in Chromium | 1883.7 ms | 1.00× | 34,449 B raw (6 modules, ~12.3 KB gzip sum) |
| **Blood → WASM in Chromium** | **675.5 ms** | **2.79×** | **39,597 B raw / 14,635 B gzip / 13,011 B brotli** |
| Blood native arm64 (CLI, separate host) | 523 ms | ~3.6× vs browser JS | — |

Raw browser run: `results/bench-2026-12-30-browser.json` (repeated runs land in the 2.7–2.9× range on this machine).
`coldLoadMs` for the 39.6 KB WASM module in Chromium was ~8 ms local.

Caveat: this measures the simulation core only. The renderer, HUD, DOM UI,
audio and DOM event loop are not ported and would dominate whole-frame time
until they are. For per-frame physics in the real game (one to three balls over
~40 pegs at 120 Hz), the core is already a small fraction of a frame; the
speedup is most useful if the full game loop is moved into Blood or if headless
balance/testing throughput matters.

## Reproduce

Requires Blood 0.0.28 (release archive verified; `BLOOD=/path/to/blood`):

```sh
cd experiments/abyssfall-blood
BLOOD=/tmp/opencode/blood-0.0.28/blood sh build.sh   # check + test + native + bench.wasm
./abyssfall-blood run 200 6                            # native workload
./abyssfall-blood rows 30 6                            # parity table
./abyssfall-blood dump 5 39595                         # stage snapshot
./abyssfall-blood trace 1 0 6                          # drop trace
```

JS baseline:

```sh
node experiments/abyssfall-blood/bench.mjs rows 30 6
node experiments/abyssfall-blood/bench.mjs run 200 6
```

Browser JS vs WASM (needs `playwright-core` and a cached Chromium):

```sh
PLAYWRIGHT_DIR=/path/to/playwright-install \
  node experiments/abyssfall-blood/bench-browser.mjs 200 6 7
```

### Whole-app update microbenchmark

`bench-app.mjs` stubs the identical renderer/audio/DOM in both apps and compares
`game.update` over 200 drops (24 warm-ups), alternating 5 interleaved rounds:
original JS 1.637 µs/step vs the Blood wrapper 1.601 µs/step (1.02×, parity).
The saved run is `results/bench-app-2026-12-30.json`. Run with
`PLAYWRIGHT_DIR=<playwright install> node experiments/abyssfall-blood/bench-app.mjs 200 5`.
