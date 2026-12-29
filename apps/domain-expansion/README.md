# DOMAIN EXPANSION — 領域展開

An interactive, real-time 3D fan tribute to the Domain Expansions of *Jujutsu Kaisen*, built around the hand-sign dramatic beats of Sukuna's Malevolent Shrine (the Crunchyroll clip this project started from), then expanded into three playable domains.

> **Noncommercial fan project.** *Jujutsu Kaisen* and all characters, techniques and names belong to Gege Akutami / Shueisha and the JJK production committee. This is an unofficial, noncommercial tribute. The cast figures and shrine are original stylised models authored for this project in Blender — no artwork or assets were copied from the anime, manga or games.

| # | Domain | Caster | What you do |
| --- | --- | --- | --- |
| 01 | **Malevolent Shrine** · 伏魔御廚子 | Ryomen Sukuna | **解 Dismantle** — click/tap to cut a spirit apart from the cursor. **捌 Cleave** — hold to let the sure-hit shred the whole field. |
| 02 | **Unlimited Void** · 無量空処 | Satoru Gojo | **空 Void Collapse** — collapse space on a spirit. **無 Infinite Info** — hold to pour infinite information into every target at once. |
| 03 | **Chimera Shadow Garden** · 嵌合暗翳庭 | Megumi Fushiguro | **影 Shadow Hand** — a giant hand erupts from the shadow sea under the cursor. **嵌 Chimera Tide** — hold to drag the whole garden under. |

Every domain opens with a full 9.6-second cinematic: a close-up on the hand sign, a quote, the 領域展開 / DOMAIN EXPANSION title card, a white-out flash, the domain blooming out of the void (shrine eruption, cosmic singularity or flooded shadow sea), and the brush-kanji title slam. You can then stay and play the open domain for as long as you like, recast, or switch domains.

## Play

```sh
# from the repo root
bash scripts/build.sh
python3 -m http.server 8080 --directory dist
# open http://localhost:8080/domain-expansion/
```

No install step, no CDN, no backend. `game.wasm`, the four Blender-authored GLBs, the fonts, Three.js modules and every shader/audio routine ship with the app and work offline.

### Controls

| Input | Action |
| --- | --- |
| `←` `→` / `A` `D` / `1` `2` `3` | Switch domain in the menu |
| `Enter` / click **Expand Domain** | Play the cinematic and open the domain |
| Mouse / touch drag on the scene | Aim the reticle |
| Left click / tap (hold to auto-fire) | Strike: Dismantle / Void Collapse / Shadow Hand |
| Hold `Space`, hold right mouse button, or hold **SURGE** on touch | Surge: Cleave / Infinite Info / Chimera Tide |
| `R` or **Recast** | Replay the domain's cast from the beginning with a new seed |
| `Esc` or **Exit** | Return to the menu (best score is saved immediately) |
| `Space` / `Enter` / **Skip intro** | Skip the cinematic directly into the open domain |
| `M` or the sound button | Mute / unmute the WebAudio score and effects |

Targets respawn continuously, the domain's guaranteed hit chips away at floating spirits whenever you stop attacking, and combo, score and best-combo records persist in `localStorage` (`domain-expansion-v1`). Best scores are per domain.

## How it works

```
apps/domain-expansion/
  src/main.blood        Blood core → game.wasm (no imports, ~58 KB)
  src/main.js           host: WASM loader, pointer/touch/keyboard input, cinema + HUD UI, floaters, audio events, persistence, QA API
  src/scene.js          Three.js stage: 3 procedurally built domains, Blender GLBs, FX pools, HDR bloom post chain
  src/audio.js          procedural WebAudio: drones, taiko, gongs, slices, shatters, UI ticks (zero samples)
  index.html, styles.css, favicon.svg
  assets/               shrine.glb, gojo.glb, megumi.glb, sukuna_shibuya.glb (primary Sukuna cast, CC BY-NC-ND 4.0), sukuna.glb (Blender fallback)
  CREDITS.md            third-party model, font and library attribution
  blender/shrine.py     Malevolent Shrine model (two-tier mawed temple, horned skull crest, skulls, gnarled trees)
  blender/characters.py stylised Blender fallback cast: Sukuna / Gojo / Megumi locked in their domain hand signs
  fonts/                self-hosted Bebas Neue, Yuji Syuku, Instrument Serif, Zen Kaku Gothic New subsets (all OFL)
  vendor/               Three.js r187 core + modules, GLTFLoader, SkeletonUtils, BufferGeometryUtils (MIT)
  package.blood, build.sh, game.wasm, README.md
```

