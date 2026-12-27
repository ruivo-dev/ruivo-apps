# KAGAMI 7.0 — Guard

*Combat-credibility pass from the 6.9 combat judge (5.5 overall, P0 none).'
Makes ground hazards dodge-only, adds real boss poise breaks and much longer
duels, fixes stance/death/ending/attrition bugs, and keeps the 6.9.1 UX fixes.*

## Combat
- **Ground AOEs are dodge-only**: oni slam (normal + elite follow-up), Bell
  Widow BELL TOSS / GRAVE TOSS / BELL ECHO, Ink Crane INK STORM and Mirror
  Thief BLADE RAIN / MIRROR HAIL now pass `parryable:false`; parry attempts
  take damage. Their telegraphs use the new `aoe` style (orange rim + inner
  X caution mark) so parryable arcs/lines/projectiles read differently.
- **Boss poise / BREAK**: bosses accumulate poise from non-dot hits
  (+4 light, +8 heavy, +12 crit; threshold 130). Breaking resets poise and
  opens a 1.25 s stun/busy window with a BREAK callout, ring and hitstop;
  poise resets on phase transition.
- **Boss durability**: HP raised to 3000 / 4000 / 5000 (from 1400/1800/2300)
  so phase 2 has real uptime instead of 3–9 s; damage scaling and all QA
  contracts use maxHp-relative hits.
- **Stance ring honesty**: Mirror Thief MIRRORED telegraph radius is now
  `46 + player.r`, matching the damage trigger exactly (no off-ring counter).
- **Attrition recovery**: SPIRIT gate now heals +1 petal, upgrades a
  deterministic owned skill (highest rank below 3, stable id tie-break) and
  previews the exact skill name (`SKILL UP · <NAME> · +1 PETAL`).
- **Dead picks fixed**: Fox Vigor gives +1 max petal per rank (Lv2 no longer
  wasted); Moon Siphon now also extends Moonrise by +0.5 s per rank
  (5.5 → 7.0 s at rank 3) in addition to +15% clear Moon.
- **Boss dash clamping** uses the stage floor shape (ellipse/rects) instead
  of the bounding rectangle, keeping dash stops on painted floor.

## Bugs
- **Death card DEPTH** stores `lastDepth = stageIndex+1` before the run
  resets, so dying in act 2/3 shows 3/6 or 5/6 (not 1/6).
- **Ending reload payout** persists `progress.lastMoon`; reloading the
  ending restores the actual Moon Siphon-scaled payout, not hardcoded 80.
- Carries all 6.9.1 fixes: safe tutorial gating, hub anchor/label clearance,
  Kiku hub portrait, 0.8 s gate dwell ring, auto-sized title plate, noart
  background cover, damage numbers above HP bars, brighter dark-yokai rims.

## Verification — QA 107/107, 0 console errors
New contracts: ground slam cannot be parried; Moonrise 7.0 s at Moon Siphon
rank 3; boss HP 3000 + heavy-hit BREAK stun; death depth 3/6 then Enter to
hub; Fox Vigor +1 per rank; ending payout delta dynamic under banked Moon.
Docs/changelog/backlog KG-078; `?noart` clean; footer `v7.0 · GUARD`.

## Remaining for 7.1+ / 10
Branching room graph with shop/event/trial/rest nodes and recovery choices;
2–3 new yokai archetypes + region-specific waves; boon owners/rarity/duos
and weapon-specific movesets/aspects; expanded Mirror/Heat/codex; adaptive
44.1 kHz stereo audio; gamepad/remap/touch and stronger hub life.
