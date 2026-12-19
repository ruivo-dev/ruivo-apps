# PRIMAL RIFT — Progression & Run Design

> Status: proposal · Owner: design · Target build: 0.2
> Companion to [GDD.md](./GDD.md), [progression.md](./progression.md),
> [bestiary.md](./bestiary.md) and [art.md](./art.md).
> This document is design only: it changes no code. Section 8 gives the exact
> data shapes and integration points for the engineering follow-up.

---

## 0. Design targets and vocabulary

| Target | Value |
|---|---|
| Run length (death or victory) | 20–30 min, median ~24 min |
| Authored run length | 20 depths, 5 strata, 5 boss fights |
| Boss roster at launch | 5 bosses: 4 distinct plus a final boss |
| Player choices per run | 10 door choices, 15–20 boon picks, 2 weapon evolutions |
| First meaningful meta unlock | after run 1 |
| First victory (new player) | run 8–12 |
| Replay ceiling | Pact of the Rift (31 Heat) + Daily Rift |

**Vocabulary.** A *descent* is one run. A *stratum* (plural *strata*) is a
four-depth band that ends in a boss. A *chamber* is one room. *Heat* is the
Pact difficulty rating. *Embers* are the only meta currency.

The design builds on what exists: the six elements and four reactions
(`elements.js`), the 32 boons and seven build tags (`boons.js`), the eight
Sigils and room-type metadata (`hub.js`), the hero/weapon framework
(`heroes.js`, `player.js`), and the Rift Warden (`boss.js`).

**Design rule for every system below:** a mechanic is only worth shipping if it
changes a decision the player makes in the next 10 seconds. Numbers that only
scale HP or damage are called out as tuning, not design.

---

## 1. Boss roster

Five bosses, one per stratum. Four are distinct non-final bosses (Cinder
Colossus, Tidebound Leviathan, Rift Warden, Tempest Sovereign) and the fifth is
the final boss (Hollow Sovereign). The existing Rift Warden stays in the
roster rather than being replaced.

### 1.1 Roster map

| # | Boss | Stratum | Depth | Biome | Element(s) | Fight length | Teaches |
|---|---|---|---|---|---|---|---|
| 1 | Cinder Colossus | S1 Ember Gate | 4 | cinder | Fire + Earth | 50–70 s | Armor, vents, burst windows |
| 2 | Tidebound Leviathan | S2 Drowned Vault | 8 | drowned | Water (+ Void) | 70–90 s | Arena shape, conducting water |
| 3 | Rift Warden | S3 Stonewake | 12 | stone | Earth → Lightning → Void | 75–100 s | Phases, projectiles, summons |
| 4 | Tempest Sovereign | S4 Stormheart | 16 | storm | Wind + Lightning | 90–120 s | Positioning puzzles, baiting |
| 5 | Hollow Sovereign | S5 Hollow Throne | 20 | hollow | Void (+ echoes) | 150–210 s | Everything, recombined |

Boss HP is authored per boss (not a shared formula), because each fight has a
different amount of non-damage time (vents, rods, floor collapses). Endless
variants multiply HP by 1.15 per loop after depth 20.

### 1.2 Cinder Colossus — the opener

*"The Molten Warden of the First Gate."* A squat furnace-golem with a hammer
and four floor vents. It is the tutorial boss: it teaches that **armor has a
back, hazards can be turned on the boss, and the last 10% is a real choice.**

**Arena.** Cinder Halls, four vents at the corners of a 220×140 inner rectangle
(positions `(180,120)`, `(460,120)`, `(180,240)`, `(460,240)` in the 640×360
grid). No pillars.

| Stat | Value |
|---|---|
| HP | 620 |
| Radius | 22 |
| Poise | 120 (regenerates 6/s) |
| Move speed | 26 px/s |
| Contact damage | 0 |
| Phase gates | 66%, 33% (0.8 s invulnerable transition) |

| Phase | HP band | Name | Behaviour change |
|---|---|---|---|
| 1 | 100–66% | FORGE | Front plates: 40% damage reduction unless hit from behind or with Earth. Slow, deliberate. |
| 2 | 66–33% | BELLOWS | Plates open: armor is gone, speed +25%, gains Charge. Vents cycle. Luring a charge across an erupting vent staggers it for 2.0 s. |
| 3 | 33–0% | MELTDOWN | Core exposed: takes +50% damage, but attacks 30% faster and leaves 2 s fire patches. At 10% the Overload check begins. |

**Attacks (phase 1 unless noted):**

| Attack | Wind | Hit | Recover | Damage | Shape | Tell | Punish |
|---|---|---|---|---|---|---|---|
| Hammerfall | 0.90 | 0.18 | 0.85 | 24 | r 64 AoE | Double ring gathers | Long recovery; hit its flank |
| Cinder Sweep | 0.70 | 0.16 | 0.60 | 18 | arc 2.4, reach 46 | Hammer drags low | Dash behind; plate DR is directional |
| Ember Volley | 0.80 | 0.10 | 0.70 | 8 × 8 | 8 projectiles, 120 px/s | Core flares | Strafe between orbs |
| Charge (P2+) | 0.85 | 0.50 | 1.00 | 20 | line 170 px, 240 px/s | Floor scorch line | Sidestep, then hit the 1 s recovery |

**Vent cycle (phase 2+).** Each vent runs a 6.0 s loop: 3.6 s dormant, 0.6 s
glow (tell), 1.2 s erupt, 0.6 s fade. Vents are offset by 1.5 s so one erupts
every 1.5 s. Eruption: r 26, 12 damage, applies burn. If the Colossus is inside
an erupting vent (including during Charge) it takes 60 damage, is staggered for
2.0 s, and its armor stays broken for 4 s.

**Overload (phase 3, at 10% HP).** The Colossus becomes invulnerable and casts
for 6.0 s. Three core nodes (30 HP each) appear on a radius-40 ring around it.
Destroy all three to execute it (instant kill, full reward). If the cast
completes: arena-wide 45 damage, and it heals back to 20% HP. This is the
fight's final decision: keep attacking the body (wasted) or split the nodes.

**Decisions it forces.** Commit to breaking poise or wait for vents? Spend a
dash to get behind the plates or bring Earth? Burst the 10% check or play safe?

**Reward.** 25 Embers (15 kill + 10 clear), +25 first clear, and the first
weapon-evolution choice (tier 2).

**Variants (endless).** *Cinder Colossus, Reforged*: 7 vents, Overload nodes at
45 HP, Charge leaves a 3 s fire trail. Always at least two changed mechanics.

### 1.3 Tidebound Leviathan

*"The Drowned King Who Circles."* A serpent that swims the arena perimeter.
Only the head takes full damage; the body is a wall that shapes movement.

**Arena.** The Drowned Vault. The floor starts dry with a central glyph. In
phase 2 it floods to a 24 px water level, leaving three dry islands (70×40) at
radius 150 from the centre.

| Stat | Value |
|---|---|
| HP | 900 |
| Radius (head) | 18 |
| Poise | 160 |
| Swim speed | 70 px/s |
| Contact damage | 12 (body), 0 while submerged |
| Phase gates | 70%, 35% |

