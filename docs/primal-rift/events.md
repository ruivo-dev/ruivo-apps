# PRIMAL RIFT — Chamber Events & Arena Hazards

> Status: shipped in `js/rooms.js` + `js/hazards.js` · Owner: encounters
> Companion to [GDD.md](./GDD.md), [DESIGN-PROGRESSION.md](./DESIGN-PROGRESSION.md),
> [doors.md](./doors.md) and [bestiary.md](./bestiary.md).

This document is the contract for the encounter layer. It covers the public
chamber API, the five event types, the five hazard types, the element
interactions, determinism rules and the exact integration steps for
`main.js` / `hud.js`.

---

## 1. What changed

| File | Change |
|---|---|
| `js/hazards.js` | **New.** `HazardField`, `makeHazardField`, `HAZARD_INFO`, `THEME_HAZARDS`, `ELEMENT_INTERACTIONS` and the five hazard state machines. |
| `js/rooms.js` | `Chamber` now rolls one **event** per combat room and seeds a **hazard field**. Events are the clear condition; hazards update/draw with the arena. New `EventCrystal` entity. |
| `js/main.js` / `js/hud.js` | **Unchanged.** `main.js` already calls `chamber.update(dt, world)` and `chamber.draw(ctx, time)`, so events and hazards run without edits. Optional HUD polish is in §7. |

No public interface was removed. `new Chamber(depth, rng)` (two args) still
works exactly as before; it simply gets the new encounter layer.

---

## 2. Chamber public API

`Chamber` is still constructed as:

```js
const chamber = new Chamber(depth, rng, roomType); // roomType optional
chamber.start(world);
// each fixed step:
chamber.update(STEP, world);
// each render:
chamber.draw(ctx, world.time);
```

### Fields main.js can poll

| Field | Type | Meaning |
|---|---|---|
| `chamber.state` | `'fight' \| 'reward' \| 'rest' \| 'shop' \| 'done'` | Same lifecycle as before. An event completing sets `'reward'`. |
| `chamber.event` | object \| null | The rolled event descriptor: `{ id, name, banner }` (see `EVENT_TYPES`). `null` in rest/shop rooms. |
| `chamber.eventId` | string \| null | `'clear' \| 'survive' \| 'crystals' \| 'hold' \| 'hunt' \| 'boss'`. |
| `chamber.eventState` | `'active' \| 'done' \| 'idle'` | `'idle'` for utility rooms, `'done'` once the event completed. |
| `chamber.objectiveText` | string | Short player-facing line, e.g. `SURVIVE 12s`, `SHATTER CRYSTALS 2/3`, `HOLD THE ZONE 46%`, `HUNT THE ELITE`. Updated every step. |
| `chamber.progress` | `0..1` | Completion fraction for a progress bar. `1` when done. |
| `chamber.hazards` | `HazardField` \| null | Active hazards (`null` in rest/shop/boss rooms). |
| `chamber.eventTarget` | object \| null | The elite being hunted (a normal enemy object). |
| `chamber.crystals` | array | The crystal objectives (`EventCrystal` instances, also present in `world.enemies`). |
| `chamber.holdZone` | `{x,y,r}` \| null | The hold-the-zone circle. |

Everything else (`waves`, `wave`, `pending`, `banner`, `bannerText`, `rest`,
`shop`, `bossId`, `bossDef`, `eliteAffix`, `eliteWave`, `lights`, `theme`) keeps
its previous meaning. Hazard lights are appended to `chamber.lights` with an
extra `hazard` reference so `main.js`'s light map picks them up; the brazier
draw skips them.

### Lifecycle

```
start(world)
  ├─ rest/shop  → state 'rest'/'shop' (no event, no hazards)
  ├─ boss       → spawn boss, state 'fight', event 'boss'
  └─ fight/elite→ queueWave() + startEvent()
                    │
                    ▼
             update() each step
               ├─ hazards.update(dt, world)
               ├─ spawn pending foes
               └─ event progress
                    │
                    ▼  event complete
             finish(world)
               ├─ state = 'reward', progress = 1
               ├─ banish leftover foes
               └─ world.offerBoons()
```

`finish()` is the same hand-off the old wave clear used
(`state = 'reward'; world.offerBoons()`), so the boon pick, door choice and
depth advance are unchanged.

---

## 3. Events

One event is rolled in the `Chamber` constructor from the seeded rng:

| Room type | Weights |
|---|---|
| `fight` | clear 34 · survive 22 · crystals 16 · hold 16 · hunt 12 |
| `elite` | hunt 34 · clear 18 · survive 16 · crystals 16 · hold 16 |
| `boss` | always `boss` |
| `rest` / `shop` | none |

`pickChamberEvent(rng, roomType)` is exported for fixtures.

