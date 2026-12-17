# Onboarding: the first 60 seconds (LD-034)

Status: implemented on `ws22-onboarding` · 2026-12-17

The first minute has one job: a first-time player should know what to do and
get a win before they have to read anything. This document is the script and
the reasoning; the implementation lives in `apps/lumen-drift/onboarding.js`
with small hooks in `app.js`, `gameplay.js` and `styles.css`.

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
| 0:05 | Ship glides down the river; three lights sit straight ahead | `Gather the drifting lights` + the device hint | Flies forward, collects the welcome lights (chime, burst, counter) |
| 0:10 | More drifting lights; the beacon sparkle appears down-valley | Card flips to `Fly to the glowing shrine` with a distance and a bearing arrow | Steers with the arrow, follows the river |
| 0:25 | The lantern shrine on the bank | `deliver your lights` (or `gather a light on the way`) | Flies within the shrine's ping radius (42 u) |
| 0:30 | Shrine lights up, burst, toast `Beacon Shrine lit · +N lights`, map reveal, maybe a season bloom | `First shrine lit ✦` for 6 s | Keeps flying |
| 0:40 | Bloom Run HUD fades in: `Wake the shrines 1/3`, storm meter | The chapter loop | Continues: gather, deliver, shelter from gusts |
| 1:00 | Normal game | - | - |

The storm cycle (first gust at 22 s) overlaps this script on purpose: the
shrine shelters the carry, and the veil + toast teach the rule without a
paragraph.

## What adapts to what

| Device | Intro hint | In-flight hint | Notes |
|---|---|---|---|
| Keyboard + mouse | `WASD to fly · mouse to look · Space climb · Shift boost` | same | Enter / Space also dismisses the intro |
| Gamepad | Shows pad copy as soon as a pad is connected | Switches the moment a stick moves | RT boost, LT brake, A hover |
| Touch | `Left thumb flies · drag to look · Boost / Brake / Hover` | same | Chosen from `(pointer: coarse)` even before the first touch, then from the real input source |

`controls.js` already reports the last device used (`input.source`) and
whether a pad is connected; onboarding only maps that to copy. A phone with a
Bluetooth pad shows the pad hint; touching the stick takes it back.

## The early win, guaranteed

1. **Welcome trail.** On the first run the first three drifting lights are
   placed 13, 24 and 35 units straight ahead at cruise altitude
   (`app.js initOrbs`). Flying forward collects all three even without
   steering, so the first chime always lands.
2. **A shrine is always ahead.** The beacon stream is deterministic
   (`structures.js`: spacing 245, offset 120, jitter 55). The closest shrine
   in front of spawn is ~368 units down-valley - roughly 15-25 s of flight -
   and the onboarding only ever points at a shrine *ahead* of the ship, never
   at the one behind spawn.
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
| `apps/lumen-drift/onboarding.js` | New: state machine, adaptive copy, intro strip, goal card, persistence |
| `apps/lumen-drift/app.js` | Instantiate + update it, welcome orb trail, shrine-ahead lookup, tip handoff, debug hook |
| `apps/lumen-drift/gameplay.js` | `pendingShrine`: deliver when lights arrive after an empty ping |
| `apps/lumen-drift/styles.css` | Intro strip, goal card, quest-HUD handoff, photo/reduced-motion rules |
| `scripts/test-onboarding.mjs` | New: headless checks |

## Testing

- `node scripts/test-onboarding.mjs` - state machine (collect → shrine →
  win → done), localStorage gating, replay, existing-journey skip, patience
  timeout, adaptive hint selection, bearing math, goal copy, a DOM-stub pass
  of the real `createOnboarding`, and the deterministic shrine-ahead check.
- `node scripts/test-world.mjs` - shared world checks (unchanged).
- `bash scripts/build.sh` - static build.
- `node --check` on every changed module.
- Visual/browser smoke (Playwright) cannot run on this machine; the DOM
  layer is covered by the stub above and the CSS follows the existing HUD
  patterns (`quest-hud`, `light-hud`).