| Phase | HP band | Name | Behaviour change |
|---|---|---|---|
| 1 | 100–70% | UNDERTOW | Circles the perimeter. Head vulnerable; body segments take 20%. Every 6 s it pulls the player 90 px/s for 1.5 s (0.8 s warn ring). |
| 2 | 70–35% | DELUGE | Arena floods. Standing in water applies soak (20% slow) but no damage. It submerges for 2 s, then erupts under the player's position at submersion (0.9 s tell). Head is exposed for 4 s after each eruption. Lightning in water chains to the head for +50%. |
| 3 | 35–0% | MAELSTROM | Whirlpool centre pulls 40 px/s. Four spouts rotate; each broken spout (dash through it) permanently removes one. Head surfaces for 3 s every 5 s. |

**Attacks:**

| Attack | Wind | Hit | Recover | Damage | Shape | Tell | Punish |
|---|---|---|---|---|---|---|---|
| Tail Sweep | 0.80 | 0.20 | 0.70 | 24 | arc 2.8, reach 60 | Body coils | Head is far from the tail |
| Water Volley | 0.75 | 0.10 | 0.60 | 12 × 6 | 6 projectiles, 140 px/s | Head crest glows | Dodge behind the body |
| Undertow | 0.80 | 1.50 | 0.50 | 0 | pull 90 px/s | Ring closes inward | Dash across the pull, not against it |
| Eruption (P2) | 0.90 | 0.20 | 0.80 | 28 | r 45 | Water dimples | 4 s head window after |
| Spout (P3) | 0.00 | contact | 0.00 | 18 | r 12 moving | White spiral | Break by dashing through; 4 max |

**Element hooks.** Earth's mud reaction forces it to surface 1 s early (extra
window). Lightning's conduct reaction deals +50% while it is in water. Fire
leaves steam clouds that hide the next eruption tell for 0.5 s (risk/reward).

**Decisions it forces.** Stay dry or accept soak to set up a lightning window?
Break spouts (safe but slow) or chase the 3 s head windows (fast but exposed)?

**Reward.** 25 Embers, +25 first clear, tier-2 boon guaranteed rare or better.

**Variants (endless).** *Leviathan, Drowned King*: five spouts, flood never
fully recedes, eruption leaves undertow pools.

### 1.4 Rift Warden (existing)

The Warden is the roster's constant. Current code: `maxHp = 380 + depth*60`
(1100 at depth 12), radius 20, poise 140, three phases at 66% and 33%
(STONE → STORM → FRENZY), with slam / volley / charge / beam / summon. The
existing phase transition is 0.8 s invulnerable with a shockwave.

**What changes for the authored run.**

- It is the depth-12 boss (stratum 3), not a repeating every-third-depth fight.
- The Stonewake arena adds three pillars. Its slam breaks a pillar into rubble;
  rubble blocks volleys. This turns the projectile phase into a cover decision.
- Its phase 2 (STORM) gains a 0.9 s lightning tell on the arena's metal glyph;
  standing on the glyph is a mistake the player learns once.

**Pairing rules with the other bosses.**

1. **Canonical appearance:** depth 12, always the same kit.
2. **Echo:** in Hollow Sovereign phase 3 it can be summoned at 40% HP (440 HP)
   as one of the two echoes. It keeps only slam + volley, so it reads as a
   memory rather than a second full fight.
3. **Endless:** in the post-20 rotation it returns every 16 depths as *Rift
   Warden Ascendant* with one named modifier (`Unbroken` = poise +50%,
   `Twin Gate` = two summons, `Fracture` = beam splits into three).
4. **Never** reuse it as a plain HP-sponge with no changed mechanic.

**Reward.** 25 Embers, +25 first clear, tier-3 weapon evolution choice.

### 1.5 Tempest Sovereign

*"Crowned in the Storm's Eye."* A winged storm-royal. The fight is a
positioning puzzle: the arena is full of lightning rods and wind, and your job
is to make the storm hit the boss instead of you.

**Arena.** Stormheart, three lightning rods at radius 140 from centre
(`(320±140, 180)` and `(320, 40)`), each 8×22 px. The rods are metal: they
attract strikes and conduct.

| Stat | Value |
|---|---|
| HP | 1300 |
| Radius | 16 |
| Poise | 100 |
| Speed | 90 px/s flying |
| Contact damage | 10 |
| Phase gates | 70%, 35% |

