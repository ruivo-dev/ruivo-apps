# PRIMAL RIFT — Run Plan & Doors

> Status: engine landed, flow not wired · Owner: WS-1 · Item: PR-092
> Companion to [DESIGN-PROGRESSION.md](./DESIGN-PROGRESSION.md) §2 and §8.2.
>
> This document is the integration contract for the orchestrator. The code is
> in `apps/primal-rift/js/rooms.js` and `apps/primal-rift/js/doors.js`; no flow
> or HUD code has been changed yet.

---

## 1. What landed

| File | Change |
|---|---|
| `js/rooms.js` | `STRATA`, `makeRunPlan`, `planAt`, `Chamber(depth, rng, roomType)` with fight / elite / rest / shop / boss behaviour, boss cadence every 4th depth via `bosses.js`. |
| `js/doors.js` (new) | Pure door offer: `makeDoorState`, `doorOptions`, `moveDoor`, `confirmDoor`, plus an optional `drawDoorChoices` HUD helper. |
| `docs/primal-rift/doors.md` (this file) | Integration steps. |

Nothing else was touched. `main.js`, `hud.js`, `player.js`, `enemies.js` and the
boss files are unchanged.

---

## 2. Run plan

`makeRunPlan(rng)` returns 20 entries, one per depth:

```js
{
  depth: 6,
  stratum: 2,                 // 1..5
  stratumId: 'drowned_vault',
  stratumName: 'The Drowned Vault',
  theme: 'drowned',           // a THEMES name
  boss: null,                 // boss id on a boss depth, else null
  archetype: 'combat',        // fight | combat | utility | boss
  doors: [ { type: 'fight', key: '1' }, { type: 'elite', key: '2' } ],
}
```

Per stratum (four depths):

| Depth in stratum | Archetype | Doors |
|---|---|---|
| 1 | `fight` | fight · fight (forced) |
| 2 | `combat` | fight · elite (S2+ rolls elite at 60%), else fight · fight |
| 3 | `utility` | rest · shop or shop · rest (order rolled) |
| 4 | `boss` | boss · boss (one gate, two framings) |

Boss depths are **4, 8, 12, 16, 20** and resolve through
`bossForDepth(depth)` in `bosses.js` (Cinder → Leviathan → Warden → Tempest →
Hollow). Every depth still offers two door cards so the keyboard contract
(`1` / `2`, `J`) is uniform; on a gate both cards lead to the same room and
`gate: true` lets the HUD draw them as one gate if desired.

`planAt(plan, depth)` is the lookup used by the door module. It accepts a
supplied plan or falls back to the canonical seeded plan, and maps depths past
20 back onto the authored strata for endless.

---

## 3. Door API

```js
import { makeDoorState, doorOptions, moveDoor, confirmDoor, drawDoorChoices }
  from './doors.js';
```

| Call | Meaning |
|---|---|
| `makeDoorState(plan, depth, rng)` | Offer for **entering** `depth` (normally `world.depth + 1`). Returns `{ depth, stratum, stratumName, theme, boss, archetype, doors, index, confirmed, tilt }`. |
| `doorOptions(state)` | The two door cards: `{ index, key, type, title, subtitle, reward, risk, color, gate }`. |
| `moveDoor(state, dir)` | `-1` left / `+1` right, wraps. Returns the new index. |
| `confirmDoor(state)` | Returns `{ type, next }`; `next` is `{ depth, roomType, stratum, stratumName, theme, boss }` ready to build a `Chamber`. |
| `drawDoorChoices(ctx, state, world, time)` | Optional full-resolution HUD overlay. Call it from `drawHUD` when `world.doorState` is set, or ignore it and draw your own. |

All functions are pure except the small mutations on `state`
(`index`, `confirmed`). All randomness is the seeded `rng` passed in.

---

## 4. Chamber behaviour

`new Chamber(depth, rng, roomType)`:

| `roomType` | Waves | `chamber.state` | Notes |
|---|---|---|---|
| `fight` (default) | normal waves | `fight` | Unchanged flow: waves → `reward` → `world.offerBoons()`. |
| `elite` | normal + 1 extra wave | `fight` | The extra (last) wave is forced elite with one affix (`volatile` / `swift` / `armored`). |
| `rest` | none | `rest` | `chamber.rest.options`; resolve with `chamber.resolveRest(world, i)`. |
| `shop` | none | `shop` | `chamber.shop.stock`; `chamber.buy(world, i)`, `chamber.rerollShop(world)`, `chamber.leaveShop()`. |
| `boss` | the boss | `fight` | Spawns `bossForDepth(depth)` through `world.spawnBoss(x, y, bossId)`. |

Back-compat: `new Chamber(depth, rng)` still works. With no room type it uses
`defaultRoomType(depth)` = `boss` on every 4th depth, `fight` otherwise.

### Rest room

```js
const res = world.chamber.resolveRest(world, index); // 0..2
// { ok, id: 'heal'|'reroll'|'vitality', rerollBoons, next: 'chamber' }
```

- `heal` heals 30% max HP.
- `vitality` gives +8 max HP and heals 8.
- `reroll` changes nothing by itself: `rerollBoons` is `true` and main should
  reroll the next boon offer.

### Shop room

```js
const buy = world.chamber.buy(world, index);
// { ok, boon, price } or { ok:false, reason:'sold'|'insufficient', ... }
```

`buy` spends `world.embersEarned` (the run purse) and marks the card sold; it
does **not** apply the boon. Main should call `boon.apply(world.player)` and
push the id/name into `world.boonIds` / `world.runBoons`, exactly like
`pickBoon`. Prices: common 30, rare 55, element 60, epic 85; reroll 15.

---

## 5. Integration steps (main.js + hud.js)

### 5.1 Start a run

In `newRun()`:

