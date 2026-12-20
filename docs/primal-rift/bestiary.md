# PRIMAL RIFT — Bestiary

The enemy roster lives in `apps/primal-rift/js/enemies.js` (`ET` for stats and
move lists, `Enemy` for the shared AI, `AFFIXES` for elites). This page is the
field guide: what each foe wants, how it tells you, and how it thinks.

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

   swift elite only:  wind ──40% on an arc──► ┌───────┐ ──► wind (55% length)
                                              │ feint │
                                              └───────┘
```

- **Attack token.** Only one foe at a time may be in `wind` / `strike` /
  `recover` (`world.takeToken` / `releaseToken`). Mobs queue instead of
  syncing into an unfair burst. Ranged foes, projectile moves and tokenless
  support moves hand the token back when their action leaves, so the pack
  keeps pressing.
- **Tokenless support.** `tether`, `heal` and `buff` never take the token:
  they are not damage threats and must not starve the melee queue.
- **Facing is committed.** During an attack the foe stops turning once the
  wind-up is past 60% (70% for slams). Dashing behind a wind-up dodges the
  arc, beats the sentinel's shield, and reads as skill.
- **Move choice.** On cooldown-ready, the foe filters its move list by the
  current distance band and each move's own cooldown, then picks a weighted
  random move with the seeded RNG. No move is re-rolled mid-wind.
- **Follow-up combo.** On entering `recover`, one roll decides whether the foe
  chains another, shorter wind-up. Never rolled per frame. Only arc moves
  combo.
- **Retreat beat.** The same decision point can instead choose to disengage:
  a short back-off that resets spacing (ranged foes do it most).
- **Flank offsets.** Each foe rolls a personal approach curve at spawn, so a
  pack surrounds the player instead of merging into one stack.
- **Enrage.** Below 30% HP: speed ×1.15, wind-up ×0.82, recovery ×0.9, and a
  red ring for the rest of its life. Triggers once.
- **Determinism.** Every gameplay roll (cooldowns, move choice, combo,
  retreat, blink, elite roll, charge, status death angle) uses the seeded
  `rng` handed to the constructor. Jitter used only for drawing comes from a
  deterministic visual noise that never consumes the gameplay stream.

### Move shapes

| Kind | What it does | Telegraph |
|---|---|---|
| `arc` | Melee cone: reach + arc, steps in with `lunge` | Ring + aim tick, committed after 60% |
| `slam` | Ground burst at a point in front | Growing earth ring |
| `shot` | One or more projectiles, optionally led | Aim line during wind-up |
| `nova` | Point-blank burst around the caster | Growing ring |
| `blast` | Self-detonation (bomber) | Growing fire ring |
| `lob` | Plants a delayed ground blast | Landing marker that fills |
| `tether` | Leashes the player (weaver) | Beam line during wind-up |
| `heal` / `buff` | Support pulse on nearby foes | Green aura ring |
| `echo` | Repeats the player's last attack shape | Shout + mirrored swing |
| `charge` | Locked straight-line dash | Long floor line |

---

## Roles

| Role | Foes | Job |
|---|---|---|
| swarm | Imp | Occupy the token, chip, surround |
| anchor | Brute | Own space, force a poise commitment |
| artillery | Wisp | Ranged pressure, punish kiting |
| harasser | Shade | Reposition, never be cornered |
| duelist | Sentinel | Hold a line, reward flanking |
| skirmisher | Charger | Close distance, punish greed |
| saboteur | Bomber | Area denial, force movement |
| controller | Weaver | Leash and slow, break formation |
| support | Hexer | Heal and ward allies, priority kill |
| mimic | Mirror | Copy the player's last action |

---

## Foes

### Imp — swarm

Fast, cheap, comes in numbers. Its job is to occupy the token and chip you
while something bigger closes in. It has three answers at three distances:
claws up close, a pounce to close a gap, and a frantic flurry when you stay in
its face.

| Move | Shape | Reach | Wind | Hit | Recover | Dmg | Notes |
|---|---|---|---|---|---|---|---|
| Rake | arc 1.9 | 24 | 0.40 | 0.10 | 0.32 | ×1.0 | Default; can chain |
| Pounce | charge | 30 (min 34) | 0.50 | 0.24 | 0.60 | ×1.1 | 92 px at 300 px/s, 1.6 s cd |
| Flurry | arc 2.3 | 22 | 0.26 | 0.16 | 0.46 | ×0.7 | Fast, wide, punishing to ignore |

- **Tell:** claws up, a short ring flash, then a lunging swipe. The pounce draws
  no floor line of its own, but the ring flashes faster than the rake.
- **Trait:** short reach, quick recovery, often chains a second swipe.
- **Punish:** its recovery is brief but its poise is tiny; one heavy breaks it.

| hp | r | speed | dmg | poise | knock | xp |
|---|---|---|---|---|---|---|
| 30 | 6 | 64 | 10 | 24 | 90 | 1 |

---

### Brute — anchor

A slow slab with a huge poise pool. It owns space: you either commit to
breaking it or leave the area. Cleave for the close punish, slam to deny the
ground, rush to answer a kiting player.

| Move | Shape | Reach | Wind | Hit | Recover | Dmg | Notes |
|---|---|---|---|---|---|---|---|
| Cleave | arc 2.6 | 34 | 0.85 | 0.18 | 0.70 | ×1.0 | Default |
| Slam | slam | 46 | 1.05 | 0.20 | 0.95 | ×1.25 | 2.4 s cd, huge recovery |
| Rush | charge | 40 (min 60) | 0.80 | 0.34 | 0.90 | ×1.1 | 130 px at 230 px/s, 4 s cd |

- **Tell:** long, heavy wind-up; the slam ring gathers under it; the rush locks
  a straight line.
- **Trait:** wide arc, big knockback, brutal recovery.
- **Punish:** the long recovery after the slam. Earth damage breaks its poise.

| hp | r | speed | dmg | poise | knock | xp |
|---|---|---|---|---|---|---|
| 92 | 11 | 32 | 22 | 70 | 160 | 3 |

---

### Wisp — artillery

Ranged pressure that refuses to stand still. It keeps a range band, strafes,
and backs off if you close. Bolt for the poke, fan for the punish on a straight
line, pulse when you finally corner it.

| Move | Shape | Reach | Wind | Hit | Recover | Dmg | Notes |
|---|---|---|---|---|---|---|---|
| Bolt | shot | 135 (min 55) | 0.60 | 0.10 | 0.55 | ×1.0 | 150 px/s, leads 0.22 s |
| Fan | shot ×3 | 118 (min 45) | 0.78 | 0.10 | 0.70 | ×0.62 | 0.20 rad spread, 2.2 s cd |
| Pulse | nova r38 | 38 | 0.45 | 0.12 | 0.60 | ×0.9 | Point-blank repel, 2.5 s cd |

- **Tell:** orb charge at range; the fan spreads into three dim orbs; the pulse
  snaps a ring around the wisp.
- **Trait:** ranged, fast retreats, projectiles are led toward your velocity.
- **Punish:** it has almost no poise. Close the gap and it pops.

| hp | r | speed | dmg | poise | knock | xp |
|---|---|---|---|---|---|---|
| 22 | 5 | 40 | 9 | 12 | 40 | 2 |

---

### Shade — harasser

A teleporter that refuses to be cornered. It blinks to a flank, then lunges.
Up close it reaps; at mid range it throws shards.

| Move | Shape | Reach | Wind | Hit | Recover | Dmg | Notes |
|---|---|---|---|---|---|---|---|
| Lunge | arc 2.1 | 28 | 0.50 | 0.14 | 0.42 | ×1.0 | Default |
| Shards | shot ×3 | 110 (min 50) | 0.55 | 0.10 | 0.50 | ×0.55 | 170 px/s, 2 s cd |
| Reap | arc 2.8 | 34 | 0.70 | 0.16 | 0.60 | ×1.3 | Wide finisher, 2.6 s cd |

- **Tell:** a puff of purple at its old spot and a ring at the new one, then a
  quick lunge wind-up. The blink itself never damages.
- **Trait:** blinks on a 2.2–3.4 s timer when kept at arm's length; high combo
  chance; wide flank offset.
- **Punish:** after a blink it has a deliberate beat before it can attack.

| hp | r | speed | dmg | poise | knock | xp |
|---|---|---|---|---|---|---|
| 46 | 7 | 70 | 13 | 30 | 110 | 2 |

---

### Sentinel — duelist

A shielded wall. It walks you down slowly and makes you fight it from the
front unless you spend a dash to get around. Bash for the shove, thrust for the
long poke, slam to make standing near it a decision.

| Move | Shape | Reach | Wind | Hit | Recover | Dmg | Notes |
|---|---|---|---|---|---|---|---|
| Bash | arc 2.0 | 30 | 0.55 | 0.14 | 0.50 | ×0.8 | ×1.4 knockback |
| Slam | slam | 46 | 0.95 | 0.20 | 0.85 | ×1.2 | 2.2 s cd |
| Thrust | arc 0.7 | 58 | 0.70 | 0.16 | 0.70 | ×1.4 | Narrow, long, steps in 16 |

- **Tell:** shield edge glints on the facing side; the slam ring telegraphs a
  wide ground burst; the thrust pulls the shield in and points.
- **Trait:** front-arc shield reduces damage by 45% unless it is staggered,
  struck from behind, or hit by Earth. High poise, high health.
- **Punish:** dash through it during its slow wind-up and hit its back; Earth
  bypasses the shield entirely.

| hp | r | speed | dmg | poise | knock | xp |
|---|---|---|---|---|---|---|
| 130 | 12 | 30 | 18 | 95 | 140 | 3 |

---

### Charger — skirmisher

The anti-kite. It runs faster than most heroes walk and, when held at mid
range, hurls itself across the floor in a straight line. A fast feint jab keeps
you honest when you expect only the big charge.

| Move | Shape | Reach | Wind | Hit | Recover | Dmg | Notes |
|---|---|---|---|---|---|---|---|
| Gore | arc 1.6 | 28 | 0.40 | 0.12 | 0.42 | ×0.9 | Default |
| Charge | charge | 34 (min 50) | 0.55 | 0.42 | 0.80 | ×1.1 | 140 px at 330 px/s, 2.4 s cd |
| Feint | arc 1.9 | 34 | 0.28 | 0.10 | 0.30 | ×0.6 | Quick poke, 1.2 s cd |

- **Tell:** the charge draws a long orange line on the floor along its path.
  The line is the dodge instruction: sidestep it.
- **Trait:** gap-closer from up to 140 px, locked at the angle it wound up with.
  Heavy recovery after a charge.
- **Punish:** step out of the line, then hit it during the 0.8 s charge
  recovery. Soak and mud slow the charge.

| hp | r | speed | dmg | poise | knock | xp |
|---|---|---|---|---|---|---|
| 50 | 7 | 88 | 15 | 26 | 110 | 2 |

---

### Bomber — saboteur *(new)*

A walking fuse. It wants to get close, light itself, and make you leave the
ring; if you refuse to let it close it lobs a bomb at your feet instead. Killing
it is safe-ish, not safe: the corpse still detonates, just smaller.

| Move | Shape | Reach | Wind | Hit | Recover | Dmg | Notes |
|---|---|---|---|---|---|---|---|
| Fuse | blast r42 | 44 | 1.00 | 0.12 | 0.85 | ×1.35 | 2.4 s cd |
| Lob | lob r30 | 175 (min 70) | 0.70 | 0.10 | 0.55 | ×0.85 | 0.7 s fuse, 3 s cd |

- **Tell:** the fuse move gathers a bright fire ring that fills the blast
  radius; the lob shows a landing marker cross that fills for 0.7 s.
- **Death blast:** always explodes for 60% of its damage in a 24 px radius.
- **Counter:** the fuse ring is the whole hitbox. Walk out, or kill it from
  range and then step out of the smaller death ring. Killing it before a lobbed
  bomb lands defuses that bomb (the bomb is owned by the bomber).

| hp | r | speed | dmg | poise | knock | xp |
|---|---|---|---|---|---|---|
| 38 | 8 | 52 | 14 | 20 | 100 | 3 |

---

### Weaver — controller *(new)*

A skittering caster that ties you to it. The tether slows you and pulls you
back if you stretch the line; it is a movement tax, not a damage source. Break
the line or kill the weaver.

| Move | Shape | Reach | Wind | Hit | Recover | Dmg | Notes |
|---|---|---|---|---|---|---|---|
| Snare | tether | 160 (min 40) | 0.55 | 0.15 | 0.50 | ×0.35 | Tokenless, 4 s cd |
| Lash | arc 1.8 | 26 | 0.32 | 0.12 | 0.32 | ×0.8 | Close punish |

- **Tether rules:** holds 2.6 s, leash length 96 px, maximum stretch 176 px.
  It breaks on: a dash, stretching past 176 px, a poise break, or the weaver's
  death. While tethered the player's velocity is damped and, past 96 px, they
  are pulled back toward the weaver at up to 90 px/s.
- **Tell:** a beam line during the wind-up; once bound, an energy line with a
  crawling mote connects the two of you.
- **Counter:** dash immediately (the tether snaps), or walk away from the
  weaver until the line exceeds 176 px. Killing it is cleanest; it is fragile.
- **AI note:** keeps ~84 px, so it sits in snare range. The snare takes no
  attack token, so it cannot starve the melee queue.

| hp | r | speed | dmg | poise | knock | xp |
|---|---|---|---|---|---|---|
| 34 | 6 | 58 | 8 | 18 | 60 | 3 |

---

### Hexer — support *(new)*

The priority target. It hangs back, heals and wards its friends inside a green
aura, and only pokes with a bolt when nothing needs support. Every buff it hands
out is visible on the recipient.

| Move | Shape | Reach | Wind | Hit | Recover | Notes |
|---|---|---|---|---|---|---|
| Mend | heal | 130 | 0.75 | 0.15 | 0.60 | Heals 20% max HP, 5 s cd, tokenless |
| Ward | buff | 130 | 0.60 | 0.12 | 0.50 | +15% damage/speed for 4 s, 6 s cd, tokenless |
| Hex Bolt | shot | 150 (min 40) | 0.55 | 0.10 | 0.50 | ×0.9 dmg, 140 px/s |

- **Tell:** a constant double ring aura (bright green over dark olive). Mend and
  Ward flare that aura wider during the wind-up; warded allies gain their own
  green ring.
- **Counter:** kill it first. It is not tanky, it keeps 120 px of distance, and
  its support moves are tokenless, so ignoring it leaves the whole wave buffed.
- **AI note:** only picks Mend when an ally is below 95% HP and Ward when an
  ally is unbuffed.

| hp | r | speed | dmg | poise | knock | xp |
|---|---|---|---|---|---|---|
| 42 | 6 | 46 | 9 | 24 | 60 | 4 |

---

### Mirror — mimic *(new)*

A glass duelist that watches what you commit to and does it back a beat later.
If your last action was an attack it echoes the shape (cone, reach, or arrow);
if it was a dash it dashes along your dash line.

| Move | Shape | Reach | Wind | Hit | Recover | Dmg | Notes |
|---|---|---|---|---|---|---|---|
| Echo | echo | 70 | 0.50 | 0.18 | 0.50 | ×0.9 | Copies your last attack shape, 1.2 s cd |
| Shift | charge | 40 (min 40) | 0.45 | 0.20 | 0.50 | ×0.8 | 120 px at 300 px/s, copies dash angle, 1.8 s cd |
| Shard | shot ×2 | 120 (min 45) | 0.50 | 0.10 | 0.45 | ×0.5 | Fallback poke, 160 px/s |

- **Tell:** a pale ring and the word `ECHO`; the copied swing uses your own
  weapon's silhouette language. A copied dash locks the same floor line.
- **Counter:** it has to see you first and wind up second, so the copy is
  always one beat late. Bait an attack, sidestep the echo, punish the recovery.
  Hitting it during the echo wind-up does not cancel the copy.
- **AI note:** `echo` is weighted ×3 within 1.2 s of observing an attack, and
  `shift` ×3 within 1.2 s of a dash.

| hp | r | speed | dmg | poise | knock | xp |
|---|---|---|---|---|---|---|
| 46 | 7 | 64 | 11 | 26 | 80 | 4 |

---

## Elite affixes

Elites appear from depth 3: chance `min(0.35, 0.08 + 0.025·depth)`, rolled from
the seeded RNG. A spawn can also force one with the optional sixth constructor
argument (`new Enemy(type, x, y, depth, rng, 'swift')`, or `null` for none).
`rooms.js` forces the elite wave's affix by calling `applyAffix` after spawn;
a forced affix replaces a rolled one instead of stacking (the constructor keeps
a base-stat snapshot for this). Elites double experience and carry a tinted
ring plus tinted hit/death sparks.

| Affix | Tint | Health | Damage | Poise | Speed | Wind-up | Recovery | Other |
|---|---|---|---|---|---|---|---|---|
| Volatile | `#ff8a3c` | ×1.15 | ×1.12 | ×1 | ×1 | ×1 | ×1 | Explodes on death (34 px, 70% dmg). On enrage, plants a 0.5 s telegraphed 30 px fire blast. Leaves fire behind. |
| Swift | `#6fe8c0` | ×0.95 | ×1 | ×0.9 | ×1.32 | ×0.8 | ×0.85 | Projectiles +15% speed. 40% chance on an arc wind-up to **feint**: fake, sidestep, then a 55%-length re-aimed wind-up. |
| Armored | `#8fd8ff` | ×1.5 | ×1.05 | ×1.6 | ×0.9 | ×1.05 | ×1 | 22% flat damage reduction, 40% less knockback. **Pivots slowly**: facing only updates every 0.4 s, so circling it works. |

