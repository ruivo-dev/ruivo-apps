# PRIMAL RIFT — Bestiary

The enemy roster lives in `apps/primal-rift/js/enemies.js` (`ET` for stats,
`Enemy` for the shared AI, `AFFIXES` for elites). This page is the field guide:
what each foe wants, how it tells you, and how it thinks.

All numbers are base values at depth 1. Depth scales health by
`1 + 0.22·(depth−1)` and damage by `1 + 0.12·(depth−1)`.

---

## The shared mind

Every foe runs the same state machine. Only the data changes.

```
                    in range, cooldown ready, holds attack token
   ┌─────────┐  ─────────────────────────────────────────────►  ┌──────┐
   │  chase  │                                                  │ wind │
   └─────────┘  ◄───┐                                          └──────┘
        ▲           │                                              │ wind-up done
        │           │                                              ▼
        │           │                                         ┌────────┐
        │           │                                         │ strike │
        │           │                                         └────────┘
        │           │                                              │ hit window over
        │           │                                              ▼
        │           │                                         ┌─────────┐
        │           │        combo roll (once per recovery) ──►│ recover │
        │           │                                         └─────────┘
        │           │                                         /           \
        │           │                              retreat roll             no retreat
        │           │                                      /                 \
        │           │                                     ▼                   │
        │           │                              ┌─────────┐                │
        │           └──────────────────────────────│ retreat │                │
        │                                          └─────────┘                │
        └───────────────────────────────────────────────────────────────────┘

   any state ──poise broken──► ┌─────────┐ ──stagger duration──► chase
                              │ stagger │
                              └─────────┘
```

- **Attack token.** Only one foe at a time may be in `wind` / `strike` /
  `recover` (`world.takeToken` / `releaseToken`). Mobs queue instead of
  syncing into an unfair burst. Ranged foes hand the token back when their
  shot leaves, so the pack keeps pressing.
- **Facing is committed.** During an attack the foe stops turning. Dashing
  behind a wind-up dodges the arc, beats the sentinel's shield, and reads as
  skill.
- **Follow-up combo.** On entering `recover`, one roll decides whether the foe
  chains another, shorter wind-up. Never rolled per frame. The combo keeps the
  token and the same attack family.
- **Retreat beat.** The same decision point can instead choose to disengage:
  a short back-off that resets spacing (ranged foes do it most).
- **Flank offsets.** Each foe rolls a personal approach curve at spawn, so a
  pack surrounds the player instead of merging into one stack.
- **Enrage.** Below 30% HP: speed ×1.15, wind-up ×0.82, recovery ×0.9, and a
  red ring for the rest of its life. Triggers once.
- **Determinism.** Every gameplay roll (cooldowns, combo, retreat, blink,
  elite roll, charge, status death angle) uses the seeded `rng` handed to the
  constructor. Jitter used only for drawing comes from a deterministic visual
  noise that never consumes the gameplay stream.

---

## Foes

### Imp — swarm
Fast, cheap, comes in numbers. Its job is to occupy the token and chip you
while something bigger closes in.

- **Tell:** claws up, a short ring flash, then a lunging swipe.
- **Trait:** short reach, quick recovery, often chains a second swipe.
- **Punish:** its recovery is brief but its poise is tiny; one heavy breaks it.

| hp | r | speed | dmg | poise | wind | hit | recover | reach | arc | knock | xp |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 30 | 6 | 64 | 10 | 24 | 0.44 | 0.12 | 0.38 | 24 | 1.9 | 90 | 1 |

---

### Brute — heavy
A slow slab with a huge poise pool. It owns space: you either commit to
breaking it or leave the area.

- **Tell:** long, heavy wind-up; the slam ring gathers under it.
- **Trait:** ground slam (`slam`), wide arc, big knockback, brutal recovery.
- **Punish:** the long recovery after the slam. Earth damage breaks its poise.

| hp | r | speed | dmg | poise | wind | hit | recover | reach | arc | knock | xp |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 92 | 11 | 32 | 22 | 70 | 0.90 | 0.18 | 0.75 | 34 | 2.6 | 160 | 3 |

---

### Wisp — keeper
Ranged pressure that refuses to stand still. It keeps a range band, strafes,
and backs off if you close.

- **Tell:** orb charge at range; the projectile is led toward your current
  velocity (0.22 s of prediction).
- **Trait:** ranged, fast retreats, projectile speed 150.
- **Punish:** it has almost no poise. Close the gap and it pops.

