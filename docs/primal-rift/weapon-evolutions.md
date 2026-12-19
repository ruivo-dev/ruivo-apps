# Weapon Evolution Branches

Status: implemented data + UI (PR-096) · wired by the orchestrator
Design: [DESIGN-PROGRESSION.md](./DESIGN-PROGRESSION.md) §4.4
Files: `apps/primal-rift/js/evolutions.js`, `apps/primal-rift/js/evolution-ui.js`

This document covers the tier-2 / tier-3 weapon tree, the player flags each
branch sets, and the exact hooks needed in `main.js`, `hud.js`, `player.js` and
`enemies.js`. **This PR does not edit those files**; the orchestrator wires it.

---

## 1. What ships

| File | Exports |
|---|---|
| `js/evolutions.js` | `EVOLUTION_TREE`, `EVOLUTION_HEROES`, `evolutionById(id)`, `optionsFor(heroId, tier, takenIds)`, `applyEvolution(player, id)` |
| `js/evolution-ui.js` | `drawEvolutionChoice(ctx, options, world, time)`, `updateEvolutionChoice(input, state)` |

No new dependencies. `evolutions.js` imports nothing; `evolution-ui.js` imports
only `SW`/`SH` from `config.js`.

---

## 2. The tree

Each hero has two tier-2 roots ("the commitment") and each root has two tier-3
children. Ids are namespaced by hero so a run's build is just a list of ids.

### Ember (Cinderblade)

| Tier | Id | Node | Tag | Effect |
|---|---|---|---|---|
| 2 | `ember_blazing` | **Blazing Edge** | burn | Wider cone (+45% arc), +6% reach, +15% damage, burn power +1, burn spreads |
| 2 | `ember_duelist` | **Duelist's Edge** | poise | Narrower cone (−22% arc), +12% reach, +10% crit, finisher poise ×1.3 |
| 3 | `ember_phoenix` | **Phoenix Fang** | burn | Finisher +20% damage, detonates burn in a 30 px burst |
| 3 | `ember_reaper` | **Ashen Reaper** | leech | Burn ticks heal 1%, finisher executes below 15% HP |
| 3 | `ember_executioner` | **Executioner** | mark | Crits ×2.2 (not ×1.8), +8% crit |
| 3 | `ember_mirror` | **Mirror Blade** | mobility | Dash-through refunds dash, next hit always crits, dash recharge +10% |

Parents: `ember_phoenix`, `ember_reaper` ← `ember_blazing`;
`ember_executioner`, `ember_mirror` ← `ember_duelist`.

### Tide (Tidal Trident)

| Tier | Id | Node | Tag | Effect |
|---|---|---|---|---|
| 2 | `tide_deepcurrent` | **Deepcurrent** | chain | +8% reach, +1 pierce, soak lasts 1 s longer |
| 2 | `tide_riptide` | **Riptide** | poise | +15% reach, every hit pulls 100 px |
| 3 | `tide_abyssal` | **Abyssal Fang** | chain | Soaked foes take +25%, cast leaves a pool, +5% damage |
| 3 | `tide_maelstrom` | **Maelstrom Point** | poise | Finisher is 360°, +10% reach, pulls 120 px |
| 3 | `tide_undertow` | **Undertow** | guard | Pulled soaked foes get mud, +30 px pull |
| 3 | `tide_leviathan` | **Leviathan's Reach** | chain | Finisher +25% reach and launches a piercing wave |

Parents: `tide_abyssal`, `tide_maelstrom` ← `tide_deepcurrent`;
`tide_undertow`, `tide_leviathan` ← `tide_riptide`.

### Gale (Storm Bow)

| Tier | Id | Node | Tag | Effect |
|---|---|---|---|---|
| 2 | `gale_recurve` | **Gale Recurve** | mobility | Finisher fires +1 arrow, +10% move speed |
| 2 | `gale_stormstring` | **Stormstring** | chain | +8% reach, +1 pierce, arrows chain once at 40%, apply shock |
| 3 | `gale_tempest` | **Tempest Longbow** | chain | Every arrow +1 shot, arrows split into 2 on hit |
| 3 | `gale_windrunner` | **Windrunner** | mobility | Dash resets the finisher, dash leaves a gust, dash recharge +15% |
| 3 | `gale_thunderclap` | **Thunderclap** | chain | Every 3rd arrow calls lightning |
| 3 | `gale_voidshot` | **Voidshot** | mark | Arrows mark foes, marked foes take +25%, +5% damage |

Parents: `gale_tempest`, `gale_windrunner` ← `gale_recurve`;
`gale_thunderclap`, `gale_voidshot` ← `gale_stormstring`.

---

## 3. Data contract

`EVOLUTION_TREE[heroId]` is:

