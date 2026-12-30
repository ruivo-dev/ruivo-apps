# KAGAMI art & animation pipeline research (2026-12-28)

*Goal: stop regenerating inconsistent one-off sprites and move to a repeatable
pipeline that keeps Hina, yokai, bosses, VFX and UI on one style/palette/grid.*

## What went wrong in the current sheets

- Raw cutouts were authored independently in 224×144 canvases with **different
  horizontal foot anchors** (hero-base foot x=105, slash x=122, lunge x=130,
  run x=89), so swapping drawings teleported the body 15–25 px and made the
  blade/hair jump scale.
- The original attack strips reused `heroSmear()` skews and rotated copies of
  the same slash drawing for follow-through instead of distinct poses; the
  contact frame also held for the whole active window with no clean
  follow-through beat.
- Backgrounds/characters/icons came from different pipelines (AI raster plates,
  generated cutouts, Pen primitives, vector VFX), which reads as three art
  packs on one screen.

**7.6 code fix already in progress:** every generated hero/thief pose is now
normalised to one foot pivot at load (`heroFrameFromImage`: alpha bbox + bottom
20% centroid → `HERO_AX/AY`), attack strips use wind-up → contact → real
follow-through cutout (`followSweep`/`followSlam`/`followCleave`/`followLunge`)
instead of repeated skewed slash frames, and hold sheets keep hits on
`active[0]`.

## How studios / indie devs actually keep animation consistent in 2026

### 1. Reference-locked generation (best fit for this project)
The consensus rule is **never ask a model for a whole sprite sheet from text**.
Generate one approved character reference, then animate/derive every pose from
that reference with palette lock, and normalize/QA frames afterwards.

- **Retro Diffusion** (web + REST API + MCP + Aseprite extension):
  - RD Core $0.10/image, RD Pro $0.18/image, up to 9 reference images + saved
    custom styles; Advanced Animations from $0.10/run (custom action $0.25),
    4–16 frames, transparent GIF or sprite sheet (`return_spritesheet: true`).
  - Input: one neutral pose image + action (`attack`, `idle`, `jump` or
    `custom_action` prompt) + optional palette lock. Output sprite sheet still
    needs frame QA/alignment.
  - $0.50 free starting balance, pay-as-you-go from $5; Aseprite plugin $65.
  - Sources: https://retrodiffusion.ai/pricing ,
    https://retrodiffusion.ai/ai-pixel-art-animation-generator ,
    https://github.com/Retro-Diffusion/api-examples ,
    https://github.com/Retro-Diffusion/retro-diffusion-mcp
- **PixelLab** (pixel-art-first, API + MCP):
  - `animate-with-skeleton-v3`: pose a 2D skeleton per frame against **one
    reference image**; 3–15 frames up to 256×256; ~$0.04–$0.06 per clip
    (priced by frame count, not canvas size). Also template/v3/pro modes and
    `create-character-v3` for 8-direction reusable characters.
  - Style-reference Pro tool generates matching characters/props from your
    own style images (up to 64 frames per batch).
  - Sources: https://www.pixellab.ai/pixellab-api ,
    https://www.pixellab.ai/docs/tools/skeleton-animation ,
    https://www.pixellab.ai/docs/tools/consistent-style ,
    https://api.pixellab.ai/llms.txt
- **Aseprite + AI plugins / MCP** (human-in-the-loop, most reliable):
  - Retro Diffusion Aseprite extension, `aseprite-mcp` (import → grid snap →
    palette lock → separate/split parts → keyframe animation presets → export
    Sheet+JSON), `aseprite-mcp-studio` (cut into parts with pivots, RotSprite
    rotation, import reference pose strip at master scale/palette, on ground
    line), `aseprite-mcp` ingest pipeline for AI/video frames.
  - Sources: https://github.com/Salacz/aseprite-mcp (SaltyScientistStudios),
    https://github.com/mhpm/aseprite-mcp-studio ,
    https://github.com/MJSchut/aseprite-mcp
- **Open-source normalization / review helpers**:
  - `sprite-forge` (extract from screenshot → snap AI fake pixels to native
    grid + quantize palette → split parts → re-pose / idle / walk with
    secondary motion): https://github.com/isabellagreco1997/sprite-forge
  - `spritesheet-studio` (timeline playblast, onion skin, flag frames, strip
    layout): https://github.com/SamSongSam/spritesheet-studio
  - `rigby2d` / Godot pixel cutout rig / canvas skeletal rig (pose one
    character body with rigid parts, preserving crisp pixel interiors):
    https://github.com/jaisurya-dev-art/rigby2d ,
    https://github.com/haingt-dev/godot-pixel-cutout-rig ,
    https://github.com/blackmoon87/canvas-sprite-skeletal-animation-js

### 2. Hand-authored pixel animation craft rules (from working animators)
- 6-frame top-down attack structure: anticipation (100 ms) → smear(s)
  (50 ms each) → follow-through/contact (100 ms) → recover (50 ms); vary frame
  durations and keep smear only on the strike, never on recover. See Slynyrd
  Pixelblog 56/58 (May/Oct 2025), Neverknights (Dec 2026), nekonikomi
  production log (Aug 2025), Elseland sprite-sheet workflow (Aug 2026).
- Keep the **same foot pivot and scale** on every frame; trim/slice sheets only
  with metadata (stable pivot, frame ranges, event frames). Put hitboxes on
  documented event frames separate from drawings.
- Prefer a **paper-doll/cutout rig** (head, hair, torso, upper/lower arms,
  haori, hakama, katana) on a common pivot when many attacks/weapons are
  needed; bake key poses to pixel sheets for crispness. This is how Spine/
  DragonBones/Aseprite MCP workflows scale animation volume without redrawing
  the character every time.

### 3. Video-to-sprite route (identity-locked video models)
- 2026 pipelines use Kling 3.0 Omni / Seedance 2.5 / Wan 3.0 with a character
  reference for a short clip, then extract frames at target FPS, remove
  background, snap to pixel grid, and pack a sheet (Sorceress Auto-Sprite v2,
  Elseland, etc.). Good for smooth motion/large creatures; pixel-art output
  usually needs palette/grid cleanup and does not preserve exact pixel look.

## Recommended KAGAMI plan

1. **Immediate (code, free):** foot-pivot normalization for all generated
   hero/thief poses; distinct attack follow-through drawings; unified palette
   and outline pass on sheets; capture frame-by-frame contact sheets as QA
   artifacts and gate every animation change on them.
2. **Hero moveset production ($5–15):** create a clean 64×64/128×128 master
   sprite sheet for Hina in the current palette (base, windup, slash, follow,
   cleave, slam, lunge, cast, guard, hurt, dash). Run each attack separately
   through **Retro Diffusion Advanced Animation custom_action** (or PixelLab
   skeleton-v3 for exact poses), then ingest/align/palette-lock frames with a
   deterministic script before checking them into `assets/`.
3. **Whole-game style lock:** use one of these services with Hina/yokai
   reference images + the PAL palette as style references for new enemies,
   bosses, props and tilesets; keep UI/procedural VFX on the same 56-colour
   palette and 1px outline weight. Replace AI raster backgrounds with authored
   tile/prop layers or run them through `sprite-forge snap`/palette reduction.
4. **Ongoing:** review every animation on a contact sheet at 60 fps before
   wiring; keep one source-of-truth `art-style.md` (palette, outline, pivot,
   allowed tools) and commit only processed 1× sheets.