Affixes multiply with depth scaling and with enrage. Armored is the wall, Swift
is the pressure, Volatile is the area denial.

---

## Group tactics

- **Ranged keeps the band.** Wisps and Hexers hold their preferred distance and
  back off hard when the player is inside 55% of it. They retreat after firing.
- **Melee flanks.** Every foe rolls a personal flank curve at spawn. Non-elite
  melee widen their orbit when an elite is within 90 px, clearing the elite's
  lane instead of piling into it.
- **Elites lead.** The elite approaches directly; the pack fans around it. The
  token still only lets one foe attack, so leadership is positioning, not an
  extra attack.
- **Support anchors.** Hexers stay at 120 px and buff whoever is near; Weavers
  stay at 84 px and snare. Both are tokenless, so they add pressure without
  breaking the one-attacker rule.
- **Fairness rules.** One attacker at a time, wind-up before every hit,
  committed facing, and a recovery window after every strike. A mob should
  never clip two hits into the same dodge.

---

## Match-ups

- **Close (Ember):** sentinel and brute want patience; imp and charger punish
  greed. Break the armored elite's facing by circling, not by trading.
- **Mid (Tide):** the spear's line hits reward holding a charge lane; keep the
  charger in front. Kill the hexer before the wave.
- **Long (Gale):** wisp trades shots; charger closes the 140 px gap; never kite
  in a straight line. The mirror will copy your last arrow.

---

## Integration notes

- New types (`bomber`, `weaver`, `hexer`, `mirror`) are fully supported by
  `Enemy` and `ET` and can be spawned today with
  `world.spawnEnemy('weaver', x, y)` or `__game.spawn('mirror', x, y)`. The
  wave pool in `rooms.js` is owned by another workstream; until it lists them,
  they appear only through explicit spawns.
- `art.js` silhouettes for the new types currently fall back to `RIFT_LOOK` /
  the riftling body. The art workstream owns those silhouettes.
- Public API kept stable: `ET`, `AFFIXES`, `Enemy`, the 5/6-argument
  constructor, `update/hurt/die/draw`, and the fields other modules read
  (`x`, `y`, `r`, `hp`, `maxHp`, `dead`, `def`, `elite`, `affix`, `statuses`).
- New fields documented for other systems: `moves`, `moveCd`, `atk.m` /
  `atk.moveKind`, `tether`, `tetherTo`, `pendingBlast`, `buffT`, `seen`.
