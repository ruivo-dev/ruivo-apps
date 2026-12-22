# PRIMAL RIFT — Combat Verbs (Riftwalker kit)

> The four offensive verbs, their timing, costs, per-hero skills and tuning
> knobs. Code: [`player.js`](../../apps/primal-rift/js/player.js) (timing,
> resources, hit resolution) and
> [`skills.js`](../../apps/primal-rift/js/skills.js) (verb data + executors).
> Input: [`input.js`](../../apps/primal-rift/js/input.js).

---

## 1. Controls

| Key | Action | Verb |
|---|---|---|
| WASD / arrows | move | — |
| J / Z | light attack | hero 3-hit chain |
| L | heavy attack | hold to charge, release to commit |
| E / C | special | hero special, 35 Rift Charge |
| Q | ultimate | hero ultimate, 100 Rift Charge |
| K / X | elemental cast | existing cast |
| Space / Shift | dash | 2 charges, 0.12 s i-frames (refills 1.6 s/charge) |

`heavy`, `special` and `ult` are ordinary input actions, so
`window.__game.press('heavy')` / `hold('heavy', true)` drive them in tests.

---

## 2. Rift Charge

| Property | Value |
|---|---|
| Meter | `p.charge` (0..100), `p.maxCharge` = 100 |
| Gain per melee hit | +3 (`+5` on a dash-attack) |
| Gain per heavy hit | +8..9 (kit-specific) |
| Gain per projectile hit | +2 |
| Gain per kill | +10 |
| Special cost | 35 |
| Ultimate cost | 100 |
| Multiplier | `p.stats.chargeMul` (default 1, reserved for boons) |

Charge never decays and persists between chambers. It is HUD-free: the game
reads `p.charge` / `p.maxCharge` if a future HUD wants a meter. At full charge
the player gets a "RIFT CHARGED" pop and a ring.

Kills are read from `world.player.kills` (maintained by `main.js`), and
projectile hits from each player projectile's `hitSet`, so `player.js` gains
charge without changing any other module's API.

---

## 3. Heavy attack (L)

Press L to start a wind-up, keep holding to charge, release to commit. The
heavy auto-fires at full charge. A tap is the weakest heavy; a full 0.5 s hold
is the strongest.

| Charge knob | Value |
|---|---|
| Max hold | `HEAVY_MAX_CHARGE` = 0.50 s |
| Damage/reach scale | `0.80` (tap) → `1.30` (full) |
| Movement while charging | ×0.30 |
| Movement during wind-up / active / recovery | ×0.12 / ×0.08 / ×0.50 |
| Re-chain lock | `heavyCd = recover + 0.40 s` |
| Light chain out | none (heavy is a commitment) |
| Dash cancel | only after the active window (`atk.t >= a1`) |
| Buffered input | L pressed during a light chain queues the heavy |

The wind-up, active and recovery are per weapon family. The hit resolves once,
at the start of the active window.

| Family | Verb | Wind | Active | Recover | Damage | Shape | Extra |
|---|---|---|---|---|---|---|---|
| blade | Rending Cleave | 0.24 | 0.10 | 0.32 | 30 | reach 46, arc 2.8 | armor break 0.12, poise ×2.4 |
| spear | Impaling Thrust | 0.26 | 0.10 | 0.34 | 28 | reach 84, arc 0.45 | lunge 300, poise ×1.7 |
| bow | Piercing Draw | 0.38 | 0.06 | 0.30 | 38 | projectile, speed 430 | pierce, life = reach / speed |
| fist | Ground Slam | 0.32 | 0.10 | 0.40 | 28 | radius 56, full circle | armor break 0.10, poise ×2.6, knock 190 |
| wand | Overcharge Bolt | 0.34 | 0.06 | 0.32 | 32 | projectile, speed 330 | blast 40 on contact, chain 0.5 |
| scythe | Reaping Pull | 0.30 | 0.12 | 0.38 | 30 | reach 56, arc 2.9 | pull 170 inward, poise ×1.9 |

