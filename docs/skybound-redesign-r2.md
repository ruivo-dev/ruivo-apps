# SKYBOUND R2 redesign spec (SB-039)

Status: **R2 cook wave**, 2026-12-19 · owner `sb39-design` · branch `sb39-design`
Drives: SB-040 (world.js), SB-041 (fx.js), then the main/hero/meta items in §5.
Related: [skybound-design.md](skybound-design.md) · [skybound-changelog.md](skybound-changelog.md) · [backlog/INDEX.md](backlog/INDEX.md)

> User verdict driving this wave: **"feels hard to control, not fun, player model is
> shit, looks like slop - rethink it."**

The thesis of this document: SKYBOUND v0.9.0 is a *complete* game and an
*emotionally absent* one. Every system exists (flight, world, FX, audio, meta,
online, boss, combat, photo, settings, post), yet the player is a passenger
steering a rail through a wall of neon while a HUD narrates the ride. R2 is not
"add more". R2 is **subtract, then make the one remaining verb feel
unmistakable**: fly a line through a city, and be rewarded for how close you dared
to fly it.

All claims below cite the code or a capture in `.sb-scratch/` (untracked).
Screenshots: `.sb-scratch/menu-390x844.png`, `.sb-scratch/flight-390x844.png`,
`.sb-scratch/hero-closeup.png`.

---

## 1. Why it isn't fun yet (honest teardown)

### 1.1 The loop is a rail, not a game

The run is a fixed elliptical ring chain (`world.js:1486-1501`: ellipse rx 58,
rz 78 around (0, -95), y 23±10, 16 core rings + 9 sunset + 9 storm = 34 rings)
and a 90 s timer (`main.js:316`). Player verbs are steer, dash, brake. The only
decision the course asks is "*can you stay near the line?*" There is no line to
choose, no risk to trade, no expression. `design-game-encounters` says design
encounters as *decisions*: SKYBOUND's encounter is "follow the dots".

The scoring confirms it: ring 100, smash 150, rescue 300, near-miss 50, combo
×1→×11 (`main.js:744-746`). Everything is a flat additive tally multiplied by a
chain that is mostly maintained automatically: rings are ~30-47 u apart at
33 u/s, i.e. **0.9-1.4 s between rings**, inside the 3.5 s combo window
(`main.js:745`). Combo is the *default state*, not an achievement. The tense
moment is a miss, and a miss costs one multiplier step, not the run.

Storm Rush exists as a second mode (`main.js:324-333`) but shares the same rail,
the same timer structure, and the same verbs; it changes the weather, not the
game.

### 1.2 Control is three systems fighting each other

This is the root cause of "hard to control". There are **three steering models
live at once**:

1. **Incremental flight-sim steering** - keys/touch drive yaw and pitch *rates*:
   `hero.js:612` `_yawRate += (-mx * TURN_RATE - _yawRate) * damp`, pitch with
   `PITCH_RESPONSE 7` and `PITCH_AUTOLEVEL 1.1` (`hero.js:614-617`).
2. **Pointer-lock mouse aim** - a self-centring virtual stick with
   `AIM_DECAY 2.4/s` (`main.js:917-919`, `main.js:1099`), summed into the *same*
   axis as the keyboard (`main.js:1109-1110`).
3. **Auto-cruise + dual-purpose keys** - forward is always on; W/↑ is climb
   *and* throttle, S/↓ is dive *and* brake (`main.js:1105-1106`,
   `main.js:1137-1139`), with the downward steer faded while braking
   (`main.js:1130`).

Consequences, all measurable:

- The same key does two jobs. You cannot brake without surrendering altitude
  authority, or climb without speeding up. A player who wants to *line up a ring
  below them* presses S, dives, brakes, and the ring rushes past.
- Turn authority is too low for the course. `TURN_RATE = 1.9 rad/s`
  (`hero.js:20`) at cruise 33 u/s gives a **minimum turn radius of ~17.4 u**. A
  ring-to-ring step can be ~47 u with a turn up to 71° (SB-040 item), so a
  single overshoot needs a 17 u U-turn to recover. In a 21 u tower grid
  (`world.js:1703`) that is a wall.
- Response is smeared three times: input ramp `TURN 0.13 s` (`main.js:29`), then
  `TURN_RESPONSE 6.5` (`hero.js:21`), then `_smx` smoothing 8 (`hero.js:610`).
  Full yaw authority arrives roughly 250-350 ms after the key press.
- Pitch auto-levels at 1.1/s the instant the stick centres (`hero.js:615`), so
  the game takes the stick back mid-climb.
- Touch adds a hidden gesture on top: double-tap to climb
  (`main.js:1006-1015`, `main.js:1108`). `build-game-camera-controls` asks for
  separated gesture zones and a reset; SKYBOUND asks for a magic tap.

### 1.3 The gate is invisible

Ring capture is a **2.8 u sphere distance test around the ring centre**
(`main.js:1960`, `main.js:1967`), while the ring visual is a torus of radius 2.4
and tube 0.28 (`world.js:1103`). So:

- You can visually thread the torus hole and still miss (centre distance 2.9).
- You can clip the torus edge and still score (distance 2.7).
- There is no swept test: at dash speed 68 u/s the hero moves ~1.1 u per 60 fps
  frame, so the capture is a point-sampled sphere, not a gate.
- Magnet (`magnetRadius 4*mult`, `main.js:264-271`) is the only forgiveness and
  it is *bought*.

This is the single worst "feel" bug in the game: the player's mental model
("I went through the ring") and the simulation's model ("your centre was within
2.8 of my centre") disagree, and the player is told they failed.

### 1.4 The camera is a ride, not a tool

`updateCamera` (`main.js:1208-1285`) is technically strong (spring K20/D8,
tower pull-in, FOV bounds) but it *moves for its own pleasure*: speed FOV up to
+14 on a 62° base (`main.js:1278-1283`), camera bank up to ±0.3 rad
(`main.js:1267-1269`), handheld drift at speed (`main.js:1270-1276`), shake up
to 1.0 (`main.js:765`), plus hero roll up to 0.95 (`hero.js:716`). When you are
trying to put a 2.8 u sphere through a 2.4 u torus, **the frame moves under
your hands**. `build-game-camera-controls` says keep player, threat and
objective in frame and treat shake as a temporary modifier; here the horizon is
a permanent modifier.

