# Gloamvault changelog

## 0.2.0 - 2026-12-19

- Meta progression shop on the main menu: spend banked gloam on 9 permanent
  upgrades (6 account-wide + one perk per class) with rank caps and rising
  costs.
- Save sanitization: corrupt, partial or old saves fall back to safe defaults
  instead of breaking boot.
- Permanent bonuses are applied when a run starts (starting HP begins full).

## 0.1.0 - 2026-12-19

First playable slice.

- Phaser 4.3 foundation, vendored and served statically from GitHub Pages.
- Three classes: Warden (melee), Strider (ranged), Emberwright (homing + burn).
- Procedural room-based floors: random-walk layout, BFS depth, boss at the
  deepest room, treasure and elite rooms, minimap.
- Enemies: Gloam Crawler, Rift Spitter, Cinder Bomber, Vault Brute; the Vault
  Sentinel boss with phases and summons.
- Auto-attack combat, dash with i-frames, class abilities, crits, knockback,
  burn, splash, lifesteal, thorns, revives.
- 21 stackable relics with rarity-weighted offers after every room.
- Floor descent loop with scaling difficulty and five vault themes.
- Banked meta currency (gloam), best-floor record and run stats in
  `localStorage`.
- Full HUD, class select, pause, upgrade, descend and run-summary screens.
- Touch joystick + buttons, responsive HUD for phones.
- Procedural art and WebAudio synth soundtrack/SFX - zero external assets
  beyond Phaser.