Heavy hits always pass `heavy: true` to `world.damageEnemy`, which gives the
longer hit-stop and stronger shake. Blade/fist also reduce an armored foe's
`dr` (the "ARMOR BREAK" pop), and every heavy prints its verb over the player.

---

## 4. Specials (E, 35 Charge)

Hero-unique, short cooldown, 0.12 s of i-frames (a dodge read, not a free turn). Can be used from attack recovery
(after the active window), but not during a dash or a heavy wind-up/active.
Cooldowns are multiplied by `p.stats.skillCdMul`.

| Hero | Special | CD | i-frames | What it does |
|---|---|---|---|---|
| Ember | Fire Nova | 3.2 | 0.12 | Radius-80 fire burst (24), leaves a 0.5 s burn field that ends in a 12-damage pop. |
| Tide | Bubble Prison | 3.6 | 0.12 | Radius-95 water pulse (14); foes inside are soaked and `mudT` slowed for 1.6 s; 1.2 s soak field. |
| Gale | Updraft Dash | 2.8 | 0.12 | Free 0.16 s dash along facing (360 px/s), wind burst (16), short outward-push field. |
| Stone | Pillar Wall | 3.4 | 0.12 | Three earth pillars 44 / 64 / 84 px ahead, each radius 24 (18, poise ×2.2, heavy). |
| Storm | Chain Storm | 3.0 | 0.12 | Chains up to 6 foes within 160 px for 18 each, applying shock; jagged spark lines. |
| Null | Singularity | 3.6 | 0.12 | Void seed 46 px ahead: small hit, then a 0.9 s well that pulls foes in, marks them and collapses for 26. |

---

## 5. Ultimates (Q, 100 Charge)

Long cooldown, 0.5 s of i-frames, big screen feedback (shake, hit-stop, flash,
slow-mo). It cancels an in-progress attack (the expensive panic button); only a
dash or an un-released heavy charge blocks it. Cooldowns are multiplied by
`p.stats.skillCdMul`.

| Hero | Ultimate | CD | What it does |
|---|---|---|---|
| Ember | Sunburst | 20 | Radius-150 fire detonation (70, heavy), 1.2 s burn field ending in 30 more. |
| Tide | Maelstrom | 20 | Radius-150 water hit (55), soaks and slows everyone, then a 1.1 s whirlpool that pulls foes and bursts for 35. |
| Gale | Tempest Crown | 19 | Pulls everyone within 150 inward, wind hit (30), then a 0.5 s vortex that ejects foes with 45 damage. |
| Stone | Worldbreaker | 22 | Radius-180 earth quake (80, poise ×4, armor break 0.2), plus a 0.7 s aftershock field. |
| Storm | Thunderhead | 19 | Chains up to 10 foes within 220 px for 42 each with shock, plus a 0.6 s lightning field. |
| Null | Event Horizon | 21 | Marks everyone within 180, opens a 1.0 s singularity (pull 1600) that collapses for 75. |

---

## 6. Dash-attack and cancel windows

The kit is built so movement and offense flow into each other.

**Attack → dash (cancel).**
- Light: allowed once `atk.t >= a0` (the wind-up is committed, the active and
  recovery are cancellable).
- Heavy: allowed only after `a1` (the whole wind-up and active window are
  committed).
- Cancelling an attack into a dash sets the dash-attack window.

**Dash → attack.**
- Pressing light during a dash queues the attack; it fires when the dash ends
  (this also fixes the old case where a dash from idle swallowed the queued
  attack).
- For 0.45 s after a dash starts, the next light attack is a **dash attack**:
  +8 reach, +0.5 rad arc, ×1.3 damage, and +5 Rift Charge per hit instead of +3.
  A heavy released in that window gets ×1.2 damage instead.
- Pressing heavy during a light chain queues the heavy; it starts charging
  when the chain ends.

---

## 7. Hit resolution and fields