| Phase | HP band | Name | Behaviour change |
|---|---|---|---|
| 1 | 100–70% | GALE | Continuous wind pushes the player 60 px/s toward the nearest wall. Gust cone, feather volley. Rods exist but are inert. |
| 2 | 70–35% | THUNDERHEAD | It flies out of melee reach. Lightning strikes a rod every 4 s (0.9 s warn). It is tethered to one rod at a time (visible beam); a strike on the tethered rod deals 120 to the boss and stuns it 2 s. The band is 455 HP, so four strikes end the phase (the fourth strike's excess carries into phase 3). |
| 3 | 35–0% | THE EYE | A calm 90 px eye at the arena centre: inside it you take no wind and deal +40% damage; outside it, wind is 120 px/s and debris hits for 8 every 1.5 s. Every 5 s it dive-bombs (0.9 s tell) out of the eye. |

**Attacks:**

| Attack | Wind | Hit | Recover | Damage | Shape | Tell | Punish |
|---|---|---|---|---|---|---|---|
| Gust Cone | 0.70 | 0.18 | 0.55 | 20 | arc 1.8, reach 110, knock 220 | Wing sweep | It is stationary during the cone |
| Feather Volley | 0.80 | 0.10 | 0.65 | 10 × 10 | 10 arrows, 160 px/s | Feathers fan out | Hug a rod for cover |
| Dive (P3) | 0.90 | 0.30 | 0.90 | 32 | line 200 px, 300 px/s | Shadow on the floor | 0.9 s recovery inside the eye |
| Rod Strike | 0.90 | 0.10 | 0.40 | 30 (player) / 120 (boss) | r 36 at rod | Rod hums, arc crawls up | Bait it, then dash away |

**Decisions it forces.** In phase 2, do you stand near the tethered rod to bait
the strike (risking 30 damage) or wait for the tether to move? In phase 3, do
you chase the dive for damage or stay in the safe eye?

**Reward.** 25 Embers, +25 first clear, guaranteed epic boon.

**Variants (endless).** *Tempest, Storm's Crown*: five rods, the eye moves along
a slow orbit, dive leaves a shock ring.

### 1.6 Hollow Sovereign (final boss)

*"The Throne That Remembers."* The final boss is a void figure on the Hollow
Throne. It recombines the roster: it copies, eclipses, summons echoes, and then
collapses the floor.

**Arena.** The Hollow Throne. A 596×316 playfield with a central throne glyph.
The outer ring is void (standing in it for 2 s = 20 damage and a mark).

| Stat | Value |
|---|---|
| HP | 2200 |
| Radius | 20 |
| Poise | 200 |
| Speed | 34 px/s |
| Contact damage | 0 |
| Phase gates | 75%, 50%, 25% |

| Phase | HP band | Name | Mechanic that changes the fight |
|---|---|---|---|
| 1 | 100–75% | MIRROR | Copies one earlier boss for the whole phase, seeded per run: Warden (default), Cinder, Leviathan or Tempest. Copied attacks deal 80% of their source damage. |
| 2 | 75–50% | ECLIPSE | Arena darkens to a 110 px light radius around the player. Every 3 s the boss applies a mark. Two elite shades spawn; each holds 25% of the light hostage until killed. |
| 3 | 50–25% | ECHOES | Summons two echoes of earlier bosses at 40% HP each. The boss takes 50% damage while echoes live. Killing both staggers it for 3 s. |
| 4 | 25–0% | HOLLOW | The floor collapses one ring every 6 s (arena shrinks 596×316 → 400×200 over four collapses). Every 8 s a mark detonation; a safe glyph appears 0.9 s before a Rift Collapse (35 damage). |

**Attacks.** Phase 1 uses the copied boss's kit at 80% damage. Phase 2 adds
`mark_pulse` (0 damage, applies mark) and `shadow_lash` (wind 0.6, dmg 18,
arc 2.0). Phase 3 is mostly echoes: the Sovereign itself only casts
`mark_pulse` and a slow `void_orb` (wind 0.9, dmg 24). Phase 4 adds
`rift_collapse` (0.9 s warn, 35 damage outside the glyph), `floor_collapse`
(20 damage + 10 px knock toward the centre) and `mark_detonate` (every 8 s,
consumes marks for 15 each).

**Decisions it forces.** Phase 1: adapt to a boss you may have fought. Phase 2:
kill shades (light) or damage the boss in the dark? Phase 3: clear echoes or
race the boss at half damage? Phase 4: stay on the shrinking floor or spend
dashes crossing collapsed rings?

**Reward.** Victory screen, +100 Embers first clear, unlocks Pact of the Rift,
Daily Rift and endless mode. Re-clears give 25 Embers.

**Variants (endless).** *Hollow Echo* appears at depth 40 and 60 with one fewer
collapse and one extra echo.

### 1.7 Reuse and variant rules

These rules are normative. A reused boss is a design failure if it violates
them.

1. **Never a plain sponge.** A reused boss must change at least two mechanics,
   not only HP/damage.
2. **Three legal reuse forms:**
   - *Echo*: summoned at 40% HP with a reduced kit (max 2 attacks).
   - *Phase copy*: one earlier boss's kit drives a phase of a later boss
     (Hollow Sovereign phase 1).
   - *Ascendant variant*: a named endless version with two modifiers from the
     shared pool.
3. **Identity is preserved.** The silhouette, palette and phase names stay
   recognisable; only mechanics and a suffix name change.
4. **Warden is the constant.** It is the only boss that appears in all three
   forms (canonical, echo, Ascendant).
5. **Element mapping is canonical.** Each boss keeps its element even when its
   arena theme changes in endless.

---

## 2. Run structure

### 2.1 The 20-depth descent

Five strata of four depths each. A stratum is a biome, a boss and a difficulty
band.

| Stratum | Depths | Name | Theme (`rooms.js`) | Boss |
|---|---|---|---|---|
| S1 | 1–4 | The Ember Gate | cinder | Cinder Colossus |
| S2 | 5–8 | The Drowned Vault | drowned | Tidebound Leviathan |
| S3 | 9–12 | Stonewake | stone | Rift Warden |
| S4 | 13–16 | Stormheart | storm | Tempest Sovereign |
| S5 | 17–20 | The Hollow Throne | hollow | Hollow Sovereign |

The existing seven `DEPTHS` names still display in the HUD, cycling; the
stratum name is shown on the door and boss banner. The existing seven
`THEMES` are unchanged; the run uses the five listed above.

### 2.2 Room plan and doors

Each stratum has the same skeleton:

```
depth 1 (of 4)   forced FIGHT
depth 2 (of 4)   CHOICE: fight / elite      (fight / fight in S1)
depth 3 (of 4)   CHOICE: rest / shop
depth 4 (of 4)   BOSS (single gate, no choice)
```

That is 5 forced fights, 5 combat choices, 5 utility choices and 5 bosses.
Doors are chosen **after** the boon pick, with keys `1` and `2` (keyboard
only). The boss gate is a single door confirmed with `J`.

**Door rules.**

- Depth 1 is always a fight.
- The elite door first appears in S2 (depth 6). At most one elite per stratum.
- The rest/shop pair is guaranteed once per stratum; their order is shuffled
  by the seeded RNG.
- If the player has less than 30 Embers in the run purse, the shop door shows
  a "thin purse" icon but is still selectable.
- No door ever leads to two bosses in a row. After a boss, the next depth is a
  fight.

**Room contents.**

| Room | Waves | Boon | Extra |
|---|---|---|---|
| Fight | 3–5 waves | 3 cards | +5 Embers on clear |
| Elite | 3–4 waves, one forced affix | 3 cards, one rare+ | +8 Embers, +1 elite kill bounty |
| Rest | none | heal 30%, or reroll the next boon offer, or +8 max HP | no Embers |
| Shop | none | 3 cards for sale | prices below |
| Boss | one boss | 3 cards, one epic/element | evolution on bosses 1 and 3 |

Shop prices (run purse, spent from `world.embersEarned` before it banks):
common 30, rare 55, element 60, epic 85, heal 25% for 25, reroll 15. This makes
a shop a real trade against the meta payout.

### 2.3 Boss cadence

Bosses land at **every 4th depth**: 4, 8, 12, 16, 20. This replaces the current
`depth % 3 === 0` rule in `rooms.js` and the `depth % 6` rule in `hub.js`. The
reason: a boss every third depth is 6–7 bosses per authored run and pushes the
run past 30 minutes; every fourth is 5 bosses and fits the target.

| Depth | Boss | First-clear bonus | Repeat bounty |
|---|---|---|---|
| 4 | Cinder Colossus | +25 Embers | 25 |
| 8 | Tidebound Leviathan | +25 | 25 |
| 12 | Rift Warden | +25 | 25 |
| 16 | Tempest Sovereign | +25 | 25 |
| 20 | Hollow Sovereign | +25 (+100 victory) | 25 |

After depth 20 the run continues in *endless* mode: strata cycle S2–S5, boss
rotation is Cinder → Leviathan → Warden → Tempest, every boss is an Ascendant
variant, and HP scales ×1.15 per loop. `bestDepth` keeps counting.

### 2.4 Run length budget

Measured with the existing fixed 60 Hz loop and the fight lengths above.

| Segment | Count | Time each | Total |
|---|---|---|---|
| Forced fight chamber | 5 | 60 s | 300 s |
| Combat choice (fight/elite) | 5 | 77 s avg | 385 s |
| Utility choice (rest/shop) | 5 | 14 s avg | 70 s |
| Boss fights | 5 | 60 / 80 / 88 / 105 / 180 s | 513 s |
| Boon picks | ~17 | 5 s | 85 s |
| Door + transition | 15 | 4 s | 60 s |
| **Total** | | | **1413 s ≈ 23.5 min** |

Range 20–30 min: fast players skip utility rooms and clear bosses quickly;
careful players take more time in shop and phase-2 puzzles. Death anywhere
banks Embers, so a short run is still productive.

### 2.5 Depth to difficulty

The existing enemy scaling is unchanged: HP `1 + 0.22·(depth−1)`,
damage `1 + 0.12·(depth−1)` (`enemies.js`). Player power comes from boons,
weapon tiers and Sigils.

| Depth | Enemy HP × | Enemy dmg × | Expected boons | Weapon tier | Boss |
|---|---|---|---|---|---|
| 4 | 1.66 | 1.36 | 3 | 1 → 2 after boss | Cinder |
| 8 | 2.54 | 1.84 | 6 | 2 | Leviathan |
| 12 | 3.42 | 2.32 | 9 | 2 → 3 after boss | Warden |
| 16 | 4.30 | 2.80 | 12 | 3 | Tempest |
| 20 | 5.18 | 3.28 | 15 | 3 | Hollow |

Weapon tiers move from the current automatic `1 + floor((depth−1)/2)` to
**boss-gated**: tier 2 after the depth-4 boss, tier 3 after the depth-12 boss.
This makes each tier a reward for a fight and gives the evolution choice a
moment.

The intended power curve is roughly 1× at depth 1, 2.2× at depth 8, 3.4× at
depth 12 and 4.2× at depth 20, against enemy HP of 5.18×. The gap is closed by
player skill (dodging, reactions, punish windows), which is the Hades model:
the player gets stronger, the enemies get stronger faster, and mastery closes
the rest.

### 2.6 Difficulty bands

| Band | Depths | New pressure |
|---|---|---|
| Calm | 1–4 | Imp, brute, wisp; one attack token; first boss |
| Pressure | 5–8 | Shade, charger; elites; flooded arena |
| Severe | 9–12 | Sentinel; Warden; pillars |
| Brutal | 13–16 | Enrage stacking, storm arena, rods |
| Riftstorm | 17–20 | Full roster, floor collapse, marks |
| Endless | 21+ | Ascendant bosses, +15% boss HP per loop |

---

## 3. Meta progression

### 3.1 The Threshold hub UX

The Threshold is a place, not a shop modal. It sits between the title and hero
select: `title → hub → select → run → death/victory → hub`.

**Layout (keyboard only, 1920×1080 HUD space).**

```
┌──────────────────────────────────────────────────────────────┐
│  PRIMAL RIFT                    EMBERS 1280      BEST 14     │
│                                                              │
│   [Riftwalker]        SIGILS   ASPECTS   ARCHIVE              │
│    idle art           ┌────┐   ┌────┐    ┌────┐               │
│    Ember/Tide/Gale    │ 12 │   │  6 │    │ 24 │  selected tab │
│                      └────┘   └────┘    └────┘               │
│                                                              │
│   ┌─ PACT ALTAR (after first win) ─┐   ┌─ DAILY RIFT ─┐      │
│   │ HEAT 12    REWARD ×1.60        │   │ 1 attempt     │      │
│   └───────────────────────────────┘   └───────────────┘      │
│                                                              │
│  ← → TABS   ↑ ↓ ITEMS   J BUY / CONFIRM   ESC BACK           │
└──────────────────────────────────────────────────────────────┘
```

**Interaction rules.**

- Left/right switch tabs; up/down (or W/S) move the cursor; `J` selects.
- A purchase is two presses: `J` arms the card (cost flashes, 1.5 s window),
  `J` again confirms; `Esc` cancels. This prevents accidental spending.
- Insufficient Embers: the card dims and shows `NEED N`, never a modal.
- Every successful purchase calls `saveMeta(meta)` immediately (the existing
  `buySigil` already mutates only the meta object; the UI persists).
- After the hub, `J` on the "Descend" plaque goes to hero select (existing
  `drawSelect`).
- The daily door is only drawn after the first win; before that it is a sealed
  glyph with `SEALED`.
- The hub shows the last run's summary (depth, Embers, boss killed) for 5 s.

### 3.2 Sigils

The existing eight Sigils (`hub.js`) stay exactly as they are. Four greater
Sigils are added; they appear in the grid after the first Warden kill.

| Sigil | Effect per rank | Base cost | Max rank | Total cost |
|---|---|---|---|---|
| Vital Ember (existing) | +12 max HP | 40 | 5 | 600 |
| Fleet Sigil (existing) | +4% move speed | 35 | 5 | 525 |
| War Sigil (existing) | +6% damage | 50 | 5 | 750 |
| Keen Sigil (existing) | +3% crit | 60 | 3 | 360 |
| Ward Sigil (existing) | −3% damage taken | 60 | 3 | 360 |
| Rift Sigil (existing) | +1 dash charge | 80 | 2 | 240 |
| Blood Sigil (existing) | +2% lifesteal | 55 | 4 | 550 |
| Quick Sigil (existing) | −6% cast cooldown | 45 | 4 | 450 |
| **Rift Memory** (new) | Start each run with one random common boon | 90 | 3 | 540 |
| **Boon Sense** (new) | Boon offers show 4 cards instead of 3 | 150 | 2 | 450 |
| **Aspect Spark** (new) | Start at weapon tier 2 on odd runs (rank 2: every run) | 120 | 2 | 360 |
| **Death Ward** (new) | Revive once at 30% HP | 200 | 1 | 200 |

Rank N still costs `cost × N` (`sigilCost`), so the totals above are
`cost × (1+2+…+maxRank)`.

### 3.3 Permanent unlocks

Everything is bought with Embers except story gates.

| Unlock | Type | Cost | Gate |
|---|---|---|---|
| Stone hero (Earth gauntlets) | Hero | 300 | After 2 runs |
| Storm hero (Lightning wand) | Hero | 450 | After first boss |
| Null hero (Void scythe) | Hero | 600 | After Warden |
| Aspect 1 per hero (6 total) | Aspect | 250 each | After first boss |
| Aspect 2 per hero (6 total) | Aspect | 250 each | After first win |
| 6 Rift Tablets | Boon pool | 120 each | One per 2 strata cleared |
| Starting boon slot ×2 | Run modifier | 150 each | After 3 runs |
| Pact ranks | Difficulty | free | Unlocked by clears |

Aspects are small identity twists, not power creep:

| Hero | Aspect A | Aspect B |
|---|---|---|
| Ember | **Emberheart**: start with Cinder Grip | **Ashwalker**: +1 dash, −10 HP |
| Tide | **Deepwell**: soak lasts +2 s | **Current**: cast pulls 60 |
| Gale | **Longsight**: bow reach +20% | **Tailwind**: +8% speed |

### 3.4 Currency sources and sinks

**Sources (Embers).**

| Source | Amount |
|---|---|
| Normal kill | 1 |
| Elite kill | 3 |
| Chamber clear (fight) | 5 |
| Chamber clear (elite) | 8 |
| Chamber clear (boss) | 10 |
| Boss kill | 15 |
| First clear of a boss | +25 (one-time) |
| First victory | +100 (one-time) |
| Daily Rift completion | +20 (+10 for a new local best) |
| Pact multiplier | ×(1 + 0.05 × Heat), max ×2.55 |

**Sinks.**

| Sink | Total Embers |
|---|---|
| All 12 Sigils to max | 5,385 |
| 3 heroes | 1,350 |
| 6 aspects | 1,500 |
| 6 Rift Tablets | 720 |
| 2 starting boon slots | 300 |
| **Total at launch** | **9,255** |

There is deliberately one currency. The shop inside a run spends the run's own
unbanked Embers, which is a trade-off (power now vs. meta later), not a second
currency.

### 3.5 First-hour onboarding

Two to three runs fit in the first hour (median run 24 min; early deaths are
shorter).

| Run | Minutes | Expected depth | Embers earned | What the player buys | What they learn |
|---|---|---|---|---|---|
| 1 | 0–15 | 3–4 | ~67 | Vital Ember rank 1 (40) | Move, chain, dash, cast, boss armor |
| 2 | 15–35 | 6–8 | ~134 | Fleet rank 1 (35) + save | Elites, vents, first evolution |
| 3 | 35–55 | 9–12 | ~201 | Stone hero (300) or War rank 1 | Water arena, Warden phases |
| 4+ | 55+ | 12+ | 200+ | Aspects, greater Sigils | Pact after the first win |

The first run is never a wipe: even a depth-2 death banks ~25 Embers, enough
for nothing but a visible progress bar toward the first Sigil, which is shown
on the death screen as `40 / 67`.

---

## 4. Build depth

### 4.1 Tags and set bonuses

The seven existing tags (`burn`, `chain`, `poise`, `mobility`, `leech`, `mark`,
`guard`) become sets. Each boon of a tag counts once.

| Tag | 2-piece | 4-piece |
|---|---|---|
| Burn | Burn lasts +20% | Burning foes explode for 8 on death |
| Chain | +1 chain target | Chain hits apply shock |
| Poise | +15% poise damage | Stagger lasts +40% |
| Mobility | Dash i-frames +0.03 s | Dash leaves a damaging afterimage |
| Leech | +2% lifesteal | Overheal becomes a 10 HP shield |
| Mark | Marks last +1 s | Marked foes take +10% more |
| Guard | +5% armor | First hit each chamber is negated |

The 2-piece is a nudge; the 4-piece is a build identity. With 32 existing
boons plus duos, a run sees 4–6 of one tag at most, so 4-piece is a real
commitment.

### 4.2 Boon pool structure

The existing rarity weights stay: common 60, rare 26, element 10, epic 6. Two
additions:

- **Duo** (`rarity: 'duo'`, weight 8, color `#ffd166`) only enters the pool when
  its two tag prerequisites are met.
- **Tag affinity** stays at ×1.35, so a run converges instead of becoming a bag
  of stats.

The existing 32 boons are kept as-is. Six element boons already set `infuse`
instead of replacing the hero element (PR-083), which is the foundation of the
infusion rules below.

### 4.3 Duo boons

Eight duos. Each requires **2 boons of each listed tag** (set counts include the
duo? No: prerequisites are checked before the duo is offered, and a duo does not
count toward its own prerequisite).

| Duo | Tags | Effect |
|---|---|---|
| Steam Burst | burn + chain | Burn ticks arc 30 shock damage to soaked foes within 50 px |
| Magma Fist | burn + poise | Poise break on a burning foe leaves a 3 s fire pool (10 dps) |
| Static Brand | chain + mark | Marked foes chain lightning to the nearest marked foe for 40% |
| Phantom Step | mobility + mark | Dash through a foe marks it; dashing out detonates for 25 |
| Crimson Tide | leech + chain | Chain hits heal 1.5% max HP |
| Bulwark Pulse | guard + poise | Breaking poise emits a 40 px shockwave (15 dmg, 120 knock) |
| Windfall | mobility + burn | Dashing through burning foes spreads burn and refunds 0.15 s dash cooldown |
| Grave Bloom | leech + guard | Healing above max HP becomes a shield (cap 20) |

Duos are offered like epics after prerequisites, never in the first three chambers
(depth ≥ 4), and at most one per run? No: allow multiple, but each once.

### 4.4 Weapon evolution branches

Tier 2 is chosen after the depth-4 boss; tier 3 after the depth-12 boss. The
tier-3 options depend on the tier-2 branch, so the tree is a real commitment.
The existing names are reused where they fit (`Blazing Edge`, `Phoenix Fang`,
`Deepcurrent`, `Abyssal Fang`, `Gale Recurve`, `Tempest Longbow`).

**Ember (blade).**

| Tier | Branch A | Branch B |
|---|---|---|
| 2 | **Blazing Edge**: +15% dmg, burn +1 power | **Duelist's Edge**: +10% crit, finisher poise ×1.3 |
| 3 from A | **Phoenix Fang**: finisher detonates burn (r 30) | **Ashen Reaper**: burn ticks heal 1%, finisher executes below 15% |
| 3 from B | **Executioner**: crits ×2.2 instead of ×1.8 | **Mirror Blade**: dash-through refunds dash, next hit crits |

**Tide (spear).**

| Tier | Branch A | Branch B |
|---|---|---|
| 2 | **Deepcurrent**: +1 pierce, soak +1 s | **Riptide**: +15% reach, finisher pulls 100 |
| 3 from A | **Abyssal Fang**: soaked foes take +25%, cast leaves a pool | **Maelstrom Point**: finisher is 360°, pulls |
| 3 from B | **Undertow**: pulled soaked foes get mud | **Leviathan's Reach**: finisher launches a piercing wave |

**Gale (bow).**

| Tier | Branch A | Branch B |
|---|---|---|
| 2 | **Gale Recurve**: finisher +1 arrow, +10% speed | **Stormstring**: arrows chain once at 40%, apply shock |
| 3 from A | **Tempest Longbow**: arrows split into 2 on hit | **Windrunner**: dash resets finisher, dash gust |
| 3 from B | **Thunderclap**: every 3rd arrow calls lightning | **Voidshot**: arrows mark, marked take +25% |

Weapon tier also raises base damage and reach: the current `tierMul()` is
`1 + (tier−1)·0.25` for melee and the cast multiplier is `1 + (tier−1)·0.3`.
Keep those; the branches add the identity.

### 4.5 Infusion and reactions

`p.element` is the hero's element and is never replaced by boons. `p.infuse` is
the last element boon picked (one slot). Today a hit applies the primary status,
then the infusion status at 0.8 power (`main.js`, `world.damageEnemy`). The
proposal makes the order explicit and adds one symmetric table.

**Hit resolution order.**

1. Check a primary reaction: `reactionFor(p.element, target.statuses)`.
2. Compute damage, then `e.hurt(...)` applies the primary status.
3. Apply the infusion status at 0.8 power (skip if it equals the primary).
4. Check one infusion reaction from `PRIMAL_REACTIONS` (below), at most once
   per hit. Mark the hit `infuseReaction` so it cannot recurse.
5. Duo boons may upgrade step 4 (e.g., Steam Burst turns Steam into a chain).

**Primary reactions (existing, unchanged).**

| Reaction | Trigger | Bonus | Extra |
|---|---|---|---|
| Conduct | Shock into soaked | +50% | Chains 2 soaked foes within 80 |
| Firestorm | Burn into gusted | +35% | Spreads burn within 55 |
| Mud | Quake into soaked | +15% | 2.5 s mud slow |
| Detonate | Any element into marked | +45% | Consumes mark |

**Infusion (primal) reactions (new, symmetric).**

| Reaction | Pair | Bonus | Extra |
|---|---|---|---|
| Steam | burn + soak | +15% | 1.5 s blind (−25% accuracy) |
| Overload | shock + mark | +25% | 40 px AoE burst |
| Sandstorm | quake + gust | +20% | 1.5 s blind, 60 px knock |

Design consequences: infusion is a setup tool, not a second full element. A
Fire hero who takes Tidecall gets Steam (defensive utility), not a second
Conduct. A Water hero who takes Storm Seed gets Conduct on the primary hit and
Overload only if a mark is already there. This keeps the hero identity readable
and makes element boons a build decision about *reaction access*, not raw damage.

---

## 5. Replayability

### 5.1 Pact of the Rift (Heat equivalent)

Unlocked after the first victory. Twelve pacts with different rank caps. Each
rank is 1 Heat except `Unadorned`, which is 2 Heat for its single rank. Maximum
31 Heat. Reward multiplier `1 + 0.05 × Heat` (max ×2.55), applied to all Ember
sources in the run. The altar is in the Threshold.

| Pact | Per rank | Heat/rank |
|---|---|---|
| Hardened Foes | Enemy HP +20% | 1 |
| Vicious Foes | Enemy damage +15% | 1 |
| Swift Foes | Enemy speed +10% | 1 |
| Frenzied Foes | Enemy wind-up −8% | 1 |
| Warden's Gaze | Boss HP +15%, bosses gain one Ascendant modifier | 1 |
| Famine | Shop prices +40% | 1 |
| Withering | Healing −35% | 1 |
| Narrow Path | Only one door per choice | 1 |
| Blind Fate | Boon offers show 2 cards | 1 |
| Hollow Armor | Elites gain +1 affix | 1 |
| Time's Toll | 25 min par; each minute over drains 2 HP/s | 1 |
| Unadorned | Sigil effects are disabled | 2 |

`Unadorned` is worth 2 Heat per rank because it removes the meta power the
player paid for.

### 5.2 Daily Rift

- Seed: `hash(YYYY-MM-DD)` so every player gets the same run that day.
- Hero rotates daily (`HERO_ORDER[dayOfYear % 3]`).
- Two fixed pacts at rank 2 each (4 Heat, ×1.2 reward).
- One scored attempt per day; you can re-enter to practise, but only the first
  finished run counts.
- Score: `depth × 100 + kills × 5 + bossKills × 250 − elapsedSeconds × 2`.
- Local top 5 stored in `meta.daily.history` (no backend, browser-first).
- Reward: +20 Embers for finishing, +10 for a new local best.

### 5.3 Unlock cadence

| Trigger | Unlock |
|---|---|
| Start | Ember, Tide, Gale; 8 Sigils; 32 boons |
| First death | Sigils tab |
| 2 runs | Archive tab, elite doors |
| First boss kill | Weapon evolution, Stone hero in the hub |
| 4 runs | Starting boon slot |
| First Warden kill | Greater Sigils, Storm hero |
| First victory | Pact altar, Daily Rift, endless, Null hero, aspect tier 2 |
| 3 victories | All 12 pacts |
| 5 victories | Ascendant modifiers visible in the boss archive |
| 10 victories | Regalia cosmetic (title card only) |

Expected unlock pace: all heroes by run ~15, all Sigils by run ~30–35, all
pacts by run ~40, full sink by run ~50–60.

---

## 6. Economy numbers

### 6.1 Payout model

A run's banked Embers are the sum of kill, clear and boss bounties, times the
Pact multiplier, plus one-time first-clear bonuses.

Modelled median payout (16 kills per combat chamber, no elite bonus, no first
clear):

| Depth reached | Combat chambers | Bosses | Embers |
|---|---|---|---|
| 4 | 2 | 1 | 67 |
| 8 | 4 | 2 | 134 |
| 12 | 6 | 3 | 201 |
| 16 | 8 | 4 | 268 |
| 20 (victory) | 10 | 5 | 335 |

Formula: `21 × combatChambers + 25 × bosses` (21 = 16 kills + 5 clear; 25 = 15
boss kill + 10 boss clear). Elites add +8 each; first clears add +25 per boss
and +100 for the victory. A first victory is therefore ~560 Embers
(335 + 5×25 + 100).

### 6.7 Concrete values table

| Quantity | Value |
|---|---|
| Ember per normal / elite / boss kill | 1 / 3 / 15 |
| Ember per clear (fight / elite / boss) | 5 / 8 / 10 |
| First-clear boss bonus | 25 |
| First-victory bonus | 100 |
| Daily completion / new best | 20 / +10 |
| Shop common / rare / element / epic | 30 / 55 / 60 / 85 |
| Shop heal 25% / reroll | 25 / 15 |
| Cheapest Sigil rank | 35 (Fleet) |
| Most expensive Sigil rank | 300 (Boon Sense, rank 2) |
| Hero unlock range | 300–600 |
| Aspect | 250 |
| Rift Tablet | 120 |
| Starting boon slot | 150 |
| Total launch sink | 9,255 |
| Max Heat / max reward multiplier | 31 / ×2.55 |

### 6.3 Runs-to-unlock

| Goal | Cost | Expected runs | Why |
|---|---|---|---|
| First Sigil rank | 35–40 | 1 | A depth-4 run pays 67 |
| Stone hero | 300 | 3 | 67 + 134 + 201 = 402 by depth 12 |
| All three heroes | 1,350 | 7–9 | Boss bounties compound |
| All Sigils | 5,385 | 30–35 | Avg ~180/run after the first 10 |
| One aspect | 250 | 2–3 | Cheaper than a hero, deeper than a Sigil rank |
| Full sink | 9,255 | 50–60 | Includes all tablets and slots |

These are targets, not accidents: early Embers buy a Sigil every run or two;
the mid-game is a choice between breadth (heroes) and depth (Sigils); the
endgame is Pact multipliers on mastered content.

### 6.4 Tuning guardrails

- If the median depth-4 payout exceeds 90, raise Sigil rank-1 costs or cut
  clear bounties. First-hour pacing depends on 67 ± 15.
- If a full clear pays more than 500 before Heat, lower the boss bounty, not
  the kill bounty (kills are the moment-to-moment reward).
- If all Sigils are bought before run 25, the meta is too cheap: raise the
  greater Sigil costs first, since they are the optional depth.
- Ember inflation is checked against the sink table: `total banked ÷ 9,255`
  should be ~0.5 at run 25 and ~1.0 at run 55.

---

## 7. Prioritized roadmap

Impact 1–5 (player-facing value), effort S/M/L/XL. "Next" marks the
foundation wave that must land together.

| # | Item | Impact | Effort | Depends on | Wave |
|---|---|---|---|---|---|
| 1 | Boss framework: extract Warden into data-driven `bosses.js` + `Boss` base class | 5 | L | — | **Next** |
| 2 | Threshold hub UI: tabs, Embers, two-press purchase | 5 | M | Save v2 | **Next** |
| 3 | Room plan + door choice (replaces the deterministic schedule) | 5 | M | #1 | **Next** |
| 4 | Economy retune + `save.js` v2 migration | 4 | S | #2 | **Next** |
| 5 | Cinder Colossus (vents, armor, Overload) | 5 | L | #1 | Wave 2 |
| 6 | Tidebound Leviathan (flood, islands, spouts) | 4 | L | #1 | Wave 2 |
| 7 | Weapon evolution branches (tier 2/3 choices) | 4 | M | #5 | Wave 2 |
| 8 | Duo boons + infusion reaction ordering | 4 | M | #7 | Wave 3 |
| 9 | Pact of the Rift + Daily Rift | 4 | M | #4 | Wave 3 |
| 10 | Tempest Sovereign + Hollow Sovereign | 5 | XL | #5, #6 | Wave 4 |

**Build next:** items 1–4. They are the structural spine: a boss registry, a
hub the player can actually use, doors that make the descent a choice, and an
economy that funds it. Items 5–6 prove the boss framework with two new fights;
7–9 deepen the build and replay loop; 10 is the finale.

---

## 8. Engineering specs

The shapes below are design contracts, not implementation. They are written to
fit the existing ES-module, no-build codebase and its data-driven style
(`ET`, `BOONS`, `SIGILS`, `ROOM_TYPES`).

### 8.1 Boss data module (`js/bosses.js`)

```js
// Boss registry. Every boss is data; Boss (in boss.js) is the one state machine.
export const BOSS_ORDER = [
  'cinder_colossus', 'tidebound_leviathan', 'rift_warden',
  'tempest_sovereign', 'hollow_sovereign',
];

export const BOSSES = {
  cinder_colossus: {
    id: 'cinder_colossus',
    name: 'CINDER COLOSSUS',
    epithet: 'The Molten Warden of the First Gate',
    stratum: 1,
    depth: 4,
    biome: 'cinder',
    element: 'fire',
    secondary: 'earth',
    hp: 620,
    r: 22,
    poise: 120,
    poiseRegen: 6,
    speed: 26,
    contact: 0,
    phases: [
      { id: 'forge',    name: 'FORGE',    from: 1.00, to: 0.66, color: '#ff7a3c', glow: '#ffd9a0',
        speedMul: 1.00, windMul: 1.00, attacks: ['hammerfall', 'sweep', 'ember_volley'] },
      { id: 'bellows',  name: 'BELLOWS',  from: 0.66, to: 0.33, color: '#ffb070', glow: '#fff0c8',
        speedMul: 1.25, windMul: 0.90, attacks: ['hammerfall', 'sweep', 'ember_volley', 'charge'] },
      { id: 'meltdown', name: 'MELTDOWN', from: 0.33, to: 0.00, color: '#ff5a1f', glow: '#fff7b0',
        speedMul: 1.30, windMul: 0.80, attacks: ['hammerfall', 'sweep', 'charge', 'ember_volley'] },
    ],
    attacks: {
      hammerfall:   { kind: 'aoe',   wind: 0.90, hit: 0.18, recover: 0.85, radius: 64, dmg: 24, element: 'earth', tell: 'ring' },
      sweep:        { kind: 'arc',   wind: 0.70, hit: 0.16, recover: 0.60, reach: 46, arc: 2.4, dmg: 18, element: 'fire', tell: 'sweep' },
      ember_volley: { kind: 'shot',  wind: 0.80, hit: 0.10, recover: 0.70, count: 8, speed: 120, dmg: 8, element: 'fire', tell: 'core' },
      charge:       { kind: 'dash',  wind: 0.85, hit: 0.50, recover: 1.00, speed: 240, dmg: 20, element: 'fire', tell: 'line' },
    },
    mechanics: {
      vents: { count: 4, cycle: 6.0, glow: 0.6, erupt: 1.2, fade: 0.6,
               offset: 1.5, radius: 26, dmg: 12, bossDmg: 60, stagger: 2.0,
               points: [[180, 120], [460, 120], [180, 240], [460, 240]] },
      overload: { at: 0.10, duration: 6.0, nodes: 3, nodeHp: 30, ring: 40,
                  failDmg: 45, failHealTo: 0.20 },
    },
    reward: { embers: 25, firstClear: 25, evolution: true },
    variants: [{ id: 'reforged', name: 'CINDER COLOSSUS, REFORGED', loop: 1,
                 mods: ['vents_plus', 'overload_hard', 'fire_trail'] }],
  },
  // tidebound_leviathan, rift_warden, tempest_sovereign, hollow_sovereign follow
  // the same shape; rift_warden moves its existing PHASE/attack data here.
};

export function bossById(id) { return BOSSES[id] || null; }
export function bossForDepth(depth) {
  return BOSS_ORDER.find((id) => BOSSES[id].depth === depth) || null;
}
export function bossVariant(id, loop = 1) {
  const v = (BOSSES[id].variants || []).filter((x) => x.loop <= loop);
  return v.length ? v[v.length - 1] : null;
}
```

The `Boss` class keeps the Warden's interface (`update/hurt/die/draw`,
`hpK`, `phase`, `name`, `def`) so `main.js` keeps one `world.enemies` list and
`world.boss` pointer. `makeBoss(id, x, y, depth, rng, variant)` is the
constructor.

