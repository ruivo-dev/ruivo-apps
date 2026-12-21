# Gloamvault changelog

## 0.21.1 - 2026-12-20

- Fixed the black screen after rotating a phone from portrait to landscape:
  Phaser's follow-lerp camera state went NaN and rendered nothing. The camera
  is now positioned manually each frame with a NaN guard, and the portrait
  arena floor covers the full scroll range.
## 0.21.0 - 2026-12-20

- A visible failure screen instead of a silent black one: uncaught errors and
  rejected promises now show the message with Reload and "Reset save &
  reload" recovery, and the screen fade can never get stuck.
- Moths flutter around the braziers, so rooms keep a thread of life.
## 0.20.0 - 2026-12-20

- Portrait phones now play full-screen: the vault fills the display, the
  camera follows the hero horizontally, the arena floor extends past the
  walls, and edge chevrons point at off-screen enemies.
- Removed the "rotate your phone" nag - portrait is a first-class mode.
## 0.19.0 - 2026-12-20

- Enemies no longer stack on one another: bodies push each other apart, and
  bosses push but are never pushed.
- Enemy attacks now glint and chime just before they land, so telegraphs are
  readable even in a crowd.
- Persistent low-life vignette below 25% HP.
- The HP bar has a lagging trail behind the fill, so each hit reads as a
  slice instead of a jump.
## 0.18.0 - 2026-12-20

- Accessibility settings persisted in save: screen-shake intensity (full /
  reduced / off), flash reduction and high-contrast enemy outlines, with UI
  controls and every effect respecting them.
- Floor themes now genuinely recolour the arena: floor tint, wall accents and
  ambient glow, not just the rune.
- Art pass: rim-light fix, class gear (Warden kite shield and crest, Strider
  hood and quiver, Emberwright wide-brim hat) and baked high-contrast enemy
  frames.
- Attack feedback: stronger crit flash and hit-stop, projectile trails, death
  dissolves, a door-transition sweep and a boss intro beat.
## 0.17.0 - 2026-12-20

- Installable PWA: manifest, icons, offline service worker, safe-area
  insets, multi-touch controls and zoom/scroll prevention for phones.
- Daily Vault: a date-derived deterministic seed, per-day completion and
  best result, and shareable run summaries with a clipboard fallback.
- Achievements and a stats screen: data-driven unlocks with toasts, lifetime
  and per-class totals, and a confirmed progress reset. Old saves migrate.
## 0.16.0 - 2026-12-19

- Self-hosted OFL font set: Instrument Serif for display, Instrument Sans
  for body, JetBrains Mono for labels and numbers, Silkscreen for pixel
  accents - no external font requests.
- Upgrade cards now read as loot: rarity frames and gradients, medallion
  icons with rotating glow, corner ornaments, stack badges, hover tilt and a
  selection burst.
- Class select and the vault shop share the same reward language, plus HUD
  polish (rarity-coloured relic flashes, cleaner cooldown rings).
## 0.15.0 - 2026-12-19

- Monster silhouettes reworked to be limb-driven and distinct: spider-legged
  crawlers, hunched armored brutes, tendrilled wisps, lanky chargers and more.
- 23 new theme prop and floor textures with five distinct per-theme room
  sets, so each vault looks like its own place.
- Hero idle detail (blink, cloak sway, weapon glint) and a boss detail pass.
## 0.14.0 - 2026-12-19

- Killstreak combo: a 2.6s window, multiplier capped at x3, extra gloam
  shards, and an in-canvas meter with tier colours, pips and pulsing glow.
  Taking a hit resets it.
- Near-miss "graze" rewards when you slip a projectile.
- Impact escalation: boss intro name card, phase-transition bursts,
  boss-kill slow motion and a room-clear flourish.
## 0.13.0 - 2026-12-19

- Audio engine: master compressor and a generated convolution reverb for a
  roomier mix.
- Layered adaptive music - drone, arpeggio and boss pulse that shift with the
  mood instead of restarting, so boss transitions are smooth.
- Class-specific ability sounds: Warden slam, Strider volley, Emberwright
  nova.
- Low-HP heartbeat layer plus coin and heartbeat cues and pitch jitter on
  hits so repeats do not sound mechanical.
## 0.12.0 - 2026-12-19

- Curated relic offers: tag affinity weighted by the build you already have,
  with dry-streak pity and capped stacking.
- New build-defining (enabling) relics alongside the plain stat ones.
- Between-room risk forks: elite-vs-safe doors, cursed chests and two-item
  shops where you can never buy everything.
- Enemy pressure retuned against the slower player attack rates; the
  difficulty sawtooth is documented in `docs/gloamvault/balance.md`.
- Meta payout floor so even a short run banks something.
## 0.11.0 - 2026-12-19

- Class balance: slower, chunkier basic attacks (Warden 1.4/s, Strider 2.2/s,
  Emberwright 1.0/s) so combat reads as deliberate strikes instead of spam.
- Melee classes no longer commit an attack against a target outside their
  actual cleave.
## 0.10.2 - 2026-12-19

