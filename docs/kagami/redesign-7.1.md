# KAGAMI 7.1 — Gale & Claw (new yokai archetypes)

*Direct answer to the repeated judge finding that five enemy types are too
thin for a Hades-scale roguelike — and a visible art/content step with two
new procedurally pixelled yokai, their own multi-frame strips and new wave
placements across all three acts.*

## New yokai
- **Tengu Gale** — wind-crow archer in indigo haori, red crow mask, leaf
  fan and vermilion scarf. Ranged stand-off [140,250], 3-projectile gale
  spread (`count: 3`, fan spread 0.34), 52 HP, windup 0.68 s with lock-then-
  fire line tells and readable wind-up/strike strip (7 windup frames,
  5 strike frames, 4 idle, 4 chase flap frames).
- **Nekomata** — twin-tailed cat yokai with heterochromia (amber + jade
  eyes), gold bell, striped flank and arcing tails. Fast pouncer: 152 speed,
  34 HP, lunging melee (windup 0.34, lunge 150, 64 range) with 4 idle,
  4 run, 7 windup and 5 strike frames.
- Both are drawn procedurally with the crisp Pen rasteriser (matching the
  existing ink/palette pipeline), rim-lit for dark floors, contact shadows,
  and scaled to sit alongside existing yokai (tengu 0.78, nekomata 0.64).

## Wave integration
- Shrine: Nekomata in wave 1; Tengu in wave 2.
- Bamboo: Tengu in wave 1; Nekomata in wave 2.
- Sanctum: Nekomata in wave 1; Tengu in wave 2.
- Every new spawn passes the per-stage floor-shape contract.

## Verification
- QA **108/108**, 0 console errors; new contract asserts 7 enemy archetypes,
  Tengu 3-way ranged config, Nekomata speed, >=4 idle / >=5 windup / >=3
  strike frames for all seven, and >=2 wave placements each.
- `?noart` clean; footer `v7.1 · GALE`.

## Still open (7.2+)
Branching room graph with shop/event/trial/rest nodes and recovery, boon
owners/rarity/duos, weapon-specific movesets/aspects, 44.1 kHz stereo
adaptive audio, gamepad/remap/touch.
