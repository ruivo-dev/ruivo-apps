# KAGAMI 6.9.1 — Rite follow-up (judge P0/P1 patches)

*Fast patch after the 6.9 judge round (visual 6.5, UX 5.0; combat still
pending). Closes the tutorial lethality, hub/label occlusion, title plate
overflow, gate surprise-commit, `?noart` ghosting and dark-yokai contrast.*

## Fixes
- **Tutorial is now a safe lesson**: on stage 0 the 12 s onboarding strip
  also gates wave spawning and enemy/boss/projectile/zone/ring updates.
  Completion is only recorded while alive; an idle newcomer takes 0 damage
  through the whole tutorial, then wave 1 enters. QA asserts 0 enemies /
  full HP until tutorial completion, then spawn.
- **Hub staging finished**: anchors moved well clear of prop bases
  (gate 236, arsenal 254, mirror/Kiku 298 logical y with talk radii 50–56);
  near labels (`SPEND MOON`, weapon name) moved to the top label stack;
  Kiku's hub message panel now shows her pixel portrait.
- **Gate commitment**: dwell raised 0.2→0.8 s with a visible fill ring, so
  crossing a gate ring no longer silent-commits a reward; ENTER still works
  immediately. QA walk/gate tests updated to stand in the ring.
- **Title layout**: menu plate auto-sizes to the longest label + selected
  sub-hint (CONTINUE · ACT I · THE BELL WIDOW now fits), rows compact to
  28 px for 4 items, footer hint gets a scrim, logo seal moved clear of the
  display wordmark.
- **`?noart` ghosts fixed**: `paintBg` draws generated 736×414 plates at
  (-48,-27) and procedural 640×360 fallbacks at (0,0); play/hub/cold-open
  clear the frame first; title menu plate always draws.
- **Readability**: enemy damage numbers spawn above health bars; sumi/kasa
  rim light brightened for dark floors.

## Verification — QA 103/103, 0 errors; `?noart` clean

Artifacts refreshed: `kagami4-title-active.png`, `kagami4-hub-near.png`,
`kagami4-tutorial.png`, `kagami4-confirm.png`, `kagami-6.9.1-features.png`.
Remaining 10/10 gaps unchanged from redesign-6.9.md §5 (branching rooms,
new enemy archetypes, boon owners/rarity/duos, audio production, touch/gamepad).
