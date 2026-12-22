# PRIMAL RIFT — Game Design Document

> A top-down elemental action roguelike for the browser. You are the Riftwalker,
> descending a collapsing magical fault line, chaining weapons and elements while
> the bodies of what you kill tumble, bounce and pile up behind you.

Working title: **Primal Rift** · slug: `primal-rift` · location: `apps/primal-rift/`

---

## 1. Pitch

Hades meets a physics sandbox. Fast, readable top-down combat with a three-hit
melee chain, a dash with i-frames, and one equipped element that changes your
status effects, your cast, and the flavor of everything you do. Enemies die
into real verlet ragdolls that collide with the arena, get punted by your
attacks and dash, and stay where they fall. Between chambers you pick one of
three boons. Death banks Embers for permanent unlocks. Descend as deep as you can.

## 2. Pillars

1. **Readable chaos.** Every hit has a wind-up, a tell, a hitstop and a reaction.
   You should always know why you got hit.
2. **Elements are verbs, not colors.** Fire burns, Water soaks and conducts,
   Earth breaks poise, Wind moves bodies, Lightning chains, Void marks.
3. **The world is physical.** Corpses, debris and knockback are simulated, not
   animated. Hitting a corpse should feel as good as hitting a foe.
4. **One more chamber.** Short waves, meaningful picks, a clear depth counter.
5. **Keyboard-first, pixel-perfect.** WASD/arrows, no mouse required.

## 3. Core loop

```
Threshold (hub)  →  Chamber (3 waves)  →  Boon pick  →  next Chamber
        ↑                                                  │
        └──────────── death: bank Embers ←─────────────────┘
```

- A **run** is a sequence of chambers. Each chamber: 2–5 waves of foes.
- Clearing a chamber opens a **boon pick** (3 cards, keys 1/2/3).
- Every 3rd depth: an **elite** chamber. Every 6th: a **Rift Warden** boss.
- Death is permanent for the run. Embers and best depth persist.
- Meta unlock "Sigils" are bought at the Threshold with Embers.

## 4. Controls (keyboard only)

| Key | Action |
|---|---|
| WASD / Arrows | move |
| J (or Z) | light attack — 3-hit chain |
| K (or X) | elemental cast |
| Space / Shift | dash (2 charges, 0.12 s i-frames) |
| E | special (weapon art) — planned |
| Q | ultimate (Rift Break) — planned |
| 1 / 2 / 3 | choose boon |
| Esc / P | pause |
| R | restart after death |
| M | mute |

## 5. Elements

Six attunements. One is equipped at a time; boons can switch it mid-run.

| Element | Status | Identity | Cast |
|---|---|---|---|
| Fire | Burn (DoT) | aggression, spreading flame | Nova around you |
| Water | Soak (slow, conducts) | control, setup | Radial wave + push |
| Earth | Quake (poise break) | heavy, shatters armor | Stone spikes |
| Wind | Gust (knockback) | mobility, displacement | Vortex that hurls foes |
| Lightning | Shock (chains) | burst, punishes soaked | Chain lightning |
| Void | Mark (+25% damage taken) | scaling, pulls | Gravity pull |

**Reactions** (planned, PR-012): Water + Lightning = chain through soaked foes;
Fire + Wind = spreading burn; Earth + Soaked = mud slow; Void + any = amplified.

## 6. Riftwalkers (heroes)

Character-first design: you pick a Riftwalker at the start of a run; a hero is
an **element + weapon family + range band**.

| Hero | Element | Weapon | Range | Identity |
|---|---|---|---|---|
| Ember | Fire | Cinderblade | Close | fast 3-hit chain, burn stacks |
| Tide | Water | Tidal Trident | Mid | piercing thrusts, soak |
| Gale | Wind | Storm Bow | Long | piercing arrows, knockback |

Later heroes: **Stone** (Earth, quake gauntlets), **Storm** (Lightning, arc
wand), **Null** (Void, rift scythe).