`p.strike(world, opts)` is the shared resolver used by heavies, specials,
ultimates and fields:

```
{ x, y, radius, arc, angle, dmg, element, poiseMul, heavy, knock,
  armorBreak, pull, status, statusPower, chargeGain }
```

- Iterates a copy of `world.enemies`, skipping dead foes, filtering by radius
  (`radius + e.r`) and by arc around `angle`.
- Calls `world.damageEnemy`, so reactions, marks and the element status all
  still apply.
- After a surviving hit: applies `pull` (impulse toward the centre),
  `armorBreak` (reduces `e.dr`), and an extra `status`.
- Rolls crits through `world.rng` (never `Math.random` in the simulation).

`p.addField(world, opts)` leaves a timed field: it pulls foes, refreshes a
status, optionally ticks damage, and bursts on expiry (`finalDmg`). Fields are
stored in `p.fields`, capped at 8, and tick on game time (they pause in
hit-stop like everything else).

---

## 8. Public surface

Everything `main.js` / `hud.js` already used is unchanged: `update(dt, input,
world)`, `hurt`, `draw`, `x`, `y`, `r`, `hp`, `maxHp`, `dash`, `atk`, `stats`,
`tier`, `element`, `heroId`, `weaponName`.

New fields, safe to read:

| Field | Meaning |
|---|---|
| `charge`, `maxCharge` | Rift Charge meter |
| `heavyCharge` | 0..1 heavy charge for a HUD ring |
| `specialCd`, `ultCd`, `heavyCd` | remaining cooldowns |
| `specialName`, `ultName` | display names |
| `charging` | true while holding a heavy |
| `fields` | live elemental fields |
| `stats.chargeMul`, `stats.skillCdMul` | charge gain / skill cooldown multipliers |

---

## 9. Tuning knobs

In `player.js`:

| Constant | Default | Effect |
|---|---|---|
| `HEAVY_MAX_CHARGE` | 0.50 s | hold time for a full heavy |
| `CHARGE_PER_HIT` | 3 | melee charge gain |
| `CHARGE_PER_KILL` | 10 | kill charge gain |
| `CHARGE_PER_SHOT_HIT` | 2 | projectile charge gain |
| heavy scale | `0.8 + 0.5 * ratio` | damage/reach growth |
| dash-attack window | 0.45 s | duration of the buff |
| dash-attack bonus | +8 reach, +0.5 arc, ×1.3 dmg | flow reward |

In `skills.js`: every `HEAVY_KITS`, `SPECIALS` and `ULTS` entry is data plus one
executor, so a verb can be retuned or replaced without touching the controller.
Costs (`cost`) and cooldowns (`cd`) live on the same entries.

---

## 10. Verification

```
node --check <temp>.mjs          # player.js, skills.js and input.js copied to .mjs
```

A headless Playwright pass starts each of the six heroes, lands a light, holds
and releases a heavy, and fires the special and ultimate with a full meter:
all six spend the right charge, set their cooldowns, and the page reports no
errors.

---

## 6. Stamina, defense and Death Defiance

- **Stamina** (`p.stamina` 0..100, regen 40/s after a 0.45 s pause): light 5,
  heavy 16, cast 8. Spending at zero makes you **winded** (0.6 s, 65% speed,
  cannot act). Shown as a rail under the health bar.
- **Dashes**: 2 baseline charges, 1.6 s per charge, 0.12 s of i-frames.
  Boons and Sigils can add charges; Rift Step / Storm Heart / Gale Force and
  the Rift Sigil are real build decisions now.
- **No free i-frames**: casts grant none; specials grant 0.12 s; ultimates
  0.5 s. Attacking anchors you (light attacks move at 28% speed, bow 45%).
- **Death Defiance**: `p.defiances = 1` per run. A lethal blow consumes one,
  restores 40% HP, grants 1.6 s of i-frames and detonates a knockback nova.
  The HUD shows the pip under the Rift Charge bar.