### Blood is the director

The Blood core owns **everything that moves and scores**: the cast timeline, camera shots and shake, domain rise/bloom/world mix, caster staging, target spawning/movement/damage/respawn, slash choreography, impact pulses, combo/score, and the portrait "compact" framing. The browser host only translates intent into input bits + ground-plane aim and renders the snapshot.

Exports (`[f32]` slices use Blood's raw `ptr, len` ABI):

```c
reset(state);
preview(state, domain, seed);          // menu backdrop for a domain (4 drifting spirits)
start_domain(state, domain, seed);     // start the 9.6 s cast
skip_cast(state);                      // jump straight into the open domain
set_compact(state, compact);           // 1 = portrait/narrow: pulls casters, targets and FOV inward
tick(state, inputBits, aimX, aimY, dt, out) -> u32 eventBits
```

- Domains: `0` Malevolent Shrine, `1` Unlimited Void, `2` Chimera Shadow Garden.
- Input bits: `1` strike, `2` surge.
- Modes: `0` preview/menu, `1` cast, `2` open.
- Events: `1` cast start, `2` sign, `3` flash, `4` bloom, `5` full, `6` ready, `7` strike, `8` surge, `9` hit, `10` kill, `11` respawn, `12` ambient sure-hit.
- Snapshot (`1024 f32`): header at `0..49` (mode, domain, cast time, energy, phase, rise, world, wave, flash, shake, caster transform, camera position/look/fov/roll, score, combo, kills, alive, aim, strike cooldown, event/pulse counts), events at `64` (20 × 8), targets at `256` (10 × 16), slashes at `448` (22 × 12), pulses at `736` (12 × 8). The host's `H` table at the top of `src/main.js` is the readable copy of these offsets.

The core keeps its own tests: `blood test` (7 tests covering the cast timeline, skip, strike/score/combo, surge kills + respawn refill, ambient sure-hit, all three domains and deterministic snapshots).

### Rendering

- **Three independent Three.js scenes**, one per domain, built once at boot and warmed with a compile/draw pass so the first domain switch and cast do not hitch.
- **Shrine.** `shrine.glb` is a 77k-triangle two-storey shrine with tiled hip roofs, gold ridge trim, a giant horned bull-skull crest, fanged mouth entrances, hanging human skulls, bovine skulls in the surf and gnarled lantern trees; jaw and crest are separate objects animated at runtime (`rise` + breathing/chomp + emissive pulse).
- **Cast.** Sukuna uses the cel-shaded, rigged *Sukuna Shibuya* model by [polyknight](https://sketchfab.com/polyknight) (`assets/sukuna_shibuya.glb`, CC BY-NC-ND 4.0, shipped unmodified and credited in the menu + [CREDITS.md](CREDITS.md)); he keeps the authored texture, brush outline and hand-sign pose and gets his own close-up framing plus an environment hero light. Gojo and Megumi are original stylised Blender GLBs converted to toon shading with inverted-hull ink outlines and a camera-side fill light; the Blender-built `sukuna.glb` is an automatic fallback if the primary Sketchfab file is missing.
- **Procedural backdrops and FX.** GLSL sky domes, water/shadow-sea shaders with ritual circles, beam bloom rings and wave pulses, singularity + accretion ring + galaxy points, shadow hands built from merged primitives with a rim-light shader, bat-wing silhouette, blinking eyes in the dark, particle embers/dust, calligraphy cards, lens flares, instanced slash ribbons (crescent cuts, void fractures, triple shadow claws), pooled ground rings and billboard bursts.
- **Post chain.** Scene → MSAA half-float HDR target → quarter-res bloom (soft-knee prefilter, 4-tap separable blur twice) → one composite pass: chromatic aberration, domain tint/saturation, radial speed lines during bloom and surge, colored flash, ACES tone mapping, sRGB, vignette and grain.
- **Responsive framing.** A 3D pixel budget plus adaptive quality keeps the frame rate up; on portrait/narrow screens Blood's `set_compact` flag widens the FOV and pulls casters/targets inward so every domain remains framed and playable.
- **Audio.** All synthesized in `audio.js`: per-domain layered drones, slow LFO filter, taiko/data arpeggio/low bell pulses, probability-timed beds, risers, flashes, gong clusters, domain-ready motifs, slashes, surge whooshes, hit and kill layers, plus a shared generated reverb impulse. Audio unlocks on the first gesture.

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
```

Both are deterministic and re-export straight into `apps/domain-expansion/assets/`. `shrine.py` builds the shrine with front facing Blender `-Y` (→ glTF `+Z`), and `characters.py` can build one caster at a time: `blender -b --python blender/characters.py -- gojo`.

### QA

```sh
node scripts/domain-expansion-qa.mjs            # 106 checks + review screenshots
node scripts/domain-expansion-qa.mjs --no-shots # checks only
```

The suite serves the app, launches headless Chromium (Playwright Core, Metal/ANGLE WebGL), and checks boot, all three cinematic phases via real button/key input, the Sukuna model credit visibility per domain, natural hand-off to the open domain, pointer strikes, Space and right-click surges, target respawn/refill, best-score persistence through reload, mute toggle, reduced motion, WebAudio unlock and the mobile portrait (390×844, touch) + landscape (844×390) flows, including a latch test for quick taps and a held SURGE button. It also samples rAF cadence in each open domain. Review frames land in `qa-shots/domain-expansion-*.jpg`.

Headless ANGLE/Metal numbers from the QA run (1440×900, fixed quality, DPR 1): **59.9 fps median in all three open domains**, 16.7 ms median / 16.8 ms p95. The shrine scene runs around 300–330 draw calls / ~120–128k triangles (including the skinned Sukuna cast); Void and Shadow run around 230–260 calls / 53–54k triangles. The mobile portrait run started at full adaptive quality on a 488×1055 internal buffer and held 60 fps.

## Interaction details

- **`tapStrike` latch.** A strike triggers on pointer-down and is latched until the next simulation tick, so quick taps (especially on touch) never get swallowed between frames; holding continues auto-striking at the core's 0.21 s cadence.
- **Surge priority.** Surge is core-side and hits one or two targets per 0.115 s tick, adds criss-cross cuts on Shrine, data bursts on Void and claw + shadow-hand eruptions on Shadow. It drives the pressure bar, speed lines, camera FOV kick and a short flash.
- **Guaranteed hit.** When you are idle, the core's domain sure-hit strikes a random spirit every 1.0–1.5 s (every third beat doubles), so the domain never sits still.
- **Floating callouts.** `解 / 空 / 影` glyphs, damage numbers and kill score pop from world positions projected through the live camera; they are purely decorative and read from core events.
- **Persistence.** `localStorage.domain-expansion-v1` stores `{ domain, muted, best[3], bestCombo[3] }`; scores are written during play and immediately on exit/recast/pagehide.
- **Reduced motion.** `prefers-reduced-motion` removes CSS animation/transition durations, and the host scales camera shake and flash to ~22–30%; gameplay still runs.
- **QA hooks.** `window.__domain` exposes read-only state/snapshot/core/audio/renderInfo/save, `start`, `skip`, `exit`, `select`, `recast`, `aim`, `setStrike`, `setSurge`, `targetScreen`, `setQuality`, `setMuted` and a test-only `debugKillAll`.

## Credits & licences

Full attribution lives in [CREDITS.md](CREDITS.md).

- Fan tribute, noncommercial. *Jujutsu Kaisen* © Gege Akutami / Shueisha, JJK Project. Character and technique names are used for homage only.
- **Sukuna Shibuya** 3D model by [polyknight](https://sketchfab.com/polyknight) — [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/); shipped unmodified as `assets/sukuna_shibuya.glb`, credited in the menu.
- Malevolent Shrine by [NexusB](https://sketchfab.com/3d-models/malevolent-shrine-jujutsu-kaisen-efcf94d9cf03434db7b0978144b500b6) (CC BY 4.0) was reviewed as an alternative centrepiece but not shipped; the Blender-authored shrine is used.
- Fonts: Bebas Neue (Dharma Type), Yuji Syuku (Kinuta Font Factory), Instrument Serif (Instrument), Zen Kaku Gothic New (Yoshimichi Ohira) — all SIL Open Font License 1.1, subsets self-hosted in `fonts/`.
- Three.js r187 and its GLTFLoader / SkeletonUtils / BufferGeometryUtils modules — MIT, vendored in `vendor/`.
- Shrine, Gojo/Megumi/Sukuna-fallback models, shaders, Blood core, UI and audio were authored for this project.