```js
world.runPlan = makeRunPlan(world.rng);   // one plan per run
world.doorState = null;
world.chamber = new Chamber(1, makeRng(world.rng.int(1, 1e9)), 'fight');
```

Depth 1 is always a forced fight, so it can start directly.

### 5.2 Show doors after a boon pick

Today `pickBoon()` calls `nextChamber()` directly. Replace that call with a
door offer:

```js
function pickBoon(i) {
  /* ...existing apply/push/clear... */
  world.doorState = makeDoorState(world.runPlan, world.depth + 1, world.rng);
}
```

In `tick()`, while `world.doorState` is set (and before normal combat input):

```js
if (input.tap('left'))  moveDoor(world.doorState, -1);
if (input.tap('right')) moveDoor(world.doorState, 1);
if (input.tap('b1')) world.doorState.index = 0;
if (input.tap('b2')) world.doorState.index = 1;
if (input.tap('confirm')) {           // J
  const { type, next } = confirmDoor(world.doorState);
  world.doorState = null;
  enterChamber(next.depth, type);
}
```

`enterChamber(depth, type)` replaces `nextChamber()`:

```js
function enterChamber(depth, type) {
  world.depth = depth;
  syncWeaponTier();
  world.chamber = new Chamber(depth, makeRng(world.rng.int(1, 1e9)), type);
  world.chamber.start(world);
  music.setMood({ depth, combat: 0, boss: world.chamber.isBoss ? 1 : 0, hp: world.player.hp / world.player.maxHp });
}
```

The old `nextChamber()` can stay as a thin wrapper that picks
`planAt(world.runPlan, world.depth + 1).doors[0].type` for tests.

### 5.3 Rest and shop states

After `chamber.start(world)`, the chamber may already be in `rest` or `shop`.
Gate the normal combat input on `world.chamber.state`:

```js
if (world.chamber.state === 'rest') {
  if (input.tap('b1') || input.tap('b2') || input.tap('b3')) {
    const res = world.chamber.resolveRest(world, idx);
    if (res.ok) {
      if (res.rerollBoons) world.rerollNextBoons = true;
      world.doorState = makeDoorState(world.runPlan, world.depth + 1, world.rng);
    }
  }
  return;
}

if (world.chamber.state === 'shop') {
  if (input.tap('b1') || input.tap('b2') || input.tap('b3')) {
    const res = world.chamber.buy(world, idx);
    if (res.ok) { res.boon.apply(world.player); world.boonIds.push(res.boon.id); world.runBoons.push(res.boon.name); }
  }
  if (input.tap('cast')) world.chamber.rerollShop(world);
  if (input.tap('confirm')) {
    world.chamber.leaveShop();
    world.doorState = makeDoorState(world.runPlan, world.depth + 1, world.rng);
  }
  return;
}
```

Because `Chamber.update()` returns early unless `state === 'fight'`, no waves
spawn while a utility room is open.

### 5.4 Boss gate

At depths 4/8/12/16/20 the plan has `type: 'boss'`. On confirm,
`enterChamber(next.depth, 'boss')` builds a boss chamber and `start()` calls:

```js
world.spawnBoss(WW / 2, 110, this.bossId);
```

**`world.spawnBoss` must accept the id** (currently it ignores it and always
builds the Warden):

```js
world.spawnBoss = (x, y, id = null) => {
  const bossId = id || bossForDepth(world.depth) || 'rift_warden';
  const b = makeBoss(bossId, x, y, world.depth, world.rng);
  world.enemies.push(b);
  world.boss = b;
};
```

The existing banner, boss HUD bar and death → boon flow are unchanged. After
the boss boon pick, doors are offered again (5.2). `killBoss` should eventually
read `b.reward` instead of the hard-coded `30 + depth * 6`, but that is PR-093
economy work, not this item.

### 5.5 HUD

In `drawHUD`, after the boon overlay branch:

```js
if (world.doorState) drawDoorChoices(ctx, world.doorState, world, world.clock);
```

`drawDoorChoices` already draws the dim backdrop, the two cards, the selected
accent, reward/risk copy, key badges and the thin-purse hint. It is optional:
replace it with your own art without touching the state API.

---

## 6. Determinism

Every roll comes from the seeded rng passed in:

- plan: elite chance, rest/shop order
- chamber: wave composition, elite affix, shop stock and rerolls
- doors: lookup plus a visual `tilt` roll

There is no `Math.random` in `rooms.js` or `doors.js`.

---

## 7. Validation

Run in a temp copy (the app has no build step and no `package.json` type):

```sh
node --check rooms.mjs   # copy of js/rooms.js
node --check doors.mjs   # copy of js/doors.js
```

Functional checks used during development (temporary ESM copy of `js/`):

- plan length 20; boss depths `[4, 8, 12, 16, 20]`; 5 bosses
- same seed → identical plan and identical door state
- all 20 depths offer two distinct door options
- `moveDoor` wraps 0 → 1 → 0; `confirmDoor` returns the boss id at depth 4
- every room type constructs, starts and draws; all 7 themes draw
- elite chamber has one extra wave and the forced affix lands on it
- rest heal, shop buy/reroll/leave all resolve

---

## 8. Follow-ups

1. Wire the flow in `main.js` (§5) and the door overlay in `hud.js`.
2. Teach `world.spawnBoss` the boss id and make `killBoss` read `b.reward`.
3. Add rest/shop screens to the HUD (the state API is ready).
4. Endless past depth 20 currently maps back onto the authored strata and
   falls back to the Warden when `bossForDepth` has no boss; add the Ascendant
   rotation and ×1.15 HP loop in a later item.
5. Elite affix is applied after spawn because `world.spawnEnemy` does not take
   an affix yet; add an optional affix argument to the world API when convenient.