```js
{
  hero: 'ember', name: 'EMBER', weapon: 'Cinderblade',
  roots: ['ember_blazing', 'ember_duelist'],
  nodes: {
    ember_blazing: {
      id, hero, tier, parent, children,
      name, desc, tag,
      apply(player) {},
    },
    // ...
  },
}
```

Every node is addressable by id through `evolutionById(id)`.

### `optionsFor(heroId, tier, takenIds = [])`

* `tier <= 2` → the hero's two roots.
* `tier >= 3` → the two children of the owned root(s). With no root owned it
  previews the first root's children. `takenIds` are always filtered out, so the
  result is 2 choices, or fewer once a choice is taken.
* Unknown hero → `[]`.

### `applyEvolution(player, id)`

Returns `{ ok, evo }` (`evo` is the node) and refuses with
`{ ok: false, evo: null, reason }` when:

| reason | Cause |
|---|---|
| `unknown` | id is not in the tree |
| `no-player` | player is null |
| `hero` | node belongs to another hero (`player.heroId` mismatch) |
| `owned` | id is already in `player.evoIds` |
| `parent` | a tier-3 node whose tier-2 parent is not owned |

On success it copies `player.chain` entries, calls `node.apply(player)` and
pushes the id onto `player.evoIds`.

**Chain ownership.** `Player.chain` starts as the shared `HEROES[hero].chain`.
Every `apply` copies the entries (`{...c}`) before mutating, so a branch can
never leak into another run or another hero.

---

## 4. Documented player fields

These are the only non-existing-field writes. Everything else is `chain` or
`stats`.

| Field | Type | Written by | Meaning |
|---|---|---|---|
| `player.evoFlags` | object | every `apply` | Bag of flags below; created lazily |
| `player.evoIds` | string[] | `applyEvolution` | Ids already committed; created lazily |

Flags are additive (`addFlag`) or strongest-wins (`maxFlag`), so a tier-2 plus
its tier-3 stack cleanly.

### 4.1 Flags by hero

**Ember**

| Flag | Type | Set by | Consume in |
|---|---|---|---|
| `burnPower` | number | Blazing Edge (+1) | `player.sweep` burn spread |
| `burnSpread` | bool | Blazing Edge | `player.sweep` |
| `finisherPoiseMul` | number | Duelist's Edge (1.3) | `player.sweep` → `enemies.hurt` |
| `detonateBurn` | number (radius) | Phoenix Fang (30) | finisher hit |
| `burnHeal` | number (fraction) | Ashen Reaper (0.01) | burn tick |
| `executeBelow` | number (fraction) | Ashen Reaper (0.15) | `player.sweep` |
| `critMul` | number | Executioner (2.2) | `player.sweep` |
| `dashRefund` | bool | Mirror Blade | `player.tryDash` / dash hit |
| `dashCrit` | bool | Mirror Blade | next attack after a dash |

**Tide**

| Flag | Type | Set by | Consume in |
|---|---|---|---|
| `soakBonus` | number (seconds) | Deepcurrent (1) | `applyStatus` soak duration |
| `finisherPull` | number (px) | Riptide (100), Maelstrom (120), Undertow (+30) | hit resolution |
| `soakedAmp` | number (fraction) | Abyssal Fang (0.25) | damage vs soaked |
| `castPool` | bool | Abyssal Fang | `world.castElement` |
| `finisher360` | bool | Maelstrom Point | `player.sweep` |
| `mudOnPull` | bool | Undertow | pull resolution |
| `finisherWave` | bool | Leviathan's Reach | finisher spawns a projectile |

**Gale**

| Flag | Type | Set by | Consume in |
|---|---|---|---|
| `chainShot` | number (fraction) | Stormstring (0.4) | projectile hit |
| `shockOnHit` | bool | Stormstring | projectile hit |
| `splitOnHit` | number | Tempest Longbow (2) | projectile hit |
| `dashResetFinisher` | bool | Windrunner | `player.tryDash` |
| `dashGust` | bool | Windrunner | `player.tryDash` |
| `everyNthLightning` | number | Thunderclap (3) | `player.shoot` |
| `markOnHit` | bool | Voidshot | projectile hit |
| `markedAmp` | number (fraction) | Voidshot (0.25) | damage vs marked |

Direct effects that already work with today's `player.js`: every `chain`
change (arc, reach, damage, shots, pierce) and every `stats` change (`dmgMul`,
`crit`, `speedMul`, `dashRegen`, `lifesteal`). The flags above are the extra
identity that needs a hook.

---

## 5. Integration steps

### 5.1 `main.js` — imports and run state

```js
import { optionsFor, applyEvolution } from './evolutions.js';
import { drawEvolutionChoice, updateEvolutionChoice } from './evolution-ui.js';
```