### 8.2 Room schedule and doors (`js/hub.js` + `js/rooms.js`)

```js
export const STRATA = [
  { id: 'ember_gate',  name: 'The Ember Gate',   from: 1,  to: 4,  theme: 'cinder',  boss: 'cinder_colossus' },
  { id: 'drowned_vault', name: 'The Drowned Vault', from: 5,  to: 8,  theme: 'drowned', boss: 'tidebound_leviathan' },
  { id: 'stonewake',   name: 'Stonewake',        from: 9,  to: 12, theme: 'stone',   boss: 'rift_warden' },
  { id: 'stormheart',  name: 'Stormheart',       from: 13, to: 16, theme: 'storm',   boss: 'tempest_sovereign' },
  { id: 'hollow_throne', name: 'The Hollow Throne', from: 17, to: 20, theme: 'hollow', boss: 'hollow_sovereign' },
];

// Returns one room with one door, or a choice room with two.
export function planRoom(depth, rng) {
  const d = Math.max(1, Math.floor(depth) || 1);
  if (d % 4 === 0) return { type: 'boss', doors: [{ type: 'boss', key: 'J' }] };
  if (d % 4 === 3) {
    const pair = rng && rng.chance(0.5) ? ['rest', 'shop'] : ['shop', 'rest'];
    return { type: pair[0], doors: [{ type: pair[0], key: '1' }, { type: pair[1], key: '2' }] };
  }
  if (d % 4 === 2) {
    const elite = d >= 6 && rng && rng.chance(0.6);
    const pair = elite ? ['fight', 'elite'] : ['fight', 'fight'];
    return { type: pair[0], doors: [{ type: pair[0], key: '1' }, { type: pair[1], key: '2' }] };
  }
  return { type: 'fight', doors: [{ type: 'fight', key: 'J' }] };
}

// Back-compat: progression.md's deterministic helper keeps working.
export function rollRoomType(depth, rng) {
  return planRoom(depth, rng).doors[0].type;
}
```