| hp | r | speed | dmg | poise | wind | hit | recover | reach | knock | xp |
|---|---|---|---|---|---|---|---|---|---|---|
| 22 | 5 | 40 | 9 | 12 | 0.60 | 0.10 | 0.60 | 135 | 40 | 2 |

---

### Shade — harasser
A teleporter that refuses to be cornered. It blinks to a flank, then lunges.

- **Tell:** a puff of purple at its old spot and a ring at the new one, then a
  quick lunge wind-up. The blink itself never damages.
- **Trait:** blinks on a 2.2–3.4 s timer when kept at arm's length; high combo
  chance; wide flank offset.
- **Punish:** after a blink it has a deliberate beat before it can attack.

| hp | r | speed | dmg | poise | wind | hit | recover | reach | arc | knock | xp |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 46 | 7 | 70 | 13 | 30 | 0.55 | 0.14 | 0.45 | 28 | 2.1 | 110 | 2 |

---

### Sentinel — anchor (new)
A shielded wall. It walks you down slowly and makes you fight it from the
front unless you spend a dash to get around.

- **Tell:** shield edge glints on the facing side; the slam ring telegraphs
  a wide ground burst.
- **Trait:** front-arc shield reduces damage by 45% unless it is staggered,
  struck from behind, or hit by Earth. High poise, high health.
- **Punish:** dash through it during its slow wind-up and hit its back; Earth
  bypasses the shield entirely.

| hp | r | speed | dmg | poise | wind | hit | recover | reach | arc | knock | xp |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 130 | 12 | 30 | 18 | 95 | 0.85 | 0.20 | 0.80 | 40 | 2.3 | 140 | 3 |

---

### Charger — skirmisher (new)
The anti-kite. It runs faster than most heroes walk and, when held at mid
range, hurls itself across the floor in a straight line.

- **Tell:** a wind-up with a long orange line drawn on the floor along the
  charge path. The line is the dodge instruction: sidestep it.
- **Trait:** gap-closer charge from up to 140 px away (330 px/s for 0.42 s,
  ~139 px of travel), locked at the angle it wound up with. After a charge it
  has a heavy recovery.
- **Punish:** step out of the line, then hit it during the 0.8 s charge
  recovery. Soak and mud slow the charge.

| hp | r | speed | dmg | poise | wind | hit | recover | reach | arc | knock | xp |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 50 | 7 | 88 | 15 | 26 | 0.42 | 0.14 | 0.55 | 28 | 1.6 | 110 | 2 |

Charge numbers: wind 0.55 s, hit window 0.42 s, recovery 0.8 s, range 140.

---

## Elite affixes

Elites appear from depth 3: chance `min(0.35, 0.08 + 0.025·depth)`, rolled from
the seeded RNG. A spawn can also force one with the optional sixth constructor
argument (`new Enemy(type, x, y, depth, rng, 'swift')`, or `null` for none).
Elites double experience and carry a tinted ring plus tinted hit/death sparks.

| Affix | Tint | Health | Damage | Poise | Speed | Wind-up | Recovery | Other |
|---|---|---|---|---|---|---|---|---|
| Volatile | `#ff8a3c` | ×1.15 | ×1.12 | ×1 | ×1 | ×1 | ×1 | explodes on death for 70% of its damage in a 34 px fire burst |
| Swift | `#6fe8c0` | ×0.95 | ×1 | ×0.9 | ×1.32 | ×0.8 | ×0.85 | projectiles +15% speed |
| Armored | `#8fd8ff` | ×1.5 | ×1.05 | ×1.6 | ×0.9 | ×1.05 | ×1 | 22% flat damage reduction, 40% less knockback |

Affixes multiply with depth scaling and with enrage. Armored is the wall,
Swift is the pressure, Volatile is the area denial.

---

## Match-ups

- **Close (Ember):** sentinel and brute want patience; imp and charger punish greed.
- **Mid (Tide):** the spear's line hits reward holding a charge lane; keep the charger in front.
- **Long (Gale):** wisp trades shots; charger closes the 140 px gap; never kite in a straight line.

---

## Follow-ups

- `art.js` silhouettes for sentinel and charger (currently the deliberate
  `RIFT_LOOK` fallback). Owned by the art workstream.
- Add sentinel/charger to the wave pool in `rooms.js` once the roster lands.
- Elite chambers (`PR-042`) can use the explicit affix argument for hand-placed
  encounters.
