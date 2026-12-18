# Lumen Drift gameplay loop (LD-031)

Status: design + prototype · 2026-12-17 · branch `ws19-r`

The valley looks pleasant but the loop is thin: collect drifting lights,
touch a shrine, watch the palette turn. There is no goal, no risk and no
session shape. This document proposes three loops, picks one, and describes
the prototype that now lives in `apps/lumen-drift/gameplay.js`.

## What the current build already gives us

- Drifting light orbs you collect by flying near them (`gameplay.addLight`).
- A carry with a combo/streak multiplier.
- Beacon shrines every ~240 units down the valley; flying near one delivers
  the carried lights, lights the shrine and reveals the map around it.
- A season bloom every 5 delivered lights: palette + flora accent shift.
- Persistent discoveries, lit shrines and season across reloads.
- Landmark discovery, fog-of-war minimap, storm-free free flight.

The redesign should build the loop out of this vocabulary before adding new
systems or assets.

## Three candidate loops

### A. Bloom Run - bring light to a dark region

**Goal.** Wake the three beacon shrines of the current chapter (a ~720-unit
stretch of valley). Each delivery blooms that patch of the region.

**Risk.** A storm cycle builds while you fly. When it gusts, half of the
carried light scatters unless you are sheltered at a shrine. Carrying more
for the combo means losing more when the gust catches you.

**Reward.** Chapter payout: +12 lights into the journey, a season bloom
(palette + flora), map reveal, and a fresh chapter in the next region.

**Session shape.** 2-4 minute chapters that chain along the river:
seek (find lights and the first shrine) -> build (carry, dodge the gust,
deliver) -> climax (third shrine under gust warning) -> payout -> new
chapter. No fail state; the storm takes light, never the run.

**Why it fits.** It reuses every existing system (orbs, shrines, pings,
season, minimap fog), adds a goal, pressure and payout with one module,
and turns exploration into a means to a destination instead of a treadmill.

### B. River Courier - carry a seed down the current

**Goal.** Take a single bright seed from a source shrine to a far harbor,
passing checkpoint shrines.

**Risk.** The seed dims over time; the river current is fast but pushes you
off line; a crash or a gust drops it and you retrace to the last checkpoint.

**Reward.** Distance- and time-based payout; a faster run scores higher.

**Session shape.** 60-90 second sprints along the river, one route each.

**Why it is second.** It uses the river and wind beautifully, but it is a
straight line: little exploration, and it needs new source/harbor
structures and a drop/recover rule before it is playable.

### C. Nightfall Vigil - hold back the dark

**Goal.** Survive a night cycle: keep N beacons lit while shadow creatures
press in. Every beacon kept lit extends the dawn.

**Risk.** Creatures snuff beacons; you choose which to defend; carried
light doubles as your health.

**Reward.** Dawn payout and unlocks.

**Session shape.** 3-5 minute wave defense.

**Why it is third.** It has the strongest pressure, but it needs creature
AI, combat interactions and new 3D assets - the largest prototype - and it
fights the "peaceful exploration" pillar the game is built on.

## Choice: A, Bloom Run

A is the spine the other two can hang from later: chapters can add a
courier seed (B) or a nightfall modifier (C) once the base loop holds.
It is also the only candidate that is playable this week with the systems
already in the valley.

## The chosen loop, concretely

### Chapter = three beacon shrines

Beacon anchors are deterministic every 240 units along z
(`structures.js`). Three consecutive beacons form a chapter (~720 units,
roughly 2-4 minutes of flight). The HUD names the region from
`world.regionNameAt(z)`.

### Beats

1. **Seek.** HUD: "Wake the shrines 0/3", region name, storm countdown.
   The existing shrine hint and minimap point at the nearest beacon.
2. **Gather.** Drifting orbs fill the carry; the streak multiplier makes a
   fat carry worth more.
3. **Deliver.** A shrine ping consumes the carry, lights the shrine,
   reveals the map (existing), and fills one chapter pip.
4. **Pressure.** After the first delivery (or 45 s, whichever comes first)
   the storm runs a 22 s cycle (6 s warning, 1.2 s gust). Un-sheltered carry
   loses half its lights and the streak breaks; a shrine within 26 units
   shelters you. LD-041: the storm is held during that grace window (HUD
   `Calm · first flight`), and the opening cycle is softer - a 26 s period
   with a 7 s warning and a gust that scatters `ceil(carry / 4)` - before the
   normal half-carry rhythm resumes.
