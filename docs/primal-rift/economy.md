# PRIMAL RIFT — Economy & Save v2

> Status: data layer landed, wiring not done · Owner: PR-093 · Item 4
> Companion to [DESIGN-PROGRESSION.md](./DESIGN-PROGRESSION.md) §3.4, §6 and
> §8.4.
>
> This document is the integration contract for the orchestrator. The code is in
> `apps/primal-rift/js/economy.js` (new), `apps/primal-rift/js/save.js` and
> `apps/primal-rift/js/hub.js`. `main.js`, `hud.js`, `hub-ui.js`, `doors.js`,
> `rooms.js` and the boss files are unchanged.

---

## 1. What landed

| File | Change |
|---|---|
| `js/save.js` | Versioned v2 schema, `migrateMeta` / `migrateV1toV2`, new key with legacy fallback, unlock/spend helpers. `loadMeta` / `saveMeta` API unchanged. |
| `js/economy.js` (new) | Payout model, shop prices, Sigil cost curve and sink totals, `auditEconomy()`. Pure: no storage, no rng, no world. |
| `js/hub.js` | `SIGILS` costs and caps now come from `SIGIL_COSTS`; `sigilCost` delegates to `sigilRankCost`. `SIGILS` / `buySigil` / `applyPermanent` API unchanged. |
| `docs/primal-rift/economy.md` | This file. |

No new dependencies. No `Math.random` was added anywhere.

---

## 2. Save schema v2 (`save.js`)

### 2.1 Shape

`loadMeta()` always returns this complete object (never an undefined field):

```js
{
  version: 2,
  embers: 0,
  bestDepth: 1,
  runs: 0,
  clears: 0,
  unlocked: [],                    // "sigil:id:rank", "hero:id", "aspect:id",
                                   // "tablet:id", "pact:id:rank", "boss:id"
  daily: { date: null, attempts: 0, bestScore: 0, history: [] },
  stats: {
    bossKills: {},                 // boss id -> kill count
    totalKills: 0,
    bestTime: null,                // seconds, fastest victory
    victories: 0,
    lifetimeEmbers: 0,             // banked over all runs (inflation guardrail)
  },
}
```

`stats.lifetimeEmbers` is the one field beyond §8.4: §6.4 checks
`total banked ÷ 9,255`, so the bank needs a lifetime total to be measurable.

### 2.2 Keys and migration

| Key | Meaning |
|---|---|
| `primal-rift.meta.v2` | Current save (`META_KEY`). |
| `primal-rift.meta.v1` | Legacy save (`LEGACY_KEY`). Read-only fallback. |

`loadMeta()`:

1. reads the v2 key and normalises it;
2. if there is no v2 key, reads the v1 key and runs `migrateV1toV2`;
3. with nothing stored (or unreadable storage) returns `defaultMeta()`.

`saveMeta(meta)` normalises first, writes v2, and only then removes the v1 key.
If the write throws (private mode or quota), the v1 key is left untouched and the
call returns the normalised object without throwing.

v1 is a strict subset of v2 (`embers`, `bestDepth`, `runs`, `unlocked` map 1:1),
so the migration is lossless. Unknown top-level key families are preserved, which
keeps future or hand-edited saves from being wiped. Known fields are coerced and
defaulted: numbers must be finite (Embers ≥ 0, `bestDepth` ≥ 1), counters are
non-negative integers, `unlocked` keeps only strings, `daily` and `stats` are
rebuilt field by field.

Corrupt JSON falls back to a complete default object, exactly like v1 did.

### 2.3 Helpers

```js
import { hasUnlock, grantUnlock, spendEmbers } from './save.js';

if (grantUnlock(meta, 'boss:cinder_colossus')) { /* first clear */ }
if (spendEmbers(meta, 40)) { /* buy */ }
```

They mutate only the passed object; the caller still decides when to
`saveMeta`.

---

## 3. Economy (`economy.js`)

### 3.1 Payouts

| Quantity | Value | Export |
|---|---|---|
| Normal / elite / boss kill | 1 / 3 / 15 | `KILL_EMBERS` |
| Fight / elite / boss clear | 5 / 8 / 10 | `CLEAR_EMBERS` |
| Boss first clear | +25 | `FIRST_CLEAR_BOSS` |
| First victory | +100 | `FIRST_VICTORY` |
| Daily completion / new best | 20 / +10 | `DAILY_EMBERS` |

The §6.1 model treats a whole room as:

| Room | Embers | Export |
|---|---|---|
| Fight (16 kills + clear) | 21 | `ROOM_EMBERS.fight`, `COMBAT_CHAMBER` |
| Elite | 29 (`21 + 8`) | `ROOM_EMBERS.elite`, `ELITE_PREMIUM` |
| Boss | 25 (15 kill + 10 clear) | `ROOM_EMBERS.boss`, `BOSS_CHAMBER` |
| Rest / shop | 0 | `ROOM_EMBERS.rest` / `.shop` |

