# Onboarding: the first 60 seconds (LD-034, tuned in LD-041)

Status: implemented, LD-041 tuning · 2026-12-18 · branch `ws29-polish`

The first minute has one job: a first-time player should know what to do and
get a win before they have to read anything. This document is the script and
the reasoning; the implementation lives in `apps/lumen-drift/onboarding.js`
with hooks in `app.js`, `gameplay.js`, `structures.js` and `styles.css`.

## Principles

1. **One goal at a time.** The card shows a single objective, never a list.
   The Bloom Run quest HUD steps aside while it is up, then returns.
2. **Minimal text.** On the first run the intro's six hint chips collapse to
   one goal line and one controls hint. Everything else (the full legend) is
   still one `?` away.
3. **The hint follows the hands.** The controls line is chosen from the input
   actually in use (keyboard/mouse, gamepad, touch) and updates live when the
   player switches. Before any input exists, the pointer type and a connected
   gamepad decide.
4. **An early win in the first minute.** Three lights are planted on the
   flight path, and there is always a beacon shrine ahead to deliver them to.
5. **Never block anyone.** The card is `pointer-events: none`, the game is
   playable with it or without it, returning players never see it, and it
   bows out after 150 s of not being followed.

## Minute-by-minute script

Times are typical, not timed: every step is driven by what the player does.

| t | sees | reads | does |
|---|---|---|---|
| 0:00 | Intro card over a drifting valley | Title, one-sentence premise, **one** controls hint, `Tap to drift` | Clicks / taps / presses Enter or Space |
| 0:00-0:03 | Ship glides down the river; three welcome lights sit 10, 20 and 30 units ahead | `Gather the lights ahead` + short in-flight hint (`WASD · mouse · Shift` / `thumb · drag`) | Flies forward, collects the lights (chime, burst, counter) |
| ~0:02 | Second light collected (or the beacon comes within 70 u) | Card flips to `Fly to the glowing shrine`, with a `u` distance (e.g. `347 u` at z=-20) and a bearing arrow | Steers with the arrow, follows the river |
| ~0:20 | The lantern shrine on the bank | `deliver them` (or `gather a light`) | Flies within the shrine's ping radius (42 u) |
| ~0:20 | Shrine lights up, burst, toast `Beacon Shrine lit · +2 lights`, map reveal, maybe a season bloom | `First shrine lit ✦` for 6 s | Keeps flying |
| ~0:26 | Bloom Run HUD fades in: `Wake the shrines 1/3`, storm meter | The chapter loop | Continues: gather, deliver, shelter from gusts |
| ~0:45 | First gust if the first delivery landed at ~0:20 | Soft-cycle warning, then `Gust!` | Learns the shelter rule at a forgiving pace |

**Storm grace (LD-041).** The storm is held for the whole first flight until
the first delivery or 45 s, whichever comes first; the HUD reads
`Calm · first flight` during that window. A delivery starts the storm clock
at zero and the opening cycle is softer than the steady rhythm: 26 s period
(usual 22 s), 7 s warning (usual 6 s) and the opening gust scatters
`ceil(carry / 4)` instead of `ceil(carry / 2)`. Every later cycle uses the
normal 22 s / 6 s / half-carry rules. This replaces the old first-gust-at-22 s
overlap that punished new players while they were still learning to steer.

## What adapts to what

| Device | Intro hint | In-flight card hint | Notes |
|---|---|---|---|
| Keyboard + mouse | `WASD to fly · mouse to look · Space climb · Shift boost` | `WASD · mouse · Shift` | Enter / Space also dismisses the intro |
| Gamepad | `Left stick flies · right stick looks · RT boost` | `stick · RT` | Shown as soon as a pad is connected; switches when a stick moves |
| Touch | `Left thumb flies · drag to look · Boost / Brake / Hover` | `thumb · drag` | Chosen from `(pointer: coarse)` before the first touch, then from the real input source |

The full controls line stays on the intro card; the in-flight card uses short
hints so it fits the 170 px touch card without clipping.

`controls.js` already reports the last device used (`input.source`) and
whether a pad is connected; onboarding only maps that to copy. A phone with a
Bluetooth pad shows the pad hint; touching the stick takes it back.

## The early win, guaranteed

1. **Welcome trail.** On the first run the first three drifting lights are
   placed 10, 20 and 30 units ahead at cruise altitude (`app.js initOrbs`);
   the opening pair fits inside the first seconds of cruise flight.
2. **A shrine is always ahead.** The beacon stream is deterministic
   (`structures.js`: spacing 245, offset 120, jitter 55). The closest shrine
   in front of spawn is ~368 units down-valley - roughly 15-20 s of flight -
   and onboarding only ever points at a shrine *ahead* of the ship, never at
   the one behind spawn. Because the streaming radius is 235 u, that first
   shrine is not active at spawn yet; `structures.ahead("beacon", x, z)`
   finds the nearest deterministic anchor ahead, so the distance and arrow
   are valid from the start instead of waiting for streaming.