`Chamber` gains `constructor(depth, rng, roomType = 'fight')` and uses
`roomType === 'boss'` instead of `depth % 3 === 0`. Door state lives on
`world.doorChoice = { doors, index }`, and `hud.js` draws it after the boon
pick.

### 8.3 Pact data (`js/pacts.js`)

```js
export const PACTS = [
  { id: 'hardened', name: 'Hardened Foes', desc: 'Foes gain +20% health per rank.',
    maxRank: 3, heat: 1, apply(m, rank) { m.enemyHpMul *= 1 + 0.20 * rank; } },
  { id: 'vicious', name: 'Vicious Foes', desc: 'Foes deal +15% damage per rank.',
    maxRank: 3, heat: 1, apply(m, rank) { m.enemyDmgMul *= 1 + 0.15 * rank; } },
  { id: 'swift', name: 'Swift Foes', desc: 'Foes move +10% faster per rank.',
    maxRank: 3, heat: 1, apply(m, rank) { m.enemySpeedMul *= 1 + 0.10 * rank; } },
  { id: 'frenzied', name: 'Frenzied Foes', desc: 'Foes wind up 8% faster per rank.',
    maxRank: 3, heat: 1, apply(m, rank) { m.enemyWindMul *= 1 - 0.08 * rank; } },
  { id: 'wardens_gaze', name: "Warden's Gaze", desc: 'Bosses gain +15% health and one modifier per rank.',
    maxRank: 3, heat: 1, apply(m, rank) { m.bossHpMul *= 1 + 0.15 * rank; m.bossMods += rank; } },
  { id: 'famine', name: 'Famine', desc: 'Shop prices +40% per rank.',
    maxRank: 3, heat: 1, apply(m, rank) { m.shopPriceMul *= 1 + 0.40 * rank; } },
  { id: 'withering', name: 'Withering', desc: 'Healing −35% per rank.',
    maxRank: 3, heat: 1, apply(m, rank) { m.healMul *= 1 - 0.35 * rank; } },
  { id: 'narrow_path', name: 'Narrow Path', desc: 'One door per choice per rank (rank 1 already).',
    maxRank: 1, heat: 1, apply(m) { m.doors = 1; } },
  { id: 'blind_fate', name: 'Blind Fate', desc: 'Boon offers show one fewer card per rank.',
    maxRank: 2, heat: 1, apply(m, rank) { m.boonCards -= rank; } },
  { id: 'hollow_armor', name: 'Hollow Armor', desc: 'Elites gain one extra affix per rank.',
    maxRank: 2, heat: 1, apply(m, rank) { m.eliteAffixes += rank; } },
  { id: 'times_toll', name: "Time's Toll", desc: '25 min par; each minute over drains 2 HP/s per rank.',
    maxRank: 3, heat: 1, apply(m, rank) { m.timerDrain += 2 * rank; } },
  { id: 'unadorned', name: 'Unadorned', desc: 'Sigil effects are disabled.',
    maxRank: 1, heat: 2, apply(m) { m.noSigils = true; } },
];

export function pactState(ranks = {}) {
  const mods = {
    enemyHpMul: 1, enemyDmgMul: 1, enemySpeedMul: 1, enemyWindMul: 1,
    bossHpMul: 1, bossMods: 0, shopPriceMul: 1, healMul: 1,
    doors: 2, boonCards: 0, eliteAffixes: 0, timerDrain: 0, noSigils: false,
  };
  let heat = 0;
  for (const pact of PACTS) {
    const rank = Math.max(0, Math.min(pact.maxRank, ranks[pact.id] || 0));
    if (!rank) continue;
    heat += pact.heat * rank;
    pact.apply(mods, rank);
  }
  return { heat, rewardMul: 1 + 0.05 * heat, mods };
}
```