**Reconciliation note.** The concrete table pays an elite clear 8 (vs 5) and an
elite kill 3 (vs 1), which is +5 over a fight, while §6.1 says “Elites add +8
each”. The aggregate model (`ROOM_EMBERS`, `runEmbers`) uses the +8 figure and is
authoritative for the total; the itemised constants are for HUD/death-screen
labels. Do not award both breakdowns in the same purse.

### 3.2 Depth milestones

`runEmbers({ combatChambers, bosses })` reproduces §6.1:

| Depth | Combat | Bosses | `21·c + 25·b` |
|---|---|---|---|
| 4 | 2 | 1 | 67 |
| 8 | 4 | 2 | 134 |
| 12 | 6 | 3 | 201 |
| 16 | 8 | 4 | 268 |
| 20 | 10 | 5 | 335 |

A first victory is `335 + 5×25 + 100 = 560`.

### 3.3 Pact multiplier

```js
pactMultiplier(heat) // 1 + 0.05 × heat, clamped to heat 0..31
applyPact(base, heat) // rounds once, at the end
```

At 31 Heat the multiplier is exactly ×2.55. `runEmbers` applies it to the run
bounties but **not** to the one-time first-clear / victory bonuses, matching the
§6.1 formula (“times the Pact multiplier, plus one-time first-clear bonuses”).
§5.1 says “all Ember sources”; §6.1 is the more specific economy rule, so it
wins here. Change `runEmbers` in one place if the design flips.

### 3.4 Shop prices

| Item | Price |
|---|---|
| Common / rare / element / epic boon | 30 / 55 / 60 / 85 |
| Heal 25% | 25 |
| Reroll | 15 |

`shopPrice(kind, shopPriceMul)` applies the Famine pact multiplier (§8.3).

### 3.5 Sigil cost curve

`SIGIL_COSTS` is the single source of truth (`hub.js` builds `SIGILS` from it):

| Sigil | Rank 1 | Max rank | Total |
|---|---|---|---|
| Vital Ember | 40 | 5 | 600 |
| Fleet Sigil | 35 | 5 | 525 |
| War Sigil | 50 | 5 | 750 |
| Keen Sigil | 60 | 3 | 360 |
| Ward Sigil | 60 | 3 | 360 |
| Rift Sigil | 80 | 2 | 240 |
| Blood Sigil | 55 | 4 | 550 |
| Quick Sigil | 45 | 4 | 450 |
| Rift Memory | 90 | 3 | 540 |
| Boon Sense | 150 | 2 | 450 |
| Aspect Spark | 120 | 2 | 360 |
| Death Ward | 200 | 1 | 200 |

`rank N costs rank1 × N`, so a total is `cost × (1+2+…+maxRank)`:

- `sigilRankCost(baseCost, owned)` → next rank (matches `hub.sigilCost`);
- `sigilTotalCost(baseCost, maxRank)` → whole sigil.

Existing eight total **3,835**; greater four **1,550**; all twelve **5,385**.
`GREATER_SIGIL_IDS` marks the four that `hub.js` does not ship yet.

### 3.6 Sink total

| Sink | Embers |
|---|---|
| 12 Sigils | 5,385 |
| 3 heroes (300 + 450 + 600) | 1,350 |
| 6 aspects × 250 | 1,500 |
| 6 tablets × 120 | 720 |
| 2 starting boon slots × 150 | 300 |
| **Total** | **9,255** |

Exported as `META_SINK` and `META_SINK_TOTAL`.

### 3.7 Audit

`auditEconomy()` re-checks the milestone row, the 560 first victory, the ×2.55
cap, the 5,385 Sigil sink and the 9,255 total. It returns
`{ ok, checks, milestones, sigilSink, sink }`; use it from a test hook or
`window.__game` rather than shipping assertions in the loop.

---

## 4. Integration steps

Nothing below is done yet. Each step names the file the orchestrator owns.

### 4.1 `main.js` — imports and run state

```js
import {
  KILL_EMBERS, CLEAR_EMBERS, FIRST_CLEAR_BOSS, FIRST_VICTORY,
  ROOM_EMBERS, ELITE_PREMIUM, pactMultiplier, applyPact, roomEmbers, runEmbers,
} from './economy.js';
import { hasUnlock, grantUnlock, spendEmbers } from './save.js';
```

Add to the run state (alongside `embersEarned`):

```js
world.runHeat = 0;            // from pactState().heat
world.runEliteRooms = 0;
world.runBosses = 0;
world.runFirstClears = 0;
world.runStartedAt = 0;       // for stats.bestTime
```

`newRun()` resets them.

### 4.2 `main.js` — kills

Replace the depth-scaled award at the enemy death hook:

```js
// before: world.embersEarned += (def.xp || 1) + world.depth;
world.embersEarned += e.isElite ? KILL_EMBERS.elite : KILL_EMBERS.normal;
meta.stats.totalKills++;
```

Use whatever elite flag the enemy actually carries (`e.affix` / `e.isElite`).

### 4.3 `main.js` — chamber clear

On a cleared fight / elite / boss room:

```js
world.embersEarned += CLEAR_EMBERS[world.chamber.roomType] ?? 0;
if (world.chamber.roomType === 'elite') { world.runEliteRooms++; world.embersEarned += ELITE_PREMIUM; }
```

