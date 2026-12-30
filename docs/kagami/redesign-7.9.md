# KAGAMI 7.9 — Reliable (7.8 judge fixes)

*Response to the 7.8 judges: animation/art 5.0/10, combat 6.8/10, UX 6.6/10.*

## Combat
- **HOLD CLEAVE / HEAVY split**:
  - HEAVY wind-up lengthened to 0.38s (active 0.18–0.28s) and CLEAVE_HOLD
    raised to 0.15s, so normal taps (≤ ~0.14s) stay HEAVY 68 instead of
    becoming CLEAVE at 67ms.
  - Repeated cleave while holding K now has a 0.25s repeat gap after cleave
    ends (cleave .40 + hitstop + .25 recovery), bringing sustained hold-K
    DPS below light-chain DPS instead of 1.6–1.9× dominance; first hold-cleave
    remains the fast committed burst.
- **Boss facing tracks its tell**: while a boss tracking telegraph
  (`trackSrc`, `!locked`) is active, boss facing follows `tel.ax`; when the
  tell locks, facing freezes with it (Widow swing, Crane return stroke,
  Thief twin2).
- **Centralized ghost-hit cancellation**: added `cancelEnemyTelegraphs` to
  the stagger-immune branch, Kasa shield break, and Glass Bell stagger
  (both normal and immune); `updateTelegraphs` also skips firing when a
  boss owner is stunned/dead.
- **Dash-attack aim matches chain rule**: held movement direction wins on
  dash exit (escape dash no longer yanks back toward an enemy); neutral uses
  360° nearest.
- **Sakura Guard** duration 4.1 / 4.2 / 4.3s vs 9 / 7.92 / 6.84s cooldown
  (max-rank uptime 62.9%, down from 85%); hits stay 2/3/4.
- **Chain contact beat**: light-chain links unlock at `max(active[0]+0.02, activeEnd-0.03)` so the contact drawing/FX renders for at least one 60 Hz tick before the next link (previously light1 contact was skipped when mashing).
- **QA**: new p79 contracts for heavy tap vs hold threshold, hold-cleave
  cadence ≥0.6s, tracking boss facing lock, Glass Bell immune ghost-cancel,
  dash movement aim, plus real OS reduced-motion runtime test, tutorial Q
  cast, draft/BUILD text fit, fallback keyboard activation.

## Animation / art
- **Restored full cutouts**: reverted the over-aggressive white-arc cleanup
  that had erased katana/hand/forearm pixels from `hero-slash.png`,
  `hero-rise.png`, `hero-sweep.png`. Art unchanged from 7.7's full-silhouette
  cutouts; engine crescent stack is a known remaining P1 pending new source
  art. `ART_VERSION` 79.
- **Removed recovery teleports**: no sandwiched `followCleave` in `atk3U`,
  `atk3D`, `cleaveD`; upward strips recover on `rise` poses, downward on
  `followSlam` (direction-consistent follow-through, no base snap).
- **Flip** no longer embeds the sparkle cast pose mid-roll.
- **Fallback notice** moved top-right and hides the small-window hint;
  `#art-retry`/`#boot-retry` keyboard activation fixed by letting native
  buttons handle Enter/Space in core input; readback canvases use
  `willReadFrequently` to cut boot warnings.

## UX / accessibility
- **Tutorial prompt 3** now advances on Q cast (instant `basicCast` has no
  `state='cast'`, so the tutorial peeks the `cast` input).
- **OS reduced-motion is a runtime overlay**: stored user prefs are kept
  raw and never overwritten by the media query; turning OS reduce on/off
  locks/unlocks rows and reverts to the stored prefs; settings shows
  `SYSTEM REDUCED MOTION · SHAKE LOCKED OFF` and SR says rows are locked;
  toggling locked rows denies instead of no-oping silently. Ending keeper
  idle, hub dust/keeper, telegraph urgency blink and AoE pulse freeze under
  reduced motion.
- **Truthful BUILD / draft numbers**:
  - per-skill `buildArtEffect`: Sakura Guard shows hits+duration (no fake
    DMG%), Foxfire shows pool damage, every active shows its real dmg/radius
    or utility scaling; ASCII `-` replaces the missing `−` glyph.
  - BUILD header shows HP + weapon; ARTS rows show effective cooldown +
    per-skill rank effect; all owned passives wrap up to 2 lines in two
    columns (shortened truthful descriptions, 9-passive layout fits within
    the extended panel); no silent mid-sentence truncation.
  - Draft effect lines wrap inside the 136px card (max 2 lines); no `+0%`
    lines; QA scans every skill/rank for width ≤136, ≤2 lines and supported
    glyphs.
- **Fallback notice** keyboard reachable; `#boot-retry` same fix.
- **Small-window/coarse hints**: non-coarse title hint hidden to stop logo
  overlap; coarse notice top-right; hidden when fallback notice is shown;
  coarse portrait now says `KEYBOARD REQUIRED` immediately instead of
  instructing a rotate to an unplayable mode.
- **SR copy**: no `?..` double punctuation, controls included in pause SR,
  ending prompt no longer claims immediate Enter, gate dwell says 0.8s.

## Verification
- QA **134/134**, 0 errors; `?noart` clean; live smoke after deploy.
- Screenshots: `qa-shots/kagami-7.9-features.png`,
  `qa-shots/kagami-7.9-attack-sheet.png`; footer `v7.9 · RELIABLE`,
  `ART_VERSION='79'`.

## Still open
- External art/rig for true directional hero/enemy/boss animation, unbaking
  hero FX without losing weapon/hand pixels, unified AI/Pen style; Hades
  structural depth (branching rooms/shop/events, boon owners/rarity/duos,
  weapon movesets/aspects, codex/run history, remap/gamepad/volume, adaptive
  score).