3. **Empty-handed arrivals still deliver.** If the shrine pings while no
   lights are carried, `gameplay.js` remembers it (`pendingShrine`) and
   delivers as soon as lights are aboard within 36 units, instead of waiting
   for the ping to re-arm after leaving the whole streaming radius.
4. **The win is the normal reward.** The delivery lights the shrine, reveals
   the map, advances the season and can pay the chapter; onboarding only
   celebrates it and then gets out of the way.

## Persistence and replay

- Completion is `localStorage["lumen-drift:onboarding:v1"] = "1"`, written on
  the first delivery (or when a returning player with an existing journey
  starts).
- A player with a saved journey (lit shrines or deliveries in the progress
  blob) is treated as experienced and never sees the flow.
- `Replay first-flight tips` on the intro card clears the flag and restores
  the one-goal intro. (Debug builds expose the same via
  `window.__lumenDebug.onboarding.replay()`.)
- Private mode / blocked storage simply replays the tips next session.

## Files

| File | Change |
|---|---|
| `apps/lumen-drift/onboarding.js` | State machine, adaptive copy, short card hints, `formatDistance`, pure `guidedBeacon`, intro strip, goal card, persistence |
| `apps/lumen-drift/app.js` | Instantiate + update it, welcome trail 10/20/30, active+ahead shrine lookup, tip handoff, debug `advance`/`render`/`orbs` hooks |
| `apps/lumen-drift/gameplay.js` | `pendingShrine`; LD-041 grace window (45 s / first delivery) and softer first storm cycle + `runTime` stat |
| `apps/lumen-drift/structures.js` | `ahead(stream, x, z)` deterministic anchor lookup ahead of the ship |
| `apps/lumen-drift/styles.css` | Intro strip, goal card with non-wrapping distance, quest-HUD handoff, photo/reduced-motion rules |
| `scripts/test-onboarding.mjs` | State machine + DOM-stub checks, guided/ahead shrine checks, storm grace + soft-cycle gameplay tests |
| `scripts/first-minute.mjs` | Headless 60 s first-flight harness (keyboard/touch goal-card layout + guided shrine run) |

## Testing

- `node scripts/test-onboarding.mjs` - state machine (collect → shrine →
  win → done), localStorage gating, replay, existing-journey skip, patience
  timeout, adaptive hint selection, bearing math, goal copy/distance format,
  a DOM-stub pass of the real `createOnboarding`, deterministic shrine-ahead
  checks (`guidedBeacon` + `structures.ahead` from spawn), and storm tests:
  pure `stormPhaseAt`/`gustLoss` plus the real `createGameplay` with a fake
  structures API (no gust during 45 s grace, delivery ends grace early, first
  gust after the 26 s cycle scatters a quarter, next cycle scatters half,
  shrine shelter holds the carry).
- `node scripts/test-world.mjs`, `node scripts/test-meta.mjs`,
  `node scripts/test-net.mjs` - world, meta and net checks.
- `bash scripts/build.sh` - static build.
- `node --check` on every changed module.
- Playwright smoke: `NODE_PATH=/home/ruivo/workspace/lumen-harness/node_modules
  node scripts/smoke.mjs .` runs locally with headless Chromium/SwiftShader,
  loads `?api=off`, and uses widened timeouts for this Pi's software renderer.
- First-minute browser run: `bash scripts/build.sh` then
  `NODE_PATH=/home/ruivo/workspace/lumen-harness/node_modules node
  scripts/first-minute.mjs . [--shot dir]`. It boots `dist/` with
  `?debug=1&api=off`, starts a first run, and drives the ship with synthetic
  keyboard events through the real `controls.js` listeners toward the
  nearest welcome light, then the nearest beacon ahead. Because SwiftShader
  renders far slower than real time, the harness pauses requestAnimationFrame
  and steps the same `simulate(dt)` via the debug `advance(seconds, dt)` hook
  in 0.1 s slices (no rendering except screenshots); goal-card layout is read
  with reduced-motion CSS so the entrance transition is settled.

### First-minute run result (2026-12-18)

- Collect stage: goal card visible and centered within 1280x800; in-flight
  hint `WASD · mouse · Shift`; touch (390x844, touch pointer) hint
  `thumb · drag`; neither clipped or overflowing.
- Shrine stage at ~2.1 s / z ≈ -20 after two welcome lights: card flips to
  `Fly to the glowing shrine` / `deliver them` with distance `347 u` on both
  desktop and touch; text matches the guided shrine calculation and fits
  inside the 252 px / 170 px cards.
- Full 60 s guided run: first delivery at 19.4 s with 2 lights; onboarding
  completes after the 6 s win card; storm stays `held` until delivery, then
  the soft first cycle's first gust lands at 44.2 s (24.8 s after delivery).
  Zero page/console errors; 60.0 s simulated.