In `newRun()` leave the fields lazy (`applyEvolution` creates them), or seed
them for clarity:

```js
world.player.evoIds = [];
world.player.evoFlags = {};
world.evoChoice = null;
```

### 5.2 `main.js` — open the choice instead of auto-granting a tier

`syncWeaponTier()` currently sets `p.tier` directly. Replace the grant with a
pending choice (keep the existing announcement for the case where no branch is
left):

```js
function syncWeaponTier() {
  const p = world.player;
  if (!p || world.evoChoice) return;
  const tier = Math.min(3, 1 + Math.floor((world.depth - 1) / 2));
  if (tier <= p.tier) return;

  const options = optionsFor(p.heroId, tier, p.evoIds || []);
  if (!options.length) { p.tier = tier; return; }   // tree exhausted

  world.evoChoice = { options, index: 0, tier };
  world.evoIndex = 0;
  audio.play('pick');
  music.setMood({ combat: 0 });
}
```

Do **not** set `p.tier` here. The tier is committed when the player picks, so a
run cannot skip the choice by entering the next chamber.

### 5.3 `main.js` — update loop

Handle it before the boon block (the same `return` gate the boon screen uses):

```js
if (world.evoChoice) {
  const r = updateEvolutionChoice(input, world.evoChoice);
  world.evoChoice.index = r.index;
  world.evoIndex = r.index;
  if (r.picked) {
    const evo = world.evoChoice.options[r.index];
    const res = applyEvolution(world.player, evo.id);
    if (res.ok) {
      world.player.tier = res.evo.tier;
      world.addText(world.player.x, world.player.y - 28, 'WEAPON EVOLVED', '#ffe28a', 7);
      world.particles.ring(world.player.x, world.player.y, '#ffe28a', 16, 90, 0.5);
      world.audio.play('evolve');
    }
    world.evoChoice = null;
  }
  return;
}
```

Place this next to (just before) the existing `if (world.choice) { ... }` block
in the fixed-step update.

### 5.4 Render

The overlay is full-resolution and unlit, like the boon screen. Since `hud.js`
is not part of this PR, call it from `main.js` right after `drawHUD`:

```js
if (world.evoChoice) {
  drawEvolutionChoice(ctx, world.evoChoice.options,
    { evoIndex: world.evoChoice.index }, world.clock);
}
```

Alternatively, export the two functions from `hud.js` and draw inside
`drawHUD` after `drawBoons`. `drawEvolutionChoice` reads only `world.evoIndex`
and `time`; it never mutates state.

### 5.5 `player.js` — consuming the flags

These are the exact hook points. Keep the existing behaviour when a flag is
absent (`f = this.evoFlags || {}`).

**`sweep()`**

```js
const f = this.evoFlags || {};
const isFinisher = c === this.chain[this.chain.length - 1];
const crit = Math.random() < this.stats.crit;
const critMul = f.critMul || 1.8;
let dmg = c.dmg * this.stats.dmgMul * this.tierMul() * (crit ? critMul : 1);
if (crit && f.executeBelow && e.hp / e.maxHp <= f.executeBelow) dmg *= 3;

world.damageEnemy(e, dmg, ang, {
  element: this.element, infuse: this.infuse, crit, chain: c.chain,
  poiseMul: isFinisher ? (f.finisherPoiseMul || 1) : 1,
});

if (f.burnSpread && (this.element === 'fire' || this.infuse === 'fire')) {
  for (const o of world.enemies) {
    if (!o.dead && o !== e && dist(e.x, e.y, o.x, o.y) < 46) applyStatus(o, 'burn', f.burnPower || 1);
  }
}
```

**`enemies.hurt()`** (for `poiseMul`; one line in the poise block):

```js
const poiseDmg = total * (opts.element === 'earth' ? 1.2 : 0.7) * (opts.poiseMul || 1);
```

**Finisher extras** (after `world.damageEnemy` in `sweep`, or in the
`tier-3 finisher detonates` block in `player.update`):

```js
if (isFinisher && f.detonateBurn && e.statuses && e.statuses.burn) {
  delete e.statuses.burn;
  world.aoe(e.x, e.y, f.detonateBurn, 8 * this.stats.dmgMul, 'fire', { knock: 70 });
}
if (isFinisher && f.finisherPull) {
  const a = ang;
  e.kx -= Math.cos(a) * f.finisherPull;
  e.ky -= Math.sin(a) * f.finisherPull;
  if (f.mudOnPull && e.statuses && e.statuses.soak) e.mudT = 2.5;
}
if (isFinisher && f.finisherWave) {
  world.spawnProjectile({ x: this.x, y: this.y, vx: Math.cos(ang) * 300, vy: Math.sin(ang) * 300,
    r: 8, dmg: c.dmg * this.stats.dmgMul, life: 0.55, color: '#3aa0ff',
    from: 'player', element: 'water', pierce: true });
}
if (f.finisher360) c.arc = Math.PI * 2; // or apply once in tryAttack
```

