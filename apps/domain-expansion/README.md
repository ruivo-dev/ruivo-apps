# DOMAIN EXPANSION — 領域展開

An interactive, real-time 3D fan tribute to the Domain Expansions of *Jujutsu Kaisen*, built around the hand-sign dramatic beats of Sukuna's Malevolent Shrine (the Crunchyroll clip this project started from), then expanded into three playable domains.

> **Noncommercial fan project.** *Jujutsu Kaisen* and all characters, techniques and names belong to Gege Akutami / Shueisha and the JJK production committee. This is an unofficial, noncommercial tribute. Sukuna's Heian-era cast uses the CC BY 4.0 "Ryomen Sukuna from Jujutsu Kaisen" model by Ainef, rigged and posed into the domain seal in Blender for this project (see [CREDITS.md](CREDITS.md)); the Gojo/Megumi figures and shrine are original stylised models authored for this project in Blender — no artwork or assets were copied from the anime, manga or games.

| # | Domain | Caster | What you do |
| --- | --- | --- | --- |
| 01 | **Malevolent Shrine** · 伏魔御廚子 | Ryomen Sukuna | **解 Dismantle** — click/tap to cut a spirit apart from the cursor. **捌 Cleave** — hold to let the sure-hit shred the whole field. **竈 Fuga** — `Q` / signature button: a furnace-arrow blast around the reticle. |
| 02 | **Unlimited Void** · 無量空処 | Satoru Gojo | **空 Void Collapse** — collapse space on a spirit. **無 Infinite Info** — hold to pour infinite information into every target at once. **斥 Infinity Repel** — `Q`: a force wave that hits every spirit. |
| 03 | **Chimera Shadow Garden** · 嵌合暗翳庭 | Megumi Fushiguro | **影 Shadow Hand** — a giant hand erupts from the shadow sea under the cursor. **嵌 Chimera Tide** — hold to drag the whole garden under. **鵺 Nue** — `Q`: lightning bolts strike the four nearest spirits. |

Unlimited Void and Chimera Shadow Garden keep the original 9.6-second cinematic: a close-up on the hand sign, a quote, the 領域展開 / DOMAIN EXPANSION title card, a white-out flash, the domain blooming out of the void (cosmic singularity or flooded shadow sea), and the brush-kanji title slam.

**Malevolent Shrine** now plays a 14.2-second reference cut built around the bundled 13.05-second **“Domain Expansion… Malevolent Shrine!”** voice clip (scheduled at cast_t + 1.20 s):
1. **0.00–1.30 s** — opening close-up of Sukuna's Enmaten hand seal with the quote; his eyes are closed in concentration.
2. **1.30–2.75 s** — straight-on push-in while **“Domain Expansion.”** lands, his eyes snap open into a furrowed glare and the compact `DOMAIN EXPANSION` lower-third appears beneath the seal (so the hand sign stays unobstructed).
3. **2.75–10.25 s** — hard crimson cut into a dark, smoky void (no shrine yet). Spectral red shrine eyes flicker in the darkness around 7.5–9.0 s as the music builds.
4. **10.25–11.40 s** — second Sukuna close-up: eyes closed again, then opening into a burning glare before the shrine is named.
5. **11.40–12.35 s** — wide dark shot with tiny Sukuna centred above the title slam; **“Malevolent Shrine!”** begins at ~11.45 s.
6. **12.35–14.20 s** — the shrine erupts from the void with a shockwave and spectral teal curse debris flanking it, the title settles into its open-domain layout with subtitle/tagline, and the clip ends right at the hand-off to the HUD (spirits arrive staggered after the arena opens so the reveal stays clean).

The Shrine's own synth cast hits (`sign` / `flash` / `bloom` / `full` / `domainReady`) duck out while the clip plays, skipping the cast cuts the clip immediately, and if the clip file is unavailable the original 9.6-second synth intro plays as a fallback.

### The sandbox is now a game