Note: `pactState().mods.boonCards` is a delta; the hub uses
`3 + boonSenseRank − blindFateRank`.

### 8.4 Unlock and save state (`js/save.js`)

```js
export const META_VERSION = 2;
export const DEFAULT_META = {
  version: 2,
  embers: 0,
  bestDepth: 1,
  runs: 0,
  clears: 0,
  unlocked: [],                    // "sigil:id:rank", "hero:id", "aspect:id",
                                   // "tablet:id", "pact:id:rank"
  daily: { date: null, attempts: 0, bestScore: 0, history: [] },
  stats: { bossKills: {}, totalKills: 0, bestTime: null, victories: 0 },
};

export function migrateMeta(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_META };
  if (raw.version === META_VERSION) return { ...DEFAULT_META, ...raw };
  return { ...DEFAULT_META, ...raw, version: META_VERSION }; // v1 is a subset
}

export function hasUnlock(meta, id) { return meta.unlocked.includes(id); }
export function grantUnlock(meta, id) { if (!hasUnlock(meta, id)) meta.unlocked.push(id); }
export function spendEmbers(meta, n) {
  if ((meta.embers || 0) < n) return false;
  meta.embers -= n;
  return true;
}
```

The existing `sigil:<id>:<rank>` encoding is unchanged; new families reuse the
same string pattern so `makeHub` keeps preserving unknown entries in `others`.