**`shoot()`** (arrows)

```js
const f = this.evoFlags || {};
const n = (c.shots || 1) + (c.extraShots || 0);
// per projectile, carry the arrow identity:
pierceLeft: c.pierce || 0,
chainShot: f.chainShot || 0,
shock: !!f.shockOnHit,
split: f.splitOnHit || 0,
mark: !!f.markOnHit,
// every Nth arrow:
if (f.everyNthLightning) {
  this._shotCount = (this._shotCount || 0) + 1;
  if (this._shotCount % f.everyNthLightning === 0) world.aoe(targetX, targetY, 34, 14 * this.stats.dmgMul, 'lightning', { knock: 80 });
}
```

**projectile hit resolution** (`updateProjectiles` in `main.js`)

```js
if (pr.mark) applyStatus(e, 'mark', 1);
if (pr.shock) applyStatus(e, 'shock', 1);
if (pr.chainShot > 0) {
  const next = world.enemies.find(o => !o.dead && o !== e && dist(e.x, e.y, o.x, o.y) < 90);
  if (next) world.damageEnemy(next, pr.dmg * pr.chainShot, angleTo(e.x, e.y, next.x, next.y), { element: pr.element, noChain: true });
}
if (pr.split) { /* spawn pr.split children at ±0.25 rad, 50% damage */ }
if (pr.pierceLeft > 0) pr.pierceLeft--; else kill = true;
```

**`tryDash()`**

```js
const f = this.evoFlags || {};
if (f.dashResetFinisher) this.chainT = 0; // next attack starts the chain over
if (f.dashGust) world.aoe(this.x, this.y, 30, 5 * this.stats.dmgMul, 'wind', { knock: 120 });
if (f.dashRefund && this.dash.hit && this.dash.hit.size) this.dash.charges = Math.min(this.dash.max, this.dash.charges + 1);
if (f.dashCrit) this._nextCrit = true;
```

In `sweep`, honour `this._nextCrit` (`const crit = this._nextCrit || Math.random() < this.stats.crit; this._nextCrit = false;`).

**`tryCast()`**

```js
if ((this.evoFlags || {}).castPool) {
  world.pendingCastPool = { x: this.x, y: this.y, t: 1.6, element: this.element };
}
```

Then in the cast/`aoe` path drop a pool on expiry (small DoT ring). This is the
only flag whose hook lives in `main.js` rather than `player.js`.

**Damage amplifiers** (`main.js`, `world.damageEnemy` or `player.sweep`)

```js
const f = world.player && world.player.evoFlags || {};
if (e.statuses.soak && f.soakedAmp) dmg *= 1 + f.soakedAmp;
if (e.statuses.mark && f.markedAmp) dmg *= 1 + f.markedAmp;
```

### 5.6 `hud.js` (optional)

Add `2 · 3 pick an evolution` to the pause help, or mirror `drawBoons` for the
overlay. Not required: `drawEvolutionChoice` already draws the full screen.

### 5.7 Save / run persistence (optional)

Runs are not persisted today. If they become so, store `player.evoIds` with the
run and replay `applyEvolution` in order on load; flags are derived, never
serialized.

---

## 6. Determinism and validation

`evolutions.js` has no random, clock, DOM or network access. `applyEvolution`
is a pure function of `(player state, id)`; applying the same sequence twice
gives the same chain, stats and flags. The UI reads `time` for its pulse only.

Validation performed for this PR (temporary `.mjs` copies, nothing left in the
repo):

```
node --check evolutions.mjs     # OK
node --check evolution-ui.mjs   # OK
# 12 tier-2 → tier-3 paths exercised through optionsFor + applyEvolution:
#   reachable, shared HEROES chain untouched, flags set, ids recorded,
#   tier-3 without parent refused, duplicate refused
branches checked: 12
ALL BRANCHES OK
# UI: right/left wrap, 1/2 pick, confirm picks current, empty no-op,
#     stubbed draw paints without throwing
UI OK (update + draw)
```

---

## 7. Follow-ups

* Wire the hooks in §5 (orchestrator); then re-run the browser smoke run.
* `optionsFor` previews the first root's children at tier 3 when no root is
  owned; real flow always owns a root, so this is only a safety net.
* The design doc's example names in the task brief (Wide Arc, Piercer,
  Multishot, Railshot) map to Blazing Edge, Deepcurrent, Gale Recurve and
  Stormstring respectively; the shipped names follow §4.4.
