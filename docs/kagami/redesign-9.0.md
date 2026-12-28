# KAGAMI 9.0 "BLOOD MOON" — full-stack overhaul

*Response to the 7.9 holistic judge (5.8/10: "short vertical slice", split AI/Pen
art, low mastery ceiling, cutout-only animation) and the user's brief: port
the game to Blood, rebuild animation/art/VFX, go big on particles and skills,
and run an AI game-dev judge loop toward 9+/10.*

## 1. What changed

### Blood core (the whole run simulation is now Blood → WASM)
- `apps/kagami/blood/` is a Blood 0.0.25 package compiled to
  `apps/kagami/kagami.wasm` (~zero host imports). See `docs/kagami/9.0-overhaul.md`
  for the ABI and snapshot layout.
- Blood owns every rule of a run: 60 Hz movement, attack frame data (3-hit
  light chain, heavy, hold-cleave + repeat, dash / dash attack, parry + riposte,
  basic cast, form swap, Moonrise), auto-aim cones, 7 yokai with the
  attacker-token system and zero-drift locked telegraphs, 3 two-phase bosses
  with distinct move tables and poise/BREAK + light-chain armor, all 32 boons
  (15 actives / 17 passives / 3 duos), 3 weapons, 3-wave arenas, gates
  (boon/rest/shop/moon/event/spirit), draft, shop, events, gilt, death/revive
  and ending.
- JS (`bridge.js`, `host.js`, `render.js`) is a thin host: WASM boot, input
  routing, snapshot parsing, title/hub/meta/save, rendering, audio, a11y.

### New animation + art system
- `apps/kagami/js/rig.js`: one key-posed pixel rig for Hina, the Mirror Thief
  and all 7 yokai + 3 bosses. 8-way facing, clip per action, uneven holds,
  anticipation / drive / contact / follow-through / settle, secondary motion.
- `apps/kagami/js/vfx.js`: pooled particle + FX renderer, additive glow layers,
  hand-shaped crescent slashes, hot-core hit sparks, telegraph grammar,
  zones, projectiles and 26 core FX kinds, 20+ named bursts, 3000+ particle
  budget.
- `apps/kagami/js/art/backdrops.js`: painted 640×360 plates + live layers
  (drifting petals/leaves/motes, mist, light shafts, vignette, low-HP pulse);
  procedural fallbacks for `?noart`; a new moonlit Mirror Hall hub and
  restored-moon ending.
- `apps/kagami/js/art/ui.js` + `render.js`: rewritten HUD (petal pips, Bloom /
  Moonrise, style rank, boss HP + poise + phase, art slots with cooldowns,
  form chip, dash charges), draft cards with rarity/owner/rank, shop, event,
  pause BUILD sheet, route map with telegraph grammar, settings (volume,
  reduced motion), Mirror, confirm and 6-page dojo.

### New content / UX surface
- Gates branch: BOON/REST → active+passive BOON drafts → SHOP/MOON →
  EVENT/SPIRIT. Gilt economy. 32 boons with owners, rarity and duos.
- Volume control + OS reduced-motion lock. Save-at-stage-entry with
  CONTINUE on the title. Fresh title/hub/ending renders using the same plates.
- Dojo onboarding is skippable, player-paged and teaches the three telegraph
  colours; pause shows a full BUILD sheet (arts with effective cooldowns,
  passives with descriptions, HP/gilt/dash/state).

## 2. Verification (round 2, after judge fixes)

- **Blood core:** `bash apps/kagami/blood/build.sh` → `blood test` **16/16**,
  `blood check` ok, `blood lint` 0 findings, wasm rebuilt (**180,453 bytes,
  zero imports**, `k_version()==900`). `node scripts/kagami-core-check.mjs` →
  **29/29** contract checks (new balance, 3-gate tables, shop mystery boon).
- **Headless browser QA:** `node scripts/kagami-qa.mjs` → **71/71**, **0**
  console errors, **0** warnings. `?step` now uses a fixed seed (424242),
  `__step(n)` renders every tick (VFX ages like the live 60 Hz loop), and each
  combat-kit check runs in its own fresh run before wave 0 spawns (no
  flakes). Added checks: Moonfall station, Mirror purchase, Restart Fight,
  Abandon Run, Ink Crane + Mirror Thief captures, near-white VFX budget
  (Petal Storm 1.45% < 2%).
- **Bug found & fixed:** `host.prevFxT` stored milliseconds while comparing
  against seconds, so every core FX was re-spawned on every tick after 60 ms
  (the real cause of the stacked whiteouts and particle soup). FX dedup is now
  unit-correct; screenshots show clean actors + readable effects.
- **Round-2 changes landed:** dedup fix; removed per-cast levelUp burst;
  additive glow damping + radius cap; death star/ink blob/colour rework;
  cast-ring / kill-spark colour remap; gates labels above VFX + slim gateOpen
  burst; cleave/counter off crimson→petal/gold; boss tell outlines above
  actors; teal lanes dimmed; reduced motion disables zoom/flash too; title +
  ending rebuilt with 3× pixel-rig Hina on the painted shrine plates; hub
  mirror/torii/arsenal/Kiku/Moonfall redrawn; settings/pause/map/HUD layout
  fixes; title menu hidden under cold-open; thief dialogue restored on
  CONTINUE; legacy modules moved to `apps/kagami/legacy/`.
- **Blood core round 2:** light 12/15/24 (L3 poise 3), heavy 64, cleave 78
  poise 3 + held repeat .36 s at ×0.72 with re-aim, boss armor ×0.75, boss HP
  4400/5600/7200, boss poise 220, BREAK 1.0 s, weapon identities (katana
  poise/parry, fan slow + cast cd, odachi poise + fast cleave), 3 gates on
  arenas ([BOON,REST,SPIRIT] / [BOON,SHOP,MOON] / [BOON,EVENT,SPIRIT]),
  Mystery Boon shop offer (14 gilt), third event `moon_forge`, Moonfall flag
  (bit 2: enemies ×1.25 HP, ×1.05 speed; host pays +25% Moon), lighter rise
  FX, shrine waves without Koi/Tengu.
- **Rig round 2:** short body-level smears (no double crescents), per-move
  Bell Widow & Ink Crane tells/strikes, yakoi anticipation/snap poses, Kasa &
  Sumi back views, Thief keyline+rim, warm hit flash + recoil, Crane P2
  crimson/jade palette, and `pose.weapon` (katana / tessen fan / odachi)
  silhouettes + smears (`qa-shots/rig-weapons.png`).
- **VFX lab:** `node apps/kagami/dev/vfx-qa.mjs demo` refreshed
  `qa-shots/vfx-*.png`; pooled renderer unchanged in architecture.

## 3. Judge loop

Round 1 reports are recorded under `docs/kagami/judging/` (see the
`9.0-judge-brief.md` / `9.0-art-judge-brief.md` rubrics). Fixes from the
judge's P0/P1 list are tracked in the final section of this file as they land.