If you prefer the aggregate model, award `ROOM_EMBERS[type]` once at clear and do
not also award per-kill Embers. Pick one path; see §3.1.

### 4.4 `main.js` — boss kill

Replace the hard-coded `30 + world.depth * 6`:

```js
const bossId = b.id || b.def?.id || 'rift_warden';
const firstClear = grantUnlock(meta, `boss:${bossId}`);   // true only once
const victory = world.depth >= 20 && !meta.stats.victories;
meta.stats.bossKills[bossId] = (meta.stats.bossKills[bossId] || 0) + 1;
world.runBosses++;
if (firstClear) world.runFirstClears++;
world.embersEarned += KILL_EMBERS.boss + CLEAR_EMBERS.boss; // 25
world.bonusEarned = (world.bonusEarned || 0)
  + (firstClear ? FIRST_CLEAR_BOSS : 0)
  + (victory ? FIRST_VICTORY : 0);
```

Keep first-clear/victory bonuses in a separate `bonusEarned` so the Pact
multiplier is not applied to them at bank time. `boss:<id>` is the “unlocked
boss” marker and doubles as the archive entry.

### 4.5 `main.js` — bank on death or victory

```js
const banked = applyPact(world.embersEarned, world.runHeat) + (world.bonusEarned || 0);
meta.embers += banked;
meta.stats.lifetimeEmbers += banked;
meta.bestDepth = Math.max(meta.bestDepth, world.depth);
meta.runs++;
if (victory) {
  meta.clears++;
  meta.stats.victories++;
  const t = (world.clock - world.runStartedAt);
  meta.stats.bestTime = meta.stats.bestTime == null ? t : Math.min(meta.stats.bestTime, t);
}
saveMeta(meta);
```

`saveMeta` already migrates and persists v2; `meta` came from `loadMeta`, so it is
complete.

### 4.6 `main.js` / `hub.js` — hub purchases

Already wired through `hub-ui.js` → `buySigil(hub, id)` →
`saveMeta(hub.meta)`. No change is needed for the existing eight Sigils.
`SIGILS` now reads `SIGIL_COSTS`, so retuning a cost is a one-line edit in
`economy.js`.

### 4.7 `rooms.js` — shop (follow-up, not owned here)

`rooms.js` still owns `SHOP_PRICE = { common: 30, ... }` and `rerollCost: 15`.
Once the orchestrator owns it, import `SHOP_PRICES` / `shopPrice` from
`economy.js` and pass the Famine multiplier:

```js
price: shopPrice(boon.rarity, mods.shopPriceMul)
```

### 4.8 Greater Sigils (follow-up)

`SIGIL_COSTS` and `GREATER_SIGIL_IDS` already carry the four greater Sigils, so
the sink table is complete. `hub.js` deliberately keeps only the existing eight
until their effects can be applied: Rift Memory needs the boon pool, Boon Sense
and Aspect Spark need run setup, Death Ward needs a revive hook. Adding them to
`SIGILS` without effects would sell nothing.

### 4.9 Test hooks

```js
window.__game.meta = meta;
window.__game.auditEconomy = auditEconomy;   // import { auditEconomy } from './economy.js'
window.__game.grant = (id) => grantUnlock(meta, id);
```

---

## 5. Validation

`node --check` on `.mjs` copies of the three files: **OK** for `save.js`,
`hub.js` and `economy.js`.

Functional harness (real `save.js`, `hub.js`, `economy.js` in a temp ESM
directory, stubbed `localStorage`): **13 checks passed**.

- v1 `{ embers: 1280, bestDepth: 14, runs: 7, unlocked: [...] }` migrates to v2
  with every field preserved and the new fields defaulted;
- `saveMeta` writes `primal-rift.meta.v2` and retires the v1 key; reload is
  identical;
- corrupt JSON returns a complete default object;
- a throwing `setItem` (quota/private mode) is swallowed and nothing is lost;
- unknown top-level families survive migration;
- migration is idempotent and does not mutate its input;
- `hub.SIGILS` matches `SIGIL_COSTS`; `sigilCost` is `cost × (owned + 1)`;
- `buySigil` still spends, ranks up, persists ranks in `unlocked`, and refuses
  when unaffordable;
- `auditEconomy()` passes: milestones `[67, 134, 201, 268, 335]`, Sigil sink
  5,385, total sink 9,255;
- Pact multiplier is 1, 1.15 at 3 Heat, and 2.55 at the 31 cap;
- room/boss/first-clear payouts (21 / 29 / 25 / 50 / 150) and shop prices.

---

## 6. Follow-ups

1. Wire §4 in `main.js` (banking, first clears, run summary) and the shop price
   source in `rooms.js`.
2. Decide the elite reconciliation (§3.1): aggregate model vs itemised purse.
3. Decide whether first-clear/victory bonuses should take the Pact multiplier
   (§5.1 vs §6.1); it is one line in `runEmbers`.
4. Ship the four greater Sigils once their effects can be applied.
5. Add a Pact/Daily record to `meta.daily.history`; the save normalises any
   array, so the entry shape can be decided by the UI.
