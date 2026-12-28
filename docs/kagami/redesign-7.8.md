# KAGAMI 7.8 — True Aim (7.7 judge P0/P1 fixes)

*Response to the 7.7 judges: animation/art 5.5/10, combat 6.1/10, UX 6.5/10.
Fixes the blocking chain-aim lock, heavy input semantics, ghost hits, boss
melee lock, weapon/guard outliers, remaining animation exits/arcs and the
accessibility/build-inspector gaps.*

## Combat (P0 + P1)
- **P0 chain targeting fixed**: buffered light heavy chains re-aim from
  current movement input, else the nearest foe in any direction (240px),
  instead of a stale ±66° cone. Dash-attack exit also uses full-circle
  nearest target (fixes dx 30–90 pass-through dead zone). Verified: light-only
  bots clear stages 1/3/5 with katana/fan/odachi and kill all three bosses
  (Ink Crane P2 included).
- **Heavy/cleave input semantics**:
  - heavy pressed during heavy recovery is buffered (not consumed unless it
    starts a heavy chain from light1/light2);
  - holding K starts heavy then upgrades each swing to cleave and repeats
    cleave while held (HOLD CLEAVE now matches the label);
  - late hold cannot upgrade after active frames (`a.t < HEAVY.active[0]`),
    removing the 68+94 double-hit.
- **Ghost hits cancelled**: enemy wind-up telegraphs carry `src`; kill,
  poise-break and stagger remove source-owned telegraphs and `onFire` skips
  dead/staggered sources. Zero damage after killing/staggering Sumi/Oni.
- **Facing locks**: enemy windup facing locked to committed direction; boss
  facing locks while busy/dashing.
- **Bell Widow melee variety**: removed the `aim.d < 70 -> swing` override;
  full P1/P2 move cycle including Toll/Toss/Charge at melee range.
- **Sakura Guard**: duration 5 / 5.4 / 5.8s vs cooldown 9 / 7.92 / 6.84s
  (duration always below cooldown, no permanent refresh).
- **Weapons**: fan 0.94 dmg / 0.98 reach / 1.12 move; odachi 1.20 dmg /
  1.08 reach / 0.88 move / 0.78 lunge; narrower DPS spread with real move
  cost. Cleave knockback 380→200 + lunge 50→70, light3 kb 320→240 so
  single-target cleave stays in range. Attack timings updated for 60Hz holds
  (light1/2 active[0]=0.052, dash attack active[0]=0.034).

## Animation/art (code-only P1s; art gaps remain)
- **Baked white arcs removed** from `hero-slash.png`, `hero-rise.png`,
  `hero-sweep.png` (preprocessing cleanup; engine slash crescent is now the
  only attack FX). `ART_VERSION` 78 busts caches.
- **All vertical strips end on follow-through drawings**, no `base` snap;
  authored distinct `heavyD` slam strip; light2 horizontal uses lunge pose;
  heavy horizontal uses sweep pose (contact matches horizontal cone).
- **Every hold ≥ one 60Hz tick** (light1/2 pre-poses and dash pre-poses no
  longer drop; hold sums match frame data; QA min-hold contract).
- **Wind-up drawings** coil the idle silhouette; strike cutout only appears
  at contact (no idle→strike pop mid-windup on generated yokai/Widow).
- Cast/parry/flip strips have more distinct pose deltas.
- **Fallback notice**: permanent art-pack failure shows
  `ART PACK UNAVAILABLE · CLASSIC ART` with a RELOAD ART button instead of
  silently staying on the procedural pack.
- Still external-art gaps (not solvable in code): true 4/8-way hero attack
  and run drawings, >2 source drawings per enemy/boss, AI-vs-Pen style split
  for tengu/nekomata/hub/ending. See `art-pipeline-research.md`.

## UX/accessibility (P1 + P2)
- **Focus ring genuinely visible**: inset `outline-offset:-5px` + inner
  shadow on `#view:focus-visible` (was clipped outside the full-viewport
  canvas).
- **State-aware SR live region**: selected title/settings/pause/mirror/confirm
  rows, actual values, build summary (events/cooldowns/passives/weapon/HP),
  draft names + descriptions + rank deltas, tutorial steps, gate choices,
  boss name/phase/HP bucket, ending stats/copy, dead controls, hub overlays
  take priority over hub; normal play announces stage only (no HP/enemy
  spam). `#sr-status` is `aria-atomic`.
- **Truthful BUILD model** (`buildModel`) shared by canvas + SR: effective
  art cooldown (`base*(1-0.12*(rank-1))`), rank scalings note, passive
  descriptions (all owned, 2-column up to 9 without dropping or overflow),
  weapon + owned Mirror upgrades, dynamic `ARTS n/3 · PASSIVES n` footer;
  no `1-3 ARTS` copy when 0 arts in pause/map.
- **Draft cards** show next-rank effect deltas (`LV n: +DMG% · CD` etc.).
- **Reduced motion**: OS reduce composes over stored settings and media
  changes are honoured; Screen Shake OFF also disables impact zoom kick;
  reduced mode removes title/ending/ambient motion, low-health pulse and
  full-screen flash; hit-flash intensity lowered.
- **Onboarding player-paced**: three tutorial prompts advance on the action
  (move / attack / cast-dash-parry-flip), Enter skip/next, or 6s timeout;
  prompt 3 no longer teaches gold/red symbols before telegraphs exist.
- **Coarse landscape**: honest `KEYBOARD REQUIRED · TOUCH CONTROLS NOT
  AVAILABLE` banner instead of impossible resize hint; desktop portrait
  hint unchanged; title small hint moved to top so it no longer covers the
  title control footer.

## Verification
- QA **127/127**, 0 errors; `?noart` clean; light-only bots clear all arenas
  and bosses; attack/features sheets `qa-shots/kagami-7.8-*.png`.
  Footer `v7.8 · TRUE AIM`; `ART_VERSION='78'`.

## Still open (next passes)
- External art/rig production for real directional hero/enemy/boss frames
  and unified AI/Pen style; Hades structural depth (branching rooms/shop/
  events, boon owners/rarity/duos, weapon movesets/aspects, codex, run
  history, remap/gamepad/volume, adaptive score).
