# KAGAMI 5.0 — Style

*The combat-language pass. Every projectile and active skill is now a real
multi-frame pixel VFX sheet with its own cast, travel, impact and linger; a
Style rank meter (D → S) rewards expression. Core rules, saves and controls are
unchanged.*

## Why 5.0

4.6 made the game look like the generated art, but the combat still read as a
good prototype: projectiles were 3–5 `fillRect` calls, all eight actives fired
the same instant ring + burst, and nothing measured or rewarded style. 5.0
replaces that layer.

## Multi-frame VFX sheets (`js/vfx-art.js`)

`vfx-art.js` bakes **23 anchored strip sheets** (each frame a crisp `Pen`
raster in the 640×360 palette, no network assets) and exposes `getVfx(name)` /
`VFX_NAMES`:

| Family | Sheets |
|---|---|
| Projectiles | `ember` 10f, `ink` 12f, `wave` 8f, `feather` 12f, `blade` 10f, `bladeInk` 10f, `tide` 12f |
| Cast / nova | `castRing` 10f, `petalStorm` 14f, `glassBell` 14f, `glassShatter` 12f |
| Chain | `chainLink` 4f loop, `hookHead` 8f loop |
| Mirror | `mirrorCut` 8f, `mirrorBurst` 10f |
| Foxfire | `foxfirePool` 12f loop, `foxfireBurst` 8f |
| Plum rain | `plumMark` 10f loop, `plumBolt` 8f loop, `plumBurst` 10f |
| Ink / guard | `inkPool` 12f loop, `petalGuard` 10f loop, `guardBreak` 10f |

- **Projectile craft**: every projectile sheet gets a 1 px ink rim around the
  solid body only (`solidOutline`), a hot core/cool rim ramp and a deliberate
  shape language (comet ember, wobbling ink blob with jade eye, ink crescents,
  paper feather, petal blade, cresting ink tide). Projectiles emit comet-trail
  particles every 0.04 s in `updateProjectiles`.
- **FX queue**: `game.fx` + `spawnFx(...)` / `updateFx(dt)` with floor and
  over layers, looping or one-shot playback, anchoring, scale, rotation and
  additive option. `drawFx` in `render.js` renders `vfxDraw` frames and special
  multi-part effects (`chainBeam` draws a link chain + animated hook heading
  out and reeling back; `mirrorDash` dashes three cooling attack-pose
  afterimages plus a ripple).
- **`?noart` / missing sheets**: every new effect still falls back to the
  procedural rings, bursts and polygons, so the game boots without art.
- **Craft references**: `.opencode/skills/pixel-vfx-craft` distils
  HoangLong256/spritefx + patch-gg/pixelfx rules (flash first, hot core/cool
  rim, erosion not alpha, projectile outline, readable at 1×).

## Active skills rebuilt as sequences (`js/game.js` `castSkill`)

Every active now has a cast stage (`spawnFx('castRing')` + zoom kick + cast
pose) followed by distinct readable beats:

| Skill | 5.0 sequence |
|---|---|
| **Petal Storm** | cast ring → layered expanding spiral-petal nova + ring + 36-petal burst → wide area hit, zoom punch |
| **Chain Draw** | cast ring → segmented chain of `chainLink` frames shoots out to the aim point with animated `hookHead`, latches, reels (hit = ×1.25 lvl) → stun-spark + mirror burst on hit targets |
| **Mirror Image** | cast ring → attack-pose shade dashes through with three-cooling afterimages + ripple; 0.08 s later two `mirrorCut` slash arcs (one extra at lvl 2) + `mirrorBurst` + line slash; i-frames during dash |
| **Glass Bell** | cast ring → giant golden `glassBell` mandala (flattened on the floor) → 0.3 s later `glassShatter` shards + sparks + stun area, zoom punch |
| **Foxfire Step** | cast ring + jade `foxfireBurst` → 4 s buff; every dash drops an animated `foxfirePool` zone with flame sprite + burst |
| **Ink Tide** | cast ring → large looping `tide` wave projectile (r 28+, pierce ∞, slows) + ink burst + slow-mo worth of zoom |
| **Plum Rain** | cast ring → up to 5 marked targets: `plumMark` ground sigil + falling `plumBolt` petals + telegraph; on fire `plumBurst` five-petal flash + area hit |
| **Sakura Guard** | cast ring → short `petalStorm` + orbiting `petalGuard` ward while shield charges; each absorbed hit fires `guardBreak` (and `GUARDED` + ring + petals) |

Skill level still scales damage/radius/duration/cooldown as in 4.x.

## Style rank meter (`content.js` `STYLE_RANKS`, `game.js`, `render.js`)

- **Ranks**: `D` 0 · `C` 60 (`CLEAN`) · `B` 180 (`BRUTAL`) · `A` 360 (`ARTFUL`)
  · `S` 600 (`SAKURA`).
- **Gain**: light/heavy hit +4, heavy/skill hit +7, crit +6, guard +4,
  perfect dodge +10, parry +16, kill +12 (+5 heavy). Rank-up fires a ring,
  zoom kick, center callout (`A · ARTFUL`), +3 × rank bloom and at S a small
  `petalStorm`.
- **Decay / break**: after 2.4 s without style the score drains 34/s; taking a
  hit cuts it to 40% immediately (and resets the meter's decay clock).
  Starting/restarting a stage starts at 0.
- **HUD**: top-right `STYLE` box with the rank letter, an underline and a
  progress bar toward the next rank; the block flashes on rank-up and the bar
  gets a spark at S.

## Verification

- `scripts/kagami-qa.mjs` → **43/43 checks, 0 console errors**. New contracts:
  - 23 VFX sheets exist with minimum frame counts;
  - all 8 active skills spawn their expected sequence of `game.fx` names /
    projectile kinds (`castRing`, skill sheet(s), shield, `plumBurst` after
    telegraph fire);
  - projectile kinds (`ember`, `ink`, `wave`, `feather`, `blade`, `tide`)
    leave trail particles;
  - Style climbs on a hit past `C`, fires `CLEAN`, and drops on damage; a new
    stage resets it to 0.
- `?noart` fallback + normal boot smoke-tested; saves (`kagami_v4_save`),
  controls and story budget unchanged.

## New skill references installed (`.opencode/skills/`)

Searched GitHub for game-dev agent skills; installed for future sessions:

- **2MeterScale/pixel-motion** (MIT) — 9 skills on pixel-art animation in
  code: timing/holds, posing, weight, smears, impact/contact contract,
  secondary motion, quiet acting and measured review.
- **pixel-vfx-craft** (our distillation) — craft rules from
  HoangLong256/spritefx (MIT) and patch-gg/pixelfx (MIT): phase timing, value
  ramps, erosion, projectile outlines, event coupling. Full spritefx craft
  reference copied at `references/spritefx-craft.md`.
- Also reviewed but not installed: yuewen-huang/combat-vfx-demo (Godot combo
  choreography), tachikomared/character-animation-creator-skill (generated
  spritesheet pipeline), Sprite-Fusion/spritefusion-skills (MCP image tools).

## Files changed

- `js/vfx-art.js` (new), `js/game.js`, `js/render.js`, `js/content.js`,
  `js/main.js`, `scripts/kagami-qa.mjs`, `version` footer `v5.0 · STYLE`.
- `docs/kagami/redesign-5.0.md`, `architecture.md`,
  `combat-animation-standard.md`, `CHANGELOG.md`, backlog `KG-064`, and
  `.opencode/skills/{pixel-motion*,pixel-vfx-craft}`.