### 8.5 Integration hooks (`js/main.js`)

| Hook | Change |
|---|---|
| `world.spawnBoss(id, x, y)` | Takes a boss id; defaults to `bossForDepth(world.depth)` |
| `world.killBoss(b)` | Reads `b.reward` instead of hard-coded 30+depth·6 |
| `newRun()` | Reads `hub`, `pactState`, daily seed; calls `applyPermanent` |
| `nextChamber()` | Uses `world.doorChoice` or `planRoom(world.depth, world.rng)` |
| `syncWeaponTier()` | Only after boss kills; opens the evolution choice |
| `world.playerDied()` | Banks `embersEarned × rewardMul`; writes meta v2 |
| `world.offerBoons()` | Respects `boonCards`, duo pool and rarity guarantees |
| `hud.js` | Hub tab, door choice, evolution choice, pact summary |
| `drawHUD` | Boss bar reads `b.name`, `b.phase`, `b.maxHp` (no hard-coded Warden) |

### 8.6 Test hooks

```js
window.__game.spawnBoss('cinder_colossus');
window.__game.setDepth(8);
window.__game.planRoom(7);
window.__game.grant('hero:stone');
window.__game.pact({ hardened: 2, blind_fate: 1 });
window.__game.daily('2026-12-19');
```

Acceptance checks for the follow-up work: every boss reaches its phase gates in
order and can be killed; a depth-8 run plans a boss at 8; `pactState({hardened:2,
blind_fate:1})` returns Heat 3 and ×1.15; the meta migration keeps old Embers;
and a full 20-depth run takes 20–30 min of simulated time at the target play
rate.