### 1.5 Rewards are bookkeeping

- Shards are `score/25` (`main.js:766-770`) - an invisible division the player
  never feels.
- The rotating 20 s missions (`main.js:788-798`) restate the base loop ("Thread
  3 rings") and pay in shards at run end. A player cannot feel a reward that
  arrives 40 s later as a number in a shop.
- Upgrades are three linear stat pips (`meta.js` UPGRADES; `main.js:277-302`):
  +thrust, faster dash, bigger magnet. Nothing changes *how* a run plays.
- `MISSION MISSED` (`main.js:824`) is a nag, not a lesson.
- Storm near-miss `+100` and pursuer dodge `+100` already exist
  (`main.js:1516-1527`, `main.js:1606-1610`) - the game's two best *verbs* are
  buried as bonus rows.

### 1.6 The city is a wall, not a toy

Towers are kept `halfDiag + 6.5` off the course line (`world.js:1716-1722`), so
the city is deliberately pushed out of reach. The player only touches it by
accident (wall hit: velocity ×0.5, combo reset, `hero.js:682-691`). Near-miss is
a 50-point probe with an anti-farm throttle (`main.js:895-903`). The richest
asset in the game - 99 colliders, 184 world meshes, three districts - is
punishment furniture. `author-game-levels`: architecture must communicate
movement; here it communicates "don't".

### 1.7 The hero is not readable

Measured from the build (headless Chrome, `.sb-scratch/hero-closeup.png`):
`hero.group` contains **52 meshes + 1 cape mesh = 53 draw calls** - more than
four times the entire city's 12 draw calls (SB-029). The model is a stack of
spheres/capsules/cones with a literal face (nose, jaw, hair tufts,
`hero.js:290-319`), gold cuffs, belt gem, chest badge, shoulder pads, thruster
fins and two flame cones. At chase distance (measured 11.3 u, FOV 64 at run
start) it collapses to *a purple cape with orange limbs*; at close range
(`hero-closeup.png`) it reads as a toy robot with a paper cape.

The silhouette test that matters - fill it black at 64 px - fails: the cape
covers the body, the helmet has no distinct shape, and nothing about the
outline says "hero" rather than "blob". The three-hue suit (coral, cyan,
purple) plus gold competes with a city that is already cyan/pink/violet.

### 1.8 The HUD is the main character

`index.html:17-93` ships, during flight: score capsule, time, mode chip, shard
pill, best pill, three icon buttons, mission card, combo badge + bar + frenzy
banner, dash orb + segmented bar + READY, a hint row, a feather hint, a ghost
chip, and a `CLICK TO AIM` chip injected by JS (`main.js:921-933`). That is
**10+ simultaneous elements**, verified in `.sb-scratch/flight-390x844.png` -
where `CLICK TO AIM` literally overlaps the `SCORE` label. The combo badge is
taller than the hero.

This is the textbook "glassmorphism + neon glow + pill chips" generated-game
HUD: every surface blurred, every edge glowing, emoji as iconography
(`🔊 ⚡ 👻 📷 ⏸`), and a gradient wordmark built from one span per letter
(`index.html:120-122`). The `no-ai-design-slop` removal test deletes most of it
without losing meaning.

### 1.9 What the player can actually get better at

| Skill | Current support | Verdict |
|---|---|---|
| Steering accuracy | 3 competing models, 17 u turn radius | weak |
| Course memory | daily seed, fixed course | exists |
| Combo maintenance | automatic between rings | trivial |
| Risk (near-miss) | 50 pts, anti-farm, no meter | buried |
| Combat | strikes exist (`hero.js:166-211`) but nothing takes damage until SB-037 | absent |
| Boss | world-side exists (SB-034), not wired | absent |
| Line expression | none | absent |

There is no mastery ladder in a run. That is "not fun" in one table.

### 1.10 What survives (do not rip these out)

The flight *feel* substrate is good: velocity-target steering, lateral grip,
dive/climb energy exchange (`hero.js:641-664`) is the right model. The
procedural city is performant and beautiful in stills. The post stack, adaptive
score, verlet cape, telemetry hooks (`window.__skybound`) and harness culture are
real assets. R2 keeps all of them and changes what they are *for*.

---

## 2. Control spec v4 - "point where you want to go"

Bar: **easy in 10 seconds, depth later.** One model, one contract, no dual-purpose
keys, forgiveness that is invisible, and mastery that comes from line choice.

### 2.1 One steering model

The stick is a **screen-space intent**, not a rate. The hero steers toward the
intent direction with a proportional controller, so small pushes make small
corrections and large pushes saturate at a bounded turn rate.

- Intent `(ix, iy)` ∈ [-1, 1]² after deadzone + curve.
- Desired direction = camera basis rotated by `ix * YAW_ARC_MAX` (50°) around
  up and `iy * PITCH_ARC_MAX` (35°) around right. Camera-relative by
  construction: "up on screen" is up.
- Yaw error `e` = signed angle between hero forward (XZ) and desired (XZ).
  Yaw-rate target = `clamp(e * TURN_GAIN, ±TURN_RATE_MAX * carve)`.
- Pitch error to desired pitch; pitch-rate target = `clamp(eP * TURN_GAIN, ±PITCH_RATE_MAX)`.
- `carve = 1 + 0.35 * brake - 0.15 * boost`: braking tightens the turn, boosting
  widens it. This is the depth: speed vs. agility is a live trade, not a stat.

The proportional controller is why it feels good: it never overshoots the intent,
it self-centres when the stick returns, and it has no hidden ramp beyond one
90 ms input smoothing.

### 2.2 The input contract (frozen for SB-042/043)

`main.js` produces exactly one object per frame:

| Field | Type | Meaning |
|---|---|---|
| `ix, iy` | -1..1 | screen-space steer intent (already deadzoned/curved) |
| `boost` | bool | hold: +45% target speed, wider turn radius |
| `brake` | bool | hold: -65% target speed, +35% turn rate |
| `dash` | bool edge | one-shot impulse along the nose (unchanged feel) |

No field is overloaded. `hero.js` consumes only this. Mouse/right stick/right-half
touch drag move the *camera*, never `ix/iy`.

### 2.3 Scheme per device

| Device | Steer | Boost | Brake | Dash | Camera |
|---|---|---|---|---|---|
| Keyboard | WASD / arrows (W climb, S dive, A/D turn) | Shift | Ctrl | Space | mouse drag (optional) |
| Gamepad | left stick | RT | LT | A / X | right stick |
| Touch | floating stick, left 60% (56 px radius) | hold BOOST pad | auto on hard turn + small BRK | 64 px DASH button | auto path camera (no manual) |
| Mouse-only | - | - | - | - | click-drag to orbit, auto-recenters |

Pointer lock becomes **optional camera look**, not a steering mode. The
`CLICK TO AIM` chip dies. Double-tap-to-climb dies.

### 2.4 Assist

Assist is a setting (`OFF / LIGHT / STRONG`, default **LIGHT**) plus a hidden
pity ramp. It is a nudge, never a magnet, and it never fights the player.

**Ring funnel (assist):** when the next un-taken ring is within
`FUNNEL_RANGE 14 u` and within `FUNNEL_CONE 28°` of the hero's heading, and the
player's intent is not steering >60° away from it, bend the *desired direction*
toward the ring by `FUNNEL_STRENGTH * (1 - dist/range) * alignment`
(0.25 LIGHT / 0.45 STRONG, 0 OFF). The player's input still dominates; the funnel
only removes micro-error in the last 14 u.

**Pity ramp:** 3 consecutive missed rings → assist rises one level for the next
3 rings, then decays. Never surfaced in UI, never exceeds STRONG.

**Ground assist:** below y = 5, add a gentle pitch-up (1.5/s) and a visible
street-glow warning. No invisible hard floor.

**Auto-level:** only after 0.35 s with no pitch input, at 0.8/s (was immediate,
1.1/s - `hero.js:615`).

### 2.5 Ring capture (swept, forgiving, invisible)

Replace the 2.8 u sphere with a **swept plane crossing**:

- Ring has a centre `C` and plane normal `N` (already oriented by `lookAt` in
  `world.js:1583`).
- Each frame compute signed plane distances `d0 = (P0-C)·N`, `d1 = (P1-C)·N` for
  previous/current hero positions.
- If `d0` and `d1` straddle 0 (or `|d1| < RING_PLANE_TOL 1.5` while moving
  toward the plane), find the crossing point `X`, then `r = |X - C|`.
- Thread if `r ≤ RING_CAPTURE_R` (**3.4 u** LIGHT; 3.0 OFF; 3.8 STRONG).

This makes "I went through it" true. It also cannot tunnel at any speed, and it
works for rings at any orientation. Magnet stays as an upgrade that *pulls* the
ring to you once capture is near - a visible toy, not the baseline.

### 2.6 Camera v4 - a tool with a job

- **Horizon locked.** Camera bank = 0 (hero banks instead). `CAM_BANK` is the
  single biggest "hard to control" fix after turn rate.
- **Path framing.** Position chases `blend(hero forward, toward next ring,
  CAM_PATH_BLEND 0.35)`, clamped to ±35° from hero forward. Look-at = hero +
  forward*6 + next-ring direction*3.
- **Closer, calmer.** Distance 9.5 + 2.5·speedN; height 3.2 + 0.8·speedN; spring
  K26/D11. FOV 58 base + 8·speedN + 4·dash, bounds 50-78 (was 62 + 2 + 14).
- **Shake budget:** max 0.35 (was 1.0). Smash 0.2, wall 0.5 for 1 frame, dash
  0.05. Handheld drift only at idle, never while steering.
- **Impact, not shake:** threading a ring = 1-frame FOV −2 and 2 u push-in.
- **Reduced motion:** no bank, no shake, no FOV kick, no drift.
- Tower pull-in keeps working (`main.js:1190-1207` is good engineering; keep it).

### 2.7 Tuning table (shipping defaults, every value has a range)

Owner column = the file that owns the value after this wave.

| Group | Name | Value | Range | Owner |
|---|---|---|---|---|
| Input | `INPUT_RAMP` | 0.09 s | 0.05-0.15 | main |
| Input | `STICK_DEADZONE_PAD` | 0.12 | 0.08-0.18 | main |
| Input | `STICK_DEADZONE_TOUCH` | 0.10 | 0.06-0.16 | main |
| Input | `STICK_SATURATION` | 0.95 | 0.85-1.0 | main |
| Input | `STICK_CURVE_EXP` | 1.35 | 1.0-1.8 | main |
| Input | `TOUCH_STICK_R` | 56 px | 48-64 | main |
| Input | `MOUSE_CAM_SENS` | 0.0025 rad/px | 0.001-0.005 | main |
| Input | `CAM_RECENTER_RATE` | 1.5 /s | 0-3 | main |
| Flight | `CRUISE_SPEED` | 28 u/s | 24-34 | hero |
| Flight | `BOOST_MULT` | 1.45 | 1.25-1.6 | hero |
| Flight | `BRAKE_MULT` | 0.35 | 0.2-0.5 | hero |
| Flight | `TURN_RATE_MAX` | 3.2 rad/s | 2.4-4.2 | hero |
| Flight | `TURN_GAIN` (P) | 6.0 | 4-9 | hero |
| Flight | `TURN_CARVE_BRAKE` | +35% | +20..+50% | hero |
| Flight | `TURN_CARVE_BOOST` | −15% | −10..−25% | hero |
| Flight | `PITCH_RATE_MAX` | 2.6 rad/s | 1.8-3.2 | hero |
| Flight | `PITCH_LIMIT_UP` | 0.90 rad | 0.6-1.0 | hero |
| Flight | `PITCH_LIMIT_DOWN` | 1.10 rad | 0.8-1.2 | hero |
| Flight | `AUTO_LEVEL_DELAY` | 0.35 s | 0.2-0.6 | hero |
| Flight | `AUTO_LEVEL_RATE` | 0.8 /s | 0.4-1.2 | hero |
| Flight | `LATERAL_GRIP` | 10 /s | 6-14 | hero |
| Flight | `SPEED_SPRING` | 5.0 /s | 3.5-6.5 | hero |
| Flight | `DIVE_GAIN` | 12 | 8-16 | hero |
| Flight | `CLIMB_COST` | 7 | 4-10 | hero |
| Flight | `DASH_CD` | 1.6 s | 1.2-2.2 | hero |
| Flight | `DASH_IMPULSE` | 22 | 18-28 | hero |
| Flight | `HARD_MAX` | 60 u/s | 55-70 | hero |
| Assist | default level | LIGHT | OFF/LIGHT/STRONG | main |
| Assist | `FUNNEL_RANGE` | 14 u | 10-18 | main |
| Assist | `FUNNEL_CONE` | 28° | 15-40° | main |
| Assist | `FUNNEL_STRENGTH` | 0.25 / 0.45 | 0-0.6 | main |
| Assist | `PITY_MISSES` | 3 | 2-5 | main |
| Assist | `PITY_RINGS` | 3 | 2-5 | main |
| Capture | `RING_CAPTURE_R` | 3.4 u | 3.0-3.8 | main |
| Capture | `RING_PLANE_TOL` | 1.5 u | 1.0-2.0 | main |
| Capture | `RING_VISUAL_R` | 3.4 u | 3.0-3.8 | world |
| Camera | `CAM_DIST` | 9.5 + 2.5·speedN | 8-14 | main |
| Camera | `CAM_HEIGHT` | 3.2 + 0.8·speedN | 2.6-5 | main |
| Camera | `CAM_SPRING_K` | 26 | 18-32 | main |
| Camera | `CAM_DAMP` | 11 | 8-14 | main |
| Camera | `CAM_LOOKAHEAD` | 6.0 | 4-8 | main |
| Camera | `CAM_PATH_BLEND` | 0.35 | 0-0.5 | main |
| Camera | `CAM_PATH_CLAMP` | ±35° | ±20..±45° | main |
| Camera | `CAM_BANK` | 0 rad | 0-0.1 | main |
| Camera | `CAM_FOV_BASE` | 58 | 52-64 | main |
| Camera | `CAM_FOV_SPEED` | 8 | 4-12 | main |
| Camera | `CAM_FOV_DASH` | 4 | 0-8 | main |
| Camera | `CAM_SHAKE_MAX` | 0.35 | 0.2-0.5 | main |
| Camera | `CAM_FOV_BOUNDS` | 50 / 78 | - | main |

### 2.8 What the first 10 seconds look like (scripted)

1. **0.0 s** - one button: TAKE OFF. No mode selector, no pointer lock.
2. **0.3 s** - auto-cruise; a short runway of 3 wide rings dead ahead,
   centred, 26 u apart.
3. **1.2 s** - ring 1 threads with zero input. `+100 · LINK 1`, ring 2 lights up.
4. **2.6 s** - ring 2 requires one small nudge. Funnel catches the rest.
5. **4.5 s** - a billboard drifts into the line; prompt `SPACE / ⚡ DASH`.
6. **6.0 s** - smash. Debris, hitstop 60 ms, sound. `+150`.
7. **8.0 s** - a near-miss corridor: two towers pinch; the flow meter appears
   and fills on proximity. `+50 · FLOW 40%`.
8. **10.0 s** - first pursuer silhouette telegraphs from behind, one dodge fills
   flow to 100 → **OVERDRIVE** for 3 s (speed lines go white, music layer opens).

By 10 s the player has threaded, nudged, dashed, smashed, skimmed, and been
rewarded with a state change - not a number.

### 2.9 Depth later (what a master does differently)

- Holds a high line to bank flow from near-misses, then spends OVERDRIVE on a
  ring cluster for the ×2.
- Brake-carves tight corners to keep a ring chain alive instead of boosting wide.
- Skips a low-value ring to cut a corner and preserve link, because link decays
  by 1, not to 0.
- Uses dash as a corner-cut, not a straight-line speed button.
- Chain-dodges pursuers for flow instead of fleeing them.

---

## 3. Fun loop v2

### 3.1 The fantasy and the core verb

**Fantasy:** you are the fastest thing in a sleeping neon city and the city
itself grades your line.

**Core verb:** *skim* - fly close to mass at speed. Everything else feeds it:
rings give you a line to skim along, pursuers are moving mass, storm bolts are
mass with timing, towers are the wall.

This is already half-built: near-miss probing exists (`hero.js:696-708`),
pursuer dodge exists (`main.js:1635-1638`), storm near-miss exists
(`main.js:1516-1527`). R2 promotes *skim* from a 50-point side-show to the meter
that drives the run.

### 3.2 Flow and Overdrive (replaces combo + frenzy)

`FLOW` 0-100, visible as one thin arc around the reticle (not a HUD panel).

| Source | Flow |
|---|---|
| Ring threaded | +8 (×link) |
| Near-miss tower (<2.2 u) | +6, once per 0.8 s |
| Pursuer dodge (<2.5 u at speed) | +12 |
| Storm bolt near (<2× radius) | +15 |
| Billboard smash | +5 |
| Speed > 0.8·max | +1.5/s |
| Wall hit | −25 |
| Pursuer / lightning hit | −40 |
| Ring missed | −4 |

At 100: **OVERDRIVE** 4 s - score ×2, speed +15%, one hit absorbed, cape/trail
turn white, music layer opens. Flow then drains to 0 at 25/s. This is the
frenzy idea (`main.js:2026`) made continuous and earned instead of a timer gift.

### 3.3 Ring link (replaces combo chain)

Each ring threaded within 2.5 s of the last raises `LINK` 1→5. Link multiplies
ring value (×1..×2.5) and adds a speed kick (+2 u/s per link). A miss drops link
by 1, not to 0. A wall hit drops link by 2. Link is displayed as a small numeral
next to the reticle. This is kinder and more legible than the ×1..×11 chain
(`main.js:746`), and it makes *keeping the line* the skill.

### 3.4 The 10-second loop

Ring → nudge → ring → smash → skim → OVERDRIVE. Every 10 s must contain at
least one *state change* (flow tier, link tier, overdrive, new threat). §2.8 is
the exact first instance.

### 3.5 The 1-minute loop

Three district beats of ~25-30 s, each with one pressure + one reward:

| Beat | District | Teaches | Pressure | Reward |
|---|---|---|---|---|
| 0-30 s | core canyon | line, dash, skim | none → first pursuer | first link ×3, first overdrive |
| 30-60 s | sunset rooftops | climb/dive weave | low roofs + pursuer pair | rescue drones + magnet moment |
| 60-90 s | storm quarter | hazard timing | lightning + boss silhouette | storm near-miss chain, boss gate |

This uses the districts that already exist (`world.js:114-123`) but gives each a
*job* instead of a palette.

### 3.6 The 10-minute loop

Run → results → **one gear pick (1 of 3)** → run with a new toy → unlock.

- Gear picks are run modifiers, not stats: "start with LINK 3", "dash refunds
  on ring", "near-miss heals flow", "magnet base", "overdrive lasts +2 s",
  "storm bolt near-miss ×2".
- Persistent upgrades stay (thrust/dash/magnet) but the *gear* is what makes the
  next run different.
- Every 3rd run unlocks a cosmetic (trail colour, cape pattern) - visible
  identity, no power creep.
- The 3rd-5th run unlocks the Storm Warden gauntlet (uses SB-034/SB-037).

### 3.7 The one-more-run loop (results screen v2)

One screen, one primary action:

1. **Headline:** `RUN 7 · 12,480` and `+380 from best` or `−240 from best · 2 rings from a new best`.
2. **Three ghost splits** at ring 8 / 18 / 28: `ahead +0:02`, `behind −0:01`.
3. **Gear pick:** 3 cards, one tap, always offered (even on a bad run).
4. **Next unlock bar** at its actual percentage: `Turbo Cape II · 80%`.
5. **One button: AGAIN** (Enter/Space/tap). Same mode, fresh variation.
   Shop and leaderboard move off this screen to the menu.
6. No stat wall, no mission tally, no shard arithmetic.

### 3.8 Reward cadence table

| Time band | Beat | Reward | Why it lands |
|---|---|---|---|
| 0-3 s | takeoff, ring 1 | +100, LINK 1 | success before skill |
| 3-8 s | rings 2-3 | LINK 2-3, speed +2/s | line is forming |
| 8-15 s | first billboard | +150, hitstop, debris | first "power" moment |
| 15-25 s | first drone | +300, magnet flash | first "rescue" |
| 25-35 s | first pursuer | dodge +100, FLOW 50 | threat → reward |
| 35-45 s | first overdrive | ×2 for 4 s, music opens | first power fantasy |
| 45-60 s | sunset weave | link ×3 avg, 2 rescues | mastery of climb |
| 60-75 s | storm gate | bolt near +100, flow high | risk pays |
| 75-85 s | boss silhouette / pack | dodge chain, flow 100 | climax |
| 85-90 s | final sprint | score bank, overdrive finish | ending feels earned |
| run end | results | gear pick + next unlock | one more |

Cross-run: run 1 → gear pick; run 2 → upgrade I; run 3 → cosmetic + gear II;
run 4 → upgrade II; run 5 → boss gauntlet.

### 3.9 Difficulty curve

- Speed: +0% at 0 s, +10% at 30 s, +20% at 60 s, +30% in the last 10 s.
- Course: wide rings (verse 1) → offset rings → ring pairs (choose a side) →
  weave gates. SB-040 enforces max step 30 u / max turn 55°.
- Pressure adds **one source at a time**: pursuer after the first smash,
  storm band at 40 s, pursuer pair at 60 s, boss at 80 s.
- Assist pity (§2.4) means a new player never gets stuck on the same ring shape.

### 3.10 Failure cost (kind, not frictionless)

- No death. The timer ends the run.
- Wall graze (impact < 11, already in `hero.js:34`): sparks, speed −15%, no loss.
- Wall hit (impact ≥ 11): stumble 0.6 s (slow-mo 0.6×), link −2, flow −25,
  push-out along the normal, camera recovers. Second hit within 4 s: flow 0.
- Pursuer / lightning hit: knockback, flow −40, link reset, 1.5 s i-frames
  (already exists, `main.js:1624`).
- The storm/pursuer penalties stay (existing −50 is fine as a score pat).

### 3.11 Run contract (replaces rotating missions)

One visible objective per run, chosen at takeoff from the gear screen:
`Thread 10 rings without a wall hit`, `5 near-misses in a row`,
`Fill FLOW to 100 twice`, `Rescue 2 drones`. One line at the top of the
screen, progress as a tiny arc, reward on completion (+shards, +gear charge).
This is a *goal*, not a chore list, and it is chosen by the player.

### 3.12 CUT list (remove, do not add)

| # | Cut | Where | Why | Replacement |
|---|---|---|---|---|
| 1 | Rotating 20 s missions + mission card | `main.js:784-834`, `index.html:55-59` | duplicates the ring loop, pays invisibly | one run contract |
| 2 | Pointer-lock mouse aim as a steering mode + `CLICK TO AIM` chip | `main.js:913-961`, `921-933` | third steering model, overlaps SCORE | mouse = optional camera look |
| 3 | W/S dual-purpose (climb+throttle / dive+brake) | `main.js:1105-1106`, `1137-1139` | one key, two jobs | separate boost/brake |
| 4 | Double-tap-to-climb | `main.js:1006-1015` | undiscoverable gesture | none |
| 5 | Combo badge + combo bar + frenzy banner | `index.html:64-68` | 3 HUD elements for one idea | flow arc + link numeral |
| 6 | Segmented dash orb panel (`READY`) | `index.html:73-85` | second meter panel | small dash pip on reticle |
| 7 | Mode chip + mode selector on first menu | `index.html:42`, `127-141` | splits the player before they've played | one TAKE OFF; Storm Rush unlocks after 3 runs |
| 8 | Ghost chip + capsule/halo ghost | `main.js:213-229`, `index.html:60` | placeholder silhouette, HUD noise | faded hero-silhouette ghost, name only at start |
| 9 | Photo-mode HUD icon | `index.html:46-48` | photo is not a mid-flight verb | pause menu / F |
| 10 | Emoji iconography (`🔊⚡👻📷⏸`) | `index.html:47-50` | generated-HUD tell | one line-icon family |
| 11 | Hint row + feather hint + controls note duplication | `index.html:70-93`, `170-178` | teaches the same thing 3× | one contextual prompt |
| 12 | Procedural face: nose, jaw, hair tufts | `hero.js:290-319` | uncanny toy at every distance | full helmet, visor band |
| 13 | Cape as one wide sheet covering the torso | `hero.js:397-554` | silhouette is a blob | two tails, shorter at shoulder |
| 14 | Thruster fins/nozzles/flames detail stack | `hero.js:338-351` | invisible at 10 u, costs draw calls | one glow shape |
| 15 | Handheld camera drift + camera bank while steering | `main.js:1267-1276` | moves the frame under the player's hands | horizon lock, idle-only drift |
| 16 | `MISSION MISSED` nag | `main.js:824` | punishes with text | silent contract progress |
| 17 | 14 simultaneous DOM score popups | `main.js:723-737` | allocation churn + noise | pooled 3D sprites, max 4 |
| 18 | Per-frame `computeVertexNormals()` on the cape | `hero.js:462-470` | CPU every frame | flat normals or 15 Hz |

---

## 4. Art direction fixes

### 4.1 Rule zero: the player is the only hero

The city is a set. The hero is the subject. Today the city wins on contrast,
detail and hue count, and the hero is a 90 px purple smudge
(`flight-390x844.png`). Every change below serves one sentence: **a silhouette
you could recognise at 64 px, in a colour nothing else in the world owns, in
front of a city that stays quiet.**

### 4.2 Hero spec v3 - "Nova, helmet-first"

| Property | Spec |
|---|---|
| Height | 1.9 u (stay in world scale) |
| On-screen size | ≥ 18% of a 390×844 viewport height at cruise; never < 12% |
| Mesh budget | ≤ 10 meshes, ≤ 3 draw calls (merge by material: shell / accent / glow) |
| Palette | 2 hues + neutral: shell navy `#0B1220`, cape coral `#FF6A4D`, accent warm white `#FFF1E0` |
| Unique hue | warm white + coral is used by *nothing* in the city at high saturation |
| Outline | fresnel rim in accent, intensity 1.5 at grazing; optional 2 px inverted hull |
| Face | none. One wraparound visor band, emissive |
| Silhouette | arrow + two cape tails: crest, shoulder line at 40% height, taper to boots |
| Cape | 8×4 grid split into two tails, rest width 1.6, length 1.6, normals at ≤ 15 Hz |
| Trail | two additive ribbons, width 0.12, length 6 at speed, only when speedN > 0.5 |
| Ground marker | soft ellipse, 1.2 u, opacity 0.35·(1 − alt/40) |

Why: at 64 px, "helmet crest + shoulder line + twin tails" is three distinct
notches; today's blob is zero. The dark shell against the dark city is
intentional - the *cape and rim* carry the read, so the hero is a warm flame in
a cool city instead of another neon sign.

### 4.3 Readability hierarchy (numbers, not adjectives)

Player > next ring > hazard > landmark > city.

| Layer | Emissive | Shape language | Motion |
|---|---|---|---|
| Player | 1.5 rim, white trail | diagonal, asymmetric, flowing | banks, trails |
| Next ring | 1.0, pulse 1.2 s | torus + inward chevrons | pulses, spins slowly |
| Other rings | 0.35 | dim torus | static |
| Hazards | 0.85, pulse 2 Hz | spikes / bolt, red-white | telegraph 0.6 s |
| Landmarks | 0.5 | huge, vertical, unique | still |
| City | ≤ 0.35 | rectangles + window bands | flicker ≤ 10% |

Contrast budget: the city's brightest window must be below the next ring's
dimmest lit pixel, and the hero's rim must be the brightest object in the frame
at cruise.

### 4.4 Ring language

- Radius 3.4 (was 2.4, `world.js:1103`) so a ring is ~3.5 hero heights wide - a
  gate, not a bracelet.
- The next ring gets inward chevrons (4, animated) and a passing pulse.
- Passed rings fade to 0.15 and stop spinning.
- District tint lives only on the torus body; the chevrons are always white.
- Ring pairs (later course) are two half-rings of one colour, so the choice is
  readable.

### 4.5 City restraint

- Unify facade glow into one intensity range (0.2-0.35) across the three
  silhouettes; today every tower competes (`world.js:1064-1099`).
- Far band: fade an extra 15% and desaturate 20%.
- Billboards: keep them warm amber, but cap 2 per screen, and they are the only
  large saturated rectangles.
- Street level: one warm lamp pool per 30 u, not a carpet.
- Tower density: SB-040 owns the corridor shaping (clear ~6 u around ring
  centres, max turn 55°).

### 4.6 HUD

Budget during flight: **4 elements**.

1. Score (top centre, one line, no capsule).
2. Timer (top centre, small, turns warm in the last 10 s).
3. Flow arc + link numeral around the reticle (bottom centre).
4. One contextual prompt (max 2 s, then gone).

Everything else lives in pause/menu/results. No glass during flight: flat
`#0B1220` at 70% with one accent. One type family, three sizes (12/20/40).
No emoji. No gradient wordmark - one flat wordmark with one accent glyph.

### 4.7 Slop list (audit format)

| Priority | Class | Pattern | Evidence | Harm | Remove or fix |
|---|---|---|---|---|---|
| P0 | Quality defect | Aim chip overlaps score | `flight-390x844.png`; `main.js:921-933` | unreadable HUD at the most important moment | remove pointer-lock steering chip; camera look has no chip |
| P1 | Slop pattern | Menu is a long scroll with no affordance | `menu-390x844.png` - at 390×844 the version line sits half-cut at the fold | first impression looks clipped even though the overlay scrolls | compress menu: modes behind one CTA, shop on its own tab |
| P1 | Slop pattern | Glass stack on every surface | `index.html:17-93`, `styles.css` | no hierarchy; everything glows | flat plates, 4-element budget §4.6 |
| P1 | Slop pattern | Emoji as icon set | `index.html:47-50` | reads as generated placeholder | one line-icon family |
| P1 | Slop pattern | Gradient wordmark, one span per letter | `index.html:120-122` | generated-logo tell | flat wordmark + one accent |
| P1 | Slop pattern | 10+ simultaneous HUD elements | `flight-390x844.png` | game is hidden behind its UI | §4.6 budget |
| P1 | Quality defect | Hero unreadable at chase distance | `flight-390x844.png`; 52 mesh count | "player model is shit" | hero v3 §4.2 |
| P1 | Slop pattern | Toy face + hair tufts under a helmet | `hero.js:290-319` | uncanny, competes with visor | full helmet |
| P1 | Slop pattern | Detail confetti at invisible scale | `hero.js:269-278`, `338-351` | draw calls with no visual payoff | merge, ≤ 3 draw calls |
| P1 | Slop pattern | Identical torus rings, colour-only variation | `world.js:1103-1124` | rings don't read as a sequence | §4.4 ring language |
| P2 | Slop pattern | Every tower glows equally | `world.js:1064-1099` | no depth hierarchy at speed | glow range 0.2-0.35 + far desat |
| P2 | Quality defect | Score popups up to 14 DOM nodes + timers | `main.js:723-737` | churn, noise | pooled sprites max 4 |
| P2 | Slop pattern | Ghost is a capsule + halo | `main.js:213-228` | placeholder look | faded hero silhouette |
| P2 | Slop pattern | Five places teach controls | `index.html:70-93`, `170-178`; `main.js:964-969` | noise; player stops reading | one contextual prompt |

The single removal with the largest effect: **the aim chip / pointer-lock
steering mode** - it is the visible tip of the three-model control problem.

---

## 5. Implementation plan (file ownership)

### 5.1 Ownership map

| Order | Item | Files | Depends on | Deliverable |
|---|---|---|---|---|
| 0 | **SB-039** (this) | `docs/skybound-redesign-r2.md`, item | - | this spec |
| 1a | **SB-040** (filed) | `apps/skybound/world.js` | 039 | path legibility, corridor shaping, teaching set pieces, noise cut, ring r 3.4 |
| 1b | **SB-041** (filed) | `apps/skybound/fx.js` | 039 | feedback juice v3, distinct signatures, mix buses |
| 2 | **SB-042** (new) | `apps/skybound/main.js` | 040 | control spec v4: input remap, camera v4, swept capture, assist, HUD budget |
| 3 | **SB-043** (new) | `apps/skybound/hero.js` | 042 interface | hero v3 model, flight response v4, cape perf |
| 4 | **SB-044** (new) | `apps/skybound/main.js`, `meta.js` | 042, 043 | fun loop v2: flow/overdrive/link, results v2, gear pick, run contract, cuts |
| 5 | **SB-045** (new) | `apps/skybound/world.js`, `main.js` | 040, 043, SB-037 | encounters: pursuer teaching, boss gate, storm pacing |
| 6 | **SB-046** (new) | `apps/skybound/fx.js`, `main.js` | 041, 044 | audio mix v2 + music states tied to flow |

Rule: one thread per file per wave. SB-042 and SB-043 may run in parallel
**only because the input contract in §2.2 is frozen**; if either needs to change
it, it reports to the orchestrator instead of editing the other file.

### 5.2 Dependency order and why

1. **SB-040 first** because capture radius, ring radius and corridor width are
   world geometry; changing them after the control tuning would invalidate it.
2. **SB-041 in parallel** because it touches only fx.js and every later item
   consumes its signatures.
3. **SB-042 next** because it owns the one steering model and the camera the
   player actually feels; it can be tested against SB-040's course.
4. **SB-043 alongside** with the frozen contract; it owns the hero's response
   to `(ix, iy, boost, brake, dash)` and its silhouette.
5. **SB-044 after** because the loop rework needs the new controls in place.
6. **SB-045 after SB-037 merges** because the boss fight wiring is the base for
   encounter pacing.
7. **SB-046 last** because the mix follows the final event set.

### 5.3 Acceptance per item

**SB-040 (world.js)**
- 7-seed proof: max ring step ≤ 30 u, max turn ≤ 55°, 0 tower hits on a
  kinematic sweep.
- Ring visual radius 3.4; next-ring emissive 1.0 / others 0.35; chevrons exist.
- Corridor: no tower within 6 u of any ring centre; draw calls ≤ 14; zero-alloc
  update; determinism: core ring positions unchanged across 7 seeds.
- Screenshots: approach with guided path, boss gateway.

**SB-041 (fx.js)**
- Distinct signature per event (ring, smash, near-miss, dodge, wall, bolt, overdrive).
- Voice cap 4 simultaneous SFX; peak meter ≤ 0.95; heap flat over 20 k effects.
- `setMix({music, sfx, ui})`; reduced-motion aware; existing API unchanged.
- Harness green + screenshots of combo burst, near-miss streak, brake flare.

**SB-042 (main.js)**
- Control harness: (1) ring 1 in ≤ 2.0 s holding nothing; (2) no key has two
  jobs; (3) mouse never changes `ix/iy`; (4) assist OFF/LIGHT/STRONG change
  funnel + capture; (5) swept capture at 60 u/s cannot tunnel; (6) camera bank
  = 0 while steering; (7) FOV bounds 50-78; (8) HUD ≤ 4 elements in flight;
  (9) touch stick deadzone/saturation math; (10) pity ramp after 3 misses.
- No console errors in either quality tier; reduced motion path verified.

**SB-043 (hero.js)**
- 64 px black-fill silhouette passes (crest, shoulders, twin tails).
- ≤ 10 meshes / ≤ 3 draw calls; rim shader present; cape normals ≤ 15 Hz.
- Turn-rate response: full intent → 90% yaw authority in ≤ 150 ms; min radius
  at cruise ≤ 10 u.
- Contract test: hero consumes only §2.2 fields; harness 20/20.

**SB-044 (main.js, meta.js)**
- Flow/overdrive/link implemented with the §3.2/§3.3 values.
- Results v2: one primary action (AGAIN), gear pick 3 cards, ghost splits,
  next-unlock bar; no shop on results.
- Missions removed; run contract implemented; meta migration keeps old saves.
- One-tap retry from results in ≤ 1 frame of input.

**SB-045 (world.js, main.js)**
- First pursuer appears only after the first smash; storm band at 40 s; boss
  gate visible at 80 s; telegraphs readable at chase distance.
- Boss fight win/lose path verified end-to-end (with SB-037).
- No offscreen damage: hazard/pursuer hits only when a telegraph was visible.

**SB-046 (fx.js, main.js)**
- Music layers follow flow tiers (not just speed); boss ducks the pad.
- Per-bus gains; mobile-safe volume; mute silences all buses.
- Peak ≤ 0.95, no clipping; reduced-motion respects audio (no stinger spam).

### 5.4 What the orchestrator should NOT do

- Do not bump version or changelog for these items; that happens on merge/deploy
  per AGENTS.md.
- Do not merge SB-042 before SB-040 (capture/ring radius depends on it).
- Do not run SB-042 and SB-044 in parallel (both edit main.js).
- Do not let SB-043 change the input contract unilaterally.

---

## 6. Scored rubric (workflow-score-to-target)

**Benchmark:** flight feel and readability of *Sky: Children of the Light*
(flight), *Superflight* (risk at speed), *Subway Surfers* (one-more-run), and
*Diablo IV* (readability hierarchy) - adjusted for a browser arcade game.

**Anchors:** 10 = best-in-class, 9 = excellent, 8 = polished and intentional,
7 = good with a noticeable flaw, 6 = works but rough, 5 = mediocre execution,
3-4 = clearly broken in places, 1-2 = barely works.

Scores are judgments from the code and the captures listed in Appendix A. Current
column is the v0.9.0 build. Target is the R2 bar (≥ 8 on every row).

| # | Criterion | Current | Evidence | Target | Lever to ≥ 8 |
|---|---|---|---|---|---|
| 1 | Control clarity | **4** | 3 steering models (`main.js:917-961`, `hero.js:609-620`), W/S dual-purpose (`main.js:1105-1139`), hidden double-tap | 8 | §2: one intent model, split boost/brake, delete aim mode |
| 2 | Responsiveness | **6** | 3-stage smoothing (`main.js:29`, `hero.js:21`, `hero.js:610`), turn radius 17.4 u | 8 | TURN_RATE 3.2, TURN_GAIN 6, ramp 0.09 s, camera K26/D11 |
| 3 | Fun in 10 s | **4** | first ring easy, then a blind turn; nothing to smash in the opening; no state change in 10 s | 8 | scripted 10 s (§2.8), billboard at 4.5 s, flow/overdrive |
| 4 | Reward cadence | **5** | shards are score/25 (`main.js:766`), missions pay at run end (`main.js:809`), combo automatic | 8 | §3.8 cadence, flow meter, link numeral, gear pick |
| 5 | Challenge arc | **4** | flat ellipse, random pursuers, no fail, no escalation beyond the clock | 8 | §3.9 one pressure at a time, district beats, boss gate |
| 6 | Visual cohesion | **4** | city 3 palettes, hero 4 hues, HUD glass + gold, rings colour-only | 8 | §4.3 hierarchy, §4.6 HUD budget, one accent per role |
| 7 | Player silhouette | **3** | 52 meshes + cape, blob at 90 px, toy face (`hero-closeup.png`) | 8 | §4.2 hero v3, ring r 3.4, camera 9.5 |
| 8 | Audio feedback | **6** | adaptive score + pickup ladder good; wall/drone hit share `smash`, warning reuses `nearMiss` | 8 | distinct signatures, mix buses, flow-driven layers (SB-041/046) |
| 9 | One-more-run pull | **4** | results = stat wall + shop; no best delta, no new toy, no instant retry | 8 | §3.7 results v2 + gear pick + AGAIN |
| 10 | Performance | **7** | 60 fps desktop verified, mobile DPR tiers, but hero alone is 53 draw calls and post is full-chain | 8 | merge hero to ≤ 3 calls, cape normals ≤ 15 Hz, keep draw ≤ 14 city |

**Summary: current 47/100 (avg 4.7) → target ≥ 80/100 (every row ≥ 8).**
The two lowest rows (player silhouette 3, control clarity 4) are also the two the
user named first; they are the must-win.

Honest caveats:

- Performance is measured on this machine only; mobile is inferred from the
  DPR/tier logic, not re-measured in this thread.
- Visual scores are from three 390×844 captures (menu, flight, close-up), not a
  full motion review; a blind judge could move any row ±1.
- Audio is scored from the API surface and changelog claims (`skybound-changelog.md`
  v0.7.0/v0.8.0), not a listening test.
- After R2, these rows should be re-scored by someone who did not write this
  document, using the same anchors.

---

## Appendix A - Evidence

**Code read for this spec:** `apps/skybound/main.js` (2254 lines),
`hero.js` (836), `world.js` (course/tower/collision sections), `meta.js`
(settings), `index.html`, plus `docs/skybound-design.md` and
`docs/skybound-changelog.md` at v0.9.0.

**Measurements (headless Chrome, 390×844 DPR 2):**
- `hero.group` mesh count **52** + 1 cape mesh = **53**; world group **184**
  meshes but **12** city+landmark draw calls (instancing, per the SB-029
  changelog entry).
- Chase distance at run start **11.3 u**, camera FOV **64°**.
- Colliders **99**, rings **34**.
- HUD elements visible in flight: score, time, mode, shards, best, 3 icons,
  mission, combo badge+bar, dash panel, aim chip, hint row, feather hint -
  **10+**; `CLICK TO AIM` overlaps `SCORE`.

**Captures (`.sb-scratch/`, untracked):** `menu-390x844.png`,
`flight-390x844.png`, `hero-closeup.png`, `chase-spawn.png` (discard -
camera was inside geometry; the three above are the valid evidence).

## Appendix B - Risks / open questions

1. **Scope risk:** §3 cuts a lot (missions, modes, HUD). Orchestrator may want
   Storm Rush kept; the spec keeps it as an unlockable gauntlet, not a
   first-menu choice.
2. **Control risk:** raising `TURN_RATE_MAX` to 3.2 makes the hero twitchy on a
   touch stick. Mitigation: the P-controller + curve 1.35; tune with the
   harness before merging.
3. **Art risk:** the coral/white hero palette must be validated against the
   sunset district (amber/rose) - if it collides, shift the hero to warm
   white + violet cape.
4. **Perf risk:** hero v3 merging by material can blow the 3-draw-call budget
   if the rim shader needs a second pass; fallback is emissive rim in the
   existing material (0 extra passes).
5. **Boss:** SB-045 depends on SB-037 merging; if it slips, ship R2 without the
   boss gate and keep the silhouette.
