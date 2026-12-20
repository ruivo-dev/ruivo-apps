# PRIMAL RIFT — Progression & Meta

> Boons, the Threshold hub and its Sigils, and the room schedule a descent
> follows. Code: `apps/primal-rift/js/boons.js`, `apps/primal-rift/js/hub.js`.

---

## 1. Boons

32 boons in `BOONS`, each `{ id, name, rarity, tag, desc, apply(player) }`.
`apply` only touches the player fields the progression system owns: `maxHp`,
`hp`, `element`, `dash.max`, `dash.charges` and
`stats.{dmgMul,speedMul,crit,maxDash,dashRegen,lifesteal,castCdMul,knockMul,armor}`.

### Rarities

| Rarity | Weight | Role |
|---|---|---|
| common | 60 | bread-and-butter stats, keeps early picks readable |
| rare | 26 | the first real spikes |
| element | 10 | re-attune the hero mid-run |
| epic | 6 | run-defining, should feel like a moment |

`offerBoons(rng, ownedIds, count = 3)` filters out owned ids, then draws
without replacement using those weights. A boon sharing a tag with something
already owned gets a ×1.35 nudge (`TAG_AFFINITY`), so a run converges on a
build instead of staying a bag of stats. It can never return the same boon
twice or one that is already owned. `RARITY_WEIGHT` and `boonById(id)` are
exported for tooling.

### Boons by tag

| Tag | Boons |
|---|---|
| **burn** | Cinder Grip (c), Pyre Heart (r), Phoenix Core (e), Wildfire (el) |
| **chain** | Attunement (c), Voltaic Coil (r), Storm Heart (e), Tidecall (el), Storm Seed (el) |
| **poise** | Keen Edge (c), Tectonic Grip (c), Quake Fist (r), Colossus (e), Stonewake (el) |
| **mobility** | Fleetfoot (c), Quickstep (c), Streaming Edge (c), Rift Step (r), Gale Force (e), Gale Bind (el) |
| **leech** | Sanguine Rune (r), Bloodpact (r), Crimson Feast (e) |
| **mark** | Hunter Eye (c), Fracture Point (r), Void Lens (r), Executioner (e), Null Pact (el) |
| **guard** | Ember Heart (c), Warding Sigil (c), Iron Skin (r), Aegis Eternal (e) |

`(c)` common · `(r)` rare · `(e)` epic · `(el)` element.

Element boons set `player.element`; they stack with the hero's starting
element only in the sense that the last one picked wins. Distinguishing hero
identity from boon infusion is PR-083.

---

## 2. The Threshold hub and Sigils

The hub is data, not storage: `makeHub(meta)` reads the `save.js` meta object
`{ embers, bestDepth, runs, unlocked }` and `buySigil` mutates only that object.
The caller persists with `saveMeta(meta)`.

Ranks live inside `meta.unlocked` as strings `sigil:<id>:<rank>`; any other
unlocked entries are preserved. `makeHub` returns `{ meta, ranks, others }`.

### Sigil economy

| Sigil | Effect per rank | Base cost | Max rank |
|---|---|---|---|
| Vital Ember | +12 max health | 40 | 5 |
| Fleet Sigil | +4% move speed | 35 | 5 |
| War Sigil | +6% damage | 50 | 5 |
| Keen Sigil | +3% crit | 60 | 3 |
| Ward Sigil | −3% damage taken | 60 | 3 |
| Rift Sigil | +1 dash charge | 80 | 2 |
| Blood Sigil | +2% lifesteal | 55 | 4 |
| Quick Sigil | −6% cast cooldown | 45 | 4 |

- Rank 1 costs `cost`; rank N costs `cost * N` (`sigilCost(sigil, rank)`), so
  each sigil gets meaningfully more expensive as it deepens.
- `buySigil(hub, id)` returns `{ ok: true, reason: 'bought', cost, rank }` or
  `{ ok: false, reason }` with `unknown-sigil`, `max-rank` or
  `insufficient-embers`. It cannot overspend or exceed `maxRank`.
- Embers come from a run's `world.embersEarned` (banked on death in
  `world.playerDied`) plus boss bonuses. A depth-6 run is worth roughly one
  cheap rank.
- `applyPermanent(player, hub)` applies every owned rank to a fresh player.

---

## 3. Room schedule

`ROOM_TYPES` = `{ fight, elite, rest, shop, boss }` (metadata: id, name, desc),
`ROOM_TYPE_ORDER` lists them in display order, and `rollRoomType(depth, rng)`
returns the type id for a depth:

| Rule (checked in order) | Result |
|---|---|
| depth 1 | `fight` |
| depth % 6 === 0 | `boss` |
| depth % 3 === 0 | `elite` |
| depth % 5 === 0 | `shop` |
| depth % 4 === 0 | `rest` |
| depth ≥ 7, rng chance 12% | `rest` or `shop` (coin flip) |
| otherwise | `fight` |

So depths 1–12 run: fight, fight, elite, rest, shop, boss, fight, rest, elite,
shop, fight, boss. Boss outranks elite on 6/12/18, and shop outranks rest on
20/40. `rng` is optional; without it the schedule is fully deterministic.

---

## 4. Integration steps for `main.js`

1. **Import the helpers.**
   ```js
   import { makeHub, buySigil, applyPermanent, rollRoomType, ROOM_TYPES } from './hub.js';
   import { sigilById } from './hub.js';
   ```
2. **Build the hub once, next to the meta load.**
   ```js
   const meta = loadMeta();
   const hub = makeHub(meta);
   ```
3. **Apply permanents when a run starts**, right after `new Player(...)` in
   `newRun`:
   ```js
   world.player = new Player(WW / 2, WH / 2, hero);
   applyPermanent(world.player, hub);
   world.hpLag = world.player.maxHp;   // already set later; keep the order
   ```
4. **Route chamber creation through the room schedule.** In `newRun` and
   `nextChamber`, compute `const roomType = rollRoomType(world.depth, world.rng);`
   and pass it to `Chamber` (constructor or `start`). `rooms.js` is not owned by
   this workstream: the follow-up is to let `Chamber` accept `roomType` and
   branch on it, replacing its current `isBoss = depth % 3 === 0` with
   `roomType === 'boss'`.
5. **Branch per room type** in the chamber director:
   - `fight` / `elite` / `boss`: existing wave flow; elite scales waves ×1.3 and
     offers a rare-weighted pick; boss keeps the Warden gate.
   - `rest`: no waves, show a small menu (heal 30%, or reroll, or leave), then
     call `world.offerBoons()` or skip straight to `nextChamber`.
   - `shop`: no waves; show 2–3 cards paid with Embers (spend from
     `world.embersEarned` before it is banked, or bank first and spend from
     `meta.embers` through the hub).
6. **Threshold screen (optional next step).** Add a `mode: 'hub'` alongside
   `'select'`: list `SIGILS`, show `meta.embers` and each owned rank, call
   `buySigil(hub, id)` on confirm and `saveMeta(meta)` after a successful buy.
   Then start the run as today.
7. **Persist once per change**, not per frame: `saveMeta(meta)` after a purchase
   or at run end (`world.playerDied` already does it).

### Checklist

- [ ] hub built from the loaded meta
- [ ] `applyPermanent` after every `new Player`
- [ ] `rollRoomType` drives chamber setup
- [ ] `saveMeta` after sigil purchases
- [ ] epic rarity color added to `hud.js`'s `RARITY` map (currently falls back
      to the common color)