---

## 9. Validation

### 9.1 Deliverable coverage

| Required section | Where |
|---|---|
| 1. Boss roster (4+ distinct, final, biome/element, phases, reuse, Warden) | §1.1–1.7 |
| 2. Run structure (plan, cadence, length, doors, depth difficulty) | §2.1–2.6 |
| 3. Meta progression (hub UX, Sigils, unlocks, economy, first hour) | §3.1–3.5 |
| 4. Build depth (tags, duos, evolutions, infusion) | §4.1–4.5 |
| 5. Replayability (Pact, daily, cadence) | §5.1–5.3 |
| 6. Economy numbers (payouts, costs, runs-to-unlock, table) | §6.1–6.4 |
| 7. Roadmap (10 items, impact/effort, next) | §7 |
| 8. Engineering specs (bosses, rooms, pacts, unlock state) | §8.1–8.6 |

### 9.2 Arithmetic checks

- **Run length:** 5 strata × 4 depths = 20. Bosses at 4, 8, 12, 16, 20 = 5.
- **Boss roster:** Cinder, Leviathan, Warden, Tempest are 4 distinct non-final
  bosses; Hollow Sovereign is the final boss. Total 5.
- **Run time:** 300 + 385 + 70 + 513 + 85 + 60 = 1413 s = 23.55 min, inside the
  20–30 min target.
- **Depth scaling:** at depth 20, HP ×5.18 and damage ×3.28 from the existing
  formulas; the table in §2.5 matches `1+0.22·19` and `1+0.12·19`.
- **Sigil totals:** existing 600+525+750+360+360+240+550+450 = 3,835; new
  540+450+360+200 = 1,550; total 5,385.
- **Sink total:** 5,385 + 1,350 + 1,500 + 720 + 300 = 9,255.
- **Payout milestones:** `21·combat + 25·bosses` gives 67, 134, 201, 268, 335
  for depths 4, 8, 12, 16, 20; a first victory adds 5×25 + 100 = 225, total 560
  the first time and 335 after.
- **Pact ceiling:** rank caps are 3,3,3,3,3,3,3,1,2,2,3 at 1 Heat plus
  `Unadorned` 1×2 = 29 + 2 = **31 Heat**, and **1 + 0.05×31 = ×2.55**. The
  earlier draft's "36 / ×2.8" was wrong and has been corrected in §0, §5.1 and
  §6.7.
- **Boss phases:** every boss's phase bands are contiguous and cover 100–0%
  (e.g., Cinder 100–66, 66–33, 33–0; Hollow 100–75, 75–50, 50–25, 25–0).
- **Duo prerequisites:** each duo lists two tags, and the pool only offers it
  after two boons of each tag, so no duo can appear in the first three picks.

### 9.3 Corrections made during validation

1. Pact maximum Heat is 31, not 36 (see above), because `Unadorned` has one
   rank worth 2 Heat. Use ×2.55 as the maximum reward multiplier.
2. The room plan is deterministic in structure (4-depth strata) and only the
   rest/shop order and the elite roll use the seeded RNG, so replays remain
   reproducible.
3. Boss HP is authored, not derived, so the Warden's existing
   `380 + depth·60` is preserved as its authored value (1,100 at depth 12)
   rather than forced into a shared formula.