5. **Payout.** 3/3: "Chapter bloomed" - +12 lights, a season bloom,
   a particle burst - then the HUD rolls into the next chapter.
6. **Escalate.** The next chapter is further down the river in a new
   region; the storm rhythm is unchanged for now.

### Risk / reward dials

- **Greed.** Carry more before delivering: bigger combo multiplier, bigger
  gust loss.
- **Timing.** Deliver before the gust, or wait it out sheltered at a shrine.
- **Route.** Shrines are spread across the chapter; the minimap only opens
  as you deliver, so exploration is the path.

### Payout

- +12 lights added to the score chip (app.js hook).
- One season bloom (existing palette/flora pipeline via a `bloom` event).
- Map reveal around the shrine (existing).
- HUD bloom tally (`×N` chapters this run).

### Failure

None in the prototype. The storm scatters light; the valley stays open.
A later "dark chapter" variant can add decay if the player wants stakes.

## Prototype scope (this branch)

| File | Change |
|---|---|
| `gameplay.js` | Chapter tracker, storm cycle + gust, shelter rule, quest HUD, payout events, stats |
| `styles.css` | Quest HUD card, storm veil, photo/mobile/reduced-motion rules |
| `app.js` | Payout event adds lights to the score chip and plays the chime (~8 lines) |
| `docs/backlog/items/LD-031.md` | Status, branch, notes |

HUD layout: top-left card under the top bar (region, objective count, pips,
storm meter, payout line) plus a full-screen storm veil that deepens during
the warning and gust, and lightens as the chapter is woken.

Determinism: beacon indices and chapter math come from the existing
deterministic streams; the storm is time-based, not random. No `Math.random`
in any new code.

Persistence: lit shrines and season keep their existing persisted journey.
Chapter awards are per-session but are only paid for *freshly* lit shrines,
so a reload cannot re-pay a completed chapter.

## Playtest notes

Headless pass on 2026-12-17 (1280x800 desktop, 390x844 mobile, SwiftShader).

**Browser (real app).**
- Zero console or page errors; quest HUD shows region name, `0/3`,
  `◇◇◇`, storm countdown and the payout line.
- Organic run (just flying): the ship reached shrines on its own and the
  HUD tracked `1/3` then `2/3` as deliveries landed, so the chapter
  progress is wired to real shrine pings.
- Storm: label goes `Calm · gust in Ns` -> `Gust in Ns` (warning styling,
  veil `is-warn`) -> `Gust!` (veil `is-gust`, computed opacity 0.62).
- Carry loss at the gust: a controlled pass loaded 5 lights and stepped
  the module to the next gust: **5 carried -> 2** (3 scattered), with the
  "Storm gust · -3 lights scattered" toast and the combo reset.
- Screenshots reviewed: `ws19-calm.png`, `ws19-warn.png`,
  `ws19-gust.png`, `ws19-gust-forced.png`, `ws19-mobile.png`;
  `shot-intro/start/forward.png` and `m-check.png` from the harness.

**Isolated state checks** (`ws19-loop-check.mjs`, real module in Node with
a fake structures API): 15/15 pass - initial chapter/storm state, gust
scatter, shelter keeps the carry, three deliveries fill the chapter and
pay `+12`, the payout event is `{ kind: "payout", bloom: true, lights: 12 }`,
and two identical runs produce identical state.

**Regression suite.** `bash scripts/build.sh` clean; `smoke.mjs` zero
errors and identical ecosystem stats across reload; `mobile-check.mjs`
zero errors, no horizontal overflow.

**LD-041 tuning (2026-12-18).** First flight has storm grace until the first
delivery or 45 s; the opening cycle is 26 s with 7 s warning and quarter-carry
scatter. Scripted first-minute run (SwiftShader, debug stepping): delivered at
19.4 s, first gust at 44.2 s (24.8 s after delivery), 60 s reached without
errors; Node storm tests cover the 45 s hold, delivery releasing grace,
quarter-then-half scatter, and shelter.

**Open questions for the next pass.**
- The normal storm period (22 s, 26 s opening) is still a first guess; it
  wants a longer human playtest to tune warning length and scatter fraction.
- Chapters are derived from beacon indices; if a future structure pass
  changes beacon spacing, `CHAPTER_SHRINES` math still holds but chapter
  length changes.
- No shadow creatures yet: pressure is the storm gust + gloom veil. A
  drifting shadow front that chases the carry is the natural next beat.
