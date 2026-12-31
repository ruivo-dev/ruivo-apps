# Emberwake

A three-act isometric roguelite spellblade whose **entire combat and run simulation** is written in [Blood](https://blood-lang.org) 0.0.25 and compiled to a dependency-free WebAssembly core (`game.wasm`, ~88 KB). The browser side is a thin ES-module host: Three.js r187 renders the acts, WebGL2 HDR bloom + ACES grades the frame, WebAudio synthesizes every sound, and all progression is stored locally.

Three acts, nine chambers, three bosses. Draft a boon after every fight, bend fire, frost and storm into reactions, and spend Cinders on what outlives you.

## The first screen (v0.6.1)

The menu opens calm: the title, one line of intent, your three record numbers, a keycap strip of the core controls, and a single amber **ENTER THE COURT** button beside two quiet doors — **SANCTUM** (aspect, Vow, Cinder offerings, Chronicle) and **HOW TO PLAY** (controls, the three reactions, Pyre, tech line). Because the live hero stands in the court behind the menu, pressing **Enter or any movement key** starts the run straight into motion (v0.7.1). Both slide in as a drawer over the live court one at a time; the scrim, the close button, `Esc` or `Enter` dismisses them. The arena stays fully visible behind the title instead of being covered by panels, and the Sanctum button carries a Cinder count badge with one nudge line when something is affordable.

## Variety and combat feel (v0.7.0)

- **Heavy blade**: swings now wind up before they land — Sever contacts at 0.16 s, Rising backhand at 0.17 s, Ruinous cleave at 0.34 s — with a longer recovery, a cozy lunge that steps into the target instead of sliding past it, stronger knockback (2.6 / 2.9 / 6.2) and a landed-hit hit-stop of 0.05 / 0.066 / 0.105 s. The cleave adds a short slow-motion accent on contact, a floor-slam star with stone chips and dust, a deeper camera kick and a heavier `cleaveSlam` thump; light hits now flash, ring and thud too. Whooshes are scheduled to peak at contact rather than on the button press.
- **Vowbrand elites**: 18% (+6% per Vow rank, max 2 per chamber) of non-boss spawns carry a brand, drawn as a dashed ring under the enemy and a sigil beside its health bar:
  - **Kindled** — leaves a 2.2 m burning patch for 3.5 s on death (5 damage every 0.5 s); killing one grants +12 Pyre.
  - **Frostbound** — +25% health; when slain it bursts and chills nearby enemies for 2.0 s (Superconduct fuel).
  - **Warded** — the front 120° arc takes 45% of blade, fire and frost damage until the ward is shocked, frozen or struck from the flank; killing one grants +16 Pyre.
- **Hexer hex well**: every second Hexer cast plants a 2.4 m well under the player (0.78 s wind-up telegraph, 4.0 s active): inside it you walk 26% slower and dash charges stop recharging. The well collapses the moment its Hexer dies.
- **Typed pickups**: the every-third-kill (and boss) drop is now one of three: **ember** (60%, +8 vitality), **ash** (25%, +30 Pyre) or **shard** (15%, 10 s of +15% damage shown as a violet arc around the hero). Bosses drop an ember plus one random drop.
- **Draft reroll**: each run has one free reroll of the three offers (`R` or the button); later rerolls cost 15 Pyre. Offers prefer distinct patrons while there is room, so three cards rarely repeat one patron.
- **A fresh seed every run**: elites, drops, drafts and enemy behaviour now differ run to run. Append `?seed=N` to replay a specific run; QA keeps a fixed seed unless one is passed.
- Core test count 25 → 30 (vowbrands, pickups, hex well, draft reroll, heavy-blade timing); QA 51 checks.

## Play

```sh
# from the repo root
bash scripts/build.sh
python3 -m http.server 8080 --directory dist
# open http://localhost:8080/emberwake/
```

No install step and no CDN: the Blood core, the Blender-authored character GLBs and all procedural textures, animation and audio ship with the site.

### Controls

| Input | Action |
| --- | --- |
| `WASD` / arrows | Move (screen-relative; mouse aims). On the hub any movement key also steps into the run — the live court behind the menu is only the backdrop. |
| Mouse | Aim ground-plane direction |
| `LMB` / `J` | Three-hit heavy blade combo — hold to chain: diagonal sever, rising backhand, then a slower overhead cleave that slams the floor. |
| `Space` / `Shift` | Dash with i-frames · 2 charges (3 with Second Wind), 0.7 s recharge. |
| `Q` / right-click | **Ember Lance** — compact fireball; direct hit + splash, then burn ticks every 0.5 s. |
| `E` | **Chain Lightning** — first contact along the aim ray, then up to 5 targets within 5.5 m and line of sight; shocks targets and restrikes after 0.16 s. |
| `R` | **Frost Shard** — fast shard; direct hit + burst. First hit chills, a second hit freezes. |
| `F` | **Vowbreak** — once Pyre reaches 100, unleash a radial burst that burns (or freezes, with Glacial Vow) and heals 10. |
| `1` `2` `3` | Pick a boon during a draft (or click a card). |
| `Enter` | Start a run / advance story cards / rise again on the result panel. |
| `Esc` / `P` | Pause (and close the hub chronicle). |
| `M` | Mute / unmute. |

## The run

A run is **3 acts × 3 chambers** (two fights then a boss in every act). Clearing a fight opens a **boon draft** (one of three cards); clearing a boss opens a **dialogue-free story interlude** and carries you into the next act. The third finale opens the ending card and victory panel.

| Act | Theme | Boss |
| --- | --- | --- |
| I · The Drowned Court | indigo court, teal runes, ember braziers | **The Vowless Warden** — sweeps, ground slams and shield charges; Phase II slows its cadence and summons thralls. |
| II · The Rime Vaults | frozen blue vault, icy sigils, cold fog | **The Pale Chorister** — radial hymn orbs, aimed fan volleys and blinks; Phase II widens every pattern and summons hexers. |
| III · The Storm Foundry | molten orange/violet foundry, storm sky | **The Ember Regent** — fire nova, ember volleys and cinder charges; Phase II enrages and summons hounds. |

Bosses enter Phase II at half health. Each boss has a dedicated top-center health bar with live phase readout; the banner announces the encounter and phase break.

### Enemies

- **Thrall** (46 HP) — melee; telegraphed 2.5 m, 86° cleave for 10.
- **Hexer** (38 HP) — strafes 5–8.5 m away, breaks cover and fires slow orbs for 11.
- **Brute** (150 HP) — slow juggernaut; 3.35 m slam for 22 and heavy knockback.
- **Vowguard** (85 HP) — tower shield blocks frontal blade, fire and frost (85% chip only) while it advances. Flank it, bait its bash recovery, or break its guard with lightning/shock.
- **Cinderhound** (34 HP) — circles, coils into a telegraphed lane, then rockets forward for 16.
- Enemy HP scales per act (+22% per act) and per Vow rank; bosses have bespoke HP pools (900 / 1100 / 1450).

### Elemental reactions

- **Melt** — fire onto a chilled or frozen foe: consumes the cold for +16 bonus damage (and Steam Veil splashes nearby foes).
- **Overload** — lightning onto a burning foe: consumes the burn for a 2.6 m blast of 14 damage (Overcharge widens and strengthens it; Cinderstorm ignites survivors).
- **Superconduct** — lightning onto a chilled or frozen foe: consumes the cold for a 2.6 m frost blast of 10 damage that chills (or freezes, with Frostfury) neighbors.
- **Shock** — Chain Lightning shocks every target it touches for 2.6 s: shocked foes take +15% from everything and Vowguards cannot raise their shields.

### Boons, aspects, Cinders, Vow

- **Boon drafts** after each non-boss chamber: three distinct offers from 16 patron boons (The Forge / The Deep / The Storm / The Blade) plus 4 duo boons that unlock when you already own boons from both parent patrons. Six picks per run.
  - **The draft screen (v0.6.0).** Three ornate patron cards: corner-bracket frames, a glowing medallion with a slowly turning rune ring, an oversized patron watermark, a patron-coloured top rail, effect tags (`FINISHER · BURN · 2.5 s`), bolded numbers in the effect line and a one-line flavour quote. Hover/focus lifts the card, sweeps a sheen and dims the other two; duo boons carry a `RARE` chip, an animated prismatic rail and a `DUO · FORGE + STORM` line. A `CARRIED` row under the subtitle lists the boons the run already holds; drifting embers, the hidden HUD and a lighter blur keep the court visible behind the choice.
- **Pyre → Vowbreak**: hits, kills and reactions fill the Pyre meter (100 max). Press `F` at full to detonate it.
- **Three weapon aspects** chosen in the hub: **Emberwake** (fire +25%, longer Lance burn, faster Lance), **Rimefang** (frost +20%, faster shard, cleave chills, blades bite deeper into chilled/frozen foes), **Stormvow** (lightning +20%, faster bolt, cleave shocks).
- **Cinders** are earned from every kill, chamber and boss and persist across runs. Spend them in the Sanctum on permanent offerings: Vitality (+15 max HP/rank), Might (+7% damage/rank), Kindling (+10% Pyre gain/rank), Swiftness (-8% dash recharge/rank), 3 ranks each.
- **Vow ranks** (0–4) unlock as you clear Act III: each rank adds +16% enemy health, +12% enemy damage and +15% score; ranks 2 and 4 add extra foes to every combat chamber.
- **Chronicle**: the three story cards (Drowned Court, Rime Vaults, Emberwake) unlock as bosses fall and can be replayed from the hub.
- Save data lives in `localStorage` under `emberwake-save-v2` (migrates the v1 best score/clears).

## Mechanics shared with v0.1

The four pillars stop movement, projectiles, line of sight and Chain Lightning hops. Every damaging contact carries the cast ID, surface normal and target index in the event queue; the host consumes those events for damage numbers, sparks, impacts, camera shake, audio and lights. Damage is never recalculated in JavaScript.

Hits build a combo multiplier (up to ×3.0 at 20 hits, 3 s decay). Clearing a chamber restores 10 HP (bosses 18% of max), restores some Pyre and drops ember seeds every third kill (8 HP) plus a seed on boss death. Best score, clears, Cinders, upgrades, aspect, Vow and story progress persist.

## Art and models (v0.4)

- **Blender-authored cast.** Hero, three bosses and five enemy kinds are modelled in Blender (headless Python in `blender/`), rigged, skinned, decimated and exported to `assets/`:
  - `hero.glb` — Emberwake Spellblade, 32k tris, 23 bones: broad heavy sword with glowing fuller, wide swept guard and ember pommel, layered pauldrons, ember-sigil cape
  - bosses: Vowless Warden (closed great-helm, fur mantle, 1.4× tower shield), Pale Chorister (constellation robe, veils, halo rings, focus orb), Ember Regent (ember crown, furnace jewel, ragged cloak, greatsword) — 36k tris each
  - enemies: Brute 22k, Vowguard 20k (knee-length eye-crest shield), Hexer 16k, Cinderhound 16k, Thrall 14k (cowl + slate shield)
- **Foot planting (v0.4.2).** The run's root height is derived from the legs themselves: each frame the root drops by the shortest leg's 2-bone shortening, so the stance foot stays on the floor. Stride frequency follows ground speed, so the feet stop skating. Measured stance-foot height variation over the cycle: 11.4 cm → 2.2 cm, matching the idle stance.
- **Reactions and footwork (v0.5.0).** A hit now plays a flinch on the authored hero: the root recoils, spine/chest/head snap back, both arms brace, the lead leg plants and the guard drops while it lasts (`hurtT` 0.26 s). While the hero runs sideways to aim at an enemy, the hips and chest counter-rotate toward the aim (strafe aim) and the feet roll heel-to-toe (toe point on push-off, heel-first landing).
- **Combat text (v0.5.0).** Reaction callouts (`MELT`, `OVERLOAD`, `SUPERCONDUCT`) are bordered pills drawn above plain numbers, merge repeated reactions on the same target and clear nearby numbers; plain numbers sit beyond the target away from the hero, merge inside 0.32 s, are capped per screen and are smaller on touch; player damage pins to the hero's left shoulder in screen space; kill score floats above the pack.
- **Spell identity (v0.5.0).** Frost Shard: saturated cyan ring with radial spikes and blue mist. Ember Lance: tall amber pillar with dark smoke puffs. Chain Lightning: vertical sky-strike ribbons (violet corona, blue mid, white core) at every anchor and restrike, with longer restrike decals.
- **Telegraphs (v0.5.0).** Boss-width lanes become two rails around a dimmed channel, large circles keep a thin ring with fewer spokes, wide cones fill less, and brightness attenuates with size so boss zones stay readable without whiting out the court.
- **Living court (v0.5.0).** Every act has its own architecture at the rim — Act I: water moat with kerbs, broken piers, slabs and rune strips; Act II: hexagonal rime inlay rings and nested ice arches; Act III: iron gear ring with teeth, molten radial channels and slotted pylons — plus a per-act floor sigil (flame wheel, snowflake, storm gear), per-act pillar heights and camera yaw/distance. Braziers are clamped to amber so they stop clipping to white. Boss fights add eight rune obelisks and twin pulsing rune rings tinted teal, violet or amber per boss.
- **Adaptive score (v0.5.0).** All music is synthesised in `audio.js` from a 25 ms lookahead scheduler on an eighth-note grid: a calm bell bed, a combat pulse layer (kick, hat, ticks, string chug) and a boss layer (brass stab and choir sines on a tighter tempo), crossfaded by fight state, with a 6.2 Hz detuned-fifth tremolo under 34% health.
- **Story and touch (v0.5.0).** The story interlude hides the HUD and touch controls behind a darker blurred backdrop with an opaque card; the touch stick shows directional arrows and an active glow.
- **Locomotion (v0.4.1).** The hero idles in a low ready guard (sword angled down-forward, off hand braced) with a slow weight shift, breathing through spine/chest/shoulders, a head scan and a cape drape. The run is a real cycle: two footfalls per stride with the bob lowest at contact, knee lift, pelvis/chest counter-rotation, opposite arm swing, the sword arm tucked in, turn banking from yaw velocity, and a start/stop settle crouch instead of a snap back to idle. The guard blends out while swings, casts and dashes play so key-posed actions stay clean.
- **Heavy sword combat (v0.4).** The hero's three-hit combo is key-posed in `actors.js` (`SWING_AUTH`) and sampled against the Blood core's swing clock, with anticipation coils, snapping strikes and follow-through overshoot on root yaw/pitch, torso twist, both arms, hands, legs and cape:
  1. **Sever** — coils high over the right shoulder, then snaps a diagonal cut down across the body (0.09 s contact).
  2. **Rising backhand** — starts low across the left and tears upward to the right (0.10 s contact).
  3. **Ruinous cleave** — slower overhead arch and full-body slam (0.25 s contact, 0.76 s recovery, 1.95 m lunge) that bites the floor ahead.
  The sword trail is sub-sampled 5× per frame into a continuous age-faded crescent ribbon (aspect-coloured, heavier for the cleave); contact fires `fx.heroSlash` (edge sparks on fast cuts; dust ring, shock pulse, sparks, light flash and a brief camera/FOV kick on the cleave).
- **Runtime.** `GLTFLoader` + `SkeletonUtils` load and clone the skinned GLBs; `actors.js` drives procedural bone animation (idle, run, authored swings/casts, death, dash afterimages, cape sway), per-instance material tinting for flash/freeze/chill/shock, aspect recolours, ice bursts and the sword trail. The old procedural rigs stay as an automatic fallback if a GLB fails to load.
- **Look.** A small PMREM environment map gives metals reflections; a custom warm fresnel rim (`onBeforeCompile`) lifts characters off the floor; fonts, HUD pills and ability labels were enlarged; reaction callouts clear and overlay ordinary damage numbers.
- **Boss presentation.** Boss chambers use a wider angled lens, focus shifted toward the boss with a lifted target so the whole silhouette (weapon included) stays in frame, fade pillars that block the boss, scale the bosses up and keep large emissive surfaces below bloom white-out. The boss identity lives in the top-center bar and phase pill (no duplicate floating nameplate).
- **Story art.** In-engine act renders (`assets/plates/act1..3.jpg`) feed the story-card art panel and the three hub chronicle tiles.
- Three act palettes reskin sky, fog, lights, sigil, runes, braziers, mist and floor tint through `Arena.setTheme(0..2)`, and each act now has its own rim dressing with real silhouettes: drowned pools under leaning ruin arches, tall rime ice spires, and foundry chimneys with glowing throats and vent slots; the sky fades to a dark abyss below the horizon and the court sits on a dark terrace ring.

## Performance

The frame loop is built to stay pinned at the display's refresh rate:

- **Lean post chain.** Scene → half-float HDR target → quarter-res bloom (4-tap prefilter, separable blur) → one composite pass with ACES, grading, vignette, chromatic aberration, grain and dash/slow-mo blur.
- **Pixel budget + adaptive resolution.** 3D buffer starts at `min(devicePixelRatio, 1.5)` capped by a pixel budget (2.4 M desktop, 1.2 M touch). Two low FPS windows step internal resolution down 14%; steady 60 creeps it back after at least 9 s. The 2D overlay stays at native sharpness.
- **Warm shaders.** Every material — pooled projectiles, all eight enemy kinds (rig 0), telegraphs, transforms, shadows and post — is compiled and pushed through one real draw under the boot overlay.
- **Light budget.** Three brazier point lights, pooled spell/projectile lights, one hero fill, one 1024² shadow map.
- **FPS badge.** Top-right telemetry shows the live average; green at 56+, amber below, red below 40.

Measured on Apple M1 / Chrome (ANGLE Metal), 1280×800 @2× (1920×1200 internal buffer, full scale) with the Blender-authored skinned cast, continuous movement, heavy combo swings, contact FX and every spell on cooldown: **60 fps median, p50 16.7 ms** in Act I, the Warden, the Chorister, the Regent and mixed Act III packs. Isolated render cost with the full round-4 geometry at 1920×1200 is **3.2 ms median** (2.9–3.3 ms across the four scenes; the per-act structures and boss dressing add 0.5–0.9 ms). On a quiet machine every scene holds full scale (p95/p99 16.8 ms); under background load the adaptive resolution steps in so the median stays 60.

## Layout

```
apps/emberwake/
  src/main.blood     Blood core: 25 tests, three-act flow, boons, reactions, bosses, 8 enemy kinds, Vow/Cinders
  game.wasm          committed release build of the core (no imports)
  src/main.js        host: snapshots/events, input, hub + draft + story + end UI, HUD, QA API
  src/arena.js       procedural court, three act themes, sky, basin, boss camera, quarter-res bloom + single-pass ACES
  src/actors.js      GLB hero/boss/enemy skinning + procedural bone animation + key-posed heavy swings + crescent trail; procedural fallbacks
  src/textures.js    canvas-painted procedural textures for the fallback rigs
  assets/            hero.glb, models/*.glb (8 enemies/bosses), plates/act1..3.jpg (story art)
  blender/           headless Blender sources: hero_poc.py, hero_rig.py, enemies_poc.py, bosses_poc.py, enemies_rig.py
  src/fx.js          pooled particles, spell impacts, reactions, Vowbreak, boss FX, chain ribbons, lights
  src/audio.js       WebAudio synth (ambient drone + every SFX, no samples)
  vendor/            Three.js r187 core + module, GLTFLoader, SkeletonUtils, BufferGeometryUtils (MIT)
  index.html, styles.css, favicon.svg
  README.md
```

## Blood core API

`game.wasm` exports these plain C-ABI functions plus Blood's allocator:

```c
reset(statePtr, stateLen);                        // fresh run with defaults
start_run(statePtr, stateLen, aspect, vow, metaVit, metaMight, metaPyre, metaDash, seed);
choose_boon(statePtr, stateLen, pick);            // 0..2 while mode == DRAFT
advance_story(statePtr, stateLen);                // continue interlude; story 3 -> victory
to_menu(statePtr, stateLen);                      // idle menu state
tick(statePtr, stateLen, inputBits, moveX, moveZ, aimX, aimZ, dt, outPtr, outLen)
```

Input bits: `1` attack, `2` dash, `4` fire, `8` bolt, `16` frost, `32` Vowbreak.

Snapshot (`out`, 1024 f32): header `0..47` (mode, time, act, chamber, wave state/timers, kills, score, combo, hp/max, dash, feedback, event count, cast state, pyre, cinders, vow, aspect, story, draft offers, cooldown maxes, boon count, cleared, boss kind/hp/max/phase), player `48..63`, enemies `64..335` (16 × 17: pos, hp/max, kind, state, AI state/time, yaw, statuses, attack, phase), player projectiles `336..431`, enemy projectiles `432..503`, chains `504..583`, pickups `584..607`, owned boons `608..615`, events at `640` (48 × 8: type, x, z, nx, nz, a, b, c).

Modes: `0` menu, `1` play, `2` win, `3` lose, `4` boon draft, `5` story interlude. Event types include `EV_REACT` (Melt/Overload/Superconduct), `EV_BLOCK`, `EV_VOWBREAK`, `EV_BOSS_PHASE`, `EV_BLINK`, `EV_BOSS_DOWN`, story/draft events and the original hit/cast/bolt event queue.

## Tests

```sh
export PATH="$HOME/.local/blood:$PATH" BLOOD_CC=/opt/homebrew/opt/llvm/bin/clang BLOOD_WASM_LD=/opt/homebrew/bin/wasm-ld
sh apps/emberwake/build.sh          # 25 Blood tests + wasm build
node scripts/emberwake-qa.mjs       # 46 browser checks + 26 screenshots
```

The Playwright QA suite drives a full three-act run through the real UI flow (hub, aspect/Vow/upgrade controls, all three acts' combat mechanics, reactions, Vowbreak, drafts, all three bosses and Phase II, story cards, chronicle archive, victory and defeat persistence, mobile smoke) in `?qa=1` deterministic mode.