- **Living spirits.** Eight spirits per domain are articulated procedural creatures — horned, many-eyed, fanged **cursed brutes** in the Shrine; faceless, glitch-twitching **information husks** orbited by rings and shards in the Void; prowling multi-legged **divine hounds** in the Shadow Garden. They drift, breathe, snap their jaws, lope on six legs, and **lunge toward the domain core when their attack timer runs out** (a growing red/violet danger glow telegraphs the strike).
- **Domain integrity.** Every spirit carries an attack timer. When it reaches zero it breaches the domain: integrity drops (7–11 for regular spirits), the HUD meter flashes, the screen slams red and the attacker gets pushed back into a fresh wind-up. Land any hit to push its timer back to at least 7.5 s; each kill repairs +2 integrity.
- **Collapse and retry.** Integrity starts at 100. At 0 the domain tears apart, `領域崩壊 / DOMAIN COLLAPSED` fades in with final score, kills and best combo, and you can **Re-Expand Domain** (`R` / `Enter` / button) or **Return to Menu** (`Esc` / button).
- **Special-grade boss waves.** At 14 s open time (then every 22 s) a crown-horned special-grade boss (HP `520 + 5 × kills`, with its own top-centre health bar) spawns in slot 8. It is larger, hits for 20 integrity, and killing it pays `+420 × combo multiplier` bonus score and +10 integrity.
- **Signature third moves.** `Q` (or the round touch button) casts the domain's third move on a 7.5 s cooldown with a 3 s opening lockout. Each has its own HUD cell with live countdown, FX silhouette and procedural sound: Shrine **Fuga** (135 dmg AoE near the reticle, furnace-arrow rings + slashes), Void **Infinity Repel** (82 dmg to every target, shockwave), Shadow **Nue** (86 dmg to the four nearest targets, jagged sky-to-target lightning bolts).
- **Idle hands lose.** If you do nothing, the first breach lands around 8 s, the first boss arrives at 14 s and the domain collapses at about 27.8 s — so the pressure never stops while you are attacking.

## Play

```sh
# from the repo root
bash scripts/build.sh
python3 -m http.server 8080 --directory dist
# open http://localhost:8080/domain-expansion/
```

No install step, no CDN, no backend. `game.wasm`, the Blender-authored and rigged GLBs, the bundled Malevolent Shrine voice clip, the fonts, Three.js modules and every shader/synth routine ship with the app and work offline.

### Controls

| Input | Action |
| --- | --- |
| `←` `→` / `A` `D` / `1` `2` `3` | Switch domain in the menu |
| `Enter` / click **Expand Domain** | Play the cinematic and open the domain |
| Mouse / touch drag on the scene | Aim the reticle |
| Left click / tap (hold to auto-fire) | Strike: Dismantle / Void Collapse / Shadow Hand |
| Hold `Space`, hold right mouse button, or hold **SURGE** on touch | Surge: Cleave / Infinite Info / Chimera Tide |
| `Q` or **SIG** touch button | Signature move: Fuga / Infinity Repel / Nue (7.5 s cooldown) |
| `R` or **Recast** | Replay the domain's cast from the beginning with a new seed (also retries from the fail screen) |
| `Esc` or **Exit** | Return to the menu (best score is saved immediately) |
| `Space` / `Enter` / **Skip intro** | Skip the cinematic directly into the open domain |
| `M` or the sound button | Mute / unmute the WebAudio score and effects |

Targets respawn continuously, the domain's guaranteed hit chips away at floating spirits whenever you stop attacking, and combo, score and best-combo records persist in `localStorage` (`domain-expansion-v1`). Best scores are per domain.

## How it works

```
apps/domain-expansion/
  src/main.blood        Blood core → game.wasm (no imports)
  src/main.js           host: WASM loader, pointer/touch/keyboard input, cinema + HUD/fail UI, floaters, audio events, persistence, QA API
  src/scene.js          Three.js stage: 3 procedurally built domains, Blender GLBs, rig posing, FX pools (incl. Nue bolts), HDR bloom post chain
  src/creatures.js      procedural creature rigs: cursed brutes, information husks, divine hounds (shader rim/vein bodies, articulated parts)
  src/audio.js          procedural WebAudio: drones, taiko, gongs, slices, shatters, UI ticks + scheduler for the optional Shrine voice clip
  index.html, styles.css, favicon.svg
  assets/               shrine.glb, gojo.glb, megumi.glb, sukuna_yukio.glb (primary Heian Sukuna cast, Ainef CC BY 4.0, rigged + posed in Blender), sukuna_shibuya.glb (unmodified CC BY-NC-ND 4.0 fallback), sukuna.glb (Blender fallback), audio/domain-expansion-full-line.mp3 (Malevolent Shrine voice clip, see CREDITS)
  CREDITS.md            third-party model, font and library attribution
  blender/shrine.py     Malevolent Shrine model (two-tier mawed temple, horned skull crest, skulls, gnarled trees)
  blender/characters.py stylised Blender fallback cast: Sukuna / Gojo / Megumi locked in their domain hand signs
  blender/sukuna_yukio.py rigs, finger-poses and face-rigs the unrigged Heian Sukuna source GLB and exports assets/sukuna_yukio.glb
  fonts/                self-hosted Bebas Neue, Yuji Syuku, Instrument Serif, Zen Kaku Gothic New subsets (all OFL)
  vendor/               Three.js r187 core + modules, GLTFLoader, SkeletonUtils, BufferGeometryUtils (MIT)
  package.blood, build.sh, game.wasm, README.md
```