Shared kit:
- 2 dash charges (1.6 s each), 0.12 s of i-frames, elemental dash damage, after-images.
- One ranged elemental cast on `K`, ~1.2–1.9 s cooldown, scaled by weapon tier.
- Stamina economy: every weapon verb costs stamina; empty leaves you winded.
- One Death Defiance revive per run (40% HP, nova, 1.6 s i-frames).
- Boon stats: damage, speed, crit, max HP, dash charges, lifesteal, cast speed,
  knockback, armor.

**Weapon evolution:** each weapon has three tiers per run
(e.g. Cinderblade → Blazing Edge → Phoenix Fang). Tiers raise damage and reach,
and the third tier makes the finisher detonate your element. Tier ups happen as
depth increases and are announced in the HUD.

## 6a. Parked: ragdoll corpses

Verlet ragdolls exist in `js/ragdoll.js` but corpse spawning is disabled
(`world.ragdollsEnabled = false`): humanoid corpses did not match the monster
silhouettes. Deaths are matching elemental shatters for now; the physics module
stays for future props/objects.

## 7. Bestiary (planned)

| Foe | Role | Tell |
|---|---|---|
| Imp | fast melee swarm | raises claws, ring flashes |
| Brute | slow slam, heavy poise | long wind-up, ground slam ring |
| Wisp | ranged keeper | orb charge at range |
| Shade | teleporting harasser | blinks, then lunges |
| Rift Warden | boss, multi-phase | phase gates at 66% / 33% |

All melee foes share an **attack token**: only one winds up at a time, so mobs
queue instead of syncing into unfair bursts.

## 8. Chambers & difficulty

- Waves scale with depth: count and HP up, new types enter the pool.
- Arena is a single screen (640×360 art grid) with a central glyph, braziers,
  walls and (planned) pillars, hazards and breakable props.
- Depth names cycle: The Ember Gate, Cinder Halls, The Drowned Vault, Stonewake,
  Gale Spire, Stormheart, The Hollow Throne.

## 9. Boons

Three offered after every chamber. Rarities: Common, Rare, Element. Stacking is
multiplicative where it can be, additive where it must be. Build tags (planned):
Burn, Chain, Poise, Mobility, Leech, Mark.

## 10. Physics & ragdolls (the signature)

- Verlet integration at a fixed step; distance-constraint bones; 6 solver
  iterations; wall collision with restitution; floor friction.
- On death, an enemy spawns a humanoid ragdoll thrown along the killing blow.
- Attacks and dashes apply impulses to ragdolls (`kick`), so corpses can be
  punted across the room.
- Planned: ragdolls colliding with each other, pushable props, braziers that
  spill fire, chain-reaction debris, slow-motion on the killing blow.

## 11. Presentation

- 640×360 art grid scaled ×3 to 1920×1080, nearest-neighbor.
- Layers: world art → light map (½ res, soft) → emissive glow → HUD (full res).
- Procedural pixel art: palette-indexed shapes drawn with whole-pixel rects.
- Hitstop, snapped screen shake, warm hit flash, particle bursts, elemental lights.
- Audio: fully synthesized WebAudio cues (swing, hit, crit, cast, boom, dash…).

## 12. Technical

- No dependencies, no build step. ES modules served statically.
- Fixed 60 Hz simulation, accumulator loop, max 4 substeps, `hitstop` skips updates,
  slow-mo scales dt, two clocks (sim time vs. input clock).
- Seeded RNG for the simulation; render-only randomness (shake) kept separate.
- Test hooks: `window.__game` and `window.__step(n)` for deterministic replays.
- Runs from `apps/primal-rift/` and deploys via the repo's GitHub Pages build.

## 13. Roadmap

See [BACKLOG.md](./BACKLOG.md). Current focus: element depth, enemy roster,
progression meta, and character art.