| Event | Objective | Completion | Pressure |
|---|---|---|---|
| `clear` | Kill every wave. | Original wave director: all waves spawned and no live foe. | Normal waves. |
| `survive` | Stay alive for `16 + min(26, depth·2)` seconds. | Timer reaches 0 (leftover foes are banished). | Normal waves, then a recycled wave every 3.6 s while fewer than 7 foes are alive. |
| `crystals` | Break 3 crystals. | All crystals `dead`. | Same support pressure. |
| `hold` | Stand in the zone for `6 + min(8, depth·0.35)` seconds. | Held time reaches the target. Leaving the zone drains at half rate. | Same support pressure. |
| `hunt` | Kill the marked elite. | `eventTarget.dead`. | Same support pressure. |
| `boss` | Kill the stratum boss. | No live foe (the boss is the only foe). | Boss only. |

Notes:

- Crystals are `EventCrystal` objects pushed into `world.enemies`. They
  implement the slice of the Enemy interface the combat pipeline touches
  (`x/y/r/hp/maxHp/dead/statuses`, `update`, `hurt`, `draw`), so the player's
  existing sweep, projectiles and `world.damageEnemy` break them with **no**
  changes to `player.js` or `main.js`.
- The hunt target is a normal `Enemy` with a forced affix
  (`volatile`/`swift`/`armored`) and `isEventTarget = true`. Its marker ring is
  drawn by `Chamber.draw`.
- Support pressure recycles `makeWave()`; it never touches `chamber.wave`, so
  the elite-wave affix logic still works.
- On completion, `banish()` marks remaining foes dead and releases the shared
  attack token (no kill reward). This prevents foes leaking into the next
  chamber and prevents a stale token from stalling the next room.
- If the player dies, `main.js` sets `world.dead`; the chamber stops updating
  events that step, so an event can never open a reward while the death screen
  is up.

### Adding a new event

1. Add `{ id, name, banner }` to `EVENT_TYPES` and a weight to `EVENT_WEIGHTS`.
2. Initialise in `Chamber.startEvent()`.
3. Advance in `Chamber.updateEvent()` (set `progress` + `objectiveText`, call
   `this.finish(world)` when done).
4. Draw any world-space objective in `Chamber.draw()`.
5. Add a headless fixture to the harness in §8.

---

## 4. Hazards

`makeHazardField(depth, rng, theme, { elite })` builds 2–6 hazards
(`2 + floor(depth/4)`, +1 in elite rooms, capped at 6). Kinds are shuffled from
the theme's rotation, and placement keeps the centre spawn clear and hazards
58 px apart.

| Kind | Element | Cycle | Telegraph → active | Effect |
|---|---|---|---|---|
| `vent` | fire | 4.3 s | 1.0 s warn → 0.9 s erupt | Erupts in r 13: damages the player and enemies inside every 0.22 s, applies Burn. |
| `pool` | water | persistent | ripples | Slows the player (velocity drag) and refreshes Soak on foes inside. Conducts when charged. |
| `gust` | wind | persistent | streaks | Pushes the player and foes along a seeded cardinal direction. |
| `collapse` | earth | 6.1 s | 0.9 s crack → 0.4 s fall | Tile falls: damages bodies standing on it, knocks foes outward. |
| `spikes` | earth | 3.5 s | 0.55 s glint → 0.7 s up | Spikes impale bodies on the plate, knocking foes away. |

Every hazard:

- starts in an idle/stable window, so its first activation is always
  telegraphed;
- has a draw pass made of whole-pixel rects/circles on the art grid;
- damages **both** sides where it makes sense (pools only afflict, gusts only
  push);
- exposes `glow` so `Chamber.syncHazardLights()` can pulse its light-map anchor.

### Element interactions

The player's equipped element (`world.player.element`) counters or empowers a
hazard:

| Player element | Hazard | Interaction |
|---|---|---|
| fire | vent | Takes 40% vent damage. |
| water | vent | Extinguishes an erupting vent for 1.6 s (steam burst). |
| water | pool | No drag: swims freely. |
| lightning | pool | Charges it: every 0.8 s it zaps up to 3 foes inside (lightning damage + Shock). A shocked foe in the pool charges it too. |
| earth | collapse | Takes 50% fall damage. |
| earth | spikes | Takes 50% spike damage. |
| wind | gust | Pushed at 30% on yourself, but foes are pushed 35% harder. |

Enemies always take the hazard's elemental effect (Burn, Soak, Shock, Earth
damage). Hazards route damage through `world.damageEnemy` when it exists so the
normal reaction/feedback pipeline runs, and fall back to `entity.hurt` in
headless fixtures.

### HazardField API

```js
import { makeHazardField, HazardField, HAZARD_INFO, THEME_HAZARDS } from './hazards.js';

const field = makeHazardField(depth, rng, theme, { elite: false });
field.update(dt, world);   // world needs player, enemies, particles, audio,
                          // damageEnemy (optional), releaseToken (optional)
field.draw(ctx, time);
field.length;             // number of hazards
field.byKind('vent');      // array of hazards
field.lightAnchors();      // [{x,y,r,hex,fl,hazard}] for chamber.lights
```