### Blood is the director

The Blood core owns **everything that moves and scores**: the cast timeline, camera shots and shake, domain rise/bloom/world mix, caster staging, target spawning/movement/damage/respawn, spirit attack timers, domain integrity, breaches, boss waves, third moves and cooldowns, the collapse state, slash choreography, impact pulses, combo/score, and the portrait "compact" framing. The browser host only translates intent into input bits + ground-plane aim and renders the snapshot.

Exports (`[f32]` slices use Blood's raw `ptr, len` ABI):

```c
reset(state);
preview(state, domain, seed);          // menu backdrop for a domain (4 drifting spirits)
start_domain(state, domain, seed);     // start the cast (9.6 s, or 14.2 s for the Shrine reference cut)
skip_cast(state);                      // jump straight into the open domain
set_compact(state, compact);           // 1 = portrait/narrow: pulls casters, targets and FOV inward
tick(state, inputBits, aimX, aimY, dt, out) -> u32 eventBits
```

- Domains: `0` Malevolent Shrine, `1` Unlimited Void, `2` Chimera Shadow Garden.
- Input bits: `1` strike, `2` surge, `4` signature third move.
- Modes: `0` preview/menu, `1` cast, `2` open, `3` collapsed/lose (collapse cinematic + fail state).
- Events: `1` cast start, `2` sign, `3` flash, `4` bloom, `5` full, `6` ready, `7` strike, `8` surge, `9` hit, `10` kill, `11` respawn, `12` ambient sure-hit, `13` breach, `14` domain collapse, `15` signature third move, `16` boss spawn, `17` boss down.
- Snapshot (`1024 f32`): header at `0..59` (…plus `50` integrity, `51` third cooldown, `52` third ready, `53` boss active 0/1/2, `54` boss HP, `55` boss max HP, `56` next boss timer, `57` breach flash, `58` collapse timer, `59` last third-move hits), events at `64` (20 × 8), targets at `256` (10 × 16, slot `8` reserved for the boss; field `15` carries the spirit's attack timer), slashes at `448` (22 × 12), pulses at `736` (12 × 8; kinds `9` signature, `10` breach). Slash styles: `0` strike, `1` cleave, `2` ambient, `3` opening (third moves use `SL_ULT`). The host's `H` table at the top of `src/main.js` is the readable copy of these offsets.

The core keeps its own tests: `blood test` (11 tests covering the cast timeline, skip, strike/score/combo, surge kills + respawn refill, ambient sure-hit, all three domains, deterministic snapshots, third-move cooldown, integrity breach → collapse, boss spawn/health/kill bonus, and the Shrine reference-cut timings/phases).

### Rendering

- **Three independent Three.js scenes**, one per domain, built once at boot and warmed with a compile/draw pass so the first domain switch and cast do not hitch.
- **Shrine.** `shrine.glb` is a 77k-triangle two-storey shrine with tiled hip roofs, gold ridge trim, a giant horned bull-skull crest, fanged mouth entrances, hanging human skulls, bovine skulls in the surf and gnarled lantern trees; jaw and crest are separate objects animated at runtime (`rise` + breathing/chomp + emissive pulse).
- **Cast.** Sukuna uses the Heian-era *Ryomen Sukuna from Jujutsu Kaisen* model by [Ainef](https://sketchfab.com/ainefbayonet) (`assets/sukuna_yukio.glb`, CC BY 4.0, credited in the menu + [CREDITS.md](CREDITS.md)). The source model is static and unrigged, so `blender/sukuna_yukio.py`:
  - joins its 15 mesh parts and skins the body with custom weights (decal/outline shells copy the body weights, face/hair stay rigid to the head);
  - builds an articulated hand rig (thumb + 3 phalanges per finger on both hands, explicit wrist IK + hinge flexion) and poses the actual **Enmaten / Malevolent Shrine seal** as in the manga/anime: both hands tilted in against the face with the pinky edges toward the viewer, middle + ring fingers extended straight up with their nails showing and tips meeting at the nose bridge, leaving a narrow triangular window over the nose, mouth and chin; index fingers folded inward behind so their tips meet under the chin; pinky fingers folded across the front so their knuckles form the rounded band under the chin; thumbs tucked between the palms;
  - bakes the pose into a compact 5-bone spine rig (Hips/Spine/Chest/Neck/Head) and keeps the original materials and textures;
  - authors four facial morph targets from the face mesh's separate eyelid/eyebrow/jaw islands — `blink` (upper/lower lids close, eyeballs collapse), `brow_angry` (inner brows pull down/in), `brow_raise` (brows lift) and `jaw_open` (lower jaw + lower lip drop) — exported as glTF morph targets.

  In the app the spine rig layers subtle breathing, aim-tracking and cast tension on top while the morph targets drive Sukuna's expressions: eyes shut through the opening beat → snap open into a glare as “Domain Expansion.” lands, furrowed angry brows, speaking jaw pulses, eyes closing then reopening in the second close-up, and natural periodic blinks in the menu preview and open arena. The cel-shaded, rigged *Sukuna Shibuya* model by [polyknight](https://sketchfab.com/polyknight) (`assets/sukuna_shibuya.glb`, CC BY-NC-ND 4.0, shipped unmodified) is kept as the first automatic fallback, then the Blender-built `sukuna.glb`. Gojo and Megumi are original stylised Blender GLBs converted to toon shading with inverted-hull ink outlines and a camera-side fill light.
- **Creatures.** `src/creatures.js` builds all three spirit families procedurally from Three.js primitives with per-instance rim/vein `ShaderMaterial` bodies, glowing eyes/cores, bone material, jaw/arm/leg/tail joints, crown horns for heavy variants and bosses, plus spawn/death scaling. Motion is driven by the Blood snapshot (`atk` timer drives the lunge/danger pose, `hitT` the flinch, `state` the spawn/death). Every creature exports the same `{ group, update(t, time, idx) }` contract used by the target pools.
- **Cast motion.** `poseRig` caches rest quaternions for the rig's spine/neck/head bones and composes subtle breathing, aim-tracking turns and cast tension on top; it handles both the Heian Sukuna rig (Spine/Chest/Neck/Head) and the fallback Shibuya rig (Spine/Neck/Head/Shoulder/Arm). `driveFace` reads the snapshot's mode/phase/castT and eases the four facial morph targets toward expression goals each frame (fast snap for blinks, slower 8.5/s easing for brows and jaw), writing them to every primitive that carries the targets. Gojo and Megumi have orbiting shard auras plus their existing bob/sway; the shrine jaw, crest and emissive windows keep breathing and chomping.
- **Procedural backdrops and FX.** GLSL sky domes, water/shadow-sea shaders with ritual circles, beam bloom rings and wave pulses, singularity + accretion ring + galaxy points, shadow hands built from merged primitives with a rim-light shader, bat-wing silhouette, blinking eyes in the dark, particle embers/dust, calligraphy cards, lens flares, instanced slash ribbons (crescent cuts, void fractures, triple shadow claws), pooled ground rings and billboard bursts, and a pooled jagged lightning-bolt system for Nue.
- **Post chain.** Scene → MSAA half-float HDR target → quarter-res bloom (soft-knee prefilter, 4-tap separable blur twice) → one composite pass: chromatic aberration, domain tint/saturation, radial speed lines during bloom and surge, colored flash, ACES tone mapping, sRGB, vignette and grain.
- **Responsive framing.** A 3D pixel budget plus adaptive quality keeps the frame rate up; on portrait/narrow screens Blood's `set_compact` flag widens the FOV and pulls casters/targets inward so every domain remains framed and playable.
- **Audio.** All combat/ambient sound is synthesized in `audio.js`: per-domain layered drones, slow LFO filter, taiko/data arpeggio/low bell pulses, probability-timed beds, risers, flashes, gong clusters, domain-ready motifs, slashes, surge whooshes, hit and kill layers, third-move signatures (furnace boom, force-wave shatter, thunderclap), boss horn/sub swells, boss-down fanfare, breach alarms and the collapsing-domain sub drop, plus a shared generated reverb impulse. Audio unlocks on the first gesture. On top of that, `audio.js` preloads and decodes `assets/audio/domain-expansion-full-line.mp3` through WebAudio: on entering Malevolent Shrine it schedules the clip at +1.20 s on the AudioContext clock (so it stays in sync and obeys the master mute gain), stops it on skip/recast/exit, and suppresses the Shrine's synth cast motifs while the clip is active. Missing or undecodable clip files fall back to the synth intro without breaking the run.

## Build from source

### Blood core (requires Blood 0.0.25, Clang and wasm-ld)

```sh
export PATH="$HOME/.local/blood:$PATH"
export BLOOD_CC=/opt/homebrew/opt/llvm/bin/clang
export BLOOD_WASM_LD=/opt/homebrew/opt/wasm-ld
sh apps/domain-expansion/build.sh
```

This runs the Blood tests and writes `apps/domain-expansion/game.wasm`.

### Blender assets (Blender 5.x)

```sh
blender -b --python apps/domain-expansion/blender/shrine.py
blender -b --python apps/domain-expansion/blender/characters.py
# re-rig + pose the CC BY 4.0 Heian Sukuna source GLB (not stored in the repo) into assets/sukuna_yukio.glb:
blender -b --factory-startup --python apps/domain-expansion/blender/sukuna_yukio.py -- \
  ~/Downloads/ryomen_sukuna_from_jujutsu_kaisen.glb
```

All are deterministic and re-export straight into `apps/domain-expansion/assets/`. `shrine.py` builds the shrine with front facing Blender `-Y` (→ glTF `+Z`), `characters.py` can build one caster at a time (`blender -b --python blender/characters.py -- gojo`), and `sukuna_yukio.py` reproduces `sukuna_yukio.glb` byte-for-byte from the Ainef source download.

### QA

```sh
node scripts/domain-expansion-qa.mjs            # 145 checks + review screenshots
node scripts/domain-expansion-qa.mjs --no-shots # checks only
```

The suite serves the app, launches headless Chromium (Playwright Core, Metal/ANGLE WebGL), and checks boot, the primary `sukuna_yukio.glb` asset and its Ainef CC BY 4.0 credit visibility per domain, the bundled voice clip loading/playing only over the Shrine cast, matching the reference-cut beats (close-up → dark void → second close-up → wide title slam → shrine reveal), ending at the hand-off (and cutting on skip), the facial morph targets existing on the Heian mesh and animating (eyes shut on the opening beat, snapping open into a furrowed glare for the line), all three cinematic phases via real button/key input, natural hand-off to the open domain, integrity meter, the `Q` signature move + 7.5 s cooldown + countdown UI in every domain, pointer strikes, Space and right-click surges, target respawn/refill, special-grade boss spawn/bar/kill/heal, breach warning + integrity drain, collapse → fail screen score/kills/combo, button and `R` retry, fail-screen exit, best-score persistence through reload, mute toggle, reduced motion, WebAudio unlock and the mobile portrait (390×844, touch) + landscape (844×390) flows, including quick-tap latch, held SURGE button, round SIG button cast, mobile collapse/retry layout and all HUD blocks staying inside the viewport. It also samples rAF cadence in each open domain. Review frames land in `qa-shots/domain-expansion-*.jpg`.

Headless ANGLE/Metal numbers from the QA run (1440×900, fixed quality, DPR 1): **59.9 fps median in all three open domains**, 16.7 ms median / 16.7–16.8 ms p95. The mobile portrait run started at full adaptive quality and held 60 fps.

## Interaction details

- **`tapStrike` latch.** A strike triggers on pointer-down and is latched until the next simulation tick, so quick taps (especially on touch) never get swallowed between frames; holding continues auto-striking at the core's 0.21 s cadence.
- **Surge priority.** Surge is core-side and hits one or two targets per 0.115 s tick, adds criss-cross cuts on Shrine, data bursts on Void and claw + shadow-hand eruptions on Shadow. It drives the pressure bar, speed lines, camera FOV kick and a short flash.
- **Guaranteed hit.** When you are idle, the core's domain sure-hit strikes a random spirit every 1.0–1.5 s (every third beat doubles), so the domain never sits still.
- **Floating callouts.** `解 / 空 / 影` glyphs, damage numbers and kill score pop from world positions projected through the live camera; they are purely decorative and read from core events.
- **Persistence.** `localStorage.domain-expansion-v1` stores `{ domain, muted, best[3], bestCombo[3] }`; scores are written during play and immediately on exit/recast/pagehide.
- **Reduced motion.** `prefers-reduced-motion` removes CSS animation/transition durations, and the host scales camera shake and flash to ~22–30%; gameplay still runs.
- **`tapThird` latch.** `Q` and the touch SIG button latch one third-move request into the next tick, exactly like `tapStrike`; the core itself enforces the 7.5 s cooldown, so extra presses are harmless.
- **Breach, boss and fail states are core-driven.** The host only renders what the snapshot says: integrity `< 50` / `< 22` turns the meter amber / pulsing red, `bossActive > 0` shows the boss bar and hides it when the boss dies, `mode === 3` fades in the fail overlay over the collapse cinematic and stops the HUD.
- **QA hooks.** `window.__domain` exposes read-only state/snapshot/core/audio/renderInfo/faceInfo/save, `start`, `skip`, `exit`, `select`, `recast`, `aim`, `setStrike`, `setSurge`, `tapThird`, `targetScreen`, `setQuality`, `setMuted` and test-only helpers `debugKillAll`, `debugSetIntegrity`, `debugSetThirdCd`, `debugBoss`, `debugSetBossHp`, `debugBreach`.

## Credits & licences

Full attribution lives in [CREDITS.md](CREDITS.md).

- Fan tribute, noncommercial. *Jujutsu Kaisen* © Gege Akutami / Shueisha, JJK Project. Character and technique names are used for homage only.
- **Ryomen Sukuna from Jujutsu Kaisen** 3D model by [Ainef](https://sketchfab.com/ainefbayonet) — [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); rigged, posed into the domain seal and re-exported in Blender as `assets/sukuna_yukio.glb` (`blender/sukuna_yukio.py`). Primary Sukuna cast, credited in the menu.
- **Sukuna Shibuya** 3D model by [polyknight](https://sketchfab.com/polyknight) — [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/); shipped unmodified as `assets/sukuna_shibuya.glb`, kept as the automatic fallback and credited in [CREDITS.md](CREDITS.md).
- **Voice clip** — “Domain Expansion… Malevolent Shrine!” excerpt (`assets/audio/domain-expansion-full-line.mp3`, 13 s) from the officially posted Crunchyroll clip “Domain Expansion! | JUJUTSU KAISEN | Crunchyroll”. *Jujutsu Kaisen* © Gege Akutami / Shueisha · TOHO animation; the clip is included for this noncommercial fan demo only and is not licensed for redistribution or commercial use. See [CREDITS.md](CREDITS.md).
- Malevolent Shrine by [NexusB](https://sketchfab.com/3d-models/malevolent-shrine-jujutsu-kaisen-efcf94d9cf03434db7b0978144b500b6) (CC BY 4.0) was reviewed as an alternative centrepiece but not shipped; the Blender-authored shrine is used.
- Fonts: Bebas Neue (Dharma Type), Yuji Syuku (Kinuta Font Factory), Instrument Serif (Instrument), Zen Kaku Gothic New (Yoshimichi Ohira) — all SIL Open Font License 1.1, subsets self-hosted in `fonts/`.
- Three.js r187 and its GLTFLoader / SkeletonUtils / BufferGeometryUtils modules — MIT, vendored in `vendor/`.
- Shrine, Gojo/Megumi/Sukuna-fallback models, the rig/pose code for the Heian Sukuna GLB, procedural creatures (`src/creatures.js`), shaders, Blood core, UI and audio were authored for this project.
