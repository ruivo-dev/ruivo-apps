# KAGAMI 6.7 — Hall

*Judge-driven 6.7 pass on 6.6 (judge scores: combat 8.0, visuals 7.4,
navigation/UX 6.9). Adds the walkable Mirror Hall hub, three weapons, and
closes the remaining P1s from the 6.6 combat audit.*

## 1. Walkable Mirror Hall hub

- Title `NEW GAME` is now **ENTER HALL** → `scene='hub'`, a full-screen
  walkable Mirror Hall over the moonlit sanctum backdrop with:
  - **DESCENT** gate: starts the run (cold open on first save, otherwise
    straight into the first arena).
  - **MIRROR** pedestal: opens the Mirror of Night overlay in place.
  - **ARSENAL** weapon rack: cycles KATANA → TESSEN FAN → ODACHI, saves,
    shows the chosen blade's description in a hub message panel.
  - **KIKU** fox-mask station: cycles five rotating hub tips (Mirror spend,
    weapon advice, gate ring rule, parry→cast, Moon ranks).
- HUB movement: WASD/arrows at 190/150 px/s, nearest-station ring
  highlight + `ENTER` key prompt, bottom `Kiku/Arsenal` message panel,
  `ESC` returns to title. Top-left plate shows Moon, clears and current
  blade; centre header and bottom help plates auto-size to their text.
- `newGame()` preserves meta (including chosen weapon) and drops the keeper
  into the hub; `startRunFromHub()` handles cold-open-once; QA walks to the
  gate with real input.
- Title `MIRROR` sub now shows `MOON n · CLEARS c`.

## 2. Three weapons (Arsenal)

- Weapon id persists in `meta.weapon` (`katana` default, `fan`, `odachi`),
  normalized and exposed at the hub rack. `startAttack` wraps every player
  attack in a weapon-modified clone (frame data/animations/hold sheets
  untouched):
  - **KATANA** — baseline balanced blade.
  - **TESSEN FAN** — 0.80× damage, 0.94× reach, 0.85× knockback, +8% move
    speed (Sakura stacks); lighter/faster feel.
  - **ODACHI** — 1.35× damage, 1.12× reach, 1.20× knockback, 0.96× move
    speed; heavy reach.
- Movement and dash-exit momentum apply `weapon.move`; QA verifies heavy
  damage fan 27 vs odachi 46 on the same Oni and the hub cycle end-to-end.

## 3. Remaining 6.6 P1 fixes

- **Ending reload idempotency**: `endingPending` + `endingPaid` are separate
  persisted flags. Final clear pays once and sets both; `showEnding` keeps
  `endingPending` through the ending card; reloading during the ending
  resumes the ending with no double pay; only dismissing the ending
  (Enter) clears both and writes the final clean save (no Continue after).
  Legacy final-beat saves still migrate with one payout.
- **MIRRORED stance fairness**: the Mirror Thief counter only triggers in
  melee reach (≤46 + player radius); ranged casts/skills/dots hit through
  the stance and deal damage instead of being harmlessly swallowed.
- **Ring hit-band honesty**: enemy ring hit band reduced to drawn thickness
  (`width/2 + 4` logical px) instead of `+ p.r×0.6` (~4–7× thicker).
- **Stagger immunity covers all sources**: `staggerEnemy` (parry) and Glass
  Bell now respect/set `staggerImmune=1.8 s` (re-staggers during immunity
  only apply 35% duration), closing parry/bell chain-lock.
- **Elite claim persistence**: `eliteClaims` no longer resets on death /
  retryRun (only on new run/final clear), so dying after the Shrine elite
  cannot farm +4 Moon repeatedly.
- **Dot multipliers**: `dealHit` skips mark/stagger damage multipliers for
  dot ticks; Foxfire behaviour clean.
- **Gate `ENTER` accepted**: pressing confirm inside a gate ring commits;
  auto-dwell (0.2 s) still works.
- **TutorialDone persisted** in progress; tutorial prompt still waits for
  stage intro.
- **Boss mark** 1.1 s, dead `slowT` cleanup, style bloom via gainBloom,
  Cast HUD uses Cast Focus cd, SPIRIT fallback toast, Kiku procedural
  portrait from 6.6 retained.

## 4. Verification — QA 95/95, 0 console errors

New 6.7 contracts:
- New Game enters walkable hub with stations `gate,mirror,arsenal,kiku` and
  default katana; walking to gate starts cold_open.
- Hub integration: Arsenal cycles fan→odachi (messages), Mirror opens and
  closes, Kiku message opens/closes, gate starts run; fan vs odachi heavy
  damage 27 vs 46; hub weapon reset to katana for rest of suite.
- Reload during ending resumes ending with no double Moon/clears; ending
  dismissal hides Continue; Mirror purchase persists; hub gate starts next
  run with maxHp 9.
- All 92 6.6 contracts updated (MIRRORED ranged = 'hit', tutorialDone
  persisted) and passing.

Artifacts: `kagami-6.6-features.png`, `kagami-6.6-resonance-reel.webm`,
`kagami-6.7-features.png`, fresh QA `kagami4-*.png` (including
`kagami4-hub.png`).

## 5. Still open (honest ceiling)

True 9+ across every Hades axis still needs a much larger content expansion:
14-room branching route with shop/trial/events, 3+ enemy archetypes with
new AI, 25–36 patron boons with rarity/duos, more bespoke boss/enemy
animation drawings, per-region pixel-art tilesets/foreground layers, and a
44.1 kHz stereo adaptive OST with stems + voiced barks + gamepad/remap.
6.7 closes the hub + weapon + bug gaps and keeps the build QA-clean.