`HAZARD_INFO[kind]` gives `{ name, element }`; `THEME_HAZARDS[themeName]` is the
biome rotation (ember, cinder, drowned, stone, gale, storm, hollow).

---

## 5. Determinism

- Every roll uses the `rng` passed to `Chamber` / `makeHazardField`: event pick,
  hazard kind order, hazard position, phase offset, bubble/ripple seeds, wave
  recycling, elite affix.
- No `Math.random` anywhere in `rooms.js` or `hazards.js`.
- Draw-only jitter is `Math.sin(seed + time·k)`, a pure function of the
  hazard's seeded phase and the render clock.
- Same depth + seed ⇒ same event and same hazard layout (verified headlessly).

---

## 6. Integration: `main.js`

**Required: none.** The existing calls already drive the system:

```js
world.chamber.update(dt, world);      // hazards + event progress
...
world.chamber.draw(actx, world.time); // hazards, zone, markers, progress
```

The event's completion path calls the same `world.offerBoons()` the old wave
clear did, so boons/doors/depth advance are untouched.

Optional hooks (only if you want more feedback):

1. **Music mood** already switches on the enemy count. To react to events:

   ```js
   const ev = world.chamber && world.chamber.eventId;
   music.setMood({ combat: 1, boss: world.boss ? 1 : 0, event: ev || null });
   ```

2. **Boss/objective banner.** `chamber.bannerText` is already set to the event
   banner; `hud.js`'s existing banner code reads it.

3. **Test hooks.** Nothing new is required. From the console:

   ```js
   const c = __game.chamber;
   c.eventId = 'hold'; c.event = { id: 'hold', name: 'Hold the Zone' };
   c.startEvent(__game.world);   // seeds the zone
   ```

4. **Cleanup contract.** Objective events banish leftovers before
   `offerBoons()`, so do not clear `world.enemies` again in the reward path.

---

## 7. Integration: `hud.js`

`Chamber.draw` already draws a small progress bar in the bottom wall band and
the hunt/zone markers in the arena. If you want the objective line in the HUD,
poll the fields (no imports are needed):

```js
const c = world.chamber;
if (c && c.event && c.eventState === 'active' && c.state === 'fight') {
  text(ctx, c.objectiveText, SW / 2, 64, 13, '#e8dcc0', 'center');
  const w = 220;
  ctx.fillStyle = 'rgba(8,10,16,0.8)';
  ctx.fillRect(SW / 2 - w / 2, 76, w, 6);
  ctx.fillStyle = '#ffcf6d';
  ctx.fillRect(SW / 2 - w / 2, 76, w * c.progress, 6);
}
```

Suggested placement: under the depth line, above the boss bar. Keep it one line
(24 characters or fewer by design).

---

## 8. Back-compat checklist

- Two-argument `new Chamber(depth, rng)` still returns a `fight` chamber with
  waves (verified in the harness).
- Room types `fight / elite / rest / shop / boss` keep their constructors,
  flags (`isBoss`, `isElite`, `isRest`, `isShop`), `start()`, `update()`,
  `draw()`, `resolveRest()`, `buy()`, `rerollShop()`, `leaveShop()`.
- `makeRunPlan()`, `planAt()`, `defaultPlan()`, `defaultRoomType()`, `STRATA`,
  `THEMES`, `themeForDepth()`, `stratumForDepth()`, `RUN_DEPTHS` are unchanged.
- `doors.js` is untouched; the 20-depth plan still produces fight/elite/
  rest/shop/boss doors.
- Rest and shop rooms get no hazards and no event; boss rooms keep their own
  arena mechanics and get no extra hazards.

---

## 9. Validation

Syntax:

```sh
cp apps/primal-rift/js/rooms.js   /tmp/rooms.mjs   && node --check /tmp/rooms.mjs
cp apps/primal-rift/js/hazards.js /tmp/hazards.mjs && node --check /tmp/hazards.mjs
```

Headless harness (copy `apps/primal-rift/js` next to a `package.json` with
`{"type":"module"}`, then run a fixture that builds a mock world). It covers:

- each event (`clear`, `survive`, `crystals`, `hold`, `hunt`, `boss`) reaching
  `state === 'reward'` with `progress === 1`;
- same seed ⇒ same event id and identical hazard positions;
- the two-argument `Chamber` constructor still producing waves + event API;
- every hazard kind damaging foes (and the player where it should), the gust
  displacing the player, and the water pool leaving a Water-attuned player's
  velocity untouched;
- a walk of the 20-depth run plan through `makeDoorState` / `confirmDoor`,
  starting every room type without throwing.

Current result: **all checks pass** (`node --check` clean on both modules).