- Hero overhaul: better proportions (smaller head, taller cloak, real legs),
  class accessories (steel pauldrons, trailing scarf, ember motes), a belt
  buckle, and half-size baking so heroes sit at the right scale next to the
  enemies and the room.
## 0.10.1 - 2026-12-19

- Every regular enemy now has a two-frame idle/move animation (breathing
  squash, bob and alternating legs) played through Phaser animations.
## 0.10.0 - 2026-12-19

- 10 new relics with real build identities and two new synergy sets
  (Hunter, Storm).
- Rift Spitter kite band tightened: melee classes can now finish a room
  against a lone spitter.
- Floor modifiers that change how each floor plays.
- Difficulty curve retuned across floors 1-5; the numbers and reasoning live
  in `docs/gloamvault/balance.md`.
## 0.9.1 - 2026-12-19

- Projectile trails behind player shots and enemy hit-punch reactions.
- A red damage vignette flashes at the screen edge when you take a hit.
## 0.9.0 - 2026-12-19

- Boss forge: Vault Sentinel, Emberbound Colossus and Hollow Choir rebuilt as
  bespoke 48-grid pixel creatures with crown spikes, ember cores, halos and
  glowing eyes.
- Snappier walk/attack animation cadence.
- Smoother movement: acceleration and deceleration instead of instant
  velocity, and an eased dash.
- UI transitions: a fade veil between screens and runs, staggered card
  entrances and button press states.
## 0.8.0 - 2026-12-19

- Arena dressing (`src/decor.js`): corner braziers with flickering flames and
  warm light pools, broken pillars, tattered banners, hanging chains, rubble,
  bones, floor cracks, grime and treasure-room coin hoards - seeded per room
  and floor, all procedural.
- Monster forge: all nine regular enemies are now real pixel creatures built
  on the same 5-tone ramp pipeline as the heroes (spiky crawlers, one-eyed
  spitters, fused bombers, horned brutes, shades, chargers, wisps, splitters
  and splitlings).
- Double rune ring at the arena heart and a soft light pool over the room.
## 0.7.0 - 2026-12-19

- Living arena atmosphere (`src/atmosphere.js`): parallax glyphs behind the
  walls, fog sheets, torch light shafts, wandering motes and floor shimmer -
  fully procedural and capped for performance.
- Impact anticipation: visible attack wind-ups, two-frame warm crit flashes
  on the struck sprite and a brief slow-motion beat on boss kills.
- Respects `prefers-reduced-motion` by toning down shake, flashes and
  parallax.
## 0.6.1 - 2026-12-19

- UI anti-slop audit across all nine screens: fixed the dead class-select
  Back button, raised low-contrast text to AA, added keyboard focus rings,
  `prefers-reduced-motion` support, safe-area insets, touch press states and
  ARIA roles for bars/minimap.
- Fixed how-to-play and game-over clipping on short landscape screens, toast
  overlap with primary buttons, upgrade screen alignment and the ability
  key hint.
## 0.6.0 - 2026-12-19

- Hero sprite forge (`src/sprite-forge.js`): characters are composed from
  part maps over 5-tone material ramps, with a single selective outline and
  rim light, then baked into textures at boot.
- Animated heroes: idle, walk and attack clips per class, played from the
  player's movement and combat state.
- Pixel-perfect rendering (Phaser `pixelArt` mode).
## 0.5.0 - 2026-12-19

- New enemy archetypes: Charger (telegraphed line dash, stunned after hitting
  a wall), Wisp (blinks near you, fires slow homing motes) and Splitter
  (splits into two Splitlings on death).
- Four elite affixes with visible tells - shielded, enraged, volatile and
  regenerating - and richer elite rewards.
- Three bosses cycling by floor: Vault Sentinel, Emberbound Colossus and
  Hollow Choir, each with HP-triggered phases, summons, charges and an intro
  beat.
## 0.4.0 - 2026-12-19

- Procedural animation layer (`src/anim.js`): hero idle breathing, stride
  bounce with footstep dust, attack wind-up/strike/recover, dash stretch and
  hurt wobble.
- Enemy animation: locomotion squash and lean, ranged and slam wind-ups,
  bomber fuse panic, boss breathing with a pulsing aura.
- Impact pass: hitstop on crits, boss hits and elite/boss kills, impact
  flashes, expanding death rings and ambient rising embers in every arena.
- Smoke test: anti-flake rescue when a kiting enemy cannot be reached by the
  stationary bot; kiting stall recorded in `docs/gloamvault/balance.md`.
## 0.3.0 - 2026-12-19

- Room variety: fountain, shop, secret and hazard rooms, per-seed interior
  obstacles, spike and ember hazards, safe start and boss at the deepest room.
- Cursed relics with real tradeoffs, synergy tags and set bonuses, gated
  offers by floor and relic count.
- Zero-dependency headless-Chrome smoke test (`apps/gloamvault/test`) that
  plays a full run for all three classes and fails on any page/console error.
- Balance findings recorded in `docs/gloamvault/balance.md`.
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
